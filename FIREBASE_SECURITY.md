# Firebase security checklist (MaxLedger)

Project: `maxledger-full`. Nothing here changes by itself. These need to be
done once in your Firebase / Google Cloud account.

## 1. Publish the Firestore rules (most important)

`firestore.rules` lets a signed-in user read and write only
`users/{their own uid}` and its `backups`. Everything else is denied.

Pick one:

- **Console:** Firebase console > Firestore Database > Rules, paste the
  contents of `firestore.rules`, press **Publish**.
- **CLI:** `npm i -g firebase-tools`, then `firebase login`, then
  `firebase deploy --only firestore:rules --project maxledger-full`.

**Re-publish after updating the app:** "Delete account" needs the rule that
lets a user delete their own `users/{uid}` document. If the old rules are still
published, deleting an account fails at that step (backups are removed first,
then you get an error). Publish the new `firestore.rules` before using it.

Check it worked: in the Rules tab open **Rules Playground**, simulate a `get`
on `/users/someone-else` while authenticated as a different uid. It must say
*Denied*. The same read on your own uid must say *Allowed*.

Also confirm the database is not in "test mode" (open rules that expire).

## 2. Restrict the API keys

A Firebase API key is not a password; it only identifies the project. Rules
(step 1) are what protect the data. Restricting the keys stops other people
from using your project's quota.

Google Cloud console > APIs & Services > Credentials, for project
`maxledger-full`:

- **Android key** (the one in `google-services.json`): *Application
  restrictions > Android apps*, add package `com.sanjays.maxledger.full` with
  the SHA-1 fingerprints of your debug and release keystores.
- **Browser key** (the one in `src/services/firebase.ts`): *API restrictions >
  Restrict key*, allow only: Identity Toolkit API, Token Service API, Cloud
  Firestore API. A website restriction by referrer is weak for a Capacitor
  app (its origin is `https://localhost`), so rely on the API restriction.
- Delete any key you do not recognise.

## 3. Optional, stronger

Turn on **Firebase App Check** (Play Integrity provider) and then *Enforce* it
for Firestore, so only your genuine app can call the database.

## 4. If the repository is public

The keys above are meant to be public, but if the repo ever held anything else
sensitive, rotate it. Also keep keystores and `.jks` files out of git.

## Paise update: publish the new rules first

Amounts are now saved as whole paise in new places: `users/{uid}/ledger/main`
and `users/{uid}/ledgerBackups`. The old `users/{uid}` document and
`users/{uid}/backups` are only read, never changed, so phones on an older
MaxLedger keep working on their own copy.

Before opening the new app, copy `firestore.rules` into Firebase Console >
Firestore Database > Rules and press Publish. Without it, cloud sync and
cloud backups fail with a permission error (your data on the phone stays safe).
