"""Feature extraction shared by training scripts and the live API.

All URL analysis is purely lexical / structural. Nothing here ever performs a
network request against a submitted URL.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from urllib.parse import urlparse, parse_qs

# ---------------------------------------------------------------- URL --------
SHORTENERS = {
    "bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "shorturl.at", "ow.ly", "tiny.cc",
    "rebrand.ly", "s.id", "t.ly", "bitly.com", "tx.vc", "v.gd", "shorte.st", "adf.ly", "buff.ly", "lnkd.in", "qrco.de", "urlz.fr",
}
RISKY_TLDS = {
    "xyz", "top", "click", "gq", "tk", "ml", "cf", "ga", "work", "support", "icu", "rest", "cam", "buzz", "monster",
    "zip", "mov", "country", "loan", "live", "shop", "online", "site", "vip", "cyou", "sbs", "cfd", "bond", "info", "ru", "cn",
}
# Platforms where anyone can publish a sub-site: treated like public suffixes ("x.workers.dev" is its own domain).
FREE_HOSTING = (
    "workers.dev", "firebaseapp.com", "web.app", "github.io", "netlify.app", "vercel.app", "pages.dev", "weebly.com",
    "wixsite.com", "000webhostapp.com", "glitch.me", "ngrok.io", "ngrok-free.app", "blogspot.com", "herokuapp.com",
    "azurewebsites.net", "appspot.com", "web.core.windows.net", "r2.dev", "framer.website", "webflow.io", "square.site",
    "godaddysites.com", "mybluehost.me", "repl.co", "onrender.com", "fly.dev", "surge.sh", "translate.goog",
)
USER_CONTENT_HOSTS = {"sites.google.com", "docs.google.com", "forms.gle", "drive.google.com", "storage.googleapis.com",
                      "firebasestorage.googleapis.com", "forms.office.com", "1drv.ms", "onedrive.live.com", "dropbox.com", "www.dropbox.com"}
SUSPICIOUS_KEYWORDS = [
    "login", "signin", "sign-in", "verify", "update", "secure", "account", "bank", "kyc", "confirm", "wallet", "password",
    "otp", "refund", "claim", "prize", "free", "bonus", "suspend", "unlock", "billing", "upi", "pay", "reward", "alert",
    "webscr", "auth", "session", "validate", "recover", "unusual", "limited", "invoice", "redeliver", "toll", "customs",
]
BRANDS = [
    "paytm", "phonepe", "gpay", "googlepay", "sbi", "onlinesbi", "hdfc", "icici", "axis", "kotak", "amazon", "flipkart",
    "netflix", "paypal", "irctc", "aadhaar", "uidai", "incometax", "epfo", "bluedart", "dtdc", "delhivery", "indiapost",
    "whatsapp", "facebook", "instagram", "apple", "icloud", "microsoft", "office365", "outlook", "chase", "wellsfargo",
    "usps", "dhl", "fedex", "royalmail", "hmrc", "coinbase", "binance", "metamask", "ebay", "santander", "barclays",
    "airtel", "jio", "verizon", "att", "tmobile", "steam", "adobe", "docusign", "dropbox", "linkedin", "google",
]
EXEC_EXT = (".exe", ".apk", ".scr", ".bat", ".msi", ".jar", ".zip", ".rar", ".js", ".vbs", ".dmg", ".iso", ".ps1", ".lnk")
# Offline reputation list (bundled, no network). Used as a transparent post-model rule, never as a model input.
OFFLINE_ALLOWLIST = {
    "google.com", "google.co.in", "youtube.com", "wikipedia.org", "amazon.in", "amazon.com", "flipkart.com", "myntra.com",
    "sbi.co.in", "onlinesbi.sbi", "sbi", "hdfcbank.com", "icicibank.com", "axisbank.com", "kotak.com", "pnbindia.in", "bankofbaroda.in",
    "paytm.com", "phonepe.com", "npci.org.in", "irctc.co.in", "incometax.gov.in", "uidai.gov.in", "epfindia.gov.in", "india.gov.in",
    "indiapost.gov.in", "bluedart.com", "delhivery.com", "dtdc.in", "rbi.org.in", "cybercrime.gov.in", "digilocker.gov.in",
    "github.com", "microsoft.com", "live.com", "office.com", "apple.com", "icloud.com", "netflix.com", "linkedin.com", "paypal.com",
    "facebook.com", "instagram.com", "whatsapp.com", "x.com", "twitter.com", "airtel.in", "jio.com", "swiggy.com", "zomato.com",
    "thapar.edu", "nptel.ac.in", "coursera.org", "stackoverflow.com", "usps.com", "dhl.com", "fedex.com", "royalmail.com", "gov.uk", "irs.gov",
    # official domains of common Indian banks, wallets, shops, couriers, telecoms and services
    "canarabank.com", "indusind.com", "idfcfirstbank.com", "yesbank.in", "unionbankofindia.co.in", "mobikwik.com", "cred.club", "meesho.com",
    "nykaa.com", "ajio.com", "bigbasket.com", "blinkit.com", "zeptonow.com", "croma.com", "tatacliq.com", "jiomart.com", "dominos.co.in",
    "eatsure.com", "ekartlogistics.com", "xpressbees.com", "shadowfax.in", "ecomexpress.in", "myvi.in", "bsnl.co.in", "spotify.com",
    "hotstar.com", "zee5.com", "uber.com", "olacabs.com", "rapido.bike", "makemytrip.com", "goibibo.com", "practo.com", "apollo247.com",
    "licindia.in", "hdfclife.com", "starhealth.in", "zerodha.com", "groww.in", "upstox.com", "parivahan.gov.in", "ihmcl.co.in", "sbicard.com",
    "chase.com", "wellsfargo.com", "bankofamerica.com", "barclays.co.uk", "hsbc.com", "santander.co.uk", "lloydsbank.com", "natwest.com",
    "citi.com", "venmo.com", "cash.app", "ups.com", "evri.com", "verizon.com", "att.com", "t-mobile.com", "vodafone.com", "ee.co.uk",
    "o2.co.uk", "dmv.ca.gov", "e-zpassny.com", "pay.google.com",
}
MULTI_TLD = ("co.in", "gov.in", "org.in", "ac.in", "net.in", "nic.in", "edu.in", "co.uk", "org.uk", "gov.uk", "ac.uk", "com.au",
             "com.br", "co.jp", "com.mx", "co.za", "com.cn", "com.tr", "co.id", "com.ar", "com.co", "com.pk", "com.ng")

# Model inputs. Scheme (http/https) and "www." are deliberately NOT model inputs: in public benign corpora they mostly
# reflect when/how a list was crawled, not whether a site is malicious. They are still shown as indicators.
URL_FEATURES = [
    "url_length", "host_length", "path_length", "query_length", "path_depth", "dot_count", "hyphen_count",
    "host_digit_count", "digit_ratio", "subdomain_depth", "has_ip_host", "has_at_symbol", "special_char_count",
    "suspicious_keyword_count", "is_shortener", "risky_tld", "tld_length", "host_entropy", "path_entropy",
    "longest_host_token", "has_port", "param_count", "has_exec_ext", "brand_in_subdomain", "brand_in_path",
    "brand_in_unofficial_domain", "free_hosting", "double_slash_in_path", "has_punycode",
]


def shannon_entropy(s: str) -> float:
    if not s:
        return 0.0
    counts = Counter(s)
    n = len(s)
    return -sum((c / n) * math.log2(c / n) for c in counts.values())


def _split_domain(host: str) -> tuple[str, str]:
    """(registered_domain, subdomain) with a small public-suffix heuristic incl. free-hosting platforms."""
    host = host.rstrip(".")
    for suf in FREE_HOSTING:
        if host == suf:
            return host, ""
        if host.endswith("." + suf):
            head = host[: -len(suf) - 1].split(".")
            return f"{head[-1]}.{suf}", ".".join(head[:-1])
    labels = host.split(".")
    if len(labels) <= 2 or _IP_RE.match(host):
        return host, ""
    suffix_len = 3 if host.endswith(MULTI_TLD) else 2
    return ".".join(labels[-suffix_len:]), ".".join(labels[:-suffix_len])


def registered_domain(host: str) -> str:
    return _split_domain((host or "").lower())[0]


_IP_RE = re.compile(r"^(\d{1,3}\.){3}\d{1,3}$")


def normalise_url(raw: str) -> str:
    raw = (raw or "").strip()
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", raw):
        raw = "http://" + raw
    return raw


def parse_url(raw: str) -> dict:
    url = normalise_url(raw)
    try:
        p = urlparse(url)
        host = (p.hostname or "").lower()
        port = p.port
    except ValueError:  # malformed netloc / port
        p, host, port = urlparse("http://invalid"), "", None
    return {"url": url, "scheme": p.scheme.lower(), "host": host, "port": port,
            "path": p.path or "", "query": p.query or "", "netloc": p.netloc}


def _brand_hits(text: str) -> bool:
    tokens = set(re.split(r"[^a-z0-9]+", text))
    return any(b in tokens or (len(b) >= 5 and b in text) for b in BRANDS)


def is_allowlisted(host: str) -> bool:
    host = (host or "").lower()
    return registered_domain(host) in OFFLINE_ALLOWLIST and host not in USER_CONTENT_HOSTS


def url_features(raw: str) -> dict:
    d = parse_url(raw)
    host = d["host"]
    host_nw = host[4:] if host.startswith("www.") else host
    path, query = d["path"], d["query"]
    body = host_nw + path + ("?" + query if query else "")  # URL without scheme / www.
    reg, sub = _split_domain(host_nw)
    tld = host_nw.rsplit(".", 1)[-1] if "." in host_nw else ""
    low = body.lower()
    host_tokens = [t for t in re.split(r"[.\-]", host_nw) if t]
    is_ip = bool(_IP_RE.match(host_nw)) or host_nw.startswith("[")
    return {
        "url_length": len(body),
        "host_length": len(host_nw),
        "path_length": len(path),
        "query_length": len(query),
        "path_depth": len([s for s in path.split("/") if s]),
        "dot_count": host_nw.count("."),
        "hyphen_count": host_nw.count("-"),
        "host_digit_count": sum(c.isdigit() for c in host_nw),
        "digit_ratio": sum(c.isdigit() for c in body) / max(len(body), 1),
        "subdomain_depth": len([s for s in sub.split(".") if s]),
        "has_ip_host": int(is_ip),
        "has_at_symbol": int("@" in d["netloc"]),
        "special_char_count": sum(1 for ch in body if ch in "@?&=%#~$!*;,_"),
        "suspicious_keyword_count": sum(k in low for k in SUSPICIOUS_KEYWORDS),
        "is_shortener": int(reg in SHORTENERS or host_nw in SHORTENERS),
        "risky_tld": int(tld in RISKY_TLDS),
        "tld_length": len(tld),
        "host_entropy": shannon_entropy(host_nw),
        "path_entropy": shannon_entropy(path + query),
        "longest_host_token": max((len(t) for t in host_tokens), default=0),
        "has_port": int(d["port"] not in (None, 80, 443)),
        "param_count": len(parse_qs(query)),
        "has_exec_ext": int(path.lower().endswith(EXEC_EXT)),
        "brand_in_subdomain": int(_brand_hits(sub) and not is_allowlisted(host)),
        "brand_in_path": int(_brand_hits(path.lower())),
        "brand_in_unofficial_domain": int(_brand_hits(reg) and reg not in OFFLINE_ALLOWLIST),
        "free_hosting": int(host_nw.endswith(FREE_HOSTING) or host_nw in USER_CONTENT_HOSTS),
        "double_slash_in_path": int("//" in path),
        "has_punycode": int("xn--" in host_nw),
        # indicators only (not model inputs)
        "is_https": int(d["scheme"] == "https"),
        "offline_allowlisted": int(is_allowlisted(host)),
    }


URL_FEATURE_DESCRIPTIONS = {
    "url_length": "URL length (without scheme)",
    "host_length": "Hostname length",
    "path_length": "Path length",
    "query_length": "Query string length",
    "dot_count": "Dots in hostname",
    "hyphen_count": "Hyphens in hostname",
    "digit_ratio": "Share of digits in URL",
    "subdomain_depth": "Number of subdomain levels",
    "is_https": "Uses HTTPS",
    "has_ip_host": "Host is a raw IP address",
    "has_at_symbol": "'@' before the host (user@host trick)",
    "special_char_count": "Special characters",
    "suspicious_keyword_count": "Phishing-style keywords (login, verify, kyc...)",
    "is_shortener": "Known URL shortener",
    "risky_tld": "High-abuse top-level domain",
    "host_entropy": "Randomness (entropy) of hostname",
    "path_entropy": "Randomness (entropy) of path/query",
    "has_port": "Non-standard port",
    "param_count": "Query parameter count",
    "has_exec_ext": "Path points to an executable / archive",
    "brand_in_subdomain": "Brand name used in a foreign subdomain",
    "brand_in_path": "Brand name only in path",
    "double_slash_in_path": "Double slash in path",
    "has_punycode": "Punycode (look-alike characters)",
    "offline_allowlisted": "Domain on offline allow-list",
    "path_depth": "Folders in the path",
    "host_digit_count": "Digits in hostname",
    "tld_length": "Top-level-domain length",
    "longest_host_token": "Longest word in hostname",
    "brand_in_unofficial_domain": "Brand name inside a non-official domain",
    "free_hosting": "Free / user-content hosting platform",
}

# ------------------------------------------------------------ messages -------
_TLDS = ("com|net|org|info|biz|io|co|app|dev|xyz|top|online|site|live|shop|store|click|link|me|ly|cc|tk|ml|ga|cf|gq|icu|cfd|sbs|bond|"
         "cyou|vip|buzz|rest|cam|monster|support|work|zip|mov|country|loan|tech|space|website|club|pro|page|run|gle|to|in|uk|us|ru|cn|pk|bd|"
         "lk|np|au|ca|de|fr|nl|es|it|jp|br|gov|edu|ac|sbi|bank|pay|help|care|services|today|world|life|fun|ink|ws|su|vn|id|ph|my|sg|"
         "ee|gs|st|gl|vc|la|lt|lv|pl|cz|sk|ro|bg|gr|pt|ch|se|dk|fi|ie|nz|za|mx|ar|cl|tr|ua|kz|sa|ae|qa|ng|ke|tw|hk|kr|th|tv|fm|gd|"
         "im|li|lu|mn|nu|sh|tl|cx|gg|pw|bz|cm|cd|one|mobi|xin|men|win|bid|date|review|stream|download|racing|party|science|trade|"
         "asia|cloud|digital|email|network|systems|solutions|center|express|delivery|group|global|news|blog|media|agency|company|"
         "business|finance|financial|money|credit|cash|loans|claims|tax|post|parcel|line|land|zone|host|press|best|plus|wiki|team")
_URL_RE = re.compile(r"(https?://[^\s<>\"']+|www\.[^\s<>\"']+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:" + _TLDS + r")\b(?:/[^\s<>\"']*)?)", re.I)
_NUM_RE = re.compile(r"\d[\d,\.]*")


_REPUTATION = None


def reputation_domains() -> frozenset:
    """Offline reputation list: curated official domains + popular domains (minus phishing-feed domains)."""
    global _REPUTATION
    if _REPUTATION is None:
        from pathlib import Path
        p = Path(__file__).resolve().parents[1] / "datasets" / "real" / "reputation_domains.txt"
        rep = set(OFFLINE_ALLOWLIST)
        if p.exists():
            rep |= {d.strip() for d in p.read_text().splitlines() if d.strip()}
        _REPUTATION = frozenset(rep)
    return _REPUTATION


def link_kind(url: str) -> str:
    """'officiallink' | 'shortlink' | 'unknownlink' - offline only, the link is never opened."""
    host = parse_url(url)["host"]
    reg = registered_domain(host[4:] if host.startswith("www.") else host)
    if reg in SHORTENERS or host in SHORTENERS:
        return "shortlink"
    if reg in reputation_domains() and host not in USER_CONTENT_HOSTS:
        return "officiallink"
    return "unknownlink"


_NAMES = None


def _names() -> frozenset:
    global _NAMES
    if _NAMES is None:
        from ml.lexicons import PEOPLE
        _NAMES = frozenset(n.lower() for n in PEOPLE + [
            "rahul", "priya", "amit", "neha", "arjun", "ananya", "rohan", "sneha", "karan", "pooja", "vikram", "isha", "aditya", "meera",
            "riya", "ravi", "sanjay", "anjali", "deepak", "kavya", "suresh", "ramesh", "sunita", "rakesh", "john", "sarah", "mike", "emma",
            "david", "james", "mary", "linda", "michael", "jennifer", "chris", "alex", "tom", "anna", "kate", "ben", "sam", "jack", "lisa"])
    return _NAMES


# Placeholders used by the IMC'25 corpus to anonymise messages, mapped to the same tokens that real
# text is reduced to below - so training text and live text look alike without inventing any values.
_PLACEHOLDERS = {"<url>": " urltoken unknownlink ", "<named_entity>": " brandtoken ", "<date_time>": " numtoken ",
                 "<phone_number>": " longnumtoken ", "<email_address>": " emailtoken ", "<location>": " ", "<nrp>": " "}
_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_BRAND_RE = None


def _brand_re():
    """Organisation names -> 'brandtoken', so a brand name alone never decides the label (scam corpora mention brands far more)."""
    global _BRAND_RE
    if _BRAND_RE is None:
        from ml.lexicons import ALL_ENTITIES
        extra = ["state bank of india", "sbi", "hdfc", "icici", "axis", "kotak", "pnb", "yono", "netbanking", "net banking", "rbi", "npci",
                 "india post", "indiapost", "bluedart", "delhivery", "fedex", "dhl", "usps", "ups", "royal mail", "hermes", "evri", "amazon", "flipkart",
                 "paypal", "paytm", "phonepe", "gpay", "google pay", "netflix", "apple", "icloud", "microsoft", "outlook", "office365", "whatsapp",
                 "instagram", "facebook", "meta", "jio", "airtel", "vodafone", "bsnl", "verizon", "at&t", "t-mobile", "irs", "hmrc", "uidai", "aadhaar",
                 "income tax", "epfo", "fastag", "e-zpass", "ezpass", "chase", "wells fargo", "bank of america", "citi", "citibank", "barclays", "hsbc",
                 "santander", "lloyds", "natwest", "commbank", "nab", "anz", "westpac", "td bank", "coinbase", "binance"]
        names = sorted({n.lower() for n in ALL_ENTITIES + extra}, key=len, reverse=True)
        _BRAND_RE = re.compile(r"(?<![a-z0-9])(" + "|".join(re.escape(n) for n in names) + r")(?![a-z0-9])")
    return _BRAND_RE


def clean_message(text: str) -> str:
    import html
    t = html.unescape(text or "").replace("<#>", " 123 ").lower()
    for k, v in _PLACEHOLDERS.items():
        t = t.replace(k, v)
    t = re.sub(r"<[a-z_]+>", " ", t)
    t = _EMAIL_RE.sub(" emailtoken ", t)
    t = _URL_RE.sub(lambda m: f" urltoken {link_kind(m.group(0).rstrip('.,);]'))} ", t)
    t = _brand_re().sub(" brandtoken ", t)
    t = re.sub(r"(rs\.?|inr|₹|\$|£|€)\s*\d[\d,\.]*", " moneytoken ", t)
    t = re.sub(r"\b\d{4,}\b", " longnumtoken ", t)
    t = _NUM_RE.sub(" numtoken ", t)
    t = re.sub(r"[^a-z\s]", " ", t)
    names = _names()
    return " ".join("nametoken" if w in names else w for w in t.split())


def extract_urls(text: str) -> list[str]:
    return [m.group(0).rstrip(".,);]") for m in _URL_RE.finditer(text or "")]


# Rule-based linguistic indicator lexicons. These are *transparent heuristics
# shown alongside* the ML score; they are not inputs to the ML classifier.
SIGNAL_LEXICON = {
    "urgency": ["urgent", "immediately", "now", "today", "within 24", "expires", "last chance", "hurry", "asap", "final notice", "act fast"],
    "fear_threat": ["blocked", "suspended", "arrest", "legal action", "penalty", "fir ", "deactivated", "freeze", "frozen", "terminated", "warrant", "seized"],
    "otp_credential": ["otp", "pin", "cvv", "password", "passcode", "verification code", "share the code", "login details"],
    "payment_demand": ["pay ", "transfer", "send money", "upi", "processing fee", "registration fee", "deposit", "refundable", "customs", "collect request"],
    "reward_lure": ["won", "winner", "lottery", "prize", "reward", "cashback", "gift", "lucky", "jackpot", "free", "bonus"],
    "authority_impersonation": ["rbi", "income tax", "police", "cbi", "customs", "bank officer", "support team", "official", "department", "customer care", "trai"],
    "verification_pressure": ["verify", "update kyc", "kyc", "re-verify", "confirm your", "validate", "reactivate", "link your aadhaar", "pan"],
    "suspicious_instruction": ["click", "download", "install", "anydesk", "teamviewer", "apk", "scan the qr", "do not tell", "keep confidential", "call this number"],
}
SIGNAL_LABELS = {
    "urgency": "Urgency pressure",
    "fear_threat": "Fear / threat language",
    "otp_credential": "OTP / credential request",
    "payment_demand": "Payment or UPI demand",
    "reward_lure": "Reward / lottery lure",
    "authority_impersonation": "Authority impersonation",
    "verification_pressure": "Account-verification pressure",
    "suspicious_instruction": "Suspicious instruction",
}


_SIGNAL_RES = None


def message_signals(text: str) -> list[dict]:
    """Whole-word matches only (so 'pin' never fires on 'shopping', 'won' never on 'won't')."""
    global _SIGNAL_RES
    if _SIGNAL_RES is None:
        _SIGNAL_RES = {k: [(w.strip(), re.compile(r"(?<![a-z0-9])" + re.escape(w.strip()) + r"(?![a-z0-9'])")) for w in ws]
                       for k, ws in SIGNAL_LEXICON.items()}
    low = (text or "").lower()
    out = []
    for key, pats in _SIGNAL_RES.items():
        hits = [w for w, rx in pats if rx.search(low)]
        if hits:
            out.append({"id": key, "label": SIGNAL_LABELS[key], "matches": hits[:5], "strength": min(1.0, len(hits) / 3)})
    return out
