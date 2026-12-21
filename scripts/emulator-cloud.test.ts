/**
 * The emulator check on GitHub Actions (.github/workflows/emulators.yml):
 * scripts/emulator-cloud.mjs turns the device jobs' JUnit files into one
 * result, and turns a successful run into the same release marker
 * (.emulator-check/<sha>.json) the local check writes, refusing anything that
 * is not a full pass of this exact commit.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cloudMarker, parseJunit, summarizeRun } from './emulator-cloud.mjs';
import { checkMarker } from './emulator-gate.mjs';

const SCRIPTS = path.resolve(__dirname);
const SHA = 'c'.repeat(40);
const OTHER = 'd'.repeat(40);
const RUN_ID = 4242;
const RUN_URL = 'https://github.com/bandwith-app/BandWith/actions/runs/4242';

const junit = (cases: string) => `<?xml version="1.0" encoding="UTF-8"?>
<testsuites><testsuite name="Test Suite" device="x" tests="2" failures="0" time="80.5">${cases}</testsuite></testsuites>`;
const pass = (name: string, time = 40) => `<testcase id="${name}" name="${name}" classname="${name}" time="${time}" status="SUCCESS"/>`;
const fail = (name: string, msg: string) =>
  `<testcase id="${name}" name="${name}" classname="${name}" time="12" status="ERROR"><failure message="${msg}">${msg}</failure></testcase>`;

const DEVICES = [
  { id: 'iphone', name: 'BW Check iPhone', platform: 'ios', model: 'iPhone 17 Pro Max', os: 'iOS 27.0' },
  { id: 'ipad', name: 'BW Check iPad', platform: 'ios', model: 'iPad Pro 11-inch (M5)', os: 'iOS 27.0' },
  { id: 'android', name: 'BW_Check_API36', platform: 'android', model: 'Pixel 7 (AVD, x86_64)', os: 'Android 16 (API 36)' },
];

function allPassingJunit() {
  return {
    iphone: junit(pass('smoke') + pass('pinned-topbar')),
    ipad: junit(pass('smoke')),
    android: junit(pass('smoke') + pass('android-back')),
  };
}

function summary(over: Partial<Parameters<typeof summarizeRun>[0]> = {}) {
  return summarizeRun({
    sha: SHA,
    maestro: '2.12.1',
    devices: DEVICES,
    junit: allPassingJunit(),
    runId: RUN_ID,
    runUrl: RUN_URL,
    started: '2026-12-20T15:00:00Z',
    ended: '2026-12-20T15:11:00Z',
    ...over,
  });
}

function run(over: Record<string, unknown> = {}) {
  return {
    databaseId: RUN_ID,
    url: RUN_URL,
    workflowName: 'Emulator check',
    event: 'workflow_dispatch',
    headBranch: 'main', // the branch the workflow was started from
    status: 'completed',
    conclusion: 'success',
    headSha: OTHER, // the workflow's own ref; the checked commit is the summary's
    jobs: [
      { name: 'Demo web bundle', conclusion: 'success', startedAt: '2026-12-20T15:00:00Z', completedAt: '2026-12-20T15:02:00Z' },
      { name: 'iphone', conclusion: 'success', startedAt: '2026-12-20T15:02:10Z', completedAt: '2026-12-20T15:10:00Z' },
      { name: 'ipad', conclusion: 'success', startedAt: '2026-12-20T15:02:10Z', completedAt: '2026-12-20T15:09:00Z' },
      { name: 'android', conclusion: 'success', startedAt: '2026-12-20T15:00:05Z', completedAt: '2026-12-20T15:10:30Z' },
      { name: 'Result', conclusion: 'success', startedAt: '2026-12-20T15:10:40Z', completedAt: '2026-12-20T15:11:00Z' },
    ],
    ...over,
  };
}

describe('parseJunit', () => {
  it('reads passed and failed flows with their message', () => {
    const flows = parseJunit(junit(pass('smoke', 31.5) + fail('keyboard-chat', 'Assertion is false: &quot;Send&quot; is visible')), 'ipad');
    expect(flows).toEqual([
      { device: 'ipad', flow: 'smoke', status: 'passed', seconds: 31.5 },
      { device: 'ipad', flow: 'keyboard-chat', status: 'failed', seconds: 12, message: 'Assertion is false: "Send" is visible' },
    ]);
  });

  it('a device with no results is a failure, not an empty pass', () => {
    expect(parseJunit('', 'android')).toEqual([
      expect.objectContaining({ device: 'android', flow: '(maestro run)', status: 'failed' }),
    ]);
  });
});

describe('summarizeRun', () => {
  it('passes when every flow on the three devices passed', () => {
    const r = summary();
    expect(r).toMatchObject({ sha: SHA, status: 'passed', maestro: '2.12.1', runId: RUN_ID, runUrl: RUN_URL, durationSeconds: 660 });
    expect(r.flows).toHaveLength(5);
    expect(r.devices.map((d: { id: string }) => d.id)).toEqual(['iphone', 'ipad', 'android']);
  });

  it('fails when one flow failed', () => {
    const j = allPassingJunit();
    j.android = junit(pass('smoke') + fail('android-back', 'Back did not close the inbox'));
    expect(summary({ junit: j }).status).toBe('failed');
  });

  it('fails when a device has no JUnit file (its job died)', () => {
    const j: Record<string, string> = allPassingJunit();
    delete j.ipad;
    const r = summary({ junit: j });
    expect(r.status).toBe('failed');
    expect(r.flows).toContainEqual(expect.objectContaining({ device: 'ipad', status: 'failed' }));
  });

  it('merges the shards of a device, and a shard with no JUnit file fails the device', () => {
    const j: Record<string, string | string[]> = allPassingJunit();
    j.android = [junit(pass('smoke')), junit(pass('android-back'))];
    const r = summary({ junit: j });
    expect(r.status).toBe('passed');
    expect(r.flows.filter((f: { device: string }) => f.device === 'android').map((f: { flow: string }) => f.flow)).toEqual(['smoke', 'android-back']);
    j.android = [junit(pass('smoke')), ''];
    expect(summary({ junit: j }).status).toBe('failed');
  });

  it('is never a release pass without all three devices', () => {
    const r = summary({ devices: DEVICES.filter((d) => d.id !== 'android') });
    expect(r.status).not.toBe('passed');
  });
});

describe('cloudMarker', () => {
  it('writes a marker for a successful run of HEAD that the release gate accepts once the Duo is signed off', () => {
    const r = cloudMarker({ run: run(), result: summary(), headSha: SHA });
    expect(r.ok).toBe(true);
    expect(r.marker).toMatchObject({
      sha: SHA,
      status: 'passed',
      source: 'github-actions',
      runId: RUN_ID,
      runUrl: RUN_URL,
      maestro: '2.12.1',
      duo: { ok: false },
    });
    expect(r.marker.jobs).toContainEqual({ name: 'iphone', conclusion: 'success', seconds: 470 });

    const dir = mkdtempSync(path.join(tmpdir(), 'bw-cloud-'));
    writeFileSync(path.join(dir, `${SHA}.json`), JSON.stringify(r.marker));
    expect(checkMarker({ dirs: [dir], sha: SHA }).reason).toMatch(/duo/i);
    writeFileSync(path.join(dir, `${SHA}.json`), JSON.stringify({ ...r.marker, duo: { ok: true } }));
    expect(checkMarker({ dirs: [dir], sha: SHA }).ok).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });

  it('refuses a run of another commit than HEAD', () => {
    const r = cloudMarker({ run: run(), result: summary({ sha: OTHER }), headSha: SHA });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/dddddddddddd.*cccccccccccc|not HEAD/);
  });

  it('refuses a run that is still going', () => {
    const r = cloudMarker({ run: run({ status: 'in_progress', conclusion: '' }), result: summary(), headSha: SHA });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/not finished/i);
  });

  it('refuses a run with a failed or cancelled job, naming it', () => {
    const jobs = run().jobs.map((j) => (j.name === 'ipad' ? { ...j, conclusion: 'cancelled' } : j));
    const r = cloudMarker({ run: run({ conclusion: 'cancelled', jobs }), result: summary(), headSha: SHA });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/ipad \(cancelled\)/);
  });

  it('refuses when a job failed even if the run says success (re-run of another job)', () => {
    const jobs = run().jobs.map((j) => (j.name === 'android' ? { ...j, conclusion: 'failure' } : j));
    expect(cloudMarker({ run: run({ jobs }), result: summary(), headSha: SHA }).ok).toBe(false);
  });

  it('refuses a run of another workflow', () => {
    expect(cloudMarker({ run: run({ workflowName: 'CI' }), result: summary(), headSha: SHA }).ok).toBe(false);
  });

  it('refuses a result that belongs to another run', () => {
    const r = cloudMarker({ run: run(), result: summary({ runId: 1 }), headSha: SHA });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/another run/i);
  });

  it('refuses a result with a failed flow or a missing device', () => {
    const j = allPassingJunit();
    j.iphone = junit(fail('smoke', 'blank screen'));
    expect(cloudMarker({ run: run(), result: summary({ junit: j }), headSha: SHA }).ok).toBe(false);
    const partial = summary({ devices: DEVICES.slice(0, 2) });
    expect(cloudMarker({ run: run(), result: { ...partial, status: 'passed' }, headSha: SHA }).ok).toBe(false);
  });

  it('refuses a run with no result', () => {
    expect(cloudMarker({ run: run(), result: null, headSha: SHA }).ok).toBe(false);
  });

  it('refuses a run of the workflow from another branch than main, unless that branch is allowed on purpose', () => {
    const r = cloudMarker({ run: run({ headBranch: 'ci/emulators-cloud' }), result: summary(), headSha: SHA });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/ran from "ci\/emulators-cloud", not main.*--allow-branch ci\/emulators-cloud/);
    const allowed = cloudMarker({ run: run({ headBranch: 'ci/emulators-cloud' }), result: summary(), headSha: SHA, allowBranch: 'ci/emulators-cloud' });
    expect(allowed.ok).toBe(true);
    const other = cloudMarker({ run: run({ headBranch: 'evil' }), result: summary(), headSha: SHA, allowBranch: 'ci/emulators-cloud' });
    expect(other.ok).toBe(false);
  });

  it('refuses a run that was not started by hand', () => {
    const r = cloudMarker({ run: run({ event: 'push' }), result: summary(), headSha: SHA });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/not started by hand/);
  });
});

/** The workflow's Result job: summarize over the shard folders. */
describe('emulator-cloud.mjs summarize', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'bw-cloud-sum-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const shard = (name: string, device: (typeof DEVICES)[number], xml?: string) => {
    mkdirSync(path.join(dir, name), { recursive: true });
    writeFileSync(path.join(dir, name, 'device.json'), JSON.stringify({ ...device, shard: name }));
    if (xml !== undefined) writeFileSync(path.join(dir, name, 'junit.xml'), xml);
  };
  const summarize = (extra: string[]) =>
    spawnSync(
      'node',
      [path.join(SCRIPTS, 'emulator-cloud.mjs'), 'summarize', '--dir', dir, '--sha', SHA, '--maestro', '2.12.1',
        '--run-id', String(RUN_ID), '--run-url', RUN_URL, '--started', '2026-12-20T15:00:00Z', '--out', path.join(dir, 'result.json'), ...extra],
      { encoding: 'utf8' },
    );
  const result = () => JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8'));

  it('passes with every shard of the three devices passed', () => {
    shard('iphone-1', DEVICES[0], junit(pass('smoke')));
    shard('iphone-2', DEVICES[0], junit(pass('keyboard-chat')));
    shard('ipad-1', DEVICES[1], junit(pass('smoke')));
    shard('ipad-2', DEVICES[1], junit(pass('keyboard-chat')));
    shard('android-1', DEVICES[2], junit(pass('smoke')));
    shard('android-2', DEVICES[2], junit(pass('android-back')));
    shard('android-3', DEVICES[2], junit(pass('keyboard-chat')));
    const out = summarize(['--shards', 'iphone=2,ipad=2,android=3']);
    expect(out.status).toBe(0);
    expect(result()).toMatchObject({ status: 'passed', sha: SHA });
    expect(result().flows).toHaveLength(7);
  });

  it('fails when a shard left no JUnit file', () => {
    shard('iphone-1', DEVICES[0], junit(pass('smoke')));
    shard('iphone-2', DEVICES[0]);
    shard('ipad-1', DEVICES[1], junit(pass('smoke')));
    shard('ipad-2', DEVICES[1], junit(pass('keyboard-chat')));
    shard('android-1', DEVICES[2], junit(pass('smoke')));
    shard('android-2', DEVICES[2], junit(pass('android-back')));
    shard('android-3', DEVICES[2], junit(pass('keyboard-chat')));
    const out = summarize(['--shards', 'iphone=2,ipad=2,android=3']);
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/FAILED: \(maestro run\) on iphone/);
  });

  it('an Android-only run is "partial": it never becomes a marker', () => {
    shard('android-1', DEVICES[2], junit(pass('smoke')));
    shard('android-2', DEVICES[2], junit(pass('android-back')));
    shard('android-3', DEVICES[2], junit(pass('keyboard-chat')));
    const out = summarize(['--devices', 'android', '--shards', 'android=3']);
    expect(out.status).toBe(0);
    expect(result().status).toBe('partial');
    expect(cloudMarker({ run: run(), result: result(), headSha: SHA }).ok).toBe(false);
  });
});

