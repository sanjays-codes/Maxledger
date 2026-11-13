import type { AppData } from "../types";
import { distributionPaymentIds } from "./dataMerge";

/**
 * Undo support for deletes.
 *
 * `revertDelete` rebuilds the data as if one delete never happened, without
 * throwing away other edits made in the meantime. It works on three states:
 *   before  - the data just before the delete
 *   after   - the data right after the delete
 *   current - the data now (after = current unless something else changed)
 */

type Record_ = { id: string };

const SAME = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

interface SliceResult<T> {
  items: T[];
  restoredIds: string[];
}

function revertSlice<T extends Record_>(
  before: T[] | undefined,
  after: T[] | undefined,
  current: T[] | undefined
): SliceResult<T> {
  const snapshot = before || [];
  const afterMap = new Map((after || []).map(item => [item.id, item]));
  const result = [...(current || [])];
  const restoredIds: string[] = [];

  snapshot.forEach((original, index) => {
    const indexNow = result.findIndex(item => item.id === original.id);
    const afterItem = afterMap.get(original.id);

    if (indexNow === -1) {
      // Removed by this delete and still gone: put it back where it was.
      if (!afterItem) {
        result.splice(Math.min(index, result.length), 0, original);
        restoredIds.push(original.id);
      }

      return;
    }

    // Still there. If this delete changed it (for example removed one payment
    // from an event) and nobody has touched it since, put the old version back.
    if (
      afterItem &&
      SAME(afterItem, result[indexNow]) &&
      !SAME(original, afterItem)
    ) {
      result[indexNow] = original;
    }
  });

  return { items: result, restoredIds };
}

/** True when `after` has fewer records, or fewer payments, than `before`. */
export function describeRemoval(
  before: AppData,
  after: AppData
): "event" | "payment" | "receipt" | "record" | null {
  const count = (items?: unknown[]) => (items || []).length;

  const payments = (data: AppData) =>
    (data.cashDistributions || []).reduce(
      (sum, event) =>
        sum +
        event.members.reduce(
          (inner, member) => inner + (member.payments || []).length,
          0
        ),
      0
    );

  const receipts = (data: AppData) =>
    data.pendingPayments.reduce((sum, item) => sum + item.receipts.length, 0);

  if (count(after.cashDistributions) < count(before.cashDistributions)) {
    return "event";
  }

  if (payments(after) < payments(before)) return "payment";
  if (receipts(after) < receipts(before)) return "receipt";

  if (
    after.transactions.length < before.transactions.length ||
    after.pendingPayments.length < before.pendingPayments.length ||
    after.categories.length < before.categories.length ||
    count(after.budgets) < count(before.budgets) ||
    count(after.teamMembers) < count(before.teamMembers)
  ) {
    return "record";
  }

  return null;
}

export function revertDelete(
  before: AppData,
  after: AppData,
  current: AppData
): AppData {
  const transactions = revertSlice(
    before.transactions,
    after.transactions,
    current.transactions
  );
  const pendingPayments = revertSlice(
    before.pendingPayments,
    after.pendingPayments,
    current.pendingPayments
  );
  const categories = revertSlice(
    before.categories,
    after.categories,
    current.categories
  );
  const accounts = revertSlice(before.accounts, after.accounts, current.accounts);
  const budgets = revertSlice(before.budgets, after.budgets, current.budgets);
  const teamMembers = revertSlice(
    before.teamMembers,
    after.teamMembers,
    current.teamMembers
  );
  const cashDistributions = revertSlice(
    before.cashDistributions,
    after.cashDistributions,
    current.cashDistributions
  );

  // A payment put back inside its event is no longer deleted.
  const restoredPayments = new Set(distributionPaymentIds(cashDistributions.items));

  const restored = new Set([
    ...transactions.restoredIds,
    ...pendingPayments.restoredIds,
    ...categories.restoredIds,
    ...accounts.restoredIds,
    ...budgets.restoredIds,
    ...teamMembers.restoredIds,
    ...cashDistributions.restoredIds
  ]);

  return {
    ...current,
    transactions: transactions.items,
    pendingPayments: pendingPayments.items,
    categories: categories.items,
    accounts: accounts.items,
    budgets: budgets.items,
    teamMembers: teamMembers.items,
    cashDistributions: cashDistributions.items,
    // The delete marked these ids as deleted; an undone delete must not be.
    deletedTransactionIds: (current.deletedTransactionIds || []).filter(
      id => !restored.has(id) && !restoredPayments.has(id)
    )
  };
}
