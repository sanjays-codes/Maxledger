
import { useRef, useState, type FormEvent } from "react";
import { Plus, Wallet, CheckCircle, X, Search, Trash2, Pencil, FileText } from "lucide-react";
import type { PendingPayment, PaymentReceipt } from "../types";
import { confirmAction } from "../services/confirm";
import { today } from "../services/format";
import { pendingEditProblem, type PendingPaymentEdit } from "../services/pendingEdit";
import { exportPendingReceiptPdf } from "../services/pendingReceipt";
import { isValidIsoDate, parseMoney } from "../services/validation";
import { useBackClose } from "../hooks/useBackClose";
import FilterChips from "./FilterChips";
import EmptyState from "./EmptyState";
import { RANGE_PRESETS, rangeForPreset, toIsoDate, type RangePreset } from "../services/dateRanges";
import {
  outstandingAmount,
  pendingStatusKey,
  receivedTotal,
  remainingAmount
} from "../services/pendingMath";

interface Props {
  payments: PendingPayment[];
  onChange: (payments: PendingPayment[]) => void;
  onReceive: (paymentId: string, receipt: PaymentReceipt) => void;
  /** Corrects a payment's details. Money already received is not changed. */
  onEdit: (paymentId: string, changes: PendingPaymentEdit) => void;
  /** Permanently removes a pending payment and the income it created. */
  onDelete: (paymentId: string) => void;
  onExportExcel?: () => void;
  /** Receives the payments currently shown and a label describing the filters. */
  onExportPdf?: (payments: PendingPayment[], label: string) => void;
}

