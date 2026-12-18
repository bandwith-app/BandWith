import { describe, it, expect, vi } from 'vitest';

// Codex re-review 12-17 (#701 rev 2, H3): the residency page reads only its
// band's nights. A night of another band linked to the series (before 263's
// trigger) must not show up, nor be marked paid with the month.
type Call = { table: string; ops: [string, unknown[]][] };
const calls = vi.hoisted(() => [] as { table: string; ops: [string, unknown[]][] }[]);
vi.mock('@/lib/supabase', () => {
  const chain = (call: Call, result: () => unknown) => {
    const q: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in', 'order']) {
      q[op] = (...a: unknown[]) => { call.ops.push([op, a]); return q; };
    }
    q.maybeSingle = () => Promise.resolve(result());
    q.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej);
    return q;
  };
  return {
    supabase: {
      from: (table: string) => {
        const call: Call = { table, ops: [] };
        calls.push(call);
        return chain(call, () =>
          table === 'gig_series'
            ? { data: { id: 's1', band_id: 'band-a', weekdays: [5] }, error: null }
            : { data: [], error: null },
        );
      },
      rpc: () => Promise.resolve({ data: [], error: null }),
    },
  };
});

import { loadResidency } from '../residency';

describe('loadResidency', () => {
  it("asks for the series' nights of its own band only", async () => {
    const r = await loadResidency('s1', { admin: true });
    expect(r.error).toBeNull();
    const nights = calls.find((c) => c.table === 'events');
    expect(nights?.ops).toContainEqual(['eq', ['series_id', 's1']]);
    expect(nights?.ops).toContainEqual(['eq', ['band_id', 'band-a']]);
  });
});

// Codex round 4 (#701): the page counts from the band's today, so it reads the band's zone.
describe("loadResidency: the band's zone", () => {
  it("reads the series' band's time zone", async () => {
    calls.length = 0;
    const r = await loadResidency('s1', { admin: true });
    const band = calls.find((c) => c.table === 'bands');
    expect(band?.ops).toContainEqual(['select', ['time_zone']]);
    expect(band?.ops).toContainEqual(['eq', ['id', 'band-a']]);
    expect(r.data).toHaveProperty('time_zone');
  });
});
