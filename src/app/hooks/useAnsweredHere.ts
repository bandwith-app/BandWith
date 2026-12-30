import React from 'react';
import { OUTBOX_EVENT, readOutbox } from '@/lib/rehearsalNotesOutbox';

/** Members' ideas to practice a song (371) this device said yes to with no signal: the ask waits here, and they aren't waiting any more. */
export const answeredHere = (userId: string | null | undefined, bandId?: string | null): string[] =>
  readOutbox(userId).flatMap((o) => (o.kind === 'save' && (!bandId || o.note.bandId === bandId) ? o.note.ideas ?? [] : []));

export function useAnsweredHere(userId: string | null | undefined, bandId?: string | null): ReadonlySet<string> {
  const [ids, setIds] = React.useState('');
  React.useEffect(() => {
    const read = () => setIds(answeredHere(userId, bandId).sort().join());
    read();
    window.addEventListener(OUTBOX_EVENT, read);
    return () => window.removeEventListener(OUTBOX_EVENT, read);
  }, [userId, bandId]);
  return React.useMemo(() => new Set(ids ? ids.split(',') : []), [ids]);
}
