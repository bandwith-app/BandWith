import { useOptionalBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import { listWords } from '@/lib/listWords';
import { personName } from '@/lib/personName';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

/** The name of somebody in the open band; '' when it isn't known. */
function useNameOf(): (id: string) => string {
  const members = (useOptionalBand()?.selectedBand as { members?: { user_id?: string; profile?: Parameters<typeof personName>[0] }[] } | null | undefined)?.members;
  return (id) => personName(members?.find((m) => m.user_id === id)?.profile, '');
}

/** Asked from the song's page (no rehearsal behind it): the name of who asked. Null for a rehearsal's note, and for what I keep for myself. */
export function useAskedBy(): (n: Pick<RehearsalNote, 'eventId' | 'createdBy' | 'onlyMe'> | undefined) => string | null {
  const nameOf = useNameOf();
  return (n) => (!n || n.eventId || n.onlyMe ? null : nameOf(n.createdBy) || null);
}

/** "Sam O.’s idea": the member an ask came from (371). Null when it was the admin's own. */
export function useIdeaOf(userId: string | null | undefined): (n: Pick<RehearsalNote, 'ideaBy'> | undefined) => string | null {
  const t = useT();
  const nameOf = useNameOf();
  return (n) => {
    if (!n?.ideaBy?.length) return null;
    if (userId && n.ideaBy.includes(userId)) return t('Your idea');
    const names = n.ideaBy.map(nameOf).filter(Boolean);
    return names.length ? t('{name}’s idea', { name: listWords(names) }) : null;
  };
}
