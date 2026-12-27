import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageLargeText } from '@/lib/pageLargeText';
import * as whole from '@/lib/wholeWords';

// A stylesheet imported in a test comes back empty: read from the disk.
const FS = 'node:fs';
const css = async () => (await import(/* @vite-ignore */ FS)).readFileSync('src/styles/page-large-text.css', 'utf8') as string;
const PAGES = import.meta.glob<string>(['/src/quote.ts', '/src/contract.ts', '/src/rider.ts', '/src/deputy.ts', '/src/unsubscribe.ts'], { query: '?raw', import: 'default', eager: true });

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

  // Dec 27: "DESCADASTRAR?" stood on two lines at 375 px, broken in the middle.
  it('at any text size a title keeps its words whole; the rest is only looked at from 130% on', () => {
    const install = vi.spyOn(whole, 'installWholeWords').mockReturnValue(() => {});
    drawn(20);
    stop = pageLargeText();
    expect(install).toHaveBeenCalledExactlyOnceWith(1);
    stop();
    drawn(40);
    stop = pageLargeText();
    expect(install).toHaveBeenLastCalledWith(2, { also: expect.stringContaining('.btn') });
  });

  it('the size a title takes on a phone is not the paper’s', async () => {
    const text = await css();
    const at = text.indexOf('@media screen {');
    expect(at).toBeGreaterThan(-1);
    expect(text.slice(at, at + 200)).toContain('body:not(.bw-large-text) [data-whole][data-whole]');
  });

  // Dec 27: at 200% the codes and the numbers of a full stage lay over one another.
  it('the stage plot is a drawing: its codes and numbers keep their size, and nobody else resizes them', async () => {
    expect(await css()).toMatch(/\.bw-large-text \.stage :is\(\.p, \.di, \.iem, \.chs\) \{\s*font-size: calc\(12px \/ var\(--bw-text-scale\)\);/);
    expect(PAGES['/src/rider.ts']).toMatch(/class: 'stage', 'data-drawn': ''/);
  });

  // Dec 27: a quote sent by 1.1.0, at 320 px: "Saldo pendiente 3845,37 US$" was wider than the page, and at 200% every sum.
  it('a sum is never wider than its card: it goes under its name, and at 200% it is as large as it fits', async () => {
    const quote = (await import(/* @vite-ignore */ FS)).readFileSync('quote.html', 'utf8') as string;
    expect(quote).toMatch(/\.totals \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(quote).toMatch(/@media \(max-width: 374px\) \{[^\n]*\.totals \.grand \{ flex-wrap: wrap; row-gap: 0; \}/);
    expect(quote).toMatch(/\.totals div > span:last-child \{[^}]*margin-left: auto/);
    const install = vi.spyOn(whole, 'installWholeWords').mockReturnValue(() => {});
    drawn(40);
    stop = pageLargeText();
    expect(install).toHaveBeenLastCalledWith(2, { also: expect.stringContaining('.items b, .totals span') });
  });

  it('at the normal text, and up to 120%, the layout is not touched', () => {
    drawn(24);
    stop = pageLargeText();
    expect(document.body.className).toBe('');
    expect(document.body.getAttribute('style') ?? '').toBe('');
    expect(document.body.children).toHaveLength(0);
  });

  it('all five do it', () => {
    expect(Object.keys(PAGES)).toHaveLength(5);
    for (const [path, text] of Object.entries(PAGES)) expect(text, path).toMatch(/^pageLargeText\(\);$/m);
  });
});
