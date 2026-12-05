/**
 * More plain-rule insights: top category, frequent expenses, largest expense,
 * income mix, income and savings trends, and total pending money.
 *
 * Same rules as recommendations.ts: only real records, exact money through
 * money.ts, silent when there is too little data, never advice or predictions.
 * `buildInsights` returns these together with the original recommendations.
 */
import type { PendingPayment, Transaction } from "../types";
import { money as inr } from "./format";
import { monthlyTrend, previousMonthKey } from "./insights";
import { addMoney, subMoney, sumMoney } from "./money";
import { pendingStatusKey, remainingAmount } from "./pendingMath";
import { addDays } from "./recurrence";
import {
  buildRecommendations,
  monthLabel,
  type Recommendation,
  type RecommendationInput,
  type RecommendationTone
} from "./recommendations";

export const FREQUENT_DAYS = 90;
export const FREQUENT_MIN_COUNT = 5;
export const LARGEST_DAYS = 30;
export const LARGEST_MIN_ENTRIES = 3;
export const INCOME_MIX_MONTHS = 3;
export const INCOME_MIX_MIN_ENTRIES = 3;
export const INCOME_CHANGE_MIN_PERCENT = 10;
export const INCOME_CHANGE_MIN_AMOUNT = 500;
export const SAVINGS_TREND_MONTHS = 3;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

