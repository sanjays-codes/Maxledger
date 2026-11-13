# MaxLedger: restrict the Firebase keys, then App Check

Your project: `maxledger-full` (project number 848437171884)
Android package: `com.sanjays.maxledger.full`

You have TWO API keys. Restrict both.

| Key | Starts with | Used by |
|---|---|---|
| Web key | `AIzaSyBNPE...` | the app's web layer (sign-in and Firestore) |
| Android key | `AIzaSyDt7N...` | the native Google sign-in plugin |

## Part A: restrict the keys (about 15 minutes, no code)

Open https://console.cloud.google.com, choose the project `maxledger-full`,
then **APIs & Services -> Credentials**. Under "API keys", tap a key's name to
open it. (If your phone shows a cramped page, use "Desktop site" in the browser
menu.)

### Web key (`AIzaSyBNPE...`)
1. **API restrictions** -> Restrict key -> tick only:
   - Identity Toolkit API
   - Token Service API
   - Cloud Firestore API
2. **Application restrictions**: leave as **None** for now.
3. Save.

### Android key (`AIzaSyDt7N...`)
1. **Application restrictions** -> Android apps -> Add an item:
   - Package name: `com.sanjays.maxledger.full`
   - SHA-1 certificate fingerprint: `A3:36:4A:69:70:87:36:6E:FA:AA:13:A5:DF:47:C9:A9:1A:8B:C2:CE`
2. **API restrictions** -> Restrict key -> tick:
   - Identity Toolkit API
   - Token Service API
   - Firebase Installations API
3. Save.

### Test (wait about 5 minutes after saving)
1. Install the newest APK and sign out, then sign in with Google.
2. Add a transaction, close and reopen the app, confirm it syncs.
3. Backups -> create a manual backup, then check it appears in the list.

If sign-in or sync breaks, the error text names the blocked API (for example
`API_KEY_SERVICE_BLOCKED`). Add that API to the key. To undo everything quickly,
open the key and set API restrictions back to "Don't restrict key".

### Optional extra for the web key
Application restrictions -> Websites -> add `https://localhost/*` and
`https://maxledger-full.firebaseapp.com/*`. Test as above. If anything breaks,
remove them. The app runs inside a WebView, so this one is easy to get wrong,
which is why it is optional.

### Tidy the old fingerprints (optional)
Your `google-services.json` lists 5 SHA-1 fingerprints. Only
`A3:36:4A:69:70:87:36:6E:FA:AA:13:A5:DF:47:C9:A9:1A:8B:C2:CE` is your permanent key. The other four belong to keys that were lost.
Firebase Console -> Project settings -> your Android app -> delete the four old
fingerprints, download the new `google-services.json`, replace it in the repo.

## Part B: App Check (do this AFTER your Google Play release)
App Check makes Firebase answer only your genuine app. Do not turn it on before
Play: Google's Play Integrity check only passes for apps installed from Google
Play, so enforcement would block your sideloaded GitHub APKs.

1. Publish to Google Play (an internal testing release is enough).
2. Play Console -> link your Google Cloud project (App integrity).
3. Firebase Console -> App Check -> register the Android app with **Play Integrity**.
4. Ask me for the code step: it adds the App Check plugin and connects it to
   Firestore and sign-in, with a debug token for your test builds.
5. Leave it in **monitor mode** for a few days and watch the verified-request
   percentage.
6. When almost all requests are verified, switch on enforcement for Cloud
   Firestore (and Authentication if offered).
7. When you also add the Play App Signing key, add its SHA-1 to Firebase and to
   the Android key's restriction.
