/**
 * The soft update sheet appears only when app_versions.latest_version is set:
 * the release announces a store build once it is live, and only touches
 * latest_version (and store_url), never min_version (that blocks people).
 */
import { describe, expect, it } from 'vitest';

const fs = (await import(/* @vite-ignore */ 'node:fs')) as { readFileSync: (p: string, e: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };
const read = (p: string) => fs.readFileSync(`${process.cwd()}/${p}`, 'utf8');

describe('announce-store-version', () => {
  const script = read('scripts/announce-store-version.sh');
  const checklist = read('docs/release-checklist.md');

  it('sets latest_version only, keeps min_version and an existing store_url', () => {
    expect(script).toMatch(/DO UPDATE SET latest_version = EXCLUDED\.latest_version/);
    expect(script).toMatch(/store_url = coalesce\(EXCLUDED\.store_url, public\.app_versions\.store_url\)/);
    expect(script).not.toMatch(/SET[^;]*min_version\s*=/);
  });

  it('refuses a version that is not digits and dots', () => {
    expect(script).toContain('^[0-9]+(\\.[0-9]+)*$');
  });

  it('is a release step, after the build is live on the store', () => {
    expect(checklist).toMatch(/\*\*Announce the new store build\*\* once it is live for everyone/);
    expect(checklist).toContain('scripts/announce-store-version.sh ios <build number>');
  });
});
