"""Stripe, TEST MODE ONLY. Card details are collected by Stripe's Payment Element in the browser,
so this server never sees a card number. Without test keys everything is simulated."""
import os
import uuid

from consumer import CONSUMER


class StripeService:
    def __init__(self):
        self.sk = os.getenv("STRIPE_SECRET_KEY", "")
        self.pk = os.getenv("STRIPE_PUBLISHABLE_KEY", "")
        # Only test keys are accepted: this demo must never move real money.
        self.live = (self.sk.startswith("sk_test_") and self.pk.startswith("pk_test_")
                     and len(self.sk) > 20 and len(self.pk) > 20 and "..." not in self.sk + self.pk)  # not placeholders
        self.customer_id = None
        self.pm = None  # saved payment method (dict)
        if self.live:
            import stripe

            stripe.api_key = self.sk
            self.stripe = stripe

    # ---------- saved card / bank account ----------
    def card_info(self):
        if not self.pm:
            return None
        return {k: self.pm[k] for k in ("label", "type", "last4", "simulated")}

    def _customer(self):
        if not self.customer_id:
            c = self.stripe.Customer.create(name=f"{CONSUMER['name']} (demo)", metadata={"app": "checkout-guard-demo"})
            self.customer_id = c.id
        return self.customer_id

    def setup_intent(self):
        si = self.stripe.SetupIntent.create(customer=self._customer(), automatic_payment_methods={"enabled": True},
                                            usage="off_session")
        return si.client_secret

    def confirm_setup(self, setup_intent_id):
        si = self.stripe.SetupIntent.retrieve(setup_intent_id)
        if si.status != "succeeded":
            raise ValueError(f"Card setup not finished (status: {si.status})")
        pm = self.stripe.PaymentMethod.retrieve(si.payment_method)
        self.stripe.Customer.modify(self._customer(), invoice_settings={"default_payment_method": pm.id})
        if pm.type == "card":
            label, last4 = f"{pm.card.brand.title()} •••• {pm.card.last4}", pm.card.last4
        elif pm.type == "sepa_debit":
            label, last4 = f"Bank account (SEPA) •••• {pm.sepa_debit.last4}", pm.sepa_debit.last4
        else:
            label, last4 = pm.type.replace("_", " ").title(), ""
        self.pm = dict(id=pm.id, type=pm.type, label=label, last4=last4, mandate=getattr(si, "mandate", None),
                       simulated=False)

    def use_demo_card(self):
        self.pm = dict(id=None, type="card", label="Visa •••• 4242", last4="4242", mandate=None,
                       simulated=True)

    def remove(self):
        self.pm = None

    # ---------- payments ----------
    def charge(self, amount_eur, description, metadata, three_ds=False):
        """Returns {status, id, client_secret?, error?}. status: succeeded | processing | requires_action | failed | no_card"""
        if not self.pm:
            return dict(status="no_card", error="No card connected")
        if self.pm["simulated"] or not self.live:
            return dict(status="succeeded", id=f"sim_{uuid.uuid4().hex[:10]}", simulated=True)
        params = dict(
            amount=int(round(amount_eur * 100)), currency="eur", customer=self._customer(),
            payment_method=self.pm["id"], payment_method_types=[self.pm["type"]], confirm=True,
            description=description[:250], metadata={k: str(v)[:400] for k, v in metadata.items()},
        )
        if three_ds and self.pm["type"] == "card":
            # Customer is present: force a 3D Secure challenge, completed in the browser with Stripe.js
            params["payment_method_options"] = {"card": {"request_three_d_secure": "any"}}
        else:
            params["off_session"] = True  # the agent pays while she's away
            if self.pm.get("mandate"):
                params["mandate"] = self.pm["mandate"]
        try:
            pi = self.stripe.PaymentIntent.create(**params)
        except Exception as e:  # card declined, authentication required, etc.
            return dict(status="failed", error=getattr(e, "user_message", None) or str(e)[:200])
        return dict(status=pi.status, id=pi.id,
                    client_secret=pi.client_secret if pi.status == "requires_action" else None)

    def refresh(self, payment_intent_id):
        if not self.live or not payment_intent_id or payment_intent_id.startswith("sim_"):
            return dict(status="succeeded", id=payment_intent_id)
        pi = self.stripe.PaymentIntent.retrieve(payment_intent_id)
        return dict(status=pi.status, id=pi.id)
