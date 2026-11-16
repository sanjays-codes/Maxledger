/**
 * Works out which phone reminders recurring entries need. Pure: it knows
 * nothing about the phone, so it can be tested on its own.
 *
 * For each active entry (its next three occurrences):
 *  - "due":      at the reminder hour on the due date.
 * For the next occurrence only:
 *  - "upcoming": 1 or 3 days before (a preference; 0 means off).
 *  - "overdue":  the morning after, in case it was not added yet.
 * And one "digest" for entries that are already past due.
 *
 * Automatic entries are added when the app is opened (a phone cannot run the
 * app in the background reliably), so their wording says so.
 */
import type { RecurringEntry } from "../types";
import { formatDate, money } from "./format";
import { addDays, nextOccurrenceAfter } from "./recurrence";
import { REMINDER_HOUR, reminderId, type PlannedReminder } from "./reminderPlan";
import { isValidIsoDate } from "./validation";

export type DaysBefore = 0 | 1 | 3;

/** Fixed id so the digest is replaced, not repeated. Payment reminders use 1. */
export const RECURRING_DIGEST_ID = 2;

const OCCURRENCES_PLANNED = 3;

const pad = (value: number) => String(value).padStart(2, "0");

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The reminder hour on a YYYY-MM-DD day, in the phone's own time zone. */
function atHour(day: string, hour: number, plusDays = 0): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date + plusDays, hour, 0, 0, 0);
}

function names(items: RecurringEntry[]): string {
  const shown = items.slice(0, 2).map(item => item.name);
  const extra = items.length - shown.length;

  return extra > 0 ? `${shown.join(", ")} and ${extra} more` : shown.join(" and ");
}

export interface RecurringPlanOptions {
  now?: Date;
  hour?: number;
  daysBefore?: DaysBefore;
}

export function buildRecurringReminderPlan(
  entries: RecurringEntry[],
  options: RecurringPlanOptions = {}
): PlannedReminder[] {
  const now = options.now ?? new Date();
  const hour = options.hour ?? REMINDER_HOUR;
  const daysBefore = options.daysBefore ?? 1;
  const today = dateKey(now);

  const active = entries.filter(
    entry => entry.status === "active" && entry.nextDueDate !== "" && isValidIsoDate(entry.nextDueDate)
  );

  const plan: PlannedReminder[] = [];

  for (const entry of active) {
    const amount = `${entry.type === "income" ? "+" : "-"}${money(entry.amount)}`;
    const dates = [entry.nextDueDate];

    while (dates.length < OCCURRENCES_PLANNED) {
      const next = nextOccurrenceAfter(entry, dates[dates.length - 1]);

      if (next === null) break;

      dates.push(next);
    }

    dates.forEach((date, index) => {
      if (date < today) return; // Past due: covered by the digest.

      const dueAt = atHour(date, hour);

      if (dueAt.getTime() > now.getTime()) {
        plan.push({
          id: reminderId(`${entry.id}@${date}`, "due"),
          kind: "due",
          at: dueAt,
          title: entry.type === "income" ? "Recurring income due" : "Recurring payment due",
          body:
            entry.mode === "automatic"
              ? `${entry.name} · ${amount} is due today. It is added when you open MaxLedger.`
              : `${entry.name} · ${amount} is due today. Open MaxLedger to add it.`
        });
      }

      if (index !== 0) return;

      if (daysBefore > 0) {
        const upcomingAt = atHour(addDays(date, -daysBefore), hour);

        if (upcomingAt.getTime() > now.getTime()) {
          plan.push({
            id: reminderId(`${entry.id}@${date}@up`, "due"),
            kind: "due",
            at: upcomingAt,
            title: "Coming up",
            body: `${entry.name} · ${amount} is due ${
              daysBefore === 1 ? "tomorrow" : `in ${daysBefore} days`
            } (${formatDate(date)}).`
          });
        }
      }

      plan.push({
        id: reminderId(`${entry.id}@${date}@late`, "overdue"),
        kind: "overdue",
        at: atHour(date, hour, 1),
        title: "Recurring entry waiting",
        body: `${entry.name} · ${amount} was due on ${formatDate(date)}. Open MaxLedger to add it.`
      });
    });
  }

  const late = active
    .filter(entry => entry.nextDueDate < today)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  if (late.length > 0) {
    const nextMorning =
      atHour(today, hour).getTime() > now.getTime() ? atHour(today, hour) : atHour(today, hour, 1);

    plan.push({
      id: RECURRING_DIGEST_ID,
      kind: "digest",
      at: nextMorning,
      title: late.length === 1 ? "1 recurring entry is waiting" : `${late.length} recurring entries are waiting`,
      body: `${names(late)}. Open MaxLedger to review.`
    });
  }

  return plan.sort((a, b) => a.at.getTime() - b.at.getTime());
}
