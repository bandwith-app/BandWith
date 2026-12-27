/**
 * The filters over a list take one row (owner, Dec 27): on a computer Gear's took five, and three items were
 * in sight. What doesn't fit is behind More, for a mouse and a keyboard; the choice in force is on the row.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { chipsThatFit, FilterRow } from '../FilterRow';

const LABELS = ['All', 'Needs a look', 'Instruments', 'Cables', 'Microphones', 'Speakers', 'Stands', 'Lighting', 'Cases', 'Keys', 'Other'];
let room = 376;
let letter = 8;
// jsdom has no layout: a chip is as wide as its words, the row as its column.
const size = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
beforeEach(() => {
  [room, letter] = [376, 8];
  size.mockImplementation(function (this: HTMLElement) {
    const w = this.getAttribute('role') === 'group' ? room : this.style.display === 'none' ? 0 : 34 + letter * (this.textContent ?? '').length;
    return { width: w, height: 36, left: 0, right: w, top: 0, bottom: 36, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  });
  mouse(true);
});
afterEach(cleanup);
const mouse = (on: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({ matches: on && query.includes('pointer: fine'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList);
};

function Gear({ start = 'All' }: { start?: string }) {
  const [value, setValue] = React.useState(start);
  return <FilterRow label="Category" choices={LABELS.map((l, i) => ({ key: l, label: l, count: i + 1 }))} value={value} onPick={setValue} />;
}
const chips = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('data-chip'));
const names = () => chips().map((b) => b.querySelector('.truncate')!.textContent);
const more = () => screen.queryByRole('button', { name: 'More: Category' });
/** How many rows the chips in sight take, in a column `room` wide. */
const rows = () => {
  let [n, x] = [1, 0];
  for (const b of screen.getAllByRole('button')) {
    const w = b.parentElement!.getBoundingClientRect().width;
    if (x && x + w > room + 0.5) [n, x] = [n + 1, 0];
    x += w + 8;
  }
  return n;
};

describe('which chips stay', () => {
  it('all when they fit; else in order, with the chosen one, beside More', () => {
    expect(chipsThatFit([50, 50, 50], 40, 0, 166)).toEqual([0, 1, 2]);
    expect(chipsThatFit([50, 50, 50], 40, 0, 165)).toEqual([0, 1]);
    // Half a px short is short: the chosen one's word was cut ("AL…").
    expect(chipsThatFit([50.4, 50, 50], 40, 0, 166)).toEqual([0, 1]);
    expect(chipsThatFit([50, 50, 50], 40, 2, 165)).toEqual([0, 2]);
    expect(chipsThatFit([50, 90, 50, 50], 40, 0, 160)).toEqual([0]);
    // The largest text: only the chosen one, and More.
    expect(chipsThatFit([80, 200, 200], 90, 2, 250)).toEqual([2]);
  });
});

it('one row at every width, larger text too, the choice in force always on it', () => {
  for (const [w, l] of [[376, 8], [320, 8], [376, 16], [420, 16], [900, 8]]) {
    [room, letter] = [w, l];
    for (const start of ['All', 'Lighting', 'Other']) {
      render(<Gear start={start} />);
      expect(names()).toContain(start);
      expect(chips().find((b) => b.getAttribute('aria-pressed') === 'true')!.textContent).toContain(start);
      expect([w, l, start, rows()]).toEqual([w, l, start, 1]);
      expect(more()).toBeTruthy();
      cleanup();
    }
  }
});

it('they all fit: no More', () => {
  room = 4000;
  render(<Gear />);
  expect(names()).toEqual(LABELS);
  expect(more()).toBeNull();
});

it('More opens the others; the one picked is on the row and has the focus', () => {
  render(<Gear />);
  const onRow = names();
  fireEvent.click(more()!);
  const items = screen.getAllByRole('menuitemradio');
  // Between the row and the menu, each once.
  expect([...onRow, ...items.map((i) => i.firstChild!.textContent)]).toEqual(LABELS);
  expect(document.activeElement).toBe(items[0]);
  fireEvent.keyDown(items[0], { key: 'ArrowUp' });
  expect(document.activeElement).toBe(items[items.length - 1]);
  fireEvent.keyDown(document.activeElement!, { key: 'Home' });
  expect(document.activeElement).toBe(items[0]);
  fireEvent.click(items.find((i) => i.textContent!.startsWith('Lighting'))!);
  expect(screen.queryByRole('menu')).toBeNull();
  expect(names()).toContain('Lighting');
  expect(rows()).toBe(1);
  expect(document.activeElement?.textContent).toContain('Lighting');
});

it('Tab leaves the menu, back on More', () => {
  render(<Gear />);
  fireEvent.click(more()!);
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(screen.queryByRole('menu')).toBeNull();
  expect(document.activeElement).toBe(more());
});

it('a finger pushes the row: every filter is on it, no More', () => {
  mouse(false);
  render(<Gear />);
  expect(names()).toEqual(LABELS);
  expect(more()).toBeNull();
});

it('a gig has its date: on its chip after the name, never cut, and in More', () => {
  room = 320;
  const picked = vi.fn();
  render(<FilterRow label="For a band event" choices={[{ key: '', label: 'None' }, { key: 'a', label: 'Rooftop', end: 'Jan 8' }, { key: 'b', label: 'Hudson Valley Wedding', end: 'Jan 9' }, { key: 'c', label: 'No day yet', end: '' }]} value="a" onPick={picked} />);
  const chip = screen.getByRole('button', { name: 'Rooftop · Jan 8' });
  // The chosen one's name is never cut away: two lines when it must, the date under it.
  expect(chip.querySelector('[data-chip-name]')!.textContent).toBe('Rooftop');
  expect(chip.querySelector('[data-chip-name]')!.className).toContain('line-clamp-2');
  expect(chip.querySelector('.truncate')).toBeNull();
  expect(chip.parentElement!.hasAttribute('data-named')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'More: For a band event' }));
  const wedding = screen.getByRole('menuitemradio', { name: /Hudson Valley Wedding/ });
  expect(wedding.textContent).toBe('Hudson Valley WeddingJan 9');
  fireEvent.click(wedding);
  expect(picked).toHaveBeenCalledWith('b');
});

/** Every list shows this one, and no style puts their filters on a second line. */
it('every list’s filters use it, and the gigs of a contract', () => {
  const views = import.meta.glob('/src/app/views/{InventoryView,SetlistManagerView,ContractsView,PastEventsView,EventsView}.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const css = import.meta.glob('/src/styles/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  expect(Object.values(views).filter((s) => s.includes('<FilterRow')).length).toBe(5);
  // The contract's gigs too; no row of its own that slides sideways.
  expect(Object.entries(views).find(([k]) => k.includes('Contracts'))![1].match(/<FilterRow/g)).toHaveLength(2);
  for (const s of Object.values(views)) expect(s).not.toMatch(/overflow-x-auto[^"]*-mx-4/);
  for (const s of Object.values(css)) for (const [, body] of s.matchAll(/\.bw-(?:chip|filter)-row[^{}]*\{([^}]*)\}/g)) expect(body).not.toMatch(/wrap/);
});

it('with a finger there is no More, not even one out of sight', () => {
  mouse(false);
  const { container } = render(<Gear />);
  expect(chips()).toHaveLength(LABELS.length);
  expect(container.querySelector('[data-more-filters]')).toBeNull();
});
