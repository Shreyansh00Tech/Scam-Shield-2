"""Name lexicons used by text normalisation.

Organisation names are replaced by a neutral `brandtoken` and first names by `nametoken`
before the text model sees a message, so a brand or a person's name alone can never decide
the label (scam corpora mention brands far more often than everyday chat does)."""

BANKS = ["SBI", "HDFC Bank", "ICICI Bank", "Axis Bank", "PNB", "Kotak", "Bank of Baroda", "Canara Bank", "Yes Bank",
         "Chase", "Wells Fargo", "Bank of America", "Barclays", "HSBC", "Santander", "Lloyds", "NatWest", "Citi"]
WALLETS = ["Paytm", "PhonePe", "GPay", "Amazon Pay", "PayPal", "Venmo", "Cash App"]
COURIERS = ["India Post", "Blue Dart", "Delhivery", "DTDC", "Ekart", "USPS", "Royal Mail", "DHL", "FedEx", "UPS", "Evri", "Amazon"]
TELECOMS = ["Jio", "Airtel", "Vi", "BSNL", "Verizon", "AT&T", "T-Mobile", "Vodafone", "EE", "O2"]
GOVT = ["Income Tax Department", "UIDAI", "EPFO", "Traffic Police", "IRS", "HMRC", "DMV", "E-ZPass", "FasTag", "GOV.UK"]
SHOPS = ["Amazon", "Flipkart", "Myntra", "Meesho", "Swiggy", "Zomato", "Netflix", "Apple", "Walmart", "eBay"]
PEOPLE = ["Rahul", "Priya", "Amit", "Neha", "John", "Sarah", "Arjun", "Ananya", "Mike", "Emma"]
ALL_ENTITIES = BANKS + WALLETS + COURIERS + TELECOMS + GOVT + SHOPS
