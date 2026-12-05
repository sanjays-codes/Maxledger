/**
 * Smart recommendations: plain rules over the person's own records.
 *
 * Nothing here is stored, predicted or sent anywhere. Every recommendation is
 * computed from transactions, pending payments, budgets and recurring entries,
 * and says which figures and which period it used. A rule that has too little
 * data to be fair stays silent instead of guessing. None of this is financial
 * or investment advice.
 *
 * Money is added and compared through money.ts, so amounts stay exact. Pending
 * money is expected money and is never treated as income here.
 */
import type { Budget, PendingPayment, RecurringEntry, Transaction } from "../types";
import { categoryIncreases, monthOverMonth, monthlyTrend, monthsBetween, previousMonthKey } from "./insights";
import { money as inr } from "./format";
import { addMoney, round2, subMoney, sumMoney } from "./money";
import { pendingStatusKey, remainingAmount } from "./pendingMath";
import { addDays } from "./recurrence";

export type RecommendationTone = "watch" | "good" | "info";

export interface Recommendation {
  id: string;
  tone: RecommendationTone;
  title: string;
  explanation: string;
  /** The rupee figure the recommendation is about, or null when it is a count. */
  amount: number | null;
  /** The period or records the figure was compared with. */
  comparison: string;
  /** How the figure was worked out, in plain words. */
  method: string;
  /** "YYYY-MM-DD" the recommendation was worked out on. */
  generatedOn: string;
}

export interface RecommendationInput {
  transactions: readonly Transaction[];
  pendingPayments: readonly PendingPayment[];
  budgets: readonly Budget[];
  recurringEntries?: readonly RecurringEntry[];
}

/* Thresholds. Kept together so they are easy to find and to change. */
export const UNUSUAL_MULTIPLE = 3;
export const UNUSUAL_MIN_AMOUNT = 500;
export const UNUSUAL_MIN_HISTORY = 5;
export const UNUSUAL_HISTORY_DAYS = 180;
export const UNUSUAL_RECENT_DAYS = 30;
export const CONCENTRATION_SHARE = 50;
export const CONCENTRATION_MIN_SPEND = 1000;
export const CONCENTRATION_MIN_ENTRIES = 3;
export const CATEGORY_RISE_MIN = 500;
export const CATEGORY_RISE_PERCENT = 25;
export const BUDGET_NEAR_PERCENT = 80;
export const INCOME_MIN_MONTHS = 3;
export const INCOME_MAX_MONTHS = 6;
export const INCOME_IRREGULAR_CV = 0.5;
export const INCOME_STEADY_CV = 0.15;
export const SAVINGS_LOW_RATE = 10;
export const SAVINGS_GOOD_RATE = 20;
export const LONG_OUTSTANDING_DAYS = 30;
export const UPCOMING_DAYS = 7;
export const UPCOMING_MIN_COUNT = 2;

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

/** "2026-11" -> "November 2026". */
export function monthLabel(month: string): string {
  const [year, mon] = month.split("-").map(Number);

  return `${MONTH_NAMES[mon - 1] ?? month} ${year}`;
}

const dayOf = (date: string) => Number(date.slice(8, 10));

function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);

  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** Middle value. For an even count, the average of the two middle values, to the paisa. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1 ? sorted[mid] : round2((sorted[mid - 1] + sorted[mid]) / 2);
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/* ------------------------------------------------------------ the rules */

function expensesOverIncome(rows: Transaction[], today: string): Recommendation | null {
  const month = today.slice(0, 7);
  const day = dayOf(today);
  const mom = monthOverMonth(rows, month, day);
  const { income, expenses } = mom;

  if (expenses.current === 0 || expenses.current <= income.current) return null;

  return {
    id: "expenses-over-income",
    tone: "watch",
    title: "Expenses are higher than income this month",
    explanation: `So far in ${monthLabel(month)} you have spent ${inr(expenses.current)} and received ${inr(income.current)}.`,
    amount: subMoney(expenses.current, income.current),
    comparison: `${monthLabel(month)}, 1–${day} (expenses minus income)`,
    method: "Expense transactions minus income transactions dated this month up to today. Pending payments are not counted as income.",
    generatedOn: today
  };
}

