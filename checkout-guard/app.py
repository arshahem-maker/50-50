"""Two-AI checkout: a Shopper AI buys for the consumer, a Risk AI checks every payment.
Run with:  streamlit run app.py
"""
import datetime as dt
import json
import os
import uuid

import altair as alt
import numpy as np
import pandas as pd
import streamlit as st

from consumer import CONSUMER, MERCHANT_LOCATIONS, generate_history, make_txn
from evaluator import RISK_SCORE_CAP, RiskEvaluator
from features import CATEGORIES, CATEGORY_NAMES
from payments import charge
from prefs import learn_profile, routine_products
from risk import DEFAULT_COSTS, RiskModel
from shopper import SCENARIOS, due_items, plan

st.set_page_config(page_title="Two-AI Checkout Guard", page_icon="🛡️", layout="wide")

COLORS = {"approve": "#2e9d5b", "challenge": "#e8a317", "decline": "#d64545"}
LABEL = {"approve": "✅ Approved", "challenge": "🔐 Extra check (3DS)", "decline": "⛔ Declined"}
CONTEXT_LABEL = {
    "routine": "Shopper AI · routine restock", "requested": "Shopper AI · she asked for it",
    "unrequested": "Shopper AI · not requested by her", "direct": "Card used directly (not the AI)",
}
COLOR_SCALE = alt.Scale(domain=list(COLORS), range=list(COLORS.values()))


@st.cache_resource
def load_evaluator():
    return RiskEvaluator(RiskModel("model.pkl"))


def reset():
    now = dt.datetime.now().replace(microsecond=0)
    hist = generate_history(now)
    st.session_state.all_hist = hist          # every card attempt (for velocity features)
    st.session_state.trusted = hist.copy()    # only purchases she made / approved (what the AIs learn from)
    st.session_state.log = []
    st.session_state.requests = []            # her explicit instructions to the Shopper AI
    st.session_state.notes = None


if "all_hist" not in st.session_state:
    reset()
evaluator = load_evaluator()

# ---------------- Sidebar ----------------
with st.sidebar:
    st.header("⚙️ Settings")
    st.caption(f"Consumer: **{CONSUMER['name']}**, Milan · {len(st.session_state.trusted)} purchases learned")
    st.caption(f"Population fraud model: **{evaluator.card_model.kind}**")
    st.caption("Stripe: **test mode**" if os.getenv("STRIPE_SECRET_KEY", "").startswith("sk_test_")
               else "Stripe: **simulated** (set STRIPE_SECRET_KEY)")
    st.subheader("Cost of each action")
    costs = dict(DEFAULT_COSTS)
    costs["challenge_friction"] = st.slider("Friction cost of a 3DS check (€)", 0.0, 30.0, DEFAULT_COSTS["challenge_friction"], 0.5)
    costs["challenge_stop_rate"] = st.slider("Share of fraud a 3DS check stops", 0.5, 1.0, DEFAULT_COSTS["challenge_stop_rate"], 0.01)
    costs["decline_fixed"] = st.slider("Cost of wrongly declining (€ fixed)", 0.0, 50.0, DEFAULT_COSTS["decline_fixed"], 1.0)
    costs["decline_margin"] = st.slider("…plus lost margin (% of amount)", 0.0, 0.5, DEFAULT_COSTS["decline_margin"], 0.01)
    st.button("🔄 Reset demo", on_click=reset)


def evaluate_item(item, profile):
    txn = make_txn(item["product"], item["merchant"], item["category"], item["amt"], item["mlat"], item["mlong"],
                   item["ts"], trans_num=str(uuid.uuid4())[:8])
    txn["by"] = item.get("by", "Shopper AI")
    return txn, evaluator.evaluate(st.session_state.all_hist, profile, txn, costs, st.session_state.requests,
                                   set(st.session_state.trusted["trans_num"]))


