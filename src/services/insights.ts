import type { Transaction } from "../types";
import { addMoney, round2, subMoney, sumMoney } from "./money";

type Row = Pick<Transaction, "type" | "amount" | "category" | "date">;

/** One figure compared with the same figure a month earlier. */
export interface Change {
  current: number;
  previous: number;
  /** current - previous. Positive means it went up. */
  change: number;
  /** Percent change. null when there was nothing last month to compare with. */
  percent: number | null;
}

export interface TrendPoint {
  /** "YYYY-MM". */
  month: string;
  income: number;
  expenses: number;
}

export interface MonthOverMonth {
  income: Change;
  expenses: Change;
  savings: Change;
  /** False when neither month has any transaction, so there is nothing to show. */
  hasData: boolean;
}

export interface CategoryIncrease extends Change {
  category: string;
}

export interface MonthEndForecast {
  /** Balance up to and including today. */
  balanceNow: number;
  spentSoFar: number;
  /** Average spent per day so far this month. */
  dailySpend: number;
  daysElapsed: number;
  daysLeft: number;
  /** Expenses still expected before the month ends, at the current daily pace. */
  projectedExpenses: number;
  projectedEndBalance: number;
  /** True in the first few days, when the pace is a weak guide. */
  early: boolean;
}

/** Days of data needed before the forecast stops being flagged as early. */
export const FORECAST_MIN_DAYS = 3;

/** "YYYY-MM" for a date, using local time. */
export const monthKeyOf = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

/** "YYYY-MM-DD" for a date, using local time. */
export const dayKeyOf = (date: Date): string =>
  `${monthKeyOf(date)}-${String(date.getDate()).padStart(2, "0")}`;

/** The month before "YYYY-MM". */
export function previousMonthKey(month: string): string {
  const [year, mon] = month.split("-").map(Number);

  return monthKeyOf(new Date(year, mon - 2, 1));
}

function makeChange(current: number, previous: number): Change {
  const change = subMoney(current, previous);

  return {
    current,
    previous,
    change,
    percent: previous === 0 ? null : (change / Math.abs(previous)) * 100
  };
}

/**
 * Rows of one month. With `throughDay`, only days 1..throughDay, so a month
 * that is still running can be compared with the same days of the month before.
 */
const inMonth = (rows: Row[], month: string, throughDay?: number) =>
  rows.filter(
    item =>
      item.date.slice(0, 7) === month &&
      (throughDay === undefined || Number(item.date.slice(8, 10)) <= throughDay)
  );

const totalOf = (rows: Row[], type: Row["type"]) =>
  sumMoney(rows.filter(item => item.type === type).map(item => item.amount));

/**
 * Income, expenses and savings for a month compared with the month before.
 * Pass `throughDay` for a month that is not over yet: both months are then cut
 * at that day, so 3 days of December are not compared with all of November.
 */
export function monthOverMonth(
  rows: Row[],
  month: string,
  throughDay?: number
): MonthOverMonth {
  const now = inMonth(rows, month, throughDay);
  const before = inMonth(rows, previousMonthKey(month), throughDay);

  const income = makeChange(totalOf(now, "income"), totalOf(before, "income"));
  const expenses = makeChange(totalOf(now, "expense"), totalOf(before, "expense"));
  const savings = makeChange(
    subMoney(income.current, expenses.current),
    subMoney(income.previous, expenses.previous)
  );

  return {
    income,
    expenses,
    savings,
    hasData: now.length > 0 || before.length > 0
  };
}

function expenseByCategory(rows: Row[]): Map<string, number> {
  const grouped = new Map<string, number>();

  rows
    .filter(item => item.type === "expense")
    .forEach(item => {
      grouped.set(item.category, addMoney(grouped.get(item.category) ?? 0, item.amount));
    });

  return grouped;
}

/**
 * Expense categories that cost more than the month before, biggest rise first.
 * A category with no spending last month counts as fully new (percent is null).
 */
export function categoryIncreases(
  rows: Row[],
  month: string,
  limit = 3,
  throughDay?: number
): CategoryIncrease[] {
  const now = expenseByCategory(inMonth(rows, month, throughDay));
  const before = expenseByCategory(inMonth(rows, previousMonthKey(month), throughDay));

  return [...now.entries()]
    .map(([category, current]) => ({
      category,
      ...makeChange(current, before.get(category) ?? 0)
    }))
    .filter(item => item.change > 0)
    .sort((a, b) => b.change - a.change || a.category.localeCompare(b.category))
    .slice(0, limit);
}

/** Income and expenses for each of `count` months ending at `endMonth`, oldest first. */
export function monthlyTrend(rows: Row[], endMonth: string, count: number): TrendPoint[] {
  const [year, mon] = endMonth.split("-").map(Number);

  return Array.from({ length: count }, (_, index) => {
    const month = monthKeyOf(new Date(year, mon - 1 - (count - 1 - index), 1));
    const monthRows = inMonth(rows, month);

    return { month, income: totalOf(monthRows, "income"), expenses: totalOf(monthRows, "expense") };
  });
}

/** Every "YYYY-MM" from the start date's month to the end date's month, capped to the latest `max`. */
export function monthsBetween(from: string, to: string, max = 12): string[] {
  const months: string[] = [];
  let [year, mon] = from.slice(0, 7).split("-").map(Number);
  const end = to.slice(0, 7);

  if (!year || !mon || !end) return months;

  while (monthKeyOf(new Date(year, mon - 1, 1)) <= end && months.length < 600) {
    months.push(monthKeyOf(new Date(year, mon - 1, 1)));
    mon += 1;
    if (mon > 12) { mon = 1; year += 1; }
  }

  return months.slice(-max);
}

/**
 * Simple month-end forecast: today's balance, minus the rest of the month's
 * expenses at the pace spent so far. Income is not guessed, because income
 * here arrives in irregular lumps; only income already received counts.
 * Anything dated after today is ignored.
 */
export function forecastMonthEnd(rows: Row[], today: Date): MonthEndForecast {
  const todayKey = dayKeyOf(today);
  const month = monthKeyOf(today);
  const upToToday = rows.filter(item => item.date <= todayKey);

  const balanceNow = subMoney(
    totalOf(upToToday, "income"),
    totalOf(upToToday, "expense")
  );

  const spentSoFar = totalOf(inMonth(upToToday, month), "expense");

  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysElapsed = today.getDate();
  const daysLeft = daysInMonth - daysElapsed;

  const dailySpend = round2(spentSoFar / daysElapsed);
  const projectedExpenses = round2((spentSoFar / daysElapsed) * daysLeft);

  return {
    balanceNow,
    spentSoFar,
    dailySpend,
    daysElapsed,
    daysLeft,
    projectedExpenses,
    projectedEndBalance: subMoney(balanceNow, projectedExpenses),
    early: daysElapsed < FORECAST_MIN_DAYS
  };
}
