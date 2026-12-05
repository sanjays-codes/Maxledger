/**
 * Event profit: what an event really earned.
 *
 * Revenue is money actually received on the customer payments linked to the
 * event (a payment is linked through its own `distributionId`, so it can
 * belong to one event only and can never be counted twice). Team cost is what
 * has actually been paid to the team in Cash Distribution. Team payments are
 * not ledger transactions, so nothing is double counted.
 *

 *   actual profit = money received - team paid - other event expenses
 *
 * Other event expenses are ordinary expense transactions carrying the event's
 * `distributionId`, so they are real ledger entries counted once.
 *
 * Expected money and unpaid team amounts are shown apart and never enter profit.
 */
import type { CashDistribution, PendingPayment, Transaction } from "../types";
import { eventAllocated, eventPaid } from "./distributionMath";
import { subMoney, sumMoney } from "./money";
import { receivedTotal, remainingAmount } from "./pendingMath";

export interface EventProfit {
  /** Customer payments linked to this event. */
  linkedCount: number;
  /** Actually received, cancelled payments included (that money stays recorded). */
  revenue: number;
  /** Expected from customers, cancelled payments left out. */
  expected: number;
  /** Still to collect. Not cash. */
  outstanding: number;
  teamAllocated: number;
  teamPaid: number;
  /** Allocated to the team but not yet paid. */
  teamUnpaid: number;
  /** Expense transactions linked to this event (venue, food, ...). */
  otherExpenses: number;
  /** revenue - teamPaid - otherExpenses. Negative means a loss so far. */
  profit: number;
  /** Profit as a percent of revenue, or null when nothing was received. */
  margin: number | null;
  /** Received / expected for open and paid payments, 0 to 100, or null with no expected amount. */
  collectedPercent: number | null;
}

export const paymentsOfEvent = (payments: readonly PendingPayment[], eventId: string) =>
  payments.filter(payment => payment.distributionId === eventId);

export const expensesOfEvent = (transactions: readonly Transaction[], eventId: string) =>
  transactions.filter(item => item.type === "expense" && item.distributionId === eventId);

export function eventProfit(
  event: CashDistribution,
  payments: readonly PendingPayment[],
  transactions: readonly Transaction[] = []
): EventProfit {
  const linked = paymentsOfEvent(payments, event.id);
  const active = linked.filter(payment => payment.status !== "cancelled");

  const revenue = sumMoney(linked.map(receivedTotal));
  const expected = sumMoney(active.map(payment => payment.expectedAmount));
  const received = sumMoney(active.map(receivedTotal));
  const teamPaid = eventPaid(event);
  const teamAllocated = eventAllocated(event);
  const otherExpenses = sumMoney(expensesOfEvent(transactions, event.id).map(item => item.amount));
  const profit = subMoney(subMoney(revenue, teamPaid), otherExpenses);

  return {
    linkedCount: linked.length,
    revenue,
    expected,
    outstanding: sumMoney(active.map(remainingAmount)),
    teamAllocated,
    teamPaid,
    teamUnpaid: Math.max(0, subMoney(teamAllocated, teamPaid)),
    otherExpenses,
    profit,
    margin: revenue > 0 ? (profit / revenue) * 100 : null,
    collectedPercent: expected > 0 ? Math.min(100, (received / expected) * 100) : null
  };
}

/** Payments that can still be linked to this event: unlinked and not cancelled. */
export const linkablePayments = (payments: readonly PendingPayment[]) =>
  payments.filter(payment => !payment.distributionId && payment.status !== "cancelled");

/** Links a payment to an event, or unlinks it with `null`. Money and receipts are untouched. */
export function setPaymentLink(
  payments: PendingPayment[],
  paymentId: string,
  eventId: string | null,
  now: number
): PendingPayment[] {
  return payments.map(payment =>
    payment.id === paymentId ? { ...payment, distributionId: eventId ?? undefined, updatedAt: now } : payment
  );
}

/** One line per event for side-by-side comparison, newest event first. Events with no linked data are left out. */
export function compareEvents(
  events: readonly CashDistribution[],
  payments: readonly PendingPayment[],
  transactions: readonly Transaction[]
) {
  return events
    .map(event => ({ event, ...eventProfit(event, payments, transactions) }))
    .filter(row => row.linkedCount > 0 || row.otherExpenses > 0)
    .sort((a, b) => b.event.eventAttendedDate.localeCompare(a.event.eventAttendedDate));
}
