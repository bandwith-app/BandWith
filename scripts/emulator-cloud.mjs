#!/usr/bin/env node
/**
 * The emulator check on GitHub Actions (.github/workflows/emulators.yml).
 *
 * The workflow runs the same Maestro flows as scripts/emulator-check.sh, with
 * the iPhone, the iPad and the Android emulator in three parallel jobs. This
 * file is its glue:
 *
 *   node scripts/emulator-cloud.mjs summarize --dir <results> --sha <sha> \
 *     --maestro <version> --run-id <id> --run-url <url> --started <iso> \
 *     [--devices iphone,ipad,android] [--shards iphone=2,ipad=2,android=3] --out <file>
 *       The workflow's last job: reads device.json and junit.xml of every
 *       device job (<results>/<device>-<k>/ per shard, or <results>/<device>/)
 *       and writes one result (the same shape as the local check's
 *       result.json). A missing shard fails its device. Fewer devices than
 *       all three give "partial" (exit 0, never a marker); exit 1 on a failure.
 *
 *   node scripts/emulator-cloud.mjs marker <run-id> --out <file> [--head <sha>] [--allow-branch <name>]
 *       On the Mac (scripts/emulator-check.sh --from-cloud <run-id> calls it):
 *       downloads that run's result with gh and writes the release marker
 *       (.emulator-check/<sha>.json) that scripts/emulator-gate.mjs checks.
 *       Refuses a run that was not started by hand (workflow_dispatch) from
 *       main, a run that is not finished, a run with any job not successful,
 *       a result of another commit than HEAD, a failed flow or a missing
 *       device. The Duo postures stay a manual sign-off (--duo-ok).
 *       --allow-branch (or BW_CLOUD_ALLOW_BRANCH) also takes a run of the
 *       workflow as it is on that branch (to check the workflow itself
 *       before it is merged): a deliberate choice, never the default.
 *
 * gh is $GH if set, else `gh` (the tests stand one in).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKFLOW_NAME = 'Emulator check';
export const RESULT_ARTIFACT = 'emulator-result';
export const REPO = 'bandwith-app/BandWith';
/** The workflow (and so its scripts) of a release marker comes from main. */
export const WORKFLOW_BRANCH = 'main';
/** Every release check runs on these three devices (same as the local check). */
export const DEVICE_IDS = ['iphone', 'ipad', 'android'];

const unescape = (s) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * Maestro's JUnit report -> one entry per flow (same rules as the local
 * check: a failure or error fails the flow; no test case at all fails the
 * device).
 * @param {string} xml
 * @param {string} device
 */
export function parseJunit(xml, device) {
  const flows = [];
  const cases = [...String(xml || '').matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)];
  if (!cases.length) return [{ device, flow: '(maestro run)', status: 'failed', message: `no results, see the ${device} job's log` }];
  for (const c of cases) {
    const attr = (k) => (c[1].match(new RegExp(`\\b${k}="([^"]*)"`)) || [])[1];
    const body = c[3] || '';
    const fail = body.match(/<(failure|error)\b[^>]*?(?:message="([^"]*)")?[^>]*>([\s\S]*?)<\/\1>|<(failure|error)\b[^>]*?message="([^"]*)"[^>]*\/>/);
    const skipped = /<skipped\b/.test(body);
    const entry = {
      device,
      flow: unescape(attr('name') || attr('id') || '(unnamed)'),
      status: fail ? 'failed' : skipped ? 'skipped' : 'passed',
    };
    const seconds = Number(attr('time'));
    if (seconds) entry.seconds = seconds;
    if (fail) entry.message = unescape(fail[2] || fail[3] || fail[5] || '').trim().slice(0, 300);
    flows.push(entry);
  }
  return flows;
}

/**
 * One result for the whole run, in the local check's shape. A device's JUnit
 * is one report, or one per shard (a missing shard is an empty string: it
 * fails the device).
 * @param {{ sha: string, maestro: string, devices: any[], junit: Record<string, string | string[]>, runId: number,
 *   runUrl: string, started: string, ended?: string }} o
 */
