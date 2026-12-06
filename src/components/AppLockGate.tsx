import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Delete, Fingerprint, Lock } from "lucide-react";
import {
  getAppLockInfo,
  removeAppLock,
  subscribeAppLock,
  verifyAppLockPin,
  type AppLockInfo
} from "../services/appLock";
import { shouldLock } from "../services/appLockMath";
import { authenticateBiometric } from "../services/biometric";
import { confirmAction } from "../services/confirm";
import { logout } from "../services/supabase";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * Covers the app with a PIN screen when the lock is on: when the app opens,
 * and when it comes back after being away longer than the chosen delay.
 * The app underneath stays mounted (just hidden), so nothing is lost.
 */
export default function AppLockGate({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<AppLockInfo | null>(null);
  const [locked, setLocked] = useState(true);
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  // True for a moment after unlocking, so the lock screen can fade out.
  // The app underneath is already usable and the overlay ignores taps.
  const [leaving, setLeaving] = useState(false);
  const prevLocked = useRef(true);
  // Counts wrong PINs so the dots can shake (visual only).
  const [shakeTick, setShakeTick] = useState(0);
  const wasEnabled = useRef<boolean | null>(null);
  const hiddenAt = useRef<number | null>(null);
  const infoRef = useRef<AppLockInfo | null>(null);
  const lockRef = useRef<HTMLDivElement>(null);
  // The system fingerprint prompt briefly pauses the app. Ignore that, or the
  // app would lock again right after a successful fingerprint.
  const promptOpen = useRef(false);
  const ignoreUntil = useRef(0);

  const refresh = useCallback(async () => {
    const next = await getAppLockInfo();
    infoRef.current = next;
    setInfo(next);
    setWait(next.waitSeconds);

    if (wasEnabled.current === null) {
      // First read: lock right away if a PIN exists.
      setLocked(next.enabled);
    } else if (!next.enabled) {
      setLocked(false);
    }
    // Turning the lock on from Settings must not lock the person out mid-use.

    wasEnabled.current = next.enabled;
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeAppLock(() => void refresh());
  }, [refresh]);

  // Lock again when the app returns after being away.
  useEffect(() => {
    function onVisibility() {
      if (promptOpen.current || Date.now() < ignoreUntil.current) {
        hiddenAt.current = null;
        return;
      }

      if (document.hidden) {
        hiddenAt.current = Date.now();
        return;
      }

      const current = infoRef.current;

      if (current?.enabled && shouldLock(hiddenAt.current, Date.now(), current.delayMs)) {
        setPin("");
        setMessage("");
        setLocked(true);
      }

      hiddenAt.current = null;
    }

    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Fade the lock screen out after unlocking (visual only). Only fades if
  // the lock screen was really on screen first.
  const leaveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (locked) {
      window.clearTimeout(leaveTimer.current);
      prevLocked.current = Boolean(info);
      setLeaving(false);
      return;
    }

    if (!prevLocked.current) return;

    prevLocked.current = false;
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => setLeaving(false), 320);
  }, [locked, info]);

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  // When the lock screen appears, screen readers start inside it ("App locked").
  const lockReady = Boolean(info);

  useEffect(() => {
    if (locked && lockReady) lockRef.current?.focus({ preventScroll: true });
  }, [locked, lockReady]);

  // Count down a wrong-PIN wait.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const tryFingerprint = useCallback(async () => {
    if (promptOpen.current) return;

    promptOpen.current = true;

    try {
      const outcome = await authenticateBiometric(
        "Unlock to open your ledger",
        // With no PIN, the phone's screen lock is the fallback.
        !infoRef.current?.hasPin
      );

      if (outcome === "ok") {
        setLocked(false);
        setMessage("");
        setPin("");
      } else if (outcome === "unavailable") {
        setMessage(
          infoRef.current?.hasPin
            ? "Fingerprint is not available. Use your PIN."
            : "Fingerprint is not available on this phone. Use \"Can't unlock?\" below."
        );
      } else if (outcome === "failed") {
        setMessage(
          infoRef.current?.hasPin
            ? "Fingerprint not recognised. Use your PIN."
            : "Fingerprint not recognised. Try again."
        );
      }
    } finally {
      ignoreUntil.current = Date.now() + 1500;
      promptOpen.current = false;
    }
  }, []);

  // Offer the fingerprint prompt as soon as the lock screen appears.
  const fingerprintOn = Boolean(info?.enabled && info.biometric);

  useEffect(() => {
    if (locked && fingerprintOn && !document.hidden) {
      void tryFingerprint();
    }
  }, [locked, fingerprintOn, tryFingerprint]);

  const submit = useCallback(
    async (value: string) => {
      setBusy(true);

      try {
        const result = await verifyAppLockPin(value);

        if (result.ok) {
          setLocked(false);
          setMessage("");
        } else if (result.wait > 0) {
          setShakeTick(tick => tick + 1);
          setWait(result.wait);
          setMessage("Too many wrong PINs.");
        } else {
          setShakeTick(tick => tick + 1);
          setMessage(
            result.remaining
              ? `Wrong PIN. ${result.remaining} ${result.remaining === 1 ? "try" : "tries"} left before a wait.`
              : "Wrong PIN."
          );
        }
      } catch {
        setMessage("Could not check the PIN. Please try again.");
      } finally {
        setPin("");
        setBusy(false);
      }
    },
    []
  );

  const press = useCallback(
    (digit: string) => {
      if (busy || wait > 0 || !info || !info.hasPin) return;

      const next = (pin + digit).slice(0, info.length);
      setPin(next);
      setMessage("");

      if (next.length === info.length) void submit(next);
    },
    [busy, wait, info, pin, submit]
  );

  useEffect(() => {
    if (!locked) return;

    function onKey(event: KeyboardEvent) {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") setPin(value => value.slice(0, -1));
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, press]);

  async function forgot() {
    const ok = await confirmAction(
      "Signing out turns off the app lock on this phone. Your data stays safe in your cloud account and comes back when you sign in again.",
      {
        title: info?.hasPin ? "Forgot PIN?" : "Can't unlock?",
        confirmLabel: "Sign out",
        danger: true
      }
    );

    if (!ok) return;

    try {
      await logout();
      await removeAppLock();
    } catch {
      setMessage("Could not sign out. Check your connection and try again.");
    }
  }

  if (!info) return null;

  return (
    <>
      <div className="app-lock-content" hidden={locked}>
        {children}
      </div>

      {(locked || leaving) && (
        <div
          ref={lockRef}
          tabIndex={-1}
          className={`app-lock al9${locked ? "" : " app-lock-leaving"}`}
          role="dialog"
          aria-modal={locked ? "true" : undefined}
          aria-hidden={locked ? undefined : true}
          aria-label="App locked">
          <div className="app-lock-card">
            <span className="app-lock-icon">
              <Lock size={18} strokeWidth={1.5} />
            </span>
            <h2>MaxLedger is locked</h2>
            <p>
              {info.hasPin
                ? "Enter your PIN to continue."
                : "Use your fingerprint to continue."}
            </p>

            {info.hasPin ? (
              <>
            <div
              className={`app-lock-dots${shakeTick ? ` shake-${shakeTick % 2 ? "a" : "b"}` : ""}`}
              role="img"
              aria-label={`${pin.length} of ${info.length} digits entered`}>
              {Array.from({ length: info.length }, (_, index) => (
                <span key={index} className={index < pin.length ? "filled" : ""} />
              ))}
            </div>

            <p className="app-lock-message" role="status" aria-live="polite">
              {wait > 0 ? `Try again in ${wait}s.` : message}
            </p>

            <div className="app-lock-pad">
              {KEYS.map(key => (
                <button key={key} type="button" disabled={wait > 0 || busy} onClick={() => press(key)}>
                  {key}
                </button>
              ))}
              <span />
              <button type="button" disabled={wait > 0 || busy} onClick={() => press("0")}>
                0
              </button>
              <button
                type="button"
                aria-label="Delete last digit"
                disabled={busy || pin.length === 0}
                onClick={() => setPin(value => value.slice(0, -1))}
              >
                <Delete size={18} strokeWidth={1.5} />
              </button>
            </div>

              </>
            ) : (
              <p className="app-lock-message" role="status" aria-live="polite">
                {message}
              </p>
            )}

            {fingerprintOn && (
              <button
                type="button"
                className={`app-lock-fingerprint${info.hasPin ? "" : " big"}`}
                onClick={() => void tryFingerprint()}
              >
                <Fingerprint size={18} strokeWidth={1.5} /> Use fingerprint
              </button>
            )}

            <button type="button" className="app-lock-forgot" onClick={() => void forgot()}>
              {info.hasPin ? "Forgot PIN?" : "Can't unlock?"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
