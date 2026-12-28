import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const createResidency = vi.fn();
import type React from 'react';
vi.mock('@/lib/services/residency', () => ({ createResidency: (...a: unknown[]) => createResidency(...a) }));
const setNightsNeeds = vi.fn();
vi.mock('@/lib/services/nightsNeeds', () => ({ setNightsNeeds: (...a: unknown[]) => setNightsNeeds(...a) }));
let online = true;
vi.mock('@/lib/offline/useNetworkStatus', () => ({
  getIsNetworkOnline: () => online,
  isOfflineError: (e: { message?: string } | null) => /Failed to fetch/.test(e?.message || ''),
}));
// The pickers are sheets; plain inputs stand in for them here.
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
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ inputId, value, onChange, below }: { inputId?: string; value: string; onChange: (v: string) => void; below?: React.ReactNode }) => (
    <>
      <input data-testid={inputId} value={value} onChange={(e) => onChange(e.target.value)} />
      {below}
    </>
  ),
}));

import { ResidencyForm } from '../ResidencyForm';
import { NO_FOR_BAND, type ForBandValues } from '@/lib/forBand';

const members = [
  { user_id: 'u-ada', name: 'Ada Admin', initials: 'AA', instrument: 'Vocals', role: 'admin' },
  { user_id: 'u-marta', name: 'Marta Keys', initials: 'MK', instrument: 'Keys', role: 'member' },
  { user_id: 'u-leo', name: 'Leo Drums', initials: 'LD', instrument: 'Drums', role: 'member' },
];

const fill = () => {
  fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Blue Note' } });
  fireEvent.click(screen.getByRole('button', { name: /Fri/ }));
  fireEvent.click(screen.getByRole('button', { name: /Sat/ }));
  fireEvent.change(screen.getByTestId('residency-from'), { target: { value: '2026-12-19' } });
  fireEvent.change(screen.getByTestId('residency-until'), { target: { value: '2027-03-28' } });
};

