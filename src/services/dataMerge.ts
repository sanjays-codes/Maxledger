import type {
  AppData,
  CashDistribution,
  Category,
  DashboardPreferences,
  DistributionPayment,
  PaymentReceipt,
  PendingPayment
} from "../types";
import { ensureEventCategories } from "./eventCategories";

/**
 * Pure data helpers used when syncing: validate the shape of stored data,
 * add missing default categories, and merge a local copy with the cloud copy.
 * No storage or network code lives here, so all of it can be unit tested.
 */

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: "income-salary",
    name: "Salary",
    type: "income",
    color: "#34d399",
    icon: "wallet"
  },
  {
    id: "income-freelance",
    name: "Freelance",
    type: "income",
    color: "#60a5fa",
    icon: "laptop"
  },
  {
    id: "income-business",
    name: "Business",
    type: "income",
    color: "#a78bfa",
    icon: "briefcase"
  },
  {
    id: "income-event",
    name: "Event Work",
    type: "income",
    color: "#fbbf24",
    icon: "calendar"
  },
  {
    id: "income-other",
    name: "Other Income",
    type: "income",
    color: "#94a3b8",
    icon: "plus-circle"
  },
  {
    id: "expense-food",
    name: "Food",
    type: "expense",
    color: "#fb923c",
    icon: "utensils"
  },
  {
    id: "expense-transport",
    name: "Transport",
    type: "expense",
    color: "#38bdf8",
    icon: "bike"
  },
  {
    id: "expense-shopping",
    name: "Shopping",
    type: "expense",
    color: "#f472b6",
    icon: "shopping-bag"
  },
  {
    id: "expense-education",
    name: "Education",
    type: "expense",
    color: "#818cf8",
    icon: "book"
  },
  {
    id: "expense-bills",
    name: "Bills",
    type: "expense",
    color: "#facc15",
    icon: "receipt"
  },
  {
    id: "expense-entertainment",
    name: "Entertainment",
    type: "expense",
    color: "#c084fc",
    icon: "gamepad-2"
  },
  {
    id: "expense-health",
    name: "Health",
    type: "expense",
    color: "#4ade80",
    icon: "heart-pulse"
  },
  {
    id: "expense-other",
    name: "Other Expense",
    type: "expense",
    color: "#94a3b8",
    icon: "circle-help"
  }
];

export function isValidData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;

  const data = value as Record<string, unknown>;

  return (
    Array.isArray(data.transactions) &&
    Array.isArray(data.pendingPayments) &&
    Array.isArray(data.categories) &&
    Array.isArray(data.accounts)
  );
}

export function migrateData(data: AppData): AppData {
  const existingIds = new Set(data.categories.map(category => category.id));
  const deletedIds = new Set(data.deletedTransactionIds || []);

  return {
    ...data,
    categories: [
      ...data.categories,
      ...DEFAULT_CATEGORIES.filter(
        category =>
          !existingIds.has(category.id) && !deletedIds.has(category.id)
      )
    ],
    budgets: Array.isArray(data.budgets) ? data.budgets : [],
    teamMembers: Array.isArray(data.teamMembers)
      ? data.teamMembers
      : [],
    cashDistributions: Array.isArray(data.cashDistributions)
      ? data.cashDistributions
      : [],
    deletedTransactionIds: Array.isArray(data.deletedTransactionIds)
      ? data.deletedTransactionIds
      : [],
    eventCategories: ensureEventCategories({
      eventCategories: data.eventCategories,
      cashDistributions: Array.isArray(data.cashDistributions)
        ? data.cashDistributions
        : [],
      deletedTransactionIds: Array.isArray(data.deletedTransactionIds)
        ? data.deletedTransactionIds
        : []
    })
  };
}

export function mergeRecords<T extends {
  id: string;
  updatedAt?: number;
  createdAt?: number;
}>(local: T[], cloud: T[]): T[] {
  const records = new Map<string, T>();

  for (const item of local) {
    records.set(item.id, item);
  }

  for (const item of cloud) {
    const existing = records.get(item.id);
    const existingTime = existing?.updatedAt ?? existing?.createdAt ?? 0;
    const cloudTime = item.updatedAt ?? item.createdAt ?? 0;

    if (!existing || cloudTime > existingTime) {
      records.set(item.id, item);
    }
  }

  return Array.from(records.values());
}

const stamp = (item: { updatedAt?: number; createdAt?: number }) =>
  item.updatedAt ?? item.createdAt ?? 0;

/**
 * Merges two copies of the pending payments.
 *
 * The newer copy of a payment decides its own fields (name, amount, status),
 * but the receipts are combined by id. Without this, two devices that each
 * record a receipt on the same payment would overwrite each other and one
 * receipt, which is real money, would silently disappear.
 *
 * Receipts listed in `removedReceiptIds` (their income entry was deleted) are
 * dropped, so a device that has not synced yet cannot bring them back.
 */
export function mergePendingPayments(
  local: PendingPayment[],
  cloud: PendingPayment[],
  removedReceiptIds: ReadonlySet<string> = new Set()
): PendingPayment[] {
  const localById = new Map(local.map(payment => [payment.id, payment]));
  const cloudById = new Map(cloud.map(payment => [payment.id, payment]));

  return mergeRecords(local, cloud).map(newest => {
    const fromLocal = localById.get(newest.id);
    const fromCloud = cloudById.get(newest.id);
    const other = newest === fromLocal ? fromCloud : fromLocal;

    const seen = new Set<string>();
    const receipts: PaymentReceipt[] = [];

    for (const receipt of [...newest.receipts, ...(other?.receipts ?? [])]) {
      if (seen.has(receipt.id) || removedReceiptIds.has(receipt.id)) continue;

      seen.add(receipt.id);
      receipts.push(receipt);
    }

    // Oldest first, so every device shows the same history in the same order.
    receipts.sort((a, b) => a.receivedDate.localeCompare(b.receivedDate));

    return {
      ...newest,
      receipts,
      updatedAt: Math.max(stamp(newest), other ? stamp(other) : 0)
    };
  });
}

