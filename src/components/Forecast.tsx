import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { AlertTriangle, Info, TrendingUp } from "lucide-react";
import EmptyState from "./EmptyState";
import {
  buildForecast,
  forecastWindow,
  type Bucket,
  type ForecastInput,
  type ForecastItem,
  type ForecastPeriod,
  type ForecastWarning
} from "../services/forecast";
import { formatDate, money } from "../services/format";
import { fromPaise } from "../services/money";
import { addDays } from "../services/recurrence";
import { localToday } from "../services/pendingMath";

const PERIODS: { id: ForecastPeriod; label: string }[] = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "6m", label: "6 months" },
  { id: "custom", label: "Custom" }
];

const COLORS = {
  income: "#42df98",
  expense: "#ff8982",
  estimate: "#f5b94a",
  grid: "rgba(151,177,160,0.14)",
  axis: "#91a197"
};

const TOOLTIP_STYLE = {
  background: "#151f19",
  border: "1px solid rgba(151,177,160,0.28)",
  borderRadius: 12,
  color: "#edf5ef"
};

const rupees = (paise: number): string => money(fromPaise(paise));

const compact = (value: number): string => {
  const size = Math.abs(value);
  const sign = value < 0 ? "-" : "";

  if (size >= 10_000_000) return `${sign}${(size / 10_000_000).toFixed(1)}Cr`;
  if (size >= 100_000) return `${sign}${(size / 100_000).toFixed(1)}L`;
  if (size >= 1_000) return `${sign}${(size / 1_000).toFixed(0)}k`;

  return `${value}`;
};

const shortDate = (value: string): string =>
  new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

const bucketLabel = (bucket: Bucket): string =>
  bucket.granularity === "week"
    ? shortDate(bucket.label)
    : new Date(`${bucket.label}-01T00:00:00`).toLocaleDateString("en-IN", {
        month: "short",
        year: "2-digit"
      });

const KIND_LABEL: Record<ForecastItem["kind"], string> = {
  receipt: "Expected receipt",
  recurring_income: "Recurring income",
  recurring_expense: "Recurring payment"
};

function WarningRow({ warning }: { warning: ForecastWarning }) {
  const Icon = warning.severity === "info" ? Info : AlertTriangle;

  return (
    <li className={`pl-warning pl-sev-${warning.severity}`}>
      <Icon size={18} aria-hidden="true" />

      <div>
        <strong>{warning.title}</strong>
        <p>{warning.message}</p>
        <small>How this was worked out: {warning.basis}</small>
      </div>
    </li>
  );
}

function ItemList({ items, empty }: { items: ForecastItem[]; empty: string }) {
  if (items.length === 0) return <p className="pl-muted">{empty}</p>;

  return (
    <ul className="pl-list">
      {items.slice(0, 12).map(item => (
        <li key={item.id}>
          <div>
            <strong>{item.label}</strong>
            <small>
              {KIND_LABEL[item.kind]} · {formatDate(item.date)}
              {item.dueDate ? ` (was due ${formatDate(item.dueDate)})` : ""}
            </small>
          </div>

          <span className={item.direction === "in" ? "pl-in" : "pl-out"}>
            {item.direction === "in" ? "+" : "-"}
            {rupees(item.amountPaise)}
          </span>
        </li>
      ))}

      {items.length > 12 && <li className="pl-muted">and {items.length - 12} more</li>}
    </ul>
  );
}

