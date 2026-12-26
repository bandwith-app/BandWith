/**
 * One list of songs (Repertoire, "All"): a song I play in two bands, and my own version of it, is one row.
 * Tied by the link my song has with a band's (song_links), else by title and artist. When in doubt, two rows:
 * a song shown twice is a nuisance, two songs shown as one hide one of them.
 */
import type { Song } from '@/lib/services/songs';
import type { SongLink } from '@/lib/services/mySongs';
import { keyText } from '@/lib/ireal';
import { setShift } from '@/lib/songPage/setKeys';

export interface OneSong {
  mine: Song | null;
  /** The bands' own songs, one for each band at most, by the bands' names. */
  bands: Song[];
}
export interface BandSongs {
  id: string;
  name: string;
  songs: Song[];
}

/** Without case, accents and punctuation. A name of signs only stays as it is written. */
const plain = (text: string | null | undefined): string => {
  const raw = (text ?? '').trim().toLowerCase();
  const bare = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’‘`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return bare || raw;
};

/** `All` shows something the other chips don't: two bands, or a band and a song of mine. */
export const hasAll = (bands: number, mine: number): boolean => bands > 1 || (bands === 1 && mine > 0);

export function oneList(mine: Song[], bands: BandSongs[], links: Pick<SongLink, 'song_id' | 'band_id' | 'source_song_id'>[]): OneSong[] {
  /** A row being made: its songs by place (a band's id, or '' for mine). */
  type Row = Map<string, Song>;
  const rowOf = new Map<string, Row>();
  const byId = new Map(bands.flatMap((b) => b.songs.map((s) => [s.id, { band: b.id, song: s }] as const)));
  const everyone = [...mine.map((song) => ({ place: '', song })), ...bands.flatMap((b) => b.songs.map((song) => ({ place: b.id, song })))];

  for (const song of mine) rowOf.set(song.id, new Map([['', song]]));
  for (const l of links) {
    const row = rowOf.get(l.song_id);
    const to = l.source_song_id ? byId.get(l.source_song_id) : undefined;
    if (!row || !to || row.has(to.band) || rowOf.has(to.song.id)) continue;
    row.set(to.band, to.song);
    rowOf.set(to.song.id, row);
  }
  for (const { place, song } of everyone) if (!rowOf.has(song.id)) rowOf.set(song.id, new Map([[place, song]]));

  // By name. With no artist it is that song only if one song has the title.
  const titled = new Map<string, { place: string; song: Song; artist: string }[]>();
  for (const x of everyone) {
    const title = plain(x.song.title);
    if (!title) continue;
    titled.set(title, [...(titled.get(title) ?? []), { ...x, artist: plain(x.song.artist) }]);
  }
  for (const same of titled.values()) {
    const artists = [...new Set(same.map((x) => x.artist).filter(Boolean))];
    if (artists.length < 2) join(same);
    else for (const a of artists) join(same.filter((x) => x.artist === a));
  }
  function join(same: { place: string; song: Song }[]) {
    // Two in one place: nobody knows which of them the others are.
    if (new Set(same.map((x) => x.place)).size < same.length) return;
    const rows = [...new Set(same.map((x) => rowOf.get(x.song.id)!))];
    const places = rows.flatMap((r) => [...r.keys()]);
    if (rows.length < 2 || new Set(places).size < places.length) return;
    const whole: Row = new Map(rows.flatMap((r) => [...r]));
    for (const s of whole.values()) rowOf.set(s.id, whole);
  }

  const order = [...bands].sort((a, b) => a.name.localeCompare(b.name)).map((b) => b.id);
  return [...new Set(rowOf.values())]
    .map((r) => ({ mine: r.get('') ?? null, bands: order.flatMap((id) => r.get(id) ?? []) }))
    .sort((a, b) => (a.mine ?? a.bands[0]).title.localeCompare((b.mine ?? b.bands[0]).title));
}

/** What a row of "All" opens: my version, else the open band's, else the first band's by name. */
export const opens = (row: OneSong, openBandId: string | null | undefined): Song => row.mine ?? row.bands.find((s) => s.band_id === openBandId) ?? row.bands[0];

export const versionsOf = (row: OneSong): Song[] => [...(row.mine ? [row.mine] : []), ...row.bands];
export const rowWith = (rows: OneSong[], songId: string | null | undefined): OneSong | null => rows.find((r) => versionsOf(r).some((s) => s.id === songId)) ?? null;

/**
 * A row's versions in the order they are said, each with the key to say beside it: the same key everywhere
 * once, on the last; else each its own, and one with no key goes last, or it would seem to have the next one's.
 * `own`, on mine: the bands' key, to say how far mine is. Not when they have two: it would be far from neither.
 */
export function keysSaid(row: OneSong): { song: Song; key: string | null; own?: string }[] {
  const bandKeys = row.bands.flatMap((s) => (keyText(s.key ?? undefined) ? [s.key!] : []));
  const own = bandKeys.every((k) => setShift(k, bandKeys[0]) === 0) ? bandKeys[0] : undefined;
  const all = versionsOf(row).map((song) => ({ song, key: keyText(song.key ?? undefined) ? song.key! : null, ...(song === row.mine && own ? { own } : {}) }));
  const said = new Set(all.map((x) => keyText(x.key ?? undefined)));
  // "Suggested" is one band's: beside a key that is everyone's it would seem to be too.
  const onesOwn = row.bands.length > 1 && row.bands.some((s) => s.status === 'suggested');
  if (said.size > 1 || onesOwn) return [...all.filter((x) => x.key), ...all.filter((x) => !x.key)];
  return all.map((x, i) => (i === all.length - 1 ? x : { ...x, key: null }));
}
