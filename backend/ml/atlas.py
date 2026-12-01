"""The Scam Atlas: a 2-D survey map of every real message in the project.

Build (training time)
    corpus    IMC'25 smishing reports + NCSU (IEEE S&P 2024) smishing + UCI SMS (spam and everyday)
    text      the same cleaner as the classifier (brands, names, numbers, links -> neutral tokens)
    vectors   TF-IDF word 1-2-grams -> 60-d truncated SVD (L2-normalised)
    map       t-SNE to 2-D (fixed seed)                        - unsupervised: labels are never used
    regions   k-means on the 2-D map -> "territories"          - contiguous areas you can see
    names     each territory is named from its most distinctive words (toponym lexicon below);
              the words themselves are shipped with the map so every name can be checked

Locate (any new message, milliseconds)
    cosine similarity against all real messages (TF-IDF) -> the closest precedents
    pin = similarity-weighted position of the closest precedents (standard out-of-sample t-SNE placement)
    territory = the k-means region the pin falls in (nearest territory centroid on the map)

The map is a picture of resemblance, not a verdict: the classifier and rules still decide the score.
"""
from __future__ import annotations

import json
import re
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.manifold import TSNE
from sklearn.preprocessing import normalize

from app.config import MODELS_DIR, REPORTS_DIR, SEED, TAXONOMY_NAME
from ml.data_loading import load_messages, load_messages_external
from ml.features import clean_message

WORLD_W = 1000
N_TERRITORIES = 18
KINDS = ["scam", "spam", "everyday"]  # 0 reported scam (IMC'25 / NCSU) - 1 UCI spam - 2 UCI everyday message
SOURCE_LABEL = {"imc25_smishing": "IMC'25 smishing report", "ncsu_sms_phishing": "NCSU smishing corpus (S&P'24)",
                "uci_sms_spam": "UCI SMS Spam Collection"}
TOKENS = {"numtoken", "longnumtoken", "moneytoken", "urltoken", "unknownlink", "officiallink", "shortlink", "brandtoken",
          "nametoken", "emailtoken"}

# Toponyms: a territory takes the name whose word-set best matches its most distinctive words.
# A scam-sounding name is only given to a territory that is mostly reported scams, and a meadow-ish
# name only to one that is mostly everyday messages, so a name never misdescribes what lives there.
TOPONYMS = [
    ("Parcel-Held Province", "scam", {"parcel", "package", "customs", "delivery", "confirm", "pay", "shipment", "held", "customs fees"}),
    ("Wrong-Address Reach", "scam", {"address", "deliver", "deliver package", "shipping", "center", "costs", "redelivery", "delivery", "package"}),
    ("KYC Valley", "scam", {"kyc", "pan", "pan card", "update pan", "dear customer", "aadhaar", "dear", "customer"}),
    ("Account-Blocked Ridge", "scam", {"blocked", "security", "debit card", "card", "debit", "reasons", "suspended", "locked", "access", "security reasons"}),
    ("Payment-Update Fen", "scam", {"payment", "update", "avoid", "details", "check", "file", "billing", "failed", "information", "check urltoken"}),
    ("Tax-Refund Heights", "scam", {"refund", "tax", "tax refund", "visit", "visit urltoken", "government", "eligible", "refund numtoken"}),
    ("Debt-Seizure Fort", "scam", {"debt", "outstanding", "seizure", "court", "legal", "fine", "penalty", "follow", "outstanding debt"}),
    ("Customer-Care Cove", "scam", {"customer care", "care", "sim", "customer", "helpline", "executive", "dear customer"}),
    ("Click-Here Crossing", "scam", {"click", "click urltoken", "account", "information", "verify", "update", "click link"}),
    ("OTP-Share Pass", "scam", {"code", "verification code", "share", "otp", "new message", "new", "message", "numtoken new"}),
    ("Wrong-Number Coast", "scam", {"hi", "hello", "want", "order", "need", "hi brandtoken", "sorry", "hey", "wrong number"}),
    ("Prize-Number Isles", "scam", {"won", "prize", "claim", "winner", "cash", "credit", "credit card", "number", "award", "selected"}),
    ("Recharge & Data Bay", "scam", {"data", "gb", "dial", "dial numtoken", "recharge", "mobile", "time", "plan", "validity"}),
    ("Hi-Mum Harbour", "scam", {"mum", "mom", "dad", "phone broke", "new number", "mum new"}),
    ("Easy-Job Plains", "scam", {"job", "salary", "part time", "earn", "daily", "income", "hiring", "task"}),
    ("Crypto Heights", "scam", {"crypto", "bitcoin", "investment", "profit", "trading", "usdt", "invest"}),
    ("Reply-STOP Moors", "any", {"stop", "reply", "reply stop", "free", "txt", "send", "phone", "electricity", "ringtone"}),
    ("Quiet Chat Meadows", "everyday", {"ok", "come", "going", "later", "yeah", "ll", "wat", "tell"}),
    ("Sweet-Nothing Shire", "everyday", {"like", "da", "lor", "love", "got", "did", "ur", "miss"}),
    ("Good-Night Commons", "everyday", {"good", "night", "morning", "just", "lol", "dont", "sleep", "good night"}),
    ("Let-Me-Know Lanes", "everyday", {"know", "let", "way", "home", "don", "sorry", "let know", "want"}),
]
FALLBACK = {"scam": ["Unmapped Scam Steppe", "Far Scam Reaches"], "spam": ["Old-Spam Marshes"], "everyday": ["Small-Talk Fields", "Everyday Downs"]}


