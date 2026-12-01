"""Train the message and URL models on real public data, evaluate leak-free, write artefacts.

    python -m ml.train_all            (from backend/)

Leakage rules enforced here
  * every TF-IDF vectoriser / scaler is fit on the TRAIN split only
  * messages are split by campaign/template group, URLs by registered domain (StratifiedGroupKFold)
  * class-imbalance handling (class weights / under-sampling for SVM) happens inside the training split only
  * model choice and thresholds use the VALIDATION split; the TEST split is reported once
Transactions are not trained: they use the transparent rules in ml/txn_rules.py.
"""
from __future__ import annotations

import json
import sys
import time
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import shap
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, confusion_matrix, f1_score,  # noqa: E402
                             precision_recall_curve, precision_score, recall_score, roc_auc_score)
from sklearn.model_selection import StratifiedGroupKFold  # noqa: E402
from sklearn.naive_bayes import MultinomialNB  # noqa: E402
from sklearn.pipeline import FeatureUnion, Pipeline  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402
from sklearn.svm import SVC, LinearSVC  # noqa: E402
from xgboost import XGBClassifier  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import (FUSION_WEIGHTS, MIN_ANY_SAMPLES_EXPERIMENTAL, MIN_REAL_SAMPLES_SUPPORTED,  # noqa: E402
                        MODELS_DIR, REPORTS_DIR, SEED, TAXONOMY)
from ml.data_loading import load_eval, load_messages, load_messages_external, load_urls  # noqa: E402
from ml.ensemble import MeanEnsemble  # noqa: E402
from ml.features import URL_FEATURES, clean_message, url_features  # noqa: E402
from ml.atlas import build_atlas  # noqa: E402
from ml.fusion import FORMULA  # noqa: E402
from ml.message_rules import gate  # noqa: E402
from ml.qr_rules import RULE_TABLE as QR_RULES  # noqa: E402
from ml.url_model import url_proba, url_text  # noqa: E402
from ml.txn_rules import RULE_TABLE  # noqa: E402

warnings.filterwarnings("ignore")
MODELS_DIR.mkdir(exist_ok=True)
REPORTS_DIR.mkdir(parents=True, exist_ok=True)
rs = np.random.RandomState(SEED)

VERIFY = {}


def verify_tree_shap(model, X):
    from xai.fast_shap import tree_shap
    ref = np.asarray(shap.TreeExplainer(model).shap_values(X))
    fast, _ = tree_shap(model, X)
    return float(np.abs(ref.reshape(fast.shape) - fast).max())


def verify_linear_shap(lr, mean, X_dense):
    from xai.fast_shap import linear_shap
    ref = np.asarray(shap.LinearExplainer(lr, shap.maskers.Independent(mean.reshape(1, -1), max_samples=1)).shap_values(X_dense))
    fast = np.stack([linear_shap(lr.coef_[0], mean, x, lr.intercept_[0])[0] for x in X_dense])
    return float(np.abs(ref - fast).max())


def log(*a):
    print(f"[{time.strftime('%H:%M:%S')}]", *a, flush=True)


# ------------------------------------------------------------------ helpers --
def three_way_split(y, groups, seed=SEED):
    """Return train/val/test index arrays (~71/14/14) stratified by y and grouped by `groups`."""
    sgkf = StratifiedGroupKFold(n_splits=7, shuffle=True, random_state=seed)
    folds = [te for _, te in sgkf.split(np.zeros(len(y)), y, groups)]
    test, val = folds[0], folds[1]
    train = np.concatenate(folds[2:])
    assert not set(groups[train]) & set(groups[test]) and not set(groups[train]) & set(groups[val]), "group leakage"
    return train, val, test


def best_f1_threshold(y, p):
    pr, rc, th = precision_recall_curve(y, p)
    f1 = 2 * pr * rc / np.clip(pr + rc, 1e-9, None)
    i = int(np.nanargmax(f1[:-1])) if len(th) else 0
    return float(th[i]) if len(th) else 0.5


