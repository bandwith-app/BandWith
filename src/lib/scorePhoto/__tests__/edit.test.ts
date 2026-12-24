import { describe, expect, it } from 'vitest';
import { checkPages } from '../checks';
import * as edit from '../edit';
import { joinPages, type Bar } from '../score';
import { bar, page, part, plain } from './helpers';

const one = (notes: string, more = {}, key = 0): Bar => joinPages([plain([bar(notes, more)], { key })]).parts[0].bars[0];
const at = (index: number) => ({ voice: 'notes' as const, index });
const Q4 = 'C5:q D5:q E5:q F5:q';

describe('fixing one bar', () => {
  it('moves a note by lines and spaces, with the key', () => {
    expect(edit.movePitch(one(Q4, {}, 2), at(2), 1).notes[2]).toBe('F#5:q');
    expect(edit.movePitch(one(Q4), at(0), -1).notes[0]).toBe('B4:q');
  });
  it('moves onto a line that had a sign before it in the bar', () => {
    expect(edit.movePitch(one('F#5!:h E5:h'), at(1), 1).notes[1]).toBe('F#5:h');
  });
  it('gives the sign to the next note when the one that had it moves away', () => {
    expect(edit.movePitch(one('F#5!:h F#5:h'), at(0), 1).notes).toEqual(['G5:h', 'F#5!:h']);
  });
  it('takes later notes without their own sign along', () => {
    expect(edit.setAccidental(one('F#5!:q F#5:q G5:q F#5:q'), at(0), 0).notes).toEqual(['F5:q', 'F5:q', 'G5:q', 'F5:q']);
    expect(edit.setAccidental(one('F5:q F5:q F#5!:h'), at(0), -1).notes).toEqual(['Fb5!:q', 'Fb5:q', 'F#5!:h']);
  });
  it('changes length, dot, triplet, tie and rest', () => {
    expect(edit.setLength(one(Q4), at(0), 'e').notes[0]).toBe('C5:e');
    expect(edit.toggleDot(one(Q4), at(0)).notes[0]).toBe('C5:q.');
    expect(edit.toggleTriplet(one(Q4), at(0)).notes[0]).toBe('C5:q/3');
    expect(edit.toggleTie(one(Q4), at(0)).notes[0]).toBe('C5:q~');
    expect(edit.toggleRest(one(Q4), at(1)).notes[1]).toBe('r:q');
    expect(edit.toggleRest(one('C5:q r:q r:h'), at(1)).notes[1]).toBe('C5:q');
  });
  it('adds and removes notes, and never leaves an empty bar', () => {
    expect(edit.addAfter(one('C5:h D5:q'), at(1)).notes).toEqual(['C5:h', 'D5:q', 'D5:q']);
    expect(edit.removeNote(one('C5:w'), at(0)).notes).toEqual(['R']);
  });
  it('says how much is missing', () => {
    expect(edit.offBy(one('C5:h.'))).toBe(-3360);
    expect(edit.offBy(one(Q4))).toBe(0);
  });
  it('leaves the bar it was given alone', () => {
    const b = one('F#5!:h F#5:h');
    const before = JSON.stringify(b);
    edit.setAccidental(b, at(0), 0);
    edit.movePitch(b, at(0), 1);
    expect(JSON.stringify(b)).toBe(before);
  });
  it('changes a chord symbol, keeps its beat', () => {
    const b = one(Q4, { chords: ['C7@1', 'F7@3'] });
    expect(edit.setChord(b, 1, 'F♯ m7')?.chords).toEqual(['C7@1', 'F#m7@3']);
    expect(edit.setChord(b, 0, '')?.chords).toEqual(['F7@3']);
  });
  it('a typed chord: any case, any beat, and never one that means nothing', () => {
    const b = one(Q4, { chords: ['C7@1'] });
    expect(edit.setChord(b, 1, 'am7')?.chords).toEqual(['C7@1', 'Am7@3']);
    expect(edit.setChord(b, 1, 'bb7/d', 2.5)?.chords).toEqual(['C7@1', 'Bb7/D@2.5']);
    expect(edit.setChord(b, 0, 'C7', 4)?.chords).toEqual(['C7@4']);
    expect(edit.setChord(b, 0, 'nc')?.chords).toEqual(['N.C.@1']);
    for (const no of ['hello', 'Xm7', 'C7?', '7']) expect(edit.setChord(b, 1, no)).toBeNull();
    // 6/8: counted in eighths.
    const six = joinPages([plain([bar('C5:q. D5:q.')], { time: '6/8' })]).parts[0].bars[0];
    expect(edit.chordBeats(six)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(edit.setChord({ ...six, chords: ['C@1'] }, 1, 'G')?.chords).toEqual(['C@1', 'G@4']);
  });
  it('one note of a chord moves, changes or goes alone', () => {
    const b = one('C5+E5+G5:w');
    const low = { ...at(0), pitch: 0 };
    expect(edit.movePitch(b, low, -1).notes).toEqual(['B4+E5+G5:w']);
    expect(edit.setAccidental(b, { ...at(0), pitch: 1 }, -1).notes).toEqual(['C5+Eb5!+G5:w']);
    expect(edit.removeNote(b, low).notes).toEqual(['E5+G5:w']);
    expect(edit.movePitch(one('C5+D5:w'), low, 1).notes).toEqual(['C5+D5:w']);
    expect(edit.stackNote(one('C5:w', {}, 2), at(0)).notes).toEqual(['C5+E5:w']);
  });
  it('signs take each other’s place and words stay on their note', () => {
    const b = one(Q4, { marks: ['ending:1', 'repeat-end'] });
    expect(edit.setSign(b, 'ending', 'ending:2').marks).toEqual(['repeat-end', 'ending:2']);
    expect(edit.setSign(b, 'repeat-end', null).marks).toEqual(['ending:1']);
    const part = joinPages([plain([bar('C5:h~ C5:q D5:q', { lyrics: ['hel-', 'lo'] })])]).parts[0];
    const words = edit.wordsOf(part, 0).map((w) => w.word);
    expect(words).toEqual(['hel-', '', 'lo']);
    expect(edit.setWords(part.bars[0], words).lyrics).toEqual(words);
    expect(edit.setWords(part.bars[0], ['', ' ', '']).lyrics).toEqual([]);
  });
});

describe('going through the doubtful bars', () => {
  const start = () =>
    edit.startCheck(checkPages([plain([bar(Q4), bar('G4:w'), bar(Q4)])], [plain([bar(Q4), bar('A4:w'), bar('C5:q D5:q E5:q E5:q')])]));

  it('counts down and undoes', () => {
    let s = start();
    expect(edit.leftToCheck(s)).toBe(2);
    s = edit.checkReducer(s, { type: 'right', part: 0, bar: 1 });
    expect(edit.leftToCheck(s)).toBe(1);
    s = edit.checkReducer(s, { type: 'undo' });
    expect(edit.leftToCheck(s)).toBe(2);
    expect(edit.checkReducer(s, { type: 'undo' })).toBe(s);
  });
  it('swaps in the other reading, and back', () => {
    const s = start();
    const swapped = edit.checkReducer(s, { type: 'other', part: 0, bar: 1 });
    expect(swapped.score.parts[0].bars[1].notes).toEqual(['A4:w']);
    expect(edit.checkReducer(swapped, { type: 'other', part: 0, bar: 1 }).score.parts[0].bars[1].notes).toEqual(['G4:w']);
  });
  it('moves the list when a bar is added or taken out', () => {
    const s = start();
    const more = edit.checkReducer(s, { type: 'add-bar', after: 0 });
    expect(more.items.map((i) => i.bar)).toEqual([1, 2, 3]);
    expect(more.score.places).toHaveLength(4);
    const less = edit.checkReducer(s, { type: 'remove-bar', bar: 1 });
    expect(less.items.map((i) => i.bar)).toEqual([1]);
    expect(edit.checkReducer(less, { type: 'undo' }).score).toBe(s.score);
  });
});

describe('what reaches further than one bar', () => {
  const H3 = 'C5:h.';
  const notes = (s: edit.CheckState, p = 0) => s.score.parts[p].bars.map((b) => b.notes.join(' '));
  const all = (s: edit.CheckState, f: 'time' | 'key' | 'clef', p = 0) => s.score.parts[p].bars.map((b) => b[f]);
  const start = (a: Parameters<typeof checkPages>[0], b: Parameters<typeof checkPages>[1]) => edit.startCheck(checkPages(a, b));

  it('the other reading’s meter counts for every bar after it, and is one step to undo', () => {
    const bars = () => [bar(H3), bar(H3), bar(H3)];
    const s = start([plain(bars(), { time: '4/4' })], [plain(bars(), { time: '3/4' })]);
    // In 4/4 every bar is too short.
    expect(s.items.map((i) => i.bar)).toEqual([0, 1, 2]);
    const next = edit.checkReducer(s, { type: 'other', part: 0, bar: 0 });
    expect(all(next, 'time')).toEqual(['3/4', '3/4', '3/4']);
    // The others were asked about only because of the meter.
    expect(next.items.map((i) => i.bar)).toEqual([0]);
    const back = edit.checkReducer(next, { type: 'other', part: 0, bar: 0 });
    expect(all(back, 'time')).toEqual(['4/4', '4/4', '4/4']);
    expect(edit.leftToCheck(back)).toBe(3);
    expect(edit.checkReducer(next, { type: 'undo' }).score).toBe(s.score);
  });
  it('the other reading’s key brings its notes, up to the next change of key', () => {
    const s = start(
      [plain([bar('F5:w'), bar('F5:w'), bar('F5:w', { marks: ['key:-1'] })], { key: 0 })],
      [plain([bar('F#5:w'), bar('F#5:w'), bar('F5:w', { marks: ['key:-1'] })], { key: 1 })],
    );
    const next = edit.checkReducer(s, { type: 'other', part: 0, bar: 0 });
    expect(all(next, 'key')).toEqual([1, 1, -1]);
    expect(notes(next)).toEqual(['F#5:w', 'F#5:w', 'F5:w']);
  });
  it('a key set by hand: notes without a sign follow it, printed ones stay', () => {
    const s = start([plain([bar('F5:h F#5!:h'), bar('F5:w')])], [null]);
    const next = edit.checkReducer(s, { type: 'context', part: 0, bar: 0, to: { key: 1 } });
    expect(notes(next)).toEqual(['F#5:h F#5!:h', 'F#5:w']);
    expect(notes(edit.checkReducer(next, { type: 'context', part: 0, bar: 1, to: { key: 0 } }))).toEqual(['F#5:h F#5!:h', 'F5:w']);
  });
  it('a clef set by hand reads the same note heads', () => {
    const s = start([plain([bar('B4:w')])], [null]);
    expect(notes(edit.checkReducer(s, { type: 'context', part: 0, bar: 0, to: { clef: 'bass' } }))).toEqual(['D3:w']);
  });
  it('a meter that breaks a bar asks about it, also when it was done', () => {
    const pages = [plain([bar(Q4), bar(Q4, { sure: false })])];
    let s = edit.checkReducer(start(pages, pages), { type: 'right', part: 0, bar: 1 });
    expect(edit.leftToCheck(s)).toBe(0);
    s = edit.checkReducer(s, { type: 'context', part: 0, bar: 0, to: { time: '3/4' } });
    expect(all(s, 'time')).toEqual(['3/4', '3/4']);
    expect(s.items.map((i) => [i.bar, i.reasons, i.done])).toEqual([[1, ['unsure', 'length'], false]]);
  });
  it('a repeat put on one staff closes all of them', () => {
    const two = [page([part([bar(Q4)]), part([bar('C3:w')], { name: 'Trombone', clef: 'bass' })])];
    const s = start(two, two);
    const next = edit.checkReducer(s, { type: 'edit', part: 1, bar: 0, to: edit.setSign(s.score.parts[1].bars[0], 'repeat-end', 'repeat-end') });
    expect(next.score.parts.map((p) => p.bars[0].marks)).toEqual([['repeat-end'], ['repeat-end']]);
  });
  it('a line goes to another instrument, or to a new one, from its page on', () => {
    const p1 = page([part([bar('C5:w')], { name: 'Flute' }), part([bar('D5:w')], { name: 'Oboe' })]);
    const p2 = page([part([bar('E5:w')], { name: '', time: null })]);
    const s = start([p1, p2], [p1, p2]);
    const item = s.items.find((i) => i.reasons.includes('line'))!;
    expect(notes(s)).toEqual(['C5:w', 'E5:w']);
    const other = edit.checkReducer(s, { type: 'line', part: item.part, bar: item.bar, to: 1 });
    expect([notes(other), notes(other, 1)]).toEqual([['C5:w', 'R'], ['D5:w', 'E5:w']]);
    expect(other.items.find((i) => i.reasons.includes('line'))).toMatchObject({ part: 1, bar: 1 });
    const fresh = edit.checkReducer(s, { type: 'line', part: item.part, bar: item.bar, to: -1 });
    expect(fresh.score.parts.map((_, p) => notes(fresh, p))).toEqual([['C5:w', 'R'], ['D5:w', 'R'], ['R', 'E5:w']]);
    // Changed their mind: the part made for it goes again.
    expect(edit.checkReducer(fresh, { type: 'line', part: 2, bar: 1, to: 0 }).score.parts).toHaveLength(2);
  });
});

describe('a tie joins one sound', () => {
  const start = (bars: Parameters<typeof plain>[0], more = {}) => edit.startCheck(checkPages([plain(bars, more)], [plain(bars, more)]));
  const notes = (s: edit.CheckState) => s.score.parts[0].bars.map((b) => b.notes.join(' '));
  const go = (s: edit.CheckState, i: number, how: (b: Bar) => Bar) => edit.checkReducer(s, { type: 'edit', part: 0, bar: i, to: how(s.score.parts[0].bars[i]) });

  it('a sharp goes over the bar line with the tie, as far as it lasts', () => {
    const s = start([bar('E5:h F5:h~'), bar('F5:w~'), bar('F5:h G5:h')]);
    expect(notes(go(s, 0, (b) => edit.setAccidental(b, at(1), 1)))).toEqual(['E5:h F#5!:h~', 'F#5:w~', 'F#5:h G5:h']);
  });
  it('a moved note takes the one it is tied to along', () => {
    const s = start([bar('E5:h F5:h~'), bar('F5:h G5:h')]);
    const next = go(s, 0, (b) => edit.movePitch(b, at(1), 1));
    expect(notes(next)).toEqual(['E5:h G5:h~', 'G5:h G5:h']);
    // The tie may have been misread: the bar that changed is looked at.
    expect(next.items.map((i) => [i.bar, i.reasons, i.done])).toEqual([[1, ['tied'], false]]);
    expect(edit.checkReducer(next, { type: 'undo' }).score).toBe(s.score);
    expect(edit.movePitch(one('F5:h~ F5:h'), at(0), 1).notes).toEqual(['G5:h~', 'G5:h']);
  });
  it('after the tied note the bar goes on as it was printed', () => {
    const s = start([bar('E5:h F5:h~'), bar('F5:h F5:h')]);
    const next = go(s, 0, (b) => edit.setAccidental(b, at(1), 1));
    expect(notes(next)[1]).toBe('F#5:h F5:h');
  });
  it('a bar already checked is asked about again when the tie changes it', () => {
    let s = start([bar('E5:h F5:h~'), bar('F5:w', { sure: false })]);
    s = edit.checkReducer(s, { type: 'right', part: 0, bar: 1 });
    expect(edit.leftToCheck(s)).toBe(0);
    s = go(s, 0, (b) => edit.movePitch(b, at(1), 1));
    expect(s.items.map((i) => [i.bar, i.done])).toEqual([[1, false]]);
    // Later changes that leave that bar alone don't ask again.
    s = edit.checkReducer(s, { type: 'right', part: 0, bar: 1 });
    expect(edit.leftToCheck(go(s, 0, (b) => edit.movePitch(b, at(0), 1)))).toBe(0);
  });
  it('a note taken out of a tied chord goes in the next bar too, and that bar is asked about', () => {
    const next = go(start([bar('E5:h F5+A5:h~'), bar('F5+A5:w')]), 0, (b) => edit.removeNote(b, { ...at(1), pitch: 1 }));
    expect(notes(next)).toEqual(['E5:h F5:h~', 'F5:w']);
    expect(next.items.map((i) => [i.bar, i.reasons])).toEqual([[1, ['tied']]]);
  });
  it('the right note already across the line: nothing changes there, nothing is asked', () => {
    const next = go(start([bar('E5:h F5:h~'), bar('G5:h G5:h')]), 0, (b) => edit.movePitch(b, at(1), 1));
    expect(notes(next)[1]).toBe('G5:h G5:h');
    expect(next.items.filter((i) => i.bar === 1)).toEqual([]);
  });
  it('one note of a chord is tied on: moving it moves what it is tied to', () => {
    let s = go(start([bar('E5:h F5:h~'), bar('F5:w')]), 0, (b) => edit.stackNote(b, at(1)));
    s = go(s, 0, (b) => edit.movePitch(b, { ...at(1), pitch: 0 }, 1));
    expect(notes(s)).toEqual(['E5:h G5+A5:h~', 'G5:w']);
    expect(s.items.map((i) => i.bar)).toEqual([1]);
  });
  it('a note put on top of a tied one stays in its bar', () => {
    const next = go(start([bar('E5:h F5:h~'), bar('F5:w')]), 0, (b) => edit.stackNote(b, at(1)));
    expect(notes(next)).toEqual(['E5:h F5+A5:h~', 'F5:w']);
  });
  it('adding after a tied last note: the tie goes on from the new one', () => {
    const next = go(start([bar('E5:h F5:q~'), bar('F5:w')]), 0, (b) => edit.addAfter(b, at(1)));
    expect(notes(next)).toEqual(['E5:h F5:q F5:q~', 'F5:w']);
  });
  it('a bar taken out or put in under a tie: the bar with the tie is asked about', () => {
    const s = start([bar('F5:w~'), bar('F5:w'), bar('C5:w')]);
    expect(s.items).toEqual([]);
    const out = edit.checkReducer(s, { type: 'remove-bar', bar: 1 });
    expect(out.items.map((i) => [i.bar, i.reasons])).toEqual([[0, ['tie']]]);
    let put = edit.checkReducer(s, { type: 'add-bar', after: 0 });
    expect(put.items.map((i) => [i.bar, i.reasons])).toEqual([[0, ['tie']], [1, ['added']]]);
    // Filled in with the note that is held, nothing is left to ask there.
    put = go(put, 1, (b) => ({ ...b, notes: ['F5:w~'] }));
    expect(put.items.filter((i) => i.bar === 0)).toEqual([]);
  });
  it('a bar too many between tied notes: taken out, its question goes', () => {
    const s = start([bar('F5:w~'), bar('C5:w'), bar('F5:w')]);
    expect(s.items.map((i) => [i.bar, i.reasons])).toEqual([[0, ['tie']]]);
    expect(edit.checkReducer(s, { type: 'remove-bar', bar: 1 }).items).toEqual([]);
  });
  it('a staff given to another part: ties cut at the page are asked about', () => {
    const p1 = page([part([bar('F5:w~')], { name: 'Trumpet' }), part([bar('C5:w')], { name: 'Sax' })]);
    const p2 = page([part([bar('F5:w')], { name: 'Trumpet' }), part([bar('C5:w')], { name: 'Sax' })]);
    const s = edit.startCheck(checkPages([p1, p2], [p1, p2]));
    expect(s.items).toEqual([]);
    const next = edit.checkReducer(s, { type: 'line', part: 0, bar: 1, to: 1 });
    expect(next.score.parts.map((p) => p.bars.map((b) => b.notes[0]))).toEqual([['F5:w~', 'C5:w'], ['C5:w', 'F5:w']]);
    expect(next.items.map((i) => [i.part, i.bar, i.reasons])).toEqual([[0, 0, ['tie']]]);
  });
  it('the next bar has the right note with its sign printed: it stays, and nobody is asked', () => {
    const next = go(start([bar('E5:h F5:h~'), bar('F#5!:w')]), 0, (b) => edit.setAccidental(b, at(1), 1));
    expect(notes(next)[1]).toBe('F#5!:w');
    expect(next.items.filter((i) => i.bar === 1)).toEqual([]);
  });
  it('a tied last note taken out does not move the notes of the next bar', () => {
    const next = go(start([bar('C5:h D5:q~ E5:q~'), bar('E5:w')]), 0, (b) => edit.removeNote(b, at(2)));
    expect(notes(next)).toEqual(['C5:h D5:q~', 'E5:w']);
  });
  it('a held note that cannot follow into the next chord: that bar is asked about', () => {
    const next = go(start([bar('E5:h F5:h~'), bar('F5+G5:w')]), 0, (b) => edit.movePitch(b, at(1), 1));
    expect(notes(next)).toEqual(['E5:h G5:h~', 'F5+G5:w']);
    expect(next.items.map((i) => [i.bar, i.reasons])).toEqual([[1, ['tied']]]);
  });
  it('one note of a tied chord cut off in the next bar: the bar with the tie is asked about, until it is mended', () => {
    const s = start([bar('C5+E5:w~'), bar('C5+E5:w')]);
    const second = (st: edit.CheckState) => st.score.parts[0].bars[1];
    const low = { ...at(0), pitch: 0 };
    const high = { ...at(0), pitch: 1 };
    for (const to of [edit.removeNote(second(s), high), edit.movePitch(second(s), high, 1), edit.setAccidental(second(s), low, 1)]) {
      const next = edit.checkReducer(s, { type: 'edit', part: 0, bar: 1, to });
      expect(next.items.map((i) => [i.bar, i.reasons])).toEqual([[0, ['tie']]]);
    }
    const moved = edit.checkReducer(s, { type: 'edit', part: 0, bar: 1, to: edit.movePitch(second(s), high, 1) });
    const back = edit.checkReducer(moved, { type: 'edit', part: 0, bar: 1, to: edit.movePitch(second(moved), high, -1) });
    expect(back.items).toEqual([]);
  });
  it('the question about a cut tie ends only when that tie is back', () => {
    const top = { ...at(0), pitch: 1 };
    const low = { ...at(0), pitch: 0 };
    const asked = (s: edit.CheckState) => s.items.map((i) => [i.bar, i.reasons]);
    // Another note of the chord goes and comes back: the first one is still cut off.
    let s = go(start([bar('C5+E5:w~'), bar('C5+E5:w')]), 1, (b) => edit.movePitch(b, top, 1));
    s = go(s, 1, (b) => edit.movePitch(b, low, -1));
    s = go(s, 1, (b) => edit.movePitch(b, low, 1));
    expect(asked(s)).toEqual([[0, ['tie']]]);
    expect(asked(go(s, 1, (b) => edit.movePitch(b, top, -1)))).toEqual([]);
    // One tie instead of another is not the same.
    expect(asked(edit.checkReducer(start([bar('C5+E5:w~'), bar('C5:w'), bar('E5:w')]), { type: 'remove-bar', bar: 1 }))).toEqual([[0, ['tie']]]);
    const up = go(go(start([bar('C5+E5:w~'), bar('C5:w')]), 1, (b) => edit.movePitch(b, at(0), 1)), 1, (b) => edit.movePitch(b, at(0), 1));
    expect(asked(up)).toEqual([[0, ['tie']]]);
  });
  it('another tie instead of the lost one does not end the question, also when the bar with the tie changes', () => {
    const asks = (s: edit.CheckState) => s.items.find((i) => i.bar === 1)?.reasons;
    const up = (b: Bar) => edit.movePitch(b, at(0), 1);
    const down = (b: Bar) => edit.movePitch(b, at(0), -1);
    let s = go(go(start([bar('r:w'), bar('C5+E5:w~'), bar('E5:w')]), 2, down), 2, down);
    expect(asks(s)).toContain('tie');
    s = edit.checkReducer(s, { type: 'context', part: 0, bar: 1, to: { key: -2 } });
    expect(notes(s)).toEqual(['r:w', 'C5+Eb5:w~', 'C5:w']);
    expect(asks(s)).toContain('tie');
    // The bar before takes the chord along.
    expect(asks(go(go(go(start([bar('C5:w~'), bar('C5+E5:w~'), bar('E5:w')]), 2, down), 2, down), 0, up))).toContain('tie');
    // A second tie lost does not make the first one forgotten.
    const g = (b: Bar) => edit.movePitch(b, { ...at(0), pitch: 3 }, 1);
    expect(asks(go(go(go(start([bar('C5:w~'), bar('C5+E5+G5:w~'), bar('C5+D#5!+E5+G5:w')]), 2, g), 0, up), 0, down))).toContain('tie');
  });
  it('a cut said to be right is not part of the next question', () => {
    const [low, top] = [{ ...at(0), pitch: 0 }, { ...at(0), pitch: 1 }];
    let s = go(start([bar('C5+E5:w~'), bar('C5+E5:w')]), 1, (b) => edit.movePitch(b, top, 1));
    s = edit.checkReducer(s, { type: 'right', part: 0, bar: 0 });
    s = go(s, 1, (b) => edit.movePitch(b, low, -1));
    expect(s.items[0].done).toBe(false);
    expect(go(s, 1, (b) => edit.movePitch(b, low, 1)).items).toEqual([]);
  });
  it('both voices tied on the same note: one of the two cut off is asked about', () => {
    const next = go(start([bar('C5:w~', { voice2: ['C5:w~'] }), bar('C5:w', { voice2: ['C5:w'] })]), 1, (b) => edit.movePitch(b, at(0), 1));
    expect(next.items.map((i) => [i.bar, i.reasons])).toContainEqual([0, ['tie']]);
  });
  it('a cut tie somebody said is right is not asked about again', () => {
    const top = { ...at(0), pitch: 1 };
    let s = go(start([bar('C5+E5:w~'), bar('C5+E5:w')]), 1, (b) => edit.movePitch(b, top, 1));
    s = edit.checkReducer(s, { type: 'right', part: 0, bar: 0 });
    s = go(s, 1, (b) => edit.movePitch(b, top, 1));
    expect(s.items.map((i) => [i.bar, i.done])).toEqual([[0, true]]);
  });
  it('a chain changes only the notes it holds', () => {
    const s = start([bar('C5+E5:w~'), bar('C5:w~'), bar('C5+E5:w')]);
    const next = go(s, 0, (b) => edit.movePitch(b, { ...at(0), pitch: 1 }, 1));
    expect(notes(next)).toEqual(['C5+F5:w~', 'C5:w~', 'C5+E5:w']);
  });
  it('a bar taken out that held a whole tied chord, or the end of a tie: asked about', () => {
    const chord = edit.checkReducer(start([bar('C5+E5:w~'), bar('C5+E5:w'), bar('C5:w')]), { type: 'remove-bar', bar: 1 });
    expect(chord.items.map((i) => [i.bar, i.reasons])).toEqual([[0, ['tie']]]);
    const last = edit.checkReducer(start([bar('C5:w'), bar('F5:w~'), bar('F5:w')]), { type: 'remove-bar', bar: 2 });
    expect(last.items.map((i) => [i.bar, i.reasons])).toEqual([[1, ['tie']]]);
  });
  it('another key: what is tied goes along, in the bar and over the bar lines', () => {
    const next = edit.checkReducer(start([bar('C5:w'), bar('F5:h~ F5:h~'), bar('F5:w~'), bar('F5:h F5:h')]), { type: 'context', part: 0, bar: 0, to: { key: 1 } });
    expect(next.score.parts[0].bars.map((b) => b.notes.join(' '))).toEqual(['C5:w', 'F#5:h~ F#5:h~', 'F#5:w~', 'F#5:h F#5:h']);
    expect(next.items).toEqual([]);
    // From the second bar on: the note held from before keeps its sound.
    const late = edit.checkReducer(start([bar('F5:w~'), bar('F5:h F5:h')]), { type: 'context', part: 0, bar: 1, to: { key: 1 } });
    expect(late.score.parts[0].bars[1].notes).toEqual(['F5:h', 'F#5:h']);
  });
  it('a tied chord that splits into two voices is followed into both', () => {
    const s = edit.startCheck({ score: joinPages([plain([bar('C5+E5:w~'), bar('E5:w', { voice2: ['C5:w'] })])]), doubts: [] });
    const next = edit.checkReducer(s, { type: 'edit', part: 0, bar: 0, to: edit.movePitch(s.score.parts[0].bars[0], { ...at(0), pitch: 0 }, 1) });
    expect(next.score.parts[0].bars[1]).toMatchObject({ notes: ['E5:w'], voice2: ['D5:w'] });
    expect(next.items.map((i) => [i.bar, i.reasons])).toEqual([[1, ['tied']]]);
    // Two voices that each hold their own note don't mix.
    const two = edit.startCheck({ score: joinPages([plain([bar('C5:w~', { voice2: ['C5:w~'] }), bar('C5:w', { voice2: ['C5:w'] })])]), doubts: [] });
    const one = edit.checkReducer(two, { type: 'edit', part: 0, bar: 0, to: edit.movePitch(two.score.parts[0].bars[0], at(0), 1) });
    expect(one.score.parts[0].bars[1]).toMatchObject({ notes: ['D5:w'], voice2: ['C5:w'] });
  });
  it('moving the second note away ends a tie inside the bar', () => {
    expect(edit.movePitch(one('F5:h~ F5:h'), at(1), 1).notes).toEqual(['F5:h', 'G5:h']);
    expect(edit.toggleRest(one('F5:h~ F5:h'), at(1)).notes).toEqual(['F5:h', 'r:h']);
  });
  it('and over the bar line the bar before is asked about', () => {
    const s = start([bar('E5:h F5:h~'), bar('F5:h G5:h')]);
    expect(s.items).toEqual([]);
    const next = go(s, 1, (b) => edit.movePitch(b, at(0), 1));
    expect(next.items.map((i) => [i.bar, i.reasons])).toEqual([[0, ['tie']]]);
  });
});

describe('signs that are everybody’s', () => {
  it('another staff’s other reading leaves them alone', () => {
    const two = (low: string, marks: string[]) => [page([part([bar(Q4, { marks })]), part([bar(low)], { name: 'Trombone', clef: 'bass' })])];
    const s = edit.startCheck(checkPages(two('C3:w', ['repeat-end']), two('D3:w', [])));
    const marks = (x: edit.CheckState) => x.score.parts.map((p) => p.bars[0].marks);
    const low = edit.checkReducer(s, { type: 'other', part: 1, bar: 0 });
    expect(low.score.parts[1].bars[0].notes).toEqual(['D3:w']);
    expect(marks(low)).toEqual([['repeat-end'], ['repeat-end']]);
    // Chosen on the first staff, where they are asked about, they change for all.
    expect(marks(edit.checkReducer(s, { type: 'other', part: 0, bar: 0 }))).toEqual([[], []]);
  });
});

describe('a bar put in by hand', () => {
  it('can come before the first, and says it is empty', () => {
    const pages = [plain([bar('C5:q'), bar(Q4)])];
    const next = edit.checkReducer(edit.startCheck(checkPages(pages, pages)), { type: 'add-bar', after: -1 });
    expect(next.score.parts[0].bars.map((b) => b.notes[0] ?? 'R')).toEqual(['R', 'C5:q', 'C5:q']);
    expect(next.items.find((i) => i.bar === 0)?.reasons).toEqual(['added']);
    expect(next.score.pages).toHaveLength(3);
  });
});

it('a chord typed as Do Re Mi', () => {
  const b = one(Q4);
  expect(edit.setChord(b, 0, 'sol7')?.chords[0]).toMatch(/^G7@/);
  expect(edit.setChord(b, 0, 'fadd9')?.chords[0]).toMatch(/^Fadd9@/);
  expect(edit.setChord(b, 0, 'Do7')).toBeNull();
});
