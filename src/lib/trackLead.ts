/**
 * Before a counted-in Play on Android: how much earlier the file is told to play on the output in use (trackStart).
 * What isn't known of an output is learnt as soon as a screen that plays opens, before anybody presses anything.
 */
import { currentAudioOutput, onAudioOutputChange, type AudioOutput } from './audioOutput';
import { noteKnown } from './trackStatus';
import { countLead, leadOf, needsStarts, rehearse, startsKnown, startsLate, startsOn } from './trackStart';

const LEARN_MS = 1500;

const take = (o: AudioOutput | null) => startsOn(o ? `${o.kind}:${o.name}` : 'default');
const lookNow = async () => take(await currentAudioOutput().catch(() => null));

/** While a screen that plays is up: a start is read and learned for the output the sound goes to. */
export function followStartOutput(): () => void {
  if (!startsLate()) return () => {};
  void lookNow();
  return onAudioOutputChange(take);
}

/** Two starts of `src`, a file with nothing in it, on an output where too little is known. */
export async function learnStart(src: string): Promise<void> {
  await lookNow();
  for (let i = 0; i < 2 && needsStarts(); i++) await rehearse(src, LEARN_MS);
}

/** How much before its moment the file is told to play: with a count being said, what the count was told by. */
export async function startLead(): Promise<number> {
  if (!startsLate()) return 0;
  await lookNow();
  if (import.meta.env.VITE_TRACK_STATUS === '1') noteKnown(startsKnown());
  return countLead() ?? leadOf() ?? 0;
}