def binary_metrics(y, p, thr):
    pred = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    pr, rc, _ = precision_recall_curve(y, p)
    # downsample the PR curve for the UI
    idx = np.linspace(0, len(pr) - 1, min(60, len(pr))).astype(int)
    return {
        "pr_auc": float(average_precision_score(y, p)), "roc_auc": float(roc_auc_score(y, p)),
        "precision": float(precision_score(y, pred, zero_division=0)), "recall": float(recall_score(y, pred)),
        "f1": float(f1_score(y, pred)), "threshold": float(thr),
        "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "pr_curve": {"precision": pr[idx].round(4).tolist(), "recall": rc[idx].round(4).tolist()},
        "n": int(len(y)), "positives": int(y.sum()),
    }


# ------------------------------------------------------------------ messages --
SMS_STOP = set(ENGLISH_STOP_WORDS) - {"not", "no", "now", "your", "you", "do", "never", "free", "call", "nothing", "immediately", "only", "within", "before"}


def make_text_vectorizer():
    """Word 1-2-grams (readable explanations) + char 3-5-grams (robust to obfuscation like 'acc0unt', 'v e r i f y')."""
    return FeatureUnion([
        ("word", TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=25000, sublinear_tf=True, stop_words=list(SMS_STOP))),
        ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=3, max_features=30000, sublinear_tf=True)),
    ])


def _per_source(df_te, y, p, thr):
    out = {}
    for src in sorted(df_te["source"].unique()):
        m = (df_te["source"] == src).values
        pred = (p[m] >= thr).astype(int)
        row = {"n": int(m.sum()), "scam": int(y[m].sum()), "accuracy": float(accuracy_score(y[m], pred))}
        if 0 < y[m].sum() < m.sum():
            row["pr_auc"] = float(average_precision_score(y[m], p[m]))
        out[src] = row
    return out


_EVAL = ("Hand-written everyday Indian / Hinglish inputs. Never trained on, but looked at while writing the transparent rules, "
         "so treat these as a demo-level check - the real-data numbers above are the honest estimate.")
EVAL_NOTE = {"sanity": _EVAL, "dev2": _EVAL, "blind": _EVAL}


def _check(kind, scorer, thr, prefix="sanity"):
    sd = load_eval(kind, prefix)
    if sd is None:
        return None
    col = "text" if kind == "messages" else "url"
    p = np.array([scorer(t) for t in sd[col]])
    pred = (p >= thr).astype(int)
    y = sd["label"].values
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    misses = [{"input": t, "label": int(l), "score": round(float(s) * 100, 1)} for t, l, s, pr in zip(sd[col], y, p, pred) if pr != l]
    log(f"  {prefix} {kind}: {int((pred == y).sum())}/{len(y)} correct  (missed scams={fn}, false alarms={fp})")
    for m in misses:
        log(f"     MISS label={m['label']} score={m['score']}: {m['input'][:90]}")
    return {"n": int(len(y)), "correct": int((pred == y).sum()), "accuracy": float((pred == y).mean()), "false_alarms": int(fp),
            "missed_scams": int(fn), "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)}, "misses": misses,
            "note": EVAL_NOTE[prefix]}