function groupTotals(rows: readonly Transaction[], keyOf: (row: Transaction) => string) {
  const map = new Map<string, { total: number; count: number }>();

  for (const row of rows) {
    const key = keyOf(row);
    const entry = map.get(key) ?? { total: 0, count: 0 };

    map.set(key, { total: addMoney(entry.total, row.amount), count: entry.count + 1 });
  }

  return [...map.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

function topCategory(rows: Transaction[], today: string): Recommendation | null {
  const month = previousMonthKey(today.slice(0, 7));
  const expenses = rows.filter(
    item => item.type === "expense" && item.date.slice(0, 7) === month
  );
  const groups = groupTotals(expenses, item => item.category);
  const total = sumMoney(expenses.map(item => item.amount));

  if (groups.length < 2 || total <= 0) return null;

  const top = groups[0];

  return {
    id: "top-category",
    tone: "info",
    title: `${top.key} was your biggest expense in ${monthLabel(month)}`,
    explanation: `${inr(top.total)} of the ${inr(total)} you spent (${((top.total / total) * 100).toFixed(0)}%), across ${plural(top.count, "entry", "entries")}.`,
    amount: top.total,
    comparison: `${monthLabel(month)}, the last full month, all expense categories`,
    method:
      "Expenses added up by category for the month; the category with the largest total is shown. Needs at least 2 categories.",
    generatedOn: today
  };
}

function frequentExpense(rows: Transaction[], today: string): Recommendation | null {
  const from = addDays(today, -FREQUENT_DAYS);
  const expenses = rows.filter(item => item.type === "expense" && item.date > from);
  const groups = groupTotals(expenses, item =>
    (item.title.trim() || item.category).toLowerCase()
  )
    .filter(group => group.count >= FREQUENT_MIN_COUNT)
    .sort((a, b) => b.count - a.count || b.total - a.total || a.key.localeCompare(b.key));

  if (groups.length === 0) return null;

  const top = groups[0];

  return {
    id: "frequent-expense",
    tone: "info",
    title: `"${top.key}" is your most frequent expense`,
    explanation: `You recorded it ${top.count} times, ${inr(top.total)} in total.`,
    amount: top.total,
    comparison: `Last ${FREQUENT_DAYS} days up to ${today}`,
    method: `Expenses with the same title (ignoring capital letters) are counted; the most frequent is shown when it appears at least ${FREQUENT_MIN_COUNT} times.`,
    generatedOn: today
  };
}

function largestExpense(rows: Transaction[], today: string): Recommendation | null {
  const from = addDays(today, -LARGEST_DAYS);
  const expenses = rows.filter(item => item.type === "expense" && item.date > from);

  if (expenses.length < LARGEST_MIN_ENTRIES) return null;

  const biggest = [...expenses].sort(
    (a, b) => b.amount - a.amount || a.id.localeCompare(b.id)
  )[0];
  const total = sumMoney(expenses.map(item => item.amount));

  if (biggest.amount <= 0 || total <= 0) return null;

  return {
    id: "largest-expense",
    tone: "info",
    title: "Your largest expense in the last 30 days",
    explanation: `${biggest.title || biggest.category} (${biggest.category}) on ${biggest.date} was ${inr(biggest.amount)}, ${((biggest.amount / total) * 100).toFixed(0)}% of the ${inr(total)} spent.`,
    amount: biggest.amount,
    comparison: `Last ${LARGEST_DAYS} days up to ${today}, ${plural(expenses.length, "expense")}`,
    method: `The single expense transaction with the highest amount in the period, divided by all expenses in the period. Needs at least ${LARGEST_MIN_ENTRIES} expenses.`,
    generatedOn: today
  };
}

function incomeMix(rows: Transaction[], today: string): Recommendation | null {
  const last = previousMonthKey(today.slice(0, 7));
  const months = new Set(
    monthlyTrend(rows, last, INCOME_MIX_MONTHS).map(point => point.month)
  );
  const income = rows.filter(
    item => item.type === "income" && months.has(item.date.slice(0, 7))
  );
  const groups = groupTotals(income, item => item.category);
  const total = sumMoney(income.map(item => item.amount));

  if (income.length < INCOME_MIX_MIN_ENTRIES || groups.length < 2 || total <= 0)
    return null;

  const top = groups[0];

  return {
    id: "income-mix",
    tone: "info",
    title: `${top.key} brings in most of your income`,
    explanation: `${inr(top.total)} of ${inr(total)} (${((top.total / total) * 100).toFixed(0)}%) came from ${top.key}. ${groups.length} income categories were used.`,
    amount: top.total,
    comparison: `Last ${INCOME_MIX_MONTHS} full months, ending ${monthLabel(last)}`,
    method:
      "Income transactions added up by category; the largest category is shown with its share of all income. Pending payments are not counted until received.",
    generatedOn: today
  };
}

function incomeTrend(rows: Transaction[], today: string): Recommendation | null {
  const last = previousMonthKey(today.slice(0, 7));
  const [before, latest] = monthlyTrend(rows, last, 2);

  if (!before || before.income <= 0) return null;

  const change = subMoney(latest.income, before.income);
  const percent = (change / before.income) * 100;

  if (
    Math.abs(percent) < INCOME_CHANGE_MIN_PERCENT ||
    Math.abs(change) < INCOME_CHANGE_MIN_AMOUNT
  )
    return null;

  const up = change > 0;
  const tone: RecommendationTone = up ? "good" : "info";

  return {
    id: "income-trend",
    tone,
    title: `Income ${up ? "rose" : "fell"} in ${monthLabel(last)}`,
    explanation: `You received ${inr(latest.income)} in ${monthLabel(last)}, compared with ${inr(before.income)} in ${monthLabel(before.month)} (${up ? "+" : ""}${percent.toFixed(0)}%).`,
    amount: change,
    comparison: `${monthLabel(last)} vs ${monthLabel(before.month)}, full months`,
    method: `Income received in the month minus income in the month before. Shown when the change is at least ${INCOME_CHANGE_MIN_PERCENT}% and ${inr(INCOME_CHANGE_MIN_AMOUNT)}.`,
    generatedOn: today
  };
}

function savingsTrend(rows: Transaction[], today: string): Recommendation | null {
  const last = previousMonthKey(today.slice(0, 7));
  const points = monthlyTrend(rows, last, SAVINGS_TREND_MONTHS);

  if (points.some(point => point.income <= 0)) return null;

  const rates = points.map(
    point => (subMoney(point.income, point.expenses) / point.income) * 100
  );
  const rising = rates.every((rate, index) => index === 0 || rate > rates[index - 1]);
  const falling = rates.every((rate, index) => index === 0 || rate < rates[index - 1]);

  if (!rising && !falling) return null;

  const latest = points[points.length - 1];
  const net = subMoney(latest.income, latest.expenses);

  return {
    id: "savings-trend",
    tone: rising ? "good" : "watch",
    title: `Your savings rate has ${rising ? "risen" : "fallen"} ${SAVINGS_TREND_MONTHS} months in a row`,
    explanation: `From ${rates[0].toFixed(0)}% in ${monthLabel(points[0].month)} to ${rates[rates.length - 1].toFixed(0)}% in ${monthLabel(latest.month)}. Net saved in ${monthLabel(latest.month)}: ${net < 0 ? "-" : ""}${inr(Math.abs(net))}.`,
    amount: net,
    comparison: `${monthLabel(points[0].month)} to ${monthLabel(latest.month)}, full months`,
    method:
      "For each month, (income minus expenses) divided by income. Shown only when every month has income and the rate moved the same way each month. A reading of your records, not a prediction.",
    generatedOn: today
  };
}

function pendingTotal(
  payments: readonly PendingPayment[],
  today: string
): Recommendation | null {
  const open = payments
    .filter(item => {
      const key = pendingStatusKey(item, today);

      return key !== "paid" && key !== "cancelled" && remainingAmount(item) > 0;
    })
    .map(remainingAmount);

  if (open.length === 0) return null;

  return {
    id: "pending-total",
    tone: "info",
    title: `${inr(sumMoney(open))} is still to collect from customers`,
    explanation: `${plural(open.length, "payment")} ${open.length === 1 ? "has" : "have"} money outstanding. This is expected money, not money you have received.`,
    amount: sumMoney(open),
    comparison: `All open payments as of ${today}`,
    method:
      "Remaining amount (expected minus received) of every pending or partly paid payment. Paid and cancelled payments are left out.",
    generatedOn: today
  };
}

const RANK: Record<RecommendationTone, number> = { watch: 0, info: 1, good: 2 };

/** The original recommendations plus the extra ones, items needing attention first. */
export function buildInsights(
  input: RecommendationInput,
  today: string
): Recommendation[] {
  const rows = input.transactions.filter(item => item.date <= today);

  const extra = [
    topCategory(rows, today),
    frequentExpense(rows, today),
    largestExpense(rows, today),
    incomeMix(rows, today),
    incomeTrend(rows, today),
    savingsTrend(rows, today),
    pendingTotal(input.pendingPayments, today)
  ].filter((item): item is Recommendation => item !== null);

  return [...buildRecommendations(input, today), ...extra]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.tone] - RANK[b.item.tone] || a.index - b.index)
    .map(entry => entry.item);
}
