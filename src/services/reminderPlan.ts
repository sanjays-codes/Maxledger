/**
 * Works out which payment reminders should be scheduled. Pure: it knows
 * nothing about the phone, so it can be tested on its own.
 *
 * Three kinds of reminder, all at the same morning hour:
 *  - "due":     on the due date, one per open payment.
 *  - "overdue": the morning after the due date, one per open payment that is
 *               not late yet. Payments that are already late are covered by
 *               the digest instead, so nothing is announced twice.
 *  - "digest":  one reminder for everything that is already late, at the
 *               next reminder hour.
 *
 * A payment with money still to collect counts as open, partly paid or not.
 * A partly paid payment past its date is still late.
 */
import type { PendingPayment } from "../types";
import { formatDate, money } from "./format";
import { remainingAmount } from "./pendingMath";
import { sumMoney } from "./money";
import { isValidIsoDate } from "./validation";

export type ReminderKind = "due" | "overdue" | "digest";

export interface PlannedReminder {
  id: number;
  kind: ReminderKind;
  at: Date;
  title: string;
  body: string;
}

export const REMINDER_HOUR = 9;

/** Android keeps a limited number of scheduled alarms, so only the soonest are planned. */
export const MAX_REMINDERS = 50;

/** The digest always uses this id, so scheduling it again replaces it. */
export const DIGEST_ID = 1;

const pad = (value: number) => String(value).padStart(2, "0");

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The reminder hour on a YYYY-MM-DD day, in the phone's own time zone. */
function atReminderHour(day: string, hour: number, plusDays = 0): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date + plusDays, hour, 0, 0, 0);
}

/**
 * A stable whole number for a payment and reminder kind. The phone needs a
 * 32-bit integer id; the same payment always gets the same one.
 */
export function reminderId(paymentId: string, kind: ReminderKind): number {
  let hash = 0x811c9dc5;

  for (const character of `${paymentId}:${kind}`) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }

  // Positive, below 2^31, and never the digest id.
  const id = (hash >>> 0) % 0x7fffffff;

  return id === DIGEST_ID || id === 0 ? id + 2 : id;
}

function names(items: PendingPayment[]): string {
  const shown = items.slice(0, 2).map(item => item.customerName || "Someone");
  const extra = items.length - shown.length;

  return extra > 0 ? `${shown.join(", ")} and ${extra} more` : shown.join(" and ");
}

export function buildReminderPlan(
  payments: PendingPayment[],
  now: Date = new Date(),
  hour: number = REMINDER_HOUR
): PlannedReminder[] {
  const today = dateKey(now);

  // Open: still money to collect, not cancelled, with a real due date.
  const open = payments.filter(
    item =>
      item.status !== "cancelled" &&
      remainingAmount(item) > 0 &&
      isValidIsoDate(item.expectedDate)
  );

  const plan: PlannedReminder[] = [];

  for (const item of open) {
    const name = item.customerName || "A customer";
    const left = money(remainingAmount(item));

    if (item.expectedDate < today) continue; // Late already: see the digest.

    const dueAt = atReminderHour(item.expectedDate, hour);

    if (dueAt.getTime() > now.getTime()) {
      plan.push({
        id: reminderId(item.id, "due"),
        kind: "due",
        at: dueAt,
        title: "Payment due today",
        body: `${name} · ${left} is due today.`
      });
    }

    const lateAt = atReminderHour(item.expectedDate, hour, 1);

    plan.push({
      id: reminderId(item.id, "overdue"),
      kind: "overdue",
      at: lateAt,
      title: "Payment overdue",
      body: `${name} · ${left} was due on ${formatDate(item.expectedDate)} and is still unpaid.`
    });
  }

  const late = open
    .filter(item => item.expectedDate < today)
    .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));

  if (late.length > 0) {
    const nextMorning =
      atReminderHour(today, hour).getTime() > now.getTime()
        ? atReminderHour(today, hour)
        : atReminderHour(today, hour, 1);

    const total = money(sumMoney(late.map(remainingAmount)));

    plan.push({
      id: DIGEST_ID,
      kind: "digest",
      at: nextMorning,
      title: late.length === 1 ? "1 overdue payment" : `${late.length} overdue payments`,
      body: `${total} still to collect: ${names(late)}.`
    });
  }

  return plan.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}