def train_messages():
    log("MESSAGES: word+char TF-IDF -> LR / NB / SVM (real IMC'25 smishing + UCI SMS)")
    df = load_messages()
    y = df["label"].values
    texts = df["text"].map(clean_message).values
    tr, va, te = three_way_split(y, df["group"].values)  # campaign/template groups never straddle splits
    log(f"  rows={len(df)} scam={int(y.sum())}  train/val/test={len(tr)}/{len(va)}/{len(te)}  sources={df.source.value_counts().to_dict()}")
    vec = make_text_vectorizer()
    Xtr = vec.fit_transform(texts[tr])  # TRAIN only
    Xva, Xte = vec.transform(texts[va]), vec.transform(texts[te])
    ytr, yva, yte = y[tr], y[va], y[te]

    models = {
        "logistic_regression": LogisticRegression(C=6.0, class_weight="balanced", max_iter=3000).fit(Xtr, ytr),
        "naive_bayes": MultinomialNB(alpha=0.05).fit(Xtr, ytr),
        "svm": CalibratedClassifierCV(LinearSVC(C=0.5, class_weight="balanced"), cv=3).fit(Xtr, ytr),
    }
    models["ensemble"] = MeanEnsemble([models["logistic_regression"], models["naive_bayes"], models["svm"]])
    results, val_scores = {}, {}
    for n, m in models.items():
        pv, pt = m.predict_proba(Xva)[:, 1], m.predict_proba(Xte)[:, 1]
        thr = best_f1_threshold(yva, pv)
        val_scores[n] = average_precision_score(yva, pv)
        results[n] = {"val_pr_auc": float(val_scores[n]), **binary_metrics(yte, pt, thr)}
        log(f"    {n:20s} val AP={val_scores[n]:.3f} test AP={results[n]['pr_auc']:.3f} P={results[n]['precision']:.3f} R={results[n]['recall']:.3f} F1={results[n]['f1']:.3f}")
    best = max(val_scores, key=val_scores.get)
    bm, thr = models[best], results[best]["threshold"]
    pt_best = bm.predict_proba(Xte)[:, 1]
    per_source = _per_source(df.iloc[te], yte, pt_best, thr)
    score = lambda t: float(bm.predict_proba(vec.transform([clean_message(t)]))[0, 1])  # noqa: E731
    system = lambda t: gate(score(t) * 100, t)["risk"] / 100  # noqa: E731  (model + transparent ask check = what the API returns)

    # test split, model alone vs model + ask check
    te_texts = df["text"].values[te]
    p_sys = np.array([gate(p * 100, t)["risk"] / 100 for p, t in zip(pt_best, te_texts)])
    with_rules = binary_metrics(yte, p_sys, thr)
    with_rules["capped_scams"] = int(((pt_best >= thr) & (p_sys < thr) & (yte == 1)).sum())
    with_rules["capped_legit"] = int(((pt_best >= thr) & (p_sys < thr) & (yte == 0)).sum())
    log(f"  test with ask check: P={with_rules['precision']:.3f} R={with_rules['recall']:.3f} F1={with_rules['f1']:.3f} "
        f"(false alarms {results[best]['confusion']['fp']} -> {with_rules['confusion']['fp']}, missed {results[best]['confusion']['fn']} -> {with_rules['confusion']['fn']})")

    ext = load_messages_external()
    external = None
    if ext is not None:
        pe = bm.predict_proba(vec.transform(ext["text"].map(clean_message)))[:, 1]
        pe_sys = np.array([gate(p * 100, t)["risk"] / 100 for p, t in zip(pe, ext["text"])])
        external = {"source": "NCSU 'On SMS Phishing Tactics and Infrastructure' (IEEE S&P 2024)", "n": int(len(ext)),
                    "recall": float((pe >= thr).mean()), "recall_with_rules": float((pe_sys >= thr).mean()), "mean_score": float(pe.mean() * 100),
                    "note": "Real scam SMS from a different research group, never used in training: measures generalisation."}
        log(f"  external NCSU recall={external['recall']:.3f} (with ask check {external['recall_with_rules']:.3f}) on {len(ext)} unseen real scam messages")
    log("  -- hand-written check sets, model alone:")
    model_only = {k: _check("messages", score, thr, k) for k in ("sanity", "dev2", "blind")}
    log("  -- hand-written check sets, model + ask check:")
    sanity = _check("messages", system, thr)
    dev2 = _check("messages", system, thr, "dev2")
    blind = _check("messages", system, thr, "blind")

    # category classifier: scam rows with a specific category, TRAIN split only
    cats = df["category"].values
    has_cat = (y == 1) & ~np.isin(cats, ["legitimate", "unspecified_scam"])
    ctr, cte = tr[has_cat[tr]], te[has_cat[te]]
    cat_model = LogisticRegression(C=4.0, class_weight="balanced", max_iter=3000).fit(vec.transform(texts[ctr]), cats[ctr])
    cpred = cat_model.predict(vec.transform(texts[cte]))
    cat_res = {"accuracy": float(accuracy_score(cats[cte], cpred)), "macro_f1": float(f1_score(cats[cte], cpred, average="macro")),
               "classes": int(len(cat_model.classes_)), "n_test": int(len(cte))}
    log(f"  category classifier test acc={cat_res['accuracy']:.3f} macroF1={cat_res['macro_f1']:.3f}  classes={list(cat_model.classes_)}")

    bg = np.asarray(Xtr.mean(axis=0), dtype=np.float32).reshape(-1)  # Independent masker on the train mean == exact linear SHAP
    VERIFY["message_linear_shap"] = verify_linear_shap(models["logistic_regression"], bg, Xte[:20].toarray())
    joblib.dump({"vectorizer": vec, "models": models, "best": best, "thresholds": {k: results[k]["threshold"] for k in results},
                 "category_model": cat_model, "background": bg}, MODELS_DIR / "msg_bundle.joblib")

    lr = models["logistic_regression"]
    names = np.array(vec.get_feature_names_out())
    word = np.array([n.startswith("word__") for n in names])
    coef = lr.coef_[0]
    order = np.argsort(np.where(word, coef, 0))
    glob = {"scam": [{"term": names[i].split("__", 1)[1], "weight": float(coef[i])} for i in order[::-1][:15]],
            "legit": [{"term": names[i].split("__", 1)[1], "weight": float(coef[i])} for i in order[:15]]}
    cat_counts = pd.Series(cats[has_cat]).value_counts().to_dict()
    return ({"models": results, "best": best, "category": cat_res, "global_terms": glob, "per_source_test": per_source,
             "external_test": external, "sanity": sanity, "dev2": dev2, "blind": blind, "with_rules_test": with_rules,
             "checks_model_only": {k: {kk: v[kk] for kk in ("n", "correct", "false_alarms", "missed_scams")} for k, v in model_only.items() if v},
             "split": {"train": int(len(tr)), "val": int(len(va)), "test": int(len(te)), "group_key": "campaign / template"},
             "data": {"rows": int(len(df)), "scam": int(y.sum()), "by_source": df["source"].value_counts().to_dict()}},
            cat_counts)


