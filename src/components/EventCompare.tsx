import type { CashDistribution, PendingPayment, Transaction } from "../types";
import { formatDate, money } from "../services/format";
import { compareEvents } from "../services/eventProfit";

interface Props {
  events: CashDistribution[];
  payments: PendingPayment[];
  transactions: Transaction[];
}

const signed = (value: number) => (value < 0 ? `-${money(-value)}` : money(value));

/** Events side by side. Only events with linked payments or expenses are listed. */
export default function EventCompare({ events, payments, transactions }: Props) {
  const rows = compareEvents(events, payments, transactions);

  if (rows.length < 2) return null;

  return (
    <details className="ep-panel ep-compare mx-card">
      <summary>Compare events ({rows.length})</summary>

      <div className="ep-scroll" tabIndex={0} role="region" aria-label="Event comparison table">
        <table className="ep-table">
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col">Revenue</th>
              <th scope="col">Team cost</th>
              <th scope="col">Other expenses</th>
              <th scope="col">Profit</th>
              <th scope="col">Margin</th>
              <th scope="col">Outstanding</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.event.id}>
                <th scope="row">
                  {row.event.eventName}
                  <small> {formatDate(row.event.eventAttendedDate)}</small>
                </th>
                <td>{money(row.revenue)}</td>
                <td>{money(row.teamPaid)}</td>
                <td>{money(row.otherExpenses)}</td>
                <td className={row.profit < 0 ? "ep-loss" : ""}>{signed(row.profit)}</td>
                <td>{row.margin === null ? "—" : `${row.margin.toFixed(1)}%`}</td>
                <td>{money(row.outstanding)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="ep-note">
        Actual figures only: revenue is money received, team cost is what has been paid. Outstanding is still to collect and is not in profit.
      </p>
    </details>
  );
}
