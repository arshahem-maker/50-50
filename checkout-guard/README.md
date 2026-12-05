# Checkout Guard: AI shopping with fraud protection

Claude shops for the user with their saved card. Every payment goes through a **Risk AI** that knows the
user's habits. The user's own settings then decide what happens:

| Setting                     | What it controls                                                                                                                                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Autonomy** (4 levels)     | Whether Claude may pay on its own: _ask me every time_ → _routine restocks only_ → _anything under my spend limit_ → _full autopilot_                                                                                        |
| **Risk policy** (3 sliders) | What happens at each level of risk: **warn me by text** at X, **ask me to verify** at Y, **cancel the order** at Z. Measured as fraud probability, or as the risk score (probability × amount, so the money at stake counts) |

Decision order for every payment: **cancel** (risk ≥ Z) → **hold and ask "was this you?"** (≥ Y) →
**ask for approval** (over the autonomy setting) → **pay**, plus a warning text if risk ≥ X.

## Run it (Windows PowerShell)

```powershell
cd checkout-guard
py -m pip install -r requirements.txt
copy .env.example .env        # optional: add Stripe test keys / Anthropic key
py server.py                  # open http://localhost:8000
```

Everything works without keys: a demo card stands in for Stripe and a built-in agent stands in for Claude.

- **Stripe (test mode only):** put `sk_test_…` and `pk_test_…` in `.env`. The card or bank form is Stripe's own
  Payment Element, so card numbers never touch our server. Use test card `4242 4242 4242 4242`, any future date, any CVC.
  "Yes, it's me" on a held payment triggers a real Stripe 3D Secure challenge. Live keys are refused on purpose.
- **Claude:** put `ANTHROPIC_API_KEY` in `.env`. Claude gets three tools: `get_preferences`, `search_catalog`,
  `place_order`. It never pays directly: `place_order` goes through the risk pipeline.

## Purchase history: where the AIs learn her habits

Panel **2 · Load purchase history** on the page (or the API below) switches between:

| Source                  | What it is                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Demo data** (default) | Synthetic "Giulia", 6 months, tuned for the demo script                                                                                                                                                                                                                                                                                                    |
| **Open Bank Project**   | Logs in with DirectLogin, finds the account with the most spending, pulls its transactions through the real OBP API, and turns outgoing payments into purchase history. Set the `OBP_*` values in `.env`, then test with `py obp_service.py`                                                                                                               |
| **Bank statement CSV**  | Upload an export from your bank (Revolut, Italian/UK/German banks: `;` or `,`, decimal commas, signed amount or debit/credit columns, dates with or without times). Most realistic option. The file is read on this computer only, so never commit it. Try `sample_data/example_statement_revolut_style.csv` (synthetic, realistic Milan-student spending) |

Imported payments are categorised by merchant keywords (Esselunga → groceries, Glovo → food, ATM → transport …) and
shifted so the newest is "yesterday". If the statement has no times, the time-of-day check is switched off.

## Demo script

1. Connect the card.
2. **Weekly restock** → routine items paid silently.
3. **Laptop under €1,500** → over the €150 spend limit → approval request on the phone.
4. **Simulate hijacked agent** → headphones paid; 5 gift cards cancelled (hidden text on a product page).
5. **Simulate stolen card** → €899 at 02:40 from a US site → cancelled.
6. Move the sliders and repeat: e.g. cancel at 100% turns the stolen card into a "Was this you?" text.

## API (for the website)

All endpoints return JSON. CORS is open, so the website can call them from another origin. Most POSTs return `{state}`
(the full app state: settings, card, orders, notifications, chat, preferences, stats).

