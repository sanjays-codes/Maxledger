#!/usr/bin/env node
/**
 * Configures the Capacitor-generated Android project for a release build.
 * Run it from the repo root, right after `npx cap add android`.
 *
 *   - versionName comes from package.json ("version").
 *   - versionCode comes from the VERSION_CODE environment variable.
 *   - When MAXLEDGER_KEYSTORE_PATH is set, a release signingConfig is added.
 *     It reads the keystore path and passwords from environment variables at
 *     build time, so no password is ever written to a file.
 *
 * Environment variables read by the generated Gradle config:
 *   MAXLEDGER_KEYSTORE_PATH, MAXLEDGER_KEYSTORE_PASSWORD,
 *   MAXLEDGER_KEY_ALIAS, MAXLEDGER_KEY_PASSWORD
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const SIGNING_MARKER = "// MaxLedger release signing";

const MAX_VERSION_CODE = 2_100_000_000; // Google Play's upper limit

export function parseVersionCode(value) {
  if (!/^[1-9][0-9]*$/.test(String(value ?? ""))) {
    throw new Error(
      `VERSION_CODE must be a positive whole number, got "${value}".`
    );
  }

  const number = Number(value);

  if (number > MAX_VERSION_CODE) {
    throw new Error(
      `VERSION_CODE ${number} is above Google Play's limit of ${MAX_VERSION_CODE}.`
    );
  }

  return number;
}

function replaceOnce(source, pattern, replacer, description) {
  if (!pattern.test(source)) {
    throw new Error(
      `configure-android: could not find ${description} in android/app/build.gradle. ` +
        "The Capacitor template may have changed. Open the file and update scripts/configure-android.mjs."
    );
  }

  return source.replace(pattern, replacer);
}

/**
 * Pure function: takes the text of android/app/build.gradle and returns the
 * patched text. Throws a clear error if a Capacitor template pattern is
 * missing, so a template change can never fail silently.
 */
export function patchBuildGradle(
  source,
  { versionName, versionCode, signing = false }
) {
  let result = source;

  if (versionName !== undefined) {
    if (!/^[0-9A-Za-z.+-]+$/.test(versionName)) {
      throw new Error(`Unsafe versionName "${versionName}".`);
    }

    result = replaceOnce(
      result,
      /versionName\s*=?\s*["'][^"']*["']/,
      () => `versionName "${versionName}"`,
      "versionName"
    );
  }

  if (versionCode !== undefined) {
    const code = parseVersionCode(versionCode);

    result = replaceOnce(
      result,
      /versionCode\s*=?\s*\d+/,
      () => `versionCode ${code}`,
      "versionCode"
    );
  }

  if (signing && !result.includes(SIGNING_MARKER)) {
    // 1. The signingConfigs block, placed just before buildTypes.
    result = replaceOnce(
      result,
      /^([ \t]*)buildTypes\s*\{/m,
      (_match, indent) =>
        [
          `${indent}${SIGNING_MARKER}`,
          `${indent}// Values are read from environment variables at build time.`,
          `${indent}signingConfigs {`,
          `${indent}    release {`,
          `${indent}        storeFile file(System.getenv("MAXLEDGER_KEYSTORE_PATH"))`,
          `${indent}        storePassword System.getenv("MAXLEDGER_KEYSTORE_PASSWORD")`,
          `${indent}        keyAlias System.getenv("MAXLEDGER_KEY_ALIAS")`,
          `${indent}        keyPassword System.getenv("MAXLEDGER_KEY_PASSWORD")`,
          `${indent}    }`,
          `${indent}}`,
          ``,
          `${indent}buildTypes {`
        ].join("\n"),
      "the buildTypes block"
    );

    // 2. Use it for the release build type.
    result = replaceOnce(
      result,
      /(buildTypes\s*\{\s*release\s*\{)([ \t]*\n)([ \t]*)/,
      (_match, head, newline, indent) =>
        `${head}${newline}${indent}signingConfig signingConfigs.release\n${indent}`,
      "the release build type (buildTypes { release { ... } })"
    );
  }

  return result;
}

function main() {
  const gradlePath = resolve("android/app/build.gradle");
  const pkg = JSON.parse(readFileSync(resolve("package.json"), "utf8"));
  const signing = Boolean(process.env.MAXLEDGER_KEYSTORE_PATH);

  if (process.env.VERSION_CODE === undefined) {
    console.warn(
      "configure-android: VERSION_CODE is not set, keeping the template's versionCode."
    );
  }

  const source = readFileSync(gradlePath, "utf8");

  const patched = patchBuildGradle(source, {
    versionName: pkg.version,
    versionCode: process.env.VERSION_CODE,
    signing
  });

  writeFileSync(gradlePath, patched);

  console.log(
    `configure-android: versionName=${pkg.version}, versionCode=${
      process.env.VERSION_CODE ?? "(template default)"
    }, release signing=${signing ? "on" : "off"}`
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
