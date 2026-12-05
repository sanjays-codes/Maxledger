/**
 * Financial calendar. Pure functions: no storage, no screens, no clock.
 *
 * Every entry is read from a record that already exists. Nothing here
 * creates or changes data, and amounts stay whole paise.
 *
 * - Recorded entries (transactions, team payments) show what happened.
 * - Pending payments are "pending" once their date has come, and "expected"
 *   before that. They are never counted as received money.
 * - Recurring occurrences with no transaction yet are shown as scheduled.
 *   Occurrences that already have a transaction appear once, as that
 *   transaction.
 */
import type { AppData } from "../types";
import { eventAllocated, eventPending } from "./distributionMath";
import { fromPaise, sumMoney, toPaise } from "./money";
import { money as formatRupees } from "./format";
import { pendingStatusKey, remainingAmount } from "./pendingMath";
import { addDays, addMonths, dueOccurrences } from "./recurrence";
import { isOccurrenceHandled } from "./recurringModel";

export type CalendarInput = Pick<
  AppData,
  | "transactions"
  | "pendingPayments"
  | "recurringEntries"
  | "cashDistributions"
  | "budgets"
  | "deletedTransactionIds"
>;

export type CalendarKind =
  | "income"
  | "expense"
  | "pending"
  | "expected"
  | "recurring_income"
  | "recurring_expense"
  | "budget"
  | "event"
  | "team_payment";

export type CalendarColour = "green" | "red" | "amber" | "blue" | "purple" | "grey";

export interface CalendarEntry {
  id: string;
  date: string;
  kind: CalendarKind;
  /** Which way the money moves. Events and budgets move none. */
  flow: "income" | "expense" | "none";
  label: string;
  /** Null when the entry has no single amount (an event). */
  amountPaise: number | null;
  category: string;
  /** True when a real record exists. False for pending, expected and scheduled. */
  recorded: boolean;
  /** Date is before today and the money has not moved. */
  overdue: boolean;
  /** Short second line: what it is and what is left. */
  detail: string;
  ref: {
    type: "transaction" | "pending" | "recurring" | "budget" | "event" | "team_payment";
    id: string;
    /** The event for a team payment. */
    parentId?: string;
    /** The real due date of a recurring occurrence. */
    dueDate?: string;
  };
}

export const KIND_COLOUR: Record<CalendarKind, CalendarColour> = {
  income: "green",
  recurring_income: "green",
  expense: "red",
  recurring_expense: "red",
  pending: "amber",
  expected: "blue",
  event: "purple",
  team_payment: "purple",
  budget: "grey"
};

export const KIND_LABEL: Record<CalendarKind, string> = {
  income: "Received income",
  expense: "Expense",
  pending: "Pending payment",
  expected: "Expected receipt",
  recurring_income: "Recurring income",
  recurring_expense: "Recurring payment",
  budget: "Budget deadline",
  event: "Event",
  team_payment: "Team payment"
};

const KIND_ORDER: CalendarKind[] = [
  "pending",
  "expected",
  "income",
  "expense",
  "recurring_income",
  "recurring_expense",
  "event",
  "team_payment",
  "budget"
];

const FAR_PAST = "1900-01-01";
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const fmt = (paise: number): string => formatRupees(fromPaise(paise));

const isRealDate = (value: string | undefined): value is string =>
  typeof value === "string" && ISO.test(value) && addDays(value, 0) === value;

const FREQUENCY: Record<string, string> = {
  daily: "every day",
  weekly: "every week",
  monthly: "every month",
  quarterly: "every 3 months",
  yearly: "every year",
  custom: "on a custom schedule"
};

/* ----------------------------------------------------------------- dates */

/** Weekday of an ISO date: 0 = Sunday. */
export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);

  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function monthEnd(month: string): string {
  return addDays(addMonths(`${month}-01`, 1), -1);
}

export function shiftMonth(month: string, by: number): string {
  return addMonths(`${month}-01`, by).slice(0, 7);
}

/** The dates a month page shows, in whole weeks. */
export function monthGrid(month: string, weekStart = 0): string[] {
  const first = `${month}-01`;
  const lead = (weekday(first) - weekStart + 7) % 7;
  const days = Number(monthEnd(month).slice(8));
  const total = Math.ceil((lead + days) / 7) * 7;
  const start = addDays(first, -lead);

  return Array.from({ length: total }, (_, index) => addDays(start, index));
}

