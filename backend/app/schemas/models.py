from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000, description="SMS / email / chat text to analyse")


class UrlIn(BaseModel):
    url: str = Field(min_length=3, max_length=2048, description="URL analysed lexically offline - never fetched")


class TransactionIn(BaseModel):
    amount: float = Field(gt=0, le=1e9)
    payment_method: str = Field(default="UPI", pattern="^(UPI|NEFT|RTGS|IMPS|ATM|POS|card)$")
    merchant_category: str = "p2p_transfer"
    device_type: str = "android"
    hour: int = Field(default=12, ge=0, le=23)
    day_of_week: int = Field(default=2, ge=0, le=6)
    account_balance: float = Field(default=50000, ge=0)
    prior_txn_count: int = Field(default=100, ge=0)
    txn_count_1h: int = Field(default=0, ge=0)
    txn_count_24h: int = Field(default=1, ge=0)
    avg_amount_30d: float = Field(default=1500, ge=0)
    new_device: bool = False
    unusual_location: bool = False
    new_payee: bool = False
    is_foreign: bool = False
    ip_risk: float = Field(default=0.1, ge=0, le=1)
    distance_km: float = Field(default=5, ge=0)


class CompleteIn(BaseModel):
    message: Optional[str] = Field(default=None, max_length=4000)
    url: Optional[str] = Field(default=None, max_length=2048)
    transaction: Optional[TransactionIn] = None
    qr: Optional[str] = Field(default=None, max_length=4096, description="Decoded QR text (decoded in the browser; no image is sent)")


class QrIn(BaseModel):
    payload: str = Field(min_length=1, max_length=4096, description="Decoded QR text, e.g. upi://pay?pa=...")
    context: Optional[str] = Field(default=None, max_length=4000, description="Message the QR arrived with, if any")


class AtlasIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
