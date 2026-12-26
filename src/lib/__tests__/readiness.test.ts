import { describe, it, expect } from 'vitest';
import { coveredByDeputies } from '../services/deputies';
import { withCovers } from '../covers';
import { computeReadiness, notNeededOf, riderReadinessInput, type ReadinessInput } from '../readiness';
import { readinessItemLabel } from '@/app/components/event/ReadinessSection';

const ready: ReadinessInput = {
  timeSet: true,
  venueSet: true,
  lineup: [{ status: 'confirmed' }, { status: 'confirmed' }],
  setlistSongs: 12,
  tasks: [],
};

const keys = (input: ReadinessInput) => computeReadiness(input).items.map((i) => i.key);

describe('computeReadiness', () => {
  it('counts a fully prepared gig as ready', () => {
    const r = computeReadiness(ready);
    expect(keys(ready)).toEqual(['setlist', 'lineup']);
    expect(r).toMatchObject({ done: 2, total: 2 });
  });

  it('flags a missing start time and venue', () => {
    const r = computeReadiness({ ...ready, timeSet: false, venueSet: false });
    expect(r.items.filter((i) => !i.done).map((i) => i.key)).toEqual(['time', 'venue']);
    expect(r).toMatchObject({ done: 2, total: 4 });
  });

  it('needs every musician who has not declined to confirm', () => {
    const r = computeReadiness({ ...ready, lineup: [{ status: 'confirmed' }, { status: 'pending' }, { status: 'declined' }] });
    const lineup = r.items.find((i) => i.key === 'lineup')!;
    expect(lineup).toMatchObject({ done: false, count: { done: 1, total: 2 } });
  });

  // Owner, Dec 10 2026: the lineup read as complete although a musician had said no.
  describe('a musician who said no (admins)', () => {
    const line = (input: Partial<ReadinessInput>) => computeReadiness({ ...ready, ...input }).items.find((i) => i.key === 'lineup')!;
    const lineup = [
      { userId: 'dana', status: 'confirmed' },
      { userId: 'marcus', status: 'declined' },
    ];

    const withSub = (userId: string) => withCovers(lineup, [{ userId, name: 'Sam Oduya', role: 'Piano' }]);

    it('leaves an empty place: the lineup is not complete', () => {
      expect(line({ lineup, subsKnown: true })).toMatchObject({ done: false, count: { done: 1, total: 1 } });
      expect(computeReadiness({ ...ready, lineup, subsKnown: true }).next?.key).toBe('lineup');
    });

    it('is settled once a deputy is free, or once the admin takes them off the gig', () => {
      expect(line({ lineup: withSub('marcus'), subsKnown: true })).toMatchObject({ done: true, count: { done: 2, total: 2 }, covers: [{ sub: 'Sam Oduya' }] });
      expect(line({ lineup: lineup.slice(0, 1), subsKnown: true })).toMatchObject({ done: true, count: { done: 1, total: 1 } });
    });

    it('a deputy for someone who is coming after all changes nothing', () => {
      expect(line({ lineup: withSub('dana'), subsKnown: true })).toMatchObject({ done: false, count: { done: 1, total: 1 } });
    });

    it('members count the sub too: the same number for everyone', () => {
      expect(line({ lineup: withSub('marcus') })).toMatchObject({ done: true, count: { done: 2, total: 2 } });
    });

    it('members, while nobody covers, keep a count without the declined', () => {
      expect(line({ lineup })).toMatchObject({ done: true, count: { done: 1, total: 1 } });
    });

    it('only a deputy who said yes covers the place', () => {
      const rows = (['pending', 'maybe', 'unavailable', 'cancelled', 'available'] as const).map((status) => ({ status, replaces_user_id: status, deputy_name: 'Sam Oduya', role: null }));
      expect(coveredByDeputies([...rows, { status: 'available', replaces_user_id: null, deputy_name: 'Ana', role: null }])).toEqual([{ userId: 'available', name: 'Sam Oduya', role: null }]);
    });
  });

  it('treats an empty lineup as not ready', () => {
    const lineup = computeReadiness({ ...ready, lineup: [] }).items.find((i) => i.key === 'lineup')!;
    expect(lineup).toMatchObject({ done: false, count: { done: 0, total: 0 } });
    const allDeclined = computeReadiness({ ...ready, lineup: [{ status: 'declined' }] }).items.find((i) => i.key === 'lineup')!;
    expect(allDeclined.done).toBe(false);
  });

  it('needs at least one song in the setlist', () => {
    const setlist = computeReadiness({ ...ready, setlistSongs: 0 }).items.find((i) => i.key === 'setlist')!;
    expect(setlist).toMatchObject({ done: false, count: { done: 0, total: 0 } });
  });

  it('adds to-dos only when the gig has some', () => {
    const r = computeReadiness({ ...ready, tasks: [{ is_completed: true }, { is_completed: false }] });
    expect(r.items.find((i) => i.key === 'tasks')).toMatchObject({ done: false, count: { done: 1, total: 2 } });
    expect(r).toMatchObject({ done: 2, total: 3 });
    const allDone = computeReadiness({ ...ready, tasks: [{ is_completed: true }] });
    expect(allDone).toMatchObject({ done: 3, total: 3 });
  });

  it('adds the deposit only when one is due (admins pass it, members never do)', () => {
    expect(keys({ ...ready, deposit: { amount: 0, paid: false } })).not.toContain('deposit');
    const due = computeReadiness({ ...ready, deposit: { amount: 720, paid: false } });
    expect(due.items[due.items.length - 1]).toMatchObject({ key: 'deposit', done: false });
    expect(computeReadiness({ ...ready, deposit: { amount: 720, paid: true } })).toMatchObject({ done: 3, total: 3 });
  });

  it('lists the open items first in its "next" pick', () => {
    const r = computeReadiness({ ...ready, setlistSongs: 0, lineup: [{ status: 'pending' }] });
    expect(r.next?.key).toBe('lineup');
    expect(computeReadiness(ready).next).toBeNull();
  });

  it('counts lyrics & charts only with a setlist', () => {
    expect(keys({ ...ready, setlistSongs: 0, lyricsCovered: 0 })).not.toContain('lyrics');
    const r = computeReadiness({ ...ready, lyricsCovered: 10 });
    expect(r.items.find((i) => i.key === 'lyrics')).toMatchObject({ done: false, count: { done: 10, total: 12 } });
    expect(computeReadiness({ ...ready, lyricsCovered: 12 }).items.find((i) => i.key === 'lyrics')?.done).toBe(true);
  });

  it('needs the rider sent to the venue (seen is not tracked: a PDF cannot tell)', () => {
    expect(keys(ready)).not.toContain('rider');
    expect(computeReadiness({ ...ready, rider: null }).items.find((i) => i.key === 'rider')).toMatchObject({ done: false, state: 'none' });
    expect(computeReadiness({ ...ready, rider: { version: 3, sent: false } }).items.find((i) => i.key === 'rider')).toMatchObject({
      done: false,
      state: 'draft',
      version: 3,
    });
    expect(computeReadiness({ ...ready, rider: { version: 3, sent: true } }).items.find((i) => i.key === 'rider')).toMatchObject({
      done: true,
      state: 'sent',
      version: 3,
    });
  });

  it("follows the venue's answer on the rider page (plan R8)", () => {
    const rider = (answer: 'ok' | 'changes') => computeReadiness({ ...ready, rider: { version: 3, sent: true, answer } }).items.find((i) => i.key === 'rider');
    // "Looks good": settled. "Needs changes": back on the to-do list, even though it was sent.
    expect(rider('ok')).toMatchObject({ done: true, state: 'agreed', version: 3 });
    expect(rider('changes')).toMatchObject({ done: false, state: 'changes', version: 3 });
    expect(computeReadiness({ ...ready, rider: { version: 3, sent: true, answer: 'changes' } }).next?.key).toBe('rider');
    // The gig screen and Home build the input the same way, from the rider as the app reads it.
    expect(riderReadinessInput({ version: 3, sentAt: '2026-11-20T15:00:00Z', answer: { answer: 'changes' } })).toEqual({ version: 3, sent: true, answer: 'changes' });
    expect(riderReadinessInput({ version: 3, sentAt: null })).toEqual({ version: 3, sent: false, answer: null });
    expect(riderReadinessInput(null)).toBeNull();
    expect(readinessItemLabel(rider('ok')!, ((x: string, v?: Record<string, unknown>) => x.replace('{version}', String(v?.version))) as never)).toBe('Rider v3 · the venue says it looks good');
    expect(readinessItemLabel(rider('changes')!, ((x: string, v?: Record<string, unknown>) => x.replace('{version}', String(v?.version))) as never)).toBe('Rider v3 · the venue asks for changes');
  });

  it('adds the contract only when passed (admins)', () => {
    expect(keys(ready)).not.toContain('contract');
    expect(computeReadiness({ ...ready, contract: null }).items.find((i) => i.key === 'contract')).toMatchObject({ done: false, state: 'none' });
    expect(computeReadiness({ ...ready, contract: { signed: true } }).items.find((i) => i.key === 'contract')).toMatchObject({ done: true, state: 'signed' });
  });

  it('259: a stage changed after the venue agreed puts the rider back on the list', () => {
    const rider = riderReadinessInput({ version: 3, sentAt: '2026-11-20T15:00:00Z', answer: { answer: 'ok' } }, true);
    const item = computeReadiness({ ...ready, rider }).items.find((i) => i.key === 'rider');
    expect(item).toMatchObject({ done: false, state: 'changed', version: 3 });
  });

  it('keeps the design order: setlist, lyrics, rider, contract, lineup, deposit', () => {
    const k = keys({ ...ready, lyricsCovered: 12, rider: null, contract: null, deposit: { amount: 720, paid: false } });
    expect(k).toEqual(['setlist', 'lyrics', 'rider', 'contract', 'lineup', 'deposit']);
  });
});

