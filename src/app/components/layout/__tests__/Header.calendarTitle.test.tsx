/**
 * The Calendar's title ran under the Help button: at 360 px in Italian,
 * Spanish, French and Portuguese, and in the 1024 tablet's list pane. It is
 * fitted to what the header's two buttons leave of its own pane.
 */
import React from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Header } from '../Header';
import { setLocalePref } from '@/lib/i18n';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ profile: { full_name: 'Lea Moretti' } }) }));

/** jsdom has no layout: capitals are 0.63 em wide (Neue Haas Grotesk at 700), the box is the pane less its padding. */
let pane = 328;
const EM = 0.63;
const roomOf = (el: HTMLElement) => {
  let room = pane;
  for (let p = el.parentElement; p; p = p.parentElement) room -= parseFloat(p.style.paddingRight) || 0;
  return room;
};
const saved: Record<string, PropertyDescriptor | undefined> = {};
beforeAll(() => {
  for (const k of ['clientWidth', 'scrollWidth', 'scrollHeight']) saved[k] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k) ?? Object.getOwnPropertyDescriptor(Element.prototype, k);
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get(this: HTMLElement) { return roomOf(this); } });
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get(this: HTMLElement) { return Math.max(roomOf(this), (this.textContent ?? '').length * EM * parseFloat(this.style.fontSize)); } });
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get(this: HTMLElement) { return parseFloat(this.style.fontSize); } });
});
afterAll(() => {
  for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(HTMLElement.prototype, k, d);
});
afterEach(async () => {
  cleanup();
  await setLocalePref('en');
  localStorage.clear();
});

const title = () => {
  const band = { id: 'b1', name: 'Velvet Static', role: 'MEMBER' } as never;
  render(
    <Header activeTab="Events" selectedBand={band} bands={[band]} onOpenBandSwitcher={() => {}} filteredEventsCount={0} totalEventsCount={0}
      eventView="calendar" setEventView={() => {}} onCreateEvent={() => {}} onOpenIdentity={() => {}} unreadCount={0} isHidden={false} />,
  );
  return screen.getByRole('heading', { level: 1 });
};
/** Two buttons of 44 px, 8 apart, and 8 of air before them. */
const LEFT_BY_BUTTONS = () => pane - 104;
const widthOf = (h: HTMLElement) => (h.textContent ?? '').length * EM * parseFloat(h.style.fontSize);

describe('Header: the Calendar title', () => {
  it.each([['en', 328], ['it', 328], ['fr', 328], ['pt', 328], ['de', 328], ['en', 267], ['it', 267]] as const)('%s in a pane of %i px stays clear of the buttons', async (locale, width) => {
    pane = width;
    await setLocalePref(locale);
    const h = title();
    expect(widthOf(h)).toBeLessThanOrEqual(LEFT_BY_BUTTONS() + 1);
  });

  it('keeps its full size where there is room', () => {
    pane = 358;
    expect(title().style.fontSize).toBe('44px');
  });

  it.each(['ADMIN', 'MEMBER'])('no dot beside the band or the role (%s): red is for what is wrong, lime for what is live', (role) => {
    const band = { id: 'b1', name: 'Velvet Static', role } as never;
    for (const tab of ['Events', 'Home'] as const) {
      const { container, unmount } = render(
        <Header activeTab={tab} selectedBand={band} bands={[band]} onOpenBandSwitcher={() => {}} filteredEventsCount={0} totalEventsCount={0}
          eventView="calendar" setEventView={() => {}} onCreateEvent={() => {}} onOpenIdentity={() => {}} unreadCount={0} isHidden={false} />,
      );
      expect(container.querySelector('.rounded-full.bg-destructive-solid, .rounded-full.bg-accent')).toBeNull();
      if (tab === 'Home') expect(screen.getByText(role === 'ADMIN' ? 'Admin' : 'Member')).toBeTruthy();
      unmount();
    }
  });
});
