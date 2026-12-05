import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import EmptyState from "./EmptyState";
import {
  buildCalendarEntries,
  categoriesOf,
  dayColours,
  filterEntries,
  filtersActive,
  groupByDate,
  KIND_COLOUR,
  KIND_LABEL,
  monthGrid,
  NO_FILTERS,
  overdueEntries,
  shiftMonth,
  upcomingEntries,
  weekDates,
  type CalendarColour,
  type CalendarEntry,
  type CalendarFilters,
  type CalendarInput
} from "../services/financialCalendar";
import { eventAllocated, eventPaid } from "../services/distributionMath";
import { formatDate, money } from "../services/format";
import { fromPaise } from "../services/money";
import {
  getRecurringReminderPrefs,
  isPaymentRemindersEnabled,
  paymentRemindersAvailable,
  type RecurringReminderPrefs
} from "../services/paymentReminders";
import { remainingAmount, localToday } from "../services/pendingMath";
import { addDays } from "../services/recurrence";
import { isValidIsoDate, parseMoney } from "../services/validation";
import type { PaymentReceipt } from "../types";

type View = "month" | "week" | "day" | "upcoming";

const VIEWS: { id: View; label: string }[] = [
  { id: "month", label: "Month" },
  { id: "week", label: "Week" },
  { id: "day", label: "Day" },
  { id: "upcoming", label: "Upcoming" }
];

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const LEGEND: { colour: CalendarColour; label: string }[] = [
  { colour: "green", label: "Received income" },
  { colour: "red", label: "Expenses" },
  { colour: "amber", label: "Pending payments" },
  { colour: "blue", label: "Expected receipts" },
  { colour: "purple", label: "Events and team payments" },
  { colour: "grey", label: "Budget deadlines" }
];

const UPCOMING_DAYS = 30;

const rupees = (paise: number): string => money(fromPaise(paise));

const longDate = (date: string): string =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });

const monthTitle = (month: string): string =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

export interface CalendarProps extends CalendarInput {
  /** Same handler the Pending screen uses. Called only after the person confirms. */
  onReceive: (paymentId: string, receipt: PaymentReceipt, category?: string) => void;
  onOpenTransaction: (transactionId: string) => void;
  onOpenSettings: () => void;
}

function Dot({ colour }: { colour: CalendarColour }) {
  return <span className={`pc-dot pc-${colour}`} aria-hidden="true" />;
}

interface DetailProps extends CalendarProps {
  entry: CalendarEntry;
  today: string;
}

