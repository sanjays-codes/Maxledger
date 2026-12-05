import { describe, expect, it } from "vitest";
import type { CashDistribution, PendingPayment, Transaction } from "../types";
import { compareEvents, eventProfit, linkablePayments, setPaymentLink } from "./eventProfit";

const event = (paid: number[], allocated = 0): CashDistribution => ({
  id: "e1",
  eventName: "Wedding",
  eventAttendedDate: "2026-11-10",
  members: [
    {
      id: "m1",
      teamMemberId: "tm1",
      memberName: "Ravi",
      allocatedAmount: allocated || paid.reduce((a, b) => a + b, 0),
      payments: paid.map((amount, index) => ({ id: `d${index}`, amount, paidDate: "2026-11-11", createdAt: 0 }))
    }
  ],
  createdAt: 0,
  updatedAt: 0
});

let n = 0;
const payment = (over: Partial<PendingPayment>, received: number[] = []): PendingPayment => ({
  id: `p${++n}`,
  customerName: "Asha",
  expectedAmount: 10000,
  expectedDate: "",
  status: "pending",
  distributionId: "e1",
  receipts: received.map((amount, index) => ({ id: `r${n}-${index}`, amount, receivedDate: "2026-11-12", method: "UPI" })),
  createdAt: 0,
  updatedAt: 0,
  ...over
});

describe("eventProfit", () => {
  it("is all zero for an event with nothing linked", () => {
    const result = eventProfit(event([]), []);

    expect(result.linkedCount).toBe(0);
    expect(result.revenue).toBe(0);
    expect(result.margin).toBeNull();
    expect(result.collectedPercent).toBeNull();
  });

  it("profit is money received minus team paid", () => {
    const result = eventProfit(event([2000, 1000.5]), [payment({}, [6000, 1000.25])]);

    expect(result.revenue).toBe(7000.25);
    expect(result.teamPaid).toBe(3000.5);
    expect(result.profit).toBe(3999.75);
    expect(result.margin).toBeCloseTo(57.14, 1);
  });

  it("keeps unpaid customer money and unpaid team money out of profit", () => {
    const result = eventProfit(event([1000], 4000), [payment({ expectedAmount: 10000 }, [3000])]);

    expect(result.profit).toBe(2000);
    expect(result.outstanding).toBe(7000);
    expect(result.expected).toBe(10000);
    expect(result.teamUnpaid).toBe(3000);
    expect(result.collectedPercent).toBe(30);
  });

  it("ignores payments linked to other events or to none", () => {
    const result = eventProfit(event([]), [payment({ distributionId: "e2" }, [500]), payment({ distributionId: undefined }, [500])]);

    expect(result.linkedCount).toBe(0);
    expect(result.revenue).toBe(0);
  });

  it("keeps received money from a cancelled payment but drops it from expected and outstanding", () => {
    const result = eventProfit(event([]), [payment({ status: "cancelled" }, [2000]), payment({ expectedAmount: 5000 }, [1000])]);

    expect(result.revenue).toBe(3000);
    expect(result.expected).toBe(5000);
    expect(result.outstanding).toBe(4000);
  });

  it("shows a loss as negative profit", () => {
    expect(eventProfit(event([3000]), [payment({}, [1000])]).profit).toBe(-2000);
  });

  it("never reports more than 100% collected", () => {
    expect(eventProfit(event([]), [payment({ expectedAmount: 1000 }, [1000])]).collectedPercent).toBe(100);
  });
});

describe("linking", () => {
  it("offers only unlinked, uncancelled payments", () => {
    const list = [payment({ distributionId: undefined }), payment({}), payment({ distributionId: undefined, status: "cancelled" })];

    expect(linkablePayments(list)).toEqual([list[0]]);
  });

  it("links and unlinks without touching receipts or amounts", () => {
    const original = payment({ distributionId: undefined }, [500]);
    const linked = setPaymentLink([original], original.id, "e1", 99);

    expect(linked[0].distributionId).toBe("e1");
    expect(linked[0].updatedAt).toBe(99);
    expect(linked[0].receipts).toEqual(original.receipts);

    expect(setPaymentLink(linked, original.id, null, 100)[0].distributionId).toBeUndefined();
  });
});

const spend = (amount: number, distributionId?: string, type: Transaction["type"] = "expense"): Transaction => ({
  id: `x${++n}`,
  title: "Venue",
  amount,
  category: "Venue",
  type,
  date: "2026-11-09",
  distributionId,
  createdAt: 0,
  updatedAt: 0
});

describe("event expenses", () => {
  it("subtracts linked expenses from profit", () => {
    const result = eventProfit(event([1000]), [payment({}, [5000])], [spend(800.5, "e1"), spend(200, "e1")]);

    expect(result.otherExpenses).toBe(1000.5);
    expect(result.profit).toBe(2999.5);
  });

  it("ignores expenses of other events, unlinked expenses and income", () => {
    const result = eventProfit(event([]), [payment({}, [5000])], [spend(300, "e2"), spend(300), spend(300, "e1", "income")]);

    expect(result.otherExpenses).toBe(0);
    expect(result.profit).toBe(5000);
  });
});

describe("compareEvents", () => {
  it("lists events with data, newest first, and skips empty ones", () => {
    const older = { ...event([500]), id: "e0", eventAttendedDate: "2026-10-01" };
    const empty = { ...event([]), id: "e9", eventAttendedDate: "2026-12-01" };
    const rows = compareEvents([older, event([1000]), empty], [payment({}, [4000]), payment({ distributionId: "e0" }, [2000])], []);

    expect(rows.map(row => row.event.id)).toEqual(["e1", "e0"]);
    expect(rows[1].profit).toBe(1500);
  });
});
