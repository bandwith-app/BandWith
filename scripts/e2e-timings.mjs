#!/usr/bin/env node
/**
 * Refresh e2e/timings/{app,site}.json, the measured test durations the E2E
 * shards are balanced with (scripts/e2e-split.mjs), from real CI runs.
 *
 * It reads the list reporter's lines ("✓ 12 [project] › e2e/specs/x.spec.ts:10:5
 * › title (12.3s)") in the logs of the "E2E (n/N)", "E2E lifecycles (n/N)" and
 * "E2E site (n/N)" jobs,
 * adds up the attempts of a retried test, and keeps the median over the runs.
 * Stale timings are harmless (a test with no timing gets an estimate and still
 * runs); refresh when the shards drift more than a couple of minutes apart.
 *
 * Usage: node scripts/e2e-timings.mjs <run id> [<run id> ...]
 *   (needs the gh CLI, signed in; pick recent green merge_group or main runs)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLogLine } from './e2e-split.mjs';

const REPO = process.env.GITHUB_REPOSITORY || 'bandwith-app/BandWith';
// skippedCost: seconds a test skipped at run time still takes (the report
// gives it no duration). Measured on 12-20 (PR #716): a shard with the app's
// 599 skipped tests ran ~12 minutes longer on 3 workers (~3.7 s each); the
// site's 540 added ~0.4 minute on 2 workers (~0.05 s each).
const KINDS = [
  // The app's shards and its lifecycle job(s): both split with app.json.
  { name: 'app', job: /^E2E (\(\d+\/\d+\)|lifecycles( \(\d+\/\d+\))?)$/, prefix: 'e2e/specs/', skippedCost: 3.7 },
  { name: 'site', job: /^E2E site \(\d+\/\d+\)$/, prefix: 'e2e/site/', skippedCost: 0.05 },
];

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** { file: { project: { "describe › title": seconds } } } from per-run samples. */
export function timingsFromRuns(runs) {
  const samples = new Map();
  for (const lines of runs) {
    const perRun = new Map();
    for (const row of lines) {
      if (!row) continue;
      // A test skipped at run time (test.skip, fixme) prints no duration and costs nothing.
      const seconds = row.seconds ?? (row.status === 'skipped' ? 0 : null);
      if (seconds == null) continue;
      const key = JSON.stringify([row.file, row.project, row.titles.join(' › ')]);
      perRun.set(key, (perRun.get(key) ?? 0) + seconds);
    }
    for (const [key, s] of perRun) {
      if (!samples.has(key)) samples.set(key, []);
      samples.get(key).push(s);
    }
  }
  const tests = {};
  for (const key of [...samples.keys()].sort()) {
    const [file, project, title] = JSON.parse(key);
    ((tests[file] ??= {})[project] ??= {})[title] = Math.round(median(samples.get(key)) * 10) / 10;
  }
  return tests;
}

function main(runIds) {
  if (!runIds.length) {
    console.error('usage: e2e-timings.mjs <run id> [<run id> ...]');
    process.exit(2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const kind of KINDS) {
    const runs = [];
    for (const id of runIds) {
      // One page holds every job of a run (about 40 of the 100 allowed).
      const { jobs } = JSON.parse(gh(['api', `repos/${REPO}/actions/runs/${id}/jobs?per_page=100`]));
      const lines = [];
      for (const job of jobs.filter((j) => kind.job.test(j.name))) {
        const log = gh(['api', `repos/${REPO}/actions/jobs/${job.id}/logs`]);
        for (const raw of log.split('\n')) lines.push(parseLogLine(raw, kind.prefix));
      }
      if (lines.some(Boolean)) runs.push(lines);
    }
    const tests = timingsFromRuns(runs);
    const count = Object.values(tests).reduce((a, p) => a + Object.values(p).reduce((b, t) => b + Object.keys(t).length, 0), 0);
    const out = path.join(root, 'e2e/timings', `${kind.name}.json`);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify({ version: 1, runs: runIds.map(Number), skippedCost: kind.skippedCost, tests }, null, 1)}\n`);
    console.log(`${kind.name}: ${count} tests from ${runs.length} runs → ${path.relative(root, out)}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