def _corpus() -> pd.DataFrame:
    r = load_messages()[["text", "label", "category", "source"]]
    e = load_messages_external()
    parts = [r]
    if e is not None:
        e = e.assign(category=None)[["text", "label", "category", "source"]]
        parts.append(e)
    df = pd.concat(parts, ignore_index=True)
    df["text"] = df["text"].astype(str).str.strip()
    df["kind"] = np.where(df["source"] == "uci_sms_spam", np.where(df["label"] == 1, "spam", "everyday"), "scam")
    return df


def _name_territories(kinds, X, terms, lab, k):
    gmean = np.asarray(X.mean(axis=0)).ravel()
    info = []
    for c in range(k):
        m = lab == c
        score = np.asarray(X[m].mean(axis=0)).ravel() - gmean
        order = np.argsort(-score)
        top = [t for t in terms[order[:30]] if not (set(t.split()) <= TOKENS)][:10]
        share = {kk: float((kinds[m] == i).mean()) for i, kk in enumerate(KINDS)}
        info.append({"id": c, "top": top, "share": share, "size": int(m.sum())})

    def allowed(kind, share):
        return kind == "any" or (kind == "scam" and share["scam"] >= 0.5) or (kind == "everyday" and share["everyday"] >= 0.5)

    def fit(top, words):
        return sum(1.0 / (1 + 0.35 * i) for i, t in enumerate(top) if t in words)

    pairs = sorted(((fit(ci["top"], w), ci["id"], name) for ci in info for name, kind, w in TOPONYMS if allowed(kind, ci["share"])),
                   reverse=True)
    names, used = {}, set()
    for s, cid, name in pairs:
        if s <= 0 or cid in names or name in used:
            continue
        names[cid] = name
        used.add(name)
    for ci in info:
        if ci["id"] not in names:
            major = max(ci["share"], key=ci["share"].get)
            pool = [n for n in FALLBACK[major] if n not in used] or [f"{ci['top'][0].title()} Reaches"]
            names[ci["id"]] = pool[0]
            used.add(pool[0])
    return info, names


def build_atlas(log=print) -> dict:
    t0 = time.time()
    df = _corpus()
    clean = df["text"].map(clean_message)
    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=30000, sublinear_tf=True, stop_words="english", dtype=np.float32)
    X = vec.fit_transform(clean)
    Z = normalize(TruncatedSVD(60, random_state=SEED).fit_transform(X))
    Y = TSNE(2, perplexity=40, init="pca", learning_rate="auto", random_state=SEED, n_jobs=2).fit_transform(Z)
    # world coordinates: x in 0..1000, y keeps the projection's aspect ratio
    Y = Y - Y.min(axis=0)
    scale = (WORLD_W - 40) / Y[:, 0].max()
    Y = Y * scale + 20
    world_h = int(np.ceil(Y[:, 1].max() + 20))
    lab = KMeans(N_TERRITORIES, n_init=10, random_state=SEED).fit_predict(Y / WORLD_W)
    terms = np.array(vec.get_feature_names_out())
    kinds = df["kind"].map({k: i for i, k in enumerate(KINDS)}).to_numpy(np.uint8)
    info, names = _name_territories(kinds, X, terms, lab, N_TERRITORIES)
    territories = []
    for ci in info:
        m = lab == ci["id"]
        cx, cy = np.median(Y[m], axis=0)
        cat = df.loc[m & (df["category"].notna()) & (~df["category"].isin(["legitimate", "unspecified_scam"])), "category"].value_counts()
        territories.append({
            "id": ci["id"], "name": names[ci["id"]], "x": round(float(cx), 1), "y": round(float(cy), 1), "size": ci["size"],
            "scam_share": round(float((kinds[m] == 0).mean()), 3), "spam_share": round(float((kinds[m] == 1).mean()), 3),
            "everyday_share": round(float((kinds[m] == 2).mean()), 3), "top_words": ci["top"][:6],
            "main_category": TAXONOMY_NAME.get(cat.index[0]) if len(cat) else None,
        })
    coords = np.rint(Y).astype(np.int16)
    payload = {
        "n": int(len(df)), "world": [WORLD_W, world_h],
        "x": coords[:, 0].tolist(), "y": coords[:, 1].tolist(), "k": kinds.tolist(), "t": lab.astype(int).tolist(),
        "kinds": KINDS, "territories": territories,
        "counts": {k: int((kinds == i).sum()) for i, k in enumerate(KINDS)},
        "sources": [{"name": "Fishing for Smishing (IMC 2025)", "n": int((df.source == "imc25_smishing").sum())},
                    {"name": "On SMS Phishing Tactics and Infrastructure (IEEE S&P 2024)", "n": int((df.source == "ncsu_sms_phishing").sum())},
                    {"name": "UCI SMS Spam Collection", "n": int((df.source == "uci_sms_spam").sum())}],
        "method": "TF-IDF word 1-2-grams -> 60-d SVD -> t-SNE (perplexity 40); territories = k-means on the map; "
                  "names from each territory's most distinctive words.",
        "generated_at": time.strftime("%Y-%m-%d %H:%M"),
    }
    (REPORTS_DIR / "atlas_map.json").write_text(json.dumps(payload, separators=(",", ":")))
    joblib.dump({"vectorizer": vec, "X": X.tocsr(), "coords": coords, "kinds": kinds, "territory": lab.astype(np.uint8),
                 "texts": df["text"].tolist(), "sources": df["source"].tolist(), "categories": df["category"].tolist(),
                 "territories": territories, "world": [WORLD_W, world_h]}, MODELS_DIR / "atlas_bundle.joblib", compress=3)
    log(f"ATLAS: {len(df)} real messages mapped, {N_TERRITORIES} territories in {time.time() - t0:.0f}s: "
        + ", ".join(t["name"] for t in sorted(territories, key=lambda t: -t["size"])))
    return {"n": int(len(df)), "territories": [{k: t[k] for k in ("name", "size", "scam_share", "top_words")} for t in territories],
            "method": payload["method"]}