describe('ResidencyForm', () => {
  beforeEach(() => {
    createResidency.mockReset();
    online = true;
  });

  it('shows the live summary and creates every night in one call, with the lineup and fees', async () => {
    createResidency.mockResolvedValue({ data: { series_id: 's1', event_ids: [], nights: 29, first: '2026-12-19', last: '2027-03-27' }, error: null });
    const onCreated = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} currentUserId="u-ada" currency="USD" defaultMemberIds={['u-ada', 'u-marta']} onCreated={onCreated} />);
    expect(screen.getByRole('button', { name: 'Create residency' })).toBeDisabled();
    fill();
    expect(screen.getByTestId('residency-summary').textContent).toBe('29 nights · every Fri & Sat · Dec 19 – Mar 27 · Blue Note');
    fireEvent.change(screen.getByLabelText('Fee per night for Marta Keys'), { target: { value: '250' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(createResidency).toHaveBeenCalledTimes(1);
    const [band, series, lineup] = createResidency.mock.calls[0];
    expect(band).toBe('b1');
    expect(series).toMatchObject({ venue_name: 'Blue Note', weekdays: [5, 6], start_time: '21:00', start_date: '2026-12-19', end_date: '2027-03-28', count: null, currency: 'USD' });
    // The usual lineup by default (Leo is not on it).
    expect(lineup).toEqual([
      { user_id: 'u-ada', role: 'Vocals', fee: null },
      { user_id: 'u-marta', role: 'Keys', fee: 250 },
    ]);
  });

  it('hands the created lineup back, so the band’s usual lineup learns from it', async () => {
    createResidency.mockResolvedValue({ data: { series_id: 's1', event_ids: [], nights: 29, first: '2026-12-19', last: '2027-03-27' }, error: null });
    const onCreated = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} currentUserId="u-ada" currency="USD" defaultMemberIds={['u-ada', 'u-marta']} onCreated={onCreated} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ series_id: 's1' }), ['u-ada', 'u-marta']);
  });

  // 260 (audit 12-17, 01 #4): the server does a request id once.
  it('sends one request id: the same on a retry, a new one once what is asked changes', async () => {
    createResidency.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    render(<ResidencyForm bandId="b1" members={members} currentUserId="u-ada" currency="USD" defaultMemberIds={['u-ada', 'u-marta']} onCreated={vi.fn()} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(createResidency).toHaveBeenCalledTimes(1));
    // The answer was lost: the same tap again is the same request.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create 29 nights' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(createResidency).toHaveBeenCalledTimes(2));
    const [first, second] = createResidency.mock.calls.map((c) => c[3]);
    // (The test setup's randomUUID gives 'test-uuid-…'; lib/uuid has its own format tests.)
    expect(typeof first === 'string' && first.length > 0).toBe(true);
    expect(second).toBe(first);
    // A different fee is a different request.
    fireEvent.change(screen.getByLabelText('Fee per night for Marta Keys'), { target: { value: '250' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create 29 nights' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(createResidency).toHaveBeenCalledTimes(3));
    expect(createResidency.mock.calls[2][3]).not.toBe(first);
  });

  // 359: what New gig says for the band goes to every night.
  it('sends what New gig said for the band with the series, its note too; nothing said sends nothing', async () => {
    createResidency.mockResolvedValue({ data: { series_id: 's1', event_ids: [], nights: 29, first: '2026-12-19', last: '2027-03-27' }, error: null });
    const make = async (forBand: ForBandValues) => {
      createResidency.mockClear();
      const onCreated = vi.fn();
      const view = render(<ResidencyForm bandId="b1" members={members} currentUserId="u-ada" currency="USD" defaultMemberIds={['u-ada']} forBand={forBand} onCreated={onCreated} />);
      fill();
      fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
      view.unmount();
      return createResidency.mock.calls[0][1];
    };
    const series = await make({ ...NO_FOR_BAND, sets: 3, minutes: '45', dress: 'All black', meal: 'yes', mealTime: '19:15', mealPlace: 'Green room', arrival: 'Stage door on 3rd St', onSite: ['pa'], onSiteOther: 'Smoke machine', notes: 'Ask for Nora.' });
    expect(series.notes).toBe('Ask for Nora.');
    expect(series.for_band).toMatchObject({ set_count: 3, performance_minutes: 135, dress_code: 'All black', meal_included: true, meal_time: '19:15', meal_place: 'Green room', arrival_notes: 'Stage door on 3rd St', on_site: ['pa', 'Smoke machine'] });
    expect(series.for_band).not.toHaveProperty('estimated_guests');
    const bare = await make(NO_FOR_BAND);
    expect(bare).not.toHaveProperty('for_band');
    expect(bare).not.toHaveProperty('notes');
  });

  it('tells the wizard what it will create, for the live preview', () => {
    const onPreview = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} currentUserId="u-ada" currency="USD" defaultMemberIds={['u-ada', 'u-marta']} onCreated={vi.fn()} onPreview={onPreview} />);
    expect(onPreview).toHaveBeenLastCalledWith(expect.objectContaining({ venue: '', datesLabel: null, memberIds: ['u-ada', 'u-marta'] }));
    fill();
    expect(onPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ venue: 'Blue Note', datesLabel: '29 nights · every Fri & Sat · Dec 19 – Mar 27', startTime: '21:00', memberIds: ['u-ada', 'u-marta'] }),
    );
  });

  it('"after N nights" counts instead of a last date', () => {
    render(<ResidencyForm bandId="b1" members={members} onCreated={vi.fn()} />);
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: "Pete's Candy Store" } });
    fireEvent.click(screen.getByRole('button', { name: /Thu/ }));
    fireEvent.change(screen.getByTestId('residency-from'), { target: { value: '2027-01-07' } });
    fireEvent.click(screen.getByRole('radio', { name: 'A number of nights' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. 12'), { target: { value: '8' } });
    expect(screen.getByTestId('residency-summary').textContent).toBe("8 nights · every Thu · Jan 7 – Feb 25 · Pete's Candy Store");
  });

  it('starts today: venue, days and a number of nights are enough', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T15:00:00'));
    render(<ResidencyForm bandId="b1" members={members} currentUserId="u-ada" onCreated={vi.fn()} />);
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Blue Note' } });
    fireEvent.click(screen.getByRole('button', { name: /Fri/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'A number of nights' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. 12'), { target: { value: '4' } });
    expect(screen.getByTestId('residency-summary').textContent).toBe('4 nights · every Fri · Dec 18 – Jan 8 · Blue Note');
    vi.useRealTimers();
  });

  it('says when the period is over the cap', () => {
    render(<ResidencyForm bandId="b1" members={members} onCreated={vi.fn()} />);
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Blue Note' } });
    for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) fireEvent.click(screen.getByRole('button', { name: new RegExp(d) }));
    fireEvent.change(screen.getByTestId('residency-from'), { target: { value: '2026-12-19' } });
    fireEvent.change(screen.getByTestId('residency-until'), { target: { value: '2027-06-30' } });
    expect(screen.getByRole('alert').textContent).toMatch(/up to 104 nights/);
    expect(screen.getByRole('button', { name: 'Create residency' })).toBeDisabled();
  });

  it('offline: a clear message, nothing sent, the form keeps what was typed', () => {
    online = false;
    render(<ResidencyForm bandId="b1" members={members} onCreated={vi.fn()} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    expect(createResidency).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/needs an internet connection/);
    expect((screen.getByTestId('residency-venue') as HTMLInputElement).value).toBe('Blue Note');
    expect(screen.getByTestId('residency-summary').textContent).toMatch(/^29 nights/);
  });

  it('a refused create says why and keeps the form', async () => {
    createResidency.mockResolvedValue({ data: null, error: new Error('residency_lineup_not_member') });
    const onCreated = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} onCreated={onCreated} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/must be in the band/));
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('307: what the nights don’t need is saved on every one of them; if not, the wizard is told', async () => {
    createResidency.mockResolvedValue({ data: { series_id: 's', event_ids: ['n1', 'n2'], nights: 2, first: '', last: '' }, error: null });
    setNightsNeeds.mockResolvedValueOnce({ changed: ['n1', 'n2'], failed: [] }).mockResolvedValueOnce({ changed: ['n1'], failed: ['n2'] });
    const onCreated = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} onCreated={onCreated} notNeeded={['rider']} needs={<p>What does this gig need?</p>} leftOut={<p>Not needed: Rider & stage</p>} />);
    expect(screen.getByText('What does this gig need?')).toBeTruthy();
    expect(screen.getByText('Not needed: Rider & stage')).toBeTruthy();
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(setNightsNeeds).toHaveBeenCalledWith(['n1', 'n2'], ['rider']);
    expect(onCreated.mock.calls[0][2]).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(2));
    expect(onCreated.mock.calls[1][2]).toBe(true);
  });

  it('307: both needed and that could not be written: nothing to say, they ask for everything anyway', async () => {
    createResidency.mockResolvedValue({ data: { series_id: 's', event_ids: ['n1'], nights: 1, first: '', last: '' }, error: null });
    setNightsNeeds.mockResolvedValueOnce({ changed: [], failed: ['n1'] });
    const onCreated = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} onCreated={onCreated} notNeeded={[]} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(onCreated.mock.calls[0][2]).toBeUndefined();
  });

  it('an unexpected failure: it says so, and the form can be closed or tried again', async () => {
    createResidency.mockRejectedValueOnce(new Error('boom'));
    const onSaving = vi.fn();
    render(<ResidencyForm bandId="b1" members={members} onCreated={vi.fn()} onSaving={onSaving} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Create 29 nights' }));
    await waitFor(() => expect(onSaving).toHaveBeenLastCalledWith(false));
    expect(screen.getByRole('alert').textContent).toBeTruthy();
  });
});

