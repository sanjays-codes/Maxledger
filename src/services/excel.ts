
import type { PendingPayment, Transaction } from "../types";
import { PENDING_STATUS_LABELS, pendingStatusKey, receivedTotal, remainingAmount } from "./pendingMath";
import { saveFileToDevice } from "./files";
import { showError, showToast } from "./toast";

function escapeCSV(value: unknown): string {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

export async function exportTransactionsCSV(
  transactions: Transaction[]
): Promise<void> {
  if (!transactions.length) {
    showToast("No transactions available to export.");
    return;
  }

  try {
    const headers = [
      "Date",
      "Title",
      "Type",
      "Category",
      "Amount",
      "Event Attended Date",
      "Payment Date",
      "Notes"
    ];

    const rows = transactions.map(transaction => [
      transaction.date,
      transaction.title,
      transaction.type,
      transaction.category,
      transaction.amount,
      transaction.eventAttendedDate || "",
      transaction.paymentDate || "",
      transaction.notes || ""
    ]);

    const csv = [
      headers.map(escapeCSV).join(","),
      ...rows.map(row => row.map(escapeCSV).join(","))
    ].join("\r\n");

    const filename = `MaxLedger-Transactions-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    await saveFileToDevice(
      filename,
      { text: "\uFEFF" + csv },
      "text/csv;charset=utf-8"
    );
  } catch (error) {
    console.error("CSV export failed:", error);
    showError("Unable to export CSV. Please try again.");
  }
}

/** Pending payments as a CSV file, one row per payment, with the income category. */
export async function exportPendingPaymentsCSV(
  payments: PendingPayment[]
): Promise<void> {
  if (!payments.length) {
    showToast("No pending payments available to export.");
    return;
  }

  try {
    const headers = [
      "Customer",
      "Category",
      "Expected Amount",
      "Received",
      "Remaining",
      "Expected Date",
      "Event Attended Date",
      "Status",
      "Notes"
    ];

    const rows = payments.map(payment => [
      payment.customerName,
      payment.category || "Pending payment",
      payment.expectedAmount,
      receivedTotal(payment),
      remainingAmount(payment),
      payment.expectedDate || "",
      payment.eventAttendedDate || "",
      PENDING_STATUS_LABELS[pendingStatusKey(payment)],
      payment.notes || ""
    ]);

    const csv = [
      headers.map(escapeCSV).join(","),
      ...rows.map(row => row.map(escapeCSV).join(","))
    ].join("\r\n");

    const filename = `MaxLedger-Pending-Payments-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    await saveFileToDevice(
      filename,
      { text: "\uFEFF" + csv },
      "text/csv;charset=utf-8"
    );
  } catch (error) {
    console.error("Pending payments CSV export failed:", error);
    showError("Unable to export CSV. Please try again.");
  }
}
