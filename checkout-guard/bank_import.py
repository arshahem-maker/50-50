"""Turn bank transactions (from Open Bank Project or a bank-statement CSV) into purchase history
that both AIs learn from: date, merchant, amount spent, category."""
import io
import re

import pandas as pd

# keyword -> category (Sparkov category names, which the fraud model understands)
ONLINE_HINTS = ("amazon", "zalando", "ebay", "asos", "shein", "aliexpress", "etsy", "vinted", "online", "www.", ".com",
                ".it", "paypal", "apple.com", "google")
RULES = [
    ("grocery", ("esselunga", "carrefour", "coop", "conad", "lidl", "aldi", "pam ", "tesco", "sainsbury", "waitrose",
                 "supermerc", "supermarket", "grocery", "spesa", "eataly", "naturasi", "penny", "unes", "il gigante")),
    ("food_dining", ("restaurant", "ristorante", "pizzeria", "trattoria", "osteria", "bar ", "cafe", "caffè", "caffe",
                     "starbucks", "mcdonald", "burger", "kfc", "sushi", "deliveroo", "glovo", "just eat", "uber eats",
                     "ubereats", "pret", "panino", "gelato")),
    ("gas_transport", ("atm ", "atm milano", "trenord", "trenitalia", "italo", "uber", "bolt", "taxi", "free now",
                       "eni ", "q8", "shell", "esso", "ip ", "tfl", "metro", "bike", "lime", "parking", "telepass")),
    ("travel", ("ryanair", "easyjet", "wizz", "lufthansa", "ita airways", "booking.com", "airbnb", "hotel",
                "flixbus", "expedia", "skyscanner")),
    ("entertainment", ("spotify", "netflix", "disney", "prime video", "cinema", "steam", "playstation", "xbox",
                       "ticketone", "dazn", "youtube", "apple music", "nintendo", "concert", "museum")),
    ("health_fitness", ("farmacia", "pharmacy", "gym", "palestra", "fitness", "decathlon", "doctor", "medic", "dentist")),
    ("personal_care", ("sephora", "douglas", "kiko", "barber", "parrucchiere", "hair", "beauty", "acqua & sapone",
                       "tigota", "boots")),
    ("home", ("ikea", "leroy merlin", "enel", "a2a", "iren", "edison", "fastweb", "tim ", "vodafone", "iliad",
              "wind", "rent", "affitto", "brico", "maisons du monde")),
    ("kids_pets", ("pet", "zooplus", "arcaplanet", "toys", "giochi")),
    ("shopping", ("amazon", "zalando", "h&m", "zara", "uniqlo", "primark", "ebay", "asos", "shein", "mediaworld",
                  "unieuro", "apple store", "feltrinelli", "mondadori", "libreria", "book", "nike", "adidas")),
    ("misc_online", ("paypal", "gift card", "voucher", "google play", "app store", "apple.com/bill")),
]
NOT_PURCHASES = ("stipendio", "salary", "bonifico in entrata", "transfer from", "refund", "rimborso", "interest",
                 "interessi", "top-up", "top up", "ricarica conto")


def _kw(k):
    """Whole-word match for short keywords ('tfl' must not match 'Netflix'), prefix match for long ones."""
    k = k.strip()
    return re.compile(r"(?<![a-z0-9])" + re.escape(k) + (r"(?![a-z0-9])" if len(k) <= 4 else ""))


_RULES = [(g, [_kw(k) for k in kws]) for g, kws in RULES]


def categorise(merchant: str, description: str = "") -> str:
    t = f" {merchant} {description} ".lower()
    online = any(h in t for h in ONLINE_HINTS)
    for group, kws in _RULES:
        if any(k.search(t) for k in kws):
            if group == "grocery":
                return "grocery_net" if online else "grocery_pos"
            if group == "shopping":
                return "shopping_net" if online else "shopping_pos"
            if group == "misc_online":
                return "misc_net"
            return group
    return "misc_net" if online else "misc_pos"


