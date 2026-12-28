import { describe, expect, it, vi, beforeEach } from 'vitest';

const result: { data: unknown; error: unknown } = { data: null, error: null };
const updates: unknown[] = [];
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => result }) }),
      update: (u: unknown) => {
        updates.push(u);
        return { eq: async () => ({ error: result.error }) };
      },
    }),
  },
}));

import { getCountsIn, setCountsIn } from '../countsIn';

beforeEach(() => {
  result.data = null;
  result.error = null;
  updates.length = 0;
});

describe('who counts the band in (363)', () => {
  it('reads the app or the band; before 363 (no column) or on any error it isn’t known', async () => {
    result.data = { count_in_by: 'band' };
    expect(await getCountsIn('b')).toBe('band');
    result.data = { count_in_by: 'app' };
    expect(await getCountsIn('b')).toBe('app');
    result.data = null;
    result.error = { code: '42703', message: 'column bands.count_in_by does not exist' };
    expect(await getCountsIn('b')).toBeNull();
  });

  it('saves only that column', async () => {
    expect(await setCountsIn('b', 'band')).toEqual({ error: null });
    expect(updates).toEqual([{ count_in_by: 'band' }]);
  });
});
