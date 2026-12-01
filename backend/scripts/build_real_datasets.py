"""Download public, openly licensed datasets from GitHub and turn them into compact,
de-duplicated training files under datasets/real/ (these processed files are committed,
so Docker/Render builds never need network access).

Sources (see datasets/real/SOURCES.md for citations and licences):
  messages  - IMC'25 "Fishing for Smishing" (CC-BY-4.0)       real scam SMS, scam_type labels
            - UCI SMS Spam Collection (via justmarkham mirror)  real ham + spam
            - NCSU "On SMS Phishing Tactics" (MIT)              real scam SMS -> EXTERNAL test only
  urls      - PhishTank online-valid snapshot (via shreyagopal) real phishing URLs
            - mitchellkrogza/Phishing.Database (MIT)            real phishing URLs
            - UNB ISCX-URL-2016 benign list (via shreyagopal)    real benign URLs
            - OpenDNS / Alexa public top-domain lists            real popular domains (homepage URLs)
            - curated link lists (free-programming-books, public-apis, free-for-dev, ...)
                                                                 real, human-curated legitimate URLs with paths

Run:  python scripts/build_real_datasets.py          (needs internet once)
"""
from __future__ import annotations

import csv
import hashlib
import io
import random
import re
import sys
import urllib.request
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import DATASETS_DIR, SEED  # noqa: E402
from ml.features import FREE_HOSTING, SHORTENERS, USER_CONTENT_HOSTS, clean_message, parse_url, registered_domain  # noqa: E402

RAW = "https://raw.githubusercontent.com"
SOURCES = {
    "imc25": f"{RAW}/reportsmishing/Smishing-Dataset-IMC25/main/dataset/final_dataset_output.csv",
    "ncsu": f"{RAW}/wspr-ncsu/sms-phishing/main/phishing_messages.csv",
    "uci": f"{RAW}/justmarkham/pycon-2016-tutorial/master/data/sms.tsv",
    "iscx_benign": f"{RAW}/shreyagopal/Phishing-Website-Detection-by-Machine-Learning-Techniques/master/DataFiles/1.Benign_list_big_final.csv",
    "phishtank": f"{RAW}/shreyagopal/Phishing-Website-Detection-by-Machine-Learning-Techniques/master/DataFiles/2.online-valid.csv",
    "phishdb": f"{RAW}/mitchellkrogza/Phishing.Database/master/phishing-links-ACTIVE.txt",
    "top_domains": f"{RAW}/opendns/public-domain-lists/master/opendns-top-domains.txt",
    "top_domains_alexa": f"{RAW}/zer0h/top-1000000-domains/master/top-10000-domains",
    # human-curated link collections: real legitimate pages (with real paths) on thousands of sites
    "curated_fpb_langs": f"{RAW}/EbookFoundation/free-programming-books/main/books/free-programming-books-langs.md",
    "curated_fpb_subjects": f"{RAW}/EbookFoundation/free-programming-books/main/books/free-programming-books-subjects.md",
    "curated_fpb_courses": f"{RAW}/EbookFoundation/free-programming-books/main/courses/free-courses-en.md",
    "curated_public_apis": f"{RAW}/public-apis/public-apis/master/README.md",
    "curated_free_for_dev": f"{RAW}/ripienaar/free-for-dev/master/README.md",
    "curated_secret_knowledge": f"{RAW}/trimstray/the-book-of-secret-knowledge/master/README.md",
    "curated_awesome_python": f"{RAW}/vinta/awesome-python/master/README.md",
}
CURATED = [k for k in SOURCES if k.startswith("curated_")]
CACHE = DATASETS_DIR / "raw" / "_cache"
OUT = DATASETS_DIR / "real"
rng = random.Random(SEED)

# imc25 scam_type -> ScamShield taxonomy id (None = scam, but no specific category)
IMC_CATEGORY = {"banking": "bank_phishing", "delivery": "delivery_courier", "government": "govt_police_impersonation",
                "telecom": "impersonation", "hey mum/dad": "emergency_family", "wrong number": "other_social_engineering",
                "spam": None, "others": None}
