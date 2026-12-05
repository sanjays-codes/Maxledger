import { describe, expect, it } from "vitest";
import { buildInsights } from "./insightsExtra";
import type { PendingPayment, Transaction } from "../types";

const TODAY = "2026-12-05";
let n = 0;
const tx = (
  type: Transaction["type"],
  amount: number,
  date: string,
  category = "General",
  title = "Item"
): Transaction => ({
  id: `t${n++}`,
  title,
  amount,
  category,
  type,
  date,
  createdAt: 1,
  updatedAt: 1
});
const pending = (over: Partial<PendingPayment> = {}): PendingPayment => ({
  id: `p${n++}`,
  customerName: "A",
  expectedAmount: 1000,
  expectedDate: "2026-12-20",
  status: "pending",
  receipts: [],
  createdAt: 1,
  updatedAt: 1,
  ...over
});
const run = (transactions: Transaction[], pendingPayments: PendingPayment[] = []) =>
  buildInsights({ transactions, pendingPayments, budgets: [] }, TODAY);
const ids = (list: { id: string }[]) => list.map(item => item.id);

describe("extra insights", () => {
  it("says nothing with no data", () => {
    expect(run([])).toEqual([]);
  });

  it("finds the top category of the last full month", () => {
    const list = run([
      tx("expense", 3000, "2026-11-03", "Rent"),
      tx("expense", 500, "2026-11-04", "Food"),
      tx("expense", 9999, "2026-12-01", "Travel")
    ]);
    const item = list.find(row => row.id === "top-category");

    expect(item?.amount).toBe(3000);
    expect(item?.title).toContain("Rent");
    expect(item?.comparison).toContain("November 2026");
  });

  it("needs five repeats for a frequent expense", () => {
    const few = run(
      Array.from({ length: 4 }, () => tx("expense", 50, "2026-11-20", "Food", "Tea"))
    );
    const many = run(
      Array.from({ length: 5 }, () => tx("expense", 50, "2026-11-20", "Food", "Tea"))
    );

    expect(ids(few)).not.toContain("frequent-expense");
    expect(many.find(row => row.id === "frequent-expense")?.amount).toBe(250);
  });

  it("finds the largest recent expense only with enough entries", () => {
    expect(
      ids(run([tx("expense", 100, "2026-12-01"), tx("expense", 200, "2026-12-02")]))
    ).not.toContain("largest-expense");

    const list = run([
      tx("expense", 100, "2026-12-01"),
      tx("expense", 900, "2026-12-02"),
      tx("expense", 200, "2026-12-03")
    ]);

    expect(list.find(row => row.id === "largest-expense")?.amount).toBe(900);
  });

  it("reports an income rise between full months, exactly", () => {
    const list = run([
      tx("income", 10000, "2026-10-05"),
      tx("income", 12500.5, "2026-11-05")
    ]);
    const item = list.find(row => row.id === "income-trend");

    expect(item?.amount).toBe(2500.5);
    expect(item?.tone).toBe("good");
  });

  it("detects three falling savings rates but not a mixed pattern", () => {
    const falling = run([
      tx("income", 10000, "2026-09-02"),
      tx("expense", 2000, "2026-09-03"),
      tx("income", 10000, "2026-10-02"),
      tx("expense", 5000, "2026-10-03"),
      tx("income", 10000, "2026-11-02"),
      tx("expense", 8000, "2026-11-03")
    ]);
    const mixed = run([
      tx("income", 10000, "2026-09-02"),
      tx("expense", 2000, "2026-09-03"),
      tx("income", 10000, "2026-10-02"),
      tx("expense", 9000, "2026-10-03"),
      tx("income", 10000, "2026-11-02"),
      tx("expense", 5000, "2026-11-03")
    ]);

    expect(falling.find(row => row.id === "savings-trend")?.tone).toBe("watch");
    expect(ids(mixed)).not.toContain("savings-trend");
  });

  it("totals only open pending money, remaining part for part-paid", () => {
    const list = run(
      [],
      [
        pending({ expectedAmount: 1000 }),
        pending({
          expectedAmount: 1000,
          status: "partially_paid",
          receipts: [{ id: "r", amount: 400, receivedDate: "2026-12-01", method: "UPI" }]
        }),
        pending({ expectedAmount: 5000, status: "cancelled" }),
        pending({
          expectedAmount: 5000,
          status: "paid",
          receipts: [
            { id: "r2", amount: 5000, receivedDate: "2026-12-01", method: "UPI" }
          ]
        })
      ]
    );

    expect(list.find(row => row.id === "pending-total")?.amount).toBe(1600);
  });

  it("gives every insight the required fields", () => {
    const list = run(
      [
        tx("income", 10000, "2026-10-05", "Shows"),
        tx("income", 12000, "2026-11-05", "Shows"),
        tx("income", 500, "2026-11-06", "Gifts"),
        tx("expense", 3000, "2026-11-03", "Rent"),
        tx("expense", 500, "2026-11-04", "Food")
      ],
      [pending()]
    );

    expect(list.length).toBeGreaterThan(0);
    for (const item of list) {
      expect(
        item.title && item.explanation && item.comparison && item.method
      ).toBeTruthy();
      expect(item.generatedOn).toBe(TODAY);
    }
  });
});
