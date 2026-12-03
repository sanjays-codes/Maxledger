import { describe, expect, it } from "vitest";
import type { PendingPayment } from "../types";
import { summarizePending } from "./pendingSummary";

const base = { eventAttendedDate: "2026-10-01", receipts: [], createdAt: 1, updatedAt: 1 };

const payments: PendingPayment[] = [
  { ...base, id: "a", customerName: "Late", expectedAmount: 1000, expectedDate: "2026-10-20", status: "pending" },
  { ...base, id: "b", customerName: "Soon", expectedAmount: 500, expectedDate: "2026-12-01", status: "pending" },
  {
    ...base, id: "c", customerName: "Half", expectedAmount: 800, expectedDate: "2026-10-01", status: "partially_paid",
    receipts: [{ id: "r1", amount: 300, receivedDate: "2026-10-05", method: "UPI" }],
  },
  {
    ...base, id: "d", customerName: "Done", expectedAmount: 400, expectedDate: "2026-10-01", status: "paid",
    receipts: [{ id: "r2", amount: 400, receivedDate: "2026-10-05", method: "Cash" }],
  },
  { ...base, id: "e", customerName: "Gone", expectedAmount: 900, expectedDate: "", status: "cancelled" },
];

describe("summarizePending", () => {
  const summary = summarizePending(payments, "2026-11-09");

  it("leaves out paid and cancelled payments", () => {
    expect(summary.open.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("adds up what is still to collect", () => {
    expect(summary.outstanding).toBe(500 + 1000 + 500);
  });

  it("counts overdue payments", () => {
    expect(summary.overdueCount).toBe(1);
    expect(summary.overdueAmount).toBe(1000);
  });
});

describe("summarizePending with a report period", () => {
  const nov = { eventAttendedDate: "2026-11-10", receipts: [], createdAt: 1, updatedAt: 1 };
  const list: PendingPayment[] = [
    { ...nov, id: "n", customerName: "Nov", expectedAmount: 500, expectedDate: "2026-12-04", status: "pending" },
    { ...nov, id: "o", customerName: "Oct", eventAttendedDate: "2026-10-24", expectedAmount: 700, expectedDate: "2026-12-08", status: "pending" },
    { ...nov, id: "u", customerName: "No dates", eventAttendedDate: "", expectedAmount: 100, expectedDate: "", status: "pending" }
  ];
  const range = { from: "2026-11-01", to: "2026-11-31" };
  const summary = summarizePending(list, "2026-12-03", range);

  it("shows only payments whose event is in the period", () => {
    expect(summary.open.map(item => item.id)).toEqual(["n"]);
    expect(summary.outstanding).toBe(500);
  });

  it("counts what was left out so nothing disappears silently", () => {
    expect(summary.outsideCount).toBe(2);
    expect(summary.outsideAmount).toBe(800);
  });

  it("keeps every open payment when no period is given", () => {
    expect(summarizePending(list, "2026-12-03").open).toHaveLength(3);
  });
});
