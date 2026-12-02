import { useEffect, useState } from "react";
import { Clock3, Cloud, ShieldCheck } from "lucide-react";
import AppLockSettings from "./AppLockSettings";
import CrashReportSettings from "./CrashReportSettings";
import { auth } from "../services/supabase";
import { REMINDER_AFTER_DAYS, getLastBackupAt } from "../services/backupReminder";
import { describeLastBackup, type BackupAge } from "../services/settingsInfo";

/** What protects the data, in plain words. Includes the PIN app lock. */
export default function SecuritySettings() {
  const user = auth.currentUser;
  const [backupAge, setBackupAge] = useState<BackupAge | null>(null);

  useEffect(() => {
    let active = true;

    getLastBackupAt()
      .then(lastAt => {
        if (active) {
          setBackupAge(describeLastBackup(lastAt, Date.now(), REMINDER_AFTER_DAYS));
        }
      })
      .catch(() => {
        if (active) setBackupAge(describeLastBackup(null, Date.now()));
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="settings-card" aria-labelledby="settings-security-title">
      <span className="backup-kicker">Security</span>
      <h3 id="settings-security-title">How your data is protected</h3>

      <ul className="settings-rows">
        <li className="settings-row">
          <span className="settings-row-icon">
            <ShieldCheck size={18} strokeWidth={1.5} />
          </span>
          <span className="settings-row-body">
            <strong>Sign-in</strong>
            <span>Google{user?.email ? ` · ${user.email}` : ""}</span>
          </span>
          {user?.emailVerified && <span className="settings-badge good">Verified</span>}
        </li>

        <li className="settings-row">
          <span className="settings-row-icon">
            <Cloud size={18} strokeWidth={1.5} />
          </span>
          <span className="settings-row-body">
            <strong>Where your data lives</strong>
            <span>
              On this phone and in your cloud account. It is private to your sign-in.
            </span>
          </span>
        </li>

        <li className="settings-row">
          <span className="settings-row-icon">
            <Clock3 size={18} strokeWidth={1.5} />
          </span>
          <span className="settings-row-body">
            <strong>Last backup file</strong>
            <span>{backupAge ? backupAge.text : "Checking…"}</span>
          </span>
          {backupAge && backupAge.tone === "warn" && (
            <span className="settings-badge warn">Back up soon</span>
          )}
        </li>

        <AppLockSettings />
        <CrashReportSettings />
      </ul>
    </section>
  );
}
