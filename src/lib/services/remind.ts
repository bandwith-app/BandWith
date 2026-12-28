/**
 * Remind (350): the admins ask again who hasn't answered an event (a gig, a rehearsal, a possible gig's date) or a poll.
 * Who that is, and "once every 24 hours for each person", are the server's to say: the app only shows it.
 */
import { supabase } from '@/lib/supabase';

export type RemindKind = 'event' | 'poll';
export interface Waiting {
  userId: string;
  name: string;
  /** Reminded less than 24 hours ago. */
  remindedAt: string | null;
  /** Said "I'm free" while the gig was only possible: still to confirm. */
  saidFree: boolean;
}

/** Null: not known (no signal, or a database without 350): nothing is offered. */
export async function fetchWaiting(kind: RemindKind, id: string): Promise<Waiting[] | null> {
  const { data, error } = await supabase.rpc('bw_lineup_waiting', { p_kind: kind, p_id: id });
  if (error || !Array.isArray(data)) return null;
  return data.map((r: { user_id: string; name: string | null; reminded_at: string | null; said_free: boolean | null }) => ({ userId: r.user_id, name: r.name || '', remindedAt: r.reminded_at, saidFree: !!r.said_free }));
}

export async function sendReminder(kind: RemindKind, id: string): Promise<{ sent: string[] } | null> {
  const { data, error } = await supabase.rpc('bw_remind_unanswered', { p_kind: kind, p_id: id });
  if (error || !data) return null;
  const sent = (data as { sent?: unknown }).sent;
  return { sent: Array.isArray(sent) ? sent.map(String) : [] };
}
