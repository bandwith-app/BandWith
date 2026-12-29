import { describe, expect, it } from 'vitest';
import { whatChanged, type ChangeRow, type Present } from '../whatChanged';

const NOW = new Date('2026-12-22T19:00:00-05:00');
let n = 0;
const row = (type: string, data: Record<string, unknown> = {}, over: Partial<ChangeRow> = {}): ChangeRow => ({
  id: `n${++n}`, type, title: 'As it was sent', body: 'As it was sent', read: false, band_id: 'b1', created_at: '2026-12-22T18:00:00-05:00', data: { event_id: 'gig', ...data }, ...over,
});
const at = (h: number) => ({ created_at: `2026-12-22T${String(h).padStart(2, '0')}:00:00-05:00` });
const moved = (was: string, now: string, over: Partial<ChangeRow> = {}) =>
  row('event_update', { changes: ['time'], day_was: '2026-12-26', day_now: '2026-12-26', time_was: was, time_now: now }, over);
const said = (response: 'confirmed' | 'declined', over: Partial<ChangeRow> = {}, who = 'marco') =>
  row(response === 'declined' ? 'member_dropped_out' : 'event_confirmed', { response, member_user_id: who, member_name: 'Marco' }, over);

/** The gig as it is now. */
const base = () => ({
  gig: { title: 'Rooftop Session', date: '2026-12-26', time: '20:00:00', status: 'CONFIRMED', setlistId: 's1', over: false },
  answers: { marco: 'declined' } as Record<string, string>,
  myFee: 250 as number | undefined,
  paid: false,
});
const present = (over: Partial<ReturnType<typeof base>> = {}, noGig = false): Present => {
  const p = { ...base(), ...over };
  return {
    event: (id) => (id === 'gig' && !noGig ? p.gig : id === 'other' ? { ...base().gig, title: 'Wedding' } : undefined),
    answer: (_id, who) => (p.answers[who] ? { name: 'Marco R.', status: p.answers[who] } : undefined),
    mine: () => ({ fee: p.myFee, paid: p.paid }),
    member: (who) => (who === 'ana' ? 'Ana' : undefined),
  };
};
const told = (rows: ChangeRow[], p = present(), bandId: string | null = 'b1') => whatChanged(rows, { bandId, now: NOW, present: p });
const kinds = (...a: Parameters<typeof told>) => told(...a).map((c) => c.kind);

