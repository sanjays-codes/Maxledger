import { describe, expect, it } from "vitest";
import type {
  AppData,
  CashDistribution,
  DistributionMember,
  DistributionPayment
} from "../types";
import {
  distributionPaymentIds,
  mergeCashDistributions,
  mergeData
} from "./dataMerge";
import { revertDelete } from "./undo";

function pay(
  id: string,
  amount: number,
  paidDate: string,
  createdAt = 1
): DistributionPayment {
  return { id, amount, paidDate, createdAt };
}

function mem(
  id: string,
  payments: DistributionPayment[] = [],
  overrides: Partial<DistributionMember> = {}
): DistributionMember {
  return {
    id,
    teamMemberId: `t-${id}`,
    memberName: `Member ${id}`,
    allocatedAmount: 1000,
    payments,
    ...overrides
  };
}

function ev(
  id: string,
  updatedAt: number,
  members: DistributionMember[],
  overrides: Partial<CashDistribution> = {}
): CashDistribution {
  return {
    id,
    eventName: `Event ${id}`,
    eventAttendedDate: "2026-11-01",
    members,
    createdAt: 1,
    updatedAt,
    ...overrides
  };
}

function data(overrides: Partial<AppData> = {}): AppData {
  return {
    transactions: [],
    pendingPayments: [],
    categories: [],
    accounts: [],
    budgets: [],
    teamMembers: [],
    cashDistributions: [],
    deletedTransactionIds: [],
    ...overrides
  };
}

const paymentIds = (events: CashDistribution[]) => distributionPaymentIds(events).sort();

const total = (events: CashDistribution[]) =>
  events
    .flatMap(item => item.members.flatMap(m => m.payments))
    .reduce((sum, p) => sum + p.amount, 0);

const withEvents = (events: CashDistribution[], deleted: string[] = []) =>
  data({ cashDistributions: events, deletedTransactionIds: deleted });

describe("mergeCashDistributions", () => {
  it("keeps a payment recorded on each device for the same member", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [pay("p-a", 300, "2026-11-05")])])],
      [ev("e1", 20, [mem("m1", [pay("p-b", 200, "2026-11-06")])])]
    );

    expect(merged).toHaveLength(1);
    expect(paymentIds(merged)).toEqual(["p-a", "p-b"]);
    expect(total(merged)).toBe(500);
  });

  it("keeps payments added to different members on each device", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [pay("p-a", 300, "2026-11-05")]), mem("m2")])],
      [ev("e1", 20, [mem("m1"), mem("m2", [pay("p-b", 200, "2026-11-06")])])]
    );

    expect(paymentIds(merged)).toEqual(["p-a", "p-b"]);
  });

  it("does not depend on which device is the local one", () => {
    const a = ev("e1", 10, [mem("m1", [pay("p-a", 300, "2026-11-05")])]);
    const b = ev("e1", 20, [mem("m1", [pay("p-b", 200, "2026-11-06")])]);

    expect(total(mergeCashDistributions([a], [b]))).toBe(500);
    expect(total(mergeCashDistributions([b], [a]))).toBe(500);
  });

  it("counts a payment that exists on both sides only once", () => {
    const shared = pay("p-1", 400, "2026-11-05");
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [shared])])],
      [ev("e1", 20, [mem("m1", [shared])])]
    );

    expect(merged[0].members[0].payments).toHaveLength(1);
    expect(total(merged)).toBe(400);
  });

  it("keeps two separate payments of the same amount that have different ids", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [pay("p-a", 250, "2026-11-05")])])],
      [ev("e1", 20, [mem("m1", [pay("p-b", 250, "2026-11-05")])])]
    );

    expect(total(merged)).toBe(500);
  });

  it("takes the event's own fields and member list from the newer copy", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [], { allocatedAmount: 800 })], { eventName: "Old" })],
      [ev("e1", 20, [mem("m1", [], { allocatedAmount: 900 })], { eventName: "New" })]
    );

    expect(merged[0].eventName).toBe("New");
    expect(merged[0].members[0].allocatedAmount).toBe(900);
  });

  it("lists payments oldest first on every device", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [pay("late", 1, "2026-11-20")])])],
      [ev("e1", 20, [mem("m1", [pay("early", 1, "2026-11-02")])])]
    );

    expect(merged[0].members[0].payments.map(item => item.id)).toEqual(["early", "late"]);
  });

  it("uses the newest update time for the merged event", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 30, [mem("m1")])],
      [ev("e1", 20, [mem("m1")])]
    );

    expect(merged[0].updatedAt).toBe(30);
  });

  it("keeps events that exist on only one side", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 10, [mem("m1", [pay("p-a", 100, "2026-11-05")])])],
      [ev("e2", 10, [mem("m1", [pay("p-b", 100, "2026-11-05")])])]
    );

    expect(merged.map(item => item.id).sort()).toEqual(["e1", "e2"]);
    expect(paymentIds(merged)).toEqual(["p-a", "p-b"]);
  });

  it("drops payments that were deleted so a stale device cannot bring them back", () => {
    const merged = mergeCashDistributions(
      [ev("e1", 20, [mem("m1", [pay("keep", 100, "2026-11-05")])])],
      [
        ev("e1", 10, [
          mem("m1", [pay("keep", 100, "2026-11-05"), pay("gone", 50, "2026-11-04")])
        ])
      ],
      new Set(["gone"])
    );

    expect(paymentIds(merged)).toEqual(["keep"]);
  });

  it("does not change its inputs", () => {
    const local = [ev("e1", 10, [mem("m1", [pay("p-a", 300, "2026-11-05")])])];
    const cloud = [ev("e1", 20, [mem("m1", [pay("p-b", 200, "2026-11-06")])])];
    const before = JSON.stringify({ local, cloud });

    mergeCashDistributions(local, cloud);

    expect(JSON.stringify({ local, cloud })).toBe(before);
  });
});

