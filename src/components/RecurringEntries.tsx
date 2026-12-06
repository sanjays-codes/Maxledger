import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Trash2,
  X
} from "lucide-react";
import type {
  Category,
  RecurrenceFrequency,
  RecurrenceUnit,
  RecurringEntry,
  RecurringMode,
  RecurringStatus,
  TransactionType,
  UpiAccount
} from "../types";
import { today, money, formatDate } from "../services/format";
import { isValidIsoDate, parseMoney } from "../services/validation";
import {
  addDays,
  firstDueDate,
  monthlyEquivalent,
  nextOccurrenceOnOrAfter,
  resumeSchedule
} from "../services/recurrence";
import { MAX_INTERVAL, normalizeRecurringEntry } from "../services/recurringModel";
import { dueForConfirmation } from "../services/recurringGenerate";
import { confirmAction } from "../services/confirm";
import FilterChips from "./FilterChips";
import EmptyState from "./EmptyState";
import MoneyText from "./MoneyText";
import { isReducedMotion } from "../services/motionPref";

interface Props {
  entries: RecurringEntry[];
  categories: Category[];
  accounts: UpiAccount[];
  onChange: (entries: RecurringEntry[]) => void;
  /** Confirm one due occurrence: creates its transaction and moves the entry on. */
  onConfirm: (entryId: string, dueDate: string) => void;
  /** Skip one due occurrence: no transaction is created. */
  onSkip: (entryId: string, dueDate: string) => void;
}

type StatusFilter = RecurringStatus;

const FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly (every 3 months)",
  half_yearly: "Half-yearly (every 6 months)",
  yearly: "Yearly",
  custom: "Custom interval"
};

const UNIT_LABELS: Record<RecurrenceUnit, string> = {
  days: "Days",
  weeks: "Weeks",
  months: "Months",
  years: "Years"
};

const FREQUENCIES = Object.keys(FREQUENCY_LABELS) as RecurrenceFrequency[];
const UNITS = Object.keys(UNIT_LABELS) as RecurrenceUnit[];
const UPCOMING_DAYS = 30;

