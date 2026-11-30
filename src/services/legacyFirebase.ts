/**
 * One-way bridge to the OLD Firebase cloud copy. It is only loaded (on demand)
 * the first time someone signs in after the move to Supabase, to carry their
 * existing ledger and backups across, and when an account is deleted.
 * Nothing else in the app uses Firebase data any more.
 */
import { initializeApp } from "firebase/app";

import {
  initializeAuth,
  inMemoryPersistence,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
  deleteUser
} from "firebase/auth";

import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  collection,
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

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const db = getFirestore(app);

const BACKUPS_V2 = "ledgerBackups";
const BACKUPS_V1 = "backups";

export interface LegacyBackup {
  /** Stable id, so importing twice never duplicates: "v2:<id>" or "v1:<id>". */
  sourceId: string;
  stored: unknown;
  createdAt: string | null;
  kind: "manual" | "automatic";
}

export interface LegacyCloud {
  /** The stored ledger value (old or new format), or null if there was none. */
  ledgerStored: unknown;
  backups: LegacyBackup[];
}

export interface LegacyAccount {
  /** The old Firebase user id. Local data on this phone is stored under it. */
  uid: string;
  /** null when the old cloud copy could not be read (it can be tried again). */
  cloud: LegacyCloud | null;
}

function millisOf(value: unknown): number | null {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === "function") {
    return (value as { toMillis: () => number }).toMillis();
  }

  return null;
}

async function readBackups(
  uid: string,
  name: string,
  prefix: string
): Promise<LegacyBackup[]> {
  const snapshot = await getDocs(
    query(
      collection(db, "users", uid, name),
      orderBy("createdAt", "desc"),
      limit(30)
    )
  );

  return snapshot.docs.map(item => {
    const record = item.data();
    const millis = millisOf(record.createdAt);

    return {
      sourceId: `${prefix}${item.id}`,
      stored: record.data,
      createdAt: millis === null ? null : new Date(millis).toISOString(),
      kind: record.kind === "automatic" ? "automatic" : "manual"
    };
  });
}

async function readCloud(uid: string): Promise<LegacyCloud> {
  let ledgerStored: unknown = null;

  const current = await getDoc(doc(db, "users", uid, "ledger", "main"));

  if (current.exists()) {
    ledgerStored = current.data().data ?? null;
  } else {
    const old = await getDoc(doc(db, "users", uid));
    if (old.exists()) ledgerStored = old.data().data ?? null;
  }

  const v2 = await readBackups(uid, BACKUPS_V2, "v2:");
  const v1 = await readBackups(uid, BACKUPS_V1, "v1:");

  // An old backup already copied into the v2 list as "legacy-<id>" is shown once.
  const copied = new Set(
    v2
      .filter(item => item.sourceId.startsWith("v2:legacy-"))
      .map(item => item.sourceId.slice("v2:legacy-".length))
  );

  const backups = [
    ...v2,
    ...v1.filter(item => !copied.has(item.sourceId.slice(3)))
  ]
    .sort(
      (a, b) =>
        Date.parse(b.createdAt ?? "1970-01-01") -
        Date.parse(a.createdAt ?? "1970-01-01")
    )
    .slice(0, 30);

  return { ledgerStored, backups };
}

/**
 * Signs in to the old Firebase account with the same Google token, reads the
 * old cloud copy, and signs out again. Throws only if the Firebase sign-in
 * itself fails. A failed read is reported as cloud: null.
 */
export async function readLegacyAccount(idToken: string): Promise<LegacyAccount> {
  const result = await signInWithCredential(
    auth,
    GoogleAuthProvider.credential(idToken)
  );

  const uid = result.user.uid;

  try {
    return { uid, cloud: await readCloud(uid) };
  } catch (error) {
    console.warn("The old cloud copy could not be read:", error);
    return { uid, cloud: null };
  } finally {
    try {
      await signOut(auth);
    } catch {
      // Nothing to clean up.
    }
  }
}

/** Deletes the old Firebase cloud data and sign-in account. Best effort. */
export async function deleteLegacyAccount(idToken: string): Promise<void> {
  const result = await signInWithCredential(
    auth,
    GoogleAuthProvider.credential(idToken)
  );

  const user = result.user;
  const uid = user.uid;

  for (const name of [BACKUPS_V2, BACKUPS_V1]) {
    const backupsRef = collection(db, "users", uid, name);

    for (;;) {
      const snapshot = await getDocs(query(backupsRef, limit(400)));

      if (snapshot.empty) break;

      const batch = writeBatch(db);
      snapshot.docs.forEach(item => batch.delete(item.ref));
      await batch.commit();
    }
  }

  await deleteDoc(doc(db, "users", uid, "ledger", "main"));
  await deleteDoc(doc(db, "users", uid));
  await deleteUser(user);
}
