"""Train the general fraud model on the Sparkov dataset
(Kaggle: "Credit Card Transactions Fraud Detection Dataset" by Kartik Shenoy).

    py train.py                 # uses data/fraudTrain.csv + data/fraudTest.csv
    py train.py archive.zip     # or Kaggle's download as-is (zip containing both CSVs)
    py train.py archive.zip --sample 0.3   # quicker run on 30% of the cards

Writes model.pkl (model + calibrator) and metrics.json. Restart the app to use them.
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

import os
import zipfile

t0 = time.time()
args = [a for a in sys.argv[1:] if not a.startswith("--")]
sample = float(sys.argv[sys.argv.index("--sample") + 1]) if "--sample" in sys.argv else 1.0
if "--sample" in sys.argv:
    args = [a for a in args if a != sys.argv[sys.argv.index("--sample") + 1]]
src = args[0] if args else "data"


def load(name):
    if src.lower().endswith(".zip"):
        with zipfile.ZipFile(src) as z:
            member = next((m for m in z.namelist() if m.endswith(name)), None)
            if member is None:
                sys.exit(f"{name} not found inside {src} (contains: {z.namelist()[:5]})")
            with z.open(member) as f:
                return pd.read_csv(f, usecols=COLS)
    path = os.path.join(src, name)
    if not os.path.exists(path):
        sys.exit(f"Can't find {path}. Download the dataset from Kaggle and run: py train.py archive.zip")
    return pd.read_csv(path, usecols=COLS)


print("Loading data…")
tr = load("fraudTrain.csv").assign(split="train")
te = load("fraudTest.csv").assign(split="test")
print(f"Loaded {len(tr):,} train rows ({tr.is_fraud.sum():,} fraud) + {len(te):,} test rows "
      f"({te.is_fraud.sum():,} fraud) in {time.time()-t0:.0f}s")
if (len(tr), len(te)) != (1296675, 555719):
    print("  note: the full Kaggle dataset has 1,296,675 + 555,719 rows; yours differs")
if sample < 1.0:
    cards = tr.cc_num.drop_duplicates().sample(frac=sample, random_state=0)
    tr, te = tr[tr.cc_num.isin(cards)], te[te.cc_num.isin(cards)]
    print(f"  sampled {sample:.0%} of cards -> {len(tr):,} + {len(te):,} rows")
print("Building features (velocity per card takes a minute or two)…")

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
