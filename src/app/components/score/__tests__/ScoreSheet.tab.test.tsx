// The score as it is drawn: a tab in another key, and what the page says about it.
import React from 'react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { cleanup, render, waitFor } from '@testing-library/react';
import { ScoreSheet } from '../ScoreSheet';
import { play, rest, tabFile } from '@/lib/score/__tests__/tabFile';

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => ({ font: '', measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = function (this: SVGElement) { return { x: 0, y: 0, width: (this.textContent ?? '').length * 8, height: 12 }; };
  for (const w of ['clientWidth', 'offsetWidth']) Object.defineProperty(HTMLElement.prototype, w, { configurable: true, get: () => 800 });
});
afterEach(cleanup);

const G = '3 2 0 0 0 3', FMAJ7 = 'x x 3 2 1 0';
async function sheet(xml: string, by: number) {
  const ui = (semitones: number) => <ScoreSheet xml={xml} label="Porch Light, Electric Guitar" size={24} semitones={semitones} />;
  const { container, rerender } = render(ui(by));
  const ready = () => waitFor(() => expect(container.querySelector('[data-score-sheet=ready]')).toBeTruthy(), { timeout: 10_000 });
  await ready();
  return {
    says: () => container.querySelector('[data-tab-says]')?.textContent ?? '',
    texts: () => [...container.querySelectorAll('svg text')].map((e) => e.textContent),
    to: async (n: number) => { rerender(ui(n)); await ready(); },
    box: container,
  };
}

it('two semitones down: chords whole, nothing to say; and back', async () => {
  const s = await sheet(tabFile([play(FMAJ7)]), -2);
  expect(s.texts()).toEqual(expect.arrayContaining(['6', '5', '3']));
  expect(s.says()).toBe('');
  await s.to(0);
  expect(s.texts()).toEqual(expect.arrayContaining(['3', '2', '1', '0']));
});
it('a note left out and a note the strings don’t have are said over the score, in that key only', async () => {
  const s = await sheet(tabFile([play(G, '0 x x x x x')]), -2);
  expect(s.texts()).toContain('?');
  expect(s.says()).toBe('Some chords don’t fit the strings in this key: the tab leaves out doubled notes. The ? in the tab marks what these strings can’t play in this key: read the notes.');
  await s.to(2);
  expect(s.says()).toBe('');
  expect(s.texts()).not.toContain('?');
});
it('what the page says comes into a place that was already there, so a screen reader says it', async () => {
  const s = await sheet(tabFile([play('0 x x x x x')]), 0);
  const place = s.box.querySelector('[aria-live=polite]')!;
  expect(place.textContent).toBe('');
  await s.to(-2);
  expect(s.box.querySelector('[data-tab-says]')).toBe(place);
  expect(place.textContent).toContain('?');
});
it('nothing but a tab: its notes, in the key its strings can’t play', async () => {
  const s = await sheet(tabFile([play('0 x x x x x', G)], { tabOnly: true }), -2);
  await waitFor(() => expect(s.says()).toBe('This part can’t be played on these strings in this key: here are the notes instead of the tab.'));
  await waitFor(() => expect(s.box.querySelectorAll('.vf-notehead').length).toBeGreaterThan(3));
  expect(s.texts()).not.toContain('?');
  await s.to(0);
  await waitFor(() => expect(s.texts()).toEqual(expect.arrayContaining(['0', '3', '2'])));
  expect(s.says()).toBe('');
});
it('from its notes back to its tab with a tap, as on an iPhone: the score is there every time', async () => {
  // Without act, which draws between one state and the next: a phone doesn't.
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const was = g.IS_REACT_ACT_ENVIRONMENT;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    const xml = tabFile([play('0 x x x x x', G)], { tabOnly: true });
    const App = () => {
      const [by, setBy] = React.useState(0);
      return <>{[0, -2, -3, 2].map((n) => <button key={n} onClick={() => setBy(n)}>{n}</button>)}<ScoreSheet xml={xml} label="Porch Light" size={24} semitones={by} /></>;
    };
    root.render(<App />);
    const until = async (ok: () => boolean, what: string) => {
      for (let i = 0; i < 60; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 25)); }
      throw new Error(`${what}: ${host.querySelector('[data-score-sheet]')?.getAttribute('data-score-sheet')}`);
    };
    const drawn = (notes: boolean) => () => !!host.querySelector('[data-score-sheet=ready]') && !!host.querySelector('.vf-tabnote') !== notes;
    await until(drawn(false), 'first');
    for (const n of [-2, 0, -2, -3, 0, 2]) {
      [...host.querySelectorAll('button')].find((b) => b.textContent === `${n}`)!.click();
      await until(drawn(n < 0), `key ${n}`);
    }
  } finally {
    root.unmount();
    host.remove();
    g.IS_REACT_ACT_ENVIRONMENT = was;
  }
});
it('the whole score: the part with only a tab turns into notes, the others stay', async () => {
  const low = [play('0 x x x x x')];
  const partOf = (xml: string) => /<part id[\s\S]*<\/part>/.exec(xml)![0];
  const two = tabFile(low).replace('</part-list>', '<score-part id="P2"><part-name>Second Guitar</part-name></score-part></part-list>')
    .replace('</score-partwise>', `${partOf(tabFile(low, { tabOnly: true })).replace('id="P1"', 'id="P2"')}</score-partwise>`);
  const s = await sheet(two, 0);
  expect(s.box.querySelectorAll('.vf-tabnote')).toHaveLength(2);
  await s.to(-2);
  await waitFor(() => expect(s.box.querySelectorAll('.vf-tabnote')).toHaveLength(1));
  expect(s.texts().filter((x) => x === '?')).toHaveLength(1);
  expect(s.says()).toBe('This part can’t be played on these strings in this key: here are the notes instead of the tab. The ? in the tab marks what these strings can’t play in this key: read the notes.');
});
it('the long rests are as wide as their names on the page too', async () => {
  const names = ['Verse 1', 'Pre-Chorus 1', 'Chorus 1', 'Bridge'];
  const s = await sheet(tabFile([...names.flatMap((n) => rest(8, n)), play(FMAJ7)]), 0);
  const wide = names.map((_, i) => parseFloat(s.box.querySelector<HTMLElement>(`[data-measure="${i * 8}"]`)!.style.width));
  expect(wide[1]).toBeGreaterThan(wide[2]);
});
