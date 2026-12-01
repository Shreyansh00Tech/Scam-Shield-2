"""SQLite analysis history. Inputs are redacted BEFORE storage: long digit runs, e-mails
and URL query strings never reach the database."""
from __future__ import annotations

import json
import re
import sqlite3
import time
from contextlib import closing

from app.config import DB_PATH

_DIGITS = re.compile(r"\d{4,}")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_URLQ = re.compile(r"(https?://[^\s?#]+)[^\s]*")


def redact(text: str, limit=140) -> str:
    t = _EMAIL.sub("[email]", text or "")
    t = _URLQ.sub(r"\1", t)
    t = _DIGITS.sub("####", t)
    return (t[:limit] + "...") if len(t) > limit else t


def _conn():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    with closing(_conn()) as c:
        c.execute("""CREATE TABLE IF NOT EXISTS analyses (
            id INTEGER PRIMARY KEY AUTOINCREMENT, created_at REAL NOT NULL, kind TEXT NOT NULL,
            risk_score REAL NOT NULL, band TEXT NOT NULL, completeness REAL, preview TEXT, detail TEXT)""")
        c.commit()


def save(kind: str, result: dict, preview: str, detail: dict | None = None) -> int:
    with closing(_conn()) as c:
        cur = c.execute("INSERT INTO analyses (created_at, kind, risk_score, band, completeness, preview, detail) VALUES (?,?,?,?,?,?,?)",
                        (time.time(), kind, result["risk_score"], result["band"], result.get("completeness_score"), redact(preview), json.dumps(detail or {})))
        c.commit()
        return cur.lastrowid


def list_recent(limit=50) -> list[dict]:
    with closing(_conn()) as c:
        rows = c.execute("SELECT * FROM analyses ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [{**dict(r), "detail": json.loads(r["detail"] or "{}")} for r in rows]


def stats() -> dict:
    with closing(_conn()) as c:
        r = c.execute("SELECT COUNT(*) n, AVG(risk_score) avg FROM analyses").fetchone()
        bands = {b["band"]: b["n"] for b in c.execute("SELECT band, COUNT(*) n FROM analyses GROUP BY band")}
    return {"total": r["n"], "average_risk": round(r["avg"] or 0, 1), "bands": bands}


def clear():
    with closing(_conn()) as c:
        c.execute("DELETE FROM analyses"); c.commit()
