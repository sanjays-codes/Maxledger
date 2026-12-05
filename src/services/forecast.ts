/**
 * Cash-flow forecast. Pure functions: no storage, no screens, no clock.
 *
 *   Opening balance (actual, all recorded transactions - same as Home)
 *   + expected receipts (pending payments with an expected date)
 *   - scheduled payments (active recurring entries not yet created)
 *   = forecast closing balance
 *
 * Rules that keep it honest:
 * - Everything is whole paise inside this file; money.ts does the rounding.
 * - Expected receipts never change the actual balance. Only recorded
 *   transactions do.
 * - Paid and cancelled payments are excluded; only the REMAINING amount of a
 *   part-paid payment is expected.
 * - A recurring occurrence that already has a transaction (or was deleted on
 *   purpose) is skipped, so nothing is counted twice.
 * - Receipts with no date, or a date already past, are listed but NOT
 *   forecast: guessing when they arrive would be misleading.
 * - "Usual spending" is a separate, optional estimate, never mixed in.
 */
import type { AppData, Transaction } from "../types";
import { eventPending } from "./distributionMath";
import { money as formatRupees } from "./format";
import { fromPaise, toPaise } from "./money";
import { pendingStatusKey, remainingAmount } from "./pendingMath";
import { addDays, addMonths, dueOccurrences } from "./recurrence";
import { isOccurrenceHandled } from "./recurringModel";
import { calculateTotals } from "./totals";

export type ForecastInput = Pick<
  AppData,
  "transactions" | "pendingPayments" | "recurringEntries" | "cashDistributions" | "deletedTransactionIds"
>;

export type ForecastPeriod = "7d" | "30d" | "90d" | "6m" | "custom";

/** Furthest day ahead that is ever forecast (about two years). */
export const MAX_FORECAST_DAYS = 730;

/** History needed before "usual spending" may be estimated. */
export const MIN_HISTORY_DAYS = 30;
export const MIN_HISTORY_EXPENSES = 5;
const ESTIMATE_LOOKBACK_DAYS = 90;

/** One single payment at or above this share of the balance is flagged. */
const HIGH_PAYMENT_SHARE = 4; // balance / payment <= 4  => payment is 25% or more

const ISO = /^\d{4}-\d{2}-\d{2}$/;

const fmt = (paise: number): string => formatRupees(fromPaise(paise));

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);

  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function isRealDate(value: string | undefined): value is string {
  return typeof value === "string" && ISO.test(value) && addDays(value, 0) === value;
}

/* ---------------------------------------------------------------- window */

export interface ForecastWindow {
  from: string;
  to: string;
  /** Number of days from `from` to `to`, both included. */
  days: number;
  /** Plain-language note when the asked range had to be adjusted. */
  note?: string;
}

/** The dates a period covers, starting today. Null when a custom range is unusable. */
export function forecastWindow(
  period: ForecastPeriod,
  today: string,
  custom?: { from: string; to: string }
): ForecastWindow | null {
  const limit = addDays(today, MAX_FORECAST_DAYS);

  if (period !== "custom") {
    const to =
      period === "7d"
        ? addDays(today, 6)
        : period === "30d"
          ? addDays(today, 29)
          : period === "90d"
            ? addDays(today, 89)
            : addDays(addMonths(today, 6), -1);

    return { from: today, to, days: daysBetween(today, to) + 1 };
  }

  if (!custom || !isRealDate(custom.from) || !isRealDate(custom.to)) return null;

  const notes: string[] = [];
  let from = custom.from;
  let to = custom.to;

  if (from < today) {
    from = today;
    notes.push("The forecast starts today, so the start date was moved to today.");
  }

  if (to > limit) {
    to = limit;
    notes.push("Forecasts stop about two years ahead, so the end date was shortened.");
  }

  if (to < from) return null;

  return {
    from,
    to,
    days: daysBetween(from, to) + 1,
    ...(notes.length > 0 ? { note: notes.join(" ") } : {})
  };
}

