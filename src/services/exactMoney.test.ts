import { describe, expect, it } from "vitest";
import type { CashDistribution, DistributionMember, PendingPayment } from "../types";
import {
  eventAllocated,
  eventPaid,
  eventPending,
  eventStatus,
  memberPaid,
  memberPending,
  memberStatus
} from "./distributionMath";
import { outstandingAmount, receivedTotal, remainingAmount } from "./pendingMath";
import { calculateTotals } from "./totals";

function member(allocated: number, paid: number[]): DistributionMember {
  return {
    id: "m",
    teamMemberId: "t",
    memberName: "Member",
    allocatedAmount: allocated,
    payments: paid.map((amount, index) => ({
      id: `p${index}`,
      amount,
      paidDate: "2026-11-01",
      createdAt: index
    }))
  };
}

const event = (members: DistributionMember[]): CashDistribution => ({
  id: "e",
  eventName: "Event",
  eventAttendedDate: "2026-11-01",
  members,
  createdAt: 1,
  updatedAt: 1
});

describe("cash distribution totals are exact", () => {
  it("shows a member as fully paid after payments of 0.1 and 0.2 against 0.3", () => {
    const m = member(0.3, [0.1, 0.2]);

    expect(memberPaid(m)).toBe(0.3);
    expect(memberPending(m)).toBe(0);
    expect(memberStatus(m)).toBe("paid");
  });

  it("leaves no fake balance after many small payments", () => {
    const m = member(100, Array.from({ length: 1000 }, () => 0.1));

    expect(memberPending(m)).toBe(0);
    expect(memberStatus(m)).toBe("paid");
  });

  it("still shows one paisa as unpaid", () => {
    const m = member(100, [99.99]);

    expect(memberPending(m)).toBe(0.01);
    expect(memberStatus(m)).toBe("partial");
  });

  it("adds an event's allocated, paid and pending amounts exactly", () => {
    const e = event([member(0.1, [0.1]), member(0.2, [0.05]), member(0.3, [])]);

    expect(eventAllocated(e)).toBe(0.6);
    expect(eventPaid(e)).toBe(0.15);
    expect(eventPending(e)).toBe(0.45);
    expect(eventStatus(e)).toBe("partial");
  });

  it("marks an event paid when every member is settled", () => {
    expect(eventStatus(event([member(0.3, [0.1, 0.2]), member(1.1, [1.1])]))).toBe("paid");
  });
});

describe("totals are exact", () => {
  it("adds income and expenses without drift", () => {
    const totals = calculateTotals([
      { type: "income", amount: 0.1 },
      { type: "income", amount: 0.2 },
      { type: "expense", amount: 0.3 }
    ]);

    expect(totals.income).toBe(0.3);
    expect(totals.expenses).toBe(0.3);
    expect(totals.savings).toBe(0);
    expect(totals.savingsRate).toBe(0);
  });

  it("gives a savings rate from the exact figures", () => {
    const totals = calculateTotals([
      { type: "income", amount: 200 },
      { type: "expense", amount: 50 }
    ]);

    expect(totals.savings).toBe(150);
    expect(totals.savingsRate).toBe(75);
  });
});

describe("pending payment amounts are exact", () => {
  const pending = (expected: number, received: number[]): PendingPayment => ({
    id: "p",
    customerName: "Customer",
    expectedAmount: expected,
    expectedDate: "",
    status: "pending",
    receipts: received.map((amount, index) => ({
      id: `r${index}`,
      amount,
      receivedDate: "2026-11-01",
      method: "Cash"
    })),
    createdAt: 1,
    updatedAt: 1
  });

  it("settles a payment received in awkward parts", () => {
    const payment = pending(0.3, [0.1, 0.2]);

    expect(receivedTotal(payment)).toBe(0.3);
    expect(remainingAmount(payment)).toBe(0);
  });

  it("adds outstanding amounts exactly", () => {
    expect(outstandingAmount([pending(0.1, []), pending(0.2, [])])).toBe(0.3);
  });
});