def clean_merchant(text: str) -> str:
    """'PAGAMENTO POS ESSELUNGA MILANO 03/11 CARTA *1234' -> 'Esselunga Milano'"""
    t = re.sub(r"(?i)\b(pagamento|pag\.?|pos|card payment|contactless|carta|card|acquisto|purchase|addebito|"
               r"sdd|debit|visa|mastercard|maestro|apple pay|google pay)\b", " ", str(text))
    t = re.sub(r"[*#]\d+|\d{2}[/.-]\d{2}([/.-]\d{2,4})?|\d{2}:\d{2}|\b\d{4,}\b", " ", t)
    t = re.sub(r"\s+", " ", t).strip(" -,.;")
    words = t.split()[:4]
    keep = {"ATM", "H&M", "KFC", "TIM", "IP", "Q8", "A2A", "UK", "EU"}
    return " ".join(w if w in keep else w.capitalize() if (w.isupper() or w.islower()) else w
                    for w in words) or "Unknown"


def parse_amount(x):
    if isinstance(x, (int, float)):
        return float(x)
    s = re.sub(r"[^\d,.\-+]", "", str(x))
    if not s or s in "-+":
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def parse_dates(s: pd.Series) -> pd.Series:
    """ISO dates (2026-06-12...) are year-first; others (12/06/2026) are day-first, as in European exports."""
    s = s.astype(str).str.strip()
    iso = s.str.match(r"^\d{4}-\d{2}-\d{2}")
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[ns]")
    if iso.any():
        out[iso] = pd.to_datetime(s[iso], errors="coerce", utc=True, format="ISO8601").dt.tz_localize(None)
    if (~iso).any():
        out[~iso] = pd.to_datetime(s[~iso], errors="coerce", dayfirst=True, format="mixed")
    return out


def normalise(df: pd.DataFrame) -> pd.DataFrame:
    """Input columns: date, merchant, description, amount (signed: spending negative).
    Output: one row per purchase with a positive amount and a category, oldest first."""
    df = df.copy()
    df["amount"] = df["amount"].map(parse_amount)
    df["date"] = parse_dates(df["date"])
    df = df.dropna(subset=["date", "amount"])
    df = df[df["amount"] != 0]
    text = (df["merchant"].astype(str) + " " + df["description"].astype(str)).str.lower()
    df = df[~text.str.contains("|".join(map(re.escape, NOT_PURCHASES)))]
    if (df["amount"] < 0).any():           # spending is negative in most banks / OBP
        df = df[df["amount"] < 0]
    df["amount"] = df["amount"].abs().round(2)
    df["merchant"] = df["merchant"].astype(str).str.strip().replace("", "Unknown")
    df["category"] = [categorise(m, d) for m, d in zip(df["merchant"], df["description"])]
    return df[["date", "merchant", "description", "amount", "category"]].sort_values("date").reset_index(drop=True)


def _find(cols, *keys):
    for c in cols:
        if any(k in c.lower() for k in keys):
            return c
    return None


def read_statement(raw: bytes) -> pd.DataFrame:
    """Read a bank-statement CSV (most banks' exports: English/Italian/German column names,
    ; or , separators, decimal commas, one signed amount column or separate debit/credit columns)."""
    text = raw.decode("utf-8-sig", errors="replace")
    df = pd.read_csv(io.StringIO(text), sep=None, engine="python", dtype=str)
    cols = list(df.columns)
    date = _find(cols, "date", "datum", "data", "booking", "valuta", "posted", "completed")
    merchant = _find(cols, "merchant", "payee", "counterparty", "beneficiar", "name", "esercente")
    desc = _find(cols, "description", "descrizione", "details", "narrative", "reference", "causale", "memo",
                 "verwendungszweck", "text")
    amount = _find(cols, "amount", "importo", "betrag", "value", "sum")
    debit = _find(cols, "debit", "addebit", "uscit", "paid out", "money out", "soll")
    credit = _find(cols, "credit", "accredit", "entrat", "paid in", "money in", "haben")
    if not date or not (amount or debit) or not (merchant or desc):
        raise ValueError(f"Couldn't find date / amount / description columns in: {cols}")
    out = pd.DataFrame({"date": df[date]})
    out["description"] = df[desc].fillna("") if desc else ""
    out["merchant"] = df[merchant].fillna("") if merchant else out["description"].map(clean_merchant)
    out.loc[out["merchant"].str.strip() == "", "merchant"] = out["description"].map(clean_merchant)
    if amount:
        out["amount"] = df[amount]
    else:  # separate debit / credit columns: debits are spending
        deb = df[debit].map(parse_amount).fillna(0).abs()
        cre = df[credit].map(parse_amount).fillna(0).abs() if credit else 0
        out["amount"] = cre - deb
    return normalise(out)
