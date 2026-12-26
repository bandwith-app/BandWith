/**
 * My version of a song beside a band's: which parts differ, and where the
 * song stands with that band. Three texts are compared: the song as it was
 * when I took it (or when the band last accepted mine), mine now, the band's
 * now. A part both changed is a clash, and someone picks.
 */
import type { Song } from '@/lib/services/songs';
import { stripVoiceMarkers } from '@/lib/voiceParts';

export type SongPart = 'name' | 'words' | 'chart' | 'key' | 'tempo' | 'length' | 'note';

export type SongFields = Partial<{
  [K in 'title' | 'artist' | 'lyrics' | 'key' | 'bpm' | 'time_signature' | 'duration_seconds' | 'notes' | 'chord_chart']: Song[K] | null;
}> & {
  /** What the band wrote on it (333): told with the song, never a part to propose. */
  band_marks?: unknown;
};

/** The columns each part is made of; what a proposal of that part writes. */
export const PART_FIELDS: Record<SongPart, (keyof SongFields)[]> = {
  name: ['title', 'artist'],
  words: ['lyrics'],
  chart: ['chord_chart'],
  key: ['key'],
  tempo: ['bpm', 'time_signature'],
  length: ['duration_seconds'],
  note: ['notes'],
};
export const SONG_PARTS = Object.keys(PART_FIELDS) as SongPart[];

/** Object keys in one order: a chart read back from the server is the same chart. */
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, stable(x)]),
        )
      : v;

const value = (s: SongFields, f: keyof SongFields): string => {
  const v = s[f];
  if (v == null || v === '') return '';
  // Who sings what stays with each band: only the words are compared.
  if (f === 'lyrics') return stripVoiceMarkers(String(v)).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
  return typeof v === 'object' ? JSON.stringify(stable(v)) : String(v).trim();
};

export const samePart = (a: SongFields, b: SongFields, part: SongPart): boolean => PART_FIELDS[part].every((f) => value(a, f) === value(b, f));
export const changedParts = (from: SongFields, to: SongFields): SongPart[] => SONG_PARTS.filter((p) => !samePart(from, to, p));

export interface PartChange {
  part: SongPart;
  /** The band changed this part too, to something else: someone has to pick. */
  clash: boolean;
}

/** What `mine` would change in the band's song `now`, knowing the song both started from. */
export function changesFor(base: SongFields, mine: SongFields, now: SongFields): PartChange[] {
  return SONG_PARTS.filter((p) => !samePart(base, mine, p) && !samePart(mine, now, p)).map((p) => ({ part: p, clash: !samePart(base, now, p) }));
}

/** What the band changed since, that mine doesn't have. */
export const newsFrom = (base: SongFields, mine: SongFields, now: SongFields): PartChange[] => changesFor(base, now, mine);

export const pickParts = (s: SongFields, parts: readonly SongPart[]): SongFields =>
  Object.fromEntries(parts.flatMap((p) => PART_FIELDS[p]).map((f) => [f, s[f] ?? null])) as SongFields;

/** Only what goes to a band. */
export const sharedFields = (s: SongFields): SongFields => pickParts(s, SONG_PARTS);

export type LinkState =
  /** The band has exactly mine because it accepted it. */
  | 'accepted'
  /** Taken from the band, still the same. */
  | 'same'
  /** I changed it; the band has its own. */
  | 'mine'
  | 'waiting'
  | 'declined'
  /** The band changed its song since. */
  | 'news'
  /** A song the band never had: its admins said not this time. */
  | 'refused'
  /** The band's song is gone from its repertoire. */
  | 'gone'
  /** I'm not in that band any more. */
  | 'left';

export interface LinkFacts {
  member: boolean;
  song: SongFields | null;
  base: SongFields;
  mine: SongFields;
  proposal?: { kind?: 'new_song' | 'version'; status: 'pending' | 'accepted' | 'accepted_edited' | 'rejected' | 'withdrawn' } | null;
}

/** One state for a song and a band: the thing that most needs me comes first. */
export function linkState({ member, song, base, mine, proposal }: LinkFacts): LinkState {
  if (!member) return 'left';
  if (proposal?.status === 'pending') return 'waiting';
  if (!song) return proposal?.kind === 'new_song' && proposal.status === 'rejected' ? 'refused' : 'gone';
  if (newsFrom(base, mine, song).length) return 'news';
  const changed = changesFor(base, mine, song).length > 0;
  if (changed) return proposal?.status === 'rejected' ? 'declined' : 'mine';
  return proposal?.status === 'accepted' || proposal?.status === 'accepted_edited' ? 'accepted' : 'same';
}
