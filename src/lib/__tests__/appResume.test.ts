import { expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor/app', () => ({ App: {} }));

it('openedAt: before anything a return asks for, however slow the phone is at it', async () => {
  vi.useFakeTimers({ now: 10_000 });
  const { onAppResume, openedAt } = await import('../appResume');
  expect(openedAt()).toBe(10_000);
  vi.setSystemTime(60_000);
  let askedAt = 0;
  onAppResume(() => { askedAt = Date.now(); vi.setSystemTime(Date.now() + 700); });
  onAppResume(() => { expect(askedAt).toBeGreaterThanOrEqual(openedAt()); });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(askedAt).toBe(60_000);
  expect(openedAt()).toBe(60_000);
  vi.useRealTimers();
});
