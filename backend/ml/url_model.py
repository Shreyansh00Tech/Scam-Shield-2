"""URL scoring shared by training and the API (offline - the URL is only read as text).

Two views of the same string are combined:
  * xgboost / random_forest / svm  - 29 hand-crafted lexical features (length, entropy, brand-in-subdomain, ...)
  * char_ngram_lr                  - logistic regression on character 3-5-grams of host + path
  * ensemble                       - mean of xgboost and char_ngram_lr
"""
from __future__ import annotations

import re

import pandas as pd

from ml.features import URL_FEATURES, url_features

FEATURE_MODELS = ("random_forest", "xgboost", "svm")


def url_text(url: str) -> str:
    u = (url or "").strip().lower()
    u = re.sub(r"^[a-z]+://", "", u)
    return re.sub(r"^www\d?\.", "", u)


def url_proba(bundle: dict, url: str):
    """-> (probability of phishing, lexical feature dict, scaled feature row)."""
    feats = url_features(url)
    Xs = bundle["scaler"].transform(pd.DataFrame([feats])[URL_FEATURES])
    models, best = bundle["models"], bundle["best"]

    def one(name):
        if name == "char_ngram_lr":
            return float(models[name].predict_proba(bundle["char_vectorizer"].transform([url_text(url)]))[0, 1])
        return float(models[name].predict_proba(Xs)[0, 1])

    p = (one("xgboost") + one("char_ngram_lr")) / 2 if best == "ensemble" else one(best)
    return p, feats, Xs