_LISTLIKE = re.compile(r"^\s*\[\s*['\"].*['\"]\s*\]\s*$", re.S)


def display_text(t: str) -> str:
    """A few corpus rows are stored as a Python list of message parts - show them as plain text."""
    if _LISTLIKE.match(t or ""):
        parts = [a or b for a, b in re.findall(r"'((?:[^'\\]|\\.)*)'|\"((?:[^\"\\]|\\.)*)\"", t)]
        parts = [p.strip() for p in parts if p.strip()]
        if parts:
            return " ".join(parts)
    return t


class Atlas:
    """Serving side: find where a message lands and which real messages it resembles."""

    def __init__(self, bundle: dict):
        self.vec, self.X = bundle["vectorizer"], bundle["X"]
        self.coords, self.kinds, self.terr = bundle["coords"], bundle["kinds"], bundle["territory"]
        self.texts, self.sources, self.categories = bundle["texts"], bundle["sources"], bundle["categories"]
        self.territories = {t["id"]: {**t, "main_category": t.get("main_category") if "_" not in str(t.get("main_category")) else None}
                            for t in bundle["territories"]}
        self.world = bundle["world"]
        # k-means centroids on the flat map (= mean of each territory): a pin belongs to the region it is drawn in
        ids = sorted(self.territories)
        self.center_ids = np.array(ids)
        self.centers = np.array([self.coords[self.terr == i].mean(axis=0) for i in ids], dtype=float)

    def point(self, i: int) -> dict:
        cat = self.categories[i]
        return {"id": int(i), "text": display_text(self.texts[i]), "source": SOURCE_LABEL.get(self.sources[i], self.sources[i]),
                "kind": KINDS[int(self.kinds[i])], "x": int(self.coords[i, 0]), "y": int(self.coords[i, 1]),
                "category": TAXONOMY_NAME.get(cat) if isinstance(cat, str) and cat not in ("legitimate", "unspecified_scam") else None,
                "territory": self.territories[int(self.terr[i])]["name"]}

    def locate(self, text: str, k: int = 6) -> dict:
        q = self.vec.transform([clean_message(text)])
        if q.nnz == 0:
            cx, cy = self.world[0] / 2, self.world[1] / 2
            return {"x": cx, "y": cy, "uncharted": True, "exact_match": False, "territory": None, "precedents": [], "max_similarity": 0.0}
        sims = (self.X @ q.T).toarray().ravel()
        top = np.argpartition(-sims, 8)[:8]
        top = top[np.argsort(-sims[top])]
        s = np.clip(sims[top], 1e-6, None)
        w = s ** 4
        x, y = (self.coords[top] * w[:, None]).sum(axis=0) / w.sum()
        terr = self.territories[int(self.center_ids[np.argmin(((self.centers - [x, y]) ** 2).sum(axis=1))])]
        best = float(sims[top[0]])
        precedents = [{**self.point(int(i)), "similarity": round(float(sims[i]), 3)} for i in top[:k]]
        return {"x": round(float(x), 1), "y": round(float(y), 1), "uncharted": best < 0.12, "exact_match": best > 0.97,
                "max_similarity": round(best, 3),
                "territory": {kk: terr[kk] for kk in ("id", "name", "size", "scam_share", "everyday_share", "top_words", "main_category")},
                "precedents": precedents}


if __name__ == "__main__":
    build_atlas()
