/**
 * The plots kept in this browser (localStorage), newest first, and the one you
 * opened from somebody's link (this tab only, until you change it). Nothing is
 * thrown away on its own: when the shelf is full the new plot isn't kept, and
 * the page says so; an entry this version can't read stays where it is.
 */
import { decode, type PlotSheet } from './model';

export const SHELF = 'bw-stage-plots';
export const SHARED = 'bw-stage-plot-shared';
export const ROOM = 20;
export type Kept = { id: string; at: number; code: string };
export type Box = { get: (k: string) => string | null; set: (k: string, v: string) => boolean };

/** All that is on the shelf, readable or not. */
function all(box: Box): unknown[] {
  try { const v: unknown = JSON.parse(box.get(SHELF) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
const idOf = (x: unknown) => (x as Kept | null)?.id;
const when = (at: unknown) => (typeof at === 'number' && Math.abs(at) <= 8.64e15 ? at : 0);
/** Every plot kept here that still opens. */
export const kept = (box: Box): Kept[] =>
  all(box).filter((x): x is Kept => { const k = x as Kept | null; return !!k && typeof k.id === 'string' && /^[\w-]{1,40}$/.test(k.id) && typeof k.code === 'string' && !!decode(k.code); })
    .map(({ id, at, code }) => ({ id, at: when(at), code })).sort((a, b) => b.at - a.at).slice(0, ROOM);
/** Keeps a plot under its id. Read again each time: another tab may have written meanwhile. */
export function keep(box: Box, id: string, code: string, at: number): 'ok' | 'full' | 'blocked' {
  if (kept(box).filter((k) => k.id !== id).length >= ROOM) return 'full';
  return box.set(SHELF, JSON.stringify([{ id, at, code }, ...all(box).filter((x) => idOf(x) !== id)])) ? 'ok' : 'blocked';
}
export const drop = (box: Box, id: string) => box.set(SHELF, JSON.stringify(all(box).filter((x) => idOf(x) !== id)));
export const open = (box: Box, id: string): PlotSheet | null => decode(kept(box).find((k) => k.id === id)?.code);
