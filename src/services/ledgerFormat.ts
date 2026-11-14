/**
 * Stored money format (version 2).
 *
 * Inside the app every amount is rupees (125.5), and money.ts does the
 * arithmetic exactly. When a ledger is SAVED (on the phone, in the cloud, in a
 * backup file) every amount is turned into whole paise (12550) and the ledger
 * is marked `dataVersion: 2`. When it is READ, the amounts are turned back.
 *
 * Whole numbers cannot drift, so nothing stored or synced can pick up a
 * fraction of a paisa. Data saved before this change has no `dataVersion` and
 * is read as rupees, so nothing old is ever converted twice.
 *
 * Version 2 data is only ever written to NEW places (a new local key, a new
 * cloud document, new backup collection and a new backup-file field), so an
 * older app version never reads paise as rupees.
 */
import { fromPaise, toPaise } from "./money";

export const LEDGER_FORMAT_VERSION = 2;

export class LedgerFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerFormatError";
  }
}

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Converts one amount. Anything that is not a number is left for validation to report. */
const convert = (value: unknown, change: (n: number) => number): unknown =>
  typeof value === "number" ? change(value) : value;

function mapList<T>(value: unknown, change: (item: T) => T): unknown {
  return Array.isArray(value) ? value.map(item => (isObj(item) ? change(item as T) : item)) : value;
}

/** Applies `change` to every money field of a ledger. Returns a copy. */
function mapMoney(data: Obj, change: (n: number) => number): Obj {
  const money = (item: Obj, key: string): Obj =>
    key in item ? { ...item, [key]: convert(item[key], change) } : item;

  return {
    ...data,
    transactions: mapList<Obj>(data.transactions, item => money(item, "amount")),
    budgets: mapList<Obj>(data.budgets, item => money(item, "amount")),
    recurringEntries: mapList<Obj>(data.recurringEntries, item => money(item, "amount")),
    pendingPayments: mapList<Obj>(data.pendingPayments, item => {
      const next = money(item, "expectedAmount");

      return {
        ...next,
        receipts: mapList<Obj>(next.receipts, receipt => money(receipt, "amount"))
      };
    }),
    cashDistributions: mapList<Obj>(data.cashDistributions, event => ({
      ...event,
      members: mapList<Obj>(event.members, member => ({
        ...money(member, "allocatedAmount"),
        payments: mapList<Obj>(member.payments, payment => money(payment, "amount"))
      }))
    }))
  };
}

/** Rupees to the stored (paise) form. The input is not changed. */
export function encodeLedger<T>(data: T): T {
  if (!isObj(data)) return data;

  const encoded = mapMoney(data, toPaise);

  // Keep absent lists absent, so an empty ledger stays small.
  for (const key of ["budgets", "pendingPayments", "cashDistributions", "transactions", "recurringEntries"]) {
    if (!(key in data)) delete encoded[key];
  }

  return { ...encoded, dataVersion: LEDGER_FORMAT_VERSION } as T;
}

/**
 * The stored form back to rupees. Data without a version is old rupee data and
 * is returned as it is. Data from a newer format is refused, never guessed at.
 */
export function decodeLedger(stored: unknown): unknown {
  if (!isObj(stored)) return stored;

  const version = stored.dataVersion;

  if (version === undefined || version === 1) return stored;

  if (version !== LEDGER_FORMAT_VERSION) {
    throw new LedgerFormatError(
      "This data was saved by a newer version of MaxLedger. Update the app to read it."
    );
  }

  const { dataVersion: _version, ...rest } = stored;
  void _version;

  const decoded = mapMoney(rest, fromPaise);

  for (const key of ["budgets", "pendingPayments", "cashDistributions", "transactions", "recurringEntries"]) {
    if (!(key in rest)) delete decoded[key];
  }

  return decoded;
}