export function summarizeRun({ sha, maestro, devices, junit, runId, runUrl, started, ended }) {
  const end = ended ? new Date(ended) : new Date();
  const flows = devices.flatMap((d) => [].concat(junit[d.id] ?? '').flatMap((xml) => parseJunit(xml, d.id)));
  const all = DEVICE_IDS.every((id) => devices.some((d) => d.id === id));
  const passed = flows.length > 0 && flows.every((f) => f.status === 'passed');
  return {
    sha,
    date: end.toISOString(),
    status: passed && all ? 'passed' : passed ? 'partial' : 'failed',
    durationSeconds: Math.round((end.getTime() - new Date(started).getTime()) / 1000),
    maestro,
    devices,
    flows,
    source: 'github-actions',
    runId: Number(runId),
    runUrl,
    screenshots: `${runUrl}#artifacts`,
  };
}

const seconds = (a, b) => (a && b ? Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000) : undefined);

/**
 * The release marker for a finished run, or why not.
 * @param {{ run: any, result: any, headSha: string, allowBranch?: string }} o
 *   allowBranch: also accept a run of the workflow from this branch (not only main).
 * @returns {{ ok: boolean, reason: string, marker?: any }}
 */
export function cloudMarker({ run, result, headSha, allowBranch }) {
  const id = run?.databaseId;
  const no = (reason) => ({ ok: false, reason: `Run ${id}: ${reason}` });
  if (!run || run.workflowName !== WORKFLOW_NAME) return no(`not an "${WORKFLOW_NAME}" run (${run?.workflowName}).`);
  if (run.event !== 'workflow_dispatch') return no(`not started by hand (event: ${run.event || 'unknown'}).`);
  const branches = [WORKFLOW_BRANCH, ...(allowBranch ? [allowBranch] : [])];
  if (!branches.includes(run.headBranch)) {
    return no(
      `the workflow ran from "${run.headBranch || 'unknown'}", not ${WORKFLOW_BRANCH}. ` +
        `Start it from ${WORKFLOW_BRANCH}, or pass --allow-branch ${run.headBranch || '<branch>'} (BW_CLOUD_ALLOW_BRANCH) on purpose.`,
    );
  }
  if (run.status !== 'completed') return no(`not finished yet (${run.status}). Wait for it, then run this again.`);
  const jobs = Array.isArray(run.jobs) ? run.jobs : [];
  const bad = jobs.filter((j) => j.conclusion !== 'success');
  if (run.conclusion !== 'success' || bad.length || !jobs.length) {
    const list = bad.map((j) => `${j.name} (${j.conclusion || 'no result'})`).join(', ');
    return no(`did not pass (${run.conclusion || 'no result'}${list ? `: ${list}` : ''}). See ${run.url}`);
  }
  if (!result || typeof result !== 'object') return no(`no "${RESULT_ARTIFACT}" result found.`);
  if (Number(result.runId) !== Number(id)) return no(`the result belongs to another run (${result.runId}).`);
  if (!/^[0-9a-f]{40}$/.test(String(headSha))) return no(`HEAD is not a full commit sha (${headSha}).`);
  if (result.sha !== headSha) {
    return no(`it checked ${String(result.sha).slice(0, 12)}, not HEAD ${headSha.slice(0, 12)}. Run the workflow on this commit.`);
  }
  const devices = Array.isArray(result.devices) ? result.devices : [];
  const flows = Array.isArray(result.flows) ? result.flows : [];
  const missing = DEVICE_IDS.filter((d) => !devices.some((x) => x.id === d) || !flows.some((f) => f.device === d));
  if (missing.length) return no(`no flows ran on ${missing.join(', ')}.`);
  const failed = flows.filter((f) => f.status !== 'passed');
  if (failed.length) return no(`failed flows: ${failed.map((f) => `${f.flow} on ${f.device} (${f.status})`).join(', ')}.`);
  if (result.status !== 'passed') return no(`the result is "${result.status}", not passed.`);
  const marker = {
    ...result,
    source: 'github-actions',
    runId: Number(id),
    runUrl: run.url,
    screenshots: `${run.url}#artifacts`,
    jobs: jobs.map((j) => ({ name: j.name, conclusion: j.conclusion, seconds: seconds(j.startedAt, j.completedAt) })),
    duo: { ok: false, checklist: 'pending: check the Duo postures, then scripts/emulator-check.sh --duo-ok' },
  };
  return { ok: true, marker, reason: `Run ${id} passed on ${headSha.slice(0, 12)} (${flows.length} flow runs on ${DEVICE_IDS.join(', ')}).` };
}

// ------------------------------------------------------------------ CLI
function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}

