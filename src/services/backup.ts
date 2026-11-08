import type { AppData } from "../types";
import { saveFileToDevice } from "./files";
import { showToast } from "./toast";

export async function exportBackup(data: AppData): Promise<void> {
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
  } catch (error) {
    console.error("Backup export failed:", error);
    showToast("Unable to create backup. Please try again.");
  }
}
