import { useOptionalBand } from '@/lib/BandContext';
import { personName } from '@/lib/personName';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

/** Asked from the song's page (no rehearsal behind it): the name of who asked. Null for a rehearsal's note. */
export function useAskedBy(): (n: Pick<RehearsalNote, 'eventId' | 'createdBy'> | undefined) => string | null {
  const members = (useOptionalBand()?.selectedBand as { members?: { user_id?: string; profile?: Parameters<typeof personName>[0] }[] } | null | undefined)?.members;
  return (n) => (!n || n.eventId ? null : personName(members?.find((m) => m.user_id === n.createdBy)?.profile, '') || null);
}