// Walk 7, F5: "Repeats every week" opens on what New gig already says.
describe('seeded from New gig', () => {
  const seed = { venue: 'Riverstone Hall', venueAddress: '2 River Rd', venueCity: 'Beacon', weekdays: [6], from: '2026-12-19', startTime: '20:00', endTime: '23:30' };
  it('opens filled in, counts as untouched, and what was typed before wins', () => {
    const onChange = vi.fn();
    const props = { bandId: 'band-1', members, currentUserId: 'u-ada', currency: 'USD', onCreated: vi.fn(), onChange };
    const first = render(<ResidencyForm {...props} seed={seed} />);
    expect(screen.getByTestId('residency-venue')).toHaveProperty('value', 'Riverstone Hall');
    expect(screen.getByTestId('residency-start')).toHaveProperty('value', '20:00');
    expect(screen.getByTestId('residency-end')).toHaveProperty('value', '23:30');
    expect(screen.getByTestId('residency-from')).toHaveProperty('value', '2026-12-19');
    expect(screen.getByRole('button', { name: /Sat/ }).getAttribute('aria-pressed')).toBe('true');
    // Nothing kept: New gig changed afterwards still comes across.
    expect(onChange).toHaveBeenLastCalledWith(null);
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Blue Note' } });
    const kept = onChange.mock.lastCall![0];
    expect(kept).toMatchObject({ venue: 'Blue Note', venueAddress: null, startTime: '20:00' });
    first.unmount();
    render(<ResidencyForm {...props} seed={seed} initial={kept} />);
    expect(screen.getByTestId('residency-venue')).toHaveProperty('value', 'Blue Note');
  });
});

// Walk 7, F2.
describe('a venue typed over the seeded one', () => {
  it('empties its address and offers it back', () => {
    const onChange = vi.fn();
    render(<ResidencyForm bandId="band-1" members={members} currentUserId="u-ada" currency="USD" onCreated={vi.fn()} onChange={onChange} seed={{ venue: 'Glenwood Manor', venueAddress: '14 Orchard Rd', venueCity: 'Rhinebeck' }} />);
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Riverstone Hall' } });
    expect(onChange.mock.lastCall![0]).toMatchObject({ venueAddress: null, venueCity: null });
    fireEvent.click(screen.getByRole('button', { name: 'Keep 14 Orchard Rd' }));
    expect(onChange.mock.lastCall![0]).toMatchObject({ venueAddress: '14 Orchard Rd', venueCity: 'Rhinebeck' });
  });
});
