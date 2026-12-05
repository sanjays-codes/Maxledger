import type {
  AppData,
  Budget,
  CashDistribution,
  Category,
  DashboardPreferences,
  DashboardWidgetId,
  DistributionMember,
  DistributionPayment,
  EventCategory,
  PaymentReceipt,
  PaymentStatus,
  PendingPayment,
  RecurringEntry,
  TeamMember,
  Transaction,
  UpiAccount
} from "../types";
import { readEmoji } from "./emoji";
import { formatDateTime12 } from "./format";
import { decodeLedger } from "./ledgerFormat";
import { afterGenerating } from "./recurrence";
import { normalizeRecurringEntry } from "./recurringModel";

/**
 * Backup validation.
 *
 * Every record is checked before it can reach the app. Records that cannot be
 * trusted are skipped (and reported) instead of being loaded, so a damaged or
 * wrong file can never put the app into a broken state. Harmless gaps, such as
 * a missing timestamp on an old backup, are repaired.
 */

const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_ISSUES_SHOWN = 6;

export interface BackupSummary {
  transactions: number;
  pendingPayments: number;
  categories: number;
  budgets: number;
  accounts: number;
  teamMembers: number;
  eventCategories: number;
  cashDistributions: number;
  /** Missing in summaries made before recurring entries existed. */
  recurringEntries?: number;
}

export interface ValidatedBackup {
  data: AppData;
  summary: BackupSummary;
  /** Plain-language notes about records that were skipped or repaired. */
  issues: string[];
  /** How many records were skipped in total. */
  skipped: number;
  exportedAt?: string;
}

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function optString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Used to fill in a missing timestamp on an old backup. */
function timestampOr(value: unknown, fallback: number): number {
  return finiteNumber(value) && value >= 0 ? value : fallback;
}

function dateToTime(value: unknown, fallback: number): number {
  if (typeof value === "string") {
    const time = Date.parse(value);
    if (Number.isFinite(time)) return time;
  }

  return fallback;
}

const PAYMENT_STATUSES: PaymentStatus[] = [
  "pending",
  "partially_paid",
  "paid",
  "cancelled"
];

const WIDGET_IDS: DashboardWidgetId[] = ["balance", "recent", "pending"];

class Collector {
  issues: string[] = [];
  skipped = 0;
  private extra = 0;

  skip(kind: string, index: number, reason: string) {
    this.skipped += 1;
    this.note(`${kind} #${index + 1} skipped: ${reason}`);
  }

  note(message: string) {
    if (this.issues.length < MAX_ISSUES_SHOWN) {
      this.issues.push(message);
    } else {
      this.extra += 1;
    }
  }

  finish(): string[] {
    return this.extra > 0
      ? [...this.issues, `…and ${this.extra} more.`]
      : this.issues;
  }
}

/** Runs `check` on every item, keeps the good ones, drops duplicate ids. */
function collect<T extends { id: string }>(
  label: string,
  raw: unknown,
  issues: Collector,
  check: (item: Obj, now: number) => T | string
): T[] {
  if (raw === undefined) return [];

  if (!Array.isArray(raw)) {
    issues.note(`${label}: expected a list, so all of it was skipped.`);
    return [];
  }

  const now = Date.now();
  const seen = new Set<string>();
  const result: T[] = [];

  raw.forEach((item, index) => {
    if (!isObj(item)) {
      issues.skip(label, index, "not a valid record");
      return;
    }

    const checked = check(item, now);

    if (typeof checked === "string") {
      issues.skip(label, index, checked);
      return;
    }

    if (seen.has(checked.id)) {
      issues.skip(label, index, "duplicate id");
      return;
    }

    seen.add(checked.id);
    result.push(checked);
  });

  return result;
}

