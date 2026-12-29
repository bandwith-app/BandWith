/**
 * 2.0: a gig, a rehearsal or a poll of another band was asked only by a pop-up. Now it
 * is a row of Home's "Your turn" with that band's name. Made-up bands (New York area).
 */
import { describe, expect, it } from 'vitest';
import { homeFirst, myOtherDates, otherBandEvents, otherBandPolls, otherBandPossible } from '../otherBands';
import { yourTurn } from '../yourTurn';
import { askKeysOf } from '../homeAsks';

const TODAY = '2026-11-16';
const ME = 'me';
const names = { b1: 'Velvet Static', b2: 'Night Owls' };
const ev = (id: string, over: Record<string, unknown> = {}) => ({
  id, band_id: 'b2', title: 'Loft Party', event_type: 'gig', status: 'confirmed', event_date: '2026-11-28', start_time: '20:00', venue_name: 'Dock Street Hall', ...over,
});
const lineups = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, [{ name: 'Me', userId: ME, status: 'pending' }, { name: 'Ana', userId: 'u2', status: 'pending' }]]));
const turn = (over: Partial<Parameters<typeof yourTurn>[0]>) => yourTurn({ today: TODAY, userId: ME, isAdmin: true, events: [], ...over });

describe('the events of the other bands', () => {
  it('are their confirmed gigs and rehearsals; not this band’s, not mine alone, not canceled, not a quote', () => {
    const list = [ev('a'), ev('b', { event_type: 'rehearsal', status: 'rehearsal' }), ev('c', { band_id: 'b1' }), ev('d', { band_id: null }), ev('e', { status: 'cancelled' }), ev('f', { status: 'tentative' }), ev('g', { band_id: 'left' })];
    expect(otherBandEvents(list, 'b1', names, TODAY).map((e) => [e.id, e.bandName])).toEqual([['a', 'Night Owls'], ['b', 'Night Owls']]);
    // No band on screen: every event is on that Home already.
    expect(otherBandEvents(list, null, names, TODAY)).toEqual([]);
  });

  it('one of last night still on past midnight stays on that night, until it ends', () => {
    const weekly = ev('w', { event_date: '2026-11-08', start_time: '22:00', end_time: '02:00', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
    const on = (h: number) => otherBandEvents([weekly], 'b1', names, new Date(2026, 10, 16, h, 30))[0].event_date;
    expect([on(0), on(3)]).toEqual(['2026-11-15', '2026-11-22']);
  });

  it('a rehearsal every week is on its next date', () => {
    const weekly = ev('w', { event_type: 'rehearsal', event_date: '2026-11-04', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
    expect(otherBandEvents([weekly], 'b1', names, TODAY)[0].event_date).toBe('2026-11-18');
  });
});

describe('their questions on Home', () => {
  it('my answer is a row with the band’s name, and no pop-up opens for it', () => {
    const items = turn({ events: [{ ...ev('mine'), band_id: 'b1' }], elsewhere: { events: [{ ...ev('a'), bandName: 'Night Owls' }], polls: [] }, lineups: lineups('mine', 'a') });
    const rows = items.filter((i) => i.kind === 'rsvp');
    expect(rows).toMatchObject([{ event: { id: 'mine' } }, { event: { id: 'a', start: '20:00', place: 'Dock Street Hall' }, bandName: 'Night Owls' }]);
    expect(rows[0]).not.toHaveProperty('bandName');
    expect(askKeysOf(items).has('event:a')).toBe(true);
    // The other musicians' answers are that band's admins' work, on that band's Home.
    expect(items.filter((i) => i.kind === 'lineup').map((i) => i.kind === 'lineup' && i.event.id)).toEqual(['mine']);
  });

  it('answered, over or already here: no second row', () => {
    const one = { ...ev('a'), bandName: 'Night Owls' };
    expect(turn({ elsewhere: { events: [one], polls: [] }, lineups: { a: [{ name: 'Me', userId: ME, status: 'confirmed' }] } })).toEqual([]);
    expect(turn({ elsewhere: { events: [{ ...one, event_date: '2026-11-01' }], polls: [] }, lineups: lineups('a') })).toEqual([]);
    expect(turn({ isAdmin: false, events: [ev('a')], elsewhere: { events: [one], polls: [] }, lineups: lineups('a') })).toHaveLength(1);
  });

  it('a poll asks for my vote with the band’s name; locking its date is that band’s work', () => {
    const poll = { id: 'p1', title: 'December rehearsal', status: 'polling', bandName: 'Night Owls', options: [{ has_voted: false, votes: [{ user_id: 'u2' }] }] };
    const items = turn({ elsewhere: { events: [], polls: [poll] } });
    expect(items).toMatchObject([{ kind: 'vote', pollId: 'p1', bandName: 'Night Owls' }]);
    expect(askKeysOf(items).has('poll:p1')).toBe(true);
    expect(turn({ elsewhere: { events: [], polls: [{ ...poll, options: [{ has_voted: true, votes: [{ user_id: ME }] }] }] } })).toEqual([]);
  });

  it('the polls are the ones their unread notices speak of', () => {
    const n = (over: Record<string, unknown>) => ({ type: 'rehearsal_poll', read: false, band_id: 'b2', data: { poll_id: 'p1' }, ...over });
    expect(otherBandPolls([n({}), n({ band_id: 'b1', data: { poll_id: 'p2' } }), n({ read: true, data: { poll_id: 'p3' } }), n({ type: 'rehearsal_proposal', data: { poll_id: 'p4' } })], 'b1')).toEqual({ p1: 'b2' });
  });

  it('a rehearsal proposed in a band I’m an admin of is my row, with its name; where I’m a member it isn’t', () => {
    const n = { type: 'rehearsal_proposal', read: false, band_id: 'b2', data: { poll_id: 'p4' } };
    expect(otherBandPolls([n], 'b1', (b) => b === 'b2')).toEqual({ p4: 'b2' });
    expect(otherBandPolls([n], 'b1', () => false)).toEqual({});
    const poll = { id: 'p4', title: 'Extra night', status: 'proposed', created_by: 'u2', bandName: 'Night Owls', options: [] };
    // Admin there, a member of the band on screen: still mine.
    const items = turn({ isAdmin: false, elsewhere: { events: [], polls: [{ ...poll, admin: true }] } });
    expect(items).toMatchObject([{ kind: 'proposal', pollId: 'p4', title: 'Extra night', bandName: 'Night Owls' }]);
    expect(askKeysOf(items).has('poll:p4')).toBe(true);
    expect(turn({ elsewhere: { events: [], polls: [{ ...poll, admin: false }] } })).toEqual([]);
    expect(turn({ elsewhere: { events: [], polls: [{ ...poll, admin: true, created_by: ME }] } })).toEqual([]);
  });

  it('a possible gig in a band I’m an admin of asks on a row with its name', () => {
    const q = ev('q', { status: 'tentative', quote_id: 'q1' });
    const list = [q, ev('d', { status: 'draft' }), ev('here', { status: 'tentative', band_id: 'b1' }), ev('sure'), ev('off', { status: 'cancelled', quote_id: 'q2' })];
    expect(otherBandPossible(list, 'b1', names, () => true).map((e) => [e.id, e.bandName])).toEqual([['q', 'Night Owls']]);
    // A member's comes as a date hold.
    expect(otherBandPossible(list, 'b1', names, () => false)).toEqual([]);
    const asked = { events: [], polls: [], possible: [{ ...q, bandName: 'Night Owls' }] };
    const items = turn({ elsewhere: asked, lineups: lineups('q') });
    expect(items).toMatchObject([{ kind: 'rsvp', possible: true, bandName: 'Night Owls', event: { id: 'q' } }]);
    expect(askKeysOf(items).has('event:q')).toBe(true);
    expect(turn({ elsewhere: asked, lineups: { q: [{ name: 'Me', userId: ME, status: 'confirmed' }] } })).toEqual([]);
  });
});

describe('my dates in the other bands, on Home (walk C3)', () => {
  const said = (status: string) => ({ a: [{ userId: ME, status }, { userId: 'u2', status: 'confirmed' }] });
  const of = (over: Record<string, unknown> = {}, lineup: Record<string, { userId: string; status?: string }[]> = said('confirmed')) => myOtherDates(otherBandEvents([ev('a', over)], 'b1', names, TODAY), lineup, ME, TODAY);

  it('the ones I said yes to, with the band; not one still asked, said no to, or run by me without playing', () => {
    expect(of()).toMatchObject([{ id: 'a', other: 'Night Owls', title: 'Loft Party', event_date: '2026-11-28', venue_name: 'Dock Street Hall' }]);
    for (const s of ['pending', 'declined']) expect(of({}, said(s))).toEqual([]);
    expect(of({}, { a: [{ userId: 'u2', status: 'confirmed' }] })).toEqual([]);
    expect(of({ event_date: '2026-11-14' })).toEqual([]);
    // Last night's may still be on: Home says until when.
    expect(of({ event_date: '2026-11-15' })).toHaveLength(1);
  });

  it('nothing of the band’s money, client or notes comes with them', () => {
    const [row] = of({ fee: 1200, deposit_amount: 300, client_name: 'Dana', client_email: 'd@example.com', quote_id: 'q', notes: 'cash at the door', custom_fields: { price: 1200 } });
    expect(JSON.stringify(row)).not.toMatch(/1200|300|Dana|d@example|"q"|cash/);
  });

  it('a weekly rehearsal is once, on its next date, opened on that date', () => {
    expect(of({ event_type: 'rehearsal', event_date: '2026-11-04', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } })).toMatchObject([{ occurrence_of: 'a', event_date: '2026-11-18', is_recurring: false }]);
  });

  it('it comes first on Home only today or tomorrow, or when this band has nothing', () => {
    const mine = { id: 'm', event_date: '2026-11-20' };
    const other = (event_date: string) => ({ id: 'o', event_date, other: 'Night Owls' });
    const first = (...rows: { id: string; event_date: string; other?: string }[]) => homeFirst(rows, TODAY).map((r) => r.id);
    expect(first(other('2026-11-16'), mine)).toEqual(['o', 'm']);
    expect(first(other('2026-11-17'), mine)).toEqual(['o', 'm']);
    expect(first(other('2026-11-18'), mine)).toEqual(['m', 'o']);
    expect(first(other('2026-11-18'))).toEqual(['o']);
  });
});
