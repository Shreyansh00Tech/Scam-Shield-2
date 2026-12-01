"""Dataset loading. Every training row comes from a published, real-world dataset.

messages : datasets/real/messages_real.csv          IMC'25 "Fishing for Smishing" (scam) + UCI SMS Spam Collection (ham & spam)
           datasets/real/messages_external_ncsu.csv  NCSU / IEEE S&P 2024 smishing corpus - external test only, never trained on
urls     : datasets/real/urls_real.csv              PhishTank, Phishing.Database, NCSU smishing URLs (phishing)
                                                    UNB ISCX-URL-2016 benign + OpenDNS/Alexa top domains (legitimate)
eval     : datasets/eval/*.csv                      small hand-written check sets, used only for testing

Transactions have no training data: they are scored by the transparent rules in ml/txn_rules.py.

Rebuild the real files with:  python scripts/build_real_datasets.py
"""
from __future__ import annotations

import pandas as pd

from app.config import DATASETS_DIR

REAL = DATASETS_DIR / "real"
EVAL = DATASETS_DIR / "eval"


def _need(name: str):
    p = REAL / name
    if not p.exists():
        raise FileNotFoundError(f"datasets/real/{name} missing - run: python scripts/build_real_datasets.py")
    return p


def load_messages() -> pd.DataFrame:
    df = pd.read_csv(_need("messages_real.csv")).dropna(subset=["text"])
    df["text"] = df["text"].astype(str)
    return df.reset_index(drop=True)


def load_messages_external() -> pd.DataFrame | None:
    p = REAL / "messages_external_ncsu.csv"
    return pd.read_csv(p) if p.exists() else None


def load_urls() -> pd.DataFrame:
    return pd.read_csv(_need("urls_real.csv")).dropna(subset=["url"]).reset_index(drop=True)


def load_eval(kind: str, prefix: str = "sanity") -> pd.DataFrame | None:
    p = EVAL / f"{prefix}_{kind}.csv"
    return pd.read_csv(p) if p.exists() else None
