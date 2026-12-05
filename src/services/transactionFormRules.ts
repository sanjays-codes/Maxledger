/**
 * Field rules for the add / edit transaction form.
 *
 * These are the same checks `saveTransaction` always made, with the same
 * messages. They live here so the form can show an error under a field when
 * the person leaves it (blur), and so Save runs exactly the same rules.
 * Nothing here changes how money is stored or calculated.
 */

export type TransactionFieldName =
  | "amount"
  | "title"
  | "category"
  | "date"
  | "eventAttendedDate";

export type TransactionFieldErrors = Partial<Record<TransactionFieldName, string>>;

export const MAX_TRANSACTION_AMOUNT = 999_999_999_999;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Empty string means the value is fine. */
export function validateTitle(value: string): string {
  return value.trim() ? "" : "Enter a name for this transaction.";
}

/** Rounds to paise first, exactly as Save does, then checks the result. */
export function validateAmount(value: string): string {
  const amount = Math.round(Number(value) * 100) / 100;

  if (!Number.isFinite(amount) || amount <= 0) {
    return "Enter an amount greater than ₹0.";
  }

  if (amount > MAX_TRANSACTION_AMOUNT) {
    return "That amount is too large. Check the digits and try again.";
  }

  return "";
}

export function validateCategory(categoryIsValid: boolean): string {
  return categoryIsValid ? "" : "Choose a category for this transaction.";
}

export function validateDate(value: string): string {
  return isValidDateString(value) ? "" : "Enter a valid date.";
}

/** The optional field: empty is fine, a filled value must be a real date. */
export function validateOptionalDate(value: string): string {
  return !value || isValidDateString(value)
    ? ""
    : "The event attended date is not valid.";
}

/** Keeps only the fields that have a message. */
export function onlyErrors(errors: TransactionFieldErrors): TransactionFieldErrors {
  const result: TransactionFieldErrors = {};

  for (const key of Object.keys(errors) as TransactionFieldName[]) {
    if (errors[key]) result[key] = errors[key];
  }

  return result;
}

/** Visual order of the fields, used to focus the first one with an error. */
export const TRANSACTION_FIELD_ORDER: TransactionFieldName[] = [
  "amount",
  "title",
  "category",
  "date",
  "eventAttendedDate"
];