MAX_SCAM_MESSAGES = 12000  # de-duplicated campaigns kept; class weights handle the imbalance


def fetch(name: str) -> bytes:
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / name
    if not p.exists():
        print(f"  downloading {name} ...", flush=True)
        with urllib.request.urlopen(SOURCES[name], timeout=300) as r:
            p.write_bytes(r.read())
    return p.read_bytes()


def group_key(text: str) -> str:
    """Near-duplicate key: same campaign wording (numbers/links normalised) -> same group, so it never straddles splits."""
    sig = " ".join(clean_message(text).split()[:12])
    return hashlib.md5(sig.encode()).hexdigest()[:12]


def _reputable_candidate(d: str) -> bool:
    if not d or d.startswith("#") or "." not in d:
        return False
    reg = registered_domain(d)
    return not (reg in SHORTENERS or d in USER_CONTENT_HOSTS or d.endswith(FREE_HOSTING) or reg.endswith(FREE_HOSTING)
                or "blogspot." in d or reg in {"amazonaws.com", "cloudfront.net", "googleusercontent.com", "azureedge.net", "000webhost.com",
                                                "wix.com", "weebly.com", "wordpress.com", "tumblr.com", "googleapis.com", "windows.net"})


def is_englishish(t: str) -> bool:
    words = re.findall(r"[a-z']+", t.lower())
    if len(words) < 4:
        return False
    common = {"the", "your", "you", "to", "is", "has", "been", "for", "and", "a", "of", "on", "in", "please", "click", "here", "we", "account", "now"}
    return sum(w in common for w in words) / len(words) > 0.12 and sum(ord(c) < 128 for c in t) / max(len(t), 1) > 0.95


# ---------------------------------------------------------------- URLs ----
def build_urls():
    print("URLS")
    phish = []
    pt = pd.read_csv(io.BytesIO(fetch("phishtank")))
    phish += [(u, "phishtank") for u in pt["url"].dropna()]
    lines = fetch("phishdb").decode("utf-8", "replace").splitlines()
    rng.shuffle(lines)
    phish += [(u.strip(), "phishing_database") for u in lines[:60000] if u.startswith("http")]
    ncsu_urls = []
    for row in _ncsu_rows():
        ncsu_urls += [(u, "ncsu_sms_phishing") for u in re.findall(r"https?://[^\s\"'<>]+", row)]
    phish += ncsu_urls

    benign = [(u, "unb_iscx_url2016") for u in pd.read_csv(io.BytesIO(fetch("iscx_benign")), header=None)[0].dropna()]
    top = []
    for name in ("top_domains", "top_domains_alexa"):
        top += [d.strip().lower() for d in fetch(name).decode().splitlines() if d.strip() and not d.startswith("#")]
    top = list(dict.fromkeys(d for d in top if _reputable_candidate(d)))
    for d in top:  # real popular domains, as their real homepage URL (no invented paths)
        benign.append((f"https://{d}/", "top_domains"))
    for name in CURATED:  # markdown links from curated lists: real pages, real paths
        for u in re.findall(r"\]\((https?://[^)\s]+)\)", fetch(name).decode("utf-8", "replace")):
            host = parse_url(u)["host"]
            if host and _reputable_candidate(host) and registered_domain(host) not in SHORTENERS:
                benign.append((u, "curated_link_lists"))
    rows, per_domain = [], {}
    for (u, src), label in [(x, "phishing") for x in phish] + [(x, "legitimate") for x in benign]:
        u = u.strip().strip('.,;)')
        if len(u) < 8 or len(u) > 600:
            continue
        dom = registered_domain(parse_url(u)["host"])
        if not dom:
            continue
        cap = 40 if label == "legitimate" else 4  # keep domain diversity (no single site dominates)
        k = (label, dom)
        if per_domain.get(k, 0) >= cap:
            continue
        per_domain[k] = per_domain.get(k, 0) + 1
        rows.append({"url": u, "label": label, "source": src, "domain": dom})
    df = pd.DataFrame(rows).drop_duplicates("url")
    # a registered domain must have one label only (drops e.g. hosting platforms seen on both sides)
    both = df.groupby("domain")["label"].nunique()
    df = df[~df["domain"].isin(both[both > 1].index)]
    legit, ph = df[df.label == "legitimate"], df[df.label == "phishing"]
    ph = ph.sample(n=min(len(ph), int(len(legit) * 1.1)), random_state=SEED)
    df = pd.concat([legit, ph]).sample(frac=1, random_state=SEED)
    df["provenance"] = "real_dataset"
    df.to_csv(OUT / "urls_real.csv", index=False)
    # offline reputation list: popular domains minus anything seen in a phishing feed
    phish_domains = {registered_domain(parse_url(u)["host"]) for u, _ in phish}
    rep = sorted({registered_domain(d) for d in top} - phish_domains)
    (OUT / "reputation_domains.txt").write_text("\n".join(rep) + "\n")
    print(f"  reputation_domains.txt: {len(rep)} domains (top lists minus phishing-feed domains)")
    print(f"  urls_real.csv: {len(df)} rows  {df.label.value_counts().to_dict()}  domains={df.domain.nunique()}")


