/**
 * Every leave question tells whoever asked when the user stays: a screen that
 * registers a guard takes `cancel` (12-21: five never did, so a move kept waiting).
 */
import { describe, expect, it } from 'vitest';

const files = import.meta.glob('../../app/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const calls = Object.entries(files)
  .filter(([f]) => !f.includes('__tests__'))
  .flatMap(([f, code]) => [...code.matchAll(/useUnsavedGuard\([^;{]*?\(([^()]*)\) =>/g)].map((m) => ({ file: f.split('/').pop()!, args: m[1] })));

describe('useUnsavedGuard', () => {
  it('is found where it is used', () => expect(calls.length).toBeGreaterThan(9));
  it.each(calls)('$file takes cancel', ({ args }) => expect(args).toBe('proceed, cancel'));
});
