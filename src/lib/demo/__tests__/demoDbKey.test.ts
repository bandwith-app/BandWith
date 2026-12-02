/**
 * The demo database key: bumping it in demoClient makes every browser that
 * already opened the demo load the new seed. The e2e suite, Maestro setup and
 * Academy capture script name the key too; they must all name the same one,
 * or they seed / clear a database the app no longer reads.
 */
import { describe, expect, it } from 'vitest';
import demoClient from '../demoClient.ts?raw';

const others = {
  ...import.meta.glob('/e2e/**/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('/maestro/**/*.js', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('/academy/scripts/*.mjs', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const appKey = (demoClient as string).match(/const DB_KEY = '(bw-demo-db-v\d+)'/)?.[1];

describe('demo database key', () => {
  it('is v7: the Wave 2 seed (stage extras, day of show, payouts) reaches browsers that opened the demo before', () => {
    expect(appKey).toBe('bw-demo-db-v7');
  });

  it('is the same key everywhere it is named', () => {
    const named = Object.entries(others).flatMap(([file, src]) =>
      [...src.matchAll(/bw-demo-db-v\d+/g)].map((m) => `${file}: ${m[0]}`),
    );
    expect(named.length).toBeGreaterThan(5);
    expect(named.filter((n) => !n.endsWith(`: ${appKey}`))).toEqual([]);
  });
});
