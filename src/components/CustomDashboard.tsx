import { useEffect, useMemo, useRef, useState } from "react";
import { useBackClose } from "../hooks/useBackClose";
import {
  Settings2,
  GripVertical,
  Eye,
  EyeOff,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Wallet,
  TrendingUp,
  TrendingDown,
  Clock3,
  CircleDollarSign,
  Plus,
  Minus
} from "lucide-react";
import type {
  Category,
  Transaction,
  PendingPayment,
  DashboardPreferences
} from "../types";
import { labelWithEmoji } from "../services/emoji";
import { isReducedMotion } from "../services/motionPref";

type WidgetId = "balance" | "recent" | "pending";
type WidgetSize = "compact" | "expanded";

interface Props {
  balance: number;
  income: number;
  expenses: number;
  transactions: Transaction[];
  pendingPayments: PendingPayment[];
  /** Used to show each category's emoji. Optional. */
  categories?: Category[];
  money: (amount: number) => string;
  preferences?: DashboardPreferences;
  onPreferencesChange: (next: DashboardPreferences) => void;
  onAddIncome?: () => void;
  onAddExpense?: () => void;
}

interface Preferences {
  order: WidgetId[];
  visible: Record<WidgetId, boolean>;
  sizes: Record<WidgetId, WidgetSize>;
}

const DEFAULTS: Preferences = {
  order: ["balance", "recent", "pending"],
  visible: {
    balance: true,
    // The Transactions list sits right below the dashboard, so this widget
    // repeats it. It stays available under Customise for anyone who wants it.
    recent: false,
    pending: true
  },
  sizes: {
    balance: "compact",
    recent: "expanded",
    pending: "compact"
  }
};

// Settings now live in the main data (so they sync and are backed up).
// This key is only read once to carry over settings saved by older versions.
const STORAGE_KEY = "maxledger_dashboard_preferences_v1";

const WIDGET_IDS: WidgetId[] = ["balance", "recent", "pending"];

function normalizePreferences(raw: unknown): Preferences {
  const parsed = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;

  const savedOrder = Array.isArray(parsed.order)
    ? parsed.order.filter((id): id is WidgetId =>
        WIDGET_IDS.includes(id as WidgetId)
      )
    : [];

  const visibleRaw = (parsed.visible || {}) as Record<string, unknown>;
  const sizesRaw = (parsed.sizes || {}) as Record<string, unknown>;

  const visible = { ...DEFAULTS.visible };
  const sizes = { ...DEFAULTS.sizes };

  for (const id of WIDGET_IDS) {
    if (typeof visibleRaw[id] === "boolean") {
      visible[id] = visibleRaw[id] as boolean;
    }

    if (sizesRaw[id] === "compact" || sizesRaw[id] === "expanded") {
      sizes[id] = sizesRaw[id] as WidgetSize;
    }
  }

  return {
    // Remove duplicates and make sure no widget can ever go missing.
    order: Array.from(new Set([...savedOrder, ...WIDGET_IDS])),
    visible,
    sizes
  };
}

const LABELS: Record<WidgetId, string> = {
  balance: "Balance overview",
  recent: "Recent transactions",
  pending: "Pending payments"
};

const HINTS: Partial<Record<WidgetId, string>> = {
  recent: "Same entries as the Transactions list below"
};

// The entrance and the count-up play once per app session, so switching
// tabs and coming back never replays them (it is the most visited screen).
let entrancePlayed = false;
let countUpPlayed = false;

function prefersReducedMotion(): boolean {
  return isReducedMotion();
}

/**
 * Renders a formatted rupee string with a smaller, muted rupee sign.
 * The text comes from the existing money() formatter, so grouping and
 * rounding are unchanged. Anything without a leading sign is shown as is.
 */
function MoneyText({ text, className = "" }: { text: string; className?: string }) {
  const hasSign = text.startsWith("\u20B9");
  return (
    <span className={`mx-money${text.length > 11 ? " mx-money--long" : ""} ${className}`.trim()}>
      {hasSign && <span className="mx-money-sym">{"\u20B9"}</span>}
      {hasSign ? text.slice(1) : text}
    </span>
  );
}

/**
 * Counts a number up to its target. The first time in a session it runs from
 * zero (700 ms); later changes run from the value on screen (300 ms), so a
 * new entry never makes the balance jump back. The real value is always what
 * is shown at the end. Reduced motion shows the real value immediately.
 */
