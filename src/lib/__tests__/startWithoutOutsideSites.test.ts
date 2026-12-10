import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { onFontsChanged } from '../fontsChanged';

/**
 * Dec 10 2026, iPhone simulator: the app stayed black for as long as Adobe's
 * font stylesheet didn't answer (124 s with a host that never replies). A
 * stylesheet or script from another site in index.html must never hold the
 * first screen back.
 */
const html = indexHtml.replace(/<!--[\s\S]*?-->/g, '');
const page = new DOMParser().parseFromString(html, 'text/html');
const outside = (url: string | null) => /^(https?:)?\/\//.test(url ?? '');

describe('the app starts without waiting for other sites', () => {
  it('no outside stylesheet blocks the page: it loads aside and is applied when it arrives', () => {
    const sheets = [...page.querySelectorAll('link[rel="stylesheet"]')].filter((l) => outside(l.getAttribute('href')));
    expect(sheets.length).toBeGreaterThan(0); // the brand font
    for (const sheet of sheets) {
      expect(sheet.getAttribute('media'), sheet.outerHTML).toBe('print');
      expect(sheet.getAttribute('onload'), sheet.outerHTML).toContain("this.media='all'");
    }
  });

  it('no outside script blocks the page, and no inline style imports one', () => {
    const scripts = [...page.querySelectorAll('script[src]')].filter((s) => outside(s.getAttribute('src')));
    expect(scripts.filter((s) => !s.hasAttribute('async') && !s.hasAttribute('defer'))).toEqual([]);
    expect([...page.querySelectorAll('style')].filter((s) => /@import/.test(s.textContent ?? ''))).toEqual([]);
  });
});

describe('onFontsChanged', () => {
  const original = Object.getOwnPropertyDescriptor(document, 'fonts');
  afterEach(() => {
    if (original) Object.defineProperty(document, 'fonts', original);
    else delete (document as { fonts?: unknown }).fonts;
  });

  it('tells again when a font arrives after the page was ready, until it is stopped', async () => {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    const callback = vi.fn();
    const stop = onFontsChanged(callback);
    await Promise.resolve();
    await Promise.resolve();
    expect(callback).toHaveBeenCalledTimes(1);
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(callback).toHaveBeenCalledTimes(2);
    stop();
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(callback).toHaveBeenCalledTimes(2);
  });
});
