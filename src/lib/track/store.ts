/**
 * The made files (another key, or the click on the right), kept on the device so a whole setlist is ready before Play.
 * Each under the account it was made for, found by that account only, and gone with it: regiaAudio takes them away
 * together with the recordings they are made from.
 */
import { deviceAccount } from '../deviceAccount';

const DB = 'bw-track-made';
const FILES = 'files';
/** Sixteen bit stereo is 10 MB a minute: a long setlist, and the one before it. */
const MOST = 1_200_000_000;

interface Kept {
  /** `<account>/<the file and how it sounds>`. */
  sign: string;
  blob: Blob;
  bytes: number;
  at: number;
}

const ask = <T>(r: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  });

const open = (): Promise<IDBDatabase> =>
  new Promise((done, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(FILES, { keyPath: 'sign' });
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  });
/** Closed at once: it ends with its transaction. One kept open is lost when the phone puts the app away. */
const files = async (mode: IDBTransactionMode) => {
  const db = await open();
  const store = db.transaction(FILES, mode).objectStore(FILES);
  db.close();
  return store;
};

const nameOf = (account: string, sign: string) => `${account}/${sign}`;

/** Null: not kept, or this device keeps nothing. */
export async function keptFile(sign: string): Promise<Blob | null> {
  const me = deviceAccount();
  if (!me) return null;
  try {
    return ((await ask((await files('readonly')).get(nameOf(me, sign)))) as Kept | undefined)?.blob ?? null;
  } catch {
    return null;
  }
}

/** `account`: who it was made for; signed out since, it is not kept. The oldest go when there is too much. A device that can't keep it keeps it for this visit only (mix.ts). */
export async function keepFile(sign: string, blob: Blob, account: string | null | undefined): Promise<void> {
  if (!account) return;
  const name = nameOf(account, sign);
  try {
    const to = await files('readwrite');
    // Asked last: a sign-out's removal comes after what is written before it.
    if (deviceAccount() !== account) return;
    await ask(to.put({ sign: name, blob, bytes: blob.size, at: Date.now() } satisfies Kept));
    const all = (await ask((await files('readonly')).getAll())) as Kept[];
    let total = 0;
    const gone = all.sort((a, b) => b.at - a.at).filter((x) => (total += x.bytes) > MOST && x.sign !== name);
    if (!gone.length) return;
    const store = await files('readwrite');
    for (const x of gone) store.delete(x.sign);
  } catch {
    // Full, or no store here.
  }
}

/** Those of whoever isn't signed in go (`me`: who is, if known). True when none of them is left. */
export async function clearMadeFiles(me?: string | null): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return true;
  try {
    for (const name of await ask((await files('readonly')).getAllKeys())) {
      // Asked each time: somebody may be coming in meanwhile.
      if ([me, deviceAccount()].some((who) => who && String(name).startsWith(nameOf(who, '')))) continue;
      await ask((await files('readwrite')).delete(name));
    }
    return true;
  } catch {
    return false;
  }
}

/** The room the signed-in account’s made files take, in bytes. */
export async function madeSpace(): Promise<number> {
  const me = deviceAccount();
  if (!me || typeof indexedDB === 'undefined') return 0;
  try {
    const all = (await ask((await files('readonly')).getAll())) as Kept[];
    return all.filter((x) => x.sign.startsWith(nameOf(me, ''))).reduce((n, x) => n + x.bytes, 0);
  } catch {
    return 0;
  }
}

/** All of them go (Settings, "remove the downloads"): made again when a song needs one. */
export async function removeMadeFiles(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await ask((await files('readwrite')).clear()).catch(() => undefined);
}
