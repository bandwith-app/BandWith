// @vitest-environment jsdom
/** Yours and theirs never read the same: a choice between two equal boxes is no choice. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SongConflictSheet } from '../SongConflictSheet';

vi.mock('@/app/components/ui/VoiceParts', () => ({ useMemberNames: () => new Map([['toni', 'Toni']]) }));
vi.mock('@/lib/songBand', () => ({ useOnlyMine: () => false }));

afterEach(cleanup);

const boxes = (field: string, mine: unknown, theirs: unknown) => {
  const conflict = { theirs: {}, draft: {}, conflicts: [{ field, mine, theirs }], by: 'toni' };
  render(<SongConflictSheet conflict={conflict as never} onClose={vi.fn()} onResolve={vi.fn()} />);
  return [screen.getByText('Yours').nextElementSibling?.textContent ?? '', screen.getByText('Toni’s').nextElementSibling?.textContent ?? ''];
};
const words = (last: string) => ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', last].join('\n');
const chart = (chord: string) => ({ v: 1, source: 'ireal', title: 'Song', key: 'C', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: [chord] }] }] });
const plan = (bars: number) => ({ v: 1, file: 'f', bpm: 96, bar1: 0, segments: [], from: 'hand', ok: {}, sections: [{ name: 'Verse', bars, lines: [] }], key: '', track: 1, click: 1 });

describe('the song conflict', () => {
  it.each([
    ['lyrics changed far down', 'lyrics', words('Mine at the end'), words('Theirs at the end'), 'Mine at the end', 'Theirs at the end'],
    ['charts with one other chord', 'chart', chart('G7'), chart('Am'), 'G7', 'Am'],
    ['two tracks', 'plan', plan(8), plan(16), 'Verse 8', 'Verse 16'],
  ])('%s: each box shows its own', (_, field, mine, theirs, a, b) => {
    const [m, t] = boxes(field, mine, theirs);
    expect(m).toContain(a);
    expect(t).toContain(b);
    // Said near the top of the box, which shows six lines.
    expect(m.split('\n').findIndex((l) => l.includes(a))).toBeLessThan(6);
  });

  it('a picked file with the name of the stored one says its size', () => {
    const [m, t] = boxes('audio', { file: new File(['x'.repeat(2_500_000)], 'take.mp3'), link: '', ref: null }, { file: null, link: '', ref: 'https://x.test/a/take.mp3' });
    expect([m, t]).toEqual(['take.mp3 · 2.5 MB', 'take.mp3 · Toni']);
  });
});
