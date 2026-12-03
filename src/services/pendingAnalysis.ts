/**
 * Figures for the pending payments report. Pending money is expected money,
 * never income: nothing here touches the ledger totals.
 */
import type { PendingPayment } from "../types";
import { sumMoney } from "./money";
import {
  localToday,
  PENDING_STATUS_LABELS,
  pendingStatusKey,
  receivedTotal,
  remainingAmount,
  type PendingStatusKey
} from "./pendingMath";

export interface StatusRow {
  key: PendingStatusKey;
  label: string;
  count: number;
  expected: number;
  /** Still to collect. Always 0 for paid and cancelled. */
  remaining: number;
}

export interface CustomerRow {
  name: string;
  count: number;
  expected: number;
  received: number;
  remaining: number;
  /** Earliest expected date among their open payments, or "". */
  nextDate: string;
}

export interface PendingAnalysis {
  statuses: StatusRow[];
  customers: CustomerRow[];
  /** Expected total, cancelled payments left out. */
  expected: number;
  received: number;
  outstanding: number;
  overdueCount: number;
  overdueAmount: number;
  /** Open, not overdue, with an expected date today or later. */
  upcomingCount: number;
  upcomingAmount: number;
  /** Open with no expected date. */
  undatedCount: number;
  undatedAmount: number;
}

const ORDER: PendingStatusKey[] = ["overdue", "pending", "partially_paid", "paid", "cancelled"];
const isOpenKey = (key: PendingStatusKey) => key !== "paid" && key !== "cancelled";

export const customerName = (payment: PendingPayment): string =>
  payment.customerName?.trim() || payment.category?.trim() || "Unnamed";

export function analyzePending(payments: readonly PendingPayment[], today = localToday()): PendingAnalysis {
  const keyed = payments.map(payment => ({ payment, key: pendingStatusKey(payment, today) }));
  const open = keyed.filter(item => isOpenKey(item.key));
  const remainingOf = (item: { payment: PendingPayment; key: PendingStatusKey }) =>
    isOpenKey(item.key) ? remainingAmount(item.payment) : 0;

  const statuses = ORDER.map(key => {
    const rows = keyed.filter(item => item.key === key);
    return {
      key,
      label: PENDING_STATUS_LABELS[key],
      count: rows.length,
      expected: sumMoney(rows.map(item => item.payment.expectedAmount)),
      remaining: sumMoney(rows.map(remainingOf))
    };
  }).filter(row => row.count > 0);

  const byName = new Map<string, typeof open>();
  for (const item of open) {
    const name = customerName(item.payment);
    byName.set(name, [...(byName.get(name) ?? []), item]);
  }

  const customers = [...byName.entries()]
    .map(([name, rows]) => ({
      name,
      count: rows.length,
      expected: sumMoney(rows.map(item => item.payment.expectedAmount)),
      received: sumMoney(rows.map(item => receivedTotal(item.payment))),
      remaining: sumMoney(rows.map(remainingOf)),
      nextDate: rows.map(item => item.payment.expectedDate).filter(Boolean).sort()[0] ?? ""
    }))
    .filter(row => row.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const overdue = open.filter(item => item.key === "overdue");
  const upcoming = open.filter(
    item => item.key !== "overdue" && item.payment.expectedDate && item.payment.expectedDate >= today
  );
  const undated = open.filter(item => !item.payment.expectedDate);

  return {
    statuses,
    customers,
    expected: sumMoney(keyed.filter(item => item.key !== "cancelled").map(item => item.payment.expectedAmount)),
    received: sumMoney(keyed.filter(item => item.key !== "cancelled").map(item => receivedTotal(item.payment))),
    outstanding: sumMoney(open.map(remainingOf)),
    overdueCount: overdue.length,
    overdueAmount: sumMoney(overdue.map(remainingOf)),
    upcomingCount: upcoming.length,
    upcomingAmount: sumMoney(upcoming.map(remainingOf)),
    undatedCount: undated.length,
    undatedAmount: sumMoney(undated.map(remainingOf))
  };
}
