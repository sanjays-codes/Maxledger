import { describe, expect, it } from "vitest";
import type { Budget, PendingPayment, RecurringEntry, Transaction } from "../types";
import { buildRecommendations, median, monthLabel, type RecommendationInput } from "./recommendations";

const TODAY = "2026-12-15";
let counter = 0;

const tx = (type: Transaction["type"], date: string, amount: number, category: string, title = ""): Transaction => ({
  id: `t${++counter}`,
  title,
  amount,
  category,
  type,
  date,
  createdAt: 0,
  updatedAt: 0
});
const income = (date: string, amount: number, category = "Salary") => tx("income", date, amount, category);
const expense = (date: string, amount: number, category = "Food", title = "") => tx("expense", date, amount, category, title);

const pending = (over: Partial<PendingPayment>): PendingPayment => ({
  id: `p${++counter}`,
  customerName: "Asha",
  expectedAmount: 1000,
  expectedDate: "2026-12-01",
  status: "pending",
  receipts: [],
  createdAt: 0,
  updatedAt: 0,
  ...over
});

const recurring = (over: Partial<RecurringEntry>): RecurringEntry => ({
  id: `r${++counter}`,
  name: "Rent",
  type: "expense",
  amount: 1000,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-01-01",
  mode: "manual",
  status: "active",
  nextDueDate: "2026-12-18",
  createdAt: 0,
  updatedAt: 0,
  ...over
});

const run = (over: Partial<RecommendationInput> = {}) =>
  buildRecommendations({ transactions: [], pendingPayments: [], budgets: [], recurringEntries: [], ...over }, TODAY);

const find = (list: ReturnType<typeof run>, id: string) => list.find(item => item.id === id);

const budget = (category: string, amount: number, month = "2026-12"): Budget => ({
  id: `b${++counter}`,
  category,
  amount,
  month
});

describe("empty and tiny data", () => {
  it("gives nothing for an empty database", () => {
    expect(run()).toEqual([]);
  });

  it("stays quiet with a single small transaction", () => {
    expect(run({ transactions: [income("2026-12-02", 500)] })).toEqual([]);
  });

  it("ignores transactions dated after today", () => {
    expect(run({ transactions: [income("2026-12-02", 1000), expense("2027-01-01", 5000)] })).toEqual([]);
  });
});

describe("expenses over income", () => {
  it("reports the shortfall for this month so far", () => {
    const rec = find(run({ transactions: [income("2026-12-02", 1000), expense("2026-12-05", 1500)] }), "expenses-over-income");

    expect(rec?.amount).toBe(500);
    expect(rec?.tone).toBe("watch");
    expect(rec?.generatedOn).toBe(TODAY);
    expect(rec?.method.length).toBeGreaterThan(10);
  });

  it("is silent when income covers expenses", () => {
    expect(find(run({ transactions: [income("2026-12-02", 2000), expense("2026-12-05", 1500)] }), "expenses-over-income")).toBeUndefined();
  });

  it("never counts a pending payment as income", () => {
    const list = run({
      transactions: [expense("2026-12-05", 1500)],
      pendingPayments: [pending({ expectedAmount: 9000, expectedDate: "2027-01-10" })]
    });

    expect(find(list, "expenses-over-income")?.amount).toBe(1500);
  });

  it("keeps paise exact", () => {
    const rec = find(run({ transactions: [income("2026-12-02", 1000), expense("2026-12-05", 1000.1), expense("2026-12-06", 500.2)] }), "expenses-over-income");

    expect(rec?.amount).toBe(500.3);
  });
});

describe("category increases", () => {
  it("flags a category that rose against the same days last month", () => {
    const rec = find(run({ transactions: [expense("2026-11-05", 1000), expense("2026-12-05", 2000)] }), "category-rise:Food");

    expect(rec?.amount).toBe(1000);
    expect(rec?.comparison).toContain("November 2026");
  });

  it("ignores last month's spending after the 15th", () => {
    expect(find(run({ transactions: [expense("2026-11-25", 5000), expense("2026-12-05", 2000)] }), "category-rise:Food")?.amount).toBe(2000);
  });

  it("ignores small rises", () => {
    expect(find(run({ transactions: [expense("2026-11-05", 1000), expense("2026-12-05", 1300)] }), "category-rise:Food")).toBeUndefined();
  });
});