/* ----------------------------------------------------------------- items */

export type ForecastItemKind = "receipt" | "recurring_income" | "recurring_expense";

export interface ForecastItem {
  id: string;
  /** The day it is counted on. A recurring occurrence already due is counted today. */
  date: string;
  kind: ForecastItemKind;
  direction: "in" | "out";
  label: string;
  /** Always positive. `direction` says whether it comes in or goes out. */
  amountPaise: number;
  /** The date it was really due, when that is earlier than `date`. */
  dueDate?: string;
}

export interface ReceivableGroup {
  count: number;
  totalPaise: number;
}

interface CollectedItems {
  items: ForecastItem[];
  overdueReceivables: ReceivableGroup;
  undatedReceivables: ReceivableGroup;
}

function collectItems(input: ForecastInput, today: string, last: string): CollectedItems {
  const items: ForecastItem[] = [];
  const overdue: ReceivableGroup = { count: 0, totalPaise: 0 };
  const undated: ReceivableGroup = { count: 0, totalPaise: 0 };

  for (const payment of input.pendingPayments ?? []) {
    const status = pendingStatusKey(payment, today);

    if (status === "paid" || status === "cancelled") continue;

    const remaining = toPaise(remainingAmount(payment));

    if (remaining <= 0) continue;

    if (!isRealDate(payment.expectedDate)) {
      undated.count += 1;
      undated.totalPaise += remaining;
    } else if (payment.expectedDate < today) {
      overdue.count += 1;
      overdue.totalPaise += remaining;
    } else if (payment.expectedDate <= last) {
      items.push({
        id: `receipt_${payment.id}`,
        date: payment.expectedDate,
        kind: "receipt",
        direction: "in",
        label: payment.customerName || "Customer receipt",
        amountPaise: remaining
      });
    }
  }

  for (const entry of input.recurringEntries ?? []) {
    if (entry.status !== "active" || entry.nextDueDate === "") continue;

    const amount = toPaise(entry.amount);

    if (amount <= 0) continue;

    for (const dueDate of dueOccurrences(entry, last, MAX_FORECAST_DAYS + 1)) {
      if (isOccurrenceHandled(entry.id, dueDate, input.transactions, input.deletedTransactionIds)) {
        continue;
      }

      const late = dueDate < today;

      items.push({
        id: `recurring_${entry.id}_${dueDate}`,
        date: late ? today : dueDate,
        kind: entry.type === "income" ? "recurring_income" : "recurring_expense",
        direction: entry.type === "income" ? "in" : "out",
        label: entry.name,
        amountPaise: amount,
        ...(late ? { dueDate } : {})
      });
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));

  return { items, overdueReceivables: overdue, undatedReceivables: undated };
}

/* -------------------------------------------------------------- estimate */

export interface EstimateInfo {
  available: boolean;
  /** Average spending per day that is not already a recurring entry. */
  dailyPaise: number;
  basisDays: number;
  basisCount: number;
  /** Why it is unavailable. Empty when it is available. */
  reason: string;
}

export function estimateUsualSpending(
  transactions: readonly Transaction[],
  today: string
): EstimateInfo {
  const dated = transactions.filter(item => isRealDate(item.date));
  const earliest = dated.reduce<string | null>(
    (found, item) => (found === null || item.date < found ? item.date : found),
    null
  );
  const historyDays = earliest === null ? 0 : daysBetween(earliest, today) + 1;
  const start = addDays(today, -ESTIMATE_LOOKBACK_DAYS);

  const spending = dated.filter(
    item =>
      item.type === "expense" && !item.recurringId && item.date >= start && item.date <= today
  );

  const base = { dailyPaise: 0, basisDays: 0, basisCount: spending.length };

  if (historyDays < MIN_HISTORY_DAYS) {
    return {
      ...base,
      available: false,
      reason: `Needs at least ${MIN_HISTORY_DAYS} days of history. You have ${Math.max(0, historyDays)}.`
    };
  }

  if (spending.length < MIN_HISTORY_EXPENSES) {
    return {
      ...base,
      available: false,
      reason: `Needs at least ${MIN_HISTORY_EXPENSES} everyday expenses in the last ${ESTIMATE_LOOKBACK_DAYS} days. You have ${spending.length}.`
    };
  }

  const basisDays = Math.min(ESTIMATE_LOOKBACK_DAYS, historyDays);
  const total = spending.reduce((sum, item) => sum + toPaise(item.amount), 0);

  return {
    available: true,
    dailyPaise: Math.round(total / basisDays),
    basisDays,
    basisCount: spending.length,
    reason: ""
  };
}

