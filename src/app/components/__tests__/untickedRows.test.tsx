/**
 * In every list where people tick rows, the rows not ticked are lighter (owner, Dec 30): one shared style,
 * tickWords. A new tick list uses it, or is counted here with the reason it can't.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SongChecklistSheet } from '@/app/components/songs/SongChecklistSheet';
import { UseKitSheet } from '@/app/components/gear/KitSheets';

const FILES = import.meta.glob<string>(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**'], { eager: true, query: '?raw', import: 'default' });
// Read from disk: the test run gives stylesheets back empty.
let CSS = '';
beforeAll(async () => {
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  const { cwd } = (globalThis as unknown as { process: { cwd(): string } }).process;
  CSS = readFileSync(`${cwd()}/src/styles/unticked.css`, 'utf8');
});

/** What a row people tick is drawn with: the app's boxes, a box by hand, or the role. */
const TICK = /<(?:DotCheckbox|DotCheck|DotTick|CheckDot)\b|type="checkbox"|role(?:=\{?|: ?)[^\n]{0,30}?['"](?:menuitem)?checkbox['"]|'checkbox' \| 'radio'|rounded-\[8px\] border-2 flex items-center justify-center/;
/** How near the shared style stands to the tick of its row. */
const NEAR = 30;

/** Ticks without the style, counted: one more in the same file is looked at again. */
const EXCEPTIONS: Record<string, { ticks: number; why: string }> = {
  'ui/DotCheckbox.tsx': { ticks: 4, why: 'the box itself' },
  'songs/AskToPractise.tsx': { ticks: 1, why: 'the box itself (TickBox): its rows use the style' },
  'quotes/BandPricingModal.tsx': { ticks: 1, why: 'the round box itself (CheckDot)' },
  'event/GigPackingList.tsx': { ticks: 2, why: 'packing: what is left stays strong, what is packed is lighter' },
  'tasks/TodoEditor.tsx': { ticks: 2, why: 'to-dos: open ones stay strong' },
  'views/BandTodosView.tsx': { ticks: 2, why: 'to-dos: open ones stay strong' },
  'event/ReadinessSection.tsx': { ticks: 1, why: 'what is still to do stays strong' },
  'setlists/SiteSetlistSheet.tsx': { ticks: 1, why: 'one option on its own, not a list' },
};
const short = (path: string) => path.replace('/src/app/components/', '').replace('/src/app/', '');

const bare = (src: string) => {
  const lines = src.split('\n');
  return lines.filter((l, i) => TICK.test(l) && !lines.slice(Math.max(0, i - NEAR), i + NEAR + 1).some((n) => n.includes('tickWords('))).length;
};

afterEach(cleanup);

describe('every list where people tick rows', () => {
  it('uses the shared style, or is counted here with its reason', () => {
    const found = Object.fromEntries(Object.entries(FILES).map(([p, src]) => [short(p), bare(src)]).filter(([, n]) => n));
    expect(found).toEqual(Object.fromEntries(Object.entries(EXCEPTIONS).map(([p, e]) => [p, e.ticks])));
  });
});

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe('the shared style', () => {
  it('can be read on every background of a list: 4.5:1 or more', () => {
    const [light, dark, , , darkCard] = [...CSS.matchAll(/--unticked: (#[0-9a-f]{6})/g)].map((m) => m[1]);
    for (const bg of ['#E5E3E0', '#F2F0ED', '#FFFFFF']) expect(contrast(light, bg), `${light} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    for (const bg of ['#313131', '#1C1C1C', '#050505']) expect(contrast(dark, bg), `${dark} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(darkCard, '#3B3B3B')).toBeGreaterThanOrEqual(4.5);
  });

  it('is a color, never opacity, which here means disabled', () => {
    expect(CSS).toContain('opacity: 1 !important');
  });
});

/** The words of a row are lighter; its box is not. */
const words = (row: HTMLElement) => row.querySelector('.bw-unticked');

it('songs to add: a row not ticked has lighter words, a ticked one has not', () => {
  render(<SongChecklistSheet open initiallyChecked={false} onClose={vi.fn()} title="Import song list" rows={[{ id: '1', title: 'Hudson Line', artist: 'The Night Owls', songKey: 'Ebm' }]} actionLabel={(n) => `Add ${n}`} onConfirm={vi.fn()} />);
  const row = screen.getByRole('checkbox', { name: /Hudson Line/ });
  // Nothing ticked yet: the style is on already.
  expect(words(row)?.textContent).toContain('Hudson Line');
  fireEvent.click(row);
  expect(words(row)).toBeNull();
});

it('a kit for a gig: the gig without it is lighter', () => {
  const gig = (id: string, title: string) => ({ id, title, date: '2027-02-01' });
  render(<UseKitSheet open kitName="Small rig" gigs={[gig('a', 'Harbor Hall'), gig('b', 'Pier Room')]} linkedIds={new Set(['a'])} busyId={null} error={null} onClose={vi.fn()} onToggle={vi.fn()} />);
  expect(words(screen.getByRole('checkbox', { name: /Harbor Hall/ }))).toBeNull();
  expect(words(screen.getByRole('checkbox', { name: /Pier Room/ }))?.textContent).toContain('Pier Room');
});