function EntryDetail(props: DetailProps) {
  const { entry, today, transactions, pendingPayments, recurringEntries, cashDistributions } = props;
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const lock = useRef(false);

  if (entry.ref.type === "transaction") {
    const item = transactions.find(row => row.id === entry.ref.id);

    if (!item) return <p className="pl-muted">This transaction is no longer available.</p>;

    return (
      <div className="pc-detail">
        <dl>
          <div><dt>Date</dt><dd>{formatDate(item.date)}</dd></div>
          <div><dt>Category</dt><dd>{item.category}</dd></div>
          {item.notes && <div><dt>Notes</dt><dd>{item.notes}</dd></div>}
        </dl>

        <button type="button" className="pc-action" onClick={() => props.onOpenTransaction(item.id)}>
          Open in Home
        </button>
      </div>
    );
  }

  if (entry.ref.type === "pending") {
    const payment = pendingPayments.find(row => row.id === entry.ref.id);

    if (!payment) return <p className="pl-muted">This payment is no longer available.</p>;

    const remaining = remainingAmount(payment);
    const canReceive = payment.status !== "cancelled" && remaining > 0;

    function submit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();

      if (!payment) return;

      const form = new FormData(event.currentTarget);
      const amount = parseMoney(form.get("amount"));
      const receivedDate = String(form.get("receivedDate") || "");

      if (amount === null) return setError("Enter an amount above 0.");
      if (amount > remainingAmount(payment)) {
        return setError(`Only ${money(remainingAmount(payment))} is still due.`);
      }
      if (!isValidIsoDate(receivedDate) || receivedDate > today) {
        return setError("Choose the date you received it. It cannot be in the future.");
      }

      if (lock.current) return;
      lock.current = true;
      window.setTimeout(() => {
        lock.current = false;
      }, 800);

      props.onReceive(payment.id, {
        id: crypto.randomUUID(),
        amount,
        method: String(form.get("method") || "Other"),
        receivedDate,
        notes: ""
      });

      setError("");
      setDone(`Recorded ${money(amount)} received from ${payment.customerName}.`);
    }

    return (
      <div className="pc-detail">
        <dl>
          <div><dt>Customer</dt><dd>{payment.customerName}</dd></div>
          <div><dt>Expected</dt><dd>{money(payment.expectedAmount)} on {formatDate(payment.expectedDate)}</dd></div>
          <div><dt>Still due</dt><dd>{money(remaining)}</dd></div>
          {payment.location && <div><dt>Place</dt><dd>{payment.location}</dd></div>}
        </dl>

        {payment.receipts.length > 0 && (
          <ul className="pl-list">
            {payment.receipts.map(receipt => (
              <li key={receipt.id}>
                <div>
                  <strong>{formatDate(receipt.receivedDate)}</strong>
                  <small>{receipt.method}</small>
                </div>
                <span className="pl-in">+{money(receipt.amount)}</span>
              </li>
            ))}
          </ul>
        )}

        {done && <p className="pl-notice" role="status">{done}</p>}

        {canReceive && !done && (
          <form className="pc-form" onSubmit={submit}>
            <label>
              Amount received
              <input name="amount" inputMode="decimal" defaultValue={String(remaining)} />
            </label>

            <label>
              Date received
              <input type="date" name="receivedDate" defaultValue={today} max={today} />
            </label>

            <label>
              Payment method
              <select name="method">
                <option>UPI</option>
                <option>Bank transfer</option>
                <option>Cash</option>
                <option>Other</option>
              </select>
            </label>

            {error && <p className="pl-notice" role="alert">{error}</p>}

            <button type="submit" className="pc-action pc-primary">
              Confirm received
            </button>
          </form>
        )}
      </div>
    );
  }

  if (entry.ref.type === "recurring") {
    const item = recurringEntries?.find(row => row.id === entry.ref.id);

    if (!item) return <p className="pl-muted">This recurring entry is no longer available.</p>;

    return (
      <div className="pc-detail">
        <dl>
          <div><dt>Amount</dt><dd>{money(item.amount)}</dd></div>
          <div><dt>Repeats</dt><dd>{item.frequency}</dd></div>
          <div><dt>This occurrence</dt><dd>{formatDate(entry.ref.dueDate)}</dd></div>
          <div><dt>Mode</dt><dd>{item.mode === "automatic" ? "Recorded automatically" : "You confirm each time"}</dd></div>
          {item.notes && <div><dt>Notes</dt><dd>{item.notes}</dd></div>}
        </dl>

        <p className="pl-muted">Confirm or skip it in Budgets. Nothing is recorded from here.</p>
      </div>
    );
  }

  if (entry.ref.type === "budget") {
    return (
      <div className="pc-detail">
        <p className="pl-muted">{entry.detail}. Change it in Budgets.</p>
      </div>
    );
  }

  const event = cashDistributions?.find(row => row.id === (entry.ref.parentId ?? entry.ref.id));

  if (!event) return <p className="pl-muted">This event is no longer available.</p>;

  return (
    <div className="pc-detail">
      <dl>
        <div><dt>Event</dt><dd>{event.eventName}</dd></div>
        <div><dt>Date</dt><dd>{formatDate(event.eventAttendedDate)}</dd></div>
        {event.location && <div><dt>Place</dt><dd>{event.location}</dd></div>}
        <div><dt>Team</dt><dd>{event.members.length} members, {money(eventPaid(event))} paid of {money(eventAllocated(event))}</dd></div>
      </dl>

      <p className="pl-muted">Manage payments in Distribution.</p>
    </div>
  );
}

