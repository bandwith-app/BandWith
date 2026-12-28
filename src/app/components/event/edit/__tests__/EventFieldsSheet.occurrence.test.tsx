/**
 * Claude #297 round 3: a new date for one later date of a repeating
 * rehearsal asks "This date" or "All dates" before it saves.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';

vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));

import { OverviewEditSheets } from '../OverviewEditSheets';

const event = {
  id: 'ev-occ-2099-12-08', eventId: 'ev', band_id: 'b1', title: 'Weekly', status: 'REHEARSAL', eventType: 'rehearsal',
  date: '2099-12-08', seriesDate: '2099-12-01', time: '19:00', timeSet: true, location: 'Studio', price: '0', members: [], color: '',
  is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 },
} as any;

const setup = () => {
  const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(), saveTasks: vi.fn(), moveDateOnly: vi.fn(async () => null) };
  render(<OverviewEditSheets card="event" onClose={() => {}} event={event} kind="rehearsal" api={api as any} lineup={[]} />);
  fireEvent.change(screen.getByTestId('ovw-date'), { target: { value: '2099-12-10' } });
  return api;
};
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0]!;

describe('a new date for one date of a series', () => {
  it('asks which dates move; Save waits for the answer', () => {
    setup();
    const ask = screen.getByRole('radiogroup', { name: 'Change which dates?' });
    expect(within(ask).getByRole('radio', { name: 'This date' })).toBeTruthy();
    expect(within(ask).getByRole('radio', { name: 'All dates' })).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
  });

  it('the question is in the bar with Save, never below it (walk B3)', () => {
    setup();
    // The bar: the question and Save, each in its half (side by side on a phone on its side).
    const bar = save().parentElement!.parentElement!;
    const ask = within(bar).getByRole('radiogroup', { name: 'Change which dates?' });
    expect(ask.compareDocumentPosition(save()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Only this date: moves that date alone', () => {
    const api = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: '2099-12-10' }));
    expect(api.saveFields).not.toHaveBeenCalled();
  });

  it('The whole series: its start moves by the same days', () => {
    const api = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'All dates' }));
    fireEvent.click(save());
    expect(api.saveFields).toHaveBeenCalledWith({ event_date: '2099-12-03' }, expect.anything());
  });
});

describe('the same question on the first date, and why Save waits (Claude #297 round 3)', () => {
  const first = { ...event, id: 'ev', date: '2099-12-01', seriesDate: undefined };
  const setupFirst = () => {
    const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(), saveTasks: vi.fn(), moveDateOnly: vi.fn(async () => null) };
    render(<OverviewEditSheets card="event" onClose={() => {}} event={first} kind="rehearsal" api={api as any} lineup={[]} />);
    fireEvent.change(screen.getAllByTestId('ovw-date').slice(-1)[0], { target: { value: '2099-12-03' } });
    return api;
  };

  it('the series\' first date asks too; Only this date moves that date alone', () => {
    const api = setupFirst();
    const ask = screen.getAllByRole('radiogroup', { name: 'Change which dates?' }).slice(-1)[0];
    fireEvent.click(within(ask).getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: '2099-12-03' }));
    expect(api.saveFields).not.toHaveBeenCalled();
  });

  it('while no answer is chosen, Save says why (visible, aria-describedby)', () => {
    setupFirst();
    const hint = screen.getAllByText('Choose which dates change to save.').slice(-1)[0];
    expect(save().getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('a retry of Only this date sends the same request id', () => {
    const api = setup();
    fireEvent.click(screen.getAllByRole('radio', { name: 'This date' }).slice(-1)[0]);
    fireEvent.click(save());
    fireEvent.click(save());
    const ids = (api.moveDateOnly.mock.calls as unknown as [{ clientId?: string }][]).map((c) => c[0].clientId);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(1);
  });
});

/**
 * B1 of the people walk (Dec 28): "Only this date", a new time, Save: all 13 weeks were rewritten and
 * everyone asked again. Any change asks, from every door; from "Only this date" the series is never written.
 */
