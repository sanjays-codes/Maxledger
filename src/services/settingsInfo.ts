/** Plain-language summaries shown on the Settings screen. */

export type BackupAgeTone = "good" | "warn" | "none";

export interface BackupAge {
  text: string;
  tone: BackupAgeTone;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Describes how long ago the last backup file was saved.
 * `warnAfterDays` is the age at which it should be flagged as too old.
 */
export function describeLastBackup(
  lastAt: number | null,
  now: number,
  warnAfterDays = 30
): BackupAge {
  if (lastAt === null || !Number.isFinite(lastAt)) {
    return { text: "No backup file saved yet", tone: "none" };
  }

  const days = Math.max(0, Math.floor((now - lastAt) / DAY_MS));

  let text = `Saved ${days} days ago`;

  if (days === 0) text = "Saved today";
  else if (days === 1) text = "Saved yesterday";

  return { text, tone: days >= warnAfterDays ? "warn" : "good" };
}
