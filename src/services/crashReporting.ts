import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { FirebaseCrashlytics } from "@capacitor-firebase/crashlytics";
import { cleanError } from "./crashReportMath";

/**
 * Crash reporting through Firebase Crashlytics (the Firebase project the app
 * already uses, so no extra service or account). Only works in the installed
 * app. On the web every call does nothing.
 *
 * Reports carry a scrubbed error message and the code location, never ledger
 * data, and no user id. The person can turn it off in Settings.
 */

const KEY = "maxledger_crash_reports";

let enabled = true;
let started = false;

const native = () => Capacitor.isNativePlatform();

async function readPreference(): Promise<boolean> {
  try {
    return (await Preferences.get({ key: KEY })).value !== "off";
  } catch {
    return true;
  }
}

/** Starts crash reporting and catches errors that no screen caught. */
export async function startCrashReporting(): Promise<void> {
  if (started || !native()) return;
  started = true;

  enabled = await readPreference();

  try {
    await FirebaseCrashlytics.setEnabled({ enabled });
  } catch {
    // Crashlytics unavailable: the app carries on without it.
  }

  window.addEventListener("error", event => {
    reportError(event.error ?? event.message, "window");
  });

  window.addEventListener("unhandledrejection", event => {
    reportError(event.reason, "promise");
  });
}

/** Sends one caught error. Safe to call anywhere; it never throws. */
export function reportError(error: unknown, scope: string): void {
  if (!native() || !enabled) return;

  const { message, stack } = cleanError(error, scope);

  void (async () => {
    try {
      if (stack) await FirebaseCrashlytics.log({ message: stack });
      await FirebaseCrashlytics.recordException({ message });
    } catch {
      // Reporting must never cause a second problem.
    }
  })();
}

export async function isCrashReportingEnabled(): Promise<boolean> {
  return readPreference();
}

export async function setCrashReportingEnabled(next: boolean): Promise<void> {
  enabled = next;

  try {
    await Preferences.set({ key: KEY, value: next ? "on" : "off" });
  } catch {
    // Keep the choice for this session at least.
  }

  if (!native()) return;

  try {
    await FirebaseCrashlytics.setEnabled({ enabled: next });
    if (!next) await FirebaseCrashlytics.deleteUnsentReports();
  } catch {
    // Ignore.
  }
}

export const crashReportingAvailable = native;
