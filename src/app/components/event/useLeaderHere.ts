import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { leaveStageChannel, stageChannelLeaving } from '@/lib/stageChannel';
import { stageTopic } from '@/lib/stageLive';

export interface LeaderHere {
  here: boolean;
  /** Their first name, when their phone says it. */
  name: string | null;
}
const NOBODY: LeaderHere = { here: false, name: null };

/**
 * Whether somebody leads this event in Live right now, for the screens outside Live (the event's page). It only
 * listens: nobody in Live sees this phone. `on` false while Live is open here: useStageLive has the channel then.
 */
export function useLeaderHere(eventId: string | undefined, on: boolean): LeaderHere {
  const [leader, setLeader] = useState<LeaderHere>(NOBODY);
  /** The channel was still being left: again now that it is free. */
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on || !eventId) return;
    const topic = stageTopic(eventId);
    let stop = false;
    const busy = stageChannelLeaving(topic);
    if (busy) {
      void busy.then(() => {
        if (!stop) setTurn((n) => n + 1);
      });
      return () => {
        stop = true;
      };
    }
    const leaders = new Map<string, string | null>();
    const show = () => {
      if (stop) return;
      const names = [...leaders.values()];
      setLeader(names.length === 0 ? NOBODY : { here: true, name: names.find(Boolean) ?? null });
    };
    const channel = supabase.channel(topic, { config: { private: true } });
    channel
      .on('presence', { event: 'join' }, (msg: { key?: string; newPresences?: Array<{ lead?: unknown; name?: unknown }> }) => {
        if (!msg?.key || !msg.newPresences?.length) return;
        const leads = msg.newPresences.find((p) => p?.lead === true);
        if (leads) leaders.set(msg.key, typeof leads.name === 'string' ? leads.name.trim().split(/\s+/)[0]?.slice(0, 40) || null : null);
        else leaders.delete(msg.key);
        show();
      })
      .on('presence', { event: 'leave' }, (msg: { key?: string; currentPresences?: unknown[] }) => {
        // An old presence leaving after the same phone joined again (a reconnect): still here.
        if (!msg?.key || msg.currentPresences?.length) return;
        leaders.delete(msg.key);
        show();
      })
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') return;
        leaders.clear();
        show();
      });
    return () => {
      stop = true;
      setLeader(NOBODY);
      leaveStageChannel(topic, channel);
    };
  }, [eventId, on, turn]);
  return leader;
}
