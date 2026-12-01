import type { AppData, PendingPayment } from "../types";
import { receivedTotal } from "./pendingMath";
import { isValidIsoDate, parseMoney } from "./validation";

/** The details of a pending payment that can be corrected after it is saved. */
export interface PendingPaymentEdit {
  customerName: string;
  expectedAmount: number;
  /** An empty string means no expected receiving date. */
  expectedDate: string;
  /** An empty string means no event date. */
  eventAttendedDate: string;
  /** Where it took place. Left out keeps the current value; empty clears it. */
  location?: string;
  /** Time in, "HH:MM". Left out keeps the current value; empty clears it. */
  inTime?: string;
  /** Time out, "HH:MM". Left out keeps the current value; empty clears it. */
  outTime?: string;
  /** Income category. Left out or empty keeps the current category. */
  category?: string;
  notes: string;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Why an edit cannot be saved, or null when it is fine. */
export function pendingEditProblem(
  payment: PendingPayment,
  edit: PendingPaymentEdit
): string | null {
  if (!edit.customerName.trim()) return "Enter a name.";

  const amount = parseMoney(edit.expectedAmount);

  if (amount === null) return "Enter an amount above 0.";

  const received = receivedTotal(payment);

  if (amount < received) {
    return `The expected amount cannot be less than the ₹${received.toLocaleString("en-IN")} already received.`;
  }

  if (edit.expectedDate && !isValidIsoDate(edit.expectedDate)) {
    return "Enter a valid expected receiving date.";
  }

  if (edit.eventAttendedDate && !isValidIsoDate(edit.eventAttendedDate)) {
    return "Enter a valid event date.";
  }

  if (edit.inTime && !TIME_PATTERN.test(edit.inTime)) return "Enter a valid in time.";
  if (edit.outTime && !TIME_PATTERN.test(edit.outTime)) return "Enter a valid out time.";

  return null;
}

/**
 * Corrects the details of a pending payment.
 *
 * Money already received is never touched: receipts and their income entries
 * keep their amounts and dates. The income entries only follow the name and
 * the event date, so the transaction list stays in step with the payment.
 * Cancelled payments and invalid edits leave the data unchanged.
 */
export function applyPendingEdit(
  data: AppData,
  paymentId: string,
  edit: PendingPaymentEdit,
  now: number
): AppData {
  const payment = data.pendingPayments.find(item => item.id === paymentId);

  if (!payment || payment.status === "cancelled") return data;
  if (pendingEditProblem(payment, edit) !== null) return data;

  const customerName = edit.customerName.trim();
  const expectedAmount = parseMoney(edit.expectedAmount) as number;
  const eventAttendedDate = edit.eventAttendedDate || undefined;
  const category = edit.category?.trim() || payment.category;
  const categoryChanged = category !== payment.category;

  const location =
    edit.location === undefined ? payment.location : edit.location.trim() || undefined;
  const inTime = edit.inTime === undefined ? payment.inTime : edit.inTime || undefined;
  const outTime = edit.outTime === undefined ? payment.outTime : edit.outTime || undefined;

  const updated: PendingPayment = {
    ...payment,
    customerName,
    expectedAmount,
    expectedDate: edit.expectedDate,
    eventAttendedDate,
    location,
    inTime,
    outTime,
    category,
    notes: edit.notes.trim(),
    updatedAt: now
  };

  const oldTitle = `Payment received - ${payment.customerName}`;
  const newTitle = `Payment received - ${customerName}`;

  return {
    ...data,
    pendingPayments: data.pendingPayments.map(item =>
      item.id === paymentId ? updated : item
    ),
    transactions: data.transactions.map(item => {
      if (item.paymentId !== paymentId) return item;

      return {
        ...item,
        // Only rename an entry that still has the automatic title.
        title: item.title === oldTitle ? newTitle : item.title,
        eventAttendedDate,
        // Income already received follows the payment's category.
        category: categoryChanged && category ? category : item.category,
        updatedAt: now
      };
    })
  };
}