export function weekDates(date: string, weekStart = 0): string[] {
  const start = addDays(date, -((weekday(date) - weekStart + 7) % 7));

  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

/* --------------------------------------------------------------- sources */

function transactionEntries(input: CalendarInput, from: string, to: string): CalendarEntry[] {
  const out: CalendarEntry[] = [];

  for (const item of input.transactions ?? []) {
    if (!isRealDate(item.date) || item.date < from || item.date > to) continue;

    const income = item.type === "income";

    out.push({
      id: `tx_${item.id}`,
      date: item.date,
      kind: income ? "income" : "expense",
      flow: income ? "income" : "expense",
      label: item.title,
      amountPaise: toPaise(item.amount),
      category: item.category,
      recorded: true,
      overdue: false,
      detail: item.recurringId
        ? "Created from a recurring entry"
        : item.paymentId
          ? "Received against a pending payment"
          : item.category,
      ref: { type: "transaction", id: item.id }
    });
  }

  return out;
}

function pendingEntries(
  input: CalendarInput,
  from: string,
  to: string,
  today: string
): CalendarEntry[] {
  const out: CalendarEntry[] = [];

  for (const payment of input.pendingPayments ?? []) {
    const status = pendingStatusKey(payment, today);

    if (status === "paid" || status === "cancelled") continue;
    if (!isRealDate(payment.expectedDate)) continue;
    if (payment.expectedDate < from || payment.expectedDate > to) continue;

    const remaining = toPaise(remainingAmount(payment));

    if (remaining <= 0) continue;

    const due = payment.expectedDate <= today;
    const total = toPaise(payment.expectedAmount);

    out.push({
      id: `pending_${payment.id}`,
      date: payment.expectedDate,
      kind: due ? "pending" : "expected",
      flow: "income",
      label: payment.customerName || "Customer payment",
      amountPaise: remaining,
      category: payment.category || "Pending payment",
      recorded: false,
      overdue: payment.expectedDate < today,
      detail:
        remaining === total
          ? due
            ? "Payment due"
            : "Expected receipt"
          : `${fmt(remaining)} still due of ${fmt(total)}`,
      ref: { type: "pending", id: payment.id }
    });
  }

  return out;
}

function recurringEntries(
  input: CalendarInput,
  from: string,
  to: string,
  today: string
): CalendarEntry[] {
  const out: CalendarEntry[] = [];

  for (const entry of input.recurringEntries ?? []) {
    if (entry.status !== "active" || entry.nextDueDate === "") continue;

    const amount = toPaise(entry.amount);

    if (amount <= 0) continue;

    const income = entry.type === "income";

    for (const dueDate of dueOccurrences(entry, to, 2000)) {
      if (dueDate < from) continue;
      if (isOccurrenceHandled(entry.id, dueDate, input.transactions, input.deletedTransactionIds)) {
        continue;
      }

      out.push({
        id: `recurring_${entry.id}_${dueDate}`,
        date: dueDate,
        kind: income ? "recurring_income" : "recurring_expense",
        flow: income ? "income" : "expense",
        label: entry.name,
        amountPaise: amount,
        category: entry.category,
        recorded: false,
        overdue: dueDate < today,
        detail: `Recurring, ${FREQUENCY[entry.frequency] ?? entry.frequency}. Not recorded yet`,
        ref: { type: "recurring", id: entry.id, dueDate }
      });
    }
  }

  return out;
}

function budgetEntries(input: CalendarInput, from: string, to: string): CalendarEntry[] {
  const out: CalendarEntry[] = [];

  for (const budget of input.budgets ?? []) {
    if (!/^\d{4}-\d{2}$/.test(budget.month)) continue;

    const last = monthEnd(budget.month);

    if (last < from || last > to) continue;

    const limit = toPaise(budget.amount);
    const spent = toPaise(
      sumMoney(
        (input.transactions ?? [])
          .filter(
            item =>
              item.type === "expense" &&
              item.category === budget.category &&
              item.date.startsWith(budget.month)
          )
          .map(item => item.amount)
      )
    );

    out.push({
      id: `budget_${budget.id}`,
      date: last,
      kind: "budget",
      flow: "none",
      label: `${budget.category} budget ends`,
      amountPaise: limit,
      category: budget.category,
      recorded: false,
      overdue: false,
      detail: `Spent ${fmt(spent)} of ${fmt(limit)}${limit > 0 ? ` (${Math.round((spent / limit) * 100)}%)` : ""}`,
      ref: { type: "budget", id: budget.id }
    });
  }

  return out;
}

function eventEntries(input: CalendarInput, from: string, to: string): CalendarEntry[] {
  const out: CalendarEntry[] = [];

  for (const event of input.cashDistributions ?? []) {
    if (isRealDate(event.eventAttendedDate) && event.eventAttendedDate >= from && event.eventAttendedDate <= to) {
      const unpaid = toPaise(eventPending(event));

      out.push({
        id: `event_${event.id}`,
        date: event.eventAttendedDate,
        kind: "event",
        flow: "none",
        label: event.eventName,
        amountPaise: toPaise(eventAllocated(event)),
        category: event.category ?? "",
        recorded: true,
        overdue: false,
        detail:
          unpaid > 0
            ? `${event.members.length} team members. ${fmt(unpaid)} still to pay`
            : `${event.members.length} team members. All paid`,
        ref: { type: "event", id: event.id }
      });
    }

    for (const member of event.members) {
      for (const payment of member.payments) {
        if (!isRealDate(payment.paidDate) || payment.paidDate < from || payment.paidDate > to) continue;

        out.push({
          id: `team_${event.id}_${payment.id}`,
          date: payment.paidDate,
          kind: "team_payment",
          flow: "expense",
          label: `${member.memberName} paid`,
          amountPaise: toPaise(payment.amount),
          category: event.category ?? "",
          recorded: true,
          overdue: false,
          detail: `Team payment for ${event.eventName}. Kept in Cash distribution`,
          ref: { type: "team_payment", id: payment.id, parentId: event.id }
        });
      }
    }
  }

  return out;
}

/* ---------------------------------------------------------------- public */

const rank = (entry: CalendarEntry): number => KIND_ORDER.indexOf(entry.kind);

function sortEntries(entries: CalendarEntry[]): CalendarEntry[] {
  return entries.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(b.overdue) - Number(a.overdue) ||
      rank(a) - rank(b) ||
      a.label.localeCompare(b.label)
  );
}

