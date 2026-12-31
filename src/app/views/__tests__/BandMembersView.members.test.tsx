/**
 * Dec 20 feedback on Band members:
 * 212 a members read that failed says so, with Try again (never "No members yet");
 * 213 Marta's instrument and fee ask before they are lost (Back, system Back, another row);
 * 211 Make admin / Remove failures show in the open page or the confirm, and stay;
 * 219 0 rows written: "Not saved: you’re not an admin anymore.", Make admin does not flip;
 * 207 inviting someone already in the band: "Marta Diaz is already in this band", See Marta.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

const band = { id: 'b1', name: 'Velvet Static' };
const now = { band };
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    selectedBand: now.band,
    bands: [band],
    loading: false,
    error: null,
    isAdmin: true,
    refreshBands: vi.fn(async () => {}),
    refreshMembers: vi.fn(),
  }),
  useOptionalBand: () => undefined,
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn() } };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: { id: 'me', full_name: 'Leo M.' } }) }));
/** A server without the band's link (349): the email sheet by itself; the link has InviteBandSheet.test.tsx. */
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), getBandLink: async () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: [], error: null }) }));
vi.mock('@/app/components/money/MyMoneySheet', () => ({ MyMoneySheet: () => null }));

const MEMBERS = [
  { id: 'm1', user_id: 'me', band_id: 'b1', role: 'admin', is_active: true, instrument: 'Vocals', profile: { id: 'me', full_name: 'Leo M.', email: 'leo@example.com' } },
  { id: 'm2', user_id: 'u2', band_id: 'b1', role: 'member', is_active: true, instrument: 'Bass', default_fee: 250, profile: { id: 'u2', full_name: 'Marta Diaz', email: 'marta@example.com' } },
];
const getBandMembers = vi.fn();
const updateMemberRole = vi.fn();
const updateMemberBandDetails = vi.fn();
const removeMember = vi.fn();
vi.mock('@/lib/services/bands', () => ({
  getBandMembers: (...a: unknown[]) => getBandMembers(...a),
  removeMember: (...a: unknown[]) => removeMember(...a),
  updateMemberRole: (...a: unknown[]) => updateMemberRole(...a),
  updateMemberBandDetails: (...a: unknown[]) => updateMemberBandDetails(...a),
  searchUsers: vi.fn(async () => ({ data: [], error: null })),
}));
const invite = vi.fn();
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  inviteToBand: (...a: unknown[]) => invite(...a),
}));
const subs = vi.hoisted(() => ({ off: true, list: vi.fn() }));
vi.mock('@/app/components/band/DeputiesSection', async (orig) => {
  const real = await orig<typeof import('@/app/components/band/DeputiesSection')>();
  return { ...real, DeputiesSection: (p: React.ComponentProps<typeof real.DeputiesSection>) => (subs.off ? null : <real.DeputiesSection {...p} />) };
});
vi.mock('@/lib/services/deputies', async (orig) => ({ ...(await orig<object>()), listDeputies: (...a: unknown[]) => subs.list(...a) }));
// Stands for the sections under the list, each with its own read.
vi.mock('@/app/components/band/JoinRequestsSection', () => ({ JoinRequestsSection: () => <div data-testid="join-requests" /> }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const rail = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => (rail.on ? { ...real.useRailLayout(), wide: true, rail: false, twoPane: true, navDock: 'left' as const } : real.useRailLayout()) };
});
const shell = vi.hoisted(() => ({ now: null as 'rail' | 'top' | 'book' | null }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => shell.now }));

import { BandMembersView } from '../BandMembersView';
import { NotSavedError, RefusedError } from '@/lib/saveAction';
import { AlreadyInBandError } from '@/lib/services/invitations';
import { handleBackFromStack } from '@/lib/backStack';
import { askSpot, clearSpot } from '@/lib/spotlight';

const NOT_ADMIN = 'Not saved: you’re not an admin anymore.';
const offline = () => new TypeError('Failed to fetch');

