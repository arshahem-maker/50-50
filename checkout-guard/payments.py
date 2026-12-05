"""Stripe test-mode checkout. Without STRIPE_SECRET_KEY it just simulates."""
import os


def charge(amount_eur: float, decision: str, p: float, description: str) -> str:
    if decision == "decline":
        return "blocked before payment"
    key = os.getenv("STRIPE_SECRET_KEY", "")
    if not key.startswith("sk_test_"):
        return "simulated (no Stripe key)"
    import stripe

    stripe.api_key = key
    try:
        pi = stripe.PaymentIntent.create(
            amount=int(round(amount_eur * 100)),
            currency="eur",
            payment_method="pm_card_visa",
            payment_method_types=["card"],
            payment_method_options={"card": {
                # 'any' forces a 3D Secure challenge; 'automatic' lets Stripe decide
                "request_three_d_secure": "any" if decision == "challenge" else "automatic",
            }},
            confirm=True,
            description=description,
            metadata={"risk_score": f"{p:.3f}", "decision": decision},
        )
        return f"{pi.status} · {pi.id}"
    except Exception as e:
        return f"Stripe error: {str(e)[:80]}"
