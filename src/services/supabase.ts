import { createClient, type User } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { validateAppData } from "./restore";
import { packLedger, unpackLedger, storedBytes } from "./cloudCodec";
import { decodeLedger, encodeLedger } from "./ledgerFormat";
import {
  SUPABASE_CONFIGURED,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL
} from "./supabaseConfig";
import type { LegacyCloud } from "./legacyFirebase";

/**
 * Cloud sync and sign-in through Supabase (replaces Firebase).
 *
 * Google sign-in on the phone still uses the native Google picker. Its ID token
 * is handed to Supabase. The first time someone signs in after the move, the
 * same token is used once to find their old Firebase account, so the data
 * already on this phone is found again and the old cloud ledger and backups are
 * copied across (see legacyFirebase.ts).
 */

/** Same shape the screens used with Firebase, so they barely change. */
export interface AppUser {
  /**
   * The id local data on this phone is stored under. For accounts that existed
   * before the move to Supabase it stays the old Firebase id; for new accounts
   * it is the Supabase id. Cloud calls never use it (Supabase uses the session).
   */
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  metadata: { creationTime?: string; lastSignInTime?: string };
}

const preferencesStorage = {
  async getItem(key: string): Promise<string | null> {
    return (await Preferences.get({ key })).value;
  },
  async setItem(key: string, value: string): Promise<void> {
    await Preferences.set({ key, value });
  },
  async removeItem(key: string): Promise<void> {
    await Preferences.remove({ key });
  }
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: preferencesStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !Capacitor.isNativePlatform()
  }
});

// ---------------------------------------------------------------- sign-in state

const asText = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null;

function toAppUser(user: User): AppUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const created = user.created_at;
  const last = user.last_sign_in_at ?? created;
  const sameMoment = Math.abs(Date.parse(last) - Date.parse(created)) < 60_000;

  return {
    uid: asText(meta.legacy_uid) ?? user.id,
    email: user.email ?? null,
    displayName: asText(meta.full_name) ?? asText(meta.name),
    photoURL: asText(meta.avatar_url) ?? asText(meta.picture),
    emailVerified: Boolean(user.email_confirmed_at),
    metadata: {
      creationTime: created,
      lastSignInTime: sameMoment ? created : last
    }
  };
}

export const auth: { currentUser: AppUser | null } = { currentUser: null };

type AuthListener = (user: AppUser | null) => void;

const listeners = new Set<AuthListener>();
let initialized = false;
let currentKey = "";
let holdEvents = false;

function publish(user: User | null): void {
  const next = user ? toAppUser(user) : null;
  const key = next ? [next.uid, next.email, next.displayName].join("|") : "";

  // Token refreshes fire often. Only tell the screens when something changed.
  if (initialized && key === currentKey) return;

  initialized = true;
  currentKey = key;
  auth.currentUser = next;
  listeners.forEach(listener => listener(next));
}

supabase.auth.onAuthStateChange((_event, session) => {
  if (holdEvents) return;
  publish(session?.user ?? null);
});

export function onAuthStateChanged(
  _auth: typeof auth,
  callback: AuthListener
): () => void {
  listeners.add(callback);
  if (initialized) callback(auth.currentUser);

  return () => {
    listeners.delete(callback);
  };
}

/** The Supabase user id of the signed-in session (not the local-data id). */
async function cloudUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;

  if (!id) throw new Error("You are not signed in.");

  return id;
}

// ------------------------------------------------------------------- Google

async function pickGoogleAccount(): Promise<string> {
  const result = await FirebaseAuthentication.signInWithGoogle({
    skipNativeAuth: true,
    useCredentialManager: false
  });

  const idToken = result.credential?.idToken;

  if (!idToken) {
    throw new Error("Google sign-in did not return an ID token.");
  }

  return idToken;
}

