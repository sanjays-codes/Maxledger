import { describe, expect, it } from "vitest";
import { decodeLedger, encodeLedger } from "./ledgerFormat";
import { mergeData } from "./dataMerge";
import {
  isOccurrenceHandled,
  normalizeRecurringEntry,
  occurrenceTransactionId,
  stepOf
} from "./recurringModel";
import type { AppData } from "../types";

const entry = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  name: "Rent",
  type: "expense",
  amount: 12000.5,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-01-31",
  mode: "manual",
  status: "active",
  nextDueDate: "2026-01-31",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const base = (over: Partial<AppData> = {}): AppData => ({
  transactions: [],
  pendingPayments: [],
  categories: [],
  accounts: [],
  budgets: [],
  ...over
});

describe("normalizeRecurringEntry", () => {
  it("accepts a good entry", () => {
    expect(normalizeRecurringEntry(entry())?.id).toBe("r1");
  });

  it("rejects damaged entries instead of guessing", () => {
    expect(normalizeRecurringEntry(entry({ amount: 0 }))).toBeNull();
    expect(normalizeRecurringEntry(entry({ amount: "5" }))).toBeNull();
    expect(normalizeRecurringEntry(entry({ startDate: "2026-02-31" }))).toBeNull();
    expect(normalizeRecurringEntry(entry({ frequency: "hourly" }))).toBeNull();
    expect(normalizeRecurringEntry(entry({ type: "other" }))).toBeNull();
    expect(normalizeRecurringEntry(entry({ endDate: "2025-01-01" }))).toBeNull();
    expect(normalizeRecurringEntry(null)).toBeNull();
  });

  it("requires a valid interval for custom frequency", () => {
    expect(normalizeRecurringEntry(entry({ frequency: "custom" }))).toBeNull();
    expect(
      normalizeRecurringEntry(entry({ frequency: "custom", interval: 45, intervalUnit: "days" }))
    ).not.toBeNull();
    expect(
      normalizeRecurringEntry(entry({ frequency: "custom", interval: 0, intervalUnit: "days" }))
    ).toBeNull();
  });

  it("uses safe defaults for missing status, mode and next date", () => {
    const result = normalizeRecurringEntry(
      entry({ status: undefined, mode: undefined, nextDueDate: undefined })
    );

    expect(result?.status).toBe("active");
    expect(result?.mode).toBe("manual");
    expect(result?.nextDueDate).toBe("2026-01-31");
  });
});

describe("stepOf", () => {
  it("maps named frequencies to a step", () => {
    expect(stepOf({ frequency: "quarterly" })).toEqual({ every: 3, unit: "months" });
    expect(stepOf({ frequency: "half_yearly" })).toEqual({ every: 6, unit: "months" });
    expect(stepOf({ frequency: "custom", interval: 10, intervalUnit: "days" })).toEqual({
      every: 10,
      unit: "days"
    });
  });
});

describe("duplicate prevention", () => {
  it("builds the same id for the same occurrence", () => {
    expect(occurrenceTransactionId("r1", "2026-03-31")).toBe("rec_r1_2026-03-31");
  });

  it("treats existing or deleted occurrences as handled", () => {
    const id = occurrenceTransactionId("r1", "2026-03-31");

    expect(isOccurrenceHandled("r1", "2026-03-31", [], [])).toBe(false);
    expect(isOccurrenceHandled("r1", "2026-03-31", [{ id }], [])).toBe(true);
    expect(isOccurrenceHandled("r1", "2026-03-31", [], [id])).toBe(true);
    expect(isOccurrenceHandled("r1", "2026-04-30", [{ id }], [])).toBe(false);
  });
});

describe("storage compatibility", () => {
  it("stores the amount as paise and reads it back exactly", () => {
    const data = base({ recurringEntries: [entry() as never] });
    const stored = encodeLedger(data) as unknown as { recurringEntries: { amount: number }[] };

    expect(stored.recurringEntries[0].amount).toBe(1200050);
    expect((decodeLedger(stored) as AppData).recurringEntries?.[0].amount).toBe(12000.5);
  });

  it("leaves old data without the list unchanged", () => {
    const stored = encodeLedger(base()) as unknown as Record<string, unknown>;

    expect("recurringEntries" in stored).toBe(false);
    expect("recurringEntries" in (decodeLedger(stored) as object)).toBe(false);
  });

  it("merge keeps the list absent for old data and merges it when present", () => {
    expect(mergeData(base(), base()).recurringEntries).toBeUndefined();

    const local = base({ recurringEntries: [entry({ updatedAt: 5 }) as never] });
    const cloud = base({ recurringEntries: [entry({ updatedAt: 2, amount: 1 }) as never] });

    expect(mergeData(local, cloud).recurringEntries?.[0].amount).toBe(12000.5);
  });
});