function describeFrequency(item: RecurringEntry): string {
  if (item.frequency !== "custom") return FREQUENCY_LABELS[item.frequency].split(" (")[0];

  const unit = (item.intervalUnit ?? "days").slice(0, -1);
  const count = item.interval ?? 1;

  return count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`;
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"). Negative means past. */
function daysBetween(from: string, to: string): number {
  const day = (iso: string) => {
    const [year, month, date] = iso.split("-").map(Number);
    return Math.round(Date.UTC(year, month - 1, date) / 86400000);
  };

  return day(to) - day(from);
}

/** The next-due line: how soon it is, how urgent it looks, and the date. */
const STATUS_LABEL: Record<RecurringStatus, string> = {
  active: "Active",
  paused: "Paused",
  completed: "Completed"
};

/** Overdue is red and due-soon is amber; both also say so in words. */
const NEXT_BADGE = { late: "mx-badge--bad", soon: "mx-badge--warn", calm: "" } as const;

function nextDueInfo(
  nextDueDate: string,
  todayText: string
): { text: string; tone: "late" | "soon" | "calm" } {
  const days = daysBetween(todayText, nextDueDate);
  const date = formatDate(nextDueDate);

  if (Number.isNaN(days)) return { text: `Next ${date}`, tone: "calm" };
  if (days < 0) {
    return {
      text: `Overdue by ${-days} day${days === -1 ? "" : "s"} · ${date}`,
      tone: "late"
    };
  }
  if (days === 0) return { text: `Due today · ${date}`, tone: "soon" };
  if (days === 1) return { text: `Tomorrow · ${date}`, tone: "soon" };
  if (days <= 7) return { text: `In ${days} days · ${date}`, tone: "soon" };

  return { text: `Next ${date}`, tone: "calm" };
}

export default function RecurringEntries({
  entries,
  categories,
  accounts,
  onChange,
  onConfirm,
  onSkip
}: Props) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<TransactionType>("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("monthly");
  const [intervalText, setIntervalText] = useState("1");
  const [intervalUnit, setIntervalUnit] = useState<RecurrenceUnit>("days");
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState("");
  const [mode, setMode] = useState<RecurringMode>("manual");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");

  const todayText = today();

  const categoryOptions = categories.filter(item => item.type === type);

  // If the chosen category does not belong to this type, fall back to the first one.
  const chosenCategory = categoryOptions.some(item => item.name === category)
    ? category
    : categoryOptions[0]?.name ?? "";

  const counts = useMemo(
    () => ({
      active: entries.filter(item => item.status === "active").length,
      paused: entries.filter(item => item.status === "paused").length,
      completed: entries.filter(item => item.status === "completed").length
    }),
    [entries]
  );

  // Expected amounts: planned figures only, never added to real income or expenses.
  const expected = useMemo(() => {
    let income = 0;
    let expense = 0;

    entries
      .filter(item => item.status === "active")
      .forEach(item => {
        if (item.type === "income") income += monthlyEquivalent(item);
        else expense += monthlyEquivalent(item);
      });

    return { income, expense };
  }, [entries]);

  const dueNow = useMemo(() => dueForConfirmation(entries, todayText), [entries, todayText]);

  const upcoming = useMemo(() => {
    const limit = addDays(todayText, UPCOMING_DAYS);

    return entries
      .filter(item => item.status === "active" && item.nextDueDate !== "" && item.nextDueDate <= limit)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      .slice(0, 5);
  }, [entries, todayText]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();

    return entries
      .filter(item => item.status === statusFilter)
      .filter(
        item =>
          !query ||
          item.name.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query) ||
          (item.notes ?? "").toLowerCase().includes(query)
      )
      .sort((a, b) => {
        // Soonest due first; entries with no next date go last.
        if (a.nextDueDate === b.nextDueDate) return a.name.localeCompare(b.name);
        if (a.nextDueDate === "") return 1;
        if (b.nextDueDate === "") return -1;

        return a.nextDueDate.localeCompare(b.nextDueDate);
      });
  }, [entries, statusFilter, search]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setType("expense");
    setAmount("");
    setCategory("");
    setNotes("");
    setAccountId("");
    setFrequency("monthly");
    setIntervalText("1");
    setIntervalUnit("days");
    setStartDate(today());
    setEndDate("");
    setMode("manual");
    setError("");
  }

  function toggleForm() {
    if (showForm) {
      resetForm();
      setShowForm(false);
    } else {
      setShowForm(true);
    }
  }

  function startEdit(item: RecurringEntry) {
    setEditingId(item.id);
    setName(item.name);
    setType(item.type);
    setAmount(String(item.amount));
    setCategory(item.category);
    setAccountId(item.accountId ?? "");
    setNotes(item.notes ?? "");
    setFrequency(item.frequency);
    setIntervalText(String(item.interval ?? 1));
    setIntervalUnit(item.intervalUnit ?? "days");
    setStartDate(item.startDate);
    setEndDate(item.endDate ?? "");
    setMode(item.mode);
    setError("");
    setShowForm(true);

    requestAnimationFrame(() => {
      const reduce = isReducedMotion();

      document
        .getElementById("recurring-form")
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  }

  function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanName = name.trim();
    const value = parseMoney(amount);
    const count = Number(intervalText);

    if (!cleanName) return setError("Enter a name for this entry.");
    if (value === null) return setError("Enter an amount greater than zero.");
    if (!chosenCategory) return setError(`Add a ${type} category first.`);
    if (!isValidIsoDate(startDate)) return setError("Choose a valid start date.");
    if (endDate && !isValidIsoDate(endDate)) return setError("Choose a valid end date.");
    if (endDate && endDate < startDate) return setError("The end date cannot be before the start date.");

    if (
      frequency === "custom" &&
      (!Number.isInteger(count) || count < 1 || count > MAX_INTERVAL)
    ) {
      return setError(`Repeat every must be a whole number from 1 to ${MAX_INTERVAL}.`);
    }

    const custom = frequency === "custom";

    const shape = {
      frequency,
      interval: custom ? count : undefined,
      intervalUnit: custom ? intervalUnit : undefined,
      startDate,
      endDate: endDate || undefined
    };

    const existing = editingId ? entries.find(item => item.id === editingId) : undefined;

    if (editingId && !existing) {
      resetForm();
      setShowForm(false);

      return;
    }

    let nextDueDate: string;
    let status: RecurringStatus = "active";

    if (existing) {
      const scheduleChanged =
        existing.frequency !== shape.frequency ||
        existing.interval !== shape.interval ||
        existing.intervalUnit !== shape.intervalUnit ||
        existing.startDate !== shape.startDate ||
        existing.endDate !== shape.endDate;

      if (scheduleChanged) {
        // Work out the next date again, from today and never before a created occurrence.
        const after = existing.lastGeneratedDate
          ? addDays(existing.lastGeneratedDate, 1)
          : shape.startDate;
        const from = after > todayText ? after : todayText;
        const next = nextOccurrenceOnOrAfter(shape, from);

        nextDueDate = next ?? "";
        status = next === null ? "completed" : existing.status === "completed" ? "active" : existing.status;
      } else {
        nextDueDate = existing.nextDueDate;
        status = existing.status;
      }
    } else {
      const first = firstDueDate(shape);

      if (first === null) return setError("The start date is after the end date.");

      nextDueDate = first;
    }

    const now = Date.now();

    const entry = normalizeRecurringEntry({
      id: existing?.id ?? crypto.randomUUID(),
      name: cleanName,
      type,
      amount: value,
      category: chosenCategory,
      accountId: accountId || undefined,
      notes: notes.trim() || undefined,
      ...shape,
      mode,
      status,
      nextDueDate,
      lastGeneratedDate: existing?.lastGeneratedDate,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    });

    if (!entry) return setError("This entry could not be saved. Please check the details.");

    onChange(existing ? entries.map(item => (item.id === existing.id ? entry : item)) : [...entries, entry]);

    // Show the list the entry now belongs to, so it never seems to disappear.
    setStatusFilter(entry.status);
    setSearch("");
    resetForm();
    setShowForm(false);
  }

  function pauseEntry(item: RecurringEntry) {
    onChange(
      entries.map(entry =>
        entry.id === item.id ? { ...entry, status: "paused", updatedAt: Date.now() } : entry
      )
    );
  }

  function resumeEntry(item: RecurringEntry) {
    const schedule = resumeSchedule(item, today());

    onChange(
      entries.map(entry =>
        entry.id === item.id
          ? {
              ...entry,
              status: schedule.status,
              nextDueDate: schedule.nextDueDate,
              updatedAt: Date.now()
            }
          : entry
      )
    );
  }

  async function deleteEntry(item: RecurringEntry) {
    const confirmed = await confirmAction(
      `Delete "${item.name}"? Transactions already created from it stay in your history.`,
      { title: "Delete recurring entry", confirmLabel: "Delete", danger: true }
    );

    if (confirmed) {
      onChange(entries.filter(entry => entry.id !== item.id));

      if (editingId === item.id) {
        resetForm();
        setShowForm(false);
      }
    }
  }

  const emptyForFilter = entries.length > 0 && visible.length === 0;

  return (
    <section className="rec rec7">
      <div className="section-heading">
        <div>
          <p>Repeating money</p>
          <h2>Recurring entries</h2>
        </div>
      </div>

      {entries.length > 0 && (
        <>
          <div className="rec-stats mx-card">
            <div className="rec-stat rec-stat-income">
              <span>Expected income / month</span>
              <strong>
                <MoneyText text={money(expected.income)} />
              </strong>
            </div>
            <div className="rec-stat rec-stat-expense">
              <span>Expected expenses / month</span>
              <strong>
                <MoneyText text={money(expected.expense)} />
              </strong>
            </div>
          </div>
          <p className="form-hint rec-note">
            Average of your active entries. Planned figures only: they are not counted in your
            real income or expenses.
          </p>
        </>
      )}

      <button
        type="button"
        className={`rec-add mx-btn mx-btn--block ${showForm ? "mx-btn--ghost" : "mx-btn--secondary"}`}
        aria-expanded={showForm}
        aria-controls="recurring-form"
        onClick={toggleForm}
      >
        {showForm ? <X size={18} strokeWidth={1.5} /> : <Plus size={18} strokeWidth={1.5} />}
        {showForm ? "Close" : "Add recurring entry"}
      </button>

      {showForm && (
        <form id="recurring-form" className="transaction-form rec-form" onSubmit={saveEntry} noValidate>
          <h3>{editingId ? "Edit recurring entry" : "New recurring entry"}</h3>

          <label htmlFor="rec-name">Entry name</label>
          <input
            id="rec-name"
            value={name}
            maxLength={60}
            onChange={event => setName(event.target.value)}
            placeholder="For example: House rent"
          />

          <div className="type-toggle" role="group" aria-label="Entry type">
            <button
              type="button"
              className={type === "income" ? "active income" : ""}
              aria-pressed={type === "income"}
              onClick={() => setType("income")}
            >
              <ArrowDownLeft size={18} strokeWidth={1.5} /> Income
            </button>
            <button
              type="button"
              className={type === "expense" ? "active expense" : ""}
              aria-pressed={type === "expense"}
              onClick={() => setType("expense")}
            >
              <ArrowUpRight size={18} strokeWidth={1.5} /> Expense
            </button>
          </div>

          <label htmlFor="rec-amount">Amount (₹)</label>
          <input
            id="rec-amount"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={event => setAmount(event.target.value)}
            placeholder="Enter amount"
          />

          <label htmlFor="rec-category">Category</label>
          <select
            id="rec-category"
            value={chosenCategory}
            onChange={event => setCategory(event.target.value)}
          >
            {categoryOptions.length === 0 && <option value="">No {type} categories</option>}
            {categoryOptions.map(item => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>

          {accounts.length > 0 && (
            <>
              <label htmlFor="rec-account">UPI account (optional)</label>
              <select
                id="rec-account"
                value={accountId}
                onChange={event => setAccountId(event.target.value)}
              >
                <option value="">None</option>
                {accounts.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </>
          )}

          <label htmlFor="rec-frequency">Repeats</label>
          <select
            id="rec-frequency"
            value={frequency}
            onChange={event => setFrequency(event.target.value as RecurrenceFrequency)}
          >
            {FREQUENCIES.map(item => (
              <option key={item} value={item}>
                {FREQUENCY_LABELS[item]}
              </option>
            ))}
          </select>

          {frequency === "custom" && (
            <div className="rec-row">
              <div>
                <label htmlFor="rec-interval">Repeat every</label>
                <input
                  id="rec-interval"
                  type="number"
                  min="1"
                  max={MAX_INTERVAL}
                  step="1"
                  inputMode="numeric"
                  value={intervalText}
                  onChange={event => setIntervalText(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="rec-unit">Unit</label>
                <select
                  id="rec-unit"
                  value={intervalUnit}
                  onChange={event => setIntervalUnit(event.target.value as RecurrenceUnit)}
                >
                  {UNITS.map(item => (
                    <option key={item} value={item}>
                      {UNIT_LABELS[item]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="rec-row">
            <div>
              <label htmlFor="rec-start">Start date</label>
              <input
                id="rec-start"
                type="date"
                value={startDate}
                onChange={event => setStartDate(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="rec-end">End date (optional)</label>
              <input
                id="rec-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={event => setEndDate(event.target.value)}
              />
            </div>
          </div>

          <label htmlFor="rec-mode">When it is due</label>
          <select
            id="rec-mode"
            value={mode}
            onChange={event => setMode(event.target.value as RecurringMode)}
          >
            <option value="manual">Ask me to confirm</option>
            <option value="automatic">Add automatically</option>
          </select>

          <label htmlFor="rec-notes">Notes (optional)</label>
          <input
            id="rec-notes"
            value={notes}
            maxLength={200}
            onChange={event => setNotes(event.target.value)}
          />

          <p className="form-hint">
            This only saves the schedule. It is not counted as income or expense until a real
            transaction is created from it. A start date in the past creates the missed
            transactions for automatic entries, or lists them for you to confirm.
            {editingId && " Changing the schedule recalculates the next due date from today."}
          </p>

          {error && (
            <p className="rec-error" role="alert">
              {error}
            </p>
          )}

          <button className="submit-button" type="submit">
            <Plus size={18} strokeWidth={1.5} />
            {editingId ? "Save changes" : "Save recurring entry"}
          </button>
        </form>
      )}

      {dueNow.length > 0 && (
        <div className="rec-due mx-card" role="region" aria-label="Waiting for your confirmation">
          <h3>
            <Check size={18} strokeWidth={1.5} aria-hidden="true" /> Waiting for you · {dueNow.length}
          </h3>
          <ul>
            {dueNow.map(item => (
              <li key={item.entry.id}>
                <div className="rec-due-text">
                  <strong>{item.entry.name}</strong>
                  <span>
                    Due {formatDate(item.dueDate)}
                    {item.moreDue > 0 ? ` · ${item.moreDue} more after this` : ""} ·{" "}
                    <span className={`rec-${item.entry.type}`}>
                      {item.entry.type === "income" ? "+" : "-"}
                      <MoneyText text={money(item.entry.amount)} />
                    </span>
                  </span>
                </div>
                <div className="rec-due-actions">
                  <button
                    type="button"
                    className="mx-btn mx-btn--primary mx-btn--sm"
                    aria-label={`Add ${item.entry.name} to transactions`}
                    onClick={() => onConfirm(item.entry.id, item.dueDate)}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className="rec-skip mx-btn mx-btn--ghost mx-btn--sm"
                    aria-label={`Skip ${item.entry.name} this time`}
                    onClick={() => onSkip(item.entry.id, item.dueDate)}
                  >
                    Skip
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="rec-upcoming mx-card">
          <h3>
            <CalendarDays size={18} strokeWidth={1.5} aria-hidden="true" /> Upcoming · next {UPCOMING_DAYS} days
          </h3>
          <ul>
            {upcoming.map(item => (
              <li key={item.id}>
                <span className="rec-up-name">{item.name}</span>
                <span
                  className={
                    item.nextDueDate < todayText ? "rec-overdue mx-badge mx-badge--bad" : "rec-up-date"
                  }
                >
                  {item.nextDueDate < todayText ? "Overdue · " : ""}
                  {formatDate(item.nextDueDate)}
                </span>
                <span className={`rec-amount rec-${item.type}`}>
                  {item.type === "income" ? "+" : "-"}
                  <MoneyText text={money(item.amount)} className="mx-money--fit" />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {entries.length > 0 && (
        <>
          <div className="transaction-search">
            <Search size={18} strokeWidth={1.5} />
            <input
              aria-label="Search recurring entries"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search name, category or notes"
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
                <X size={18} strokeWidth={1.5} />
              </button>
            )}
          </div>

          <FilterChips
            label="Recurring entry status"
            chips={[
              { id: "active", label: "Active", count: counts.active },
              { id: "paused", label: "Paused", count: counts.paused },
              { id: "completed", label: "Completed", count: counts.completed }
            ]}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </>
      )}

      {entries.length === 0 ? (
        <EmptyState
          compact
          icon={<Repeat />}
          title="No recurring entries yet"
          hint="Add rent, salary, subscriptions or any money that repeats."
          actionLabel="Add recurring entry"
          onAction={() => setShowForm(true)}
        />
      ) : emptyForFilter ? (
        <EmptyState
          compact
          icon={<Search />}
          title={search ? "No entries match your search" : `No ${statusFilter} entries`}
          hint={search ? "Try another word or clear the search." : "Entries will appear here."}
        />
      ) : (
        <ul className="rec-list" aria-label="Recurring entries">
          {visible.map(item => {
            const due = nextDueInfo(item.nextDueDate, todayText);

            return (
              <li className={`rec-item mx-card rec-item-${item.status}`} key={item.id}>
                <div className="rec-item-main">
                  <div className="rec-item-text">
                    <strong>{item.name}</strong>
                    <span>{describeFrequency(item)}</span>
                  </div>
                  <span className={`rec-amount rec-${item.type}`}>
                    {item.type === "income" ? "+" : "-"}
                    <MoneyText text={money(item.amount)} className="mx-money--fit" />
                  </span>
                </div>

                <div className="rec-badges">
                  <span className={`mx-badge rec-status rec-status-${item.status}`}>
                    {STATUS_LABEL[item.status]}
                  </span>
                  {item.status === "active" && (
                    <span className={`rec-next mx-badge rec-next-${due.tone} ${NEXT_BADGE[due.tone]}`}>
                      <CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" /> {due.text}
                    </span>
                  )}
                </div>

                <p className="rec-meta">
                  {item.category} · {item.mode === "automatic" ? "Automatic" : "Confirm first"}
                  {item.endDate ? ` · Ends ${formatDate(item.endDate)}` : ""}
                </p>

                <div className="rec-actions">
                  <button type="button" aria-label={`Edit ${item.name}`} onClick={() => startEdit(item)}>
                    <Pencil size={18} strokeWidth={1.5} /> Edit
                  </button>
                  {item.status === "active" && (
                    <button type="button" aria-label={`Pause ${item.name}`} onClick={() => pauseEntry(item)}>
                      <Pause size={18} strokeWidth={1.5} /> Pause
                    </button>
                  )}
                  {item.status === "paused" && (
                    <button type="button" aria-label={`Resume ${item.name}`} onClick={() => resumeEntry(item)}>
                      <Play size={18} strokeWidth={1.5} /> Resume
                    </button>
                  )}
                  <button
                    type="button"
                    className="rec-danger"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => void deleteEntry(item)}
                  >
                    <Trash2 size={18} strokeWidth={1.5} /> Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
