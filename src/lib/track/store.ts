/** The made files (another key, or the click on the right), kept on the device so a whole setlist is ready before Play. */
const DB = 'bw-track-made';
const FILES = 'files';
/** Sixteen bit stereo is 10 MB a minute: a long setlist, and the one before it. */
const MOST = 1_200_000_000;

interface Kept {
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

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((done, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(FILES, { keyPath: 'sign' });
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  }).catch((e) => {
    db = null;
    throw e;
  });
  return db;
}
const files = async (mode: IDBTransactionMode) => (await open()).transaction(FILES, mode).objectStore(FILES);

/** Null: not kept, or this device keeps nothing. */
export async function keptFile(sign: string): Promise<Blob | null> {
  try {
    return ((await ask((await files('readonly')).get(sign))) as Kept | undefined)?.blob ?? null;
  } catch {
    return null;
  }
}

/** They go with the recordings saved here: at sign-out, and when those are removed. */
export async function clearMadeFiles(): Promise<void> {
  try {
    await ask((await files('readwrite')).clear());
  } catch {
    // No store here: nothing is kept.
  }
}

/** The oldest go when there is too much. A device that can't keep it keeps it for this visit only (mix.ts). */
export async function keepFile(sign: string, blob: Blob): Promise<void> {
  try {
    await ask((await files('readwrite')).put({ sign, blob, bytes: blob.size, at: Date.now() } satisfies Kept));
    const all = (await ask((await files('readonly')).getAll())) as Kept[];
    let total = 0;
    const gone = all.sort((a, b) => b.at - a.at).filter((x) => (total += x.bytes) > MOST && x.sign !== sign);
    if (!gone.length) return;
    const store = await files('readwrite');
    for (const x of gone) store.delete(x.sign);
  } catch {
    // Full, or no store here.
  }
}