/** Average monthly spending over the last three full months that have expenses. */
function monthlyExpenseBaseline(
  transactions: readonly Transaction[],
  today: string
): { averagePaise: number; months: number } {
  const first = `${today.slice(0, 7)}-01`;
  const totals = new Map<string, number>();

  for (let back = 1; back <= 3; back += 1) totals.set(addMonths(first, -back).slice(0, 7), 0);

  for (const item of transactions) {
    if (item.type !== "expense" || !isRealDate(item.date)) continue;

    const key = item.date.slice(0, 7);
    const current = totals.get(key);

    if (current !== undefined) totals.set(key, current + toPaise(item.amount));
  }

  const filled = [...totals.values()].filter(value => value > 0);
  const sum = filled.reduce((a, b) => a + b, 0);

  return { averagePaise: filled.length > 0 ? Math.round(sum / filled.length) : 0, months: filled.length };
}

/* ---------------------------------------------------------------- result */

export interface DayRow {
  date: string;
  inPaise: number;
  outPaise: number;
  /** Known items only. */
  balancePaise: number;
  /** Known items minus the usual-spending estimate. */
  balanceWithEstimatePaise: number;
}

export interface Bucket {
  /** First day of a week (YYYY-MM-DD) or the month (YYYY-MM). */
  label: string;
  granularity: "week" | "month";
  incomePaise: number;
  expensePaise: number;
  endBalancePaise: number;
}

export interface LowPoint {
  date: string;
  balancePaise: number;
}

export interface ForecastWarning {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  message: string;
  /** How the number was worked out, in plain words. */
  basis: string;
}

export interface ActualComparison {
  from: string;
  to: string;
  incomePaise: number;
  expensePaise: number;
  netPaise: number;
  hasData: boolean;
}

export interface ForecastResult {
  window: ForecastWindow;
  /** "empty" when there is nothing recorded to forecast from. */
  status: "empty" | "ok";
  /** Actual balance today: all recorded transactions. */
  currentBalancePaise: number;
  /** Projected balance at the start of the window. Equals current when it starts today. */
  openingPaise: number;
  incomePaise: number;
  expensesPaise: number;
  closingPaise: number;
  receiptsPaise: number;
  recurringIncomePaise: number;
  recurringExpensesPaise: number;
  items: ForecastItem[];
  upcomingBills: ForecastItem[];
  expectedReceipts: ForecastItem[];
  rows: DayRow[];
  lowest: LowPoint;
  lowestWithEstimate: LowPoint;
  buckets: Bucket[];
  monthEnd: Bucket[];
  overdueReceivables: ReceivableGroup;
  undatedReceivables: ReceivableGroup;
  teamObligations: { eventCount: number; unpaidPaise: number };
  /** Recurring occurrences already due but not yet created. */
  lateRecurringCount: number;
  estimate: EstimateInfo;
  estimatedSpendPaise: number;
  closingWithEstimatePaise: number;
  comparison: { actual: ActualComparison; forecastNetPaise: number };
  warnings: ForecastWarning[];
}

function lowPoint(rows: readonly DayRow[], pick: (row: DayRow) => number): LowPoint {
  let best = rows[0];

  for (const row of rows) if (pick(row) < pick(best)) best = row;

  return { date: best.date, balancePaise: pick(best) };
}