function checkTransaction(item: Obj, now: number): Transaction | string {
  if (!nonEmptyString(item.id)) return "missing id";
  if (typeof item.title !== "string") return "missing title";
  if (!finiteNumber(item.amount) || item.amount < 0) return "invalid amount";
  if (item.type !== "income" && item.type !== "expense") {
    return "type must be income or expense";
  }
  if (typeof item.category !== "string") return "missing category";
  if (!isIsoDate(item.date)) return "invalid date";

  const created = timestampOr(item.createdAt, dateToTime(item.date, now));

  return {
    id: item.id,
    title: item.title,
    amount: item.amount,
    category: item.category,
    type: item.type,
    date: item.date,
    eventAttendedDate: isIsoDate(item.eventAttendedDate)
      ? item.eventAttendedDate
      : undefined,
    paymentDate: isIsoDate(item.paymentDate) ? item.paymentDate : undefined,
    notes: optString(item.notes),
    accountId: optString(item.accountId),
    paymentId: optString(item.paymentId),
    distributionId: optString(item.distributionId),
    receiptId: optString(item.receiptId),
    recurringId: optString(item.recurringId),
    recurringDueDate: isIsoDate(item.recurringDueDate) ? item.recurringDueDate : undefined,
    createdAt: created,
    updatedAt: timestampOr(item.updatedAt, created)
  };
}

function checkReceipts(
  raw: unknown,
  issues: Collector,
  owner: string
): PaymentReceipt[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const receipts: PaymentReceipt[] = [];

  raw.forEach((entry, index) => {
    if (
      !isObj(entry) ||
      !nonEmptyString(entry.id) ||
      !finiteNumber(entry.amount) ||
      entry.amount < 0 ||
      !isIsoDate(entry.receivedDate) ||
      seen.has(entry.id)
    ) {
      issues.skipped += 1;
      issues.note(`Receipt #${index + 1} of "${owner}" skipped: invalid`);
      return;
    }

    seen.add(entry.id);
    receipts.push({
      id: entry.id,
      amount: entry.amount,
      receivedDate: entry.receivedDate,
      method: typeof entry.method === "string" ? entry.method : "",
      notes: optString(entry.notes)
    });
  });

  return receipts;
}

function makePaymentChecker(issues: Collector) {
  return (item: Obj, now: number): PendingPayment | string => {
    if (!nonEmptyString(item.id)) return "missing id";
    if (typeof item.customerName !== "string") return "missing customer name";
    if (!finiteNumber(item.expectedAmount) || item.expectedAmount < 0) {
      return "invalid expected amount";
    }
    if (!PAYMENT_STATUSES.includes(item.status as PaymentStatus)) {
      return "invalid status";
    }

    const created = timestampOr(item.createdAt, now);

    return {
      id: item.id,
      customerName: item.customerName,
      expectedAmount: item.expectedAmount,
      expectedDate: isIsoDate(item.expectedDate) ? item.expectedDate : "",
      eventAttendedDate: isIsoDate(item.eventAttendedDate)
        ? item.eventAttendedDate
        : undefined,
      distributionId: optString(item.distributionId),
      location: optString(item.location),
      inTime: optString(item.inTime),
      outTime: optString(item.outTime),
      status: item.status as PaymentStatus,
      receipts: checkReceipts(item.receipts, issues, item.customerName),
      category: optString(item.category),
      notes: optString(item.notes),
      createdAt: created,
      updatedAt: timestampOr(item.updatedAt, created)
    };
  };
}

function checkCategory(item: Obj): Category | string {
  if (!nonEmptyString(item.id)) return "missing id";
  if (!nonEmptyString(item.name)) return "missing name";
  if (item.type !== "income" && item.type !== "expense") {
    return "type must be income or expense";
  }

  return {
    id: item.id,
    name: item.name,
    type: item.type,
    color: typeof item.color === "string" ? item.color : "#94a3b8",
    icon: typeof item.icon === "string" ? item.icon : "circle-help",
    emoji: readEmoji(item.emoji),
    updatedAt: finiteNumber(item.updatedAt) ? item.updatedAt : undefined
  };
}

function checkAccount(item: Obj): UpiAccount | string {
  if (!nonEmptyString(item.id)) return "missing id";
  if (typeof item.name !== "string") return "missing name";

  return {
    id: item.id,
    name: item.name,
    upiId: typeof item.upiId === "string" ? item.upiId : "",
    isDefault: item.isDefault === true
  };
}

/**
 * A recurring entry is rebuilt from its own fields. If its next due date is
 * not after the last occurrence it already created, it is moved on, so a
 * restore can never make it create the same occurrence again.
 */
