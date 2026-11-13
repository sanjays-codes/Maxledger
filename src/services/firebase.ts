import { initializeApp } from "firebase/app";

import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut,
  onAuthStateChanged,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup
} from "firebase/auth";

import { Capacitor } from "@capacitor/core";
import { validateAppData } from "./restore";
import { packLedger, unpackLedger, storedBytes } from "./cloudCodec";
import { decodeLedger, encodeLedger } from "./ledgerFormat";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  runTransaction,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  limit,
  deleteDoc,
  writeBatch
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBNPEjzQ9Q4D8Xx4c3hs1sCCgn9V7dySHk",
  authDomain: "maxledger-full.firebaseapp.com",
  projectId: "maxledger-full",
  storageBucket: "maxledger-full.firebasestorage.app",
  messagingSenderId: "848437171884",
  appId: "1:848437171884:web:e80289768d1c0f357d3109",
  measurementId: "G-4D925NZPM4"
};

/**
 * Recursively removes undefined values before sending data to Firestore.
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

const FIRESTORE_DOC_LIMIT_BYTES = 1_000_000;

/**
 * Cleans a ledger, packs it (gzip + base64 when large) and checks the size
 * that will actually be stored. The limit applies after compression.
 */
async function prepareForCloud(
  data: unknown
): Promise<{ stored: unknown; bytes: number }> {
  const stored = await packLedger(encodeLedger(removeUndefined(data)));
  const bytes = storedBytes(stored);

  if (bytes > FIRESTORE_DOC_LIMIT_BYTES) {
    throw new Error(
      `Your ledger is ${Math.round(bytes / 1024)} KB after compression, over the 1 MB cloud limit. Export a backup and archive old entries.`
    );
  }

  return { stored, bytes };
}

/**
 * Where the ledger lives in the cloud.
 *
 * Version 2 (amounts in whole paise) is saved to NEW places, so a phone still
 * running an older MaxLedger never reads paise as rupees:
 *   users/{uid}/ledger/main      the live ledger (v2)
 *   users/{uid}/ledgerBackups    cloud backups (v2)
 * The old users/{uid} document and users/{uid}/backups collection hold the old
 * rupee copy. They are read (once, to move the data across) but never changed.
 */
const LEDGER_DOC = ["ledger", "main"] as const;
const BACKUPS_V2 = "ledgerBackups";
const BACKUPS_LEGACY = "backups";

const legacyLedgerRef = (userId: string) => doc(db, "users", userId);
const ledgerRef = (userId: string) => doc(db, "users", userId, ...LEDGER_DOC);

/** A stored `data` value back into a ledger in rupees. Reads old and new data. */
async function readStoredLedger(stored: unknown): Promise<unknown> {
  return decodeLedger(await unpackLedger(stored));
}

const app = initializeApp(firebaseConfig);

export const auth = Capacitor.isNativePlatform()
  ? initializeAuth(app, {
      persistence: indexedDBLocalPersistence
    })
  : getAuth(app);

export const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({
  prompt: "select_account"
});

export async function signInWithGoogle() {
  if (Capacitor.isNativePlatform()) {
    const result = await FirebaseAuthentication.signInWithGoogle({
      skipNativeAuth: true,
      useCredentialManager: false
    });

    const idToken = result.credential?.idToken;

    if (!idToken) {
      throw new Error("Google sign-in did not return an ID token.");
    }

    const credential = GoogleAuthProvider.credential(idToken);

    return signInWithCredential(auth, credential);
  }

  return signInWithPopup(auth, googleProvider);
}

export async function logout() {
  if (Capacitor.isNativePlatform()) {
    await FirebaseAuthentication.signOut();
  }

  return signOut(auth);
}

export { onAuthStateChanged };

export async function getCloudData(userId: string) {
  const snapshot = await getDoc(ledgerRef(userId));

  if (snapshot.exists()) {
    const record = snapshot.data();

    return { ...record, data: await readStoredLedger(record.data) };
  }

  // Not moved to the new cloud copy yet: read the old one. It is only read.
  // The caller merges it with this phone's data and saves to the new copy.
  const legacy = await getDoc(legacyLedgerRef(userId));

  if (!legacy.exists()) return null;

  const record = legacy.data();

  return { ...record, data: await readStoredLedger(record.data) };
}

/**
 * Reads the cloud copy and merges it with the local copy inside one
 * transaction, so a save from another device made a moment ago is
 * merged in instead of being overwritten.
 */
export async function saveCloudDataMerged<T>(
  userId: string,
  local: T,
  merge: (local: T, cloud: unknown) => T
): Promise<{ bytes: number; merged: T }> {
  const userRef = ledgerRef(userId);

  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(userRef);

    // If the cloud copy cannot be read, this throws and nothing is
    // overwritten.
    const merged = snapshot.exists()
      ? merge(local, await readStoredLedger(snapshot.data().data))
      : local;

    const { stored, bytes } = await prepareForCloud(merged);

    transaction.set(userRef, {
      data: stored,
      updatedAt: serverTimestamp()
    });

    return { bytes, merged };
  });
}

