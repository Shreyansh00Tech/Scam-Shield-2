"""Transparent, rule-based transaction check.

There is no openly licensed, real, labelled transaction dataset that could be used here, so
ScamShield does not pretend to have a trained transaction model. Instead every transaction is
checked against a small set of plain rules that a bank analyst would recognise. Each rule that
fires adds points; the transaction risk is the sum, capped at 100. Nothing is learned from data,
so every point on screen can be traced to exactly one rule below.

    payment rules    - how this payment compares with the account's own history
    behaviour rules  - device, place, time, speed and network context
    pattern rule     - the combination typical of account takeover
"""
from __future__ import annotations

HIGH_RISK_MERCHANTS = {"crypto_exchange": "crypto exchange", "gift_cards": "gift cards", "gambling_gaming": "gaming / betting"}
MIN_HISTORY = 5          # payments needed before "usual amount" means anything
MIN_RATIO_AMOUNT = 1000  # tiny payments never trigger the amount-vs-usual rule

# Shown on the Lab page and in /api/models so the rule book is public.
RULE_TABLE = [
    {"id": "amount_vs_usual", "group": "payment", "label": "Amount far above this account's usual payment", "points": "14 / 22 / 30",
     "when": "3x / 5x / 10x the 30-day average (payments of Rs 1,000 or more)"},
    {"id": "thin_history", "group": "payment", "label": "Too little history to know what is normal", "points": "6",
     "when": f"fewer than {MIN_HISTORY} earlier payments"},
    {"id": "balance_drain", "group": "payment", "label": "Moves most of the balance", "points": "12 / 20", "when": "60% / 90% of the available balance"},
    {"id": "new_payee", "group": "payment", "label": "First payment to this payee", "points": "15", "when": "payee never paid before"},
    {"id": "risky_merchant", "group": "payment", "label": "Gift cards, crypto or betting", "points": "12",
     "when": "merchant category often used to cash out scam money"},
    {"id": "new_device", "group": "behaviour", "label": "New or unseen device", "points": "15", "when": "device not seen on this account"},
    {"id": "unusual_location", "group": "behaviour", "label": "Unusual location", "points": "12", "when": "place this account does not normally pay from"},
    {"id": "is_foreign", "group": "behaviour", "label": "Payment from abroad", "points": "12", "when": "foreign location"},
    {"id": "far_from_home", "group": "behaviour", "label": "Far from the home area", "points": "6", "when": "500 km or more away"},
    {"id": "night_time", "group": "behaviour", "label": "Between midnight and 6 am", "points": "8", "when": "hour 0-5"},
    {"id": "velocity", "group": "behaviour", "label": "Many payments in a short time", "points": "8 / 10 / 18",
     "when": "15+ in 24 h / 3+ in 1 h / 5+ in 1 h"},
    {"id": "network_risk", "group": "behaviour", "label": "Risky network / IP", "points": "7 / 15", "when": "IP reputation 0.4+ / 0.7+"},
    {"id": "takeover_pattern", "group": "pattern", "label": "New device + new payee + large amount", "points": "15",
     "when": "all three together - the classic account-takeover pattern"},
]
FIELD = {"amount_vs_usual": "amount", "thin_history": "prior_txn_count", "balance_drain": "account_balance", "new_payee": "new_payee",
         "risky_merchant": "merchant_category", "new_device": "new_device", "unusual_location": "unusual_location", "is_foreign": "is_foreign",
         "far_from_home": "distance_km", "night_time": "hour", "velocity": "txn_count_1h", "network_risk": "ip_risk", "takeover_pattern": "new_payee"}
LABEL = {r["id"]: r["label"] for r in RULE_TABLE}
GROUP = {r["id"]: r["group"] for r in RULE_TABLE}


def _inr(x: float) -> str:
    """Indian digit grouping: 1234567 -> 12,34,567."""
    s = f"{x:,.0f}".replace(",", "")
    head, tail = s[:-3], s[-3:]
    if head:
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:]); head = head[:-2]
        if head:
            parts.insert(0, head)
        return "Rs " + ",".join(parts) + "," + tail
    return "Rs " + tail


