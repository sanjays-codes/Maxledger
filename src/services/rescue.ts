import { saveFileToDevice } from "./files";
import { today } from "./format";
import { readRawLocalData } from "./storage";

/**
 * Saves exactly what is stored on this device, without opening or checking
 * it, so the data can be rescued even when the app cannot display it.
 * The file can be loaded again with Backups, Restore from file, which skips
 * any record it cannot read. Returns true when a file was saved.
 */
export async function saveRescueCopy(): Promise<boolean> {
  try {
    const raw = await readRawLocalData();

    if (!raw) return false;

    let content = raw;
    let filename = `MaxLedger-Rescue-${today()}.txt`;
    let mime = "text/plain";

    try {
      const data: unknown = JSON.parse(raw);

      content = JSON.stringify(
        {
          app: "MaxLedger",
          version: 1,
          exportedAt: new Date().toISOString(),
          data
        },
        null,
        2
      );
      filename = `MaxLedger-Rescue-${today()}.json`;
      mime = "application/json";
    } catch {
      // Not readable as JSON: keep it as plain text rather than lose it.
    }

    await saveFileToDevice(filename, { text: content }, mime);

    return true;
  } catch (error) {
    console.error("Rescue copy failed:", error);

    return false;
  }
}