describe('a change on a repeating rehearsal never goes to every week by itself (B1)', () => {
  const show = (card: 'event' | 'venue' | 'notes' | 'cost' | 'lineup', scope?: 'date' | 'series', ev = event) => {
    const api = { saveFields: vi.fn(async (..._a: unknown[]) => null), saveLineup: vi.fn(), saveTasks: vi.fn(), moveDateOnly: vi.fn(async (..._a: unknown[]) => null) };
    render(<OverviewEditSheets card={card} scope={scope} onClose={() => {}} event={ev} kind="rehearsal" api={api as any} lineup={[]} />);
    return api;
  };
  const ask = () => screen.queryByRole('radiogroup', { name: 'Change which dates?' });
  const time = (v: string) => fireEvent.change(screen.getByTestId('ovw-start'), { target: { value: v } });

  it('the pencil: a new time asks, and Save waits', () => {
    const api = show('event');
    expect(ask()).toBeNull();
    time('19:30');
    expect(ask()).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: '2099-12-08', patch: { start_time: '19:30' } }));
    expect(api.saveFields).not.toHaveBeenCalled();
  });

  it('All dates: the series takes the new time, its start stays', () => {
    const api = show('event');
    time('19:30');
    fireEvent.click(screen.getByRole('radio', { name: 'All dates' }));
    fireEvent.click(save());
    expect(api.saveFields).toHaveBeenCalledWith({ start_time: '19:30' }, expect.anything());
  });

  it.each([['a later date', event], ['the first date', { ...event, id: 'ev', date: '2099-12-01', seriesDate: undefined }]])(
    'from "Only this date" (%s): no question, no repeat to touch, and only that date is written', (_n, ev) => {
      const api = show('event', 'date', ev);
      expect(screen.queryByRole('radiogroup', { name: 'Repeats' })).toBeNull();
      expect(screen.getByText(/the other dates stay as they are/)).toBeTruthy();
      expect((save() as HTMLButtonElement).disabled).toBe(true);
      time('19:30');
      expect(ask()).toBeNull();
      fireEvent.change(screen.getByLabelText('Session title'), { target: { value: 'Full run' } });
      fireEvent.click(save());
      expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: ev.date, patch: { start_time: '19:30', title: 'Full run' } }));
      expect(api.saveFields).not.toHaveBeenCalled();
    });

  it('This date after changing the repeat: the repeat goes back and is not written', () => {
    const api = show('event');
    fireEvent.click(screen.getByRole('radio', { name: 'Monthly' }));
    expect(ask()).toBeNull();
    time('19:30');
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ patch: { start_time: '19:30' } }));
  });

  it('"Edit the whole series": already answered', () => {
    const api = show('event', 'series');
    time('19:30');
    fireEvent.click(save());
    expect(api.saveFields).toHaveBeenCalled();
    expect(api.moveDateOnly).not.toHaveBeenCalled();
  });

  it('the place asks too', () => {
    const api = show('venue');
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '9 Pier St' } });
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: '2099-12-08', patch: { venue_address: '9 Pier St' } }));
    expect(api.saveFields).not.toHaveBeenCalled();
  });

  it('the notes and the studio cost ask too', () => {
    const notes = show('notes');
    fireEvent.change(screen.getByLabelText('Notes for the band'), { target: { value: 'Bring in-ears' } });
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(notes.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ patch: { notes: 'Bring in-ears' } }));
    cleanup();
    const cost = show('cost');
    fireEvent.click(screen.getByRole('radio', { name: 'Paid' }));
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '80' } });
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'All dates' }));
    fireEvent.click(save());
    expect(cost.saveFields).toHaveBeenCalledWith({ fee: 80 }, expect.anything());
  });

  it('the lineup is one for the whole series: said', () => {
    show('lineup');
    expect(screen.getByText('For all dates of this rehearsal.')).toBeTruthy();
  });

  it('a one-time rehearsal is never asked', () => {
    const api = show('event', undefined, { ...event, seriesDate: undefined, is_recurring: false, recurrence_rule: undefined });
    time('19:30');
    expect(ask()).toBeNull();
    fireEvent.click(save());
    expect(api.saveFields).toHaveBeenCalled();
  });
});

