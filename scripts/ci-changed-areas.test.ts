/**
 * CI skips the app's E2E shards when a pull request only touches the docs or
 * the product site (the handbook PR of 11-23 waited 50 minutes for shards that
 * could not be affected, and timed out twice). The decision lives in
 * scripts/ci-changed-areas.mjs; the workflow shape it relies on is checked here.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs helper, no types
import { needsAppE2E } from './ci-changed-areas.mjs';

describe('needsAppE2E', () => {
  it('skips the app shards for docs-only changes', () => {
    expect(needsAppE2E(['docs/handbook/en/ch-basics.html', 'docs/handbook/build.py', 'README.md'])).toBe(false);
  });
  it('skips the app shards for site-only changes', () => {
    expect(needsAppE2E(['site/get/index.html', 'site/src/i18n/dict/it.json'])).toBe(false);
  });
  it('runs them as soon as one file is outside docs and site', () => {
    expect(needsAppE2E(['docs/plans/x.md', 'src/app/App.tsx'])).toBe(true);
    expect(needsAppE2E(['site/index.html', 'e2e/specs/site.spec.ts'])).toBe(true);
    expect(needsAppE2E(['academy/content/music.ts'])).toBe(true);
    expect(needsAppE2E(['.github/workflows/ci.yml'])).toBe(true);
    expect(needsAppE2E(['package.json'])).toBe(true);
    expect(needsAppE2E(['supabase/migrations/200_x.sql'])).toBe(true);
  });
  it('runs them when the list is empty or unknown (fail safe)', () => {
    expect(needsAppE2E([])).toBe(true);
    expect(needsAppE2E(['', '  '])).toBe(true);
  });
  it('does not treat look-alike paths as docs', () => {
    expect(needsAppE2E(['src/docs/notes.md'])).toBe(true);
    expect(needsAppE2E(['docsx/a.md'])).toBe(true);
  });
});

describe('ci.yml E2E layout', () => {
  const ci = readFileSync(path.resolve(__dirname, '../.github/workflows/ci.yml'), 'utf8');
  const job = (id: string) => {
    const m = new RegExp(`\\n  ${id}:\\n([\\s\\S]*?)(?=\\n  [a-z0-9-]+:\\n|$)`).exec(ci);
    return m ? m[1] : '';
  };

  // 12-06: with 8 shards the slowest one (the open Duo profiles, ~19 s a test)
  // ran 36-39 minutes of its 40 and was cancelled with every test green (#478).
  // 12 shards kept the slowest around 25 minutes; by 12-17 it was back at 29-31,
  // and every merge-queue entry waited on it. 20 shards bring it near 19.
  // The total is written once, in the matrix: the flag and the job name read
  // it from the strategy.
  it('splits the app specs over 20 shards, counted in one place', () => {
    const list = /shard: \[([\d, ]+)\]/.exec(job('e2e'));
    const shards = (list ? list[1] : '').split(',').map((n) => Number(n.trim()));
    expect(shards).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(job('e2e')).toMatch(/--shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}/);
    expect(job('e2e')).toMatch(/name: E2E \(\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}\)/);
    // No total left written by hand beside the matrix.
    expect(job('e2e')).not.toMatch(/matrix\.shard \}\}\/\d/);
  });

  // The time limit is a margin over the expected run, never what keeps a shard green.
  it('leaves the shards a 40-minute limit', () => {
    expect(job('e2e')).toMatch(/timeout-minutes: 40\n/);
  });

  it('runs the app shards and the lifecycles only when the app can be affected', () => {
    for (const id of ['e2e', 'e2e-lifecycles']) {
      expect(job(id)).toMatch(/needs: changes/);
      expect(job(id)).toMatch(/if: needs\.changes\.outputs\.app == 'true'/);
    }
  });

  it('always runs the site specs, in their own job', () => {
    expect(job('e2e-site')).toMatch(/pnpm e2e:site/);
    expect(job('e2e-site')).not.toMatch(/if: needs\.changes/);
    expect(job('e2e')).not.toMatch(/e2e:site/);
  });

  // The merge queue on main (11-29) tests each queued PR on top of main and
  // the PRs ahead of it. Its required checks only report if CI runs on the
  // merge_group event, and a queued group must run the full app suite.
  it('runs for the merge queue, with every app E2E job', () => {
    const on = /\non:\n([\s\S]*?)\n\S/.exec(ci)?.[1] ?? '';
    expect(on).toMatch(/(^|\n) {2}merge_group:/);
    expect(on).toMatch(/(^|\n) {2}pull_request:/);
    expect(job('changes')).toMatch(/if \[ "\$EVENT" != "pull_request" \]; then\n\s+echo "app=true"/);
  });

  it('has one "E2E" gate that fails unless every E2E job passed or was skipped on purpose', () => {
    const gate = job('e2e-gate');
    expect(gate).toMatch(/name: E2E\n/);
    expect(gate).toMatch(/if: always\(\)/);
    expect(gate).toMatch(/needs: \[changes, e2e, e2e-lifecycles, e2e-site\]/);
    expect(gate).toMatch(/success\|skipped\)/);
    // A failed "changes" job must not pass as "everything skipped".
    expect(gate).toMatch(/needs\.changes\.result/);
  });
});
