"""Transparent check of what a QR code actually does (decoded in the browser, never an image on the server).

The one fact behind it: a UPI "pay" QR can only move money OUT of the account that scans it.
"Scan this QR to receive your refund / prize / cashback" is therefore always false - one of the
most common payment scams in India. Every rule below adds points; risk = sum, capped at 100.
"""
from __future__ import annotations

import re
from urllib.parse import parse_qsl, unquote_plus, urlsplit

from ml.features import _brand_re

HANDLES = {"ybl": "PhonePe", "ibl": "PhonePe", "axl": "PhonePe", "paytm": "Paytm", "ptyes": "Paytm", "ptaxis": "Paytm",
           "pthdfc": "Paytm", "ptsbi": "Paytm", "okaxis": "Google Pay", "okhdfcbank": "Google Pay", "okicici": "Google Pay",
           "oksbi": "Google Pay", "apl": "Amazon Pay", "yapl": "Amazon Pay", "upi": "BHIM", "sbi": "SBI", "icici": "ICICI Bank",
           "hdfcbank": "HDFC Bank", "axisbank": "Axis Bank", "kotak": "Kotak", "jupiteraxis": "Jupiter", "fbl": "Federal Bank",
           "idfcbank": "IDFC First", "freecharge": "Freecharge", "airtel": "Airtel Payments Bank", "jio": "Jio"}

# explicit claims that money will come TO the person scanning
RECEIVE_BAIT = re.compile(
    r"\b(receive|receiving|recieve|get (your|the) (money|refund|amount|payment)|credited|will be credited|"
    r"paise? (milenge|milega|aayenge|aayega|aa jayenge|mil jayenge)|paisa (milega|aayega)|aapke (account|khate) mein|"
    r"in(to)? your (bank )?(account|bank|wallet)|to your (bank )?(account|wallet))\b", re.I)
# reward talk: suspicious when the code pays a person rather than a registered merchant (shops do run real cashback offers)
REWARD_BAIT = re.compile(r"\b(refund|cash ?back|prize|reward|won|winner|winning|lottery|lucky draw|bonus|claim)\b", re.I)
NOTE_BAIT = re.compile(r"\b(refund|cash ?back|prize|reward|lottery|kyc|verification|verify|unlock|activation|activate|registration|"
                       r"processing|customs|receive|claim|bonus|insurance claim|job|deposit)\b", re.I)
ORG_WORDS = re.compile(r"\b(bank|customer care|support|helpdesk|help desk|government|police|courier|post|refund desk|"
                       r"income tax|electricity|insurance|official|department)\b", re.I)

RULE_TABLE = [
    {"id": "receive_bait", "label": "Promises you'll receive money", "points": "75",
     "when": "the message or the QR note says money will come to you ('scan to receive', 'credited to your account') - a pay QR can never do that"},
    {"id": "reward_bait", "label": "Prize or refund paid through a personal account", "points": "45",
     "when": "the message talks of a refund, prize or cashback, but the code pays a person, not a registered merchant"},
    {"id": "autopay_mandate", "label": "Sets up an automatic debit (AutoPay)", "points": "35", "when": "the QR is a UPI mandate, not a one-time payment"},
    {"id": "note_bait", "label": "Bait words in the payment note", "points": "20", "when": "note mentions refund, KYC, prize, fee, unlock..."},
    {"id": "personal_payee", "label": "Pays a personal UPI ID", "points": "15",
     "when": "no merchant code, while the message claims to be a bank, company or office"},
    {"id": "name_mismatch", "label": "Payee name doesn't match the claimed sender", "points": "15",
     "when": "the message names an organisation that the payee name does not"},
    {"id": "large_amount", "label": "Large amount filled in", "points": "8", "when": "Rs 10,000 or more pre-filled"},
    {"id": "foreign_currency", "label": "Not in rupees", "points": "10", "when": "currency is not INR"},
    {"id": "no_payee_name", "label": "No payee name", "points": "5", "when": "the QR hides who is paid"},
]
LABEL = {r["id"]: r["label"] for r in RULE_TABLE}


def _inr(x: float) -> str:
    s = f"{x:,.2f}"
    whole, frac = s.replace(",", "").split(".")
    head, tail = whole[:-3], whole[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:]); head = head[:-2]
    if head:
        parts.insert(0, head)
    return "Rs " + (",".join(parts) + "," if parts else "") + tail + ("" if frac == "00" else "." + frac)


def _emv(payload: str) -> dict | None:
    """Minimal EMVCo / Bharat QR TLV reader: returns the UPI ID, merchant name and amount if present."""
    def tlv(s):
        out, i = {}, 0
        while i + 4 <= len(s):
            tag, ln = s[i:i + 2], s[i + 2:i + 4]
            if not ln.isdigit():
                return None
            n = int(ln)
            out.setdefault(tag, s[i + 4:i + 4 + n])
            i += 4 + n
        return out

    top = tlv(payload)
    if not top or "59" not in top and "54" not in top:
        return None
    vpa = None
    for tag in sorted(top):
        if "26" <= tag <= "51":
            sub = tlv(top[tag]) or {}
            for v in sub.values():
                if "@" in v and " " not in v:
                    vpa = v
                    break
        if vpa:
            break
    return {"pa": vpa, "pn": top.get("59"), "am": top.get("54"), "cu": "INR" if top.get("53") in (None, "356") else top.get("53"),
            "mc": top.get("52")}


