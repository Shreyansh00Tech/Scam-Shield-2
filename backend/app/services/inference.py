"""Inference engine: loads trained artefacts once and serves all analyses."""
from __future__ import annotations

import json
from functools import lru_cache

import joblib

from app.config import (ADVISORY, DISCLAIMER, FUSION_WEIGHTS, MODALITIES, MODELS_DIR, OPTIONAL_MODALITIES, REPORTS_DIR,
                        TAXONOMY_NAME, risk_band)
from ml import qr_rules, txn_rules
from ml.atlas import Atlas
from ml.features import URL_FEATURES, clean_message, extract_urls, link_kind, message_signals, parse_url
from ml.fusion import FORMULA, fuse
from ml.message_rules import gate as message_gate
from ml.url_model import url_proba
from ml.url_rules import decide as url_decide
import ml.ensemble  # noqa: F401  (needed to unpickle the message ensemble)
from xai.shap_explainer import MessageExplainer, UrlExplainer

def url_anatomy(url: str) -> dict:
    """Split a URL into display parts (scheme / subdomain / registered domain / path / query) with the cues found in each."""
    from ml.features import BRANDS, SUSPICIOUS_KEYWORDS, RISKY_TLDS, FREE_HOSTING, _split_domain, _brand_hits
    info = parse_url(url)
    host = info["host"]
    www = host.startswith("www.")
    reg, sub = _split_domain(host[4:] if www else host)
    low_path = (info["path"] + ("?" + info["query"] if info["query"] else "")).lower()
    tld = reg.rsplit(".", 1)[-1] if "." in reg else ""
    return {"scheme": info["scheme"], "www": www, "subdomain": sub, "domain": reg, "tld": tld, "port": info["port"],
            "path": info["path"], "query": info["query"],
            "keywords": [k for k in SUSPICIOUS_KEYWORDS if k in low_path][:6],
            "brands": [b for b in BRANDS if b in (host + low_path)][:3],
            "risky_tld": tld in RISKY_TLDS, "free_hosting": reg.endswith(FREE_HOSTING),
            "brand_in_sub": _brand_hits(sub), "brand_in_domain": _brand_hits(reg)}


MODALITY_LABEL = {"message": "Message", "url": "URL", "transaction": "Transaction", "behavioral": "Behaviour", "qr": "QR code"}


