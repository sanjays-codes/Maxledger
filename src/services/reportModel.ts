/**
 * Every figure shown in a ledger report, computed once from the filtered
 * transactions. The text PDF and the HTML fallback both read from this, so
 * they can never disagree. Nothing here changes or invents financial data.
 */
import type { Transaction } from "../types";
import { addMoney, round2, subMoney, sumMoney } from "./money";

type Item = Pick<
  Transaction,
  "id" | "title" | "amount" | "category" | "type" | "date" | "notes" | "eventAttendedDate" | "paymentDate"
>;

export interface TypeStats {
  total: number;
  count: number;
  /** Total divided by count; 0 when there are no entries. */
  average: number;
  /** Largest single entry, or null when there are none. */
  highest: Item | null;
}

export interface CategoryRow {
  category: string;
  total: number;
  count: number;
  /** Share of the type's total, 0-100. */
  share: number;
}

export interface MonthRow {
  /** YYYY-MM */
  month: string;
  income: number;
  expenses: number;
  net: number;
}

export interface TrendPoint {
  key: string;
  label: string;
  income: number;
  expenses: number;
  net: number;
}

export interface Trend {
  granularity: "month" | "week" | "day";
  points: TrendPoint[];
  /** True when older periods were left out of `points` to keep the chart readable. */
  truncated: boolean;
}

export interface LedgerModel {
  /** Newest first, duplicates (same id) removed. */
  transactions: Item[];
  count: number;
  income: TypeStats;
  expense: TypeStats;
  net: number;
  /** Net as a percentage of income; 0 when there is no income. */
  savingsRate: number;
  /** Average amount over all transactions (income and expenses together). */
  average: number;
  highest: Item | null;
  incomeCategories: CategoryRow[];
  expenseCategories: CategoryRow[];
  /** Oldest first. */
  months: MonthRow[];
  positiveMonths: number;
  negativeMonths: number;
  /** Null when there is not enough data for a meaningful trend. */
  trend: Trend | null;
}

const amountOf = (item: Item): number => Math.abs(Number(item.amount) || 0);

function stats(items: Item[]): TypeStats {
  const total = sumMoney(items.map(amountOf));
  let highest: Item | null = null;

  for (const item of items) {
    if (!highest || amountOf(item) > amountOf(highest)) highest = item;
  }

  return {
    total,
    count: items.length,
    average: items.length ? round2(total / items.length) : 0,
    highest
  };
}

function categories(items: Item[], total: number): CategoryRow[] {
  const map = new Map<string, { total: number; count: number }>();

  for (const item of items) {
    const key = item.category || "Uncategorised";
    const entry = map.get(key) ?? { total: 0, count: 0 };
    entry.total = addMoney(entry.total, amountOf(item));
    entry.count += 1;
    map.set(key, entry);
  }

  return [...map.entries()]
    .map(([category, entry]) => ({
      category,
      total: entry.total,
      count: entry.count,
      share: total > 0 ? (entry.total / total) * 100 : 0
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
}

export function buildLedgerModel(source: readonly Item[]): LedgerModel {
  const seen = new Set<string>();
  const transactions = source
    .filter(item => {
      if (!item.id) return true;
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const incomeItems = transactions.filter(item => item.type === "income");
  const expenseItems = transactions.filter(item => item.type === "expense");
  const income = stats(incomeItems);
  const expense = stats(expenseItems);
  const net = subMoney(income.total, expense.total);

  const monthMap = new Map<string, { income: number; expenses: number }>();

  for (const item of transactions) {
    const month = item.date.slice(0, 7);
    const entry = monthMap.get(month) ?? { income: 0, expenses: 0 };
    if (item.type === "income") entry.income = addMoney(entry.income, amountOf(item));
    else entry.expenses = addMoney(entry.expenses, amountOf(item));
    monthMap.set(month, entry);
  }

  const months = [...monthMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, entry]) => ({
      month,
      income: entry.income,
      expenses: entry.expenses,
      net: subMoney(entry.income, entry.expenses)
    }));

  const typed = [...incomeItems, ...expenseItems];
  const all = stats(typed);

  return {
    transactions,
    count: transactions.length,
    income,
    expense,
    net,
    savingsRate: income.total > 0 ? (net / income.total) * 100 : 0,
    average: all.average,
    highest: all.highest,
    incomeCategories: categories(incomeItems, income.total),
    expenseCategories: categories(expenseItems, expense.total),
    months,
    positiveMonths: months.filter(m => m.net > 0).length,
    negativeMonths: months.filter(m => m.net < 0).length,
    trend: buildTrend(transactions)
  };
}

/** "2026-03" -> "Mar 2026". Anything else is returned unchanged. */
export function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[Number(match[2]) - 1] ?? match[2]} ${match[1]}`;
}

/** Notes plus the event / payment dates, as one text for the notes column. */
export function noteText(
  item: Item,
  fmt: (date?: string) => string
): string {
  const parts: string[] = [];
  if (item.notes) parts.push(item.notes);
  if (item.eventAttendedDate) parts.push(`Event: ${fmt(item.eventAttendedDate)}`);
  if (item.paymentDate) parts.push(`Paid: ${fmt(item.paymentDate)}`);
  return parts.join("\n");
}

const MAX_POINTS = 12;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayLabel(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(day)} ${SHORT_MONTHS[Number(month) - 1] ?? month}`;
}

/** The Monday on or before a YYYY-MM-DD date. */
function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function group(items: Item[], keyOf: (date: string) => string, labelOf: (key: string) => string): TrendPoint[] {
  const map = new Map<string, { income: number; expenses: number }>();

  for (const item of items) {
    const key = keyOf(item.date);
    const entry = map.get(key) ?? { income: 0, expenses: 0 };
    if (item.type === "income") entry.income = addMoney(entry.income, amountOf(item));
    else entry.expenses = addMoney(entry.expenses, amountOf(item));
    map.set(key, entry);
  }

  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, entry]) => ({
      key,
      label: labelOf(key),
      income: entry.income,
      expenses: entry.expenses,
      net: subMoney(entry.income, entry.expenses)
    }));
}

/**
 * Chooses the coarsest period that still gives at least two points: months,
 * else weeks, else days. Only periods that have transactions are shown, and
 * at most the latest 12 of them.
 */
export function buildTrend(items: readonly Item[]): Trend | null {
  const list = [...items];

  const attempts: Trend["granularity"][] = ["month", "week", "day"];

  for (const granularity of attempts) {
    const points =
      granularity === "month"
        ? group(list, date => date.slice(0, 7), key => `${SHORT_MONTHS[Number(key.slice(5)) - 1] ?? key.slice(5)} ${key.slice(2, 4)}`)
        : granularity === "week"
          ? group(list, weekStart, dayLabel)
          : group(list, date => date, dayLabel);

    if (points.length >= 2) {
      // Days are only used when everything falls inside one week.
      if (granularity === "day" && points.length > 7) continue;

      return {
        granularity,
        points: points.slice(-MAX_POINTS),
        truncated: points.length > MAX_POINTS
      };
    }
  }

  return null;
}
