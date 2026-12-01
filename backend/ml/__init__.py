"""Mac fix: load xgboost's OpenMP runtime first and keep OpenMP single-threaded.
Avoids a segfault when xgboost and scikit-learn load conflicting libomp copies."""
import os

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")
import xgboost  # noqa: F401,E402
