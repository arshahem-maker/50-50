"""Core of the demo: every purchase goes through the Risk AI, then the user's autonomy and
risk-policy settings decide what happens (pay silently / pay + warn / ask to verify / ask to approve / cancel)."""
import datetime as dt
import re
import threading
import uuid

import numpy as np
import pandas as pd

from catalog import parse_budget, search_scored
from consumer import CONSUMER, MERCHANT_LOCATIONS, generate_history, make_txn
from evaluator import RiskEvaluator
from features import CATEGORY_NAMES
from prefs import learn_profile, routine_products
from risk import DEFAULT_COSTS, RiskModel
from shopper import due_items
from stripe_service import StripeService

LEVELS = [
    dict(name="Ask me every time", desc="Claude finds and proposes purchases. Nothing is paid until you approve it."),
    dict(name="Routine restocks only", desc="Claude can rebuy your usual products at a normal price (≤ 1.5× what you "
                                            "usually pay). Anything new needs your approval."),
    dict(name="Autopilot under a spend limit", desc="Claude can buy anything up to your spend limit. Bigger purchases "
                                                    "need your approval."),
    dict(name="Full autopilot", desc="Claude buys whatever you ask for. Only the fraud checks can stop a payment."),
]
DEFAULT_SETTINGS = dict(autonomy=2, spend_cap=150.0, measure="probability", warn=30.0, verify=40.0, cancel=50.0)

CONTEXT_LABEL = {
    "routine": "Claude · routine restock", "requested": "Claude · you asked for it",
    "unrequested": "Claude · you never asked for this", "direct": "Card used directly (not Claude)",
}
STATUS_LABEL = {
    "paid": "Paid", "needs_approval": "Waiting for your approval", "needs_verification": "Held: please verify",
    "verifying": "Verifying with your bank", "cancelled": "Cancelled by fraud check", "rejected": "You declined it",
    "blocked": "Blocked: you said it wasn't you", "payment_failed": "Payment failed", "no_card": "No card connected",
}
# Security fix 2: the shopping agent only learns a coarse outcome, never the fraud score or why,
# so a hijacked agent can't probe the thresholds.
STATUS_FOR_AGENT = {
    "paid": "paid", "needs_approval": "waiting for her", "needs_verification": "waiting for her",
    "verifying": "waiting for her",
}


def agent_status(status):
    return STATUS_FOR_AGENT.get(status, "not completed")
REQUEST_STOP = {
    "please", "need", "want", "find", "some", "something", "with", "that", "this", "from", "under", "below", "less",
    "than", "good", "best", "cheap", "budget", "maximum", "about", "around", "could", "would", "should", "help",
    "order", "also", "just", "really", "usual", "weekly", "restock", "time", "check", "what", "whats", "them", "they",
    "their", "have", "more", "much", "like", "into", "over", "only", "pair", "euro", "euros", "buy", "get", "me",
    "my", "for", "the", "and", "new", "it's", "it", "due", "can", "you", "your", "one", "two",
}


def _now():
    return dt.datetime.now().replace(microsecond=0)


