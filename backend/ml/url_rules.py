"""Transparent post-model rules for URLs. The ML model scores the *shape* of a URL; these rules add
knowledge a lexical model cannot learn reliably (reputation of well-known domains, executable payloads,
shorteners whose destination cannot be seen offline). Every adjustment is returned to the UI."""
from __future__ import annotations

from ml.features import USER_CONTENT_HOSTS, parse_url, registered_domain, reputation_domains, url_features


def decide(url: str, p_phish: float, threshold: float) -> dict:
    f = url_features(url)
    host = parse_url(url)["host"]
    reg = registered_domain(host[4:] if host.startswith("www.") else host)
    risk = p_phish * 100
    cls = "phishing" if p_phish >= threshold else "legitimate"
    adj = []
    if f["has_exec_ext"]:
        cls, risk = "malicious", max(risk, 90.0)
        adj.append("Link points to an app/executable file (.apk, .exe, ...) - a common malware delivery route.")
    elif f["has_ip_host"]:
        risk = max(risk, 75.0)
        cls = "phishing" if cls == "legitimate" else cls
        adj.append("Uses a raw IP address instead of a domain name - legitimate services almost never do this.")
    elif reg in reputation_domains() and host not in USER_CONTENT_HOSTS and not f["has_at_symbol"]:
        if risk > 8:
            adj.append(f"'{reg}' is on the offline reputation list of well-known domains - risk capped.")
        cls, risk = "legitimate", min(risk, 8.0)
    elif f["is_shortener"]:
        if risk < 50:
            adj.append("Shortened link: the real destination is hidden and is never opened offline - treat as unknown.")
        cls, risk = "suspicious_unknown", max(risk, 50.0)
    elif f["free_hosting"] and risk >= 30:
        adj.append("Hosted on a free/user-content platform often abused for throwaway phishing pages.")
    return {"class": cls, "risk": round(risk, 1), "adjustments": adj, "registered_domain": reg, "reputable": reg in reputation_domains()}
