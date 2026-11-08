import type { Transaction } from "../types";

export interface Totals {
  income: number;
  expenses: number;
  /** Income minus expenses. Negative when you spent more than you earned. */
  savings: number;
  /** Savings as a percentage of income. 0 when there is no income. */
  savingsRate: number;
}

/** Income, expenses, net and savings rate for a list of transactions. */
export function calculateTotals(
  transactions: Pick<Transaction, "type" | "amount">[]
): Totals {
  const income = transactions
    .filter(item => item.type === "income")
    .reduce((sum, item) => sum + item.amount, 0);

  const expenses = transactions
    .filter(item => item.type === "expense")
    .reduce((sum, item) => sum + item.amount, 0);

  return {
    income,
    expenses,
    savings: income - expenses,
    savingsRate: income > 0 ? ((income - expenses) / income) * 100 : 0
  };
}
