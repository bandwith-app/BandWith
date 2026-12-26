/**
 * Which bands a recording saved on this device came from (regiaAudio.ts keeps the files under a
 * fingerprint of their link, which says nothing of it), so they go with the band when I leave it
 * (offline/leftBands.ts). A list per account: a change of role keeps it, a sign-out takes it.
 */
import { getCacheKey, getOfflineItemStrict, SAVED_AUDIO_BANDS_KEY, setOfflineItem } from './offline/storage';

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

export const noteAudioBand = (userId: string, ref: string, bandId: string): Promise<void> =>
  changeAudioBands(userId, (all) => {
    all[ref] = [...new Set([...(all[ref] ?? []), bandId])];
  });
