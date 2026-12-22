/**
 * scripts/emulator-ci.sh, the cloud emulator check's steps: the shard picker
 * (no flow may drop out of every shard silently) and the vetted checkout (only
 * commits on this repository's own branches; never a pull request ref).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CI = path.resolve(__dirname, 'emulator-ci.sh');

describe('emulator-ci.sh flows: shard picker', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'bw-ci-flows-'));
    for (const d of ['maestro/flows', 'ios/App', 'android', 'bin']) mkdirSync(path.join(root, d), { recursive: true });
    // A stand-in maestro that records the flows it was given.
    writeFileSync(
      path.join(root, 'bin', 'maestro'),
      `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "${root}/maestro-args"\n` +
        `while [ $# -gt 0 ]; do [ "$1" = --test-output-dir ] && mkdir -p "$2"; shift; done\n`,
    );
    chmodSync(path.join(root, 'bin', 'maestro'), 0o755);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const flow = (name: string, header: string) =>
    writeFileSync(path.join(root, 'maestro/flows', `${name}.yaml`), `appId: \${APP_ID}\n${header}\n---\n- launchApp\n`);
  const shard = (device: string, s: string) =>
    spawnSync('bash', [CI, 'flows', device, 'emulator-5584', path.join(root, 'out')], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}`, BW_SHARD: s },
    });
  const ran = () =>
    readFileSync(path.join(root, 'maestro-args'), 'utf8')
      .split('\n')
      .filter((a) => a.startsWith('maestro/flows/'))
      .map((a) => path.basename(a, '.yaml'));

  it('reads inline and block-list tags, and the shards together run every flow of the device', () => {
    flow('a-inline', 'tags: [ios, android]');
    flow('b-block', 'tags:\n  - android\n  - keyboard # probe');
    flow('c-quoted', 'tags: ["android", \'phone-only\']');
    flow('d-ios', 'tags: [ios]');
    flow('e-untagged', 'name: untagged');
    const all: string[] = [];
    for (const s of ['1/2', '2/2']) {
      const out = shard('android', s);
      expect(out.status, out.stderr).toBe(0);
      all.push(...ran());
    }
    expect(all.sort()).toEqual(['a-inline', 'b-block', 'c-quoted']);
  });

  it('a device that goes silent is stopped, with what ran kept in the log; a slow one is not', () => {
    flow('a-inline', 'tags: [android]');
    const maestro = (body: string) => writeFileSync(path.join(root, 'bin', 'maestro'), `#!/usr/bin/env bash\nwhile [ $# -gt 0 ]; do [ "$1" = --test-output-dir ] && mkdir -p "$2"; shift; done\n${body}\n`);
    const run = () => spawnSync('bash', [CI, 'flows', 'android', 'emulator-5584', path.join(root, 'out')], {
      cwd: root, encoding: 'utf8', timeout: 20_000,
      env: { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}`, BW_SHARD: '1/1', BW_STALL_S: '3' },
    });
    maestro('echo "[Passed] a-inline (1s)"; sleep 60');
    const stuck = run();
    expect(stuck.status, stuck.stderr).toBe(124);
    expect(stuck.stdout).toContain('[Passed] a-inline');
    expect(stuck.stderr).toMatch(/No line from Maestro for 3 s/);
    // Stuck before its first word, as a frozen start is.
    writeFileSync(path.join(root, 'bin', 'maestro'), '#!/usr/bin/env bash\nsleep 60\n');
    rmSync(path.join(root, 'out'), { recursive: true, force: true });
    mkdirSync(path.join(root, 'out'));
    expect(run().status).toBe(124);
    maestro('for i in 1 2 3 4 5; do echo "flow $i"; sleep 1; done; exit 1');
    expect(run().status).toBe(1);
  }, 45_000);

  it('fails loudly on a tags key it cannot read', () => {
    flow('a-inline', 'tags: [android]');
    flow('b-odd', 'tags: android, ios');
    const out = shard('android', '1/1');
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/b-odd\.yaml: cannot read its tags/);
  });
});

describe('emulator-ci.sh checkout: vetted refs only', () => {
  let tmp: string;
  let origin: string;
  let work: string;
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd, stdio: 'pipe' }).toString().trim();
  const commit = (msg: string) => {
    git(origin, 'commit', '-q', '--allow-empty', '-m', msg);
    return git(origin, 'rev-parse', 'HEAD');
  };
  let mainSha: string;
  let featureSha: string;
  let prSha: string;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(tmpdir(), 'bw-ci-checkout-'));
    origin = path.join(tmp, 'origin');
    work = path.join(tmp, 'work');
    mkdirSync(origin);
    mkdirSync(work);
    git(origin, 'init', '-q', '-b', 'main');
    git(origin, 'config', 'uploadpack.allowFilter', 'true');
    git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    writeFileSync(path.join(origin, 'app.txt'), 'app\n');
    git(origin, 'add', 'app.txt');
    mainSha = commit('main');
    git(origin, 'checkout', '-q', '-b', 'feature');
    featureSha = commit('feature');
    // A pull request head that is on no branch (as a fork's would be).
    git(origin, 'checkout', '-q', '--detach', 'main');
    prSha = commit('fork pr');
    git(origin, 'update-ref', 'refs/pull/1/head', prSha);
    git(origin, 'checkout', '-q', 'main');
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const checkout = (ref: string, env: Record<string, string> = {}) =>
    spawnSync('bash', [CI, 'checkout', ref], {
      cwd: work,
      encoding: 'utf8',
      env: { ...process.env, BW_CI_REMOTE: `file://${origin}`, RUNNER_TEMP: tmp, ...env },
    });

  it('checks out a branch of the repository, and says whether the commit is on main', () => {
    const out = checkout('main');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toBe(`sha=${mainSha}\nmain=true\n`);
    expect(git(work, 'rev-parse', 'HEAD')).toBe(mainSha);
    expect(readFileSync(path.join(work, 'app.txt'), 'utf8')).toBe('app\n');
  });

  it('goes on when its temporary clone cannot be deleted, and git does no clean-up of its own in it', () => {
    // Seen in the cloud: "rm: cannot remove '.../objects': Directory not empty" ended a job before any flow.
    const bin = path.join(tmp, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'rm'), '#!/bin/sh\necho "rm: Directory not empty" >&2\nexit 1\n', { mode: 0o755 });
    const out = checkout('main', { PATH: `${bin}:${process.env.PATH}` });
    expect(out.stderr).toContain('Directory not empty');
    expect(out.status, out.stderr).toBe(0);
    expect(git(work, 'rev-parse', 'HEAD')).toBe(mainSha);
    const vet = path.join(tmp, readdirSync(tmp).find((f) => f.startsWith('bw-vet.')) ?? 'none');
    expect(git(vet, 'config', '--local', 'gc.auto')).toBe('0');
    expect(git(vet, 'config', '--local', 'maintenance.auto')).toBe('false');
  });

  it('takes a sha on another branch, not on main', () => {
    const out = checkout(featureSha);
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toBe(`sha=${featureSha}\nmain=false\n`);
  });

  it('refuses a pull request ref', () => {
    const out = checkout('refs/pull/1/head');
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/pull request ref/);
  });

  it('refuses a commit that is on no branch of the repository', () => {
    const out = checkout(prSha);
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/Refused/);
    expect(spawnSync('git', ['rev-parse', '-q', '--verify', 'HEAD'], { cwd: work }).status).not.toBe(0);
  });
});
