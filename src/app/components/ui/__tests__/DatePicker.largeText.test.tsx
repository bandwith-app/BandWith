/** The day picker with the phone's text enlarged: the picked day comes into view once, and turning the month stays where the finger is. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const free = vi.hoisted(() => ({ of: (_from: string): Map<string, { free: number; total: number }> | null => null, draw: () => {} }));
vi.mock('@/lib/bandAvailability', async (orig) => {
  const React = await import('react');
  return {
    ...(await orig<typeof import('@/lib/bandAvailability')>()),
    // As the real one: a new map for each month on screen.
    useBandFreeDays: ({ from }: { from: string }) => {
      const [n, set] = React.useState(0);
      free.draw = () => set((x: number) => x + 1);
      return React.useMemo(() => free.of(from), [from, n]);
    },
  };
});

import { DatePicker } from '../DatePicker';

const days = (from: string) => new Map([[`${from.slice(0, 8)}15`, { free: 3, total: 5 }]]);
const frame = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const real = Element.prototype.scrollIntoView;
let seen: string[] = [];
const Picker = () => {
  const [day, setDay] = React.useState('2099-01-15');
  // Every day has a gig: the sheet stays open on a tap.
  return <DatePicker value={day} onChange={setDay} placeholder="Select date" events={[15, 20].map((d) => ({ date: `2099-01-${d}`, kind: 'gig' })) as never} />;
};
const openIt = () => fireEvent.click(screen.getByRole('button', { name: /2099/ }));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  document.body.classList.add('bw-large-text');
  seen = [];
  // The month turns only once it has a width.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320);
  Element.prototype.scrollIntoView = function (this: Element) { if (this.getAttribute('aria-pressed') === 'true') seen.push(this.getAttribute('aria-label')!); };
  free.of = days;
});
afterEach(() => {
  cleanup();
  document.body.removeAttribute('class');
  Element.prototype.scrollIntoView = real;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the picked day in the picker, text enlarged', () => {
  it('turning the month, there and back, never scrolls to it again', async () => {
    render(<Picker />);
    openIt();
    await frame();
    expect(seen).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await waitFor(() => expect(screen.getByText('February 2099')).toBeTruthy());
    await frame();
    expect(seen).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    await waitFor(() => expect(screen.getByText('January 2099')).toBeTruthy());
    await frame();
    expect(seen).toHaveLength(1);
  });

  it('once more when "3 of 5 free" makes the footer taller, and for another day', async () => {
    free.of = () => null;
    render(<Picker />);
    openIt();
    await frame();
    expect(seen).toHaveLength(1);
    free.of = days;
    act(() => free.draw());
    await frame();
    expect(screen.getByText('3 of 5 free')).toBeTruthy();
    expect(seen).toHaveLength(2);
    act(() => free.draw());
    await frame();
    expect(seen).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /January 20, 2099/ }));
    await frame();
    expect(seen).toHaveLength(3);
    expect(seen[2]).toMatch(/January 20/);
  });

  it('closed and opened again, it comes into view again; at the normal size it never scrolls', async () => {
    render(<Picker />);
    openIt();
    await frame();
    fireEvent.click(screen.getByRole('button', { name: /^Select / }));
    await frame();
    openIt();
    await frame();
    expect(seen).toHaveLength(2);
    cleanup();
    document.body.removeAttribute('class');
    render(<Picker />);
    openIt();
    await frame();
    expect(seen).toHaveLength(2);
  });
});
