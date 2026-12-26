import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Kicker, WholeTitle } from '../Form';

/** The entry pages' titles: a long word takes a smaller step, never cut (German "Passwort zurücksetzen" at 320). jsdom has no layout: 0.68 em a letter, in a 288 px page. */
const PAGE = 288;
const saved: Record<string, PropertyDescriptor | undefined> = {};
const words = (el: HTMLElement) => (el.textContent ?? '').split(/\s+/).map((w) => w.length * 0.68 * (parseFloat(el.style.fontSize) || 44));
beforeAll(() => {
  const layout: Record<string, (this: HTMLElement) => number> = {
    clientWidth: (): number => PAGE,
    scrollWidth(this: HTMLElement): number { return Math.max(PAGE, ...words(this)); },
    scrollHeight(this: HTMLElement): number { return parseFloat(this.style.fontSize) || 44; },
  };
  for (const [k, get] of Object.entries(layout)) {
    saved[k] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k);
    Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get });
  }
});
afterAll(() => {
  for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(HTMLElement.prototype, k, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
});
afterEach(cleanup);
const size = () => parseFloat(screen.getByRole('heading').style.fontSize);

describe('the entry pages’ titles', () => {
  it('keep their size when every word fits', () => {
    render(<Kicker title="Sign in" />);
    expect(size()).toBe(44);
  });
  it('take a smaller step for a long word, whole', () => {
    render(<Kicker overline="Kontowiederherstellung" title="Passwort zurücksetzen" />);
    expect(size()).toBeLessThan(44);
    expect(Math.max(...words(screen.getByRole('heading')))).toBeLessThanOrEqual(PAGE);
  });
  it('the welcome’s too', () => {
    render(<WholeTitle size="xl" title="Ta musique, ton planning, à ta façon." />);
    expect(Math.max(...words(screen.getByRole('heading')))).toBeLessThanOrEqual(PAGE);
  });
});
