import { describe, expect, it } from "vitest";
import { buildForecast, forecastWindow, type ForecastInput } from "./forecast";
import { occurrenceTransactionId } from "./recurringModel";
import type { CashDistribution, PendingPayment, RecurringEntry, Transaction } from "../types";

const TODAY = "2026-06-15";

const tx = (over: Partial<Transaction> & Pick<Transaction, "type" | "amount" | "date">): Transaction => ({
  id: `t_${Math.random().toString(36).slice(2)}`,
  title: "Item",
  category: "General",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const pending = (over: Partial<PendingPayment> = {}): PendingPayment => ({
  id: "p1",
  customerName: "Asha",
  expectedAmount: 10000,
  expectedDate: "2026-06-20",
  status: "pending",
  receipts: [],
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const recurring = (over: Partial<RecurringEntry> = {}): RecurringEntry => ({
  id: "r1",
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

describe("forecastWindow", () => {
  it("covers today plus the next days", () => {
    expect(forecastWindow("7d", TODAY)).toMatchObject({ from: TODAY, to: "2026-06-21", days: 7 });
    expect(forecastWindow("30d", TODAY)).toMatchObject({ to: "2026-07-14", days: 30 });
    expect(forecastWindow("90d", TODAY)).toMatchObject({ days: 90 });
    expect(forecastWindow("6m", TODAY)).toMatchObject({ to: "2026-12-14" });
  });

  it("moves a past start to today and explains it", () => {
    const window = forecastWindow("custom", TODAY, { from: "2026-01-01", to: "2026-06-30" });

    expect(window?.from).toBe(TODAY);
    expect(window?.note).toMatch(/starts today/);
  });

  it("rejects an unusable custom range and caps a far one", () => {
    expect(forecastWindow("custom", TODAY)).toBeNull();
    expect(forecastWindow("custom", TODAY, { from: "2026-07-10", to: "2026-07-01" })).toBeNull();
    expect(forecastWindow("custom", TODAY, { from: "2026-02-31", to: "2026-07-01" })).toBeNull();

    const far = forecastWindow("custom", TODAY, { from: TODAY, to: "2040-01-01" });

    expect(far?.days).toBe(731);
    expect(far?.note).toMatch(/two years/);
  });
});

describe("buildForecast", () => {
  it("is empty with no data", () => {
    const result = run(input());

    expect(result.status).toBe("empty");
    expect(result.closingPaise).toBe(0);
  });

  it("uses all-time net as the opening balance and keeps receipts out of it", () => {
    const result = run(
      input({
        transactions: [
          tx({ type: "income", amount: 50000, date: "2026-06-01" }),
          tx({ type: "expense", amount: 12000.5, date: "2026-06-02" })
        ],
        pendingPayments: [pending()]
      })
    );

    expect(result.currentBalancePaise).toBe(3_799_950);
    expect(result.openingPaise).toBe(3_799_950);
    expect(result.receiptsPaise).toBe(1_000_000);
    expect(result.closingPaise).toBe(3_799_950 + 1_000_000);
  });

  it("forecasts only the remaining amount of a part-paid payment", () => {
    const result = run(
      input({
        pendingPayments: [
          pending({
            status: "partially_paid",
            receipts: [{ id: "x", amount: 4000, receivedDate: "2026-06-10", method: "Cash" }]
          })
        ]
      })
    );

    expect(result.receiptsPaise).toBe(600_000);
  });

  it("ignores paid and cancelled payments", () => {
    const result = run(
      input({
        pendingPayments: [
          pending({ id: "paid", receipts: [{ id: "x", amount: 10000, receivedDate: "2026-06-10", method: "Cash" }] }),
          pending({ id: "gone", status: "cancelled" })
        ]
      })
    );

    expect(result.receiptsPaise).toBe(0);
    expect(result.overdueReceivables.count).toBe(0);
  });

  it("does not forecast overdue or undated receipts, but reports them", () => {
    const result = run(
      input({
        pendingPayments: [
          pending({ id: "late", expectedDate: "2026-06-01" }),
          pending({ id: "none", expectedDate: "", expectedAmount: 2500 })
        ]
      })
    );

    expect(result.receiptsPaise).toBe(0);
    expect(result.overdueReceivables).toEqual({ count: 1, totalPaise: 1_000_000 });
    expect(result.undatedReceivables).toEqual({ count: 1, totalPaise: 250_000 });
    expect(result.warnings.map(item => item.id)).toEqual(
      expect.arrayContaining(["receipts-late", "receipts-undated"])
    );
  });

  it("counts recurring occurrences in the window and not twice", () => {
    const entry = recurring();
    const handled = tx({
      type: "expense",
      amount: 5000,
      date: "2026-06-20",
      id: occurrenceTransactionId(entry.id, "2026-06-20"),
      recurringId: entry.id,
      recurringDueDate: "2026-06-20"
    });

    const open = run(input({ recurringEntries: [entry] }), "90d");
    const done = run(input({ transactions: [handled], recurringEntries: [entry] }), "90d");

    // 20 Jun, 20 Jul, 20 Aug, 20 Sep fall inside 90 days from 15 Jun.
    expect(open.recurringExpensesPaise).toBe(3 * 500_000);
    // The June one already has a transaction, so it is not forecast again.
    expect(done.recurringExpensesPaise).toBe(2 * 500_000);
  });

  it("skips paused and completed recurring entries", () => {
    const result = run(
      input({
        recurringEntries: [recurring({ status: "paused" }), recurring({ id: "r2", nextDueDate: "" })]
      })
    );

    expect(result.recurringExpensesPaise).toBe(0);
  });

  it("counts a recurring entry that is already due today and flags it", () => {
    const result = run(input({ recurringEntries: [recurring({ startDate: "2026-06-10", nextDueDate: "2026-06-10" })] }), "7d");
    const first = result.items[0];

    expect(first.date).toBe(TODAY);
    expect(first.dueDate).toBe("2026-06-10");
    expect(result.lateRecurringCount).toBe(1);
  });

  it("warns, with its basis, when the balance goes negative", () => {
    const result = run(
      input({
        transactions: [tx({ type: "income", amount: 3000, date: "2026-06-01" })],
        recurringEntries: [recurring()]
      })
    );

    const warning = result.warnings.find(item => item.id === "negative-balance");

    expect(result.lowest).toEqual({ date: "2026-06-20", balancePaise: -200_000 });
    expect(warning?.severity).toBe("critical");
    expect(warning?.basis).toMatch(/Balance today/);
  });

  it("flags one large payment", () => {
    const result = run(
      input({
        transactions: [tx({ type: "income", amount: 40000, date: "2026-06-01" })],
        recurringEntries: [recurring({ amount: 15000 })]
      })
    );

    expect(result.warnings.some(item => item.id.startsWith("high-payment"))).toBe(true);
  });

  it("opens a later window from the projected balance", () => {
    const window = forecastWindow("custom", TODAY, { from: "2026-06-25", to: "2026-07-05" });

    if (!window) throw new Error("window");

    const result = buildForecast(
      input({
        transactions: [tx({ type: "income", amount: 10000, date: "2026-06-01" })],
        recurringEntries: [recurring()]
      }),
      { window, today: TODAY }
    );

    // 20 Jun rent (5,000) lands before the window starts.
    expect(result.currentBalancePaise).toBe(1_000_000);
    expect(result.openingPaise).toBe(500_000);
    expect(result.closingPaise).toBe(500_000);
  });

  it("separates unpaid team amounts and leaves them out of the closing balance", () => {
    const event: CashDistribution = {
      id: "e1",
      eventName: "Wedding",
      eventAttendedDate: "2026-06-01",
      members: [
        {
          id: "m1",
          teamMemberId: "tm1",
          memberName: "Ravi",
          allocatedAmount: 3000,
          payments: [{ id: "pay", amount: 1000, paidDate: "2026-06-02", createdAt: 1 }]
        }
      ],
      createdAt: 1,
      updatedAt: 1
    };

    const result = run(input({ cashDistributions: [event] }));

    expect(result.teamObligations).toEqual({ eventCount: 1, unpaidPaise: 200_000 });
    expect(result.closingPaise).toBe(0);
  });

  it("offers a usual-spending estimate only with enough history", () => {
    const few = run(input({ transactions: [tx({ type: "expense", amount: 100, date: "2026-06-10" })] }));

    expect(few.estimate.available).toBe(false);
    expect(few.estimate.reason).toMatch(/at least/);
    expect(few.estimatedSpendPaise).toBe(0);

    const history = [
      tx({ type: "income", amount: 90000, date: "2026-04-01" }),
      ...[10, 20, 30, 40, 50, 60].map(back =>
        tx({ type: "expense", amount: 600, date: `2026-05-${String(31 - back / 10).padStart(2, "0")}` })
      )
    ];
    const enough = run(input({ transactions: history }), "7d");

    expect(enough.estimate.available).toBe(true);
    expect(enough.estimate.dailyPaise).toBeGreaterThan(0);
    // Known-only closing is untouched; the estimate is shown separately.
    expect(enough.closingPaise).toBe(enough.openingPaise);
    expect(enough.closingWithEstimatePaise).toBe(enough.closingPaise - enough.estimatedSpendPaise);
  });

  it("compares the same number of recorded days before today", () => {
    const result = run(
      input({
        transactions: [
          tx({ type: "income", amount: 1000, date: "2026-06-10" }),
          tx({ type: "expense", amount: 400, date: "2026-06-12" }),
          tx({ type: "income", amount: 9999, date: "2026-05-01" })
        ]
      }),
      "7d"
    );

    expect(result.comparison.actual).toMatchObject({
      from: "2026-06-08",
      to: "2026-06-14",
      incomePaise: 100_000,
      expensePaise: 40_000,
      netPaise: 60_000,
      hasData: true
    });
  });

  it("groups a short window by week and a long one by month", () => {
    const week = run(input({ recurringEntries: [recurring()] }), "30d");
    const long = run(input({ recurringEntries: [recurring()] }), "6m");

    expect(week.buckets[0].granularity).toBe("week");
    expect(long.buckets[0].granularity).toBe("month");
    expect(long.monthEnd.length).toBe(7);
  });
});
