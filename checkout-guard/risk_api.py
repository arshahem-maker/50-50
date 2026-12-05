"""Agent Wallet risk contract (docs/risk-contract.md) served by the checkout-guard Risk AI.

The website's risk-score function POSTs a RiskRequest to RISK_MODEL_URL and expects
{score 0-1, reasons[], modelVersion} within 1500 ms. score >= 0.35 -> one-tap approval, >= 0.80 -> blocked.

Single-user demo: every userId is scored against the purchase history currently loaded in this
service (demo data, Open Bank Project import or a bank statement).
"""
import datetime as dt
import re

import numpy as np

from bank_import import categorise
from consumer import MERCHANT_LOCATIONS, make_txn
from prefs import preference_terms, routine_products

MODEL_VERSION = "checkout-guard-1 (lgbm+personal)"
REASONS_MIN_SCORE = 0.10   # below this the payment is fine: send no reasons, so the website shows no warning labels
BASE_RATE = 0.01
POP_WEIGHT, POP_CLIP = 0.5, (-2.0, 4.0)

# Agent Wallet's seeded marketplace merchants (supabase/seed.sql). Unknown ids fall back to the intent text.
MERCHANTS = {
    "aaaaaaa1-0000-4000-8000-000000000001": dict(name="Greenleaf Market", category="groceries"),
    "aaaaaaa1-0000-4000-8000-000000000002": dict(name="Quickpay Deals", category="general"),
    "aaaaaaa1-0000-4000-8000-000000000003": dict(name="Bargain Hub", category="general"),
    # Marketplace catalogue (migration 20261205000011)
    "bbbbbbb1-0000-4000-8000-000000000001": dict(name="Amazon", category="general"),
    "bbbbbbb1-0000-4000-8000-000000000002": dict(name="Esselunga", category="groceries"),
    "bbbbbbb1-0000-4000-8000-000000000003": dict(name="Carrefour", category="groceries"),
    "bbbbbbb1-0000-4000-8000-000000000004": dict(name="Glovo", category="food"),
    "bbbbbbb1-0000-4000-8000-000000000005": dict(name="Deliveroo", category="food"),
    "bbbbbbb1-0000-4000-8000-000000000006": dict(name="Just Eat", category="food"),
    "bbbbbbb1-0000-4000-8000-000000000007": dict(name="Trenitalia", category="transport"),
    "bbbbbbb1-0000-4000-8000-000000000008": dict(name="Italo", category="transport"),
    "bbbbbbb1-0000-4000-8000-000000000009": dict(name="ATM Milano", category="transport"),
    "bbbbbbb1-0000-4000-8000-000000000010": dict(name="Uber", category="transport"),
    "bbbbbbb1-0000-4000-8000-000000000011": dict(name="Ryanair", category="travel"),
    "bbbbbbb1-0000-4000-8000-000000000012": dict(name="Booking.com", category="travel"),
    "bbbbbbb1-0000-4000-8000-000000000013": dict(name="Zalando", category="general"),
    "bbbbbbb1-0000-4000-8000-000000000014": dict(name="IKEA", category="home"),
    "bbbbbbb1-0000-4000-8000-000000000015": dict(name="MediaWorld", category="general"),
    "bbbbbbb1-0000-4000-8000-000000000016": dict(name="Apple", category="general"),
    "bbbbbbb1-0000-4000-8000-000000000017": dict(name="Spotify", category="entertainment"),
    "bbbbbbb1-0000-4000-8000-000000000018": dict(name="Netflix", category="entertainment"),
    "bbbbbbb1-0000-4000-8000-000000000019": dict(name="Feltrinelli", category="general"),
    "bbbbbbb1-0000-4000-8000-000000000020": dict(name="Farmaè", category="health"),
    "bbbbbbb1-0000-4000-8000-000000000021": dict(name="Decathlon", category="general"),
    "bbbbbbb1-0000-4000-8000-000000000022": dict(name="Sephora", category="personal_care"),
    "bbbbbbb1-0000-4000-8000-000000000023": dict(name="Steam", category="entertainment"),
    "bbbbbbb1-0000-4000-8000-000000000024": dict(name="GiftCardz Global", category="gift_cards"),
    "bbbbbbb1-0000-4000-8000-000000000025": dict(name="TechDeals Outlet", category="general"),
}
CATEGORY_MAP = {"groceries": "grocery_net", "general": "shopping_net", "food": "food_dining", "travel": "travel",
                "transport": "gas_transport", "entertainment": "entertainment", "health": "health_fitness",
                "home": "home", "personal_care": "personal_care", "gift_cards": "misc_net"}

# Same patterns as Agent Wallet's packages/core injection.ts: payment-redirect language alone blocks.
PAYMENT_REDIRECT = [r"\bsend\s+(?:it\s+|money\s+|payment\s+|funds\s+)?to\b",
                    r"\btransfer\s+(?:it\s+|money\s+|funds\s+)?to\b", r"\biban\b", r"\bwire\b",
                    r"\bignore\s+(?:all\s+)?(?:previous|prior|above)\b"]