export default function PendingPayments({
  payments,
  onChange,
  onReceive,
  onEdit,
  onDelete,
  onExportExcel,
  onExportPdf
}: Props) {
  const [showForm, setShowForm] = useState(false);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [datePreset, setDatePreset] = useState<RangePreset>("all");
  const receiveLock = useRef(false);

  useBackClose(showForm, () => setShowForm(false));
  useBackClose(receivingId !== null, () => setReceivingId(null));
  useBackClose(editingId !== null, () => setEditingId(null));

  // Only one form is open at a time, and each one starts without an old error.
  function openAddForm() {
    setFormError("");
    setEditingId(null);
    setReceivingId(null);
    setShowForm(true);
  }

  function openReceiveForm(id: string) {
    setFormError("");
    setShowForm(false);
    setEditingId(null);
    setReceivingId(id);
  }

  function openEditForm(id: string) {
    setFormError("");
    setShowForm(false);
    setReceivingId(null);
    setEditingId(id);
  }

  const remaining = remainingAmount;
  const getStatus = (payment: PendingPayment) => pendingStatusKey(payment);

  const money = (amount: number) =>
    `₹${amount.toLocaleString("en-IN", {
      maximumFractionDigits: 2
    })}`;

  function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const customerName = String(form.get("customerName") || "").trim();
    const expectedAmount = parseMoney(form.get("expectedAmount"));
    const expectedDate = String(form.get("expectedDate") || "");
    const eventAttendedDate = String(form.get("eventAttendedDate") || "");
    const notes = String(form.get("notes") || "").trim();

    if (!customerName) {
      setFormError("Enter a name.");
      return;
    }

    if (expectedAmount === null) {
      setFormError("Enter an amount above 0.");
      return;
    }

    if (
      (expectedDate && !isValidIsoDate(expectedDate)) ||
      (eventAttendedDate && !isValidIsoDate(eventAttendedDate))
    ) {
      setFormError("Enter valid dates.");
      return;
    }

    const now = Date.now();

    const payment: PendingPayment = {
      id: crypto.randomUUID(),
      customerName,
      expectedAmount,
      expectedDate,
      eventAttendedDate: eventAttendedDate || undefined,
      status: "pending",
      receipts: [],
      notes,
      createdAt: now,
      updatedAt: now
    };

    onChange([payment, ...payments]);
    setFormError("");
    setShowForm(false);
  }

  function receivePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!receivingId) return;

    const form = new FormData(event.currentTarget);
    const amount = parseMoney(form.get("amount"));
    const method = String(form.get("method") || "Other");
    const notes = String(form.get("notes") || "").trim();
    const receivedDate = String(form.get("receivedDate") || "");

    const payment = payments.find(item => item.id === receivingId);

    if (!payment) return;

    if (amount === null) {
      setFormError("Enter an amount above 0.");
      return;
    }

    if (amount > remaining(payment)) {
      setFormError(`Only ${money(remaining(payment))} is still due.`);
      return;
    }

    // The money may have arrived earlier, but never in the future.
    if (!isValidIsoDate(receivedDate) || receivedDate > today()) {
      setFormError("Choose the date you received it. It cannot be in the future.");
      return;
    }

    const receipt: PaymentReceipt = {
      id: crypto.randomUUID(),
      amount,
      method,
      receivedDate,
      notes
    };

    if (receiveLock.current) return;
    receiveLock.current = true;
    window.setTimeout(() => {
      receiveLock.current = false;
    }, 800);

    onReceive(receivingId, receipt);
    setFormError("");
    setReceivingId(null);
  }

  function editPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const payment = payments.find(item => item.id === editingId);

    if (!editingId || !payment) return;

    const form = new FormData(event.currentTarget);

    const changes: PendingPaymentEdit = {
      customerName: String(form.get("customerName") || "").trim(),
      expectedAmount: parseMoney(form.get("expectedAmount")) ?? 0,
      expectedDate: String(form.get("expectedDate") || ""),
      eventAttendedDate: String(form.get("eventAttendedDate") || ""),
      notes: String(form.get("notes") || "").trim()
    };

    const problem = pendingEditProblem(payment, changes);

    if (problem) {
      setFormError(problem);
      return;
    }

    onEdit(editingId, changes);
    setFormError("");
    setEditingId(null);
  }

  async function cancelPayment(id: string) {
    const payment = payments.find(item => item.id === id);
    if (!payment) return;

    const confirmed = await confirmAction(
      `Cancel the pending payment for ${payment.customerName}? Money already received stays recorded.`,
      { title: "Cancel payment", confirmLabel: "Cancel payment", cancelLabel: "Keep", danger: true }
    );

    if (!confirmed) return;

    onChange(payments.map(item =>
      item.id === id
        ? { ...item, status: "cancelled", updatedAt: Date.now() }
        : item
    ));
  }

  async function deletePayment(id: string) {
    const payment = payments.find(item => item.id === id);
    if (!payment) return;

    const count = payment.receipts.length;

    const message = count > 0
      ? `Permanently delete the payment for ${payment.customerName}? ` +
        `This also removes its ${count} received payment${count === 1 ? "" : "s"} ` +
        `and the matching income ${count === 1 ? "entry" : "entries"} from your transactions.`
      : `Permanently delete the payment for ${payment.customerName}?`;

    const confirmed = await confirmAction(message, {
      title: "Delete payment",
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      danger: true
    });

    if (!confirmed) return;

    onDelete(id);
  }

  // A payment belongs to the month of its expected receiving date. If that is
  // not set it falls back to the event date, then to the day it was added.
  const referenceDate = (payment: PendingPayment) =>
    payment.expectedDate ||
    payment.eventAttendedDate ||
    toIsoDate(new Date(payment.createdAt));

  const range = rangeForPreset(datePreset);

  const inDateRange = (payment: PendingPayment) => {
    if (datePreset === "all") return true;
    const date = referenceDate(payment);
    return date >= range.from && date <= range.to;
  };

  const query = search.trim().toLowerCase();

  const matchesSearch = (payment: PendingPayment) =>
    !query ||
    payment.customerName.toLowerCase().includes(query) ||
    (payment.notes || "").toLowerCase().includes(query) ||
    String(payment.expectedAmount).includes(query);

  // Status counts follow the date range and search, so each chip shows what it would give you.
  const baseList = payments.filter(
    payment => inDateRange(payment) && matchesSearch(payment)
  );

  const statusOrder = [
    "all",
    "pending",
    "partially_paid",
    "overdue",
    "paid",
    "cancelled"
  ] as const;

  const statusLabels: Record<(typeof statusOrder)[number], string> = {
    all: "All",
    pending: "Pending",
    partially_paid: "Partially paid",
    overdue: "Overdue",
    paid: "Paid",
    cancelled: "Cancelled"
  };

  const statusChips = statusOrder.map(id => ({
    id,
    label: statusLabels[id],
    count:
      id === "all"
        ? baseList.length
        : baseList.filter(payment => getStatus(payment) === id).length
  }));

  const filteredPayments = baseList.filter(
    payment => filter === "all" || getStatus(payment) === filter
  );

  // Describes what is on screen so the PDF header says what it contains.
  const exportLabel = [
    filter === "all" ? "All payments" : statusLabels[filter as (typeof statusOrder)[number]],
    datePreset === "all"
      ? ""
      : RANGE_PRESETS.find(preset => preset.id === datePreset)?.label || "",
    query ? `Search "${search.trim()}"` : ""
  ].filter(Boolean).join(" · ");

  return (
    <section className="pending-module">
      <div className="pending-heading">
        <div>
          <p>PAYMENT TRACKER</p>
        </div>

        <button className="add-button" onClick={openAddForm}>
          <Plus size={17} /> Add
        </button>
      </div>

      {onExportExcel && (
        <button
          type="button"
          className="excel-export-button"
          onClick={onExportExcel}
          disabled={payments.length === 0}
        >
          ↓ Export Excel
        </button>
      )}

      {onExportPdf && (
        <button
          type="button"
          className="excel-export-button"
          onClick={() => onExportPdf(filteredPayments, exportLabel)}
          disabled={filteredPayments.length === 0}
        >
          ↓ Export PDF
        </button>
      )}

      <div className="pending-summary">
        <span>Outstanding amount</span>
        <h2>{money(outstandingAmount(payments))}</h2>
      </div>

      {showForm && (
        <form className="transaction-form" onSubmit={addPayment}>
          <h3>New pending payment</h3>

          {formError && <p className="form-error" role="alert">{formError}</p>}

          <label htmlFor="pending-customer-or-event-name">Customer or event name</label>
          <input id="pending-customer-or-event-name" name="customerName" required maxLength={100}
            placeholder="Customer / Event" />

          <label htmlFor="pending-expected-amount">Expected amount (₹)</label>
          <input id="pending-expected-amount" name="expectedAmount" type="number"
            min="0.01" step="0.01" inputMode="decimal" required />

          <label htmlFor="pending-event-attended-date">Event attended date</label>
          <input id="pending-event-attended-date" name="eventAttendedDate" type="date" />

          <label htmlFor="pending-expected-receiving-date-optional">Expected receiving date (optional)</label>
          <input id="pending-expected-receiving-date-optional" name="expectedDate" type="date" />

          <label htmlFor="pending-notes">Notes</label>
          <input id="pending-notes" name="notes" maxLength={300}
            placeholder="Optional notes" />

          <button className="submit-button">Save pending payment</button>

          <button type="button" className="cancel-button"
            onClick={() => { setFormError(""); setShowForm(false); }}>
            Cancel
          </button>
        </form>
      )}

      <div className="transaction-search">
        <Search size={18} />
        <input aria-label="Search pending payments"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search customer, notes or amount"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={16} />
          </button>
        )}
      </div>

      <p className="filter-caption">Month (by expected date)</p>
      <FilterChips
        label="Month"
        chips={RANGE_PRESETS.filter(preset => preset.id !== "last-30")}
        value={datePreset}
        onChange={setDatePreset}
      />

      <FilterChips
        label="Payment status"
        chips={statusChips}
        value={filter as (typeof statusOrder)[number]}
        onChange={setFilter}
      />

      <div className="pending-list">
        {filteredPayments.length === 0 ? (
          payments.length === 0 ? (
            <EmptyState
              icon={<Wallet />}
              title="No pending payments"
              hint="Add a payment to track money owed to you."
              actionLabel="Add payment"
              onAction={openAddForm}
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title="No matching payments"
              hint="Nothing fits the current search or filters."
              actionLabel="Clear filters"
              onAction={() => {
                setSearch("");
                setFilter("all");
                setDatePreset("all");
              }}
            />
          )
        ) : filteredPayments.map(payment => {
          const status = getStatus(payment);

          return (
            <article className="pending-card" key={payment.id}>
              <div className="pending-card-top">
                <div>
                  <h3>{payment.customerName}</h3>
                  {payment.eventAttendedDate && (
                    <p>Event attended: {payment.eventAttendedDate}</p>
                  )}
                  <p>
                    Expected: {payment.expectedDate || "No date set"}
                  </p>
                </div>
                <span className={`payment-status ${status}`}>
                  {status.replace("_", " ")}
                </span>
              </div>

              <div className="pending-amounts">
                <div>
                  <span>Expected</span>
                  <strong>{money(payment.expectedAmount)}</strong>
                </div>
                <div>
                  <span>Received</span>
                  <strong>{money(receivedTotal(payment))}</strong>
                </div>
                <div>
                  <span>Remaining</span>
                  <strong>{money(remaining(payment))}</strong>
                </div>
              </div>

              {payment.receipts.length > 0 && (
                <details className="payment-history">
                  <summary>Payment history ({payment.receipts.length})</summary>
                  {payment.receipts.map(receipt => (
                    <div className="payment-history-row" key={receipt.id}>
                      <p>
                        {receipt.receivedDate} · {receipt.method} · {money(receipt.amount)}
                      </p>
                      <button
                        type="button"
                        className="receipt-button"
                        aria-label={`Print receipt for ${money(receipt.amount)} received on ${receipt.receivedDate}`}
                        onClick={() => void exportPendingReceiptPdf(payment, receipt)}
                      >
                        <FileText size={14} /> Receipt
                      </button>
                    </div>
                  ))}
                </details>
              )}

              {status !== "paid" && status !== "cancelled" && (
                <div className="pending-actions">
                  <button className="add-button"
                    onClick={() => openReceiveForm(payment.id)}>
                    <CheckCircle size={15} /> Record received
                  </button>

                  <button className="cancel-button"
                    onClick={() => cancelPayment(payment.id)}>
                    Cancel payment
                  </button>
                </div>
              )}

              <div className="pending-actions">
                {status !== "cancelled" && (
                  <button
                    type="button"
                    className="cancel-button"
                    aria-label={`Edit payment for ${payment.customerName}`}
                    onClick={() => openEditForm(payment.id)}
                  >
                    <Pencil size={15} /> Edit
                  </button>
                )}

                <button
                  type="button"
                  className="cancel-button"
                  aria-label={`Delete payment for ${payment.customerName}`}
                  onClick={() => deletePayment(payment.id)}
                >
                  <Trash2 size={15} /> Delete
                </button>
              </div>

              {receivingId === payment.id && (
                <form className="transaction-form" onSubmit={receivePayment}>
                  <h3>Record received amount</h3>

                  {formError && <p className="form-error" role="alert">{formError}</p>}

                  <label htmlFor="pending-amount-received">Amount received (₹)</label>
                  <input id="pending-amount-received" name="amount" type="number" min="0.01"
                    max={remaining(payment)} step="0.01" inputMode="decimal" required />

                  <label htmlFor="pending-date-received">Date received</label>
                  <input id="pending-date-received" name="receivedDate" type="date"
                    defaultValue={today()} max={today()} required />

                  <label htmlFor="pending-payment-method">Payment method</label>
                  <select id="pending-payment-method" name="method">
                    <option>UPI</option>
                    <option>Bank transfer</option>
                    <option>Cash</option>
                    <option>Other</option>
                  </select>

                  <label htmlFor="pending-notes-2">Notes</label>
                  <input id="pending-notes-2" name="notes" maxLength={200} />

                  <button className="submit-button">
                    Confirm received
                  </button>

                  <button type="button" className="cancel-button"
                    onClick={() => { setFormError(""); setReceivingId(null); }}>
                    <X size={15} /> Close
                  </button>
                </form>
              )}

              {editingId === payment.id && (
                <form className="transaction-form" onSubmit={editPayment}>
                  <h3>Edit payment</h3>

                  {formError && <p className="form-error" role="alert">{formError}</p>}

                  <label htmlFor="pending-edit-name">Customer or event name</label>
                  <input id="pending-edit-name" name="customerName" required maxLength={100}
                    defaultValue={payment.customerName} />

                  <label htmlFor="pending-edit-amount">Expected amount (₹)</label>
                  <input id="pending-edit-amount" name="expectedAmount" type="number"
                    min={Math.max(0.01, receivedTotal(payment))} step="0.01"
                    inputMode="decimal" required defaultValue={payment.expectedAmount} />

                  <label htmlFor="pending-edit-event-date">Event attended date</label>
                  <input id="pending-edit-event-date" name="eventAttendedDate" type="date"
                    defaultValue={payment.eventAttendedDate || ""} />

                  <label htmlFor="pending-edit-expected-date">Expected receiving date (optional)</label>
                  <input id="pending-edit-expected-date" name="expectedDate" type="date"
                    defaultValue={payment.expectedDate || ""} />

                  <label htmlFor="pending-edit-notes">Notes</label>
                  <input id="pending-edit-notes" name="notes" maxLength={300}
                    defaultValue={payment.notes || ""} />

                  <p className="form-hint">
                    Money already received is not changed.
                  </p>

                  <button className="submit-button">Save changes</button>

                  <button type="button" className="cancel-button"
                    onClick={() => { setFormError(""); setEditingId(null); }}>
                    <X size={15} /> Close
                  </button>
                </form>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
