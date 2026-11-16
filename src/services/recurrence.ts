/**
 * Recurrence engine. Pure date maths on YYYY-MM-DD strings, no time zones and
 * no phone or storage code, so it behaves the same everywhere.
 *
 * Every occurrence is worked out from the START date (start + n steps), never
 * from the previous occurrence. That keeps month-end entries correct: a
 * monthly entry that starts on 31 Jan falls on 28 Feb, then 31 Mar, 30 Apr,
 * and does not drift to the 28th for good.
 */
import type { RecurringEntry } from "../types";
import { stepOf } from "./recurringModel";

type Shape = Pick<
  RecurringEntry,
  "frequency" | "interval" | "intervalUnit" | "startDate" | "endDate"
>;

/** Most occurrences returned at once when catching up after a long absence. */
export const MAX_CATCH_UP = 366;

const pad = (value: number) => String(value).padStart(2, "0");

function parts(date: string): [number, number, number] {
  const [year, month, day] = date.split("-").map(Number);

  return [year, month, day];
}

const toText = (date: Date) =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Adds whole days to a date. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = parts(date);

  return toText(new Date(Date.UTC(year, month - 1, day + days)));
}

/**
 * Adds whole months, keeping the wanted day of the month where it exists and
 * using the last day of the month where it does not (31 Jan + 1 month = 28 Feb).
 */
export function addMonths(date: string, months: number, anchorDay?: number): string {
  const [year, month, day] = parts(date);
  const wanted = anchorDay ?? day;
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;

  return `${String(targetYear).padStart(4, "0")}-${pad(targetMonth)}-${pad(
    Math.min(wanted, daysInMonth(targetYear, targetMonth))
  )}`;
}

const dayNumber = (date: string) => {
  const [year, month, day] = parts(date);

  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
};

/** The date of occurrence number `index` (0 is the start date). */
export function occurrenceDate(entry: Shape, index: number): string {
  const step = stepOf(entry);
  const every = Math.max(1, Math.floor(step.every));

  switch (step.unit) {
    case "days":
      return addDays(entry.startDate, index * every);
    case "weeks":
      return addDays(entry.startDate, index * every * 7);
    case "months":
      return addMonths(entry.startDate, index * every);
    default:
      return addMonths(entry.startDate, index * every * 12);
  }
}

/** The number of the first occurrence on or after `date`. */
function indexOnOrAfter(entry: Shape, date: string): number {
  if (date <= entry.startDate) return 0;

  const step = stepOf(entry);
  const every = Math.max(1, Math.floor(step.every));
  let estimate: number;

  if (step.unit === "days" || step.unit === "weeks") {
    const span = every * (step.unit === "weeks" ? 7 : 1);

    estimate = Math.floor((dayNumber(date) - dayNumber(entry.startDate)) / span);
  } else {
    const [y1, m1] = parts(entry.startDate);
    const [y2, m2] = parts(date);
    const span = every * (step.unit === "years" ? 12 : 1);

    estimate = Math.floor(((y2 - y1) * 12 + (m2 - m1)) / span);
  }

  // The estimate is never too high, so start one lower and walk forward.
  let index = Math.max(0, estimate - 1);

  while (occurrenceDate(entry, index) < date) index += 1;

  return index;
}

/**
 * The first occurrence on or after `date`, or null when it would fall after
 * the end date.
 */
export function nextOccurrenceOnOrAfter(entry: Shape, date: string): string | null {
  const found = occurrenceDate(entry, indexOnOrAfter(entry, date));

  return entry.endDate && found > entry.endDate ? null : found;
}

/** The first occurrence strictly after `date`, or null when there is none. */
export const nextOccurrenceAfter = (entry: Shape, date: string): string | null =>
  nextOccurrenceOnOrAfter(entry, addDays(date, 1));

/**
 * Every occurrence that is due: from the entry's next due date up to and
 * including `upTo`, never past the end date. Only active entries are due.
 * At most MAX_CATCH_UP dates are returned, oldest first.
 */
export function dueOccurrences(
  entry: Shape & Pick<RecurringEntry, "status" | "nextDueDate">,
  upTo: string,
  limit: number = MAX_CATCH_UP
): string[] {
  if (entry.status !== "active" || entry.nextDueDate === "") return [];

  const dates: string[] = [];
  let index = indexOnOrAfter(entry, entry.nextDueDate);

  while (dates.length < limit) {
    const date = occurrenceDate(entry, index);

    if (date > upTo || (entry.endDate && date > entry.endDate)) break;

    dates.push(date);
    index += 1;
  }

  return dates;
}

export interface ScheduleUpdate {
  nextDueDate: string;
  status: RecurringEntry["status"];
  lastGeneratedDate?: string;
}

/**
 * What to store after the occurrence on `dueDate` was created or confirmed:
 * the next due date, or "completed" when nothing is left before the end date.
 */
export function afterGenerating(
  entry: Shape & Pick<RecurringEntry, "status" | "lastGeneratedDate">,
  dueDate: string
): ScheduleUpdate {
  const next = nextOccurrenceAfter(entry, dueDate);
  const lastGeneratedDate =
    entry.lastGeneratedDate && entry.lastGeneratedDate > dueDate
      ? entry.lastGeneratedDate
      : dueDate;

  return next === null
    ? { nextDueDate: "", status: "completed", lastGeneratedDate }
    : { nextDueDate: next, status: entry.status, lastGeneratedDate };
}

/**
 * Resuming a paused entry. Dates missed while paused are skipped: the next
 * due date is the first occurrence from today on, and never one that was
 * already created.
 */
export function resumeSchedule(
  entry: Shape & Pick<RecurringEntry, "lastGeneratedDate">,
  today: string
): ScheduleUpdate {
  const from =
    entry.lastGeneratedDate && addDays(entry.lastGeneratedDate, 1) > today
      ? addDays(entry.lastGeneratedDate, 1)
      : today;

  const next = nextOccurrenceOnOrAfter(entry, from);

  return next === null
    ? { nextDueDate: "", status: "completed" }
    : { nextDueDate: next, status: "active" };
}

/** The first due date of a brand new entry: its start date, or null if it is already past the end date. */
export const firstDueDate = (entry: Shape): string | null =>
  entry.endDate && entry.startDate > entry.endDate ? null : entry.startDate;

/**
 * What one entry is worth in an average month, rounded to paise. Used only for
 * the "expected per month" figures: 3000 every quarter is 1000 a month, and a
 * weekly or daily entry uses the average month length (30.4375 days).
 */
export function monthlyEquivalent(entry: Shape & Pick<RecurringEntry, "amount">): number {
  const step = stepOf(entry);
  const every = Math.max(1, Math.floor(step.every));
  const AVERAGE_MONTH_DAYS = 30.4375;

  const perMonth =
    step.unit === "days"
      ? AVERAGE_MONTH_DAYS / every
      : step.unit === "weeks"
        ? AVERAGE_MONTH_DAYS / 7 / every
        : step.unit === "months"
          ? 1 / every
          : 1 / (12 * every);

  return Math.round(entry.amount * perMonth * 100) / 100;
}
