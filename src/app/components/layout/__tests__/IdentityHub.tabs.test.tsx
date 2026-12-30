import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

/**
 * The Band page in two tabs: "The band" and "You & settings". Beside the list, on two columns, what needs a
 * look and who plays. Nothing uncounted is ever read as "nothing waiting".
 */
const state = vi.hoisted(() => ({
  isAdmin: true,
  members: [] as unknown[],
  plan: null as null | Record<string, unknown>,
  payment: null as null | { mine: boolean },
}));

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ signOut: vi.fn(), user: { id: 'user-1', email: 'leo@example.com' }, profile: { id: 'user-1', full_name: 'Leo M.' } }),
}));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    isAdmin: state.isAdmin,
    selectedBand: { id: 'band-1', name: 'The Band', members: state.members, member_count: state.members.length },
    bands: [{ id: 'band-1', name: 'The Band' }],
    loading: false,
    error: null,
    refreshBands: vi.fn(),
  }),
}));
vi.mock('@/lib/services/notificationPrefs', () => ({
  readLocalPref: () => true,
  loadNotificationPrefs: vi.fn(async () => ({})),
  saveNotificationPrefs: vi.fn(async () => {}),
}));
vi.mock('@/lib/services/pricing', () => ({ uploadBandBrandingAsset: vi.fn(), getBandPricing: vi.fn(async () => null), saveBandPricing: vi.fn() }));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/usePlan', () => ({ planAccount: () => null, usePlan: () => state.plan }));
vi.mock('@/lib/planArrival', () => ({ usePaymentOnItsWay: () => ({ payment: state.payment }) }));
// Two columns side by side (a tablet on its side, a computer).
vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => ({ rail: false, twoPane: true, wide: true, navDock: 'left', railEdge: 'right' }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { IdentityHub } from '../IdentityHub';
import type { Band } from '@/app/data/bands';
import { clearSpot, useSpotAsk } from '@/lib/spotlight';
import { takeInviteSheetRequest } from '@/app/components/notifications/InviteNoticeActions';

const person = (n: number, role = 'member') => ({ id: `m${n}`, user_id: `user-${n}`, role, stage_name: `Player ${n}`, instrument: 'Drums', is_active: true });

beforeEach(() => {
  state.isAdmin = true;
  state.members = [person(1, 'admin'), person(2)];
  state.plan = null;
  state.payment = null;
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  clearSpot();
});

const read = { templates: 1, documents: 3, inventory: 16, repertoire: 19, bandId: 'band-1' };
const calm = { songsReady: 0, songsLearning: 0, gearRepair: 0, gearMissing: 0, contractsToSign: 0, contractsDraft: 0, tasksDue: 0, tasksOverdue: 0 };

const hub = (over: Partial<React.ComponentProps<typeof IdentityHub>> = {}) => {
  const band = { id: 1, name: 'The Band', role: state.isAdmin ? 'ADMIN' : 'MEMBER', initials: 'TB', members: state.members.length, genre: '', plan: 'Free' } as Band;
  return (
    <IdentityHub
      isOpen
      onClose={() => {}}
      bands={[band]}
      selectedBand={band}
      setSelectedBand={() => {}}
      entityCounts={{ ...read, status: calm }}
      onEditBand={() => {}}
      onEntityDetailClick={() => {}}
      onOpenSettings={() => {}}
      onOpenMyMoney={() => {}}
      {...over}
    />
  );
};
const beside = () => within(screen.getByTestId('band-start'));

describe('the two tabs', () => {
  it('are tabs with their panel: the band’s rows on one, mine and the app’s on the other', () => {
    const onHalf = vi.fn();
    const view = render(hub({ onHalf }));
    expect(screen.getByRole('tab', { name: 'The band' })).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel', { name: 'The band' });
    expect(screen.getByRole('tab', { name: 'The band' }).getAttribute('aria-controls')).toBe(panel.id);
    for (const name of ['Music & stage', 'People & files', 'Admins only']) expect(within(panel).getByRole('region', { name })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^sign out/i })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'You & settings' }));
    expect(onHalf).toHaveBeenCalledWith('you');
    view.rerender(hub({ onHalf, half: 'you' }));
    const you = screen.getByRole('tabpanel', { name: 'You & settings' });
    for (const name of ['Your things', 'Settings']) expect(within(you).getByRole('region', { name })).toBeTruthy();
    expect(within(you).getByRole('button', { name: /^sign out/i })).toBeTruthy();
    expect(within(you).queryByRole('button', { name: /^repertoire/i })).toBeNull();
    // Export my data lives in Privacy & account now.
    expect(screen.queryByRole('button', { name: /export my data/i })).toBeNull();
  });

  it('the search finds the rows of both', () => {
    const onOpenMyMoney = vi.fn();
    render(hub({ onOpenMyMoney }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'my money' } });
    fireEvent.click(screen.getByRole('button', { name: /^my money/i }));
    expect(onOpenMyMoney).toHaveBeenCalled();
    expect(screen.queryByRole('tab')).toBeNull();
  });
});