function makeBuckets(rows: readonly DayRow[], days: number): { buckets: Bucket[]; monthEnd: Bucket[] } {
  const group = (
    keyOf: (row: DayRow, index: number) => string,
    granularity: Bucket["granularity"]
  ): Bucket[] => {
    const map = new Map<string, Bucket>();

    rows.forEach((row, index) => {
      const key = keyOf(row, index);
      const bucket = map.get(key) ?? {
        label: key,
        granularity,
        incomePaise: 0,
        expensePaise: 0,
        endBalancePaise: row.balancePaise
      };

      bucket.incomePaise += row.inPaise;
      bucket.expensePaise += row.outPaise;
      bucket.endBalancePaise = row.balancePaise;
      map.set(key, bucket);
    });

    return [...map.values()];
  };

  const monthEnd = group(row => row.date.slice(0, 7), "month");
  const weekly = group((_row, index) => addDays(rows[0].date, Math.floor(index / 7) * 7), "week");

  return { buckets: days <= 35 ? weekly : monthEnd, monthEnd };
}

function buildWarnings(args: {
  result: Omit<ForecastResult, "warnings">;
  cumulativeAt: (date: string) => { inPaise: number; outPaise: number };
  expenseBaseline: { averagePaise: number; months: number };
}): ForecastWarning[] {
  const { result, cumulativeAt, expenseBaseline } = args;
  const warnings: ForecastWarning[] = [];
  const { lowest, openingPaise, window } = result;

  if (lowest.balancePaise < 0) {
    const upTo = cumulativeAt(lowest.date);

    warnings.push({
      id: "negative-balance",
      severity: "critical",
      title: "Balance may go below zero",
      message: `The lowest projected balance is ${fmt(lowest.balancePaise)} on ${lowest.date}.`,
      basis: `Balance today ${fmt(result.currentBalancePaise)} + expected receipts ${fmt(upTo.inPaise)} - scheduled payments ${fmt(upTo.outPaise)}, counted up to ${lowest.date}. Only dated receipts and recurring entries are included.`
    });
  } else if (result.expensesPaise > 0 && lowest.balancePaise * 10 < result.expensesPaise) {
    warnings.push({
      id: "thin-cushion",
      severity: "warning",
      title: "Very little cash left at the lowest point",
      message: `The lowest projected balance is ${fmt(lowest.balancePaise)} on ${lowest.date}, which is under a tenth of the ${fmt(result.expensesPaise)} you have scheduled to pay.`,
      basis: `Lowest projected balance ${fmt(lowest.balancePaise)} compared with scheduled payments of ${fmt(result.expensesPaise)} in this period.`
    });
  }

  if (
    result.estimate.available &&
    result.lowestWithEstimate.balancePaise < 0 &&
    lowest.balancePaise >= 0
  ) {
    warnings.push({
      id: "negative-with-estimate",
      severity: "warning",
      title: "Usual spending could take you below zero",
      message: `If you keep spending as usual, the balance could reach ${fmt(result.lowestWithEstimate.balancePaise)} on ${result.lowestWithEstimate.date}. This is an estimate, not a record.`,
      basis: `Usual spending is ${fmt(result.estimate.dailyPaise)} a day: ${result.estimate.basisCount} everyday expenses over ${result.estimate.basisDays} days, not counting recurring entries.`
    });
  }

  const big = result.upcomingBills
    .filter(item => openingPaise > 0 && item.amountPaise * HIGH_PAYMENT_SHARE >= openingPaise)
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 3);

  for (const item of big) {
    warnings.push({
      id: `high-payment-${item.id}`,
      severity: "warning",
      title: "Large payment coming up",
      message: `${item.label} for ${fmt(item.amountPaise)} is due ${item.date}.`,
      basis: `This one payment is ${Math.round((item.amountPaise / openingPaise) * 100)}% of the ${fmt(openingPaise)} balance at the start of the period. The flag starts at 25%.`
    });
  }

  if (result.overdueReceivables.count > 0) {
    const group = result.overdueReceivables;

    warnings.push({
      id: "receipts-late",
      severity: "warning",
      title: "Expected income is late",
      message: `${group.count} customer ${group.count === 1 ? "payment is" : "payments are"} past the expected date: ${fmt(group.totalPaise)} still to collect.`,
      basis: "Their expected date is before today. They are NOT counted in the forecast, because the real arrival date is unknown."
    });
  }

  if (result.lateRecurringCount > 0) {
    warnings.push({
      id: "recurring-late",
      severity: "info",
      title: "Recurring entries already due",
      message: `${result.lateRecurringCount} recurring ${result.lateRecurringCount === 1 ? "entry is" : "entries are"} due but not yet recorded. They are counted today.`,
      basis: "Recurring entries whose due date has passed and that have no transaction yet. Confirm them in Budgets to record them."
    });
  }

  const typical = Math.round((expenseBaseline.averagePaise * window.days) / 30.4);

  if (expenseBaseline.months >= 2 && typical > 0 && result.expensesPaise > typical * 1.5) {
    warnings.push({
      id: "high-expenses",
      severity: "warning",
      title: "Scheduled payments are higher than usual",
      message: `${fmt(result.expensesPaise)} is scheduled, compared with about ${fmt(typical)} of spending for a period this long.`,
      basis: `Your average monthly spending over the last ${expenseBaseline.months} full months was ${fmt(expenseBaseline.averagePaise)}, scaled to ${window.days} days. The flag starts at 1.5 times that.`
    });
  }

  if (result.undatedReceivables.count > 0) {
    warnings.push({
      id: "receipts-undated",
      severity: "info",
      title: "Some pending payments have no date",
      message: `${result.undatedReceivables.count} pending ${result.undatedReceivables.count === 1 ? "payment" : "payments"} worth ${fmt(result.undatedReceivables.totalPaise)} have no expected date, so they are not in the forecast.`,
      basis: "Add an expected date in Pending to include them."
    });
  }

  if (result.teamObligations.unpaidPaise > 0) {
    warnings.push({
      id: "team-undated",
      severity: "info",
      title: "Unpaid team amounts are not forecast",
      message: `${fmt(result.teamObligations.unpaidPaise)} is still to pay across ${result.teamObligations.eventCount} ${result.teamObligations.eventCount === 1 ? "event" : "events"}. Team payments have no due date.`,
      basis: "Remaining allocation minus payments recorded, summed over all cash distribution events."
    });
  }

  const rank = { critical: 0, warning: 1, info: 2 } as const;

  return warnings.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export interface ForecastOptions {
  window: ForecastWindow;
  today: string;
}

