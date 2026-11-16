import { describe, expect, it } from "vitest";
import { migrateData, mergeData } from "./dataMerge";
import { nextOccurrenceAfter, occurrenceDate, resumeSchedule } from "./recurrence";
import { dueForConfirmation, generateAutomatic } from "./recurringGenerate";
import type { AppData, RecurringEntry } from "../types";

function entry(overrides: Partial<RecurringEntry> = {}): RecurringEntry {
  return {
    id: "r1",
    name: "Rent",
    type: "expense",
    amount: 1000,
    category: "Rent",
    frequency: "monthly",
    startDate: "2026-01-31",
    mode: "automatic",
    status: "active",
    nextDueDate: "2026-01-31",
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

function appData(entries: RecurringEntry[]): AppData {
  return {
    accounts: [],
    transactions: [],
    categories: [],
    pendingPayments: [],
    deletedTransactionIds: [],
    recurringEntries: entries
  } as unknown as AppData;
}

const dates = (e: RecurringEntry, count: number): string[] =>
  Array.from({ length: count }, (_, index) => occurrenceDate(e, index));

describe("recurring scenarios: frequencies and month-end", () => {
  it("daily rolls over month end", () => {
    expect(dates(entry({ frequency: "daily", startDate: "2026-02-27" }), 3)).toEqual([
      "2026-02-27",
      "2026-02-28",
      "2026-03-01"
    ]);
  });

  it("weekly rolls over year end", () => {
    expect(dates(entry({ frequency: "weekly", startDate: "2026-12-28" }), 2)).toEqual([
      "2026-12-28",
      "2027-01-04"
    ]);
  });

  it("monthly on the 31st clamps to short months", () => {
    expect(dates(entry(), 5)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31"
    ]);
  });

  it("monthly on the 31st uses Feb 29 in a leap year", () => {
    expect(dates(entry({ startDate: "2028-01-31" }), 2)[1]).toBe("2028-02-29");
  });

  it("quarterly from Nov 30", () => {
    expect(dates(entry({ frequency: "quarterly", startDate: "2026-11-30" }), 3)).toEqual([
      "2026-11-30",
      "2027-02-28",
      "2027-05-30"
    ]);
  });

  it("half-yearly returns to the anchor day", () => {
    const list = dates(entry({ frequency: "half_yearly", startDate: "2026-08-31" }), 3);
    expect(list[0]).toBe("2026-08-31");
    expect(list[1]).toBe("2027-02-28");
    expect(list[2]).toBe("2027-08-31");
  });

  it("yearly on Feb 29 falls back to Feb 28", () => {
    expect(dates(entry({ frequency: "yearly", startDate: "2028-02-29" }), 3)).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28"
    ]);
  });

  it("custom every 10 days", () => {
    const e = entry({ frequency: "custom", interval: 10, intervalUnit: "days", startDate: "2026-01-01" });
    expect(dates(e, 2)[1]).toBe("2026-01-11");
  });

  it("custom every 2 months keeps the 31st anchor", () => {
    const e = entry({ frequency: "custom", interval: 2, intervalUnit: "months", startDate: "2026-01-31" });
    expect(dates(e, 2)[1]).toBe("2026-03-31");
  });

  it("nothing is due after the end date", () => {
    expect(nextOccurrenceAfter(entry({ endDate: "2026-02-28" }), "2026-02-28")).toBeNull();
  });
});

describe("recurring scenarios: generation and duplicate prevention", () => {
  it("catches up every missed automatic occurrence once", () => {
    const result = generateAutomatic(appData([entry()]), "2026-04-15", 5);
    expect(result.created).toBe(3);
    expect(result.data.transactions).toHaveLength(3);
    expect(result.data.recurringEntries?.[0].nextDueDate).toBe("2026-04-30");
    expect(result.data.recurringEntries?.[0].lastGeneratedDate).toBe("2026-03-31");
  });

  it("running again creates nothing", () => {
    const first = generateAutomatic(appData([entry()]), "2026-04-15", 5);
    const second = generateAutomatic(first.data, "2026-04-15", 6);
    expect(second.created).toBe(0);
    expect(second.data.transactions).toHaveLength(3);
  });

  it("a stale entry (old due date) does not duplicate existing transactions", () => {
    const first = generateAutomatic(appData([entry()]), "2026-04-15", 5);
    const stale = { ...first.data, recurringEntries: [entry()] };
    const again = generateAutomatic(stale, "2026-04-15", 7);
    expect(again.data.transactions).toHaveLength(3);
  });

  it("a deleted transaction is not generated again", () => {
    const first = generateAutomatic(appData([entry()]), "2026-04-15", 5);
    const deletedId = first.data.transactions[0].id;
    const stale: AppData = {
      ...first.data,
      transactions: first.data.transactions.slice(1),
      deletedTransactionIds: [deletedId],
      recurringEntries: [entry()]
    };
    const again = generateAutomatic(stale, "2026-04-15", 8);
    expect(again.data.transactions.some(item => item.id === deletedId)).toBe(false);
  });

  it("paused entries generate nothing", () => {
    expect(generateAutomatic(appData([entry({ status: "paused" })]), "2026-04-15", 5).created).toBe(0);
  });

  it("manual entries are not auto-created but are listed for confirmation", () => {
    const manual = appData([entry({ mode: "manual" })]);
    expect(generateAutomatic(manual, "2026-04-15", 5).created).toBe(0);
    expect(dueForConfirmation(manual.recurringEntries ?? [], "2026-04-15").length).toBeGreaterThan(0);
  });

  it("resume skips the dates missed while paused", () => {
    const next = resumeSchedule(
      entry({ status: "paused", lastGeneratedDate: "2026-01-31" }),
      "2026-04-15"
    );
    expect(next.nextDueDate).toBe("2026-04-30");
    expect(next.status).toBe("active");
  });
});

describe("recurring scenarios: merge and old backups", () => {
  it("merging keeps the newer entry state and does not duplicate transactions", () => {
    const generated = generateAutomatic(appData([entry()]), "2026-04-15", 5).data;
    const merged = mergeData(
      migrateData(generated),
      migrateData({ ...generated, recurringEntries: [entry()] })
    );
    expect(merged.transactions).toHaveLength(3);
    expect(merged.recurringEntries?.[0].nextDueDate).toBe("2026-04-30");
  });

  it("an old backup without recurring entries still migrates", () => {
    const old = {
      accounts: [],
      categories: [],
      pendingPayments: [],
      transactions: [
        { id: "a", type: "income", amount: 5, category: "x", date: "2026-01-01", createdAt: 1, updatedAt: 1 }
      ]
    } as unknown as AppData;
    const migrated = migrateData(old);
    expect(migrated.transactions).toHaveLength(1);
    expect(migrated.recurringEntries ?? []).toHaveLength(0);
  });
});