export async function saveCloudData(
  userId: string,
  data: unknown
) {
  const userRef = ledgerRef(userId);
  const { stored, bytes } = await prepareForCloud(data);

  await setDoc(userRef, {
    data: stored,
    updatedAt: serverTimestamp()
  });

  return bytes;
}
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
async function trimCloudBackups(userId: string) {
  const backupsRef = collection(db, "users", userId, BACKUPS_V2);

  const backupsQuery = query(
    backupsRef,
    orderBy("createdAt", "desc"),
    limit(100)
  );

  const snapshot = await getDocs(backupsQuery);
  const oldBackups = snapshot.docs.slice(30);

  await Promise.all(
    oldBackups.map(item => deleteDoc(item.ref))
  );
}

export async function createCloudBackup(
  userId: string,
  data: unknown
) {
  const backupsRef = collection(db, "users", userId, BACKUPS_V2);
  const { stored } = await prepareForCloud(data);

  await addDoc(backupsRef, {
    data: stored,
    createdAt: serverTimestamp(),
    kind: "manual"
  });

  await trimCloudBackups(userId);
}

async function runAutomaticCloudBackup(
  userId: string,
  data: unknown
) {
  const backupsRef = collection(db, "users", userId, BACKUPS_V2);

  const latestQuery = query(
    backupsRef,
    orderBy("createdAt", "desc"),
    limit(1)
  );

  const snapshot = await getDocs(latestQuery);

  if (!snapshot.empty) {
    try {
      // Both sides in the stored (paise) form, so rounding cannot cause a mismatch.
      const latestData = await unpackLedger(snapshot.docs[0].data().data);

      if (
        stableStringify(encodeLedger(removeUndefined(data))) ===
        stableStringify(latestData)
      ) {
        return false;
      }
    } catch {
      // The latest backup cannot be read, so it cannot be compared.
      // Take a fresh backup instead.
    }
  }

  const { stored } = await prepareForCloud(data);

  await addDoc(backupsRef, {
    data: stored,
    createdAt: serverTimestamp(),
    kind: "automatic"
  });

  await trimCloudBackups(userId);

  return true;
}
let automaticBackupQueue: Promise<unknown> = Promise.resolve();

export function createAutomaticCloudBackup(
  userId: string,
  data: unknown
): Promise<boolean> {
  const run = automaticBackupQueue
    .catch(() => undefined)
    .then(() => runAutomaticCloudBackup(userId, data));

  automaticBackupQueue = run;

  return run;
}

/**
 * Copies the newest old cloud backups into the new (paise) backup collection.
 * The originals are kept. Each copy gets a fixed id ("legacy-<old id>") and the
 * original date, and an existing copy is skipped, so running this twice is safe.
 * Returns how many were copied.
 */
export async function migrateLegacyBackups(userId: string): Promise<number> {
  const legacySnapshot = await getDocs(
    query(
      collection(db, "users", userId, BACKUPS_LEGACY),
      orderBy("createdAt", "desc"),
      limit(30)
    )
  );

  if (legacySnapshot.empty) return 0;

  const currentSnapshot = await getDocs(
    query(collection(db, "users", userId, BACKUPS_V2), limit(200))
  );

  const have = new Set(currentSnapshot.docs.map(item => item.id));
  let copied = 0;

  for (const item of legacySnapshot.docs) {
    const newId = `legacy-${item.id}`;
    if (have.has(newId)) continue;

    try {
      const ledger = await readStoredLedger(item.data().data);
      const { stored } = await prepareForCloud(ledger);

      await setDoc(doc(db, "users", userId, BACKUPS_V2, newId), {
        data: stored,
        createdAt: item.data().createdAt ?? serverTimestamp(),
        kind: item.data().kind === "automatic" ? "automatic" : "manual"
      });

      copied += 1;
    } catch (error) {
      // One unreadable old backup must not stop the rest.
      console.warn("Skipped an old backup while converting:", error);
    }
  }

  return copied;
}

/** Backup ids are prefixed with where they live: "v2:" new, "v1:" old rupee copy. */
const backupLocation = (id: string) =>
  id.startsWith("v2:")
    ? { collection: BACKUPS_V2, id: id.slice(3) }
    : { collection: BACKUPS_LEGACY, id: id.startsWith("v1:") ? id.slice(3) : id };

const createdMillis = (value: unknown): number =>
  value && typeof (value as { toMillis?: unknown }).toMillis === "function"
    ? (value as { toMillis: () => number }).toMillis()
    : 0;

