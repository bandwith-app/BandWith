import React, { useEffect, useRef, useState } from 'react';
import { Ban } from '@/app/components/icons';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { showAppToast } from '@/lib/appToast';
import { blockPerson, unblockPerson, useBlockedIds } from '@/lib/blockedPeople';
import { useT } from '@/lib/i18n';
import { onModeration, type BlockFrom, type Person, type ReportTarget } from '@/lib/moderation';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { BarGuard } from './BarGuard';
import { ReportSheet } from './ReportSheet';

/** Above the chat, a person's card and their sheets. */
const Z = 185;

/** Blocking and unblocking with the words for what didn't work. */
export function useBlockActions(userId: string | null | undefined) {
  const t = useT();
  const said = (error: unknown) =>
    isOfflineError(error) || isNoAnswer(error) ? t('No connection. Try again when you’re back online.') : t('That didn’t work. Try again.');
  return {
    block: async (p: Person, where?: BlockFrom): Promise<string | null> => {
      if (!userId) return t('That didn’t work. Try again.');
      try {
        await blockPerson(userId, p.id, where);
        showAppToast(t('You blocked {name}', { name: p.name }), 'success');
        return null;
      } catch (e) {
        return said(e);
      }
    },
    unblock: async (p: Person): Promise<string | null> => {
      if (!userId) return t('That didn’t work. Try again.');
      try {
        await unblockPerson(userId, p.id);
        showAppToast(t('You unblocked {name}', { name: p.name }), 'success');
        return null;
      } catch (e) {
        return said(e);
      }
    },
  };
}

/** The one report sheet and the one block question, for every screen (src/lib/moderation.ts). */
export const ModerationHost: React.FC<{ userId?: string | null }> = ({ userId }) => {
  const t = useT();
  // The last one asked stays while its sheet slides away.
  const [report, setReport] = useState<{ target: ReportTarget; open: boolean; n: number } | null>(null);
  const [person, setPerson] = useState<{ who: Person; where?: BlockFrom; open: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = useRef(0);
  const blockedIds = useBlockedIds(userId);
  const { block } = useBlockActions(userId);

  useEffect(
    () =>
      onModeration((r) => {
        if ('report' in r) setReport({ target: r.report, open: true, n: ++count.current });
        else {
          setError('');
          setPerson({ who: r.block, where: r.where, open: true });
        }
      }),
    [],
  );

  const closeReport = () => setReport((r) => (r ? { ...r, open: false } : r));
  const closePerson = () => setPerson((p) => (p ? { ...p, open: false } : p));
  // A Duo's rail stays above the report sheet's guard, for its Back: another
  // section opened from there, or by a notification, closes the sheet too.
  useCloseOnNavigate(!!report?.open || !!person?.open, () => {
    closeReport();
    closePerson();
  });

  if (!userId) return null;
  const confirm = async () => {
    if (!person || busy) return;
    setBusy(true);
    setError('');
    const problem = await block(person.who, person.where);
    setBusy(false);
    if (problem) setError(problem);
    else setPerson({ ...person, open: false });
  };
  return (
    <>
      {/* Under each sheet's shade: Z - 1, and DeleteChatSheet's own 200. */}
      <BarGuard open={!!report?.open} onClose={closeReport} zIndex={Z - 2} />
      <BarGuard open={!!person?.open} onClose={closePerson} zIndex={199} />
      {report && (
        <ReportSheet
          key={report.n}
          target={report.target}
          userId={userId}
          blocked={!!report.target.person && blockedIds.has(report.target.person.id)}
          open={report.open}
          onClose={closeReport}
          zIndex={Z}
        />
      )}
      <DeleteChatSheet
        open={!!person?.open}
        title={t('Block {name}?', { name: person?.who.name ?? '' })}
        body={`${t('You won’t see {name}’s messages, in band chats too. They aren’t told. Gigs, lineups and fees stay as they are.', { name: person?.who.name ?? '' })} ${t('We are told too, and look at it within 24 hours.')}`}
        confirmLabel={t('Block')}
        confirmIcon={<Ban className="w-4 h-4" aria-hidden />}
        deleting={busy}
        error={error || undefined}
        onCancel={closePerson}
        onConfirm={() => void confirm()}
      />
    </>
  );
};
