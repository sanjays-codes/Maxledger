import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeBackup, readBackup, validateAppData } from "./restore";
import { encodeLedger } from "./ledgerFormat";

const NOW = new Date("2026-11-08T10:00:00Z").getTime();

const goodTransaction = {
  id: "t1",
  title: "Wedding shoot",
  amount: 12000,
  category: "Event Work",
  type: "income",
  date: "2026-11-02",
  createdAt: 111,
  updatedAt: 222
};

function backupData(overrides: Record<string, unknown> = {}) {
  return {
    transactions: [goodTransaction],
    pendingPayments: [],
    categories: [{ id: "c1", name: "Food", type: "expense" }],
    accounts: [],
    ...overrides
  };
}

/** A File stand-in: readBackup only uses `size` and `text()`. */
function fakeFile(content: string, size = content.length): File {
  return { size, text: async () => content } as unknown as File;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("validateAppData: good data", () => {
  it("keeps valid records and counts them", () => {
    const result = validateAppData(backupData());

    expect(result.data.transactions).toHaveLength(1);
    expect(result.data.transactions[0]).toMatchObject({
      id: "t1",
      amount: 12000,
      type: "income",
      createdAt: 111,
      updatedAt: 222
    });
    expect(result.summary).toMatchObject({ transactions: 1, categories: 1 });
    expect(result.skipped).toBe(0);
    expect(result.issues).toEqual([]);
  });

  it("stamps a restore marker so the restore wins the next sync", () => {
    expect(validateAppData(backupData()).data.restoreEpoch).toBe(NOW);
  });

  it("treats lists that older backups do not have as empty", () => {
    const { data } = validateAppData(backupData());

    expect(data.budgets).toEqual([]);
    expect(data.teamMembers).toEqual([]);
    expect(data.cashDistributions).toEqual([]);
  });
});

describe("validateAppData: unusable files", () => {
  it("throws for something that is not an object", () => {
    expect(() => validateAppData(null)).toThrow(/missing or damaged/);
    expect(() => validateAppData([])).toThrow(/missing or damaged/);
  });

  it("throws when a required list is missing", () => {
    expect(() => validateAppData({ transactions: [] })).toThrow(/incomplete/);
  });

  it("throws when every record fails, so nothing is wiped", () => {
    const raw = backupData({
      transactions: [{ id: "bad", amount: -5 }],
      categories: [],
      accounts: []
    });

    expect(() => validateAppData(raw)).toThrow(/None of the records/);
  });

  it("accepts an empty backup", () => {
    const result = validateAppData(
      backupData({ transactions: [], categories: [], accounts: [] })
    );

    expect(result.data.transactions).toEqual([]);
  });
});

describe("validateAppData: skipping bad records", () => {
  it("skips transactions with a bad amount, type, date or id", () => {
    const raw = backupData({
      transactions: [
        goodTransaction,
        { ...goodTransaction, id: "neg", amount: -1 },
        { ...goodTransaction, id: "nan", amount: "100" },
        { ...goodTransaction, id: "type", type: "transfer" },
        { ...goodTransaction, id: "date", date: "2026-02-30" },
        { ...goodTransaction, id: "" }
      ]
    });

    const result = validateAppData(raw);

    expect(result.data.transactions.map(item => item.id)).toEqual(["t1"]);
    expect(result.skipped).toBe(5);
    expect(result.issues[0]).toMatch(/Transaction #2 skipped: invalid amount/);
  });

  it("skips a record that is not an object", () => {
    const result = validateAppData(
      backupData({ transactions: [goodTransaction, "oops", null] })
    );

    expect(result.data.transactions).toHaveLength(1);
    expect(result.skipped).toBe(2);
  });

  it("skips duplicate ids and keeps the first one", () => {
    const result = validateAppData(
      backupData({
        transactions: [goodTransaction, { ...goodTransaction, title: "Copy" }]
      })
    );

    expect(result.data.transactions).toHaveLength(1);
    expect(result.data.transactions[0].title).toBe("Wedding shoot");
    expect(result.issues[0]).toMatch(/duplicate id/);
  });

  it("skips a list that is not a list and keeps the rest", () => {
    const result = validateAppData(backupData({ budgets: "not a list" }));

    expect(result.data.budgets).toEqual([]);
    expect(result.data.transactions).toHaveLength(1);
    expect(result.issues.join(" ")).toMatch(/Budget: expected a list/);
  });

  it("skips budgets with an invalid month", () => {
    const result = validateAppData(
      backupData({
        budgets: [
          { id: "b1", category: "Food", amount: 500, month: "2026-11" },
          { id: "b2", category: "Food", amount: 500, month: "2026-13" }
        ]
      })
    );

    expect(result.data.budgets.map(item => item.id)).toEqual(["b1"]);
  });

  it("skips pending payments with an unknown status", () => {
    const result = validateAppData(
      backupData({
        pendingPayments: [
          { id: "p1", customerName: "Asha", expectedAmount: 100, status: "pending" },
          { id: "p2", customerName: "Ravi", expectedAmount: 100, status: "lost" }
        ]
      })
    );

    expect(result.data.pendingPayments.map(item => item.id)).toEqual(["p1"]);
  });

  it("skips invalid receipts inside a payment but keeps the payment", () => {
    const result = validateAppData(
      backupData({
        pendingPayments: [
          {
            id: "p1",
            customerName: "Asha",
            expectedAmount: 1000,
            status: "partially_paid",
            receipts: [
              { id: "r1", amount: 400, receivedDate: "2026-11-03", method: "UPI" },
              { id: "r2", amount: -10, receivedDate: "2026-11-03" },
              { id: "r1", amount: 50, receivedDate: "2026-11-04" }
            ]
          }
        ]
      })
    );

    expect(result.data.pendingPayments[0].receipts.map(item => item.id)).toEqual(["r1"]);
    expect(result.skipped).toBe(2);
  });

  it("keeps cash distribution events and skips invalid members and payments", () => {
    const result = validateAppData(
      backupData({
        cashDistributions: [
          {
            id: "e1",
            eventName: "Wedding",
            eventAttendedDate: "2026-11-02",
            members: [
              {
                id: "m1",
                memberName: "Asha",
                allocatedAmount: 5000,
                payments: [
                  { id: "pay1", amount: 2000, paidDate: "2026-11-03" },
                  { id: "pay2", amount: "x", paidDate: "2026-11-03" }
                ]
              },
              { id: "m2", memberName: "Ravi", allocatedAmount: -1 }
            ]
          }
        ]
      })
    );

    const event = result.data.cashDistributions?.[0];
    expect(event?.members).toHaveLength(1);
    expect(event?.members[0].payments).toHaveLength(1);
    expect(result.skipped).toBe(2);
  });

  it("lists at most six issues and counts the rest", () => {
    const bad = Array.from({ length: 10 }, (_, index) => ({
      ...goodTransaction,
      id: `bad-${index}`,
      amount: -1
    }));

    const result = validateAppData(backupData({ transactions: [goodTransaction, ...bad] }));

    expect(result.skipped).toBe(10);
    expect(result.issues).toHaveLength(7);
    expect(result.issues[6]).toBe("…and 4 more.");
  });
});

describe("validateAppData: repairs", () => {
  it("fills in missing timestamps on old transactions from their date", () => {
    const { data } = validateAppData(
      backupData({
        transactions: [{ ...goodTransaction, createdAt: undefined, updatedAt: undefined }]
      })
    );

    const expected = Date.parse("2026-11-02");
    expect(data.transactions[0].createdAt).toBe(expected);
    expect(data.transactions[0].updatedAt).toBe(expected);
  });

  it("drops optional dates that are not real dates", () => {
    const { data } = validateAppData(
      backupData({
        transactions: [
          { ...goodTransaction, eventAttendedDate: "soon", paymentDate: "2026-11-05" }
        ]
      })
    );

    expect(data.transactions[0].eventAttendedDate).toBeUndefined();
    expect(data.transactions[0].paymentDate).toBe("2026-11-05");
  });

  it("never marks a kept record as deleted", () => {
    const { data } = validateAppData(
      backupData({ deletedTransactionIds: ["t1", "gone", "gone", 42] })
    );

    expect(data.deletedTransactionIds).toEqual(["gone"]);
  });

  it("ignores dashboard preferences that are incomplete", () => {
    const { data } = validateAppData(
      backupData({ dashboardPreferences: { order: ["balance"] } })
    );

    expect(data.dashboardPreferences).toBeUndefined();
  });

  it("keeps valid dashboard preferences", () => {
    const { data } = validateAppData(
      backupData({
        dashboardPreferences: {
          order: ["pending", "balance", "recent"],
          visible: { balance: true, recent: false, pending: true },
          sizes: { balance: "expanded", recent: "compact", pending: "compact" },
          updatedAt: 99
        }
      })
    );

    expect(data.dashboardPreferences?.order).toEqual(["pending", "balance", "recent"]);
    expect(data.dashboardPreferences?.visible.recent).toBe(false);
    expect(data.dashboardPreferences?.sizes.balance).toBe("expanded");
  });
});

describe("readBackup", () => {
  const wrap = (extra: Record<string, unknown> = {}) =>
    JSON.stringify({
      app: "MaxLedger",
      version: 1,
      exportedAt: "2026-11-01T08:00:00Z",
      data: backupData(),
      ...extra
    });

  it("reads a valid backup file", async () => {
    const result = await readBackup(fakeFile(wrap()));

    expect(result.data.transactions).toHaveLength(1);
    expect(result.exportedAt).toBe("2026-11-01T08:00:00Z");
  });

  it("rejects a file that is not JSON", async () => {
    await expect(readBackup(fakeFile("not json"))).rejects.toThrow(/not valid JSON/);
  });

  it("rejects JSON that is not a MaxLedger backup", async () => {
    await expect(readBackup(fakeFile(wrap({ app: "Other" })))).rejects.toThrow(
      /not a valid MaxLedger backup/
    );
    await expect(readBackup(fakeFile(JSON.stringify([1, 2])))).rejects.toThrow(
      /not a valid MaxLedger backup/
    );
  });

  it("rejects a backup made by a newer version", async () => {
    await expect(readBackup(fakeFile(wrap({ version: 3 })))).rejects.toThrow(
      /newer version/
    );
  });

  it("reads a version 2 file, turning paise back into rupees", async () => {
    const file = JSON.stringify({
      app: "MaxLedger",
      version: 2,
      exportedAt: "2026-11-01T08:00:00Z",
      ledger: encodeLedger(backupData())
    });

    const result = await readBackup(fakeFile(file));

    expect(result.data.transactions[0].amount).toBe(12000);
  });

  it("refuses a version 2 file without a ledger, and an old app cannot read it either", async () => {
    await expect(
      readBackup(fakeFile(wrap({ version: 2, data: backupData() })))
    ).rejects.toThrow(/not a valid MaxLedger backup/);
  });

  it("rejects a file that is too large", async () => {
    const huge = fakeFile(wrap(), 26 * 1024 * 1024);

    await expect(readBackup(huge)).rejects.toThrow(/too large/);
  });
});

describe("describeBackup", () => {
  it("summarises what the backup holds", () => {
    const text = describeBackup(
      validateAppData(
        backupData({
          budgets: [{ id: "b1", category: "Food", amount: 5, month: "2026-11" }]
        })
      )
    );

    expect(text).toContain("• 1 transaction");
    expect(text).toContain("• 0 pending payments");
    expect(text).toContain("• 1 category");
    expect(text).toContain("• 1 budget");
  });

  it("warns about skipped records", () => {
    const text = describeBackup(
      validateAppData(
        backupData({ transactions: [goodTransaction, { ...goodTransaction, id: "x", amount: -1 }] })
      )
    );

    expect(text).toContain("1 damaged record will be skipped");
    expect(text).toContain("invalid amount");
  });

  it("compares with the data that will be replaced", () => {
    const backup = validateAppData(backupData());
    const current = validateAppData(
      backupData({ transactions: [goodTransaction, { ...goodTransaction, id: "t2" }] })
    ).data;

    expect(describeBackup(backup, current)).toContain(
      "It replaces what you have now: 2 transactions, 0 pending payments."
    );
  });
});