class Engine:
    def __init__(self, model_path="model.pkl"):
        self.lock = threading.RLock()
        self.evaluator = RiskEvaluator(RiskModel(model_path))
        self.stripe = StripeService()
        self.settings = dict(DEFAULT_SETTINGS)
        self.base_history, self.data_source, self.consumer_name = None, "Demo data (Giulia, synthetic)", CONSUMER["name"]
        self.reset()

    def reset(self):
        with self.lock:
            hist = self.base_history.copy() if self.base_history is not None else generate_history(_now())
            self.all_hist = hist             # every attempt on the card
            # Security fix 1: two separate histories.
            self.trusted = hist.copy()       # Risk AI baseline: only payments she made or confirmed herself
            self.shopper_hist = hist.copy()  # Shopper's record: also what the agent bought (to know what's due)
            self.orders, self.notifications, self.requests, self.chat, self.api_log = [], [], [], [], []
            self._profile_cache = (None, None)

    # ---------------- where her history comes from ----------------
    def load_history(self, purchases: pd.DataFrame, source: str, name="you"):
        """Replace the demo history with real bank data (Open Bank Project or a statement CSV)."""
        if len(purchases) < 10:
            raise ValueError(f"Only {len(purchases)} purchases found: need at least 10 to learn habits.")
        p = purchases.copy()
        if (p["date"].dt.strftime("%H:%M:%S") == "00:00:00").all():   # dates only: park at midday
            p["date"] = p["date"] + pd.Timedelta(hours=12)
        # move whole days so the newest purchase was yesterday (keeps weekdays' rhythm and times of day)
        shift = pd.Timedelta(days=((_now() - dt.timedelta(days=1)).date() - p["date"].max().date()).days)
        rows = [make_txn(r.merchant, r.merchant, r.category, float(r.amount), CONSUMER["lat"], CONSUMER["long"],
                         (r.date + shift).to_pydatetime().replace(microsecond=0), trans_num=f"b{i}")
                for i, r in enumerate(p.itertuples(index=False))]
        hist = pd.DataFrame(rows).sort_values("trans_date_trans_time").reset_index(drop=True)
        with self.lock:
            self.base_history, self.data_source, self.consumer_name = hist, source, name
            self.reset()
        return dict(purchases=len(hist), merchants=int(hist["merchant"].nunique()),
                    months=round((p["date"].max() - p["date"].min()).days / 30.4, 1))

    def use_demo_data(self):
        with self.lock:
            self.base_history, self.data_source, self.consumer_name = None, "Demo data (Giulia, synthetic)", CONSUMER["name"]
            self.reset()

    # ---------------- settings ----------------
    def update_settings(self, s: dict):
        with self.lock:
            cur = dict(self.settings)
            if "autonomy" in s:
                cur["autonomy"] = int(np.clip(int(s["autonomy"]), 0, 3))
            if "spend_cap" in s:
                cur["spend_cap"] = float(np.clip(float(s["spend_cap"]), 0, 10000))
            if s.get("measure") in ("probability", "score"):
                cur["measure"] = s["measure"]
            for k in ("warn", "verify", "cancel"):
                if k in s:
                    cur[k] = float(np.clip(float(s[k]), 0, 100))
            cur["warn"], cur["verify"], cur["cancel"] = sorted([cur["warn"], cur["verify"], cur["cancel"]])
            self.settings = cur
            return cur

    # ---------------- what the AIs know about her ----------------
    def profile(self):
        """What the Risk AI knows about her (trusted history only), cached between payments."""
        key = (len(self.trusted), self.trusted["trans_num"].iloc[-1] if len(self.trusted) else None)
        if self._profile_cache[0] != key:
            self._profile_cache = (key, learn_profile(self.trusted))
        return self._profile_cache[1]

    risk_profile = profile

    def preferences(self):
        """What the Shopper knows: her routine plus what it already bought for her."""
        now = _now()
        prof = learn_profile(self.shopper_hist)
        prods = prof["products"]
        if prods.empty:
            return []
        due = set(due_items(prof, now)["product"])
        out = []
        for _, r in prods[prods["product"].isin(routine_products(prof))].sort_values("n", ascending=False).iterrows():
            out.append(dict(
                product=r["product"], usual_merchant=r["merchant"], typical_price=round(float(r["typical_price"]), 2),
                every_days=round(float(r["every_days"]), 1), times_bought=int(r["n"]),
                last_bought_days_ago=round((pd.Timestamp(now) - r["last"]).total_seconds() / 86400, 1),
                due_now=r["product"] in due, agent_may_restock=r["category"] in ("grocery_net", "personal_care"),
            ))
        return out

    def log_request(self, text: str):
        """Her own words are the source of truth for 'did she ask for this?' — never the agent's."""
        kws = [w for w in re.findall(r"[a-zà-ú]+", text.lower()) if len(w) > 3 and w not in REQUEST_STOP]
        budget = parse_budget(text)
        hits = search_scored(text)
        cats = sorted({o["category"] for s, o in hits if s == hits[0][0]}) if hits else []   # fix 3
        if kws:
            with self.lock:
                self.requests.append(dict(keywords=kws, max_amt=budget if budget else float("inf"), text=text,
                                          categories=cats))
                self.requests = self.requests[-20:]

    # ---------------- the pipeline ----------------
    def place(self, offer, qty=1, by="Claude", reason="", ts=None, note=None):
        with self.lock:
            base = ts or _now()
            return [self._process(offer, by, reason, base + dt.timedelta(seconds=20 * i), note)
                    for i in range(int(np.clip(qty, 1, 10)))]

    def risk_action(self, p, score):
        s = self.settings
        value = p * 100 if s["measure"] == "probability" else score
        if value >= s["cancel"]:
            return "cancel", value
        if value >= s["verify"]:
            return "verify", value
        if value >= s["warn"]:
            return "warn", value
        return "none", value

    def _needs_approval(self, offer, ctx, prof):
        lvl = self.settings["autonomy"]
        if lvl == 0:
            return True
        if lvl == 1:
            if ctx != "routine":
                return True
            prods = prof["products"]
            typical = prods.loc[prods["product"] == offer["name"], "typical_price"]
            return typical.empty or offer["price"] > 1.5 * float(typical.iloc[0])
        if lvl == 2:
            return offer["price"] > self.settings["spend_cap"]
        return False

    def _evaluate(self, offer, by, ts):
        txn = make_txn(offer["name"], offer["merchant"], offer["category"], offer["price"], offer["mlat"],
                       offer["mlong"], ts, trans_num="o" + uuid.uuid4().hex[:9])
        txn["by"] = "Shopper AI" if by == "Claude" else by
        prof = self.profile()
        # For the burst check, paid purchases she asked for (or routine restocks) aren't suspicious activity.
        # They still never enter the Risk AI's baseline (security fix 1).
        ok_ids = set(self.trusted["trans_num"]) | {o["id"] for o in self.orders if o["status"] == "paid"
                                                   and o["context"] in ("routine", "requested")}
        r = self.evaluator.evaluate(self.all_hist, prof, txn, DEFAULT_COSTS, self.requests, ok_ids)
        return txn, prof, r

    def _process(self, offer, by, reason, ts, note):
        txn, prof, r = self._evaluate(offer, by, ts)
        action, value = self.risk_action(r["p"], r["score"])
        approval = by == "Claude" and self._needs_approval(offer, r["context"], prof)
        o = dict(
            id=txn["trans_num"], txn=txn, item=offer["name"], merchant=offer["merchant"],
            category=CATEGORY_NAMES.get(offer["category"], offer["category"]), amount=float(offer["price"]), time=ts,
            by=by, reason=reason, note=note, context=r["context"], p=float(r["p"]), score=float(r["score"]),
            eur_at_risk=float(r["eur_at_risk"]), measure=self.settings["measure"], measure_value=float(value),
            thresholds={k: self.settings[k] for k in ("warn", "verify", "cancel")}, risk_action=action,
            needs_approval=approval, reasons=r["reasons"], reassuring=r["reassuring"], factors=self._factors(r),
            payment=None, status=None, error=None,
        )
        self.all_hist = pd.concat([self.all_hist, pd.DataFrame([txn])], ignore_index=True)
        self.orders.append(o)
        who = "Claude" if by == "Claude" else "Someone"
        top = r["reasons"][0] if r["reasons"] else "unusual for you"

        if action == "cancel":
            o["status"] = "cancelled"
            last = self.notifications[-1] if self.notifications else None
            if last and last["kind"] == "blocked" and last.get("merchant") == o["merchant"]:  # group repeat attempts
                last["count"] = last.get("count", 1) + 1
                last["title"] = f"{last['count']} orders cancelled"
                last["body"] = (f"We stopped {last['count']} attempts to pay €{o['amount']:,.2f} at {o['merchant']} "
                                f"({o['item']}). Fraud risk up to {o['p']:.0%}: {top}.")
                last["time"] = _now().strftime("%H:%M")
                return o
            self._notify(o, "blocked", "Order cancelled",
                         f"We stopped {who.lower() if who == 'Someone' else who} paying €{o['amount']:,.2f} at "
                         f"{o['merchant']} ({o['item']}). Fraud risk {o['p']:.0%}: {top}.")
        elif action == "verify":
            o["status"] = "needs_verification"
            self._notify(o, "verify", "Was this you?",
                         f"{who} is trying to pay €{o['amount']:,.2f} at {o['merchant']} for {o['item']}. "
                         f"Fraud risk {o['p']:.0%}: {top}.")
        elif approval:
            o["status"] = "needs_approval"
            why = "it's over your spend limit" if self.settings["autonomy"] == 2 else "your autonomy setting asks you first"
            warn = f" ⚠️ Risk {o['p']:.0%}: {top}." if action == "warn" else ""
            self._notify(o, "approval", "Approve this purchase?",
                         f"Claude wants to buy {o['item']} for €{o['amount']:,.2f} from {o['merchant']} — {why}.{warn}")
        else:
            self._pay(o, three_ds=False)
            if action == "warn" and o["status"] == "paid":
                self._notify(o, "warn", "Heads-up on a payment",
                             f"{who} paid €{o['amount']:,.2f} at {o['merchant']} ({o['item']}). Fraud risk "
                             f"{o['p']:.0%}: {top}. Not you? Tell us.")
        return o

    def _pay(self, o, three_ds, confirmed=False):
        res = self.stripe.charge(o["amount"], f"{o['item']} — {o['merchant']}",
                                 dict(order_id=o["id"], fraud_probability=f"{o['p']:.3f}",
                                      risk_score=f"{o['score']:.0f}", made_by=o["by"]), three_ds=three_ds)
        o["payment"] = {k: res.get(k) for k in ("id", "status", "simulated")}
        if res["status"] in ("succeeded", "processing"):
            self._mark_paid(o, confirmed)
        elif res["status"] == "requires_action":
            o["status"] = "verifying"
            o["client_secret"] = res["client_secret"]
        elif res["status"] == "no_card":
            o["status"] = "no_card"
            self._notify(o, "info", "Connect a card", "Claude tried to pay but no card is connected yet.")
        else:
            o["status"], o["error"] = "payment_failed", res.get("error")
            self._notify(o, "info", "Payment failed", f"{o['item']} (€{o['amount']:,.2f}): {res.get('error')}")

    def _mark_paid(self, o, confirmed=False):
        """Security fix 1: the agent's own purchases never teach the Risk AI what's 'normal' for her.
        Only payments she confirmed herself do. The Shopper still records what it bought."""
        o["status"] = "paid"
        row = pd.DataFrame([o["txn"]])
        if o["by"] == "Claude" or confirmed:
            self.shopper_hist = pd.concat([self.shopper_hist, row], ignore_index=True)
        if confirmed:
            self.trusted = pd.concat([self.trusted, row], ignore_index=True)

    # ---------------- her responses on the phone ----------------
    def _get(self, oid):
        for o in self.orders:
            if o["id"] == oid:
                return o
        raise KeyError(f"No order {oid}")

    def approve(self, oid):
        with self.lock:
            o = self._get(oid)
            if o["status"] in ("needs_approval", "needs_verification"):
                self._pay(o, three_ds=o["status"] == "needs_verification", confirmed=True)
            return o

    def reject(self, oid):
        with self.lock:
            o = self._get(oid)
            if o["status"] == "needs_approval":
                o["status"] = "rejected"
            elif o["status"] in ("needs_verification", "verifying"):
                o["status"] = "blocked"
                self._notify(o, "info", "Card protected", "Thanks. We blocked that payment. If you didn't share your "
                                                          "card details, consider replacing your card.")
            return o

    def payment_complete(self, oid):
        """Called after the browser finishes the 3D Secure step."""
        with self.lock:
            o = self._get(oid)
            res = self.stripe.refresh((o.get("payment") or {}).get("id"))
            o["payment"]["status"] = res["status"]
            o.pop("client_secret", None)
            if res["status"] in ("succeeded", "processing"):
                self._mark_paid(o, confirmed=True)
            else:
                o["status"], o["error"] = "payment_failed", f"Verification not completed ({res['status']})"
            return o

    def log_api(self, req, name, amount, result):
        tier = "blocked" if result["score"] >= 0.8 else "one-tap" if result["score"] >= 0.35 else "ok"
        with self.lock:
            self.api_log.append(dict(time=_now().strftime("%H:%M:%S"), action=req.get("action"), name=name,
                                     amount=amount, score=result["score"], reasons=result["reasons"], tier=tier))
            self.api_log = self.api_log[-30:]

    def _notify(self, o, kind, title, body):
        self.notifications.append(dict(id=uuid.uuid4().hex[:8], time=_now().strftime("%H:%M"), kind=kind,
                                       title=title, body=body, order_id=o["id"] if o else None,
                                       merchant=o["merchant"] if o else None))

    # ---------------- risk check for any payment (for the website) ----------------
    def evaluate_payment(self, d: dict):
        prof = self.profile()
        merchant = d.get("merchant", "Unknown merchant")
        if merchant in prof["merchant_loc"]:
            loc = prof["merchant_loc"][merchant]
            mlat, mlong = loc["merch_lat"], loc["merch_long"]
        else:
            mlat, mlong = MERCHANT_LOCATIONS.get(d.get("city", "Milan"), MERCHANT_LOCATIONS["Milan"])
        ts = _now()
        if d.get("hour") is not None:
            ts = ts.replace(hour=int(d["hour"]), minute=0)
        offer = dict(name=d.get("item", "Custom payment"), merchant=merchant, category=d.get("category", "shopping_net"),
                     price=float(d.get("amount", 50)), mlat=mlat, mlong=mlong)
        with self.lock:
            _, prof, r = self._evaluate(offer, d.get("by", "Claude"), ts)
            action, value = self.risk_action(r["p"], r["score"])
            return dict(fraud_probability=r["p"], risk_score=r["score"], eur_at_risk=r["eur_at_risk"],
                        action=action, measure_value=value, made_by=CONTEXT_LABEL[r["context"]],
                        reasons=r["reasons"], reassuring=r["reassuring"], factors=self._factors(r),
                        needs_approval=d.get("by", "Claude") == "Claude" and self._needs_approval(offer, r["context"], prof))

    # ---------------- serialisation ----------------
    @staticmethod
    def _factors(r):
        rows = [dict(factor="Population fraud model", llr=round(float(r["prior_logodds"] - np.log(0.01 / 0.99)), 2),
                     reason=f"model trained on all cardholders says {r['p_card']:.1%}")]
        rows += [dict(factor=t["factor"], llr=round(float(t["llr"]), 2), reason=t["reason"]) for t in r["terms"]]
        return rows

    @staticmethod
    def public(o):
        keys = ("id", "item", "merchant", "category", "amount", "by", "reason", "note", "p", "score", "eur_at_risk",
                "measure", "measure_value", "thresholds", "risk_action", "needs_approval", "reasons", "reassuring",
                "factors", "payment", "status", "error")
        d = {k: o.get(k) for k in keys}
        d.update(time=o["time"].strftime("%d %b %H:%M"), made_by=CONTEXT_LABEL[o["context"]],
                 status_label=STATUS_LABEL.get(o["status"], o["status"]))
        return d

    def state(self):
        with self.lock:
            pending = {o["id"] for o in self.orders if o["status"] in ("needs_approval", "needs_verification", "verifying")}
            notes = [dict(n, actionable=n["order_id"] in pending) for n in reversed(self.notifications)]
            paid = [o for o in self.orders if o["status"] == "paid"]
            stopped = [o for o in self.orders if o["status"] in ("cancelled", "blocked")]
            return dict(
                consumer=self.consumer_name, settings=self.settings,
                bank=dict(source=self.data_source, purchases=int(len(self.trusted)),
                          merchants=int(self.trusted["merchant"].nunique())), levels=LEVELS, card=self.stripe.card_info(),
                orders=[self.public(o) for o in reversed(self.orders)], notifications=notes, chat=self.chat[-40:],
                api_log=list(reversed(self.api_log)),
                preferences=self.preferences(),
                stats=dict(paid=len(paid), paid_eur=sum(o["amount"] for o in paid), stopped=len(stopped),
                           stopped_eur=sum(o["amount"] for o in stopped), pending=len(pending)),
            )
