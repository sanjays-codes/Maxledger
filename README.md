# Maxledger-FULL

## Cloud size limit

The whole ledger is stored in one Firestore document, which Firestore limits to about 1 MB. MaxLedger now compresses larger ledgers (gzip, then base64) before saving them to the cloud, and checks the limit against the compressed size. Ledgers under about 60 KB stay as plain JSON.

This raises the practical limit by roughly 3 to 4 times, depending on how repetitive your data is. It is not unlimited. If the app warns that your ledger is close to the limit, export a backup and archive old entries.
