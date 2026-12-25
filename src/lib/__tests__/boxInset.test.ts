// The words' text box lies exactly over the drawn words on every iOS: its own inset is measured.
import { afterEach, describe, expect, it, vi } from 'vitest';

/** A browser whose text boxes keep this much free at each side. */
const browser = (inset: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 115.5 } as DOMRect);
  vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLTextAreaElement) {
    return parseFloat(this.style.width) - inset * 2 >= 115.5 ? 30 : 60;
  });
};
const measured = async () => {
  vi.resetModules();
  return (await import('../boxInset')).boxInset();
};
afterEach(() => vi.restoreAllMocks());

describe('the inset of a text box', () => {
  it.each([0, 3])('%i px', async (px) => {
    browser(px);
    expect(await measured()).toBe(px);
    expect(document.querySelector('textarea')).toBeNull();
  });
  it('a browser that says nothing sensible: none', async () => {
    browser(50);
    expect(await measured()).toBe(0);
  });
});
