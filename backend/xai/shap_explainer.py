"""Per-prediction SHAP explanations served by the API. Nothing here invents numbers: values are exact SHAP values
(TreeSHAP for XGBoost, closed-form linear SHAP for logistic regression) - see xai/fast_shap.py. Training verifies
them against shap.TreeExplainer / shap.LinearExplainer and records the max absolute difference in metrics.json."""
from __future__ import annotations

import numpy as np

from ml.features import URL_FEATURE_DESCRIPTIONS
from xai.fast_shap import linear_shap, tree_shap

TREE = "SHAP TreeSHAP (exact, XGBoost native; equals shap.TreeExplainer)"
LINEAR = "SHAP linear (exact, independent background; equals shap.LinearExplainer)"


class UrlExplainer:
    """TreeSHAP on the binary XGBoost URL model (positive pushes toward phishing)."""

    def __init__(self, xgb_model):
        self.model = xgb_model

    def explain(self, X_row: np.ndarray, features: dict, names: list[str], top=8) -> dict:
        sv, base = tree_shap(self.model, X_row)
        items = [{"feature": n, "label": URL_FEATURE_DESCRIPTIONS.get(n, n), "shap": float(v), "value": features.get(n)} for n, v in zip(names, sv[0])]
        items.sort(key=lambda d: -abs(d["shap"]))
        for it in items:
            it["direction"] = "toward_phishing" if it["shap"] > 0 else "toward_legitimate"
        return {"method": TREE, "explained_model": "xgboost", "explained_class": "phishing", "output_space": "log-odds",
                "base_value": base, "contributions": items[:top],
                "note": "Positive SHAP pushes toward 'phishing', negative toward 'legitimate'. Explains the lexical model only - "
                        "reputation / executable / shortener rules are listed separately."}


class MessageExplainer:
    """Linear SHAP on the logistic-regression model over word + character TF-IDF features (background = training mean).
    Character n-gram contributions are summed into one row (SHAP values are additive), so the list stays readable."""

    def __init__(self, lr_model, vectorizer, background: np.ndarray):
        self.names = np.array(vectorizer.get_feature_names_out())
        self.is_word = np.array([n.startswith("word__") for n in self.names])
        self.coef, self.intercept, self.mean = lr_model.coef_[0], float(lr_model.intercept_[0]), np.asarray(background).reshape(-1)

    def explain(self, x_sparse, top=8) -> dict:
        sv, base = linear_shap(self.coef, self.mean, x_sparse.toarray(), self.intercept)
        nz = x_sparse.nonzero()[1]
        items = [{"term": str(self.names[i]).split("__", 1)[1], "shap": float(sv[i])} for i in nz if self.is_word[i] and abs(sv[i]) > 1e-9]
        items.sort(key=lambda d: -abs(d["shap"]))
        items = items[: top - 1]
        char_sum = float(sv[~self.is_word].sum())
        if abs(char_sum) > 1e-6:
            items.append({"term": "spelling / character patterns", "shap": char_sum, "aggregate": True})
        items.sort(key=lambda d: -abs(d["shap"]))
        for it in items:
            it["direction"] = "toward_scam" if it["shap"] > 0 else "toward_legitimate"
        return {"method": LINEAR, "explained_model": "logistic_regression", "output_space": "log-odds", "base_value": base, "contributions": items,
                "note": "Words are the cleaned n-grams the model saw (numbers -> numtoken; links -> urltoken + officiallink / shortlink / unknownlink). "
                        "Character n-gram SHAP values are summed into one row. Absent words also contribute slightly and are not listed."}
