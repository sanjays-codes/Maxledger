import { describe, expect, it } from "vitest";
import { buildForecast, forecastWindow, type ForecastInput } from "./forecast";
import { toPaise } from "./money";
import { calculateTotals } from "./totals";
import type { PendingPayment, RecurringEntry, Transaction } from "../types";

const TODAY = "2026-06-15";

let seq = 0;
const tx = (
  over: Partial<Transaction> & Pick<Transaction, "type" | "amount" | "date">
): Transaction => ({
  id: `t${seq++}`,
  title: "Item",
  category: "General",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const pending = (over: Partial<PendingPayment> = {}): PendingPayment => ({
  id: `p${seq++}`,
  customerName: "Asha",
  expectedAmount: 1000,
  expectedDate: "2026-06-20",
  status: "pending",
  receipts: [],
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const recurring = (over: Partial<RecurringEntry> = {}): RecurringEntry => ({
  id: `r${seq++}`,
  name: "Rent",
  type: "expense",
  amount: 5000,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-06-20",
  mode: "manual",
  status: "active",
  nextDueDate: "2026-06-20",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const input = (over: Partial<ForecastInput> = {}): ForecastInput => ({
  transactions: [],
  pendingPayments: [],
  recurringEntries: [],
  cashDistributions: [],
  deletedTransactionIds: [],
  ...over
});

const run = (data: ForecastInput, period: "7d" | "30d" | "90d" | "6m" = "30d") => {
  const window = forecastWindow(period, TODAY);

  if (!window) throw new Error("window");

  return buildForecast(data, { window, today: TODAY });
};

describe("forecast scenarios", () => {
  it("opening balance equals the existing totals engine, across many months", () => {
    const transactions: Transaction[] = [];

    for (let month = 0; month < 18; month++) {
      const date = new Date(Date.UTC(2025, month, 5)).toISOString().slice(0, 10);

      transactions.push(tx({ type: "income", amount: 12345.67 + month, date }));
      transactions.push(tx({ type: "expense", amount: 3210.1 + month, date }));
    }

    const result = run(input({ transactions }));

    expect(result.currentBalancePaise).toBe(
      toPaise(calculateTotals(transactions).savings)
    );
  });

  it("does not crash on transactions with missing or invalid dates, and still counts their money", () => {
    const transactions = [
      tx({ type: "income", amount: 1000, date: "" }),
      tx({ type: "expense", amount: 200, date: "not-a-date" }),
      tx({ type: "income", amount: 500, date: "2026-06-01" })
    ];

    const result = run(input({ transactions }));

    expect(result.currentBalancePaise).toBe(toPaise(1300));
    expect(Number.isFinite(result.closingPaise)).toBe(true);
  });

  it("handles a large dataset quickly and keeps balances exact", () => {
    const transactions: Transaction[] = [];

    for (let i = 0; i < 6000; i++) {
      const date = new Date(Date.UTC(2025, 0, 1 + (i % 500))).toISOString().slice(0, 10);

      transactions.push(
        tx({
          type: i % 3 === 0 ? "income" : "expense",
          amount: 100 + (i % 97) + 0.37,
          date
        })
      );
    }

    const pendingPayments = Array.from({ length: 300 }, (_v, i) =>
      pending({ expectedDate: `2026-${String(7 + (i % 5)).padStart(2, "0")}-10` })
    );
    const recurringEntries = Array.from({ length: 40 }, (_v, i) =>
      recurring({ frequency: i % 2 ? "weekly" : "monthly" })
    );

    const started = Date.now();
    const result = run(input({ transactions, pendingPayments, recurringEntries }), "6m");

    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.currentBalancePaise).toBe(
      toPaise(calculateTotals(transactions).savings)
    );
    expect(result.closingPaise).toBe(
      result.openingPaise + result.incomePaise - result.expensesPaise
    );
  });

  it("separates cancelled and fully paid payments from part-paid ones", () => {
    const result = run(
      input({
        transactions: [tx({ type: "income", amount: 5000, date: "2026-06-01" })],
        pendingPayments: [
          pending({ expectedAmount: 1000, status: "cancelled" }),
          pending({
            expectedAmount: 1000,
            status: "paid",
            receipts: [
              { id: "a", amount: 1000, receivedDate: "2026-06-10", method: "UPI" }
            ]
          }),
          pending({
            expectedAmount: 1000,
            status: "partially_paid",
            receipts: [
              { id: "b", amount: 400, receivedDate: "2026-06-10", method: "UPI" }
            ]
          })
        ]
      })
    );

    expect(result.receiptsPaise).toBe(toPaise(600));
  });

  it("warns of a thin cushion with its basis", () => {
    const result = run(
      input({
        transactions: [tx({ type: "income", amount: 5100, date: "2026-06-01" })],
        recurringEntries: [recurring({ amount: 5000 })]
      })
    );

    const warning = result.warnings.find(item => item.id === "thin-cushion");

    expect(warning?.basis).toMatch(/Lowest projected balance/);
  });

  it("warns when scheduled payments are far above usual monthly spending", () => {
    const history = [
      tx({ type: "income", amount: 100000, date: "2026-03-01" }),
      tx({ type: "expense", amount: 10000, date: "2026-04-10" }),
      tx({ type: "expense", amount: 10000, date: "2026-05-10" })
    ];
    const result = run(
      input({
        transactions: history,
        recurringEntries: [recurring({ frequency: "weekly", amount: 6000 })]
      })
    );

    expect(result.warnings.some(item => item.id === "high-expenses")).toBe(true);
  });

  it("explains why a usual-spending estimate is unavailable with little history", () => {
    const result = run(
      input({ transactions: [tx({ type: "income", amount: 100, date: "2026-06-10" })] })
    );

    expect(result.estimate.available).toBe(false);
    expect(result.estimate.reason.length).toBeGreaterThan(0);
  });

  it("never counts expected receipts in the current (actual) balance", () => {
    const result = run(
      input({
        transactions: [tx({ type: "income", amount: 1000, date: "2026-06-01" })],
        pendingPayments: [pending({ expectedAmount: 9000 })]
      })
    );

    expect(result.currentBalancePaise).toBe(toPaise(1000));
    expect(result.closingPaise).toBe(toPaise(10000));
  });
});
