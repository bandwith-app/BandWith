/**
 * Try again for a lineup that did not save with its gig or rehearsal (Dec 20
 * feedback 78): the lineup first, then what follows it (the invites). It is
 * never written over a newer lineup: one filled in by hand since, or by
 * another admin, stays, and its save told whoever it added.
 */
import { supabase } from '@/lib/supabase';

type Who = { user_id: string; role?: string | null };

export interface LineupRetry {
  eventId: string;
  /** The lineup this try again writes. */
  ours: Who[];
  /** What was on the server when the save failed (null: it could not be read). A new event: nothing. */
  before: Who[] | null;
  /** When `before` could not be read: the people the server should still have (ids only). */
  expected?: string[];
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

export function lineupRetry({ eventId, ours, before, expected, write, after }: LineupRetry): () => Promise<boolean> {
  return async () => {
    const now = await readLineup(eventId);
    if (!now) return false;
    const unchanged = before ? stamp(now) === stamp(before) : stamp(now, false) === [...(expected ?? [])].sort().join('|');
    // Ours already there though the save said no (its answer was lost).
    const landed = !unchanged && stamp(now) === stamp(ours);
    if (!unchanged && !landed) return true;
    if (!landed && !(await write())) return false;
    await after();
    return true;
  };
}
