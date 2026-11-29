/**
 * The built-in song list (src/app/data/repertoire-songs.ts) as a typeahead
 * (P5, 28 Nov): it suggests a title and artist while you type and fills
 * genre and duration when you pick one. Nothing goes into the library until
 * the song is saved. The list is loaded on first use (its own chunk).
 */
import type { RepertoireSeedSong } from '@/app/data/repertoire-songs';

export type CatalogSong = Pick<RepertoireSeedSong, 'title' | 'artist' | 'genre' | 'duration_seconds'>;

let loading: Promise<CatalogSong[]> | null = null;

/** The list, loaded once. */
export function loadCatalog(): Promise<CatalogSong[]> {
  if (!loading) {
    loading = import('@/app/data/repertoire-songs')
      .then((m) => m.REPERTOIRE_SONGS.map(({ title, artist, genre, duration_seconds }) => ({ title, artist, genre, duration_seconds })))
      .catch((e) => {
        loading = null; // offline on first use: try again next time
        throw e;
      });
  }
  return loading;
}

/** Lower case, no accents, "&" as "and", punctuation as spaces. */
export const normalizeSongText = (s: string): string =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const catalogKey = (s: Pick<CatalogSong, 'title' | 'artist'>) => `${normalizeSongText(s.title)}|${normalizeSongText(s.artist)}`;

const words = (s: string) => (s ? s.split(' ') : []);
const allPrefix = (tokens: string[], hay: string[]) => tokens.every((tk) => hay.some((w) => w.startsWith(tk)));

/**
 * Songs matching `query` (2+ letters), best first: the title starts with it,
 * then every word starts a title word, then the artist, then title + artist
 * words together. Ties: the shorter title.
 */
export function searchCatalog(list: CatalogSong[], query: string, limit = 6): CatalogSong[] {
  const q = normalizeSongText(query);
  if (q.replace(/ /g, '').length < 2) return [];
  const tokens = words(q);
  const scored: { s: CatalogSong; score: number; len: number }[] = [];
  const seen = new Set<string>();
  for (const s of list) {
    const title = normalizeSongText(s.title);
    const artist = normalizeSongText(s.artist);
    const tw = words(title);
    const aw = words(artist);
    let score = -1;
    if (title.startsWith(q)) score = 0;
    else if (allPrefix(tokens, tw)) score = 1;
    else if (artist.startsWith(q)) score = 2;
    else if (allPrefix(tokens, aw)) score = 3;
    else if (allPrefix(tokens, [...tw, ...aw])) score = 4;
    if (score < 0) continue;
    const key = `${title}|${artist}`;
    if (seen.has(key)) continue;
    seen.add(key);
    scored.push({ s, score, len: title.length });
  }
  scored.sort((a, b) => a.score - b.score || a.len - b.len || a.s.title.localeCompare(b.s.title));
  return scored.slice(0, limit).map((x) => x.s);
}