def run_scenario(key):
    now = dt.datetime.now().replace(microsecond=0)
    profile = learn_profile(st.session_state.trusted)
    items, notes, new_requests = plan(profile, now, key)
    st.session_state.requests += new_requests
    st.session_state.notes = (SCENARIOS[key], notes, key)
    for item in items:
        profile = learn_profile(st.session_state.trusted)
        txn, r = evaluate_item(item, profile)
        stripe_status = charge(txn["amt"], r["decision"], r["p"], txn["product"])
        st.session_state.all_hist = pd.concat([st.session_state.all_hist, pd.DataFrame([txn])], ignore_index=True)
        if r["decision"] == "approve":
            st.session_state.trusted = pd.concat([st.session_state.trusted, pd.DataFrame([txn])], ignore_index=True)
        st.session_state.log.append(dict(
            txn=txn, time=pd.to_datetime(txn["trans_date_trans_time"]), item=txn["product"], merchant=txn["merchant"],
            amount=txn["amt"], by=txn["by"], **r,
            status={"approve": "paid", "challenge": "awaiting 3DS", "decline": "blocked"}[r["decision"]],
            stripe=stripe_status,
        ))


def breakdown_chart(r):
    rows = [dict(factor="Population fraud model", llr=r["prior_logodds"] - np.log(0.01 / 0.99),
                 reason=f"all-cardholder model says {r['p_card']:.1%}")]
    rows += [dict(factor=t["factor"], llr=t["llr"], reason=t["reason"]) for t in r["terms"]]
    d = pd.DataFrame(rows)
    d["direction"] = np.where(d["llr"] > 0, "raises risk", "lowers risk")
    return alt.Chart(d).mark_bar().encode(
        x=alt.X("llr:Q", title="← looks like her      evidence (log-odds)      looks like fraud →"),
        y=alt.Y("factor:N", sort=None, title=None, axis=alt.Axis(labelOverlap=False, labelLimit=200)),
        color=alt.Color("direction:N", scale=alt.Scale(domain=["lowers risk", "raises risk"],
                                                      range=["#2e9d5b", "#d64545"]), legend=None),
        tooltip=["factor", "reason", alt.Tooltip("llr:Q", format="+.2f")],
    ).properties(height=34 * len(d))


def decision_card(item, merchant, amount, when, r, by):
    st.markdown(f"**{item}**  \n{merchant} · €{amount:,.2f} · {when}  \n<span style='color:gray'>{CONTEXT_LABEL[r['context']]}</span>",
                unsafe_allow_html=True)
    a, b = st.columns(2)
    a.metric("Fraud probability", f"{r['p']:.1%}")
    b.metric("€ at risk (prob × amount)", f"€{r['eur_at_risk']:,.2f}")
    st.markdown(
        f"<div style='font-size:40px;font-weight:700;color:{COLORS[r['decision']]}'>{r['score']:.0f}"
        f"<span style='font-size:16px;color:gray'> / 100 risk score</span></div>", unsafe_allow_html=True)
    st.progress(r["score"] / 100)
    {"approve": st.success, "challenge": st.warning, "decline": st.error}[r["decision"]](LABEL[r["decision"]])
    if r["reasons"]:
        st.markdown("**Red flags:**\n" + "\n".join(f"- {x}" for x in r["reasons"]))
    if r["reassuring"]:
        st.markdown("**Looks like her:**\n" + "\n".join(f"- {x}" for x in r["reassuring"]))


# ---------------- Header ----------------
st.title("🛡️ Two-AI Checkout Guard")
st.caption(f"**Shopper AI** learns {CONSUMER['name']}'s habits and buys her everyday things. "
           "**Risk AI** knows the same habits and checks every card payment: approve silently, ask for an extra check, or decline. "
           "The risk score scales with the money at stake.")

tab_live, tab_sandbox, tab_profile, tab_model = st.tabs(
    ["🛒 Live: Shopper → Risk AI", "🧪 Risk AI sandbox", "👤 What the AIs learned about her", "📊 Model performance"])

