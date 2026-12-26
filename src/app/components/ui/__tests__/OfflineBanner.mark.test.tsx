/**
 * 2.0: with no signal on an open page the words are gone after 6 seconds, and nothing said it any
 * more. A small still mark stays on a button that is there already, until the bar or the signal is back.
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ profile: { full_name: 'Lea Moretti' } }) }));

import { OfflineBanner } from '../OfflineBanner';
import { NavBackButton, IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { OfflineDot } from '@/app/components/bw/OfflineDot';
import { ComposerShell } from '@/app/components/composer/Composer';
import { Header } from '@/app/components/layout/Header';
import { DuoRail } from '@/app/components/layout/DuoRail';
import { useShowsStageSong } from '@/lib/stageSong';

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-bw-rail');
});

const marks = () => screen.queryAllByTestId('offline-mark');
const Page = ({ online, page = 'gig', children }: { online: boolean; page?: string; children: React.ReactNode }) => (
  <>
    <OfflineBanner isOnline={online} wasOffline={!online} page={page} onSay={() => {}} />
    {children}
  </>
);
const band = { id: 'b1', name: 'Velvet Static', role: 'MEMBER' } as never;
const header = (tab: string) => (
  <Header activeTab={tab as never} selectedBand={band} bands={[band]} onOpenBandSwitcher={() => {}} filteredEventsCount={0} totalEventsCount={0}
    eventView="calendar" setEventView={() => {}} onCreateEvent={() => {}} onOpenIdentity={() => {}} unreadCount={0} isHidden={false} />
);

describe('no signal on a page that is open', () => {
  it('Back says it while the bar waits, and not once the bar is there or the signal is back', () => {
    const back = <NavBackButton onClick={() => {}} />;
    const { rerender } = render(<Page online>{back}</Page>);
    expect(marks()).toHaveLength(0);
    rerender(<Page online={false}>{back}</Page>);
    expect(screen.getByRole('button', { name: 'Back, offline' })).toContainElement(marks()[0]);
    // The next page: the bar says it, once.
    rerender(<Page online={false} page="song">{back}</Page>);
    expect(marks()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
    rerender(<Page online page="home">{back}</Page>);
    rerender(<Page online={false} page="home">{back}</Page>);
    expect(marks()).toHaveLength(1);
    rerender(<Page online page="home">{back}</Page>);
    expect(marks()).toHaveLength(0);
  });

  it('a form that fills a tablet: its X carries it, so no message has to cover the fields', () => {
    const form = (
      <ComposerShell title="New gig" closeLabel="Close" onClose={() => {}} ready={{ done: 1, total: 5 }} accent="#000" kind="gig">
        <p>Fields</p>
      </ComposerShell>
    );
    const { rerender } = render(<Page online>{form}</Page>);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    rerender(<Page online={false}>{form}</Page>);
    expect(screen.getByRole('button', { name: 'Close, offline' })).toContainElement(marks()[0]);
  });

  it('is gone with the app’s bar (sign-out), and never comes in Live', () => {
    const Song = () => { useShowsStageSong('s1'); return null; };
    const live = render(<Page online><Song /><NavBackButton onClick={() => {}} /></Page>);
    live.rerender(<Page online={false}><Song /><NavBackButton onClick={() => {}} /></Page>);
    expect(marks()).toHaveLength(0);
    live.unmount();
    const { rerender } = render(<Page online><NavBackButton onClick={() => {}} /></Page>);
    rerender(<Page online={false}><NavBackButton onClick={() => {}} /></Page>);
    expect(marks()).toHaveLength(1);
    rerender(<NavBackButton onClick={() => {}} />);
    expect(marks()).toHaveLength(0);
  });

  it('a page with its own top row has it on Back; the other buttons stay as they are', () => {
    const row = <ScreenHeader title="Riders" onBack={() => {}} actions={<IconButton label="More" icon={<svg />} />} />;
    const { rerender } = render(<Page online>{row}</Page>);
    rerender(<Page online={false}>{row}</Page>);
    expect(marks()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument();
  });

  it.each([['Home', /^LM, Open Identity and Account Hub, offline$/], ['Events', /^Search events, offline$/], ['Chat', /, offline$/]])('%s: the last button of the top bar', (tab, name) => {
    const { rerender } = render(<Page online>{header(tab)}</Page>);
    rerender(<Page online={false}>{header(tab)}</Page>);
    expect(marks()).toHaveLength(1);
    expect(screen.getByRole('button', { name })).toContainElement(marks()[0]);
  });

  it('on the Duo, the rail’s profile', () => {
    document.documentElement.setAttribute('data-bw-rail', '');
    const rail = <DuoRail tabs={[]} isPlusMenuOpen={false} onPlus={() => {}} isProfileOpen={false} onProfile={() => {}} showTabs />;
    const { rerender } = render(<Page online>{rail}</Page>);
    rerender(<Page online={false}>{rail}</Page>);
    expect(screen.getByRole('button', { name: 'LM, Open profile, offline' })).toContainElement(marks()[0]);
  });
});

describe('two pages side by side', () => {
  const at = (el: Element, x: number) => vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left: x, top: 0, width: 44, height: 44, right: x + 44, bottom: 44, x, y: 0, toJSON: () => ({}) } as DOMRect);
  const Marked = ({ id }: { id: string }) => <button data-testid={id}><OfflineDot /></button>;

  it('only the first shows the mark; under a page that covers it, the page has it', async () => {
    let covered = false;
    const doc = document as Document & { elementFromPoint: (x: number, y: number) => Element | null };
    const before = doc.elementFromPoint;
    doc.elementFromPoint = (x) => (x < 100 ? (covered ? document.body : document.querySelector('[data-testid=list]')) : document.querySelector('[data-testid=page]'));
    try {
      const view = render(<><Marked id="list" /><Marked id="page" /></>);
      at(view.getByTestId('list'), 0);
      at(view.getByTestId('page'), 500);
      act(() => { window.dispatchEvent(new Event('resize')); });
      const [first, second] = view.getAllByTestId('offline-mark');
      expect(first.className).not.toMatch(/invisible/);
      expect(second.className).toMatch(/invisible/);
      covered = true;
      act(() => { window.dispatchEvent(new Event('resize')); });
      expect(second.className).not.toMatch(/invisible/);
    } finally {
      doc.elementFromPoint = before;
    }
  });
});