function emailInIdToken(idToken: string): string | null {
  try {
    const part = idToken.split(".")[1] ?? "";
    const padded = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const email = (JSON.parse(json) as { email?: unknown }).email;

    return typeof email === "string" ? email.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Finds this person's old Firebase account, so data already on this phone is
 * found again, and copies the old cloud copy across. Returns the user with the
 * link saved on it. Throws only when the old account cannot be identified.
 */
async function linkOldAccount(user: User, idToken: string): Promise<User> {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const alreadyLinked = asText(meta.legacy_uid) !== null;
  const alreadyImported = meta.legacy_imported === true;

  if (alreadyLinked && alreadyImported) return user;

  const legacy = await import("./legacyFirebase");
  const account = await legacy.readLegacyAccount(idToken);

  let imported = false;

  if (account.cloud) {
    try {
      await importOldCloud(account.cloud);
      imported = true;
    } catch (error) {
      console.warn("Old cloud data was not moved yet:", error);
    }
  }

  const { data, error } = await supabase.auth.updateUser({
    data: { legacy_uid: account.uid, legacy_imported: imported }
  });

  if (error || !data.user) {
    throw new Error("Could not finish linking your existing account. Please try again.");
  }

  return data.user;
}

export async function signInWithGoogle(): Promise<void> {
  if (!SUPABASE_CONFIGURED) {
    throw new Error("Cloud sign-in is not set up yet (Supabase keys are missing).");
  }

  if (!Capacitor.isNativePlatform()) {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
        queryParams: { prompt: "select_account" }
      }
    });

    if (error) throw new Error(error.message);
    return;
  }

  const idToken = await pickGoogleAccount();

  holdEvents = true;

  try {
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: idToken
    });

    if (error || !data.user) {
      throw new Error(error?.message ?? "Sign-in failed.");
    }

    let user = data.user;

    try {
      user = await linkOldAccount(user, idToken);
    } catch (linkError) {
      // Do not continue under the wrong id: local data would look missing.
      await supabase.auth.signOut({ scope: "local" });
      console.error("Linking the old account failed:", linkError);

      throw new Error(
        "Could not finish signing in to your existing MaxLedger account. Check your connection and try again."
      );
    }

    publish(user);
  } finally {
    holdEvents = false;
  }
}

export async function logout(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch {
      // The Supabase sign-out below is what matters.
    }
  }

  await supabase.auth.signOut();
}

// ------------------------------------------------------------ cloud ledger

/**
 * Recursively removes undefined values before sending data to the cloud.
 * Undefined object properties are omitted; undefined array entries become null.
 */
function removeUndefined(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }

  if (value === null || typeof value !== "object") {
    return value;
  }

  if (value instanceof Date) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(item =>
      item === undefined ? null : removeUndefined(item)
    );
  }

  const cleaned: Record<string, unknown> = {};

  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) {
      cleaned[key] = removeUndefined(item);
    }
  }

  return cleaned;
}

const CLOUD_LIMIT_BYTES = 1_000_000;

/**
 * Cleans a ledger, packs it (gzip + base64 when large) and checks the size
 * that will actually be stored. The limit applies after compression.
 */
async function prepareForCloud(
  data: unknown,
  options: { compress?: boolean } = {}
): Promise<{ stored: unknown; bytes: number }> {
  // Backups are always compressed (about half the space). The live ledger stays
  // plain until it is large, so it remains easy to inspect.
  const stored = await packLedger(
    encodeLedger(removeUndefined(data)),
    options.compress ? 0 : undefined
  );
  const bytes = storedBytes(stored);

  if (bytes > CLOUD_LIMIT_BYTES) {
    throw new Error(
      `Your ledger is ${Math.round(bytes / 1024)} KB after compression, over the 1 MB cloud limit. Export a backup and archive old entries.`
    );
  }

  return { stored, bytes };
}

/** A stored `data` value back into a ledger in rupees. Reads old and new data. */
async function readStoredLedger(stored: unknown): Promise<unknown> {
  return decodeLedger(await unpackLedger(stored));
}

