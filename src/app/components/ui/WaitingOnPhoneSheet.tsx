import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { getPendingMutations, isKnownKind, subscribeToSyncQueue, unreadableWaiting, type OfflineMutation } from '@/lib/offline/syncQueue';
import { isKeptAction } from '@/lib/offline/keptActionReplay';
import { eventNameOf } from '@/lib/offline/droppedEventChange';
import { isWaitingOp, LIVE_OUTBOX_EVENT, readLiveOutbox, type LiveOp } from '@/lib/liveOutbox';
import { readChatOutboxCount } from '@/lib/offline/storage';
import { useOwedCount } from '@/app/components/money/useMarkPaid';
import { keyText } from '@/app/components/settings/RefusedLiveChanges';

type T = ReturnType<typeof useT>;

export interface WaitingItem {
  key: string;
  group: 'event' | 'repertoire' | 'live';
  text: string;
}

const titleOf = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * What waits on this phone, one line each (audit 12-15 C-18: the bar said
 * "3 changes waiting" and nothing could tell which): gig and rehearsal
 * changes from the offline queue, songs and setlists, then notes, suggestions and setlist
 * orders made in Live. Named by title: the one the change carries, or the gig's or rehearsal's own, with
 * its day. Several changes of one gig are one line that says how many.
 */
export function waitingItems(mutations: readonly OfflineMutation[], live: readonly LiveOp[], t: T): WaitingItem[] {
  const out: WaitingItem[] = [];
  const answered = (eventId: string | null) => {
    const title = eventNameOf(eventId);
    return title ? t('Your answer to {title}', { title }) : t('Your answer to an invite');
  };
  const orderOf = (eventId?: string) => {
    const title = eventNameOf(eventId);
    return title ? `${t('A new setlist order')}: ${title}` : t('A new setlist order');
  };
  // Ticks on a gig's gear (310): one line, however many.
  const ticks = mutations.filter((m) => m.type === 'pack_gear');
  const idOf = (m: OfflineMutation): string => String((m.payload as { eventId?: unknown } | undefined)?.eventId ?? '');
  const edits = new Map<string, OfflineMutation[]>();
  for (const m of mutations) if (m.type === 'update_event' && idOf(m)) edits.set(idOf(m), [...(edits.get(idOf(m)) ?? []), m]);
  for (const m of mutations) {
    if (m.type === 'pack_gear') continue;
    const p = (m.payload ?? {}) as { eventData?: { title?: unknown }; updates?: { title?: unknown } };
    if (m.type === 'create_event') {
      const title = titleOf(p.eventData?.title);
      out.push({ key: m.id, group: 'event', text: title ? t('New: {title}', { title }) : t('A new gig or rehearsal') });
    } else if (m.type === 'update_event') {
      const all = edits.get(idOf(m)) ?? [m];
      if (all[0] !== m) continue;
      // The last name it was given here.
      const named = all.map((x) => titleOf((x.payload as { updates?: { title?: unknown } } | undefined)?.updates?.title)).filter(Boolean).pop();
      const title = eventNameOf(idOf(m), named);
      const text = title ? t('Changed: {title}', { title }) : t('Changes to a gig or rehearsal');
      out.push({ key: m.id, group: 'event', text: all.length > 1 ? `${text} · ${t('{count} changes', { count: all.length })}` : text });
    } else if (m.type === 'delete_event') {
      const title = titleOf(m.payload?.title) || eventNameOf(idOf(m));
      out.push({ key: m.id, group: 'event', text: title ? t('Deleted: {title}', { title }) : t('A gig or rehearsal deleted') });
    } else if (m.type === 'share_version') {
      out.push({ key: m.id, group: 'repertoire', text: t('Your version of {title} for {band}', { title: titleOf(m.payload?.title), band: titleOf(m.payload?.band) }) });
    } else if (isKeptAction(m.type)) {
      const title = titleOf(m.payload?.title) || eventNameOf(idOf(m));
      out.push({
        key: m.id,
        group: 'event',
        text:
          m.type === 'poll_vote' || m.type === 'sub_dates' ? t('Your votes on rehearsal dates')
          : m.type === 'sub_answer' ? (title ? t('Your answer to {title}', { title }) : t('Your answer to an invite'))
          : m.type === 'tell_poll' ? (title ? t('Ask the band: {title}', { title }) : t('Ask the band about rehearsal dates'))
          : m.type === 'tell_lineup' ? (title ? t('Tell the band: {title}', { title }) : t('Tell the lineup'))
          : m.type === 'tell_locked_in' ? (title ? t('Tell the band: {title}', { title }) : t('Tell the band about a rehearsal'))
          : m.type === 'add_expense' ? t('New expense: {what}', { what: m.payload?.words ?? '' })
          : m.type === 'cancel_gig' ? (title ? t('Canceled: {title}', { title }) : t('A gig canceled'))
          : title ? t('Stage & inputs of {title}', { title }) : t('A gig’s stage & inputs'),
      });
    } else if (!isKnownKind(m)) {
      out.push({ key: m.id, group: idOf(m) ? 'event' : 'repertoire', text: t('A change from a newer version of the app. Update the app to send it.') });
    } else if (m.type === 'rsvp') {
      out.push({ key: m.id, group: 'event', text: answered(idOf(m)) });
    } else {
      // Songs and setlists of the band (Dec 23: they were all said as a gig deleted).
      const r = m.payload as { title?: unknown; name?: unknown; row?: { title?: unknown } } | undefined;
      const title = titleOf(m.type === 'create_song' ? r?.row?.title : m.type === 'edit_song' ? r?.title : r?.name);
      const made = m.type === 'create_song' || m.type === 'create_setlist';
      const unnamed = m.type === 'edit_song' ? t('Song changes') : m.type === 'create_song' ? t('New song') : made ? t('New setlist') : t('Setlist changes');
      out.push({ key: m.id, group: 'repertoire', text: title ? (made ? t('New: {title}', { title }) : t('Changed: {title}', { title })) : unnamed });
    }
  }
  if (ticks.length > 0) {
    const gigs = new Set(ticks.map((m) => String((m.payload as { gigId?: unknown } | undefined)?.gigId ?? '')));
    const title = gigs.size === 1 ? eventNameOf([...gigs][0]) : undefined;
    const text = ticks.length === 1 ? t('1 tick on a gig’s gear') : t('{count} ticks on a gig’s gear', { count: ticks.length });
    out.push({ key: ticks[0].id, group: 'event', text: title ? `${text}: ${title}` : text });
  }
  live.forEach((op, i) => {
    if (op.kind === 'delete' || op.kind === 'date' || op.kind === 'night' || op.kind === 'tap') {
      out.push({
        key: `live-${i}`,
        group: op.kind === 'delete' && op.what !== 'notices' && op.what !== 'rehearsalNote' ? 'repertoire' : 'event',
        text: op.kind === 'delete' ? t('Deleted: {title}', { title: op.title }) : answered(op.kind === 'date' ? op.hold.eventId : op.kind === 'night' ? op.night.eventId : null),
      });
      return;
    }
    const text =
      op.kind === 'note'
        ? t('A note on a song')
        : op.kind === 'noteDelete'
          ? t('A note deleted')
          : op.kind === 'marks'
            ? (op.band ? t('The band’s pencil on a song') : t('Your pencil on a song'))
          : op.kind === 'suggestion'
            ? t('A suggestion to the band')
          : op.kind === 'setKey'
            ? keyText(op, t)
            : orderOf(op.eventId);
    out.push({ key: `live-${i}`, group: 'live', text });
  });
  return out;
}

