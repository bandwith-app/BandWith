/**
 * Which bands a recording saved on this device came from (regiaAudio.ts keeps the files under a
 * fingerprint of their link, which says nothing of it), so they go with the band when I leave it
 * (offline/leftBands.ts). A list per account: a change of role keeps it, a sign-out takes it.
 */
import { getCacheKey, getOfflineItemStrict, REPLACED_AUDIO_KEY, SAVED_AUDIO_BANDS_KEY, setOfflineItem } from './offline/storage';
import { sessionUserId } from './sessionUser';

export type AudioBands = Record<string, string[]>;
const keyOf = (userId: string) => getCacheKey(userId, 'global', SAVED_AUDIO_BANDS_KEY);

/** Throws when it can't be read: nothing is decided, or written over, on a guess. */
export const savedAudioBands = async (userId: string): Promise<AudioBands> => (await getOfflineItemStrict<AudioBands>(keyOf(userId))) ?? {};

/**
 * One change after the other: each starts from what the one before wrote. Two tabs of the web app can still
 * cross; what is lost then is a note, and a file with no note stays.
 */
let last: Promise<unknown> = Promise.resolve();
const change = <T extends object>(key: string, read: () => Promise<T>, by: (all: T) => void): Promise<void> => {
  const run = last.then(async () => {
    const all = await read();
    const before = JSON.stringify(all);
    by(all);
    if (JSON.stringify(all) !== before) await setOfflineItem(key, all);
  });
  last = run.catch(() => undefined);
  return run;
};
export const changeAudioBands = (userId: string, by: (all: AudioBands) => void): Promise<void> => change(keyOf(userId), () => savedAudioBands(userId), by);

/**
 * Recordings a band replaced after lending them to a song of mine, for each link: its songs (mine and the
 * band's), the ones before (the last one first) and the new one. The one before plays until the new one is on
 * the device too, and the new one answers for the old in a copy not read again yet (regiaAudio.ts); a link's
 * recordings never play for another song. The old file goes when the new one is here (offline/leftBands.ts).
 */
export type ReplacedAudio = Record<string, { songs: string[]; was: string[]; is: string }>;
const replacedKey = (userId: string) => getCacheKey(userId, 'global', REPLACED_AUDIO_KEY);
export const replacedAudio = async (userId: string): Promise<ReplacedAudio> => {
  const all = await getOfflineItemStrict<ReplacedAudio>(replacedKey(userId));
  return Object.fromEntries(Object.entries(all ?? {}).filter(([, r]) => Array.isArray(r?.was) && Array.isArray(r.songs)));
};
export const changeReplacedAudio = (userId: string, by: (all: ReplacedAudio) => void): Promise<void> => change(replacedKey(userId), () => replacedAudio(userId), by);

export const noteAudioBand = (userId: string, ref: string, bandId: string): Promise<void> => noteAudioBands(userId, [[ref, bandId]]);
export const noteAudioBands = (userId: string, pairs: readonly (readonly [ref: string, bandId: string])[]): Promise<void> =>
  changeAudioBands(userId, (all) => {
    for (const [ref, bandId] of pairs) if (!all[ref]?.includes(bandId)) all[ref] = [...(all[ref] ?? []), bandId];
  });

/** The band whose own folder the file is in; null for a link to somewhere else. */
export const folderOf = (ref: string): string | null => /^sb:\/\/song-files\/([^/]+)\//.exec(ref)?.[1] ?? null;

/** These are on the device and this band plays them (also when another band's download brought them). Never in the way: a failure is a file that stays. */
export async function noteSavedAudio(refs: Iterable<string>, bandId?: string | null): Promise<void> {
  try {
    const pairs = [...refs].flatMap((ref): [string, string][] => [bandId, folderOf(ref)].flatMap((b) => (b ? [[ref, b]] : [])));
    const me = pairs.length ? await sessionUserId() : null;
    if (me) await noteAudioBands(me, pairs);
  } catch {
    /* not noted */
  }
}
