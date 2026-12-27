/**
 * A sheet's title in German on a small phone, with a browser's larger text: "ANGEBO / T", "ANGENO / MMEN" (12-26).
 * Titles are never cut nor broken inside a word: they get smaller first, on every sheet and form.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { BarTitle } from '../BarTitle';
import { BwSheet } from '../Screen';
import { FullScreenSheet } from '../Sheets';
import { WizardHeader } from '../Wizard';
import { PickerSheet } from '@/app/components/ui/DatePicker';

/** jsdom draws nothing: a letter is 0.72 of its size wide, in a line of 144 px. */
const LINE = 144;
const longest = (el: Element, size: number) => Math.max(...(el.textContent ?? '').split(/\s+/).map((w) => w.length)) * size * 0.72;
const sizeOf = (el: HTMLElement) => parseFloat(el.style.fontSize) || (el.classList.contains('bw-h2') ? 24 : 32);
beforeEach(() => {
  // jsdom gives no numbers for what no rule sets.
  document.head.innerHTML = '<style>h1, h2 { padding: 0px; border: 0px solid; }</style>';
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(LINE);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, right: LINE, top: 0, bottom: 40, width: LINE, height: 40, x: 0, y: 0, toJSON() {} } as DOMRect);
  Range.prototype.getClientRects = function (this: Range) {
    const el = (this.startContainer instanceof HTMLElement ? this.startContainer : this.startContainer.parentElement)!.closest<HTMLElement>('h1, h2')!;
    const width = longest(el, sizeOf(el));
    return [{ left: 0, right: width, width }] as unknown as DOMRectList;
  };
});
afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Range.prototype as Partial<Range>).getClientRects;
});
const LONG = 'Dieses Angebot wurde angenommen';
const pages: [string, (title: string) => React.ReactElement][] = [
  ['a sheet', (title) => <BwSheet open onClose={() => {}} title={title}>page</BwSheet>],
  ['a full-screen sheet', (title) => <FullScreenSheet open onClose={() => {}} title={title}>page</FullScreenSheet>],
  ['a form in steps', (title) => <WizardHeader title={title} step={0} total={3} onClose={() => {}} />],
  ['a picker', (title) => <PickerSheet open onOpenChange={() => {}} trigger={<button>Day</button>} title={title}>days</PickerSheet>],
  ['a page beside its Back', (title) => <BarTitle>{title}</BarTitle>],
];

describe.each(pages)('the title of %s', (_name, page) => {
  it('gets smaller, its longest word whole, still large enough to read', () => {
    render(page(LONG));
    const title = screen.getByRole('heading', { name: LONG });
    expect(longest(title, sizeOf(title))).toBeLessThanOrEqual(LINE);
    expect(sizeOf(title)).toBeGreaterThanOrEqual(16);
  });
  it('that fits keeps the size of its class', () => {
    render(page('New gig'));
    expect(screen.getByRole('heading', { name: 'New gig' }).style.fontSize).toBe('');
  });
});