beforeEach(() => {
  getBandMembers.mockReset().mockResolvedValue({ data: MEMBERS, error: null });
  updateMemberRole.mockReset().mockResolvedValue({ error: null });
  updateMemberBandDetails.mockReset().mockResolvedValue({ error: null });
  removeMember.mockReset().mockResolvedValue({ error: null });
  invite.mockReset();
});
afterEach(cleanup);

const openMarta = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Open Marta Diaz' }));
  return screen.getByRole('dialog', { name: 'Marta Diaz' });
};

// Walk H8: making an admin asks once.
const askAdmin = async (page: HTMLElement) => {
  fireEvent.click(within(page).getByRole('button', { name: 'Make admin' }));
  const ask = await screen.findByRole('dialog', { name: 'Make Marta Diaz an admin?' });
  fireEvent.click(within(ask).getByRole('button', { name: 'Make admin' }));
  // Gone before any test turns the clock back (its closing animation runs on it).
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Make Marta Diaz an admin?' })).toBeNull());
};

describe('members list that did not load (212)', () => {
  it('says it couldn’t load, with Try again, never the empty band', async () => {
    getBandMembers.mockResolvedValueOnce({ data: null, error: offline() });
    render(<BandMembersView onClose={() => {}} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load your band');
    expect(screen.queryByText('No members yet')).toBeNull();
    expect(screen.queryByRole('button', { name: /Invite the band/ })).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open Marta Diaz' })).toBeTruthy();
  });
});

describe('member page: instrument and fee ask before leaving (213)', () => {
  it('header Back asks; Keep editing keeps the fee; Discard closes', async () => {
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    fireEvent.change(within(page).getByLabelText('Default fee'), { target: { value: '333' } });
    fireEvent.click(within(page).getByRole('button', { name: 'Back' }));
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect((within(page).getByLabelText('Default fee') as HTMLInputElement).value).toBe('333');
    fireEvent.click(within(page).getByRole('button', { name: 'Back' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Marta Diaz' })).toBeNull());
  });

  it('system Back and another member’s row ask too; Save saves and leaves', async () => {
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    fireEvent.change(within(page).getByLabelText('Instrument in this band'), { target: { value: 'Percussion' } });
    act(() => {
      handleBackFromStack();
    });
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Marta Diaz' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Leo M.' }));
    const again = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(again).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Leo M.' })).toBeTruthy());
    expect(updateMemberBandDetails).toHaveBeenCalledWith('m2', { instrument: 'Percussion', default_fee: 250 });
  });
});

describe('member writes refused or failed (211, 219)', () => {
  it('0 rows on the fee: "Not saved: you’re not an admin anymore.", never Saved', async () => {
    updateMemberBandDetails.mockResolvedValue({ error: new RefusedError(NOT_ADMIN) });
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    fireEvent.change(within(page).getByLabelText('Default fee'), { target: { value: '275' } });
    fireEvent.click(within(page).getByRole('button', { name: 'Save' }));
    const alert = await within(page).findByRole('alert');
    expect(alert.textContent).toContain(NOT_ADMIN);
    expect(within(page).queryByText('Saved')).toBeNull();
    // P-41: the saved fee, read-only, and no Save that can never work.
    const fee = within(page).getByLabelText('Default fee') as HTMLInputElement;
    expect(fee.value).toBe('250');
    expect(fee.readOnly).toBe(true);
    expect(within(page).queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('refused from the leave question: the question goes, the reason and the saved fee stay', async () => {
    updateMemberBandDetails.mockResolvedValue({ error: new RefusedError(NOT_ADMIN) });
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    fireEvent.change(within(page).getByLabelText('Default fee'), { target: { value: '275' } });
    act(() => {
      handleBackFromStack();
    });
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect((await within(page).findByRole('alert')).textContent).toContain(NOT_ADMIN);
    expect((within(page).getByLabelText('Default fee') as HTMLInputElement).value).toBe('250');
  });

  it('a failure a retry can fix keeps what was typed', async () => {
    updateMemberBandDetails.mockResolvedValue({ error: offline() });
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    fireEvent.change(within(page).getByLabelText('Default fee'), { target: { value: '275' } });
    fireEvent.click(within(page).getByRole('button', { name: 'Save' }));
    await within(page).findByRole('alert');
    const fee = within(page).getByLabelText('Default fee') as HTMLInputElement;
    expect(fee.value).toBe('275');
    expect(fee.readOnly).toBe(false);
  });

  it('0 rows on Make admin: said in the page, and the button does not flip', async () => {
    updateMemberRole.mockResolvedValue({ error: new NotSavedError(NOT_ADMIN) });
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    await askAdmin(page);
    const alert = await within(page).findByRole('alert');
    expect(alert.textContent).toContain(NOT_ADMIN);
    expect(within(page).getByRole('button', { name: 'Make admin' })).toBeTruthy();
    expect(within(page).queryByRole('button', { name: 'Make member' })).toBeNull();
    // Ask an admin: back to the list, where the admins are.
    fireEvent.click(within(alert).getByRole('button', { name: 'Ask an admin' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Marta Diaz' })).toBeNull());
  });

  it('Make admin failing: in the open page, stays, Try again works', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    updateMemberRole.mockResolvedValueOnce({ error: offline() });
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    await askAdmin(page);
    const alert = await within(page).findByRole('alert');
    expect(alert.textContent).toContain('Marta Diaz is still a member. Not saved.');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(within(page).getByRole('alert')).toBeTruthy();
    vi.useRealTimers();
    fireEvent.click(within(within(page).getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(page).getByRole('button', { name: 'Make member' })).toBeTruthy());
    expect(updateMemberRole).toHaveBeenCalledTimes(2);
    expect(within(page).queryByRole('alert')).toBeNull();
  });

  it('Remove failing: said in the confirm, with Try again', async () => {
    removeMember.mockResolvedValueOnce({ error: offline() });
    render(<BandMembersView onClose={() => {}} />);
    const page = await openMarta();
    fireEvent.click(within(page).getByRole('button', { name: 'Remove from band' }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove from band?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));
    const alert = await within(confirm).findByRole('alert');
    expect(alert.textContent).toContain('Marta Diaz is still in the band.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Remove from band?' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Open Marta Diaz' })).toBeNull();
  });
});

describe('inviting someone already in the band (207)', () => {
  it('says who, with See Marta, never the library text', async () => {
    invite.mockRejectedValue(new AlreadyInBandError());
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(screen.getByPlaceholderText('Name or email address…'), { target: { value: 'marta@example.com' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    vi.useRealTimers();
    fireEvent.click(await screen.findByRole('button', { name: 'Invite marta@example.com' }));
    const sheet = screen.getByRole('dialog', { name: 'One person by email' });
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Marta Diaz is already in this band');
    // Not "Not on BandWith yet" and an Invite button under it as well.
    expect(screen.queryByText(/Not on BandWith yet/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Invite marta/i })).toBeNull();
    expect(alert.textContent).not.toMatch(/Edge Function|non-2xx/);
    // Someone else typed: the message about Marta goes and they can be invited.
    const search = screen.getByPlaceholderText('Name or email address…');
    fireEvent.change(search, { target: { value: 'dana@example.com' } });
    expect(await screen.findByRole('button', { name: 'Invite dana@example.com' })).toBeTruthy();
    expect(screen.queryByText(/already in this band/)).toBeNull();
    fireEvent.change(search, { target: { value: 'marta@example.com' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Invite marta@example.com' }));
    fireEvent.click(await screen.findByRole('button', { name: 'See Marta' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Marta Diaz' })).toBeTruthy());
  });
});

// Audit Dec 22 (M3)
it('the band switched while its members were on their way: they never land under the other, nobody "just joined"', async () => {
  let late: (v: unknown) => void = () => {};
  const other = [{ ...MEMBERS[0], id: 'm8', band_id: 'b2' }, { ...MEMBERS[1], id: 'm9', user_id: 'u9', band_id: 'b2', profile: { id: 'u9', full_name: 'Dana Whitfield', email: 'dana@example.com' } }];
  const { rerender } = render(<BandMembersView onClose={() => {}} />);
  await screen.findAllByText(/Marta/);
  getBandMembers.mockImplementationOnce(() => new Promise((r) => (late = r)));
  now.band = { id: 'b3', name: 'Third band' };
  rerender(<BandMembersView onClose={() => {}} />);
  expect(screen.queryAllByText(/Marta/)).toHaveLength(0);
  getBandMembers.mockResolvedValue({ data: other, error: null });
  now.band = { id: 'b2', name: 'Brooklyn Brass' };
  rerender(<BandMembersView onClose={() => {}} />);
  await screen.findAllByText(/Dana/);
  await act(async () => late({ data: MEMBERS, error: null }));
  expect(screen.queryAllByText(/Marta/)).toHaveLength(0);
  expect(screen.getAllByText(/Dana/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/just joined/i)).toBeNull();
  now.band = band;
});

describe('"Marta joined" opens on her row, lit (owner, Dec 22)', () => {
  it('her row only, with focus on it', async () => {
    render(<BandMembersView onClose={() => {}} />);
    act(() => askSpot({ kind: 'member', id: 'u2' }));
    await waitFor(() => expect(document.querySelectorAll('[data-spotlight]')).toHaveLength(1));
    expect(document.querySelector('[data-spotlight]')?.textContent).toContain('Marta Diaz');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open Marta Diaz' }));
    clearSpot();
  });
  it.each([[null, false], ['top', false], ['rail', true], ['book', true]] as const)('someone else open (layout %s): they stay only where they are beside the list', async (layout, stays) => {
    shell.now = layout;
    try {
      render(<BandMembersView onClose={() => {}} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Open Leo M.' }));
      const open = () => screen.queryAllByText('leo@example.com').length > 0;
      await waitFor(() => expect(open()).toBe(true));
      act(() => askSpot({ kind: 'member', id: 'u2' }));
      await waitFor(() => expect(document.querySelectorAll('[data-spotlight]')).toHaveLength(1), { timeout: 3000 });
      await waitFor(() => expect(open()).toBe(stays), { timeout: 3000 });
    } finally {
      clearSpot();
      shell.now = null;
    }
  });
});

describe('two columns: someone is always there beside the list (owner, Dec 27)', () => {
  beforeEach(() => void (shell.now = 'rail'));
  afterEach(() => void (shell.now = null));
  const row = (name: string) => screen.findByRole('button', { name: `Open ${name}` });
  const beside = () => document.querySelectorAll<HTMLElement>('[data-bw-beside]');

  it('the first one by itself: its row says so, the focus stays in the list and Back leaves the page', async () => {
    render(<BandMembersView onClose={() => {}} />);
    const first = await row('Leo M.');
    await screen.findByRole('region', { name: 'Leo M.' });
    expect(first.getAttribute('aria-current')).toBe('true');
    expect(beside()).toHaveLength(1);
    expect(beside()[0].contains(document.activeElement)).toBe(false);
    expect(within(beside()[0]).queryByRole('button', { name: 'Back' })).toBeNull();
    expect(handleBackFromStack()).toBe(false);
    expect(screen.queryByText('Pick someone to see their gigs and pay.')).toBeNull();
  });

  it('“Marta joined”: her page beside the list, not the reader’s own', async () => {
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByRole('region', { name: 'Leo M.' });
    act(() => askSpot({ kind: 'member', id: 'u2' }));
    expect(await screen.findByRole('region', { name: 'Marta Diaz' })).toBeTruthy();
    const marta = await row('Marta Diaz');
    expect(marta.getAttribute('aria-current')).toBe('true');
    await waitFor(() => expect(document.querySelector('[data-spotlight]')?.textContent).toContain('Marta Diaz'), { timeout: 3000 });
    clearSpot();
    expect(marta.getAttribute('aria-current')).toBe('true');
    await waitFor(() => expect(beside()).toHaveLength(1));
  });

  it('“Marta joined” seen, then Admins and back: my own page again, not hers a second time', async () => {
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByRole('region', { name: 'Leo M.' });
    act(() => askSpot({ kind: 'member', id: 'u2' }));
    await screen.findByRole('region', { name: 'Marta Diaz' });
    clearSpot();
    fireEvent.click(screen.getByRole('tab', { name: /^Admins/ }));
    await screen.findByRole('region', { name: 'Leo M.' });
    fireEvent.click(screen.getByRole('tab', { name: /^Band/ }));
    await row('Marta Diaz');
    expect((await row('Leo M.')).getAttribute('aria-current')).toBe('true');
    expect(screen.queryByRole('region', { name: 'Marta Diaz' })).toBeNull();
    // Told again, it opens again.
    act(() => askSpot({ kind: 'member', id: 'u2' }));
    expect(await screen.findByRole('region', { name: 'Marta Diaz' })).toBeTruthy();
    clearSpot();
  });

  it('Subs that could not be read say so, with Try again: no skeleton for good beside them', async () => {
    subs.off = false;
    rail.on = true;
    subs.list.mockResolvedValue({ data: [], error: { message: 'Failed to fetch' } });
    try {
      const { container } = render(<BandMembersView onClose={() => {}} />);
      fireEvent.click(await screen.findByRole('tab', { name: /^Subs/ }));
      const failed = (await screen.findByText('Could not load the subs.')).closest('[role="alert"]') as HTMLElement;
      // Nothing is waited for beside it: the right column says what to do.
      await waitFor(() => expect(container.querySelector('.bw-hub-detail-slot [data-start-page]')).toBeTruthy());
      subs.list.mockResolvedValue({ data: [{ id: 'd1', name: 'Nora Bell', instrument: 'Bass' }], error: null });
      fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
      expect(await screen.findByTestId('subs-coverage')).toBeTruthy();
    } finally {
      subs.off = true;
      rail.on = false;
    }
  });

  it('another row takes the column; what is typed there asks first, also from the page’s Back', async () => {
    const onClose = vi.fn();
    render(<BandMembersView onClose={onClose} />);
    fireEvent.click(await row('Marta Diaz'));
    const marta = await screen.findByRole('region', { name: 'Marta Diaz' });
    await waitFor(() => expect(beside()).toHaveLength(1));
    fireEvent.change(within(marta).getByLabelText('Default fee'), { target: { value: '333' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(await row('Leo M.'));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    expect(await screen.findByRole('region', { name: 'Leo M.' })).toBeTruthy();
  });
});

/** A foldable closed, a tablet turned, a window made narrow: the page is drawn again in its other layout. */
describe('the layout changes while something is being written', () => {
  const page = () => <BandMembersView onClose={() => {}} />;
  const turn = (view: ReturnType<typeof render>, to: 'rail' | 'top' | 'book' | null) => {
    shell.now = to;
    view.rerender(page());
  };
  beforeEach(() => subs.list.mockReset().mockResolvedValue({ data: [{ id: 'd1', band_id: 'b1', name: 'Nina P.', instrument: 'Bass', phone: '', email: '' }], error: null }));
  afterEach(() => {
    shell.now = null;
    subs.off = true;
  });

  it.each([[['rail', 'top', 'rail']], [['book', null, 'book']], [[null, 'book', null]]] as const)('a member’s instrument and fee (%s): the same fields, nothing saved', async ([from, ...to]) => {
    shell.now = from;
    const view = render(page());
    fireEvent.click(await screen.findByRole('button', { name: 'Open Marta Diaz' }));
    // (On two columns the reader's own page was there first, and goes.)
    await waitFor(() => expect(screen.getAllByLabelText('Default fee')).toHaveLength(1));
    const fee = screen.getByLabelText('Default fee') as HTMLInputElement;
    fireEvent.change(fee, { target: { value: '275' } });
    fireEvent.change(screen.getByLabelText('Instrument in this band'), { target: { value: 'Upright bass' } });
    act(() => fee.focus());
    for (const layout of to) {
      turn(view, layout);
      expect(screen.getByLabelText('Default fee')).toBe(fee);
      expect(fee.value).toBe('275');
      expect(document.activeElement).toBe(fee);
      expect((screen.getByLabelText('Instrument in this band') as HTMLInputElement).value).toBe('Upright bass');
    }
    expect(updateMemberBandDetails).not.toHaveBeenCalled();
  });

  it('a new sub: the same form with what is typed, both ways; the list has the subs in each layout', async () => {
    subs.off = false;
    shell.now = 'rail';
    const view = render(page());
    expect((await screen.findByText('Nina P.')).closest('.bw-hub-list')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add sub' }));
    const sheet = await screen.findByRole('dialog', { name: 'New sub' });
    const name = within(sheet).getByLabelText(/^Name/) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Sam R.' } });
    fireEvent.change(within(sheet).getByLabelText(/^Phone/), { target: { value: '2015550101' } });
    act(() => name.focus());
    for (const layout of [null, 'rail'] as const) {
      turn(view, layout);
      expect(within(screen.getByRole('dialog', { name: 'New sub' })).getByLabelText(/^Name/)).toBe(name);
      expect(name.value).toBe('Sam R.');
      expect(document.activeElement).toBe(name);
      expect((within(sheet).getByLabelText(/^Phone/) as HTMLInputElement).value).toBe('2015550101');
      expect(screen.getByText('Nina P.').closest(layout ? '.bw-hub-list' : '.bw-pane-hub')).toBeTruthy();
    }
  });

  it('Up and Down still go from the members to the subs', async () => {
    subs.off = false;
    shell.now = 'rail';
    render(page());
    await screen.findByText('Nina P.');
    const marta = screen.getByRole('button', { name: 'Open Marta Diaz' });
    const nina = screen.getByRole('button', { name: /Nina P\./ });
    act(() => marta.focus());
    fireEvent.keyDown(marta, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(nina);
    fireEvent.keyDown(nina, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(marta);
  });
});

// Walk 3-T T1: with no signal and nothing read, the tabs said "Band 0, Admins 0" of a band of five.
describe('the tabs of a list that was never read', () => {
  it('have no number at all, and get theirs once it is read', async () => {
    shell.now = 'top';
    try {
      getBandMembers.mockResolvedValueOnce({ data: null, error: offline() });
      render(<BandMembersView onClose={() => {}} />);
      const alert = await screen.findByRole('alert').catch(() => null);
      const names = () => screen.getAllByRole('tab').map((x) => x.textContent);
      await waitFor(() => expect(screen.queryByText(/Couldn’t load your band|No signal/)).toBeTruthy());
      expect(names().join(' ')).not.toMatch(/\d/);
      // The page says it once: the sections under the list wait for it (walk 4-W: "No signal" three times).
      expect(screen.queryByTestId('join-requests')).toBeNull();
      fireEvent.click(within(alert!).getByRole('button', { name: 'Try again' }));
      await screen.findByRole('button', { name: 'Open Marta Diaz' });
      expect(names().join(' ')).toMatch(/Band\D*2/);
      expect(screen.getByTestId('join-requests')).toBeTruthy();
    } finally {
      shell.now = null;
    }
  });
});

describe('the right side says what the list knows', () => {
  const right = () => document.querySelector('[data-start-page]')?.textContent ?? '';
  it('a list that did not load, or an empty one: nobody is offered to pick', async () => {
    shell.now = 'rail';
    rail.on = true;
    getBandMembers.mockResolvedValue({ data: null, error: offline() });
    render(<BandMembersView onClose={() => {}} />);
    await waitFor(() => expect(right()).toContain('Couldn’t load your band'));
    expect(right()).not.toContain('Pick someone');
    cleanup();
    getBandMembers.mockResolvedValue({ data: [], error: null });
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByText('No members yet');
    expect(right()).not.toContain('Pick someone');
    shell.now = null;
    rail.on = false;
  });
});
