/**
 * 12-20 #175: Money, "Mark as sent" never pays in one tap. It opens
 * the gig's sheet: who gets what, how and when, then "Confirm and tell them";
 * the toast that follows has Undo, which takes every payout of that tap back
 * (the gig's own undo: bw_set_member_payout with paid = false).
 * Made-up gig and musicians (New York area).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const payEventMembers = vi.fn();
const setMemberPayout = vi.fn();
vi.mock('@/lib/services/payouts', () => ({
  payEventMembers: (...a: unknown[]) => payEventMembers(...a),
  setMemberPayout: (...a: unknown[]) => setMemberPayout(...a),
  isSharesLocked: (e: { code?: string } | null) => e?.code === 'BW221',
}));
const showAppToast = vi.fn();
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => showAppToast(...a) }));
vi.mock('@/lib/dates', async (orig) => ({ ...(await orig<typeof import('@/lib/dates')>()), todayLocal: () => '2026-12-20' }));

import { AnalyticsPayoutsCard } from '../AnalyticsPayoutsCard';
import { PAYOUTS_CHANGED, type GigPayouts } from '@/lib/payoutsDue';
import { setActiveCurrency } from '@/lib/currency';

const gig: GigPayouts = {
  eventId: 'e1',
  title: 'Summer Fest',
  date: '2026-12-13',
  total: 1300,
  payouts: [
    { userId: 'leo', fee: 300 },
    { userId: 'ava', fee: 250 },
    { userId: 'sam', fee: 250 },
    { userId: 'kai', fee: 250 },
    { userId: 'mia', fee: 250 },
  ],
};
const people = {
  leo: { name: 'Leo', initials: 'L' },
  ava: { name: 'Ava', initials: 'A' },
  sam: { name: 'Sam', initials: 'S' },
  kai: { name: 'Kai', initials: 'K' },
  mia: { name: 'Mia', initials: 'M' },
};
const stamp = (user_id: string) => ({ user_id, paid_at: '2026-12-20T15:00:00Z', paid_method: 'bank', paid_on: '2026-12-20', paid_note: null });

beforeEach(() => {
  setActiveCurrency('USD');
  localStorage.clear();
  payEventMembers.mockReset();
  setMemberPayout.mockReset();
  showAppToast.mockReset();
});
afterEach(cleanup);

describe('Money, "Mark as sent" asks first (12-20 #175)', () => {
  it('one tap opens the sheet: nothing is marked, nobody is told', () => {
    render(<AnalyticsPayoutsCard gigs={[gig]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    expect(payEventMembers).not.toHaveBeenCalled();
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText('Mark as sent?')).toBeTruthy();
    // Who gets what: the first musician, then the rest together; a tap shows them all.
    const who = within(within(sheet).getByRole('list', { name: 'Who gets it' }));
    expect(who.getByText('Leo')).toBeTruthy();
    expect(who.getByText('$300')).toBeTruthy();
    const more = who.getByRole('button', { name: /4 more/ });
    expect(more.textContent).toContain('$1,000');
    fireEvent.click(more);
    for (const name of ['Ava', 'Sam', 'Kai', 'Mia']) expect(who.getByText(name)).toBeTruthy();
    // When; no one method for everyone (UX audit 12-15 D-5): each keeps their own.
    expect(within(sheet).queryByRole('group', { name: 'How it was sent' })).toBeNull();
    expect(within(sheet).getByText(/recorded without a method/)).toBeTruthy();
    expect((within(sheet).getByLabelText('Sent on') as HTMLInputElement).value).toBe('2026-12-20');
  });

  it('"Confirm and tell them" sends the date and no method (D-5); the toast offers Undo, which takes every payout back', async () => {
    payEventMembers.mockResolvedValue({ data: ['leo', 'ava', 'sam', 'kai', 'mia'].map(stamp), error: null });
    setMemberPayout.mockResolvedValue({ data: null, error: null });
    const changed = vi.fn();
    window.addEventListener(PAYOUTS_CHANGED, changed);
    render(<AnalyticsPayoutsCard gigs={[gig]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.click(sheet.getByRole('button', { name: 'Confirm and tell them' }));
    await waitFor(() => expect(payEventMembers).toHaveBeenCalledWith('e1', { method: null, paidOn: '2026-12-20', note: null }));
    await waitFor(() => expect(showAppToast).toHaveBeenCalled());
    const [message, type, action] = showAppToast.mock.calls[0] as [string, string, { label: string; onClick: () => Promise<void> }];
    expect(message).toBe('Marked as sent');
    expect(type).toBe('success');
    expect(action.label).toBe('Undo');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(changed).toHaveBeenCalledTimes(1);
    await act(async () => {
      await action.onClick();
    });
    for (const u of ['leo', 'ava', 'sam', 'kai', 'mia']) expect(setMemberPayout).toHaveBeenCalledWith('e1', u, false);
    expect(changed).toHaveBeenCalledTimes(2);
    window.removeEventListener(PAYOUTS_CHANGED, changed);
  });

  it('an Undo that fails says so', async () => {
    payEventMembers.mockResolvedValue({ data: [stamp('leo')], error: null });
    setMemberPayout.mockResolvedValue({ data: null, error: new Error('offline') });
    render(<AnalyticsPayoutsCard gigs={[gig]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm and tell them' }));
    await waitFor(() => expect(showAppToast).toHaveBeenCalled());
    const action = showAppToast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await action.onClick();
    });
    expect(showAppToast).toHaveBeenLastCalledWith('Couldn’t undo every payout. Open the gig to check them.', 'error');
  });

  it('refused because the client has not paid: the sheet says why and nothing is marked', async () => {
    payEventMembers.mockResolvedValue({ data: [], error: Object.assign(new Error('locked'), { code: 'BW221' }) });
    render(<AnalyticsPayoutsCard gigs={[gig]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm and tell them' }));
    expect((await within(screen.getByRole('dialog')).findByRole('alert')).textContent).toMatch(/client has not paid this gig in full/);
    expect(showAppToast).not.toHaveBeenCalled();
  });

  it('review 12-21: a gig saved in another currency reads its own currency, on the card and in the sheet', () => {
    render(<AnalyticsPayoutsCard gigs={[{ ...gig, currency: 'EUR' }]} people={people} />);
    expect(screen.getAllByText('€1,300')[0]).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    const who = within(within(screen.getByRole('dialog')).getByRole('list', { name: 'Who gets it' }));
    expect(who.getByText('€300')).toBeTruthy();
    expect(screen.queryByText('$300')).toBeNull();
  });

  it('review 12-21: someone else sent them meanwhile: "Already sent", no Undo', async () => {
    payEventMembers.mockResolvedValue({ data: [], error: null });
    render(<AnalyticsPayoutsCard gigs={[gig]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm and tell them' }));
    await waitFor(() => expect(showAppToast).toHaveBeenCalledWith('Already sent', 'info'));
  });

  it('review 12-21: "4 more" says it expands, and keyboard focus moves to the next musician', () => {
    render(<AnalyticsPayoutsCard gigs={[gig]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    const who = within(within(screen.getByRole('dialog')).getByRole('list', { name: 'Who gets it' }));
    const more = who.getByRole('button', { name: /4 more/ });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(document.activeElement?.textContent).toContain('Ava');
    // Review 12-21 (2): the focused musician shows a focus mark.
    expect((document.activeElement as HTMLElement).className).toMatch(/focus:ring-2/);
  });
});

// Money walk, Dec 25: a musician tapped "I haven't received this" and Money kept saying nothing.
describe('Money, a payout a musician says has not arrived', () => {
  const said = { eventId: 'e0', title: 'Montauk party', date: '2026-12-01', userId: 'ava', fee: 250, paidAt: '2026-12-05T15:00:00Z', overdue: false, flaggedAt: '2026-12-18T15:00:00Z' };
  it('comes first: who, which gig, when, and the gig to open', () => {
    const onOpenPayouts = vi.fn();
    render(<AnalyticsPayoutsCard gigs={[gig]} notArrived={[said]} onOpenPayouts={onOpenPayouts} people={people} first />);
    const row = screen.getAllByRole('listitem')[0];
    expect(row.textContent).toBe('Says it hasn’t arrived · Dec 18AvaMontauk party · Sent Dec 5$250Open gig');
    fireEvent.click(within(row).getByRole('button', { name: 'Open gig: Montauk party' }));
    expect(onOpenPayouts).toHaveBeenCalledWith('e0');
    // What is still to send stays the total: that payout was sent.
    expect(screen.getByTestId('money-head').textContent).toBe('You owe musicians$1,300');
  });
  it('is shown also when nothing else is due', () => {
    render(<AnalyticsPayoutsCard gigs={[]} notArrived={[said]} people={people} />);
    expect(screen.getByTestId('payout-not-arrived')).toBeTruthy();
    expect(screen.getByTestId('money-head').textContent).toBe('You owe musicians');
  });
});