function checkRecurringEntry(item: Obj): RecurringEntry | string {
  const entry = normalizeRecurringEntry(item);

  if (!entry) return "invalid recurring entry";

  if (
    entry.status === "active" &&
    entry.lastGeneratedDate &&
    (entry.nextDueDate === "" || entry.nextDueDate <= entry.lastGeneratedDate)
  ) {
    return { ...entry, ...afterGenerating(entry, entry.lastGeneratedDate) };
  }

  return entry;
}

function checkBudget(item: Obj): Budget | string {
  if (!nonEmptyString(item.id)) return "missing id";
  if (typeof item.category !== "string") return "missing category";
  if (!finiteNumber(item.amount) || item.amount < 0) return "invalid amount";
  if (typeof item.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(item.month)) {
    return "invalid month";
  }

  return {
    id: item.id,
    category: item.category,
    amount: item.amount,
    month: item.month,
    createdAt: finiteNumber(item.createdAt) ? item.createdAt : undefined,
    updatedAt: finiteNumber(item.updatedAt) ? item.updatedAt : undefined
  };
}

function checkTeamMember(item: Obj, now: number): TeamMember | string {
  if (!nonEmptyString(item.id)) return "missing id";
  if (!nonEmptyString(item.name)) return "missing name";

  const created = timestampOr(item.createdAt, now);

  return {
    id: item.id,
    name: item.name,
    createdAt: created,
    updatedAt: timestampOr(item.updatedAt, created)
  };
}

function checkEventCategory(item: Obj, now: number): EventCategory | string {
  if (!nonEmptyString(item.id)) return "missing id";
  if (!nonEmptyString(item.name)) return "missing name";

  const created = timestampOr(item.createdAt, now);

  return {
    id: item.id,
    name: item.name.trim().slice(0, 40),
    emoji: readEmoji(item.emoji),
    createdAt: created,
    updatedAt: timestampOr(item.updatedAt, created)
  };
}

function checkDistributionPayments(
  raw: unknown,
  issues: Collector,
  owner: string,
  now: number
): DistributionPayment[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const payments: DistributionPayment[] = [];

  raw.forEach((entry, index) => {
    if (
      !isObj(entry) ||
      !nonEmptyString(entry.id) ||
      !finiteNumber(entry.amount) ||
      entry.amount < 0 ||
      typeof entry.paidDate !== "string" ||
      seen.has(entry.id)
    ) {
      issues.skipped += 1;
      issues.note(`Payment #${index + 1} for "${owner}" skipped: invalid`);
      return;
    }

    seen.add(entry.id);
    payments.push({
      id: entry.id,
      amount: entry.amount,
      paidDate: entry.paidDate,
      referenceNote: optString(entry.referenceNote),
      createdAt: timestampOr(entry.createdAt, now)
    });
  });

  return payments;
}

function makeDistributionChecker(issues: Collector) {
  return (item: Obj, now: number): CashDistribution | string => {
    if (!nonEmptyString(item.id)) return "missing id";
    if (typeof item.eventName !== "string") return "missing event name";
    if (!Array.isArray(item.members)) return "members missing";

    const memberIds = new Set<string>();
    const members: DistributionMember[] = [];

    item.members.forEach((entry, index) => {
      if (
        !isObj(entry) ||
        !nonEmptyString(entry.id) ||
        typeof entry.memberName !== "string" ||
        !finiteNumber(entry.allocatedAmount) ||
        entry.allocatedAmount < 0 ||
        memberIds.has(entry.id)
      ) {
        issues.skipped += 1;
        issues.note(
          `Member #${index + 1} of "${item.eventName}" skipped: invalid`
        );
        return;
      }

      memberIds.add(entry.id);
      members.push({
        id: entry.id,
        teamMemberId:
          typeof entry.teamMemberId === "string" ? entry.teamMemberId : "",
        memberName: entry.memberName,
        allocatedAmount: entry.allocatedAmount,
        payments: checkDistributionPayments(
          entry.payments,
          issues,
          entry.memberName,
          now
        ),
        notes: optString(entry.notes)
      });
    });

    const created = timestampOr(item.createdAt, now);

    return {
      id: item.id,
      eventName: item.eventName,
      eventAttendedDate:
        typeof item.eventAttendedDate === "string"
          ? item.eventAttendedDate
          : "",
      location: optString(item.location),
      category: optString(item.category),
      inTime: optString(item.inTime),
      outTime: optString(item.outTime),
      members,
      notes: optString(item.notes),
      createdAt: created,
      updatedAt: timestampOr(item.updatedAt, created)
    };
  };
}