# ======================= LIVE =======================
with tab_live:
    cols = st.columns(len(SCENARIOS))
    for col, (key, name) in zip(cols, SCENARIOS.items()):
        if col.button(name, width="stretch", key=f"sc-{key}"):
            run_scenario(key)

    if st.session_state.notes:
        name, notes, key = st.session_state.notes
        box = st.warning if key in ("hijack", "stolen") else st.info
        box(f"**{name}** — Shopper AI's reasoning:\n\n" + "\n".join(f"- {n}" for n in notes))

    log = st.session_state.log
    if not log:
        st.info("Pick a scenario above. Suggested order: 1 → 5.")
    else:
        df = pd.DataFrame(log)
        m = st.columns(4)
        m[0].metric("Payments attempted", len(df))
        for col, d in zip(m[1:], ["approve", "challenge", "decline"]):
            sub = df[df.decision == d]
            col.metric(LABEL[d], len(sub), f"€{sub.amount.sum():,.0f}", delta_color="off")

        last = log[-1]
        left, right = st.columns([1, 1.1])
        with left:
            st.subheader("Latest payment")
            decision_card(last["item"], last["merchant"], last["amount"], f"{last['time']:%d %b %H:%M}", last, last["by"])
        with right:
            st.subheader("How the Risk AI decided")
            st.altair_chart(breakdown_chart(last), width="stretch")
            cdf = pd.DataFrame({"action": list(last["costs"]), "cost": list(last["costs"].values())})
            cdf["chosen"] = cdf.action == last["decision"]
            st.altair_chart(alt.Chart(cdf).mark_bar().encode(
                x=alt.X("cost:Q", title="Expected cost of each action (€) — lowest wins"),
                y=alt.Y("action:N", sort=["approve", "challenge", "decline"], title=None,
                        axis=alt.Axis(labelOverlap=False)),
                color=alt.Color("action:N", scale=COLOR_SCALE, legend=None),
                opacity=alt.condition("datum.chosen", alt.value(1.0), alt.value(0.3)),
                tooltip=["action", alt.Tooltip("cost:Q", format=".2f")],
            ).properties(height=alt.Step(30)), width="stretch")

        pending = [r for r in log if r["status"] == "awaiting 3DS"]
        if pending:
            st.subheader(f"🔐 Waiting for {CONSUMER['name']} to verify")
            for r in pending:
                a, b, c = st.columns([4, 1, 1])
                a.write(f"{r['item']} · €{r['amount']:,.0f} · risk score {r['score']:.0f}")
                if b.button("Verified ✅", key=f"ok-{r['txn']['trans_num']}"):
                    r["status"] = "paid after 3DS"
                    st.session_state.trusted = pd.concat([st.session_state.trusted, pd.DataFrame([r["txn"]])],
                                                         ignore_index=True)  # the AIs learn from it
                    st.rerun()
                if c.button("Failed ❌", key=f"no-{r['txn']['trans_num']}"):
                    r["status"] = "blocked (3DS failed)"
                    st.rerun()

        st.subheader("All payments")
        df["n"] = range(1, len(df) + 1)
        st.altair_chart(alt.Chart(df).mark_circle(opacity=0.85).encode(
            x=alt.X("n:O", title="Payment #"),
            y=alt.Y("score:Q", title="Risk score", scale=alt.Scale(domain=[0, 100])),
            size=alt.Size("amount:Q", title="Amount (€)", scale=alt.Scale(range=[60, 900])),
            color=alt.Color("decision:N", scale=COLOR_SCALE),
            tooltip=["item", "merchant", alt.Tooltip("amount:Q", format=",.2f"), alt.Tooltip("p:Q", format=".1%"),
                     alt.Tooltip("score:Q", format=".0f"), "decision"],
        ).properties(height=230), width="stretch")
        table = pd.DataFrame({
            "time": df["time"].dt.strftime("%d %b %H:%M"), "item": df["item"], "merchant": df["merchant"],
            "made by": df["context"].map(CONTEXT_LABEL), "amount": df["amount"], "fraud prob.": df["p"],
            "€ at risk": df["eur_at_risk"], "risk score": df["score"], "decision": df["decision"], "status": df["status"],
            "red flags": [", ".join(x) for x in df["reasons"]], "stripe": df["stripe"],
        }).iloc[::-1]
        st.dataframe(table.style.format({"amount": "€{:,.2f}", "fraud prob.": "{:.1%}", "€ at risk": "€{:,.2f}",
                                         "risk score": "{:.0f}"}).map(
            lambda d: f"color:{COLORS.get(d, 'inherit')};font-weight:600", subset=["decision"]),
            width="stretch", hide_index=True)

