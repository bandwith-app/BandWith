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
  // and every merge-queue entry waited on it. 20 shards brought it near 19, but
  // Playwright cut them by test count: on 12-19 they ran 7.7 to 17.6 minutes.
  // 12-20: 32 shards, cut by measured time (scripts/e2e-split.mjs), about 8
  // minutes of tests each, so the slowest runners (up to ~25% slower) still end
  // near 10. The total is written once, in the matrix: the splitter's flag and
  // the job name read it from the strategy.
  it('splits the app specs over 32 time-balanced shards, counted in one place', () => {
    const list = /shard: \[([\d, ]+)\]/.exec(job('e2e'));
    const shards = (list ? list[1] : '').split(',').map((n) => Number(n.trim()));
    expect(shards).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    expect(job('e2e')).toMatch(/node scripts\/e2e-split\.mjs --config e2e\/playwright\.config\.ts --timings e2e\/timings\/app\.json --shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}/);
    expect(job('e2e')).toMatch(/pnpm e2e --test-list "\$RUNNER_TEMP\/shard-tests\.txt"/);
    expect(job('e2e')).toMatch(/name: E2E \(\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}\)/);
    // No total left written by hand beside the matrix, and no count-cut shards.
    expect(job('e2e')).not.toMatch(/matrix\.shard \}\}\/\d/);
    expect(job('e2e')).not.toMatch(/pnpm e2e --shard/);
  });

  it('splits the site specs by measured time too', () => {
    expect(job('e2e-site')).toMatch(/node scripts\/e2e-split\.mjs --config e2e\/site\.config\.ts --timings e2e\/timings\/site\.json --shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}/);
    expect(job('e2e-site')).toMatch(/pnpm e2e:site --test-list "\$RUNNER_TEMP\/shard-tests\.txt"/);
  });

  // 12-20: in one job the lifecycle paths took 9-12 minutes, the run's tail.
  it('splits the lifecycle model paths over 2 time-balanced shards', () => {
    expect(job('e2e-lifecycles')).toMatch(/shard: \[1, 2\]/);
    expect(job('e2e-lifecycles')).toMatch(/--shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\} --out "\$RUNNER_TEMP\/shard-tests\.txt" -- specs\/xstate-lifecycles\.spec\.ts\n/);
    expect(job('e2e-lifecycles')).toMatch(/pnpm e2e --test-list "\$RUNNER_TEMP\/shard-tests\.txt"/);
    expect(job('e2e-lifecycles')).not.toMatch(/E2E_SKIP_LIFECYCLES/);
  });

  // Build once: the E2E jobs serve the builds of "Build E2E apps" (e2e/build.ts).
  it('builds the E2E apps once and hands them to every E2E job', () => {
    expect(job('e2e-build')).toMatch(/run: pnpm e2e:build app site/);
    expect(job('e2e-build')).toMatch(/name: e2e-app-build/);
    expect(job('e2e-build')).toMatch(/name: e2e-site-build/);
    for (const [id, artifact] of [['e2e', 'e2e-app-build'], ['e2e-lifecycles', 'e2e-app-build'], ['e2e-site', 'e2e-site-build']]) {
      expect(job(id)).toMatch(new RegExp(`uses: \\./\\.github/actions/e2e-prebuilt\\n\\s+with:\\n\\s+artifact: ${artifact}\\n`));
    }
  });

  // The time limit is a margin over the expected run, never what keeps a shard green.
  it('leaves the shards a 40-minute limit', () => {
    expect(job('e2e')).toMatch(/timeout-minutes: 40\n/);
  });

  it('runs the app shards and the lifecycles only when the app can be affected', () => {
    for (const id of ['e2e', 'e2e-lifecycles', 'e2e-prod']) {
      expect(job(id)).toMatch(/needs: changes/);
      expect(job(id)).toMatch(/if: needs\.changes\.outputs\.app == 'true'/);
    }
  });

  // 2026-12-26: a worker no browser would install had passed every suite, all of them on the demo build.
  it('tries the released build too: its worker, and the app with no signal', () => {
    expect(job('e2e-prod')).toMatch(/pnpm e2e:prod/);
  });

  // A site-only change still runs them; only a push already tested in the
  // merge queue skips them (full=false), like every other suite.
  it('runs the site specs on every pull request, in their own job', () => {
    expect(job('e2e-site')).toMatch(/pnpm e2e:site/);
    expect(job('e2e-site')).toMatch(/if: needs\.changes\.outputs\.full == 'true'/);
    expect(job('e2e-site')).not.toMatch(/outputs\.app/);
    expect(job('e2e')).not.toMatch(/e2e:site/);
  });

  // 12-20: the push to main is the commit its merge_group run tested. It skips
  // the suites only when that run passed both required checks on this commit,
  // and "PGlite suites", which neither gate covers (else a PGlite failure in
  // the queue would never show red on main).
  it('skips the suites on a push to main only when the merge queue passed this commit', () => {
    const areas = job('changes');
    expect(areas).toMatch(/if \[ "\$EVENT" = "push" \]; then/);
    expect(areas).toMatch(/event=merge_group&head_sha=\$SHA/);
    expect(areas).toMatch(/\.name == "E2E" or \.name == "Typecheck, test, build" or \.name == "PGlite suites"\) and \.conclusion == "success"/);
    expect(areas).toMatch(/-ge 3 \]; then[\s\S]*?echo "full=false"/);
    expect(job('pglite')).toMatch(/name: PGlite suites\n/);
    for (const id of ['static', 'unit', 'pglite', 'e2e-build', 'e2e-site']) {
      expect(job(id), id).toMatch(/needs: changes\n\s+if: needs\.changes\.outputs\.full == 'true'/);
    }
  });

  it('keeps warming the default branch caches on every push to main', () => {
    expect(job('warm-caches')).toMatch(/if: github\.event_name == 'push'/);
    expect(job('warm-caches')).toMatch(/uses: \.\/\.github\/actions\/e2e-setup/);
    expect(job('warm-caches')).toMatch(/cache: npm/);
  });

  // The required check keeps its name and means "everything passed".
  it('has one "Typecheck, test, build" check over the typecheck/build job and every unit shard', () => {
    const gate = job('check');
    expect(gate).toMatch(/name: Typecheck, test, build\n/);
    expect(gate).toMatch(/if: always\(\)/);
    expect(gate).toMatch(/needs: \[changes, static, unit\]/);
    expect(gate).toMatch(/success\|skipped\)/);
    expect(gate).toMatch(/needs\.changes\.result/);
    expect(job('unit')).toMatch(/pnpm test:run --shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}/);
    for (const step of ['pnpm typecheck', 'pnpm lint', 'pnpm e2e:typecheck', 'pnpm e2e:models:docs --check', 'pnpm build:web', 'pnpm build:site']) {
      expect(job('static')).toContain(`run: ${step}`);
    }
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
    expect(gate).toMatch(/needs: \[changes, e2e, e2e-lifecycles, e2e-site, e2e-prod\]/);
    expect(gate).toMatch(/success\|skipped\)/);
    // A failed "changes" job must not pass as "everything skipped".
    expect(gate).toMatch(/needs\.changes\.result/);
  });
});
