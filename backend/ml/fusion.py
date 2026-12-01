"""Cross-signal fusion: a fixed, transparent formula (nothing is trained here).

    weighted  = weighted mean of the signals that were supplied (weights re-normalised)
    strongest = the single highest signal
    combined  = 0.5 * weighted + 0.5 * strongest

Half the score listens to all the evidence, half to the loudest alarm, so one clear red flag is
never averaged away by unrelated calm signals - and agreeing signals push the score higher.
"""
from __future__ import annotations

from app.config import FUSION_WEIGHTS

FORMULA = "combined = 0.5 x weighted mean of supplied signals + 0.5 x strongest single signal"


def present_weighted(risks: dict) -> float:
    present = {m: r for m, r in risks.items() if r is not None}
    w = sum(FUSION_WEIGHTS[m] for m in present)
    return sum(FUSION_WEIGHTS[m] * r for m, r in present.items()) / w if w else 0.0


def fuse(risks: dict) -> dict:
    present = {m: r for m, r in risks.items() if r is not None}
    if not present:
        raise ValueError("no signals")
    weighted = present_weighted(present)
    top_mod = max(present, key=present.get)
    strongest = present[top_mod]
    combined = 0.5 * weighted + 0.5 * strongest
    w = sum(FUSION_WEIGHTS[m] for m in present)
    # each signal's share of the final number (weighted half + its part of the strongest half)
    share = {m: 0.5 * FUSION_WEIGHTS[m] / w * r + (0.5 * r if m == top_mod else 0.0) for m, r in present.items()}
    return {"combined": combined, "weighted": weighted, "strongest": strongest, "strongest_signal": top_mod,
            "contributions": share, "normalised_weights": {m: FUSION_WEIGHTS[m] / w for m in present}}
