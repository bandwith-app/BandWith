/**
 * Try again for a lineup that did not save with its gig or rehearsal (Dec 20
 * feedback 78): the lineup first, then what follows it (the invites). It is
 * never written over a newer lineup: one filled in by hand since, or by
 * another admin, stays. Over only when everyone of ours is on it; else the
 * card says the lineup changed and ours was not saved (#742 R1).
 */
import { accountEpoch } from '@/lib/deviceAccount';
import { supabase } from '@/lib/supabase';
import { putUnsavedPart, unsavedParts } from '@/lib/unsavedEventParts';

type Who = { user_id: string; role?: string | null };

export interface LineupRetry {
  eventId: string;
  /** The lineup this try again writes. */
  ours: Who[];
  /** What was on the server when the save failed (null: it could not be read). A new event: nothing. */
  before: Who[] | null;
  /** When `before` could not be read: who was on it as the editor opened (ids). */
  loaded?: string[];
  /** Who this save takes off, declined ones too. */
  removed?: string[];
  /** Writes the lineup. True once saved. */
  write: () => Promise<boolean>;
  /** Once saved: the invites, then the page reloads its members. */
  after: () => Promise<void>;
}

/** The lineup on the server, or null when it cannot be read. */
export async function readLineup(eventId: string): Promise<Who[] | null> {
  try {
    const { data, error } = await supabase.from('event_members').select('user_id, role').eq('event_id', eventId);
    return error ? null : ((data || []) as Who[]);
  } catch {
    return null;
  }
}

const stamp = (rows: Who[], withRole = true) =>
  rows.map((r) => (withRole ? `${r.user_id}:${r.role || ''}` : r.user_id)).sort().join('|');

export function lineupRetry({ eventId, ours, before, loaded, removed = [], write, after }: LineupRetry): () => Promise<boolean> {
  const retry = async (): Promise<boolean> => {
    // Its account left during a step: the next one is not run as whoever came in.
    const epoch = accountEpoch();
    const now = await readLineup(eventId);
    if (!now || epoch !== accountEpoch()) return false;
    const unchanged = before
      ? stamp(now) === stamp(before)
      : stamp(now, false) === (loaded ?? []).filter((id) => !removed.includes(id)).sort().join('|');
    if (unchanged) {
      if (!(await write()) || epoch !== accountEpoch()) return false;
    } else {
      const on = new Set(now.map((r) => r.user_id));
      const missing = ours.filter((r) => !on.has(r.user_id)).length;
      // Compared by person: ours all on it, and nobody this save was taking off.
      // A lineup emptied by this save is over only if it is empty.
      const kept = new Set(ours.map((r) => r.user_id));
      const gone = [...removed, ...(before ? before.map((r) => r.user_id) : loaded ?? []).filter((id) => !kept.has(id))];
      if (missing > 0 || gone.some((id) => on.has(id)) || (ours.length === 0 && now.length > 0)) {
        if (unsavedParts(eventId).some((p) => p.key === 'lineup')) putUnsavedPart(eventId, { key: 'lineup', changed: true, count: missing, retry });
        return false;
      }
    }
    // Saved (by this try, or already there: its answer was lost): the invites.
    await after();
    return true;
  };
  return retry;
}