describe('beside the band’s tab', () => {
  it('what needs a look, who plays (all of them) and Invite', () => {
    state.members = [person(1, 'admin'), ...Array.from({ length: 11 }, (_, i) => person(i + 2))];
    const onEntityDetailClick = vi.fn();
    render(hub({ onEntityDetailClick, entityCounts: { ...read, status: { ...calm, songsLearning: 1, contractsToSign: 2 } } }));
    expect(screen.getByRole('region', { name: 'Needs a look' })).toBeTruthy();
    expect(beside().getByRole('button', { name: /^1 song to learn/ })).toBeTruthy();
    fireEvent.click(beside().getByRole('button', { name: /^2 contracts to sign/ }));
    expect(onEntityDetailClick).toHaveBeenCalledWith('DOCUMENTS');
    expect(beside().getAllByRole('button', { name: /Player \d+/ })).toHaveLength(12);
  });

  it('a person tapped is asked for in Members; Invite opens the invite sheet', () => {
    const onEditBand = vi.fn();
    let asked: unknown = null;
    const Spy = () => {
      asked = useSpotAsk('member')?.id ?? asked;
      return null;
    };
    render(<>{hub({ onEditBand })}<Spy /></>);
    fireEvent.click(beside().getByRole('button', { name: /Player 2/ }));
    expect(asked).toBe('user-2');
    expect(onEditBand).toHaveBeenCalledTimes(1);
    expect(takeInviteSheetRequest()).toBe(false);
    fireEvent.click(beside().getByRole('button', { name: 'Invite' }));
    expect(onEditBand).toHaveBeenCalledTimes(2);
    expect(takeInviteSheetRequest()).toBe(true);
  });

  it('All in order only when everything was counted and nothing waits', () => {
    render(hub());
    expect(screen.getByRole('region', { name: 'All in order' })).toBeTruthy();
  });

  it('not read yet (or counted for another band): no "All in order", no "0 songs"', () => {
    render(hub({ entityCounts: { templates: 0, documents: 0, inventory: 0, repertoire: 0, status: calm } }));
    expect(screen.queryByRole('region', { name: 'All in order' })).toBeNull();
    expect(beside().getByText('Checking…')).toBeTruthy();
    expect(screen.queryByText(/0 songs/)).toBeNull();
    expect(screen.queryByText(/0 items/)).toBeNull();
  });

  it('something could not be read: said, never "All in order"', () => {
    render(hub({ entityCounts: { ...read, inventory: 0, status: calm, unread: ['INVENTORY'] } }));
    expect(screen.queryByRole('region', { name: 'All in order' })).toBeNull();
    expect(beside().getByText('Not everything could be checked.')).toBeTruthy();
  });

  it('a member: no contracts to sign, no Invite, no Admins only', () => {
    state.isAdmin = false;
    state.members = [person(2, 'admin'), person(1)];
    render(hub({ entityCounts: { ...read, status: { ...calm, contractsToSign: 2 } } }));
    expect(beside().queryByRole('button', { name: /contract/ })).toBeNull();
    expect(beside().queryByRole('button', { name: 'Invite' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Admins only' })).toBeNull();
    expect(screen.getByText(/are the admins’/)).toBeTruthy();
  });

  it('gone on "You & settings"', () => {
    render(hub({ half: 'you' }));
    expect(screen.queryByTestId('band-start')).toBeNull();
  });

  // Taken away while the page was still on its way, the list took the whole width for a frame and lost its place.
  it('stays under a page that stands beside the list', () => {
    const view = render(hub());
    view.rerender(hub({ openBeside: 'pricing' }));
    expect(screen.getByTestId('band-start')).toBeTruthy();
  });
});

describe('the Plan row says what matters', () => {
  const ent = (over: Record<string, unknown> = {}) => ({ enforced: true, plan: 'free', source: null, status: null, trialEndsAt: null, grantUntil: null, isPayer: false, isAdmin: true, billing: null, ...over });

  it('a payment on its way, and no Upgrade beside it', () => {
    state.plan = ent();
    state.payment = { mine: true };
    render(hub());
    expect(screen.getByTestId('plan-row')).toHaveTextContent('Payment received, turning your plan on');
    expect(screen.getByTestId('plan-row')).not.toHaveTextContent('Upgrade');
  });

  it('a payment that did not go through', () => {
    state.plan = ent({ plan: 'pro', status: 'past_due', isPayer: true });
    render(hub());
    expect(screen.getByTestId('plan-row')).toHaveTextContent('The last payment didn’t go through');
  });

  it('not read yet: never "Free"', () => {
    render(hub());
    expect(screen.getByTestId('plan-row')).not.toHaveTextContent('Free');
  });

  it('a member who pays keeps the way to it', () => {
    state.isAdmin = false;
    state.plan = ent({ plan: 'bandleader', isAdmin: false, isPayer: true });
    const onOpenSettings = vi.fn();
    render(hub({ onOpenSettings }));
    fireEvent.click(screen.getByTestId('plan-row'));
    expect(onOpenSettings).toHaveBeenCalledWith('plan');
  });
});

describe('Delete band, at the foot of Band details', () => {
  it('for an admin alone in the band', () => {
    state.members = [person(1, 'admin')];
    const onDeleteBand = vi.fn();
    render(hub({ editingBand: true, onDeleteBand }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete band' }));
    expect(onDeleteBand).toHaveBeenCalledWith('band-1');
  });

  it('not with someone else in it', () => {
    render(hub({ editingBand: true, onDeleteBand: vi.fn() }));
    expect(screen.queryByRole('button', { name: 'Delete band' })).toBeNull();
  });

  it('one member: Invite is the lime action', () => {
    state.members = [person(1, 'admin')];
    render(hub());
    expect(beside().getByRole('button', { name: 'Invite' }).className).toContain('bg-accent');
  });
});
