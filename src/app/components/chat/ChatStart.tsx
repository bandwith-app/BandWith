import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { StartColumn, StartPage, type StartRow } from '@/app/components/bw/StartPage';
import { MARK_AT_THE_EDGE, OfflineDot, useOfflineNamed } from '@/app/components/bw/OfflineDot';
import { Calendar, Edit, User, Users } from '@/app/components/icons';
import { useT } from '@/lib/i18n';

export type NewChatTab = 'direct' | 'band' | 'event';

/** Which of the three ways has somebody to write to; `band`: the band's name. */
export interface ChatWays {
  direct: boolean;
  band: string | null;
  event: boolean;
}

interface Props {
  ways: ChatWays;
  onStart: (tab?: NewChatTab) => void;
  /** The one sentence under the title: what is true of the list right now. */
  line?: React.ReactNode;
  /** Under the ways: the chats not read, with its retry. */
  children?: React.ReactNode;
}

/** "Start a conversation": beside the chat list while none is open, and the Chat page itself while there is none. */
export const ChatStart: React.FC<Props & { column?: boolean }> = ({ ways, onStart, line, column, children }) => {
  const t = useT();
  const { name, off } = useOfflineNamed(t('New chat'), true);
  const rows: StartRow[] = [
    ...(ways.direct ? [{ icon: <User />, title: t('One bandmate'), line: t('Just the two of you'), onClick: () => onStart('direct') }] : []),
    ...(ways.band ? [{ icon: <Users />, title: t('The whole band'), line: t('Everybody in {band}', { band: ways.band }), onClick: () => onStart('band') }] : []),
    ...(ways.event ? [{ icon: <Calendar />, title: t('The people on a gig'), line: t('Who plays that night, subs too'), onClick: () => onStart('event') }] : []),
  ];
  const action = (
    <PillButton size="main" icon={<Edit className="w-[18px] h-[18px] shrink-0" />} aria-label={name} data-start-chat onClick={() => onStart()}>
      {t('New chat')}
      {off && <OfflineDot className={MARK_AT_THE_EDGE} />}
    </PillButton>
  );
  const Page = column ? StartColumn : StartPage;
  return <Page title={t('Start a conversation')} line={line} rows={rows} action={action} {...(column ? { testId: 'chat-start' } : {})}>{children}</Page>;
};
