// Lyrics & chords shows a section's name alone; its sign stays in the words, at the same place.
import { describe, expect, it } from 'vitest';
import { caretAt, hide, settle, withoutEmptyNames } from '../shownWords';

const read = (s: string) => s.replace(/\u2064/g, '|').replace(/[\u2060-\u2063]/g, '');
/** Backspace, a letter, a selection replaced: as the box says it. */
const edit = (plain: string, from: number, to: number, by: string) => {
  const s = hide(plain);
  return settle(s.slice(0, from) + by + s.slice(to), from + by.length, plain);
};
const SONG = '# Verse 1\nFerry lights\n\n# Chorus\nHold on';

describe('what is shown', () => {
  it('the names alone, close to their lines; every place is the same', () => {
    expect(read(hide(SONG))).toBe('Verse 1\nFerry lights\n|Chorus\nHold on');
    expect(hide(SONG)).toHaveLength(SONG.length);
    expect(read(hide('[Bridge]\nPaper boats'))).toBe('Bridge\nPaper boats');
    expect(read(hide('One\n\n\n## Outro'))).toBe('One\n\n|Outro');
  });
  it('what isn’t a name stays in sight', () => {
    for (const s of ['[Am]', '[Am] [G]', 'we are #1', '#nothing', '[new [F]', 'One\n\nTwo', ' {bv}x{/bv}']) expect(hide(s)).toBe(s);
  });
  it('words that hold such characters of their own are left as they are', () => {
    const odd = '# A\u2060b\n\n# C\u2064';
    expect(hide(odd)).toBe(odd);
    expect(settle(`${odd}x`, 9, odd)).toEqual({ plain: `${odd}x`, caret: 9 });
  });
});

describe('an edit', () => {
  const chorus = SONG.indexOf('Chorus');
  it('letters in a name, a new line above it, words under it', () => {
    expect(edit(SONG, chorus + 6, chorus + 6, ' 2').plain).toBe(SONG.replace('Chorus', 'Chorus 2'));
    const end = SONG.indexOf('lights') + 6;
    expect(edit(SONG, end, end, '\n')).toEqual({ plain: SONG.replace('lights', 'lights\n'), caret: end + 1 });
    expect(read(hide(SONG.replace('lights', 'lights\n')))).toBe('Verse 1\nFerry lights\n\n|Chorus\nHold on');
  });
  it('Backspace at its start: words again, the caret before them', () => {
    expect(edit(SONG, chorus - 1, chorus, '')).toEqual({ plain: SONG.replace('# Chorus', 'Chorus'), caret: chorus - 2 });
    expect(edit('[Bridge]\nx', 0, 1, '')).toEqual({ plain: 'Bridge\nx', caret: 0 });
    expect(edit('[Bridge]\nx', 7, 8, '')).toEqual({ plain: 'Bridge\nx', caret: 6 });
  });
  it('letters typed before its signs go on the name; typed on the empty line above, they are a line', () => {
    expect(edit(SONG, chorus - 1, chorus - 1, 'x')).toEqual({ plain: SONG.replace('Chorus', 'xChorus'), caret: chorus + 1 });
    expect(edit(SONG, chorus - 3, chorus - 3, 'x')).toEqual({ plain: SONG.replace('\n\n', '\nx\n'), caret: chorus - 2 });
  });
  it('joined to the line above: its words go there', () => {
    const end = SONG.indexOf('lights') + 6;
    expect(edit(SONG, end, chorus, '')).toEqual({ plain: '# Verse 1\nFerry lightsChorus\nHold on', caret: end });
    expect(edit(SONG, end, chorus - 2, '').plain).toBe('# Verse 1\nFerry lightsChorus\nHold on');
  });
  it('all of a name deleted: the next one is typed in its place; never written, it isn’t saved', () => {
    const r = edit(SONG, chorus, chorus + 6, '');
    expect(r.plain).toBe(SONG.replace('Chorus', ''));
    expect(edit(r.plain, chorus, chorus, 'Outro').plain).toBe(SONG.replace('Chorus', 'Outro'));
    expect(withoutEmptyNames(r.plain)).toBe(SONG.replace('# Chorus', ''));
    expect(withoutEmptyNames(SONG)).toBe(SONG);
  });
  it('the caret goes past the signs with the arrows, and never stands among them', () => {
    const s = hide(SONG);
    for (const at of [chorus - 3, chorus - 2, chorus - 1]) expect(caretAt(s, at, 0)).toBe(chorus);
    expect(caretAt(s, chorus - 1, chorus)).toBe(chorus - 4);
    expect(SONG.slice(0, chorus - 4)).toMatch(/lights$/);
    expect(caretAt(s, 1, 2)).toBe(2);
    const b = hide('[Bridge]\nx');
    expect(caretAt(b, 8, 3)).toBe(7);
    expect(caretAt(b, 8, 7)).toBe(9);
  });
});

describe('at random', () => {
  it('any edit: no sign is left behind, no letter is lost, the caret is after what was typed', () => {
    let seed = 7;
    const r = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    for (let k = 0; k < 4000; k++) {
      let plain = Array.from({ length: 1 + Math.floor(r() * 7) }, () => pick(['# Verse', '', '', 'Ferry lights', '[Bridge]', '## Outro', '[Am] [G]', 'x', '# '])).join('\n');
      for (let i = 0; i < 6; i++) {
        const s = hide(plain);
        const from = Math.floor(r() * (s.length + 1));
        const to = r() < 0.6 ? from : Math.min(s.length, from + Math.floor(r() * 9));
        const by = pick(['', 'q', ' ', '\n', 'new', '#', '# ', ']']);
        const v = settle(s.slice(0, from) + by + s.slice(to), from + by.length, plain);
        const say = `${JSON.stringify(plain)} [${from},${to}] ${JSON.stringify(by)} → ${JSON.stringify(v)}`;
        expect(v.plain, say).not.toMatch(/[\u2060-\u2064]/);
        const letters = (x: string) => x.replace(/[\u2060-\u2064\s#[\]]/g, '');
        expect(letters(v.plain), say).toBe(letters(s.slice(0, from) + by + s.slice(to)));
        expect(letters(v.plain.slice(0, v.caret)), say).toBe(letters(s.slice(0, from) + by));
        plain = v.plain;
      }
    }
  });
});
