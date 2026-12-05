export type TransactionType = "income" | "expense";

export interface Transaction {
  id: string;
  title: string;
  amount: number;
  category: string;
  type: TransactionType;
  date: string;
  /** Date the event/work was attended (income entries). */
  eventAttendedDate?: string;
  /** Date the money was actually received (income entries). */
  paymentDate?: string;
  notes?: string;
  accountId?: string;
  paymentId?: string;
  receiptId?: string;
  /** Cash Distribution event this expense belongs to. Optional; one event at most. */
  distributionId?: string;
  /** Set only on transactions created from a recurring entry. */
  recurringId?: string;
  /** The due date (YYYY-MM-DD) of the occurrence this transaction was created for. */
  recurringDueDate?: string;
  createdAt: number;
  updatedAt: number;
}

export type RecurrenceFrequency =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "half_yearly"
  | "yearly"
  | "custom";

export type RecurrenceUnit = "days" | "weeks" | "months" | "years";

export type RecurringStatus = "active" | "paused" | "completed";

/** "automatic" creates the transaction when due; "manual" asks the person to confirm. */
export type RecurringMode = "automatic" | "manual";

/**
 * A template for money that repeats. It is NOT a transaction: it is never
 * counted in income, expenses or reports until a real transaction is created
 * from it.
 */
export interface RecurringEntry {
  id: string;
  name: string;
  type: TransactionType;
  /** Rupees inside the app; stored as paise like every other amount. */
  amount: number;
  category: string;
  accountId?: string;
  notes?: string;
  frequency: RecurrenceFrequency;
  /** Only used when frequency is "custom": repeat every `interval` x `intervalUnit`. */
  interval?: number;
  intervalUnit?: RecurrenceUnit;
  /** First occurrence. Its day of the month is the anchor for month-end handling. */
  startDate: string;
  /** Optional last date. No occurrence after it is created. */
  endDate?: string;
  mode: RecurringMode;
  status: RecurringStatus;
  /** The next occurrence not yet created or confirmed. Empty once completed. */
  nextDueDate: string;
  /** Due date of the most recent occurrence created or confirmed. */
  lastGeneratedDate?: string;
  createdAt: number;
  updatedAt: number;
}

export type PaymentStatus =
  | "pending"
  | "partially_paid"
  | "paid"
  | "cancelled";

export interface PaymentReceipt {
  id: string;
  amount: number;
  receivedDate: string;
  method: string;
  notes?: string;
}

export interface PendingPayment {
  id: string;
  customerName: string;
  expectedAmount: number;
  /** Optional. An empty string means no expected date was set. */
  expectedDate: string;
  eventAttendedDate?: string;
  /** Cash Distribution event this customer payment belongs to. Optional; one event at most. */
  distributionId?: string;
  /** Where the event or work took place. */
  location?: string;
  /** Time in, 24-hour "HH:MM". */
  inTime?: string;
  /** Time out, 24-hour "HH:MM". */
  outTime?: string;
  /** Income category the money is filed under. Missing means "Pending payment". */
  category?: string;
  status: PaymentStatus;
  receipts: PaymentReceipt[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  color: string;
  icon: string;
  /** Emoji shown beside the name. Missing means the built-in one, if any. */
  emoji?: string;
  updatedAt?: number;
}

export interface UpiAccount {
  id: string;
  name: string;
  upiId: string;
  isDefault: boolean;
}

export interface Budget {
  id: string;
  category: string;
  amount: number;
  month: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface TeamMember {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

/** A cash distribution event category, managed like a team member. */
export interface EventCategory {
  id: string;
  name: string;
  /** Emoji shown beside the name. Missing means the built-in one, if any. */
  emoji?: string;
  createdAt: number;
  updatedAt: number;
}

export interface DistributionPayment {
  id: string;
  amount: number;
  paidDate: string;
  referenceNote?: string;
  createdAt: number;
}

export interface DistributionMember {
  id: string;
  teamMemberId: string;
  memberName: string;
  allocatedAmount: number;
  payments: DistributionPayment[];
  notes?: string;
}

export interface CashDistribution {
  id: string;
  eventName: string;
  eventAttendedDate: string;
  location?: string;
  /** Optional label such as "Wedding". Can be one of the presets or custom. */
  category?: string;
  inTime?: string;
  outTime?: string;
  members: DistributionMember[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export type DashboardWidgetId = "balance" | "recent" | "pending";

export interface DashboardPreferences {
  order: DashboardWidgetId[];
  visible: Record<DashboardWidgetId, boolean>;
  sizes: Record<DashboardWidgetId, "compact" | "expanded">;
  updatedAt: number;
}

export interface AppData {
  transactions: Transaction[];
  pendingPayments: PendingPayment[];
  categories: Category[];
  accounts: UpiAccount[];
  budgets: Budget[];
  teamMembers?: TeamMember[];
  /** Undefined until first used; then the starter categories are added. */
  eventCategories?: EventCategory[];
  cashDistributions?: CashDistribution[];
  /** Undefined in data saved before recurring entries existed. */
  recurringEntries?: RecurringEntry[];
  deletedTransactionIds?: string[];
  /** Set when a backup is restored. The side with the newer value wins the sync outright, so deleted items cannot come back from another device. */
  restoreEpoch?: number;
  /** Dashboard widget order, visibility and size. Newest updatedAt wins when syncing. */
  dashboardPreferences?: DashboardPreferences;
}