/** Builds the full forecast for one window. */
export function buildForecast(input: ForecastInput, options: ForecastOptions): ForecastResult {
  const { window, today } = options;
  const transactions = input.transactions ?? [];

  const currentBalancePaise = toPaise(calculateTotals(transactions).savings);
  const collected = collectItems(input, today, window.to);
  const estimate = estimateUsualSpending(transactions, today);
  const dailyEstimate = estimate.available ? estimate.dailyPaise : 0;

  // Day-by-day from today, so a window that starts later still knows what
  // happens before it.
  const byDay = new Map<string, { inPaise: number; outPaise: number }>();

  for (const item of collected.items) {
    const day = byDay.get(item.date) ?? { inPaise: 0, outPaise: 0 };

    if (item.direction === "in") day.inPaise += item.amountPaise;
    else day.outPaise += item.amountPaise;

    byDay.set(item.date, day);
  }

  const total = daysBetween(today, window.to) + 1;
  const all: DayRow[] = [];
  let balance = currentBalancePaise;
  let withEstimate = currentBalancePaise;

  for (let offset = 0; offset < total; offset += 1) {
    const date = addDays(today, offset);
    const day = byDay.get(date) ?? { inPaise: 0, outPaise: 0 };
    const spend = offset > 0 ? dailyEstimate : 0;

    balance += day.inPaise - day.outPaise;
    withEstimate += day.inPaise - day.outPaise - spend;
    all.push({
      date,
      inPaise: day.inPaise,
      outPaise: day.outPaise,
      balancePaise: balance,
      balanceWithEstimatePaise: withEstimate
    });
  }

  const startIndex = daysBetween(today, window.from);
  const rows = all.slice(startIndex);
  const openingPaise = startIndex === 0 ? currentBalancePaise : all[startIndex - 1].balancePaise;

  const items = collected.items.filter(item => item.date >= window.from && item.date <= window.to);
  const sum = (pick: (item: ForecastItem) => boolean) =>
    items.filter(pick).reduce((acc, item) => acc + item.amountPaise, 0);

  const receiptsPaise = sum(item => item.kind === "receipt");
  const recurringIncomePaise = sum(item => item.kind === "recurring_income");
  const recurringExpensesPaise = sum(item => item.kind === "recurring_expense");
  const incomePaise = receiptsPaise + recurringIncomePaise;
  const expensesPaise = recurringExpensesPaise;
  const closingPaise = openingPaise + incomePaise - expensesPaise;

  const estimateDays = rows.filter(row => row.date > today).length;
  const estimatedSpendPaise = dailyEstimate * estimateDays;
  const { buckets, monthEnd } = makeBuckets(rows, window.days);

  const actualFrom = addDays(today, -window.days);
  const actualTo = addDays(today, -1);
  const previous = transactions.filter(
    item => isRealDate(item.date) && item.date >= actualFrom && item.date <= actualTo
  );
  const previousTotals = calculateTotals(previous);

  const events = (input.cashDistributions ?? [])
    .map(event => toPaise(eventPending(event)))
    .filter(value => value > 0);

  const partial: Omit<ForecastResult, "warnings"> = {
    window,
    status:
      transactions.length === 0 &&
      (input.pendingPayments ?? []).length === 0 &&
      (input.recurringEntries ?? []).length === 0
        ? "empty"
        : "ok",
    currentBalancePaise,
    openingPaise,
    incomePaise,
    expensesPaise,
    closingPaise,
    receiptsPaise,
    recurringIncomePaise,
    recurringExpensesPaise,
    items,
    upcomingBills: items.filter(item => item.direction === "out"),
    expectedReceipts: items.filter(item => item.kind === "receipt"),
    rows,
    lowest: lowPoint(rows, row => row.balancePaise),
    lowestWithEstimate: lowPoint(rows, row => row.balanceWithEstimatePaise),
    buckets,
    monthEnd,
    overdueReceivables: collected.overdueReceivables,
    undatedReceivables: collected.undatedReceivables,
    teamObligations: { eventCount: events.length, unpaidPaise: events.reduce((a, b) => a + b, 0) },
    lateRecurringCount: collected.items.filter(item => item.dueDate !== undefined).length,
    estimate,
    estimatedSpendPaise,
    closingWithEstimatePaise: closingPaise - estimatedSpendPaise,
    comparison: {
      actual: {
        from: actualFrom,
        to: actualTo,
        incomePaise: toPaise(previousTotals.income),
        expensePaise: toPaise(previousTotals.expenses),
        netPaise: toPaise(previousTotals.savings),
        hasData: previous.length > 0
      },
      forecastNetPaise: incomePaise - expensesPaise
    }
  };

  const cumulativeAt = (date: string) => {
    let inPaise = 0;
    let outPaise = 0;

    for (const row of all) {
      if (row.date > date) break;

      inPaise += row.inPaise;
      outPaise += row.outPaise;
    }

    return { inPaise, outPaise };
  };

  return {
    ...partial,
    warnings: buildWarnings({
      result: partial,
      cumulativeAt,
      expenseBaseline: monthlyExpenseBaseline(transactions, today)
    })
  };
}
