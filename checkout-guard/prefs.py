"""Learns a consumer's preferences from their purchase history.

Used by BOTH AIs:
  - the Shopper AI uses it to know what to buy, where, how often, at what price;
  - the Risk AI uses it to ask "how typical is this purchase for *this* person?"

The Risk AI turns each factor into a likelihood ratio:
    log LR = log P(feature | fraudster) - log P(feature | this consumer)
Positive = more like fraud than like her; negative = typical for her.
"""
import numpy as np
import pandas as pd

from features import CATEGORIES, CATEGORY_NAMES

NIGHT = {22, 23, 0, 1, 2, 3, 4}
FRAUD_HOUR = {h: (0.55 / len(NIGHT) if h in NIGHT else 0.45 / (24 - len(NIGHT))) for h in range(24)}
_fc = {"shopping_net": 0.24, "grocery_pos": 0.20, "misc_net": 0.14, "shopping_pos": 0.10, "gas_transport": 0.05}
_rest = [c for c in CATEGORIES if c not in _fc]
FRAUD_CAT = {**_fc, **{c: (1 - sum(_fc.values())) / len(_rest) for c in _rest}}  # rough Sparkov fraud mix
FRAUD_AMT_MU, FRAUD_AMT_SD = np.log(250), 1.1   # fraudsters' spend: centred ~€250, wide
FRAUD_NEW_MERCHANT = 0.9                         # fraudsters rarely shop at the victim's usual merchants
CLIP = 2.0                                       # cap each factor so no single one dominates


MIN_CYCLE_DAYS = 0.5   # a "routine" product must repeat on a real cycle — a burst of purchases can't make itself routine


def routine_products(profile) -> set:
    prods = profile["products"]
    if prods.empty:
        return set()
    ok = (prods["n"] >= 3) & (prods["every_days"] >= MIN_CYCLE_DAYS)
    return set(prods.loc[ok, "product"])


def _lnpdf(x, mu, sd):
    return -0.5 * ((x - mu) / sd) ** 2 - np.log(sd * np.sqrt(2 * np.pi))


def learn_profile(hist: pd.DataFrame) -> dict:
    h = hist.copy()
    h["ts"] = pd.to_datetime(h["trans_date_trans_time"])
    h = h.sort_values("ts")
    la = np.log(h["amt"].clip(lower=0.5))
    cat_amt = {}
    for c, g in h.groupby("category"):
        lg = np.log(g["amt"].clip(lower=0.5))
        cat_amt[c] = (float(lg.mean()), max(float(lg.std(ddof=0)) if len(g) > 1 else 0.5, 0.3), len(g))

    products = []
    if "product" in h:
        for p, g in h.dropna(subset=["product"]).groupby("product"):
            gaps = g["ts"].diff().dt.total_seconds().dropna() / 86400
            products.append(dict(
                product=p, merchant=g["merchant"].mode()[0], category=g["category"].mode()[0], n=len(g),
                every_days=float(np.median(gaps)) if len(gaps) else np.nan,
                typical_price=float(g["amt"].median()), last=g["ts"].iloc[-1], usual_hour=int(g["ts"].dt.hour.median()),
                mlat=float(g["merch_lat"].iloc[-1]), mlong=float(g["merch_long"].iloc[-1]),
            ))

    has_times = bool((h["ts"].dt.strftime("%H:%M") != "12:00").mean() > 0.1)  # date-only statements are set to 12:00
    return dict(
        N=len(h), has_times=has_times,
        cat_counts=h["category"].value_counts().to_dict(),
        cat_spend=h.groupby("category")["amt"].sum().to_dict(),
        hour_counts=h["ts"].dt.hour.value_counts().reindex(range(24), fill_value=0).to_dict(),
        merchant_counts=h["merchant"].value_counts().to_dict(),
        merchant_loc=h.groupby("merchant")[["merch_lat", "merch_long"]].last().to_dict("index"),
        merchant_cat=h.groupby("merchant")["category"].agg(lambda s: s.mode()[0]).to_dict(),
        cat_merchants={c: g["merchant"].value_counts().to_dict() for c, g in h.groupby("category")},
        cat_amt=cat_amt,
        global_amt=(float(la.mean()), max(float(la.std()), 0.5)),
        products=pd.DataFrame(products),
    )


def preference_terms(prof: dict, txn: dict) -> list:
    """Per-factor log likelihood ratios (fraud vs. this consumer), with plain-English reasons."""
    cat, merchant, amt = txn["category"], txn["merchant"], float(txn["amt"])
    hour = pd.to_datetime(txn["trans_date_trans_time"]).hour
    N, K = prof["N"], len(CATEGORIES)
    nice = CATEGORY_NAMES.get(cat, cat)
    terms = []

    # 1. Category
    c = prof["cat_counts"].get(cat, 0)
    p_u = (c + 0.5) / (N + 0.5 * K)
    terms.append(dict(factor="Category", llr=np.log(FRAUD_CAT.get(cat, 0.02) / p_u),
                      reason=f"never bought {nice} before" if c == 0 else f"{nice} = {c / N:.0%} of her purchases"))

    # 2. Merchant
    mc = prof["cat_merchants"].get(cat, {})
    n_c, d_c = sum(mc.values()), len(mc)
    p_new = (d_c + 1) / (n_c + d_c + 1)      # chance she tries a new merchant in this category
    known = prof["merchant_counts"].get(merchant, 0)
    if known:
        llr = np.log((1 - FRAUD_NEW_MERCHANT) / (1 - p_new))
        reason = f"her usual merchant ({known} past purchases)"
    else:
        llr = np.log(FRAUD_NEW_MERCHANT / p_new)
        reason = "merchant she has never used"
    terms.append(dict(factor="Merchant", llr=llr, reason=reason))

    # 3. Time of day (skipped when her history only has dates, e.g. many bank statements)
    if prof.get("has_times", True):
        # neighbouring hours count too (someone who shops at 12:00 and 14:00 isn't unusual at 13:00)
        hc = sum(w * prof["hour_counts"].get((hour + d) % 24, 0) for d, w in ((-2, .1), (-1, .2), (0, .4), (1, .2), (2, .1)))
        hc = round(hc / 0.4, 1)
        p_u = (hc + 0.5) / (N + 12)
        llr = np.log(FRAUD_HOUR[hour] / p_u)
        reason = f"{hour:02d}:00 is {'a usual' if llr < 0 else 'an unusual'} time for her (~{hc:.0f} past purchases around then)"
    else:
        llr, reason = 0.0, "her bank history has no times, so time of day isn't used"
    terms.append(dict(factor="Time of day", llr=llr, reason=reason))

    # 4. Amount (her spend in this category, with a small chance of an occasional big purchase)
    x = np.log(max(amt, 0.5))
    gmu, gsd = prof["global_amt"]
    mu, sd, n = prof["cat_amt"].get(cat, (gmu, gsd, 0))
    if n >= 3:
        user = np.logaddexp(np.log(0.9) + _lnpdf(x, mu, sd), np.log(0.1) + _lnpdf(x, gmu + 1.5, 1.2))
        typical = np.exp(mu)
    else:
        user = _lnpdf(x, gmu + 0.5, gsd * 1.5)
        typical = np.exp(gmu)
    llr = _lnpdf(x, FRAUD_AMT_MU, FRAUD_AMT_SD) - user
    terms.append(dict(factor="Amount", llr=llr, reason=f"€{amt:,.2f} vs. her typical €{typical:,.0f} for {nice}"))

    for t in terms:
        t["llr"] = float(np.clip(t["llr"], -CLIP, CLIP))
    return terms
