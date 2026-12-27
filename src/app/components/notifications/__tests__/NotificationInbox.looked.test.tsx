/**
 * Antonio, Dec 27 (Galaxy A35): "I open the notifications, close them, and the number stays". Looking at the list
 * is enough: a row that was on screen for a second, with somebody there, is no longer new once one leaves the list
 * (closed, a page in front, the app away). While it is open the marks stay; a row never reached stays new.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, screen, fireEvent } from '@testing-library/react';

const layout = { rail: false, twoPane: false, wide: false, railEdge: 'right' };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => layout,
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { NotificationDetailModal } from '../NotificationDetailModal';
import { noteTouch } from '@/lib/someoneHere';

const item = (id: string, type = 'general', over: Record<string, unknown> = {}) => ({
  id, type, title: `Title ${id}`, body: '', data: { event_id: `gig-${id}` }, created_at: new Date().toISOString(), read: false, ...over,
});
/** The rows a finger could touch now; the others are below the fold, or something is over them. */
let onScreen = new Set<string>();
let away = false;
const onSeen = vi.fn();
const list = [item('a'), item('b'), item('c')];
const inbox = (over: Record<string, unknown> = {}) => (
  <NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={list} onSeen={onSeen} {...over} />
);
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const goAway = (hidden: boolean) => act(() => { away = hidden; document.dispatchEvent(new Event('visibilitychange')); });
const seen = () => onSeen.mock.calls.map((c) => [...(c[0] as string[])].sort());

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(layout, { twoPane: false, wide: false });
  onSeen.mockClear();
  onScreen = new Set(['a', 'b']);
  away = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (away ? 'hidden' : 'visible'));
  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-notice]')];
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const i = rows().indexOf(this as HTMLElement);
    return { left: 0, top: i * 100, width: 100, height: 100 } as DOMRect;
  });
  document.elementFromPoint = (_x: number, y: number) => {
    const row = rows()[Math.floor(y / 100)];
    return row && onScreen.has(row.dataset.notice!) ? row : null;
  };
  noteTouch();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

describe('looking at the list is enough', () => {
  it('nothing while it is open; closed, the rows that were on screen, in one go; the one below stays new', () => {
    const { rerender } = render(inbox());
    pass(3000);
    expect(onSeen).not.toHaveBeenCalled();
    rerender(inbox({ isOpen: false }));
    expect(seen()).toEqual([['a', 'b']]);
  });

  it('a passing touch, open and closed at once: all still new', () => {
    const { rerender } = render(inbox());
    pass(600);
    rerender(inbox({ isOpen: false }));
    expect(onSeen).not.toHaveBeenCalled();
  });

  it('a second in one go: a row that only runs past while scrolling stays new', () => {
    const { rerender } = render(inbox());
    pass(500);
    onScreen = new Set(['c']);
    pass(500);
    onScreen = new Set(['a']);
    pass(500);
    rerender(inbox({ isOpen: false }));
    expect(onSeen).not.toHaveBeenCalled();
  });

  it('scrolled to: that one too', () => {
    const { rerender } = render(inbox());
    pass(1500);
    onScreen = new Set(['c']);
    pass(1500);
    rerender(inbox({ isOpen: false }));
    expect(seen()).toEqual([['a', 'b', 'c']]);
  });

  it('the app to the background is leaving it; time passed away does not count', () => {
    render(inbox());
    pass(1500);
    goAway(true);
    expect(seen()).toEqual([['a', 'b']]);
    onScreen = new Set(['c']);
    pass(5000);
    goAway(false);
    pass(300);
    goAway(true);
    expect(onSeen).toHaveBeenCalledTimes(1);
  });

  it('a page in front of it, and the screen gone (sign-out, another tab), are leaving it', () => {
    const { rerender, unmount } = render(inbox());
    pass(1500);
    rerender(inbox({ behind: true }));
    expect(seen()).toEqual([['a', 'b']]);
    rerender(inbox());
    onScreen = new Set(['c']);
    pass(1500);
    unmount();
    expect(seen()).toEqual([['a', 'b'], ['c']]);
  });

  it('nobody touched the device for two minutes: what comes on the screen left on stays new', () => {
    const { rerender } = render(inbox({ notifications: [] }));
    pass(121_000);
    rerender(inbox());
    pass(5000);
    rerender(inbox({ isOpen: false }));
    expect(onSeen).not.toHaveBeenCalled();
  });

  it('iPad and computer: beside a page the list is still there; its marks go when one leaves it', () => {
    Object.assign(layout, { twoPane: true, wide: true });
    const { rerender } = render(inbox());
    pass(1500);
    rerender(inbox({ behind: true }));
    pass(1500);
    expect(onSeen).not.toHaveBeenCalled();
    rerender(inbox({ isOpen: false }));
    expect(seen()).toEqual([['a', 'b']]);
  });

  it('a question asked twice is one row: both are seen with it, also the older copy the bell counts', () => {
    const data = { poll_id: 'p1' };
    const twice = [item('new', 'rehearsal_poll', { data, read_at: '2026-12-27T10:00:00Z' }), item('first', 'rehearsal_poll', { data })];
    onScreen = new Set(['new']);
    const { rerender } = render(inbox({ notifications: twice }));
    pass(1500);
    rerender(inbox({ notifications: twice, isOpen: false }));
    expect(seen()).toEqual([['first', 'new']]);
  });

  it('nothing new on it: nothing is written', () => {
    const old = [item('a', 'general', { read: true }), item('b', 'event_invite', { read_at: '2026-12-27T10:00:00Z' })];
    const { rerender } = render(inbox({ notifications: old }));
    pass(1500);
    rerender(inbox({ notifications: old, isOpen: false }));
    expect(onSeen).not.toHaveBeenCalled();
  });

  it('looked at, then opened: opening it still says so (it is read, as before)', () => {
    const onMarkAsRead = vi.fn();
    const at = '2026-12-27T10:00:00Z';
    render(inbox({ notifications: [item('news', 'quote_accepted', { read_at: at, data: {} }), item('ask', 'event_invite', { read_at: at })], onMarkAsRead }));
    fireEvent.click(screen.getByText('Title news'));
    expect(onMarkAsRead.mock.calls.map((c) => c[0])).toEqual(['news']);
  });
});
