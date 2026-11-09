import { describe, expect, it } from "vitest";
import {
  SIGNING_MARKER,
  parseVersionCode,
  patchBuildGradle
} from "./configure-android.mjs";

// A sample of the build.gradle that `npx cap add android` generates (Capacitor 7).
const SAMPLE = `apply plugin: 'com.android.application'

android {
    namespace = "com.sanjays.maxledger.full"
    compileSdk = rootProject.ext.compileSdkVersion
    defaultConfig {
        applicationId "com.sanjays.maxledger.full"
        minSdkVersion rootProject.ext.minSdkVersion
        targetSdkVersion rootProject.ext.targetSdkVersion
        versionCode 1
        versionName "1.0"
        testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }
}
`;

describe("configure-android patchBuildGradle", () => {
  it("sets versionName and versionCode", () => {
    const out = patchBuildGradle(SAMPLE, {
      versionName: "1.2.3",
      versionCode: "57"
    });

    expect(out).toContain('versionName "1.2.3"');
    expect(out).toContain("versionCode 57");
    expect(out).not.toContain('versionName "1.0"');
    expect(out).not.toContain("versionCode 1\n");
  });

  it("adds no signing config unless asked", () => {
    const out = patchBuildGradle(SAMPLE, {
      versionName: "1.0.0",
      versionCode: "1"
    });

    expect(out).not.toContain("signingConfig");
  });

  it("adds a release signingConfig that reads environment variables", () => {
    const out = patchBuildGradle(SAMPLE, {
      versionName: "1.0.0",
      versionCode: "2",
      signing: true
    });

    expect(out).toContain(SIGNING_MARKER);
    expect(out).toContain("signingConfigs {");
    expect(out).toContain('System.getenv("MAXLEDGER_KEYSTORE_PATH")');
    expect(out).toContain('System.getenv("MAXLEDGER_KEYSTORE_PASSWORD")');
    expect(out).toContain('System.getenv("MAXLEDGER_KEY_ALIAS")');
    expect(out).toContain('System.getenv("MAXLEDGER_KEY_PASSWORD")');
    expect(out).toContain("signingConfig signingConfigs.release");
    // signingConfigs must come before buildTypes
    expect(out.indexOf("signingConfigs {")).toBeLessThan(
      out.indexOf("buildTypes {")
    );
    // the release block still has its original settings
    expect(out).toContain("minifyEnabled false");
  });

  it("is safe to run twice", () => {
    const options = { versionName: "1.0.0", versionCode: "3", signing: true };
    const once = patchBuildGradle(SAMPLE, options);

    expect(patchBuildGradle(once, options)).toBe(once);
  });

  it("throws a clear error when versionCode is not found", () => {
    const broken = SAMPLE.replace("versionCode 1", "");

    expect(() =>
      patchBuildGradle(broken, { versionCode: "5" })
    ).toThrow(/could not find versionCode/);
  });

  it("throws a clear error when versionName is not found", () => {
    const broken = SAMPLE.replace('versionName "1.0"', "");

    expect(() =>
      patchBuildGradle(broken, { versionName: "1.0.0" })
    ).toThrow(/could not find versionName/);
  });

  it("throws a clear error when the buildTypes block is not found", () => {
    const broken = SAMPLE.replace("buildTypes {", "flavours {");

    expect(() =>
      patchBuildGradle(broken, { signing: true })
    ).toThrow(/could not find the buildTypes block/);
  });

  it("throws a clear error when the release build type is not found", () => {
    const broken = SAMPLE.replace("release {", "staging {");

    expect(() =>
      patchBuildGradle(broken, { signing: true })
    ).toThrow(/could not find the release build type/);
  });

  it("rejects a bad VERSION_CODE", () => {
    expect(() => parseVersionCode("abc")).toThrow(/positive whole number/);
    expect(() => parseVersionCode("0")).toThrow(/positive whole number/);
    expect(() => parseVersionCode("2100000001")).toThrow(/Google Play/);
    expect(parseVersionCode("42")).toBe(42);
  });
});
