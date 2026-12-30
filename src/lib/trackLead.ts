/**
 * Before a counted-in Play on Android: how much earlier the file is told to play on the output in use (trackStart).
 * Learnt from the Plays themselves: nothing sounds, not even an empty file, unless somebody pressed for it.
 */
import { currentAudioOutput, onAudioOutputChange, type AudioOutput } from './audioOutput';
import { noteKnown } from './trackStatus';
import { countNow, leadOf, startsKnown, startsLate, startsOn } from './trackStart';

/** Known this long before the file is told. */
const TOLD_MS = 40;

const take = (o: AudioOutput | null) => startsOn(o ? `${o.kind}:${o.name}` : 'default');
const lookNow = async () => take(await currentAudioOutput().catch(() => null));

/** While a screen that plays is up: a start is read and learned for the output the sound goes to. */
export function followStartOutput(): () => void {
  if (!startsLate()) return () => {};
  void lookNow();
  return onAudioOutputChange(take);
}

/**
 * How much before its moment the file is told to play (after it: under 0). With a count being said, where that count is
 * heard: `inMs`, how long until the file's moment, is how long there is to wait for it to say so.
 */
export async function startLead(inMs = 0): Promise<number> {
  if (!startsLate()) return 0;
  await lookNow();
  if (import.meta.env.VITE_TRACK_STATUS === '1') noteKnown(startsKnown());
  const count = countNow();
  if (!count) return leadOf() ?? 0;
  const by = inMs - (count.lead ?? leadOf() ?? 0) - TOLD_MS;
  const shift = by > 0 ? await Promise.race([count.shift, new Promise<null>((r) => setTimeout(r, by, null))]) : null;
  // Nothing was known: now the count's own start is, and it goes for the song's too.
  return (count.lead ?? (shift == null ? 0 : (leadOf() ?? 0))) - (shift ?? 0);
}
