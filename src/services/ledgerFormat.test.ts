import { describe, expect, it } from "vitest";
import { decodeLedger, encodeLedger } from "./ledgerFormat";

const ledger = () => ({
  transactions: [{ id: "t1", amount: 125.5, type: "income" }, { id: "t2", amount: 0.1 }],
  pendingPayments: [
    { id: "p1", expectedAmount: 1000.05, receipts: [{ id: "r1", amount: 300.2 }, { id: "r2", amount: 0.07 }] }
  ],
  categories: [],
  accounts: [],
  budgets: [{ id: "b1", amount: 5000, month: "2026-11" }],
  teamMembers: [{ id: "m1", name: "Asha" }],
  cashDistributions: [
    {
      id: "e1",
      members: [
        { id: "x", allocatedAmount: 3333.33, payments: [{ id: "pay", amount: 1111.11 }] },
        { id: "y", allocatedAmount: 99.99, payments: [] }
      ]
    }
  ],
  deletedTransactionIds: ["gone"]
});

describe("ledger stored format", () => {
  it("stores every amount as whole paise and marks the version", () => {
    const stored = encodeLedger(ledger()) as ReturnType<typeof ledger> & { dataVersion: number };

    expect(stored.dataVersion).toBe(2);
    expect(stored.transactions.map(t => t.amount)).toEqual([12550, 10]);
    expect(stored.pendingPayments[0].expectedAmount).toBe(100005);
    expect(stored.pendingPayments[0].receipts.map(r => r.amount)).toEqual([30020, 7]);
    expect(stored.budgets[0].amount).toBe(500000);
    expect(stored.cashDistributions[0].members[0].allocatedAmount).toBe(333333);
    expect(stored.cashDistributions[0].members[0].payments[0].amount).toBe(111111);
    expect(Number.isInteger(stored.cashDistributions[0].members[1].allocatedAmount)).toBe(true);
  });

  it("round-trips exactly", () => {
    const original = ledger();
    expect(decodeLedger(encodeLedger(original))).toEqual(original);
  });

  it("does not change the input", () => {
    const original = ledger();
    encodeLedger(original);
    expect(original).toEqual(ledger());
  });

  it("leaves old rupee data (no version) alone, so it is never converted twice", () => {
    const old = ledger();
    expect(decodeLedger(old)).toBe(old);
    expect(decodeLedger({ ...old, dataVersion: 1 })).toEqual({ ...old, dataVersion: 1 });
  });

  it("refuses data from a newer format", () => {
    expect(() => decodeLedger({ ...ledger(), dataVersion: 3 })).toThrow(/newer version/);
  });

  it("keeps missing lists missing and non-numbers untouched", () => {
    const minimal = { transactions: [{ id: "t", amount: "abc" }], pendingPayments: [], categories: [], accounts: [] };
    const stored = encodeLedger(minimal) as Record<string, unknown>;
    expect("budgets" in stored).toBe(false);
    expect("cashDistributions" in stored).toBe(false);
    expect((stored.transactions as { amount: unknown }[])[0].amount).toBe("abc");
  });

  it("passes non-objects through", () => {
    expect(decodeLedger(null)).toBe(null);
    expect(decodeLedger("x")).toBe("x");
  });
});
