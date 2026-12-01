"""Transparent "what does this message ask you to do?" check.

Why it exists: the only public, real legitimate SMS available (UCI) is personal chat, so the text
model has never seen a genuine bank debit alert or delivery update - it reads any formal
notification as scam-like. A scam, however, has to make the reader act on the scammer's channel:
open a link, call or reply to a number, share a code, send money, install an app or scan a QR.

    asks found                    -> the text-model score is used as it is
    no ask, but pressure language -> score capped at 60 (MEDIUM: be careful)
    no ask and no pressure        -> score capped at 30 (LOW)

The rule can only LOWER a score, never raise it, and every cap is shown to the user.
"""
from __future__ import annotations

import re

from ml.features import extract_urls, link_kind

CAP_PRESSURE = 60.0
CAP_NONE = 30.0

_NEG = re.compile(r"\b(never|not|don'?t|dont|do not|no one|nobody|won'?t|will never|without|mat|kabhi)\b", re.I)
_SECRET = r"(personal (and|&) financial details|personal details|financial details|home address|otp|one[- ]time password|pin|upi pin|mpin|atm pin|cvv|password|passcode|verification code|security code|6[- ]digit code|4[- ]digit code|the code|card details|card number|bank details|login details|net ?banking details|credentials)"
_GIVE = r"(share|send|provide|enter|tell|give|confirm|submit|forward|type|reply with|bata\w*|bhej\w*|de do|dijiye)"
_SECRET_ASK = re.compile(r"\b" + _GIVE + r"\b[^.!?\n]{0,45}\b" + _SECRET + r"\b|\b" + _SECRET + r"\b[^.!?\n]{0,30}\b" + _GIVE + r"\b", re.I)
_LINK_WORDS = re.compile(r"\b(click|tap)\b|\b(visit|open|follow|go to|use)\b[^.!?\n]{0,25}\b(link|here|below|url)\b|<url>|\blink below\b|"
                         r"\bthe (following |given |below )?link\b|\b(given|below|this|via) link\b|\blink (given|provided|sent|below)\b|\bclick here\b|"
                         r"\b(here|link|go to|visit|at|via|below)\s*[.!:]*\s*$|:\s*\.{0,4}\s*$|https?\s*:\s*/|<ip_address>", re.I)
_PHONE = re.compile(r"(?<![\d])(\+?\d[\d -]{8,14}\d)(?![\d])")
_PHONE_CTX = re.compile(r"\b(call|whats ?app|contact|text|sms|message|reach|dial|ring|ph|phone|mob|mobile|helpline|number|no|pe|par|on|at|care|executive|agent|officer)\b", re.I)
_TOLLFREE = re.compile(r"^(1800|1860|91800|911800)")
_CHAT = re.compile(r"\b(please call|call our|call (our |the )?customer care|call (on|at)|reply|replay|whats ?app|telegram|text me|message me|msg me|dm me|call me|ping me|contact me|reach me|call back|callback|"
                   r"call us|call now|call immediately|call (karein|karo|kare|kijiye|karna)|baat (karein|karo|kare)|save my (new )?number|"
                   r"my new number|new number|press \d|dial \d|txt|send (the word )?(yes|y|1|ok)|text (yes|y|ok|back))\b", re.I)
_ADDRESS_ASK = re.compile(r"\b(provide|submit|confirm|update|enter|change|verify)\b[^.!?\n]{0,30}\b(address|shipping details|delivery details)\b", re.I)
_REPLY_STOP = re.compile(r"\breply\s*['\"]?stop", re.I)
_MONEY = re.compile(r"\b(pay|send|transfer|deposit|bhejo|bhej do|bhej de|daal do|kar do|karo)\b(?!\s+(via|on|using|through|in|from)\b)"
                    r"[^.!?\n]{0,30}(\b(rs\.?|inr|money|amount|fee|fees|charges?|me|now|immediately|urgently|asap|upi|number|account|wallet|karo|kar do)\b|₹|\$|£|€|\d)", re.I)
_FEE = re.compile(r"\b(processing fee|registration fee|clearance fee|delivery fee|redelivery fee|customs (fee|duty|charge)s?|refundable deposit|"
                  r"collect request|small fee|unpaid (toll|fee|fees|balance)|outstanding (toll|fee|balance))\b", re.I)
