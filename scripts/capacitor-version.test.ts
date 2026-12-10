/**
 * GHSA-rvm3-566m-v7fv: the native apps must be built with a fixed Capacitor.
 * Checks every copy in both lockfiles (pnpm builds the apps and CI; npm is
 * the second lockfile) and the iOS pods, so a later install cannot bring an
 * affected version back.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const read = (file: string) => readFileSync(path.resolve(__dirname, '..', file), 'utf8');

/** First fixed release of each line; 8.0–8.3 never got one. */
const isFixed = (version: string): boolean => {
  const [major, minor, patch] = version.split(/[.-]/).map(Number);
  const from = (m: number, p: number) => minor > m || (minor === m && patch >= p);
  if (major === 6) return from(2, 2);
  if (major === 7) return from(6, 9);
  if (major === 8) return minor === 5 ? patch >= 1 : from(4, 3);
  return major > 8;
};

const NATIVE = ['android', 'ios'];
const pnpmCopies = () =>
  [...read('pnpm-lock.yaml').matchAll(/^ {2}'@capacitor\/(android|ios|core|cli)@([^'(]+)':$/gm)].map((m) => ({ name: m[1], version: m[2] }));
const npmCopies = () =>
  Object.entries((JSON.parse(read('package-lock.json')) as { packages: Record<string, { version?: string }> }).packages)
    .map(([key, value]) => ({ name: key.match(/node_modules\/@capacitor\/(android|ios|core|cli)$/)?.[1], version: value.version ?? '' }))
    .filter((c): c is { name: string; version: string } => !!c.name);
const sorted = (copies: { name: string; version: string }[]) => [...new Set(copies.map((c) => `${c.name}@${c.version}`))].sort();

describe('Capacitor version (GHSA-rvm3-566m-v7fv)', () => {
  it.each([
    ['8.4.0', false], ['8.4.2', false], ['8.4.3', true], ['8.5.0', false], ['8.5.1', true], ['8.6.0', true],
    ['8.1.0', false], ['7.5.0', false], ['7.6.6', false], ['7.6.9', true], ['9.0.0', true],
  ])('%s fixed: %s', (version, fixed) => expect(isFixed(version)).toBe(fixed));

  it.each([['pnpm-lock.yaml', pnpmCopies], ['package-lock.json', npmCopies]] as const)('%s has only fixed copies', (_file, copies) => {
    const native = copies().filter((c) => NATIVE.includes(c.name));
    expect(new Set(native.map((c) => c.name))).toEqual(new Set(NATIVE));
    expect(native.filter((c) => !isFixed(c.version))).toEqual([]);
  });

  it('both lockfiles hold the same Capacitor versions', () => {
    expect(sorted(npmCopies())).toEqual(sorted(pnpmCopies()));
  });

  it('the iOS pods are built from the same fixed version', () => {
    const pods = [...read('ios/App/Podfile.lock').matchAll(/^ {2}- (Capacitor|CapacitorCordova) \(([\d.]+)\):?$/gm)].map((m) => m[2]);
    const ios8 = pnpmCopies().find((c) => c.name === 'ios' && c.version.startsWith('8.'))?.version;
    expect(pods).toEqual([ios8, ios8]);
    expect(pods.every(isFixed)).toBe(true);
  });
});