function EntryRow(props: DetailProps & { open: boolean; onToggle: () => void; showDate: boolean }) {
  const { entry, open, onToggle, showDate } = props;
  const colour = KIND_COLOUR[entry.kind];
  const sign = entry.flow === "income" ? "+" : entry.flow === "expense" ? "-" : "";

  return (
    <li className={`pc-entry ${open ? "pc-open" : ""}`}>
      <button type="button" className="pc-entry-head" aria-expanded={open} onClick={onToggle}>
        <Dot colour={colour} />

        <span className="pc-entry-text">
          <strong>{entry.label}</strong>
          <small>
            {KIND_LABEL[entry.kind]}
            {showDate ? `, ${formatDate(entry.date)}` : ""}
            {entry.overdue ? ", overdue" : ""}
            {!entry.recorded && entry.kind !== "budget" ? ", not recorded yet" : ""}
          </small>
          <small>{entry.detail}</small>
        </span>

        {entry.amountPaise !== null && entry.kind !== "event" && (
          <span className={entry.flow === "income" ? "pl-in" : entry.flow === "expense" ? "pl-out" : ""}>
            {sign}
            {rupees(entry.amountPaise)}
          </span>
        )}
      </button>

      {open && <EntryDetail {...props} />}
    </li>
  );
}

