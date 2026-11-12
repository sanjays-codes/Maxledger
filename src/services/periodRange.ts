import { formatDate } from "./format";

export type PeriodMode = "daily" | "monthly" | "yearly" | "custom";

export interface PeriodValues {
  /** YYYY-MM-DD, used for "daily". */
  day: string;
  /** YYYY-MM, used for "monthly". */
  month: string;
  /** YYYY, used for "yearly". */
  year: string;
  /** YYYY-MM-DD, used for "custom". */
  from: string;
  /** YYYY-MM-DD, used for "custom". */
  to: string;
}

export interface PeriodRange {
  from: string;
  to: string;
  label: string;
  invalid: boolean;
}

/**
 * Turns a Day / Month / Year / Custom range choice into a from-to date range
 * (YYYY-MM-DD strings, compared as text) and a label for the report heading.
 */
export function computePeriodRange(
  mode: PeriodMode,
  values: PeriodValues
): PeriodRange {
  if (mode === "daily") {
    return {
      from: values.day,
      to: values.day,
      label: values.day ? formatDate(values.day) : "",
      invalid: !values.day
    };
  }

  if (mode === "monthly") {
    const [year, month] = values.month.split("-").map(Number);

    return {
      from: `${values.month}-01`,
      to: `${values.month}-31`,
      label:
        year && month
          ? new Date(year, month - 1, 1).toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric"
            })
          : "",
      invalid: !year || !month
    };
  }

  if (mode === "yearly") {
    return {
      from: `${values.year}-01-01`,
      to: `${values.year}-12-31`,
      label: values.year,
      invalid: !values.year
    };
  }

  return {
    from: values.from,
    to: values.to,
    label:
      values.from && values.to
        ? `${formatDate(values.from)} to ${formatDate(values.to)}`
        : "",
    invalid: !values.from || !values.to || values.from > values.to
  };
}

/** Events attended inside the range. An invalid range matches nothing. */
export function eventsInRange<T extends { eventAttendedDate?: string }>(
  events: T[],
  range: PeriodRange
): T[] {
  if (range.invalid) return [];

  return events.filter(
    event =>
      Boolean(event.eventAttendedDate) &&
      (event.eventAttendedDate as string) >= range.from &&
      (event.eventAttendedDate as string) <= range.to
  );
}
