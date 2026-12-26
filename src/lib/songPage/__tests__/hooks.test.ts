import { describe, expect, it } from 'vitest';
import { hookAt, placeOf, rehook } from '../hooks';

const SONG = '# Verse 1\n[C]Paper lamps on [G]Lantern Street\n{v2}[C]Playing half of [D]every song{/v2}\n\n# Chorus\n[F]Hold on [G]to me\nSlow, conductor, slow\n\n# Verse 2\nRain along the platform\n\n# Chorus\n[F]Hold on [G]to me\nSlow, conductor, slow';
const mark = (l: number, w: number, t = 'Stop') => ({ ...hookAt(SONG, l, w)!, t });
/** What the mark says it is on now. */
const word = (lyrics: string, m: ReturnType<typeof mark>) => {
  const r = rehook([m], lyrics);
  if (!r.on.length) return null;
  const { l, w } = placeOf(r.on[0]);
  return `${l}:${w} ${r.on[0].w}`;
};

describe('a mark on a word', () => {
  it('is saved with its line, which one, the word and the line number', () => {
    expect(hookAt(SONG, 5, 2)).toEqual({ a: 'slow, conductor, slow|0|2', w: 'slow', l: 5 });
    expect(hookAt(SONG, 9, 0)).toEqual({ a: 'hold on to me|1|0', w: 'Hold', l: 9 });
    expect(hookAt(SONG, 8, 0)).toBeNull();
    expect(hookAt(SONG, 5, 3)).toBeNull();
  });
  it('nothing changed: the very same mark', () => {
    const m = mark(2, 3);
    expect(rehook([m], SONG).on[0]).toBe(m);
  });
  it('chords and voices changed: the same word', () => expect(word(SONG.replace('[D]', '{bv}[Em]').replace('{/v2}', '{/bv}{/v2}'), mark(2, 3))).toBe('2:3 every'));

  it('a line added above', () => expect(word(SONG.replace('# Verse 1\n', '# Verse 1\nA new first line\nAnd one more\n'), mark(1, 1))).toBe('3:1 lamps'));
  it('its line moved', () => {
    const moved = SONG.replace('{v2}[C]Playing half of [D]every song{/v2}\n', '').replace('Rain along the platform', 'Rain along the platform\nPlaying half of every song');
    expect(word(moved, mark(2, 3))).toBe('7:3 every');
  });
  it('its word corrected', () => {
    expect(word(SONG.replace('Lantern Street', 'Lanterns Street'), mark(1, 3))).toBe('1:3 Lanterns');
    expect(word(SONG.replace('Rain along', 'Snow along'), mark(7, 0))).toBe('7:0 Snow');
    expect(word(SONG.replace('the platform', 'the platforms'), mark(7, 3))).toBe('7:3 platforms');
  });
  it('another word of its line corrected, added or gone', () => {
    expect(word(SONG.replace('Paper lamps', 'Old paper lamps'), mark(1, 3))).toBe('1:4 Lantern');
    expect(word(SONG.replace('Paper lamps', 'Lamps'), mark(1, 3))).toBe('1:2 Lantern');
    expect(word(SONG.replace('Playing half', 'Singing half'), mark(2, 3))).toBe('2:3 every');
  });
  it('its chorus copied: the sign stays where it was, the copy has none', () => {
    const copied = `${SONG}\n\n# Chorus\nHold on to me\nSlow, conductor, slow`;
    const r = rehook([mark(5, 2), mark(10, 2)], copied);
    expect(r.on.map(placeOf)).toEqual([{ l: 5, w: 2 }, { l: 10, w: 2 }]);
  });
  it('one of two choruses gone: the closest one left', () => {
    const once = SONG.replace(/\n\n# Chorus\n\[F\]Hold on \[G\]to me\nSlow, conductor, slow$/, '');
    expect(word(once, mark(10, 2))).toBe('5:2 slow');
  });
});

describe('a mark on a section', () => {
  it('is saved with its name and the line under it', () => expect(hookAt(SONG, 3, -1)).toEqual({ a: 'chorus|0|-1', w: 'hold on to me', l: 3 }));
  it('the section renamed', () => {
    expect(word(SONG.replace('# Verse 2', '# Bridge'), mark(6, -1))).toBe('6:-1 rain along the platform');
    // Both choruses open the same way: the closest one.
    expect(word(SONG.replace(/# Chorus/g, '# Refrain'), mark(8, -1))).toBe('8:-1 hold on to me');
  });
  it('the section gone, its name nowhere: lost', () => expect(word(SONG.replace('# Verse 2\nRain along the platform\n\n', ''), mark(6, -1))).toBeNull());
});

describe('a line that reads like its own, and was there all along', () => {
  const TWO = '# Verse 1\nOne line to play\nAnother line to play\n\n# Chorus\nHold on to me';
  const at = (song: string, l: number, w: number) => ({ ...hookAt(song, l, w)!, t: 'Build' });
  const where = (song: string, m: ReturnType<typeof at>) => rehook([m], song).on.map((x) => `${placeOf(x).l}:${x.w}`)[0] ?? 'lost';
  const m = at(TWO, 2, 2);

  it('its own line written anew: never on the neighbor', () => {
    const gone = TWO.replace('Another line to play', 'Nobody knows this one');
    expect(rehook([m], gone)).toEqual({ on: [], lost: [m] });
    // A line more above: the neighbor is now just where it was.
    expect(where(gone.replace('One line', 'A new first line\nOne line'), m)).toBe('lost');
    expect(where(TWO.replace('Another line to play\n', ''), m)).toBe('lost');
    // It comes back: so does the sign.
    expect(where(TWO, rehook([m], gone).lost[0])).toBe('2:to');
  });
  it('its own line corrected: still on it, however the lines moved', () => {
    const fixed = TWO.replace('Another line to play', 'Another line to sing');
    expect(where(fixed, m)).toBe('2:to');
    expect(where(fixed.replace('One line', 'A new first line\nOne line'), m)).toBe('3:to');
  });
  it('one word of difference, both ways', () => {
    const song = '# A\nI will wait for you\nI will pray for you\nI will stay for you';
    for (const l of [1, 2, 3]) {
      const own = song.split('\n')[l];
      expect(where(song.replace(own, 'The river runs alone'), at(song, l, 4))).toBe('lost');
      expect(where(song.replace(own, own.replace('for you', 'for you now')), at(song, l, 4))).toBe(`${l}:you`);
    }
  });
  it('both corrected: each on its own line; its own gone and the neighbor corrected: lost', () => {
    const song = '# A\nDown on Canal Street tonight\nDown on Canal Street again';
    const both = song.replace(/Street/g, 'Avenue');
    expect([where(both, at(song, 1, 4)), where(both, at(song, 2, 4))]).toEqual(['1:tonight', '2:again']);
    expect(where('# A\nDown on Canal Avenue tonight\nNobody knows this one', at(song, 2, 0))).toBe('lost');
  });
  it('found again, it is saved with the lines that are like it now', () => {
    const more = `${TWO}\nYet another line to play`;
    const now = rehook([m], more).on[0];
    expect(rehook([now], more.replace('\nAnother line to play', '\nNobody knows this one')).on).toEqual([]);
    expect(rehook([now], more).on[0]).toBe(now);
  });
  it('a line like no other has nothing more to keep', () => expect(hookAt(TWO, 4, 0)).toEqual({ a: 'hold on to me|0|0', w: 'Hold', l: 4 }));
});

describe('never on a wrong word, never erased', () => {
  const lost = (lyrics: string, m: ReturnType<typeof mark>) => {
    const r = rehook([m], lyrics);
    expect(r.on).toEqual([]);
    expect(r.lost).toEqual([m]);
  };
  it('the line written anew', () => lost(SONG.replace('Rain along the platform', 'Trains that never leave'), mark(7, 2)));
  it('the words cleared', () => { lost('', mark(1, 1)); lost('   \n', mark(3, -1)); });
  it('the word taken out, its line still there', () => lost(SONG.replace('Paper lamps on', 'Paper on'), mark(1, 1)));
  it('two words where there was one', () => lost(SONG.replace('Paper lamps on', 'Paper old lights on'), mark(1, 1)));
  it('a line that only reads alike, far from where it was', () => lost(`${SONG.replace('Rain along the platform', 'Nothing like it')}\n\n# Outro\nOne\nTwo\nRain along the station`, mark(7, 0)));
  it('two lines as alike and as close: not guessed', () => {
    const m = { ...mark(7, 1), l: 2 };
    lost('# A\nRain along the river\nx y\nRain along the bridge', m);
  });
  it('anything that isn’t an anchor', () => {
    const odd = [{ a: '' }, { a: 'x' }, { a: 'x|y|z' }, { a: '|0|1' }, { a: 'paper lamps on lantern street|0|40' }];
    expect(rehook(odd, SONG)).toEqual({ on: [], lost: odd });
  });
  it('a line with a bar line in it', () => {
    const song = '# A\nOne | two three four';
    const m = hookAt(song, 1, 3)!;
    expect(rehook([m], `# B\n\n${song}`).on[0].l).toBe(2);
  });
  it('from the pencil’s first marks, with no word and no line', () => {
    expect(rehook([{ a: 'rain along the platform|0|1' }], SONG).on).toEqual([{ a: 'rain along the platform|0|1', w: 'along', l: 7 }]);
    expect(placeOf(rehook([{ a: 'rain along the platforms|0|1' }], SONG).on[0]).l).toBe(7);
  });
});
