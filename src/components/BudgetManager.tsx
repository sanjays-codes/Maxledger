import { useMemo, useState, type FormEvent } from "react";
import {
  Plus,
  Trash2,
  Wallet,
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Search,
  X
} from "lucide-react";
import type { Budget, Category, Transaction } from "../types";
import { confirmAction } from "../services/confirm";
import FilterChips from "./FilterChips";
import EmptyState from "./EmptyState";
import { monthKey } from "../services/dateRanges";
import { showToast } from "../services/toast";
import { isReducedMotion } from "../services/motionPref";
import MoneyText from "./MoneyText";

export type { Budget } from "../types";

type BudgetStatusFilter = "all" | "ok" | "near" | "over";

interface Props {
  budgets: Budget[];
  categories: Category[];
  transactions: Transaction[];
  onChange: (budgets: Budget[]) => void;
  onExportExcel?: () => void;
}

const currency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(amount);

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function BudgetManager({
  budgets,
  categories,
  transactions,
  onChange,
  onExportExcel
}: Props) {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth());
  const [category, setCategory] = useState("Overall");
  const [amount, setAmount] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<BudgetStatusFilter>("all");
  const [showForm, setShowForm] = useState(false);

  const monthBudgets = budgets.filter(
    item => (item.month || getCurrentMonth()) === selectedMonth
  );

  const spending = useMemo(() => {
    const result: Record<string, number> = {};

    transactions
      .filter(
        transaction =>
          transaction.type === "expense" &&
          transaction.date.slice(0, 7) === selectedMonth
      )
      .forEach(transaction => {
        result[transaction.category] =
          (result[transaction.category] || 0) + transaction.amount;
      });

    return result;
  }, [transactions, selectedMonth]);

  const totalSpent = Object.values(spending).reduce(
    (sum, value) => sum + value,
    0
  );

  function saveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const value = Number(amount);

    if (!Number.isFinite(value) || value <= 0) {
      showToast("Enter a valid budget amount.");
      return;
    }

    const existing = budgets.find(
      item =>
        item.category === category &&
        (item.month || getCurrentMonth()) === selectedMonth
    );

    if (existing) {
      onChange(
        budgets.map(item =>
          item.id === existing.id
            ? { ...item, amount: value, month: selectedMonth, updatedAt: Date.now() }
            : item
        )
      );
    } else {
      onChange([
        ...budgets,
        {
          id: crypto.randomUUID(),
          category,
          amount: value,
          month: selectedMonth,
          createdAt: Date.now(),
          updatedAt: Date.now()
        }
      ]);
    }

    setAmount("");
    setShowForm(false);
  }

  // Load a budget into the form so its amount can be changed.
  function editBudget(item: Budget) {
    setCategory(item.category);
    setAmount(String(item.amount));
    setShowForm(true);

    requestAnimationFrame(() => {
      const reduce = isReducedMotion();

      document
        .getElementById("budget-form")
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  }

  async function removeBudget(id: string) {
    const confirmed = await confirmAction("Remove this budget?", {
      title: "Remove budget",
      confirmLabel: "Remove",
      danger: true
    });

    if (confirmed) {
      onChange(budgets.filter(item => item.id !== id));
    }
  }

  function getSpent(name: string) {
    return name === "Overall" ? totalSpent : spending[name] || 0;
  }

  function getBudgetStatus(item: Budget): Exclude<BudgetStatusFilter, "all"> {
    const spent = getSpent(item.category);
    if (spent > item.amount) return "over";
    if (item.amount > 0 && (spent / item.amount) * 100 >= 80) return "near";
    return "ok";
  }

  const statusCounts = { all: monthBudgets.length, ok: 0, near: 0, over: 0 };
  monthBudgets.forEach(item => {
    statusCounts[getBudgetStatus(item)] += 1;
  });

  const query = search.trim().toLowerCase();
  const severity = { over: 0, near: 1, ok: 2 } as const;

  // Over-budget first, then near the limit, then the rest by how much is used.
  const monthlyBudgets = monthBudgets
    .filter(
      item =>
        (statusFilter === "all" || getBudgetStatus(item) === statusFilter) &&
        (!query || item.category.toLowerCase().includes(query))
    )
    .sort(
      (a, b) =>
        severity[getBudgetStatus(a)] - severity[getBudgetStatus(b)] ||
        getSpent(b.category) / b.amount - getSpent(a.category) / a.amount
    );

  const thisMonth = monthKey(0);
  const isCurrentMonth = selectedMonth >= thisMonth;

  const shiftMonth = (delta: number) => {
    const [year, month] = selectedMonth.split("-").map(Number);

    if (!year || !month) return;

    const next = new Date(year, month - 1 + delta, 1);
    setSelectedMonth(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`
    );
  };

  const monthLabel = new Date(
    Number(selectedMonth.slice(0, 4)),
    Number(selectedMonth.slice(5, 7)) - 1
  ).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });

  // The overall budget if there is one, otherwise the category budgets added up.
  const overallBudget = monthBudgets.find(item => item.category === "Overall");
  const budgeted = overallBudget
    ? overallBudget.amount
    : monthBudgets.reduce((sum, item) => sum + item.amount, 0);
  const usedPercent = budgeted > 0 ? (totalSpent / budgeted) * 100 : 0;

  const statusText = {
    ok: "On track",
    near: "Near limit",
    over: "Over budget"
  } as const;

  // Status is a word and a mark (tick, circle, triangle), never colour alone.
  const statusBadge = {
    ok: "mx-badge--ok",
    near: "mx-badge--warn",
    over: "mx-badge--bad"
  } as const;

  return (
    <section className="budget-page bm bm7">
      <div className="section-heading">
        <div>
          <p>Spending control</p>
          <h2>Monthly budgets</h2>
        </div>
      </div>

      <div className="bm-month-nav">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
        >
          <ChevronLeft size={18} strokeWidth={1.5} />
        </button>

        <div className="budget-month-picker">
          <CalendarDays size={18} strokeWidth={1.5} />
          <div>
            <label htmlFor="budget-month">Select month</label>
            <input
              id="budget-month"
              type="month"
              value={selectedMonth}
              onChange={event => setSelectedMonth(event.target.value)}
            />
          </div>
        </div>

        <button
          type="button"
          aria-label="Next month"
          disabled={isCurrentMonth}
          onClick={() => shiftMonth(1)}
        >
          <ChevronRight size={18} strokeWidth={1.5} />
        </button>
      </div>

      <div className="bm-hero mx-card mx-card--hero">
        <div className="bm-hero-top">
          <div>
            <span className="bm-eyebrow">Total spending · {monthLabel}</span>
            <h2 className="bm-hero-amount">
              <MoneyText text={currency(totalSpent)} className="mx-money--display" />
            </h2>
            <span className="double-rule mx-grow-x" aria-hidden="true" />
          </div>
          <Wallet size={28} strokeWidth={1.5} aria-hidden="true" />
        </div>

        {budgeted > 0 ? (
          <>
            <div
              className={`bm-bar${usedPercent > 100 ? " bm-bar-over" : usedPercent >= 80 ? " bm-bar-near" : ""}`}
              role="progressbar"
              aria-label="Share of total budget used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(100, usedPercent))}
            >
              <span
                className="mx-grow-x"
                style={{ width: `${Math.min(usedPercent, 100)}%` }}
              />
            </div>
            <p className="bm-hero-note">
              {Math.round(usedPercent)}% of <MoneyText text={currency(budgeted)} />{" "}
              budgeted
            </p>
          </>
        ) : (
          <p className="bm-hero-note">No budgets set for this month yet.</p>
        )}

        {monthBudgets.length > 0 && (
          <div className="bm-counts">
            <span className="bm-count bm-count-ok mx-badge mx-badge--ok">
              <CheckCircle size={14} strokeWidth={1.5} aria-hidden="true" />
              {statusCounts.ok} on track
            </span>
            <span className="bm-count bm-count-near mx-badge mx-badge--warn">
              <AlertCircle size={14} strokeWidth={1.5} aria-hidden="true" />
              {statusCounts.near} near
            </span>
            <span className="bm-count bm-count-over mx-badge mx-badge--bad">
              <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
              {statusCounts.over} over
            </span>
          </div>
        )}
      </div>

      <button
        type="button"
        className="bm-add mx-btn mx-btn--primary mx-btn--block"
        aria-expanded={showForm}
        aria-controls="budget-form"
        onClick={() => setShowForm(open => !open)}
      >
        {showForm ? <X size={18} strokeWidth={1.5} /> : <Plus size={18} strokeWidth={1.5} />}
        {showForm ? "Close" : "Set a budget"}
      </button>

      {showForm && (
        <form
          id="budget-form"
          className="transaction-form bm-form"
          onSubmit={saveBudget}
        >
          <h3>Set a budget</h3>

          <label htmlFor="budget-budget-category">Budget category</label>
          <select id="budget-budget-category"
            value={category}
            onChange={event => setCategory(event.target.value)}
          >
            <option value="Overall">Overall monthly budget</option>
            {categories
              .filter(item => item.type === "expense")
              .map(item => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
          </select>

          <label htmlFor="budget-budget-amount">Budget amount (₹)</label>
          <input id="budget-budget-amount"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={amount}
            onChange={event => setAmount(event.target.value)}
            placeholder="Enter amount"
            required
          />

          <p className="form-hint">
            Saving again for the same category and month updates its amount.
          </p>

          <button className="submit-button" type="submit">
            <Plus size={18} strokeWidth={1.5} />
            Save budget
          </button>
        </form>
      )}

      <div className="transaction-search">
        <Search size={18} strokeWidth={1.5} />
        <input aria-label="Search budgets by category"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search budgets by category"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>

      <FilterChips
        label="Budget status"
        chips={[
          { id: "all", label: "All", count: statusCounts.all },
          { id: "ok", label: "On track", count: statusCounts.ok },
          { id: "near", label: "Near limit", count: statusCounts.near },
          { id: "over", label: "Over budget", count: statusCounts.over }
        ]}
        value={statusFilter}
        onChange={setStatusFilter}
      />

      <div className="bm-list">
        <div className="bm-list-head">
          <h3>Budgets for {monthLabel}</h3>

          {onExportExcel && (
            <button
              type="button"
              className="bm-export mx-btn mx-btn--secondary mx-btn--sm"
              onClick={onExportExcel}
              disabled={budgets.length === 0}
            >
              <Download size={18} strokeWidth={1.5} /> Excel
            </button>
          )}
        </div>

        {monthlyBudgets.length === 0 ? (
          monthBudgets.length === 0 ? (
            <EmptyState
              icon={<Wallet />}
              title="No budgets for this month"
              hint="Tap Set a budget to start tracking."
              actionLabel="Set a budget"
              onAction={() => setShowForm(true)}
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title="No budgets match these filters"
              hint="Try another status or clear the search."
              actionLabel="Clear filters"
              onAction={() => {
                setSearch("");
                setStatusFilter("all");
              }}
            />
          )
        ) : (
          monthlyBudgets.map(item => {
            const spent = getSpent(item.category);
            const percentage = (spent / item.amount) * 100;
            const remaining = item.amount - spent;
            const status = getBudgetStatus(item);

            return (
              <article className={`bm-card mx-card bm-${status}`} key={item.id}>
                <div className="bm-card-top">
                  <div className="bm-card-title">
                    <h3>{item.category}</h3>
                    <span
                      className={`bm-badge mx-badge ${statusBadge[status]} bm-badge-${status}`}
                    >
                      {status === "ok" ? (
                        <CheckCircle size={14} strokeWidth={1.5} aria-hidden="true" />
                      ) : status === "near" ? (
                        <AlertCircle size={14} strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
                      )}
                      {statusText[status]}
                    </span>
                  </div>

                  <div className="bm-card-actions">
                    <button
                      type="button"
                      aria-label={`Edit ${item.category} budget`}
                      onClick={() => editBudget(item)}
                    >
                      <Pencil size={18} strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      className="bm-danger"
                      onClick={() => removeBudget(item.id)}
                      aria-label={`Remove ${item.category} budget`}
                    >
                      <Trash2 size={18} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                <div className="bm-card-main">
                  <div className="bm-card-figures">
                    <div className="bm-card-money">
                      <strong>
                        <MoneyText text={currency(spent)} className="mx-money--fit" />
                      </strong>
                      <span>
                        of <MoneyText text={currency(item.amount)} />
                      </span>
                    </div>

                    <p className="bm-left">
                      {remaining < 0 ? (
                        <>
                          <MoneyText text={currency(Math.abs(remaining))} /> over budget
                        </>
                      ) : (
                        <>
                          <MoneyText text={currency(remaining)} /> remaining
                        </>
                      )}
                    </p>
                  </div>

                  <div
                    className={`bm-ring bm-ring-${status}`}
                    role="progressbar"
                    aria-label={`${item.category} budget used`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(Math.min(100, percentage))}
                  >
                    <svg viewBox="0 0 56 56" width="64" height="64" aria-hidden="true">
                      <circle className="bm-ring-track" cx="28" cy="28" r="24" />
                      <circle
                        className="bm-ring-fill"
                        cx="28"
                        cy="28"
                        r="24"
                        pathLength="1"
                        style={{
                          strokeDashoffset: 1 - Math.min(100, Math.max(0, percentage)) / 100
                        }}
                      />
                    </svg>
                    <span>{Math.round(percentage)}%</span>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
