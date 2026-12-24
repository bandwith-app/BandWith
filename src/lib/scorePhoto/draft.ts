/**
 * The work in progress, on this device only: the straightened pages, what was
 * read and how far the person got with checking. So a phone call, an app
 * update or two days in between lose nothing.
 *
 * Private: one draft per account, never uploaded from here, gone when the
 * score is accepted or discarded, at sign-out, and after two days whatever
 * happens (the server forgets its readings after the same time).
 */
import type { PageReading } from './format';
import type { CheckState } from './edit';

export const DRAFT_HOURS = 48;
const DRAFT_MS = DRAFT_HOURS * 3600_000;
const DB = 'bw-score-photo';
const STORE = 'drafts';
/** Says there is something to clear, so a start without any draft never opens the database. */
const MARK = 'bandwith.score_photo.draft';

export interface DraftPage {
  id: string;
  /** The straightened JPEG. Bytes, not a Blob: older WebKit loses stored blobs. */
  jpeg: ArrayBuffer;
  width: number;
  height: number;
  problems: string[];
}

export interface PageResult {
  first: PageReading | null;
  second: PageReading | null;
}

export interface Draft {
  bandId: string;
  songTitle: string;
  /** First kept: the two days count from here. */
  startedAt: number;
  pages: DraftPage[];
  rights: boolean;
  jobId: string | null;
  results: (PageResult | null)[];
  check: Omit<CheckState, 'past'> | null;
}

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function store<R>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
  const db = await open();
  try {
    return await new Promise<R>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      // A write counts only when the whole transaction is in (a full disk refuses after the put).
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? new Error('Not saved'));
      tx.onerror = () => reject(tx.error ?? new Error('Not saved'));
    });
  } finally {
    db.close();
  }
}

const mark = (until: number | null) => {
  try {
    if (until === null) localStorage.removeItem(MARK);
    else localStorage.setItem(MARK, String(until));
  } catch {
    /* storage blocked */
  }
};
const marked = (): number | null => {
  try {
    const v = localStorage.getItem(MARK);
    return v === null ? null : Number(v) || 0;
  } catch {
    // Can't tell: look.
    return 0;
  }
};

/** Writes run one after the other: a late one never brings back a draft that was let go. */
let line: Promise<unknown> = Promise.resolve();
const inLine = <R>(work: () => Promise<R>): Promise<R> => {
  const next = line.then(work, work);
  line = next.catch(() => undefined);
  return next;
};

const sameWork = (d: Draft, bandId: string, songTitle: string) => d.bandId === bandId && d.songTitle === songTitle;

/** What this account left unfinished for this song, or null. Expired work is deleted on the way. */
export async function loadDraft(owner: string, bandId: string, songTitle: string, now = Date.now()): Promise<Draft | null> {
  try {
    return await inLine(async () => {
      const d = (await store('readonly', (s) => s.get(owner) as IDBRequest<Draft | undefined>)) ?? null;
      if (!d) return null;
      if (!(now - d.startedAt < DRAFT_MS && d.startedAt <= now + 60_000)) {
        await store('readwrite', (s) => s.delete(owner));
        mark(null);
        return null;
      }
      return sameWork(d, bandId, songTitle) ? d : null;
    });
  } catch {
    return null;
  }
}

/** False when the device wouldn't keep it (private window, disk full): the work goes on, only not across a restart. */
export async function saveDraft(owner: string, draft: Draft): Promise<boolean> {
  try {
    await inLine(async () => {
      mark(draft.startedAt + DRAFT_MS);
      await store('readwrite', (s) => s.put(draft, owner));
    });
    return true;
  } catch {
    return false;
  }
}

export async function dropDraft(owner: string): Promise<void> {
  await inLine(async () => {
    await store('readwrite', (s) => s.delete(owner));
    mark(null);
  }).catch(() => undefined);
}

/** Sign-out: every photo on this device goes, whoever took it. */
export async function clearScorePhotos(): Promise<void> {
  if (marked() === null) return;
  await inLine(async () => {
    await store('readwrite', (s) => s.clear());
    mark(null);
  });
}

/** At the app's start: photos nobody came back for go after their two days. */
export async function clearOldScorePhotos(now = Date.now()): Promise<void> {
  const until = marked();
  if (until === null || now < until) return;
  await clearScorePhotos().catch(() => undefined);
}
