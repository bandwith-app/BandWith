/**
 * Before a counted-in Play on Android: how much earlier the file is told to play on the output in use (trackStart).
 * Learnt from the Plays themselves: nothing sounds, not even an empty file, unless somebody pressed for it.
 */
import { currentAudioOutput, onAudioOutputChange, type AudioOutput } from './audioOutput';
import { noteKnown } from './trackStatus';
import { countedLead, leadOf, startsKnown, startsLate, startsOn } from './trackStart';

const take = (o: AudioOutput | null) => startsOn(o ? `${o.kind}:${o.name}` : 'default');
const lookNow = async () => take(await currentAudioOutput().catch(() => null));

/** While a screen that plays is up: a start is read and learned for the output the sound goes to. */
export function followStartOutput(): () => void {
  if (!startsLate()) return () => {};
  void lookNow();
  return onAudioOutputChange(take);
}

/** How much before its moment the file is told to play: with a count being said, as decided with it. */
export async function startLead(): Promise<number> {
  if (!startsLate()) return 0;
  await lookNow();
  if (import.meta.env.VITE_TRACK_STATUS === '1') noteKnown(startsKnown());
  return countedLead() ?? leadOf() ?? 0;
}