export async function getCloudData(_userId: string) {
  const id = await cloudUserId();

  const { data, error } = await supabase
    .from("ledgers")
    .select("data, updated_at")
    .eq("user_id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  return {
    data: await readStoredLedger(data.data),
    updatedAt: data.updated_at as string
  };
}

/**
 * Reads the cloud copy and merges it with the local copy. The write only goes
 * through if nobody saved in between (a version check); otherwise it reads and
 * merges again, so a save from another device made a moment ago is merged in
 * instead of being overwritten.
 */
export async function saveCloudDataMerged<T>(
  _userId: string,
  local: T,
  merge: (local: T, cloud: unknown) => T
): Promise<{ bytes: number; merged: T }> {
  const id = await cloudUserId();

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: row, error } = await supabase
      .from("ledgers")
      .select("data, version")
      .eq("user_id", id)
      .maybeSingle();

    if (error) throw new Error(error.message);

    // If the cloud copy cannot be read, this throws and nothing is overwritten.
    const merged = row
      ? merge(local, await readStoredLedger(row.data))
      : local;

    const { stored, bytes } = await prepareForCloud(merged);

    if (row) {
      const { data: updated, error: updateError } = await supabase
        .from("ledgers")
        .update({
          data: stored,
          version: Number(row.version) + 1,
          updated_at: new Date().toISOString()
        })
        .eq("user_id", id)
        .eq("version", row.version)
        .select("version");

      if (updateError) throw new Error(updateError.message);
      if (updated && updated.length > 0) return { bytes, merged };
    } else {
      const { error: insertError } = await supabase
        .from("ledgers")
        .insert({ user_id: id, data: stored });

      if (!insertError) return { bytes, merged };

      // 23505: another save created the row first. Read it and merge again.
      if (insertError.code !== "23505") throw new Error(insertError.message);
    }
  }

  throw new Error("Cloud sync is busy right now. Please try again.");
}

/** Replaces the cloud ledger with `stored`, whatever is there now. */
async function writeLedger(id: string, stored: unknown): Promise<void> {
  const { data: row, error } = await supabase
    .from("ledgers")
    .select("version")
    .eq("user_id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);

  const { error: writeError } = await supabase.from("ledgers").upsert(
    {
      user_id: id,
      data: stored,
      version: row ? Number(row.version) + 1 : 1,
      updated_at: new Date().toISOString()
    },
    { onConflict: "user_id" }
  );

  if (writeError) throw new Error(writeError.message);
}

export async function saveCloudData(_userId: string, data: unknown) {
  const id = await cloudUserId();
  const { stored, bytes } = await prepareForCloud(data);

  await writeLedger(id, stored);

  return bytes;
}

// ------------------------------------------------------------ cloud backups

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }

  if (Array.isArray(value)) {
    return "[" + value.map(stableStringify).join(",") + "]";
  }

  const record = value as Record<string, unknown>;

  return (
    "{" +
    Object.keys(record)
      .sort()
      .map(key => JSON.stringify(key) + ":" + stableStringify(record[key]))
      .join(",") +
    "}"
  );
}

/** Newest backups kept per person, for each of manual and automatic. */
const KEEP_BACKUPS_PER_KIND = 5;

async function trimCloudBackups(id: string) {
  const { data, error } = await supabase
    .from("ledger_backups")
    .select("id, kind")
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) throw new Error(error.message);

  const seen = { manual: 0, automatic: 0 };
  const oldIds: string[] = [];

  for (const item of data ?? []) {
    const kind = item.kind === "automatic" ? "automatic" : "manual";
    seen[kind] += 1;

    if (seen[kind] > KEEP_BACKUPS_PER_KIND) oldIds.push(item.id as string);
  }

  if (oldIds.length === 0) return;

  const { error: deleteError } = await supabase
    .from("ledger_backups")
    .delete()
    .in("id", oldIds);

  if (deleteError) throw new Error(deleteError.message);
}

