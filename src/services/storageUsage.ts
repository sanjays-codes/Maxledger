import { encodeLedger } from "./ledgerFormat";
import { packLedger, storedBytes } from "./cloudCodec";

/** Cloud sync stops when the saved ledger passes this many bytes. */
export const CLOUD_LIMIT_BYTES = 1_000_000;

/** The app already warns once the ledger reaches this size. */
export const WARN_BYTES = 800_000;

const WATCH_BYTES = 600_000;

export type UsageLevel = "ok" | "watch" | "full";

export function usageLevel(bytes: number): UsageLevel {
  if (bytes >= WARN_BYTES) return "full";
  if (bytes >= WATCH_BYTES) return "watch";

  return "ok";
}

/** Share of the cloud limit used, from 0 to 100. */
export function usagePercent(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;

  return Math.min(100, Math.round((bytes / CLOUD_LIMIT_BYTES) * 100));
}

/** Kilobytes (1 KB = 1,000 bytes, matching the limit above), never below 1. */
export function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1000)).toLocaleString("en-US")} KB`;
}

/**
 * How large this ledger will be in the cloud, after the same conversion and
 * compression that saving uses. It only measures: nothing is saved or changed.
 */
export async function measureLedgerBytes(data: unknown): Promise<number> {
  // A JSON round trip drops undefined values, as saving does.
  const clean: unknown = JSON.parse(JSON.stringify(data) ?? "null");
  const stored = await packLedger(encodeLedger(clean));

  return storedBytes(stored);
}