function summarizeCli(a) {
  // <dir>/<device>-<k>/ per shard (--shards iphone=2,ipad=2,android=3), or <dir>/<device>/.
  const dir = a.dir;
  const shards = Object.fromEntries(
    String(a.shards || '')
      .split(',')
      .filter(Boolean)
      .map((x) => x.split('='))
      .map(([id, n]) => [id, Number(n) || 1]),
  );
  // --devices: the devices this run checked (all three by default; fewer = "partial", no marker).
  const wanted = a.devices ? String(a.devices).split(',').filter((d) => DEVICE_IDS.includes(d)) : DEVICE_IDS;
  const devices = [];
  const junit = {};
  for (const id of wanted) {
    const n = shards[id] || 1;
    const dirs = n > 1 ? Array.from({ length: n }, (_, i) => path.join(dir, `${id}-${i + 1}`)) : [path.join(dir, id)];
    junit[id] = dirs.map((d) => (existsSync(path.join(d, 'junit.xml')) ? readFileSync(path.join(d, 'junit.xml'), 'utf8') : ''));
    const info = dirs.map((d) => path.join(d, 'device.json')).find((f) => existsSync(f));
    // A device whose jobs all died before writing device.json still counts as run and failed.
    const d = info ? JSON.parse(readFileSync(info, 'utf8')) : { id, name: id, platform: id === 'android' ? 'android' : 'ios' };
    delete d.shard;
    if (n > 1) d.shards = n;
    devices.push(d);
  }
  const r = summarizeRun({ sha: a.sha, maestro: a.maestro, devices, junit, runId: a['run-id'], runUrl: a['run-url'], started: a.started });
  writeFileSync(a.out, JSON.stringify(r, null, 2) + '\n');
  const by = {};
  for (const f of r.flows) (by[f.device] ||= []).push(f);
  for (const [d, fs] of Object.entries(by)) {
    console.log(`${d}: ${fs.filter((f) => f.status === 'passed').length}/${fs.length} flows passed`);
    for (const f of fs) if (f.status !== 'passed') console.log(`  FAILED: ${f.flow} on ${d}${f.message ? ` — ${f.message.split('\n')[0]}` : ''}`);
  }
  console.log(`Status: ${r.status} (${r.sha.slice(0, 12)})`);
  if (r.status === 'partial') console.log(`Every flow passed on ${wanted.join(', ')}, but not every device ran: no release marker from this run.`);
  return r.status === 'failed' ? 1 : 0;
}

function markerCli(a) {
  const runId = a._[1];
  if (!/^\d+$/.test(String(runId || ''))) {
    console.error('Usage: node scripts/emulator-cloud.mjs marker <run-id> --out <file> [--head <sha>] [--allow-branch <name>]');
    return 2;
  }
  const gh = process.env.GH || 'gh';
  const head = a.head || execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
  const allowBranch = a['allow-branch'] || process.env.BW_CLOUD_ALLOW_BRANCH || undefined;
  const run = JSON.parse(
    execFileSync(gh, ['run', 'view', runId, '--json', 'databaseId,url,workflowName,event,headBranch,status,conclusion,headSha,jobs', '-R', REPO], {
      stdio: ['ignore', 'pipe', 'inherit'],
    }).toString(),
  );
  let result = null;
  if (run.status === 'completed' && run.conclusion === 'success') {
    const tmp = mkdtempSync(path.join(tmpdir(), 'bw-cloud-result-'));
    try {
      execFileSync(gh, ['run', 'download', runId, '-n', RESULT_ARTIFACT, '-D', tmp, '-R', REPO], { stdio: ['ignore', 'ignore', 'inherit'] });
      const file = path.join(tmp, 'result.json');
      if (existsSync(file)) result = JSON.parse(readFileSync(file, 'utf8'));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  const r = cloudMarker({ run, result, headSha: head, allowBranch });
  if (!r.ok) {
    console.error(`Refused: ${r.reason}`);
    return 1;
  }
  writeFileSync(a.out, JSON.stringify(r.marker, null, 2) + '\n');
  console.log(r.reason);
  return 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = args(process.argv.slice(2));
  const cmd = a._[0];
  if (cmd === 'summarize') process.exit(summarizeCli(a));
  if (cmd === 'marker') process.exit(markerCli(a));
  console.error('Usage: node scripts/emulator-cloud.mjs summarize|marker … (see the header of this file)');
  process.exit(2);
}
