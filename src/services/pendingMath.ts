import type { PendingPayment } from "../types";

export type PendingStatusKey =
  | "pending"
  | "partially_paid"
  | "overdue"
  | "paid"
  | "cancelled";

export const PENDING_STATUS_LABELS: Record<PendingStatusKey, string> = {
  pending: "Pending",
  partially_paid: "Partially paid",
  overdue: "Overdue",
  paid: "Paid",
  cancelled: "Cancelled"
};

// Rounded to paise so decimal drift (0.1 + 0.2) never leaves a fake balance.
const round2 = (value: number) => Math.round(value * 100) / 100;

export const localToday = (): string =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

export const receivedTotal = (payment: PendingPayment): number =>
  round2(payment.receipts.reduce((sum, receipt) => sum + receipt.amount, 0));

export const remainingAmount = (payment: PendingPayment): number =>
  Math.max(0, round2(payment.expectedAmount - receivedTotal(payment)));

export function pendingStatusKey(
  payment: PendingPayment,
  today = localToday()
): PendingStatusKey {
  if (payment.status === "cancelled") return "cancelled";
  if (remainingAmount(payment) === 0) return "paid";
  if (receivedTotal(payment) > 0) return "partially_paid";
  if (payment.expectedDate && payment.expectedDate < today) return "overdue";

  return "pending";
}

/** Money still to collect: everything that is not paid or cancelled. */
export const outstandingAmount = (payments: PendingPayment[]): number =>
  round2(
    payments
      .filter(item => !["paid", "cancelled"].includes(pendingStatusKey(item)))
      .reduce((sum, item) => sum + remainingAmount(item), 0)
  );
