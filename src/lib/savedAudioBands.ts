/**
 * Which bands a recording saved on this device came from (regiaAudio.ts keeps the files under a
 * fingerprint of their link, which says nothing of it), so they go with the band when I leave it
 * (offline/leftBands.ts). A list per account: a change of role keeps it, a sign-out takes it.
 */
import { getCacheKey, getOfflineItemStrict, SAVED_AUDIO_BANDS_KEY, setOfflineItem } from './offline/storage';
import { sessionUserId } from './sessionUser';

export type AudioBands = Record<string, string[]>;
const keyOf = (userId: string) => getCacheKey(userId, 'global', SAVED_AUDIO_BANDS_KEY);

/** Throws when it can't be read: nothing is decided, or written over, on a guess. */
export const savedAudioBands = async (userId: string): Promise<AudioBands> => (await getOfflineItemStrict<AudioBands>(keyOf(userId))) ?? {};

/** One change after the other: each starts from what the one before wrote. */
let last: Promise<unknown> = Promise.resolve();
export const changeAudioBands = (userId: string, change: (all: AudioBands) => void): Promise<void> => {
  const run = last.then(async () => {
    const all = await savedAudioBands(userId);
    const before = JSON.stringify(all);
    change(all);
    if (JSON.stringify(all) !== before) await setOfflineItem(keyOf(userId), all);
  });
  last = run.catch(() => undefined);
  return run;
};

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
