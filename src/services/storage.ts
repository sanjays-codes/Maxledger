
import { Preferences } from "@capacitor/preferences";
import type { AppData } from "../types";
import { showToast } from "./toast";
import { decodeLedger, encodeLedger } from "./ledgerFormat";
import {
  DEFAULT_CATEGORIES,
  isValidData,
  mergeData,
  mergeWithCloud,
  migrateData
} from "./dataMerge";

import {
  auth,
  getCloudData,
  saveCloudData,
  saveCloudDataMerged,
  createAutomaticCloudBackup,
  migrateLegacyBackups
} from "./firebase";

const CLOUD_SIZE_WARNING_BYTES = 800_000;
const AUTO_BACKUP_MIN_INTERVAL_MS = 15 * 60 * 1000;

let saveQueue: Promise<unknown> = Promise.resolve();
let saveSequence = 0;
let lastAutoBackupAt = 0;

const EMPTY_DATA: AppData = {
  transactions: [],
  pendingPayments: [],
  categories: DEFAULT_CATEGORIES,
  accounts: [],
  budgets: [],
  teamMembers: [],
  cashDistributions: [],
  deletedTransactionIds: []
};

/**
 * Amounts are stored as whole paise under the v2 key. The v1 key holds the old
 * rupee copy. It is read once to move the data across and is never changed, so
 * an older app version on this phone keeps reading its own copy.
 */
function getStorageKey(): string {
  const user = auth.currentUser;
  return user
    ? `maxledger_data_v2_${user.uid}`
    : "maxledger_data_v2_guest";
}

function getLegacyStorageKey(): string {
  const user = auth.currentUser;
  return user
    ? `maxledger_data_v1_${user.uid}`
    : "maxledger_data_v1_guest";
}

async function readFromKey(key: string): Promise<AppData | null> {
  try {
    const result = await Preferences.get({ key });

    if (result.value) {
      const parsed = decodeLedger(JSON.parse(result.value));
      if (isValidData(parsed)) return migrateData(parsed);
    }
  } catch (error) {
    console.warn("Capacitor storage unavailable:", error);
  }

  try {
    const saved = localStorage.getItem(key);

    if (saved) {
      const parsed = decodeLedger(JSON.parse(saved));
      if (isValidData(parsed)) return migrateData(parsed);
    }
  } catch (error) {
    console.error("Unable to load local data:", error);
  }

  return null;
}

/**
 * The stored ledger exactly as saved, unchecked. Used to rescue data when the
 * app cannot display it.
 */
export async function readRawLocalData(): Promise<string | null> {
  const key = getStorageKey();

  try {
    const result = await Preferences.get({ key });

    if (result.value) return result.value;
  } catch (error) {
    console.warn("Capacitor storage unavailable:", error);
  }

  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function readLocalData(): Promise<AppData> {
  const accountKey = getStorageKey();
  const accountData = await readFromKey(accountKey);

  if (accountData) return accountData;

  // First run after the paise change: move the old rupee copy across. The old
  // copy is left where it is.
  const legacyData = await readFromKey(getLegacyStorageKey());

  if (legacyData) {
    try {
      await writeLocalData(legacyData);
    } catch (error) {
      console.warn("Could not copy data to the new format yet:", error);
    }

    return legacyData;
  }

  return {
    ...EMPTY_DATA,
    categories: [...DEFAULT_CATEGORIES],
    teamMembers: [],
    cashDistributions: [],
    deletedTransactionIds: []
  };
}

async function writeLocalData(data: AppData): Promise<void> {
  const key = getStorageKey();
  const serialized = JSON.stringify(encodeLedger(migrateData(data)));

  try {
    await Preferences.set({ key, value: serialized });
    return;
  } catch (error) {
    console.warn("Capacitor storage unavailable:", error);
  }

  try {
    localStorage.setItem(key, serialized);
  } catch (error) {
    throw new Error("Unable to save MaxLedger data: " + String(error));
  }
}

/** Old cloud backups are converted once per account on this phone. */
async function convertOldBackupsOnce(uid: string): Promise<void> {
  const key = `maxledger_backups_converted_v1_${uid}`;

  try {
    if (localStorage.getItem(key)) return;
  } catch {
    // Storage unavailable: try the conversion anyway. It is safe to repeat.
  }

  try {
    await migrateLegacyBackups(uid);

    try {
      localStorage.setItem(key, "1");
    } catch {
      // Not remembered, so it is checked again next time. Harmless.
    }
  } catch (error) {
    console.warn("Old cloud backups were not converted yet:", error);
  }
}

export async function loadData(): Promise<AppData> {
  const localData = await readLocalData();
  const user = auth.currentUser;

  if (!user) return localData;

  try {
    const cloudRecord = await getCloudData(user.uid);

    if (!cloudRecord) {
      await saveCloudData(user.uid, localData);
      return localData;
    }

    const cloudPayload = cloudRecord.data;

    if (!isValidData(cloudPayload)) {
      console.warn("Cloud data format was not recognised. Keeping local data.");
      return localData;
    }

    const merged = mergeData(localData, cloudPayload);

    const result = await saveCloudDataMerged(
      user.uid,
      merged,
      mergeWithCloud
    );

    await writeLocalData(result.merged);

    // Best effort, in the background. It never delays or blocks loading.
    void convertOldBackupsOnce(user.uid);

    return result.merged;
  } catch (error) {
    console.warn("Cloud sync unavailable. Using local data:", error);
    return localData;
  }
}

export interface SaveOptions {
  /**
   * Save on this device only and skip the cloud. Used during the few seconds
   * an "Undo" is on screen, so a delete that is undone never reaches the
   * cloud (and other devices) at all.
   */
  localOnly?: boolean;
}

export async function saveData(
  data: AppData,
  options: SaveOptions = {}
): Promise<"synced" | "local-only"> {
  const safeData = migrateData(data);

  await writeLocalData(safeData);

  const user = auth.currentUser;

  if (!user || options.localOnly) return "local-only";

  const sequence = ++saveSequence;

  try {
    const run = saveQueue
      .catch(() => undefined)
      .then(() =>
        saveCloudDataMerged(user.uid, safeData, mergeWithCloud)
      );

    saveQueue = run;

    const { bytes, merged } = await run;

    // Keep changes merged in from other devices, unless a newer
    // edit has already been saved on this device.
    if (
      sequence === saveSequence &&
      JSON.stringify(merged) !== JSON.stringify(safeData)
    ) {
      await writeLocalData(merged);
    }

    if (bytes > CLOUD_SIZE_WARNING_BYTES) {
      showToast(
        `Your ledger is ${Math.round(bytes / 1024)} KB after compression. Cloud sync stops at about 1000 KB, so export a backup and archive old entries soon.`,
        9000
      );
    }

    if (Date.now() - lastAutoBackupAt >= AUTO_BACKUP_MIN_INTERVAL_MS) {
      lastAutoBackupAt = Date.now();

      try {
        await createAutomaticCloudBackup(user.uid, merged);
      } catch (backupError) {
        console.error("Automatic backup failed:", backupError);
      }
    }

    return "synced";
  } catch (error) {
    console.error("Cloud save failed:", error);

    const message =
      error instanceof Error ? error.message : String(error);

    throw new Error(
      "Local data is safe, but cloud sync failed: " + message
    );
  }
}

export async function clearLocalData(): Promise<void> {
  for (const key of [getStorageKey(), getLegacyStorageKey()]) {
    await Preferences.remove({ key });
    localStorage.removeItem(key);
  }
}
