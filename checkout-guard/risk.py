"""Risk scoring + the three-way decision (approve / challenge / decline)."""
import os
import pickle

import numpy as np
import pandas as pd

from features import FEATURES, build_features, describe

# Costs used to pick the cheapest action for each purchase (all in €).
DEFAULT_COSTS = {
    "challenge_friction": 5.0,   # cost of bothering a genuine customer with 3DS (abandonment, annoyance)
    "challenge_stop_rate": 0.9,  # share of fraudsters a 3DS challenge stops
    "decline_fixed": 5.0,        # fixed cost of wrongly declining a genuine customer
    "decline_margin": 0.10,      # plus lost margin, as a share of the amount
}


def expected_costs(p, amt, c=DEFAULT_COSTS):
    """Expected € cost of each action given fraud probability p and amount (works on arrays)."""
    p = np.asarray(p, dtype=float)
    amt = np.asarray(amt, dtype=float)
    return {
        "approve": p * amt,
        "challenge": p * (1 - c["challenge_stop_rate"]) * amt + (1 - p) * c["challenge_friction"],
        "decline": (1 - p) * (c["decline_fixed"] + c["decline_margin"] * amt),
    }


ACTIONS = ["approve", "challenge", "decline"]


def decide_vec(p, amt, c=DEFAULT_COSTS):
    costs = expected_costs(p, amt, c)
    stacked = np.vstack([costs[a] for a in ACTIONS])
    return np.array(ACTIONS)[stacked.argmin(axis=0)]


def decide(p, amt, c=DEFAULT_COSTS):
    costs = {k: float(v) for k, v in expected_costs(p, amt, c).items()}
    return min(costs, key=costs.get), costs


# Placeholder model used until model.pkl exists (hand-set log-odds weights).
HEURISTIC_WEIGHTS = {
    "is_night": 1.4,
    "n_1h": 0.9,         # applied to log1p(n_1h)
    "amt_ratio": 0.6,    # applied to log(max(ratio, 1))
    "dist_km": 0.3,      # applied to log1p(dist/100)
    "cat_shopping_net": 0.8,
    "cat_misc_net": 0.8,
}
HEURISTIC_BIAS = -5.0


class RiskModel:
    def __init__(self, path="model.pkl"):
        self.kind = "heuristic placeholder"
        self.model = self.calibrator = None
        if os.path.exists(path):
            with open(path, "rb") as f:
                bundle = pickle.load(f)
            self.model = bundle["model"]
            self.calibrator = bundle["calibrator"]
            self.kind = "LightGBM (trained, calibrated)"

    def _heuristic(self, row):
        contrib = {
            "is_night": HEURISTIC_WEIGHTS["is_night"] * row["is_night"],
            "n_1h": HEURISTIC_WEIGHTS["n_1h"] * np.log1p(row["n_1h"]),
            "amt_ratio": HEURISTIC_WEIGHTS["amt_ratio"] * np.log(max(row["amt_ratio"], 1.0)),
            "dist_km": HEURISTIC_WEIGHTS["dist_km"] * np.log1p(row["dist_km"] / 100),
            "cat_shopping_net": HEURISTIC_WEIGHTS["cat_shopping_net"] * row["cat_shopping_net"],
            "cat_misc_net": HEURISTIC_WEIGHTS["cat_misc_net"] * row["cat_misc_net"],
        }
        z = HEURISTIC_BIAS + sum(contrib.values())
        return 1 / (1 + np.exp(-z)), contrib

    def score(self, history: pd.DataFrame, txn: dict, overrides=None):
        """Score one new transaction given the card's history. Returns (p, reasons, feature_row).
        overrides: feature values supplied by the caller (e.g. the website's own 24h counts)."""
        df = pd.concat([history, pd.DataFrame([txn])], ignore_index=True)
        feats = build_features(df)
        row = feats.loc[feats["trans_num"] == txn["trans_num"]].iloc[0].copy()
        for k, v in (overrides or {}).items():
            if v is not None and k in row.index:
                row[k] = float(v)

        if self.model is None:
            p, contrib = self._heuristic(row)
        else:
            X = row[FEATURES].to_frame().T.astype(float)
            raw = self.model.predict_proba(X)[:, 1]
            p = float(self.calibrator.predict(raw)[0])
            c = self.model.predict(X, pred_contrib=True)[0][:-1]  # SHAP-style log-odds contributions
            contrib = dict(zip(FEATURES, c))

        top = sorted(((v, k) for k, v in contrib.items() if v > 0.05), reverse=True)[:3]
        reasons = [describe(k, row) for _, k in top]
        return float(p), reasons, row