describe("unusual expenses", () => {
  const history = ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-11-20"].map(date => expense(date, 200));

  it("flags an expense far above the category median", () => {
    const rec = find(run({ transactions: [...history, expense("2026-12-10", 1000, "Food", "Party")] }), "unusual-expense:t" + counter);

    expect(rec?.amount).toBe(1000);
    expect(rec?.explanation).toContain("Party");
  });

  it("needs enough history", () => {
    const list = run({ transactions: [...history.slice(1), expense("2026-12-10", 1000)] });

    expect(list.some(item => item.id.startsWith("unusual-expense"))).toBe(false);
  });

  it("ignores expenses under the minimum amount", () => {
    const small = ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-11-20"].map(date => expense(date, 50));

    expect(run({ transactions: [...small, expense("2026-12-10", 400)] }).some(item => item.id.startsWith("unusual-expense"))).toBe(false);
  });

  it("does not flag old expenses", () => {
    expect(run({ transactions: [...history, expense("2026-10-30", 1000)] }).some(item => item.id.startsWith("unusual-expense"))).toBe(false);
  });
});

describe("budgets", () => {
  it("warns when a budget is nearly used", () => {
    const rec = find(run({ transactions: [expense("2026-12-03", 850)], budgets: [budget("Food", 1000)] }), "budget:Food");

    expect(rec?.amount).toBe(150);
    expect(rec?.title).toContain("nearly");
  });

  it("reports an overspend", () => {
    const rec = find(run({ transactions: [expense("2026-12-03", 1200)], budgets: [budget("Food", 1000)] }), "budget:Food");

    expect(rec?.amount).toBe(200);
    expect(rec?.title).toContain("over budget");
  });

  it("ignores other months and comfortable budgets", () => {
    const list = run({
      transactions: [expense("2026-12-03", 500)],
      budgets: [budget("Food", 1000), budget("Travel", 100, "2026-11")]
    });

    expect(list.some(item => item.id.startsWith("budget:"))).toBe(false);
  });

  it("treats a budget with no month as this month", () => {
    expect(find(run({ transactions: [expense("2026-12-03", 900)], budgets: [budget("Food", 1000, "")] }), "budget:Food")).toBeDefined();
  });
});

describe("pending receipts", () => {
  it("reports the money still to collect on overdue payments", () => {
    const list = run({
      pendingPayments: [
        pending({ receipts: [{ id: "x", amount: 400, receivedDate: "2026-12-05", method: "UPI" }] }),
        pending({ expectedAmount: 500, expectedDate: "2026-12-10" })
      ]
    });

    expect(find(list, "receipts-overdue")?.amount).toBe(1100);
    expect(find(list, "receipts-long-outstanding")).toBeUndefined();
  });

  it("separates payments waiting over 30 days", () => {
    const list = run({ pendingPayments: [pending({ expectedDate: "2026-10-01" }), pending({ expectedDate: "2026-12-10", expectedAmount: 200 })] });

    expect(find(list, "receipts-overdue")?.amount).toBe(1200);
    expect(find(list, "receipts-long-outstanding")?.amount).toBe(1000);
  });

  it("skips paid, cancelled, undated and future payments", () => {
    const list = run({
      pendingPayments: [
        pending({ receipts: [{ id: "x", amount: 1000, receivedDate: "2026-12-02", method: "UPI" }] }),
        pending({ status: "cancelled" }),
        pending({ expectedDate: "" }),
        pending({ expectedDate: "2026-12-20" })
      ]
    });

    expect(list).toEqual([]);
  });
});

