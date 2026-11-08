import { describe, expect, it } from "vitest";
import type { AppData, Budget, Category, Transaction } from "../types";
import {
  DEFAULT_CATEGORIES,
  isValidData,
  mergeData,
  mergeRecords,
  mergeWithCloud,
  migrateData
} from "./dataMerge";

function tx(id: string, updatedAt: number, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    title: `Transaction ${id}`,
    amount: 100,
    category: "Food",
    type: "expense",
    date: "2026-11-01",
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

const ids = (items: { id: string }[]) => items.map(item => item.id).sort();

describe("mergeRecords", () => {
  it("keeps records that exist on only one side", () => {
    const merged = mergeRecords([tx("a", 1)], [tx("b", 1)]);

    expect(ids(merged)).toEqual(["a", "b"]);
  });

  it("takes the cloud copy when it is newer", () => {
    const merged = mergeRecords(
      [tx("a", 10, { title: "local" })],
      [tx("a", 20, { title: "cloud" })]
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].title).toBe("cloud");
  });

  it("keeps the local copy when it is newer", () => {
    const merged = mergeRecords(
      [tx("a", 30, { title: "local" })],
      [tx("a", 20, { title: "cloud" })]
    );

    expect(merged[0].title).toBe("local");
  });

  it("keeps the local copy when both are equally old", () => {
    const merged = mergeRecords(
      [tx("a", 20, { title: "local" })],
      [tx("a", 20, { title: "cloud" })]
    );

    expect(merged[0].title).toBe("local");
  });

  it("falls back to createdAt when updatedAt is missing", () => {
    const budget = (title: string, createdAt: number): Budget => ({
      id: "b1",
      category: title,
      amount: 10,
      month: "2026-11",
      createdAt
    });

    const merged = mergeRecords([budget("local", 5)], [budget("cloud", 9)]);

    expect(merged[0].category).toBe("cloud");
  });
});

describe("mergeData", () => {
  it("combines entries added on two devices", () => {
    const merged = mergeData(
      data({ transactions: [tx("phone", 1)] }),
      data({ transactions: [tx("tablet", 1)] })
    );

    expect(ids(merged.transactions)).toEqual(["phone", "tablet"]);
  });

  it("removes an entry that was deleted on either device", () => {
    const merged = mergeData(
      data({ transactions: [tx("a", 1), tx("b", 1)], deletedTransactionIds: [] }),
      data({ transactions: [tx("a", 1)], deletedTransactionIds: ["b"] })
    );

    expect(ids(merged.transactions)).toEqual(["a"]);
  });

  it("keeps the deleted ids from both sides without duplicates", () => {
    const merged = mergeData(
      data({ deletedTransactionIds: ["x", "y"] }),
      data({ deletedTransactionIds: ["y", "z"] })
    );

    expect([...(merged.deletedTransactionIds || [])].sort()).toEqual(["x", "y", "z"]);
  });

  it("does not bring back a deleted record that the other device still has", () => {
    const merged = mergeData(
      data({ budgets: [], deletedTransactionIds: ["budget-1"] }),
      data({
        budgets: [{ id: "budget-1", category: "Food", amount: 5, month: "2026-11" }]
      })
    );

    expect(merged.budgets).toEqual([]);
  });

  it("merges a newer edit made on the other device", () => {
    const merged = mergeData(
      data({ transactions: [tx("a", 10, { amount: 100 })] }),
      data({ transactions: [tx("a", 50, { amount: 250 })] })
    );

    expect(merged.transactions[0].amount).toBe(250);
  });

  it("lets a restore on the cloud side win outright", () => {
    const merged = mergeData(
      data({ transactions: [tx("old-local", 1)], restoreEpoch: 100 }),
      data({ transactions: [tx("restored", 1)], restoreEpoch: 200 })
    );

    expect(ids(merged.transactions)).toEqual(["restored"]);
  });

  it("lets a restore on this device win outright", () => {
    const merged = mergeData(
      data({ transactions: [tx("restored", 1)], restoreEpoch: 300 }),
      data({ transactions: [tx("stale-cloud", 1)], restoreEpoch: 200 })
    );

    expect(ids(merged.transactions)).toEqual(["restored"]);
    expect(merged.restoreEpoch).toBe(300);
  });

  it("merges normally and keeps the marker when both sides share a restore", () => {
    const merged = mergeData(
      data({ transactions: [tx("a", 1)], restoreEpoch: 200 }),
      data({ transactions: [tx("b", 1)], restoreEpoch: 200 })
    );

    expect(ids(merged.transactions)).toEqual(["a", "b"]);
    expect(merged.restoreEpoch).toBe(200);
  });

  it("treats a missing restore marker as no restore", () => {
    const merged = mergeData(
      data({ transactions: [tx("a", 1)] }),
      data({ transactions: [tx("b", 1)] })
    );

    expect(ids(merged.transactions)).toEqual(["a", "b"]);
    expect(merged.restoreEpoch).toBeUndefined();
  });

  it("uses the dashboard preferences with the newest timestamp", () => {
    const prefs = (updatedAt: number, expanded: boolean) => ({
      order: ["balance", "recent", "pending"] as const,
      visible: { balance: true, recent: true, pending: true },
      sizes: {
        balance: expanded ? ("expanded" as const) : ("compact" as const),
        recent: "compact" as const,
        pending: "compact" as const
      },
      updatedAt
    });

    const merged = mergeData(
      data({ dashboardPreferences: { ...prefs(10, false), order: [...prefs(10, false).order] } }),
      data({ dashboardPreferences: { ...prefs(20, true), order: [...prefs(20, true).order] } })
    );

    expect(merged.dashboardPreferences?.sizes.balance).toBe("expanded");
  });

  it("keeps the preferences from the only side that has them", () => {
    const only = {
      order: ["pending", "balance", "recent"] as ("balance" | "recent" | "pending")[],
      visible: { balance: true, recent: true, pending: true },
      sizes: { balance: "compact", recent: "compact", pending: "compact" } as const,
      updatedAt: 5
    };

    const merged = mergeData(data(), data({ dashboardPreferences: only }));

    expect(merged.dashboardPreferences?.order[0]).toBe("pending");
  });
});

