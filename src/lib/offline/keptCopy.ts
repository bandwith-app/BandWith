import { accountEpoch, deviceAccount } from '../deviceAccount';
import { getCacheKey, getOfflineItem, listOfflineKeys, removeOfflineItem, setOfflineItem } from './storage';
import { getIsNetworkOnline } from './networkState';
import { causeOf, isAnsweredLate, isNoAnswer, isOfflineError, isServerUnreachable } from './networkErrors';

/**
 * The last answer a page had, kept on the device and shown when there is no signal (offline study, Dec 24:
 * the lineup, the rider, the subs, a chat, the gear said "couldn't load" or "nothing yet" though they had
 * just been on screen). One way for all of them: `keptRead` around the read.
 *
 * What comes from the device carries `savedAt` (ms): the page says how old it is ("Saved 7:05 PM"), reads
 * again when the signal is back, and never writes from it. Kept per person and band under the `bw:` keys, so
 * signing out and a role change clear it with the rest (storage.ts), leaving the band too (leftBands.ts).
 */
type Copy<T> = { v: T; at: number };
type Answer = { data: unknown; error: unknown };

/** The read got no answer (or none that says anything about the data): the kept copy may stand in for it. */
export const readUnanswered = (error: unknown): boolean =>
  !getIsNetworkOnline() ||
  isOfflineError(error) ||
  isNoAnswer(error) ||
  isAnsweredLate(error) ||
  isServerUnreachable(error) ||
  // A service passes on the words alone: Safari and the iPhone say "TypeError: …" in the phone's language.
  /(^|: )typeerror: /i.test(String((error as { message?: string } | null)?.message ?? error ?? ''));

/** Not allowed to see it any more. */
const refused = (error: unknown): boolean => causeOf(error)?.code === '42501';

const keyOf = (name: string, bandId: string | null | undefined): string | null => {
  const me = deviceAccount();
  return me ? getCacheKey(me, bandId, `kept:${name}`) : null;
};

/** A page not opened for this long: its copy goes, or a gig a week for years would fill the device. */
export const COPY_MAX_AGE_MS = 60 * 24 * 60 * 60_000;
let tidied: string | null = null;
/** Once per account while the app is open. */
export const tidyCopies = async (now = Date.now()): Promise<void> => {
  const me = deviceAccount();
  if (!me || tidied === me) return;
  tidied = me;
  try {
    for (const key of (await listOfflineKeys(`bw:${me}:`)).filter((k) => k.includes(':kept:'))) {
      const at = (await getOfflineItem<Copy<unknown>>(key))?.at;
      if (typeof at === 'number' && now - at > COPY_MAX_AGE_MS) await removeOfflineItem(key);
    }
  } catch {
    // Next time the app opens.
  }
};

/** What writes a copy goes one after the other: a change is made on the copy as the one before left it. */
const writing = new Map<string, Promise<void>>();
const inTurn = (key: string, write: () => Promise<void>): Promise<void> => {
  const next = (writing.get(key) ?? Promise.resolve()).then(write).catch(() => undefined);
  writing.set(key, next);
  void next.then(() => writing.get(key) === next && writing.delete(key));
  return next;
};

export const keepCopy = async <T>(name: string, bandId: string | null | undefined, value: T, /** Not read now: a change made here on the copy, as old as it was. */ at = Date.now()): Promise<void> => {
  const key = keyOf(name, bandId);
  if (!key) return;
  const epoch = accountEpoch();
  await inTurn(key, async () => {
    if (epoch === accountEpoch()) await setOfflineItem<Copy<T>>(key, { v: value, at });
  });
  void tidyCopies();
};

export const readCopy = async <T>(name: string, bandId: string | null | undefined): Promise<{ value: T; savedAt: number } | null> => {
  const key = keyOf(name, bandId);
  if (!key) return null;
  await writing.get(key);
  const copy = await getOfflineItem<Copy<T>>(key).catch(() => null);
  return copy && typeof copy.at === 'number' && 'v' in copy ? { value: copy.v, savedAt: copy.at } : null;
};

export const dropCopy = async (name: string, bandId: string | null | undefined): Promise<void> => {
  const key = keyOf(name, bandId);
  if (key) await inTurn(key, () => removeOfflineItem(key));
};

/** A read asked before a newer one of the same page answers after it: its older answer isn't kept. */
const answered = new Map<string, number>();
/** The turn of the last read kept. */
const readAt = new Map<string, number>();
let turns = 0;

/**
 * Saved on the server from here: the same goes on the copy, or with no signal the page would show how it was
 * before (final review of 1.2.0). The rest of the copy is as old as it was: so is its time, unless `at` says
 * the whole of it is known now. A read asked before this may not have it: it isn't kept. No copy: nothing to do.
 */
export const changeCopy = async <T>(name: string, bandId: string | null | undefined, change: (was: T) => T, at?: number): Promise<void> => {
  const key = keyOf(name, bandId);
  if (!key) return;
  const epoch = accountEpoch();
  const turn = ++turns;
  answered.set(key, turn);
  const old = () => epoch !== accountEpoch() || (readAt.get(key) ?? 0) > turn;
  await inTurn(key, async () => {
    if (old()) return;
    const copy = await getOfflineItem<Copy<T>>(key);
    if (!copy || typeof copy.at !== 'number' || !('v' in copy) || old()) return;
    await setOfflineItem<Copy<T>>(key, { v: change(copy.v), at: at ?? copy.at });
  });
};

export async function keptRead<R extends Answer>(
  name: string,
  bandId: string | null | undefined,
  read: () => Promise<R>,
  /** The page shows a real answer already (with what was done on it since): a copy would only take it back, so the failure is told instead. */
  shown?: () => boolean,
): Promise<R & { savedAt?: number }> {
  const key = keyOf(name, bandId);
  const epoch = accountEpoch();
  const turn = ++turns;
  let res: R;
  try {
    res = await read();
  } catch (error) {
    if (!key || shown?.() || !readUnanswered(error)) throw error;
    const copy = await readCopy<R['data']>(name, bandId);
    if (!copy || epoch !== accountEpoch()) throw error;
    return { data: copy.value, error: null, savedAt: copy.savedAt } as unknown as R & { savedAt: number };
  }
  // Somebody else is in by now: neither kept nor looked up.
  if (!key || epoch !== accountEpoch()) return res;
  if (!res.error) {
    if (turn >= (answered.get(key) ?? 0)) {
      answered.set(key, turn);
      readAt.set(key, turn);
      void keepCopy(name, bandId, res.data);
    }
    return res;
  }
  if (refused(res.error)) {
    void dropCopy(name, bandId);
    return res;
  }
  if (shown?.() || !readUnanswered(res.error)) return res;
  const copy = await readCopy<R['data']>(name, bandId);
  if (!copy || epoch !== accountEpoch()) return res;
  return { ...res, data: copy.value, error: null, savedAt: copy.savedAt };
}

/** The same after a save that says little of what is stored now: a copy kept here is read again. */
export const renewCopy = async (name: string, bandId: string | null | undefined, read: () => Promise<Answer>): Promise<void> => {
  if (await readCopy(name, bandId)) await keptRead(name, bandId, read).catch(() => undefined);
};