export async function createCloudBackup(_userId: string, data: unknown) {
  const id = await cloudUserId();
  const { stored } = await prepareForCloud(data, { compress: true });

  const { error } = await supabase
    .from("ledger_backups")
    .insert({ data: stored, kind: "manual" });

  if (error) throw new Error(error.message);

  await trimCloudBackups(id);
}

async function runAutomaticCloudBackup(data: unknown) {
  const id = await cloudUserId();

  const { data: latest, error } = await supabase
    .from("ledger_backups")
    .select("data")
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) throw new Error(error.message);

  if (latest && latest.length > 0) {
    try {
      // Both sides in the stored (paise) form, so rounding cannot cause a mismatch.
      const latestData = await unpackLedger(latest[0].data);

      if (
        stableStringify(encodeLedger(removeUndefined(data))) ===
        stableStringify(latestData)
      ) {
        // Nothing new to save, but still apply the keep-5 rule to old backups.
        await trimCloudBackups(id);
        return false;
      }
    } catch {
      // The latest backup cannot be read, so it cannot be compared.
      // Take a fresh backup instead.
    }
  }

  const { stored } = await prepareForCloud(data, { compress: true });

  const { error: insertError } = await supabase
    .from("ledger_backups")
    .insert({ data: stored, kind: "automatic" });

  if (insertError) throw new Error(insertError.message);

  await trimCloudBackups(id);

  return true;
}

let automaticBackupQueue: Promise<unknown> = Promise.resolve();

export function createAutomaticCloudBackup(
  _userId: string,
  data: unknown
): Promise<boolean> {
  const run = automaticBackupQueue
    .catch(() => undefined)
    .then(() => runAutomaticCloudBackup(data));

  automaticBackupQueue = run;

  return run;
}

const createdMillis = (value: unknown): number => {
  const millis = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isNaN(millis) ? 0 : millis;
};

export async function getCloudBackups(_userId: string) {
  const id = await cloudUserId();

  const { data, error } = await supabase
    .from("ledger_backups")
    .select("id, data, created_at, kind")
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) throw new Error(error.message);

  const rows = data ?? [];

  const results = await Promise.allSettled(
    rows.map(async item => ({
      id: item.id as string,
      data: await readStoredLedger(item.data),
      createdAt: item.created_at as string,
      kind: (item.kind === "automatic" ? "automatic" : "manual") as
        | "automatic"
        | "manual"
    }))
  );

  const readable = results
    .flatMap(result => (result.status === "fulfilled" ? [result.value] : []))
    .sort((a, b) => createdMillis(b.createdAt) - createdMillis(a.createdAt));

  // One damaged backup should not hide the rest. If none can be read,
  // say so instead of showing an empty list.
  if (results.length > 0 && readable.length === 0) {
    const first = results.find(result => result.status === "rejected");

    throw first && first.status === "rejected"
      ? first.reason
      : new Error("Cloud backups could not be read.");
  }

  if (readable.length < results.length) {
    console.warn("Some cloud backups could not be read and were skipped.");
  }

  return readable;
}

