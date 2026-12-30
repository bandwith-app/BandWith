// Antonio's Samsung, 12-29: back in the app after a while in others, "Back online" was there with the phone never off,
// and stayed from a song to its setlist, to its editor, to the list, until Home.
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineBanner } from '../OfflineBanner';
import { publishPages } from '@/lib/stageSong';
import { useOnlineToSay } from '@/lib/offline/onlineToSay';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
let visible: 'visible' | 'hidden' = 'visible';
let device = true;
const screenIs = (v: typeof visible) =>
  act(() => {
    visible = v;
    document.dispatchEvent(new Event('visibilitychange'));
  });
beforeEach(() => {
  visible = 'visible';
  device = true;
  vi.useFakeTimers();
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => device);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
});
afterEach(() => {
  cleanup();
  act(() => publishPages(''));
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
// (On its way out it is still drawn: the room it takes is given back at once.)
const bar = () => (document.documentElement.style.getPropertyValue('--offline-h') ? document.querySelector('.bw-offline-bar') : null);

function app(page = 'Band|repertoire') {
  const say = vi.fn();
  const draw = (online: boolean, off: boolean, on = page) => <OfflineBanner isOnline={online} wasOffline={off} page={on} onSay={say} />;
  const view = render(draw(true, false));
  return { say, set: (online: boolean, off = true, on = page) => view.rerender(draw(online, off, on)) };
}

describe('back in front, the phone never off', () => {
  it.each([['lost behind other apps', true], ['told only as it comes back', false]])('%s: no bar, no words', (_, before) => {
    const a = app();
    screenIs('hidden');
    if (before) a.set(false);
    pass(60_000);
    screenIs('visible');
    a.set(false);
    pass(900);
    a.set(true);
    pass(5000);
    expect(bar()).toBeNull();
    act(() => publishPages('2'));
    a.set(true, true, 'Home');
    expect(bar()).toBeNull();
    expect(a.say.mock.calls.filter(([w]) => w)).toEqual([]);
  });

  // He was editing a setlist: what is read again on coming back hung, 3.5 s and 5 more for the question to the server.
  it('a request that hangs on coming back: asked again before a word is said', () => {
    const a = app();
    screenIs('hidden');
    pass(60_000);
    screenIs('visible');
    pass(8500);
    a.set(false);
    pass(5000);
    a.set(true);
    pass(5000);
    act(() => publishPages('3'));
    expect(bar()).toBeNull();
    expect(a.say.mock.calls.filter(([w]) => w)).toEqual([]);
  });

  it('left again before it was sure: nothing is told behind other apps, nor on the way back', () => {
    const a = app();
    screenIs('hidden');
    pass(1000);
    screenIs('visible');
    pass(8500);
    a.set(false);
    pass(2000);
    screenIs('hidden');
    pass(60_000);
    screenIs('visible');
    pass(1000);
    a.set(true);
    pass(5000);
    expect(a.say.mock.calls.filter(([w]) => w)).toEqual([]);
  });

  it('a Wi-Fi with nothing behind it: said once the second question has had no answer', () => {
    const a = app();
    screenIs('hidden');
    pass(1000);
    screenIs('visible');
    pass(8500);
    a.set(false);
    pass(6100);
    expect(a.say).toHaveBeenLastCalledWith(expect.stringMatching(/offline|No internet/i));
  });

  it('really without signal: said a moment later, and the bar comes with the next page', () => {
    const a = app();
    device = false;
    screenIs('hidden');
    a.set(false);
    screenIs('visible');
    pass(2900);
    expect(a.say.mock.calls.filter(([w]) => w)).toEqual([]);
    pass(200);
    expect(a.say).toHaveBeenLastCalledWith(expect.stringMatching(/offline|No internet/i));
    expect(bar()).toBeNull();
    a.set(false, true, 'Home');
    expect(bar()).not.toBeNull();
  });

  it('lost in front of the app: said at once, as before', () => {
    pass(11_000); // long after the last return
    const a = app();
    a.set(false);
    expect(a.say).toHaveBeenLastCalledWith(expect.stringMatching(/offline|No internet/i));
  });
});

describe('Live opened a moment after coming back', () => {
  it('its own line and the bar say the same, and at the same time', () => {
    const Line = () => <p>{useOnlineToSay(false) ? 'line: nothing' : 'line: Offline'}</p>;
    const a = app();
    device = false;
    screenIs('hidden');
    a.set(false);
    pass(1000);
    screenIs('visible');
    pass(1000);
    const view = render(<Line />);
    expect(view.container.textContent).toBe('line: nothing');
    pass(1900);
    expect(view.container.textContent).toBe('line: nothing');
    pass(200);
    expect(view.container.textContent).toBe('line: Offline');
  });
});

describe('a section’s own pages are pages', () => {
  it('back online: the bar goes with the next page of the same section', () => {
    const a = app();
    a.set(false);
    act(() => publishPages('1 2')); // the song's
    expect(bar()).not.toBeNull();
    a.set(true);
    pass(5000);
    expect(bar()!.textContent).toContain('Back online');
    act(() => publishPages('1')); // back to its setlist
    pass(1000);
    expect(bar()).toBeNull();
  });
});
