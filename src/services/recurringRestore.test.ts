import { describe, expect, it } from "vitest";
import { describeBackup, validateAppData } from "./restore";
import { decodeLedger, encodeLedger } from "./ledgerFormat";
import { generateAutomatic } from "./recurringGenerate";
import { mergeData, migrateData } from "./dataMerge";
import type { AppData } from "../types";

const entry = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  name: "Rent",
  type: "expense",
  amount: 12000.5,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-01-31",
  mode: "automatic",
  status: "active",
  nextDueDate: "2026-02-28",
  lastGeneratedDate: "2026-01-31",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const generated = {
  id: "rec_r1_2026-01-31",
  title: "Rent",
  amount: 12000.5,
  category: "Rent",
  type: "expense",
  date: "2026-01-31",
  recurringId: "r1",
  recurringDueDate: "2026-01-31",
  createdAt: 5,
  updatedAt: 5
};

const raw = (over: Record<string, unknown> = {}) => ({
  transactions: [generated],
  pendingPayments: [],
  categories: [{ id: "c1", name: "Rent", type: "expense" }],
  accounts: [],
  recurringEntries: [entry()],
  ...over
});

/** What a backup file goes through: written with paise, read back, validated. */
const throughBackup = (data: Record<string, unknown>) =>
  validateAppData(decodeLedger(JSON.parse(JSON.stringify(encodeLedger(data as unknown as AppData)))));

describe("restore keeps recurring entries", () => {
  it("round-trips entries, amounts and the link on generated transactions", () => {
    const result = throughBackup(raw());
    const restored = result.data.recurringEntries?.[0];

    expect(result.data.recurringEntries).toHaveLength(1);
    expect(restored?.amount).toBe(12000.5);
    expect(restored?.nextDueDate).toBe("2026-02-28");
    expect(restored?.lastGeneratedDate).toBe("2026-01-31");
    expect(result.data.transactions[0].recurringId).toBe("r1");
    expect(result.data.transactions[0].recurringDueDate).toBe("2026-01-31");
    expect(result.summary.recurringEntries).toBe(1);
  });

  it("an old backup without the list restores as before", () => {
    const { recurringEntries: _unused, ...old } = raw();

    void _unused;

    const result = validateAppData(old);

    expect(result.data.recurringEntries).toBeUndefined();
    expect("recurringEntries" in result.data).toBe(false);
    expect(result.data.transactions).toHaveLength(1);
    expect(result.summary.recurringEntries).toBe(0);
  });

  it("skips a damaged entry and keeps the good one", () => {
    const result = validateAppData(
      raw({ recurringEntries: [entry(), entry({ id: "bad", amount: -5 }), entry({ id: "r1" })] })
    );

    expect(result.data.recurringEntries).toHaveLength(1);
    expect(result.skipped).toBe(2);
  });

  it("moves a stale next date past the last occurrence already created", () => {
    const result = validateAppData(
      raw({ recurringEntries: [entry({ nextDueDate: "2026-01-31", lastGeneratedDate: "2026-03-31" })] })
    );

    expect(result.data.recurringEntries?.[0].nextDueDate).toBe("2026-04-30");
  });

  it("an entry id is never listed as deleted, a deleted occurrence stays deleted", () => {
    const result = validateAppData(
      raw({ deletedTransactionIds: ["r1", "rec_r1_2026-02-28"] })
    );

    expect(result.data.deletedTransactionIds).toEqual(["rec_r1_2026-02-28"]);
  });

  it("mentions recurring entries in the restore preview", () => {
    const text = describeBackup(validateAppData(raw()));

    expect(text.includes("1 recurring entry")).toBe(true);
  });
});

describe("no duplicates after a restore", () => {
  it("does not recreate occurrences that already exist, even with a stale pointer", () => {
    const stale = validateAppData(
      raw({ recurringEntries: [entry({ nextDueDate: "2026-01-31", lastGeneratedDate: undefined })] })
    ).data;
    const result = generateAutomatic(stale, "2026-01-31", 9);

    expect(result.created).toBe(0);
    expect(result.data.transactions).toHaveLength(1);
    expect(result.data.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");
  });

  it("does not recreate a deleted occurrence", () => {
    const restored = validateAppData(
      raw({ transactions: [], deletedTransactionIds: ["rec_r1_2026-01-31"], recurringEntries: [entry({ nextDueDate: "2026-01-31", lastGeneratedDate: undefined })] })
    ).data;

    expect(generateAutomatic(restored, "2026-01-31", 9).created).toBe(0);
  });

  it("creates only what is really missing after an older backup", () => {
    const restored = validateAppData(raw()).data;
    const result = generateAutomatic(restored, "2026-04-15", 9);

    expect(result.data.transactions.map(t => t.date)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31"
    ]);
    expect(result.created).toBe(2);
  });
});

describe("compatibility", () => {
  const plain = (over: Partial<AppData> = {}): AppData => ({
    transactions: [],
    pendingPayments: [],
    categories: [],
    accounts: [],
    budgets: [],
    ...over
  });

  it("migrating old data does not add or change recurring entries", () => {
    expect("recurringEntries" in migrateData(plain())).toBe(false);
  });

  it("a restore on one device is not undone by another device's copy", () => {
    const restored = validateAppData(raw()).data;
    const other = plain({
      recurringEntries: [entry({ id: "other", updatedAt: 9999999 }) as never]
    });
    const merged = mergeData(restored, other);

    expect(merged.recurringEntries?.map(item => item.id)).toEqual(["r1"]);
  });
});
