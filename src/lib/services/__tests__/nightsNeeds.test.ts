/** 307: what a residency's nights go without, on many nights at once: nothing another admin did is lost, and a night not saved is named. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; series_id: string; band_id: string; event_date: string; not_needed: string[] | null; status?: string };
let rows: Row[] = [];
let beforeWrite: (() => void) | null = null;
let refuse: (id: string) => boolean = () => false;
let writes = 0;
// What the next writes answer: 'lost' saves and errors, 'error' only errors.
let answers: ('lost' | 'error')[] = [];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const preds: ((r: Row) => boolean)[] = [];
      let patch: Partial<Row> | null = null;
      let order = false;
      let limit = Infinity;
      const q: any = {
        select: () => q,
        update: (p: Partial<Row>) => ((patch = p), q),
        eq: (c: keyof Row, v: unknown) => (preds.push((r) => r[c] === v), q),
        in: (c: keyof Row, v: unknown[]) => (preds.push((r) => v.includes(r[c])), q),
        is: (c: keyof Row) => (preds.push((r) => r[c] === null), q),
        gte: (c: keyof Row, v: string) => (preds.push((r) => String(r[c]) >= v), q),
        filter: (c: keyof Row, _op: string, v: string) => (preds.push((r) => r[c] !== null && `{${r[c]}}` === v), q),
        order: () => ((order = true), q),
        limit: (n: number) => ((limit = n), q),
        maybeSingle: async () => ({ data: { time_zone: 'America/New_York' }, error: null }),
        then: (ok: (v: unknown) => unknown) => {
          if (table !== 'events') return Promise.resolve({ data: [], error: null }).then(ok);
          if (patch) {
            writes += 1;
            beforeWrite?.();
            beforeWrite = null;
          }
          const answer = patch ? answers.shift() : undefined;
          if (answer === 'error') return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok);
          let hit = rows.filter((r) => preds.every((p) => p(r)));
          if (patch) {
            hit = hit.filter((r) => !refuse(r.id));
            hit.forEach((r) => Object.assign(r, patch));
          }
          if (answer === 'lost') return Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }).then(ok);
          if (order) hit = [...hit].sort((a, b) => (a.event_date < b.event_date ? 1 : -1));
          return Promise.resolve({ data: hit.slice(0, limit).map((r) => ({ ...r })), error: null }).then(ok);
        },
      };
      return q;
    },
  },
}));

import { carryNightsNeeds, setNightsNeed, setNightsNeeds, upcomingNights } from '../nightsNeeds';

const night = (id: string, event_date: string, not_needed: string[] | null = null): Row => ({ id, series_id: 's', band_id: 'b', event_date, not_needed });
const now = () => Object.fromEntries(rows.map((r) => [r.id, r.not_needed]));

beforeEach(() => {
  rows = [night('a', '2099-01-01'), night('b', '2099-01-08', ['contract']), night('c', '2099-01-15', ['rider'])];
  beforeWrite = null;
  refuse = () => false;
  writes = 0;
  answers = [];
});

describe('one check on many nights', () => {
  it('each night keeps what it had, and only the changed ones are named (for Undo)', async () => {
    expect(await setNightsNeed(['a', 'b', 'c'], 'rider', false)).toEqual({ changed: ['a', 'b'], failed: [] });
    expect(now()).toEqual({ a: ['rider'], b: ['contract', 'rider'], c: ['rider'] });
    expect(await setNightsNeed(['a', 'b'], 'rider', true)).toEqual({ changed: ['a', 'b'], failed: [] });
    expect(now()).toEqual({ a: [], b: ['contract'], c: ['rider'] });
  });

  it('another admin changes a night in between: read again, theirs stays', async () => {
    beforeWrite = () => void (rows[0].not_needed = ['lyrics']);
    expect((await setNightsNeed(['a'], 'rider', false)).failed).toEqual([]);
    expect([...now().a!].sort()).toEqual(['lyrics', 'rider']);
  });

  it('a night the server refuses is named, the others are saved', async () => {
    refuse = (id) => id === 'b';
    expect(await setNightsNeed(['a', 'b'], 'rider', false)).toEqual({ changed: ['a'], failed: ['b'] });
    expect(now().b).toEqual(['contract']);
  });

  it('a night without it already stays as it is, in whatever order: Undo never asks it again', async () => {
    rows[0].not_needed = ['rider', 'contract'];
    expect(await setNightsNeed(['a', 'b'], 'rider', false)).toEqual({ changed: ['b'], failed: [] });
    expect(now().a).toEqual(['rider', 'contract']);
  });

  it('an answer that got lost is checked, not counted as a failure', async () => {
    answers = ['lost'];
    expect(await setNightsNeed(['a'], 'rider', false)).toEqual({ changed: ['a'], failed: [] });
    expect(writes).toBe(1);
  });

  it('an error on some nights: they are tried again with the rest; after three times they are named', async () => {
    answers = ['error'];
    expect((await setNightsNeed(['a', 'b'], 'rider', false)).failed).toEqual([]);
    expect([now().a, now().b]).toEqual([['rider'], ['contract', 'rider']]);
    answers = ['error', 'error', 'error'];
    expect(await setNightsNeed(['a'], 'lyrics', false)).toEqual({ changed: [], failed: ['a'] });
    expect(now().a).toEqual(['rider']);
  });

  it('a night deleted meanwhile is not an error', async () => {
    expect(await setNightsNeed(['a', 'gone'], 'rider', false)).toEqual({ changed: ['a'], failed: [] });
  });
});

describe('new nights', () => {
  it('"everything is needed" is a choice too: saved on nights nobody chose for', async () => {
    await setNightsNeeds(['a'], []);
    expect(now().a).toEqual([]);
  });

  const TODAY = '2098-12-01';
  const added = async (...before: Row[]) => {
    rows = [...before, night('d', '2099-02-05'), night('e', '2099-02-12')];
    expect(await carryNightsNeeds('s', ['d', 'e'], TODAY)).toBe(true);
    expect(now().e).toEqual(now().d);
    return now().d;
  };

  it('nights added later go without what the coming nights all go without', async () => {
    expect(await added(night('a', '2099-01-01', ['rider']), night('b', '2099-01-08', ['contract', 'rider']), night('c', '2099-01-15', ['rider']))).toEqual(['rider']);
  });

  it('what was left out for the last night only stays on that night', async () => {
    expect(await added(night('a', '2099-01-01', ['rider']), night('b', '2099-01-08', ['rider']), night('c', '2099-01-15', ['rider', 'setlist']))).toEqual(['rider']);
    expect(await added(night('a', '2099-01-01'), night('b', '2099-01-08'), night('c', '2099-01-15', ['rider']))).toBeNull();
  });

  it('a cancelled night says nothing about the new ones', async () => {
    expect(await added(night('a', '2099-01-01', ['rider']), night('b', '2099-01-08', ['rider']), { ...night('c', '2099-01-15', []), status: 'cancelled' })).toEqual(['rider']);
    expect(await added(night('a', '2099-01-01'), { ...night('c', '2099-01-15', ['rider']), status: 'cancelled' })).toBeNull();
  });

  it('chosen for "All upcoming nights" halfway: the nights already played don’t count', async () => {
    expect(await added(night('a', '2098-01-01'), night('b', '2099-01-08', ['rider']), night('c', '2099-01-15', ['rider']))).toEqual(['rider']);
  });

  it('only the last night is left: its own choice is not taken for everyone’s', async () => {
    expect(await added(night('a', '2098-01-01', ['rider']), night('b', '2098-01-08', ['rider']), night('c', '2099-01-15', ['rider', 'setlist']))).toEqual(['rider']);
  });

  it('chosen for "All upcoming nights" halfway, and added near the end: still taken', async () => {
    const played = [night('a', '2098-01-01'), night('b', '2098-01-08'), night('c', '2098-01-15', ['rider'])];
    expect(await added(...played, night('f', '2099-01-15', ['rider']))).toEqual(['rider']);
    expect(await added(...played, night('f', '2098-01-22', ['rider']))).toEqual(['rider']);
  });

  it('nothing in common: nothing is written', async () => {
    await added(night('a', '2099-01-01'), night('b', '2099-01-08', ['rider']));
    expect(writes).toBe(0);
  });
});

it('upcoming nights: the past ones stay out, this one is always in', async () => {
  rows.push(night('old', '2020-01-01'));
  expect((await upcomingNights('s', 'b', 'a')).sort()).toEqual(['a', 'b', 'c']);
});