_INSTALL = re.compile(r"\b(download|install|apk|anydesk|teamviewer|quick ?support|rustdesk|screen ?shar\w*)\b", re.I)
_QR = re.compile(r"\bscan\b[^.!?\n]{0,20}\b(qr|code|this|it|below|karo|karein|kijiye)\b|\bqr\b[^.!?\n]{0,25}\bscan", re.I)
_PRESSURE = re.compile(r"\b(verify|verification|kyc|re-?kyc|reactivate|unblock|unlock|validate|claim|redeem|blocked?|suspend\w*|arrest\w*|"
                       r"legal action|penalt\w*|fir|deactivat\w*|freez\w*|frozen|terminat\w*|warrant|seiz\w*|disconnect\w*|kaat|band ho|"
                       r"returned to sender|won|winner|lottery|prize|jackpot|guaranteed|double your|daily (profit|return)|% daily|risk[- ]free|"
                       r"urgent\w*|immediately|turant|last chance|final notice)\b", re.I)

ASK_LABEL = {"link": "open a link", "number": "call or message a phone number", "chat": "reply / call back / chat",
             "secret": "share a code or card / bank details", "money": "send money or pay a fee", "install": "install an app or share the screen",
             "qr": "scan a QR code"}


def _not_negated(text: str, start: int) -> bool:
    return not _NEG.search(text[max(0, start - 30):start])


def find_asks(text: str) -> dict:
    t = text or ""
    asks: dict[str, str] = {}
    links = extract_urls(t)
    bad = [u for u in links if link_kind(u) != "officiallink"]
    if bad:
        asks["link"] = bad[0]
    elif not links and (m := _LINK_WORDS.search(t)):  # link words / a stripped link, only when no real link is present
        asks["link"] = m.group(0).strip()
    if "<phone_number>" in t.lower():  # anonymised corpora replace the number with a placeholder
        asks["number"] = "<PHONE_NUMBER>"
    for m in ([] if "number" in asks else _PHONE.finditer(t)):
        num = re.sub(r"\D", "", m.group(1))
        if 10 <= len(num) <= 13 and not _TOLLFREE.match(num) and _PHONE_CTX.search(t[max(0, m.start() - 30):m.start()]):
            asks["number"] = m.group(1).strip(); break
    if (m := _CHAT.search(t)) and not _REPLY_STOP.search(t) and _not_negated(t, m.start()):
        asks["chat"] = m.group(0)
    elif (m := re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+|<email_address>", t, re.I)):
        asks["chat"] = m.group(0)
    for m in list(_SECRET_ASK.finditer(t)) + list(_ADDRESS_ASK.finditer(t)):
        if _not_negated(t, m.start()):
            asks["secret"] = m.group(0)[:40]; break
    for rx in (_MONEY, _FEE):
        m = rx.search(t)
        if m and _not_negated(t, m.start()):
            asks["money"] = m.group(0)[:40]; break
    if (m := _INSTALL.search(t)) and _not_negated(t, m.start()):
        asks["install"] = m.group(0)
    if (m := _QR.search(t)):
        asks["qr"] = m.group(0)
    pressure = sorted({m.group(0).lower() for m in _PRESSURE.finditer(t)})
    return {"asks": asks, "pressure": pressure[:6]}


def gate(model_risk: float, text: str) -> dict:
    """Apply the ask check to a 0-100 text-model score. Returns the final score and what happened."""
    found = find_asks(text)
    asks, pressure = found["asks"], found["pressure"]
    if asks:
        return {"risk": model_risk, "capped": False, "asks": [{"id": k, "label": ASK_LABEL[k], "evidence": v} for k, v in asks.items()],
                "pressure": pressure, "note": None}
    cap = CAP_PRESSURE if pressure else CAP_NONE
    risk = min(model_risk, cap)
    note = None
    if risk < model_risk:
        note = (f"The message asks you to do nothing on the sender's side - no link, number, reply, code or payment request - so the "
                f"text-model score ({model_risk:.0f}) was capped at {cap:.0f}"
                + (f". Pressure words ({', '.join(pressure[:3])}) keep it at caution level." if pressure else "."))
    return {"risk": risk, "capped": risk < model_risk, "asks": [], "pressure": pressure, "note": note}
