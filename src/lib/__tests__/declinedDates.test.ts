/** App 2.0: the dates I said no to are listed for the Calendar alone; everything else goes on leaving them out. */
import { describe, expect, it } from 'vitest';
import { declinedEventsOf, declinedRowsOf } from '../declinedDates';
import { canSeeEvent } from '../eventVisibility';

const ev = (id: string, over: Record<string, unknown> = {}) => ({ id, eventId: id, band_id: 'b1', title: id, date: '2026-11-21', time: '20:00', status: 'CONFIRMED', ...over });
const answers: Record<string, string> = {};
const ctx = (over: Record<string, unknown> = {}) => ({
  userId: 'me',
  membersOf: (id: string) => (answers[id] ? [{ userId: 'me', status: answers[id] }] : []),
  isAdminOfBand: () => false,
  band: 'all',
  filter: 'ALL',
  given: {},
  ...over,
});
const ids = (list: { eventId?: string }[]) => list.map((e) => e.eventId);

describe('declinedEventsOf', () => {
  const all = [ev('no'), ev('yes'), ev('ask'), ev('off', { cancelled: true }), ev('quote', { status: 'QUOTE' }), ev('reh', { status: 'REHEARSAL', band_id: 'b2' }), ev('other')];
  Object.assign(answers, { no: 'declined', yes: 'confirmed', ask: 'pending', off: 'declined', quote: 'declined', reh: 'declined' });

  it('only what I said no to: not a canceled gig, not a quote a member may not see, not a date I am not on', () => {
    expect(ids(declinedEventsOf(all, ctx()))).toEqual(['no', 'reh']);
    expect(ids(declinedEventsOf(all, ctx({ isAdminOfBand: () => true })))).toEqual(['no', 'quote', 'reh']);
  });

  it('through the band and the type shown', () => {
    expect(ids(declinedEventsOf(all, ctx({ band: 'b2' })))).toEqual(['reh']);
    expect(ids(declinedEventsOf(all, ctx({ filter: 'GIGS' })))).toEqual(['no']);
    expect(ids(declinedEventsOf(all, ctx({ filter: 'DRAFTS' })))).toEqual([]);
  });

  it('a no just given, its Undo still open, counts at once', () => {
    expect(ids(declinedEventsOf([ev('yes')], ctx({ given: { yes: { answer: 'no', state: 'waiting', dueAt: 0 } } })))).toEqual(['yes']);
  });

  it('none of them is on my calendar for Home, search, notices and offline packs', () => {
    for (const e of declinedEventsOf(all, ctx())) expect(canSeeEvent(e, ctx())).toBe(false);
  });
});

describe('declinedRowsOf', () => {
  it('still coming, soonest first; a residency once with its next nights', () => {
    const rows = declinedRowsOf(
      [ev('late', { date: '2026-12-10' }), ev('past', { date: '2026-11-01' }), ev('n1', { seriesId: 's', date: '2026-11-26' }), ev('n2', { seriesId: 's', date: '2026-12-03' })],
      '2026-11-16',
    );
    expect(ids(rows)).toEqual(['n1', 'late']);
    expect(rows[0].seriesNext).toEqual(['2026-11-26', '2026-12-03']);
  });
});
