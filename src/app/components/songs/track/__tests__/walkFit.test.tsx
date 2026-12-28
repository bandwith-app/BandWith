/** A grid that doesn't fill the file, or runs past it, is never said to match. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { TrackSections } from '../TrackSections';
import type { Track } from '../useTrack';

afterEach(cleanup);

const track = (bars: number, len: number, ok = false) =>
  ({ plan: { sections: [{ name: 'Verse', bars, lines: [] }], ok: { grid: true, sections: ok, lyrics: false } }, starts: [0], total: bars, len, num: 4, sel: 0, tick: 0, hasFile: true, lines: [], put: vi.fn(), setSel: vi.fn(), pick: vi.fn() }) as unknown as Track;
const show = (bars: number, len: number, ok = false) => render(<TrackSections track={track(bars, len, ok)} onDone={() => {}} />);

describe('the sections against the file', () => {
  it.each([[4, 41], [60, 41]])('%i bars on a file of %i: no “They match”, only a way to keep them', (bars, len) => {
    const { container } = show(bars, len);
    expect(screen.queryByRole('button', { name: 'They match' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep anyway' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/match/i);
  });
  it('kept anyway: still not said to match', () => {
    const { container } = show(4, 41, true);
    expect(container.textContent).not.toMatch(/match/i);
  });
  it('a bar of ring-out at the end is the whole track', () => {
    show(40, 41);
    expect(screen.getByRole('button', { name: 'They match' })).toBeTruthy();
  });
});
