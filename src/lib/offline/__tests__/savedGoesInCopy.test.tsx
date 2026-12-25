// @vitest-environment jsdom
/**
 * Final review of 1.2.0: a save, or what waited and was just sent, left the copy kept on this device as it was
 * before. With no signal afterwards the sent expense was missing and the deleted one was back (entered twice), and
 * the stage was the old one with its old revision, so my next edit asked "someone else changed this" against myself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { db, keptStore } from './keptStore';
vi.mock('../storage', async () => (await import('./keptStore')).storageMock());
vi.mock('@/lib/supabase', async () => (await import('./keptStore')).supabaseMock());
import { changeCopy, keepCopy, keptRead, readCopy, renewCopy } from '../keptCopy';
import { useCopyAsShown } from '../useCopyAsShown';
import { withSent } from '../repertoireSent';
import { replayKeptAction } from '../keptActionReplay';
import { reportNetworkStatus } from '../networkState';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { useGigExpenses } from '@/app/hooks/useGigExpenses';
import { saveEventStage, saveEventStageChecked } from '@/lib/services/eventStage';
import { syncEventTasks, useEventTasks } from '@/lib/services/eventTasks';
import { updateContract } from '@/lib/services/contracts';
import { updateTransaction } from '@/lib/services/transactions';
import { EMPTY_STAGE } from '@/lib/stagePlot';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
const signal = (on: boolean) => { db.online = on; reportNetworkStatus(on); };
const valueOf = async <T,>(name: string, band: string | null = null) => (await readCopy<T>(name, band))?.value;
const THEN = Date.now() - 60_000;

const van = { id: 'van', event_id: 'g1', type: 'expense', title: 'Van rental', amount: 180, category: 'TRAVEL', date: '2026-12-30' };
const parking = { id: 'park', event_id: 'g1', type: 'expense', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-12-31' };

beforeEach(() => {
  localStorage.clear();
  keptStore.clear();
  setDeviceAccount('me');
  signal(true);
  db.tables = {};
  db.rpc = {};
});
afterEach(() => { cleanup(); signal(true); __resetDeviceAccount(); });

describe('a gig’s expenses', () => {
  const ids = async () => (await valueOf<{ id: string }[]>('expenses:g1'))?.map((x) => x.id);
  it('one that waited is sent with the gig’s page closed: with no signal again it is there', async () => {
    await keepCopy('expenses:g1', null, [van], THEN);
    expect(await replayKeptAction('add_expense', { eventId: 'g1', row: parking, words: 'Parking: $40' })).toEqual({ ok: true });
    signal(false);
    const { result } = renderHook(() => useGigExpenses('g1', true));
    await waitFor(() => expect(result.current.expenses.map((x) => x.id)).toEqual(['van', 'park']));
    expect(result.current.savedAt).toBe(THEN);
  });
  it('deleted online: it does not come back with no signal', async () => {
    db.tables.transactions = [van, parking];
    const first = renderHook(() => useGigExpenses('g1', true));
    await waitFor(() => expect(first.result.current.expenses).toHaveLength(2));
    await act(async () => void expect(await first.result.current.remove('van')).toBe(true));
    first.unmount();
    await settle();
    signal(false);
    const { result } = renderHook(() => useGigExpenses('g1', true));
    await waitFor(() => expect(result.current.expenses.map((x) => x.id)).toEqual(['park']));
  });
  it('corrected online, from the gig or from Money: with the new amount', async () => {
    await keepCopy('expenses:g1', null, [van, parking], THEN);
    db.tables.transactions = [{ ...van, amount: '210.00' }];
    await updateTransaction('van', { amount: 210 });
    expect(await valueOf('expenses:g1')).toMatchObject([{ id: 'van', amount: 210 }, { id: 'park', amount: 40 }]);
    db.tables.transactions = [{ ...van, type: 'income' }];
    await updateTransaction('van', { type: 'income' });
    expect(await ids()).toEqual(['park']);
  });
});

describe('a gig’s stage', () => {
  const next = { ...EMPTY_STAGE, mixer: 'X32' };
  const stage = () => valueOf<{ data: { mixer?: string }; revision: number; saved: boolean }>('stage:g1', 'b1');
  beforeEach(() => keepCopy('stage:g1', 'b1', { data: EMPTY_STAGE, saved: true, revision: 4, updatedAt: null, agreedResetAt: null }, THEN));
  it('saved, now or from the queue: the copy has it, with its revision', async () => {
    db.rpc.bw_save_event_stage = { saved: true, stage: { revision: 5 } };
    await replayKeptAction('save_stage', { eventId: 'g1', bandId: 'b1', next, expected: 4, from: EMPTY_STAGE });
    expect(await stage()).toMatchObject({ data: { mixer: 'X32' }, revision: 5, saved: true });
    expect((await readCopy('stage:g1', 'b1'))!.savedAt).toBeGreaterThan(THEN);
  });
  it('somebody else’s met there: the copy has theirs, with its revision', async () => {
    db.rpc.bw_save_event_stage = { saved: false, stage: { mixer: 'SQ5', revision: 7 } };
    await saveEventStageChecked('g1', 'b1', next, 4);
    expect(await stage()).toMatchObject({ data: { mixer: 'SQ5' }, revision: 7 });
  });
  it('written from the band’s rider: read again', async () => {
    db.tables.event_stage = [{ event_id: 'g1', mixer: 'X32', revision: 6 }];
    await saveEventStage('g1', 'b1', next);
    await settle();
    expect(await stage()).toMatchObject({ data: { mixer: 'X32' }, revision: 6 });
  });
});

describe('the to-dos and the documents', () => {
  const todo = { id: 't1', event_id: 'g1', title: 'Bring the DI box', is_completed: false, assignee_ids: [], required: false };
  it('a to-do ticked online stays ticked', async () => {
    db.tables.rehearsal_tasks = [todo];
    const { result } = renderHook(() => useEventTasks('g1'));
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    await act(async () => { await result.current.toggle('t1'); });
    expect(await valueOf('tasks:g1')).toMatchObject([{ id: 't1', is_completed: true }]);
  });
  it('to-dos sent with the page closed: the list is read again', async () => {
    await keepCopy('tasks:g1', null, [todo], THEN);
    db.tables.rehearsal_tasks = [todo, { ...todo, id: 't2', title: 'Print the setlists' }];
    await syncEventTasks('g1', [{ clientId: 't2', title: 'Print the setlists' }], '2026-12-31');
    await settle();
    expect(await valueOf<unknown[]>('tasks:g1')).toHaveLength(2);
  });
  it('a document marked sent from the gig’s page', async () => {
    await keepCopy('contracts', 'b1', [{ id: 'c1', band_id: 'b1', status: 'draft' }, { id: 'c2', band_id: 'b1', status: 'draft' }], THEN);
    db.tables.contracts = [{ id: 'c1', band_id: 'b1', status: 'sent' }];
    await updateContract('c1', { status: 'sent' });
    expect(await valueOf('contracts', 'b1')).toMatchObject([{ id: 'c1', status: 'sent' }, { id: 'c2', status: 'draft' }]);
  });
});

describe('the repertoire, when a setlist or a song that waited is sent', () => {
  const row = (id: string, song_id: string, more = {}) => ({ id, setlist_id: 'l', song_id, position: 1, set_number: 1, ...more });
  const kept = {
    savedAt: THEN,
    songs: [{ id: 's1', title: 'Valerie', duration_seconds: 220 }, { id: 's2', title: 'Superstition', duration_seconds: 245 }],
    setlists: [{ id: 'l', name: 'Hoboken Set', rows: [row('r1', 's1', { notes: 'capo 2' }), row('r2', 's2')] }],
  } as never;
  it('the new order, each song with its note; the name stays when only the songs were saved', () => {
    const out = withSent(kept, 'save_setlist', { setlistId: 'l', bandId: 'b1', name: 'Rooftop', keepName: true, songs: [{ id: 'r2', song_id: 's2', set_number: 1 }, { song_id: 's1', set_number: 2 }] }, 9e12);
    expect(out.savedAt).toBe(THEN);
    expect(out.setlists[0]).toMatchObject({ name: 'Hoboken Set', song_count: 2, total_duration_seconds: 465, rowsAt: 9e12, rows: [{ id: 'r2', position: 1 }, { id: 'r1', song_id: 's1', notes: 'capo 2', position: 2, set_number: 2 }] });
  });
  it('a new setlist and a new song', () => {
    const one = withSent(kept, 'create_song', { clientId: 's3', bandId: 'b1', suggested: false, row: { id: 's3', title: 'Valerie (acoustic)' } }, 9e12);
    expect(one.songs.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    const two = withSent(one, 'create_setlist', { setlistId: 'n', bandId: 'b1', name: 'Encore', songs: [{ song_id: 's3', set_number: 1 }] }, 9e12);
    expect(two.setlists.map((s) => s.name)).toEqual(['Encore', 'Hoboken Set']);
  });
});

describe('changeCopy', () => {
  it('the copy keeps its time; with none kept there is nothing to change', async () => {
    await changeCopy<string[]>('subs', 'b1', (v) => [...v, 'Luis']);
    expect(keptStore.size).toBe(0);
    await keepCopy('subs', 'b1', ['Marta'], THEN);
    await Promise.all(['Luis', 'Ana'].map((who) => changeCopy<string[]>('subs', 'b1', (v) => [...v, who])));
    expect(await readCopy('subs', 'b1')).toEqual({ value: ['Marta', 'Luis', 'Ana'], savedAt: THEN });
  });
  it('a read asked before the save answers after it: it does not take the save back; one asked after counts', async () => {
    await keepCopy('subs', 'b1', ['Marta'], THEN);
    let late!: (v: { data: string[]; error: null }) => void;
    const old = keptRead('subs', 'b1', () => new Promise<{ data: string[]; error: null }>((r) => (late = r)));
    await changeCopy<string[]>('subs', 'b1', () => ['Marta', 'Luis']);
    late({ data: ['Marta'], error: null });
    await old;
    await settle();
    expect(await valueOf('subs', 'b1')).toEqual(['Marta', 'Luis']);
    await renewCopy('subs', 'b1', async () => ({ data: ['Ana'], error: null }));
    expect(await valueOf('subs', 'b1')).toEqual(['Ana']);
  });
  it('somebody else signed in meanwhile: nothing is written', async () => {
    await keepCopy('subs', 'b1', ['Marta'], THEN);
    const change = changeCopy<string[]>('subs', 'b1', () => ['Luis']);
    setDeviceAccount('someone-else');
    await change;
    expect([...keptStore.values()]).toEqual([{ v: ['Marta'], at: THEN }]);
  });
});

describe('a page that changes its own list (documents, gear, lists, members, the bell, the lineup)', () => {
  const open = (start: { list: string[]; fresh: boolean; hold?: boolean; band?: string }) =>
    renderHook((p: typeof start) => useCopyAsShown('gear', p.band ?? 'b1', p.list, { fresh: () => p.fresh, hold: p.hold }), { initialProps: start });
  beforeEach(() => keepCopy('gear', 'b1', ['Amp'], THEN));
  it('what is on screen goes in the copy, once the page has read the server', async () => {
    const { rerender } = open({ list: [], fresh: false });
    rerender({ list: ['old'], fresh: false });
    await settle();
    expect(await valueOf('gear', 'b1')).toEqual(['Amp']);
    // Another band, or read since: the list that was there is still not this copy's.
    rerender({ list: ['old'], fresh: true });
    rerender({ list: ['Amp', 'DI box'], fresh: true });
    await settle();
    expect(await readCopy('gear', 'b1')).toEqual({ value: ['Amp', 'DI box'], savedAt: THEN });
  });
  it('changed while the Undo of another is offered: the change is kept, and that one until it is really deleted', async () => {
    const { rerender, unmount } = renderHook((list: string[]) => useCopyAsShown('gear', 'b1', list, { fresh: () => true, keep: (was, now) => [...now, ...was.filter((x) => x === 'Amp')] }), { initialProps: ['Amp'] });
    rerender([]);
    rerender(['DI box']);
    unmount();
    await settle();
    expect(await valueOf('gear', 'b1')).toEqual(['DI box', 'Amp']);
  });
  it('shown before the server has answered: kept once it has', async () => {
    const list = ['Amp', 'paid'];
    const { rerender } = open({ list: ['Amp'], fresh: true });
    rerender({ list, fresh: true, hold: true });
    await settle();
    expect(await valueOf('gear', 'b1')).toEqual(['Amp']);
    rerender({ list, fresh: true });
    await settle();
    expect(await valueOf('gear', 'b1')).toEqual(['Amp', 'paid']);
  });
});