# ----------------------------------------------------------------------- urls --
def train_urls():
    log("URLS: lexical features (RF / XGB / SVM) + char n-grams (LR) on PhishTank, Phishing.Database, NCSU vs UNB ISCX, curated links, top domains")
    df = load_urls()
    F = pd.DataFrame([url_features(u) for u in df["url"]])[URL_FEATURES]
    U = df["url"].map(url_text).values
    y = (df["label"] == "phishing").astype(int).values
    tr, va, te = three_way_split(y, df["domain"].values)  # same registered domain never in two splits
    log(f"  rows={len(df)} phishing={int(y.sum())} domains={df.domain.nunique()}  train/val/test={len(tr)}/{len(va)}/{len(te)}")
    sc = StandardScaler().fit(F.iloc[tr])  # TRAIN only
    Xtr, Xva, Xte = sc.transform(F.iloc[tr]), sc.transform(F.iloc[va]), sc.transform(F.iloc[te])
    cv = TfidfVectorizer(analyzer="char", ngram_range=(3, 5), min_df=3, max_features=200000, sublinear_tf=True).fit(U[tr])  # TRAIN only
    Ctr, Cva, Cte = cv.transform(U[tr]), cv.transform(U[va]), cv.transform(U[te])
    ytr, yva, yte = y[tr], y[va], y[te]
    sub = rs.choice(len(Xtr), size=min(9000, len(Xtr)), replace=False)
    models = {
        "random_forest": RandomForestClassifier(n_estimators=150, max_depth=20, min_samples_leaf=2, class_weight="balanced",
                                                n_jobs=2, random_state=SEED).fit(Xtr, ytr),
        "xgboost": XGBClassifier(n_estimators=450, max_depth=7, learning_rate=0.07, subsample=0.85, colsample_bytree=0.85,
                                 eval_metric="aucpr", tree_method="hist", n_jobs=2, random_state=SEED).fit(Xtr, ytr),
        "svm": SVC(kernel="rbf", C=4.0, gamma="scale", probability=True, class_weight="balanced", random_state=SEED).fit(Xtr[sub], ytr[sub]),
        "char_ngram_lr": LogisticRegression(C=8.0, class_weight="balanced", max_iter=3000).fit(Ctr, ytr),
    }

    def proba(name, split):
        X, C = {"val": (Xva, Cva), "test": (Xte, Cte)}[split]
        if name == "ensemble":
            return (proba("xgboost", split) + proba("char_ngram_lr", split)) / 2
        return models[name].predict_proba(C if name == "char_ngram_lr" else X)[:, 1]

    results, val_scores = {}, {}
    for n in list(models) + ["ensemble"]:
        pv, pt = proba(n, "val"), proba(n, "test")
        thr = best_f1_threshold(yva, pv)
        val_scores[n] = average_precision_score(yva, pv)
        results[n] = {"val_pr_auc": float(val_scores[n]), "accuracy": float(accuracy_score(yte, (pt >= thr).astype(int))), **binary_metrics(yte, pt, thr)}
        log(f"    {n:14s} val AP={val_scores[n]:.3f} test AP={results[n]['pr_auc']:.3f} acc={results[n]['accuracy']:.3f} F1={results[n]['f1']:.3f}")
    best = max(val_scores, key=val_scores.get)
    thr = results[best]["threshold"]
    pt_best = proba(best, "test")
    per_source = _per_source(df.iloc[te], yte, pt_best, thr)
    keep = {"xgboost", "char_ngram_lr"} if best == "ensemble" else {best, "xgboost"}
    bundle = {"scaler": sc, "char_vectorizer": cv, "models": {k: v for k, v in models.items() if k in keep}, "best": best,
              "threshold": thr, "features": URL_FEATURES}
    score = lambda u: url_proba(bundle, u)[0]  # noqa: E731
    from ml.url_rules import decide
    system = lambda u: 1.0 if decide(u, score(u), thr)["class"] != "legitimate" else 0.0  # noqa: E731
    log("  -- hand-written check sets, model alone:")
    model_only = {k: _check("urls", score, thr, k) for k in ("sanity", "dev2", "blind")}
    log("  -- hand-written check sets, model + transparent rules (reputation / executable / IP / shortener):")
    checks = {k: _check("urls", system, 0.5, k) for k in ("sanity", "dev2", "blind")}
    VERIFY["url_tree_shap"] = verify_tree_shap(models["xgboost"], Xte[:200])
    joblib.dump(bundle, MODELS_DIR / "url_bundle.joblib")
    sv = np.asarray(shap.TreeExplainer(models["xgboost"]).shap_values(Xte[:1500]))
    glob = sorted(({"feature": f, "mean_abs_shap": float(v)} for f, v in zip(URL_FEATURES, np.abs(sv).mean(axis=0))), key=lambda d: -d["mean_abs_shap"])
    return {"models": results, "best": best, "global_shap": glob, "per_source_test": per_source,
            "sanity": model_only["sanity"], "sanity_with_rules": checks["sanity"], "dev2_with_rules": checks["dev2"],
            "blind": model_only["blind"], "blind_with_rules": checks["blind"],
            "checks_model_only": {k: {kk: v[kk] for kk in ("n", "correct", "false_alarms", "missed_scams")} for k, v in model_only.items() if v},
            "split": {"train": int(len(tr)), "val": int(len(va)), "test": int(len(te)), "group_key": "registered domain"},
            "data": {"rows": int(len(df)), "phishing": int(y.sum()), "domains": int(df.domain.nunique()), "by_source": df["source"].value_counts().to_dict()}}


