"""Central configuration for ScamShield AI.

Everything an operator may want to tune (risk bands, fusion weights, taxonomy)
lives here so no magic numbers are scattered through the code base.
"""
from __future__ import annotations

from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
DATASETS_DIR = BACKEND_DIR / "datasets"
RAW_DIR = DATASETS_DIR / "raw"
MODELS_DIR = BACKEND_DIR / "saved_models"
REPORTS_DIR = MODELS_DIR / "reports"
DB_PATH = BACKEND_DIR / "scamshield.sqlite3"

SEED = 42

# --- Risk bands -------------------------------------------------------------
# Operational thresholds on the 0-100 risk score. They are NOT calibrated
# probabilities and may be re-tuned per deployment.
RISK_BANDS = {"LOW": (0, 30), "MEDIUM": (31, 70), "HIGH": (71, 100)}


def risk_band(score: float) -> str:
    s = round(score)
    if s <= RISK_BANDS["LOW"][1]:
        return "LOW"
    if s <= RISK_BANDS["MEDIUM"][1]:
        return "MEDIUM"
    return "HIGH"


# --- Fusion baseline --------------------------------------------------------
FUSION_WEIGHTS = {"message": 0.25, "url": 0.20, "transaction": 0.35, "behavioral": 0.20, "qr": 0.30}
MODALITIES = ["message", "url", "transaction", "behavioral"]   # core signals (completeness is measured over these)
OPTIONAL_MODALITIES = ["qr"]                                     # used only when present (a QR decoded from a screenshot)

# --- Taxonomy ---------------------------------------------------------------
# status is *derived* at training time from the label counts that actually
# back each category (see ml/train_all.py::derive_taxonomy_status).
MIN_REAL_SAMPLES_SUPPORTED = 300  # real_dataset rows needed for "supported"
MIN_ANY_SAMPLES_EXPERIMENTAL = 30  # any labelled rows needed for "experimental"

TAXONOMY = [
    # Financial & Banking
    ("upi_payment", "Payment / UPI scams", "financial"),
    ("bank_phishing", "Bank phishing", "financial"),
    ("card_fraud", "Credit / debit card fraud", "financial"),
    ("loan_advance_fee", "Loan & advance-fee scams", "financial"),
    ("investment", "Investment scams", "financial"),
    ("crypto", "Cryptocurrency scams", "financial"),
    ("account_takeover", "Account takeover", "financial"),
    ("identity_theft", "Identity theft", "financial"),
    ("kyc", "KYC scams", "financial"),
    ("sim_related", "SIM-related scams", "financial"),
    # Communication & Social Engineering
    ("impersonation", "Impersonation scams", "communication"),
    ("govt_police_impersonation", "Government / police impersonation", "communication"),
    ("emergency_family", "Emergency / family scams", "communication"),
    ("otp_credential_theft", "OTP & credential theft", "communication"),
    ("tech_support", "Tech-support scams", "communication"),
    ("phishing", "Phishing", "communication"),
    ("lottery_prize", "Lottery / prize scams", "communication"),
    ("romance", "Romance scams", "communication"),
    ("charity_donation", "Charity / donation scams", "communication"),
    ("other_social_engineering", "Other social-engineering scams", "communication"),
    # E-Commerce & Employment
    ("fake_job", "Fake job / recruitment scams", "ecommerce"),
    ("shopping_ecommerce", "Shopping / e-commerce scams", "ecommerce"),
    ("delivery_courier", "Delivery / courier scams", "ecommerce"),
    ("fake_property", "Fake property / real-estate scams", "ecommerce"),
    ("tax_refund", "Tax / refund scams", "ecommerce"),
]
TAXONOMY_IDS = [t[0] for t in TAXONOMY]
TAXONOMY_NAME = {t[0]: t[1] for t in TAXONOMY}
DOMAIN_LABEL = {
    "financial": "Financial & Banking",
    "communication": "Communication & Social Engineering",
    "ecommerce": "E-Commerce & Employment",
}

URL_CLASSES = ["legitimate", "phishing", "malicious", "suspicious_unknown"]

ADVISORY = [
    "Verify independently: contact the organisation through its official app, website or number printed on your card - never through details in the message.",
    "Never share OTPs, PINs, CVV, passwords or screen-sharing codes with anyone, including people claiming to be bank staff.",
    "Do not open or tap links from unsolicited messages; type the official address yourself.",
    "If money was already moved, call your bank immediately and report at cybercrime.gov.in or helpline 1930 (India).",
]
DISCLAIMER = (
    "ScamShield AI is an advisory decision-support tool. It does not block, "
    "reverse or prevent any transaction automatically, and scores are "
    "operational risk indicators, not calibrated probabilities."
)