class Engine:
    def __init__(self):
        if not (MODELS_DIR / "url_bundle.joblib").exists():
            raise RuntimeError("Models not trained yet. Run: python -m ml.train_all")
        self.metrics = json.loads((REPORTS_DIR / "metrics.json").read_text())
        self.taxonomy = json.loads((REPORTS_DIR / "taxonomy_status.json").read_text())
        self.tax_by_id = {t["id"]: t for t in self.taxonomy}
        # messages
        mb = joblib.load(MODELS_DIR / "msg_bundle.joblib")
        self.m_vec, self.m_models, self.m_best, self.m_thr = mb["vectorizer"], mb["models"], mb["best"], mb["thresholds"]
        self.m_cat = mb["category_model"]
        self.m_expl = MessageExplainer(self.m_models["logistic_regression"], self.m_vec, mb["background"])
        # urls
        self.u_bundle = joblib.load(MODELS_DIR / "url_bundle.joblib")
        self.u_best, self.u_thr = self.u_bundle["best"], self.u_bundle["threshold"]
        self.u_expl = UrlExplainer(self.u_bundle["models"]["xgboost"])
        # atlas (map of the real corpus) - optional, the API works without it
        ab = MODELS_DIR / "atlas_bundle.joblib"
        self.atlas = Atlas(joblib.load(ab)) if ab.exists() else None
        am = REPORTS_DIR / "atlas_map.json"
        self.atlas_map = am.read_bytes() if am.exists() else None

    # ------------------------------------------------------------ messages --
    def message_risk_only(self, text: str) -> tuple[float, object]:
        x = self.m_vec.transform([clean_message(text)])
        p = float(self.m_models[self.m_best].predict_proba(x)[0, 1])
        return p * 100, x

    def analyze_message(self, text: str, with_embedded_urls=True) -> dict:
        model_risk, x = self.message_risk_only(text)
        g = message_gate(model_risk, text)  # transparent "what does it ask you to do?" check - can only lower the score
        risk = g["risk"]
        signals = message_signals(text)
        cat = None
        if risk >= 40:
            P = self.m_cat.predict_proba(x)[0]; i = int(P.argmax()); cid = self.m_cat.classes_[i]
            meta = self.tax_by_id.get(cid)
            if meta and meta["status"] != "taxonomy_only":
                cat = {"id": cid, "name": TAXONOMY_NAME.get(cid, cid), "confidence": float(P[i]), "status": meta["status"],
                       "caveat": meta["note"] if meta["status"] == "experimental" else None}
        urls = extract_urls(text)[:3] if with_embedded_urls else []
        embedded = [self.analyze_url(u, with_explanation=False) for u in urls]
        expl = self.m_expl.explain(x)
        if self.m_best != "logistic_regression":
            expl["note"] += f" Score comes from the {self.m_best} model; SHAP explains its logistic-regression member."
        links = extract_urls(text)
        context = []
        if g["note"]:
            context.append(g["note"])
        if any(link_kind(u) == "officiallink" for u in links) and not any(link_kind(u) != "officiallink" for u in links):
            context.append("All links point to well-known official domains (offline reputation list).")
        if risk < 71:
            context.append("Even when a message looks routine, confirm anything about your money inside the official app, not by replying.")
        atlas = None
        if self.atlas is not None:
            loc = self.atlas.locate(text, k=3)
            atlas = {k: loc[k] for k in ("x", "y", "uncharted", "exact_match", "max_similarity", "territory", "precedents")}
        return {"kind": "message", "risk_score": round(risk, 1), "band": risk_band(risk), "model": self.m_best,
                "model_score": round(model_risk, 1), "asks": g["asks"], "pressure": g["pressure"], "ask_check_capped": g["capped"],
                "category": cat, "signals": signals, "embedded_urls": embedded, "explanation": expl, "context_notes": context, "atlas": atlas,
                "advisory": ADVISORY, "disclaimer": DISCLAIMER, "provenance": self._prov("messages")}

    # ---------------------------------------------------------------- urls --
    def analyze_url(self, url: str, with_explanation=True) -> dict:
        p, feats, Xs = url_proba(self.u_bundle, url)  # offline lexical analysis only - no network access
        d = url_decide(url, p, self.u_thr)
        info = parse_url(url)
        out = {"kind": "url", "risk_score": d["risk"], "band": risk_band(d["risk"]), "model": self.u_best, "host": info["host"],
               "registered_domain": d["registered_domain"], "predicted_class": d["class"], "model_score": round(p * 100, 1),
               "class_probabilities": {"phishing": round(p, 4), "legitimate": round(1 - p, 4)}, "rule_adjustments": d["adjustments"],
               "reputable_domain": d["reputable"], "uses_https": bool(feats["is_https"]),
               "anatomy": url_anatomy(url),
               "features": {k: (round(v, 3) if isinstance(v, float) else v) for k, v in feats.items()},
               "safety_note": "Analysed lexically/structurally offline. The link was never opened, fetched or executed.",
               "disclaimer": DISCLAIMER, "advisory": ADVISORY, "provenance": self._prov("urls")}
        if with_explanation:
            expl = self.u_expl.explain(Xs, feats, URL_FEATURES)
            if self.u_best == "ensemble":
                expl["note"] += " The score averages this lexical-feature model with a character n-gram model; SHAP explains the lexical one."
            elif self.u_best != "xgboost":
                expl["note"] += f" Score comes from the {self.u_best} model; SHAP explains the XGBoost model."
            out["explanation"] = expl
        return out

    # -------------------------------------------------------- transactions --
    def analyze_transaction(self, raw: dict) -> dict:
        r = txn_rules.evaluate(raw)  # transparent rule book - no trained model
        return {"kind": "transaction", "risk_score": r["risk"], "band": risk_band(r["risk"]), "model": "rule_book",
                "behavioral_risk": r["behaviour_risk"], "behavioral_band": risk_band(r["behaviour_risk"]),
                "factors": r["factors"], "passed_checks": [{"id": i, "label": txn_rules.LABEL[i]} for i in r["passed"]],
                "rules_total": len(txn_rules.RULE_TABLE), "derived": r["derived"],
                "method_note": "Checked against a public rule book: every point comes from one rule shown here. Risk = sum of points, capped at 100.",
                "advisory": ADVISORY, "disclaimer": DISCLAIMER, "provenance": self._prov("transactions")}

    # ------------------------------------------------------------------ qr --
    def analyze_qr(self, payload: str, context: str | None = None) -> dict:
        parsed = qr_rules.parse(payload)
        t = parsed["type"]
        base = {"kind": "qr", "qr_type": t, "advisory": ADVISORY, "disclaimer": DISCLAIMER,
                "provenance": {"source": "rules", "caveat": "Decoded in your browser; only the QR's text reaches the server. "
                                                            "Checked with a public rule book - nothing here is learned from data."}}
        if t in ("upi_pay", "upi_mandate", "bharat_qr"):
            r = qr_rules.check_payment(parsed, context)
            return {**base, "risk_score": r["risk"], "band": risk_band(r["risk"]), "headline": r["headline"], "payment": r["payment"],
                    "factors": r["factors"], "passed_checks": [{"id": i, "label": qr_rules.LABEL[i]} for i in r["passed"]],
                    "rules_total": len(qr_rules.RULE_TABLE), "fusion_signal": "qr"}
        if t == "url":
            u = self.analyze_url(parsed["url"], with_explanation=False)
            return {**base, "risk_score": u["risk_score"], "band": u["band"], "headline": f"Opens a link: {u['host'] or parsed['url']}",
                    "url": parsed["url"], "url_analysis": u, "factors": [], "fusion_signal": "url"}
        value = parsed.get("value", "")
        headline = {"phone": f"Starts a call to {value}", "sms": f"Starts a text message to {value.split(':')[0]}",
                    "wifi": "Joins a Wi-Fi network", "text": "Contains plain text - nothing to pay or open"}[t]
        return {**base, "risk_score": 0.0, "band": risk_band(0.0), "headline": headline, "value": value[:500], "factors": [], "fusion_signal": None}

    # -------------------------------------------------------------- fusion --
    def analyze_complete(self, message: str | None, url: str | None, transaction: dict | None, qr: str | None = None) -> dict:
        parts, risks, url_source = {}, {m: None for m in MODALITIES + OPTIONAL_MODALITIES}, None
        if qr:
            parts["qr"] = self.analyze_qr(qr, context=message)
            if parts["qr"]["fusion_signal"] == "qr":
                risks["qr"] = parts["qr"]["risk_score"]
            elif parts["qr"]["fusion_signal"] == "url" and not url:
                url, url_source = parts["qr"]["url"], "decoded_from_qr"
        if message:
            parts["message"] = self.analyze_message(message, with_embedded_urls=True); risks["message"] = parts["message"]["risk_score"]
            found = extract_urls(message)
            if not url and found:
                url_source = "extracted_from_message"
                parts["url"] = self.analyze_url(found[0])
        if url:
            parts["url"] = self.analyze_url(url); url_source = url_source or "supplied"
        if "url" in parts:
            risks["url"] = parts["url"]["risk_score"]
        if transaction:
            parts["transaction"] = self.analyze_transaction(transaction)
            risks["transaction"] = parts["transaction"]["risk_score"]; risks["behavioral"] = parts["transaction"]["behavioral_risk"]
        present = [m for m in MODALITIES + OPTIONAL_MODALITIES if risks[m] is not None]
        if not present:
            if qr:  # e.g. a Wi-Fi or plain-text QR: nothing to score
                present = []
            else:
                raise ValueError("Provide at least one of: message, url, transaction, qr.")
        missing = [m for m in MODALITIES if risks[m] is None]
        f = fuse(risks) if present else {"combined": 0.0, "weighted": 0.0, "strongest": 0.0, "strongest_signal": None,
                                          "contributions": {}, "normalised_weights": {}}
        final = f["combined"]
        breakdown = [{"modality": m, "label": MODALITY_LABEL[m], "risk_score": risks[m], "band": risk_band(risks[m]),
                      "weight": round(f["normalised_weights"][m], 3), "contribution": round(f["contributions"][m], 1)} for m in present]
        return {"kind": "complete", "risk_score": round(final, 1), "band": risk_band(final),
                "fusion": {"method": "formula", "formula": FORMULA, "weighted_score": round(f["weighted"], 1),
                           "strongest_score": round(f["strongest"], 1), "strongest_signal": f["strongest_signal"], "weights": FUSION_WEIGHTS},
                "present_modalities": present, "missing_modalities": missing,
                "completeness_score": round(len([m for m in present if m in MODALITIES]) / len(MODALITIES), 2),
                "partial_input_notice": (f"Partial analysis: {', '.join(missing)} not supplied. The score reflects only the available signals." if missing else None),
                "breakdown": breakdown, "components": parts, "url_source": url_source,
                "cross_signal_notes": self._notes(risks), "advisory": ADVISORY, "disclaimer": DISCLAIMER,
                "provenance": {"method": "formula", "note": "Signals are combined with a fixed, published formula - nothing in this step is learned from data."}}

    @staticmethod
    def _notes(risks):
        hi = [MODALITY_LABEL[m].lower() for m, r in risks.items() if r is not None and r >= 71]
        lo = [MODALITY_LABEL[m].lower() for m, r in risks.items() if r is not None and r <= 30]
        notes = []
        if len(hi) >= 2:
            notes.append(f"Independent high-risk signals agree: {', '.join(hi)}.")
        if hi and lo:
            notes.append(f"Signals conflict: high {', '.join(hi)} risk but low {', '.join(lo)} risk - treat with caution and verify manually.")
        if len(hi) == 1 and not lo:
            notes.append(f"Only the {hi[0]} signal is high; other supplied signals are moderate.")
        return notes

    def _prov(self, key):
        notes = {"messages": "Text model trained only on real public SMS corpora (IMC'25 smishing reports, UCI SMS Spam Collection), "
                             "plus a transparent check of what the message asks you to do.",
                 "urls": "Trained only on real public URL data (PhishTank, Phishing.Database, NCSU, UNB ISCX benign, curated link lists, top-domain lists).",
                 "transactions": "No public, real, labelled transaction data exists to train on, so this is a transparent rule book, not a trained model."}
        return {"source": self.metrics["data_provenance"].get(key), "caveat": notes.get(key, self.metrics["caveat"])}


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    return Engine()