// Owner, Dec 22: a band that uses no riders or contracts says so, and is not asked again (307).
describe('not needed for this gig', () => {
  const bar: ReadinessInput = { ...ready, lyricsCovered: 12, rider: null, contract: null };

  it('leaves the list, the count and the next step; the row keeps its place in `all`', () => {
    expect(computeReadiness(bar)).toMatchObject({ done: 3, total: 5, next: { key: 'contract' } });
    const r = computeReadiness({ ...bar, notNeeded: ['rider', 'contract'] });
    expect(r).toMatchObject({ done: 3, total: 3, next: null });
    expect(r.skipped.map((i) => i.key)).toEqual(['rider', 'contract']);
    expect(r.all.map((i) => i.key)).toEqual(['setlist', 'lyrics', 'rider', 'contract', 'lineup']);
  });

  it('never hides what exists: a rider draft, a contract waiting for a signature, a setlist with songs', () => {
    const r = computeReadiness({ ...bar, rider: { version: 1, sent: false }, contract: { signed: false }, notNeeded: ['rider', 'contract', 'setlist'] });
    expect(r.skipped).toEqual([]);
    expect(r).toMatchObject({ done: 3, total: 5 });
  });

  it('a gig with no setlist can go without one; the lineup, the to-dos and the deposit are always asked', () => {
    const r = computeReadiness({
      ...ready, setlistSongs: 0, lineup: [{ status: 'pending' }], tasks: [{ is_completed: false }], deposit: { amount: 200, paid: false },
      notNeeded: ['setlist', 'lineup', 'tasks', 'deposit', 'venue'],
    });
    expect(r.skipped.map((i) => i.key)).toEqual(['setlist']);
    expect(r.items.map((i) => i.key)).toEqual(['lineup', 'tasks', 'deposit']);
  });

  it('nobody chose (null, an older row), or words from a newer app: everything is asked as before', () => {
    for (const notNeeded of [null, undefined, [], ['backline']]) expect(computeReadiness({ ...bar, notNeeded })).toMatchObject({ done: 3, total: 5, skipped: [] });
    expect(notNeededOf(['backline', 'contract', 'rider'])).toEqual(['rider', 'contract']);
    expect(notNeededOf('rider')).toEqual([]);
  });
});

