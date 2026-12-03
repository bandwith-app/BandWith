import { describe, it, expect } from 'vitest';
import { analyzeSongList, decodeSongListBytes } from '@/lib/songListImport';

// Partner 12-02: a .txt list added ~120 songs named "a", "b"… straight into
// the library, with no way back but deleting them one by one. Now: one title
// per real line (never split on spaces), list marks and junk lines dropped,
// songs already in the library left out, and a preview before anything is made.

const titles = (r: ReturnType<typeof analyzeSongList>) => r.songs.map((s) => (s.artist ? `${s.title} | ${s.artist}` : s.title));

describe('analyzeSongList', () => {
  it('one title per line, never split on spaces', () => {
    const r = analyzeSongList('Sweet Child O’ Mine\nFly Me to the Moon\nDon’t Stop Believin’');
    expect(titles(r)).toEqual(['Sweet Child O’ Mine', 'Fly Me to the Moon', 'Don’t Stop Believin’']);
  });

  it('reads bullets, numbers and “Title – Artist”', () => {
    const txt = ['• Superstition – Stevie Wonder', '- Valerie - Amy Winehouse', '* September', '01. Uptown Funk — Mark Ronson', '2) Fly Me to the Moon', '► Hallelujah'].join('\n');
    expect(titles(analyzeSongList(txt))).toEqual([
      'Superstition | Stevie Wonder',
      'Valerie | Amy Winehouse',
      'September',
      'Uptown Funk | Mark Ronson',
      'Fly Me to the Moon',
      'Hallelujah',
    ]);
  });

  it('skips blank, one-letter and junk lines, and says how many', () => {
    const txt = ['Setlist', 'Set 1:', 'Superstition', 'a', 'b', '-', '•', '12', '', 'SET 2', 'Encore', 'Valerie', '1999'].join('\n');
    const r = analyzeSongList(txt);
    expect(titles(r)).toEqual(['Superstition', 'Valerie', '1999']);
    expect(r.skipped).toEqual(['Setlist', 'Set 1:', 'a', 'b', '-', '•', '12', 'SET 2', 'Encore']);
  });

  it('the reported file: one letter or word per line makes no songs out of letters', () => {
    const letters = 'abcdefghijklmnopqrstuvwxyz'.split('').join('\n');
    const r = analyzeSongList(letters);
    expect(r.songs).toEqual([]);
    expect(r.skipped).toHaveLength(26);
  });

  it('flags a list where nearly every line is one word (text broken across lines)', () => {
    const words = 'Hold the line hold the line every light is a letter nobody signs their name'.split(' ').join('\n');
    expect(analyzeSongList(words).oneWordPerLine).toBe(true);
    expect(analyzeSongList('Superstition\nValerie\nSeptember\nHallelujah\nCreep\nYesterday\nImagine\nFly Me to the Moon\nHotel California\nWonderwall').oneWordPerLine).toBe(false);
  });

  it('leaves out songs already in the library (accents, case and punctuation aside)', () => {
    const r = analyzeSongList('dont stop me now - QUEEN\nBohemian Rhapsody - Queen\nCafé del Mar', [
      { title: 'Don’t Stop Me Now', artist: 'Queen' },
      { title: 'Cafe Del Mar', artist: null },
    ]);
    expect(titles(r)).toEqual(['Bohemian Rhapsody | Queen']);
    expect(r.duplicates).toEqual(['dont stop me now', 'Café del Mar']);
  });

  it('a line with no artist matches a library song with the same title, whoever plays it', () => {
    const r = analyzeSongList('Paper Boats\nPaper Boats - Someone Else', [{ title: 'Paper Boats', artist: 'The Demo Band' }]);
    expect(titles(r)).toEqual(['Paper Boats | Someone Else']);
    expect(r.duplicates).toEqual(['Paper Boats']);
  });

  it('a CSV with a header still works', () => {
    expect(titles(analyzeSongList('Title,Artist\nSuperstition,Stevie Wonder\nValerie,Amy Winehouse'))).toEqual([
      'Superstition | Stevie Wonder',
      'Valerie | Amy Winehouse',
    ]);
  });
});

describe('decodeSongListBytes', () => {
  const utf16le = (s: string) => {
    const out = new Uint8Array(2 + s.length * 2);
    out[0] = 0xff;
    out[1] = 0xfe;
    for (let i = 0; i < s.length; i++) {
      out[2 + i * 2] = s.charCodeAt(i) & 0xff;
      out[3 + i * 2] = s.charCodeAt(i) >> 8;
    }
    return out.buffer;
  };

  it('reads UTF-16 text (Windows Notepad “Unicode”, some phone exports)', () => {
    expect(decodeSongListBytes(utf16le('Superstition\r\nValerie\r\n'))).toBe('Superstition\r\nValerie\r\n');
  });

  it('reads UTF-8, with or without a BOM', () => {
    const enc = new TextEncoder();
    expect(decodeSongListBytes(enc.encode('Café del Mar\nVolare').buffer)).toBe('Café del Mar\nVolare');
    expect(decodeSongListBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('Volare')]).buffer)).toBe('Volare');
  });

  it('turns rich text saved as .txt (TextEdit) into its lines, not its codes', () => {
    const rtf = [
      '{\\rtf1\\ansi\\ansicpg1252\\cocoartf2761',
      '{\\fonttbl\\f0\\fswiss\\fcharset0 Helvetica;}',
      '{\\colortbl;\\red255\\green255\\blue255;}',
      '\\pard\\tx566\\pardirnatural\\partightenfactor0',
      '',
      '\\f0\\fs24 \\cf0 Superstition - Stevie Wonder\\',
      'Caf\\\'e9 del Mar\\',
      'Valerie}',
    ].join('\n');
    expect(titles(analyzeSongList(decodeSongListBytes(new TextEncoder().encode(rtf).buffer)))).toEqual([
      'Superstition | Stevie Wonder',
      'Café del Mar',
      'Valerie',
    ]);
  });
});
