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
