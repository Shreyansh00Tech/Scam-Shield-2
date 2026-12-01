"""Exact SHAP values at serving time without importing the `shap` package (keeps the API inside 512 MB RAM).

* Tree models  -> XGBoost's native TreeSHAP (`pred_contribs=True`): the same exact TreeSHAP algorithm that
                  shap.TreeExplainer uses for XGBoost models.
* Linear models -> closed-form linear SHAP with an independent background:  phi_i = w_i * (x_i - mean_i),
                  identical to shap.LinearExplainer with an Independent masker on the training mean.

ml/train_all.py verifies both against the `shap` library on held-out rows before saving (see reports/metrics.json).
"""
from __future__ import annotations

import numpy as np
import xgboost as xgb


def tree_shap(xgb_model, X) -> tuple[np.ndarray, float]:
    """Return (shap_values[n, features], base_value) in log-odds for a binary XGBClassifier."""
    contrib = xgb_model.get_booster().predict(xgb.DMatrix(np.asarray(X, dtype=np.float32)), pred_contribs=True)
    return contrib[:, :-1], float(contrib[0, -1])


def linear_shap(coef: np.ndarray, background_mean: np.ndarray, x_dense: np.ndarray, intercept: float) -> tuple[np.ndarray, float]:
    coef = np.asarray(coef).reshape(-1)
    mean = np.asarray(background_mean).reshape(-1)
    phi = coef * (np.asarray(x_dense).reshape(-1) - mean)
    return phi, float(intercept + coef @ mean)
