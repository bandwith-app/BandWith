import { describe, expect, it } from 'vitest';
import { cleanPastedLyrics, nameSections } from '../lyricsClean';
import { lyricsSearchUrl } from '../lyricsSearch';
import { keepsOwnApp } from '../openLink';
import { normalizeLyrics } from '../songFormat';
import { pastedLyrics } from '../songImport';

// Made-up words only: no real song.
const NAMES = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' };
const SONG = { title: 'Paper Boats', artist: 'The Test Band' };

describe('Find lyrics', () => {
  it('searches the web for title and artist, in the in-app browser, and names no site of lyrics', () => {
    const url = new URL(lyricsSearchUrl(' Paper Boats & Co ', 'The Test Band'));
    expect(url.searchParams.get('q')).toBe('Paper Boats & Co The Test Band lyrics');
    expect(new URL(lyricsSearchUrl('Paper Boats', null)).searchParams.get('q')).toBe('Paper Boats lyrics');
    expect(keepsOwnApp(url.href)).toBe(false);
  });
});

describe('what the page leaves around the words', () => {
  it('goes, and is told', () => {
    const page = [
      '12 ContributorsTranslationsPaper Boats Lyrics',
      '[Verse 1: Ana & Leo]',
      'Paper boats on a rainy street',
      'Sailing slow on tired feet',
      'You might also like[Chorus]',
      'Float away, float away',
      'See The Test Band Live',
      'Get tickets as low as $37',
      'Writer(s): Ana Test, Leo Test',
      'https://example.com/paper-boats',
      'Till the morning light34Embed',
    ].join('\n');
    const { text, removed } = cleanPastedLyrics(page, SONG);
    expect(text).toBe(
      ['[Verse 1]', 'Paper boats on a rainy street', 'Sailing slow on tired feet', '', '[Chorus]', 'Float away, float away', 'Till the morning light'].join('\n'),
    );
    expect(removed).toEqual([
      '12 ContributorsTranslationsPaper Boats Lyrics',
      'You might also like',
      'See The Test Band Live',
      'Get tickets as low as $37',
      'Writer(s): Ana Test, Leo Test',
      'https://example.com/paper-boats',
      '34Embed',
    ]);
  });

  it("the page's title and its buttons go only around the words", () => {
    expect(cleanPastedLyrics('Paper Boats Lyrics\nShare\nPrint\n\nShare\nthe road with me\nShare\nPrint', SONG).text).toBe('the road with me');
    // Sung in the middle: it stays.
    expect(cleanPastedLyrics('All we do is\nShare\nand carry on', SONG).text).toBe('All we do is\nShare\nand carry on');
    // The title alone may be the first line sung; with the artist it is a heading.
    expect(cleanPastedLyrics('Paper Boats\nsailing on', SONG).text).toBe('Paper Boats\nsailing on');
    expect(cleanPastedLyrics('The Test Band - Paper Boats\nsailing on', SONG).text).toBe('sailing on');
  });

  it('never takes a line that only looks like one', () => {
    const sung = ['I see you live in the city', 'Writers of the night', 'You might also like the rain', 'Source of all my light', 'They embed'].join('\n');
    expect(cleanPastedLyrics(sung, SONG)).toEqual({ text: sung, removed: [] });
  });

  it('closes a page spaced line by line, keeping its stanzas', () => {
    const lines = ['one a', 'two b', 'three c', 'four d', '', 'five e', 'six f', 'seven g', 'eight h'];
    const spaced = lines.join('\n\n');
    expect(cleanPastedLyrics(spaced).text).toBe('one a\ntwo b\nthree c\nfour d\n\nfive e\nsix f\nseven g\neight h');
    // Normal lyrics with one-line stanzas in them stay as they are.
    const normal = 'one a\ntwo b\n\nthree c\n\nfour d\nfive e\nsix f\nseven g\neight h';
    expect(cleanPastedLyrics(normal).text).toBe(normal);
  });

  it('reads Windows line ends, hard spaces and invisible marks', () => {
    expect(cleanPastedLyrics('\ufeffone\u00a0line\r\n\r\n\r\n\r\ntwo\u200b lines\r\n').text).toBe('one line\n\ntwo lines');
  });
});