def parse(payload: str) -> dict:
    p = (payload or "").strip()
    low = p.lower()
    if low.startswith("upi://"):
        parts = urlsplit(p)
        q = {k.lower(): unquote_plus(v) for k, v in parse_qsl(parts.query, keep_blank_values=True)}
        action = (parts.netloc or parts.path.strip("/")).lower()
        kind = "upi_mandate" if action == "mandate" or "mn" in q or "recur" in q else "upi_pay"
        return {"type": kind, "fields": q}
    if p.startswith("000201"):
        f = _emv(p)
        if f:
            return {"type": "bharat_qr", "fields": {k: v for k, v in f.items() if v}}
    if re.match(r"^(https?://|www\.)", low):
        return {"type": "url", "url": p}
    if low.startswith("tel:"):
        return {"type": "phone", "value": p[4:]}
    if low.startswith(("smsto:", "sms:")):
        return {"type": "sms", "value": p.split(":", 1)[1]}
    if low.startswith("wifi:"):
        return {"type": "wifi", "value": p}
    return {"type": "text", "value": p}


def _amount(v):
    try:
        a = float(str(v).replace(",", ""))
        return a if a > 0 else None
    except (TypeError, ValueError):
        return None


def check_payment(parsed: dict, context: str | None = None) -> dict:
    """Rules for UPI / Bharat QR payment codes. `context` = the message the QR came with (OCR text), if any."""
    f = parsed["fields"]
    ctx = context or ""
    vpa = (f.get("pa") or "").strip()
    name = (f.get("pn") or "").strip()
    note = (f.get("tn") or "").strip()
    amount = _amount(f.get("am"))
    currency = (f.get("cu") or "INR").upper()
    mc = (f.get("mc") or "").strip()
    handle = vpa.split("@", 1)[1].lower() if "@" in vpa else ""
    local = vpa.split("@", 1)[0] if "@" in vpa else vpa
    is_merchant = bool(mc) and mc != "0000"
    fired = []

    def hit(rid, points, detail):
        fired.append({"id": rid, "label": LABEL[rid], "points": points, "detail": detail})

    def snippet(m):
        src = m.string
        a, b = max(0, m.start() - 18), min(len(src), m.end() + 28)
        return ("…" if a else "") + src[a:b].strip() + ("…" if b < len(src) else "")

    bait = RECEIVE_BAIT.search(ctx) or RECEIVE_BAIT.search(note)
    reward = None if bait else (REWARD_BAIT.search(ctx) or REWARD_BAIT.search(note))
    if bait:
        hit("receive_bait", 75, f"“{snippet(bait)}” - but scanning this code sends money; it cannot receive any")
    elif reward and not is_merchant:
        hit("reward_bait", 45, f"“{snippet(reward)}” - yet the code pays {vpa or 'an account'}, a person rather than a registered merchant")
        bait = reward
    if parsed["type"] == "upi_mandate":
        hit("autopay_mandate", 35, "Approving this creates a standing instruction to debit the account again")
    if note and (m := NOTE_BAIT.search(note)) and not bait:
        hit("note_bait", 20, f"Payment note says “{note[:60]}”")
    brands = sorted({m.group(0) for m in _brand_re().finditer(ctx.lower())}) if ctx else []
    claims_org = bool(brands) or bool(ORG_WORDS.search(ctx))
    if not is_merchant and claims_org and vpa:
        hit("personal_payee", 15, f"{vpa} has no merchant code, yet the message speaks for {brands[0].upper() if brands else 'an organisation'}")
    if name and brands and not any(b.split()[0] in name.lower() for b in brands):
        hit("name_mismatch", 15, f"Message mentions {', '.join(b.upper() for b in brands[:2])}; the money goes to “{name}”")
    if amount and amount >= 10000:
        hit("large_amount", 8, f"{_inr(amount)} is filled in")
    if currency != "INR":
        hit("foreign_currency", 10, f"Currency: {currency}")
    if not name:
        hit("no_payee_name", 5, "The code does not say who receives the money")

    fired.sort(key=lambda r: -r["points"])
    risk = float(min(100, sum(r["points"] for r in fired)))
    who = name or vpa or "an unnamed account"
    headline = (f"Scanning this sets up automatic debits to {who}." if parsed["type"] == "upi_mandate"
                else f"Scanning this sends {_inr(amount) if amount else 'money'} to {who}. It can never put money into your account.")
    return {
        "risk": risk, "factors": fired, "passed": [r["id"] for r in RULE_TABLE if r["id"] not in {x["id"] for x in fired}],
        "headline": headline,
        "payment": {"payee_vpa": vpa or None, "payee_name": name or None, "amount": amount, "amount_text": _inr(amount) if amount else None,
                    "currency": currency, "note": note or None, "merchant": is_merchant, "merchant_code": mc or None,
                    "app": HANDLES.get(handle), "handle": handle or None, "personal_number_id": bool(re.fullmatch(r"[6-9]\d{9}", local)),
                    "direction": "out"},
    }
