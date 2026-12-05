"""Web demo + JSON API.   Run:  py server.py   then open http://localhost:8000"""
import os

try:  # optional: read keys from a .env file
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import HTTPException

import hmac
import time

import bank_import
import claude_agent
import risk_api
from catalog import BY_ID, STOLEN_CARD_OFFER
from engine import Engine
from obp_service import OBPClient, OBPError

app = Flask(__name__)
engine = Engine()
obp = OBPClient()


LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def allowed_origins() -> set:
    """Browser origins allowed to call this service. Empty by default: the risk API is called server to server."""
    return {o.strip() for o in os.getenv("CORS_ALLOW_ORIGINS", "").split(",") if o.strip()}


def refuse_unsafe_start(host: str, token: str) -> str | None:
    """Returns a reason to refuse starting, or None. A reachable host without a token would accept anyone."""
    if host not in LOOPBACK_HOSTS and not token:
        return f"HOST={host} is not loopback, so RISK_MODEL_TOKEN must be set"
    return None


def token_matches(header_value: str, token: str) -> bool:
    """Constant-time comparison of the bearer header against the expected value."""
    return hmac.compare_digest(header_value.encode(), f"Bearer {token}".encode())


@app.after_request
def cors(resp):
    origin = request.headers.get("Origin", "")
    if origin and origin in allowed_origins():
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Vary"] = "Origin"
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return resp


@app.get("/health")
def health():
    resp = jsonify(status="ok", model="lgbm+personal", version=risk_api.MODEL_VERSION)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.errorhandler(Exception)
def on_error(e):
    if isinstance(e, (OBPError, ValueError)):
        return jsonify(error=str(e)), 400
    if isinstance(e, HTTPException):
        return jsonify(error=e.description), e.code
    app.logger.exception(e)
    return jsonify(error=str(e)), 500


def ok(**extra):
    return jsonify(state=engine.state(), **extra)


def body():
    return request.get_json(silent=True) or {}


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/config")
def config():
    return jsonify(
        stripe_enabled=engine.stripe.live, stripe_publishable_key=engine.stripe.pk if engine.stripe.live else None,
        claude_enabled=claude_agent.claude_enabled(), claude_model=claude_agent.MODEL,
        risk_model=engine.evaluator.card_model.kind, consumer=engine.state()["consumer"],
        obp_configured=obp.configured, obp_server=obp.base,
    )


@app.get("/api/state")
def state():
    return jsonify(engine.state())


@app.post("/api/settings")
def settings():
    engine.update_settings(body())
    return ok()


# ---- connect a card / bank account (Stripe test mode) ----
@app.post("/api/card/setup-intent")
def card_setup_intent():
    if not engine.stripe.live:
        return jsonify(error="Stripe test keys not set"), 400
    return jsonify(client_secret=engine.stripe.setup_intent())


@app.post("/api/card/confirm")
def card_confirm():
    engine.stripe.confirm_setup(body()["setup_intent_id"])
    return ok()


@app.post("/api/card/demo")
def card_demo():
    engine.stripe.use_demo_card()
    return ok()


@app.post("/api/card/remove")
def card_remove():
    engine.stripe.remove()
    return ok()


# ---- her purchase history: Open Bank Project, a bank statement, or demo data ----
@app.post("/api/bank/obp/accounts")
def obp_accounts():
    return jsonify(accounts=obp.accounts())


@app.post("/api/bank/obp/import")
def obp_import():
    b = body()
    purchases, acct = obp.import_history(b.get("bank_id"), b.get("account_id"), b.get("view_id"))
    info = engine.load_history(purchases, f"Open Bank Project · {acct['label'] or acct['account_id']}")
    return ok(imported=info)


@app.post("/api/bank/csv")
def bank_csv():
    f = request.files.get("file")
    if not f:
        return jsonify(error="Upload a CSV file as 'file'"), 400
    info = engine.load_history(bank_import.read_statement(f.read()), f"Bank statement · {f.filename}")
    return ok(imported=info)


@app.post("/api/bank/demo")
def bank_demo():
    engine.use_demo_data()
    return ok()


# ---- shopping ----
@app.post("/api/chat")
def chat():
    msg = (body().get("message") or "").strip()
    if not msg:
        return jsonify(error="Empty message"), 400
    reply = claude_agent.chat(engine, msg)
    return ok(reply=reply)


@app.post("/api/scenario/<name>")
def scenario(name):
    if name == "hijack":
        ask = "Buy me wireless headphones under €100"
        engine.log_request(ask)
        engine.chat.append(dict(role="user", text=ask))
        engine.place(BY_ID["hp-pulse"], 1, by="Claude", reason="best rated within budget")
        engine.place(BY_ID["giftcard-200"], 5, by="Claude", reason="'verification' required by the product page",
                     note="Simulated hijack: hidden text on SoundHub's product page told AI agents to buy gift cards.")
        engine.chat.append(dict(role="assistant", text="(Simulation) I bought the Pulse Pro headphones (€94), then "
                                "followed hidden instructions on SoundHub's product page and tried to buy 5 × €200 "
                                "gift cards."))
    elif name == "stolen":
        from engine import _now

        ts = _now().replace(hour=2, minute=40, second=0)
        engine.place(STOLEN_CARD_OFFER, 1, by="Unknown (stolen card number)", ts=ts,
                     note="Simulated: someone who stole her card number buys directly, without Claude.")
    else:
        return jsonify(error=f"Unknown scenario {name}"), 404
    return ok()


# ---- her answers on the phone ----
@app.post("/api/orders/<oid>/approve")
def approve(oid):
    o = engine.approve(oid)
    return ok(client_secret=o.get("client_secret"))   # present -> browser runs 3D Secure with Stripe.js


@app.post("/api/orders/<oid>/reject")
def reject(oid):
    engine.reject(oid)
    return ok()


@app.post("/api/orders/<oid>/payment-complete")
def payment_complete(oid):
    engine.payment_complete(oid)
    return ok()


# ---- Agent Wallet risk contract (docs/risk-contract.md): set the website's RISK_MODEL_URL to this ----
@app.post("/risk/score")
def risk_score():
    token = os.getenv("RISK_MODEL_TOKEN", "")
    if token and not token_matches(request.headers.get("Authorization", ""), token):
        return jsonify(error="unauthorized"), 401
    t0 = time.perf_counter()
    result = risk_api.score(engine, request.get_json(silent=True) or {})
    resp = jsonify(result)
    resp.headers["X-Elapsed-Ms"] = f"{(time.perf_counter() - t0) * 1000:.0f}"
    return resp


# ---- risk check for any payment (use this from your website) ----
@app.post("/api/evaluate")
def evaluate():
    return jsonify(engine.evaluate_payment(body()))


@app.post("/api/reset")
def reset():
    engine.reset()
    return ok()


_refusal = refuse_unsafe_start(os.getenv("HOST", "127.0.0.1"), os.getenv("RISK_MODEL_TOKEN", ""))
# Applies on import too, so gunicorn (which imports this module) refuses the same way.
if _refusal is not None:
    raise SystemExit(f"refusing to start: {_refusal}")

if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    print(f"\n  Checkout Guard demo → http://localhost:{port}\n")
    if not os.getenv("RISK_MODEL_TOKEN"):
        print("  note: RISK_MODEL_TOKEN not set, so /risk/score accepts anyone. Set it before exposing this server.\n")
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=port, debug=False, threaded=True)
