import { describe, expect, it } from 'vitest';
import { checkPages } from '../checks';
import * as edit from '../edit';
import { joinPages, type Bar } from '../score';
import { bar, plain } from './helpers';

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
    expect(edit.setChord(b, 1, 'F♯ m7').chords).toEqual(['C7@1', 'F#m7@3']);
    expect(edit.setChord(b, 0, '').chords).toEqual(['F7@3']);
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
