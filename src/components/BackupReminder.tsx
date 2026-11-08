import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import {
  REMINDER_AFTER_DAYS,
  SNOOZE_DAYS,
  getReminderStatus,
  snoozeBackupReminder,
  type ReminderStatus
} from "../services/backupReminder";
import type { AppData } from "../types";
import "../styles/backup-reminder.css";

interface Props {
  data: AppData;
  /** Saves a backup file. Resolves true when it was saved. */
  onBackup: () => Promise<boolean>;
}

/**
 * Home-screen banner shown when there has been no manual backup for
 * REMINDER_AFTER_DAYS days. "Later" hides it for SNOOZE_DAYS days.
 */
export default function BackupReminder({ data, onBackup }: Props) {
  const [status, setStatus] = useState<ReminderStatus | null>(null);
  const [busy, setBusy] = useState(false);

  // Checked once per visit to the home screen, not on every edit.
  useEffect(() => {
    let active = true;

    getReminderStatus(data)
      .then(result => {
        if (active) setStatus(result);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!status?.due) return null;

  async function backUpNow() {
    setBusy(true);

    try {
      if (await onBackup()) setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  async function later() {
    setStatus(null);
    await snoozeBackupReminder();
  }

  const message =
    status.daysSinceBackup === null
      ? `You haven't made a backup yet, and your ledger is more than ${REMINDER_AFTER_DAYS} days old.`
      : `Your last backup was ${status.daysSinceBackup} days ago.`;

  return (
    <section className="backup-reminder" role="status">
      <ShieldAlert aria-hidden="true" />

      <div className="backup-reminder-text">
        <strong>Time for a backup</strong>
        <span>{message}</span>
      </div>

      <div className="backup-reminder-actions">
        <button
          type="button"
          className="backup-reminder-primary"
          onClick={() => void backUpNow()}
          disabled={busy}
        >
          {busy ? "Saving…" : "Back up now"}
        </button>

        <button
          type="button"
          className="backup-reminder-later"
          onClick={() => void later()}
          disabled={busy}
          title={`Remind me again in ${SNOOZE_DAYS} days`}
        >
          Later
        </button>
      </div>
    </section>
  );
}
