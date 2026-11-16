import { Preferences } from "@capacitor/preferences";
import { auth } from "./firebase";
import { HELP_TUTORIALS } from "./helpContent";
import { EMPTY_PROGRESS, sanitizeProgress, type HelpProgress } from "./helpProgressMath";

/**
 * Saves Help Center progress on this device only. It uses its own key, so it
 * never touches financial data, backups, account data or cloud sync.
 */
const storageKey = () => `maxledger_help_progress_v1_${auth.currentUser?.uid ?? "guest"}`;

export async function loadHelpProgress(): Promise<HelpProgress> {
  const key = storageKey();
  let text: string | null = null;

  try {
    text = (await Preferences.get({ key })).value;
  } catch {
    // Fall through to localStorage.
  }

  if (text === null) {
    try {
      text = localStorage.getItem(key);
    } catch {
      // Storage unavailable: start with no progress.
    }
  }

  if (!text) return { ...EMPTY_PROGRESS };

  try {
    return sanitizeProgress(
      JSON.parse(text),
      HELP_TUTORIALS.map(tutorial => tutorial.id)
    );
  } catch {
    return { ...EMPTY_PROGRESS };
  }
}

export async function saveHelpProgress(progress: HelpProgress): Promise<void> {
  const key = storageKey();
  const value = JSON.stringify(progress);

  try {
    await Preferences.set({ key, value });
    return;
  } catch {
    // Fall through to localStorage.
  }

  try {
    localStorage.setItem(key, value);
  } catch {
    // Progress is a convenience. Never break the Help Center because of it.
  }
}
