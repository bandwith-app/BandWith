/**
 * Case 181 (feedback 12-20): an invite opened from the inbox showed "Your fee
 * $200" for a gig saved in euros, in a dollar band: the invite carries no
 * currency and the gig's saved one was never read (the answer sheet already
 * read it). Now the inbox reads the gig's own currency too; a gig with none
 * saved falls back to the band's.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const gigRow = vi.hoisted(() => ({ value: null as Record<string, unknown> | null, asked: [] as string[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const c: Record<string, unknown> = {};
      c.select = (cols: string) => {
        gigRow.asked.push(`${table}:${cols}`);
        return c;
      };
      c.eq = () => c;
      c.maybeSingle = async () => ({ data: gigRow.value, error: null });
      return c;
    },
  },
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useOptionalBand: () => ({ bands: [{ id: 'b-usd', pricing_currency: 'USD' }] }),
}));

import { NotificationDetailModal } from '../NotificationDetailModal';
import { setActiveCurrency } from '@/lib/currency';

const invite = {
  id: 'n-inv', type: 'event_invite', title: 'Gig invitation: Festival Lyon', band_id: 'b-usd',
  body: 'Are you in?',
  data: { event_id: 'gig-lyon', event_title: 'Festival Lyon', event_date: '2027-01-16', event_type: 'gig', member_fee: 200, requires_rsvp: true },
  created_at: new Date().toISOString(), read: false,
};

beforeEach(() => {
  setActiveCurrency('USD');
  gigRow.value = null;
  gigRow.asked.length = 0;
});
afterEach(cleanup);

describe('181: the invite shows the fee in the gig’s saved currency', () => {
  it('a gig saved in euros, in a dollar band: Your fee €200', async () => {
    gigRow.value = { currency: 'EUR' };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} />);
    expect((await screen.findByText('€200')).textContent).toBe('€200');
    expect(screen.queryByText('$200')).toBeNull();
    expect(gigRow.asked).toContain('events:currency');
  });

  it('a gig with no currency saved: the band’s', async () => {
    gigRow.value = { currency: null };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} />);
    expect(await screen.findByText('$200')).toBeTruthy();
  });

  // Review L6: the gig's currency was read even for an invite with no fee to show.
  it('an invite with no fee: the gig’s currency is not read', async () => {
    const { member_fee: _fee, ...noFee } = invite.data;
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={{ ...invite, data: noFee }} notifications={[]} />);
    expect((await screen.findAllByText('Festival Lyon', { exact: false })).length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 50));
    expect(gigRow.asked).not.toContain('events:currency');
  });

  it('an invite that carries its currency is not read again', async () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={{ ...invite, data: { ...invite.data, currency: 'GBP' } }} notifications={[]} />);
    expect(await screen.findByText('£200')).toBeTruthy();
    expect(gigRow.asked).toEqual([]);
  });
});