export async function getCloudBackups(userId: string) {
  const readCollection = async (name: string, prefix: string) => {
    const snapshot = await getDocs(
      query(
        collection(db, "users", userId, name),
        orderBy("createdAt", "desc"),
        limit(30)
      )
    );

    return Promise.allSettled(
      snapshot.docs.map(async item => ({
        id: `${prefix}${item.id}`,
        data: await readStoredLedger(item.data().data),
        createdAt: item.data().createdAt,
        kind: item.data().kind ?? "manual"
      }))
    );
  };

  // New backups must be readable. The old collection is a bonus: if it cannot
  // be read, the new backups are still shown.
  const current = await readCollection(BACKUPS_V2, "v2:");

  let legacy: Awaited<ReturnType<typeof readCollection>> = [];

  try {
    legacy = await readCollection(BACKUPS_LEGACY, "v1:");
  } catch (error) {
    console.warn("Older cloud backups could not be read:", error);
  }

  // An old backup that has already been copied is shown once, from the new place.
  const copiedFrom = new Set(
    current.flatMap(result =>
      result.status === "fulfilled" && result.value.id.startsWith("v2:legacy-")
        ? [result.value.id.slice("v2:legacy-".length)]
        : []
    )
  );

  const results = [
    ...current,
    ...legacy.filter(
      result =>
        result.status !== "fulfilled" ||
        !copiedFrom.has(result.value.id.slice(3))
    )
  ];

  const readable = results
    .flatMap(result =>
      result.status === "fulfilled" ? [result.value] : []
    )
    .sort((a, b) => createdMillis(b.createdAt) - createdMillis(a.createdAt))
    .slice(0, 30);

  // One damaged backup should not hide the rest. If none can be read,
  // say so instead of showing an empty list.
  if (results.length > 0 && readable.length === 0) {
    const first = results.find(result => result.status === "rejected");

    throw first && first.status === "rejected"
      ? first.reason
      : new Error("Cloud backups could not be read.");
  }

  if (readable.length < results.length && results.some(r => r.status === "rejected")) {
    console.warn("Some cloud backups could not be read and were skipped.");
  }

  return readable;
}

export async function restoreCloudBackup(
  userId: string,
  backupId: string
) {
  const userRef = ledgerRef(userId);
  const location = backupLocation(backupId);
  const backupRef = doc(db, "users", userId, location.collection, location.id);

  const backupSnapshot = await getDoc(backupRef);

  if (!backupSnapshot.exists()) {
    throw new Error("Backup not found.");
  }

  const storedBackupData = backupSnapshot.data().data;

  if (!storedBackupData) {
    throw new Error("Backup data is empty.");
  }

  const rawBackupData = await readStoredLedger(storedBackupData);

  // Check every record BEFORE anything is overwritten. A damaged snapshot
  // throws here and the current cloud data is left untouched.
  const backupData = validateAppData(rawBackupData).data;

  const currentSnapshot = await getDoc(userRef);

  if (currentSnapshot.exists() && currentSnapshot.data().data) {
    await createCloudBackup(
      userId,
      await readStoredLedger(currentSnapshot.data().data)
    );
  }

  const restoredData = {
    ...backupData,
    restoreEpoch: Date.now()
  };

  const { stored } = await prepareForCloud(restoredData);

  await setDoc(userRef, {
    data: stored,
    updatedAt: serverTimestamp()
  });

  return restoredData;
}

/**
 * Asks the person to sign in with Google again. Deleting an account is
 * sensitive, so we always confirm it is really them (and Firebase requires a
 * recent sign-in for it anyway). Throws if they cancel.
 */
async function reauthenticateWithGoogle() {
  const user = auth.currentUser;

  if (!user) throw new Error("You are not signed in.");

  if (Capacitor.isNativePlatform()) {
    const result = await FirebaseAuthentication.signInWithGoogle({
      skipNativeAuth: true,
      useCredentialManager: false
    });

    const idToken = result.credential?.idToken;

    if (!idToken) {
      throw new Error("Google sign-in did not return an ID token.");
    }

    await reauthenticateWithCredential(
      user,
      GoogleAuthProvider.credential(idToken)
    );

    return;
  }

  await reauthenticateWithPopup(user, googleProvider);
}

/**
 * Permanently deletes this account's cloud data: every backup, the ledger
 * document, and finally the sign-in account itself. Returns the uid so the
 * caller can wipe the matching data stored on this device.
 *
 * Order matters. Re-authentication comes first so a cancelled or failed
 * sign-in leaves everything untouched. The sign-in account is removed last,
 * because after that Firestore no longer accepts our requests.
 */
export async function deleteAccountAndCloudData(): Promise<string> {
  const user = auth.currentUser;

  if (!user) throw new Error("You are not signed in.");

  const userId = user.uid;

  await reauthenticateWithGoogle();

  // Firestore allows 500 writes per batch. Repeat until none are left.
  for (const name of [BACKUPS_V2, BACKUPS_LEGACY]) {
    const backupsRef = collection(db, "users", userId, name);

    for (;;) {
      const snapshot = await getDocs(query(backupsRef, limit(400)));

      if (snapshot.empty) break;

      const batch = writeBatch(db);
      snapshot.docs.forEach(item => batch.delete(item.ref));
      await batch.commit();
    }
  }

  await deleteDoc(ledgerRef(userId));
  await deleteDoc(legacyLedgerRef(userId));

  await deleteUser(user);

  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch {
      // The account is already gone; a failed native sign-out is harmless.
    }
  }

  return userId;
}
