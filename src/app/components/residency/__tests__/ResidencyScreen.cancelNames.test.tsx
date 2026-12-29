import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { LoadedResidency, ResidencyNightRow } from '@/lib/services/residency';

// Dec 20 feedback, block 4 E3: a residency's page.
// #99  a night cancelled by mistake can be put back (Undo, then "Put it back").
// #100 the lineup names are the residency's band's, whatever band is selected.
// #101 End early starts with no date, and says how many nights and people.
// #102 fees typed with a decimal comma, and the old → new amounts before confirming.
const svc = {
  loadResidency: vi.fn(),
  updateResidency: vi.fn(),
  endResidency: vi.fn(),
  previewEndResidency: vi.fn(),
  extendResidency: vi.fn(),
  markNightsPaid: vi.fn(),
  cancelNight: vi.fn(),
  restoreNight: vi.fn(),
};
vi.mock('@/lib/services/residency', () => ({
  loadResidency: (...a: unknown[]) => svc.loadResidency(...a),
  updateResidency: (...a: unknown[]) => svc.updateResidency(...a),
  endResidency: (...a: unknown[]) => svc.endResidency(...a),
  previewEndResidency: (...a: unknown[]) => svc.previewEndResidency(...a),
  extendResidency: (...a: unknown[]) => svc.extendResidency(...a),
  markNightsPaid: (...a: unknown[]) => svc.markNightsPaid(...a),
  cancelNight: (...a: unknown[]) => svc.cancelNight(...a),
  restoreNight: (...a: unknown[]) => svc.restoreNight(...a),
}));
vi.mock('@/app/components/ui/DatePicker', () => ({
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

// The subs booked for its nights (194, and the integration review's M2 and M3).
const subs = vi.hoisted(() => ({ requests: vi.fn(), of: vi.fn(), list: vi.fn(), emailed: vi.fn(), results: vi.fn() }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: (...a: unknown[]) => subs.requests(...a),
  listDeputyRequestsOf: (...a: unknown[]) => subs.of(...a),
  listDeputies: (...a: unknown[]) => subs.list(...a),
  emailedRequests: (...a: unknown[]) => subs.emailed(...a),
  oldOffEmails: async () => new Map(),
  latestSubEmails: (...a: unknown[]) => subs.results(...a),
}));

import { ResidencyScreen } from '../ResidencyScreen';
import { TellAfterDeleteHost } from '@/app/components/band/TellAfterDelete';

const night = (id: string, date: string, over: Partial<ResidencyNightRow> = {}): ResidencyNightRow => ({
  id,
  date,
  start_time: '21:00:00',
  end_time: '23:30:00',
  status: 'confirmed',
  title: 'Blue Lantern',
  venue_name: 'Blue Lantern',
  setlist_id: null,
  lineup: [
    { user_id: 'u-ada', status: 'confirmed', role: 'Vocals' },
    { user_id: 'u-nina', status: 'confirmed', role: 'Keys' },
    { user_id: 'u-sam', status: 'confirmed', role: 'Drums' },
  ],
  deputies_for: [],
  fee: 140,
  paid: false,
  ...over,
});

// Night Owls' residency at the Blue Lantern, every Friday: Dec 18 → Jan 8.
const data = (): LoadedResidency =>
  ({
    series: {
      id: 's1', band_id: 'b-owls', title: 'Blue Lantern', venue_name: 'Blue Lantern', venue_address: null, venue_city: 'New York',
      weekdays: [5], start_time: '21:00:00', end_time: '23:30:00', start_date: '2026-12-18', end_date: '2027-01-08',
      currency: 'USD', notes: null, status: 'active', created_by: 'u-ada',
    },
    members: [
      { series_id: 's1', user_id: 'u-ada', role: 'Vocals' },
      { series_id: 's1', user_id: 'u-nina', role: 'Keys' },
      { series_id: 's1', user_id: 'u-sam', role: 'Drums' },
    ],
    fees: { series_id: 's1', night_fee: 140, fees: [{ user_id: 'u-ada', fee: 0 }, { user_id: 'u-nina', fee: 40 }, { user_id: 'u-sam', fee: 40 }] },
    // #100: the residency's own band's names, read with it.
    names: { 'u-ada': 'Ada Admin', 'u-nina': 'Nina', 'u-sam': 'Sam' },
    nights: [
      night('n1', '2026-12-18'),
      night('n2', '2026-12-25'),
      night('n3', '2027-01-01', { status: 'cancelled' }),
      night('n4', '2027-01-08', { lineup: [{ user_id: 'u-ada', status: 'confirmed', role: null }, { user_id: 'u-nina', status: 'declined', role: null }] }),
    ],
    time_zone: 'America/New_York',
    defaults_key: 'd1',
  }) as unknown as LoadedResidency;

// The band selected in the app is another one (Velvet Static): its names are no use here.
const selectedBandNames = { 'u-ada': 'Ada Admin', 'u-marta': 'Marta C.', 'u-jonah': 'Jonah R.' };
const nightRow = (label: RegExp) => screen.getAllByTestId('residency-night').find((li) => label.test(li.textContent || ''))!;
const renderPage = (extra: Record<string, unknown> = {}) =>
  render(<><ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={selectedBandNames} onClose={() => {}} today="2026-12-21" {...extra} /><TellAfterDeleteHost /></>);

describe('ResidencyScreen · cancel and names (E3)', () => {
  beforeEach(() => {
    Object.values(svc).forEach((f) => f.mockReset());
    svc.loadResidency.mockResolvedValue({ data: data(), error: null });
    svc.cancelNight.mockResolvedValue({ error: null });
    svc.restoreNight.mockResolvedValue({ error: null });
    subs.requests.mockReset().mockResolvedValue({ data: [], error: null });
    subs.of.mockReset().mockResolvedValue({ data: [], error: null });
    subs.list.mockReset().mockResolvedValue({ data: [{ id: 'd1', name: 'Ivo M.', email: null, phone: null, user_id: null }], error: null });
    subs.emailed.mockReset().mockResolvedValue(new Set());
    subs.results.mockReset().mockResolvedValue(new Map());
  });
  const booked = (id: string, event_id: string) => ({ id, event_id, deputy_id: 'd1', deputy_name: 'Ivo M.', status: 'available', closed_reason: null, role: 'Bass', token: 't' });

  it('#99 a night put back: the booked sub our email did not reach is listed, not "The lineup is told"', async () => {
    subs.requests.mockResolvedValue({ data: [booked('r3', 'n3')], error: null });
    let on = false;
    svc.restoreNight.mockImplementation(async () => { on = true; return { error: null }; });
    subs.results.mockImplementation(async (_i: string[], [kind]: string[]) => new Map(kind === 'cancelled' || on ? [['r3', { at: kind, emailed: false }]] : []));
    const onNotify = vi.fn();
    renderPage({ onNotify });
    await screen.findByText('Edit all upcoming nights');
    fireEvent.click(within(nightRow(/Jan 1/)).getByRole('button', { name: 'Put it back' }));
    expect(await screen.findByText('We didn’t email Ivo M. Tell them the gig is back on.')).toBeTruthy();
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('#101 End early: a sub booked on the nights called off and not emailed is listed once', async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 2, kept_dates: [], plan_key: 'k1' }, error: null });
    svc.endResidency.mockImplementation(async () => {
      const d = data();
      d.nights = d.nights.map((n) => (n.id === 'n1' ? n : { ...n, status: 'cancelled' }));
      svc.loadResidency.mockResolvedValue({ data: d, error: null });
      return { data: { cancelled: 2 }, error: null };
    });
    subs.of.mockResolvedValue({ data: [booked('r2', 'n2'), booked('r4', 'n4')], error: null });
    const onNotify = vi.fn();
    const onChanged = vi.fn();
    renderPage({ onNotify, onChanged });
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-18' } });
    await waitFor(() => expect((screen.getByRole('button', { name: 'End residency' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'End residency' }));
    expect(await screen.findByText('We didn’t email Ivo M. Tell them 2 nights are off.')).toBeTruthy();
    expect(onChanged).toHaveBeenCalledTimes(1);
    // Jan 1 was off already: nobody is asked about it.
    expect(subs.of).toHaveBeenCalledWith(['n2', 'n4']);
    expect(onNotify).not.toHaveBeenCalled();
  });

  // Third walk P2, the same mistake: only the admin asking is on Jan 8's lineup (Nina said no).
  it('cancel a night: "they are told" only when somebody is', async () => {
    renderPage();
    await screen.findByText('Edit all upcoming nights');
    fireEvent.click(within(nightRow(/Jan 8/)).getByRole('button', { name: 'Cancel this night' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel this night?' });
    expect(ask.textContent).toContain('Friday, January 8 is canceled. Nobody else is told. The other nights stay as they are.');
    fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
    fireEvent.click(within(nightRow(/Dec 25/)).getByRole('button', { name: 'Cancel this night' }));
    expect((await screen.findByRole('dialog', { name: 'Cancel this night?' })).textContent).toContain('and they are told');
  });

  it('#99 a cancelled night: the message has Undo, and the row offers Put it back', async () => {
    const onNotify = vi.fn();
    renderPage({ onNotify });
    await screen.findByText('Edit all upcoming nights');
    fireEvent.click(within(nightRow(/Dec 25/)).getByRole('button', { name: 'Cancel this night' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel this night?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel this night' }));
    await waitFor(() => expect(svc.cancelNight).toHaveBeenCalledWith('n2'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Dec 25 canceled', expect.objectContaining({ label: 'Undo' })));
    const undo = onNotify.mock.calls.find((c) => c[0] === 'Dec 25 canceled')![1] as { onClick: () => Promise<void> };
    await undo.onClick();
    expect(svc.restoreNight).toHaveBeenCalledWith('n2');

    // A night cancelled earlier (Jan 1): Put it back, enabled.
    const put = within(nightRow(/Jan 1/)).getByRole('button', { name: 'Put it back' }) as HTMLButtonElement;
    expect(put.disabled).toBe(false);
    fireEvent.click(put);
    await waitFor(() => expect(svc.restoreNight).toHaveBeenCalledWith('n3'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Jan 1 is back on. The lineup is told.'));
  });

  it('#100 Edit all lists the residency band’s people by name, not the selected band’s', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    const sheet = await screen.findByRole('dialog', { name: 'Edit all upcoming nights' });
    expect(within(sheet).getByRole('button', { name: 'Nina' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Sam' })).toBeTruthy();
    expect(within(sheet).queryByText('Member')).toBeNull();
    expect(within(sheet).queryByText('Marta C.')).toBeNull();
    expect(within(sheet).queryByText('Jonah R.')).toBeNull();
  });

  it('#101 End early starts with no date picked, then says how many nights are cancelled and how many people are told', async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 2, kept_dates: [], plan_key: 'k1' }, error: null });
    svc.endResidency.mockResolvedValue({ data: { cancelled: 2 }, error: null });
    renderPage();
    fireEvent.click(await screen.findByText('End early'));
    const picker = screen.getByLabelText('Last night') as HTMLSelectElement;
    expect(picker.value).toBe('');
    expect(picker.options[0].textContent).toBe('Pick a date');
    expect(svc.previewEndResidency).not.toHaveBeenCalled();
    const end = screen.getByRole('button', { name: 'End residency' }) as HTMLButtonElement;
    expect(end.disabled).toBe(true);

    fireEvent.change(picker, { target: { value: '2026-12-18' } });
    await waitFor(() => expect(svc.previewEndResidency).toHaveBeenLastCalledWith('s1', '2026-12-18'));
    const summary = await screen.findByTestId('residency-end-summary');
    // Dec 25 and Jan 8 go (Jan 1 is cancelled already): Nina and Sam are told, not the admin.
    expect(summary.textContent).toContain('2 nights will be canceled. 2 people will be told.');
    fireEvent.click(screen.getByRole('button', { name: 'End residency' }));
    await waitFor(() => expect(svc.endResidency).toHaveBeenCalledWith('s1', '2026-12-18', 'k1'));
  });

  // First review L8: the count is who the server tells (263): everyone on the
  // cancelled nights but who said no and who left the band.
  it('#101 End early counts a "removed" row and not someone who left the band', async () => {
    const d = data();
    const rows = [
      { user_id: 'u-nina', status: 'removed', role: null },
      { user_id: 'u-sam', status: 'removed', role: null },
      { user_id: 'u-gone', status: 'confirmed', role: null },
    ];
    d.nights = [night('n1', '2026-12-18'), night('n2', '2026-12-25', { lineup: rows })];
    svc.loadResidency.mockResolvedValue({ data: d, error: null });
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: [], plan_key: 'k1' }, error: null });
    renderPage();
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-18' } });
    expect((await screen.findByTestId('residency-end-summary')).textContent).toContain('2 people will be told.');
  });

  it('#102 a fee typed with a decimal comma is the decimal amount, and the confirmation shows old → new', async () => {
    svc.updateResidency.mockResolvedValue({ data: { nights: 2, changed: 2, kept: 0, kept_event_ids: [], plan_key: 'p1' }, error: null });
    renderPage();
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByLabelText('The venue pays per night'), { target: { value: '150,50' } });
    fireEvent.change(screen.getByLabelText('Fee per night for Nina'), { target: { value: '45,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    const confirm = await screen.findByTestId('residency-edit-confirm');
    const sent = svc.updateResidency.mock.calls[0][1] as { night_fee: number; lineup: { user_id: string; fee: number }[] };
    expect(sent.night_fee).toBe(150.5);
    expect(sent.lineup.find((l) => l.user_id === 'u-nina')?.fee).toBe(45.5);
    // Review L3: the app's own arrow icon, never a "→" glyph.
    expect(confirm.textContent).not.toContain('→');
    expect(confirm.querySelectorAll('[data-testid="old-new-arrow"]').length).toBeGreaterThanOrEqual(2);
    expect(confirm.textContent).toContain('$140');
    expect(confirm.textContent).toContain('$150.50');
    expect(confirm.textContent).toContain('$40');
    expect(confirm.textContent).toContain('$45.50');
  });

  it('#102 text that is not an amount is not sent', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByLabelText('The venue pays per night'), { target: { value: '15o' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(svc.updateResidency).not.toHaveBeenCalled();
  });
});
