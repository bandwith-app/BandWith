import { describe, expect, it } from 'vitest';
import { pastedLyrics, readSongFile } from '../songImport';
import { analyzeSongList } from '../songListImport';

// Walk D6: text copied out of a chat. Made-up words and names.
const NAMES = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' };

describe("a chat's marks in pasted words", () => {
  it.each([
    '[12/27/26, 9:14 PM] Marco: ',
    '[27/12/26 21:14:05] Marco Neri: ',
    '[9:14 PM, 12/27/2026] +1 (555) 010-0000: ',
    '12/27/26, 9:14 PM - Marco: ',
    '\u200e[27.12.26, 21:14] Marco: ',
  ])('%j goes', (stamp) => {
    const r = pastedLyrics(`${stamp}Paper lanterns drifting\n${stamp}over the bay`, NAMES);
    expect(r.lyrics).toBe('Paper lanterns drifting\nover the bay');
    expect(r.chat).toBe(true);
  });
  it('stars around a line go, and the line is the section it says', () => {
    const r = pastedLyrics('[12/27/26, 9:14 PM] Marco: *RIT x2*\nPaper lanterns drifting', NAMES);
    expect(r.lyrics).toBe('# RIT x2\nPaper lanterns drifting');
  });
  it('also in a text file', async () => {
    const r = await readSongFile(new TextEncoder().encode('[12/27/26, 9:14 PM] Marco: Paper boats'), 'a.txt', NAMES);
    expect(r.lyrics).toBe('Paper boats');
    expect(r.chat).toBe(true);
  });
  it('leaves words, sections, times and the app’s own bold alone', () => {
    for (const text of ['Marco: come here', '[Verse 1: Ana]\nPaper boats', '**Paper boats**\nover', '2 * 3 * 4\nover']) {
      expect(pastedLyrics(text, NAMES).chat).toBeUndefined();
    }
  });
});

describe("a chat's marks in a song list", () => {
  it('go from the titles, and a song said twice is once', () => {
    const list = analyzeSongList(
      '[12/27/26, 9:14 PM] Marco: Blue Kettle Morning - The Tin Roofs\n[12/27/26, 9:15 PM] Marco: *Gravel Sky*\n2. _Paper Boats_\nblue kettle morning',
    );
    expect(list.songs).toEqual([{ title: 'Blue Kettle Morning', artist: 'The Tin Roofs' }, { title: 'Gravel Sky' }, { title: 'Paper Boats' }]);
    expect(list.chat).toBe(true);
    expect(analyzeSongList('Gravel Sky').chat).toBeUndefined();
  });
});
