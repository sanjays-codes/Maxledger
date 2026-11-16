import { describe, expect, it } from "vitest";
import {
  confirmOccurrence,
  dueForConfirmation,
  generateAutomatic,
  skipOccurrence
} from "./recurringGenerate";
import { mergeData } from "./dataMerge";
import { calculateTotals } from "./totals";
import type { AppData, RecurringEntry } from "../types";

const entry = (over: Partial<RecurringEntry> = {}): RecurringEntry => ({
  id: "r1",
  name: "Rent",
  type: "expense",
  amount: 10000,
  category: "Rent",
  frequency: "monthly",
  startDate: "2026-01-31",
  mode: "automatic",
  status: "active",
  nextDueDate: "2026-01-31",
  createdAt: 1,
  updatedAt: 1,
  ...over
});

const base = (entries: RecurringEntry[], over: Partial<AppData> = {}): AppData => ({
  transactions: [],
  pendingPayments: [],
  categories: [],
  accounts: [],
  budgets: [],
  recurringEntries: entries,
  ...over
});

describe("automatic generation", () => {
  it("creates every missed occurrence with fixed ids and moves the entry on", () => {
    const { data, created } = generateAutomatic(base([entry()]), "2026-04-15", 100);

    expect(created).toBe(3);
    expect(data.transactions.map(t => t.date)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(data.transactions.map(t => t.id)).toEqual([
      "rec_r1_2026-01-31",
      "rec_r1_2026-02-28",
      "rec_r1_2026-03-31"
    ]);
    expect(data.transactions[0].recurringId).toBe("r1");
    expect(data.recurringEntries?.[0].nextDueDate).toBe("2026-04-30");
    expect(data.recurringEntries?.[0].lastGeneratedDate).toBe("2026-03-31");
  });

  it("does nothing the second time", () => {
    const first = generateAutomatic(base([entry()]), "2026-04-15", 100);
    const second = generateAutomatic(first.data, "2026-04-15", 200);

    expect(second.created).toBe(0);
    expect(second.data).toBe(first.data);
  });

  it("does not create future occurrences", () => {
    expect(generateAutomatic(base([entry({ nextDueDate: "2026-05-31" })]), "2026-04-15", 1).created).toBe(0);
  });

  it("leaves manual, paused and completed entries alone", () => {
    const entries = [
      entry({ id: "a", mode: "manual" }),
      entry({ id: "b", status: "paused" }),
      entry({ id: "c", status: "completed", nextDueDate: "" })
    ];
    const input = base(entries);

    expect(generateAutomatic(input, "2030-01-01", 1)).toEqual({ data: input, created: 0 });
  });

  it("never recreates an occurrence that exists or was deleted, but still moves on", () => {
    const existing = generateAutomatic(base([entry()]), "2026-01-31", 1).data;
    const reset = base([entry()], { transactions: existing.transactions });
    const again = generateAutomatic(reset, "2026-01-31", 2);

    expect(again.created).toBe(0);
    expect(again.data.transactions.length).toBe(1);
    expect(again.data.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");

    const deleted = generateAutomatic(
      base([entry()], { deletedTransactionIds: ["rec_r1_2026-01-31"] }),
      "2026-02-10",
      3
    );

    expect(deleted.created).toBe(0);
    expect(deleted.data.transactions.length).toBe(0);
    expect(deleted.data.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");
  });

  it("completes the entry after its end date", () => {
    const { data } = generateAutomatic(base([entry({ endDate: "2026-02-28" })]), "2026-12-01", 1);

    expect(data.transactions.length).toBe(2);
    expect(data.recurringEntries?.[0].status).toBe("completed");
    expect(data.recurringEntries?.[0].nextDueDate).toBe("");
  });

  it("catches up more than one batch of daily entries", () => {
    const daily = entry({ frequency: "daily", startDate: "2025-01-01", nextDueDate: "2025-01-01" });
    const { created } = generateAutomatic(base([daily]), "2026-03-01", 1);

    expect(created).toBe(425);
  });

  it("leaves data without entries untouched", () => {
    const input = { ...base([]), recurringEntries: undefined };

    expect(generateAutomatic(input, "2026-01-01", 1).data).toBe(input);
  });
});

describe("manual confirmation", () => {
  const manual = entry({ mode: "manual" });

  it("lists the oldest due date per entry and how many more are due", () => {
    const due = dueForConfirmation([manual, entry({ id: "x", mode: "automatic" })], "2026-03-31");

    expect(due.length).toBe(1);
    expect(due[0].dueDate).toBe("2026-01-31");
    expect(due[0].moreDue).toBe(2);
    expect(dueForConfirmation([manual], "2026-01-30")).toEqual([]);
  });

  it("confirm creates one transaction and moves on", () => {
    const data = confirmOccurrence(base([manual]), "r1", "2026-01-31", 5);

    expect(data.transactions.length).toBe(1);
    expect(data.transactions[0].id).toBe("rec_r1_2026-01-31");
    expect(data.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");
  });

  it("confirming the same date again changes nothing", () => {
    const once = confirmOccurrence(base([manual]), "r1", "2026-01-31", 5);

    expect(confirmOccurrence(once, "r1", "2026-01-31", 6)).toBe(once);
  });

  it("ignores a date that is not the next one, or an inactive entry", () => {
    const input = base([manual]);

    expect(confirmOccurrence(input, "r1", "2026-02-28", 1)).toBe(input);
    expect(confirmOccurrence(base([{ ...manual, status: "paused" }]), "r1", "2026-01-31", 1).transactions).toEqual([]);
  });

  it("skip moves on without creating a transaction", () => {
    const data = skipOccurrence(base([manual]), "r1", "2026-01-31", 5);

    expect(data.transactions.length).toBe(0);
    expect(data.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");
    expect(data.recurringEntries?.[0].lastGeneratedDate).toBe("2026-01-31");
  });

  it("does not recreate a deleted occurrence when confirmed", () => {
    const data = confirmOccurrence(
      base([manual], { deletedTransactionIds: ["rec_r1_2026-01-31"] }),
      "r1",
      "2026-01-31",
      5
    );

    expect(data.transactions.length).toBe(0);
    expect(data.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");
  });
});

describe("totals", () => {
  it("counts only created transactions, never the expected entries", () => {
    const before = base([entry({ amount: 500 }), entry({ id: "r2", type: "income", amount: 9000 })]);

    expect(calculateTotals(before.transactions)).toEqual(calculateTotals([]));

    const after = generateAutomatic(before, "2026-02-10", 1).data;
    const totals = calculateTotals(after.transactions);

    expect(totals.expenses).toBe(500);
    expect(totals.income).toBe(9000);
  });
});

describe("two devices", () => {
  it("merging devices that created the same occurrences keeps one of each", () => {
    const start = base([entry()]);
    const phone = generateAutomatic(start, "2026-02-10", 100).data;
    const tablet = generateAutomatic(start, "2026-02-10", 200).data;
    const merged = mergeData(phone, tablet);

    expect(merged.transactions.length).toBe(1);
    expect(merged.recurringEntries?.[0].nextDueDate).toBe("2026-02-28");
  });
});