describe("mergeData with cash distribution payments", () => {
  it("keeps payments from both devices", () => {
    const merged = mergeData(
      withEvents([ev("e1", 10, [mem("m1", [pay("p-a", 300, "2026-11-05")])])]),
      withEvents([ev("e1", 20, [mem("m1", [pay("p-b", 200, "2026-11-06")])])])
    );

    expect(paymentIds(merged.cashDistributions || [])).toEqual(["p-a", "p-b"]);
  });

  it("does not bring back a payment deleted on one device", () => {
    const deletedHere = data({
      cashDistributions: [ev("e1", 20, [mem("m1", [pay("keep", 100, "2026-11-05")])])],
      deletedTransactionIds: ["gone"]
    });
    const staleCloud = data({
      cashDistributions: [
        ev("e1", 10, [
          mem("m1", [pay("keep", 100, "2026-11-05"), pay("gone", 50, "2026-11-04")])
        ])
      ]
    });

    const one = mergeData(deletedHere, staleCloud);
    const two = mergeData(staleCloud, deletedHere);

    expect(paymentIds(one.cashDistributions || [])).toEqual(["keep"]);
    expect(paymentIds(two.cashDistributions || [])).toEqual(["keep"]);
  });

  it("lets a restore win, so the other side's payments are not mixed in", () => {
    const restored = data({
      restoreEpoch: 5,
      cashDistributions: [ev("e1", 10, [mem("m1", [pay("p-r", 100, "2026-11-05")])])]
    });
    const other = data({
      cashDistributions: [ev("e1", 20, [mem("m1", [pay("p-x", 100, "2026-11-06")])])]
    });

    const merged = mergeData(restored, other);

    expect(paymentIds(merged.cashDistributions || [])).toEqual(["p-r"]);
  });
});

describe("undoing a payment delete", () => {
  it("puts the payment back and clears its deleted mark", () => {
    const withPayment = data({
      cashDistributions: [ev("e1", 10, [mem("m1", [pay("p-1", 100, "2026-11-05")])])]
    });
    const afterDelete = data({
      cashDistributions: [ev("e1", 20, [mem("m1", [])])],
      deletedTransactionIds: ["p-1"]
    });

    const undone = revertDelete(withPayment, afterDelete, afterDelete);

    expect(paymentIds(undone.cashDistributions || [])).toEqual(["p-1"]);
    expect(undone.deletedTransactionIds).toEqual([]);
  });
});
