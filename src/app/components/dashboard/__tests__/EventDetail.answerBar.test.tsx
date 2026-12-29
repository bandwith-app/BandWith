import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, within, fireEvent } from '@testing-library/react';

// P3 (28 Nov): a pending answer sits in a bar fixed to the bottom of the
// event, not below a tall hero where a phone has to scroll to reach it.
const rows = vi.hoisted(() => ({
  'sl-a': [{ song: { title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m' } }],
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { useToastClear } from '@/app/hooks/useToastClear';
import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';
import { setDeviceAccount } from '@/lib/deviceAccount';
import * as posture from '@/lib/posture';

const ev = (over: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: 'evt-a',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'The Loft, Brooklyn',
  price: '2400',
  members: [],
  color: '#000',
  ...over,
});

afterEach(cleanup);

const bar = () => screen.queryByTestId('ed-answer-bar');
const base = { onClose: vi.fn(), isAdmin: false, currentUserId: 'u-1', onAccept: vi.fn(async () => {}), onDecline: vi.fn(async () => {}) };

describe('EventDetail answer bar', () => {
  it('a pending gig invite answers from a sticky bar at the bottom', () => {
    render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    const b = bar();
    // A check would say the answer is already given.
    expect(within(b!).getByRole('button', { name: "I'm in" }).querySelector('svg')).toBeNull();
    expect(b).not.toBeNull();
    expect(b!.className).toMatch(/\bsticky\b/);
    expect(b!.className).toMatch(/\bbottom-0\b/);
    // Beside the sheet, not in it: on a phone on its side the sheet begins too low, and its own
    // bottom edge held the bar under the screen's (only 69% of "I'm in" was there).
    expect(b!.parentElement?.classList.contains('bw-ed-scroll')).toBe(true);
    expect(within(b!).getByRole('button', { name: "I'm in" })).toBeTruthy();
    expect(within(b!).getByRole('button', { name: "I can't" })).toBeTruthy();
    // Only once: no second card in the page.
    expect(screen.getAllByRole('button', { name: "I'm in" })).toHaveLength(1);
  });

  // Seen in the pictures of 2.1: over the two answers it pushed them down.
  it('how far it is, is asked by the place, or on its day after the answers: never over them', () => {
    setDeviceAccount('u-1');
    const { unmount } = render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    const line = screen.getByRole('button', { name: 'How far is it?' });
    expect(bar()!.contains(line)).toBe(false);
    expect(line.closest('[data-place-row]')).not.toBeNull();
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    unmount();
    render(<EventDetail {...base} event={ev({ date: today, time: '23:58' })} userResponse="pending" />);
    const after = within(bar()!).getByRole('button', { name: 'How far is it?' });
    expect(within(bar()!).getByRole('button', { name: "I can't" }).compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'How far is it?' })).toHaveLength(1);
    setDeviceAccount(null);
  });

  it('on the Deck of the Duo in laptop pose the sheet is what scrolls: the bar is in it', () => {
    const real = posture.getPosture();
    const pose = vi.spyOn(posture, 'usePosture').mockReturnValue({ ...real, posture: 'tabletop', detected: true });
    render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    expect(bar()!.parentElement?.classList.contains('bw-ed-sheet')).toBe(true);
    pose.mockRestore();
  });

  it.each([['a gig', ev()], ['a rehearsal', ev({ eventType: 'rehearsal', status: 'REHEARSAL' })]])('%s: what else that day has is said beside the answers', (_, event) => {
    const pier = ev({ id: 2, eventId: 'evt-b', title: 'Pier Social', time: '21:00' });
    const { rerender } = render(<EventDetail {...base} event={event} allEvents={[event, pier, ev({ id: 3, eventId: 'evt-c', title: 'Off', status: 'CANCELLED' })]} userResponse="pending" />);
    expect(within(bar()!).getByTestId('also-that-day').textContent).toMatch(/^Also that day: Pier Social · 9\sPM$/);
    rerender(<EventDetail {...base} event={event} allEvents={[event, { ...pier, date: '2099-12-13' }]} userResponse="pending" />);
    expect(screen.queryByTestId('also-that-day')).toBeNull();
  });

  it('with the phone’s text enlarged the question goes in the page, what else that day has stays beside the answers', () => {
    document.body.classList.add('bw-large-text');
    try {
      render(<EventDetail {...base} event={ev()} allEvents={[ev(), ev({ id: 2, eventId: 'evt-b', title: 'Pier Social', time: '21:00' })]} userResponse="pending" />);
      expect(within(bar()!).getByTestId('also-that-day')).toBeTruthy();
      expect(within(bar()!).queryByText('Are you in?')).toBeNull();
      expect(screen.getAllByText('Are you in?')).toHaveLength(1);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('how far up it reaches is there for the toast to sit above it, and gone with the bar (271)', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      // 140 tall, with a tablet's 72 menu under it.
      const isBar = this.dataset.testid === 'ed-answer-bar';
      return { height: isBar ? 140 : 0, width: 0, top: isBar ? window.innerHeight - 212.4 : 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const h = () => document.documentElement.style.getPropertyValue('--bw-answer-bar-h');
    const { rerender } = render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    expect(h()).toBe('213px');
    rerender(<EventDetail {...base} event={ev()} userResponse="accepted" />);
    expect(bar()).toBeNull();
    expect(h()).toBe('');
    rect.mockRestore();
  });

  it('measured again once the page has slid in, 32px lower at first (271)', async () => {
    let slid = 32;
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = this.dataset.testid === 'ed-answer-bar' ? window.innerHeight - 140 + slid : 0;
      return { height: 140, width: 0, top, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const h = () => document.documentElement.style.getPropertyValue('--bw-answer-bar-h');
    render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    expect(h()).toBe('108px');
    slid = 0;
    await waitFor(() => expect(h()).toBe('140px'), { timeout: 5000 });
    rect.mockRestore();
  });

  it('from one gig to another: the old bar leaving keeps the new one’s height (271)', () => {
    const heights: Record<string, number> = { a: 90, b: 180 };
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const host = this.closest('[data-gig]') as HTMLElement | null;
      return { height: host ? heights[host.dataset.gig!] : 0, width: 0, top: host ? window.innerHeight - heights[host.dataset.gig!] : 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const Bar = ({ gig }: { gig: string }) => (
      <div data-gig={gig}>
        <section ref={useToastClear()} />
      </div>
    );
    const h = () => document.documentElement.style.getPropertyValue('--bw-answer-bar-h');
    const { rerender } = render(<Bar key="a" gig="a" />);
    expect(h()).toBe('90px');
    rerender(<>{[<Bar key="a" gig="a" />, <Bar key="b" gig="b" />]}</>);
    expect(h()).toBe('180px');
    rerender(<>{[<Bar key="b" gig="b" />]}</>);
    expect(h()).toBe('180px');
    rerender(<></>);
    expect(h()).toBe('');
    rect.mockRestore();
  });

  it('on a tablet, with no tile saying it, the question has the fee; a phone says it once, on its tile', () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    render(<EventDetail {...base} event={ev({ currency: 'USD' })} memberFee={200} userResponse="pending" />);
    expect(within(bar()!).getByTestId('answer-fee').textContent).toBe('Your fee $200');
    // Under the question, not beside it: two things on one line fight.
    const question = within(bar()!).getByRole('heading', { name: 'Are you in?' });
    expect(question.nextElementSibling).toBe(within(bar()!).getByTestId('answer-fee'));
    expect(question.parentElement!.className).toMatch(/flex-col/);
    cleanup();
    document.documentElement.removeAttribute('data-bw-wide');
    render(<EventDetail {...base} event={ev({ currency: 'USD' })} memberFee={200} userResponse="pending" />);
    expect(screen.queryByTestId('answer-fee')).toBeNull();
    expect(screen.getByTestId('tile-money').textContent).toContain('$200');
  });

  it('on a tablet with the text enlarged the question scrolls with the page, the fee stays beside the answers', () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    document.body.classList.add('bw-large-text');
    try {
      render(<EventDetail {...base} event={ev({ currency: 'USD' })} memberFee={200} userResponse="pending" />);
      expect(within(bar()!).getByTestId('answer-fee').textContent).toBe('Your fee $200');
      expect(within(bar()!).queryByRole('heading', { name: 'Are you in?' })).toBeNull();
      expect(screen.getByRole('heading', { name: 'Are you in?' })).toBeTruthy();
    } finally {
      document.body.classList.remove('bw-large-text');
      document.documentElement.removeAttribute('data-bw-wide');
    }
  });

  it('ACCEPT in the bar answers the invite', async () => {
    render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    fireEvent.click(within(bar()!).getByRole('button', { name: "I'm in" }));
    await waitFor(() => expect(base.onAccept).toHaveBeenCalled());
  });

  it('a pending rehearsal asks I\'m in / I can\'t in the bar', () => {
    render(<EventDetail {...base} event={ev({ eventType: 'rehearsal', status: 'REHEARSAL' })} userResponse="pending" />);
    const b = bar();
    expect(b).not.toBeNull();
    expect(within(b!).getByRole('radio', { name: "I'm in" })).toBeTruthy();
    expect(screen.getAllByRole('radio', { name: "I'm in" })).toHaveLength(1);
  });

  it('no bar once answered: the rehearsal card shows the answer in the page', () => {
    render(<EventDetail {...base} event={ev({ eventType: 'rehearsal', status: 'REHEARSAL' })} userResponse="accepted" />);
    expect(bar()).toBeNull();
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
  });

  it('no bar for the admin or a past event', () => {
    render(<EventDetail {...base} isAdmin event={ev()} userResponse="accepted" />);
    expect(bar()).toBeNull();
    cleanup();
    render(<EventDetail {...base} event={ev({ date: '2001-01-01' })} userResponse="pending" />);
    expect(bar()).toBeNull();
  });
});

// Dec 20 feedback 271: a refused answer keeps the gig open, with its error.
describe('answer not saved (271)', () => {
  it('Accept that resolves false (refused, or still sending) does not close the gig', async () => {
    const onClose = vi.fn();
    const onAccept = vi.fn(async () => false);
    render(<EventDetail {...base} onClose={onClose} onAccept={onAccept} event={ev()} userResponse="pending" />);
    fireEvent.click(screen.getAllByRole('button', { name: /^I'm in$/ })[0]);
    await waitFor(() => expect(onAccept).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Accept that was saved keeps it open too, on the answer (77)', async () => {
    const onClose = vi.fn();
    const onAccept = vi.fn(async () => true);
    render(<EventDetail {...base} onClose={onClose} onAccept={onAccept} event={ev()} userResponse="pending" />);
    fireEvent.click(screen.getAllByRole('button', { name: /^I'm in$/ })[0]);
    await waitFor(() => expect(onAccept).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('77: an admin who said yes sees it too', () => {
  it('says "You\'re in" by the title of a band gig (2.0: a chip, not a bar of its own)', () => {
    render(<EventDetail {...base} isAdmin canRespond event={ev()} userResponse="accepted" />);
    const chip = screen.getByTestId('ed-gig-answered');
    expect(chip.textContent).toBe("You're in");
    expect(chip.querySelector('button')).toBeNull();
  });
  it('an admin with no place in the lineup sees no line', () => {
    render(<EventDetail {...base} isAdmin canRespond={false} event={ev()} userResponse="accepted" />);
    expect(screen.queryByTestId('ed-gig-answered')).toBeNull();
    expect(screen.queryByText("You're in")).toBeNull();
  });
});

// Re-review of #734, medium 2: an answer kept on this phone read as a saved, green "Going".
describe('an answer still to be sent never looks saved', () => {
  const line = () => screen.getByTestId('ed-gig-answered');
  const waits = /I'm in · sends when you’re online/;
  it('a yes on a band gig: said as sending, not as the saved answer', () => {
    render(<EventDetail {...base} canRespond event={ev()} userResponse="accepted" rsvpWaiting="confirmed" />);
    expect(line().textContent).toMatch(waits);
    expect(line().querySelector('[data-testid="rsvp-answer"]')).toBeNull();
  });
  it('a no an admin gave, and a night of a residency', () => {
    render(<EventDetail {...base} isAdmin canRespond event={ev()} userResponse="declined" rsvpWaiting="declined" />);
    expect(line().textContent).toMatch(/I can't · sends when you’re online/);
    cleanup();
    render(<EventDetail {...base} canRespond event={ev({ seriesId: 's-1' })} userResponse="accepted" rsvpWaiting="confirmed" />);
    expect(line().textContent).toMatch(waits);
  });
  it('a rehearsal too', () => {
    render(<EventDetail {...base} canRespond event={ev({ eventType: 'rehearsal', status: 'REHEARSAL' })} userResponse="accepted" rsvpWaiting="confirmed" />);
    const card = screen.getByRole('button', { name: 'Change' }).closest('section')!;
    expect(card.textContent).toMatch(waits);
    expect(card.querySelector('[data-testid="rsvp-answer"]')).toBeNull();
  });
});
