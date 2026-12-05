import { useState } from "react";
import FinancialCalendar, { type CalendarProps } from "./FinancialCalendar";
import Forecast from "./Forecast";

/**
 * Planner: the forward-looking screens. Forecast shows the projected cash
 * position; Calendar shows every dated item in one place.
 */
export default function Planner(props: CalendarProps) {
  const [view, setView] = useState<"forecast" | "calendar">("forecast");

  return (
    <section className="pl-page">
      <section className="welcome">
        <p>Looking ahead</p>
        <h2>Planner</h2>
      </section>

      <div className="filter-tabs pl-chips" role="group" aria-label="Forecast or calendar">
        <button
          type="button"
          className={view === "forecast" ? "filter-active" : ""}
          aria-pressed={view === "forecast"}
          onClick={() => setView("forecast")}
        >
          Forecast
        </button>

        <button
          type="button"
          className={view === "calendar" ? "filter-active" : ""}
          aria-pressed={view === "calendar"}
          onClick={() => setView("calendar")}
        >
          Calendar
        </button>
      </div>

      {view === "forecast" ? (
        <Forecast
          transactions={props.transactions}
          pendingPayments={props.pendingPayments}
          recurringEntries={props.recurringEntries}
          cashDistributions={props.cashDistributions}
          deletedTransactionIds={props.deletedTransactionIds}
        />
      ) : (
        <FinancialCalendar {...props} />
      )}
    </section>
  );
}
