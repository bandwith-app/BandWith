import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

/**
 * New rehearsal and the gig it prepares (block 5, H1, Dec 20 feedback):
 * 189: a "Subs" group: the subs booked for the gig are ticked, for one
 *      rehearsal or every date of a repeating one; "Create and invite".
 * 190: started from a gig, the rehearsal is already filled in (gig, songs,
 *      lineup, subs).
 * 231: "Start from a saved setlist": its songs enter the rehearsal.
 * Made-up band (New York).
 */
const roster = [
  { user_id: 'u1', role: 'admin', is_active: true, profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', is_active: true, profile: { full_name: 'Marta C.' } },
  { user_id: 'u3', role: 'member', is_active: true, profile: { full_name: 'Jonah R.' } },
];
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: roster }, bands: [], isAdmin: true }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
const [S1, S2, S3] = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const SONGS = [
  { id: S1, band_id: 'band-1', title: 'Superstition', artist: 'Stevie Wonder', duration_seconds: 245 },
  { id: S2, band_id: 'band-1', title: 'Ferry Lights', artist: 'Velvet Static', duration_seconds: 200 },
  { id: S3, band_id: 'band-1', title: 'Valerie', artist: 'Amy Winehouse', duration_seconds: 219 },
];
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: SONGS, error: null })),
  getSetlists: vi.fn(async () => ({
    data: [{ id: 'sl-1', band_id: 'band-1', name: 'Friday set', updated_at: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z' }],
    error: null,
  })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  getSetlistSongIds: vi.fn(async () => ({ data: new Map([['sl-1', [S1, S2, S3]]]), error: null })),
}));
const subs = vi.hoisted(() => ({
  gigs: vi.fn(async () => ({ data: [{ id: 'gig-1', title: 'Rooftop Session', date: '2027-01-23' }], error: null })),
  booked: vi.fn(async () => ({ data: [{ deputy_id: 'd-nina', name: 'Nina Alvarez', role: 'Keys', account: true }], error: null })),
}));
vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()),
  listUpcomingGigs: subs.gigs,
  listGigSubsForRehearsal: subs.booked,
}));
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value }: { id?: string; value?: string }) => <input id={id} data-testid={id} value={value || ''} readOnly />,
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Location / studio" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: vi.fn(),
  deleteEventDraft: vi.fn(),
}));

import { getSetlistSongIds, getSongs } from '@/lib/services/songs';
import { rehearsalRows } from '@/lib/rehearsalLibrary';
import { RehearsalCreationWizard } from '../RehearsalCreationWizard';

vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.documentElement.removeAttribute('data-bw-wide');
});

const sent = (onCreate: ReturnType<typeof vi.fn>) => (onCreate.mock.calls[0] as any[])[0];

/** The phone's page: the row with the gig it prepares and its subs. */
const openGigRow = async () => fireEvent.click(await screen.findByRole('button', { name: /^For a gig/ }));

describe('189: the gig’s subs come to its rehearsal', () => {
  it('phone: pick the gig, its booked sub is ticked, Create and invite sends them', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} />);
    await openGigRow();
    fireEvent.change(await screen.findByLabelText('For a gig (optional)'), { target: { value: 'gig-1' } });
    const group = await screen.findByRole('group', { name: 'Subs' });
    const nina = await within(group).findByRole('button', { name: /Nina Alvarez/ });
    expect(nina.getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByText('Keys · booked for the gig')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal: Create and invite' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sent(onCreate)).toMatchObject({ forEventId: 'gig-1', subIds: ['d-nina'] });
  });

  it('a sub unticked is not invited, and the button says Create rehearsal again', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} />);
    await openGigRow();
    fireEvent.change(await screen.findByLabelText('For a gig (optional)'), { target: { value: 'gig-1' } });
    fireEvent.click(await within(await screen.findByRole('group', { name: 'Subs' })).findByRole('button', { name: /Nina Alvarez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sent(onCreate)).toMatchObject({ forEventId: 'gig-1', subIds: [] });
  });

  it('wide one-page form: the Subs group sits in “For a gig”, as on a phone', async () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} />);
    fireEvent.click(await screen.findByRole('button', { name: /^For a gig/ }));
    fireEvent.change(await screen.findByLabelText('For a gig (optional)'), { target: { value: 'gig-1' } });
    expect(await within(await screen.findByRole('group', { name: 'Subs' })).findByRole('button', { name: /Nina Alvarez/ })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('Location / studio'), { target: { value: 'Blackbox Studios, Queens' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal: Create and invite' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sent(onCreate)).toMatchObject({ forEventId: 'gig-1', subIds: ['d-nina'] });
  });
});

