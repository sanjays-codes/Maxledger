import { useEffect, useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import {
  getAppLockInfo,
  removeAppLockPin,
  setAppLockBiometric,
  setAppLockDelay,
  setAppLockPin,
  subscribeAppLock,
  verifyAppLockPin,
  type AppLockInfo
} from "../services/appLock";
import { LOCK_DELAYS, PIN_MAX_LENGTH, PIN_MIN_LENGTH, isValidPin } from "../services/appLockMath";
import { authenticateBiometric, isBiometricAvailable } from "../services/biometric";
import { showToast } from "../services/toast";

type Mode = "idle" | "set" | "change" | "remove";

/** Turn the PIN lock on or off, change the PIN and pick when it locks. */
export default function AppLockSettings() {
  const [info, setInfo] = useState<AppLockInfo | null>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canFingerprint, setCanFingerprint] = useState(false);

  useEffect(() => {
    void isBiometricAvailable().then(setCanFingerprint);
  }, []);

  async function toggleFingerprint() {
    if (!info) return;

    if (info.biometric) {
      // Turning it off needs a fingerprint scan, so a stray tap can't do it.
      // With no PIN, the phone's own screen lock is accepted as a fallback.
      const outcome = await authenticateBiometric(
        "Scan your fingerprint to turn this off",
        !info.hasPin
      );

      // "unavailable" means no fingerprint is enrolled on the phone any more,
      // so there is nothing to scan and the person must not get stuck.
      if (outcome === "ok" || outcome === "unavailable") {
        await setAppLockBiometric(false);
        showToast(info.hasPin ? "Fingerprint unlock turned off." : "App lock turned off.");
      } else if (outcome === "failed") {
        showToast("Fingerprint not recognised. Fingerprint unlock is still on.");
      } else {
        showToast("Scan your fingerprint to turn it off. Fingerprint unlock is still on.");
      }
      return;
    }

    // Confirm the fingerprint works before relying on it.
    const outcome = await authenticateBiometric(
      "Confirm your fingerprint to turn this on"
    );

    if (outcome === "ok") {
      await setAppLockBiometric(true);
      showToast("Fingerprint unlock turned on.");
    } else if (outcome === "failed" || outcome === "unavailable") {
      showToast("Fingerprint could not be confirmed. Check one is set up in your phone settings.");
    }
  }

  useEffect(() => {
    let active = true;

    const load = () =>
      getAppLockInfo().then(next => {
        if (active) setInfo(next);
      });

    void load();
    const stop = subscribeAppLock(() => void load());

    return () => {
      active = false;
      stop();
    };
  }, []);

  function close() {
    setMode("idle");
    setCurrent("");
    setPin("");
    setConfirm("");
    setError("");
  }

  const digits = (value: string) => value.replace(/\D/g, "").slice(0, PIN_MAX_LENGTH);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (mode !== "set") {
      const check = await verifyAppLockPin(current);

      if (!check.ok) {
        setError(check.wait ? `Too many tries. Wait ${check.wait}s.` : "Current PIN is wrong.");
        return;
      }
    }

    if (mode === "remove") {
      await removeAppLockPin();
      showToast(info?.biometric ? "PIN removed. Fingerprint lock is still on." : "App lock turned off.");
      close();
      return;
    }

    if (!isValidPin(pin)) {
      setError(`PIN must be ${PIN_MIN_LENGTH} to ${PIN_MAX_LENGTH} digits.`);
      return;
    }

    if (pin !== confirm) {
      setError("The two PINs do not match.");
      return;
    }

    setBusy(true);

    try {
      await setAppLockPin(pin);
      showToast(mode === "set" ? "App lock turned on." : "PIN changed.");
      close();
    } catch {
      setError("Could not save the PIN. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const enabled = Boolean(info?.enabled);

  return (
    <li className="settings-row settings-row-block">
      <div className="settings-row-line">
        <span className="settings-row-icon">
          <Lock size={18} strokeWidth={1.5} />
        </span>
        <span className="settings-row-body">
          <strong>App lock</strong>
          <span>
            {info?.biometric && !info.hasPin
              ? "Ask for your fingerprint"
              : info?.biometric
                ? "Ask for a PIN or fingerprint"
                : "Ask for a PIN"}{" "}
            when the app opens or you come back to it.
          </span>
        </span>
        <span className={`settings-badge${enabled ? " good" : ""}`}>{enabled ? "On" : "Off"}</span>
      </div>

      {mode === "idle" && info && (
        <div className="app-lock-form">
          {enabled && (
            <label>
              Lock the app
              <select
                value={info.delayMs}
                onChange={event => void setAppLockDelay(Number(event.target.value))}
              >
                {LOCK_DELAYS.map(option => (
                  <option key={option.ms} value={option.ms}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="app-lock-buttons">
            {!info.hasPin && (
              <button type="button" className="primary" onClick={() => setMode("set")}>
                {enabled ? "Add a PIN" : "Set a PIN"}
              </button>
            )}

            {(canFingerprint || info.biometric) && (
              <button
                type="button"
                className={enabled ? "" : "primary"}
                onClick={() => void toggleFingerprint()}
              >
                {info.biometric
                  ? "Turn off fingerprint"
                  : enabled
                    ? "Use fingerprint"
                    : "Use fingerprint only"}
              </button>
            )}

            {info.hasPin && (
              <button type="button" onClick={() => setMode("change")}>
                Change PIN
              </button>
            )}

            {info.hasPin && (
              <button type="button" className="danger" onClick={() => setMode("remove")}>
                {info.biometric ? "Remove PIN" : "Turn off"}
              </button>
            )}
          </div>
        </div>
      )}

      {mode !== "idle" && (
        <form className="app-lock-form" onSubmit={event => void submit(event)}>
          {mode !== "set" && (
            <label>
              Current PIN
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={current}
                onChange={event => setCurrent(digits(event.target.value))}
              />
            </label>
          )}

          {mode !== "remove" && (
            <>
              <label>
                {mode === "change" ? "New PIN" : "PIN"} ({PIN_MIN_LENGTH} to {PIN_MAX_LENGTH} digits)
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={pin}
                  onChange={event => setPin(digits(event.target.value))}
                />
              </label>
              <label>
                Confirm PIN
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={event => setConfirm(digits(event.target.value))}
                />
              </label>
            </>
          )}

          {error && (
            <p className="app-lock-error" role="alert">
              {error}
            </p>
          )}

          <div className="app-lock-buttons">
            <button type="submit" className={mode === "remove" ? "danger" : "primary"} disabled={busy}>
              {mode === "remove" ? "Turn off lock" : "Save PIN"}
            </button>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
