import { useState } from "react";
import AccountSettings from "./AccountSettings";
import BackupManager from "./BackupManager";
import FilterChips, { type FilterChip } from "./FilterChips";
import SecuritySettings from "./SecuritySettings";
import PaymentReminderSettings from "./PaymentReminderSettings";
import { paymentRemindersAvailable } from "../services/paymentReminders";
import type { AppData } from "../types";
import "../styles/settings.css";

type Section = "backup" | "reminders" | "security" | "account";

const SECTIONS: FilterChip<Section>[] = [
  { id: "backup", label: "Backup" },
  { id: "reminders", label: "Reminders" },
  { id: "security", label: "Security" },
  { id: "account", label: "Account" }
];

interface Props {
  data: AppData;
  onRestore: (data: AppData) => void;
  onExportExcel?: () => void;
  onBackupFile?: () => void;
  onRestoreFile?: () => void;
}

/** One place for backup, security and account. */
export default function SettingsScreen({
  data,
  onRestore,
  onExportExcel,
  onBackupFile,
  onRestoreFile
}: Props) {
  const [section, setSection] = useState<Section>("backup");

  // Reminders can only be scheduled in the installed app.
  const sections = SECTIONS.filter(item => item.id !== "reminders" || paymentRemindersAvailable());

  return (
    <div className="settings-screen">
      <FilterChips
        chips={sections}
        value={section}
        onChange={setSection}
        label="Settings sections"
      />

      {section === "backup" && (
        <BackupManager
          currentData={data}
          onRestore={onRestore}
          onExportExcel={onExportExcel}
          onBackupFile={onBackupFile}
          onRestoreFile={onRestoreFile}
        />
      )}
      {section === "reminders" && <PaymentReminderSettings payments={data.pendingPayments} />}
      {section === "security" && <SecuritySettings />}
      {section === "account" && <AccountSettings currentData={data} />}
    </div>
  );
}
