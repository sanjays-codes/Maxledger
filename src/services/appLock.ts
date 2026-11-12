import { Preferences } from "@capacitor/preferences";
import {
  DEFAULT_LOCK_DELAY_MS,
  PBKDF2_ITERATIONS,
  fromBase64,
  hashPin,
  isValidPin,
  lockoutSeconds,
  randomSalt,
  safeEqual,
  toBase64
} from "./appLockMath";

/**
 * PIN app lock. The settings are kept on this device only (they are not
 * synced), because the lock protects this phone.
 */

const KEY = "maxledger_applock_v1";

interface LockRecord {
  v: 1;
  salt: string;
  hash: string;
  iterations: number;
  length: number;
  delayMs: number;
  biometric: boolean;
  failed: number;
  lockedUntil: number;
}

export type UnlockResult =
  | { ok: true }
  /** wait is seconds to wait (0 when none). remaining is tries left before a wait starts. */
  | { ok: false; wait: number; remaining?: number };

let cache: LockRecord | null | undefined;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

const hasPinHash = (record: LockRecord) => record.hash !== "";

/** Calls back whenever the lock is turned on, off or changed. */
export function subscribeAppLock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function load(): Promise<LockRecord | null> {
  if (cache !== undefined) return cache;

  let raw: string | null = null;

  try {
    raw = (await Preferences.get({ key: KEY })).value;
  } catch {
    // Fall back to localStorage below.
  }

  if (!raw) {
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      raw = null;
    }
  }

  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<LockRecord>) : null;

    // A lock may use the fingerprint alone, in which case there is no PIN hash.
    cache =
      parsed &&
      parsed.v === 1 &&
      typeof parsed.salt === "string" &&
      typeof parsed.hash === "string" &&
      (parsed.hash !== "" || parsed.biometric === true)
        ? {
            v: 1,
            salt: parsed.salt,
            hash: parsed.hash,
            iterations: Number(parsed.iterations) || PBKDF2_ITERATIONS,
            length: Number(parsed.length) || 4,
            delayMs: Number.isFinite(parsed.delayMs)
              ? Number(parsed.delayMs)
              : DEFAULT_LOCK_DELAY_MS,
            biometric: parsed.biometric === true,
            failed: Number(parsed.failed) || 0,
            lockedUntil: Number(parsed.lockedUntil) || 0
          }
        : null;
  } catch {
    cache = null;
  }

  return cache;
}

async function save(record: LockRecord | null) {
  cache = record;

  try {
    if (record) {
      await Preferences.set({ key: KEY, value: JSON.stringify(record) });
    } else {
      await Preferences.remove({ key: KEY });
    }
  } catch {
    // Use localStorage if Preferences is unavailable.
  }

  try {
    if (record) localStorage.setItem(KEY, JSON.stringify(record));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable.
  }

  notify();
}

export interface AppLockInfo {
  /** Any lock is on: a PIN, a fingerprint, or both. */
  enabled: boolean;
  /** A PIN is set. */
  hasPin: boolean;
  length: number;
  delayMs: number;
  /** Fingerprint unlock is on (the PIN still works). */
  biometric: boolean;
  /** Seconds left of a wrong-PIN wait, or 0. */
  waitSeconds: number;
}

export async function getAppLockInfo(): Promise<AppLockInfo> {
  const record = await load();

  if (!record) {
    return {
      enabled: false,
      hasPin: false,
      length: 4,
      delayMs: DEFAULT_LOCK_DELAY_MS,
      biometric: false,
      waitSeconds: 0
    };
  }

  return {
    enabled: true,
    hasPin: hasPinHash(record),
    length: record.length,
    delayMs: record.delayMs,
    biometric: record.biometric,
    waitSeconds: Math.max(0, Math.ceil((record.lockedUntil - Date.now()) / 1000))
  };
}

export async function setAppLockPin(pin: string, delayMs?: number): Promise<void> {
  if (!isValidPin(pin)) throw new Error("PIN must be 4 to 6 digits.");

  const existing = await load();
  const salt = randomSalt();

  await save({
    v: 1,
    salt: toBase64(salt),
    hash: await hashPin(pin, salt),
    iterations: PBKDF2_ITERATIONS,
    length: pin.length,
    delayMs: delayMs ?? existing?.delayMs ?? DEFAULT_LOCK_DELAY_MS,
    biometric: existing?.biometric ?? false,
    failed: 0,
    lockedUntil: 0
  });
}

export async function setAppLockDelay(delayMs: number): Promise<void> {
  const record = await load();
  if (record) await save({ ...record, delayMs });
}

/**
 * Turns fingerprint unlock on or off. It can be the only lock: with no PIN set,
 * turning it off turns the whole lock off.
 */
export async function setAppLockBiometric(enabled: boolean): Promise<void> {
  const record = await load();

  if (!record) {
    if (enabled) {
      await save({
        v: 1,
        salt: "",
        hash: "",
        iterations: PBKDF2_ITERATIONS,
        length: 4,
        delayMs: DEFAULT_LOCK_DELAY_MS,
        biometric: true,
        failed: 0,
        lockedUntil: 0
      });
    }
    return;
  }

  if (!enabled && !hasPinHash(record)) {
    await save(null);
    return;
  }

  await save({ ...record, biometric: enabled });
}

/** Removes the PIN. If fingerprint unlock is on it stays as the only lock. */
export async function removeAppLockPin(): Promise<void> {
  const record = await load();
  if (!record) return;

  await save(
    record.biometric
      ? { ...record, salt: "", hash: "", failed: 0, lockedUntil: 0 }
      : null
  );
}

export async function removeAppLock(): Promise<void> {
  await save(null);
}

/** Checks a PIN, counting wrong tries and slowing down repeated guesses. */
export async function verifyAppLockPin(pin: string): Promise<UnlockResult> {
  const record = await load();
  if (!record) return { ok: true };
  if (!hasPinHash(record)) return { ok: false, wait: 0 };

  const now = Date.now();

  if (record.lockedUntil > now) {
    return { ok: false, wait: Math.ceil((record.lockedUntil - now) / 1000) };
  }

  const hash = await hashPin(pin, fromBase64(record.salt), record.iterations);

  if (safeEqual(hash, record.hash)) {
    if (record.failed || record.lockedUntil) {
      cache = { ...record, failed: 0, lockedUntil: 0 };
      await save(cache);
    }
    return { ok: true };
  }

  const failed = record.failed + 1;
  const wait = lockoutSeconds(failed);

  await save({
    ...record,
    failed,
    lockedUntil: wait ? now + wait * 1000 : 0
  });

  return wait
    ? { ok: false, wait }
    : { ok: false, wait: 0, remaining: Math.max(0, 5 - failed) };
}
