import { describe, expect, it } from "vitest";
import {
  CLOUD_LIMIT_BYTES,
  WARN_BYTES,
  formatKb,
  measureLedgerBytes,
  usageLevel,
  usagePercent
} from "./storageUsage";

describe("storage usage", () => {
  it("picks a level from the size", () => {
    expect(usageLevel(0)).toBe("ok");
    expect(usageLevel(599_999)).toBe("ok");
    expect(usageLevel(600_000)).toBe("watch");
    expect(usageLevel(WARN_BYTES - 1)).toBe("watch");
    expect(usageLevel(WARN_BYTES)).toBe("full");
    expect(usageLevel(CLOUD_LIMIT_BYTES * 2)).toBe("full");
  });

  it("gives a percent between 0 and 100", () => {
    expect(usagePercent(0)).toBe(0);
    expect(usagePercent(-5)).toBe(0);
    expect(usagePercent(Number.NaN)).toBe(0);
    expect(usagePercent(250_000)).toBe(25);
    expect(usagePercent(CLOUD_LIMIT_BYTES)).toBe(100);
    expect(usagePercent(CLOUD_LIMIT_BYTES * 3)).toBe(100);
  });

  it("formats kilobytes", () => {
    expect(formatKb(0)).toBe("1 KB");
    expect(formatKb(240_400)).toBe("240 KB");
    expect(formatKb(1_000_000)).toBe("1,000 KB");
  });

  it("measures a ledger, and a bigger ledger is not smaller", async () => {
    const small = await measureLedgerBytes({ transactions: [] });

    const transactions = Array.from({ length: 2000 }, (_, index) => ({
      id: `tx-${index}-${(index * 7919).toString(36)}`,
      title: `Entry ${index * 31}`,
      amount: 100 + (index % 97),
      category: `Category ${index % 13}`,
      type: index % 2 ? "income" : "expense",
      date: "2026-01-01",
      createdAt: 1_700_000_000_000 + index * 977,
      updatedAt: 1_700_000_000_000 + index * 977
    }));

    const large = await measureLedgerBytes({ transactions });

    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
  });
});
