import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// U2.2 · The event page follows time: one primary button at the bottom
// (before: "Complete: …", gig day: the Stage entry, after: "Mark as sent").
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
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
const members = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: members.list, loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = ymd(new Date());

const gig = (date: string): EventData => ({
  id: 1,
  eventId: 'evt-1',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Harbor Lights',
  status: 'CONFIRMED',
  date,
  time: '23:59',
  location: 'Harbor Lights Bar, Hoboken',
  price: '3000',
  members: [],
  color: '#000',
});

const bar = () => screen.queryByTestId('ed-primary-bar');
/** What a screen reader reads out of the button's content (aria-hidden parts left out). */
const spokenContent = (el: HTMLElement) => {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
};

afterEach(() => {
  cleanup();
  members.list = [];
});

describe('EventDetail · the primary button follows the date (U2.2)', () => {
  it('gig day: the Stage entry is the bottom primary, not a bare header icon', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={{ ...gig(today), loadInTime: '00:00', soundcheckTime: '00:01' }} />);
    await waitFor(() => expect(bar()).not.toBeNull());
    // Named exactly as the header icon was, so every way to it still finds it.
    const live = within(bar()!).getByRole('button', { name: 'Open Live' });
    expect(live.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(live.getAttribute('aria-describedby')!)?.textContent).toBe('No songs yet');
    // One way in: the old header Play button is gone on the day.
    expect(screen.getAllByRole('button', { name: /Open Live/ })).toHaveLength(1);
    // WCAG 2.5.3 (axe label-content-name-mismatch, CI 11-29): the name has
    // the word on the button; the line above it is a description only.
    expect(spokenContent(live)).toBe('Live');
    fireEvent.click(live);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Live: Harbor Lights' })).not.toBeNull());
  });

  it('before the gig day, Live is in Options, and with no songs there is nothing to practise', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig('2099-12-12')} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('button', { name: 'Live' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open Live' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Practice' })).toBeNull();
  });

  // 2.0: "3 things still open" and "Complete: contract, lyrics & charts +1" said it twice, and "+1" hid one.
  it('before the gig, admins: one button says what is open, all of it, and opens the list', async () => {
    members.list = [{ userId: 'u-a', name: 'Marcus Reed', initials: 'MR', role: 'Drums', fee: 450, status: 'confirmed', paidAt: null }];
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig('2099-12-12')} />);
    await waitFor(() => expect(bar()).not.toBeNull());
    const button = within(bar()!).getByRole('button', { name: /^See list: See what’s open$/ });
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toMatch(/^\d to do: setlist, rider(, contract)?$/);
    expect(screen.queryByTestId('readiness-folded')).toBeNull();
    fireEvent.click(button);
    // The list, with each check's way to its fix.
    const list = await screen.findByRole('region', { name: 'Show readiness' });
    expect(within(list).getByText('No rider yet')).toBeTruthy();
    fireEvent.click(within(list).getByText('No setlist yet').closest('li')!.querySelector('button')!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Setlist/i })).not.toBeNull());
  });

  it('before the gig, a member: no primary bar (nothing for them to complete)', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={gig('2099-12-12')} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    expect(bar()).toBeNull();
    expect(screen.queryByRole('button', { name: /Open Live/ })).toBeNull();
  });

  it('after the gig, admins: "Mark as sent" with what is owed, opening Fee & payouts', async () => {
    members.list = [
      { userId: 'u-a', name: 'Marcus Reed', initials: 'MR', role: 'Drums', fee: 450, status: 'confirmed', paidAt: null },
      { userId: 'u-b', name: 'Luis Ortega', initials: 'LO', role: 'Bass', fee: 450, status: 'confirmed', paidAt: null },
      { userId: 'u-c', name: 'Theo Brooks', initials: 'TB', role: 'Guitar', fee: 450, status: 'confirmed', paidAt: '2026-11-29T10:00:00Z' },
    ];
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig('2020-11-28')} />);
    await waitFor(() => expect(bar()).not.toBeNull());
    const button = within(bar()!).getByRole('button', { name: 'Mark as sent' });
    // 2.0: one or two large words; the amount and to whom, in the line above.
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toMatch(/900(\.00)? to 2 musicians/);
    expect(spokenContent(button)).toBe('Mark as sent');
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Mark all as (paid|sent)/ })).not.toBeNull());
  });

  // Privacy: members see only their own fee, never what the band owes others.
  it('after the gig, a member: no "Mark as sent", nothing about others\' fees', async () => {
    members.list = [
      { userId: 'u-a', name: 'Marcus Reed', initials: 'MR', role: 'Drums', fee: 450, status: 'confirmed', paidAt: null },
      { userId: 'u-1', name: 'Me', initials: 'ME', role: 'Bass', fee: 450, status: 'confirmed', paidAt: null },
    ];
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={gig('2020-11-28')} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    expect(bar()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/to \d+ musicians?/);
  });

  it('before the gig, a member with things still missing: no "Complete: …"', async () => {
    members.list = [{ userId: 'u-1', name: 'Me', initials: 'ME', role: 'Bass', fee: 450, status: 'pending', paidAt: null }];
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={gig('2099-12-12')} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    expect(bar()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Complete:|See what/ })).toBeNull();
  });

  it('after the gig, the client and everyone paid: no primary bar', async () => {
    members.list = [
      { userId: 'u-c', name: 'Theo Brooks', initials: 'TB', role: 'Guitar', fee: 450, status: 'confirmed', paidAt: '2026-11-29T10:00:00Z' },
    ];
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={{ ...gig('2020-11-28'), paymentStatus: 'paid' }} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    expect(bar()).toBeNull();
  });

  it('the evening of the gig, not over yet: the pay is coming up, not owed (2.0)', async () => {
    members.list = [
      { userId: 'u-1', name: 'Marcus Reed', initials: 'MR', role: 'Drums', fee: 450, status: 'confirmed', paidAt: null },
      { userId: 'u-2', name: 'Lena Ortiz', initials: 'LO', role: 'Vocals', fee: 450, status: 'confirmed', paidAt: null },
    ];
    render(<EventDetail event={gig(today)} onClose={vi.fn()} isAdmin currentUserId="u-1" startOnFee />);
    const total = await screen.findByTestId('payouts-total');
    expect(total.textContent).toMatch(/COMING UP · 2/);
    expect(screen.queryByText(/PAYOUTS DUE/)).toBeNull();
    expect(screen.getByRole('button', { name: /^Mark all as/ }).getAttribute('data-variant')).toBe('outline');
  });

  it('a member never reads what only an admin can do, on any day', async () => {
    for (const date of [today, '2099-06-12']) {
      const { unmount } = render(<EventDetail event={gig(date)} onClose={vi.fn()} isAdmin={false} canRespond userResponse="accepted" currentUserId="u-2" />);
      await waitFor(() => expect(screen.getAllByText('Harbor Lights').length).toBeGreaterThan(0));
      await new Promise((r) => setTimeout(r, 30));
      expect(screen.queryByText(/still open/)).toBeNull();
      expect(screen.queryByRole('region', { name: 'Show readiness' })).toBeNull();
      unmount();
    }
  });

  it('played: a load-in and soundcheck nobody wrote are gone; before it they ask to be set', async () => {
    const { unmount } = render(<EventDetail event={gig('2020-06-12')} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(screen.getAllByText('SHOW').length).toBeGreaterThan(0));
    expect(screen.queryByText('LOAD-IN')).toBeNull();
    expect(screen.queryByText('SOUNDCHECK')).toBeNull();
    unmount();
    render(<EventDetail event={{ ...gig('2020-06-12'), loadInTime: '17:00' }} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(screen.getAllByText('LOAD-IN').length).toBeGreaterThan(0));
    expect(screen.queryByText('SOUNDCHECK')).toBeNull();
  });
});
