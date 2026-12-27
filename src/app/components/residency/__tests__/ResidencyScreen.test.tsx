import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { LoadedResidency, ResidencyNightRow } from '@/lib/services/residency';

const svc = {
  loadResidency: vi.fn(),
  updateResidency: vi.fn(),
  endResidency: vi.fn(),
  previewEndResidency: vi.fn(),
  extendResidency: vi.fn(),
  markNightsPaid: vi.fn(),
  cancelNight: vi.fn(),
};
vi.mock('@/lib/services/residency', () => ({
  loadResidency: (...a: unknown[]) => svc.loadResidency(...a),
  updateResidency: (...a: unknown[]) => svc.updateResidency(...a),
  endResidency: (...a: unknown[]) => svc.endResidency(...a),
  previewEndResidency: (...a: unknown[]) => svc.previewEndResidency(...a),
  extendResidency: (...a: unknown[]) => svc.extendResidency(...a),
  markNightsPaid: (...a: unknown[]) => svc.markNightsPaid(...a),
  cancelNight: (...a: unknown[]) => svc.cancelNight(...a),
}));
const carry = vi.hoisted(() => vi.fn(async (_series: string, _nights: string[], _today: string) => true));
vi.mock('@/lib/services/nightsNeeds', () => ({ carryNightsNeeds: carry }));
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

import { ResidencyScreen } from '../ResidencyScreen';

const night = (id: string, date: string, over: Partial<ResidencyNightRow> = {}): ResidencyNightRow => ({
  id,
  date,
  start_time: '21:00:00',
  end_time: '23:30:00',
  status: 'confirmed',
  title: 'Blue Note',
  venue_name: 'Blue Note',
  setlist_id: null,
  lineup: [
    { user_id: 'u-ada', status: 'confirmed', role: 'Vocals' },
    { user_id: 'u-leo', status: 'confirmed', role: 'Drums' },
  ],
  deputies_for: [],
  fee: 800,
  paid: false,
  ...over,
});

// Every Fri & Sat at the Blue Note: Dec 19 (Sat) → Jan 2.
const adminData = (): LoadedResidency => ({
  series: {
    id: 's1',
    band_id: 'b1',
    title: 'Blue Note',
    venue_name: 'Blue Note',
    venue_address: null,
    venue_city: 'New York',
    weekdays: [5, 6],
    start_time: '21:00:00',
    end_time: '23:30:00',
    start_date: '2026-12-19',
    end_date: '2027-01-02',
    currency: 'USD',
    notes: null,
    status: 'active',
    ended_at: null,
    created_by: 'u-ada',
    created_at: '2026-12-15T12:00:00Z',
    updated_at: '2026-12-15T12:00:00Z',
  } as LoadedResidency['series'],
  members: [
    { series_id: 's1', user_id: 'u-ada', role: 'Vocals' },
    { series_id: 's1', user_id: 'u-leo', role: 'Drums' },
  ] as LoadedResidency['members'],
  fees: { series_id: 's1', night_fee: 800, fees: [{ user_id: 'u-ada', fee: 0 }, { user_id: 'u-leo', fee: 200 }] },
  nights: [
    night('n1', '2026-12-19', { setlist_id: 'sl1' }),
    night('n2', '2026-12-25', { lineup: [{ user_id: 'u-ada', status: 'confirmed', role: null }, { user_id: 'u-leo', status: 'declined', role: null }] }),
    night('n3', '2026-12-26', { lineup: [{ user_id: 'u-ada', status: 'confirmed', role: null }, { user_id: 'u-leo', status: 'declined', role: null }], deputies_for: ['u-leo'] }),
    night('n4', '2027-01-01', { status: 'cancelled' }),
    night('n5', '2027-01-02'),
  ],
  time_zone: 'America/New_York',
  defaults_key: 'd1',
});

const names = { 'u-ada': 'Ada Admin', 'u-leo': 'Leo Drums' };
const nightRow = (label: RegExp) => screen.getAllByTestId('residency-night').find((li) => label.test(li.textContent || ''))!;

