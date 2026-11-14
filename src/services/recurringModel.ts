/**
 * Recurring entry model helpers (no UI, no date maths yet).
 *
 * A recurring entry is a template, kept in `AppData.recurringEntries`. It never
 * counts as income or expense. A real transaction is created from it with a
 * fixed id, so the same occurrence can never be created twice.
 */
import type {
  RecurrenceFrequency,
  RecurrenceUnit,
  RecurringEntry,
  RecurringMode,
  RecurringStatus,
  Transaction
} from "../types";
import { isValidIsoDate, MAX_AMOUNT } from "./validation";

export const RECURRENCE_FREQUENCIES: readonly RecurrenceFrequency[] = [
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
  "custom"
];

export const RECURRENCE_UNITS: readonly RecurrenceUnit[] = ["days", "weeks", "months", "years"];
export const RECURRING_STATUSES: readonly RecurringStatus[] = ["active", "paused", "completed"];
export const RECURRING_MODES: readonly RecurringMode[] = ["automatic", "manual"];

/** Fixed steps for the named frequencies, in a single unit. */
export const FREQUENCY_STEP: Record<
  Exclude<RecurrenceFrequency, "custom">,
  { every: number; unit: RecurrenceUnit }
> = {
  daily: { every: 1, unit: "days" },
  weekly: { every: 1, unit: "weeks" },
  monthly: { every: 1, unit: "months" },
  quarterly: { every: 3, unit: "months" },
  half_yearly: { every: 6, unit: "months" },
  yearly: { every: 1, unit: "years" }
};

/** Largest custom interval accepted. */
export const MAX_INTERVAL = 365;

/** The step of an entry: how many of which unit between occurrences. */
export function stepOf(entry: Pick<RecurringEntry, "frequency" | "interval" | "intervalUnit">): {
  every: number;
  unit: RecurrenceUnit;
} {
  if (entry.frequency === "custom") {
    return { every: entry.interval ?? 1, unit: entry.intervalUnit ?? "days" };
  }

  return FREQUENCY_STEP[entry.frequency];
}

/**
 * The id of the transaction created for one occurrence. It depends only on the
 * entry and the due date, so two devices (or a restore) creating the same
 * occurrence produce the same id and sync merges them into one.
 */
export const occurrenceTransactionId = (entryId: string, dueDate: string): string =>
  `rec_${entryId}_${dueDate}`;

/**
 * True when this occurrence must NOT be created: a transaction with its id
 * exists, or that id was deleted on purpose (a deleted one is never recreated).
 */
export function isOccurrenceHandled(
  entryId: string,
  dueDate: string,
  transactions: readonly Pick<Transaction, "id" | "recurringId" | "recurringDueDate">[],
  deletedIds: readonly string[] | undefined
): boolean {
  const id = occurrenceTransactionId(entryId, dueDate);

  if (deletedIds?.includes(id)) return true;

  return transactions.some(
    item => item.id === id || (item.recurringId === entryId && item.recurringDueDate === dueDate)
  );
}

const isObj = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/**
 * Reads one stored entry. Returns null when it cannot be trusted (missing id,
 * bad amount, bad dates, unknown frequency), so a damaged entry is skipped and
 * never creates wrong transactions. Missing optional fields get safe defaults.
 */
export function normalizeRecurringEntry(raw: unknown): RecurringEntry | null {
  if (!isObj(raw)) return null;

  const id = text(raw.id);
  const name = text(raw.name);
  const category = text(raw.category);
  const startDate = text(raw.startDate);

  if (!id || !name || !category || !startDate || !isValidIsoDate(startDate)) return null;

  if (raw.type !== "income" && raw.type !== "expense") return null;

  const amount = raw.amount;

  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    return null;
  }

  const frequency = raw.frequency;

  if (!RECURRENCE_FREQUENCIES.includes(frequency as RecurrenceFrequency)) return null;

  let interval: number | undefined;
  let intervalUnit: RecurrenceUnit | undefined;

  if (frequency === "custom") {
    interval = raw.interval as number;
    intervalUnit = raw.intervalUnit as RecurrenceUnit;

    if (
      typeof interval !== "number" ||
      !Number.isInteger(interval) ||
      interval < 1 ||
      interval > MAX_INTERVAL ||
      !RECURRENCE_UNITS.includes(intervalUnit)
    ) {
      return null;
    }
  }

  const endDate = text(raw.endDate);

  if (endDate && (!isValidIsoDate(endDate) || endDate < startDate)) return null;

  const status = RECURRING_STATUSES.includes(raw.status as RecurringStatus)
    ? (raw.status as RecurringStatus)
    : "active";

  const mode = RECURRING_MODES.includes(raw.mode as RecurringMode)
    ? (raw.mode as RecurringMode)
    : "manual"; // Unknown mode never creates money on its own.

  const lastGeneratedDate = text(raw.lastGeneratedDate);
  const storedNext = text(raw.nextDueDate);

  if (lastGeneratedDate && !isValidIsoDate(lastGeneratedDate)) return null;

  // A missing next date falls back to the start date; the engine moves it on.
  const nextDueDate =
    status === "completed" ? storedNext ?? "" : storedNext ?? startDate;

  if (nextDueDate !== "" && !isValidIsoDate(nextDueDate)) return null;

  const now = Date.now();

  return {
    id,
    name,
    type: raw.type,
    amount,
    category,
    accountId: text(raw.accountId),
    notes: text(raw.notes),
    frequency: frequency as RecurrenceFrequency,
    interval,
    intervalUnit,
    startDate,
    endDate,
    mode,
    status,
    nextDueDate,
    lastGeneratedDate,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : now
  };
}
