import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Plus,
  Wallet,
  CheckCircle,
  X,
  Search,
  Trash2,
  Pencil,
  FileText,
  Download,
  CalendarDays,
  AlertTriangle,
  MapPin,
  Clock
} from "lucide-react";
import type { Category, PendingPayment, PaymentReceipt } from "../types";
import { confirmAction } from "../services/confirm";
import { labelWithEmoji } from "../services/emoji";
import { formatDate, formatTime12, today } from "../services/format";
import { sumMoney } from "../services/money";
import { pendingEditProblem, type PendingPaymentEdit } from "../services/pendingEdit";
import { exportPendingReceiptPdf } from "../services/pendingReceipt";
import { isValidIsoDate, parseMoney } from "../services/validation";
import { useBackClose } from "../hooks/useBackClose";
import CountUp from "./CountUp";
import { isReducedMotion } from "../services/motionPref";
import SuccessCheck from "./SuccessCheck";
import FilterChips from "./FilterChips";
import EmptyState from "./EmptyState";
import MoneyText from "./MoneyText";
import { RANGE_PRESETS, rangeForPreset, toIsoDate, type RangePreset } from "../services/dateRanges";
import {
  localToday,
  outstandingAmount,
  pendingStatusKey,
  type PendingStatusKey,
  receivedTotal,
  remainingAmount
} from "../services/pendingMath";

interface Props {
  payments: PendingPayment[];
  onChange: (payments: PendingPayment[]) => void;
  /** Income categories the money can be filed under. Optional. */
  categories?: Category[];
  /** The category is the income category chosen for the money received. */
  onReceive: (paymentId: string, receipt: PaymentReceipt, category?: string) => void;
  /** Corrects a payment's details. Money already received is not changed. */
  onEdit: (paymentId: string, changes: PendingPaymentEdit) => void;
  /** Permanently removes a pending payment and the income it created. */
  onDelete: (paymentId: string) => void;
  onExportExcel?: () => void;
  /** Receives the payments currently shown and a label describing the filters. */
  onExportPdf?: (payments: PendingPayment[], label: string) => void;
  /** Receives the payments currently shown. */
  onExportCsv?: (payments: PendingPayment[]) => void;
}

const dayNumber = (iso: string): number => {
  const [year, month, day] = iso.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
};

/** Whole days from today to the date. Negative means the date has passed. */
const daysUntil = (iso: string): number => dayNumber(iso) - dayNumber(localToday());

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/** Which badge colour each payment status uses. The label always says the status too. */
const STATUS_BADGE: Record<PendingStatusKey, string> = {
  pending: "mx-badge--warn",
  partially_paid: "mx-badge--info",
  overdue: "mx-badge--bad",
  paid: "mx-badge--ok",
  cancelled: ""
};

/** The due line on a card: what it says and how urgent it looks. */
function dueInfo(
  payment: PendingPayment,
  status: PendingStatusKey
): { text: string; tone: "late" | "soon" | "calm" } | null {
  const date = payment.expectedDate;

  if (status === "paid" || status === "cancelled") {
    return date ? { text: `Expected ${formatDate(date)}`, tone: "calm" } : null;
  }

  if (!date) return { text: "No due date set", tone: "calm" };

  const days = daysUntil(date);

  if (Number.isNaN(days)) return { text: `Expected ${formatDate(date)}`, tone: "calm" };
  if (days < 0) {
    return { text: `Overdue by ${plural(-days, "day")} · ${formatDate(date)}`, tone: "late" };
  }
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days === 1) return { text: `Due tomorrow · ${formatDate(date)}`, tone: "soon" };
  if (days <= 7) {
    return { text: `Due in ${plural(days, "day")} · ${formatDate(date)}`, tone: "soon" };
  }

  return { text: `Due ${formatDate(date)}`, tone: "calm" };
}

// The card entrance plays once per app session, not on every visit.
let pendingEntrancePlayed = false;

