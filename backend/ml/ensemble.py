"""Small model wrappers that must be importable when unpickling saved models."""
import numpy as np


class MeanEnsemble:
    """Average of the calibrated probabilities of several fitted classifiers."""

    def __init__(self, members):
        self.members = members

    def predict_proba(self, X):
        return np.mean([m.predict_proba(X) for m in self.members], axis=0)
