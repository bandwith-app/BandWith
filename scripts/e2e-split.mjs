#!/usr/bin/env node
/**
 * E2E shards balanced by measured time.
 *
 * Playwright's --shard cuts the test list into equal counts. Our tests do not
 * cost the same (the open Duo profiles take ~19 s a test, the others 11-16 s),
 * so on 12-19 the 20 app shards ran from 7.7 to 17.6 minutes and every CI run
 * waited on the slowest one. This script gives each shard the same expected
 * time instead, from the durations in e2e/timings/*.json, and hands Playwright
 * the shard's tests with --test-list.
 *
 * Every test still runs exactly once:
 * - The full list comes from `playwright test --list` on the commit under test,
 *   so a new test or spec file is always in it. A test with no measured time
 *   gets an estimate (its file's mean, else its project's median).
 * - Each test lands in exactly one shard; the split is deterministic, so every
 *   shard job computes the same partition on its own.
 * - --test-list matches by title prefix: tests whose titles are prefixes of one
 *   another stay together, and a title the format cannot carry (a "›", or
 *   spaces at either end) makes its whole file one unit, listed by file.
 * - Before running, the shard lists itself through --test-list and fails
 *   unless Playwright selects exactly the tests it was given. An empty shard
 *   (Playwright exits 0 for an empty list) fails too, unless the suite has
 *   fewer units than shards.
 *
 * Usage (CI):
 *   node scripts/e2e-split.mjs --config e2e/playwright.config.ts \
 *     --timings e2e/timings/app.json --shard=3/24 --out "$RUNNER_TEMP/shard.txt"
 *   pnpm e2e --test-list "$RUNNER_TEMP/shard.txt"
 * Arguments after "--" filter the list (as for playwright test), e.g. one spec file.
 * Refresh the timings from real runs with scripts/e2e-timings.mjs.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEP = ' › ';

/**
 * Every test of a Playwright JSON report made with --list.
 * @returns {{ project: string, file: string, titles: string[], id: string }[]}
 */
export function collectTests(report) {
  const out = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const full = [...titles, spec.title];
        out.push({
          project: test.projectName,
          file: spec.file,
          titles: full,
          id: `${test.projectName}|${spec.file}|${full.join('\u0000')}`,
        });
      }
    }
    // An anonymous describe has no title in the test's title path (Playwright
    // Suite.titlePath), nor in --test-list matching or the reporter's lines.
    for (const child of suite.suites ?? []) walk(child, child.title ? [...titles, child.title] : titles);
  };
  // The top-level suites are the files: their title is the file name, not a describe.
  for (const fileSuite of report.suites ?? []) walk(fileSuite, []);
  return out;
}

