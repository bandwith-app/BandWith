/**
 * The plots kept in this browser (localStorage), newest first, and the one you
 * opened from somebody's link (this tab only, until you change it). Nothing is
 * thrown away on its own: when the shelf is full the new plot isn't kept, and
 * the page says so.
 */
import { decode, type PlotSheet } from './model';

export const SHELF = 'bw-stage-plots';
export const SHARED = 'bw-stage-plot-shared';
export const ROOM = 20;
export type Kept = { id: string; at: number; code: string };
export type Box = { get: (k: string) => string | null; set: (k: string, v: string) => boolean };

/** Every plot kept here that still opens. */
export function kept(box: Box): Kept[] {
  try {
    const v: unknown = JSON.parse(box.get(SHELF) ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is Kept => !!x && typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) && Number.isFinite(x.at) && typeof x.code === 'string' && !!decode(x.code)).slice(0, ROOM).sort((a, b) => b.at - a.at);
  } catch { return []; }
}
/** Keeps a plot under its id. Read again each time: another tab may have written meanwhile. */
export function keep(box: Box, id: string, code: string, at: number): 'ok' | 'full' | 'blocked' {
  const rest = kept(box).filter((k) => k.id !== id);
  if (rest.length >= ROOM) return 'full';
  return box.set(SHELF, JSON.stringify([{ id, at, code }, ...rest])) ? 'ok' : 'blocked';
}
export const drop = (box: Box, id: string) => box.set(SHELF, JSON.stringify(kept(box).filter((k) => k.id !== id)));
export const open = (box: Box, id: string): PlotSheet | null => decode(kept(box).find((k) => k.id === id)?.code);
