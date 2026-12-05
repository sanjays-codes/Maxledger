import { useState } from "react";
import type { FormEvent } from "react";
import type { CashDistribution, PendingPayment, Transaction } from "../types";
import { formatDate, money, today } from "../services/format";
import { eventProfit, expensesOfEvent, linkablePayments, paymentsOfEvent, setPaymentLink } from "../services/eventProfit";
import { isValidIsoDate, parseMoney } from "../services/validation";
import { pendingStatusKey, PENDING_STATUS_LABELS, receivedTotal } from "../services/pendingMath";

interface Props {
  event: CashDistribution;
  payments: PendingPayment[];
  onChange: (payments: PendingPayment[]) => void;
  transactions: Transaction[];
  /** Names of the expense categories the person already has. */
  expenseCategories: string[];
  onAddExpense: (expense: Transaction) => void;
}

const signed = (value: number) => (value < 0 ? `-${money(-value)}` : money(value));

/**
 * What this event earned. Actual figures (money received, team paid) are kept
 * apart from expected ones (still to collect, still owed to the team).
 */
export default function EventProfit({ event, payments, onChange, transactions, expenseCategories, onAddExpense }: Props) {
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const result = eventProfit(event, payments, transactions);
  const expenses = expensesOfEvent(transactions, event.id);
  const linked = paymentsOfEvent(payments, event.id);
  const options = linkablePayments(payments);

  function link() {
    if (!choice) return;
    onChange(setPaymentLink(payments, choice, event.id, Date.now()));
    setChoice("");
  }

  function addExpense(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();

    const form = new FormData(submit.currentTarget);
    const title = String(form.get("title") || "").trim();
    const amount = parseMoney(form.get("amount"));
    const date = String(form.get("date") || "");
    const category = String(form.get("category") || "");
    const notes = String(form.get("notes") || "").trim();

    if (!title) return setError("Enter a name for the expense.");
    if (amount === null) return setError("Enter an amount above 0.");
    if (!isValidIsoDate(date)) return setError("Enter a valid date.");
    if (!category) return setError("Choose a category.");

    const now = Date.now();

    onAddExpense({
      id: crypto.randomUUID(),
      title,
      amount,
      category,
      type: "expense",
      date,
      notes: notes || undefined,
      distributionId: event.id,
      createdAt: now,
      updatedAt: now
    });
    setError("");
    submit.currentTarget.reset();
  }

  return (
    <section className="ep-panel" aria-label={`Profit for ${event.eventName}`}>
      <h4>Event profit</h4>

      {result.linkedCount === 0 ? (
        <p className="ep-note">
          Link the customer payments for this event to see revenue and profit. Until then, profit is not calculated.
        </p>
      ) : (
        <>
          <dl className="ep-grid">
            <div><dt>Received (actual)</dt><dd>{money(result.revenue)}</dd></div>
            <div><dt>Team paid (actual)</dt><dd>{money(result.teamPaid)}</dd></div>
            <div><dt>Other expenses (actual)</dt><dd>{money(result.otherExpenses)}</dd></div>
            <div className="ep-profit"><dt>Actual profit</dt><dd className={result.profit < 0 ? "ep-loss" : ""}>{signed(result.profit)}</dd></div>
            <div><dt>Margin</dt><dd>{result.margin === null ? "—" : `${result.margin.toFixed(1)}%`}</dd></div>
          </dl>

          <dl className="ep-grid ep-expected">
            <div><dt>Still to collect</dt><dd>{money(result.outstanding)}</dd></div>
            <div><dt>Team still owed</dt><dd>{money(result.teamUnpaid)}</dd></div>
            <div><dt>Expected from customers</dt><dd>{money(result.expected)}</dd></div>
            <div><dt>Collected</dt><dd>{result.collectedPercent === null ? "—" : `${result.collectedPercent.toFixed(0)}%`}</dd></div>
          </dl>

          <p className="ep-note">
            Profit = money received minus team payments made minus other event expenses. Money still to collect and amounts still owed to the team are not included.
          </p>
        </>
      )}

      {linked.length > 0 && (
        <ul className="ep-linked">
          {linked.map(payment => (
            <li key={payment.id}>
              <span>
                <strong>{payment.customerName}</strong>
                <small>
                  {PENDING_STATUS_LABELS[pendingStatusKey(payment)]} · received {money(receivedTotal(payment))} of {money(payment.expectedAmount)}
                  {payment.eventAttendedDate ? ` · ${formatDate(payment.eventAttendedDate)}` : ""}
                </small>
              </span>
              <button
                type="button"
                className="cash-btn cash-btn-secondary"
                aria-label={`Unlink ${payment.customerName} from ${event.eventName}`}
                onClick={() => onChange(setPaymentLink(payments, payment.id, null, Date.now()))}
              >
                Unlink
              </button>
            </li>
          ))}
        </ul>
      )}

      {expenses.length > 0 && (
        <ul className="ep-linked" aria-label="Event expenses">
          {expenses.map(item => (
            <li key={item.id}>
              <span>
                <strong>{item.title}</strong>
                <small>{item.category} · {formatDate(item.date)}{item.notes ? ` · ${item.notes}` : ""}</small>
              </span>
              <strong>{money(item.amount)}</strong>
            </li>
          ))}
        </ul>
      )}

      <form className="ep-link" onSubmit={addExpense}>
        <label htmlFor={`ep-exp-title-${event.id}`}>Add an event expense</label>
        <input id={`ep-exp-title-${event.id}`} name="title" placeholder="Name, e.g. Venue" autoComplete="off" />
        <div className="ep-row">
          <input name="amount" aria-label="Expense amount" inputMode="decimal" placeholder="Amount (₹)" />
          <input name="date" aria-label="Expense date" type="date" defaultValue={today()} />
        </div>
        <select name="category" aria-label="Expense category" defaultValue="">
          <option value="" disabled>Category</option>
          {expenseCategories.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <input name="notes" aria-label="Description" placeholder="Description (optional)" autoComplete="off" />
        {error && <p className="ep-error" role="alert">{error}</p>}
        <button type="submit" className="cash-btn cash-btn-secondary">Add expense</button>
        <p className="ep-note">Saved as a normal expense, so it also appears in your transactions, budgets and analytics. Add categories such as Venue or Food in the Categories tab.</p>
      </form>

      {options.length > 0 && (
        <div className="ep-link">
          <label htmlFor={`ep-link-${event.id}`}>Link a customer payment</label>
          <select id={`ep-link-${event.id}`} value={choice} onChange={e => setChoice(e.target.value)}>
            <option value="">Choose a payment</option>
            {options.map(payment => (
              <option key={payment.id} value={payment.id}>
                {payment.customerName} · {money(payment.expectedAmount)}
                {payment.eventAttendedDate ? ` · ${formatDate(payment.eventAttendedDate)}` : ""}
              </option>
            ))}
          </select>
          <button type="button" className="cash-btn cash-btn-primary" disabled={!choice} onClick={link}>
            Link
          </button>
        </div>
      )}
    </section>
  );
}
