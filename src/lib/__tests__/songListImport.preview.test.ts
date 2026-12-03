import { describe, it, expect } from 'vitest';
import { analyzeSongList, decodeSongListBytes, rtfToText } from '@/lib/songListImport';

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
    const txt = ['Setlist', 'Set 1:', 'Superstition', 'a', 'b', '-', '•', '7', '', 'SET 2', 'Encore', 'Valerie', '1999'].join('\n');
    const r = analyzeSongList(txt);
    expect(titles(r)).toEqual(['Superstition', 'Valerie', '1999']);
    expect(r.skipped).toEqual(['Setlist', 'Set 1:', 'a', 'b', '-', '•', '7', 'SET 2', 'Encore']);
  });

  // Hub review #447: "22" (Taylor Swift) and "17" are songs. A lone number is
  // a list mark only when the list numbers its songs on lines of their own.
  it('keeps two-digit titles like "22" and "17"', () => {
    const r = analyzeSongList(['Superstition', '22', 'Valerie', '17', '1999'].join('\n'));
    expect(titles(r)).toEqual(['Superstition', '22', 'Valerie', '17', '1999']);
    expect(r.skipped).toEqual([]);
  });

  it('drops the numbers of a list numbered on lines of their own', () => {
    const lines = ['Superstition', 'Valerie', 'September', 'Hallelujah', 'Creep', 'Yesterday', 'Imagine', 'Wonderwall', 'Hotel California', 'Respect', 'Africa', 'Jolene'];
    const r = analyzeSongList(lines.flatMap((t, i) => [`${i + 1}`, t]).join('\n'));
    expect(titles(r)).toEqual(lines);
    expect(r.skipped).toEqual(lines.map((_, i) => `${i + 1}`));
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

  // Hub review #447: \ucN says how many fallback characters follow each \uN
  // (1 when not given). TextEdit writes \uc0: none, the next letter is text.
  it('TextEdit \\uc0: the letter after \\uN is text, not a fallback', () => {
    expect(rtfToText('{\\rtf1\\uc0 Don\\uc0\\u8217 t Stop\\par}')).toBe('Don’t Stop\n');
    expect(rtfToText('{\\rtf1\\uc0 Caf\\u233 \\par}')).toBe('Café\n');
  });

  it('Word \\uc1: skips exactly one fallback, \\\'hh counting as one', () => {
    expect(rtfToText("{\\rtf1\\uc1 Don\\u8217\\'92t Stop\\par}")).toBe('Don’t Stop\n');
    expect(rtfToText('{\\rtf1\\uc1 Caf\\u233?s\\par}')).toBe('Cafés\n');
    // No \\uc at all: the RTF default is 1.
    expect(rtfToText('{\\rtf1 Caf\\u233?s\\par}')).toBe('Cafés\n');
    expect(rtfToText("{\\rtf1\\uc2 Don\\u8217\\'92\\'92t\\par}")).toBe('Don’t\n');
  });
});
