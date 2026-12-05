"""Train the fraud model on the Sparkov dataset (Kaggle: "Credit Card Transactions Fraud Detection Dataset").

Put fraudTrain.csv and fraudTest.csv in ./data/ then run:  python train.py
Writes model.pkl (model + calibrator) and metrics.json (shown in the app's "Model performance" tab).
"""
import json
import pickle
import sys
import time

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import average_precision_score, roc_auc_score

from features import FEATURES, build_features
from risk import DEFAULT_COSTS, decide_vec

COLS = ["cc_num", "trans_num", "trans_date_trans_time", "amt", "category", "lat", "long",
        "merch_lat", "merch_long", "city_pop", "dob", "is_fraud"]

t0 = time.time()
data_dir = sys.argv[1] if len(sys.argv) > 1 else "data"
tr = pd.read_csv(f"{data_dir}/fraudTrain.csv", usecols=COLS).assign(split="train")
te = pd.read_csv(f"{data_dir}/fraudTest.csv", usecols=COLS).assign(split="test")
print(f"Loaded {len(tr):,} train + {len(te):,} test rows ({time.time()-t0:.0f}s)")

# Build features on both together so velocity features see the full card history
df = build_features(pd.concat([tr, te], ignore_index=True))
print(f"Features built ({time.time()-t0:.0f}s)")

train = df[df.split == "train"].sort_values("ts")
test = df[df.split == "test"]
cut = int(len(train) * 0.8)                       # time-based split: last 20% of train for calibration
fit, cal = train.iloc[:cut], train.iloc[cut:]

model = lgb.LGBMClassifier(
    n_estimators=600, learning_rate=0.05, num_leaves=63, min_child_samples=50,
    subsample=0.8, subsample_freq=1, colsample_bytree=0.8, scale_pos_weight=10, verbose=-1,
)
model.fit(fit[FEATURES], fit.is_fraud, eval_set=[(cal[FEATURES], cal.is_fraud)],
          callbacks=[lgb.early_stopping(50, verbose=False)])
print(f"Trained {model.best_iteration_} trees ({time.time()-t0:.0f}s)")

calibrator = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1)
calibrator.fit(model.predict_proba(cal[FEATURES])[:, 1], cal.is_fraud)

p = calibrator.predict(model.predict_proba(test[FEATURES])[:, 1])
y, amt = test.is_fraud.to_numpy(), test.amt.to_numpy()
pr, roc = average_precision_score(y, p), roc_auc_score(y, p)
print(f"Test PR-AUC {pr:.3f} | ROC-AUC {roc:.3f}")


def evaluate(name, decisions, c=DEFAULT_COSTS):
    fraud, legit = y == 1, y == 0
    stop = np.where(decisions == "decline", 1.0, np.where(decisions == "challenge", c["challenge_stop_rate"], 0.0))
    fraud_loss = ((1 - stop) * amt)[fraud].sum()
    friction = (decisions[legit] == "challenge").sum() * c["challenge_friction"]
    wrong_decline = ((c["decline_fixed"] + c["decline_margin"] * amt) * (decisions == "decline"))[legit].sum()
    return dict(
        policy=name,
        fraud_stopped_pct=float((stop * amt)[fraud].sum() / amt[fraud].sum()),
        legit_challenged_pct=float((decisions[legit] == "challenge").mean()),
        legit_declined_pct=float((decisions[legit] == "decline").mean()),
        total_cost_eur=float(fraud_loss + friction + wrong_decline),
    )


n = len(y)
policies = [
    evaluate("3-way (ours)", decide_vec(p, amt)),
    evaluate("Approve / decline at 50%", np.where(p >= 0.5, "decline", "approve")),
    evaluate("3DS on everything", np.full(n, "challenge")),
    evaluate("Approve everything", np.full(n, "approve")),
]
for pol in policies:
    print(f"  {pol['policy']:<26} stops {pol['fraud_stopped_pct']:.1%} of fraud €, "
          f"challenges {pol['legit_challenged_pct']:.2%} / declines {pol['legit_declined_pct']:.2%} of genuine, "
          f"total cost €{pol['total_cost_eur']:,.0f}")

with open("model.pkl", "wb") as f:
    pickle.dump({"model": model, "calibrator": calibrator, "features": FEATURES}, f)
with open("metrics.json", "w") as f:
    json.dump({"pr_auc": pr, "roc_auc": roc, "policies": policies}, f, indent=2)
print(f"Saved model.pkl and metrics.json ({time.time()-t0:.0f}s)")