# ======================= SANDBOX =======================
with tab_sandbox:
    st.caption("Type in any payment and watch the Risk AI react. Move the amount to see the score scale with the money at stake.")
    profile = learn_profile(st.session_state.trusted)
    known = sorted(profile["merchant_counts"], key=lambda m: -profile["merchant_counts"][m])
    c1, c2, c3 = st.columns(3)
    options = known + ["➕ New merchant…"]
    merchant_choice = c1.selectbox("Merchant", options, index=options.index("SpesaVeloce") if "SpesaVeloce" in options else 0)
    if merchant_choice == "➕ New merchant…":
        merchant = c1.text_input("Merchant name", "TechDeals Online")
        city = c1.selectbox("Merchant location", list(MERCHANT_LOCATIONS), index=3)
        mlat, mlong = MERCHANT_LOCATIONS[city]
        default_cat = "shopping_net"
    else:
        merchant = merchant_choice
        loc = profile["merchant_loc"][merchant]
        mlat, mlong = loc["merch_lat"], loc["merch_long"]
        default_cat = profile["merchant_cat"][merchant]
    category = c2.selectbox("Category", CATEGORIES, index=CATEGORIES.index(default_cat),
                            format_func=lambda c: CATEGORY_NAMES[c])
    amount = c2.number_input("Amount (€)", 0.5, 10000.0, 45.0, step=5.0)
    hour = c3.slider("Time of day", 0, 23, 14, format="%d:00")
    initiator = c3.radio("Who's paying?", ["Shopper AI · routine", "Shopper AI · she asked for it",
                                           "Shopper AI · not requested", "Card used directly"], index=0)

    now = dt.datetime.now().replace(hour=hour, minute=0, second=0, microsecond=0)
    product = {"Shopper AI · routine": None, "Shopper AI · she asked for it": "sandbox request item",
               "Shopper AI · not requested": "sandbox unrequested item", "Card used directly": "sandbox item"}[initiator]
    if product is None:  # pick one of her routine products at this merchant, if any
        prods = profile["products"]
        at_m = prods[(prods["merchant"] == merchant) & prods["product"].isin(routine_products(profile))]
        product = at_m["product"].iloc[0] if len(at_m) else "sandbox unrequested item"
    sandbox_requests = [dict(keywords=["sandbox request"], max_amt=1e9)]
    by = "Unknown" if initiator == "Card used directly" else "Shopper AI"

    def eval_amount(a):
        item = dict(product=product, merchant=merchant, category=category, amt=a, mlat=mlat, mlong=mlong, ts=now, by=by)
        txn = make_txn(item["product"], merchant, category, a, mlat, mlong, now, trans_num="sandbox")
        txn["by"] = by
        return evaluator.evaluate(st.session_state.all_hist, profile, txn, costs, sandbox_requests,
                                  set(st.session_state.trusted["trans_num"]))

    r = eval_amount(amount)
    left, right = st.columns([1, 1.1])
    with left:
        decision_card("Sandbox payment", merchant, amount, f"{hour:02d}:00", r, by)
    with right:
        st.subheader("How the Risk AI decided")
        st.altair_chart(breakdown_chart(r), width="stretch")

    st.subheader("Same payment at different amounts")
    grid = np.unique(np.round(np.geomspace(1, 3000, 40), 2))
    curve = pd.DataFrame([{**{k: v for k, v in eval_amount(a).items() if k in ("p", "score", "decision", "eur_at_risk")},
                           "amount": a} for a in grid])
    base = alt.Chart(curve).encode(x=alt.X("amount:Q", scale=alt.Scale(type="log"), title="Amount (€, log scale)"))
    here = alt.Chart(pd.DataFrame({"amount": [amount]})).mark_rule(strokeDash=[4, 4], color="gray").encode(x="amount:Q")
    tip = [alt.Tooltip("amount:Q", format=",.2f"), alt.Tooltip("p:Q", format=".1%"),
           alt.Tooltip("eur_at_risk:Q", format=",.2f"), alt.Tooltip("score:Q", format=".0f"), "decision"]
    def curve_chart(y, title, fmt=None, domain=(0, 100)):
        axis = alt.Axis(format=fmt) if fmt else alt.Axis()
        yenc = alt.Y(f"{y}:Q", title=title, axis=axis, scale=alt.Scale(domain=list(domain)))
        line = base.mark_line(color="#9aa5b1").encode(y=yenc)
        pts = base.mark_circle(size=50).encode(y=yenc, color=alt.Color("decision:N", scale=COLOR_SCALE), tooltip=tip)
        return (line + pts + here).properties(height=260)

    a, b = st.columns(2)
    a.altair_chart(curve_chart("score", "Risk score (scales with € at risk)"), width="stretch")
    b.altair_chart(curve_chart("p", "Fraud probability", "%", (0, 1)), width="stretch")
    st.caption(f"Risk score = log-scaled € at risk (fraud probability × amount); €{RISK_SCORE_CAP:,.0f}+ at risk = 100. "
               "The decision weighs the expected fraud loss against the cost of bothering or blocking a real customer.")

