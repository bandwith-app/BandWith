import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

/**
 * Realtime has one channel per topic, freed only when the server answers the leave: asked for before that, the one
 * leaving comes back and never joins. The gig page (who leads now) and Live use the same topic one after the other:
 * whoever comes next waits its turn here.
 */
const leaving = new Map<string, Promise<unknown>>();

export function leaveStageChannel(topic: string, channel: RealtimeChannel): void {
  const gone = Promise.resolve(supabase.removeChannel(channel))
    .catch(() => {})
    .then(() => {
      if (leaving.get(topic) === gone) leaving.delete(topic);
    });
  leaving.set(topic, gone);
}

/** The topic still being left, to wait for; null when it is free (offline it is at once; the demo's always is). */
export function stageChannelLeaving(topic: string): Promise<unknown> | null {
  const held = (supabase as Partial<typeof supabase>).getChannels?.().some((c) => c.topic === `realtime:${topic}`);
  return held ? leaving.get(topic) ?? null : null;
}
