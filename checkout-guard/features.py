"""Feature engineering shared by training (Sparkov dataset) and the live app.

Input columns (Sparkov schema): cc_num, trans_num, trans_date_trans_time, amt,
category, lat, long, merch_lat, merch_long, city_pop, dob.
"""
import numpy as np
import pandas as pd

CATEGORIES = [
    "misc_net", "grocery_pos", "entertainment", "gas_transport", "misc_pos",
    "grocery_net", "shopping_net", "shopping_pos", "food_dining", "personal_care",
    "health_fitness", "travel", "kids_pets", "home",
]

NUMERIC = [
    "log_amt", "hour", "is_night", "dow", "age", "dist_km", "log_city_pop",
    "n_1h", "n_24h", "amt_ratio", "log_secs_since_last",
]
FEATURES = NUMERIC + [f"cat_{c}" for c in CATEGORIES]

CATEGORY_NAMES = {
    "misc_net": "misc. online (gift cards etc.)", "grocery_pos": "groceries (in store)",
    "entertainment": "entertainment", "gas_transport": "fuel/transport",
    "misc_pos": "misc. in store", "grocery_net": "groceries (online)",
    "shopping_net": "online shopping", "shopping_pos": "shopping (in store)",
    "food_dining": "food & dining", "personal_care": "personal care",
    "health_fitness": "health & fitness", "travel": "travel", "kids_pets": "kids & pets",
    "home": "home",
}


def haversine_km(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = map(np.radians, (lat1, lon1, lat2, lon2))
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * np.arcsin(np.sqrt(a))


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return a copy of df (sorted by card, time) with all FEATURES columns added."""
    df = df.copy()
    df["ts"] = pd.to_datetime(df["trans_date_trans_time"])
    df = df.sort_values(["cc_num", "ts"], kind="mergesort").reset_index(drop=True)

    df["log_amt"] = np.log1p(df["amt"])
    df["hour"] = df["ts"].dt.hour
    df["is_night"] = ((df["hour"] >= 22) | (df["hour"] <= 4)).astype(int)
    df["dow"] = df["ts"].dt.dayofweek
    df["age"] = (df["ts"] - pd.to_datetime(df["dob"])).dt.days / 365.25
    df["dist_km"] = haversine_km(df["lat"], df["long"], df["merch_lat"], df["merch_long"])
    df["log_city_pop"] = np.log1p(df["city_pop"])

    # Velocity: how many earlier purchases on this card in the last 1h / 24h
    s = df.set_index("ts").groupby("cc_num", sort=False)["amt"]
    df["n_1h"] = s.rolling("1h").count().to_numpy() - 1
    df["n_24h"] = s.rolling("24h").count().to_numpy() - 1

    # Amount relative to the card's average of *previous* purchases
    g = df.groupby("cc_num", sort=False)["amt"]
    prev_sum = g.cumsum() - df["amt"]
    prev_n = g.cumcount()
    prev_mean = (prev_sum / prev_n.replace(0, np.nan)).fillna(df["amt"])
    df["amt_ratio"] = df["amt"] / prev_mean.clip(lower=1.0)

    gap = df.groupby("cc_num", sort=False)["ts"].diff().dt.total_seconds()
    df["log_secs_since_last"] = np.log1p(gap.fillna(30 * 86400))

    for c in CATEGORIES:
        df[f"cat_{c}"] = (df["category"] == c).astype(int)
    return df


def describe(feature: str, row: pd.Series) -> str:
    """Human-readable reason for a feature that pushed risk up."""
    if feature == "log_amt":
        return f"large amount (€{row['amt']:,.0f})"
    if feature == "amt_ratio":
        return f"amount is {row['amt_ratio']:.1f}× this card's usual"
    if feature in ("hour", "is_night"):
        return f"unusual time ({row['ts']:%H:%M})"
    if feature == "dist_km":
        return f"merchant {row['dist_km']:,.0f} km from cardholder"
    if feature == "n_1h":
        return f"{int(row['n_1h'])} other purchases in the last hour"
    if feature == "n_24h":
        return f"{int(row['n_24h'])} other purchases in the last 24h"
    if feature == "log_secs_since_last":
        return f"only {np.expm1(row['log_secs_since_last']):,.0f}s since previous purchase"
    if feature.startswith("cat_"):
        return f"risky category: {CATEGORY_NAMES.get(feature[4:], feature[4:])}"
    if feature == "age":
        return "cardholder age profile"
    if feature == "dow":
        return "day of week"
    if feature == "log_city_pop":
        return "cardholder location profile"
    return feature