describe('the lineup after a no', () => {
  const lineup = [
    { userId: 'toni', status: 'confirmed', name: 'Toni Reyes' },
    { userId: 'marta', status: 'pending', name: 'Marta Kim' },
    { userId: 'nora', status: 'declined', name: 'Nora Reyes' },
  ];
  type Of = typeof lineup;
  const covered = (of: Of) => withCovers(of, [{ userId: 'nora', name: 'Sam Oduya', role: null }]);
  const line = (of: Of = lineup, subsKnown?: boolean) => computeReadiness({ timeSet: true, venueSet: true, setlistSongs: 0, tasks: [], lineup: of, subsKnown }).items.find((i) => i.key === 'lineup')!;
  const words = (of?: Of, subsKnown?: boolean) =>
    readinessItemLabel(line(of, subsKnown), ((x: string, v?: Record<string, unknown>) => x.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k]))) as never);

  it('reads the same for the admin and a member: the no is not waited for, and is named', () => {
    expect(words()).toBe('Lineup · 1 of 2 confirmed · Nora Reyes can’t be there');
    expect(words(lineup, true)).toBe(words());
  });

  it('a sub said yes: the place is taken, and the line says who plays for whom', () => {
    expect(words(covered(lineup))).toBe('Lineup · 2 of 3 confirmed · Sam Oduya plays for Nora Reyes');
    expect(words(covered(lineup), true)).toBe(words(covered(lineup)));
  });

  it('stays to do for the admin while nobody covers the empty place', () => {
    const allYes = lineup.map((m) => (m.status === 'pending' ? { ...m, status: 'confirmed' } : m));
    const done = (of: Of, subsKnown?: boolean) =>
      computeReadiness({ timeSet: true, venueSet: true, setlistSongs: 0, tasks: [], lineup: of, subsKnown }).items.find((i) => i.key === 'lineup')!.done;
    expect(done(allYes, true)).toBe(false);
    expect(done(covered(allYes), true)).toBe(true);
    expect(done(allYes)).toBe(true);
  });
});
