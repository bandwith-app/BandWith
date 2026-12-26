import { describe, expect, it } from 'vitest';
import { addBar, addSection, blankChart, copySection, dropBar, dropSection, fromWords, moveSection, nextBar } from '../build';
import { playOut, setPlays } from '../play';
import { chordOf, drawing, shapesFor, sounds } from '../shapes';
import { tintsOf, inksOnLines, inWords, LINE_START, tintToks, withTint, type Tint } from '../inks';
import { change, placed, read, write } from '../words';
import { songOf } from './fixtures';

describe('chord shapes', () => {
  const names = ['C', 'G', 'D', 'A', 'E', 'F', 'B', 'Bb', 'F#', 'Eb', 'C#', 'Am', 'Em', 'Dm', 'Bm', 'F#m', 'Cm', 'G#m', 'G7', 'C7', 'B7', 'F#7', 'Am7', 'Bm7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Bbmaj7', 'Dsus2', 'Asus4', 'Bsus4', 'Bdim', 'Bm7b5', 'C6', 'Am6', 'Caug', 'D9', 'Cadd9', 'Gadd9', 'C#dim7', 'G/B', 'A/C#', 'D/F#', 'C/E', 'F/C', 'E/G#', 'F/A', 'Bb/D', 'G/A', 'Em/D'];
  it.each(names)('%s: every shape sounds it', (n) => { const l = shapesFor(n); expect(l.length).toBeGreaterThan(0); l.forEach((s) => expect([n, s, sounds(s, n)]).toEqual([n, s, true])); });
  it('reads names both ways', () => { expect(chordOf('A-7')).toEqual(chordOf('Am7')); expect(chordOf('Bh7')?.kind).toBe('m7b5'); expect(chordOf('N.C.')).toBeNull(); });
  it('a barre is one finger, an open chord has none', () => { expect(drawing('133211').barre).toEqual({ fret: 1, a: 0, z: 5 }); expect(drawing('x24432').barre).toEqual({ fret: 2, a: 1, z: 5 }); expect(drawing('x32010').barre).toBeNull(); expect(drawing('x02220').barre).toBeNull(); expect(drawing('577655').from).toBe(5); });
});

describe('colours on the words', () => {
  const text = '# Verse\n[C]Ferry lights [G]across the water\n[Am]Staten Island [F]fading slow', tints: Tint[] = [{ l: 1, w: 2, c: 'blue', k: 'green' }, { l: 2, w: 1, c: 'violet' }];
  const typed = (next: (p: string) => string, caret: (p: string) => number) => { const m = read(text), all = { ...m, toks: [...m.toks, ...tintToks(m.plain, tints)] }, r = change(all, next(m.plain), caret(m.plain)); return { r, t: tintsOf(r, placed(r)) }; };
  it('come back as they went in', () => { const m = read(text), all = { ...m, toks: [...m.toks, ...tintToks(m.plain, tints)] }; expect(tintsOf(all, placed(all))).toEqual(tints); expect(write(all)).toBe(text); });
  it('follow their word when one is typed before it', () => { const { t } = typed((p) => p.replace('Ferry lights', 'Ferry night lights'), (p) => p.indexOf('Ferry') + 12); expect(t).toEqual([{ l: 1, w: 3, c: 'blue', k: 'green' }, { l: 2, w: 1, c: 'violet' }]); });
  it('stay on a word that is corrected', () => { const { t } = typed((p) => p.replace('across', 'along'), (p) => p.indexOf('across') + 5); expect(t[0]).toEqual({ l: 1, w: 2, c: 'blue', k: 'green' }); });
  it('go with a word that is deleted, and nothing else goes', () => { const { t, r } = typed((p) => p.replace('Island ', ''), (p) => p.indexOf('Island')); expect(t).toEqual([{ l: 1, w: 2, c: 'blue', k: 'green' }]); expect(write(r)).toContain('[F]fading'); });
  it('one at a time, on the word or on its chord', () => { const a = withTint(tints, [{ l: 1, w: 2 }], 'c'); expect(a[0]).toEqual({ l: 1, w: 2, k: 'green' }); expect(withTint(a, [{ l: 1, w: 2 }], 'k')).toEqual([tints[1]]); });
  it('fall on the right line, word and chord', () => expect([...inksOnLines(tints, text)]).toEqual([['0:0', { words: new Map([[2, 'blue']]), chords: new Map([[1, 'green']]) }], ['0:1', { words: new Map([[1, 'violet']]), chords: new Map() }]]));
  it('both chords of a word take its color', () => expect(inksOnLines([{ l: 0, w: 0, k: 'wine' }], '[C]Ham[G]let sleeps').get('0:0')!.chords).toEqual(new Map([[0, 'wine'], [1, 'wine']])));
  it('a word cut in two by a chord is still one word', () => {
    const a = inWords('Ferry li', LINE_START);
    expect(a.pieces.map((p) => p.word)).toEqual([0, -1, 1]);
    expect(inWords('ghts across', a.to).pieces.map((p) => p.word)).toEqual([1, -1, 2]);
  });
});

describe('a chart made by hand', () => {
  const n = (c: { sections: { bars: unknown[] }[] }) => c.sections.map((s) => s.bars.length);
  it('from the words, one bar a chord', () => { const s = songOf('last-train'); const c = fromWords({ title: s.t, key: s.k, bpm: s.bpm, lyrics: s.lyrics }); expect(n(c)).toEqual([8, 8, 8, 8]); expect(playOut(c).reduce((a, p) => a + p.bars.length, 0)).toBe(s.bars); });
  it('sections in, moved, copied, out', () => { let c = addSection(addSection(addSection(blankChart({ title: 'X', key: 'Am', bpm: 90 }), 'Verse', 'A-'), 'Chorus'), 'Verse'); expect(c.sections.map((s) => s.label)).toEqual(['Verse', 'Chorus', 'Verse 2']); c = moveSection(c, 2, -1); expect(c.sections[1].label).toBe('Verse 2'); expect(moveSection(c, 0, -1)).toEqual(c); expect(copySection(c, 0).sections).toHaveLength(4); expect(dropSection(c, 1).sections.map((s) => s.label)).toEqual(['Verse', 'Chorus']); });
  it('a repeat stays at the ends when bars come and go', () => { const c = addSection(blankChart({ title: 'X', key: 'C', bpm: 90 }), 'Verse'); c.sections[0].bars = setPlays(c.sections[0].bars, 2); let d = addBar(c, 0, 3); expect(n(d)).toEqual([5]); expect(d.sections[0].bars.map((b) => !!b.repeatEnd)).toEqual([false, false, false, false, true]); d = dropBar(dropBar(d, 0, 4), 0, 0); expect(d.sections[0].bars[0].repeatStart).toBe(true); expect(d.sections[0].bars[2].repeatEnd).toBe(true); });
  it('the last bar takes its section with it', () => { let c = addSection(blankChart({ title: 'X', key: 'C', bpm: 90 }), 'Intro'); for (let i = 0; i < 4; i++) c = dropBar(c, 0, 0); expect(c.sections).toHaveLength(0); });
  it('writing goes on to the next bar', () => { const c = addSection(addSection(blankChart({ title: 'X', key: 'C', bpm: 90 }), 'Verse'), 'Chorus'); expect(nextBar(c, 0, 3)).toEqual([1, 0]); expect(nextBar(c, 1, 3)).toBeNull(); });
});
