from __future__ import annotations

import time

from fastapi import APIRouter, HTTPException

from app.config import DISCLAIMER, DOMAIN_LABEL, RISK_BANDS
from app.database import store
from app.schemas.models import CompleteIn, MessageIn, TransactionIn, UrlIn
from app.services.demo_cases import DEMO_CASES
from app.services.inference import get_engine

router = APIRouter(prefix="/api")
STARTED = time.time()


@router.get("/health")
def health():
    e = get_engine()
    return {"status": "ok", "uptime_s": round(time.time() - STARTED), "models_loaded": True,
            "best_models": {"message": e.m_best, "url": e.u_best, "transaction": "rule_book", "fusion": "formula"},
            "disclaimer": DISCLAIMER}


@router.post("/analyze/message")
def analyze_message(body: MessageIn, save: bool = True):
    res = get_engine().analyze_message(body.text)
    res["history_id"] = store.save("message", res, body.text, {"category": (res["category"] or {}).get("id")}) if save else None
    return res


@router.post("/analyze/url")
def analyze_url(body: UrlIn, save: bool = True):
    res = get_engine().analyze_url(body.url)
    res["history_id"] = store.save("url", res, res["host"] or body.url, {"class": res["predicted_class"]}) if save else None
    return res


@router.post("/analyze/transaction")
def analyze_transaction(body: TransactionIn):
    res = get_engine().analyze_transaction(body.model_dump())
    res["history_id"] = store.save("transaction", res, f"{body.payment_method} / {body.merchant_category}", {"factors": [f["id"] for f in res["factors"]]})
    return res


@router.post("/analyze/complete")
def analyze_complete(body: CompleteIn):
    try:
        res = get_engine().analyze_complete(body.message, body.url, body.transaction.model_dump() if body.transaction else None)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    preview = body.message or body.url or "transaction-only case"
    res["history_id"] = store.save("complete", res, preview, {"present": res["present_modalities"]})
    return res


@router.get("/history")
def history(limit: int = 50):
    return {"items": store.list_recent(min(limit, 200)), "stats": store.stats()}


@router.delete("/history")
def clear_history():
    store.clear()
    return {"cleared": True}


@router.get("/models")
def models():
    return {"metrics": get_engine().metrics}


@router.get("/taxonomy")
def taxonomy():
    e = get_engine()
    counts = {s: sum(1 for t in e.taxonomy if t["status"] == s) for s in ("supported", "experimental", "taxonomy_only")}
    return {"categories": e.taxonomy, "domains": DOMAIN_LABEL, "status_counts": counts, "risk_bands": RISK_BANDS,
            "band_note": "0-30 / 31-70 / 71-100 are configurable operational thresholds, not calibrated probabilities."}


@router.get("/demo-cases")
def demo_cases():
    return {"cases": DEMO_CASES, "provenance": "example_input",
            "note": "Example inputs written for the demo. They are never used for training; every score is computed live."}
