import { describe, expect, it } from 'vitest';
import type { Song } from '@/lib/services/songs';
import { hasAll, keysSaid, oneList, opens, rowWith } from '../oneList';

const song = (id: string, band_id: string, title: string, artist = 'Theo Castellan', more: Partial<Song> = {}) => ({ id, band_id, title, artist, ...more }) as Song;
const mine = (id: string, title: string, artist?: string) => song(id, 'me', title, artist);
const link = (song_id: string, band_id: string, source_song_id: string | null) => ({ song_id, band_id, source_song_id });
const bands = (lists: Record<string, Song[]>) => Object.entries(lists).map(([id, songs]) => ({ id, name: { vs: 'Velvet Static', no: 'Night Owls', hh: 'Hudson Horns' }[id] ?? id, songs }));
/** Each row as "mine | the bands' songs", in the order they are listed. */
const shape = (...args: Parameters<typeof oneList>) => oneList(...args).map((r) => [r.mine?.id ?? '-', ...r.bands.map((s) => s.id)].join(' '));

describe('one row for each song', () => {
  it('a song of mine and the ones it is linked to, whatever they are called now', () => {
    expect(shape([mine('m', 'Porch Song (my way)')], bands({ vs: [song('v', 'vs', 'Porch Song')], no: [song('n', 'no', 'Porch Song, slow', 'T. Castellan')] }), [link('m', 'vs', 'v'), link('m', 'no', 'n')])).toEqual(['m n v']);
  });

  it('two bands’ songs with the same title and artist; another artist, or another title, is another song', () => {
    const lists = bands({ vs: [song('v', 'vs', 'Porch Song'), song('v2', 'vs', 'Two Train Town')], no: [song('n', 'no', 'Porch Song'), song('n2', 'no', 'Two Train Town', 'The Lantern Club')] });
    expect(shape([], lists, []).sort()).toEqual(['- n v', '- n2', '- v2']);
  });

  it('case, accents, apostrophes and punctuation are not a difference', () => {
    const lists = bands({ vs: [song('v', 'vs', 'Café, After Hours!', 'June  Calloway')], no: [song('n', 'no', 'CAFE AFTER HOURS', 'June Calloway')], hh: [song('h', 'hh', 'Cafe\u0301 after-hours', 'june calloway')] });
    expect(shape([], lists, [])).toEqual(['- h n v']);
    expect(shape([], bands({ vs: [song('v', 'vs', 'Don’t Wait Up')], no: [song('n', 'no', "Don't wait up")], hh: [song('h', 'hh', 'Dont Wait Up')] }), [])).toEqual(['- h n v']);
  });

  it('other alphabets keep their letters, and a title of signs only is not every such title', () => {
    expect(shape([], bands({ vs: [song('v', 'vs', '東京')], no: [song('n', 'no', '大阪')] }), [])).toHaveLength(2);
    expect(shape([], bands({ vs: [song('v', 'vs', '???')], no: [song('n', 'no', '!!!')] }), [])).toHaveLength(2);
  });

  it('three bands: one row, the bands by name', () => {
    expect(shape([mine('m', 'Porch Song')], bands({ vs: [song('v', 'vs', 'Porch Song')], no: [song('n', 'no', 'Porch Song')], hh: [song('h', 'hh', 'Porch Song')] }), [link('m', 'vs', 'v')])).toEqual(['m h n v']);
  });

  it('with no artist it is that song only when one song has that title', () => {
    expect(shape([], bands({ vs: [song('v', 'vs', 'Intro', '')], no: [song('n', 'no', 'Intro', 'Ida Marsh')] }), [])).toEqual(['- n v']);
    // The same one in two other bands is still one song.
    expect(shape([], bands({ vs: [song('v', 'vs', 'Intro', '')], no: [song('n', 'no', 'Intro', 'Ida Marsh')], hh: [song('h', 'hh', 'Intro', 'Ida Marsh')] }), [])).toEqual(['- h n v']);
    expect(shape([], bands({ vs: [song('v', 'vs', 'Intro', '')], no: [song('n', 'no', 'Intro', 'Ida Marsh')], hh: [song('h', 'hh', 'Intro', 'Nora Whitfield')] }), [])).toHaveLength(3);
    // Nobody wrote an artist anywhere: the title is all there is.
    expect(shape([], bands({ vs: [song('v', 'vs', 'Intro', '')], no: [song('n', 'no', 'Intro', '  ')] }), [])).toEqual(['- n v']);
  });

  it('two songs of the same band are never one, and then nobody knows which of them the other band’s is', () => {
    const lists = bands({ vs: [song('v1', 'vs', 'Porch Song'), song('v2', 'vs', 'Porch Song')], no: [song('n', 'no', 'Porch Song')] });
    expect(shape([], lists, [])).toHaveLength(3);
    // Mine came from one of them: that one, and no other.
    expect(shape([mine('m', 'Porch Song')], lists, [link('m', 'vs', 'v2')]).sort()).toEqual(['- n', '- v1', 'm v2']);
  });

  it('two of mine are never one', () => {
    expect(shape([mine('m1', 'Porch Song'), mine('m2', 'Porch Song')], bands({ vs: [song('v', 'vs', 'Porch Song')] }), [])).toHaveLength(3);
  });

  it('what a link ties is never tied by name to a second song of that band', () => {
    // Mine is linked to VS's "Porch Song, slow"; VS also has a "Porch Song": its own row.
    const lists = bands({ vs: [song('v1', 'vs', 'Porch Song, slow'), song('v2', 'vs', 'Porch Song')] });
    expect(shape([mine('m', 'Porch Song')], lists, [link('m', 'vs', 'v1')]).sort()).toEqual(['- v2', 'm v1']);
  });

  it('a link to a band I left, or to a song that is gone, ties nothing', () => {
    expect(shape([mine('m', 'Porch Song')], bands({ vs: [] }), [link('m', 'old', 'x'), link('m', 'vs', null)])).toEqual(['m']);
  });

  it('is sorted by the title it opens', () => {
    expect(oneList([mine('m', 'Aurora')], bands({ vs: [song('v', 'vs', 'Zephyr'), song('v2', 'vs', 'Élan')] }), [link('m', 'vs', 'v')]).map((r) => (r.mine ?? r.bands[0]).title)).toEqual(['Aurora', 'Élan']);
  });
});

