/**
 * Final audit #16: the inbox lists every band's invites, so "Your fee" is in
 * the issuing band's currency, not the band selected in the app (as the
 * notification detail already does, i18n #9).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor } from '@testing-library/react';

// The gig's own row: re-audit #4 reads its stored currency.
const gigRow = vi.hoisted(() => ({ value: null as Record<string, unknown> | null, asked: [] as string[], fail: false, hold: null as Promise<void> | null }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const c: Record<string, unknown> = {};
      c.select = (cols: string) => {
        gigRow.asked.push(`${table}:${cols}`);
        return c;
      };
      c.eq = () => c;
      c.maybeSingle = async () => {
        if (gigRow.hold) await gigRow.hold;
        return gigRow.fail ? { data: null, error: { message: 'Failed to fetch' } } : { data: gigRow.value, error: null };
      };
      return c;
    },
  },
}));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useOptionalBand: () => ({
    bands: [
      { id: 'b-usd', pricing_currency: 'USD' },
      { id: 'b-eur', pricing_currency: 'EUR' },
      { id: 'b-gbp', pricing_currency: 'GBP' },
    ],
  }),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventRSVPSheet } from '../EventRSVPSheet';
import { setActiveCurrency } from '@/lib/currency';
import type { Notification } from '@/lib/services/notifications';

beforeEach(() => {
  setActiveCurrency('USD');
  gigRow.value = null;
  gigRow.asked.length = 0;
  gigRow.fail = false;
  gigRow.hold = null;
});
afterEach(cleanup);

const invite = (data: Record<string, unknown>, bandId = 'b-eur') =>
  ({
    id: 'n1',
    user_id: 'u1',
    band_id: bandId,
    type: 'event_invite',
    title: 'Residency invitation',
    data: { event_id: 'e1', event_title: 'Thursday Residency', venue: 'Blue Lantern', event_date: '2099-12-03', event_type: 'gig', member_fee: 300, ...data },
    read: false,
    created_at: '2099-11-22T10:00:00Z',
  }) as unknown as Notification;

const fee = () => screen.getByText('Your fee').parentElement!.textContent ?? '';

describe('EventRSVPSheet: the fee in the inviting band’s currency (final audit #16)', () => {
  it('a EUR band’s invite reads €300 while a USD band is selected', async () => {
    render(<EventRSVPSheet notification={invite({})} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    // Round 3: once the gig's own currency is read (none stored here: the band's).
    await waitFor(() => expect(fee()).toContain('€300'));
    expect(fee()).not.toContain('$');
  });

  it('the invite’s own currency comes first', () => {
    render(<EventRSVPSheet notification={invite({ currency: 'GBP' })} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(fee()).toContain('£300');
  });

  it('the selected band’s own invite keeps its currency', async () => {
    render(<EventRSVPSheet notification={invite({}, 'b-usd')} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await waitFor(() => expect(fee()).toContain('$300'));
  });
});

// Re-audit #4 (final audit 12-18): a residency made in EUR stays in EUR after the band
// switches its pricing to GBP; the invite data has no currency, the gig's row does.
describe('EventRSVPSheet: the fee in the gig’s stored currency (re-audit #4)', () => {
  it('a EUR residency of a band now priced in GBP reads €300, not £300', async () => {
    gigRow.value = { currency: 'EUR' };
    render(<EventRSVPSheet notification={invite({ residency: true }, 'b-gbp')} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await waitFor(() => expect(fee()).toContain('€300'));
    expect(fee()).not.toContain('£');
    expect(gigRow.asked.some((a) => a.startsWith('events:') && a.includes('currency') && !/\bfee\b/.test(a))).toBe(true);
  });

  it('the invite’s own currency still comes first', async () => {
    gigRow.value = { currency: 'EUR' };
    render(<EventRSVPSheet notification={invite({ currency: 'GBP' }, 'b-gbp')} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(fee()).toContain('£300');
  });
});

// Round 3 (#3): no fee amount with a guessed currency. Until the gig's currency is read
// (or when it can't be) the fee shows no amount; back online, it is read again.
describe('EventRSVPSheet: no guessed currency (re-audit r3 #3)', () => {
  it('while the currency is being read: no amount, no symbol', async () => {
    let release: () => void = () => {};
    gigRow.hold = new Promise<void>((r) => { release = r; });
    gigRow.value = { currency: 'EUR' };
    render(<EventRSVPSheet notification={invite({ residency: true }, 'b-gbp')} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(fee()).not.toMatch(/300|£|€|\$/);
    release();
    await waitFor(() => expect(fee()).toContain('€300'));
  });

  it("offline: no amount; back online it is read again and shown", async () => {
    gigRow.fail = true;
    gigRow.value = { currency: 'EUR' };
    render(<EventRSVPSheet notification={invite({ residency: true }, 'b-gbp')} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await waitFor(() => expect(gigRow.asked.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(fee()).not.toMatch(/300|£|€|\$/);
    gigRow.fail = false;
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(fee()).toContain('€300'));
  });
});
