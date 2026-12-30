import { describe, expect, it } from 'vitest';
import { pastedLyrics, readSongFile } from '../songImport';
import { looksBinary } from '../lrc';
import { decodeSongListBytes, NotTextError, parseSongList } from '../songListImport';
import { validateSongFile } from '../services/songFiles';
import { bandFileProblem } from '../services/bandFiles';
import { readPicked } from '../pages/pick';

const names = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge', intro: 'Intro', outro: 'Outro' } as never;
/** Compressed-looking bytes behind a file's own opening. */
const bytes = (opening: string) => {
  let seed = 7;
  const rest = Array.from({ length: 4000 }, () => (seed = (seed * 1103515245 + 12345) % 2147483648) >> 16 & 255);
  return new Uint8Array([...opening].map((c) => c.charCodeAt(0)).concat(rest));
};
const utf16 = (s: string) => new Uint8Array([0xff, 0xfe, ...[...s].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);

// Walk 11 M3: an mp3 picked as a song list offered "ADD 493 SONGS".
describe('a file that is not text', () => {
  it.each([['an mp3', 'ID3\x04\x00'], ['an mp3 with no tag', '\xff\xfb\x90'], ['a docx or zip', 'PK\x03\x04'], ['a picture', '\x89PNG\r\n'], ['a jpeg', '\xff\xd8\xff\xe0'], ['a pdf', '%PDF-1.7\n']])('%s: refused as a list and as words', async (_k, opening) => {
    expect(() => decodeSongListBytes(bytes(opening).buffer as ArrayBuffer)).toThrow(NotTextError);
    await expect(readSongFile(bytes(opening), 'x.txt', names)).rejects.toThrow('unsupported');
  });

  it('UTF-8, UTF-16 with its mark and old Windows files with accents still read', () => {
    const list = 'Café Lights\nNiño Azul\n';
    const win = new Uint8Array([...'Caf\xe9 Lights\r\nNi\xf1o Azul\r\n\x1a'].map((c) => c.charCodeAt(0)));
    for (const b of [new TextEncoder().encode(list), utf16(list), win]) expect(parseSongList(decodeSongListBytes(b.buffer as ArrayBuffer)).map((s) => s.title)).toEqual(expect.arrayContaining(['Café Lights', 'Niño Azul']));
  });

  it('a stray control character or a Word soft break from a paste is still text', () => {
    expect(looksBinary('Line one\u000bLine two\u0002 and a long enough tail of words')).toBe(false);
  });
});

// Walk 11 M4: an empty file was taken, and Play later said it couldn't.
describe('a file of 0 bytes', () => {
  const empty = (name: string, type: string) => new File([], name, { type });
  it('is refused as a recording, a chart, a band file and a score page', async () => {
    expect(validateSongFile(empty('take.mp3', 'audio/mpeg'))).toBe('take.mp3 is empty.');
    expect(validateSongFile(empty('chart.pdf', 'application/pdf'))).toBe('chart.pdf is empty.');
    expect(bandFileProblem(empty('plot.pdf', 'application/pdf'), (k, v) => k.replace('{name}', String(v?.name)))).toBe('plot.pdf is empty.');
    await expect(readPicked([empty('page.pdf', 'application/pdf')], () => {})).rejects.toThrow('page.pdf is empty.');
  });
});

// Walk 11, suspected: header lines of a plain text file were kept as sung lines.
describe('a sheet header above the words', () => {
  const sheet = 'Title: Paper Boats\nArtist: The Lanterns\nKey: G\nTempo: 92\n\n[G]First line here\nTell me: where did you go';
  it('is read for what it says, pasted or from a .txt, and is not sung', async () => {
    for (const got of [pastedLyrics(sheet, names), await readSongFile(new TextEncoder().encode(sheet), 'a.txt', names)]) {
      expect(got).toMatchObject({ title: 'Paper Boats', artist: 'The Lanterns', key: 'G', bpm: 92 });
      expect(got.lyrics).toBe('[G]First line here\nTell me: where did you go');
    }
  });

  it.each(['Key: the door is under the stair\nAnd no one knows', 'Song: sing it to me\nOne more time', 'First line\nKey: G\nLast line'])('a line that is sung stays: %s', (words) => {
    expect(pastedLyrics(words, names).lyrics).toContain(words.split('\n')[0]);
    expect(pastedLyrics(words, names).lyrics!.split('\n')).toHaveLength(words.split('\n').length);
  });
});

// Second round: what a person can type is never refused.
describe('words that open like a file', () => {
  it.each(['RIFF 1:\nE  G  A\n\nsome invented words here', 'RIFF\nE5 G5\n\nwords of my own', 'RIFF RAFF\nPaper Kites\nLow Tide\n', 'RIFF two\nWAVE goodbye', 'ID3 is not this', 'OggS and fLaC\nGIF89a', '%PDF- my song', '%PDF-1.7 is my song', 'PK for short'])('%j', async (text) => {
    expect(looksBinary(text)).toBe(false);
    expect(() => decodeSongListBytes(new TextEncoder().encode(text).buffer as ArrayBuffer)).not.toThrow();
    await expect(readSongFile(new TextEncoder().encode(text), 'x.txt', names)).resolves.toBeTruthy();
  });

  it.each([['a wav', 'RIFF\x24\x08\x01\x00WAVEfmt \x10\x00\x00\x00'], ['a webp', 'RIFF\x24\x08\x01\x00WEBPVP8 ']])('%s is still refused', (_k, opening) => {
    expect(() => decodeSongListBytes(bytes(opening).buffer as ArrayBuffer)).toThrow(NotTextError);
  });

  it('NUL bytes only at the end of a list are padding', () => {
    const got = decodeSongListBytes(new TextEncoder().encode('Alpha\nBeta\nGamma\n' + '\0'.repeat(200)).buffer as ArrayBuffer);
    expect(parseSongList(got).map((x) => x.title)).toEqual(['Alpha', 'Beta', 'Gamma']);
  });
});

// Header lines are facts only when that is sure.
describe('lines at the top that look like a header', () => {
  const read = (text: string) => readSongFile(new TextEncoder().encode(text), 'x.txt', names);

  it.each([
    'Artist: you paint the sky\nSong: you sing the rain\nthen we go',
    'Artist: You paint the sky\nSong: You sing the rain\nThen we go',
    'Song: a little one for you\n\nwalking on the invented shore',
    'Song: You Are The One I Wait For\n\nwalking on the invented shore',
    'Artist: you paint the sky\n\nSong of mine',
  ])('%j: all words', async (text) => {
    const got = await read(text);
    expect(got.title).toBeUndefined();
    expect(got.artist).toBeUndefined();
    expect(got.leftOut).toBeUndefined();
    expect(got.lyrics).toContain(text.split('\n')[0]);
    expect(pastedLyrics(text, names).lyrics).toContain(text.split('\n')[0]);
  });

  it('a plain header: title and artist taken', async () => {
    const got = await read('Title: Harbor\nArtist: The Invented Kites\n\nfirst invented line');
    expect(got).toMatchObject({ title: 'Harbor', artist: 'The Invented Kites', lyrics: 'first invented line', leftOut: ['Title: Harbor', 'Artist: The Invented Kites'] });
  });

  it('a tempo the app does not take is not a tempo; "am" is Am', async () => {
    const got = await read('Tempo: 999\nKey: am\n\ninvented words');
    expect(got.bpm).toBeUndefined();
    expect(got.key).toBe('Am');
    expect((await read('Key: bb minor\nBPM: 40\n\nwords')).key).toBe('Bbm');
    expect((await read('Key: G\nBPM: 40\n\nwords')).bpm).toBe(40);
    expect((await read('Key: G\nBPM: 241\n\nwords')).bpm).toBeUndefined();
  });
});

describe('a sheet written all in capitals', () => {
  const key = async (line: string) => (await readSongFile(new TextEncoder().encode(`${line}\n\nwords of mine`), 'x.txt', names)).key;
  it.each([['KEY: AM', 'Am'], ['KEY: BBM', 'Bbm'], ['KEY: C MAJ', 'C'], ['KEY: E MIN', 'Em'], ['Key: AM', 'A'], ['Key: am', 'Am']])('%s is %s', async (line, want) => {
    expect(await key(line)).toBe(want);
  });
});
