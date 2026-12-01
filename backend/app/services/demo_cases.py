"""Example case files for the UI. They are only *inputs*: nothing here is used for training, and every
score shown for them is computed live by the same models and rules that score anything a user types."""

NORMAL_TXN = dict(amount=1800, payment_method="UPI", merchant_category="grocery", device_type="android", hour=18, day_of_week=3,
                  account_balance=64000, prior_txn_count=240, txn_count_1h=0, txn_count_24h=2, avg_amount_30d=1650,
                  new_device=False, unusual_location=False, new_payee=False, is_foreign=False, ip_risk=0.05, distance_km=3)

DEMO_CASES = [
    {"id": "kyc-trap", "title": "The KYC trap", "blurb": "Urgent KYC SMS, a look-alike link, then an unusual midnight transfer.",
     "message": "Dear customer your SBI account will be blocked today. Update KYC immediately at secure-sbi.top/verify or account will be suspended",
     "url": "http://sbi-kyc-update.xyz/login/a8Kd92Lx",
     "transaction": dict(amount=48000, payment_method="UPI", merchant_category="p2p_transfer", device_type="web", hour=2, day_of_week=5,
                         account_balance=61000, prior_txn_count=180, txn_count_1h=3, txn_count_24h=4, avg_amount_30d=2100,
                         new_device=True, unusual_location=True, new_payee=True, is_foreign=False, ip_risk=0.62, distance_km=410)},
    {"id": "parcel-hold", "title": "Parcel on hold", "blurb": "Courier clearance fee with a shortened link. No transaction data.",
     "message": "India Post: your parcel is held at customs. Pay Rs 49 clearance fee to release delivery bit.ly/3xK9pQ", "url": None, "transaction": None},
    {"id": "ordinary-day", "title": "An ordinary Tuesday", "blurb": "Genuine bank debit alert, official site, routine grocery payment.",
     "message": "HDFC Bank: Rs 1,800 debited from A/c XX4821 on 12 Nov. If not you, call the number on the back of your card",
     "url": "https://www.hdfcbank.com/personal/help", "transaction": NORMAL_TXN},
    {"id": "foreign-card", "title": "Card in another country", "blurb": "Card-present style spend far from home, gift-card merchant.",
     "message": None, "url": None,
     "transaction": dict(amount=36500, payment_method="card", merchant_category="gift_cards", device_type="web", hour=4, day_of_week=6,
                         account_balance=52000, prior_txn_count=320, txn_count_1h=2, txn_count_24h=3, avg_amount_30d=2400,
                         new_device=False, unusual_location=True, new_payee=False, is_foreign=True, ip_risk=0.3, distance_km=1900)},
    {"id": "conflict", "title": "Scary text, real site", "blurb": "Alarming message but an official URL and routine payment - signals disagree.",
     "message": "Urgent: your bill payment failed. Verify your payment now to avoid penalty", "url": "https://www.irctc.co.in/nget/train-search",
     "transaction": NORMAL_TXN},
    {"id": "apk-drop", "title": "The APK drop", "blurb": "Raw-IP host serving an executable. URL only.", "message": None,
     "url": "http://103.87.14.22:8080/xK2pQ/update.apk", "transaction": None},
]