/** emulator-check.sh --from-cloud with a stand-in gh. */
describe('scripts/emulator-check.sh --from-cloud', () => {
  let root: string;
  let sha: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'bw-cloud-repo-'));
    cpSync(SCRIPTS, path.join(root, 'scripts'), { recursive: true });
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' }).toString().trim();
    git('init', '-q');
    git('-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x');
    sha = git('rev-parse', 'HEAD');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function fakeGh(runJson: unknown, result: unknown) {
    mkdirSync(path.join(root, 'fake'), { recursive: true });
    writeFileSync(path.join(root, 'fake', 'run.json'), JSON.stringify(runJson));
    writeFileSync(path.join(root, 'fake', 'result.json'), JSON.stringify(result));
    const gh = path.join(root, 'fake', 'gh');
    writeFileSync(
      gh,
      `#!/usr/bin/env bash
set -e
here="$(cd "$(dirname "$0")" && pwd)"
case " $* " in *" -R bandwith-app/BandWith "*) ;; *) echo "gh without -R bandwith-app/BandWith: $*" >&2; exit 2 ;; esac
if [ "$1 $2" = "run view" ]; then cat "$here/run.json"; exit 0; fi
if [ "$1 $2" = "run download" ]; then
  while [ $# -gt 0 ]; do [ "$1" = "-D" ] && dir="$2"; shift; done
  mkdir -p "$dir" && cp "$here/result.json" "$dir/result.json"; exit 0
fi
echo "unexpected gh $*" >&2; exit 2
`,
      { mode: 0o755 },
    );
    return gh;
  }

  const check = (gh: string, args: string[], env: Record<string, string> = {}) =>
    spawnSync('bash', [path.join(root, 'scripts', 'emulator-check.sh'), ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, GH: gh, ...env },
    });

  it('writes the marker for a passing run of HEAD, and --duo-ok then signs it off', () => {
    const gh = fakeGh(run(), summary({ sha }));
    const out = check(gh, ['--from-cloud', String(RUN_ID)]);
    expect(out.stderr).toBe('');
    expect(out.status).toBe(0);
    const file = path.join(root, '.emulator-check', `${sha}.json`);
    const m = JSON.parse(readFileSync(file, 'utf8'));
    expect(m).toMatchObject({ sha, status: 'passed', source: 'github-actions', runUrl: RUN_URL });
    expect(out.stdout).toMatch(/Duo/);

    const duo = check(gh, ['--duo-ok']);
    expect(duo.status).toBe(0);
    expect(JSON.parse(readFileSync(file, 'utf8')).duo.ok).toBe(true);
  });

  it('refuses a run of another commit and writes nothing', () => {
    const gh = fakeGh(run(), summary({ sha: OTHER }));
    const out = check(gh, ['--from-cloud', String(RUN_ID)]);
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/HEAD/);
    expect(existsSync(path.join(root, '.emulator-check', `${sha}.json`))).toBe(false);
  });

  it('a second --from-cloud replaces the marker and says the Duo sign-off has to be done again', () => {
    const gh = fakeGh(run(), summary({ sha }));
    expect(check(gh, ['--from-cloud', String(RUN_ID)]).status).toBe(0);
    expect(check(gh, ['--duo-ok']).status).toBe(0);
    const again = check(gh, ['--from-cloud', String(RUN_ID)]);
    expect(again.status).toBe(0);
    expect(again.stdout).toMatch(/Duo sign-off.*reset.*--duo-ok/s);
    expect(JSON.parse(readFileSync(path.join(root, '.emulator-check', `${sha}.json`), 'utf8')).duo.ok).toBe(false);
  });

  it('takes a run of the workflow from a branch only with BW_CLOUD_ALLOW_BRANCH', () => {
    const gh = fakeGh(run({ headBranch: 'ci/emulators-cloud' }), summary({ sha }));
    const out = check(gh, ['--from-cloud', String(RUN_ID)]);
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/not main/);
    expect(check(gh, ['--from-cloud', String(RUN_ID)], { BW_CLOUD_ALLOW_BRANCH: 'ci/emulators-cloud' }).status).toBe(0);
  });

  it('refuses a failed run', () => {
    const gh = fakeGh(run({ conclusion: 'failure' }), summary({ sha }));
    expect(check(gh, ['--from-cloud', String(RUN_ID)]).status).not.toBe(0);
  });

  it('needs a run id', () => {
    const gh = fakeGh(run(), summary({ sha }));
    expect(check(gh, ['--from-cloud']).status).not.toBe(0);
  });
});