# ------------------------------------------------------------ messages ----
def _ncsu_rows():
    text = fetch("ncsu").decode("utf-8", "replace")
    r = csv.reader(io.StringIO(text))
    next(r)
    for row in r:
        if len(row) >= 4:
            yield row[3]


def build_messages():
    print("MESSAGES")
    imc = pd.read_csv(io.BytesIO(fetch("imc25")), low_memory=False)
    imc["en"] = [t if str(l).lower() == "english" else tr for t, l, tr in zip(imc["text"], imc["language"], imc["translation"])]
    imc = imc.dropna(subset=["en"])
    imc["en"] = imc["en"].astype(str)  # anonymisation placeholders are kept; clean_message maps them to neutral tokens
    imc = imc[imc["en"].str.len() >= 20]
    imc["group"] = imc["en"].map(group_key)
    imc = imc.drop_duplicates("group")  # one message per campaign wording
    small = imc[imc["scam_type"].isin(["hey mum/dad", "wrong number", "telecom", "government", "delivery"])]
    rest = imc.drop(small.index)
    rest = rest.sample(n=min(len(rest), MAX_SCAM_MESSAGES - len(small)), random_state=SEED)
    imc = pd.concat([small, rest])
    scams = pd.DataFrame({"text": imc["en"], "label": 1, "category": imc["scam_type"].map(IMC_CATEGORY).fillna("unspecified_scam"),
                          "source": "imc25_smishing", "group": "imc_" + imc["group"]})

    uci = pd.read_csv(io.BytesIO(fetch("uci")), sep="\t", header=None, names=["label", "text"]).dropna()
    uci["group"] = "uci_" + uci["text"].map(group_key)
    uci = uci.drop_duplicates("group")
    uci_df = pd.DataFrame({"text": uci["text"], "label": (uci["label"] == "spam").astype(int),
                           "category": uci["label"].map({"spam": "unspecified_scam", "ham": "legitimate"}), "source": "uci_sms_spam", "group": uci["group"]})
    df = pd.concat([scams, uci_df], ignore_index=True)
    df["provenance"] = "real_dataset"
    df.to_csv(OUT / "messages_real.csv", index=False)
    print(f"  messages_real.csv: {len(df)} rows  scam={int(df.label.sum())} legit={int((df.label == 0).sum())}")
    print("  categories:", df[df.label == 1].category.value_counts().to_dict())

    # external, never-trained-on test source
    ext = pd.DataFrame({"text": list(_ncsu_rows())})
    ext = ext[ext["text"].map(is_englishish)]
    ext["group"] = ext["text"].map(group_key)
    ext = ext.drop_duplicates("group").sample(frac=1, random_state=SEED).head(3000)
    ext["label"] = 1
    ext["source"] = "ncsu_sms_phishing"
    ext[["text", "label", "source"]].to_csv(OUT / "messages_external_ncsu.csv", index=False)
    print(f"  messages_external_ncsu.csv: {len(ext)} english scam messages (external test only)")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    build_urls()
    build_messages()


if __name__ == "__main__":
    main()