export default function PendingPayments({
  payments,
  categories = [],
  onChange,
  onReceive,
  onEdit,
  onDelete,
  onExportExcel,
  onExportPdf,
  onExportCsv
}: Props) {
  const [showForm, setShowForm] = useState(false);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  // Starts on payments that are still owed (pending, partly paid or overdue).
  const [filter, setFilter] = useState("current");
  const [search, setSearch] = useState("");
  const [datePreset, setDatePreset] = useState<RangePreset>("all");
  const receiveLock = useRef(false);
  const [entering, setEntering] = useState(
    () => !pendingEntrancePlayed && !isReducedMotion()
  );
  const [paidCheck, setPaidCheck] = useState<number | null>(null);
  const outstanding = outstandingAmount(payments);

  useEffect(() => {
    if (!entering) return;

    pendingEntrancePlayed = true;
    const timer = window.setTimeout(() => setEntering(false), 900);
    return () => window.clearTimeout(timer);
  }, [entering]);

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

  const DEFAULT_INCOME_CATEGORY = "Pending payment";

  // "Pending payment" stays the default, then the person's own income categories.
  const incomeCategoryNames = [
    DEFAULT_INCOME_CATEGORY,
    ...categories
      .filter(item => item.type === "income" && item.name !== DEFAULT_INCOME_CATEGORY)
      .map(item => item.name)
  ];

  // A name that is not in the list falls back to the default.
  const pickCategory = (name: string) =>
    incomeCategoryNames.includes(name) ? name : DEFAULT_INCOME_CATEGORY;

  // Keeps a payment's saved category in the list even if that category was deleted later.
  const categoryOptionsFor = (payment: PendingPayment) =>
    payment.category && !incomeCategoryNames.includes(payment.category)
      ? [...incomeCategoryNames, payment.category]
      : incomeCategoryNames;

  // The category name with its emoji, for dropdowns and cards. The saved value stays the plain name.
  const categoryLabel = (name: string) => labelWithEmoji(name, categories, "income");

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
    const location = String(form.get("location") || "").trim();
    const inTime = String(form.get("inTime") || "");
    const outTime = String(form.get("outTime") || "");
    const notes = String(form.get("notes") || "").trim();
    const category = pickCategory(String(form.get("category") || ""));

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
      location: location || undefined,
      inTime: inTime || undefined,
      outTime: outTime || undefined,
      category,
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
    const category = pickCategory(String(form.get("category") || ""));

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

    onReceive(receivingId, receipt, category);
    setFormError("");
    setReceivingId(null);
    setPaidCheck(Date.now());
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
      location: String(form.get("location") || "").trim(),
      inTime: String(form.get("inTime") || ""),
      outTime: String(form.get("outTime") || ""),
      category: String(form.get("category") || "").trim(),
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
    (payment.location || "").toLowerCase().includes(query) ||
    (payment.notes || "").toLowerCase().includes(query) ||
    String(payment.expectedAmount).includes(query);

  // Status counts follow the date range and search, so each chip shows what it would give you.
  const baseList = payments.filter(
    payment => inDateRange(payment) && matchesSearch(payment)
  );

  const statusOrder = [
    "current",
    "all",
    "pending",
    "partially_paid",
    "overdue",
    "paid",
    "cancelled"
  ] as const;

  const statusLabels: Record<(typeof statusOrder)[number], string> = {
    current: "Pending now",
    all: "All",
    pending: "Pending",
    partially_paid: "Partially paid",
    overdue: "Overdue",
    paid: "Paid",
    cancelled: "Cancelled"
  };

  // "current" means still owed: pending, partly paid or overdue.
  const matchesStatus = (payment: PendingPayment, id: string) => {
    if (id === "all") return true;
    const status = getStatus(payment);
    if (id === "current") return status !== "paid" && status !== "cancelled";
    return status === id;
  };

  const statusChips = statusOrder.map(id => ({
    id,
    label: statusLabels[id],
    count:
      id === "all"
        ? baseList.length
        : baseList.filter(payment => matchesStatus(payment, id)).length
  }));

  // Soonest expected receiving date first. Payments with no date go last.
  const filteredPayments = baseList
    .filter(payment => matchesStatus(payment, filter))
    .sort((a, b) => {
      if (a.expectedDate !== b.expectedDate) {
        if (!a.expectedDate) return 1;
        if (!b.expectedDate) return -1;
        return a.expectedDate.localeCompare(b.expectedDate);
      }
      return a.createdAt - b.createdAt;
    });

  // Describes what is on screen so the PDF header says what it contains.
  const exportLabel = [
    filter === "all" ? "All payments" : statusLabels[filter as (typeof statusOrder)[number]],
    datePreset === "all"
      ? ""
      : RANGE_PRESETS.find(preset => preset.id === datePreset)?.label || "",
    query ? `Search "${search.trim()}"` : ""
  ].filter(Boolean).join(" · ");

  // Summary numbers ignore cancelled payments. "Overdue" includes partly paid
  // payments whose date has passed, so the number matches what is still owed late.
  const activePayments = payments.filter(payment => getStatus(payment) !== "cancelled");
  const latePayments = activePayments.filter(
    payment =>
      remaining(payment) > 0 &&
      Boolean(payment.expectedDate) &&
      payment.expectedDate < localToday()
  );
  const lateCount = latePayments.length;
  const lateTotal = sumMoney(latePayments.map(remaining));
  const collectedTotal = sumMoney(activePayments.map(receivedTotal));
  const billedTotal = sumMoney(activePayments.map(payment => payment.expectedAmount));

  return (
    <section className="pending-module pp">
      <div className="pp-hero mx-card mx-card--hero">
        <div className="pp-hero-top">
          <div>
            <span className="pp-eyebrow">Outstanding amount</span>
            <h2 className="pp-hero-amount" aria-label={money(outstanding)}>
              <span aria-hidden="true">
                <CountUp value={outstanding} id="pending-outstanding">
                  {shown => (
                    <MoneyText
                      text={money(shown)}
                      sizeFrom={money(outstanding)}
                      className="mx-money--display"
                    />
                  )}
                </CountUp>
              </span>
            </h2>
            <span
              className={`double-rule${entering ? " mx-grow-x" : ""}`}
              aria-hidden="true"
            />
          </div>

          <button type="button" className="pp-add mx-btn mx-btn--primary" onClick={openAddForm}>
            <Plus size={18} strokeWidth={1.5} /> Add
          </button>
        </div>

        <div className="pp-hero-stats">
          <div className={`pp-stat mx-card-inner${lateCount > 0 ? " pp-stat-alert" : ""}`}>
            <span>
              {lateCount > 0 && <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />}
              Overdue
            </span>
            <strong><MoneyText text={money(lateTotal)} className="mx-money--fit" /></strong>
            <em>{lateCount === 0 ? "Nothing overdue" : plural(lateCount, "payment")}</em>
          </div>

          <div className="pp-stat mx-card-inner">
            <span>Collected</span>
            <strong><MoneyText text={money(collectedTotal)} className="mx-money--fit" /></strong>
            <em>of {money(billedTotal)}</em>
          </div>
        </div>
      </div>

      {showForm && (
        <form className="transaction-form pp-form" onSubmit={addPayment}>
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

          <label htmlFor="pending-location">Location (optional)</label>
          <input id="pending-location" name="location" maxLength={120}
            placeholder="Event location" />

          <div className="form-two-col">
            <div>
              <label htmlFor="pending-in-time">In time</label>
              <input id="pending-in-time" name="inTime" type="time" />
            </div>

            <div>
              <label htmlFor="pending-out-time">Out time</label>
              <input id="pending-out-time" name="outTime" type="time" />
            </div>
          </div>

          <label htmlFor="pending-income-category-new">Income category</label>
          <select id="pending-income-category-new" name="category"
            defaultValue={DEFAULT_INCOME_CATEGORY}>
            {incomeCategoryNames.map(name => (
              <option key={name} value={name}>{categoryLabel(name)}</option>
            ))}
          </select>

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
        <Search size={18} strokeWidth={1.5} />
        <input aria-label="Search pending payments"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search customer, location, notes or amount"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>

      <p className="filter-caption pp-caption">Month (by expected date)</p>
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

      <div className="pp-listbar">
        <p aria-live="polite">
          {filteredPayments.length === payments.length
            ? plural(payments.length, "payment")
            : `${filteredPayments.length} of ${payments.length} payments`}
        </p>

        <div className="pp-export" role="group" aria-label="Export">
          {onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              disabled={payments.length === 0}
            >
              <Download size={18} strokeWidth={1.5} /> Excel
            </button>
          )}

          {onExportCsv && (
            <button
              type="button"
              onClick={() => onExportCsv(filteredPayments)}
              disabled={filteredPayments.length === 0}
            >
              <Download size={18} strokeWidth={1.5} /> CSV
            </button>
          )}

          {onExportPdf && (
            <button
              type="button"
              onClick={() => onExportPdf(filteredPayments, exportLabel)}
              disabled={filteredPayments.length === 0}
            >
              <Download size={18} strokeWidth={1.5} /> PDF
            </button>
          )}
        </div>
      </div>

      <div className={`pending-list${entering ? " mx-stagger" : ""}`}>
        {filteredPayments.length === 0 ? (
          payments.length === 0 ? (
            <EmptyState
              icon={<Wallet />}
              title="No pending payments"
              hint="Add a payment to track money owed to you."
              actionLabel="Add payment"
              onAction={openAddForm}
            />
          ) : filter === "current" && !query && datePreset === "all" ? (
            <EmptyState
              icon={<CheckCircle />}
              title="Nothing pending right now"
              hint="Every payment has been received or cancelled."
              actionLabel="Show all payments"
              onAction={() => setFilter("all")}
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
        ) : filteredPayments.map((payment, index) => {
          const status = getStatus(payment);
          const received = receivedTotal(payment);
          const percent =
            payment.expectedAmount > 0
              ? Math.min(100, Math.round((received / payment.expectedAmount) * 100))
              : 0;
          const due = dueInfo(payment, status);
          const formOpen = receivingId === payment.id || editingId === payment.id;
          const canReceive = status !== "paid" && status !== "cancelled";

          return (
            <article
              className={`pending-card pp-card mx-card pp-${status}${entering && index < 6 ? " mx-rise-in" : ""}`}
              key={payment.id}
            >
              <div className="pp-card-top">
                <div className="pp-card-title">
                  <h3>{payment.customerName}</h3>
                  {due && (
                    <p className={`pp-due pp-due-${due.tone}`}>
                      <CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" /> {due.text}
                    </p>
                  )}
                  {payment.eventAttendedDate && (
                    <p className="pp-meta">Event: {formatDate(payment.eventAttendedDate)}</p>
                  )}
                  {payment.location && (
                    <p className="pp-meta">
                      <MapPin size={14} strokeWidth={1.5} aria-hidden="true" /> {payment.location}
                    </p>
                  )}
                  {(payment.inTime || payment.outTime) && (
                    <p className="pp-meta">
                      <Clock size={14} strokeWidth={1.5} aria-hidden="true" />{" "}
                      {[
                        payment.inTime ? `In ${formatTime12(payment.inTime)}` : "",
                        payment.outTime ? `Out ${formatTime12(payment.outTime)}` : ""
                      ].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                <span className={`payment-status mx-badge ${STATUS_BADGE[status]} ${status}`}>
                  {status === "paid" && <CheckCircle size={14} strokeWidth={1.5} aria-hidden="true" />}
                  {status === "overdue" && <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />}
                  {statusLabels[status]}
                </span>
              </div>

              <p className="pp-category">
                {categoryLabel(payment.category || DEFAULT_INCOME_CATEGORY)}
              </p>

              {payment.notes && <p className="pp-notes">{payment.notes}</p>}

              <div className="pp-progress-row">
                <div
                  className="pp-progress"
                  role="progressbar"
                  aria-label={`${percent}% received`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                >
                  <span className="mx-grow-x" style={{ width: `${percent}%` }} />
                </div>
                <span className="pp-progress-label" aria-hidden="true">
                  {percent}%
                </span>
              </div>

              <div className="pending-amounts pp-amounts">
                <div>
                  <span>Expected</span>
                  <strong><MoneyText text={money(payment.expectedAmount)} className="mx-money--fit" /></strong>
                </div>
                <div>
                  <span>Received</span>
                  <strong><MoneyText text={money(received)} className="mx-money--fit" /></strong>
                </div>
                <div className="pp-amount-left">
                  <span>Remaining</span>
                  <strong><MoneyText text={money(remaining(payment))} className="mx-money--fit" /></strong>
                </div>
              </div>

              {payment.receipts.length > 0 && (
                <details className="payment-history">
                  <summary>Payment history ({payment.receipts.length})</summary>
                  {payment.receipts.map(receipt => (
                    <div className="payment-history-row" key={receipt.id}>
                      <p>
                        {formatDate(receipt.receivedDate)} · {receipt.method} · {money(receipt.amount)}
                      </p>
                      <button
                        type="button"
                        className="receipt-button"
                        aria-label={`Print receipt for ${money(receipt.amount)} received on ${receipt.receivedDate}`}
                        onClick={() => void exportPendingReceiptPdf(payment, receipt)}
                      >
                        <FileText size={18} strokeWidth={1.5} /> Receipt
                      </button>
                    </div>
                  ))}
                </details>
              )}

              {!formOpen && (
                <>
                  {canReceive && (
                    <button
                      type="button"
                      className="pp-primary mx-btn mx-btn--primary mx-btn--block"
                      onClick={() => openReceiveForm(payment.id)}
                    >
                      <CheckCircle size={18} strokeWidth={1.5} /> Record received
                    </button>
                  )}

                  <div className="pp-secondary">
                    {status !== "cancelled" && (
                      <button
                        type="button"
                        className="mx-btn mx-btn--secondary mx-btn--sm"
                        aria-label={`Edit payment for ${payment.customerName}`}
                        onClick={() => openEditForm(payment.id)}
                      >
                        <Pencil size={18} strokeWidth={1.5} /> Edit
                      </button>
                    )}

                    {canReceive && (
                      <button
                        type="button"
                        className="mx-btn mx-btn--secondary mx-btn--sm"
                        aria-label={`Cancel payment for ${payment.customerName}`}
                        onClick={() => cancelPayment(payment.id)}
                      >
                        <X size={18} strokeWidth={1.5} /> Cancel
                      </button>
                    )}

                    <button
                      type="button"
                      className="pp-danger mx-btn mx-btn--danger mx-btn--sm"
                      aria-label={`Delete payment for ${payment.customerName}`}
                      onClick={() => deletePayment(payment.id)}
                    >
                      <Trash2 size={18} strokeWidth={1.5} /> Delete
                    </button>
                  </div>
                </>
              )}

              {receivingId === payment.id && (
                <form className="transaction-form pp-form" onSubmit={receivePayment}>
                  <h3>Record received amount</h3>

                  {formError && <p className="form-error" role="alert">{formError}</p>}

                  <label htmlFor="pending-amount-received">Amount received (₹)</label>
                  <input id="pending-amount-received" name="amount" type="number" min="0.01"
                    max={remaining(payment)} step="0.01" inputMode="decimal" required
                    defaultValue={remaining(payment)} />

                  <p className="form-hint">
                    {money(remaining(payment))} is still due. Lower the amount for a part payment.
                  </p>

                  <label htmlFor="pending-date-received">Date received</label>
                  <input id="pending-date-received" name="receivedDate" type="date"
                    defaultValue={today()} max={today()} required />

                  <label htmlFor="pending-income-category">Income category</label>
                  <select id="pending-income-category" name="category"
                    defaultValue={payment.category || DEFAULT_INCOME_CATEGORY}>
                    {categoryOptionsFor(payment).map(name => (
                      <option key={name} value={name}>{categoryLabel(name)}</option>
                    ))}
                  </select>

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
                    <X size={18} strokeWidth={1.5} /> Close
                  </button>
                </form>
              )}

              {editingId === payment.id && (
                <form className="transaction-form pp-form" onSubmit={editPayment}>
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

                  <label htmlFor="pending-edit-location">Location (optional)</label>
                  <input id="pending-edit-location" name="location" maxLength={120}
                    defaultValue={payment.location || ""} placeholder="Event location" />

                  <div className="form-two-col">
                    <div>
                      <label htmlFor="pending-edit-in-time">In time</label>
                      <input id="pending-edit-in-time" name="inTime" type="time"
                        defaultValue={payment.inTime || ""} />
                    </div>

                    <div>
                      <label htmlFor="pending-edit-out-time">Out time</label>
                      <input id="pending-edit-out-time" name="outTime" type="time"
                        defaultValue={payment.outTime || ""} />
                    </div>
                  </div>

                  <label htmlFor="pending-edit-category">Income category</label>
                  <select id="pending-edit-category" name="category"
                    defaultValue={payment.category || DEFAULT_INCOME_CATEGORY}>
                    {categoryOptionsFor(payment).map(name => (
                      <option key={name} value={name}>{categoryLabel(name)}</option>
                    ))}
                  </select>

                  <label htmlFor="pending-edit-notes">Notes</label>
                  <input id="pending-edit-notes" name="notes" maxLength={300}
                    defaultValue={payment.notes || ""} />

                  <p className="form-hint">
                    Money already received is not changed.
                  </p>

                  <button className="submit-button">Save changes</button>

                  <button type="button" className="cancel-button"
                    onClick={() => { setFormError(""); setEditingId(null); }}>
                    <X size={18} strokeWidth={1.5} /> Close
                  </button>
                </form>
              )}
            </article>
          );
        })}
      </div>
      {paidCheck !== null && (
        <SuccessCheck key={paidCheck} onDone={() => setPaidCheck(null)} />
      )}
    </section>
  );
}
