import { useEffect, useState } from "react";
import {
  auth,
  createCloudBackup,
  getCloudBackups,
  restoreCloudBackup
} from "../services/supabase";
import type { AppData } from "../types";
import {
  Cloud, CloudDownload, RefreshCw, ShieldCheck,
  Clock3, Database, HardDrive, CheckCircle2,
  FileSpreadsheet, Download, Upload
} from "lucide-react";
import { confirmAction } from "../services/confirm";
import Skeleton from "./Skeleton";
import { describeBackup, validateAppData } from "../services/restore";
import { recordBackup } from "../services/backupReminder";
import { formatDateTime12 } from "../services/format";

type BackupItem = {
  id: string;
  data: unknown;
  createdAt: unknown;
  kind: "automatic" | "manual";
};

type Props = {
  currentData: AppData;
  onRestore: (data: AppData) => void;
  onExportExcel?: () => void;
  /** Download a backup file to this device. */
  onBackupFile?: () => void;
  /** Pick a backup file from this device and restore it. */
  onRestoreFile?: () => void;
};

/** Cloud dates arrive as ISO text; older records may hold a number or a Date. */
function toDateValue(value: unknown): Date | null {
  if (!value) return null;

  if (typeof value === "object" && "toDate" in value) {
    const convert = (value as { toDate?: unknown }).toDate;
    return typeof convert === "function"
      ? (convert.call(value) as Date)
      : null;
  }

  if (typeof value === "string" || typeof value === "number") {
    return new Date(value);
  }

  return value instanceof Date ? value : null;
}

function formatBackupDate(value: unknown) {
  const date = toDateValue(value);

  if (!date || Number.isNaN(date.getTime())) return "Date unavailable";

  return formatDateTime12(date);
}

function isAppData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;

  const record = value as Record<string, unknown>;

  return (
    Array.isArray(record.transactions) &&
    Array.isArray(record.pendingPayments) &&
    Array.isArray(record.categories) &&
    Array.isArray(record.accounts) &&
    Array.isArray(record.budgets)
  );
}

