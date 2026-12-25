import { useMemo, useSyncExternalStore } from 'react';
import { onUntoldChange, untoldAnswers, untoldRaw, type AnswerNoticeInput } from '@/lib/answerNotice';

/** The saved answers the band's admins were not told about yet, kept on this phone: shown until they are. */
export function useUntoldAnswers(userId: string | null | undefined): AnswerNoticeInput[] {
  const raw = useSyncExternalStore(onUntoldChange, () => untoldRaw(userId), () => null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again when what is kept changes
  return useMemo(() => (userId && raw ? untoldAnswers(userId) : []), [userId, raw]);
}
