import { Preferences } from "@capacitor/preferences";
import { auth } from "./supabase";
import type { AppData } from "../types";

/**
 * Remembers when the user last made a manual backup (a backup file, or a
 * manual cloud backup) and tells the app when a reminder is due.
 * Automatic cloud snapshots do not count: the reminder is about a copy the
 * user deliberately made.
 */

export const REMINDER_AFTER_DAYS = 30;
export const SNOOZE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

function suffix(): string {
  return auth.currentUser?.uid ?? "guest";
}

const lastBackupKey = () => `maxledger_last_backup_v1_${suffix()}`;
const snoozeKey = () => `maxledger_backup_snooze_v1_${suffix()}`;

async function readNumber(key: string): Promise<number | null> {
  try {
    const { value } = await Preferences.get({ key });
    const parsed = value ? Number(value) : NaN;
    if (Number.isFinite(parsed)) return parsed;
  } catch {
    // Fall through to localStorage.
  }

  try {
    const parsed = Number(localStorage.getItem(key));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  } catch {
    // Storage unavailable: behave as if nothing was saved.
  }

  return null;
}

async function writeNumber(key: string, value: number): Promise<void> {
  try {
    await Preferences.set({ key, value: String(value) });
    return;
  } catch {
    // Fall through to localStorage.
  }

  try {
    localStorage.setItem(key, String(value));
  } catch {
    // A reminder is best effort; never break a backup because of it.
  }
}

export async function getLastBackupAt(): Promise<number | null> {
  return readNumber(lastBackupKey());
}

/** Call after a manual backup succeeds. Never moves the date backwards. */
export async function recordBackup(at: number = Date.now()): Promise<void> {
  const existing = await getLastBackupAt();

  if (existing === null || at > existing) {
    await writeNumber(lastBackupKey(), at);
  }

  // A fresh backup clears any "remind me later".
  await writeNumber(snoozeKey(), 0);
}

export async function snoozeBackupReminder(
  days: number = SNOOZE_DAYS
): Promise<void> {
  await writeNumber(snoozeKey(), Date.now() + days * DAY_MS);
}

/** Oldest record in the ledger, used when no backup was ever made. */
function earliestRecordTime(data: AppData): number | null {
  const times = [
    ...data.transactions.map(item => item.createdAt),
    ...data.pendingPayments.map(item => item.createdAt),
    ...(data.cashDistributions || []).map(item => item.createdAt)
  ].filter(time => Number.isFinite(time) && time > 0);

  return times.length ? Math.min(...times) : null;
}

export interface ReminderStatus {
  due: boolean;
  /** Whole days since the last backup, or null if there never was one. */
  daysSinceBackup: number | null;
}

export async function getReminderStatus(
  data: AppData,
  now: number = Date.now()
): Promise<ReminderStatus> {
  const last = await getLastBackupAt();
  const snoozedUntil = (await readNumber(snoozeKey())) ?? 0;

  // With no backup yet, count from the oldest entry so a brand-new ledger is
  // not nagged, but an old one with no backup is.
  const reference = last ?? earliestRecordTime(data);

  if (reference === null) return { due: false, daysSinceBackup: null };

  const elapsed = now - reference;
  const due = elapsed >= REMINDER_AFTER_DAYS * DAY_MS && now >= snoozedUntil;

  return {
    due,
    daysSinceBackup: last === null ? null : Math.floor((now - last) / DAY_MS)
  };
}
