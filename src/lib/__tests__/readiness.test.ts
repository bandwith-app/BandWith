import { afterEach, describe, it, expect } from 'vitest';
import { setLocalePref as setLocale, t } from '../i18n';
import { coveredByDeputies } from '../services/deputies';
import { withCovers } from '../covers';
import { computeReadiness, notNeededOf, placesIn, riderReadinessInput, type ReadinessInput } from '../readiness';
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

  // Until 2.0 a "no" was left out of the count here ("2 of 2 confirmed") while the gig's own heading and
  // the Calendar said 2 of 3: one gig, two numbers. A place nobody fills is counted, and is empty.
  it('needs every place on the lineup filled', () => {
    const r = computeReadiness({ ...ready, lineup: [{ status: 'confirmed' }, { status: 'pending' }, { status: 'declined' }] });
    const lineup = r.items.find((i) => i.key === 'lineup')!;
    expect(lineup).toMatchObject({ done: false, count: { done: 1, total: 3 } });
  });

  // Owner, Dec 10 2026: the lineup read as complete although a musician had said no.
  describe('a musician who said no', () => {
    const line = (input: Partial<ReadinessInput>) => computeReadiness({ ...ready, ...input }).items.find((i) => i.key === 'lineup')!;
    const lineup = [
      { userId: 'dana', status: 'confirmed' },
      { userId: 'marcus', status: 'declined' },
    ];

    const withSub = (userId: string) => withCovers(lineup, [{ userId, name: 'Sam Oduya', role: 'Piano' }]);

    it('leaves an empty place: the lineup is not complete', () => {
      expect(line({ lineup })).toMatchObject({ done: false, count: { done: 1, total: 2 } });
      expect(computeReadiness({ ...ready, lineup }).next?.key).toBe('lineup');
    });

    it('is settled once a deputy is free, or once the admin takes them off the gig', () => {
      expect(line({ lineup: withSub('marcus') })).toMatchObject({ done: true, count: { done: 2, total: 2 }, covers: [{ sub: 'Sam Oduya' }] });
      expect(line({ lineup: lineup.slice(0, 1) })).toMatchObject({ done: true, count: { done: 1, total: 1 } });
    });

    it('a deputy for someone who is coming after all changes nothing', () => {
      expect(line({ lineup: withSub('dana') })).toMatchObject({ done: false, count: { done: 1, total: 2 } });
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

  it('the contract where it stands, in the words of the quote', () => {
    const words = (contract: ReadinessInput['contract']) => readinessItemLabel(computeReadiness({ ...ready, contract }).items.find((i) => i.key === 'contract')!, ((x: string) => x) as never);
    expect([null, { signed: false, state: 'draft' as const }, { signed: false, state: 'sent' as const }, { signed: false, state: 'unsigned' as const }, { signed: true, state: 'signed' as const }, { signed: false }].map(words)).toEqual([
      'No contract yet', 'Finish the contract', 'Contract sent, waiting', 'Contract not signed yet', 'Contract signed', 'Contract not signed yet',
    ]);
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
  const line = (of: Of = lineup) => computeReadiness({ timeSet: true, venueSet: true, setlistSongs: 0, tasks: [], lineup: of }).items.find((i) => i.key === 'lineup')!;
  const words = (of?: Of) =>
    readinessItemLabel(line(of), ((x: string, v?: Record<string, unknown>) => x.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k]))) as never);

  it('the place is counted and empty, and who can’t is named', () => {
    expect(words()).toBe('Lineup · 1 of 3 confirmed · Nora Reyes can’t be there');
  });

  it('a sub said yes: the place is taken, and the line says who plays for whom', () => {
    expect(words(covered(lineup))).toBe('Lineup · 2 of 3 confirmed · Sam Oduya plays for Nora Reyes');
  });

  it('stays to do while nobody covers the empty place; done with a sub, or with them off the lineup', () => {
    const allYes = lineup.map((m) => (m.status === 'pending' ? { ...m, status: 'confirmed' } : m));
    const done = (of: Of) =>
      computeReadiness({ timeSet: true, venueSet: true, setlistSongs: 0, tasks: [], lineup: of }).items.find((i) => i.key === 'lineup')!.done;
    expect(done(allYes)).toBe(false);
    expect(done(covered(allYes))).toBe(true);
    expect(done(allYes.filter((m) => m.status !== 'declined'))).toBe(true);
  });
});

// 12-26: "1 sur 5 viennent" on Home. One place taken is a singular, and in French none is too.
describe('how many of the lineup are in', () => {
  afterEach(() => setLocale('en'));
  const said = async (l: 'fr' | 'it' | 'es' | 'pt', done: number) => { await setLocale(l); return placesIn(t, { done, total: 5 }); };

  it('one is a singular', async () => {
    expect(await said('fr', 1)).toBe('1 sur 5 vient');
    expect(await said('it', 1)).toBe('1 su 5 c’è');
    expect(await said('es', 1)).toBe('1 de 5 confirmado');
    expect(await said('pt', 1)).toBe('1 de 5 confirmado');
  });
  it('more than one is not, and none is one only in French', async () => {
    expect(await said('fr', 3)).toBe('3 sur 5 viennent');
    expect(await said('fr', 0)).toBe('0 sur 5 vient');
    expect(await said('it', 0)).toBe('0 su 5 ci sono');
  });
});