describe('what a row opens', () => {
  const lists = bands({ vs: [song('v', 'vs', 'Porch Song')], no: [song('n', 'no', 'Porch Song')] });
  it('mine when I have one', () => {
    expect(opens(oneList([mine('m', 'Porch Song')], lists, [link('m', 'vs', 'v')])[0], 'vs').id).toBe('m');
  });
  it('else the open band’s, else the first band’s by name', () => {
    const [row] = oneList([], lists, []);
    expect(opens(row, 'vs').id).toBe('v');
    expect(opens(row, 'hh').id).toBe('n');
    expect(opens(row, null).id).toBe('n');
  });
  it('the row of a song, from any of its versions', () => {
    const rows = oneList([mine('m', 'Porch Song')], lists, [link('m', 'vs', 'v')]);
    for (const id of ['m', 'v', 'n']) expect(rowWith(rows, id)).toBe(rows[0]);
    expect(rowWith(rows, 'x')).toBeNull();
  });
});

describe('when "All" is worth a chip', () => {
  it('two bands, or a band and a song of mine; never with one place only', () => {
    expect(hasAll(2, 0)).toBe(true);
    expect(hasAll(1, 1)).toBe(true);
    expect(hasAll(1, 0)).toBe(false);
    expect(hasAll(0, 5)).toBe(false);
  });
});

describe('the bands’ key beside mine', () => {
  const said = (vs: string, no: string) => keysSaid(oneList([song('m', 'me', 'Porch Song', 'Theo Castellan', { key: 'D' })], bands({ vs: [song('v', 'vs', 'Porch Song', 'Theo Castellan', { key: vs })], no: [song('n', 'no', 'Porch Song', 'Theo Castellan', { key: no })] }), [link('m', 'vs', 'v')])[0]).find((x) => x.song.id === 'm')?.own;
  it('one key for all of them, however it is written; C and Am are two', () => {
    expect(said('A#', 'Bb')).toBeTruthy();
    expect(said('C', 'Am')).toBeUndefined();
  });
});
