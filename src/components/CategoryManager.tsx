import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2, X, Check, Tags, TrendingUp, TrendingDown, FolderOpen, Search } from "lucide-react";
import type { Budget, Category, Transaction } from "../types";
import { confirmAction } from "../services/confirm";
import { showToast } from "../services/toast";
import { emojiFor } from "../services/emoji";
import EmojiPicker from "./EmojiPicker";
import EmptyState from "./EmptyState";
import { isReducedMotion } from "../services/motionPref";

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
  const [view, setView] = useState<"income" | "expense">("expense");
  const [showForm, setShowForm] = useState(false);
  const colors = ["#91A86B", "#6D9CC8", "#A18BC4", "#C69A62", "#C77F78", "#6EAAA0", "#B4A56B", "#8995A5"];
  const [color, setColor] = useState(colors[0]);
  const [emoji, setEmoji] = useState("");

  function resetForm() {
    setName("");
    setEmoji("");
    setEditingId(null);
    setType(view);
    setShowForm(false);
  }

  // Open an empty form for the tab that is showing, with the next palette colour.
  function openAddForm() {
    setEditingId(null);
    setName("");
    setEmoji("");
    setType(view);
    setColor(colors[categories.length % colors.length]);
    setShowForm(true);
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
        c.id === editingId ? { ...c, name: cleanName, type, color, emoji, updatedAt: now } : c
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
        color,
        icon: "circle",
        emoji: emoji || undefined,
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
    setColor(category.color || colors[0]);
    setEmoji(emojiFor(category.name, categories, category.type));
    setShowForm(true);

    requestAnimationFrame(() => {
      const reduce = isReducedMotion();

      document.getElementById("category-form")?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center"
      });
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

  // How many transactions use each category, split by type like the delete check.
  const usage: Record<string, number> = {};
  transactions.forEach(t => {
    const key = `${t.type}:${t.category}`;
    usage[key] = (usage[key] || 0) + 1;
  });

  const query = search.trim().toLowerCase();
  const matches = (category: Category) =>
    !query || category.name.toLowerCase().includes(query);

  const incomeMatches = categories.filter(c => c.type === "income" && matches(c)).length;
  const expenseMatches = categories.filter(c => c.type === "expense" && matches(c)).length;

  const items = categories.filter(c => c.type === view && matches(c));
  const swatches = colors.includes(color) ? colors : [color, ...colors];

  return (
    <section className="category-manager category-redesign cm cm7">
      <div className="cm-hero mx-card">
        <div className="cm-hero-icon"><Tags size={18} strokeWidth={1.5} /></div>
        <div className="cm-hero-copy">
          <span>Your organisation</span>
          <h2>Categories</h2>
        </div>
        <div className="cm-hero-total">
          <strong>{categories.length}</strong>
          <span>Total</span>
        </div>
      </div>

      <div className="cm-tabs" role="group" aria-label="Category type">
        <button
          type="button"
          className={view === "expense" ? "active" : ""}
          aria-pressed={view === "expense"}
          onClick={() => setView("expense")}
        >
          <TrendingDown size={18} strokeWidth={1.5} /> Expense <span>{expenseMatches}</span>
        </button>
        <button
          type="button"
          className={view === "income" ? "active" : ""}
          aria-pressed={view === "income"}
          onClick={() => setView("income")}
        >
          <TrendingUp size={18} strokeWidth={1.5} /> Income <span>{incomeMatches}</span>
        </button>
      </div>

      <div className="transaction-search">
        <Search size={18} strokeWidth={1.5} />
        <input aria-label="Search categories"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search categories"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>

      {showForm ? (
        <form id="category-form" className="cm-form" onSubmit={saveCategory}>
          <div className="cm-form-head">
            <div>
              <span className="category-kicker">
                {editingId ? "Update category" : "New category"}
              </span>
              <h3>{editingId ? "Edit category" : "Add a category"}</h3>
            </div>
            <button type="button" className="cm-close" onClick={resetForm} aria-label="Cancel">
              <X size={18} strokeWidth={1.5} />
            </button>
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

          <span className="cm-label" id="category-type-label">Category type</span>
          <div className="cm-type" role="group" aria-labelledby="category-type-label">
            <button
              type="button"
              className={type === "expense" ? "active" : ""}
              aria-pressed={type === "expense"}
              onClick={() => setType("expense")}
            >
              <TrendingDown size={18} strokeWidth={1.5} /> Expense
            </button>
            <button
              type="button"
              className={type === "income" ? "active" : ""}
              aria-pressed={type === "income"}
              onClick={() => setType("income")}
            >
              <TrendingUp size={18} strokeWidth={1.5} /> Income
            </button>
          </div>

          <EmojiPicker value={emoji} onChange={setEmoji} label="Emoji (optional)" />

          <span className="cm-label" id="category-color-label">Colour</span>
          <div className="cm-swatches" role="group" aria-labelledby="category-color-label">
            {swatches.map((swatch, index) => (
              <button
                type="button"
                key={swatch}
                className={swatch === color ? "active" : ""}
                style={{ background: swatch }}
                aria-label={`Colour ${index + 1} of ${swatches.length}`}
                aria-pressed={swatch === color}
                onClick={() => setColor(swatch)}
              />
            ))}
          </div>

          <button
            className="category-submit cm-submit mx-btn mx-btn--primary mx-btn--block"
            type="submit"
          >
            {editingId ? <Check size={18} strokeWidth={1.5} /> : <Plus size={18} strokeWidth={1.5} />}
            {editingId ? "Save changes" : "Add category"}
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="cm-add mx-btn mx-btn--primary mx-btn--block"
          onClick={openAddForm}
        >
          <Plus size={18} strokeWidth={1.5} /> Add {view} category
        </button>
      )}

      {items.length ? (
        <div className="cm-list mx-card">
          {items.map(category => {
            const used = usage[`${category.type}:${category.name}`] || 0;
            const categoryEmoji = emojiFor(category.name, categories, category.type);

            return (
              <article className="cm-row mx-row" key={category.id}>
                {categoryEmoji ? (
                  <span className="emoji-badge" aria-hidden="true">{categoryEmoji}</span>
                ) : (
                  <span
                    className="cm-dot"
                    style={{ background: category.color || "#91A86B" }}
                  />
                )}
                <div className="cm-info">
                  <strong>{category.name}</strong>
                  <span>
                    {used === 0
                      ? "Not used yet"
                      : `${used} transaction${used === 1 ? "" : "s"}`}
                  </span>
                </div>
                <div className="cm-actions">
                  <button type="button" onClick={() => editCategory(category)} aria-label={`Edit ${category.name}`}>
                    <Pencil size={18} strokeWidth={1.5} />
                  </button>
                  <button type="button" className="cm-danger" onClick={() => deleteCategory(category)} aria-label={`Delete ${category.name}`}>
                    <Trash2 size={18} strokeWidth={1.5} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : query ? (
        <EmptyState
          compact
          icon={<Search size={18} strokeWidth={1.5} />}
          title={`No ${view} categories match`}
          hint="Try a different name."
          actionLabel="Clear search"
          onAction={() => setSearch("")}
        />
      ) : (
        <EmptyState
          compact
          icon={<FolderOpen size={18} strokeWidth={1.5} />}
          title={`No ${view} categories yet`}
          hint="Tap the button above to add one."
        />
      )}
    </section>
  );
}
