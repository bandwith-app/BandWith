import { supabase } from '@/lib/supabase';
import { deletionRefusalMessage } from '@/lib/deletionRefusal';

/**
 * Name the stage manager of one event (plans L4, migration 219), or take it
 * away (null: the band's admins only). The band's admins only (the events
 * UPDATE policy); the server refuses anyone who is not an active member of
 * the event's band, and someone whose account is being deleted (180's
 * guard): that one comes back with its reason in the app's words (`say`).
 */
export async function setEventStageManager(eventId: string, userId: string | null): Promise<{ error: Error | null; say?: string }> {
  try {
    const { data, error } = await supabase
      .from('events')
      .update({ stage_manager_user_id: userId })
      .eq('id', eventId)
      .select('id, stage_manager_user_id')
      .maybeSingle();
    if (error) {
      const say = deletionRefusalMessage(error);
      return say ? { error: new Error(error.message), say } : { error: new Error(error.message) };
    }
    // No row back: not this band's admin (RLS), or the event is gone.
    if (!data) return { error: new Error('not saved') };
    return { error: null };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }
}