export default function Forecast(props: ForecastInput) {
  const { transactions, pendingPayments, recurringEntries, cashDistributions, deletedTransactionIds } =
    props;

  const today = useMemo(() => localToday(), []);
  const [period, setPeriod] = useState<ForecastPeriod>("30d");
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(() => addDays(today, 29));
  const [withEstimate, setWithEstimate] = useState(false);

  const range = useMemo(
    () => forecastWindow(period, today, { from: customFrom, to: customTo }),
    [period, today, customFrom, customTo]
  );

  const result = useMemo(
    () =>
      range
        ? buildForecast(
            { transactions, pendingPayments, recurringEntries, cashDistributions, deletedTransactionIds },
            { window: range, today }
          )
        : null,
    [range, today, transactions, pendingPayments, recurringEntries, cashDistributions, deletedTransactionIds]
  );

  const showEstimate = withEstimate && !!result?.estimate.available;

  const balanceData = useMemo(
    () =>
      (result?.rows ?? []).map(row => ({
        date: row.date,
        known: fromPaise(row.balancePaise),
        estimate: fromPaise(row.balanceWithEstimatePaise)
      })),
    [result]
  );

  const flowData = useMemo(
    () =>
      (result?.buckets ?? []).map(bucket => ({
        name: bucketLabel(bucket),
        Income: fromPaise(bucket.incomePaise),
        Payments: fromPaise(bucket.expensePaise)
      })),
    [result]
  );

  return (
    <section className="pl-forecast" aria-label="Cash-flow forecast">
      <div className="filter-tabs pl-chips" role="group" aria-label="Forecast period">
        {PERIODS.map(item => (
          <button
            key={item.id}
            type="button"
            className={period === item.id ? "filter-active" : ""}
            aria-pressed={period === item.id}
            onClick={() => setPeriod(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {period === "custom" && (
        <div className="pl-custom">
          <label>
            From
            <input
              type="date"
              value={customFrom}
              min={today}
              onChange={event => setCustomFrom(event.target.value)}
            />
          </label>

          <label>
            To
            <input
              type="date"
              value={customTo}
              min={customFrom || today}
              onChange={event => setCustomTo(event.target.value)}
            />
          </label>
        </div>
      )}

      {!range && (
        <p className="pl-notice" role="alert">
          Choose a start date and an end date that is the same day or later.
        </p>
      )}

      {range?.note && <p className="pl-notice">{range.note}</p>}

      {result?.status === "empty" && (
        <EmptyState
          icon={<TrendingUp size={28} />}
          title="Nothing to forecast yet"
          hint="Add transactions, pending payments with an expected date, or recurring entries. The forecast only uses records you have entered."
        />
      )}

      {result && result.status === "ok" && (
        <>
          <article className="pl-hero">
            <p className="pl-badge">Forecast, not a record</p>
            <span>Projected balance on {formatDate(result.window.to)}</span>
            <strong className={result.closingPaise < 0 ? "pl-out" : ""}>
              {rupees(result.closingPaise)}
            </strong>

            <dl>
              <div>
                <dt>Start of period</dt>
                <dd>{rupees(result.openingPaise)}</dd>
              </div>

              <div>
                <dt>Expected in</dt>
                <dd className="pl-in">+{rupees(result.incomePaise)}</dd>
              </div>

              <div>
                <dt>Scheduled out</dt>
                <dd className="pl-out">-{rupees(result.expensesPaise)}</dd>
              </div>
            </dl>

            {showEstimate && (
              <p className="pl-estimate">
                With your usual spending (estimate): {rupees(result.closingWithEstimatePaise)}
              </p>
            )}
          </article>

          <div className="pl-stats">
            <article>
              <span>Balance today (actual)</span>
              <strong>{rupees(result.currentBalancePaise)}</strong>
              <small>All recorded transactions, same as Home</small>
            </article>

            <article>
              <span>Customer receipts expected</span>
              <strong className="pl-blue">{rupees(result.receiptsPaise)}</strong>
              <small>Not part of your balance until received</small>
            </article>

            <article>
              <span>Recurring payments</span>
              <strong>{rupees(result.recurringExpensesPaise)}</strong>
              <small>{result.upcomingBills.length} scheduled</small>
            </article>

            <article>
              <span>Lowest projected balance</span>
              <strong className={result.lowest.balancePaise < 0 ? "pl-out" : ""}>
                {rupees(result.lowest.balancePaise)}
              </strong>
              <small>On {formatDate(result.lowest.date)}</small>
            </article>
          </div>

          <div className="pl-card">
            <h3>Warnings</h3>

            {result.warnings.length === 0 ? (
              <p className="pl-muted">
                No warnings. Based only on dated receipts and recurring entries; spending you have
                not scheduled is not included.
              </p>
            ) : (
              <ul className="pl-warnings">
                {result.warnings.map(warning => (
                  <WarningRow key={warning.id} warning={warning} />
                ))}
              </ul>
            )}
          </div>

          <div className="pl-card">
            <h3>Daily projected balance</h3>

            <div
              className="pl-chart"
              role="img"
              aria-label={`Projected balance from ${formatDate(result.window.from)} to ${formatDate(result.window.to)}. Lowest ${rupees(result.lowest.balancePaise)} on ${formatDate(result.lowest.date)}.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={balanceData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={shortDate}
                    stroke={COLORS.axis}
                    tick={{ fontSize: 11 }}
                    minTickGap={28}
                  />
                  <YAxis
                    stroke={COLORS.axis}
                    tick={{ fontSize: 11 }}
                    tickFormatter={compact}
                    width={48}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelFormatter={label => formatDate(String(label))}
                    formatter={value => money(Number(value))}
                  />
                  <ReferenceLine y={0} stroke={COLORS.expense} strokeDasharray="4 4" />
                  <Line
                    type="stepAfter"
                    dataKey="known"
                    name="Known items"
                    stroke={COLORS.income}
                    strokeWidth={2}
                    dot={false}
                  />
                  {showEstimate && (
                    <Line
                      type="stepAfter"
                      dataKey="estimate"
                      name="With usual spending (estimate)"
                      stroke={COLORS.estimate}
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {result.estimate.available ? (
              <label className="pl-check">
                <input
                  type="checkbox"
                  checked={withEstimate}
                  onChange={event => setWithEstimate(event.target.checked)}
                />
                Include my usual spending (estimate of {rupees(result.estimate.dailyPaise)} a day)
              </label>
            ) : (
              <p className="pl-muted">Usual spending estimate: {result.estimate.reason}</p>
            )}
          </div>

          <div className="pl-card">
            <h3>Expected income and payments</h3>

            <div
              className="pl-chart"
              role="img"
              aria-label="Expected income compared with scheduled payments for each part of the period."
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flowData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="name" stroke={COLORS.axis} tick={{ fontSize: 11 }} />
                  <YAxis
                    stroke={COLORS.axis}
                    tick={{ fontSize: 11 }}
                    tickFormatter={compact}
                    width={48}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={value => money(Number(value))} />
                  <Legend />
                  <Bar dataKey="Income" fill={COLORS.income} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Payments" fill={COLORS.expense} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {result.window.days > 35 && (
            <div className="pl-card">
              <h3>Projected balance by month</h3>

              <ul className="pl-list">
                {result.monthEnd.map(month => (
                  <li key={month.label}>
                    <div>
                      <strong>{bucketLabel(month)}</strong>
                      <small>
                        In +{rupees(month.incomePaise)} · Out -{rupees(month.expensePaise)}
                      </small>
                    </div>

                    <span className={month.endBalancePaise < 0 ? "pl-out" : ""}>
                      {rupees(month.endBalancePaise)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pl-card">
            <h3>Upcoming payments</h3>
            <ItemList items={result.upcomingBills} empty="No recurring payments are scheduled in this period." />
          </div>

          <div className="pl-card">
            <h3>Expected customer receipts</h3>
            <ItemList items={result.expectedReceipts} empty="No dated customer receipts fall in this period." />
          </div>

          <div className="pl-card">
            <h3>Actual compared with forecast</h3>

            {result.comparison.actual.hasData ? (
              <dl className="pl-compare">
                <div>
                  <dt>
                    Actual, {formatDate(result.comparison.actual.from)} to{" "}
                    {formatDate(result.comparison.actual.to)}
                  </dt>
                  <dd>
                    Net {rupees(result.comparison.actual.netPaise)} (in{" "}
                    {rupees(result.comparison.actual.incomePaise)}, out{" "}
                    {rupees(result.comparison.actual.expensePaise)})
                  </dd>
                </div>

                <div>
                  <dt>
                    Forecast, {formatDate(result.window.from)} to {formatDate(result.window.to)}
                  </dt>
                  <dd>
                    Net {rupees(result.comparison.forecastNetPaise)} (known items only)
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="pl-muted">No transactions were recorded in the {result.window.days} days before today.</p>
            )}

            <p className="pl-muted">
              The forecast lists only dated receipts and recurring payments, so it will usually
              look smaller than actual spending.
            </p>
          </div>

          <p className="pl-method">
            How it works: balance today (all recorded transactions) + expected receipts (remaining
            amount of pending payments with an expected date) - recurring payments not yet recorded.
            Received money only changes your balance when you record it. Paid and cancelled payments,
            and recurring entries already recorded, are left out.
          </p>
        </>
      )}
    </section>
  );
}