describe('only what is still true', () => {
  it('a time: said while the gig still says it, gone once it moved again', () => {
    expect(told([moved('19:00', '20:00')])[0]).toMatchObject({ kind: 'moved', eventId: 'gig', date: '2026-12-26', time: '20:00:00', title: 'Rooftop Session' });
    expect(kinds([moved('19:00', '20:00')], present({ gig: { ...base().gig, time: '21:00:00' } }))).toEqual([]);
    expect(kinds([moved('19:00', '20:00')], present({ gig: { ...base().gig, date: '2026-12-27' } }))).toEqual([]);
  });

  it('moved and put back: nothing changed', () => expect(kinds([moved('20:00', '20:00')])).toEqual([]));

  it('a time taken off counts, one that never came with its values does not', () => {
    expect(kinds([moved('19:00', '20:00', { data: { event_id: 'gig', changes: ['time'] } })])).toEqual([]);
    const off = row('event_update', { changes: ['time'], day_was: '2026-12-26', day_now: '2026-12-26', time_was: '19:00', time_now: null });
    expect(kinds([off], present({ gig: { ...base().gig, time: null as unknown as string } }))).toEqual(['moved']);
  });

  it('a no goes away once they say yes, and a yes once they say no', () => {
    expect(told([said('declined')])[0]).toMatchObject({ kind: 'out', name: 'Marco R.' });
    expect(kinds([said('declined')], present({ answers: { marco: 'confirmed' } }))).toEqual([]);
    expect(kinds([said('confirmed')], present({ answers: { marco: 'confirmed' } }))).toEqual(['in']);
    expect(kinds([said('confirmed')])).toEqual([]);
    // Taken off the gig, or a row from before that has only the name.
    expect(kinds([said('declined')], present({ answers: {} }))).toEqual([]);
    expect(kinds([row('member_dropped_out', { member_name: 'Marco' })])).toEqual([]);
  });

  it('one night of a rehearsal that repeats (355): that night, while it is still so', () => {
    const night = (answer: 'declined' | 'confirmed', day = '2026-12-29') => row(answer === 'declined' ? 'member_dropped_out' : 'event_confirmed', { kind: 'one_night', answer, occurrence_date: day, event_date: day, member_user_id: 'marco' });
    const now = (cantNights: string[]): Present => ({ ...present({ gig: { ...base().gig, date: '2026-10-06' } }), answer: () => ({ name: 'Marco R.', status: 'confirmed', cantNights }) });
    expect(told([night('declined')], now(['2026-12-29']))[0]).toMatchObject({ kind: 'out', name: 'Marco R.', night: '2026-12-29' });
    expect(told([night('declined')], now([]))).toEqual([]);
    expect(told([night('confirmed')], now([]))[0]).toMatchObject({ kind: 'in', night: '2026-12-29' });
    expect(told([night('confirmed')], now(['2026-12-29']))).toEqual([]);
    // Gone by.
    expect(told([night('declined', '2026-12-15')], now(['2026-12-15']))).toEqual([]);
    // The page above says who can't on the date it shows, not on another one.
    const list = (shown: string) => whatChanged([night('declined')], { bandId: 'b1', now: NOW, present: now(['2026-12-29']), above: { eventIds: ['gig'], kinds: ['in', 'out'], night: shown } });
    expect(list('2026-12-29')).toEqual([]);
    expect(list('2026-12-22')).toHaveLength(1);
  });

  it('my fee and my payout: while they are the ones I have', () => {
    expect(told([row('fee_changed', { new_fee: 250 })])[0]).toMatchObject({ kind: 'fee', amount: 250 });
    // In the gig's own currency.
    expect(told([row('fee_changed', { new_fee: 250 })], present({ gig: { ...base().gig, currency: 'EUR' } as ReturnType<typeof base>['gig'] }))[0]).toMatchObject({ amount: 250, currency: 'EUR' });
    expect(kinds([row('fee_changed', { new_fee: 200 })])).toEqual([]);
    expect(kinds([row('fee_changed', { new_fee: 250 })], present({ myFee: undefined }))).toEqual([]);
    expect(kinds([row('fee_changed', { kind: 'payout_sent' })])).toEqual([]);
    expect(kinds([row('fee_changed', { kind: 'payout_sent' })], present({ paid: true }))).toEqual(['paid']);
  });

  it('a payout made after the gig, or for one that was cancelled, is still told', () => {
    const sent = row('fee_changed', { kind: 'payout_sent' });
    expect(kinds([sent], present({ paid: true, gig: { ...base().gig, over: true } }))).toEqual(['paid']);
    expect(kinds([sent], present({ paid: true, gig: { ...base().gig, status: 'cancelled' } }))).toEqual(['paid']);
    expect(kinds([said('declined')], present({ gig: { ...base().gig, over: true } }))).toEqual([]);
  });

  it('asked again because it moved: told as moved, not once it is back where it was, never for a first invitation', () => {
    const again = row('event_invite', { reask: true, reask_day_was: '2026-12-26', reask_time_was: '19:00:00' });
    expect(told([again])[0]).toMatchObject({ kind: 'moved', time: '20:00:00' });
    expect(kinds([again], present({ gig: { ...base().gig, time: '19:00:00' } }))).toEqual([]);
    expect(kinds([row('event_invite')])).toEqual([]);
  });

  it('a repeating one that began in the past: the new day is told from its next date, never the first one', () => {
    const series = present({ gig: { ...base().gig, date: '2026-10-01' } });
    const move = (data: Record<string, unknown>) => row('event_update', { changes: ['date', 'time'], day_was: '2026-09-29', day_now: '2026-10-01', time_was: '19:00', time_now: '20:00', ...data });
    expect(told([move({ day_next: '2026-12-24' })], series)[0]).toMatchObject({ kind: 'moved', date: '2026-12-24', time: '20:00:00' });
    // The next date it had has gone by: "moved to 8 PM" alone would hide the new day.
    expect(kinds([move({ day_next: '2026-12-17' })], series)).toEqual([]);
    // Only the time: told alone.
    const time = told([move({ day_was: '2026-10-01', day_next: '2026-12-17' })], series)[0];
    expect(time).toMatchObject({ kind: 'moved', time: '20:00:00' });
    expect(time.date).toBeUndefined();
  });

  it('what the page says above is not said again; the line before it is', () => {
    const rows = [said('declined', at(17)), moved('19:00', '20:00', at(12))];
    const above = { eventIds: ['gig'], kinds: ['in', 'out'] as const };
    expect(whatChanged(rows, { bandId: 'b1', now: NOW, present: present(), above }).map((c) => c.kind)).toEqual(['moved']);
    expect(whatChanged(rows, { bandId: 'b1', now: NOW, present: present(), above: { ...above, eventIds: ['other'] } }).map((c) => c.kind)).toEqual(['out']);
  });

  it('a setlist: while the gig still uses it', () => {
    expect(kinds([row('setlist_updated', { setlist_id: 's1', added: 3 })])).toEqual(['setlist']);
    expect(kinds([row('setlist_updated', { setlist_id: 's2', added: 3 })])).toEqual([]);
  });

  it('confirmed and cancelled: as the gig is now', () => {
    const off = present({ gig: { ...base().gig, status: 'CANCELLED' } });
    expect(kinds([row('event_cancelled')], off)).toEqual(['cancelled']);
    expect(kinds([row('event_cancelled')])).toEqual([]);
    expect(kinds([row('event_confirmed', { gig_confirmed: true })])).toEqual(['confirmed']);
    // Nothing else is news about a gig that is off.
    expect(kinds([moved('19:00', '20:00'), said('declined'), row('event_confirmed', { gig_confirmed: true })], off)).toEqual([]);
  });

  it('a gig deleted, not read or already over: no line', () => {
    expect(kinds([moved('19:00', '20:00'), said('declined')], present({}, true))).toEqual([]);
    expect(kinds([moved('19:00', '20:00'), row('event_cancelled')], present({ gig: { ...base().gig, over: true } }))).toEqual([]);
  });

  it('who joined: while they are in the band', () => {
    expect(told([row('member_joined', { event_id: undefined, member_user_id: 'ana' })])[0]).toMatchObject({ kind: 'joined', name: 'Ana' });
    expect(kinds([row('member_joined', { event_id: undefined, member_user_id: 'gone' })])).toEqual([]);
  });

  it('what can’t be checked, or asks for something (Your turn has it), is not here', () => {
    const left = ['event_invite', 'rehearsal_poll', 'task_assigned', 'date_hold', 'quote_accepted', 'event_reminder', 'chat_message', 'song_added', 'band_files_added', 'rehearsal_notes_added', 'payment_received'].map((k) => row(k));
    expect(kinds([...left, row('event_update', { changes: ['venue'] }), row('event_update', { kind: 'answer_note' })])).toEqual([]);
    const reask = { kind: 'date_changed_declined', changes: ['time'], day_was: '2026-12-26', day_now: '2026-12-26', time_was: '19:00', time_now: '20:00' };
    expect(kinds([row('event_update', reask)])).toEqual([]);
  });
});

