/**
 * P5 (28 Nov): the built-in song list is no longer loaded into the library
 * (716 rows made a band's own repertoire unusable): it only suggests titles
 * as you type, and a song is saved only when you save it.
 */
import { describe, it, expect } from 'vitest';
import { searchCatalog, loadCatalog, catalogKey } from '../songCatalog';

describe('songCatalog', () => {
  it('loads the built-in list lazily, once', async () => {
    const a = await loadCatalog();
    const b = await loadCatalog();
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(500);
  });

  it('nothing for an empty or one-letter query', async () => {
    const list = await loadCatalog();
    expect(searchCatalog(list, '')).toEqual([]);
    expect(searchCatalog(list, 's')).toEqual([]);
  });

  it('a title prefix comes first, with artist, genre and duration', async () => {
    const list = await loadCatalog();
    const [first] = searchCatalog(list, 'supersti');
    expect(first).toMatchObject({ title: 'Superstition', artist: 'Stevie Wonder', genre: 'Funk', duration_seconds: 266 });
  });

  it('ignores case, accents and punctuation', async () => {
    const list = await loadCatalog();
    expect(searchCatalog(list, 'DONT STOP BELIEV')[0]?.title).toBe("Don't Stop Believin'");
    expect(searchCatalog(list, 'dont stop believ')[0]?.title).toBe("Don't Stop Believin'");
  });

  it('finds songs by artist, and by title + artist words', async () => {
    const list = await loadCatalog();
    const byArtist = searchCatalog(list, 'stevie wonder', 20);
    expect(byArtist.length).toBeGreaterThan(1);
    expect(byArtist.every((s) => s.artist.includes('Stevie Wonder'))).toBe(true);
    expect(searchCatalog(list, 'valerie winehouse')[0]).toMatchObject({ title: 'Valerie' });
  });

  it('at most `limit` results, no duplicates', async () => {
    const list = await loadCatalog();
    const res = searchCatalog(list, 'lo', 6);
    expect(res.length).toBeLessThanOrEqual(6);
    expect(new Set(res.map(catalogKey)).size).toBe(res.length);
  });
});
