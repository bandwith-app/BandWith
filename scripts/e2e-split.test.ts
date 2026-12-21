/**
 * E2E shards balanced by time (scripts/e2e-split.mjs).
 *
 * Playwright's --shard cuts the test list into equal counts, and the open Duo
 * profiles take ~19 s a test against 11-16 s for the others: on 12-19 the 20
 * app shards ran from 7.7 to 17.6 minutes and every run waited on the slowest.
 * The splitter gives each shard the same expected time from the measured
 * durations in e2e/timings, and every test must still run exactly once.
 */
import { describe, expect, it } from 'vitest';
import {
  SKIPPED_COST,
  collectTests,
  emptyShardCheck,
  estimateCost,
  parseLogLine,
  parseTestList,
  splitTests,
  testListText,
  timingKey,
} from './e2e-split.mjs';

type T = { project: string; file: string; titles: string[]; id: string };

const t = (project: string, file: string, ...titles: string[]): T => ({
  project,
  file,
  titles,
  id: `${project}|${file}|${titles.join('|')}`,
});

/** The same matching rule as Playwright's --test-list (runner loadTestList). */
function matches(line: string, test: T): boolean {
  const [d] = parseTestList(line);
  if (d.project !== undefined && d.project !== test.project) return false;
  if (d.file !== test.file) return false;
  return d.titles.length <= test.titles.length && d.titles.every((x, i) => test.titles[i] === x);
}

/** How many shards would run each test, from their list text alone. */
function runs(lists: string[], tests: T[]): Map<string, number> {
  const count = new Map(tests.map((x) => [x.id, 0]));
  for (const text of lists) {
    const lines = text.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
    for (const test of tests) if (lines.some((l) => matches(l, test))) count.set(test.id, count.get(test.id)! + 1);
  }
  return count;
}

const timings = (rows: Array<[T, number]>) => {
  const out: Record<string, Record<string, Record<string, number>>> = {};
  for (const [x, s] of rows) ((out[x.file] ??= {})[x.project] ??= {})[x.titles.join(' › ')] = s;
  return { version: 1, tests: out };
};

describe('collectTests', () => {
  it('reads every test of a Playwright --list JSON report, with its describe titles', () => {
    const report = {
      config: { rootDir: '/r/e2e/specs' },
      suites: [
        {
          title: 'a.spec.ts',
          file: 'a.spec.ts',
          specs: [{ title: 'top', id: 's1', file: 'a.spec.ts', tests: [{ projectName: 'phone' }, { projectName: 'ipad' }] }],
          suites: [
            {
              title: 'group',
              file: 'a.spec.ts',
              specs: [{ title: 'inner @smoke', id: 's2', file: 'a.spec.ts', tests: [{ projectName: 'duo' }] }],
              suites: [],
            },
          ],
        },
      ],
    };
    const tests = collectTests(report);
    expect(tests.map((x: T) => [x.project, x.file, x.titles])).toEqual([
      ['phone', 'a.spec.ts', ['top']],
      ['ipad', 'a.spec.ts', ['top']],
      ['duo', 'a.spec.ts', ['group', 'inner @smoke']],
    ]);
    expect(new Set(tests.map((x: T) => x.id)).size).toBe(3);
  });

  // e2e/specs/xstate-lifecycles.spec.ts wraps tests in test.describe(() => ...):
  // Playwright leaves an anonymous describe out of the title path, so must we,
  // or the whole file falls back to one unit (12-20: 78 tests in one shard).
  it('leaves anonymous describes out of the title path', () => {
    const report = {
      suites: [
        {
          title: 'l.spec.ts',
          file: 'l.spec.ts',
          specs: [],
          suites: [
            {
              title: 'Model',
              file: 'l.spec.ts',
              specs: [],
              suites: [{ title: '', file: 'l.spec.ts', specs: [{ title: 'path A', id: 'x', file: 'l.spec.ts', tests: [{ projectName: 'phone' }] }], suites: [] }],
            },
          ],
        },
      ],
    };
    expect(collectTests(report).map((x: T) => x.titles)).toEqual([['Model', 'path A']]);
  });
});

