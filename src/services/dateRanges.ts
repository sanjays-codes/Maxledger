export interface DateRange {
  from: string;
  to: string;
}

export type RangePreset =
  | "all"
  | "this-month"
  | "last-month"
  | "last-30"
  | "this-year";

export const RANGE_PRESETS: { id: RangePreset; label: string }[] = [
  { id: "all", label: "All time" },
  { id: "this-month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "last-30", label: "Last 30 days" },
  { id: "this-year", label: "This year" }
];

const pad = (value: number) => String(value).padStart(2, "0");

/** YYYY-MM-DD in the device's local time zone (never UTC). */
export function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** YYYY-MM for the month `offset` months away from `now` (0 = this month). */
export function monthKey(offset = 0, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function monthRange(offset = 0, now = new Date()): DateRange {
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return { from: toIsoDate(first), to: toIsoDate(last) };
}

export function rangeForPreset(
  preset: RangePreset,
  now = new Date()
): DateRange {
  switch (preset) {
    case "this-month":
      return monthRange(0, now);
    case "last-month":
      return monthRange(-1, now);
    case "last-30": {
      const start = new Date(now);
      start.setDate(start.getDate() - 29);
      return { from: toIsoDate(start), to: toIsoDate(now) };
    }
    case "this-year":
      return {
        from: `${now.getFullYear()}-01-01`,
        to: `${now.getFullYear()}-12-31`
      };
    default:
      return { from: "", to: "" };
  }
}

/** Which preset the current from/to pair matches, or "custom". */
export function presetForRange(
  from: string,
  to: string,
  now = new Date()
): RangePreset | "custom" {
  for (const preset of RANGE_PRESETS) {
    const range = rangeForPreset(preset.id, now);
    if (range.from === from && range.to === to) return preset.id;
  }
  return "custom";
}
