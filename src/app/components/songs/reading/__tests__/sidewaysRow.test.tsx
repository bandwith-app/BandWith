/** A phone on its side: one row at the bottom. What doesn't fit between the views and Play leaves; Play and the views never do. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QuickRow, SongMainRow, type RowMiddle } from '../SongMenus';

let room = 800;
beforeEach(() => {
  // The row is `room` wide; the views and Play take 400, what stands between them says its own width.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    if (!this.hasAttribute('data-main-row')) return 0;
    return 400 + [...this.querySelectorAll<HTMLElement>('[data-w]')].reduce((n, e) => n + Number(e.dataset.w), 0);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  room = 800;
});

const onPick = vi.fn();
const row = (middle: RowMiddle[]) => (
  <SongMainRow tabs={['lyrics', 'structure']} tab="lyrics" onPick={onPick} onChords={vi.fn()} play={{ is: 'stopped', label: 'Play', short: 'Play', icon: null, onPress: vi.fn() }} panelId="p" middle={middle} />
);
const wide = { key: 'wide', node: () => <span data-w="300">Next Harbor Lights</span> };
const narrow = { key: 'narrow', node: () => <span data-w="80">Next song</span> };

describe('the only row at the bottom', () => {
  it('takes the first thing that fits', () => {
    render(row([wide, narrow]));
    expect(screen.getByText('Next Harbor Lights')).toBeTruthy();
    cleanup();
    room = 667;
    render(row([wide, narrow]));
    expect(screen.queryByText('Next Harbor Lights')).toBeNull();
    expect(screen.getByText('Next song')).toBeTruthy();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Play' }).textContent).toBe('Play');
  });

  it('what must be there and doesn’t fit gets its own row over it', () => {
    room = 500;
    render(row([wide, { key: 'over', above: <p>Verse 1 · Bar 2</p> }]));
    expect(screen.queryByText('Next Harbor Lights')).toBeNull();
    expect(screen.getByText('Verse 1 · Bar 2').closest('[data-main-row]')).toBeNull();
  });

  it('a quick setting opened takes the views’ place; done, or gone by itself, they are back', () => {
    const quick: RowMiddle = { key: 'quick', node: (alone) => <QuickRow inline onOpen={alone} items={[{ id: 'size', label: 'Size', value: '24', control: <button type="button">Larger</button> }]} /> };
    const { rerender } = render(row([quick, { key: '' }]));
    const views = () => screen.getByRole('tablist').parentElement!.className;
    fireEvent.click(screen.getByRole('button', { name: /Size/ }));
    expect(views()).toContain('hidden');
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(views()).not.toContain('hidden');
    fireEvent.click(screen.getByRole('button', { name: /Size/ }));
    expect(views()).toContain('hidden');
    act(() => rerender(row([narrow])));
    expect(views()).not.toContain('hidden');
  });
});

describe('a phone on its side with its largest text: the quick settings leave, they never make a second line', () => {
  it('also after a value in them has changed ("Size: Fit", then "Size: 24")', () => {
    // The names don't fit beside Chords and Play at any level; the quick settings never do.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') === 'tablist') return 310;
      return this.querySelector('[data-w]') && !this.className.includes('flex-wrap') ? 1200 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.getAttribute('role') === 'tablist' ? 180 : 800; });
    const quick = (size: string): RowMiddle => ({ key: `quick ${size}`, node: () => <span data-w="1">Size {size}</span> });
    const { rerender } = render(row([quick('Fit'), { key: '' }]));
    expect(screen.queryByText('Size Fit')).toBeNull();
    rerender(row([quick('24'), { key: '' }]));
    expect(screen.queryByText('Size 24')).toBeNull();
  });
});

describe('names too long for the row (German at the phone’s largest text)', () => {
  const draw = (names: number) => {
    // The names take `names`; side by side with Chords and Play they have 180.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.getAttribute('role') === 'tablist' ? names : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.getAttribute('role') === 'tablist' && !this.className.includes('basis-full') ? 180 : 358; });
    render(<SongMainRow tabs={['lyrics', 'structure', 'score']} tab="lyrics" onPick={onPick} chords={false} onChords={vi.fn()} play={{ is: 'stopped', label: 'Play', short: 'Play', icon: null, onPress: vi.fn() }} panelId="p" />);
    return document.querySelector('[data-main-row]')!;
  };
  it('they get a line of their own over Chords and Play, so none is cut ("CHA")', () => {
    const main = draw(310);
    expect(main.getAttribute('data-level')).toBe('3');
    expect(main.className).toContain('flex-wrap');
    expect(screen.getByRole('tablist').className).toContain('basis-full');
    // Same order to the eye and to the keyboard.
    expect([...main.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Lyrics', 'Chart', 'Score', 'Chords', 'Play']);
  });
  it('with room they stay beside them', () => {
    expect(draw(170).getAttribute('data-level')).toBe('0');
    // With Reduce Motion a width measured at once is still the old one, unless it says so (index.css): the names went on two lines with half the row free.
    expect(document.querySelector('[data-main-row]')!.hasAttribute('data-measured')).toBe(true);
  });
});
