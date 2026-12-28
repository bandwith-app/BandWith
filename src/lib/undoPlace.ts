/**
 * What the band leaves when the leader changes song, so that Undo puts it back where it was: the song, its
 * place, and still playing if it was playing (the walk of Dec 27, E2: Undo brought back the song and left
 * everybody's lines, chords and recording stopped).
 *
 * The place is certain only when this phone started the song: its playhead is written on this phone's clock,
 * so the same one said again finds the song where the band would be by now, on every phone (an app from before
 * reads it as any playhead). The recording follows it (useStageRegia). A count cut short is not started again,
 * nobody could come in on it; a playhead on another phone's clock isn't either. Then only the song comes back,
 * and the screen says so: nothing ever plays by itself on a guess.
 *
 * Pure: no React, no channel.
 */
import { undoLive, startUndo, type SwipeUndo } from './swipeNav';
import { inPlace, playheadAt, stopPlayhead, type PlayheadState, type Timeline } from './playhead';

export type UndoPlace =
  /** Nothing was playing: the song is all there is. */
  | { kind: 'still' }
  /** Playing or paused, and where is known. */
  | { kind: 'place'; head: PlayheadState; timeline: Timeline | null }
  /** It was playing (or counted in), and where it would be now isn't known. */
  | { kind: 'lost' };

export interface LiveUndo extends SwipeUndo {
  /** The setlist row of the song left: its number may change meanwhile. */
  row?: string | null;
  left: UndoPlace;
}

export function placeLeft(o: { row: string | null; head: PlayheadState | null | undefined; mine: boolean; counting: boolean; timeline: Timeline | null; now: number }): UndoPlace {
  const { head, counting, timeline, now } = o;
  const here = head && inPlace(head) && head.songId === o.row ? head : null;
  if (!here) return { kind: counting ? 'lost' : 'still' };
  if (timeline && here.on && playheadAt(timeline, here, now, 0).done) return { kind: 'still' };
  if (!o.mine) return { kind: 'lost' };
  if (here.paused) return { kind: 'place', head: here, timeline };
  if (counting || now < here.startAt) {
    // Resume, counted in: it was paused at that bar, and that is certain.
    return here.bar > 0 ? { kind: 'place', head: { ...stopPlayhead(here), hold: here.hold, paused: true }, timeline } : { kind: 'lost' };
  }
  return { kind: 'place', head: here, timeline };
}

/** The playhead to say again now, null when only the song comes back (it ended meanwhile, or nothing played). */
export function placeBack(left: UndoPlace, now: number): PlayheadState | null {
  if (left.kind !== 'place') return null;
  if (left.head.on && left.timeline && playheadAt(left.timeline, left.head, now, 0).done) return null;
  return left.head;
}

/**
 * The leader moved from `from` to `to`. A second move while the first can still be undone (the two taps of a
 * nervous thumb on Next) keeps the way back to the song that was playing, not to the one in between.
 */
export function moved(prev: LiveUndo | null, move: { from: number; to: number; row: string | null; left: UndoPlace }, now: number): LiveUndo {
  const next = { ...startUndo(move.from, move.to, now), row: move.row, left: move.left };
  if (!undoLive(prev, now, move.from) || prev.left.kind === 'still' || move.left.kind !== 'still' || prev.from === move.to) return next;
  return { ...next, from: prev.from, row: prev.row, left: prev.left };
}