/** B3: a gig moved onto a night with a gig already said nothing; a new gig on a taken day does. */
describe('a new date that has something already (B3)', () => {
  const gig = { ...event, id: 'g1', eventId: 'g1', eventType: 'gig', status: 'CONFIRMED', is_recurring: false, recurrence_rule: undefined, seriesDate: undefined } as any;
  const other = { ...gig, id: 'g2', eventId: 'g2', title: 'Jazz Club Night', date: '2099-12-20' };
  it('says it under the date, with the next free day to tap; the day it had says nothing', () => {
    render(<OverviewEditSheets card="event" onClose={() => {}} event={gig} kind="gig" api={{ saveFields: vi.fn() } as any} lineup={[]} allEvents={[gig, other]} />);
    expect(screen.queryByText(/has a gig/)).toBeNull();
    fireEvent.change(screen.getByTestId('ovw-date'), { target: { value: '2099-12-20' } });
    expect(screen.getByText(/Dec 20 has a gig/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dec 21' }));
    expect((screen.getByTestId('ovw-date') as HTMLInputElement).value).toBe('2099-12-21');
    expect(screen.queryByText(/has a gig/)).toBeNull();
  });
});

/** Last week's date takes the studio cost, a note or its place on its own (356); its day only one still to come. */
describe('a date of a series that is past', () => {
  const past = { ...event, id: 'ev-occ-2020-12-08', date: '2020-12-08', seriesDate: '2020-12-01' };
  const NOTE = 'This date is past, so it can’t be changed on its own.';
  const open = (card: 'venue' | 'event' | 'cost' | 'notes', scope?: 'date') => {
    cleanup();
    const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(), saveTasks: vi.fn(), moveDateOnly: vi.fn(async () => null) };
    render(<OverviewEditSheets card={card} onClose={() => {}} event={past} kind="rehearsal" api={api as any} lineup={[]} scope={scope} />);
    return api;
  };

  it.each([
    ['venue', () => fireEvent.change(screen.getByLabelText('Location / studio'), { target: { value: 'Room 2' } }), { venue_name: 'Room 2' }],
    ['notes', () => fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Amp 2 is broken' } }), { notes: 'Amp 2 is broken' }],
    ['cost', () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Paid' }));
      fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '80' } });
    }, { fee: 80 }],
  ] as const)('%s: "This date" saves it on that date alone', (card, change, patch) => {
    const api = open(card);
    change();
    expect(screen.queryByText(NOTE)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: '2020-12-08', patch: expect.objectContaining(patch) }));
    expect(api.saveFields).not.toHaveBeenCalled();
  });

  it('opened from "Only this date": it can be saved', () => {
    const api = open('venue', 'date');
    fireEvent.change(screen.getByLabelText('Location / studio'), { target: { value: 'Room 2' } });
    expect(screen.queryByText(NOTE)).toBeNull();
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalled();
  });

  it('another past day: "This date" is not offered, and it says why', () => {
    const api = open('event');
    fireEvent.change(screen.getByTestId('ovw-date'), { target: { value: '2020-12-09' } });
    const ask = screen.getByRole('radiogroup', { name: 'Change which dates?' });
    expect(within(ask).queryByRole('radio', { name: 'This date' })).toBeNull();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    expect(api.moveDateOnly).not.toHaveBeenCalled();
  });

  it('given a day still to come, it can move on its own', () => {
    const api = open('event');
    fireEvent.change(screen.getByTestId('ovw-date'), { target: { value: '2099-12-10' } });
    fireEvent.click(screen.getByRole('radio', { name: 'This date' }));
    fireEvent.click(save());
    expect(api.moveDateOnly).toHaveBeenCalledWith(expect.objectContaining({ date: '2099-12-10' }));
  });
});
