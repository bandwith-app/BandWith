import { describe, it, expect } from 'vitest';
import { yourTurn, type YourTurnInput } from '../yourTurn';

/**
 * Part U (U2.1): Home's "Your turn" merges what waits on the person into one
 * list, answers others wait on first, each with one action.
 */
const ME = 'u-me';
const base = (over: Partial<YourTurnInput> = {}): YourTurnInput => ({
  today: '2026-11-28',
  now: new Date('2026-11-28T12:00:00Z'),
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

describe('yourTurn', () => {
  it('is empty when nothing waits ("You\'re all caught up")', () => {
    expect(yourTurn(base())).toEqual([]);
  });

  it('orders kinds: RSVP, hold, payout, vote, proposal, line-up, quote, practise', () => {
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
        holds: [{ eventId: 'h1', date: '2026-12-20', myAnswer: null }],
        payouts: [{ eventId: 'p1', title: 'Fall Fest', date: '2026-11-21', total: 1800, payouts: [1, 2, 3, 4] }],
        polls: [
          { id: 'poll1', title: 'Pick a date', status: 'polling', options: [{ has_voted: false, votes: [{ user_id: 'u2' }] }], total_members_count: 5 },
          { id: 'poll2', title: 'Idea', status: 'proposed', created_by: 'u3' },
        ],
        quotes: [{ id: 'q1', status: 'sent', client_name: 'Sarah & Ben', event_name: 'Wedding', event_date: '2027-06-01', sent_at: '2026-11-24T10:00:00Z' }],
        practise: [{ songId: 's1', title: 'Valerie', notes: [1, 2], lastDate: '2026-11-24' }],
      }),
    );
    expect(items.map((i) => i.kind)).toEqual(['rsvp', 'hold', 'payout', 'vote', 'proposal', 'lineup', 'quote', 'practise']);
    const payout = items.find((i) => i.kind === 'payout');
    expect(payout).toMatchObject({ total: 1800, people: 4, title: 'Fall Fest' });
    const lineup = items.find((i) => i.kind === 'lineup');
    expect(lineup).toMatchObject({ pending: ['Marcus'] });
    const vote = items.find((i) => i.kind === 'vote');
    expect(vote).toMatchObject({ voted: 1, invited: 5 });
    expect(items.find((i) => i.kind === 'quote')).toMatchObject({ days: 4, client: 'Sarah & Ben' });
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
        holds: [{ eventId: 'h1', date: '2026-12-20', myAnswer: 'free' }],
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
        quotes: [{ id: 'q1', status: 'sent', sent_at: '2026-11-01T10:00:00Z' }],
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

  it('a quote is "no reply" only after 3 quiet days and before its date', () => {
    const q = (id: string, sent: string, date = '2027-01-01') => ({ id, status: 'sent', sent_at: sent, event_date: date });
    const items = yourTurn(
      base({ quotes: [q('fresh', '2026-11-27T10:00:00Z'), q('old', '2026-11-20T10:00:00Z'), q('gone', '2026-11-01T10:00:00Z', '2026-11-10'), { id: 'ok', status: 'accepted', sent_at: '2026-11-01T10:00:00Z' }] }),
    );
    expect(items.map((i) => i.id)).toEqual(['quote-old']);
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