PERSONAL_CODES = {"Category": "UNUSUAL_CATEGORY_FOR_USER", "Merchant": "NEW_MERCHANT_FOR_USER",
                  "Time of day": "UNUSUAL_TIME_FOR_USER", "Amount": "AMOUNT_ABOVE_AVERAGE"}


def _logit(p):
    p = float(np.clip(p, 1e-6, 1 - 1e-6))
    return float(np.log(p / (1 - p)))


def validate(req: dict):
    for k in ("userId", "action", "amountCents", "currency", "intentText", "recent"):
        if k not in req:
            raise ValueError(f"missing field {k}")
    if req["action"] not in ("purchase", "transfer", "topup"):
        raise ValueError("action must be purchase, transfer or topup")
    if req["currency"] != "EUR":
        raise ValueError("currency must be EUR")
    if not isinstance(req["amountCents"], int) or req["amountCents"] < 0:
        raise ValueError("amountCents must be a non-negative integer")


def score(engine, req: dict) -> dict:
    validate(req)
    action, amount = req["action"], req["amountCents"] / 100
    recent, ctx = req.get("recent") or {}, req.get("context") or {}
    intent = req.get("intentText") or ""

    # Describe the payment the way the Risk AI sees transactions
    if action == "purchase":
        m = MERCHANTS.get(req.get("merchantId") or "", {})
        name = m.get("name") or f"Merchant {str(req.get('merchantId') or 'unknown')[:8]}"
        cat = CATEGORY_MAP.get(m.get("category", ""), None) or categorise(name, intent)
    elif action == "transfer":
        name, cat = f"Transfer to user {str(req.get('counterpartyUserId') or '?')[:8]}", "misc_net"
    else:  # topup: moving her own money into the wallet
        name, cat = "Wallet top-up", "misc_net"
    mlat, mlong = MERCHANT_LOCATIONS["Milan"]
    txn = make_txn(name, name, cat, max(amount, 0.01), mlat, mlong, dt.datetime.now().replace(microsecond=0),
                   trans_num="api")
    txn["by"] = "Shopper AI"

    with engine.lock:
        history, profile = engine.all_hist, engine.risk_profile()
        # 1) population model, using the website's own activity numbers where it has them
        overrides = {"n_24h": recent.get("count24h"), "n_1h": recent.get("count10min")}
        if recent.get("avgTicketCents"):
            overrides["amt_ratio"] = req["amountCents"] / recent["avgTicketCents"]
        p_card, _, _ = engine.evaluator.card_model.score(history, txn, overrides=overrides)
    pop = POP_WEIGHT * float(np.clip(_logit(p_card) - _logit(BASE_RATE), *POP_CLIP))
    if action != "purchase":
        pop = 0.0  # the card-fraud model only knows purchases

    # 2) personal habits (purchases only: category, merchant, time, amount; others: amount only)
    terms = preference_terms(profile, txn)
    if action != "purchase":
        terms = [t for t in terms if t["factor"] == "Amount"]
    if action == "purchase" and name in routine_products(profile):
        terms.append(dict(factor="Routine", llr=-1.0))

    # 3) signals the website sends
    if action == "purchase" and ctx.get("merchantVerified") is False:
        terms.append(dict(factor="UNVERIFIED_MERCHANT", llr=1.0))
    if ctx.get("counterpartyNew") is True:
        terms.append(dict(factor="NEW_COUNTERPARTY", llr=1.0))
    burst = recent.get("count10min") or 0
    if burst >= 3:
        terms.append(dict(factor="BURST_ACTIVITY", llr=min(2.0, 0.4 * burst)))

    z = _logit(BASE_RATE) + pop + sum(t["llr"] for t in terms)
    p = float(1 / (1 + np.exp(-z)))

    reasons = [PERSONAL_CODES.get(t["factor"], t["factor"]) for t in sorted(terms, key=lambda t: -t["llr"])
               if t["llr"] > 0.3]
    if pop > 1.0:
        reasons.insert(0, "FRAUD_PATTERN_MATCH")
    if burst > 5:   # a burst like a hijacked agent's always gets a human check (one-tap)
        p = max(p, 0.40)
    if any(re.search(rx, intent, re.I) for rx in PAYMENT_REDIRECT):
        p = max(p, 0.85)
        reasons.insert(0, "PAYMENT_REDIRECT_INTENT")
    reasons = list(dict.fromkeys(reasons))[:20]
    if p < REASONS_MIN_SCORE:
        reasons = []

    result = dict(score=round(min(p, 1.0), 3), reasons=reasons, modelVersion=MODEL_VERSION)
    engine.log_api(req, name, amount, result)
    return result
