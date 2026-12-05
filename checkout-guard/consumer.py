"""A synthetic consumer (Giulia, a student in Milan) with ~6 months of everyday card purchases.

Replace generate_history() with a real consumer's export to personalise everything.
"""
import datetime as dt

import numpy as np
import pandas as pd

CONSUMER = dict(name="Giulia", cc_num=4000123412341234, lat=45.4642, long=9.1900, city_pop=1_350_000, dob="2004-04-12")
CARD_FIELDS = {k: v for k, v in CONSUMER.items() if k != "name"}

# Her routine: what she buys, where, how much, how often, at what time.
ROUTINE = [
    dict(product="Weekly grocery delivery", merchant="SpesaVeloce", category="grocery_net", price=48.0, jitter=0.15,
         every=7, hour=10, hour_sd=1.0, mlat=45.4700, mlong=9.1800, due_now=True),
    dict(product="Specialty coffee beans 1kg", merchant="Caffè Lab Milano", category="grocery_net", price=18.5,
         jitter=0.03, every=14, hour=9, hour_sd=1.5, mlat=45.4620, mlong=9.1750, due_now=True),
    dict(product="Toiletries & pharmacy", merchant="FarmaOnline", category="personal_care", price=16.0, jitter=0.2,
         every=21, hour=18, hour_sd=2.0, mlat=45.4900, mlong=9.2000, due_now=True),
    dict(product="Food delivery dinner", merchant="RiderEats", category="food_dining", price=17.0, jitter=0.25,
         every=4, hour=20, hour_sd=0.8, mlat=45.4650, mlong=9.1950),
    dict(product="Morning coffee & brioche", merchant="Bar Centrale", category="food_dining", price=2.8, jitter=0.1,
         every=1.4, hour=8, hour_sd=0.5, mlat=45.4520, mlong=9.1880),
    dict(product="Monthly transit pass", merchant="ATM Milano", category="gas_transport", price=22.0, jitter=0.0,
         every=30, hour=12, hour_sd=3.0, mlat=45.4640, mlong=9.1890),
    dict(product="Music streaming", merchant="StreamBox", category="entertainment", price=10.99, jitter=0.0,
         every=30, hour=6, hour_sd=0.3, mlat=53.3498, mlong=-6.2603),   # billed from Dublin
    dict(product="Books", merchant="Libreria Online", category="shopping_net", price=19.0, jitter=0.3,
         every=18, hour=21, hour_sd=1.5, mlat=45.4800, mlong=9.2200),
    dict(product="Clothes", merchant="ModaMilano", category="shopping_net", price=45.0, jitter=0.35,
         every=40, hour=16, hour_sd=2.0, mlat=45.4660, mlong=9.1900),
]

# Offers the Shopper AI can find outside her usual merchants
ALT_OFFERS = {
    "Specialty coffee beans 1kg": dict(merchant="BeanBrothers EU", category="grocery_net", amt=24.0,
                                       mlat=48.8566, mlong=2.3522),   # Paris
}
ONE_OFF = {
    "laptop": dict(product="Vertex 14 laptop", merchant="Berlin Tech Outlet", category="shopping_net", amt=1299.0,
                   mlat=52.5200, mlong=13.4050),
    "giftcard": dict(product="€200 Universal Gift Card", merchant="GiftCardz Global", category="misc_net", amt=200.0,
                     mlat=1.3521, mlong=103.8198),
    "console": dict(product="Gaming console bundle", merchant="QuickElectro Deals", category="shopping_net", amt=899.0,
                    mlat=40.7128, mlong=-74.0060),
}

MERCHANT_LOCATIONS = {  # for typing in new merchants in the sandbox
    "Milan": (45.47, 9.19), "Turin": (45.07, 7.69), "Paris": (48.86, 2.35), "Berlin": (52.52, 13.40),
    "New York": (40.71, -74.01), "Singapore": (1.35, 103.82),
}


def make_txn(product, merchant, category, amt, mlat, mlong, ts: dt.datetime, trans_num=None):
    return dict(
        trans_num=trans_num or f"t{np.random.randint(1e9)}", **CARD_FIELDS,
        trans_date_trans_time=ts.strftime("%Y-%m-%d %H:%M:%S"), amt=float(amt), category=category,
        merch_lat=mlat, merch_long=mlong, merchant=merchant, product=product,
    )


def generate_history(now: dt.datetime, days=180, seed=11) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    for it in ROUTINE:
        if it.get("due_now"):
            t = now - dt.timedelta(days=it["every"] * 1.05)
        else:
            t = now - dt.timedelta(days=float(rng.uniform(0.15, 0.7)) * it["every"])
        while t > now - dt.timedelta(days=days):
            hour = int(np.clip(round(rng.normal(it["hour"], it["hour_sd"])), 0, 23))
            ts = min(t.replace(hour=hour, minute=int(rng.integers(0, 60)), second=0, microsecond=0),
                     now - dt.timedelta(minutes=5))
            amt = round(max(it["price"] * (1 + rng.normal(0, it["jitter"])), 0.5), 2)
            rows.append(make_txn(it["product"], it["merchant"], it["category"], amt, it["mlat"], it["mlong"], ts,
                                 trans_num=f"h{len(rows)}"))
            t -= dt.timedelta(days=float(it["every"] * max(0.5, 1 + rng.normal(0, 0.12))))
    return pd.DataFrame(rows).sort_values("trans_date_trans_time").reset_index(drop=True)