export default function FinancialCalendar(props: CalendarProps) {
  const today = useMemo(() => localToday(), []);
  const [view, setView] = useState<View>("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [filters, setFilters] = useState<CalendarFilters>(NO_FILTERS);
  const [openId, setOpenId] = useState("");
  const [paymentReminders, setPaymentReminders] = useState<boolean | null>(null);
  const [recurringReminders, setRecurringReminders] = useState<RecurringReminderPrefs | null>(null);

  const input: CalendarInput = useMemo(
    () => ({
      transactions: props.transactions,
      pendingPayments: props.pendingPayments,
      recurringEntries: props.recurringEntries,
      cashDistributions: props.cashDistributions,
      budgets: props.budgets,
      deletedTransactionIds: props.deletedTransactionIds
    }),
    [
      props.transactions,
      props.pendingPayments,
      props.recurringEntries,
      props.cashDistributions,
      props.budgets,
      props.deletedTransactionIds
    ]
  );

  useEffect(() => {
    let alive = true;

    if (paymentRemindersAvailable()) {
      void isPaymentRemindersEnabled().then(value => alive && setPaymentReminders(value));
      void getRecurringReminderPrefs().then(value => alive && setRecurringReminders(value));
    }

    return () => {
      alive = false;
    };
  }, []);

  const grid = useMemo(() => monthGrid(month), [month]);
  const week = useMemo(() => weekDates(selected), [selected]);

  const range = useMemo(() => {
    if (view === "month") return { from: grid[0], to: grid[grid.length - 1] };
    if (view === "week") return { from: week[0], to: week[6] };
    if (view === "day") return { from: selected, to: selected };

    return { from: today, to: addDays(today, UPCOMING_DAYS - 1) };
  }, [view, grid, week, selected, today]);

  const entries = useMemo(
    () => buildCalendarEntries(input, { ...range, today }),
    [input, range, today]
  );

  const categories = useMemo(() => categoriesOf(entries), [entries]);
  const shown = useMemo(() => filterEntries(entries, filters), [entries, filters]);
  const byDate = useMemo(() => groupByDate(shown), [shown]);

  const overdue = useMemo(() => overdueEntries(input, today), [input, today]);
  const overdueShown = useMemo(() => filterEntries(overdue, filters), [overdue, filters]);

  const upcoming = useMemo(
    () => (view === "upcoming" ? filterEntries(upcomingEntries(input, today, UPCOMING_DAYS), filters) : []),
    [view, input, today, filters]
  );

  const empty =
    props.transactions.length === 0 &&
    props.pendingPayments.length === 0 &&
    (props.recurringEntries ?? []).length === 0 &&
    (props.cashDistributions ?? []).length === 0 &&
    props.budgets.length === 0;

  function pickDate(date: string) {
    setSelected(date);
    setOpenId("");
    if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7));
  }

  function rows(list: CalendarEntry[], showDate: boolean) {
    return (
      <ul className="pc-entries">
        {list.map(entry => (
          <EntryRow
            key={entry.id}
            {...props}
            entry={entry}
            today={today}
            showDate={showDate}
            open={openId === entry.id}
            onToggle={() => setOpenId(current => (current === entry.id ? "" : entry.id))}
          />
        ))}
      </ul>
    );
  }

  const dayList = byDate.get(selected) ?? [];

  return (
    <section className="pc" aria-label="Financial calendar">
      <div className="filter-tabs pl-chips" role="group" aria-label="Calendar view">
        {VIEWS.map(item => (
          <button
            key={item.id}
            type="button"
            className={view === item.id ? "filter-active" : ""}
            aria-pressed={view === item.id}
            onClick={() => {
              setView(item.id);
              setOpenId("");
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {overdue.length > 0 && (
        <button type="button" className="pc-overdue" onClick={() => setView("upcoming")}>
          <AlertTriangle size={18} aria-hidden="true" />
          {overdue.length} overdue. Review them
        </button>
      )}

      <div className="pc-filters">
        <div className="filter-tabs pl-chips" role="group" aria-label="Show income or expenses">
          {(["all", "income", "expense"] as const).map(flow => (
            <button
              key={flow}
              type="button"
              className={filters.flow === flow ? "filter-active" : ""}
              aria-pressed={filters.flow === flow}
              onClick={() => setFilters(current => ({ ...current, flow }))}
            >
              {flow === "all" ? "All" : flow === "income" ? "Income" : "Expenses"}
            </button>
          ))}
        </div>

        <label className="pc-select">
          Category
          <select
            value={filters.category}
            onChange={event => setFilters(current => ({ ...current, category: event.target.value }))}
          >
            <option value="">All categories</option>
            {categories.map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>

        <div className="pc-toggles">
          <label className="pl-check">
            <input
              type="checkbox"
              checked={filters.eventsOnly}
              onChange={event => setFilters(current => ({ ...current, eventsOnly: event.target.checked }))}
            />
            Events only
          </label>

          <label className="pl-check">
            <input
              type="checkbox"
              checked={filters.overdueOnly}
              onChange={event => setFilters(current => ({ ...current, overdueOnly: event.target.checked }))}
            />
            Overdue only
          </label>

          {filtersActive(filters) && (
            <button type="button" className="pc-action" onClick={() => setFilters(NO_FILTERS)}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {empty && (
        <EmptyState
          icon={<CalendarDays size={28} />}
          title="Nothing on the calendar yet"
          hint="Transactions, pending payments with a date, recurring entries, budgets and events appear here once you add them."
        />
      )}

      {!empty && view === "month" && (
        <div className="pl-card">
          <div className="pc-nav">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft size={20} />
            </button>
            <h3>{monthTitle(month)}</h3>
            <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="pc-grid" role="group" aria-label={monthTitle(month)}>
            {WEEKDAYS.map((name, index) => (
              <span key={index} className="pc-weekday" aria-hidden="true">{name}</span>
            ))}

            {grid.map(date => {
              const list = byDate.get(date) ?? [];

              return (
                <button
                  key={date}
                  type="button"
                  className={[
                    "pc-cell",
                    date.slice(0, 7) !== month ? "pc-out-month" : "",
                    date === today ? "pc-today" : "",
                    date === selected ? "pc-selected" : ""
                  ].join(" ")}
                  aria-label={`${longDate(date)}, ${list.length} ${list.length === 1 ? "entry" : "entries"}`}
                  aria-pressed={date === selected}
                  onClick={() => pickDate(date)}
                >
                  <span>{Number(date.slice(8))}</span>
                  <span className="pc-dots">
                    {dayColours(list).slice(0, 4).map(colour => (
                      <Dot key={colour} colour={colour} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <ul className="pc-legend" aria-label="Legend">
            {LEGEND.map(item => (
              <li key={item.colour}>
                <Dot colour={item.colour} /> {item.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!empty && view !== "upcoming" && view !== "week" && (
        <div className="pl-card">
          <div className="pc-nav">
            <button type="button" aria-label="Previous day" onClick={() => pickDate(addDays(selected, -1))}>
              <ChevronLeft size={20} />
            </button>
            <h3>{longDate(selected)}</h3>
            <button type="button" aria-label="Next day" onClick={() => pickDate(addDays(selected, 1))}>
              <ChevronRight size={20} />
            </button>
          </div>

          {dayList.length === 0 ? (
            <p className="pl-muted">
              {filtersActive(filters) ? "Nothing matches the filters on this day." : "Nothing on this day."}
            </p>
          ) : (
            rows(dayList, false)
          )}
        </div>
      )}

      {!empty && view === "week" && (
        <div className="pl-card">
          <div className="pc-nav">
            <button type="button" aria-label="Previous week" onClick={() => pickDate(addDays(selected, -7))}>
              <ChevronLeft size={20} />
            </button>
            <h3>{formatDate(week[0])} to {formatDate(week[6])}</h3>
            <button type="button" aria-label="Next week" onClick={() => pickDate(addDays(selected, 7))}>
              <ChevronRight size={20} />
            </button>
          </div>

          {week.map(date => {
            const list = byDate.get(date) ?? [];

            return (
              <section key={date} className="pc-week-day">
                <h4 className={date === today ? "pc-today-label" : ""}>{longDate(date)}</h4>
                {list.length === 0 ? <p className="pl-muted">Nothing</p> : rows(list, false)}
              </section>
            );
          })}
        </div>
      )}

      {!empty && view === "upcoming" && (
        <>
          {overdueShown.length > 0 && (
            <div className="pl-card">
              <h3>Overdue</h3>
              {rows(overdueShown, true)}
            </div>
          )}

          <div className="pl-card">
            <h3>Next {UPCOMING_DAYS} days</h3>
            {upcoming.length === 0 ? (
              <p className="pl-muted">Nothing scheduled in the next {UPCOMING_DAYS} days.</p>
            ) : (
              rows(upcoming, true)
            )}
          </div>
        </>
      )}

      <div className="pl-card">
        <h3>Reminders</h3>

        {!paymentRemindersAvailable() ? (
          <p className="pl-muted">Reminders work in the Android app.</p>
        ) : (
          <ul className="pl-list">
            <li>
              <div>
                <strong>Pending payments</strong>
                <small>Due today and overdue</small>
              </div>
              <span>{paymentReminders === null ? "..." : paymentReminders ? "On" : "Off"}</span>
            </li>

            <li>
              <div>
                <strong>Recurring entries</strong>
                <small>
                  {recurringReminders?.enabled
                    ? `${recurringReminders.daysBefore === 0 ? "On the day" : `${recurringReminders.daysBefore} day${recurringReminders.daysBefore === 1 ? "" : "s"} before`}`
                    : "Bills and repeating income"}
                </small>
              </div>
              <span>{recurringReminders === null ? "..." : recurringReminders.enabled ? "On" : "Off"}</span>
            </li>
          </ul>
        )}

        <p className="pl-muted">
          Team payments have no due date, so they have no reminder. A reminder only notifies you.
          Nothing is recorded until you confirm it.
        </p>

        <button type="button" className="pc-action" onClick={props.onOpenSettings}>
          Open reminder settings
        </button>
      </div>
    </section>
  );
}