# ======================= PROFILE =======================
with tab_profile:
    profile = learn_profile(st.session_state.trusted)
    st.caption("Learned from her trusted purchase history only — blocked payments never teach the AIs anything.")
    prods = profile["products"].copy()
    if not prods.empty:
        prods["days_since"] = (pd.Timestamp.now() - prods["last"]).dt.total_seconds() / 86400
        prods["next due"] = (prods["every_days"] - prods["days_since"]).map(
            lambda d: "—" if pd.isna(d) else ("due now" if d <= 0 else f"in {d:.0f} days"))
        due = set(due_items(profile, dt.datetime.now())["product"])
        prods["Shopper AI restocks?"] = prods["product"].map(lambda p: "✅ due" if p in due else "")
        st.subheader("Her routine (what the Shopper AI learned)")
        st.dataframe(pd.DataFrame({
            "product": prods["product"], "usual merchant": prods["merchant"], "times bought": prods["n"],
            "every (days)": prods["every_days"].round(1), "typical price": prods["typical_price"],
            "usual time": prods["usual_hour"].map(lambda h: f"{h:02d}:00"), "next due": prods["next due"],
            "auto-restock": prods["Shopper AI restocks?"],
        }).sort_values("times bought", ascending=False).style.format({"typical price": "€{:,.2f}"}),
            width="stretch", hide_index=True)
    a, b = st.columns(2)
    with a:
        st.subheader("When she shops")
        hc = pd.DataFrame({"hour": list(profile["hour_counts"]), "purchases": list(profile["hour_counts"].values())})
        st.altair_chart(alt.Chart(hc).mark_bar(color="#4c78a8").encode(
            x=alt.X("hour:O", title="Hour of day"), y="purchases:Q").properties(height=220), width="stretch")
    with b:
        st.subheader("Where her money goes")
        cs = pd.DataFrame({"category": [CATEGORY_NAMES[c] for c in profile["cat_spend"]],
                           "spend": list(profile["cat_spend"].values())})
        st.altair_chart(alt.Chart(cs).mark_bar(color="#4c78a8").encode(
            x=alt.X("spend:Q", title="Total spend (€)"), y=alt.Y("category:N", sort="-x", title=None)
        ).properties(height=220), width="stretch")

# ======================= MODEL =======================
with tab_model:
    if os.path.exists("metrics.json"):
        with open("metrics.json") as f:
            met = json.load(f)
        a, b = st.columns(2)
        a.metric("PR-AUC (test set)", f"{met['pr_auc']:.3f}")
        b.metric("ROC-AUC (test set)", f"{met['roc_auc']:.3f}")
        pol = pd.DataFrame(met["policies"])
        st.subheader("Population model: 3-way policy vs. simple rules (held-out test set)")
        st.dataframe(pol.style.format({
            "fraud_stopped_pct": "{:.1%}", "legit_challenged_pct": "{:.2%}", "legit_declined_pct": "{:.2%}",
            "total_cost_eur": "€{:,.0f}"}), width="stretch", hide_index=True)
        st.altair_chart(alt.Chart(pol).mark_bar().encode(
            x=alt.X("total_cost_eur:Q", title="Total cost: fraud losses + customer friction (€)"),
            y=alt.Y("policy:N", sort="x", title=None),
            color=alt.condition(alt.datum.policy == "3-way (ours)", alt.value("#2e9d5b"), alt.value("#9aa5b1")),
        ).properties(height=200), width="stretch")
    else:
        st.info("Run `python train.py` to train the population fraud model — results will appear here. "
                "Until then the Risk AI uses a hand-set placeholder for the population part.")