describe('verses and choruses', () => {
  const verse = (n: number) => `Street number ${n} is sleeping\nWindow number ${n} is lit`;
  const pre = 'And I am counting slowly\nDown to the last of light';
  const chorus = 'Float away, float away\nPaper boats of yesterday';

  it('the stanza sung again is the chorus, the others are numbered verses', () => {
    expect(nameSections([verse(1), chorus, verse(2), chorus].join('\n\n'))).toBe(
      [`# Verse 1\n${verse(1)}`, `# Chorus\n${chorus}`, `# Verse 2\n${verse(2)}`, `# Chorus\n${chorus}`].join('\n\n'),
    );
  });

  it('one sung before it each time is the pre-chorus', () => {
    const named = nameSections([verse(1), pre, chorus, verse(2), pre, chorus].join('\n\n'));
    expect(named.split('\n').filter((l) => l.startsWith('# '))).toEqual(['# Verse 1', '# Pre-chorus', '# Chorus', '# Verse 2', '# Pre-chorus', '# Chorus']);
  });

  it('chords, capitals and one changed line in four still make the same chorus', () => {
    const c1 = '[G]Float away, [D]float away\nPaper boats of yesterday\nOver the river\nOver the sea';
    const c2 = 'Float away float away\nPaper boats of yesterday!\nOver the river\nOver the hill';
    expect(nameSections([verse(1), c1, verse(2), c2].join('\n\n')).match(/# Chorus/g)).toHaveLength(2);
  });

  it('leaves lyrics with names of their own, and a single stanza', () => {
    const named = `# Strofa\n${verse(1)}\n\n${chorus}\n\n${chorus}`;
    expect(nameSections(named)).toBe(named);
    expect(nameSections(chorus)).toBe(chorus);
    // A row of chords is not sung: it gets no name.
    expect(nameSections(`♪ [G] [D]\n\n${verse(1)}\n\n${verse(2)}`)).toBe(`♪ [G] [D]\n\n# Verse 1\n${verse(1)}\n\n# Verse 2\n${verse(2)}`);
  });

  it('a paste goes through all of it: cleaned, chords in the words, named', () => {
    const song = pastedLyrics(`Paper Boats Lyrics\n\nG          D\n${verse(1)}\n\n${chorus}\n\n${verse(2)}\n\n${chorus}Embed`, NAMES, SONG);
    expect(song.lyrics).toBe(`# Verse 1\n[G]Street numb[D]er 1 is sleeping\nWindow number 1 is lit\n\n# Chorus\n${chorus}\n\n# Verse 2\n${verse(2)}\n\n# Chorus\n${chorus}`);
    expect(song.leftOut).toEqual(['Paper Boats Lyrics', 'Embed']);
  });
});

/* The independent review of 12-22: words that were lost, names that were wrong. */
describe('words that only look like something else', () => {
  it('the title alone over the first section goes, with the artist under it too; over words that have no sections it may be sung', () => {
    const sheet = '[Verse 1]\nG          D\nFolded in the rain\n\n[Chorus]\nC\nPaper boats go by';
    expect(cleanPastedLyrics(`Paper Boats\n${sheet}`, SONG)).toEqual({ text: sheet, removed: ['Paper Boats'] });
    expect(cleanPastedLyrics(`PAPER BOATS\n\nby The Test Band\n\n${sheet}`, SONG)).toEqual({ text: sheet, removed: ['PAPER BOATS', 'by The Test Band'] });
    expect(cleanPastedLyrics(`Paper Boats\nFolded in the rain\n${sheet}`, SONG).text).toContain('Paper Boats\nFolded in the rain');
    expect(cleanPastedLyrics('Paper Boats\nFolded in the rain', SONG).text).toBe('Paper Boats\nFolded in the rain');
  });

  it('a section with the song’s own name is a section, not its title', () => {
    for (const name of ['Intro', 'Chorus']) {
      const out = cleanPastedLyrics(`${name}\nHey hey hey\n\n[Verse 1]\nSilver rain over town`, { title: name });
      expect(out.removed, name).toEqual([]);
      expect(cleanPastedLyrics(`${name}\n\n[Verse 1]\nSilver rain over town`, { title: name }).removed, name).toEqual([]);
    }
  });
  it('"Di notte" in a song called Notte is sung; "Testo di Notte" is the page’s title', () => {
    const words = 'Di notte\nLa luna sale piano\n\nResta qui\nFino a domani';
    expect(cleanPastedLyrics(words, { title: 'Notte', artist: 'Ana Ruiz' }).text).toContain('Di notte');
    expect(cleanPastedLyrics(`Testo di Notte\n${words}`, { title: 'Notte' }).removed).toEqual(['Testo di Notte']);
    expect(cleanPastedLyrics(`Notte di Ana Ruiz\n${words}`, { title: 'Notte', artist: 'Ana Ruiz' }).removed).toEqual(['Notte di Ana Ruiz']);
  });

  const kept = (line: string) => cleanPastedLyrics(`First made-up line\n${line}\nLast made-up line`, SONG).text.split('\n')[1];

  it('"See … live" goes only with its tickets or with the artist in it', () => {
    for (const l of ['See how the other half live', 'See the way we live']) expect(kept(l)).toBe(l);
    expect(kept('See The Test Band Live')).toBe('Last made-up line');
    expect(kept('See Someone Else LiveGet tickets as low as $37')).toBe('Last made-up line');
    expect(cleanPastedLyrics('One\nSee Someone Else Live\nGet tickets as low as $37\nTwo', SONG).text).toBe('One\nTwo');
  });

  it('a line that starts on the chord (C) is no copyright line', () => {
    expect(kept('(C) Tin roofs in the (G)rain')).toBe('(C) Tin roofs in the (G)rain');
    for (const l of ['(c) 1998 Test Music', '(C) Copyright Test Music', '© Test Music']) expect(kept(l)).toBe('Last made-up line');
  });

  it('a repeat mark stays with its section, and a section glued to the page title is kept', () => {
    expect(cleanPastedLyrics('[Chorus: x2]\nFloat away', SONG).text).toBe('[Chorus x2]\nFloat away');
    expect(cleanPastedLyrics('12 ContributorsPaper Boats Lyrics[Verse 1]\nFloat away', SONG)).toEqual({
      text: '[Verse 1]\nFloat away',
      removed: ['12 ContributorsPaper Boats Lyrics'],
    });
  });

  it('a song that ends on "Follow" or "Play", or opens with its title, keeps it', () => {
    expect(cleanPastedLyrics('Down the river\nFollow\nFollow\nFollow', SONG).text).toBe('Down the river\nFollow\nFollow\nFollow');
    expect(cleanPastedLyrics('Down the river\nPlay', SONG).text).toBe('Down the river\nPlay');
    expect(cleanPastedLyrics('Down the river\nShare\nPrint', SONG).text).toBe('Down the river');
    expect(cleanPastedLyrics('Paper boats song\nsailing on', SONG).text).toBe('Paper boats song\nsailing on');
    expect(cleanPastedLyrics('Paper Boats by The Test Band\nsailing on', SONG).text).toBe('sailing on');
  });

  it('odd input takes no time', () => {
    const from = performance.now();
    cleanPastedLyrics(`a${' '.repeat(20000)}b\n3${' '.repeat(20000)}x`, SONG);
    pastedLyrics(`a${' '.repeat(20000)}b\n3${' '.repeat(20000)}x`, NAMES, SONG);
    expect(performance.now() - from).toBeLessThan(300);
  });

  it('a sung line that starts with a section word is no heading', () => {
    for (const l of ['Solo con te stasera', 'Ponte sul fiume', 'Vers la mer', 'Vers toi', 'Solo tú', 'Coro de voces', 'Bridge over the bay', 'Refrain from crying'])
      expect(pastedLyrics(`Some made-up line\n${l}\nAnother one`, NAMES).lyrics).toBe(`Some made-up line\n${l}\nAnother one`);
    for (const [l, name] of [['Chorus', 'Chorus'], ['Verse 2:', 'Verse 2'], ['Ritornello x2', 'Ritornello x2'], ['CHORUS (all)', 'CHORUS (all)'], ['[Bridge - softly]', 'Bridge - softly'], ['Strofa 1', 'Strofa 1']])
      expect(pastedLyrics(`${l}\nSome made-up line`, NAMES).lyrics).toBe(`# ${name}\nSome made-up line`);
  });
});

describe('verse and chorus names: a short repeated line is not the chorus', () => {
  const V = (n: number) => `Street number ${n} at night\nWindow number ${n} in light\nCorner ${n} out of sight`;
  const C = 'Hold the river\nHold the shore\nHold the lantern\nBy the door';
  const names = (stanzas: string[]) => nameSections(stanzas.join('\n\n')).split('\n').filter((l) => l.startsWith('# ')).map((l) => l.slice(2));

  it('after the chorus each time: the post-chorus', () => {
    expect(names([V(1), C, 'Na na na', V(2), C, 'Na na na'])).toEqual(['Verse 1', 'Chorus', 'Post-chorus', 'Verse 2', 'Chorus', 'Post-chorus']);
  });
  it('sung more often than the chorus, at the end: the outro', () => {
    expect(names([V(1), C, V(2), C, 'Goodnight, harbor', 'Goodnight, harbor', 'Goodnight, harbor'])).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Outro']);
  });
  it('a verse sung again keeps its number', () => {
    expect(names([V(1), C, V(2), C, V(1), C])).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Verse 1', 'Chorus']);
  });
  it('a pre-chorus is still told from the chorus', () => {
    expect(names([V(1), 'Closer now\nCloser still', C, V(2), 'Closer now\nCloser still', C])).toEqual(['Verse 1', 'Pre-chorus', 'Chorus', 'Verse 2', 'Pre-chorus', 'Chorus']);
  });
});

describe('M7: "Ah" and "Eh" are sung, not half-diminished chords', () => {
  it('pasted, and saved', () => {
    expect(pastedLyrics('Ah Ah Ah\nsilver rain over town\nEh\nand gone', NAMES).lyrics).toBe('Ah Ah Ah\nsilver rain over town\nEh\nand gone');
    expect(normalizeLyrics('Ah Ah Ah\nsilver rain over town')).toBe('Ah Ah Ah\nsilver rain over town');
    // Among other chords they are chords.
    expect(normalizeLyrics('Ah     D7\nsilver rain')).toBe('[Ah]silver [D7]rain');
  });
});
