import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ save: vi.fn(), clashes: vi.fn() }));
vi.mock('@/lib/services/eventRowSave', () => ({ saveEventRow: h.save, rowClashes: h.clashes }));

import { clashQuestion, saveRowAsking, settleFirst } from '../changedMeanwhile';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { compareRow, editToQueue, type RowClash } from '../eventRowChange';
import { clashLabel } from '../eventRowWords';
import { eventDataPatch, savedValue, type EditableEvent } from '../eventOverviewEdit';

const notes: RowClash = { unit: 'notes', mine: { notes: 'Small PA' }, theirs: { notes: 'Kent Ave' } };
const edit = { updates: { notes: 'Small PA' }, opened: { notes: null } };
const asked = () => vi.waitFor(() => expect(clashQuestion()).toBeTruthy());

beforeEach(() => {
  h.save.mockReset();
  h.clashes.mockReset();
  __resetDeviceAccount();
  setDeviceAccount('A');
});
afterEach(() => {
  clashQuestion()?.answer(null);
  __resetDeviceAccount();
});

describe('Which one stays? when the account leaves (review of E1, M1)', () => {
  it.each([['signed out, then B', [null, 'B']], ['B with no sign-out between', ['B']]] as [string, (string | null)[]][])('%s: closed, nothing saved', async (_, next) => {
    h.save.mockResolvedValue({ kind: 'clash', clashes: [notes], row: {} });
    const saving = saveRowAsking('e1', 'Gig of A', edit);
    await asked();
    next.forEach((id) => setDeviceAccount(id));
    expect(clashQuestion()).toBeNull();
    expect(await saving).toBeNull();
    expect(h.save).toHaveBeenCalledTimes(1);
  });

  it('the server answers after A left: B is not asked', async () => {
    let answer: (v: unknown) => void = () => {};
    h.clashes.mockReturnValue(new Promise((r) => { answer = r; }));
    const settling = settleFirst('e1', 'Gig of A', edit);
    setDeviceAccount('B');
    answer([notes]);
    expect(await settling).toBeNull();
    expect(clashQuestion()).toBeNull();
  });
});

it('the pick is kept when the next step gets no answer (L1)', async () => {
  h.save.mockResolvedValueOnce({ kind: 'clash', clashes: [notes], row: {} }).mockRejectedValueOnce(new Error('offline_timeout'));
  let now = edit as { updates: object; opened: object };
  const saving = saveRowAsking('e1', 'Gig', edit, { picked: (next) => { now = next; } }).catch((e: Error) => e.message);
  await asked();
  clashQuestion()!.answer({ notes: 'mine' });
  expect(await saving).toBe('offline_timeout');
  expect(now).toEqual({ updates: { notes: 'Small PA' }, opened: { notes: 'Kent Ave' } });
});

it('an answer tapped twice never answers the next question (second review)', async () => {
  h.save.mockResolvedValueOnce({ kind: 'clash', clashes: [notes], row: {} }).mockResolvedValueOnce({ kind: 'clash', clashes: [notes], row: {} }).mockResolvedValue({ kind: 'saved', row: {} });
  const saving = saveRowAsking('e1', 'Gig', edit);
  await asked();
  const first = clashQuestion()!;
  first.answer({ notes: 'mine' });
  await vi.waitFor(() => expect(clashQuestion()).toBeTruthy());
  first.answer({ notes: 'mine' });
  expect(clashQuestion()).not.toBeNull();
  clashQuestion()!.answer({ notes: 'mine' });
  expect(await saving).toMatchObject({ kind: 'saved' });
});

describe('a series opened on a later date (L2)', () => {
  const t = (k: string) => k;
  it('the question says the date is the first one', () => {
    const opened = { event_date: '2027-01-04', start_time: '19:00', end_time: '21:00', is_recurring: true, recurrence_rule: { freq: 'weekly' } };
    const { clashes } = compareRow({ updates: { start_time: '20:00' }, opened }, { ...opened, event_date: '2027-01-05' });
    expect(clashes.map((c) => clashLabel(c, t))).toEqual(['First date & time']);
    const once = { ...opened, is_recurring: false, recurrence_rule: null };
    expect(compareRow({ updates: { start_time: '20:00' }, opened: once }, { ...once, event_date: '2027-01-05' }).clashes.map((c) => clashLabel(c, t))).toEqual(['Date & time']);
  });

  it('moved whole: the next edit opens with the new first date, not the old one', () => {
    const ev = { title: 'Rehearsal', date: '2027-01-18', seriesDate: '2027-01-04', time: '19:00', is_recurring: true } as unknown as EditableEvent;
    expect(savedValue({ ...ev, ...eventDataPatch({ event_date: '2027-01-05' }, ev) }, 'event_date')).toBe('2027-01-05');
    expect(savedValue({ ...ev, ...eventDataPatch({ event_date: '2027-01-04' }, ev) }, 'event_date')).toBe('2027-01-04');
  });
});

it('the offline queue keeps only the opened fields the edit needs (L4)', () => {
  const opened = { title: 'Gig', event_date: '2027-01-04', start_time: '20:00', end_time: null, venue_name: 'Loft', venue_address: '1 Kent Ave', venue_city: 'Brooklyn', client_phone: '555-0100', fee: 900, is_recurring: false, recurrence_rule: null };
  expect(editToQueue({ updates: { title: 'Gig 2', _isPendingSync: true }, opened }).opened).toEqual({ title: 'Gig', event_date: '2027-01-04', start_time: '20:00', end_time: null, is_recurring: false, recurrence_rule: null });
  expect(Object.keys(editToQueue({ updates: { venue_name: 'Pier', venue: 'Pier' }, opened }).opened)).toEqual(expect.arrayContaining(['venue_name', 'venue_address', 'venue_city']));
});
