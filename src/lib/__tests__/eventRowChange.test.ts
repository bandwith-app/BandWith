import { describe, it, expect } from 'vitest';
import { changedInForm, compareRow, movedClashes, openedRow, settleClash, type EventRow, type RowEdit } from '@/lib/eventRowChange';

// Second audit E1: a save writes only the fields changed here, over the ones the page opened with.
const saturday: EventRow = {
  title: 'Gig at Blue Lantern', event_date: '2027-01-23', start_time: '20:00:00', end_time: '23:00:00',
  venue_name: 'Blue Lantern', venue_address: '12 Bedford Ave, Brooklyn', venue_city: 'Brooklyn',
  notes: null, client_name: 'Dana Miller', is_recurring: false, recurrence_rule: null, estimated_guests: 120,
};
const weekly: EventRow = { ...saturday, is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, count: 9, until: '2027-03-27', skip_dates: ['2027-02-06'] } };
const edit = (updates: EventRow, opened = saturday): RowEdit => ({ updates, opened });

describe('what an edit writes', () => {
  it('the notes, after another admin moved the gig to Sunday: only the notes', () => {
    const now = { ...saturday, event_date: '2027-01-24' };
    expect(compareRow(edit({ notes: 'Bring the small PA' }), now)).toEqual({ write: { notes: 'Bring the small PA' }, clashes: [] });
  });

  it('the same field on both sides: nothing of it is written, both are given back', () => {
    const { write, clashes } = compareRow(edit({ notes: 'Mine', title: 'New title' }), { ...saturday, notes: 'Theirs' });
    expect(write).toEqual({ title: 'New title' });
    expect(clashes).toEqual([{ unit: 'notes', mine: { notes: 'Mine' }, theirs: { notes: 'Theirs' } }]);
  });

  it('date and times go together, and so do the venue and its address', () => {
    const later = compareRow(edit({ start_time: '21:00' }), { ...saturday, event_date: '2027-01-24' });
    expect(later.write).toEqual({});
    expect(later.clashes[0]).toMatchObject({ unit: 'when', mine: { event_date: '2027-01-23', start_time: '21:00', end_time: '23:00:00' }, theirs: { event_date: '2027-01-24', start_time: '20:00' } });
    expect(compareRow(edit({ venue_address: '14 Bedford Ave' }), { ...saturday, venue_name: 'Westlight' }).clashes.map((c) => c.unit)).toEqual(['place']);
  });

  it('written already (the answer was lost), or the same change made there: nothing left to do', () => {
    expect(compareRow(edit({ event_date: '2027-01-24' }), { ...saturday, event_date: '2027-01-24' })).toEqual({ write: {}, clashes: [] });
  });

  it('one stored in another shape is not a change: 20:00:00, an empty text, a number typed', () => {
    const now = { ...saturday, start_time: '20:00', notes: '', estimated_guests: '120' };
    expect(compareRow(edit({ start_time: '21:00', notes: 'x' }), now).clashes).toEqual([]);
  });

  it('a series: its repeat and its first date, changed one on each side, are one choice', () => {
    const rule = { frequency: 'weekly', interval: 2, count: 9, until: '2027-05-29' };
    const { clashes, write } = compareRow(edit({ recurrence_rule: rule }, weekly), { ...weekly, event_date: '2027-01-26' });
    expect(write).toEqual({});
    expect(clashes.map((c) => c.unit)).toEqual(['series']);
    const mine = settleClash(edit({ recurrence_rule: rule }, weekly), clashes[0], 'mine');
    expect(compareRow(mine, { ...weekly, event_date: '2027-01-26' })).toMatchObject({ clashes: [], write: { event_date: '2027-01-23', recurrence_rule: { interval: 2, count: 9, skip_dates: ['2027-02-06'] } } });
  });

  it('a date of the series deleted meanwhile stays deleted, and is no clash', () => {
    const now = { ...weekly, recurrence_rule: { ...(weekly.recurrence_rule as object), skip_dates: ['2027-02-06', '2027-02-13'] } };
    const { write, clashes } = compareRow(edit({ recurrence_rule: { frequency: 'weekly', interval: 1, until: null, count: null } }, weekly), now);
    expect(clashes).toEqual([]);
    expect(write.recurrence_rule).toMatchObject({ frequency: 'weekly', skip_dates: ['2027-02-06', '2027-02-13'] });
    expect((write.recurrence_rule as EventRow).until ?? null).toBeNull();
    expect((write.recurrence_rule as EventRow).count ?? null).toBeNull();
  });

  it('picked: mine goes over theirs, whole; theirs leaves the rest of the edit', () => {
    const e = edit({ start_time: '21:00', notes: 'x' });
    const now = { ...saturday, event_date: '2027-01-24' };
    const [clash] = compareRow(e, now).clashes;
    expect(compareRow(settleClash(e, clash, 'mine'), now)).toEqual({ clashes: [], write: { notes: 'x', event_date: '2027-01-23', start_time: '21:00' } });
    expect(compareRow(settleClash(e, clash, 'theirs'), now)).toEqual({ clashes: [], write: { notes: 'x' } });
    // Changed a third time after the pick: asked again.
    expect(compareRow(settleClash(e, clash, 'mine'), { ...now, start_time: '18:00' }).clashes).toHaveLength(1);
  });

  it('a new venue goes to its older copy too', () => {
    expect(compareRow(edit({ venue_name: 'Westlight', venue: 'Westlight' }), saturday).write).toEqual({ venue_name: 'Westlight', venue: 'Westlight' });
  });
});