function useCountUp(target: number): number {
  const reduced = prefersReducedMotion() || !Number.isFinite(target);
  const [shown, setShown] = useState(() =>
    countUpPlayed || reduced ? target : 0
  );
  const shownRef = useRef(shown);

  useEffect(() => {
    if (reduced) return;

    const from = shownRef.current;
    if (from === target) return;

    const duration = countUpPlayed ? 300 : 700;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = t >= 1 ? target : Math.round(from + (target - from) * eased);

      shownRef.current = next;
      setShown(next);

      if (t < 1) frame = requestAnimationFrame(tick);
      else countUpPlayed = true;
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced]);

  return reduced ? target : shown;
}

export default function CustomDashboard({
  balance,
  income,
  expenses,
  transactions,
  pendingPayments,
  categories = [],
  money,
  preferences: savedPreferences,
  onPreferencesChange,
  onAddIncome,
  onAddExpense
}: Props) {
  const preferences = useMemo(
    () => normalizePreferences(savedPreferences),
    [savedPreferences]
  );

  const [editing, setEditing] = useState(false);
  const [dragged, setDragged] = useState<WidgetId | null>(null);
  const [entering, setEntering] = useState(
    () => !entrancePlayed && !prefersReducedMotion()
  );
  const heroBalance = useCountUp(balance);

  // Remove the entrance classes once they have played, so a widget that is
  // moved in the DOM while reordering does not animate again.
  useEffect(() => {
    if (!entering) return;

    entrancePlayed = true;
    const timer = window.setTimeout(() => setEntering(false), 700);
    return () => window.clearTimeout(timer);
  }, [entering]);

  // The phone's Back button leaves customise mode.
  useBackClose(editing, () => setEditing(false));

  // One-time carry-over of settings saved by older versions on this device.
  useEffect(() => {
    if (savedPreferences) return;

    try {
      const legacy = localStorage.getItem(STORAGE_KEY);

      if (legacy) {
        onPreferencesChange({
          ...normalizePreferences(JSON.parse(legacy)),
          updatedAt: Date.now()
        });
      }
    } catch {
      // Unreadable old settings are ignored; defaults are used.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function update(next: Preferences) {
    onPreferencesChange({ ...next, updatedAt: Date.now() });
  }

  function toggleVisibility(id: WidgetId) {
    update({
      ...preferences,
      visible: {
        ...preferences.visible,
        [id]: !preferences.visible[id]
      }
    });
  }

  function toggleSize(id: WidgetId) {
    update({
      ...preferences,
      sizes: {
        ...preferences.sizes,
        [id]:
          preferences.sizes[id] === "compact"
            ? "expanded"
            : "compact"
      }
    });
  }

  function moveWidget(target: WidgetId) {
    if (!dragged || dragged === target) return;

    const order = [...preferences.order];
    const from = order.indexOf(dragged);
    const to = order.indexOf(target);

    if (from < 0 || to < 0) return;

    order.splice(from, 1);
    order.splice(to, 0, dragged);

    update({ ...preferences, order });
    setDragged(null);
  }

  function reset() {
    update({
      order: [...DEFAULTS.order],
      visible: { ...DEFAULTS.visible },
      sizes: { ...DEFAULTS.sizes }
    });
  }

    const activePayments = pendingPayments.filter(payment => {
    if (payment.status === "cancelled") return false;

    const received = payment.receipts.reduce(
      (sum, receipt) => sum + receipt.amount,
      0
    );

    return payment.expectedAmount - received > 0.009;
  });

  const outstanding = activePayments.reduce((total, payment) => {
    const received = payment.receipts.reduce(
      (sum, receipt) => sum + receipt.amount,
      0
    );

    return total + Math.max(0, payment.expectedAmount - received);
  }, 0);

  // This month, by local date.
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthName = now.toLocaleDateString("en-IN", { month: "long" });

  let monthIncome = 0;
  let monthExpenses = 0;

  for (const item of transactions) {
    if (!item.date.startsWith(monthKey)) continue;

    if (item.type === "income") monthIncome += item.amount;
    else monthExpenses += item.amount;
  }

  const monthNet = monthIncome - monthExpenses;
  const spentShare =
    monthIncome > 0
      ? Math.min(100, Math.round((monthExpenses / monthIncome) * 100))
      : monthExpenses > 0
        ? 100
        : 0;

  const recent = [...transactions]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5);

  function renderWidget(id: WidgetId) {
    if (!preferences.visible[id]) return null;

    const size = preferences.sizes[id];

    return (
      <section
        key={id}
        className={`premium-dashboard-widget premium-widget-${id} ${size}${entering ? " mx-rise-in" : ""}`}
        draggable={editing}
        onDragStart={() => setDragged(id)}
        onDragOver={event => event.preventDefault()}
        onDrop={() => moveWidget(id)}
        onDragEnd={() => setDragged(null)}
      >
        {editing && (
          <div className="premium-widget-edit-bar">
            <GripVertical size={18} strokeWidth={1.5} />
            <span>Drag to reorder</span>
            <button
              type="button"
              onClick={() => toggleSize(id)}
            >
              {size === "compact" ? "Expand" : "Compact"}
            </button>
          </div>
        )}

        {id === "balance" && (
          <div className="premium-balance-card">
            <div className="premium-balance-top">
              <div className="premium-balance-label">
                <span className="premium-icon-box">
                  <Wallet size={18} strokeWidth={1.5} />
                </span>
                <span className="premium-label">Total balance</span>
              </div>
            </div>

            <h2
              className={`premium-balance-amount${balance < 0 ? " negative" : ""}`}
              aria-label={money(balance)}
            >
              <span aria-hidden="true">
                <MoneyText text={money(heroBalance)} className="mx-money--display" />
              </span>
            </h2>

            <span
              className={`double-rule${entering ? " mx-grow-x" : ""}`}
              aria-hidden="true"
            />

            <span
              className={`premium-month-chip ${monthNet >= 0 ? "up" : "down"}`}
            >
              {monthNet >= 0
                ? <TrendingUp size={14} strokeWidth={1.5} />
                : <TrendingDown size={14} strokeWidth={1.5} />}
              {monthNet >= 0 ? "+" : "−"}
              {money(Math.abs(monthNet))} in {monthName}
            </span>

            <div className="premium-balance-stats">
              <div className="premium-stat">
                <div>
                  <span className="premium-stat-label">Total income</span>
                  <strong><MoneyText text={money(income)} className="mx-money--fit" /></strong>
                </div>
              </div>

              <div className="premium-stat">
                <div>
                  <span className="premium-stat-label">Total expenses</span>
                  <strong><MoneyText text={money(expenses)} className="mx-money--fit" /></strong>
                </div>
              </div>
            </div>

            {size === "expanded" && (
              <div className="premium-month-card">
                <div className="premium-month-head">
                  <span>{monthName} so far</span>
                  <strong>{spentShare}% spent</strong>
                </div>

                <div
                  className="premium-month-bar"
                  role="img"
                  aria-label={`${spentShare}% of this month's income spent`}
                >
                  <span
                    className={[
                      spentShare >= 90 ? "hot" : spentShare >= 75 ? "warn" : "",
                      entering ? "mx-grow-x" : ""
                    ].join(" ").trim()}
                    style={{ width: `${spentShare}%` }}
                  />
                </div>

                <div className="premium-month-foot">
                  <span>In <strong><MoneyText text={money(monthIncome)} /></strong></span>
                  <span>Out <strong><MoneyText text={money(monthExpenses)} /></strong></span>
                </div>
              </div>
            )}

            {!editing && transactions.length === 0 && (
              <p className="premium-hero-hint">
                Add your first income or expense to start your ledger.
              </p>
            )}

            {!editing && (onAddIncome || onAddExpense) && (
              <div className="premium-quick-actions">
                {onAddIncome && (
                  <button
                    type="button"
                    className="quick-income"
                    aria-label="Add income"
                    onClick={onAddIncome}
                  >
                    <Plus size={18} strokeWidth={1.5} /> Income
                  </button>
                )}
                {onAddExpense && (
                  <button
                    type="button"
                    className="quick-expense"
                    aria-label="Add expense"
                    onClick={onAddExpense}
                  >
                    <Minus size={18} strokeWidth={1.5} /> Expense
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {id === "recent" && (
          <div className="premium-widget-content">
            <div className="premium-section-header">
              <div>
                <span className="premium-label">Activity</span>
                <h3>Recent transactions</h3>
              </div>
              <span className="premium-count">{recent.length}</span>
            </div>

            {recent.length === 0 ? (
              <div className="premium-empty-state">
                <CircleDollarSign size={25} strokeWidth={1.5} />
                <p>No transactions yet</p>
                <span>Your activity will appear here.</span>
              </div>
            ) : (
              <div className="premium-transaction-list">
                {recent.slice(0, size === "compact" ? 3 : 5).map(item => (
                  <div className="premium-transaction-row" key={item.id}>
                    <div className={`premium-transaction-symbol ${item.type}`}>
                      {item.type === "income"
                        ? <ArrowDownLeft size={18} strokeWidth={1.5} />
                        : <ArrowUpRight size={18} strokeWidth={1.5} />}
                    </div>

                    <div className="premium-transaction-details">
                      <strong>{item.title}</strong>
                      <span>{labelWithEmoji(item.category, categories, item.type)} · {item.date}</span>
                    </div>

                    <div className={`premium-transaction-amount ${item.type}`}>
                      <strong>
                        {item.type === "income" ? "+" : "−"}
                        <MoneyText text={money(item.amount)} className="mx-money--row" />
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {id === "pending" && (
          <div className="premium-widget-content">
            <div className="premium-section-header">
              <div>
                <span className="premium-label">To be collected</span>
                <h3>Pending payments</h3>
              </div>
              <span className="premium-pending-icon">
                <Clock3 size={18} strokeWidth={1.5} />
              </span>
            </div>

            <h2 className="premium-pending-amount">
              <MoneyText text={money(outstanding)} />
            </h2>

            <div className="premium-pending-meta">
              <span className="premium-pending-dot" />
              {activePayments.length} active payment
              {activePayments.length === 1 ? "" : "s"}
            </div>

            {size === "expanded" && (
              <div className="premium-pending-list">
                {activePayments.length === 0 ? (
                  <p className="premium-muted">No pending payments.</p>
                ) : (
                  activePayments.slice(0, 5).map(payment => {
                    const received = payment.receipts.reduce(
                      (sum, receipt) => sum + receipt.amount,
                      0
                    );

                    return (
                      <div
                        className="premium-pending-row"
                        key={payment.id}
                      >
                        <span>{payment.customerName}</span>
                        <strong>
                          <MoneyText
                            text={money(Math.max(
                              0,
                              payment.expectedAmount - received
                            ))}
                            className="mx-money--row"
                          />
                        </strong>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="custom-dashboard premium-dashboard">
      <div className="premium-dashboard-heading">
        <div>
          <span className="premium-label">Your finances</span>
          <h2>Dashboard</h2>
        </div>

        <button
          type="button"
          className={`premium-customise-button ${editing ? "active" : ""}`}
          onClick={() => setEditing(value => !value)}
        >
          <Settings2 size={18} strokeWidth={1.5} />
          {editing ? "Done" : "Customise"}
        </button>
      </div>

      {editing && (
        <div className="premium-dashboard-editor">
          <div className="premium-editor-heading">
            <div>
              <h3>Personalise dashboard</h3>
              <p>Manage widget visibility and size.</p>
            </div>

            <button type="button" onClick={reset}>
              <RotateCcw size={18} strokeWidth={1.5} />
              Reset
            </button>
          </div>

          {preferences.order.map(id => (
            <div className="premium-editor-row" key={id}>
              <GripVertical size={18} strokeWidth={1.5} />
              <span>
                {LABELS[id]}
                {HINTS[id] && (
                  <small className="premium-editor-hint">{HINTS[id]}</small>
                )}
              </span>

              <button
                type="button"
                onClick={() => toggleVisibility(id)}
                aria-label={`Toggle ${LABELS[id]}`}
              >
                {preferences.visible[id]
                  ? <Eye size={18} strokeWidth={1.5} />
                  : <EyeOff size={18} strokeWidth={1.5} />}
              </button>

              <button
                type="button"
                onClick={() => toggleSize(id)}
                aria-label={`Change ${LABELS[id]} size`}
              >
                <ChevronDown size={18} strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        className={`premium-dashboard-grid${entering ? " mx-stagger" : ""}`}
      >
        {preferences.order.map(renderWidget)}
      </div>
    </div>
  );
}
