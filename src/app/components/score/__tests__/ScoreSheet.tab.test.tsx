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
it('nothing but a tab, and one note its strings don’t have: the tab stays, with a ? there and the notes over it', async () => {
  const s = await sheet(tabFile([play('0 x x x x x', FMAJ7), play('3 x x x x x')], { tabOnly: true }), 0);
  expect(s.box.querySelectorAll('.vf-notehead')).toHaveLength(0);
  await s.to(-1);
  await waitFor(() => expect(s.box.querySelectorAll('.vf-notehead').length).toBeGreaterThan(3));
  expect(s.texts().filter((x) => x === '?')).toHaveLength(1);
  expect(s.box.querySelectorAll('.vf-tabnote')).toHaveLength(3);
  expect(s.texts()).toContain('2');
  // The notes are on the page a moment before the words.
  await waitFor(() => expect(s.says()).toBe('The ? in the tab marks what these strings can’t play in this key: read the notes.'));
  await s.to(0);
  await waitFor(() => expect(s.box.querySelectorAll('.vf-notehead')).toHaveLength(0));
  expect(s.texts()).toEqual(expect.arrayContaining(['0', '3', '2']));
  await waitFor(() => expect(s.says()).toBe(''));
});
it('from its notes back to its tab alone with a tap, as on an iPhone: the score is there every time', async () => {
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
    const drawn = (notes: boolean) => () => !!host.querySelector('[data-score-sheet=ready]') && !!host.querySelector('.vf-tabnote') && !!host.querySelector('.vf-notehead') === notes;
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
it('the whole score: the part with only a tab gets its notes, the others stay', async () => {
  const low = [play('0 x x x x x')];
  const partOf = (xml: string) => /<part id[\s\S]*<\/part>/.exec(xml)![0];
  const two = tabFile(low).replace('</part-list>', '<score-part id="P2"><part-name>Second Guitar</part-name></score-part></part-list>')
    .replace('</score-partwise>', `${partOf(tabFile(low, { tabOnly: true })).replace('id="P1"', 'id="P2"')}</score-partwise>`);
  const s = await sheet(two, 0);
  expect(s.box.querySelectorAll('.vf-tabnote')).toHaveLength(2);
  await s.to(-2);
  await waitFor(() => expect(s.box.querySelectorAll('.vf-notehead')).toHaveLength(2));
  expect(s.texts().filter((x) => x === '?')).toHaveLength(2);
  await waitFor(() => expect(s.says()).toBe('The ? in the tab marks what these strings can’t play in this key: read the notes.'));
});
it('the full score: every note, and every bar’s room, knows its own staff whichever part gets notes over its tab', async () => {
  const rect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) { return this.closest('.vf-stavenote, .vf-tabnote') ? new DOMRect(10, 10, 8, 8) : rect.call(this); };
  try {
    const OK = play(FMAJ7), LOW = play('0 x x x x x');
    const three = (acoustic: typeof OK, bass: string) => {
      const files = [tabFile([acoustic], { tabOnly: true }), tabFile([OK]), tabFile([play(bass)], { tabOnly: true, on: 'bass' })];
      const parts = files.map((f, i) => /<part id[\s\S]*<\/part>/.exec(f)![0].replace('id="P1"', `id="P${i + 1}"`)).join('');
      return files[0].replace(/<part-list>[\s\S]*$/, `<part-list>${['Acoustic', 'Voice', 'Bass'].map((n, i) => `<score-part id="P${i + 1}"><part-name>${n}</part-name></score-part>`).join('')}</part-list>${parts}</score-partwise>`);
    };
    for (const [acoustic, bass, lower] of [[OK, '0 x x x', '0 1 2 3+ 3'], [LOW, '3 x x x', '0+ 0 1 2 3'], [LOW, '0 x x x', '0+ 0 1 2 3+ 3'], [OK, '3 x x x', '0 1 2 3']] as const) {
      const xml = three(acoustic, bass);
      let seen: { staves: string; added: number } | null = null;
      const over: NonNullable<React.ComponentProps<typeof ScoreSheet>['over']> = (boxes, _, notes) => {
        const byTop = [...new Map(notes.map((n) => [n.lines[0], `${n.staff}${n.added ? '+' : ''}`]))].sort((a, b) => a[0] - b[0]);
        seen = { staves: byTop.map((x) => x[1]).join(' '), added: boxes[0]?.added?.length ?? 0 };
        for (const s of boxes[0]?.added ?? []) expect(s.at < s.to && s.to < boxes[0].height).toBe(true);
        return null;
      };
      const ui = (by: number) => <ScoreSheet xml={xml} label="Porch Light" size={24} semitones={by} names over={over} />;
      const { rerender } = render(ui(0));
      const until = (staves: string) => waitFor(() => expect(seen).toEqual({ staves, added: staves.split('+').length - 1 }), { timeout: 10_000 });
      await until('0 1 2 3');
      rerender(ui(-1));
      await until(lower);
      rerender(ui(0));
      await until('0 1 2 3');
      cleanup();
    }
  } finally {
    Element.prototype.getBoundingClientRect = rect;
  }
}, 30_000);
it('a key its strings can’t play all of, and back: the score never goes away, and the bar on top of the screen, or the one being played, stays there', async () => {
  // Every line of the page somewhere, as a browser has it: the page scrolls, the score is 100 px down it.
  const rect = Element.prototype.getBoundingClientRect;
  const heights = ['scrollHeight', 'clientHeight'].map((k) => [k, Object.getOwnPropertyDescriptor(Element.prototype, k)!] as const);
  try {
    const xml = tabFile(Array.from({ length: 60 }, (_, i) => play(i % 9 ? FMAJ7 : '0 x x x x x', G)), { tabOnly: true });
    const ui = (by: number) => <div data-testid="page" style={{ overflowY: 'auto' }}><ScoreSheet xml={xml} label="Porch Light" size={24} semitones={by} /></div>;
    const { container, rerender, getByTestId } = render(ui(0));
    const page = getByTestId('page');
    Object.defineProperty(page, 'scrollHeight', { value: 9000 });
    Object.defineProperty(page, 'clientHeight', { value: 700 });
    Element.prototype.getBoundingClientRect = function (this: Element) { return this.hasAttribute('data-score-sheet') ? new DOMRect(0, 100 - page.scrollTop, 800, 5000) : rect.call(this); };
    const sheetIs = () => container.querySelector('[data-score-sheet]')!.getAttribute('data-score-sheet');
    await waitFor(() => expect(sheetIs()).toBe('ready'), { timeout: 10_000 });
    const cell = (bar: number) => container.querySelector<HTMLElement>(`[data-measure="${bar}"]`)!;
    const top = (bar: number) => 100 - page.scrollTop + parseFloat(cell(bar).style.top);
    page.scrollTop += top(45) - 20;
    const seen = new Set<string | null>();
    const watch = new MutationObserver(() => { seen.add(sheetIs()); if (!container.querySelector('svg')) seen.add('no score'); });
    watch.observe(container, { subtree: true, childList: true, attributes: true });
    const find = () => Array.from({ length: 60 }, (_, i) => i).find((i) => top(i) + parseFloat(cell(i).style.height) / 2 > 700 / 4)!;
    const go = async (by: number, bar: number, y: number) => {
      const notes = by < 0;
      rerender(ui(by));
      await waitFor(() => { expect(!!container.querySelector('.vf-notehead')).toBe(notes); expect(sheetIs()).toBe('ready'); }, { timeout: 10_000 });
      await new Promise((r) => setTimeout(r, 30));
      expect(Math.abs(top(bar) - y), `key ${by}, bar ${bar}`).toBeLessThan(2);
    };
    // Key after key, the same bar.
    const bar = find(), y = top(bar);
    expect(bar).toBeGreaterThan(20);
    for (const by of [-1, -2, 0, 2, -3, 0]) await go(by, bar, y);
    // They scrolled: the bar there now.
    page.scrollTop -= 300;
    const next = find();
    expect(next).toBeLessThan(bar);
    await go(-1, next, top(next));
    // Play is on: the bar being played.
    cell(bar).setAttribute('data-follow-now', '');
    page.scrollTop += top(bar) - 400;
    await go(0, bar, 400);
    watch.disconnect();
    expect([...seen]).toEqual(['ready']);
  } finally {
    Element.prototype.getBoundingClientRect = rect;
    heights.forEach(([k, d]) => Object.defineProperty(Element.prototype, k, d));
  }
}, 40_000);
it('the long rests are as wide as their names on the page too', async () => {
  const names = ['Verse 1', 'Pre-Chorus 1', 'Chorus 1', 'Bridge'];
  const s = await sheet(tabFile([...names.flatMap((n) => rest(8, n)), play(FMAJ7)]), 0);
  const wide = names.map((_, i) => parseFloat(s.box.querySelector<HTMLElement>(`[data-measure="${i * 8}"]`)!.style.width));
  expect(wide[1]).toBeGreaterThan(wide[2]);
});
