const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape text before putting it inside generated HTML. */
export const escapeHtml = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

/** Rupee amount, up to two decimals (₹1,250 or ₹1,250.5). */
export const money = (value: number): string =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;

/** Rupee amount, always two decimals (₹1,250.00). Used by ledger reports. */
export const moneyFixed = (value: number): string =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** "2026-11-08" -> "8 Nov 2026". Empty input gives an em dash. */
export const formatDate = (value?: string): string => {
  if (!value) return "—";

  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

/** "14:30" -> "2:30 PM". */
export const formatTime12 = (value?: string): string => {
  if (!value) return "";
  const [hourText, minute] = value.split(":");
  const hour = Number(hourText);
  if (!Number.isFinite(hour) || minute === undefined) return value;
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
};

/**
 * "9 Nov 2026, 11:47 AM". Always 12-hour with AM/PM, whatever the phone's
 * language or 24-hour setting, so every export prints times the same way.
 */
export const formatDateTime12 = (value: Date = new Date()): string => {
  const date = value.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const hours = value.getHours();
  const minutes = String(value.getMinutes()).padStart(2, "0");

  return `${date}, ${hours % 12 || 12}:${minutes} ${hours >= 12 ? "PM" : "AM"}`;
};

/** Today's date in the device's local time, as YYYY-MM-DD. */
export const today = (): string => {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};
