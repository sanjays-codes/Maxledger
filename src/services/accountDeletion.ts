import { Preferences } from "@capacitor/preferences";
import { localKeysForUser } from "./accountKeys";
import { deleteAccountAndCloudData } from "./firebase";

/** Removes this account's data stored on the device. */
export async function wipeLocalDataForUser(uid: string): Promise<void> {
  for (const key of localKeysForUser(uid)) {
    try {
      await Preferences.remove({ key });
    } catch {
      // Fall through to localStorage below.
    }

    try {
      localStorage.removeItem(key);
    } catch {
      // Storage blocked: nothing more we can remove.
    }
  }
}

/**
 * Permanently deletes the signed-in account: cloud ledger, all cloud backups,
 * the sign-in account, and the copy stored on this device. Cannot be undone.
 */
export async function deleteAccountPermanently(): Promise<void> {
  const uid = await deleteAccountAndCloudData();

  await wipeLocalDataForUser(uid);
}
