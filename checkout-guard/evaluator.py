"""The Risk AI: population fraud model + the consumer's own preferences + her instructions
-> fraud probability, an amount-scaled risk score, and the cheapest action
(approve / extra check / decline)."""
import re

import numpy as np
import pandas as pd

from prefs import preference_terms, routine_products
from risk import decide

RISK_SCORE_CAP = 1000.0   # € at risk that maps to a score of 100
BASE_RATE = 0.01          # prior fraud rate before looking at anything
POP_WEIGHT = 0.5          # shrink the population model: it overlaps with the personal factors (amount, time, category)
POP_CLIP = (-2.0, 4.0)    # the population model can't vouch for a purchase that's atypical for HER

# Evidence from her instructions (log likelihood ratios). The Risk AI checks these against HER request log,
# never against what the Shopper AI claims — a hijacked shopper can't vouch for itself.
INSTRUCTION_LLR = {
    "requested": (-4.0, "matches something she explicitly asked for"),
    "routine": (-1.0, "a product she buys routinely"),
    "unrequested": (2.0, "the shopping agent bought something she never asked for and doesn't routinely buy"),
    "direct": (0.0, "not made through the Shopper AI (card used directly)"),
}


def _logit(p):
    p = float(np.clip(p, 1e-6, 1 - 1e-6))
    return np.log(p / (1 - p))


def risk_score(eur_at_risk: float) -> float:
    """0–100, log-scaled on expected € loss: €1 ≈ 10, €10 ≈ 35, €100 ≈ 67, €1000 = 100."""
    return float(np.clip(100 * np.log10(1 + eur_at_risk) / np.log10(1 + RISK_SCORE_CAP), 0, 100))


def instruction_context(profile, txn, user_requests):
    if txn.get("by", "Shopper AI") != "Shopper AI":
        return "direct"
    name = str(txn.get("product", "")).lower()
    for r in user_requests:
        words = any(re.search(r"(?<![a-z])" + re.escape(k), name) for k in r["keywords"])
        cat_ok = not r.get("categories") or txn["category"] in r["categories"]   # merchant-written names alone aren't enough
        if words and cat_ok and txn["amt"] <= r["max_amt"]:
            return "requested"
    if txn.get("product") in routine_products(profile):
        return "routine"
    return "unrequested"


class RiskEvaluator:
    def __init__(self, card_model):
        self.card_model = card_model

    def evaluate(self, all_history, profile, txn, costs, user_requests=(), trusted_ids=()):
        # 1) Population model: "how fraud-like is this, judged against all cardholders?"
        p_card, card_reasons, _ = self.card_model.score(all_history, txn)
        prior = _logit(BASE_RATE) + POP_WEIGHT * float(np.clip(_logit(p_card) - _logit(BASE_RATE), *POP_CLIP))
        # 2) Personal model: "how typical is this for HER?"
        terms = preference_terms(profile, txn)
        # 3) Her instructions
        ctx = instruction_context(profile, txn, user_requests)
        llr, why = INSTRUCTION_LLR[ctx]
        terms.append(dict(factor="Her instructions", llr=llr, reason=why))

        # 4) Burst: several unverified payments in a short time (a hijacked AI or a fraudster cashing out)
        ts = pd.to_datetime(txn["trans_date_trans_time"])
        hts = pd.to_datetime(all_history["trans_date_trans_time"])
        recent = all_history[(hts > ts - pd.Timedelta(hours=1)) & (hts <= ts) & ~all_history["trans_num"].isin(set(trusted_ids))]
        n = len(recent)
        terms.append(dict(factor="Burst of payments", llr=min(2.0, 0.5 * n),
                          reason=f"{n} other unverified payment{'s' if n != 1 else ''} in the last hour" if n else "no burst of payments"))

        z = prior + sum(t["llr"] for t in terms)
        p = float(1 / (1 + np.exp(-z)))
        amt = float(txn["amt"])
        eur_at_risk = p * amt
        decision, exp_costs = decide(p, amt, costs)

        reasons = [t["reason"] for t in sorted(terms, key=lambda t: -t["llr"]) if t["llr"] > 0.3]
        reasons += [r for r in card_reasons if "km" in r]
        reassuring = [t["reason"] for t in terms if t["llr"] < -0.3]
        return dict(
            p_card=p_card, prior_logodds=prior, p=p, eur_at_risk=eur_at_risk, score=risk_score(eur_at_risk),
            decision=decision, costs=exp_costs, terms=terms, context=ctx, reasons=reasons, reassuring=reassuring,
        )
