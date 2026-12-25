/**
 * What a notification about a song or a setlist lights in the Repertoire
 * (release 1.0.37; the ask itself: spotlight.ts).
 */
import { lightSpot } from '@/lib/spotlight';

/** Lights them with the outline around them (spotlight.css): their words start at their very edge. */
export function lightAround(els: readonly HTMLElement[]) {
  els.forEach((el) => {
    el.dataset.spotAround = '';
  });
  lightSpot(els);
}

/** A part of the song page. */
export type SongPart = 'title' | 'details' | 'notes' | 'words' | 'files';

/** bw_notify_song_updated's fields. */
const PART_OF: Record<string, SongPart> = {
  title: 'title',
  artist: 'title',
  genres: 'title',
  key: 'details',
  tempo: 'details',
  duration: 'details',
  notes: 'notes',
  lyrics: 'words',
  chords: 'words',
  // A part of its digital score (320).
  score: 'words',
  media: 'files',
};

/** The parts of the page to light, down the page (none known: the title). */
export function songPartsOf(fields: readonly string[] | undefined): SongPart[] {
  const parts = new Set((fields ?? []).map((f) => PART_OF[f]));
  const found = (['title', 'details', 'notes', 'words', 'files'] as const).filter((p) => parts.has(p));
  return found.length ? found : ['title'];
}

/**
 * The rows of the songs just added: the save keeps the rows that stay (188), so the
 * `added` newest are the new ones. Empty when they can't be told apart.
 */
export function newestRows(rows: readonly { id?: string | null; created_at?: string | null }[], added: number | undefined): string[] {
  if (!added || added < 1 || added >= rows.length) return [];
  const dated = rows
    .map((r) => ({ id: r.id, at: Date.parse(r.created_at ?? '') }))
    .filter((r): r is { id: string; at: number } => !!r.id && Number.isFinite(r.at))
    .sort((a, b) => b.at - a.at);
  if (dated.length !== rows.length) return [];
  const picked = dated.slice(0, added);
  // As old as one left out: not a row of that save.
  const cut = dated[added].at;
  return picked.filter((r) => r.at > cut).map((r) => r.id);
}