describe('"Only this date"', () => {
  it('the series moved to another day, the times as they were: nothing to ask', () => {
    expect(movedClashes(edit({}, weekly), { ...weekly, event_date: '2027-01-26' }, '2027-02-19')).toEqual([]);
  });
  it('its time changed meanwhile: which time the moved date has', () => {
    const now = { ...weekly, start_time: '21:00' };
    const clashes = movedClashes(edit({}, weekly), now, '2027-02-19');
    expect(clashes).toMatchObject([{ unit: 'when', mine: { event_date: '2027-02-19', start_time: '20:00:00' }, theirs: { event_date: '2027-02-19', start_time: '21:00' } }]);
    for (const keep of ['mine', 'theirs'] as const) expect(movedClashes(settleClash(edit({}, weekly), clashes[0], keep), now, '2027-02-19')).toEqual([]);
  });
});

describe('what the form changed', () => {
  const opened = openedRow({ title: 'Untitled Event', date: '2027-01-23', time: '', timeSet: false, location: 'TBD', venueAddress: '12 Bedford Ave, Brooklyn' });
  it('a value the form only shows (8 PM, "TBD") is never written', () => {
    const form = { title: 'Untitled Event', event_date: '2027-01-23', start_time: '20:00', venue_name: 'TBD', notes: null };
    expect(changedInForm(form, { ...form, notes: 'x' }, opened)).toEqual({ notes: 'x' });
    expect(changedInForm(form, { ...form, start_time: '21:00', venue_name: 'Westlight' }, opened)).toEqual({ start_time: '21:00', venue_name: 'Westlight', venue: 'Westlight' });
  });
});

// 307: checks the gig goes without. Each tap is one check, so two admins never clash on the list.
describe('not needed for this gig', () => {
  const was = { ...saturday, not_needed: ['rider'] };
  it('two admins at once: both changes stay, and nobody is asked', () => {
    expect(compareRow(edit({ not_needed: ['rider', 'contract'] }, was), { ...was, not_needed: ['rider', 'lyrics'] })).toEqual({ write: { not_needed: ['rider', 'lyrics', 'contract'] }, clashes: [] });
    // Brought back here, another one left out there.
    expect(compareRow(edit({ not_needed: [] }, was), { ...was, not_needed: ['rider', 'contract'] })).toEqual({ write: { not_needed: ['contract'] }, clashes: [] });
  });
  it('there already, or never chosen before: written once, and only when it changes something', () => {
    expect(compareRow(edit({ not_needed: ['rider'] }, { ...saturday, not_needed: null }), { ...saturday, not_needed: ['rider'] })).toEqual({ write: {}, clashes: [] });
    expect(compareRow(edit({ not_needed: ['rider'] }, { ...saturday, not_needed: null }), saturday).write).toEqual({ not_needed: ['rider'] });
  });
  it('another field changed meanwhile is left alone', () => {
    expect(compareRow(edit({ not_needed: ['rider', 'contract'] }, was), { ...was, title: 'New title' })).toEqual({ write: { not_needed: ['rider', 'contract'] }, clashes: [] });
  });
});

it('307: a check a later version added stays on the gig', () => {
  const res = compareRow({ opened: { not_needed: [] }, updates: { not_needed: ['rider'] } }, { not_needed: ['parking'] });
  expect(res.write.not_needed).toEqual(['rider', 'parking']);
});
