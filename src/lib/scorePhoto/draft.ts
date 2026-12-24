/**
 * The work in progress, on this device only: the straightened pages, what was
 * read and how far the person got with checking. So a phone call, an app
 * update or two days in between lose nothing.
 *
 * Private: one draft per account and song, never uploaded from here, gone when
 * the score is accepted or discarded, at sign-out, and after two days whatever
 * happens (the server forgets its readings after the same time).
 */
import type { PageReading } from './format';
import type { CheckState } from './edit';

export const DRAFT_HOURS = 48;
const DRAFT_MS = DRAFT_HOURS * 3600_000;
const DB = 'bw-score-photo';
const STORE = 'drafts';
/** When the first draft is due to go; not there at all when there is none, so a start without drafts never opens the database. */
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

/** Pages sent to the server together, by their ids: page 1 of the job is the first one. */
export interface Job {
  id: string;
  pages: string[];
}

export interface Draft {
  /** First kept: the two days count from here. */
  startedAt: number;
  pages: DraftPage[];
  rights: boolean;
  jobs: Job[];
  /** What was read, by page id: a page that stays is never read (and paid) again. */
  results: Record<string, PageResult>;
  check: Omit<CheckState, 'past'> | null;
}

export type Loaded = { state: 'found'; draft: Draft } | { state: 'none' } | { state: 'error' };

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
/** Goes up at every sign-out: a screen that was open before it keeps nothing after it. */
let wipes = 0;

const remove = async (key: string) => {
  await store('readwrite', (s) => s.delete(key));
  if (!(await store('readonly', (s) => s.getAllKeys())).length) mark(null);
};
const isDue = (d: Draft, now: number) => !(now - d.startedAt < DRAFT_MS && d.startedAt <= now + 60_000);

export interface DraftBox {
  /** What this account left unfinished for this song. 'error': there may be something, it can't be read now. */
  load(now?: number): Promise<Loaded>;
  /** False when the device wouldn't keep it (private window, disk full): the work goes on, only not across a restart. */
  save(draft: Draft): Promise<boolean>;
  drop(): Promise<void>;
}

/** The place of one account's work on one song (its id; the title when it has none). */
export function draftBox(owner: string, bandId: string, song: string): DraftBox {
  const key = JSON.stringify([owner, bandId, song]);
  const since = wipes;
  return {
    async load(now = Date.now()) {
      if (marked() === null) return { state: 'none' };
      try {
        return await inLine(async (): Promise<Loaded> => {
          const d = await store('readonly', (s) => s.get(key) as IDBRequest<Draft | undefined>);
          if (!d) return { state: 'none' };
          if (!isDue(d, now)) return { state: 'found', draft: d };
          await remove(key);
          return { state: 'none' };
        });
      } catch {
        return { state: 'error' };
      }
    },
    async save(draft) {
      try {
        return await inLine(async () => {
          if (since !== wipes) return false;
          mark(Math.min(marked() ?? Infinity, draft.startedAt + DRAFT_MS));
          await store('readwrite', (s) => s.put(draft, key));
          return true;
        });
      } catch {
        return false;
      }
    },
    async drop() {
      if (marked() === null) return;
      await inLine(() => remove(key)).catch(() => undefined);
    },
  };
}

/** Sign-out: every photo on this device goes, whoever took it. */
export async function clearScorePhotos(): Promise<void> {
  wipes++;
  await inLine(async () => {
    if (marked() === null) return;
    await store('readwrite', (s) => s.clear());
    mark(null);
  });
}

/** At the app's start: photos nobody came back for go after their two days. */
export async function clearOldScorePhotos(now = Date.now()): Promise<void> {
  const until = marked();
  if (until === null || now < until) return;
  await inLine(async () => {
    let next = Infinity;
    for (const key of await store('readonly', (s) => s.getAllKeys())) {
      const d = await store('readonly', (s) => s.get(key) as IDBRequest<Draft | undefined>);
      if (!d) continue;
      if (isDue(d, now)) await store('readwrite', (s) => s.delete(key));
      else next = Math.min(next, d.startedAt + DRAFT_MS);
    }
    mark(next === Infinity ? null : next);
  }).catch(() => undefined);
}