/** Opened from the offline bar: the list, unsent chat messages, and Send now. */
export const WaitingOnPhoneSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  userId?: string | null;
  online: boolean;
  onSendNow?: () => void;
}> = ({ open, onClose, userId, online, onSendNow }) => {
  const t = useT();
  const [mutations, setMutations] = useState<OfflineMutation[]>([]);
  const [live, setLive] = useState<LiveOp[]>([]);
  const [chat, setChat] = useState(0);
  /** This device can't read them: they can be neither listed nor sent. */
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const read = () => {
      void getPendingMutations().then((m) => alive && setMutations(m)).catch(() => undefined);
      void unreadableWaiting().then((n) => alive && setUnread(n > 0)).catch(() => undefined);
      setLive(readLiveOutbox(userId).filter(isWaitingOp));
      void readChatOutboxCount(userId).then((n) => alive && setChat(n)).catch(() => undefined);
    };
    read();
    const off = subscribeToSyncQueue(read);
    window.addEventListener(LIVE_OUTBOX_EVENT, read);
    return () => {
      alive = false;
      off();
      window.removeEventListener(LIVE_OUTBOX_EVENT, read);
    };
  }, [open, userId]);

  const owed = useOwedCount();
  const items = [
    ...waitingItems(mutations, live, t),
    ...Array.from({ length: owed }, (_, i): WaitingItem => ({ key: `owed-${i}`, group: 'event', text: t('What a client paid for a gig') })),
  ];
  const events = items.filter((i) => i.group === 'event');
  const repertoire = items.filter((i) => i.group === 'repertoire');
  const liveItems = items.filter((i) => i.group === 'live');
  const nothing = items.length === 0 && chat === 0 && !unread;

  const section = (title: string, list: WaitingItem[]) =>
    list.length > 0 && (
      <section className="flex flex-col gap-2">
        <h3 className="bw-label-sm text-muted-foreground">{title}</h3>
        <ul className="flex flex-col gap-1">
          {list.map((i) => (
            <li key={i.key} className="bw-body-md">
              {i.text}
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Waiting on this device')}
      tone="light"
      zIndex={1005}
      footer={
        onSendNow && !nothing ? (
          <PillButton
            onClick={() => {
              onSendNow();
              onClose();
            }}
          >
            {t('Send now')}
          </PillButton>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-5">
        <p className="bw-body-sm text-muted-foreground">
          {unread
            ? t('This device can’t read some of your changes right now, so they can’t be sent. Close the app and open it again: don’t sign out or uninstall it.')
            : online ? t('These go to the band as soon as the server answers.') : t('These go to the band when you’re back online.')}
        </p>
        {nothing && <p className="bw-body-md">{t('Nothing is waiting any more')}</p>}
        {section(t('Gigs and rehearsals'), events)}
        {section(t('Songs & setlists'), repertoire)}
        {section(t('While you played'), liveItems)}
        {chat > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="bw-label-sm text-muted-foreground">{t('Chat')}</h3>
            <p className="bw-body-md">
              {chat === 1 ? t('1 message, sent from its chat') : t('{n} messages, sent from their chat', { n: chat })}
            </p>
          </section>
        )}
      </div>
    </BwSheet>
  );
};