describe('splitTests', () => {
  const slow = Array.from({ length: 6 }, (_, i) => t('duo-open', 'duo.spec.ts', `slow ${i}`));
  const fast = Array.from({ length: 18 }, (_, i) => t('phone', `f${i % 3}.spec.ts`, `fast ${i}`));
  const all = [...slow, ...fast];
  const tm = timings([...slow.map((x): [T, number] => [x, 30]), ...fast.map((x): [T, number] => [x, 10])]);

  it('puts every test in exactly one shard', () => {
    const shards = splitTests(all, tm, 4);
    expect(shards).toHaveLength(4);
    const ids = shards.flatMap((s: { tests: T[] }) => s.tests.map((x) => x.id)).sort();
    expect(ids).toEqual(all.map((x) => x.id).sort());
  });

  it('balances by measured time, not by count', () => {
    // 6×30 + 18×10 = 360 s over 4 shards: 90 s each.
    const loads = splitTests(all, tm, 4).map((s: { load: number }) => s.load);
    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(10);
  });

  it('is deterministic whatever the order of the list', () => {
    const a = splitTests(all, tm, 5).map((s: { tests: T[] }) => s.tests.map((x) => x.id).sort());
    const b = splitTests([...all].reverse(), tm, 5).map((s: { tests: T[] }) => s.tests.map((x) => x.id).sort());
    expect(b).toEqual(a);
  });

  it('still runs a new spec file that has no timing yet', () => {
    const fresh = [t('phone', 'brand-new.spec.ts', 'one'), t('phone', 'brand-new.spec.ts', 'two')];
    const shards = splitTests([...all, ...fresh], tm, 4);
    const counts = runs(shards.map((s: { tests: T[] }) => testListText(s)), [...all, ...fresh]);
    expect([...counts.values()].every((n) => n === 1)).toBe(true);
  });

  it('keeps a test whose title is a prefix of another one in the same shard (the list matches by prefix)', () => {
    const a = t('phone', 'p.spec.ts', 'Home');
    const b = t('phone', 'p.spec.ts', 'Home', 'opens');
    const tests = [a, b, ...fast];
    const shards = splitTests(tests, timings([[a, 50], [b, 50]]), 3);
    const counts = runs(shards.map((s: { tests: T[] }) => testListText(s)), tests);
    expect(counts.get(a.id)).toBe(1);
    expect(counts.get(b.id)).toBe(1);
  });

  it('falls back to the whole file for a title the list format cannot carry', () => {
    const odd = [t('phone', 'odd.spec.ts', 'a › b'), t('phone', 'odd.spec.ts', ' padded '), t('phone', 'odd.spec.ts', 'plain')];
    const tests = [...odd, ...fast];
    const shards = splitTests(tests, timings([]), 3);
    const texts = shards.map((s: { tests: T[] }) => testListText(s));
    expect(texts.join('\n')).toMatch(/^\[phone\] › odd\.spec\.ts$/m);
    const counts = runs(texts, tests);
    expect([...counts.values()].every((n) => n === 1)).toBe(true);
  });

  it('keeps a serial file whole, per project', () => {
    const s1 = t('phone', 'serial.spec.ts', 'step 1');
    const s2 = t('phone', 'serial.spec.ts', 'step 2');
    const shards = splitTests([s1, s2, ...fast], timings([[s1, 100], [s2, 100]]), 3, { serialFiles: new Set(['serial.spec.ts']) });
    const holder = shards.filter((s: { tests: T[] }) => s.tests.some((x) => x.file === 'serial.spec.ts'));
    expect(holder).toHaveLength(1);
    expect(holder[0].tests.filter((x: T) => x.file === 'serial.spec.ts')).toHaveLength(2);
  });

  it('refuses an impossible shard count', () => {
    expect(() => splitTests(all, tm, 0)).toThrow();
  });
});

// Playwright 1.65 exits 0 for an empty --test-list: a shard that got no tests
// would pass green without running anything.
describe('emptyShardCheck', () => {
  const four = Array.from({ length: 4 }, (_, i) => t('phone', `e${i}.spec.ts`, `test ${i}`));
  it('passes a shard that has tests', () => {
    const shards = splitTests(four, timings([]), 4);
    expect(shards.every((s: { tests: T[] }) => s.tests.length === 1)).toBe(true);
    expect(emptyShardCheck(shards, 0)).toEqual({ level: 'ok' });
  });
  it('fails an empty shard when the suite has at least as many units as shards', () => {
    // Zero-cost units all land on the first shard: the others are empty.
    const shards = splitTests(four, { ...timings(four.map((x): [T, number] => [x, 0])), skippedCost: 0 }, 4);
    const empty = shards.findIndex((s: { tests: T[] }) => s.tests.length === 0);
    expect(empty).toBeGreaterThanOrEqual(0);
    expect(emptyShardCheck(shards, empty)).toMatchObject({ level: 'error', message: expect.stringMatching(/got no tests.*4 units for 4 shards/) });
  });
  it('only notes an empty shard when there are fewer units than shards', () => {
    const shards = splitTests(four.slice(0, 2), timings([]), 4);
    expect(emptyShardCheck(shards, 3)).toMatchObject({ level: 'notice', message: expect.stringMatching(/only 2 units for 4 shards/) });
  });
});

