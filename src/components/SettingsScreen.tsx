import { useState, type ReactNode } from "react";
import { Bell, ChevronRight, Cloud, HelpCircle, ShieldCheck, User } from "lucide-react";
import AccountSettings from "./AccountSettings";
import ReportProblem from "./ReportProblem";
import BackupManager from "./BackupManager";
import SecuritySettings from "./SecuritySettings";
import StorageUsage from "./StorageUsage";
import PaymentReminderSettings from "./PaymentReminderSettings";
import RecurringReminderSettings from "./RecurringReminderSettings";
import PlannerReminderSettings from "./PlannerReminderSettings";
import { useMotion } from "../services/motionPref";
import { paymentRemindersAvailable } from "../services/paymentReminders";
import type { AppData } from "../types";

type Section = "backup" | "reminders" | "security" | "account";

const SECTIONS: { id: Section; label: string; icon: ReactNode }[] = [
  { id: "backup", label: "Backup", icon: <Cloud size={20} /> },
  { id: "reminders", label: "Reminders", icon: <Bell size={20} /> },
  { id: "security", label: "Security", icon: <ShieldCheck size={20} /> },
  { id: "account", label: "Account", icon: <User size={20} /> }
];

interface Props {
  data: AppData;
  onRestore: (data: AppData) => void;
  onExportExcel?: () => void;
  onBackupFile?: () => void;
  onRestoreFile?: () => void;
  onOpenHelp?: () => void;
}

/** One place for backup, security and account. */
export default function SettingsScreen({
  data,
  onRestore,
  onExportExcel,
  onBackupFile,
  onRestoreFile,
  onOpenHelp
}: Props) {
  const [section, setSection] = useState<Section>("backup");
  const motion = useMotion();

  // Reminders can only be scheduled in the installed app.
  const sections = SECTIONS.filter(item => item.id !== "reminders" || paymentRemindersAvailable());

  return (
    <div className="settings-screen st9">
      <div className="st9-general" role="group" aria-label="General">
      {onOpenHelp && (
        <button type="button" className="help-settings-card" onClick={onOpenHelp}>
          <HelpCircle size={20} />
          <span>
            <strong>Help &amp; Tutorials</strong>
            <small>Step-by-step guides for every part of MaxLedger</small>
          </span>
          <ChevronRight size={18} />
        </button>
      )}

      <ReportProblem />

      <div className="st-motion" role="group" aria-label="Motion">
        <div className="st-motion-text">
          <strong>Motion</strong>
          <small>
            {motion.source === "system"
              ? "Reduced (following your phone's setting)"
              : "Animations and transitions"}
          </small>
        </div>
        <div className="st-motion-choice">
          {(["full", "reduced"] as const).map(mode => (
            <button
              type="button"
              key={mode}
              className={motion.mode === mode ? "active" : ""}
              aria-pressed={motion.mode === mode}
              onClick={() => motion.setChoice(mode)}
            >
              {mode === "full" ? "Full" : "Reduced"}
            </button>
          ))}
        </div>
      </div>
      </div>

      <div
        className="st-tabs"
        role="group"
        aria-label="Settings sections"
        style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}
      >
        {sections.map(item => (
          <button
            type="button"
            key={item.id}
            className={section === item.id ? "active" : ""}
            aria-pressed={section === item.id}
            onClick={() => setSection(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {section === "backup" && <StorageUsage data={data} />}
      {section === "backup" && (
        <BackupManager
          currentData={data}
          onRestore={onRestore}
          onExportExcel={onExportExcel}
          onBackupFile={onBackupFile}
          onRestoreFile={onRestoreFile}
        />
      )}
      {section === "reminders" && (
        <>
          <PaymentReminderSettings
            payments={data.pendingPayments}
            recurring={data.recurringEntries ?? []}
          />
          <RecurringReminderSettings
            recurring={data.recurringEntries ?? []}
            payments={data.pendingPayments}
          />
          <PlannerReminderSettings
            payments={data.pendingPayments}
            recurring={data.recurringEntries ?? []}
          />
        </>
      )}
      {section === "security" && <SecuritySettings />}
      {section === "account" && <AccountSettings currentData={data} />}
    </div>
  );
}
