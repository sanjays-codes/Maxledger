/**
 * Reminders for event dates and budget deadlines. Pure: it knows nothing about
 * the phone, so it can be tested on its own. It only reads records; it never
 * changes them.
 *
 *  - Event: 9 AM on the day of an event that has not happened yet.
 *  - Budget: 9 AM two days before the month ends, for a budget whose month has
 *    not ended, with how much of the limit is used so far.
 */
import type { Budget, CashDistribution, Transaction } from "../types";
import { formatDate, money } from "./format";
import { fromPaise, sumMoney, toPaise } from "./money";
import { addDays } from "./recurrence";
import { REMINDER_HOUR, reminderId, type PlannedReminder } from "./reminderPlan";
import { isValidIsoDate } from "./validation";

export interface PlannerReminderSource {
  cashDistributions?: readonly CashDistribution[];
  budgets?: readonly Budget[];
  transactions?: readonly Transaction[];
}

/** Days before the end of the budget month that the reminder is sent. */
export const BUDGET_REMINDER_DAYS_BEFORE = 2;

const pad = (value: number) => String(value).padStart(2, "0");
const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function atHour(day: string, hour: number): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date, hour, 0, 0, 0);
}

function lastDayOf(month: string): string {
  const [year, number] = month.split("-").map(Number);

  return `${month}-${pad(new Date(year, number, 0).getDate())}`;
}

export function buildPlannerReminderPlan(
  source: PlannerReminderSource,
  now: Date = new Date(),
  hour: number = REMINDER_HOUR
): PlannedReminder[] {
  const today = dateKey(now);
  const plan: PlannedReminder[] = [];

  for (const event of source.cashDistributions ?? []) {
    if (!isValidIsoDate(event.eventAttendedDate) || event.eventAttendedDate < today)
      continue;

    const at = atHour(event.eventAttendedDate, hour);

    if (at.getTime() <= now.getTime()) continue;

    plan.push({
      id: reminderId(`event:${event.id}`, "due"),
      kind: "due",
      at,
      title: "Event today",
      body: `${event.eventName || "Event"}${event.location ? ` · ${event.location}` : ""}${event.inTime ? ` · ${event.inTime}` : ""}`
    });
  }

  for (const budget of source.budgets ?? []) {
    if (!/^\d{4}-\d{2}$/.test(budget.month) || !(budget.amount > 0)) continue;

    const last = lastDayOf(budget.month);

    if (last < today) continue;

    const at = atHour(addDays(last, -BUDGET_REMINDER_DAYS_BEFORE), hour);

    if (at.getTime() <= now.getTime()) continue;

    const limit = toPaise(budget.amount);
    const spent = toPaise(
      sumMoney(
        (source.transactions ?? [])
          .filter(
            item =>
              item.type === "expense" &&
              item.category === budget.category &&
              item.date.startsWith(budget.month)
          )
          .map(item => item.amount)
      )
    );

    plan.push({
      id: reminderId(`budget:${budget.id}`, "due"),
      kind: "due",
      at,
      title: "Budget ends soon",
      body: `${budget.category}: spent ${money(fromPaise(spent))} of ${money(fromPaise(limit))} (${Math.round((spent / limit) * 100)}%). Ends ${formatDate(last)}.`
    });
  }

  return plan.sort((a, b) => a.at.getTime() - b.at.getTime());
}
