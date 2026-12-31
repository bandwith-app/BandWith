import React from 'react';
import { OUTBOX_EVENT, readOutbox, sentIdeas } from '@/lib/rehearsalNotesOutbox';
import { SUGGESTIONS_CHANGED } from '@/lib/services/songSuggestions';

/**
 * Members' ideas to practice a song (371) this device said yes to: the ask waits here with no signal, or has gone since.
 * They aren't waiting any more, though a list read before still says so. One the server refused leaves, and waits again.
 */
export const answeredHere = (userId: string | null | undefined, bandId?: string | null): string[] => [
  ...new Set([...sentIdeas(), ...readOutbox(userId).flatMap((o) => (o.kind === 'save' && (!bandId || o.note.bandId === bandId) ? o.note.ideas ?? [] : []))]),
];

export function useAnsweredHere(userId: string | null | undefined, bandId?: string | null): ReadonlySet<string> {
  const [ids, setIds] = React.useState(() => answeredHere(userId, bandId).sort().join());
  React.useEffect(() => {
    const read = () => setIds(answeredHere(userId, bandId).sort().join());
    read();
    window.addEventListener(OUTBOX_EVENT, read);
    window.addEventListener(SUGGESTIONS_CHANGED, read);
    return () => {
      window.removeEventListener(OUTBOX_EVENT, read);
      window.removeEventListener(SUGGESTIONS_CHANGED, read);
    };
  }, [userId, bandId]);
  return React.useMemo(() => new Set(ids ? ids.split(',') : []), [ids]);
}