function categoryRises(rows: Transaction[], today: string): Recommendation[] {
  const month = today.slice(0, 7);
  const day = dayOf(today);
  const before = previousMonthKey(month);

  return categoryIncreases(rows, month, 5, day)
    .filter(item => item.change >= CATEGORY_RISE_MIN && (item.percent === null || item.percent >= CATEGORY_RISE_PERCENT))
    .slice(0, 2)
    .map(item => ({
      id: `category-rise:${item.category}`,
      tone: "watch" as const,
      title: `${item.category} spending is up`,
      explanation:
        item.previous === 0
          ? `You spent ${inr(item.current)} on ${item.category}. There was no ${item.category} spending in the same days last month.`
          : `You spent ${inr(item.current)} on ${item.category}, compared with ${inr(item.previous)} in the same days last month.`,
      amount: item.change,
      comparison: `${monthLabel(month)} 1–${day} vs ${monthLabel(before)} 1–${day}`,
      method: `This month's ${item.category} expenses minus the same days of last month. Shown when the rise is at least ${inr(CATEGORY_RISE_MIN)} and ${CATEGORY_RISE_PERCENT}%.`,
      generatedOn: today
    }));
}

function spendingConcentration(rows: Transaction[], today: string): Recommendation | null {
  const month = today.slice(0, 7);
  const expenses = rows.filter(item => item.type === "expense" && item.date.slice(0, 7) === month);
  const total = sumMoney(expenses.map(item => item.amount));

  if (expenses.length < CONCENTRATION_MIN_ENTRIES || total < CONCENTRATION_MIN_SPEND) return null;

  const grouped = new Map<string, number>();
  expenses.forEach(item => grouped.set(item.category, addMoney(grouped.get(item.category) ?? 0, item.amount)));

  if (grouped.size < 2) return null;

  const [category, amount] = [...grouped.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const share = (amount / total) * 100;

  if (share <= CONCENTRATION_SHARE) return null;

  return {
    id: "spending-concentration",
    tone: "info",
    title: `Most of your spending is on ${category}`,
    explanation: `${category} is ${share.toFixed(0)}% of the ${inr(total)} spent in ${monthLabel(month)} so far.`,
    amount,
    comparison: `${monthLabel(month)} so far, all expense categories`,
    method: `The biggest category's expenses divided by all expenses this month. Shown above ${CONCENTRATION_SHARE}%, with at least ${CONCENTRATION_MIN_ENTRIES} expenses and ${inr(CONCENTRATION_MIN_SPEND)} spent.`,
    generatedOn: today
  };
}

function unusualExpenses(rows: Transaction[], today: string): Recommendation[] {
  const recentFrom = addDays(today, -UNUSUAL_RECENT_DAYS);
  const expenses = rows.filter(item => item.type === "expense");

  return expenses
    .filter(item => item.date > recentFrom && item.amount >= UNUSUAL_MIN_AMOUNT)
    .flatMap(item => {
      const from = addDays(item.date, -UNUSUAL_HISTORY_DAYS);
      const history = expenses.filter(
        other => other.id !== item.id && other.category === item.category && other.date < item.date && other.date >= from
      );

      if (history.length < UNUSUAL_MIN_HISTORY) return [];

      const usual = median(history.map(other => other.amount));
      if (usual <= 0 || item.amount < usual * UNUSUAL_MULTIPLE) return [];

      return [{ item, usual, count: history.length }];
    })
    .sort((a, b) => b.item.amount - a.item.amount || a.item.id.localeCompare(b.item.id))
    .slice(0, 2)
    .map(({ item, usual, count }) => ({
      id: `unusual-expense:${item.id}`,
      tone: "watch" as const,
      title: `Unusually large ${item.category} expense`,
      explanation: `${item.title || item.category} on ${item.date} was ${inr(item.amount)}. Your usual ${item.category} expense is about ${inr(usual)}.`,
      amount: item.amount,
      comparison: `Median of ${plural(count, "earlier expense")} in ${item.category}, up to ${UNUSUAL_HISTORY_DAYS} days before`,
      method: `Flagged when an expense of the last ${UNUSUAL_RECENT_DAYS} days is at least ${UNUSUAL_MULTIPLE} times the median of earlier expenses in the same category (and at least ${inr(UNUSUAL_MIN_AMOUNT)}). Needs ${UNUSUAL_MIN_HISTORY} earlier expenses.`,
      generatedOn: today
    }));
}

function budgetUse(rows: Transaction[], budgets: readonly Budget[], today: string): Recommendation[] {
  const month = today.slice(0, 7);
  const budgeted = new Map<string, number>();

  budgets
    .filter(item => (item.month || month) === month && item.amount > 0)
    .forEach(item => budgeted.set(item.category, addMoney(budgeted.get(item.category) ?? 0, item.amount)));

  return [...budgeted.entries()]
    .flatMap(([category, limit]) => {
      const spent = sumMoney(
        rows.filter(item => item.type === "expense" && item.category === category && item.date.slice(0, 7) === month).map(item => item.amount)
      );
      const percent = (spent / limit) * 100;

      return percent >= BUDGET_NEAR_PERCENT ? [{ category, limit, spent, percent }] : [];
    })
    .sort((a, b) => b.percent - a.percent || a.category.localeCompare(b.category))
    .map(({ category, limit, spent, percent }) => ({
      id: `budget:${category}`,
      tone: "watch" as const,
      title: percent >= 100 ? `${category} is over budget` : `${category} budget is nearly used`,
      explanation:
        percent >= 100
          ? `You have spent ${inr(spent)} of the ${inr(limit)} ${category} budget for ${monthLabel(month)}.`
          : `You have spent ${inr(spent)} of the ${inr(limit)} ${category} budget (${percent.toFixed(0)}%).`,
      amount: percent >= 100 ? subMoney(spent, limit) : subMoney(limit, spent),
      comparison: `${monthLabel(month)} ${category} budget of ${inr(limit)}`,
      method: `${category} expenses this month divided by the budget set for this month. Shown from ${BUDGET_NEAR_PERCENT}% used. The amount is the overspend, or what is left.`,
      generatedOn: today
    }));
}

function incomeConsistency(rows: Transaction[], today: string): Recommendation | null {
  const month = today.slice(0, 7);
  const lastDone = previousMonthKey(month);
  const firstIncome = rows.filter(item => item.type === "income").map(item => item.date).sort()[0];

  if (!firstIncome || firstIncome.slice(0, 7) > lastDone) return null;

  const months = monthsBetween(firstIncome, `${lastDone}-01`, INCOME_MAX_MONTHS);
  if (months.length < INCOME_MIN_MONTHS) return null;

  const points = monthlyTrend(rows, lastDone, months.length);
  const totals = points.map(point => point.income);
  const mean = sumMoney(totals) / totals.length;

  if (mean <= 0) return null;

  const variance = totals.reduce((sum, value) => sum + (value - mean) ** 2, 0) / totals.length;
  const cv = Math.sqrt(variance) / mean;

  if (cv > INCOME_STEADY_CV && cv < INCOME_IRREGULAR_CV) return null;

  const high = points.reduce((a, b) => (b.income > a.income ? b : a));
  const low = points.reduce((a, b) => (b.income < a.income ? b : a));
  const steady = cv <= INCOME_STEADY_CV;

  return {
    id: "income-consistency",
    tone: steady ? "good" : "info",
    title: steady ? "Your income has been steady" : "Your income varies a lot from month to month",
    explanation: `Over ${months.length} full months, the highest was ${monthLabel(high.month)} (${inr(high.income)}) and the lowest ${monthLabel(low.month)} (${inr(low.income)}).`,
    amount: subMoney(high.income, low.income),
    comparison: `${monthLabel(points[0].month)} to ${monthLabel(lastDone)}, completed months only`,
    method: `Spread of monthly income divided by its average. At most ${INCOME_STEADY_CV * 100}% counts as steady; ${INCOME_IRREGULAR_CV * 100}% or more as varying. The amount is highest month minus lowest. Needs ${INCOME_MIN_MONTHS} full months since your first income.`,
    generatedOn: today
  };
}

function savingsRate(rows: Transaction[], today: string): Recommendation | null {
  const lastDone = previousMonthKey(today.slice(0, 7));
  const [point] = monthlyTrend(rows, lastDone, 1);

  if (!point || point.income <= 0) return null;

  const saved = subMoney(point.income, point.expenses);
  const rate = (saved / point.income) * 100;

  if (rate >= SAVINGS_LOW_RATE && rate < SAVINGS_GOOD_RATE) return null;

  const low = rate < SAVINGS_LOW_RATE;

  return {
    id: "savings-rate",
    tone: low ? "watch" : "good",
    title: low ? `You kept little of your income in ${monthLabel(lastDone)}` : `You kept ${rate.toFixed(0)}% of your income in ${monthLabel(lastDone)}`,
    explanation: `Income was ${inr(point.income)} and expenses ${inr(point.expenses)}, which leaves ${saved < 0 ? "-" : ""}${inr(Math.abs(saved))} (${rate.toFixed(0)}% of income).`,
    amount: saved,
    comparison: `${monthLabel(lastDone)}, the last full month`,
    method: `(Income minus expenses) divided by income for the month. Shown below ${SAVINGS_LOW_RATE}% or from ${SAVINGS_GOOD_RATE}%. A reading of your own records, not advice.`,
    generatedOn: today
  };
}

function receipts(payments: readonly PendingPayment[], today: string): Recommendation[] {
  const open = payments
    .filter(item => {
      const key = pendingStatusKey(item, today);
      return key !== "paid" && key !== "cancelled" && Boolean(item.expectedDate) && item.expectedDate < today;
    })
    .map(item => ({ item, left: remainingAmount(item), late: daysBetween(item.expectedDate, today) }));

  if (open.length === 0) return [];

  const list: Recommendation[] = [
    {
      id: "receipts-overdue",
      tone: "watch",
      title: open.length === 1 ? "A customer receipt is overdue" : `${open.length} customer receipts are overdue`,
      explanation: `${plural(open.length, "payment")} still ${open.length === 1 ? "has" : "have"} money to collect after the expected date.`,
      amount: sumMoney(open.map(row => row.left)),
      comparison: `Expected date before ${today}`,
      method: "Remaining amount (expected minus received) of every pending or partly paid payment whose expected date has passed. Paid and cancelled payments are left out. This is money expected, not money received.",
      generatedOn: today
    }
  ];

  const long = open.filter(row => row.late > LONG_OUTSTANDING_DAYS);

  if (long.length > 0) {
    list.push({
      id: "receipts-long-outstanding",
      tone: "watch",
      title: `${plural(long.length, "payment")} waiting over ${LONG_OUTSTANDING_DAYS} days`,
      explanation: `The oldest was expected ${Math.max(...long.map(row => row.late))} days ago.`,
      amount: sumMoney(long.map(row => row.left)),
      comparison: `Expected more than ${LONG_OUTSTANDING_DAYS} days before ${today}`,
      method: `Remaining amount of overdue payments whose expected date is more than ${LONG_OUTSTANDING_DAYS} days ago.`,
      generatedOn: today
    });
  }

  return list;
}

function upcomingObligations(entries: readonly RecurringEntry[], today: string): Recommendation | null {
  const until = addDays(today, UPCOMING_DAYS);
  const due = entries.filter(
    item => item.status === "active" && item.type === "expense" && item.nextDueDate >= today && item.nextDueDate <= until
  );

  if (due.length < UPCOMING_MIN_COUNT) return null;

  return {
    id: "upcoming-obligations",
    tone: "info",
    title: `${due.length} recurring payments are due this week`,
    explanation: `${due.map(item => item.name).slice(0, 3).join(", ")}${due.length > 3 ? " and more" : ""} fall due by ${until}.`,
    amount: sumMoney(due.map(item => item.amount)),
    comparison: `Due ${today} to ${until}`,
    method: `Active recurring expense entries whose next due date is within ${UPCOMING_DAYS} days. Shown when ${UPCOMING_MIN_COUNT} or more are due. These are not yet in your expenses.`,
    generatedOn: today
  };
}

const RANK: Record<RecommendationTone, number> = { watch: 0, info: 1, good: 2 };

/**
 * All recommendations that real data supports on `today` ("YYYY-MM-DD").
 * Things after today are ignored. Items needing attention come first.
 */
export function buildRecommendations(input: RecommendationInput, today: string): Recommendation[] {
  const rows = input.transactions.filter(item => item.date <= today);

  const all: Recommendation[] = [
    expensesOverIncome(rows, today),
    ...categoryRises(rows, today),
    ...unusualExpenses(rows, today),
    ...budgetUse(rows, input.budgets, today),
    ...receipts(input.pendingPayments, today),
    upcomingObligations(input.recurringEntries ?? [], today),
    spendingConcentration(rows, today),
    incomeConsistency(rows, today),
    savingsRate(rows, today)
  ].filter((item): item is Recommendation => item !== null);

  return all
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.tone] - RANK[b.item.tone] || a.index - b.index)
    .map(entry => entry.item);
}
