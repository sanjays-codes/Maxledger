# Android release signing

This guide sets up signed release builds for MaxLedger (`com.sanjays.maxledger.full`, Firebase project `maxledger-full`).

Why it matters: Google sign-in checks the SHA-1 fingerprint of the key that signed the app. The old workflow signed with a debug key kept in the GitHub Actions cache. If that cache expired, the key changed and Google sign-in broke. A real release keystore, stored as GitHub secrets, fixes this.

> Menu names in Firebase and Play Console change from time to time. If a path below does not match what you see, look for the same setting nearby.

**Never commit the keystore or any password.** `.gitignore` already blocks `*.jks`, `*.keystore` and `keystore.properties`.

## 1. Create the keystore (once)

Run this on your own computer (needs Java; any JDK includes `keytool`):

```
keytool -genkeypair -v \
  -keystore maxledger-release.jks \
  -alias maxledger \
  -keyalg RSA -keysize 2048 \
  -validity 10000
```

It asks for a keystore password, your name and organisation details, and a key password. Press Enter at the key password prompt to reuse the keystore password (modern keytool uses PKCS12, where both are the same). Remember the alias (`maxledger` above).

## 2. Back up the keystore now

Do this before anything else.

- Save `maxledger-release.jks` in at least two places, for example a password manager attachment and an offline USB drive.
- Save the alias and both passwords next to it.
- Never email it or put it in the repo.

If you enrolled in Play App Signing (the default for new apps), Google holds the final app signing key and you hold an *upload key*. Losing the upload key is recoverable through Play support, but slowly. Do not rely on that.

## 3. Add the four GitHub secrets

Repository → Settings → Secrets and variables → Actions → New repository secret.

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | The keystore file, base64 encoded (see below) |
| `ANDROID_KEYSTORE_PASSWORD` | The keystore password |
| `ANDROID_KEY_ALIAS` | The alias, e.g. `maxledger` |
| `ANDROID_KEY_PASSWORD` | The key password (same as the keystore password if you pressed Enter) |

Encode the keystore as one line:

- Linux: `base64 -w0 maxledger-release.jks`
- macOS: `base64 -i maxledger-release.jks | tr -d '\n'`
- Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("maxledger-release.jks"))`

Paste the output as the secret value.

If any of the four secrets is missing, the workflow still runs but builds a **debug APK** and prints a warning. That APK is not for Google Play, and Google sign-in will not work in it.

## 4. Add the fingerprints to Firebase

1. Run the **Build MaxLedger Android (release)** workflow. In the step **Print signing fingerprints**, copy the `SHA1` and `SHA-256` of the `release` variant.
2. Firebase console → project `maxledger-full` → Project settings → Your apps → the Android app `com.sanjays.maxledger.full` → **Add fingerprint**. Add both the SHA-1 and the SHA-256.
3. On the same page, **download `google-services.json` again** and replace the `google-services.json` in the repo root. The workflow copies it into the Android project. The new file contains the certificate hash for your release key. Commit it.
4. Re-run the workflow and install the new build.

You can also read the fingerprints from the keystore directly:

```
keytool -list -v -keystore maxledger-release.jks -alias maxledger
```

## 5. After the first Play upload: add Play App Signing fingerprints

When you use Play App Signing, Google re-signs the app that users download with a different key. Google sign-in then needs *that* key's fingerprints too, or it fails for users who installed from Play.

1. Upload the first `.aab` to Play Console (an internal or closed testing track is fine).
2. Play Console → your app → Test and release → App integrity → App signing (the exact location may have moved). Copy the SHA-1 and SHA-256 of the **App signing key certificate**.
3. Add both to the same Firebase Android app (step 4.2), then download `google-services.json` again, replace it in the repo and commit.
4. Keep your upload key fingerprints in Firebase as well. They are used for builds installed straight from the workflow's `.apk`.

## 6. How versionName and versionCode work

- **versionName** is the version users see (for example `1.0.0`). It comes from `version` in `package.json`. Change it there when you release something new.
- **versionCode** is a whole number Google Play uses to order releases. Every upload must have a higher number than the last one. The workflow sets it to the GitHub run number (`github.run_number`), which goes up by one every run, so you never set it by hand.
- Google Play rejects a versionCode it has already seen. A re-run of the same workflow run keeps the same number, so use "Run workflow" for a fresh run (not "Re-run jobs") before a new upload.
- If you ever move the project to a new repository, the run number restarts at 1. Raise it before uploading, for example by changing `VERSION_CODE` in the workflow to `${{ github.run_number }}` plus an offset such as `+ 1000`.

## What the build produces

On `main` pushes and manual runs, the workflow type-checks, runs tests, builds the web app, generates the Android project, applies `scripts/configure-android.mjs`, then builds:

- Signed: `Maxledger-release.aab` (upload this to Play) and `Maxledger-release.apk` (for installing on a device).
- Unsigned fallback: `Maxledger-debug.apk`.

Passwords are read from GitHub secrets as environment variables at build time. `scripts/configure-android.mjs` writes only the *names* of those variables into `android/app/build.gradle`, never their values. The generated `android/` folder is not committed.