describe('190: a rehearsal started from the gig is already filled in', () => {
  it('the gig, its songs, its lineup and its sub', async () => {
    const onCreate = vi.fn(async () => true);
    render(
      <RehearsalCreationWizard
        onClose={vi.fn()}
        onCreate={onCreate}
        forGig={{ id: 'gig-1', title: 'Rooftop Session', date: '2027-01-23', memberIds: ['u1', 'u2'], songIds: [S3, S1] }}
      />,
    );
    // Started from a gig: its row is open.
    expect((await screen.findByRole('button', { name: /^For a gig/ })).getAttribute('aria-expanded')).toBe('true');
    expect(((await screen.findByLabelText('For a gig (optional)')) as HTMLSelectElement).value).toBe('gig-1');
    expect(await within(await screen.findByRole('group', { name: 'Subs' })).findByRole('button', { name: /Nina Alvarez/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal: Create and invite' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const data = sent(onCreate);
    expect(data.forEventId).toBe('gig-1');
    expect(data.audienceIds).toEqual(['u1', 'u2']);
    expect(data.setlist.map((s: { id: string }) => s.id)).toEqual([S3, S1]);
  });

  it('…and leaving with nothing touched asks nothing; a sub unticked by hand does', async () => {
    const forGig = { id: 'gig-1', title: 'Rooftop Session', date: '2027-01-23', memberIds: ['u1', 'u2'], songIds: [S3, S1] };
    const ready = async () => within(await screen.findByRole('group', { name: 'Subs' })).findByRole('button', { name: /Nina Alvarez/, pressed: true });
    const onClose = vi.fn();
    const { unmount } = render(<RehearsalCreationWizard onClose={onClose} onCreate={vi.fn(async () => true)} forGig={forGig} currentUserId="u1" />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText('Save this rehearsal as a draft?')).toBeNull();
    unmount();
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} forGig={forGig} currentUserId="u1" />);
    fireEvent.click(await ready());
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Save this rehearsal as a draft?')).toBeTruthy();
  });
});

// 330: a setlist can play a song in its own key; its rehearsal was made in the song's old one.
describe('the key a song has in the setlist it comes from', () => {
  const keyed = SONGS.map((s) => ({ ...s, key: 'C' }));
  beforeEach(() => {
    vi.mocked(getSongs).mockResolvedValueOnce({ data: keyed, error: null } as never);
  });
  const made = async (onCreate: ReturnType<typeof vi.fn>, button: string) => {
    fireEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    return rehearsalRows(sent(onCreate));
  };
  const row = (song_id: string, position: number, key?: string) => ({ song_id, position, set_number: 1, ...(key ? { key } : {}) });

  it('from a gig: the rehearsal is in the gig’s key, and its list says so', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} forGig={{ id: 'gig-1', title: 'Rooftop Session', date: '2027-01-23', memberIds: ['u1'], songIds: [S3, S1], songKeys: { [S3]: 'D' } }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^What to practice/ }));
    expect((await screen.findByText('Valerie')).closest('li')!.querySelector('[data-moved="2"]')!.textContent).toContain('D');
    expect(screen.getByText('Superstition').closest('li')!.querySelector('[data-moved]')).toBeNull();
    expect(await made(onCreate, 'Create rehearsal: Create and invite')).toEqual([row(S3, 0, 'D'), row(S1, 1)]);
  });

  it('from a setlist’s own options, and from a saved setlist picked here', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} startSongIds={[S1]} startSongKeys={{ [S1]: 'Bb' }} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^What to practice/ }).textContent).toContain('1 song'));
    expect(await made(onCreate, 'Create rehearsal')).toEqual([row(S1, 0, 'Bb')]);
    cleanup();
    vi.mocked(getSongs).mockResolvedValueOnce({ data: keyed, error: null } as never);
    vi.mocked(getSetlistSongIds).mockResolvedValueOnce({ data: new Map([['sl-1', [S1, S2]]]), keys: new Map([['sl-1', { [S2]: 'D' }]]), error: null });
    const picked = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={picked} />);
    fireEvent.click(await screen.findByRole('button', { name: /^What to practice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start from a saved setlist' }));
    fireEvent.click(await screen.findByRole('button', { name: /Friday set/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^What to practice/ }).textContent).toContain('2 songs'));
    expect(await made(picked, 'Create rehearsal')).toEqual([row(S1, 0), row(S2, 1, 'D')]);
  });
});

describe('231: start from a saved setlist', () => {
  it('from the setlist’s own options (2.0): its songs are there already, in their order', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} startSongIds={[S3, S1]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^What to practice/ }).textContent).toContain('2 songs'));
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sent(onCreate).setlist.map((x: { id: string }) => x.id)).toEqual([S3, S1]);
  });
  it('…and leaving with nothing typed goes straight back, no draft to save', async () => {
    const onClose = vi.fn();
    render(<RehearsalCreationWizard onClose={onClose} onCreate={vi.fn(async () => true)} startSongIds={[S3, S1]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^What to practice/ }).textContent).toContain('2 songs'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText('Save this rehearsal as a draft?')).toBeNull();
  });

  it('phone: the saved setlist’s songs enter the rehearsal', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} />);
    fireEvent.click(await screen.findByRole('button', { name: /^What to practice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start from a saved setlist' }));
    fireEvent.click(await screen.findByRole('button', { name: /Friday set/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^What to practice/ }).textContent).toContain('3 songs'));
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sent(onCreate).setlist.map((s: { title: string }) => s.title)).toEqual(['Superstition', 'Ferry Lights', 'Valerie']);
  });

  it('wide one-page form has it too', async () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} />);
    fireEvent.click(await screen.findByRole('button', { name: /^What to practice/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start from a saved setlist' }));
    fireEvent.click(await screen.findByRole('button', { name: /Friday set/ }));
    fireEvent.change(await screen.findByLabelText('Location / studio'), { target: { value: 'Blackbox Studios, Queens' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sent(onCreate).setlist.map((s: { title: string }) => s.title)).toEqual(['Superstition', 'Ferry Lights', 'Valerie']);
  });
});
