import { useMemo, useSyncExternalStore } from 'react';
import { onUntoldChange, untoldAnswers, untoldRaw, type AnswerNoticeInput } from '@/lib/answerNotice';
import { isDeviceAccount, onDeviceAccountChange } from '@/lib/deviceAccount';

const subscribe = (fn: () => void) => {
  const offs = [onUntoldChange(fn), onDeviceAccountChange(fn)];
  return () => offs.forEach((off) => off());
};

/**
 * The saved answers the band's admins were not told about yet, kept on this phone: shown until
 * they are, and only to the account that gave them (it finds them again at its next sign-in).
 */
export function useUntoldAnswers(userId: string | null | undefined): AnswerNoticeInput[] {
  const raw = useSyncExternalStore(subscribe, () => (isDeviceAccount(userId) ? untoldRaw(userId) : null), () => null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again when what is kept changes
  return useMemo(() => (userId && raw ? untoldAnswers(userId) : []), [userId, raw]);
}