describe("upcoming recurring payments", () => {
  it("groups active expenses due within a week", () => {
    const rec = find(
      run({ recurringEntries: [recurring({ amount: 1000 }), recurring({ name: "Internet", amount: 500.5, nextDueDate: "2026-12-22" })] }),
      "upcoming-obligations"
    );

    expect(rec?.amount).toBe(1500.5);
  });

  it("ignores paused, income and far-off entries, and a single entry", () => {
    expect(
      find(
        run({
          recurringEntries: [
            recurring({ status: "paused" }),
            recurring({ type: "income" }),
            recurring({ nextDueDate: "2026-12-30" }),
            recurring({})
          ]
        }),
        "upcoming-obligations"
      )
    ).toBeUndefined();
  });
});

describe("spending concentration", () => {
  it("flags one category above half of this month's spending", () => {
    const rec = find(
      run({ transactions: [expense("2026-12-02", 3000, "Rent"), expense("2026-12-03", 500), expense("2026-12-04", 500, "Fuel")] }),
      "spending-concentration"
    );

    expect(rec?.amount).toBe(3000);
    expect(rec?.title).toContain("Rent");
  });

  it("needs several categories and enough spending", () => {
    expect(find(run({ transactions: [expense("2026-12-02", 900), expense("2026-12-03", 40, "Fuel"), expense("2026-12-04", 40, "Fuel")] }), "spending-concentration")).toBeUndefined();
    expect(find(run({ transactions: [expense("2026-12-02", 600), expense("2026-12-03", 600), expense("2026-12-04", 600)] }), "spending-concentration")).toBeUndefined();
  });
});

describe("income consistency", () => {
  const months = ["2026-08-05", "2026-09-05", "2026-10-05", "2026-11-05"];

  it("recognises steady income", () => {
    const rec = find(run({ transactions: months.map(date => income(date, 1000)) }), "income-consistency");

    expect(rec?.tone).toBe("good");
    expect(rec?.amount).toBe(0);
  });

  it("recognises very uneven income and names the highest and lowest months", () => {
    const rec = find(run({ transactions: months.map((date, index) => income(date, index % 2 === 0 ? 100 : 5000)) }), "income-consistency");

    expect(rec?.tone).toBe("info");
    expect(rec?.amount).toBe(4900);
    expect(rec?.explanation).toContain("September 2026");
  });

  it("stays quiet for moderate variation", () => {
    expect(find(run({ transactions: months.map((date, index) => income(date, index % 2 === 0 ? 1000 : 1500)) }), "income-consistency")).toBeUndefined();
  });

  it("needs three full months", () => {
    expect(find(run({ transactions: months.slice(2).map(date => income(date, 1000)) }), "income-consistency")).toBeUndefined();
  });
});

describe("savings rate", () => {
  it("warns when little was kept", () => {
    const rec = find(run({ transactions: [income("2026-11-05", 10000), expense("2026-11-10", 9500)] }), "savings-rate");

    expect(rec?.tone).toBe("watch");
    expect(rec?.amount).toBe(500);
  });

  it("notes a healthy rate", () => {
    const rec = find(run({ transactions: [income("2026-11-05", 10000), expense("2026-11-10", 7000)] }), "savings-rate");

    expect(rec?.tone).toBe("good");
    expect(rec?.amount).toBe(3000);
  });

  it("stays quiet in the middle and with no income", () => {
    expect(find(run({ transactions: [income("2026-11-05", 10000), expense("2026-11-10", 8500)] }), "savings-rate")).toBeUndefined();
    expect(find(run({ transactions: [expense("2026-11-10", 500)] }), "savings-rate")).toBeUndefined();
  });
});

describe("ordering and helpers", () => {
  it("lists items needing attention first", () => {
    const list = run({
      transactions: [income("2026-11-05", 10000), expense("2026-11-10", 7000)],
      pendingPayments: [pending({})]
    });

    expect(list.map(item => item.tone)).toEqual(["watch", "good"]);
  });

  it("finds medians", () => {
    expect(median([])).toBe(0);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it("names months", () => {
    expect(monthLabel("2026-01")).toBe("January 2026");
  });
});
