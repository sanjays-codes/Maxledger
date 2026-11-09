/**
 * Pending-payment figures for the Analytics report PDFs. Only money that is
 * still to be collected counts: paid and cancelled payments are left out.
 */
import type { PendingPayment } from "../types";
import {
  localToday,
  pendingStatusKey,
  remainingAmount,
  type PendingStatusKey
} from "./pendingMath";

export interface PendingSummary {
  /** Payments still open, soonest due first; no due date goes last. */
  open: PendingPayment[];
  outstanding: number;
  overdueCount: number;
  overdueAmount: number;
  statusOf: (payment: PendingPayment) => PendingStatusKey;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function summarizePending(
  payments: PendingPayment[],
  today = localToday()
): PendingSummary {
  const statusOf = (payment: PendingPayment) => pendingStatusKey(payment, today);

  const open = payments
    .filter(item => !["paid", "cancelled"].includes(statusOf(item)))
    .sort((a, b) =>
      (a.expectedDate || "9999-12-31").localeCompare(b.expectedDate || "9999-12-31")
    );

  const overdue = open.filter(item => statusOf(item) === "overdue");

  return {
    open,
    outstanding: round2(open.reduce((sum, item) => sum + remainingAmount(item), 0)),
    overdueCount: overdue.length,
    overdueAmount: round2(overdue.reduce((sum, item) => sum + remainingAmount(item), 0)),
    statusOf
  };
}
