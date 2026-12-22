import { expect, it } from 'vitest';

/**
 * The app runs on iOS 15 (ios/App/Podfile), whose Safari has no regex
 * lookbehind: one `(?<=` in a module and the app opens blank (Dec 21 review).
 */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

it('no regex lookbehind in the app', () => {
  expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
  expect(Object.entries(SOURCES).filter(([, s]) => /\(\?<[=!]/.test(s)).map(([f]) => f)).toEqual([]);
});
