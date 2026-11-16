/**
 * Turns due recurring entries into real transactions.
 *
 * Rules that protect your records:
 * - A transaction is only created for an occurrence that is due (on or before
 *   today) and is never created twice: its id is fixed by the entry and the due
 *   date, and an occurrence that already exists or was deleted is skipped.
 * - Entries themselves are never counted as income or expense; only the
 *   transactions created here are.
 * - Every function returns new data and leaves its input unchanged.
 */
import type { AppData, RecurringEntry, Transaction } from "../types";
import { afterGenerating, dueOccurrences } from "./recurrence";
import { isOccurrenceHandled, occurrenceTransactionId } from "./recurringModel";

/** Safety limit on catch-up rounds per entry in one run. */
const MAX_ROUNDS = 20;

/** The real transaction for one occurrence of an entry. */
export function buildOccurrenceTransaction(
  entry: RecurringEntry,
  dueDate: string,
  now: number
): Transaction {
  return {
    id: occurrenceTransactionId(entry.id, dueDate),
    title: entry.name,
    amount: entry.amount,
    category: entry.category,
    type: entry.type,
    date: dueDate,
    notes: entry.notes,
    accountId: entry.accountId,
    recurringId: entry.id,
    recurringDueDate: dueDate,
    createdAt: now,
    updatedAt: now
  };
}

export interface GenerationResult {
  data: AppData;
  /** How many new transactions were created. */
  created: number;
}

/**
 * Creates every due occurrence of the active "automatic" entries, up to today,
 * and moves each entry on. Safe to run any number of times: a second run finds
 * nothing due and changes nothing.
 */
export function generateAutomatic(data: AppData, todayText: string, now: number): GenerationResult {
  const entries = data.recurringEntries;

  if (!entries || entries.length === 0) return { data, created: 0 };

  const transactions = [...data.transactions];
  let created = 0;
  let changed = false;

  const nextEntries = entries.map(entry => {
    if (entry.status !== "active" || entry.mode !== "automatic") return entry;

    let current = entry;

    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const dates = dueOccurrences(current, todayText);

      if (dates.length === 0) break;

      for (const dueDate of dates) {
        if (!isOccurrenceHandled(entry.id, dueDate, transactions, data.deletedTransactionIds)) {
          transactions.push(buildOccurrenceTransaction(entry, dueDate, now));
          created += 1;
        }
      }

      current = {
        ...current,
        ...afterGenerating(current, dates[dates.length - 1]),
        updatedAt: now
      };
      changed = true;
    }

    return current;
  });

  if (!changed) return { data, created: 0 };

  return { data: { ...data, transactions, recurringEntries: nextEntries }, created };
}

/** One manual entry waiting for the person to confirm or skip its oldest due date. */
export interface DueForConfirmation {
  entry: RecurringEntry;
  dueDate: string;
  /** How many later dates are also due after this one. */
  moreDue: number;
}

/** Active "ask me to confirm" entries that are due, oldest first. */
export function dueForConfirmation(
  entries: RecurringEntry[] | undefined,
  todayText: string
): DueForConfirmation[] {
  return (entries ?? [])
    .filter(entry => entry.status === "active" && entry.mode === "manual" && entry.nextDueDate !== "")
    .map(entry => {
      const dates = dueOccurrences(entry, todayText);

      return { entry, dueDate: dates[0], moreDue: Math.max(0, dates.length - 1) };
    })
    .filter(item => item.dueDate !== undefined)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.entry.name.localeCompare(b.entry.name));
}

/** The entry only if it is active and `dueDate` is really its next date (guards stale taps). */
function dueEntry(data: AppData, entryId: string, dueDate: string): RecurringEntry | undefined {
  const entry = data.recurringEntries?.find(item => item.id === entryId);

  return entry && entry.status === "active" && entry.nextDueDate === dueDate ? entry : undefined;
}

function replaceEntry(data: AppData, entry: RecurringEntry): RecurringEntry[] {
  return (data.recurringEntries ?? []).map(item => (item.id === entry.id ? entry : item));
}

/**
 * Confirms one occurrence: creates its transaction (once) and moves the entry
 * on. Returns the data unchanged when the date is no longer the entry's next one.
 */
export function confirmOccurrence(
  data: AppData,
  entryId: string,
  dueDate: string,
  now: number
): AppData {
  const entry = dueEntry(data, entryId, dueDate);

  if (!entry) return data;

  const transactions = isOccurrenceHandled(entry.id, dueDate, data.transactions, data.deletedTransactionIds)
    ? data.transactions
    : [...data.transactions, buildOccurrenceTransaction(entry, dueDate, now)];

  return {
    ...data,
    transactions,
    recurringEntries: replaceEntry(data, {
      ...entry,
      ...afterGenerating(entry, dueDate),
      updatedAt: now
    })
  };
}

/** Skips one occurrence: no transaction is created and the entry moves on. */
export function skipOccurrence(
  data: AppData,
  entryId: string,
  dueDate: string,
  now: number
): AppData {
  const entry = dueEntry(data, entryId, dueDate);

  if (!entry) return data;

  return {
    ...data,
    recurringEntries: replaceEntry(data, {
      ...entry,
      ...afterGenerating(entry, dueDate),
      updatedAt: now
    })
  };
}