# ------------------------------------------------------------------ taxonomy --
def derive_taxonomy_status(msg_counts):
    out = []
    for cid, name, domain in TAXONOMY:
        n = int(msg_counts.get(cid, 0))
        if n >= MIN_REAL_SAMPLES_SUPPORTED:
            status, note = "supported", f"{n:,} real labelled scam messages back this category."
        elif n >= MIN_ANY_SAMPLES_EXPERIMENTAL:
            status, note = "experimental", f"Only {n} real labelled examples (fewer than {MIN_REAL_SAMPLES_SUPPORTED}) - treat the label as a hint."
        else:
            status, note = "taxonomy_only", "Listed for completeness. No labelled real examples, so it is never reported as a detected category."
        out.append({"id": cid, "name": name, "domain": domain, "status": status, "real_samples": n, "note": note,
                    "modalities": ["message"] if n >= MIN_ANY_SAMPLES_EXPERIMENTAL else []})
    return out


DATA_SOURCES = [
    {"modality": "messages", "name": "Fishing for Smishing (IMC 2025)", "licence": "CC-BY-4.0", "kind": "real", "use": "train / val / test",
     "url": "https://github.com/reportsmishing/Smishing-Dataset-IMC25"},
    {"modality": "messages", "name": "UCI SMS Spam Collection", "licence": "research use, cite Almeida et al. 2011", "kind": "real",
     "use": "train / val / test", "url": "https://archive.ics.uci.edu/dataset/228/sms+spam+collection"},
    {"modality": "messages", "name": "On SMS Phishing Tactics and Infrastructure (IEEE S&P 2024)", "licence": "MIT", "kind": "real",
     "use": "external test only", "url": "https://github.com/wspr-ncsu/sms-phishing"},
    {"modality": "urls", "name": "PhishTank online-valid snapshot", "licence": "PhishTank terms", "kind": "real", "use": "train / val / test",
     "url": "https://www.phishtank.com"},
    {"modality": "urls", "name": "Phishing.Database", "licence": "MIT", "kind": "real", "use": "train / val / test",
     "url": "https://github.com/mitchellkrogza/Phishing.Database"},
    {"modality": "urls", "name": "UNB ISCX-URL-2016 benign list", "licence": "research use", "kind": "real", "use": "train / val / test",
     "url": "https://www.unb.ca/cic/datasets/url-2016.html"},
    {"modality": "urls", "name": "OpenDNS / Alexa public top-domain lists (homepages)", "licence": "public list", "kind": "real",
     "use": "train / val / test + reputation list", "url": "https://github.com/opendns/public-domain-lists"},
    {"modality": "transactions", "name": "No training data - transparent rule book", "licence": "project", "kind": "rules",
     "use": "rule-based check", "url": None},
]


