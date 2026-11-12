import { Capacitor } from "@capacitor/core";
import { BiometricAuth, BiometryError, BiometryErrorType } from "@aparajita/capacitor-biometric-auth";

/** Fingerprint (or face) unlock through the phone's own biometric prompt. */

export type BiometricOutcome = "ok" | "cancelled" | "failed" | "unavailable";

/** True on a phone that has a fingerprint or face enrolled. Always false on the web. */
export async function isBiometricAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;

  try {
    const result = await BiometricAuth.checkBiometry();
    return result.isAvailable;
  } catch {
    return false;
  }
}

/** Shows the system fingerprint prompt. The PIN stays available as a fallback. */
export async function authenticateBiometric(reason: string): Promise<BiometricOutcome> {
  if (!Capacitor.isNativePlatform()) return "unavailable";

  try {
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: "Use PIN",
      allowDeviceCredential: false,
      androidTitle: "Unlock MaxLedger",
      androidSubtitle: reason,
      androidConfirmationRequired: false
    });
    return "ok";
  } catch (error) {
    if (error instanceof BiometryError) {
      switch (error.code) {
        case BiometryErrorType.userCancel:
        case BiometryErrorType.appCancel:
        case BiometryErrorType.systemCancel:
        case BiometryErrorType.userFallback:
          return "cancelled";
        case BiometryErrorType.biometryNotAvailable:
        case BiometryErrorType.biometryNotEnrolled:
          return "unavailable";
        default:
          return "failed";
      }
    }

    return "failed";
  }
}