export async function restoreCloudBackup(
  _userId: string,
  backupId: string
) {
  const id = await cloudUserId();

  const { data: backup, error } = await supabase
    .from("ledger_backups")
    .select("data")
    .eq("id", backupId)
    .eq("user_id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!backup) throw new Error("Backup not found.");
  if (!backup.data) throw new Error("Backup data is empty.");

  const rawBackupData = await readStoredLedger(backup.data);

  // Check every record BEFORE anything is overwritten. A damaged snapshot
  // throws here and the current cloud data is left untouched.
  const backupData = validateAppData(rawBackupData).data;

  const { data: current, error: currentError } = await supabase
    .from("ledgers")
    .select("data")
    .eq("user_id", id)
    .maybeSingle();

  if (currentError) throw new Error(currentError.message);

  if (current && current.data) {
    await createCloudBackup(id, await readStoredLedger(current.data));
  }

  const restoredData = {
    ...backupData,
    restoreEpoch: Date.now()
  };

  const { stored } = await prepareForCloud(restoredData);

  await writeLedger(id, stored);

  return restoredData;
}

// ------------------------------------------------- move from old Firebase cloud

/** Copies the old Firebase ledger and backups in. Safe to run twice. */
async function importOldCloud(cloud: LegacyCloud): Promise<void> {
  const id = await cloudUserId();

  if (cloud.ledgerStored !== null && cloud.ledgerStored !== undefined) {
    const { data: existing, error } = await supabase
      .from("ledgers")
      .select("user_id")
      .eq("user_id", id)
      .maybeSingle();

    if (error) throw new Error(error.message);

    // Never overwrite a ledger that already exists in Supabase.
    if (!existing) {
      const { stored } = await prepareForCloud(
        await readStoredLedger(cloud.ledgerStored)
      );

      const { error: insertError } = await supabase
        .from("ledgers")
        .insert({ user_id: id, data: stored });

      if (insertError && insertError.code !== "23505") {
        throw new Error(insertError.message);
      }
    }
  }

  // Only the newest few per kind are copied (the list is already newest first).
  const copied = { manual: 0, automatic: 0 };

  for (const item of cloud.backups) {
    copied[item.kind] += 1;
    if (copied[item.kind] > KEEP_BACKUPS_PER_KIND) continue;

    try {
      const { stored } = await prepareForCloud(
        await readStoredLedger(item.stored),
        { compress: true }
      );

      const { error } = await supabase.from("ledger_backups").upsert(
        {
          user_id: id,
          data: stored,
          kind: item.kind,
          source_id: item.sourceId,
          ...(item.createdAt ? { created_at: item.createdAt } : {})
        },
        { onConflict: "user_id,source_id", ignoreDuplicates: true }
      );

      if (error) throw new Error(error.message);
    } catch (error) {
      // One unreadable old backup must not stop the rest.
      console.warn("Skipped an old backup while moving it:", error);
    }
  }
}

// ---------------------------------------------------------- delete account

/**
 * Asks the person to pick their Google account again. Deleting an account is
 * sensitive, so we always confirm it is really them. Returns the Google token
 * (used to remove the old Firebase copy too), or null on the web where the
 * native picker does not exist.
 */
async function reauthenticateWithGoogle(): Promise<string | null> {
  const user = auth.currentUser;

  if (!user) throw new Error("You are not signed in.");

  if (!Capacitor.isNativePlatform()) return null;

  const idToken = await pickGoogleAccount();
  const chosen = emailInIdToken(idToken);

  if (!chosen || chosen !== (user.email ?? "").toLowerCase()) {
    throw new Error(
      "Please choose the same Google account you are signed in with."
    );
  }

  return idToken;
}

/**
 * Permanently deletes this account's cloud data (ledger, backups) and the
 * sign-in account itself, plus the old Firebase copy if there is one. Returns
 * the id local data is stored under so the caller can wipe it from this device.
 *
 * Re-confirming the Google account comes first, so a cancelled sign-in leaves
 * everything untouched.
 */
export async function deleteAccountAndCloudData(): Promise<string> {
  const user = auth.currentUser;

  if (!user) throw new Error("You are not signed in.");

  const localId = user.uid;
  const idToken = await reauthenticateWithGoogle();

  const { error } = await supabase.rpc("delete_my_account");

  if (error) throw new Error(error.message);

  if (idToken) {
    try {
      const legacy = await import("./legacyFirebase");
      await legacy.deleteLegacyAccount(idToken);
    } catch (legacyError) {
      // The account is already gone from Supabase. The old copy can be
      // removed later from the Firebase console.
      console.warn("The old Firebase copy was not removed:", legacyError);
    }
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch {
      // The account is already gone; a failed native sign-out is harmless.
    }
  }

  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // The session is already invalid.
  }

  return localId;
}
