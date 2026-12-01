"""Inspect any CSV before wiring it into a pipeline: columns, dtypes, missingness, class balance.

Usage:
    python scripts/inspect_dataset.py datasets/raw/spam.csv --target label
    python scripts/inspect_dataset.py            # inspects all real datasets
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import DATASETS_DIR, RAW_DIR  # noqa: E402


def inspect(path: Path, target: str | None = None) -> None:
    df = pd.read_csv(path, low_memory=False)
    print(f"\n=== {path.name}  rows={len(df):,} cols={df.shape[1]} ===")
    info = pd.DataFrame({"dtype": df.dtypes.astype(str), "missing_%": (df.isna().mean() * 100).round(2), "n_unique": df.nunique()})
    print(info.to_string())
    if "provenance" in df.columns:
        print("provenance:", df["provenance"].value_counts().to_dict())
    tgt = target or next((c for c in ("is_fraud", "label", "Class", "isFraud") if c in df.columns), None)
    if tgt:
        vc = df[tgt].value_counts(normalize=True).round(4)
        print(f"class balance for '{tgt}':", vc.to_dict())
    print("LICENCE REMINDER: confirm the dataset licence permits your use before redistributing it.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("paths", nargs="*")
    ap.add_argument("--target")
    a = ap.parse_args()
    paths = [Path(p) for p in a.paths] or sorted((DATASETS_DIR / "real").glob("*.csv")) + sorted(RAW_DIR.glob("*.csv"))
    for p in paths:
        inspect(p, a.target)
