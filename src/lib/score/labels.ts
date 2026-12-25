/** Chord names as BandWith writes them, for the engraver: a score and a chart spell the same chord the same way. */
import { chordLabel } from '../ireal';
import { KIND } from '../musicxml';

/** Engraver's chord kind (the MusicXML kind without hyphens) → what follows the root ("m7", "maj7"). */
export function engraverChordNames(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [kind, quality] of KIND) {
    const label = chordLabel(`C${quality}`).slice(1);
    if (label) out[kind.replace(/-/g, '')] = label;
  }
  return out;
}

/** Its ready-made names that are not ours: "7sus4" is "7sus" on a chart. */
export const engraverRenames = (): Record<string, string> => ({ '7sus4': chordLabel('C7sus').slice(1), mi69: 'm69' });
