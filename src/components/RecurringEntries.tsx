import { useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Plus, Repeat, X } from "lucide-react";
import type {
  Category,
  RecurrenceFrequency,
  RecurrenceUnit,
  RecurringEntry,
  RecurringMode,
  TransactionType,
  UpiAccount
} from "../types";
import { today, money, formatDate } from "../services/format";
import { isValidIsoDate, parseMoney } from "../services/validation";
import { firstDueDate } from "../services/recurrence";
import { MAX_INTERVAL, normalizeRecurringEntry } from "../services/recurringModel";

interface Props {
  entries: RecurringEntry[];
  categories: Category[];
  accounts: UpiAccount[];
  onChange: (entries: RecurringEntry[]) => void;
}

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

export default function RecurringEntries({ entries, categories, accounts, onChange }: Props) {
  const [showForm, setShowForm] = useState(false);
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

  const categoryOptions = categories.filter(item => item.type === type);

  // If the chosen category does not belong to this type, fall back to the first one.
  const chosenCategory = categoryOptions.some(item => item.name === category)
    ? category
    : categoryOptions[0]?.name ?? "";

  function resetForm() {
    setName("");
    setAmount("");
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
    const first = firstDueDate({
      frequency,
      interval: custom ? count : undefined,
      intervalUnit: custom ? intervalUnit : undefined,
      startDate,
      endDate: endDate || undefined
    });

    if (first === null) return setError("The start date is after the end date.");

    const now = Date.now();

    const entry = normalizeRecurringEntry({
      id: crypto.randomUUID(),
      name: cleanName,
      type,
      amount: value,
      category: chosenCategory,
      accountId: accountId || undefined,
      notes: notes.trim() || undefined,
      frequency,
      interval: custom ? count : undefined,
      intervalUnit: custom ? intervalUnit : undefined,
      startDate,
      endDate: endDate || undefined,
      mode,
      status: "active",
      nextDueDate: first,
      createdAt: now,
      updatedAt: now
    });

    if (!entry) return setError("This entry could not be saved. Please check the details.");

    onChange([...entries, entry]);
    resetForm();
    setShowForm(false);
  }

  return (
    <section className="rec">
      <div className="section-heading">
        <div>
          <p>REPEATING MONEY</p>
          <h2>Recurring entries</h2>
        </div>
      </div>

      <button
        type="button"
        className="rec-add"
        aria-expanded={showForm}
        aria-controls="recurring-form"
        onClick={() => setShowForm(open => !open)}
      >
        {showForm ? <X size={17} /> : <Plus size={17} />}
        {showForm ? "Close" : "Add recurring entry"}
      </button>

      {showForm && (
        <form id="recurring-form" className="transaction-form rec-form" onSubmit={saveEntry} noValidate>
          <h3>New recurring entry</h3>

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
              <ArrowDownLeft size={16} /> Income
            </button>
            <button
              type="button"
              className={type === "expense" ? "active expense" : ""}
              aria-pressed={type === "expense"}
              onClick={() => setType("expense")}
            >
              <ArrowUpRight size={16} /> Expense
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
            transaction is created from it.
          </p>

          {error && (
            <p className="rec-error" role="alert">
              {error}
            </p>
          )}

          <button className="submit-button" type="submit">
            <Plus size={17} />
            Save recurring entry
          </button>
        </form>
      )}

      {entries.length > 0 && (
        <ul className="rec-list" aria-label="Saved recurring entries">
          {entries.map(item => (
            <li className="rec-item" key={item.id}>
              <Repeat size={16} aria-hidden="true" />
              <div className="rec-item-text">
                <strong>{item.name}</strong>
                <span>
                  {FREQUENCY_LABELS[item.frequency].split(" (")[0]} · next{" "}
                  {item.nextDueDate ? formatDate(item.nextDueDate) : "none"}
                </span>
              </div>
              <span className={`rec-amount rec-${item.type}`}>
                {item.type === "income" ? "+" : "-"}
                {money(item.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
