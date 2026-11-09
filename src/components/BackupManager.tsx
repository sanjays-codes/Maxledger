
import { useEffect, useState } from "react";
import {
  auth,
  createCloudBackup,
  getCloudBackups,
  logout,
  restoreCloudBackup
} from "../services/firebase";
import type { AppData } from "../types";
import {
  Cloud, CloudDownload, RefreshCw, ShieldCheck,
  Clock3, Database, HardDrive, CheckCircle2,
  FileSpreadsheet, LogOut, Trash2
} from "lucide-react";
import { confirmAction } from "../services/confirm";
import Skeleton from "./Skeleton";
import { describeBackup, validateAppData } from "../services/restore";
import { recordBackup } from "../services/backupReminder";
import { deleteAccountPermanently } from "../services/accountDeletion";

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
};

/** Firestore timestamps have toDate(); older records may hold a string or number. */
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

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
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
  onExportExcel
}: Props) {
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  const userId = auth.currentUser?.uid;
  const accountName =
    auth.currentUser?.displayName || auth.currentUser?.email || "Signed in";
  const accountEmail = auth.currentUser?.email || "";
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    const confirmed = await confirmAction(
      "Your data stays saved in the cloud and on this device.",
      { title: "Sign out of MaxLedger?", confirmLabel: "Sign out" }
    );

    if (!confirmed) return;

    setSigningOut(true);

    try {
      await logout();
    } catch (error) {
      console.error("Sign out failed:", error);
      setMessage("Sign out failed. Please try again.");
      setMessageError(true);
      setSigningOut(false);
    }
  }
  const [deleting, setDeleting] = useState(false);

  async function handleDeleteAccount() {
    const first = await confirmAction(
      `This permanently deletes ${accountEmail || accountName} and everything saved for it:\n\n` +
        `- ${currentData.transactions.length.toLocaleString("en-IN")} transactions, pending payments, budgets and cash distribution events\n` +
        "- every cloud backup\n" +
        "- the copy stored on this device\n\n" +
        "It cannot be undone. Download a backup file first if you may want this data again.",
      {
        title: "Delete this account?",
        confirmLabel: "Continue",
        danger: true
      }
    );

    if (!first) return;

    const second = await confirmAction(
      "You will be asked to sign in with Google once more to confirm it is you. After that, the account and its data are gone for good.",
      {
        title: "Delete permanently?",
        confirmLabel: "Delete account",
        danger: true
      }
    );

    if (!second) return;

    setDeleting(true);
    setMessage("");

    try {
      await deleteAccountPermanently();
      // Signing-in state changes by itself and the sign-in screen appears.
    } catch (error) {
      console.error("Account deletion failed:", error);

      const code = (error as { code?: string })?.code || "";
      const cancelled =
        code.includes("popup-closed") ||
        code.includes("cancelled") ||
        code.includes("canceled");

      setMessage(
        cancelled
          ? "Account not deleted: sign-in was cancelled. Nothing was changed."
          : "Account could not be deleted. Please check your connection and try again."
      );
      setMessageError(true);
      setDeleting(false);
    }
  }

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

  return (
    <section className="backup-manager backup-redesign">
      <div className="backup-hero">
        <div className="backup-hero-top">
          <div className="backup-hero-icon"><Cloud size={23} /></div>
          <span className="backup-secure">
            <ShieldCheck size={14} /> CLOUD PROTECTED
          </span>
        </div>

        <span className="backup-kicker">DATA & SECURITY</span>
        <h2>Your data, backed up.</h2>
        <p>
          Keep your ledger safe with automatic snapshots and manual backups whenever you need them.
        </p>

        <button
          className="backup-create-button"
          onClick={() => void handleCreateBackup()}
          disabled={busy || !userId}
        >
          <CloudDownload size={17} />
          {busy ? "Please wait…" : "Create manual backup"}
        </button>

        {onExportExcel && (
          <button
            type="button"
            className="backup-create-button backup-excel-button"
            onClick={onExportExcel}
          >
            <FileSpreadsheet size={17} />
            Export all data to Excel
          </button>
        )}
      </div>

      <div className="backup-stats">
        <div className="backup-stat">
          <Database size={17} />
          <strong>{transactionCount}</strong>
          <span>Transactions</span>
        </div>
        <div className="backup-stat">
          <Clock3 size={17} />
          <strong>{pendingCount}</strong>
          <span>Payment records</span>
        </div>
        <div className="backup-stat">
          <HardDrive size={17} />
          <strong>{backups.length}</strong>
          <span>Cloud backups</span>
        </div>
      </div>

      {message && (
        <div className={`backup-message ${messageError ? "error" : "success"}`}>
          {!messageError && <CheckCircle2 size={16} />}
          {message}
        </div>
      )}

      <div className="backup-list-heading">
        <div>
          <span className="backup-kicker">HISTORY</span>
          <h3>Backup history</h3>
          <p>Your recent cloud restore points.</p>
        </div>
        <button
          className="backup-refresh-button"
          onClick={() => void refreshBackups()}
          disabled={loading || busy}
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {loading ? (
        <Skeleton rows={3} label="Loading backup history" />
      ) : backups.length === 0 ? (
        <div className="backup-empty">
          <div className="backup-empty-icon"><Cloud size={22} /></div>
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
                  {automatic ? <Clock3 size={18} /> : <CloudDownload size={18} />}
                </div>

                <div className="backup-item-info">
                  <div className="backup-item-title">
                    <strong>{automatic ? "Automatic backup" : "Manual backup"}</strong>
                    <span className={`backup-kind ${automatic ? "auto" : "manual"}`}>
                      {automatic ? "AUTO" : "MANUAL"}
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
                  <RefreshCw size={14} /> Restore
                </button>
              </article>
            );
          })}
        </div>
      )}

      <p className="backup-footnote">
        <ShieldCheck size={14} />
        Restoring creates a safety backup of your current data first.
      </p>

      <div className="backup-account">
        <span className="backup-kicker">ACCOUNT</span>

        <div className="backup-account-info">
          <strong>{accountName}</strong>
          {accountEmail && accountEmail !== accountName && (
            <span>{accountEmail}</span>
          )}
        </div>

        <button
          type="button"
          className="backup-signout-button"
          onClick={() => void handleSignOut()}
          disabled={signingOut || busy}
        >
          <LogOut size={16} />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>

        <button
          type="button"
          className="backup-delete-account-button"
          onClick={() => void handleDeleteAccount()}
          disabled={deleting || signingOut || busy}
        >
          <Trash2 size={16} />
          {deleting ? "Deleting account…" : "Delete account"}
        </button>
      </div>
    </section>
  );
}
