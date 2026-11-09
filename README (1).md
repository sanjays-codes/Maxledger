# Maxledger-FULL

## Cloud size limit

The whole ledger is stored in one Firestore document, which Firestore limits to about 1 MB. MaxLedger now compresses larger ledgers (gzip, then base64) before saving them to the cloud, and checks the limit against the compressed size. Ledgers under about 60 KB stay as plain JSON.

This raises the practical limit by roughly 3 to 4 times, depending on how repetitive your data is. It is not unlimited. If the app warns that your ledger is close to the limit, export a backup and archive old entries.


## Developer checks

| Command | What it does |
| --- | --- |
| `npm run check` | Type check, lint, format check and tests in one go (what CI runs). |
| `npm run lint` / `lint:fix` | ESLint, with or without automatic fixes. |
| `npm run format` | Prettier rewrites files to the project style. |
| `npm run test:coverage` | Tests plus a coverage summary for `src/services`. |

A pre-commit hook (husky + lint-staged) lints and formats the files you commit.
