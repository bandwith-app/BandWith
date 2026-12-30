import { afterEach, expect, it, vi } from 'vitest';

// A pad's call times have no "PM": Italian and Spanish read 16:30, as everywhere else on their pages.
afterEach(() => {
  vi.resetModules();
  document.documentElement.lang = 'en';
});

const faces = async (lang: string) => {
  vi.resetModules();
  document.documentElement.lang = lang;
  const { faceTr } = await import('../src/look3d/faces');
  return (d: string[]) => faceTr(d)[1];
};

it.each([['it', '16:30', '20:30'], ['es', '16:30', '20:30'], ['en', '4:30', '8:30']])('%s: load-in %s, show %s', async (lang, loadIn, show) => {
  const face = await faces(lang);
  expect(face(['Load-in', '4:30'])).toBe(loadIn);
  expect(face(['Show', '8:30'])).toBe(show);
  // Not a time of day.
  expect(face(['Songs', '4:30'])).toBe('4:30');
});
