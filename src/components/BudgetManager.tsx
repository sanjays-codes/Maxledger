
import { useMemo, useState, type FormEvent } from "react";
import { Plus, Trash2, Wallet, AlertTriangle, CalendarDays, Search, X } from "lucide-react";
import type { Budget, Category, Transaction } from "../types";
import { confirmAction } from "../services/confirm";
import FilterChips from "./FilterChips";
import EmptyState from "./EmptyState";
import { monthKey } from "../services/dateRanges";
import { showToast } from "../services/toast";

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
  const monthlyBudgets = monthBudgets.filter(
    item =>
      (statusFilter === "all" || getBudgetStatus(item) === statusFilter) &&
      (!query || item.category.toLowerCase().includes(query))
  );

  const thisMonth = monthKey(0);
  const lastMonth = monthKey(-1);
  const monthChip =
    selectedMonth === thisMonth
      ? "this"
      : selectedMonth === lastMonth
        ? "last"
        : null;

  const monthLabel = new Date(
    Number(selectedMonth.slice(0, 4)),
    Number(selectedMonth.slice(5, 7)) - 1
  ).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });

  return (
    <section className="budget-page">
      <div className="section-heading">
        <div>
          <p>SPENDING CONTROL</p>
          <h2>Monthly budgets</h2>
        </div>
      </div>

      <div className="budget-month-picker">
        <CalendarDays size={20} />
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

      <FilterChips
        label="Quick month"
        chips={[
          { id: "last", label: "Last month" },
          { id: "this", label: "This month" }
        ]}
        value={monthChip}
        onChange={id => setSelectedMonth(id === "this" ? thisMonth : lastMonth)}
      />

      <div className="pending-summary">
        <div>
          <span>Total spending · {monthLabel}</span>
          <h2>{currency(totalSpent)}</h2>
        </div>
        <Wallet size={28} />
      </div>

      {onExportExcel && (
        <button
          type="button"
          className="excel-export-button"
          onClick={onExportExcel}
          disabled={budgets.length === 0}
        >
          ↓ Export budgets to Excel
        </button>
      )}

      <form className="transaction-form" onSubmit={saveBudget}>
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
          value={amount}
          onChange={event => setAmount(event.target.value)}
          placeholder="Enter amount"
          required
        />

        <button className="submit-button" type="submit">
          <Plus size={17} />
          Save budget
        </button>
      </form>

      <div className="transaction-search">
        <Search size={18} />
        <input aria-label="Search budgets by category"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search budgets by category"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={16} />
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

      <div className="budget-list">
        <h3>Budgets for {monthLabel}</h3>

        {monthlyBudgets.length === 0 ? (
          monthBudgets.length === 0 ? (
            <EmptyState
              icon={<Wallet />}
              title="No budgets for this month"
              hint="Create a budget above to start tracking."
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
            const exceeded = remaining < 0;

            return (
              <article className="pending-card" key={item.id}>
                <div className="pending-heading">
                  <div>
                    <h3>{item.category}</h3>
                    <p>
                      {currency(spent)} spent of {currency(item.amount)}
                    </p>
                  </div>

                  <button
                    className="row-action delete-action"
                    onClick={() => removeBudget(item.id)}
                    aria-label="Remove budget"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>

                <div className="budget-progress">
                  <div
                    className="budget-progress-fill"
                    style={{
                      width: `${Math.min(percentage, 100)}%`
                    }}
                  />
                </div>

                <div className="pending-amounts">
                  <span>{Math.round(percentage)}% used</span>
                  <strong>
                    {exceeded
                      ? `${currency(Math.abs(remaining))} over budget`
                      : `${currency(remaining)} remaining`}
                  </strong>
                </div>

                {percentage >= 80 && (
                  <p className="budget-warning">
                    <AlertTriangle size={15} />
                    {exceeded
                      ? "Budget exceeded!"
                      : "You've used at least 80% of this budget."}
                  </p>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