function checkPreferences(raw: unknown): DashboardPreferences | undefined {
  if (!isObj(raw) || !Array.isArray(raw.order)) return undefined;
  if (!isObj(raw.visible) || !isObj(raw.sizes)) return undefined;

  const order = raw.order.filter((id): id is DashboardWidgetId =>
    WIDGET_IDS.includes(id as DashboardWidgetId)
  );

  if (order.length !== WIDGET_IDS.length) return undefined;
  if (new Set(order).size !== WIDGET_IDS.length) return undefined;

  const visible = {} as Record<DashboardWidgetId, boolean>;
  const sizes = {} as Record<DashboardWidgetId, "compact" | "expanded">;

  for (const id of WIDGET_IDS) {
    visible[id] = raw.visible[id] !== false;
    sizes[id] = raw.sizes[id] === "expanded" ? "expanded" : "compact";
  }

  return {
    order,
    visible,
    sizes,
    updatedAt: finiteNumber(raw.updatedAt) ? raw.updatedAt : Date.now()
  };
}

/**
 * Validates the `data` part of a backup (a file or a cloud snapshot).
 * Throws when it holds nothing usable; otherwise returns clean data.
 */
export function validateAppData(raw: unknown): ValidatedBackup {
  if (!isObj(raw)) {
    throw new Error("Backup data is missing or damaged.");
  }

  if (
    !Array.isArray(raw.transactions) ||
    !Array.isArray(raw.pendingPayments) ||
    !Array.isArray(raw.categories) ||
    !Array.isArray(raw.accounts)
  ) {
    throw new Error("Backup data is incomplete: some required lists are missing.");
  }

  const issues = new Collector();

  const transactions = collect("Transaction", raw.transactions, issues, checkTransaction);
  const pendingPayments = collect(
    "Pending payment",
    raw.pendingPayments,
    issues,
    makePaymentChecker(issues)
  );
  const categories = collect("Category", raw.categories, issues, checkCategory);
  const accounts = collect("Account", raw.accounts, issues, checkAccount);
  const budgets = collect("Budget", raw.budgets, issues, checkBudget);
  const teamMembers = collect("Team member", raw.teamMembers, issues, checkTeamMember);
  // Old backups have no category list: leave it undefined so the starter
  // categories are added when the data is loaded.
  const eventCategories =
    raw.eventCategories === undefined
      ? undefined
      : collect("Event category", raw.eventCategories, issues, checkEventCategory);
  const cashDistributions = collect(
    "Event",
    raw.cashDistributions,
    issues,
    makeDistributionChecker(issues)
  );

  // Old backups have no recurring list: leave it undefined, as it was.
  const recurringEntries =
    raw.recurringEntries === undefined
      ? undefined
      : collect("Recurring entry", raw.recurringEntries, issues, checkRecurringEntry);

  const total =
    raw.transactions.length +
    raw.pendingPayments.length +
    raw.categories.length +
    raw.accounts.length;

  const kept =
    transactions.length +
    pendingPayments.length +
    categories.length +
    accounts.length;

  // A file where every record failed is the wrong file or badly damaged.
  if (total > 0 && kept === 0) {
    throw new Error(
      "None of the records in this backup could be read, so nothing was restored."
    );
  }

  const keptIds = new Set<string>([
    ...transactions.map(item => item.id),
    ...pendingPayments.map(item => item.id),
    ...categories.map(item => item.id),
    ...accounts.map(item => item.id),
    ...budgets.map(item => item.id),
    ...teamMembers.map(item => item.id),
    ...(eventCategories || []).map(item => item.id),
    ...cashDistributions.map(item => item.id),
    ...(recurringEntries || []).map(item => item.id)
  ]);

  // A record can never be both present and marked deleted, or the next sync
  // would delete it straight after the restore.
  const deletedTransactionIds = Array.isArray(raw.deletedTransactionIds)
    ? Array.from(
        new Set(
          raw.deletedTransactionIds.filter(
            (id): id is string => typeof id === "string" && !keptIds.has(id)
          )
        )
      )
    : [];

  const data: AppData = {
    transactions,
    pendingPayments,
    categories,
    accounts,
    budgets,
    teamMembers,
    eventCategories,
    cashDistributions,
    ...(recurringEntries ? { recurringEntries } : {}),
    deletedTransactionIds,
    dashboardPreferences: checkPreferences(raw.dashboardPreferences),
    restoreEpoch: Date.now()
  };

  return {
    data,
    summary: {
      transactions: transactions.length,
      pendingPayments: pendingPayments.length,
      categories: categories.length,
      budgets: budgets.length,
      accounts: accounts.length,
      teamMembers: teamMembers.length,
      eventCategories: (eventCategories || []).length,
      cashDistributions: cashDistributions.length,
      recurringEntries: (recurringEntries || []).length
    },
    issues: issues.finish(),
    skipped: issues.skipped
  };
}

