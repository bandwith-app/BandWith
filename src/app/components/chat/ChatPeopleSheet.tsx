import React from 'react';
import { BwSheet } from '@/app/components/bw';
import { LineupStatusTag } from '@/app/components/event/LineupSoFar';
import type { LineupStatus } from '@/lib/lineupSoFar';
import { useT } from '@/lib/i18n';

export interface ChatPerson {
  id: string;
  name: string;
  /** Mine: "You" has none of its own. */
  initials?: string;
  you?: boolean;
  admin?: boolean;
  online?: boolean;
  /** Gig chats: their answer to the gig (no fee, ever). */
  answer?: LineupStatus | null;
}

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

const PersonRow: React.FC<{ person: ChatPerson; trailing?: React.ReactNode }> = ({ person, trailing }) => {
  const t = useT();
  return (
    <li className="flex items-center gap-3 py-2.5 min-w-0">
      <span className="relative shrink-0" aria-hidden>
        <span className="w-8 h-8 rounded-full flex items-center justify-center bw-label-xs bg-foreground text-background">
          {person.initials || initialsOf(person.name)}
        </span>
        {person.online && <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-success ring-2 ring-background" />}
      </span>
      <span className="flex-1 min-w-0 truncate bw-body-md">
        <span className="font-semibold">{person.you ? t('You') : person.name}</span>
        {person.admin && <span className="text-muted-foreground"> · {t('Admin')}</span>}
        {person.online && <span className="sr-only"> · {t('Online')}</span>}
      </span>
      {trailing}
    </li>
  );
};

/**
 * UX audit B-3: who is in a band or gig chat, on every screen size (the side
 * pane only shows on the open Duo and the landscape tablet). Gig chats show
 * each person's answer to the gig.
 */
export const ChatPeopleSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  chatName?: string;
  people: ChatPerson[];
}> = ({ open, onClose, chatName, people }) => {
  const t = useT();
  const sorted = [...people].sort((a, b) => Number(!!b.you) - Number(!!a.you) || Number(!!b.admin) - Number(!!a.admin) || a.name.localeCompare(b.name));
  return (
    <BwSheet tone="light" open={open} onClose={onClose} title={t('People in this chat')} overline={chatName} zIndex={101}>
      <ul className="flex flex-col divide-y divide-border" aria-label={t('People in this chat')}>
        {sorted.map((p) => (
          <PersonRow key={p.id} person={p} trailing={p.answer ? <LineupStatusTag status={p.answer} /> : null} />
        ))}
      </ul>
    </BwSheet>
  );
};

/**
 * UX audit B-6: who read one of my messages in a band or gig chat, who only
 * got it, and who not yet (the double tick turns colored only once everyone
 * read it).
 */
export const ReadBySheet: React.FC<{
  open: boolean;
  onClose: () => void;
  overline?: string;
  read: ChatPerson[];
  delivered: ChatPerson[];
  waiting: ChatPerson[];
}> = ({ open, onClose, overline, read, delivered, waiting }) => {
  const t = useT();
  const groups: Array<{ key: string; title: string; people: ChatPerson[] }> = [
    { key: 'read', title: t('Read by'), people: read },
    { key: 'delivered', title: t('Delivered to'), people: delivered },
    { key: 'waiting', title: t('Not delivered yet'), people: waiting },
  ];
  return (
    <BwSheet tone="light" open={open} onClose={onClose} title={t('Message info')} overline={overline} zIndex={102}>
      <div className="flex flex-col gap-4">
        {groups.map((g) => (
          <section key={g.key} aria-label={g.title} className="flex flex-col">
            <h4 className="bw-label-xs uppercase text-muted-foreground flex items-center justify-between">
              <span>{g.title}</span>
              <span className="tabular-nums">{g.people.length}</span>
            </h4>
            {g.people.length === 0 ? (
              <p className="bw-body-sm text-muted-foreground py-2">{t('Nobody yet')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {g.people.map((p) => <PersonRow key={p.id} person={p} />)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </BwSheet>
  );
};
