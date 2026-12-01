# Data sources

Every training row in this folder comes from a published, real-world dataset. Nothing is generated.
Rebuild with `python scripts/build_real_datasets.py` (downloads once into `datasets/raw/_cache`).

| File | Source | Licence / terms | Used for |
|---|---|---|---|
| messages_real.csv (scam) | Fishing for Smishing, IMC 2025 — github.com/reportsmishing/Smishing-Dataset-IMC25 | CC-BY-4.0 | train / val / test |
| messages_real.csv (ham + spam) | UCI SMS Spam Collection, Almeida et al. 2011 | research use, cite the authors | train / val / test |
| messages_external_ncsu.csv | On SMS Phishing Tactics and Infrastructure, IEEE S&P 2024 — github.com/wspr-ncsu/sms-phishing | MIT | external test only |
| urls_real.csv (phishing) | PhishTank online-valid snapshot; mitchellkrogza/Phishing.Database (MIT); URLs inside the NCSU messages | as listed | train / val / test |
| urls_real.csv (legitimate) | UNB ISCX-URL-2016 benign list | research use | train / val / test |
| urls_real.csv (legitimate) | Curated link lists: EbookFoundation/free-programming-books, public-apis/public-apis, ripienaar/free-for-dev, trimstray/the-book-of-secret-knowledge, vinta/awesome-python | CC-BY / MIT (per repo) | train / val / test |
| urls_real.csv (legitimate) + reputation_domains.txt | OpenDNS public top-domain list; Alexa top-10k domain list (homepage URLs) | public lists | train / val / test, offline reputation list |

Notes
- IMC'25 messages keep the dataset's own anonymisation placeholders (`<URL>`, `<NAMED_ENTITY>`, ...); the text cleaner maps them to the same neutral tokens real text is reduced to.
- Public legitimate SMS (UCI) is mostly personal chat. Genuine bank / delivery alerts are therefore handled by the transparent "what does it ask you to do?" check in `ml/message_rules.py`, not by invented examples.
- Transactions have no public, real, labelled dataset, so `ml/txn_rules.py` is a rule book, not a trained model.
- `datasets/eval/*.csv` are small hand-written check sets used only for testing.
