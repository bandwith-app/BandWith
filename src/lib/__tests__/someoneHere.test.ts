// @vitest-environment jsdom
/** VoiceOver and TalkBack send a click or move the focus, with no finger down: somebody is here all the same. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let here: typeof import('../someoneHere');
const button = () => document.body.appendChild(document.createElement('button'));
const ownFocus = HTMLElement.prototype.focus;

beforeEach(async () => {
  vi.resetModules();
  here = await import('../someoneHere');
});
afterEach(() => {
  vi.restoreAllMocks();
  HTMLElement.prototype.focus = ownFocus;
  document.body.innerHTML = '';
});

describe('somebody is at the device', () => {
  it('a click a person made counts, one the app makes doesn’t', () => {
    const on = vi.spyOn(window, 'addEventListener');
    here.watchTouches();
    button().click();
    expect(here.lastTouch()).toBe(0);
    const click = on.mock.calls.find(([what]) => what === 'click')?.[1] as ((e: unknown) => void) | undefined;
    click?.({ isTrusted: true });
    expect(here.lastTouch()).toBeGreaterThan(0);
  });
  it('the focus moved by the app doesn’t count', () => {
    here.watchTouches();
    const b = button();
    b.focus();
    expect(document.activeElement).toBe(b);
    expect(here.lastTouch()).toBe(0);
  });
  it('the focus moved by a screen reader does', () => {
    const b = button();
    // As the system does it: not through the page's own focus().
    const system = b.focus;
    here.watchTouches();
    system.call(b);
    expect(here.lastTouch()).toBeGreaterThan(0);
  });
});