def main():
    t0 = time.time()
    msg_res, msg_cat_counts = train_messages()
    url_res = train_urls()
    atlas_res = build_atlas(log)
    taxonomy = derive_taxonomy_status(msg_cat_counts)
    metrics = {
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"), "seed": SEED,
        "data_provenance": {"messages": "real_dataset", "urls": "real_dataset", "transactions": "rules", "qr": "rules", "fusion": "formula",
                            "atlas": "real_dataset"},
        "data_sources": DATA_SOURCES,
        "caveat": "Message and URL models are trained and tested only on real, published datasets. Public legitimate SMS is mostly "
                  "personal chat, so genuine bank / OTP alerts can be over-flagged. Transactions have no public real training data, "
                  "so they are checked with a transparent rule book instead of a trained model.",
        "shap_verification": {**VERIFY, "note": "Max absolute difference between the API's SHAP values and the shap library (should be ~0)."},
        "messages": msg_res, "urls": url_res, "atlas": atlas_res,
        "transactions": {"method": "rules", "rules": RULE_TABLE,
                         "note": "Each rule that fires adds its points; transaction risk = sum, capped at 100. Behaviour risk = behaviour rules only."},
        "qr": {"method": "rules", "rules": QR_RULES,
               "note": "QR codes are decoded in the browser. A UPI pay code can only send money out, so 'scan to receive' is always false."},
        "fusion": {"method": "formula", "formula": FORMULA, "weights": FUSION_WEIGHTS,
                   "note": "No joint real data exists for message + link + payment together, so fusion is a fixed, explainable formula."},
    }
    (REPORTS_DIR / "metrics.json").write_text(json.dumps(metrics, indent=1))
    (REPORTS_DIR / "taxonomy_status.json").write_text(json.dumps(taxonomy, indent=1))
    log(f"DONE in {time.time() - t0:.0f}s. Artefacts in {MODELS_DIR}")


if __name__ == "__main__":
    main()