/** Reads and validates a MaxLedger backup file. */
export async function readBackup(file: File): Promise<ValidatedBackup> {
  if (file.size > MAX_BACKUP_BYTES) {
    throw new Error("This file is too large to be a MaxLedger backup.");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("This file is not a readable backup (it is not valid JSON).");
  }

  if (!isObj(parsed) || parsed.app !== "MaxLedger") {
    throw new Error("This is not a valid MaxLedger backup.");
  }

  if (finiteNumber(parsed.version) && parsed.version > 2) {
    throw new Error(
      "This backup was made by a newer version of MaxLedger. Update the app and try again."
    );
  }

  // Version 2 files hold paise under `ledger`. Version 1 files hold rupees under `data`.
  let ledger: unknown;

  if (parsed.version === 2) {
    if (!isObj(parsed.ledger)) throw new Error("This is not a valid MaxLedger backup.");
    ledger = decodeLedger(parsed.ledger);
  } else {
    if (!isObj(parsed.data)) throw new Error("This is not a valid MaxLedger backup.");
    ledger = parsed.data;
  }

  const result = validateAppData(ledger);

  return {
    ...result,
    exportedAt:
      typeof parsed.exportedAt === "string" ? parsed.exportedAt : undefined
  };
}

/** Kept for older callers. Prefer `readBackup`, which also returns a preview. */
export async function importBackup(file: File): Promise<AppData> {
  return (await readBackup(file)).data;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;
}

/**
 * Human-readable preview shown before a restore, for example
 * "1,240 transactions, 12 budgets", plus a comparison with current data.
 */
export function describeBackup(
  backup: ValidatedBackup,
  current?: AppData
): string {
  const { summary } = backup;
  const lines: string[] = [];

  if (backup.exportedAt) {
    const date = new Date(backup.exportedAt);

    if (!Number.isNaN(date.getTime())) {
      lines.push(`Backup from ${formatDateTime12(date)}`);
    }
  }

  lines.push(
    `• ${plural(summary.transactions, "transaction")}`,
    `• ${plural(summary.pendingPayments, "pending payment")}`,
    `• ${plural(summary.categories, "category", "categories")}`,
    `• ${plural(summary.budgets, "budget")}`
  );

  if (summary.cashDistributions || summary.teamMembers) {
    lines.push(
      `• ${plural(summary.cashDistributions, "event")}, ${plural(
        summary.teamMembers,
        "team member"
      )}`
    );
  }

  if (summary.recurringEntries) {
    lines.push(
      `• ${plural(summary.recurringEntries, "recurring entry", "recurring entries")}`
    );
  }

  if (summary.accounts) {
    lines.push(`• ${plural(summary.accounts, "UPI account")}`);
  }

  if (backup.skipped > 0) {
    lines.push(
      "",
      `⚠ ${plural(backup.skipped, "damaged record")} will be skipped:`,
      ...backup.issues.map(issue => `  – ${issue}`)
    );
  }

  if (current) {
    lines.push(
      "",
      `It replaces what you have now: ${plural(
        current.transactions.length,
        "transaction"
      )}, ${plural(current.pendingPayments.length, "pending payment")}.`
    );
  }

  return lines.join("\n");
}