export default function BackupManager({
  currentData,
  onRestore,
  onExportExcel,
  onBackupFile,
  onRestoreFile
}: Props) {
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  const userId = auth.currentUser?.uid;
  const transactionCount = currentData.transactions.length;
  const pendingCount = currentData.pendingPayments.length;

  async function refreshBackups() {
    if (!userId) {
      setBackups([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const items = await getCloudBackups(userId);
      setBackups(items as BackupItem[]);

      // A manual backup made on another device (or before a reinstall) still
      // counts for the 30-day backup reminder.
      const newestManual = (items as BackupItem[]).find(
        item => item.kind === "manual"
      );

      if (newestManual) {
        const date = toDateValue(newestManual.createdAt);

        if (date && !Number.isNaN(date.getTime())) {
          void recordBackup(date.getTime());
        }
      }
      setMessage("");
    } catch (error) {
      console.error(error);
      setMessage("Could not load cloud backups. Check your connection and try again.");
      setMessageError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshBackups();
    // Reload only when the signed-in user changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function handleCreateBackup() {
    if (!userId) {
      setMessage("Please sign in first.");
      setMessageError(true);
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      await createCloudBackup(userId, currentData);
      void recordBackup();
      setMessage("Your manual backup is safely stored in the cloud.");
      setMessageError(false);
      await refreshBackups();
    } catch (error) {
      console.error(error);
      setMessage("Backup failed. Please try again.");
      setMessageError(true);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(backup: BackupItem) {
    if (!userId) {
      setMessage("Please sign in first.");
      setMessageError(true);
      return;
    }

    // Check the snapshot and show what is inside before replacing anything.
    let preview: string;

    try {
      const validated = validateAppData(backup.data);
      const savedAt = toDateValue(backup.createdAt);

      preview = describeBackup(
        savedAt instanceof Date && !Number.isNaN(savedAt.getTime())
          ? { ...validated, exportedAt: savedAt.toISOString() }
          : validated,
        currentData
      );
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error
          ? `This backup can't be restored. ${error.message}`
          : "This backup can't be restored."
      );
      setMessageError(true);
      return;
    }

    const confirmed = await confirmAction(
      `${preview}\n\nYour current data is saved as a safety backup first.`,
      { title: "Restore this backup?", confirmLabel: "Restore", danger: true }
    );

    if (!confirmed) return;

    setBusy(true);
    setMessage("");

    try {
      const restored = await restoreCloudBackup(userId, backup.id);

      if (!isAppData(restored)) {
        throw new Error("Invalid backup format.");
      }

      onRestore(restored);
      setMessage("Backup restored successfully.");
      setMessageError(false);
      await refreshBackups();
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error && error.message
          ? `Restore failed. ${error.message}`
          : "Restore failed. Please try again."
      );
      setMessageError(true);
    } finally {
      setBusy(false);
    }
  }

  // Newest restore point, for the status line. Display only.
  const newestBackup = backups.reduce<Date | null>((best, item) => {
    const date = toDateValue(item.createdAt);
    if (!date || Number.isNaN(date.getTime())) return best;
    return !best || date > best ? date : best;
  }, null);

  return (
    <section className="backup-manager backup-redesign">
      <div className="backup-hero">
        <div className="backup-hero-top">
          <div className="backup-hero-icon"><Cloud size={18} strokeWidth={1.5} /></div>
          <span className="backup-secure">
            <ShieldCheck size={18} strokeWidth={1.5} /> Cloud protected
          </span>
        </div>

        <span className="backup-kicker">Data & security</span>
        <h2>Your data, backed up.</h2>
        <p className="bk9-status">
          {loading ? "Checking your cloud backups…" : newestBackup ? `Last cloud backup: ${formatDateTime12(newestBackup)}` : "No cloud backup yet"}
        </p>
        <p>
          Keep your ledger safe with automatic snapshots and manual backups whenever you need them.
        </p>

        <button
          className="backup-create-button"
          onClick={() => void handleCreateBackup()}
          disabled={busy || !userId}
        >
          <CloudDownload size={18} strokeWidth={1.5} />
          {busy ? "Please wait…" : "Create manual backup"}
        </button>

        {(onExportExcel || onBackupFile || onRestoreFile) && (
          <details className="bk9-more">
            <summary>More ways to back up</summary>

        {onExportExcel && (
          <button
            type="button"
            className="backup-create-button backup-excel-button"
            onClick={onExportExcel}
          >
            <FileSpreadsheet size={18} strokeWidth={1.5} />
            Export all data to Excel
          </button>
        )}

        {(onBackupFile || onRestoreFile) && (
          <div className="backup-file-actions">
            {onBackupFile && (
              <button
                type="button"
                className="backup-create-button backup-excel-button"
                onClick={onBackupFile}
              >
                <Download size={18} strokeWidth={1.5} />
                Backup data
              </button>
            )}
            {onRestoreFile && (
              <button
                type="button"
                className="backup-create-button backup-excel-button"
                onClick={onRestoreFile}
              >
                <Upload size={18} strokeWidth={1.5} />
                Restore backup
              </button>
            )}
          </div>
        )}
          </details>
        )}
      </div>

      <div className="backup-stats">
        <div className="backup-stat">
          <Database size={18} strokeWidth={1.5} />
          <strong>{transactionCount}</strong>
          <span>Transactions</span>
        </div>
        <div className="backup-stat">
          <Clock3 size={18} strokeWidth={1.5} />
          <strong>{pendingCount}</strong>
          <span>Payment records</span>
        </div>
        <div className="backup-stat">
          <HardDrive size={18} strokeWidth={1.5} />
          <strong>{backups.length}</strong>
          <span>Cloud backups</span>
        </div>
      </div>

      {message && (
        <div className={`backup-message ${messageError ? "error" : "success"}`}>
          {!messageError && <CheckCircle2 size={18} strokeWidth={1.5} />}
          {message}
        </div>
      )}

      <div className="backup-list-heading">
        <div>
          <span className="backup-kicker">History</span>
          <h3>Backup history</h3>
          <p>Your recent cloud restore points.</p>
        </div>
        <button
          className="backup-refresh-button"
          onClick={() => void refreshBackups()}
          disabled={loading || busy}
        >
          <RefreshCw size={18} strokeWidth={1.5} /> Refresh
        </button>
      </div>

      {loading ? (
        <Skeleton rows={3} label="Loading backup history" />
      ) : backups.length === 0 ? (
        <div className="backup-empty">
          <div className="backup-empty-icon"><Cloud size={18} strokeWidth={1.5} /></div>
          <strong>No backups yet</strong>
          <p>Your cloud restore points will appear here after the first backup.</p>
        </div>
      ) : (
        <div className="backup-list">
          {backups.map(backup => {
            const data = backup.data as Partial<AppData> | undefined;
            const automatic = backup.kind === "automatic";

            return (
              <article className="backup-item" key={backup.id}>
                <div className={`backup-item-icon ${automatic ? "automatic" : "manual"}`}>
                  {automatic ? <Clock3 size={18} strokeWidth={1.5} /> : <CloudDownload size={18} strokeWidth={1.5} />}
                </div>

                <div className="backup-item-info">
                  <div className="backup-item-title">
                    <strong>{automatic ? "Automatic backup" : "Manual backup"}</strong>
                    <span className={`backup-kind ${automatic ? "auto" : "manual"}`}>
                      {automatic ? "Auto" : "Manual"}
                    </span>
                  </div>

                  <p>{formatBackupDate(backup.createdAt)}</p>

                  <span className="backup-item-meta">
                    {data?.transactions?.length ?? 0} transactions
                    <i />
                    {data?.pendingPayments?.length ?? 0} payments
                  </span>
                </div>

                <button
                  className="backup-restore-button"
                  onClick={() => void handleRestore(backup)}
                  disabled={busy || !userId}
                >
                  <RefreshCw size={18} strokeWidth={1.5} /> Restore
                </button>
              </article>
            );
          })}
        </div>
      )}

      <p className="backup-footnote">
        <ShieldCheck size={18} strokeWidth={1.5} />
        Restoring creates a safety backup of your current data first.
      </p>
    </section>
  );
}