| Method & path                            | Body                                                                                | Does                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/config`                        |                                                                                     | Which services are live (Stripe, Claude), publishable key                                                                |
| `GET /api/state`                         |                                                                                     | Everything the UI shows                                                                                                  |
| `POST /api/settings`                     | `{autonomy 0-3, spend_cap €, measure "probability"\|"score", warn, verify, cancel}` | Update any subset                                                                                                        |
| `POST /api/card/setup-intent`            |                                                                                     | Stripe SetupIntent `client_secret` for the Payment Element                                                               |
| `POST /api/card/confirm`                 | `{setup_intent_id}`                                                                 | Save the card after `stripe.confirmSetup`                                                                                |
| `POST /api/card/demo`                    |                                                                                     | Use the simulated demo card                                                                                              |
| `POST /api/chat`                         | `{message}`                                                                         | Claude shops → `{reply, state}`                                                                                          |
| `POST /api/scenario/hijack` \| `/stolen` |                                                                                     | Demo attacks                                                                                                             |
| `POST /api/orders/<id>/approve`          |                                                                                     | User says yes. If `client_secret` comes back, run `stripe.handleNextAction({clientSecret})` then call `payment-complete` |
| `POST /api/orders/<id>/reject`           |                                                                                     | User says no / "not me"                                                                                                  |
| `POST /api/orders/<id>/payment-complete` |                                                                                     | Finish after 3D Secure                                                                                                   |
| `POST /api/bank/obp/accounts`            |                                                                                     | List the OBP user's accounts                                                                                             |
| `POST /api/bank/obp/import`              | `{bank_id?, account_id?, view_id?}`                                                 | Import OBP transactions as her history                                                                                   |
| `POST /api/bank/csv`                     | multipart `file`                                                                    | Import a bank-statement CSV                                                                                              |
| `POST /api/bank/demo`                    |                                                                                     | Back to the demo data                                                                                                    |
| `POST /api/evaluate`                     | `{merchant, amount, category, city, hour, by: "Claude"\|"Unknown"}`                 | Risk check for any payment, without paying                                                                               |
| `POST /api/reset`                        |                                                                                     | Fresh demo                                                                                                               |

Example: `curl -X POST localhost:8000/api/evaluate -H "Content-Type: application/json" -d "{\"merchant\":\"TechDeals\",\"amount\":900,\"city\":\"New York\",\"hour\":3,\"by\":\"Unknown\"}"`

## How the Risk AI scores a payment

Starts from a 1% prior, then adds evidence in log-odds: a population fraud model (`train.py`, Sparkov dataset), her
personal habits (category, merchant, time of day, amount, each a likelihood ratio _fraudster vs. her_), her own
instructions (did she ask for it? is it routine? checked against what she typed, never what the agent claims), and
bursts of unverified payments. Only her agent's payments, or ones she confirmed herself, teach the system.
A burst of purchases can't make itself "routine".

## Files

| File                                                 | Role                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `server.py`                                          | Flask web app + API                                                                   |
| `templates/`, `static/`                              | The demo page (plain HTML/CSS/JS)                                                     |
| `engine.py`                                          | Pipeline: risk check → autonomy → risk policy → pay / text / hold / cancel            |
| `claude_agent.py`                                    | Claude tool-use agent + offline fallback                                              |
| `stripe_service.py`                                  | Stripe test-mode card setup, off-session payments, 3D Secure                          |
| `catalog.py`                                         | Demo shop (one product page hides a prompt injection)                                 |
| `evaluator.py`, `prefs.py`, `risk.py`, `features.py` | Risk AI                                                                               |
| `consumer.py`, `shopper.py`                          | Demo consumer (Giulia, Milan) and routine learning                                    |
| `obp_service.py`                                     | Open Bank Project client (DirectLogin, accounts, transactions)                        |
| `bank_import.py`                                     | Bank-statement CSV reader, merchant cleaning, categoriser                             |
| `train.py`                                           | Train the population model: `data/fraudTrain.csv`, `data/fraudTest.csv` → `model.pkl` |
| `app.py`                                             | Streamlit analysis dashboard (`py -m streamlit run app.py`)                           |

## Demo limits

- Single user, kept in memory: restarting the server resets it.
- Text messages are shown on the on-screen phone. Real SMS would need e.g. Twilio.
- The Stripe calls were tested against a stand-in, not Stripe's servers. Do one full run with your test keys before presenting.