/** Ids of every payment recorded inside the given cash distribution events. */
export function distributionPaymentIds(
  events: CashDistribution[] | undefined
): string[] {
  return (events || []).flatMap(event =>
    event.members.flatMap(member => (member.payments || []).map(payment => payment.id))
  );
}

/**
 * Merges two copies of the cash distribution events.
 *
 * The newer copy of an event decides its own fields and its list of members,
 * but the payments of each member are combined by id. Without this, two
 * devices that each record a payment on the same event would overwrite each
 * other and one payment, which is real money, would silently disappear.
 *
 * Payments listed in `removedPaymentIds` were deleted on some device, so a
 * device that has not synced yet cannot bring them back.
 */
export function mergeCashDistributions(
  local: CashDistribution[],
  cloud: CashDistribution[],
  removedPaymentIds: ReadonlySet<string> = new Set()
): CashDistribution[] {
  const localById = new Map(local.map(event => [event.id, event]));
  const cloudById = new Map(cloud.map(event => [event.id, event]));

  return mergeRecords(local, cloud).map(newest => {
    const fromLocal = localById.get(newest.id);
    const fromCloud = cloudById.get(newest.id);
    const other = newest === fromLocal ? fromCloud : fromLocal;

    const members = newest.members.map(member => {
      const otherMember = other?.members.find(item => item.id === member.id);
      const seen = new Set<string>();
      const payments: DistributionPayment[] = [];

      for (const payment of [...(member.payments || []), ...(otherMember?.payments || [])]) {
        if (seen.has(payment.id) || removedPaymentIds.has(payment.id)) continue;

        seen.add(payment.id);
        payments.push(payment);
      }

      // Oldest first, so every device shows the same history in the same order.
      payments.sort(
        (a, b) => a.paidDate.localeCompare(b.paidDate) || a.createdAt - b.createdAt
      );

      return { ...member, payments };
    });

    return {
      ...newest,
      members,
      updatedAt: Math.max(stamp(newest), other ? stamp(other) : 0)
    };
  });
}

function newerPreferences(
  a?: DashboardPreferences,
  b?: DashboardPreferences
): DashboardPreferences | undefined {
  if (!a) return b;
  if (!b) return a;

  return (b.updatedAt ?? 0) > (a.updatedAt ?? 0) ? b : a;
}

export function mergeData(local: AppData, cloud: AppData): AppData {
  // A restore on one device must win outright; merging would bring
  // deleted items back from the other device.
  const localEpoch = local.restoreEpoch ?? 0;
  const cloudEpoch = cloud.restoreEpoch ?? 0;

  if (cloudEpoch > localEpoch) return migrateData(cloud);
  if (localEpoch > cloudEpoch) return migrateData(local);

  const deletedIds = new Set([
    ...(local.deletedTransactionIds || []),
    ...(cloud.deletedTransactionIds || [])
  ]);

  const transactions = mergeRecords(
    local.transactions,
    cloud.transactions
  ).filter(transaction => !deletedIds.has(transaction.id));

  const keep = <T extends { id: string }>(items: T[]) =>
    items.filter(item => !deletedIds.has(item.id));

  // A receipt belongs to the income entry created from it. When that entry was
  // deleted on any device, the receipt must go too.
  const removedReceiptIds = new Set<string>();

  for (const transaction of [...local.transactions, ...cloud.transactions]) {
    if (transaction.receiptId && deletedIds.has(transaction.id)) {
      removedReceiptIds.add(transaction.receiptId);
    }
  }

  return migrateData({
    transactions,
    pendingPayments: keep(
      mergePendingPayments(
        local.pendingPayments,
        cloud.pendingPayments,
        removedReceiptIds
      )
    ),
    categories: keep(mergeRecords(local.categories, cloud.categories)),
    accounts: keep(mergeRecords(local.accounts, cloud.accounts)),
    budgets: keep(
      mergeRecords(local.budgets || [], cloud.budgets || [])
    ),
    teamMembers: keep(
      mergeRecords(local.teamMembers || [], cloud.teamMembers || [])
    ),
    // Left undefined when neither side has saved a list yet, so the starter
    // categories are added once, by migrateData.
    eventCategories:
      local.eventCategories === undefined && cloud.eventCategories === undefined
        ? undefined
        : keep(
            mergeRecords(
              local.eventCategories || [],
              cloud.eventCategories || []
            )
          ),
    cashDistributions: keep(
      mergeCashDistributions(
        local.cashDistributions || [],
        cloud.cashDistributions || [],
        deletedIds
      )
    ),
    // Left undefined when neither side has any, so old data stays unchanged.
    recurringEntries:
      local.recurringEntries === undefined && cloud.recurringEntries === undefined
        ? undefined
        : keep(
            mergeRecords(local.recurringEntries || [], cloud.recurringEntries || [])
          ),
    deletedTransactionIds: Array.from(deletedIds),
    // Keep the restore marker so it is not wiped by the next ordinary save.
    restoreEpoch: localEpoch || undefined,
    dashboardPreferences: newerPreferences(
      local.dashboardPreferences,
      cloud.dashboardPreferences
    )
  });
}

export function mergeWithCloud(local: AppData, cloud: unknown): AppData {
  return isValidData(cloud) ? mergeData(local, cloud) : local;
}
