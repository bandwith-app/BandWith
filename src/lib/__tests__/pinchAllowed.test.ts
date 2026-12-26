import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';

/** Two fingers enlarge the page in a browser; only the installed app keeps its bars where they are. */
const page = new DOMParser().parseFromString(indexHtml, 'text/html');
const meta = () => page.querySelector('meta[name="viewport"]')!.getAttribute('content')!;
const script = [...page.querySelectorAll('head script:not([src])')].map((s) => s.textContent ?? '').find((s) => s.includes('meta[name="viewport"]')) ?? '';
const contentIn = (o: { native?: boolean; ua?: string; touch?: number }) => {
  document.head.innerHTML = `<meta name="viewport" content="${meta()}">`;
  vi.stubGlobal('Capacitor', o.native === undefined ? undefined : { isNativePlatform: () => o.native });
  vi.stubGlobal('navigator', { userAgent: o.ua ?? '', maxTouchPoints: o.touch ?? 0 });
  new Function(script)();
  return document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content;
};
afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
});

describe('enlarging with two fingers', () => {
  it('is allowed in a browser, without its script too', () => {
    expect(meta()).not.toMatch(/maximum-scale|user-scalable/);
    expect(contentIn({ ua: 'Mozilla/5.0 (Linux; Android 16) Chrome/140' })).toBe(meta());
    expect(contentIn({ native: false, ua: 'Mozilla/5.0 (Macintosh)' })).toBe(meta());
  });
  it('on an iPhone or iPad a tapped field doesn’t enlarge the page by itself', () => {
    for (const o of [{ ua: 'Mozilla/5.0 (iPhone)' }, { ua: 'Mozilla/5.0 (Macintosh)', touch: 5 }]) {
      expect(contentIn(o)).toBe(`${meta()}, maximum-scale=1.0`);
    }
  });
  it('in the installed app the window stays: what is read listens for the fingers', () => {
    expect(contentIn({ native: true, ua: 'Mozilla/5.0 (iPhone)' })).toBe(`${meta()}, maximum-scale=1.0, user-scalable=no`);
  });
});