function median(values) {
  if (!values.length) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Means and medians the estimates fall back on, computed once per timings file. */
function fallbacks(timings) {
  const cached = fallbacks.cache.get(timings);
  if (cached) return cached;
  const fileMean = new Map();
  const perProject = new Map();
  const everything = [];
  for (const [file, projects] of Object.entries(timings?.tests ?? {})) {
    for (const [project, tests] of Object.entries(projects)) {
      // Skipped tests (0) say nothing about how long a new test takes.
      const values = Object.values(tests).filter((v) => v > 0);
      if (!values.length) continue;
      fileMean.set(`${project}|${file}`, values.reduce((a, b) => a + b, 0) / values.length);
      if (!perProject.has(project)) perProject.set(project, []);
      perProject.get(project).push(...values);
      everything.push(...values);
    }
  }
  const projectMedian = new Map([...perProject].map(([p, v]) => [p, median(v)]));
  const result = { fileMean, projectMedian, overall: median(everything) ?? 15 };
  fallbacks.cache.set(timings, result);
  return result;
}
fallbacks.cache = new WeakMap();

/**
 * A test skipped at run time (test.skip in its body, fixme) has no duration in
 * the report, so the timings hold 0 for it, but it may still set up its
 * fixtures: on 12-20 the app's 599 such tests cost ~3.7 s each (a browser
 * context and the app), the site's 540 almost nothing. A timings file can say
 * its own (`skippedCost`); this is the default.
 */
export const SKIPPED_COST = 3.7;

/**
 * The key of a test in e2e/timings: its title path without trailing " @tag"
 * tokens. The list reporter appends the tags a test gets from its options
 * (`test(title, { tag }, ...)`) after the title, and --list has the title
 * alone; a tag written in the title itself is never repeated. Dropping trailing
 * tags on both sides makes the two meet whichever way the tag was given.
 */
export function timingKey(titles) {
  return titles.join(SEP).replace(/(?: @\S+)+$/, '');
}

/** Expected seconds for one test. */
export function estimateCost(test, timings) {
  const measured = timings?.tests?.[test.file]?.[test.project]?.[timingKey(test.titles)];
  if (typeof measured === 'number') return measured > 0 ? measured : (timings.skippedCost ?? SKIPPED_COST);
  const fb = fallbacks(timings ?? {});
  return fb.fileMean.get(`${test.project}|${test.file}`) ?? fb.projectMedian.get(test.project) ?? fb.overall;
}

/** A title the --test-list format carries as is: no "›", no ">" confusion, no edge spaces. */
function safeToken(s) {
  return typeof s === 'string' && s.length > 0 && s === s.trim() && !s.includes('›');
}

/**
 * Units that may go to different shards: a whole (project, file) when it must
 * stay together, else groups of tests whose titles are not prefixes of each other.
 */
function units(tests, timings, serialFiles) {
  const byFile = new Map();
  for (const test of tests) {
    const key = `${test.project}\u0000${test.file}`;
    if (!byFile.has(key)) byFile.set(key, []);
    byFile.get(key).push(test);
  }
  const out = [];
  for (const group of byFile.values()) {
    const { project, file } = group[0];
    if (!safeToken(project) || project.includes(']') || !safeToken(file)) {
      throw new Error(`e2e-split: cannot list project "${project}" / file "${file}" with --test-list`);
    }
    const whole = serialFiles.has(file) || group.some((x) => !x.titles.every(safeToken));
    if (whole) {
      out.push({ key: `[${project}]${SEP}${file}`, lines: [`[${project}]${SEP}${file}`], tests: group });
      continue;
    }
    // Union tests whose title paths are prefixes of one another.
    const parent = group.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const sorted = group.map((x, i) => ({ x, i })).sort((a, b) => a.x.titles.length - b.x.titles.length);
    for (let a = 0; a < sorted.length; a++) {
      for (let b = a + 1; b < sorted.length; b++) {
        const short = sorted[a].x.titles;
        const long = sorted[b].x.titles;
        if (short.every((s, k) => long[k] === s)) parent[find(sorted[b].i)] = find(sorted[a].i);
      }
    }
    const merged = new Map();
    group.forEach((x, i) => {
      const r = find(i);
      if (!merged.has(r)) merged.set(r, []);
      merged.get(r).push(x);
    });
    for (const members of merged.values()) {
      const lines = members.map((x) => [`[${project}]`, file, ...x.titles].join(SEP)).sort();
      out.push({ key: lines[0], lines, tests: members });
    }
  }
  for (const u of out) u.cost = u.tests.reduce((a, x) => a + estimateCost(x, timings), 0);
  return out;
}

/**
 * Split the tests into `count` shards of about the same expected time
 * (longest units first, each to the least loaded shard). Deterministic.
 * @param {{ serialFiles?: Set<string> }} [options] files whose tests must stay together
 * @returns {{ index: number, load: number, units: number, tests: object[], lines: string[] }[]}
 */
export function splitTests(tests, timings, count, options = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error(`e2e-split: bad shard count ${count}`);
  const list = units(tests, timings, options.serialFiles ?? new Set());
  list.sort((a, b) => b.cost - a.cost || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const shards = Array.from({ length: count }, (_, index) => ({ index, load: 0, units: 0, tests: [], lines: [] }));
  for (const u of list) {
    let best = shards[0];
    for (const s of shards) if (s.load < best.load - 1e-9) best = s;
    best.load += u.cost;
    best.units += 1;
    best.tests.push(...u.tests);
    best.lines.push(...u.lines);
  }
  for (const s of shards) s.lines.sort();
  return shards;
}

/**
 * Whether a shard may run with no tests. Playwright exits 0 for an empty
 * --test-list, so an empty shard would pass green without running anything:
 * that is only right when the suite has fewer units than shards.
 * @returns {{ level: 'ok' | 'notice' | 'error', message?: string }}
 */
export function emptyShardCheck(shards, index) {
  const mine = shards[index];
  if (mine.tests.length > 0) return { level: 'ok' };
  const units = shards.reduce((a, s) => a + s.units, 0);
  const where = `shard ${index + 1}/${shards.length}`;
  if (units >= shards.length) {
    return { level: 'error', message: `e2e-split: ${where} got no tests, but the suite has ${units} units for ${shards.length} shards` };
  }
  return { level: 'notice', message: `e2e-split: ${where} has no tests (the suite has only ${units} units for ${shards.length} shards)` };
}

/** The --test-list file for one shard. */
export function testListText(shard) {
  return `# ${shard.tests.length} tests, about ${Math.round(shard.load)} s of test time\n${shard.lines.join('\n')}\n`;
}

/** The --test-list format, read the way Playwright reads it (runner loadTestList). */
export function parseTestList(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((line) => {
      const delimiter = line.includes('›') ? '›' : '>';
      const tokens = line.split(delimiter).map((s) => s.trim());
      let project;
      if (tokens[0].startsWith('[')) project = tokens.shift().slice(1, -1);
      return { project, file: tokens[0], titles: tokens.slice(1) };
    });
}

const STATUS = { '✓': 'passed', '✘': 'failed', '-': 'skipped' };
// "<time>Z   ✓   12 [project] › e2e/specs/file.spec.ts:10:5 › describe › title (12.3s)"
const LOG_LINE = /^\S+Z\s+(✓|✘|-)\s+\d+\s+\[([^\]]+)\] › (\S+?):\d+:\d+ › (.*?)(?: \((\d+(?:\.\d+)?)(ms|s|m)\))?$/;

/** One test line of the list reporter in a GitHub job log, or null. */
export function parseLogLine(raw, prefix) {
  // eslint-disable-next-line no-control-regex
  const line = raw.replace(/\x1b\[[0-9;]*m/g, '').trimEnd();
  const m = LOG_LINE.exec(line);
  if (!m || !m[3].startsWith(prefix)) return null;
  // "… (retry #1)" after the title and its tags; then the tags (timingKey).
  const title = timingKey([m[4].replace(/ \(retry #\d+\)$/, '')]);
  const unit = m[6] === 'ms' ? 0.001 : m[6] === 'm' ? 60 : 1;
  return {
    status: STATUS[m[1]],
    project: m[2],
    file: m[3].slice(prefix.length),
    titles: title.split(SEP),
    seconds: m[5] ? Math.round(Number(m[5]) * unit * 1000) / 1000 : null,
  };
}

/** Spec files whose tests must stay in one worker, in order. */
function serialFilesIn(testDir, files) {
  const out = new Set();
  for (const f of files) {
    const p = path.join(testDir, f);
    if (!existsSync(p)) continue;
    if (/describe\.serial|mode:\s*['"](serial|default)['"]/.test(readFileSync(p, 'utf8'))) out.add(f);
  }
  return out;
}

function listTests(config, extra = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-split-'));
  const file = path.join(dir, 'list.json');
  try {
    const bin = path.resolve('node_modules/.bin/playwright');
    const r = spawnSync(bin, ['test', '-c', config, '--list', '--reporter=json', ...extra], {
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    if (r.status !== 0 || !existsSync(file)) throw new Error(`e2e-split: playwright --list failed (${r.status})`);
    const report = JSON.parse(readFileSync(file, 'utf8'));
    if (report.errors?.length) throw new Error(`e2e-split: playwright --list reported errors: ${JSON.stringify(report.errors).slice(0, 500)}`);
    return report;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(all) {
  // Arguments after "--" go to `playwright test --list` as is (file filters).
  const dash = all.indexOf('--');
  const argv = dash >= 0 ? all.slice(0, dash) : all;
  const filters = dash >= 0 ? all.slice(dash + 1) : [];
  // --name value or --name=value
  const arg = (name) => {
    const eq = argv.find((a) => a.startsWith(`--${name}=`));
    if (eq) return eq.slice(name.length + 3);
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const config = arg('config');
  const shardArg = arg('shard');
  const out = arg('out');
  const timingsFile = arg('timings');
  const m = /^(\d+)\/(\d+)$/.exec(shardArg ?? '');
  if (!config || !m || !out) {
    console.error('usage: e2e-split.mjs --config <playwright config> --timings <json> --shard i/n --out <file>');
    process.exit(2);
  }
  const [current, total] = [Number(m[1]), Number(m[2])];
  if (current < 1 || current > total) throw new Error(`e2e-split: shard ${shardArg} out of range`);
  const timings = timingsFile && existsSync(timingsFile) ? JSON.parse(readFileSync(timingsFile, 'utf8')) : { tests: {} };

  const report = listTests(config, filters);
  const tests = collectTests(report);
  if (!tests.length) throw new Error('e2e-split: playwright listed no tests');
  const serialFiles = serialFilesIn(report.config.rootDir, new Set(tests.map((x) => x.file)));
  const shards = splitTests(tests, timings, total, { serialFiles });
  const mine = shards[current - 1];
  writeFileSync(out, testListText(mine));

  const loads = shards.map((s) => Math.round(s.load / 60));
  console.log(`e2e-split: ${tests.length} tests over ${total} shards; expected test minutes per shard: ${loads.join(' ')}`);
  console.log(`e2e-split: shard ${current}/${total} takes ${mine.tests.length} tests (~${Math.round(mine.load / 60)} test minutes)`);

  // An empty --test-list runs nothing and exits 0: never let that pass by mistake.
  const empty = emptyShardCheck(shards, current - 1);
  if (empty.level === 'error') {
    console.error(`::error::${empty.message}`);
    process.exit(1);
  }
  if (empty.level === 'notice') {
    console.log(`::notice::${empty.message}`);
    return;
  }

  // Proof before running: Playwright selects exactly this shard's tests.
  const picked = collectTests(listTests(config, [...filters, '--test-list', out]));
  const want = new Set(mine.tests.map((x) => x.id));
  const got = new Set(picked.map((x) => x.id));
  const missing = [...want].filter((id) => !got.has(id));
  const extra = [...got].filter((id) => !want.has(id));
  if (missing.length || extra.length || picked.length !== mine.tests.length) {
    console.error(`e2e-split: the test list selects ${picked.length} tests, expected ${mine.tests.length}`);
    for (const id of missing.slice(0, 20)) console.error(`  missing: ${id.replaceAll('\u0000', SEP)}`);
    for (const id of extra.slice(0, 20)) console.error(`  extra: ${id.replaceAll('\u0000', SEP)}`);
    process.exit(1);
  }
  console.log(`e2e-split: verified, the list selects exactly these ${picked.length} tests`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
