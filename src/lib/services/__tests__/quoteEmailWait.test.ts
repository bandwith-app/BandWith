/** Dec 26: the wait before another email compares the server's time with the phone's: a clock behind made it hours. */
import { expect, it, vi } from 'vitest';

const NOW = Date.parse('2026-11-16T15:00:00Z');
vi.mock('@/lib/supabase', () => {
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq']) q[k] = () => q;
  q.maybeSingle = async () => ({ data: { last_emailed_at: '2026-11-16T14:59:40Z', version_at: null }, error: null });
  return { supabase: { from: () => q } };
});

import { getQuoteEmailWait } from '../quoteLinks';

it.each([
  ['right: the rest of the minute', 0, 40_000],
  ['five hours behind: the server decides, nobody waits for hours', -5, 0],
  ['five hours ahead: the server decides', 5, 0],
])('this phone’s clock %s', async (_name, hours, wait) => {
  expect(await getQuoteEmailWait('q1', null, NOW + hours * 3_600_000)).toBe(wait);
});