describe('estimateCost', () => {
  const known = t('phone', 'k.spec.ts', 'known');
  const sib = t('phone', 'k.spec.ts', 'sibling');
  const tm = timings([
    [known, 20],
    [sib, 40],
    [t('duo-open', 'other.spec.ts', 'x'), 60],
  ]);
  it('uses the measured time when there is one', () => {
    expect(estimateCost(known, tm)).toBe(20);
  });
  it('uses the mean of the same file and project for a new test', () => {
    expect(estimateCost(t('phone', 'k.spec.ts', 'new'), tm)).toBe(30);
  });
  // 12-20 (PR #716, first run): the 599 tests skipped at run time cost 0 in the
  // timings, all landed in one shard, and it ran 21.6 minutes against ~10 for
  // the others: a skipped test still sets up its fixtures, about 3.7 s.
  it('gives a test skipped at run time the cost of its setup, not zero', () => {
    const skipped = t('phone', 'k.spec.ts', 'skipped here');
    expect(estimateCost(skipped, timings([[skipped, 0]]))).toBe(SKIPPED_COST);
    expect(SKIPPED_COST).toBeGreaterThanOrEqual(3);
    // The site's skipped tests return before any setup: its file says so.
    expect(estimateCost(skipped, { ...timings([[skipped, 0]]), skippedCost: 0.05 })).toBe(0.05);
  });
  it('spreads skipped tests over the shards instead of piling them in one', () => {
    const skipped = Array.from({ length: 40 }, (_, i) => t('phone', 's.spec.ts', `skipped ${i}`));
    const busy = Array.from({ length: 8 }, (_, i) => t('phone', 'b.spec.ts', `busy ${i}`));
    const tm2 = timings([...skipped.map((x): [T, number] => [x, 0]), ...busy.map((x): [T, number] => [x, 20])]);
    const perShard = splitTests([...skipped, ...busy], tm2, 4).map((s: { tests: T[] }) => s.tests.filter((x) => x.file === 's.spec.ts').length);
    expect(Math.max(...perShard) - Math.min(...perShard)).toBeLessThanOrEqual(2);
  });
  it('uses the project median for a new file, then the overall median', () => {
    expect(estimateCost(t('duo-open', 'new.spec.ts', 'new'), tm)).toBe(60);
    expect(estimateCost(t('tablet', 'new.spec.ts', 'new'), tm)).toBe(40);
  });
});

describe('parseLogLine', () => {
  it('reads a list-reporter line from a GitHub job log', () => {
    const line =
      '2026-12-19T15:31:11.2204368Z   ✓    8 [phone-portrait] › e2e/specs/rail-profile-on-top.spec.ts:99:3 › Settings tab puts the Account hub on top › @smoke from Calendar search (13.5s)';
    expect(parseLogLine(line, 'e2e/specs/')).toEqual({
      status: 'passed',
      project: 'phone-portrait',
      file: 'rail-profile-on-top.spec.ts',
      titles: ['Settings tab puts the Account hub on top', '@smoke from Calendar search'],
      seconds: 13.5,
    });
  });
  it('reads retries, minutes and milliseconds, and skips other lines', () => {
    const retry = '2026-12-19T15:31:11Z   ✘   12 [duo-book] › e2e/site/a.spec.ts:1:1 › t (retry #1) (1.2m)';
    expect(parseLogLine(retry, 'e2e/site/')).toMatchObject({ status: 'failed', file: 'a.spec.ts', titles: ['t'], seconds: 72 });
    expect(parseLogLine('2026-12-19T15:31:11Z   ✓    1 [p] › e2e/site/a.spec.ts:1:1 › t (850ms)', 'e2e/site/')?.seconds).toBeCloseTo(0.85);
    expect(parseLogLine('2026-12-19T15:31:11Z   -    3 [p] › e2e/site/a.spec.ts:1:1 › skipped one', 'e2e/site/')?.status).toBe('skipped');
    expect(parseLogLine('2026-12-19T15:31:11Z Running 181 tests using 3 workers', 'e2e/specs/')).toBeNull();
  });
  // 12-20: the reporter appends a test's option tags ({ tag }) after its title,
  // and --list has the title alone: 73/91 lifecycle and ~180/1416 site tests
  // never met their timing.
  it('drops the tags the reporter appends, so the key meets the listed title', () => {
    const line = '2026-12-20T10:00:00Z   ✓   4 [phone-portrait] › e2e/specs/xstate-lifecycles.spec.ts:79:11 › Model › Poll: OPEN → KEEP @phone-portrait-only (retry #1) (9.5s)';
    const row = parseLogLine(line, 'e2e/specs/');
    expect(row).toMatchObject({ titles: ['Model', 'Poll: OPEN → KEEP'], seconds: 9.5 });
    const listed = t('phone-portrait', 'xstate-lifecycles.spec.ts', 'Model', 'Poll: OPEN → KEEP');
    expect(estimateCost(listed, timings([[{ ...listed, titles: row!.titles }, 9.5]]))).toBe(9.5);
  });
  it('matches a tag written in the title itself the same way', () => {
    // Never repeated by the reporter, still in the listed title.
    const listed = t('phone-portrait', 'r.spec.ts', 'residency: one card @smoke');
    const row = parseLogLine('2026-12-20T10:00:00Z   ✓   4 [phone-portrait] › e2e/specs/r.spec.ts:63:1 › residency: one card @smoke (12s)', 'e2e/specs/');
    expect(row?.titles).toEqual(['residency: one card']);
    expect(timingKey(listed.titles)).toBe(timingKey(row!.titles));
    expect(estimateCost(listed, timings([[{ ...listed, titles: row!.titles }, 12]]))).toBe(12);
    // A tag inside the title is kept.
    expect(timingKey(['A', '@smoke from Calendar search'])).toBe('A › @smoke from Calendar search');
  });
});