describe('which lines, and how many', () => {
  it('one per gig: the newest that is still true', () => {
    expect(kinds([moved('19:00', '20:00', at(10)), said('declined', at(12)), row('setlist_updated', { setlist_id: 's1' }, at(11))])).toEqual(['out']);
    // The newest is no longer true: the one before it is told.
    expect(kinds([moved('19:00', '20:00', at(10)), said('confirmed', at(12))])).toEqual(['moved']);
  });

  it('the newest three, whatever order they came in, of the last seven days', () => {
    const joined = (h: number) => row('member_joined', { event_id: undefined, member_user_id: 'ana' }, at(h));
    const other = (h: number) => row('setlist_updated', { event_id: 'other', setlist_id: 's1' }, at(h));
    const rows = [joined(9), said('declined', at(12)), other(13)];
    expect(kinds(rows)).toEqual(['setlist', 'out', 'joined']);
    expect(kinds([said('declined', { created_at: '2026-12-15T18:59:00-05:00' })])).toEqual([]);
    expect(kinds([said('declined', { created_at: '2026-12-15T19:01:00-05:00' })])).toEqual(['out']);
    expect(kinds([said('declined', { created_at: 'soon' })])).toEqual([]);
  });

  it('only this band; read or not', () => {
    expect(kinds([said('declined', { band_id: 'b2' })])).toEqual([]);
    expect(kinds([said('declined')], present(), null)).toEqual([]);
    expect(kinds([said('declined', { read: true })])).toEqual(['out']);
  });
});