/** Every entry from `from` to `to`, both included, oldest first. */
export function buildCalendarEntries(
  input: CalendarInput,
  range: { from: string; to: string; today: string }
): CalendarEntry[] {
  const { from, to, today } = range;

  return sortEntries([
    ...transactionEntries(input, from, to),
    ...pendingEntries(input, from, to, today),
    ...recurringEntries(input, from, to, today),
    ...budgetEntries(input, from, to),
    ...eventEntries(input, from, to)
  ]);
}

/** Money that should have moved before today and has not. */
export function overdueEntries(input: CalendarInput, today: string): CalendarEntry[] {
  const yesterday = addDays(today, -1);

  return sortEntries([
    ...pendingEntries(input, FAR_PAST, yesterday, today),
    ...recurringEntries(input, FAR_PAST, yesterday, today)
  ]);
}

/** From today on: everything still to happen, plus events and recorded items dated ahead. */
export function upcomingEntries(input: CalendarInput, today: string, days = 30): CalendarEntry[] {
  return buildCalendarEntries(input, { from: today, to: addDays(today, days - 1), today });
}

export interface CalendarFilters {
  flow: "all" | "income" | "expense";
  /** Empty means every category. */
  category: string;
  eventsOnly: boolean;
  overdueOnly: boolean;
}

export const NO_FILTERS: CalendarFilters = {
  flow: "all",
  category: "",
  eventsOnly: false,
  overdueOnly: false
};

export const filtersActive = (filters: CalendarFilters): boolean =>
  filters.flow !== "all" || filters.category !== "" || filters.eventsOnly || filters.overdueOnly;

export function filterEntries(entries: CalendarEntry[], filters: CalendarFilters): CalendarEntry[] {
  return entries.filter(entry => {
    if (filters.flow !== "all" && entry.flow !== filters.flow) return false;
    if (filters.category !== "" && entry.category !== filters.category) return false;
    if (filters.eventsOnly && entry.kind !== "event" && entry.kind !== "team_payment") return false;
    if (filters.overdueOnly && !entry.overdue) return false;

    return true;
  });
}

export function groupByDate(entries: CalendarEntry[]): Map<string, CalendarEntry[]> {
  const map = new Map<string, CalendarEntry[]>();

  for (const entry of entries) {
    const list = map.get(entry.date);

    if (list) list.push(entry);
    else map.set(entry.date, [entry]);
  }

  return map;
}

/** The distinct colours to dot a day with, in a steady order. */
export function dayColours(entries: readonly CalendarEntry[]): CalendarColour[] {
  const seen = new Set<CalendarColour>();

  for (const kind of KIND_ORDER) {
    if (entries.some(entry => entry.kind === kind)) seen.add(KIND_COLOUR[kind]);
  }

  return [...seen];
}

export function categoriesOf(entries: readonly CalendarEntry[]): string[] {
  return [...new Set(entries.map(entry => entry.category).filter(name => name !== ""))].sort((a, b) =>
    a.localeCompare(b)
  );
}
