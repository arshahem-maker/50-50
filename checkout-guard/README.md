# Two-AI Checkout Guard

**Shopper AI** learns a consumer's habits from her purchase history and restocks her everyday items.
**Risk AI** knows the same habits and checks every card payment, choosing the cheapest action:
approve silently / extra check (3D Secure) / decline. The risk score scales with the money at stake.

## Run
    pip install -r requirements.txt
    streamlit run app.py

Works immediately: a placeholder stands in for the population fraud model until you train one.

## How the Risk AI scores a payment
Starts from a 1% prior, then adds evidence in log-odds:
1. Population fraud model (Sparkov-trained LightGBM, or placeholder), shrunk and capped so it can't vouch
   for something atypical for her
2. Personal factors, learned from HER history: category, merchant, time of day, amount
   (each a likelihood ratio: fraudster vs. her)
3. Her instructions: did she ask for this / is it routine? (checked against her own request log,
   never the Shopper AI's word)
4. Burst of unverified payments in the last hour

fraud probability -> € at risk = probability x amount -> risk score 0-100 (log-scaled, €1000+ = 100)
Decision = action with the lowest expected cost (fraud loss vs. customer friction; sliders in sidebar).

Only approved / verified payments teach the AIs (blocked ones never do), and a product only counts as
"routine" if it repeats on a real cycle, so an attacker can't train the system with a burst of purchases.

## Train the population model
1. Kaggle: "Credit Card Transactions Fraud Detection Dataset" (Kartik Shenoy) -> data/fraudTrain.csv, data/fraudTest.csv
2. python train.py  -> model.pkl + metrics.json (restart the app)

## Optional
    STRIPE_SECRET_KEY=sk_test_...   real Stripe test-mode PaymentIntents (3DS forced on "extra check")

## Files
- app.py        dashboard: live scenarios, Risk AI sandbox, learned profile, model performance
- consumer.py   synthetic consumer (Giulia, Milan) with 6 months of purchases; offers
- prefs.py      preference learning (shared by both AIs) + personal likelihood ratios
- shopper.py    Shopper AI: buying cycles -> what's due -> buys from preferred merchant; demo scenarios
- evaluator.py  Risk AI: combines everything -> probability, € at risk, score, decision
- risk.py       population model loading/scoring, cost-based 3-way decision
- features.py   features for the population model
- train.py      LightGBM + isotonic calibration on Sparkov
- payments.py   Stripe test mode
