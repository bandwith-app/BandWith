import { useCallback, useEffect, useRef, useState } from 'react';
import { keptRead } from '@/lib/offline/keptCopy';
import { isPollGone } from '@/lib/pollAsks';
import { getRehearsalPoll, type RehearsalPoll } from '@/lib/services/rehearsalPolls';

/**
 * The polls the inbox asks about, whichever band they are of. A poll not read
 * yet is absent (never "gone"); null: deleted. `reload` after a vote. They are
 * read before the inbox opens and again when it does (`open`): dates that came
 * in after the list was drawn pushed the rows under them away from the finger.
 */
export function useInboxPolls(ids: readonly string[], userId: string | null | undefined, open: boolean) {
  const [polls, setPolls] = useState<Record<string, RehearsalPoll | null>>({});
  const key = [...new Set(ids)].sort().join(',');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const read = useCallback(
    async (id: string) => {
      if (!userId) return;
      const { data, error } = await keptRead(`poll:${id}`, null, () => getRehearsalPoll(id, userId));
      if (!alive.current) return;
      if (data) setPolls((p) => ({ ...p, [id]: data }));
      // Read, and not in the band's polls any more (canceled, over): gone too.
      else if (!error || isPollGone(error)) setPolls((p) => ({ ...p, [id]: null }));
    },
    [userId],
  );
  useEffect(() => {
    if (key) key.split(',').forEach((id) => void read(id));
  }, [key, read, open]);
  return { polls, reload: read };
}