def derive(raw: dict) -> dict:
    amount = float(raw["amount"])
    avg = float(raw.get("avg_amount_30d") or 0)
    balance = float(raw.get("account_balance") or 0)
    hour = int(raw.get("hour", 12)) % 24
    return {
        "amount": amount, "avg_amount_30d": avg, "account_balance": balance, "hour": hour,
        "amount_ratio": round(amount / avg, 2) if avg > 0 else None,
        "balance_ratio": round(amount / balance, 3) if balance > 0 else None,
        "prior_txn_count": int(raw.get("prior_txn_count", 0)), "txn_count_1h": int(raw.get("txn_count_1h", 0)),
        "txn_count_24h": int(raw.get("txn_count_24h", 0)), "new_device": bool(raw.get("new_device")),
        "unusual_location": bool(raw.get("unusual_location")), "new_payee": bool(raw.get("new_payee")),
        "is_foreign": bool(raw.get("is_foreign")), "ip_risk": float(raw.get("ip_risk", 0.0)),
        "distance_km": float(raw.get("distance_km", 0.0)), "merchant_category": raw.get("merchant_category", "p2p_transfer"),
        "payment_method": raw.get("payment_method", "UPI"), "unusual_time": hour < 6,
    }


def evaluate(raw: dict) -> dict:
    d = derive(raw)
    fired: list[dict] = []

    def hit(rid, points, detail):
        fired.append({"id": rid, "label": LABEL[rid], "group": GROUP[rid], "points": points, "detail": detail, "field": FIELD[rid]})

    ratio, bal = d["amount_ratio"], d["balance_ratio"]
    enough_history = d["prior_txn_count"] >= MIN_HISTORY
    big = False
    if ratio is not None and enough_history and d["amount"] >= MIN_RATIO_AMOUNT and ratio >= 3:
        pts = 30 if ratio >= 10 else 22 if ratio >= 5 else 14
        hit("amount_vs_usual", pts, f"{_inr(d['amount'])} is {ratio:.1f}x the 30-day average of {_inr(d['avg_amount_30d'])}")
        big = True
    if not enough_history:
        hit("thin_history", 6, f"Only {d['prior_txn_count']} earlier payments on record")
    if bal is not None and bal >= 0.6:
        hit("balance_drain", 20 if bal >= 0.9 else 12, f"Moves {min(bal, 9.99) * 100:.0f}% of the {_inr(d['account_balance'])} balance")
        big = True
    if d["new_payee"]:
        hit("new_payee", 15, "This payee has never been paid from the account")
    if d["merchant_category"] in HIGH_RISK_MERCHANTS:
        hit("risky_merchant", 12, f"Merchant category: {HIGH_RISK_MERCHANTS[d['merchant_category']]}")
    if d["new_device"]:
        hit("new_device", 15, "Device not seen on this account before")
    if d["unusual_location"]:
        hit("unusual_location", 12, "Location the account does not normally pay from")
    if d["is_foreign"]:
        hit("is_foreign", 12, "Payment made from outside the home country")
    if d["distance_km"] >= 500:
        hit("far_from_home", 6, f"{d['distance_km']:,.0f} km from the home area")
    if d["unusual_time"]:
        hit("night_time", 8, f"Made at {d['hour']:02d}:00")
    if d["txn_count_1h"] >= 5:
        hit("velocity", 18, f"{d['txn_count_1h']} payments in the last hour")
    elif d["txn_count_1h"] >= 3:
        hit("velocity", 10, f"{d['txn_count_1h']} payments in the last hour")
    elif d["txn_count_24h"] >= 15:
        hit("velocity", 8, f"{d['txn_count_24h']} payments in the last 24 hours")
    if d["ip_risk"] >= 0.7:
        hit("network_risk", 15, f"Network reputation score {d['ip_risk']:.2f} (high)")
    elif d["ip_risk"] >= 0.4:
        hit("network_risk", 7, f"Network reputation score {d['ip_risk']:.2f} (elevated)")
    if d["new_device"] and d["new_payee"] and big:
        hit("takeover_pattern", 15, "New device, new payee and an unusually large amount together")

    fired.sort(key=lambda f: -f["points"])
    total = min(100, sum(f["points"] for f in fired))
    behaviour = min(100, sum(f["points"] for f in fired if f["group"] == "behaviour"))
    passed = [r["id"] for r in RULE_TABLE if r["id"] not in {f["id"] for f in fired}]
    return {"risk": float(total), "behaviour_risk": float(behaviour), "factors": fired, "passed": passed,
            "derived": {k: d[k] for k in ("amount_ratio", "balance_ratio", "unusual_time")}}
