import { useState } from "react";
import { LogOut, Trash2 } from "lucide-react";
import { auth, logout } from "../services/supabase";
import { confirmAction } from "../services/confirm";
import { deleteAccountPermanently } from "../services/accountDeletion";
import type { AppData } from "../types";

interface Props {
  currentData: AppData;
}

/** Who is signed in, signing out, and deleting the account for good. */
export default function AccountSettings({ currentData }: Props) {
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const accountName =
    auth.currentUser?.displayName || auth.currentUser?.email || "Signed in";
  const accountEmail = auth.currentUser?.email || "";

  async function handleSignOut() {
    const confirmed = await confirmAction(
      "Your data stays saved in the cloud and on this device.",
      { title: "Sign out of MaxLedger?", confirmLabel: "Sign out" }
    );

    if (!confirmed) return;

    setSigningOut(true);
    setError("");

    try {
      await logout();
    } catch (failure) {
      console.error("Sign out failed:", failure);
      setError("Sign out failed. Please try again.");
      setSigningOut(false);
    }
  }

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
    setError("");

    try {
      await deleteAccountPermanently();
      // The signed-in state changes by itself and the sign-in screen appears.
    } catch (failure) {
      console.error("Account deletion failed:", failure);

      const code = (failure as { code?: string })?.code || "";
      const cancelled =
        code.includes("popup-closed") ||
        code.includes("cancelled") ||
        code.includes("canceled");

      setError(
        cancelled
          ? "Account not deleted: sign-in was cancelled. Nothing was changed."
          : "Account could not be deleted. Please check your connection and try again."
      );
      setDeleting(false);
    }
  }

  return (
    <section className="settings-card" aria-labelledby="settings-account-title">
      <span className="backup-kicker">Account</span>
      <h3 id="settings-account-title">Your account</h3>

      {error && (
        <div className="backup-message error" role="alert">
          {error}
        </div>
      )}

      <div className="st-account">
        <span className="st-avatar" aria-hidden="true">
          {(accountName || accountEmail || "?").trim().charAt(0).toUpperCase()}
        </span>
        <div className="backup-account-info">
          <strong>{accountName}</strong>
          {accountEmail && accountEmail !== accountName && <span>{accountEmail}</span>}
        </div>
      </div>

      <button
        type="button"
        className="backup-signout-button"
        onClick={() => void handleSignOut()}
        disabled={signingOut || deleting}
      >
        <LogOut size={18} strokeWidth={1.5} />
        {signingOut ? "Signing out…" : "Sign out"}
      </button>

      <div className="st9-danger">
        <h4 className="st9-danger-title">Danger zone</h4>
        <p>Deleting your account removes your data from the cloud and from this phone. It cannot be undone.</p>
      <button
        type="button"
        className="backup-delete-account-button"
        onClick={() => void handleDeleteAccount()}
        disabled={deleting || signingOut}
      >
        <Trash2 size={18} strokeWidth={1.5} />
        {deleting ? "Deleting account…" : "Delete account"}
      </button>
      </div>
    </section>
  );
}