describe('ResidencyScreen', () => {
  beforeEach(() => {
    Object.values(svc).forEach((f) => f.mockReset());
    svc.loadResidency.mockResolvedValue({ data: adminData(), error: null });
  });

  it('admins see every night by month with its status, and the money per month', async () => {
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    await screen.findByText('Edit all upcoming nights');
    expect(screen.getAllByTestId('residency-night')).toHaveLength(5);
    const first = nightRow(/Dec 19/);
    expect(within(first).getByText('Lineup complete')).toBeTruthy();
    expect(within(first).getByText('Setlist ready')).toBeTruthy();
    expect(within(nightRow(/Dec 25/)).getByText('Missing 1 musician')).toBeTruthy();
    // Out with a deputy who said yes: complete.
    expect(within(nightRow(/Dec 26/)).getByText('Lineup complete')).toBeTruthy();
    expect(within(nightRow(/Jan 1/)).getByText('Canceled')).toBeTruthy();
    // Cancelled nights don't count.
    expect(screen.getByTestId('month-total-2026-12').textContent).toBe('$2,400 · 0 of 3 paid');
    expect(screen.getByTestId('month-total-2027-01').textContent).toBe('$800 · 0 of 1 paid');
  });

  it('members see their own answer and fee, and nothing about the venue’s money or editing', async () => {
    const d = adminData();
    d.fees = { series_id: 's1', night_fee: null, fees: [{ user_id: 'u-leo', fee: 200 }] };
    d.nights = d.nights.map((n) => ({ ...n, fee: 200, paid: null }));
    svc.loadResidency.mockResolvedValue({ data: d, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin={false} currentUserId="u-leo" names={names} onClose={() => {}} today="2026-12-15" />);
    await screen.findByText('Blue Note', { selector: 'h1' });
    expect(svc.loadResidency).toHaveBeenCalledWith('s1', { admin: false, userId: 'u-leo' });
    expect(within(nightRow(/Dec 25/)).getByText("Can't make it")).toBeTruthy();
    expect(within(nightRow(/Dec 19/)).getByText("I'm in")).toBeTruthy();
    expect(within(nightRow(/Dec 19/)).getByText('Your fee $200')).toBeTruthy();
    expect(screen.queryByText('Edit all upcoming nights')).toBeNull();
    expect(screen.queryByText('Mark paid')).toBeNull();
    expect(screen.queryByTestId('month-total-2026-12')).toBeNull();
  });

  it('editing all upcoming nights says how many change and how many keep their own values, then applies once', async () => {
    svc.updateResidency
      .mockResolvedValueOnce({ data: { nights: 4, changed: 3, kept: 1, kept_event_ids: ['n5'] }, error: null })
      .mockResolvedValueOnce({ data: { nights: 4, changed: 3, kept: 1, kept_event_ids: ['n5'] }, error: null });
    const onNotify = vi.fn();
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} onNotify={onNotify} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByTestId('residency-edit-start'), { target: { value: '22:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    expect(await screen.findByText('3 upcoming nights change.')).toBeTruthy();
    expect(screen.getByText('1 night you edited on its own keeps its own values.')).toBeTruthy();
    expect(svc.updateResidency).toHaveBeenLastCalledWith('s1', { start_time: '22:00', end_time: '23:30', defaults_key: 'd1' }, false, '2026-12-15');
    fireEvent.click(screen.getByRole('button', { name: 'Save: Change 3 nights' }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('3 upcoming nights updated.'));
    expect(svc.updateResidency).toHaveBeenLastCalledWith('s1', expect.objectContaining({ start_time: '22:00', end_time: '23:30', defaults_key: 'd1' }), true, '2026-12-15');
  });

  // Codex re-review round 3 (#701): every upcoming night is kept (paid), but the
  // new lineup must still be saved for the nights added later.
  it('a new lineup with every night kept is still saved, for the nights added later', async () => {
    svc.updateResidency
      .mockResolvedValueOnce({ data: { nights: 2, changed: 0, kept: 2, kept_event_ids: ['n2', 'n3'] }, error: null })
      .mockResolvedValueOnce({ data: { nights: 2, changed: 0, kept: 2, kept_event_ids: ['n2', 'n3'] }, error: null });
    const onNotify = vi.fn();
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} onNotify={onNotify} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByLabelText('Fee per night for Leo Drums'), { target: { value: '225' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    expect(await screen.findByText('No upcoming night changes. The new values apply to nights added later.')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save for nights added later' }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Saved for nights added later.'));
    expect(svc.updateResidency).toHaveBeenLastCalledWith('s1', expect.objectContaining({ lineup: expect.any(Array) }), true, '2026-12-15');
  });

  it('a fee change for one musician sends the whole lineup with the new fee', async () => {
    svc.updateResidency.mockResolvedValue({ data: { nights: 4, changed: 4, kept: 0, kept_event_ids: [] }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByLabelText('Fee per night for Leo Drums'), { target: { value: '225' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    await screen.findByText('4 upcoming nights change.');
    const changes = svc.updateResidency.mock.calls[0][1];
    expect(changes.start_time).toBeUndefined();
    expect(changes.lineup).toEqual(
      expect.arrayContaining([
        { user_id: 'u-leo', role: 'Drums', fee: 225 },
        { user_id: 'u-ada', role: 'Vocals', fee: 0 },
      ]),
    );
  });

  it('ending early cancels the nights after the last one played, after a confirmation that counts them', async () => {
    svc.endResidency.mockResolvedValue({ data: { cancelled: 2 }, error: null });
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 2, kept_dates: [], plan_key: 'k-n3-n5' }, error: null });
    const onNotify = vi.fn();
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} onNotify={onNotify} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    await waitFor(() => expect(svc.previewEndResidency).toHaveBeenLastCalledWith('s1', '2026-12-25'));
    fireEvent.click(await screen.findByRole('button', { name: 'End residency' }));
    // Round 3, 4: the plan confirmed goes with it, so only that is done.
    await waitFor(() => expect(svc.endResidency).toHaveBeenCalledWith('s1', '2026-12-25', 'k-n3-n5'));
    expect(onNotify).toHaveBeenCalledWith('2 nights canceled. The band was told.');
  });

  it('ending early never offers a cutoff that would cancel a night already played (Codex delta 12-17 H2)', async () => {
    // Today Dec 27: Dec 19, 25 and 26 are played; Jan 2 is the only night ahead.
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: [], plan_key: 'k-n5' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-27" />);
    fireEvent.click(await screen.findByText('End early'));
    const picker = screen.getByLabelText('Last night') as HTMLSelectElement;
    const offered = [...picker.options].map((o) => o.value).filter(Boolean);
    expect(offered).toEqual(['2026-12-26', '2027-01-02']);
    // Dec 20 feedback #101: no night picked for the admin.
    expect(picker.value).toBe('');
    fireEvent.change(picker, { target: { value: '2026-12-26' } });
    expect(await screen.findByRole('button', { name: 'End residency' })).toBeTruthy();
  });

  // Codex re-review 12-17 (#701 rev 2): a night already paid after the last
  // one stays on. The sheet counts what the server will do and names it.
  it("ending early shows the server's count and names a paid night that stays on", async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: ['2027-01-02'], plan_key: 'k-n3' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    const summary = await screen.findByTestId('residency-end-summary');
    expect(summary.textContent).toContain('1 night will be canceled.');
    // Round 3: which nights stay on, not why (a payment, a played night, a flag).
    expect(summary.textContent).toContain('These nights stay on: Sat, Jan 2.');
    expect(summary.textContent).not.toMatch(/paid/);
    expect(screen.getByRole('button', { name: 'End residency' })).toBeTruthy();
  });

  // Round 5: two nights on one date: the one kept is named with its time.
  it('ending early names a kept night with its time when another night shares its date', async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: ['2027-01-02 18:00'], plan_key: 'k' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    const summary = await screen.findByTestId('residency-end-summary');
    expect(summary.textContent).toContain('These nights stay on: Sat, Jan 2 6 PM.');
  });

  // Round 9: same date, start, venue and title: the end time tells them apart.
  it('ending early names a kept night with its hours when only the end time tells it apart', async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: ['2027-01-02 21:00–22:00 · Blue Note · Late Set'], plan_key: 'k' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    const summary = await screen.findByTestId('residency-end-summary');
    expect(summary.textContent).toContain('These nights stay on: Sat, Jan 2 9 PM – 10 PM · Blue Note · Late Set.');
  });

  // Round 10: no start time: the end time still tells them apart.
  it('ending early names a kept night with no start by its end time', async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: ['2027-01-02 –22:00 · Blue Note · Late Set'], plan_key: 'k' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    const summary = await screen.findByTestId('residency-end-summary');
    expect(summary.textContent).toContain('These nights stay on: Sat, Jan 2 until 10 PM · Blue Note · Late Set.');
  });

  // Round 6: same date and same time: the venue tells them apart.
  it('ending early names a kept night with its venue when another night shares its date and time', async () => {
    svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: ['2027-01-02 21:00 · Village Vanguard'], plan_key: 'k' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    const summary = await screen.findByTestId('residency-end-summary');
    expect(summary.textContent).toContain('These nights stay on: Sat, Jan 2 9 PM · Village Vanguard.');
  });

  // Round 3: the plan changed between the preview and the tap (a payment made
  // or undone): nothing is cancelled, the sheet says so and counts again.
  it('ending early asks again when the nights changed meanwhile', async () => {
    svc.previewEndResidency
      .mockResolvedValueOnce({ data: { cancelled: 1, kept_dates: ['2027-01-02'], plan_key: 'k-n3' }, error: null })
      .mockResolvedValue({ data: { cancelled: 2, kept_dates: [], plan_key: 'k-n3-n5' }, error: null });
    svc.endResidency.mockResolvedValue({ data: null, error: { message: 'residency_plan_changed' } });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(await screen.findByText('End early'));
    fireEvent.change(screen.getByLabelText('Last night'), { target: { value: '2026-12-25' } });
    await screen.findByText(/1 night will be canceled/);
    fireEvent.click(await screen.findByRole('button', { name: 'End residency' }));
    expect(await screen.findByText('Something changed meanwhile. Check the nights again.')).toBeTruthy();
    expect(await screen.findByText(/2 nights will be canceled/)).toBeTruthy();
  });

  // Round 4: the band's today, not the phone's: an admin abroad (already
  // Dec 26 there) still sees the band's Dec 25 as the last night played.
  it("ending early counts from the band's today, not the phone's", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Dec 25, 1 PM UTC: Dec 25 in New York and for the phone, Dec 26 in Auckland.
    vi.setSystemTime(new Date('2026-12-25T13:00:00Z'));
    try {
      svc.loadResidency.mockResolvedValue({ data: { ...adminData(), time_zone: 'Pacific/Auckland' }, error: null });
      svc.previewEndResidency.mockResolvedValue({ data: { cancelled: 1, kept_dates: [], plan_key: 'k-n5' }, error: null });
      render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} />);
      fireEvent.click(await screen.findByText('End early'));
      const picker = screen.getByLabelText('Last night') as HTMLSelectElement;
      expect([...picker.options].map((o) => o.value).filter(Boolean)).toEqual(['2026-12-26', '2027-01-02']);
    } finally {
      vi.useRealTimers();
    }
  });

  // Round 4: edit all sends the plan its count showed; a changed plan is
  // refused, the sheet says so and counts again.
  it('editing all upcoming nights confirms the plan it showed, and reloads when it changed', async () => {
    svc.updateResidency
      .mockResolvedValueOnce({ data: { nights: 2, changed: 0, kept: 2, kept_event_ids: ['n2', 'n3'], plan_key: 'p1' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'residency_plan_changed' } })
      .mockResolvedValueOnce({ data: { nights: 2, changed: 1, kept: 1, kept_event_ids: ['n3'], plan_key: 'p2' }, error: null });
    const onNotify = vi.fn();
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} onNotify={onNotify} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByLabelText('Fee per night for Leo Drums'), { target: { value: '225' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    const loads = svc.loadResidency.mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Save for nights added later' }));
    // Round 5: the form is stale (another admin saved meanwhile): it closes,
    // says so, and the page reloads, so nothing is saved over their change.
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Something changed meanwhile. Check the nights again.'));
    expect(svc.updateResidency.mock.calls[1][1]).toMatchObject({ plan_key: 'p1' });
    // Round 6: the defaults the sheet was opened with go with the count and the save.
    expect(svc.updateResidency.mock.calls[0][1]).toMatchObject({ defaults_key: 'd1' });
    expect(svc.updateResidency.mock.calls[1][1]).toMatchObject({ defaults_key: 'd1' });
    expect(svc.updateResidency.mock.calls[1][2]).toBe(true);
    expect(svc.updateResidency).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(svc.loadResidency.mock.calls.length).toBeGreaterThan(loads));
  });

  // Round 9: what is saved is what was counted: an edit typed while the count
  // was on its way is not sent with the confirmation.
  it('editing all confirms the changes it counted, not later edits', async () => {
    let answer: (v: unknown) => void = () => {};
    svc.updateResidency
      .mockReturnValueOnce(new Promise((res) => { answer = res; }))
      .mockResolvedValueOnce({ data: { nights: 2, changed: 2, kept: 0, kept_event_ids: [], plan_key: 'p1' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    const fee = screen.getByLabelText('Fee per night for Leo Drums');
    fireEvent.change(fee, { target: { value: '225' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    fireEvent.change(fee, { target: { value: '2' } });
    answer({ data: { nights: 2, changed: 2, kept: 0, kept_event_ids: [], plan_key: 'p1' }, error: null });
    fireEvent.click(await screen.findByRole('button', { name: 'Save: Change 2 nights' }));
    await waitFor(() => expect(svc.updateResidency).toHaveBeenCalledTimes(2));
    const sent = svc.updateResidency.mock.calls[1][1] as { lineup: { user_id: string; fee: number }[]; plan_key: string };
    expect(sent.plan_key).toBe('p1');
    expect(sent.lineup.find((l) => l.user_id === 'u-leo')?.fee).toBe(225);
  });

  // Round 9: a just-promoted admin still showing a member's view (no
  // defaults' key) can't open the editor: its fees would be blank.
  it('edit all waits for the admin view with its defaults key', async () => {
    svc.loadResidency.mockResolvedValue({ data: { ...adminData(), defaults_key: null }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    await screen.findByText('End early');
    expect(screen.queryByText('Edit all upcoming nights')).toBeNull();
  });

  // Round 9: a member's load that arrives after the admin's (the role changed
  // meanwhile) is dropped, never shown over it.
  it("a load started before the role changed is dropped when it arrives late", async () => {
    let memberAnswer: (v: unknown) => void = () => {};
    svc.loadResidency.mockImplementation((_id: string, opts: { admin: boolean }) =>
      opts.admin ? Promise.resolve({ data: adminData(), error: null }) : new Promise((res) => { memberAnswer = res; }),
    );
    const { rerender } = render(<ResidencyScreen seriesId="s1" isAdmin={false} currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    rerender(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    await screen.findByText('Edit all upcoming nights');
    memberAnswer({ data: { ...adminData(), defaults_key: null }, error: null });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Edit all upcoming nights')).toBeTruthy();
  });

  // Round 8: the page reloads under an open editor (a newer key arrives with
  // newer fees): the form still sends the key it was opened with.
  it('editing all sends the defaults key the sheet was opened with, not a newer one', async () => {
    svc.updateResidency.mockResolvedValue({ data: { nights: 2, changed: 1, kept: 0, kept_event_ids: [], plan_key: 'p1' }, error: null });
    const { rerender } = render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    svc.loadResidency.mockResolvedValue({ data: { ...adminData(), defaults_key: 'd2' }, error: null });
    const loads = svc.loadResidency.mock.calls.length;
    rerender(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada2" names={names} onClose={() => {}} today="2026-12-15" />);
    await waitFor(() => expect(svc.loadResidency.mock.calls.length).toBeGreaterThan(loads));
    fireEvent.change(screen.getByLabelText('Fee per night for Leo Drums'), { target: { value: '225' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    await waitFor(() => expect(svc.updateResidency).toHaveBeenCalled());
    expect(svc.updateResidency.mock.calls[0][1]).toMatchObject({ defaults_key: 'd1' });
  });

  it.each([
    [true, '2 nights added. The lineup gets one invite.'],
    [false, /^The nights are added, but what they don’t need wasn’t saved/],
  ])('307: the added nights go without what the last one did (saved: %s)', async (saved, says) => {
    carry.mockResolvedValueOnce(saved);
    const onNotify = vi.fn();
    svc.extendResidency.mockResolvedValue({ data: { event_ids: ['a', 'b'], nights: 2, last: '2027-01-09' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" onNotify={onNotify} />);
    fireEvent.click(within(await screen.findByTestId('residency-ends-soon')).getByRole('button', { name: 'Extend' }));
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Extend: Add 2 nights' }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith(typeof says === 'string' ? says : expect.stringMatching(says)));
    expect(carry).toHaveBeenLastCalledWith('s1', ['a', 'b'], expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it('two weeks before the last night admins are asked to extend, with the same pattern', async () => {
    svc.extendResidency.mockResolvedValue({ data: { event_ids: ['a', 'b'], nights: 2, last: '2027-01-09' }, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    const card = await screen.findByTestId('residency-ends-soon');
    expect(card.textContent).toContain('This residency ends in 12 days: extend?');
    fireEvent.click(within(card).getByRole('button', { name: 'Extend' }));
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '2' } });
    expect(screen.getByTestId('residency-extend-summary').textContent).toBe('2 nights · every Fri & Sat · Jan 8 – Jan 9 · Blue Note');
    fireEvent.click(screen.getByRole('button', { name: 'Extend: Add 2 nights' }));
    // Round 7: with the first night it showed (Jan 8), so the server adds those or nothing.
    await waitFor(() => expect(svc.extendResidency).toHaveBeenCalledWith('s1', { count: 2 }, expect.any(String), '2027-01-08'));
  });

  // Round 7: the band's day moved on after the preview: nothing is added, the
  // sheet says so and the page reloads to count again.
  it('extending asks again when the first night changed meanwhile', async () => {
    svc.extendResidency.mockResolvedValue({ data: null, error: { message: 'residency_plan_changed' } });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(within(await screen.findByTestId('residency-ends-soon')).getByRole('button', { name: 'Extend' }));
    const loads = svc.loadResidency.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Extend: Add 2 nights' }));
    expect(await screen.findByText('Something changed meanwhile. Check the nights again.')).toBeTruthy();
    await waitFor(() => expect(svc.loadResidency.mock.calls.length).toBeGreaterThan(loads));
  });

  // 260 (audit 12-17, 01 #4): "extend by 2" sent twice must not add 4.
  it('extending sends one request id: the same on a retry, a new one for another number of nights', async () => {
    svc.extendResidency.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(within(await screen.findByTestId('residency-ends-soon')).getByRole('button', { name: 'Extend' }));
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Extend: Add 2 nights' }));
    await waitFor(() => expect(svc.extendResidency).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Extend: Add 2 nights' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Extend: Add 2 nights' }));
    await waitFor(() => expect(svc.extendResidency).toHaveBeenCalledTimes(2));
    const ids = svc.extendResidency.mock.calls.map((c) => c[2]);
    expect(typeof ids[0] === 'string' && ids[0].length > 0).toBe(true);
    expect(ids[1]).toBe(ids[0]);
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Extend: Add 4 nights' }));
    await waitFor(() => expect(svc.extendResidency).toHaveBeenCalledTimes(3));
    expect(svc.extendResidency.mock.calls[2][2]).not.toBe(ids[0]);
  });

  // Audit 12-17 #10: the server (250 bw_extend_gig_series) adds nights after
  // the series' last night, cancelled ones included; the preview must too.
  it('extending after a cancelled last night previews the nights the server adds, not the cancelled date', async () => {
    const data = adminData();
    data.nights = data.nights.map((n) => (n.id === 'n5' ? { ...n, status: 'cancelled' } : n));
    svc.loadResidency.mockResolvedValue({ data, error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    const card = await screen.findByTestId('residency-ends-soon');
    fireEvent.click(within(card).getByRole('button', { name: 'Extend' }));
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '1' } });
    // Not Jan 1 or Jan 2 (both are already nights, cancelled): Jan 8.
    expect(screen.getByTestId('residency-extend-summary').textContent).toBe('1 night · every Fri & Sat · Jan 8 · Blue Note');
  });

  it('a whole month can be marked paid at once, only its played nights not paid yet', async () => {
    svc.markNightsPaid.mockResolvedValue({ error: null });
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-27" />);
    fireEvent.click(await screen.findByText('Show past nights (3)'));
    fireEvent.click(screen.getByRole('button', { name: 'Mark the month paid (3 nights)' }));
    await waitFor(() => expect(svc.markNightsPaid).toHaveBeenCalledWith(['n1', 'n2', 'n3'], true, '2026-12-27'));
  });
});

// Opened from a night's detail ("Part of a residency: see every night"), the
// residency page must cover that detail, so Back returns to it (Duo laptop
// pose, e2e residency.spec.ts).
const RAW = import.meta.glob<string>(['/src/app/components/residency/ResidencyScreen.tsx', '/src/app/components/dashboard/EventDetail.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
describe('ResidencyScreen layer', () => {
  it('sits above the event detail it is opened from', () => {
    const z = (file: string, marker: string) => Number(RAW[file].match(new RegExp(`${marker}[^"]*z-\\[(\\d+)\\]`))?.[1]);
    const page = z('/src/app/components/residency/ResidencyScreen.tsx', 'bw-pane-hub fixed inset-0');
    const detail = z('/src/app/components/dashboard/EventDetail.tsx', 'bw-event-detail fixed inset-0');
    expect(detail).toBeGreaterThan(0);
    expect(page).toBeGreaterThan(detail);
  });
});
