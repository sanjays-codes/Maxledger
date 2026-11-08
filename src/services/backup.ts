import type { AppData } from "../types";
import { saveFileToDevice } from "./files";
import { recordBackup } from "./backupReminder";
import { showToast } from "./toast";

/** Returns true when the backup file was saved. */
export async function exportBackup(data: AppData): Promise<boolean> {
  try {
    const backup = {
      app: "MaxLedger",
      version: 1,
      exportedAt: new Date().toISOString(),
      data
    };

    const filename = `MaxLedger-Backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;

    // Saves straight to Downloads with Open / Share buttons (same as CSV/Excel).
    await saveFileToDevice(
      filename,
      { text: JSON.stringify(backup, null, 2) },
      "application/json"
    );

    // Only reached when the file was really saved, so the 30-day reminder
    // restarts from here.
    await recordBackup();

    return true;
  } catch (error) {
    console.error("Backup export failed:", error);
    showToast("Unable to create backup. Please try again.");

    return false;
  }
}
