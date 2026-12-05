"""Open Bank Project connector: DirectLogin -> list accounts -> pull transactions -> purchase history.

Set in .env:  OBP_USERNAME, OBP_PASSWORD, OBP_CONSUMER_KEY  (and optionally OBP_BASE_URL, OBP_API_VERSION)
Check your setup from the command line:   py obp_service.py
"""
import os

import pandas as pd
import requests

from bank_import import normalise


class OBPError(Exception):
    pass


class OBPClient:
    def __init__(self):
        self.base = os.getenv("OBP_BASE_URL", "https://apisandbox.openbankproject.com").rstrip("/")
        self.version = os.getenv("OBP_API_VERSION", "v5.1.0")
        self.username = os.getenv("OBP_USERNAME", "")
        self.password = os.getenv("OBP_PASSWORD", "")
        self.consumer_key = os.getenv("OBP_CONSUMER_KEY", "")
        self.token = None
        self.http = requests.Session()

    @property
    def configured(self):
        return bool(self.username and self.password and self.consumer_key)

    # ---- DirectLogin (older servers read the Authorization header, newer ones a DirectLogin header) ----
    def login(self):
        if not self.configured:
            raise OBPError("Set OBP_USERNAME, OBP_PASSWORD and OBP_CONSUMER_KEY in .env")
        cred = f'username="{self.username}",password="{self.password}",consumer_key="{self.consumer_key}"'
        last = None
        for headers in ({"Authorization": f"DirectLogin {cred}"}, {"DirectLogin": cred}):
            r = self.http.post(f"{self.base}/my/logins/direct", headers={"Content-Type": "application/json", **headers},
                               timeout=20)
            if r.ok and r.json().get("token"):
                self.token = r.json()["token"]
                return self.token
            last = r
        raise OBPError(f"Login failed ({last.status_code}): {last.text[:200]}")

    def get(self, path, params=None):
        if not self.token:
            self.login()
        tok = f'token="{self.token}"'
        r = None
        for headers in ({"Authorization": f"DirectLogin {tok}"}, {"DirectLogin": tok}):
            r = self.http.get(f"{self.base}{path}", params=params, timeout=30,
                              headers={"Content-Type": "application/json", **headers})
            if r.status_code != 401:
                break
        if not r.ok:
            raise OBPError(f"GET {path} failed ({r.status_code}): {r.text[:200]}")
        return r.json()

    # ---- data ----
    def accounts(self):
        data = self.get(f"/obp/{self.version}/my/accounts")
        out = []
        for a in data.get("accounts", []):
            views = [v.get("id") for v in (a.get("views") or a.get("views_available") or []) if v.get("id")]
            out.append(dict(bank_id=a.get("bank_id"), account_id=a.get("id") or a.get("account_id"),
                            label=a.get("label") or "", view_id="owner" if ("owner" in views or not views) else views[0]))
        return out

    def transactions(self, bank_id, account_id, view_id="owner", max_n=3000):
        paths = [f"/obp/{self.version}/banks/{bank_id}/accounts/{account_id}/{view_id}/transactions",
                 f"/obp/v3.0.0/my/banks/{bank_id}/accounts/{account_id}/transactions"]
        last = None
        for path in paths:
            try:
                txs, offset = [], 0
                while len(txs) < max_n:
                    page = self.get(path, params={"limit": 500, "offset": offset, "sort_direction": "DESC"}) \
                        .get("transactions", [])
                    txs += page
                    offset += len(page)
                    if len(page) < 500:
                        break
                return txs
            except OBPError as e:
                last = e
        raise last

    @staticmethod
    def to_purchases(txs) -> pd.DataFrame:
        rows = []
        for t in txs:
            d = t.get("details") or {}
            other = t.get("other_account") or {}
            name = ((other.get("holder") or {}).get("name") or (other.get("metadata") or {}).get("public_alias")
                    or d.get("description") or "Unknown")
            rows.append(dict(date=d.get("completed") or d.get("posted"), merchant=str(name).strip(),
                             description=d.get("description") or "", amount=(d.get("value") or {}).get("amount")))
        if not rows:
            return pd.DataFrame(columns=["date", "merchant", "description", "amount", "category"])
        return normalise(pd.DataFrame(rows))

    def import_history(self, bank_id=None, account_id=None, view_id=None, min_purchases=10):
        """Pick the given account, or the first one with enough spending, and return (purchases, account)."""
        accounts = self.accounts()
        if not accounts:
            raise OBPError("This user has no accounts. Create one in the OBP API Explorer, or log in as a sandbox "
                           "user who has accounts.")
        if account_id:
            accounts = [a for a in accounts if a["account_id"] == account_id] or \
                       [dict(bank_id=bank_id, account_id=account_id, label="", view_id=view_id or "owner")]
        best = None
        for a in accounts[:10]:
            try:
                p = self.to_purchases(self.transactions(a["bank_id"], a["account_id"], view_id or a["view_id"]))
            except OBPError:
                continue
            if best is None or len(p) > len(best[0]):
                best = (p, a)
            if len(p) >= min_purchases:
                break
        if best is None:
            raise OBPError("Couldn't read transactions from any account.")
        return best


if __name__ == "__main__":
    try:
        from dotenv import load_dotenv

        load_dotenv()
    except ImportError:
        pass
    c = OBPClient()
    print(f"OBP server: {c.base}  (API {c.version})")
    try:
        c.login()
    except (OBPError, requests.RequestException) as e:
        raise SystemExit(f"✗ {e}")
    print("Logged in ✓")
    accts = c.accounts()
    print(f"{len(accts)} account(s):")
    for a in accts:
        n = len(c.transactions(a["bank_id"], a["account_id"], a["view_id"]))
        print(f"  {a['bank_id']} / {a['account_id']}  '{a['label']}'  view={a['view_id']}  {n} transactions")
    p, a = c.import_history()
    print(f"\nWould import {len(p)} purchases from {a['label'] or a['account_id']}:")
    print(p.tail(10).to_string(index=False))
