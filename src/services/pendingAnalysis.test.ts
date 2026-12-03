import { describe, expect, it } from "vitest";
import type { PendingPayment } from "../types";
import { analyzePending } from "./pendingAnalysis";
import { summarizePending } from "./pendingSummary";

const TODAY = "2026-12-03";

const pay = (
  id: string,
  customerName: string,
  expectedAmount: number,
  expectedDate: string,
  received: number[] = [],
  status: PendingPayment["status"] = "pending"
): PendingPayment => ({
  id, customerName, expectedAmount, expectedDate, status,
  receipts: received.map((amount, i) => ({ id: `${id}${i}`, amount, receivedDate: TODAY, method: "Cash" })),
  createdAt: 0, updatedAt: 0
});

describe("analyzePending", () => {
  it("handles no payments", () => {
    const a = analyzePending([], TODAY);
    expect(a.statuses).toEqual([]);
    expect(a.customers).toEqual([]);
    expect(a.outstanding).toBe(0);
  });

  it("splits overdue, upcoming, undated, paid and cancelled correctly", () => {
    const list = [
      pay("1", "Asha", 1000, "2026-11-20"),            // overdue
      pay("2", "Asha", 500.5, "2026-12-10"),           // upcoming
      pay("3", "Ravi", 700, "", [200]),                // partially paid, no date
      pay("4", "Ravi", 300, "2026-12-01", [300]),      // paid
      pay("5", "Meena", 900, "2026-12-20", [], "cancelled")
    ];
    const a = analyzePending(list, TODAY);

    expect(a.overdueAmount).toBe(1000);
    expect(a.upcomingAmount).toBe(500.5);
    expect(a.undatedAmount).toBe(500);
    expect(a.outstanding).toBe(2000.5);
    expect(a.expected).toBe(2500.5);            // cancelled excluded
    expect(a.received).toBe(500);
    expect(a.statuses.map(s => [s.key, s.count])).toEqual([
      ["overdue", 1], ["pending", 1], ["partially_paid", 1], ["paid", 1], ["cancelled", 1]
    ]);
    expect(a.statuses.find(s => s.key === "paid")?.remaining).toBe(0);
    expect(a.statuses.find(s => s.key === "cancelled")?.remaining).toBe(0);
    expect(a.customers.map(c => [c.name, c.remaining])).toEqual([["Asha", 1500.5], ["Ravi", 500]]);
    expect(a.customers[0].nextDate).toBe("2026-11-20");
  });

  it("agrees with the existing pending summary", () => {
    const list = [pay("1", "A", 100.1, "2026-11-01"), pay("2", "B", 0.2, "2026-12-30", [0.1])];
    const a = analyzePending(list, TODAY);
    const s = summarizePending(list, TODAY);
    expect(a.outstanding).toBe(s.outstanding);
    expect(a.overdueAmount).toBe(s.overdueAmount);
  });
});
