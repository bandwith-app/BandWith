import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageLargeText } from '@/lib/pageLargeText';

const PAGES = import.meta.glob<string>(['/src/quote.ts', '/src/contract.ts', '/src/rider.ts', '/src/deputy.ts'], { query: '?raw', import: 'default', eager: true });

/** The phone draws a 20 px word this tall. */
const drawn = (px: number) => vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(px);
let stop = () => {};

afterEach(() => {
  stop();
  stop = () => {};
  vi.restoreAllMocks();
});

describe('the pages a client, a venue or a sub opens from a link', () => {
  it('at the phone’s larger text they are laid out again', () => {
    drawn(40);
    stop = pageLargeText();
    expect(document.body.classList.contains('bw-large-text')).toBe(true);
    expect(document.body.style.getPropertyValue('--bw-text-scale')).toBe('2');
    stop();
    expect(document.body.classList.contains('bw-large-text')).toBe(false);
  });

  it('at the normal text, and up to 120%, nothing is touched', () => {
    drawn(24);
    stop = pageLargeText();
    expect(document.body.className).toBe('');
    expect(document.body.getAttribute('style') ?? '').toBe('');
    expect(document.body.children).toHaveLength(0);
  });

  it('all four do it', () => {
    expect(Object.keys(PAGES)).toHaveLength(4);
    for (const [path, text] of Object.entries(PAGES)) expect(text, path).toMatch(/^pageLargeText\(\);$/m);
  });
});