describe("migrateData", () => {
  it("adds the default categories that are missing", () => {
    const migrated = migrateData(data());

    expect(ids(migrated.categories)).toEqual(ids(DEFAULT_CATEGORIES));
  });

  it("does not add a default category twice", () => {
    const custom: Category[] = [DEFAULT_CATEGORIES[0]];
    const migrated = migrateData(data({ categories: custom }));

    const salary = migrated.categories.filter(item => item.id === DEFAULT_CATEGORIES[0].id);
    expect(salary).toHaveLength(1);
  });

  it("does not re-add a default category the user deleted", () => {
    const migrated = migrateData(data({ deletedTransactionIds: ["expense-food"] }));

    expect(migrated.categories.some(item => item.id === "expense-food")).toBe(false);
  });

  it("fills in lists that older data does not have", () => {
    // Data saved by an older version of the app has no budgets, team members etc.
    const old = {
      transactions: [],
      pendingPayments: [],
      categories: [],
      accounts: []
    } as unknown as AppData;

    const migrated = migrateData(old);

    expect(migrated.budgets).toEqual([]);
    expect(migrated.teamMembers).toEqual([]);
    expect(migrated.cashDistributions).toEqual([]);
    expect(migrated.deletedTransactionIds).toEqual([]);
  });

  it("does not bring back a default category that was deleted during a merge", () => {
    const merged = mergeData(
      data({ deletedTransactionIds: ["expense-bills"] }),
      data({ categories: [DEFAULT_CATEGORIES.find(item => item.id === "expense-bills")!] })
    );

    expect(merged.categories.some(item => item.id === "expense-bills")).toBe(false);
  });
});

describe("isValidData and mergeWithCloud", () => {
  it("accepts data with the four required lists", () => {
    expect(isValidData(data())).toBe(true);
  });

  it("rejects missing lists, null and non-objects", () => {
    expect(isValidData(null)).toBe(false);
    expect(isValidData("text")).toBe(false);
    expect(isValidData({ transactions: [] })).toBe(false);
  });

  it("returns the local data unchanged when the cloud copy is not valid", () => {
    const local = data({ transactions: [tx("a", 1)] });

    expect(mergeWithCloud(local, { broken: true })).toBe(local);
    expect(mergeWithCloud(local, undefined)).toBe(local);
  });

  it("merges when the cloud copy is valid", () => {
    const merged = mergeWithCloud(
      data({ transactions: [tx("a", 1)] }),
      data({ transactions: [tx("b", 1)] })
    );

    expect(ids(merged.transactions)).toEqual(["a", "b"]);
  });
});
