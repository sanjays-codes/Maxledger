import { useState } from "react";
import AccountSettings from "./AccountSettings";
import BackupManager from "./BackupManager";
import FilterChips, { type FilterChip } from "./FilterChips";
import SecuritySettings from "./SecuritySettings";
import type { AppData } from "../types";
import "../styles/settings.css";

type Section = "backup" | "security" | "account";

const SECTIONS: FilterChip<Section>[] = [
  { id: "backup", label: "Backup" },
  { id: "security", label: "Security" },
  { id: "account", label: "Account" }
];

interface Props {
  data: AppData;
  onRestore: (data: AppData) => void;
  onExportExcel?: () => void;
}

/** One place for backup, security and account. */
export default function SettingsScreen({ data, onRestore, onExportExcel }: Props) {
  const [section, setSection] = useState<Section>("backup");

  return (
    <div className="settings-screen">
      <FilterChips
        chips={SECTIONS}
        value={section}
        onChange={setSection}
        label="Settings sections"
      />

      {section === "backup" && (
        <BackupManager
          currentData={data}
          onRestore={onRestore}
          onExportExcel={onExportExcel}
        />
      )}
      {section === "security" && <SecuritySettings />}
      {section === "account" && <AccountSettings currentData={data} />}
    </div>
  );
}
