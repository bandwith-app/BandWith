// @vitest-environment jsdom
/**
 * A conflict is there only because the two values differ: the sheet says what differs, or says that it isn't shown
 * and who saved theirs. Never that they look the same, or that either one will do.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SongConflictSheet } from '../SongConflictSheet';
import { withPicked } from '@/lib/songSides';

vi.mock('@/app/components/ui/VoiceParts', () => ({ useMemberNames: () => new Map([['toni', 'Toni']]) }));
const own = vi.hoisted(() => ({ only: false }));
vi.mock('@/lib/songBand', () => ({ useOnlyMine: () => own.only }));

afterEach(() => {
  cleanup();
  own.only = false;
});

const saved = () => new Date(Date.now() - 5 * 60_000).toISOString();
const boxes = (field: string, mine: unknown, theirs: unknown, song: object = {}) => {
  const conflict = { theirs: { updated_at: saved(), ...song }, draft: { timeSignature: '', chart: null }, conflicts: [{ field, mine, theirs }], by: 'toni' };
  render(<SongConflictSheet conflict={conflict as never} onClose={vi.fn()} onResolve={vi.fn()} />);
  expect(document.body.textContent).not.toMatch(/look the same|either one/i);
  return [screen.getByText('Yours').nextElementSibling?.textContent ?? '', screen.getByText('Toni’s').nextElementSibling?.textContent ?? ''];
};
const plan = (more: object = {}) => ({ v: 1, file: 'f', bpm: 96, bar1: 0, segments: [], from: 'hand', ok: { grid: true, sections: true, lyrics: true }, sections: [{ name: 'Verse', bars: 8, lines: [{ i: 0, t: 0 }, { i: 1, t: 8 }] }], key: '', track: 1, click: 1, ...more });
const chart = (bar: object) => ({ v: 1, source: 'ireal', title: 'Song', key: 'C', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['G'], ...bar }] }] });

describe('a song conflict says what differs', () => {
  it.each([
    ['the track’s key', 'plan', plan({ key: 'A' }), plan({ key: 'C' }), 'Key: A', 'Key: C'],
    ['how many lines are placed', 'plan', plan(), plan({ sections: [{ name: 'Verse', bars: 8, lines: [{ i: 0, t: 0 }] }] }), 'Lines placed: 2', 'Lines placed: 1'],
    ['where a line is', 'plan', plan(), plan({ sections: [{ name: 'Verse', bars: 8, lines: [{ i: 0, t: 0 }, { i: 1, t: 13 }] }] }), 'Line 2: Verse, Bar 3, beat 1', 'Line 2: Verse, Bar 4, beat 2'],
    ['a tempo change', 'plan', plan({ segments: [{ at: 0, bpm: 96 }, { at: 10_000, bpm: 120 }] }), plan(), 'Tempo change at bar 5: 120 BPM', '96 BPM'],
    ['a bar’s word', 'chart', chart({ text: 'D.C. al Coda' }), chart({}), 'Bar 2: G · D.C. al Coda', 'Bar 2: G'],
    ['a bar’s ending', 'chart', chart({ ending: 1 }), chart({ ending: 2 }), 'Bar 2: G · Ending 1', 'Bar 2: G · Ending 2'],
    ['a repeat sign', 'chart', chart({ repeatEnd: true }), chart({}), 'Bar 2: G · Repeat end', 'Bar 2: G'],
  ])('%s', (_, field, mine, theirs, a, b) => {
    const [m, t] = boxes(field, mine, theirs);
    expect(m).toContain(a);
    expect(t).toContain(b);
    expect(screen.queryByText(/not shown here/)).toBeNull();
  });

  it('two recordings with one name: who saved theirs and when, and how long each is', () => {
    const [m, t] = boxes('audio', { ref: 'b/1/take.mp3', file: null, link: '', seconds: 192 }, { ref: 'b/2/take.mp3', file: null, link: '' }, { duration_seconds: 220 });
    expect(m).toBe('take.mp3 · 3:12');
    expect(t).toBe('take.mp3 · 3:40 · Toni · 5m ago');
  });

  it('line times set here against theirs, read from the song: how many lines on each side', () => {
    const at = { v: 1, hash: 'h', mode: 'tap' };
    const [m, t] = boxes('lines', { on: null, lyrics: '', timing: { ...at, at: [0, 4, 8] } }, null, { line_timing: { ...at, at: [0, 4] } });
    expect(m).toContain('Lines placed: 3');
    expect(t).toContain('Lines placed: 2');
  });

  it('what can’t be said: it is not shown, with who saved theirs and when', () => {
    boxes('lyrics', 'Hold on ', 'Hold on');
    expect(screen.getByText('They differ in ways not shown here. Toni saved theirs 5m ago.')).toBeTruthy();
  });

  it('saved on my own other device: the note names the column it stands under', () => {
    own.only = true;
    render(<SongConflictSheet conflict={{ theirs: { updated_at: saved() }, draft: { timeSignature: '', chart: null }, conflicts: [{ field: 'lyrics', mine: 'Hold on ', theirs: 'Hold on' }], by: 'toni' } as never} onClose={vi.fn()} onResolve={vi.fn()} />);
    expect(screen.getByText('The other device')).toBeTruthy();
    expect(screen.getByText('They differ in ways not shown here. The other device saved it 5m ago.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/theirs was saved/i);
  });

  it('a file picked here keeps its name and size in the question, though its upload was taken back', () => {
    const file = new File(['x'], 'take.mp3');
    const [c] = withPicked([{ field: 'audio', mine: { ref: 'b/1/take.mp3', file: null, link: '' }, theirs: null }], ['b/1/take.mp3'], { audio: { ref: null, file, link: '' }, durationSeconds: 192 } as never);
    expect(c.mine).toEqual({ ref: null, file, link: '', seconds: 192 });
  });
});
