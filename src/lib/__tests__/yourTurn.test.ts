import { describe, it, expect } from 'vitest';
import { mayStillPlay, nextTurnChange, coveredKey, possibleGigs, yourTurn, type YourTurnInput } from '../yourTurn';
import { groupQuotes, quoteTurn, type QuoteSignals } from '../quoteTurn';
import type { OwingClient } from '../moneyOverview';

/**
 * Part U (U2.1): Home's "Your turn" merges what waits on the person into one
 * list, answers others wait on first, each with one action.
 */
const ME = 'u-me';
const TODAY = '2026-11-28';
const base = (over: Partial<YourTurnInput> = {}): YourTurnInput => ({
  today: TODAY,
  now: new Date(2026, 10, 28, 18),
  userId: ME,
  isAdmin: true,
  events: [],
  ...over,
});

const gig = (id: string, date: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Gig ${id}`,
  event_date: date,
  event_type: 'gig',
  status: 'confirmed',
  band_id: 'b1',
  ...extra,
});

/** A quote as the Quotes list has it: sent a while ago, for a day to come. */
type TurnQuote = NonNullable<YourTurnInput['quotes']>[number];
const quote = (id: string, extra: Partial<TurnQuote> = {}): TurnQuote => ({
  id, status: 'SENT', clientName: 'Dana Reed', eventName: 'Wedding', eventDate: '2027-06-01', validUntil: '', sentAt: '2026-11-01T10:00:00Z', depositRequired: true, depositPercentage: 30, ...extra,
});

describe('yourTurn', () => {
  it('a no to the next date of a rehearsal, the others still to answer (355): asked on the next one I can make', () => {
    const weekly = { event_type: 'rehearsal', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    const at = (cantNights: string[], rule = weekly.recurrence_rule as Record<string, unknown>) =>
      yourTurn(base({ events: [gig('r', '2026-12-01', { ...weekly, recurrence_rule: rule })], lineups: { r: [{ name: 'Me', userId: ME, status: 'pending', cantNights }] } })).filter((i) => i.kind === 'rsvp').map((i) => (i as { event: { date: string | null } }).event.date);
    expect(at([])).toEqual(['2026-12-01']);
    expect(at(['2026-12-01', '2026-12-08'])).toEqual(['2026-12-15']);
    expect(at(['2026-12-01'], { frequency: 'weekly', interval: 1, until: '2026-12-01' })).toEqual([]);
  });

  it('a gig made with no signal waits for nobody’s answer until it is sent (walk 2)', () => {
    const lineup = [{ name: 'Me', userId: ME, status: 'confirmed' }, { name: 'Gian Ferro', userId: 'u2', status: 'pending' }];
    const items = yourTurn(base({ events: [gig('offline_1', '2026-12-05'), gig('e2', '2026-12-06')], lineups: { offline_1: lineup, e2: lineup } }));
    expect(items.filter((i) => i.kind === 'lineup').map((i) => i.id)).toEqual(['lineup-e2']);
  });

  it('somebody can\'t make a gig, however far off: the admin\'s turn until a sub says yes (journeys, Dec 26)', () => {
    const lineups = { far: [{ name: 'Me', userId: ME, status: 'confirmed' }, { name: 'Gian Ferro', userId: 'u2', status: 'declined' }, { name: 'Marta Cole', userId: 'u3', status: 'confirmed' }] };
    const events = [gig('far', '2027-03-23')];
    const covered = new Set<string>();
    expect(yourTurn(base({ events, lineups, covered }))).toMatchObject([{ kind: 'out', event: { id: 'far', date: '2027-03-23' }, people: [{ userId: 'u2', name: 'Gian Ferro', me: false }] }]);
    expect(yourTurn(base({ events, lineups, covered: new Set([coveredKey('far', 'u2')]) }))).toEqual([]);
    // A sub asked and still to answer is on the row, by name (walk B6).
    const asked = new Map([[coveredKey('far', 'u2'), [{ name: 'Luca T.', maybe: false }]]]);
    expect(yourTurn(base({ events, lineups, covered, asked }))).toMatchObject([{ kind: 'out', asked: [{ name: 'Luca T.', maybe: false }], unasked: 0 }]);
    // Not read yet whether there is a sub, or not an admin: nobody is said to be missing.
    expect(yourTurn(base({ events, lineups }))).toEqual([]);
    expect(yourTurn(base({ events, lineups, covered, isAdmin: false }))).toEqual([]);
    // A rehearsal goes on without them; one gone by asks nothing.
    expect(yourTurn(base({ events: [gig('far', '2027-03-23', { event_type: 'rehearsal' })], lineups, covered }))).toEqual([]);
    expect(yourTurn(base({ events: [gig('far', '2026-11-02')], lineups, covered }))).toEqual([]);
  });

  it('is empty when nothing waits ("You\'re all caught up")', () => {
    expect(yourTurn(base())).toEqual([]);
  });

  it('an admin asked if free for a gig not confirmed yet: their own answer is their turn (hub N10)', () => {
    const jazz = gig('e4', '2026-12-12', { title: 'Jazz Club Night', status: 'tentative' });
    const waiting = { possible: [jazz, gig('e5', '2026-12-13', { status: 'tentative' })], lineups: {
      e4: [{ name: 'Me', userId: ME, status: 'pending' }, { name: 'Marcus', userId: 'u2', status: 'pending' }],
      e5: [{ name: 'Me', userId: ME, status: 'confirmed' }],
    } };
    expect(yourTurn(base(waiting))).toMatchObject([{ kind: 'rsvp', possible: true, event: { id: 'e4', title: 'Jazz Club Night', date: '2026-12-12' } }]);
    // Over, or called off: nobody waits for it any more.
    expect(yourTurn(base({ ...waiting, today: '2026-12-20', now: new Date('2026-12-20T12:00:00') }))).toEqual([]);
    expect(yourTurn(base({ ...waiting, possible: [{ ...jazz, status: 'cancelled' }] }))).toEqual([]);
    // Asked as a possible gig already (a member): once.
    expect(yourTurn(base({ ...waiting, holds: [{ eventId: 'e4', date: '2026-12-12', startTime: null, endTime: null, bandId: null, myAnswer: null }] })).map((i) => i.kind)).toEqual(['hold']);
  });

  it('a residency not confirmed yet asks once, by its first night', () => {
    const night = (id: string, date: string) => gig(id, date, { status: 'tentative', series_id: 'r1' });
    const me = [{ name: 'Me', userId: ME, status: 'pending' }];
    const items = yourTurn(base({ possible: [night('n2', '2026-12-19'), night('n1', '2026-12-12')], lineups: { n1: me, n2: me } }));
    expect(items.map((i) => i.id)).toEqual(['rsvp-n1']);
  });

  it('a gig whose quote was declined or has expired asks nobody any more, as for the members (178)', () => {
    const TODAY = '2026-12-10';
    const jazz = gig('e4', '2026-12-20', { status: 'tentative', quote_id: 'q1' });
    const left = (quote: Record<string, unknown>) => possibleGigs([jazz], [{ id: 'q1', ...quote }], TODAY).length;
    for (const status of ['draft', 'sent', 'viewed', 'negotiating', 'accepted']) expect(left({ status, valid_until: '2026-12-31' })).toBe(1);
    for (const status of ['declined', 'rejected', 'expired', 'archived', 'cancelled', 'DECLINED']) expect(left({ status })).toBe(0);
    // Its last day counts whole, and one more for another time zone.
    expect(left({ status: 'sent', valid_until: '2026-12-09' })).toBe(1);
    expect(left({ status: 'sent', valid_until: '2026-12-08' })).toBe(0);
    expect(left({ status: 'draft', valid_until: '2026-12-01' })).toBe(1);
    // Joined by the quote's own link to the gig too; another quote changes nothing.
    expect(possibleGigs([{ ...jazz, quote_id: null }], [{ id: 'q9', status: 'declined', converted_to_event_id: 'e4' }], TODAY)).toEqual([]);
    expect(possibleGigs([jazz], [{ id: 'q2', status: 'declined' }], TODAY)).toHaveLength(1);
  });

  it('orders kinds: RSVP, hold, vote, proposal, line-up, then what is past (the payout), a client to remind, practise', () => {
    const items = yourTurn(
      base({
        events: [gig('e1', '2026-12-05'), gig('e2', '2026-12-01')],
        lineups: {
          e1: [{ name: 'Me', userId: ME, status: 'pending' }],
          e2: [
            { name: 'Me', userId: ME, status: 'confirmed' },
            { name: 'Marcus', userId: 'u2', status: 'pending' },
          ],
        },
        holds: [{ eventId: 'h1', date: '2026-12-20', startTime: null, endTime: null, bandId: null, myAnswer: null }],
        payouts: [{ eventId: 'p1', title: 'Fall Fest', date: '2026-11-21', total: 1800, payouts: [1, 2, 3, 4] }],
        polls: [
          { id: 'poll1', title: 'Pick a date', status: 'polling', options: [{ has_voted: false, votes: [{ user_id: 'u2' }] }], total_members_count: 5 },
          { id: 'poll2', title: 'Idea', status: 'proposed', created_by: 'u3' },
        ],
        quotes: [quote('q1', { clientName: 'Sarah & Ben', sentAt: '2026-11-24T10:00:00Z' })],
        practise: [{ songId: 's1', title: 'Valerie', notes: [1, 2], lastDate: '2026-11-24' }],
      }),
    );
    expect(items.map((i) => i.kind)).toEqual(['rsvp', 'hold', 'vote', 'proposal', 'lineup', 'payout', 'quote', 'practise']);
    const payout = items.find((i) => i.kind === 'payout');
    expect(payout).toMatchObject({ total: 1800, people: 4, title: 'Fall Fest' });
    const lineup = items.find((i) => i.kind === 'lineup');
    expect(lineup).toMatchObject({ pending: ['Marcus'] });
    const vote = items.find((i) => i.kind === 'vote');
    expect(vote).toMatchObject({ voted: 1, invited: 5 });
    expect(items.find((i) => i.kind === 'quote')).toMatchObject({ turn: { step: 'remind' }, client: 'Sarah & Ben' });
  });

  it('what is about a date two days away or less is first, the nearest on top (walk B)', () => {
    const me = (status: string) => [{ name: 'Me', userId: ME, status }, { name: 'Marcus', userId: 'u2', status: 'pending' }];
    const items = yourTurn(base({
      events: [gig('far', '2026-12-05'), gig('tomorrow', '2026-11-29', { event_type: 'rehearsal' }), gig('today', '2026-11-28'), gig('two', '2026-11-30')],
      lineups: { far: me('pending'), tomorrow: me('confirmed'), today: me('confirmed'), two: me('pending') },
      holds: [{ eventId: 'h1', date: '2026-12-01', startTime: null, endTime: null, bandId: null, myAnswer: null }],
      todos: [{ id: 't1', event_id: 'far', title: 'Rent the van', due_date: '2026-11-29', event: { title: 'Gig far', date: '2026-12-05', type: 'gig', status: 'confirmed' } }],
    }));
    // Today's and tomorrow's line-up before an answer about next week. Three days away, or a to-do not due today: as the kinds go.
    expect(items.map((i) => i.id)).toEqual(['lineup-today', 'lineup-tomorrow', 'rsvp-two', 'lineup-two', 'rsvp-far', 'hold-h1', 'todo-far', 'lineup-far']);
  });

  it('a client waiting for an answer is before a to-do not due today; a late to-do before tomorrow\'s (walk 2)', () => {
    const task = (id: string, due_date: string | null, date = '2026-12-12') => ({ id, event_id: `g-${id}`, title: id, due_date, event: { title: `Gig ${id}`, date, type: 'gig', status: 'confirmed' } });
    const items = yourTurn(base({
      quotes: [quote('ask', { status: 'NEGOTIATING', eventDate: '2027-02-20' })],
      quoteSignals: { ask: { question: 'Could you add a DJ set?' } } as never,
      todos: [task('tomorrow', '2026-11-29'), task('late', '2026-11-20'), task('today', '2026-11-28'), task('tonight', null, '2026-11-28'), task('someday', null)],
    }));
    expect(items.map((i) => i.id)).toEqual(['todo-g-today', 'todo-g-tonight', 'quote-ask', 'todo-g-late', 'todo-g-tomorrow', 'todo-g-someday']);
  });

  it('songs members suggested are one row, for admins only', () => {
    expect(yourTurn(base({ suggestions: 3 }))).toMatchObject([{ kind: 'suggestions', count: 3 }]);
    expect(yourTurn(base({ suggestions: 0 }))).toEqual([]);
    expect(yourTurn(base({ suggestions: 3, isAdmin: false }))).toEqual([]);
  });

  it('within a kind, the sooner date first', () => {
    const items = yourTurn(
      base({
        events: [gig('late', '2026-12-20'), gig('soon', '2026-12-01')],
        lineups: { late: [{ name: 'Me', userId: ME, status: 'pending' }], soon: [{ name: 'Me', userId: ME, status: 'pending' }] },
      }),
    );
    expect(items.map((i) => i.id)).toEqual(['rsvp-soon', 'rsvp-late']);
  });

  it('answered holds, voted polls and past or cancelled events are not listed', () => {
    const items = yourTurn(
      base({
        events: [gig('past', '2026-11-01'), gig('off', '2026-12-01', { status: 'cancelled' })],
        lineups: { past: [{ name: 'Me', userId: ME, status: 'pending' }], off: [{ name: 'Me', userId: ME, status: 'pending' }] },
        holds: [{ eventId: 'h1', date: '2026-12-20', startTime: null, endTime: null, bandId: null, myAnswer: 'free' }],
        polls: [{ id: 'p', status: 'polling', options: [{ has_voted: true }] }],
      }),
    );
    expect(items).toEqual([]);
  });

  it('a repeating rehearsal asks once, not once per date', () => {
    const items = yourTurn(
      base({
        events: [
          { id: 'r1', title: 'Rehearsal', event_date: '2026-12-01', event_type: 'rehearsal', band_id: 'b1' },
          { id: 'r1-occ-2026-12-08', occurrence_of: 'r1', title: 'Rehearsal', event_date: '2026-12-08', event_type: 'rehearsal', band_id: 'b1' },
        ],
        lineups: { r1: [{ name: 'Me', userId: ME, status: 'pending' }] },
      }),
    );
    expect(items.map((i) => i.id)).toEqual(['rsvp-r1']);
  });

  it('members see only their own things: no line-ups, quotes or proposals', () => {
    const items = yourTurn(
      base({
        isAdmin: false,
        events: [gig('e2', '2026-12-01')],
        lineups: { e2: [{ name: 'Marcus', userId: 'u2', status: 'pending' }] },
        polls: [{ id: 'poll2', status: 'proposed', created_by: 'u3' }],
        quotes: [quote('q1')],
      }),
    );
    expect(items).toEqual([]);
  });

  it('a poll the person is not invited to is not theirs to vote on', () => {
    const items = yourTurn(
      base({
        polls: [{ id: 'p', status: 'polling', invited_user_ids: ['u2'], options: [{ has_voted: false }] }],
        canVote: (p) => !p.invited_user_ids?.length || p.invited_user_ids.includes(ME),
      }),
    );
    expect(items).toEqual([]);
  });

  // UX audit 12-15 (A-2): the Duo's Band desk shows this list, and the admin locks a poll from it.
  it('admin: a poll with votes and nothing left to vote is theirs to lock in', () => {
    const polls = [
      { id: 'p1', title: 'Extra rehearsal', status: 'polling', invited_user_ids: ['u2', 'u3'], options: [{ has_voted: false, votes: [{ user_id: 'u2' }] }] },
      { id: 'p2', title: 'Voted', status: 'polling', options: [{ has_voted: true, votes: [{ user_id: ME }, { user_id: 'u2' }] }], total_members_count: 4 },
      { id: 'p3', title: 'No votes yet', status: 'polling', invited_user_ids: ['u2'], options: [{ has_voted: false, votes: [] }] },
    ];
    const canVote = (p: { invited_user_ids?: string[] | null }) => !p.invited_user_ids?.length || p.invited_user_ids.includes(ME);
    const admin = yourTurn(base({ polls, canVote }));
    expect(admin.map((i) => [i.kind, 'pollId' in i ? i.pollId : ''])).toEqual([
      ['lock', 'p1'],
      ['lock', 'p2'],
    ]);
    expect(admin[0]).toMatchObject({ title: 'Extra rehearsal', voted: 1, invited: 2 });
    expect(yourTurn(base({ isAdmin: false, polls, canVote }))).toEqual([]);
  });

  it('line-ups wait only inside the window (14 days) and never for personal gigs', () => {
    const items = yourTurn(
      base({
        events: [gig('far', '2027-01-30'), gig('mine', '2026-12-02', { band_id: null })],
        lineups: { far: [{ name: 'A', userId: 'a', status: 'pending' }], mine: [{ name: 'B', userId: 'b', status: 'pending' }] },
      }),
    );
    expect(items).toEqual([]);
  });

  // Dec 26: a quote whose gig has another day was "Your turn" in Quotes and nowhere on Home. One rule for both now.
  describe('quotes: the Quotes list and Home agree', () => {
    const s0: QuoteSignals = { question: null, replied: false, viewedAt: null, changed: false, newClient: false, linkOff: false, toldAt: '2026-11-27T10:00:00Z', gig: 'none', gigDate: null, depositReceived: null, balanceAsked: false, paid: false };
    const list = [
      quote('no_gig', { status: 'ACCEPTED' }),
      quote('gig_waiting', { status: 'ACCEPTED' }),
      quote('question', { status: 'NEGOTIATING' }),
      quote('expired', { validUntil: '2026-11-01' }),
      quote('new_client'),
      quote('link_off'),
      quote('gig_apart'),
      quote('changed'),
      quote('balance_due', { status: 'ACCEPTED', eventDate: '2026-11-20' }),
      // Not the band's turn.
      quote('draft', { status: 'DRAFT' }),
      quote('sent'),
      quote('booked', { status: 'ACCEPTED' }),
      quote('balance_asked', { status: 'ACCEPTED', eventDate: '2026-11-20' }),
      quote('past', { eventDate: '2026-01-01' }),
      quote('declined', { status: 'DECLINED' }),
    ];
    const signals: Record<string, QuoteSignals> = {
      no_gig: s0,
      gig_waiting: { ...s0, gig: 'pending' },
      question: { ...s0, question: 'Can you play until midnight?' },
      expired: s0,
      new_client: { ...s0, newClient: true },
      link_off: { ...s0, linkOff: true },
      gig_apart: { ...s0, gigApart: true },
      changed: { ...s0, changed: true },
      balance_due: { ...s0, gig: 'confirmed' },
      sent: s0,
      booked: { ...s0, gig: 'confirmed', depositReceived: true },
      balance_asked: { ...s0, gig: 'confirmed', balanceAsked: true },
      past: { ...s0, question: 'Hello?' },
    };
    const rows = (over: Partial<YourTurnInput> = {}) => yourTurn(base({ quotes: list, quoteSignals: signals, ...over })).filter((i) => i.kind === 'quote');

    it('every state that is the band’s turn there has its row here, and no other', () => {
      const there = groupQuotes(list, signals, TODAY).find((g) => g.group === 'turn')!.rows.map((r) => r.turn.state).sort();
      expect(there).toEqual(['balance_due', 'changed', 'expired', 'gig_apart', 'gig_waiting', 'link_off', 'new_client', 'no_gig', 'question']);
      expect(rows().map((i) => i.turn.state).sort()).toEqual(there);
      expect(rows().map((i) => i.quoteId).sort()).toEqual(there);
    });

    it('the same step as its button there; members see none', () => {
      for (const i of rows()) expect(i.turn).toEqual(quoteTurn(list.find((q) => q.id === i.quoteId)!, signals[i.quoteId], TODAY));
      expect(rows({ isAdmin: false })).toEqual([]);
    });

    it('the gig to make first, then the client who asked, what a client can’t answer, the balance', () => {
expect(rows().map((i) => i.turn.state)).toEqual(['no_gig', 'gig_waiting', 'question', 'expired', 'new_client', 'link_off', 'gig_apart', 'changed', 'balance_due']);
    });

    it('a balance to ask again at another price has its row before the gig too', () => {
      const got = rows({ quotes: [quote('again', { status: 'ACCEPTED' })], quoteSignals: { again: { ...s0, gig: 'confirmed', balanceAgain: true } } });
      expect(got.map((i) => i.turn)).toEqual([{ group: 'turn', state: 'balance_again', step: 'balance' }]);
    });

    it('a client who said nothing for 3 days: the list’s reminder, last; not before, nor once the date is gone', () => {
      const quiet = [quote('fresh', { sentAt: '2026-11-27T10:00:00Z' }), quote('old', { sentAt: '2026-11-20T10:00:00Z' }), quote('gone', { eventDate: '2026-11-10' })];
      const got = yourTurn(base({ quotes: quiet }));
      expect(got).toMatchObject([{ id: 'quote-old', turn: { state: 'sent', step: 'remind' } }]);
    });

    it('a balance is said once: its quote’s row has the amount, the other clients stay in theirs', () => {
      const owes = (eventId: string, quoteId: string | null) => ({ eventId, quoteId, client: eventId, title: '', gigDate: '2026-11-20', due: 900, currency: null, dueDate: null, state: 'collect', late: false, since: '2026-11-20', daysLate: 0, asked: false, invoice: null }) as OwingClient;
      const got = yourTurn(base({ quotes: list, quoteSignals: signals, owing: [owes('g1', 'balance_due'), owes('g2', null)] }));
      expect(got.find((i) => i.kind === 'quote' && i.quoteId === 'balance_due')).toMatchObject({ owed: { eventId: 'g1', due: 900 } });
      expect(got.filter((i) => i.kind === 'owing')).toMatchObject([{ client: { eventId: 'g2' }, others: [] }]);
    });

    it('a price raised after it was paid, the gig played: once too, on its quote’s row', () => {
      const rest = { eventId: 'g3', quoteId: 'raised', client: 'Rachel Kim', title: '', gigDate: '2026-11-20', due: 150, currency: null, dueDate: null, state: 'collect', rest: true, late: false, since: '2026-11-20', daysLate: 0, asked: false, invoice: null } as unknown as OwingClient;
      const got = yourTurn(base({
        quotes: [quote('raised', { status: 'ACCEPTED', eventDate: '2026-11-20' })],
        quoteSignals: { raised: { ...s0, gig: 'confirmed', paid: true, gap: { owed: 150, unsettled: false } as unknown as QuoteSignals['gap'] } },
        owing: [rest],
      }));
      expect(got).toMatchObject([{ kind: 'quote', turn: { state: 'rest_due', step: 'balance' }, owed: { due: 150 } }]);
    });

    // Dec 26: a band that never marked a gig as paid had a row for each on Home, above the dates to answer.
    describe('a band with years of quotes', () => {
      const ago = (n: number) => new Date(Date.UTC(2026, 10, 28 - n)).toISOString().slice(0, 10);
      const played = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, on: ago(1 + i * 5) }));
      const due = (id: string, on: string, amount: number, eventId = `e-${id}`) => ({ eventId, quoteId: id, client: id, title: '', gigDate: on, due: amount, currency: null, dueDate: null, state: 'collect', late: false, since: on, daysLate: 0, asked: false, invoice: null }) as OwingClient;
      const money = played.map((p, i) => due(p.id, p.on, 100 + i)).reverse();
      const years = (over: Partial<YourTurnInput> = {}) =>
        yourTurn(base({
          quotes: played.map((p) => quote(p.id, { status: 'ACCEPTED', eventDate: p.on })),
          quoteSignals: Object.fromEntries(played.map((p) => [p.id, { ...s0, gig: 'confirmed' as const, gigDate: p.on }])),
          owing: money,
          ...over,
        }));
      const sum = (cs: (OwingClient | null)[]) => cs.reduce((n, c) => n + (c?.due ?? 0), 0);

      it('thirty gigs never marked paid: the three newest have their row, the others are the clients’ one, and no money is left out', () => {
        const got = years();
        expect(got.map((i) => i.id)).toEqual(['quote-p0', 'quote-p1', 'quote-p2', 'owing-client']);
        const rows = got.flatMap((i) => (i.kind === 'quote' ? [i.owed] : []));
        const [owing] = got.flatMap((i) => (i.kind === 'owing' ? [i] : []));
        // The longest waiting speaks for them, as in Money.
        expect(owing).toMatchObject({ client: { client: 'p29' }, others: { length: 26 } });
        expect(sum([...rows, owing.client, ...owing.others])).toBe(sum(money));
      });

      it('none in the last 60 days: only the clients’ row, with all of them', () => {
        const old = played.filter((p) => p.on < ago(60));
        const got = years({ quotes: old.map((p) => quote(p.id, { status: 'ACCEPTED', eventDate: p.on })), owing: money.filter((c) => old.some((p) => p.id === c.quoteId)) });
        expect(got).toMatchObject([{ kind: 'owing', others: { length: old.length - 1 } }]);
      });

      it('two gigs of one quote: the one on its row is not said twice, the other is not lost', () => {
        const got = years({ quotes: [quote('p0', { status: 'ACCEPTED', eventDate: ago(1), convertedToEventId: 'e2' })], owing: [due('p0', ago(8), 700, 'e1'), due('p0', ago(1), 900, 'e2')] });
        expect(got).toMatchObject([{ kind: 'quote', owed: { eventId: 'e2', due: 900 } }, { kind: 'owing', client: { eventId: 'e1', due: 700 }, others: [] }]);
      });

      it('a price to settle keeps its row: what is due on it isn’t known, so the clients’ one can’t count it', () => {
        const got = years({ quoteSignals: { ...Object.fromEntries(played.map((p) => [p.id, { ...s0, gig: 'confirmed' as const, gigDate: p.on }])), p9: { ...s0, gig: 'confirmed', gigDate: ago(46), paid: true, gap: { owed: 0, unsettled: true } as unknown as QuoteSignals['gap'] } }, owing: money.filter((c) => c.quoteId !== 'p9') });
        expect(got.map((i) => i.id)).toEqual(['quote-p0', 'quote-p1', 'quote-p9', 'owing-client']);
      });

      const gigsOf = (over: Record<string, Partial<QuoteSignals>>) => Object.fromEntries(played.map((p) => [p.id, { ...s0, gig: 'confirmed' as const, gigDate: p.on, ...over[p.id] }]));
      const toSettle = { paid: true, gap: { owed: 0, unsettled: true } as unknown as QuoteSignals['gap'] };

      it('more than three to settle: the clients’ row says how many more, the old ones too; with no client in it they keep their own', () => {
        const some = ['p1', 'p2', 'p3', 'p4', 'p20'];
        const over = Object.fromEntries(some.map((id) => [id, toSettle]));
        const got = years({ quoteSignals: gigsOf(over), owing: money.filter((c) => !some.includes(c.quoteId!)) });
        expect(got.map((i) => i.id)).toEqual(['quote-p1', 'quote-p2', 'quote-p3', 'owing-client']);
        expect(got[3]).toMatchObject({ unsettled: 2 });
        const alone = years({ quotes: ['p1', 'p2', 'p3', 'p4'].map((id) => quote(id, { status: 'ACCEPTED', eventDate: played.find((p) => p.id === id)!.on })), quoteSignals: gigsOf(over), owing: [] });
        expect(alone.map((i) => i.id)).toEqual(['quote-p1', 'quote-p2', 'quote-p3', 'quote-p4']);
      });

      it('the clients’ row comes right after the balances, and before all that is past when somebody is late', () => {
        const payouts = [1, 9, 40].map((n) => ({ eventId: `pay${n}`, title: 'Fall Fest', date: ago(n), total: 400, payouts: [1] }));
        expect(years({ payouts }).map((i) => i.id)).toEqual(['payout-pay1', 'quote-p0', 'quote-p1', 'payout-pay9', 'quote-p2', 'owing-client', 'payout-pay40']);
        const late = [...money, { ...due('someone', ago(50), 80), state: 'late', late: true, daysLate: 20, dueDate: ago(20), since: ago(20), asked: true } as OwingClient];
        expect(years({ payouts, owing: late, events: [gig('today', TODAY)], lineups: { today: [{ name: 'Me', userId: ME, status: 'pending' }] } }).map((i) => i.id).slice(0, 3)).toEqual(['rsvp-today', 'owing-client', 'payout-pay1']);
      });

      it('no balance of its own: the clients’ row is the first of what is past, not behind newer pay', () => {
        const payouts = [3, 4, 5, 6, 7].map((n) => ({ eventId: `pay${n}`, title: 'Fall Fest', date: ago(n), total: 100, payouts: [1] }));
        const got = yourTurn(base({ payouts, owing: [due('old', ago(120), 500)], events: [gig('today', TODAY)], lineups: { today: [{ name: 'Me', userId: ME, status: 'pending' }] }, suggestions: 1 }));
        expect(got.map((i) => i.id)).toEqual(['rsvp-today', 'owing-client', 'payout-pay3', 'payout-pay4', 'payout-pay5', 'payout-pay6', 'payout-pay7', 'suggestions']);
      });

      it('a price to settle waits for an answer however old the gig is, with no client owing too', () => {
        const old = (n: number) => yourTurn(base({ quotes: [quote('n', { status: 'ACCEPTED', eventDate: ago(n) })], quoteSignals: { n: { ...s0, gig: 'confirmed', gigDate: ago(n), ...toSettle } } }));
        for (const n of [60, 61, 400]) expect(old(n)).toMatchObject([{ kind: 'quote', turn: { state: 'not_settled' } }]);
      });

      it('last night’s gig with no quote: its money as soon as it ended; until that is known, the pay that waits for it', () => {
        const owing = [{ ...due('k', ago(1), 500, 'ek'), quoteId: null }];
        const payouts = [{ eventId: 'ek', title: 'k', date: ago(1), total: 100, payouts: [1], locked: true }];
        const at = (h: number, lastNight: YourTurnInput['events']) => yourTurn(base({ now: new Date(2026, 10, 28, h), owing, payouts, lastNight })).map((i) => i.kind);
        expect(at(0, [gig('ek', ago(1), { start_time: '20:00:00', end_time: '23:00:00' })])).toEqual(['owing']);
        expect(at(9, [gig('ek', ago(1), { start_time: '22:00:00', end_time: '02:00:00' })])).toEqual(['owing']);
        // Nobody wrote when it ended.
        expect(at(9, [gig('ek', ago(1))])).toEqual(['payout']);
        expect(at(12, [gig('ek', ago(1))])).toEqual(['owing']);
        const input = (h: number) => ({ now: new Date(2026, 10, 28, h), events: [], lastNight: [gig('ek', ago(1))] });
        expect(mayStillPlay(owing[0], input(9))).toBe(true);
        expect(mayStillPlay(owing[0], input(12))).toBe(false);
      });

      it('a gig that repeats is owed since its first night: the morning after a later one its money doesn’t wait', () => {
        const owing = [{ ...due('k', ago(15), 500, 'ek'), quoteId: null }];
        const night = (over: Record<string, unknown>) => [gig('ek', ago(1), over)];
        for (const lastNight of [undefined, night({}), night({ start_time: '20:00:00', end_time: '23:00:00' })]) {
          expect(yourTurn(base({ now: new Date(2026, 10, 28, 9), owing, lastNight })).map((i) => i.kind)).toEqual(['owing']);
        }
      });

      it('when the list changes by itself: a show that ends, noon after one with no hours, midnight', () => {
        const at = (h: number, m = 0, d = 28) => new Date(2026, 10, d, h, m);
        const last = gig('ek', ago(1), { start_time: '21:00:00', end_time: '01:30:00' });
        const owing = [{ ...due('k', ago(1), 500, 'ek'), quoteId: null }];
        expect(nextTurnChange(at(0, 10), { events: [], lastNight: [last], owing })).toEqual(at(1, 30));
        expect(nextTurnChange(at(1, 30), { events: [], lastNight: [last], owing })).toEqual(at(0, 0, 29));
        expect(nextTurnChange(at(9), { events: [], lastNight: [gig('ek', ago(1))], owing })).toEqual(at(12));
        expect(nextTurnChange(at(9), { events: [] })).toEqual(at(0, 0, 29));
        const quotes = [quote('n', { status: 'ACCEPTED', eventDate: ago(1), eventTimeStart: '22:00', eventTimeEnd: '02:00' })];
        expect(nextTurnChange(at(0, 10), { events: [], quotes })).toEqual(at(2));
      });

      it('still on after midnight: not "played" until it ends, or until noon with no end time', () => {
        const at = (now: Date, times: Partial<QuoteSignals>, owing: OwingClient[] = [due('a', ago(1), 500)]) =>
          yourTurn(base({ now, quotes: [quote('a', { status: 'ACCEPTED', eventDate: ago(1) })], quoteSignals: { a: { ...s0, gig: 'confirmed', gigDate: ago(1), ...times } }, owing })).map((i) => i.kind);
        const ends = { gigStart: '22:00:00', gigEnd: '01:30:00' };
        const today = (h: number, m = 0) => new Date(2026, 10, 28, h, m);
        // Nor in the clients' row, which has it from the money.
        expect(at(today(0, 30), ends)).toEqual([]);
        expect(at(today(1, 30), ends)).toEqual(['quote']);
        expect(at(today(0, 10), { gigStart: '19:00:00', gigEnd: '23:00:00' })).toEqual(['quote']);
        expect(at(today(11, 59), {})).toEqual([]);
        expect(at(today(12), {})).toEqual(['quote']);
        // Late on a due date is late whatever the hour.
        expect(at(today(0, 30), ends, [{ ...due('b', ago(1), 500), state: 'late', late: true } as OwingClient])).toEqual(['owing']);
      });

      it('accepted with no gig, or not confirmed, for a day over 60 days ago: only in Quotes', () => {
        const at = (state: 'none' | 'pending', on: string) => yourTurn(base({ quotes: [quote('a', { status: 'ACCEPTED', eventDate: on })], quoteSignals: { a: { ...s0, gig: state } } })).length;
        expect([at('none', ago(61)), at('pending', ago(61)), at('none', ago(60)), at('pending', ago(60)), at('none', '2027-06-01')]).toEqual([0, 0, 1, 1, 1]);
        expect(yourTurn(base({ accepted: [{ quoteId: 'z', date: ago(61) }, { quoteId: 'y', date: ago(2) }] })).map((i) => i.id)).toEqual(['quote-y']);
      });

      it('with no day: until nobody has touched it for 60 days', () => {
        const at = (extra: Partial<TurnQuote>, sig: Partial<QuoteSignals> = {}) => yourTurn(base({ quotes: [quote('a', { eventDate: '', sentAt: `${ago(90)}T10:00:00Z`, ...extra })], quoteSignals: { a: { ...s0, toldAt: null, ...sig } } })).length;
        const no = { status: 'ACCEPTED' as const };
        const expired = { validUntil: ago(80) };
        for (const q of [no, expired]) {
          expect(at({ ...q, updatedAt: `${ago(70)}T10:00:00Z` })).toBe(0);
          expect(at({ ...q, updatedAt: `${ago(5)}T10:00:00Z` })).toBe(1);
          expect(at({ ...q, updatedAt: `${ago(70)}T10:00:00Z` }, { toldAt: `${ago(9)}T10:00:00Z` })).toBe(1);
          // Never on a guess.
          expect(at({ ...q, sentAt: undefined })).toBe(1);
        }
        // A quote that never runs out, sent long ago: no reminder for ever. With an end it goes on until then.
        expect(at({ updatedAt: `${ago(70)}T10:00:00Z` })).toBe(0);
        expect(at({ updatedAt: `${ago(20)}T10:00:00Z` })).toBe(1);
        expect(at({ updatedAt: `${ago(70)}T10:00:00Z`, validUntil: '2027-03-01' })).toBe(1);
        expect(at({ status: 'NEGOTIATING', updatedAt: `${ago(70)}T10:00:00Z` }, { question: 'Any news?' })).toBe(1);
      });

      it('what is past is below what is for today or the days to come, the newest first', () => {
        const got = yourTurn(base({
          quotes: [quote('old', { status: 'ACCEPTED', eventDate: ago(30) }), quote('new', { status: 'ACCEPTED', eventDate: ago(3) }), quote('ahead', { status: 'ACCEPTED' }), quote('played', { status: 'ACCEPTED', eventDate: ago(10) }), quote('quiet')],
          quoteSignals: { old: s0, new: s0, ahead: s0, played: { ...s0, gig: 'confirmed', gigDate: ago(10) }, quiet: { ...s0, toldAt: `${ago(9)}T10:00:00Z` } },
          events: [gig('today', TODAY)],
          lineups: { today: [{ name: 'Me', userId: ME, status: 'pending' }] },
          polls: [{ id: 'v', title: 'Dates', status: 'polling', options: [{ has_voted: false }] }],
          payouts: [{ eventId: 'pay', title: 'Fall Fest', date: ago(7), total: 400, payouts: [1] }],
          owing: [due('someone', ago(400), 50)],
        }));
        // Today's first (walk B, Dec 27), then as the kinds go.
        expect(got.map((i) => i.id)).toEqual(['rsvp-today', 'quote-ahead', 'vote-v', 'quote-new', 'payout-pay', 'quote-played', 'owing-client', 'quote-old', 'quote-quiet']);
      });
    });

    it('an acceptance told by the server before the list knows: one row, with the same words, and none once the gig is made', () => {
      const accepted = [{ quoteId: 'q9', eventId: 'e9', client: 'Emma', title: 'Wedding', date: '2027-06-01' }];
      const stillSent = [quote('q9')];
      expect(yourTurn(base({ quotes: stillSent, accepted }))).toMatchObject([{ kind: 'quote', quoteId: 'q9', turn: { state: 'gig_waiting', step: 'gig' } }]);
      expect(yourTurn(base({ quotes: [], accepted }))).toHaveLength(1);
      // Read since: the list decides.
      expect(yourTurn(base({ quotes: [quote('q9', { status: 'ACCEPTED' })], quoteSignals: { q9: signals.booked }, accepted }))).toEqual([]);
    });
  });

  describe('residencies (250)', () => {
    // Every Fri & Sat at the Blue Note from Dec 4; I'm invited to all nights.
    const nights = ['2026-12-04', '2026-12-05', '2026-12-11', '2026-12-12'].map((d, i) =>
      gig(`n${i + 1}`, d, { series_id: 's1', venue_name: 'Blue Note', title: 'Blue Note' }),
    );
    const pendingFor = (who: string) =>
      Object.fromEntries(nights.map((n) => [n.id, [{ name: 'Leo Drums', userId: who, status: 'pending' }]]));

    it('a member is asked once for the whole residency, from its first night', () => {
      const items = yourTurn(base({ isAdmin: false, events: [...nights, gig('e9', '2026-12-06')], lineups: { ...pendingFor(ME), e9: [{ name: 'Me', userId: ME, status: 'pending' }] } }));
      expect(items.filter((i) => i.kind === 'rsvp').map((i) => i.id)).toEqual(['rsvp-n1', 'rsvp-e9']);
      const first = items[0];
      expect(first.kind === 'rsvp' && first.event.seriesId).toBe('s1');
    });

    it('admins see one "hasn\'t answered" row per residency', () => {
      const items = yourTurn(base({ events: nights, lineups: pendingFor('u-leo') }));
      expect(items.filter((i) => i.kind === 'lineup').map((i) => i.id)).toEqual(['lineup-n1']);
    });

    it('admins are asked to extend from 14 days before the last night', () => {
      const early = yourTurn(base({ today: '2026-11-27', events: nights }));
      expect(early.some((i) => i.kind === 'residency_end')).toBe(false);
      const items = yourTurn(base({ today: '2026-11-28', events: nights }));
      expect(items.filter((i) => i.kind === 'residency_end')).toEqual([
        { kind: 'residency_end', id: 'residency-end-s1', seriesId: 's1', title: 'Blue Note', last: '2026-12-12', days: 14, sortKey: '2026-12-12' },
      ]);
      expect(yourTurn(base({ isAdmin: false, events: nights })).some((i) => i.kind === 'residency_end')).toBe(false);
    });
  });
});

describe('"None of these work" is an answer (Codex audit 12-17 #10)', () => {
  const poll = {
    id: 'p',
    title: 'Next rehearsal',
    status: 'polling',
    invited_user_ids: [ME, 'u2', 'u3'],
    options: [{ has_voted: false, votes: [{ user_id: 'u2' }] }],
    declined_all: true,
    unavailable: [{ user_id: ME }],
  };
  it('an admin who said none work is offered Lock in, not asked to vote', () => {
    const items = yourTurn(base({ polls: [poll] }));
    expect(items.some((i) => i.kind === 'vote')).toBe(false);
    expect(items.find((i) => i.kind === 'lock')).toMatchObject({ pollId: 'p', voted: 2, invited: 3 });
  });
  it('a member who said none work has nothing left to do', () => {
    expect(yourTurn(base({ isAdmin: false, polls: [poll] }))).toEqual([]);
  });
});

describe('somebody waits for an answer: not among what is past (Dec 26)', () => {
  const awaiting = (over: Record<string, unknown>) => [{ eventId: 'e1', userId: 'u2', name: 'Marcus', title: 'Fall Fest', date: '2026-11-07', fee: 200, paidAt: '2026-11-10T10:00:00Z', overdue: true, ...over }] as never;
  const polls = [{ id: 'v', title: 'Dates', status: 'polling', options: [{ has_voted: false }] }];
  it('the pay that hasn’t arrived, and "Did you receive it?"', () => {
    expect(yourTurn(base({ polls, awaiting: awaiting({ flaggedAt: '2026-11-12T10:00:00Z' }) })).map((i) => i.kind)).toEqual(['notArrived', 'vote']);
    expect(yourTurn(base({ polls, isAdmin: false, awaiting: awaiting({ userId: ME }) })).map((i) => i.kind)).toEqual(['received', 'vote']);
  });
  it('a to-do due today for last night’s gig is today’s; one whose day has gone by isn’t', () => {
    const mine = (id: string, due_date: string) => ({ id, event_id: id, title: 'Send the invoice', due_date, event: { title: 'Fall Fest', date: '2026-11-20', type: 'gig', status: 'confirmed' } });
    const items = yourTurn(base({ todos: [mine('now', TODAY), mine('old', '2026-11-24')], payouts: [{ eventId: 'p1', date: '2026-11-26', total: 100, payouts: [1] }], events: [gig('next', '2026-12-01')], lineups: { next: [{ name: 'Marcus', userId: 'u2', status: 'pending' }] } }));
    expect(items.map((i) => i.id)).toEqual(['todo-now', 'lineup-next', 'payout-p1', 'todo-old']);
  });
});

describe('to-dos given to me (owner, Dec 22)', () => {
  const todo = (id: string, event_id: string, more: Record<string, unknown> = {}) => ({ id, event_id, title: `To do ${id}`, ...more });
  const todoRows = (over: Partial<YourTurnInput>) => yourTurn(base(over)).filter((i) => i.kind === 'todo');

  it('several on one gig are one row, with the Required one to light; the sooner gig first', () => {
    const rows = todoRows({
      events: [gig('late', '2026-12-20'), gig('soon', '2026-12-01')],
      todos: [todo('1', 'late', { due_date: '2026-12-18' }), todo('2', 'soon'), todo('3', 'soon', { required: true }), todo('4', 'soon')],
    });
    expect(rows).toMatchObject([
      { id: 'todo-soon', count: 3, first: { id: '3' }, event: { id: 'soon', title: 'Gig soon', type: 'gig' } },
      { id: 'todo-late', count: 1, first: { id: '1', title: 'To do 1', due: '2026-12-18' } },
    ]);
  });

  it('what is due first is on top: a late one before a sooner gig', () => {
    const rows = todoRows({
      events: [gig('soon', '2026-12-01'), gig('later', '2026-12-10')],
      todos: [todo('1', 'soon', { due_date: '2026-12-03' }), todo('2', 'later'), todo('3', 'later', { due_date: '2026-11-20' })],
    });
    expect(rows.map((r) => r.id)).toEqual(['todo-later', 'todo-soon']);
    expect(rows).toMatchObject([{ count: 2, late: '2026-11-20' }, { count: 1, late: null }]);
  });

  it('below every invitation and answer still due, above what an admin follows up', () => {
    const items = yourTurn(base({
      events: [gig('e1', '2026-12-05'), gig('e2', '2026-12-01')],
      lineups: {
        e1: [{ name: 'Me', userId: ME, status: 'pending' }],
        e2: [{ name: 'Marcus', userId: 'u2', status: 'pending' }],
      },
      holds: [{ eventId: 'h1', date: '2026-12-20', startTime: null, endTime: null, bandId: null, myAnswer: null }],
      polls: [{ id: 'p1', status: 'polling', options: [{ has_voted: false }] }, { id: 'p2', status: 'proposed', created_by: 'u3' }],
      payouts: [{ eventId: 'p1', date: '2026-11-21', total: 100, payouts: [1] }],
      practise: [{ songId: 's1', title: 'Valerie', notes: [1], lastDate: '2026-11-24' }],
      todos: [todo('1', 'e2')],
    }));
    expect(items.map((i) => i.kind)).toEqual(['rsvp', 'hold', 'vote', 'proposal', 'todo', 'lineup', 'payout', 'practise']);
  });

  it('a repeating rehearsal is one row, for its next date', () => {
    const dates = ['2026-12-01', '2026-12-08'].map((d) => ({ ...gig(`r-occ-${d}`, d), occurrence_of: 'r', event_type: 'rehearsal' }));
    expect(todoRows({ events: dates, todos: [todo('1', 'r'), todo('2', 'r')] })).toMatchObject([{ id: 'todo-r', count: 2, event: { id: 'r', date: '2026-12-01', type: 'rehearsal' } }]);
  });

  it('not for a gig that is over, cancelled, not on this list, or that a member said no to', () => {
    const events = [gig('past', '2026-11-01'), gig('off', '2026-12-01', { status: 'cancelled' }), gig('no', '2026-12-02'), gig('own', '2026-12-03', { band_id: null })];
    const lineups = { no: [{ name: 'Me', userId: ME, status: 'declined' }] };
    const todos = ['past', 'off', 'no', 'own', 'other-band'].map((e, i) => todo(String(i), e));
    expect(todoRows({ isAdmin: false, events, lineups, todos })).toEqual([]);
    // An admin still opens it.
    expect(todoRows({ isAdmin: true, events, lineups, todos }).map((r) => r.id)).toEqual(['todo-no']);
  });

  it('once the gig is over, only what was for after it stays, until it is done, however late', () => {
    const event = (date: string, more = {}) => ({ title: 'Sunday Brunch', date, type: 'gig', status: 'completed', ...more });
    const late = todoRows({ isAdmin: false, todos: [
      todo('invoice', 'over', { event: event('2026-09-06'), due_date: '2026-09-08' }),
      todo('setlist', 'over', { event: event('2026-09-06'), due_date: '2026-09-05' }),
      todo('no day', 'over', { event: event('2026-09-06') }),
      todo('off', 'off', { event: event('2026-09-06', { status: 'cancelled' }), due_date: '2026-09-08' }),
      // A series that ended: what was due on one of its dates is over too.
      todo('weekly', 'weekly', { event: event('2026-03-01', { type: 'rehearsal', repeats: true, rule: { frequency: 'weekly', until: '2026-05-01' } }), due_date: '2026-04-01' }),
    ] });
    expect(late).toMatchObject([{ id: 'todo-over', count: 1, first: { id: 'invoice', due: '2026-09-08' }, event: { title: 'Sunday Brunch', date: '2026-09-06', type: 'gig' } }]);
  });

  it('one on a weekly rehearsal I am not in the lineup of (not in my list of coming ones) is there, for its next date', () => {
    const event = { title: 'Tuesday rehearsal', date: '2026-09-01', type: 'rehearsal', status: 'confirmed', repeats: true, rule: { frequency: 'weekly' } };
    const [r] = todoRows({ isAdmin: false, todos: [todo('1', 'weekly', { event })] });
    expect(r).toMatchObject({ id: 'todo-weekly', event: { title: 'Tuesday rehearsal', type: 'rehearsal' } });
    expect(r.kind === 'todo' && r.event.date! >= '2026-11').toBe(true);
    // Its first date taken out: the one after it.
    const cut = { ...event, date: '2026-12-29', rule: { frequency: 'weekly', skip_dates: ['2026-12-29'] } };
    expect(todoRows({ isAdmin: false, todos: [todo('1', 'weekly', { event: cut })] })).toMatchObject([{ event: { date: '2027-01-05' } }]);
  });

  it('one on a gig still to be confirmed, which is not in the list of coming ones, is there too', () => {
    expect(todoRows({ todos: [todo('1', 'maybe', { event: { title: 'Pier 17', date: '2026-12-30', type: 'gig', status: 'tentative' } })] }))
      .toMatchObject([{ id: 'todo-maybe', event: { title: 'Pier 17', date: '2026-12-30' } }]);
  });
});
