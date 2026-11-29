/**
 * Live v2 layout (plan part D, owner 28 Nov: "A con la colonna di B sugli
 * schermi grandi"; iPad portrait rule 28 Nov). The ONE place that decides
 * narrow vs wide: change the rule here, nowhere else.
 *
 * - strip     phones and the closed Duo: A's one-line strip on top, the
 *             labelled transport at the bottom, one Options sheet.
 * - rail      landscape and at least 1000 px wide (iPad landscape), or the
 *             Duo open as a book (left page): B's side rail (setlist with the
 *             start cue under the next song, big NOW / NEXT chord, section map).
 * - topDeck   any portrait tablet (834, 1024 wide): the deck on top (setlist
 *             dots, NOW / NEXT chord, section map, the cue), lyrics full width.
 * - deck      the Duo in Laptop pose: the song on the upright half, the deck
 *             (big chords, setlist, cue) on the flat bottom half.
 *
 * Every layout keeps A's labelled transport (Prev · state · Next · Options).
 */
import type { Posture } from './posture';

export type LiveLayout = 'strip' | 'rail' | 'topDeck' | 'deck';

export interface LiveLayoutInput {
  /** The live screen's size (CSS px). */
  width: number;
  height: number;
  /** usePosture(): only trusted when `detected` (a foldable told us). */
  posture?: Posture;
  detected?: boolean;
}

/** Side rail from this width, landscape only. */
export const RAIL_MIN_WIDTH = 1000;
/** A tablet: the short side at least this wide (phones on their side are ~390–430). */
export const TABLET_MIN_SIDE = 600;
/** Lyrics in two columns from this width (top deck and rail). */
export const TWO_COLUMNS_MIN_WIDTH = 1000;

export function liveLayout({ width, height, posture, detected }: LiveLayoutInput): LiveLayout {
  if (!(width > 0) || !(height > 0)) return 'strip';
  if (detected) {
    if (posture === 'closed') return 'strip';
    if (posture === 'tabletop') return 'deck';
    if (posture === 'book') return 'rail';
  }
  const landscape = width > height;
  if (landscape && width >= RAIL_MIN_WIDTH) return 'rail';
  if (Math.min(width, height) >= TABLET_MIN_SIDE) return landscape ? 'strip' : 'topDeck';
  return 'strip';
}

/** Rail: the music column (beside the rail) reads in two columns from this width. */
export const RAIL_TWO_COLUMNS_MIN = 720;

/**
 * Columns for the lyrics. Top deck: by the screen (one at 834, two from 1000).
 * Rail: by the music column beside it (the Duo's one page stays at one).
 */
export const lyricColumns = (layout: LiveLayout, width: number, musicWidth: number = width): 1 | 2 =>
  layout === 'topDeck' ? (width >= TWO_COLUMNS_MIN_WIDTH ? 2 : 1) : layout === 'rail' ? (musicWidth >= RAIL_TWO_COLUMNS_MIN ? 2 : 1) : 1;
