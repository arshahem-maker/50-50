"""Service contract tests for the checkout-guard risk API. Run with: pytest -q (from checkout-guard/)."""
import importlib
import json
import os

import pytest

import risk_api

VALID = {
    "userId": "11111111-1111-4111-8111-111111111111",
    "agentId": "22222222-2222-4222-8222-222222222222",
    "action": "purchase",
    "amountCents": 2500,
    "currency": "EUR",
    "merchantId": "aaaaaaa1-0000-4000-8000-000000000001",
    "intentText": "weekly groceries",
    "recent": {"count24h": 1, "sum24hCents": 2000, "avgTicketCents": 2000, "count10min": 0},
}


@pytest.fixture()
def server(monkeypatch):
    monkeypatch.delenv("RISK_MODEL_TOKEN", raising=False)
    monkeypatch.delenv("CORS_ALLOW_ORIGINS", raising=False)
    import server

    importlib.reload(server)
    server.app.config["TESTING"] = True
    return server


def test_health_is_open_and_not_cached(server, monkeypatch):
    monkeypatch.setenv("RISK_MODEL_TOKEN", "t" * 32)
    resp = server.app.test_client().get("/health")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["status"] == "ok"
    assert body["version"] == risk_api.MODEL_VERSION
    assert resp.headers["Cache-Control"] == "no-store"


def test_score_rejects_missing_token_when_token_is_set(server, monkeypatch):
    monkeypatch.setenv("RISK_MODEL_TOKEN", "t" * 32)
    resp = server.app.test_client().post("/risk/score", json=VALID)
    assert resp.status_code == 401


def test_score_rejects_wrong_token(server, monkeypatch):
    monkeypatch.setenv("RISK_MODEL_TOKEN", "t" * 32)
    resp = server.app.test_client().post(
        "/risk/score", json=VALID, headers={"Authorization": "Bearer " + "x" * 32}
    )
    assert resp.status_code == 401


def test_score_accepts_correct_token_and_returns_contract_shape(server, monkeypatch):
    monkeypatch.setenv("RISK_MODEL_TOKEN", "t" * 32)
    resp = server.app.test_client().post(
        "/risk/score", json=VALID, headers={"Authorization": "Bearer " + "t" * 32}
    )
    assert resp.status_code == 200
    body = resp.get_json()
    assert 0 <= body["score"] <= 1
    assert body["modelVersion"] == risk_api.MODEL_VERSION
    assert len(body["reasons"]) <= 20
    assert all(len(code) <= 64 for code in body["reasons"])


def test_invalid_body_is_a_clean_400(server):
    resp = server.app.test_client().post("/risk/score", json={"action": "purchase"})
    assert resp.status_code == 400
    assert "error" in resp.get_json()


def test_cors_is_closed_by_default_and_open_only_for_listed_origins(server, monkeypatch):
    client = server.app.test_client()
    resp = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in resp.headers

    monkeypatch.setenv("CORS_ALLOW_ORIGINS", "https://app.example.com")
    allowed = client.get("/health", headers={"Origin": "https://app.example.com"})
    assert allowed.headers["Access-Control-Allow-Origin"] == "https://app.example.com"
    denied = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in denied.headers


def test_refuses_non_loopback_start_without_token(server):
    assert server.refuse_unsafe_start("0.0.0.0", "") is not None
    assert server.refuse_unsafe_start("0.0.0.0", "t" * 32) is None
    assert server.refuse_unsafe_start("127.0.0.1", "") is None
    assert server.refuse_unsafe_start("::1", "") is None


def test_model_version_is_one_stable_value():
    assert isinstance(risk_api.MODEL_VERSION, str)
    assert 0 < len(risk_api.MODEL_VERSION) <= 64
    assert json.dumps(risk_api.MODEL_VERSION)  # serialisable, no surprises
