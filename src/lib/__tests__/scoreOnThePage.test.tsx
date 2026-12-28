// The score on the song's own page (2.0): on the song's bars, whatever way each is written.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ScorePane } from '@/app/components/score/ScorePane';
import { drawnCell } from '@/lib/songPage/drawnCell';
import { playOut, writtenOut } from '@/lib/songPage/play';
import { songOf } from '@/lib/songPage/__tests__/fixtures';
import { demoScore } from '@/lib/songPage/__tests__/scoreFixtures';
import { scoreParts } from '@/lib/score/parts';
import { musicXmlForm } from '@/lib/musicxml';
import type { SongChart } from '@/lib/ireal';

const tide = songOf('slow-tide');
const xml = demoScore('slow-tide', tide.t, tide.own!)!;
vi.mock('@/lib/score/store', () => ({ scoreText: () => Promise.resolve(xml) }));
// The engraver needs a real page: here, only what each bar is called.
vi.mock('@/app/components/score/ScoreSheet', () => ({
  scoreZoom: () => 1,
  ScoreSheet: ({ cells, label }: { cells?: string[]; label: string }) => (
    <div role="img" aria-label={label}>
      {(cells ?? []).map((c, i) => <span key={i} data-testid="bar" data-cell={c.split(' ')[0]} data-cells={c.includes(' ') ? c : undefined} />)}
    </div>
  ),
}));
afterEach(cleanup);

const digital = { songId: 's1', path: 'p', fileName: 'a.musicxml', players: {}, parts: scoreParts(xml), form: musicXmlForm(xml) };
async function pane(song: { chart: SongChart | null; lyrics: string | null }, bars: number, full = false, part = digital.parts[1].id) {
  localStorage.setItem('bw-score-part:s1', part);
  const { container } = render(<ScorePane page={{ bars, full }} song={{ ...song, score: null, digital: digital as never }} size={24} muted="" title={tide.t} />);
  await screen.findByRole('img');
  return { box: container, cells: screen.queryAllByTestId('bar') };
}
const still = /this score doesn’t follow Play/;

describe('the score on the song’s page', () => {
  it('every bar the song plays is on it, by the song’s own name: chart, chart written another way, whole score', async () => {
    const own = tide.own!;
    for (const [chart, part] of [[own, digital.parts[1].id], [writtenOut(own).chart, digital.parts[1].id], [writtenOut(own).chart, '*full']] as const) {
      const { box } = await pane({ chart, lyrics: tide.lyrics }, tide.bars, false, part);
      for (const b of playOut(chart).flatMap((p) => p.bars)) expect(drawnCell(box, `${b.s}:${b.b}`), `${b.s}:${b.b}`).toBeTruthy();
      expect(screen.queryByText(still)).toBeNull();
      cleanup();
    }
  });

  it('words and no chart: each bar by its place in the song', async () => {
    const { box } = await pane({ chart: null, lyrics: tide.lyrics }, tide.bars);
    const at = Array.from({ length: tide.bars }, (_, i) => drawnCell(box, `@${i}`));
    expect(at.every(Boolean)).toBe(true);
    // The verse comes back after the D.S.: the same bar, lit again.
    expect(at[4]).toBe(at[24]);
  });

  it('no repeat signs: every bar once each time it is played', async () => {
    const { cells } = await pane({ chart: tide.own!, lyrics: tide.lyrics }, tide.bars, true);
    expect(cells).toHaveLength(tide.bars);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(`Score: Slow Tide, Guitar, ${tide.bars} bars`);
  });

  it('another number of bars: it says so, and no bar lights', async () => {
    const { cells } = await pane({ chart: null, lyrics: tide.lyrics }, tide.bars + 4);
    expect(cells).toHaveLength(0);
    expect(screen.getByText(`${tide.bars} bars, the song plays ${tide.bars + 4}: this score doesn’t follow Play.`)).toBeTruthy();
  });

  it('the part’s button is in the page’s head, in both its places, and not over the notes that scroll', async () => {
    localStorage.setItem('bw-score-part:s1', digital.parts[1].id);
    const [menu, top] = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
    const song = { chart: tide.own!, lyrics: tide.lyrics, score: null, digital: digital as never };
    const [onPage, onTouch, onSheet] = [vi.fn(), vi.fn(), vi.fn()];
    render(
      <div onClick={onPage} onPointerDown={onPage}>
        <ScorePane heads={{ menu, page: top, onTouch, onSheet }} page={{ bars: tide.bars, full: false }} song={song} size={24} muted="" title={tide.t} />
      </div>,
    );
    await screen.findByRole('img');
    const name = /^Part: Guitar\. Change$/;
    for (const el of [menu, top]) expect(within(el).getByRole('button', { name })).toBeTruthy();
    expect(within(screen.getByTestId('score-pane')).queryByRole('button', { name })).toBeNull();
    // Beside the button in the menu: a touch on the menu, which stays; the page doesn't take it as its own.
    fireEvent.pointerDown(menu.querySelector('[data-score-head]')!);
    fireEvent.click(menu.querySelector('[data-score-head]')!);
    expect(onPage).not.toHaveBeenCalled();
    expect(onTouch).toHaveBeenCalledTimes(1);
    // The list of parts holds the menu while it is open.
    fireEvent.click(within(menu).getByRole('button', { name }));
    expect(onSheet).toHaveBeenLastCalledWith(true);
    menu.remove();
    top.remove();
  });
});
