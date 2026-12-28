import { describe, it, expect, vi } from 'vitest';
import sql079 from '../../../../supabase/migrations/079_band_member_fees_revoke.sql?raw';
import sql080 from '../../../../supabase/migrations/080_band_private_revoke.sql?raw';
import sql081 from '../../../../supabase/migrations/081_event_private_revoke.sql?raw';
import sql216 from '../../../../supabase/migrations/216_plans_bandleader_band_tz.sql?raw';
import sql219 from '../../../../supabase/migrations/219_event_stage_manager.sql?raw';
import sql247 from '../../../../supabase/migrations/247_gig_guests_duration.sql?raw';
import sql250 from '../../../../supabase/migrations/250_gig_residency.sql?raw';
import sql307 from '../../../../supabase/migrations/307_gig_not_needed.sql?raw';
import sql357 from '../../../../supabase/migrations/357_moved_from.sql?raw';
import sql359 from '../../../../supabase/migrations/359_gig_for_the_band.sql?raw';

vi.mock('@/lib/supabase', () => ({ supabase: {}, getSafeUser: async () => ({ data: { user: null } }) }));

import { BAND_MEMBER_COLUMNS } from '../bandMemberFees';
import { BAND_PUBLIC_COLUMNS } from '../bandPrivate';
import { EVENT_MOVED_COLUMNS, EVENT_PUBLIC_COLUMNS } from '../eventPrivate';

/** Columns granted by `GRANT SELECT (...) ON public.<table>` in a migration. */
const granted = (sql: string, table: string): string[] => {
  const m = sql.match(new RegExp(`GRANT SELECT \\(([^)]+)\\)\\s+ON public\\.${table} TO authenticated`));
  if (!m) throw new Error(`no column GRANT on ${table}`);
  return m[1].split(',').map((c: string) => c.trim()).sort();
};
const cols = (list: string) => list.split(',').map((c: string) => c.trim()).sort();

// After the step-2 revokes the app may read only the granted columns: a
// column added to a list in code but not to the GRANT would fail every load.
describe('column grants match what the app reads (079-081)', () => {
  it('band_members', () => expect(granted(sql079, 'band_members')).toEqual(cols(BAND_MEMBER_COLUMNS)));
  // 216 adds the band's time zone, which says whether a band with no country is American.
  it('bands', () => {
    expect(sql216).toContain('GRANT SELECT (time_zone), INSERT (time_zone), UPDATE (time_zone) ON public.bands TO authenticated;');
    expect([...granted(sql080, 'bands'), 'time_zone'].sort()).toEqual(cols(BAND_PUBLIC_COLUMNS));
  });
  // 219 adds the event's stage manager (plans L4); 247 the gig's guests and performance duration; 250 the residency series; 359 For the band.
  it('events', () => expect([...granted(sql081, 'events'), ...granted(sql219, 'events'), ...granted(sql247, 'events'), ...granted(sql250, 'events'), ...granted(sql307, 'events'), ...granted(sql359, 'events')].sort()).toEqual(cols(EVENT_PUBLIC_COLUMNS)));
  // 357's is asked for on its own: a server without it still answers (eventPrivate.ts).
  it('events, with the date a moved night left', () => expect([...cols(EVENT_PUBLIC_COLUMNS), ...granted(sql357, 'events')].sort()).toEqual(cols(EVENT_MOVED_COLUMNS)));
});
