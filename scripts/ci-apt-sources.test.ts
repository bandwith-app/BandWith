import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Some GitHub runners start with an empty /etc/apt/sources.list.d/ubuntu.sources
// (actions/runner-images#15501): scripts/ci-apt-sources.sh writes it back, and
// leaves a runner that has its Ubuntu source alone.
const root = path.resolve(__dirname, '..');
const script = path.join(root, 'scripts/ci-apt-sources.sh');

const MICROSOFT =
  'deb [arch=amd64,arm64,armhf signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/ubuntu/26.04/prod resolute main\n';
const MIRRORS =
  'http://us-west-2.ec2.archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://archive.ubuntu.com/ubuntu/\tpriority:2\n';
const deb822 = (uri: string) =>
  `Types: deb\nURIs: ${uri}\nSuites: resolute resolute-updates\nComponents: main universe\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n`;

let dir: string;
let apt: string;
const file = (name: string) => path.join(apt, name);
const run = () =>
  execFileSync('bash', [script, apt, path.join(dir, 'os-release')], { encoding: 'utf8', stdio: 'pipe' });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'bw-apt-'));
  apt = path.join(dir, 'apt');
  mkdirSync(file('sources.list.d'), { recursive: true });
  writeFileSync(path.join(dir, 'os-release'), 'ID=ubuntu\nVERSION_ID="26.04"\nVERSION_CODENAME=resolute\n');
  writeFileSync(file('sources.list'), '# Ubuntu sources have moved to /etc/apt/sources.list.d/ubuntu.sources\n');
  writeFileSync(file('sources.list.d/microsoft-prod.list'), MICROSOFT);
  writeFileSync(file('apt-mirrors.txt'), MIRRORS);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('ci-apt-sources.sh', () => {
  const ubuntu = 'sources.list.d/ubuntu.sources';

  it.each([
    ['empty', ''],
    ['missing', null],
    ['only comments', '# URIs: http://archive.ubuntu.com/ubuntu/\n'],
  ])('writes the source for the runner release when the file is %s', (_name, content) => {
    if (content !== null) writeFileSync(file(ubuntu), content);
    const out = run();
    expect(readFileSync(file(ubuntu), 'utf8')).toBe(
      [
        'Types: deb',
        `URIs: mirror+file:${file('apt-mirrors.txt')}`,
        'Suites: resolute resolute-updates resolute-security',
        'Components: main universe',
        'Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg',
        '',
      ].join('\n'),
    );
    expect(out.trim().split('\n')).toHaveLength(1);
    expect(out).toContain('no Ubuntu archive source');
    expect(readFileSync(file('sources.list.d/microsoft-prod.list'), 'utf8')).toBe(MICROSOFT);
    // Once repaired, a second run has nothing to do.
    expect(run()).toBe('');
  });

  it.each([
    ['empty', ''],
    ['missing', null],
  ])('goes to the main archive when the mirror list is %s', (_name, content) => {
    if (content === null) rmSync(file('apt-mirrors.txt'));
    else writeFileSync(file('apt-mirrors.txt'), content);
    run();
    expect(readFileSync(file(ubuntu), 'utf8')).toContain('\nURIs: http://archive.ubuntu.com/ubuntu/\n');
  });

  it.each([
    ['mirror list', ubuntu, deb822('mirror+file:/etc/apt/apt-mirrors.txt')],
    ['Azure mirror', ubuntu, deb822('http://azure.archive.ubuntu.com/ubuntu/')],
    ['one-line format', 'sources.list', 'deb http://archive.ubuntu.com/ubuntu/ noble main universe\n'],
  ])('leaves a healthy runner as it is (%s)', (_name, where, content) => {
    writeFileSync(file(where), content);
    expect(run()).toBe('');
    expect(readFileSync(file(where), 'utf8')).toBe(content);
    if (where !== ubuntu) expect(existsSync(file(ubuntu))).toBe(false);
  });

  // 12-20 (#716, E2E 8/32): packages.microsoft.com answered 403 to apt update
  // and all three install-deps tries failed on a source the browsers never use.
  it('drops the non-Ubuntu apt sources before retrying install-deps', () => {
    const action = readFileSync(path.join(root, '.github/actions/e2e-setup/action.yml'), 'utf8');
    const loop = action.slice(action.indexOf('for i in 1 2 3; do'), action.indexOf('playwright install-deps chromium webkit'));
    expect(loop).toMatch(/if \[ "\$i" -ge 2 \]; then/);
    expect(loop).toMatch(/\/etc\/apt\/sources\.list\.d\/\*\.list \/etc\/apt\/sources\.list\.d\/\*\.sources/);
    expect(loop).toMatch(/grep -qsE '\(ubuntu\\\.com\/ubuntu\|mirror\\\+file:\)' "\$f" \|\| sudo mv "\$f" "\$f\.off"/);
  });

  it('runs in the E2E setup before anything installs system packages', () => {
    const action = readFileSync(path.join(root, '.github/actions/e2e-setup/action.yml'), 'utf8');
    const at = action.indexOf('run: sudo bash scripts/ci-apt-sources.sh');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(action.indexOf('playwright install --with-deps'));
    expect(at).toBeLessThan(action.indexOf('playwright install-deps'));
  });
});
