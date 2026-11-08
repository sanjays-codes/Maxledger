
import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2, X, Check, Tags, TrendingUp, TrendingDown, FolderOpen, Search } from "lucide-react";
import type { Budget, Category, Transaction } from "../types";
import { confirmAction } from "../services/confirm";
import { showToast } from "../services/toast";
import EmptyState from "./EmptyState";

interface Props {
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  onChange: (
    categories: Category[],
    transactions: Transaction[],
    budgets: Budget[]
  ) => void;
}

export default function CategoryManager({
  categories,
  transactions,
  budgets,
  onChange
}: Props) {
  const [name, setName] = useState("");
  const [type, setType] = useState<"income" | "expense">("income");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const colors = ["#91A86B", "#6D9CC8", "#A18BC4", "#C69A62", "#C77F78", "#6EAAA0", "#B4A56B", "#8995A5"];

  const incomeCount = categories.filter(c => c.type === "income").length;
  const expenseCount = categories.filter(c => c.type === "expense").length;

  function resetForm() {
    setName("");
    setEditingId(null);
    setType("income");
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanName = name.trim().replace(/\s+/g, " ");

    if (!cleanName) {
      showToast("Enter a category name.");
      return;
    }

    const duplicate = categories.some(c =>
      c.type === type &&
      c.name.toLowerCase() === cleanName.toLowerCase() &&
      c.id !== editingId
    );

    if (duplicate) {
      showToast("This category already exists.");
      return;
    }

    if (editingId) {
      const oldCategory = categories.find(c => c.id === editingId);
      if (!oldCategory) return;

      // Only entries of this category's own type are affected, so an income
      // and an expense category that share a name never touch each other.
      const usedBy = transactions.filter(
        t => t.category === oldCategory.name && t.type === oldCategory.type
      );

      const typeChanged = oldCategory.type !== type;

      if (
        typeChanged &&
        oldCategory.type === "expense" &&
        budgets.some(b => b.category === oldCategory.name)
      ) {
        showToast(
          `"${oldCategory.name}" has budgets. Remove them in Budgets before turning it into an income category.`
        );
        return;
      }

      if (typeChanged && usedBy.length > 0) {
        const confirmed = await confirmAction(
          `${usedBy.length} transaction${usedBy.length === 1 ? "" : "s"} use "${oldCategory.name}". Changing it from ${oldCategory.type} to ${type} converts all of them to ${type}.`,
          { title: "Change category type", confirmLabel: "Change type", danger: true }
        );

        if (!confirmed) return;
      }

      const now = Date.now();

      const updatedCategories = categories.map(c =>
        c.id === editingId ? { ...c, name: cleanName, type, updatedAt: now } : c
      );

      const updatedTransactions = transactions.map(t =>
        t.category === oldCategory.name && t.type === oldCategory.type
          ? { ...t, category: cleanName, type, updatedAt: now }
          : t
      );

      // Budgets store the category name, so a rename must follow through.
      const updatedBudgets =
        oldCategory.type === "expense" && oldCategory.name !== cleanName
          ? budgets.map(b =>
              b.category === oldCategory.name
                ? { ...b, category: cleanName, updatedAt: now }
                : b
            )
          : budgets;

      onChange(updatedCategories, updatedTransactions, updatedBudgets);
    } else {
      const newCategory: Category = {
        id: crypto.randomUUID(),
        name: cleanName,
        type,
        color: colors[categories.length % colors.length],
        icon: "circle",
        updatedAt: Date.now()
      };

      onChange([...categories, newCategory], transactions, budgets);
    }

    resetForm();
  }

  function editCategory(category: Category) {
    setEditingId(category.id);
    setName(category.name);
    setType(category.type);
    document.querySelector(".category-editor")?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
  }

  async function deleteCategory(category: Category) {
    const transactionCount = transactions.filter(
      t => t.category === category.name && t.type === category.type
    ).length;

    const budgetCount =
      category.type === "expense"
        ? budgets.filter(b => b.category === category.name).length
        : 0;

    if (transactionCount > 0) {
      showToast(
        `"${category.name}" is used by ${transactionCount} transaction${transactionCount === 1 ? "" : "s"}. Change those transactions to another category first.`
      );
      return;
    }

    if (budgetCount > 0) {
      showToast(
        `"${category.name}" has ${budgetCount} budget${budgetCount === 1 ? "" : "s"}. Remove ${budgetCount === 1 ? "it" : "them"} in Budgets first.`
      );
      return;
    }

    const confirmed = await confirmAction(
      `Delete the category "${category.name}"?`,
      { title: "Delete category", confirmLabel: "Delete", danger: true }
    );

    if (!confirmed) return;

    onChange(
      categories.filter(c => c.id !== category.id),
      transactions,
      budgets
    );

    if (editingId === category.id) resetForm();
  }

  function renderGroup(categoryType: "income" | "expense") {
    const query = search.trim().toLowerCase();
    const items = categories.filter(
      c =>
        c.type === categoryType &&
        (!query || c.name.toLowerCase().includes(query))
    );
    const isIncome = categoryType === "income";

    return (
      <section className={`category-section ${isIncome ? "income-section" : "expense-section"}`} key={categoryType}>
        <div className="category-section-heading">
          <div className="category-section-icon">
            {isIncome ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
          </div>
          <div>
            <h3>{isIncome ? "Income" : "Expenses"}</h3>
            <p>{items.length} categories</p>
          </div>
          <span className="category-section-count">{items.length}</span>
        </div>

        {items.length ? (
          <div className="category-grid">
            {items.map(category => (
              <article className="category-card" key={category.id}>
                <span
                  className="category-card-dot"
                  style={{ background: category.color || "#91A86B" }}
                />
                <div className="category-card-info">
                  <strong>{category.name}</strong>
                  <span>
                    {transactions.filter(t => t.category === category.name).length} transactions
                  </span>
                </div>
                <div className="category-card-actions">
                  <button type="button" className="category-icon-action" onClick={() => editCategory(category)} aria-label={`Edit ${category.name}`}>
                    <Pencil size={15} />
                  </button>
                  <button type="button" className="category-icon-action danger" onClick={() => deleteCategory(category)} aria-label={`Delete ${category.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          query ? (
            <EmptyState
              compact
              icon={<Search size={18} />}
              title={`No ${categoryType} categories match`}
              hint="Try a different name."
              actionLabel="Clear search"
              onAction={() => setSearch("")}
            />
          ) : (
            <EmptyState
              compact
              icon={<FolderOpen size={18} />}
              title={`No ${categoryType} categories yet`}
              hint="Add one using the form above."
            />
          )
        )}
      </section>
    );
  }

  return (
    <section className="category-manager category-redesign">
      <div className="category-overview">
        <div className="category-overview-icon"><Tags size={21} /></div>
        <div className="category-overview-copy">
          <span>YOUR ORGANISATION</span>
          <h2>Categories</h2>
          <p>Keep income and expenses organised.</p>
        </div>
        <div className="category-total">
          <strong>{categories.length}</strong>
          <span>Total</span>
        </div>
      </div>

      <div className="category-quick-stats">
        <div><TrendingUp size={15} /><strong>{incomeCount}</strong><span>Income</span></div>
        <div><TrendingDown size={15} /><strong>{expenseCount}</strong><span>Expense</span></div>
      </div>

      <form className="category-editor" onSubmit={saveCategory}>
        <div className="category-editor-heading">
          <div>
            <span className="category-kicker">{editingId ? "UPDATE CATEGORY" : "BUILD YOUR LIST"}</span>
            <h3>{editingId ? "Edit category" : "Add a category"}</h3>
          </div>
          {editingId && (
            <button type="button" className="category-icon-action" onClick={resetForm} aria-label="Cancel editing">
              <X size={17} />
            </button>
          )}
        </div>

        <label htmlFor="category-name">Category name</label>
        <input
          id="category-name"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g. Freelance, Food, Travel"
          maxLength={40}
          required
        />

        <label htmlFor="category-type">Category type</label>
        <select
          id="category-type"
          value={type}
          onChange={e => setType(e.target.value as "income" | "expense")}
        >
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </select>

        <button className="category-submit" type="submit">
          {editingId ? <Check size={17} /> : <Plus size={17} />}
          {editingId ? "Save changes" : "Add category"}
        </button>
      </form>

      <div className="transaction-search">
        <Search size={18} />
        <input aria-label="Search categories"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search categories"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={16} />
          </button>
        )}
      </div>

      <div className="category-groups">
        {renderGroup("income")}
        {renderGroup("expense")}
      </div>
    </section>
  );
}
