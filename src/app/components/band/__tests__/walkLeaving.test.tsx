import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';
import gigForm from '../../dashboard/CreateEventModal.tsx?raw';
import rehearsalForm from '../../rehearsal/RehearsalCreationWizard.tsx?raw';
import quoteForm from '../../quotes/QuoteCreationWizard.tsx?raw';
import residencyForm from '../../residency/ResidencyEntry.tsx?raw';
import contractsForm from '../../../views/ContractsView.tsx?raw';
import help from '../../../../../public/legal/help.html?raw';

/**
 * Walk 12-27: H3, H6, H7, H10, H13, C1, and what is said before deleting a band
 * or an account. Made-up bands and people (New York area).
 */
const h = vi.hoisted(() => ({
  bands: [] as { id: string; name: string; members: unknown[] }[],
  rpc: vi.fn(),
  from: vi.fn(),
  bandOpen: vi.fn(),
  standing: vi.fn(),
  gigs: vi.fn(),
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ bands: h.bands, selectedBand: h.bands[0] ?? null, isAdmin: true, refreshBands: vi.fn() }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn(), user: { id: 'me' } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a), from: (...a: unknown[]) => h.from(...a) } }));
vi.mock('@/lib/services/bands', () => ({ createBand: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/pricing', async (orig) => ({ ...(await orig<object>()), getBandPricing: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('@/lib/openMoney', () => ({ bandOpen: (...a: unknown[]) => h.bandOpen(...a), standingIn: (...a: unknown[]) => h.standing(...a) }));
vi.mock('@/lib/services/lineupSpots', () => ({ listMemberGigsToCome: (...a: unknown[]) => h.gigs(...a) }));

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { OverviewEditSheets } from '@/app/components/event/edit/OverviewEditSheets';
import { FormTitle } from '@/app/components/bw/FormTitle';
import { CreateBandModal } from '@/app/components/profile/CreateBandModal';
import { StatementGigList } from '@/app/components/event/StatementSheet';
import { AccountOpenLines, BandOpenLines } from '@/app/components/band/OpenBeforeGoing';
import { leftBandOf } from '@/lib/leftBandNotice';
import { rowState } from '@/lib/inboxAsk';
import { getMemberStatement } from '@/lib/services/payouts';

const velvet = { id: 'b1', name: 'Velvet Static', members: [{ user_id: 'me', role: 'admin', profile: { full_name: 'Leo M.' } }] };
const owls = { id: 'b2', name: 'Night Owls', members: [] };

beforeEach(() => {
  h.bands = [velvet];
  h.rpc.mockReset().mockResolvedValue({ data: [], error: null });
  h.from.mockReset();
  h.bandOpen.mockReset().mockResolvedValue({ unpaid: false, dates: 0 });
  h.standing.mockReset().mockResolvedValue({ owed: null, played: false });
  h.gigs.mockReset().mockResolvedValue({ data: [], error: null });
});
afterEach(cleanup);

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '21:00', timeSet: true, location: 'Rooftop', price: '1800', members: [], color: '', paymentStatus: 'pending',
} as any;
const api = () => ({ saveFields: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });

describe('H3: nobody to add is not a dead end', () => {
  it('Invite the band and Add a sub at the foot of the lineup', () => {
    const invite = vi.fn();
    const sub = vi.fn();
    render(<OverviewEditSheets card="lineup" onClose={() => {}} event={gig} kind="gig" api={api() as any} lineup={[{ userId: 'me', name: 'Leo M.', initials: 'LM', role: 'Vocals', status: 'confirmed', fee: 0 } as any]} onInvite={invite} onAddSub={sub} />);
    fireEvent.click(screen.getByRole('button', { name: 'Invite the band' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a sub' }));
    expect(invite).toHaveBeenCalled();
    expect(sub).toHaveBeenCalled();
  });
});

describe('H6: a new-something form names its band', () => {
  it('with two bands or more, over the title', () => {
    h.bands = [velvet, owls];
    render(<FormTitle title="New gig" />);
    expect(screen.getByTestId('form-band').textContent).toBe('Velvet Static');
  });
  it('with one band it is only the title', () => {
    render(<FormTitle title="New gig" />);
    expect(screen.queryByTestId('form-band')).toBeNull();
  });
  it.each(Object.entries({ gigForm, rehearsalForm, quoteForm, residencyForm, contractsForm }))('%s uses it', (_name, source) => {
    expect(source).toMatch(/<FormTitle |useFormBandName\(\)/);
  });
});

describe('H7: a second band with the same name', () => {
  it('is said before creating, and still allowed', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: ' velvet static ' } });
    expect(screen.getByText('You already have a band called Velvet Static.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Create band' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('H10: an old question of a band left', () => {
  const n = { type: 'rehearsal_poll', read: true, band_id: 'b9', created_at: '2026-12-01T00:00:00Z', data: { band_left: 'Velvet Static', poll_id: 'p1' } } as any;
  it('asks nothing', () => {
    expect(rowState(n, { today: '2026-12-28', userId: 'me' } as any)).toEqual({ kind: 'news' });
  });
  it('says which band when tapped, unless back in it', () => {
    expect(leftBandOf(n, [{ id: 'b1' }])).toBe('Velvet Static');
    expect(leftBandOf(n, [{ id: 'b9' }])).toBeNull();
    expect(leftBandOf({ band_id: 'b9', data: {} }, [])).toBeNull();
  });
});

describe('C1: a former member’s own statement', () => {
  it('keeps the gig’s currency and "cancelled", though the event itself can’t be read any more', async () => {
    h.rpc.mockImplementation(async (name: string) => {
      if (name === 'bw_member_statement') return { data: [{ event_id: 'e1', title: 'Club night', event_date: '2026-11-07', venue: null, fee: 300, paid_at: '2026-11-08T12:00:00Z' }], error: null };
      if (name === 'bw_my_former_band_money') return { data: [{ band_id: 'b1', band_name: 'Velvet Static', currency: 'gbp', event_id: 'e1', cancelled: true }], error: null };
      return { data: [], error: null };
    });
    h.from.mockReturnValue({ select: () => ({ in: async () => ({ data: [], error: null }) }) });
    const { data } = await getMemberStatement('b1', 'me', '2026-01-01', '2026-12-31');
    expect(data[0].currency).toBe('GBP');
    expect(data[0].cancelled).toBe(true);
  });
  it('an owed gig of a band left has no "ask the admins"', () => {
    const rows = [{ eventId: 'e1', title: 'Club night', date: '2026-11-07', fee: 300, paidAt: null }] as any;
    const props = { rows, today: '2026-12-28', formatMoney: (x: number) => `$${x}`, onFlag: vi.fn(), notes: {} };
    const { container } = render(<StatementGigList {...props} />);
    expect(container.querySelectorAll('button')).toHaveLength(1);
    cleanup();
    const left = render(<StatementGigList {...props} noFlag={() => true} />);
    expect(left.container.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('deleting a band or an account with money or dates open says so', () => {
  it('a band', async () => {
    h.bandOpen.mockResolvedValue({ unpaid: true, dates: 2 });
    render(<BandOpenLines bandId="b1" userId="me" bandName="Velvet Static" />);
    expect(await screen.findByText('Velvet Static still has fees to pay for gigs already played. Deleting it erases that record too.')).toBeTruthy();
    expect(screen.getByText('It has 2 dates to come.')).toBeTruthy();
  });
  it('an account, bands already left included', async () => {
    h.standing.mockImplementation(async (band: string) => ({ owed: band === 'b9' ? '$300' : null, played: true }));
    h.rpc.mockResolvedValue({ data: [{ band_id: 'b9', band_name: 'The Hudson Line', currency: 'USD', event_id: 'e1' }], error: null });
    h.gigs.mockResolvedValue({ data: [{ eventId: 'e2', status: 'confirmed' }], error: null });
    render(<AccountOpenLines bands={[velvet]} userId="me" />);
    expect(await screen.findByText('The Hudson Line still owes you $300. Deleting your account erases this record.')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('You said yes to 1 date to come with Velvet Static.')).toBeTruthy());
  });
});

describe('H13: Help names the button that exists', () => {
  it('"Join a band"', () => {
    expect(help).not.toContain('I have an invite code');
    expect(help).toContain('<em>Join a band</em>');
  });
});
