import React, { useEffect, useState } from 'react';
import { useFlag } from '@/lib/appFlags';
import { Bell, ChevronDown, Wifi } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { haptic } from '@/lib/haptics';
import { dateName, useT } from '@/lib/i18n';
import { clockLabel } from '@/lib/clock';
import { toLocalDateString } from '@/lib/dates';
import { LIVE_PACK_CHANGED } from '@/lib/livePackStore';
import { fetchEventPackStatus, remindPackDownload, type MemberPackStatus } from '@/lib/livePackStatus';
import { lastRemindAt, recordRemind, remindState } from '@/lib/livePackRemind';
import type { ResolvedMember } from './parts';

/** Who counts: the lineup with an account, minus those who declined. */
export function offlineCounts(members: ResolvedMember[], status: MemberPackStatus[], self?: { userId?: string; ready?: boolean }) {
  const lineup = members.filter((m) => !!m.userId && m.status !== 'declined');
  const ready = new Set(status.map((s) => s.userId));
  // The viewer's own phone may not have reported yet (web, first save): this device knows.
  if (self?.userId && self.ready) ready.add(self.userId);
  const notReady = lineup.filter((m) => !ready.has(m.userId!));
  return { total: lineup.length, ready: lineup.length - notReady.length, notReady };
}

/** "Jan 8" for a YYYY-MM-DD day, in the app's language. */
const shortDay = (date: string) =>
  dateName(new Date(`${date}T12:00:00`), { month: 'short', day: 'numeric' });

/** "3:10 PM" / "15:10" for an ISO time, on this device's clock. */
const shortTime = (iso: string) => {
  const d = new Date(iso);
  return clockLabel(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
};

/**
 * Admins' readiness (plan §3.4): "Offline: 4 of 5 members ready". Each
 * member's phone reports the pack it holds (live_pack_status, 170). Tapping
 * it lists who is not ready, each with "Remind" (one push), only when the
 * server can say yes (12-20 #247, src/lib/livePackRemind.ts).
 */
const OfflineMembersRowInner: React.FC<{
  eventId: string;
  /** The gig's day (YYYY-MM-DD): Remind works from 7 days before. */
  eventDate?: string | null;
  /** One that repeats: its first night from a day on. A copy is ready only for the night it was made for (339). */
  nightFrom?: (day: string) => string | null;
  members: ResolvedMember[];
  online: boolean;
  /** The viewer: never reminded; counted as ready when this device holds the setlist. */
  currentUserId?: string;
  selfReady?: boolean;
  className?: string;
}> = ({ eventId, eventDate, nightFrom, members, online, currentUserId, selfReady, className }) => {
  const t = useT();
  const [status, setStatus] = useState<MemberPackStatus[] | null>(null);
  const [open, setOpen] = useState(false);
  // 'refused': the server said no by its own rule (another admin, another device reminded them).
  const [reminded, setReminded] = useState<Record<string, 'sending' | 'refused' | 'failed'>>({});
  // Reminders this device sent (time), read when the list opens: they hold for 6 hours.
  const [stamps, setStamps] = useState<Record<string, string>>({});
  // While the list is open, "Reminded at 3:10 PM" gives way to Remind once its 6 hours are up.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void fetchEventPackStatus(eventId).then((rows) => {
        if (alive && rows) setStatus(rows);
      });
    load();
    const onChanged = (e: Event) => {
      if ((e as CustomEvent).detail?.eventId === eventId) load();
    };
    window.addEventListener(LIVE_PACK_CHANGED, onChanged);
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener(LIVE_PACK_CHANGED, onChanged);
      window.removeEventListener('online', load);
    };
  }, [eventId]);

  // Before the server's daily pass marks them, last week's copies are still written as whole.
  const made = nightFrom && eventDate ? (status ?? []).filter((s) => nightFrom(toLocalDateString(new Date(s.downloadedAt))) === eventDate) : status ?? [];
  const counts = offlineCounts(members, made, { userId: currentUserId, ready: selfReady });
  // No table yet (database without 170) or nobody to count: nothing to show.
  if (!status || counts.total === 0) return null;

  const remind = async (userId: string) => {
    haptic.tap();
    setReminded((r) => ({ ...r, [userId]: 'sending' }));
    const outcome = await remindPackDownload(eventId, userId);
    if (outcome === 'sent') {
      const at = recordRemind(eventId, userId);
      setStamps((s) => ({ ...s, [userId]: at }));
      setReminded((r) => {
        const next = { ...r };
        delete next[userId];
        return next;
      });
    } else {
      // A "no" is the server's rule, never something to try again (#247); no answer is.
      setReminded((r) => ({ ...r, [userId]: outcome === 'refused' ? 'refused' : 'failed' }));
      // A "no" can also mean their phone got the setlist meanwhile: read the list again.
      if (outcome === 'refused') void fetchEventPackStatus(eventId).then((rows) => rows && setStatus(rows));
    }
  };

  const now = new Date();
  // The server reminds for the next night only: a later one opens when that one is over.
  const nextNight = nightFrom?.(toLocalDateString(now));
  const after = nextNight && eventDate && eventDate > nextNight ? nextNight : null;
  // The gig's own window first (the same for everyone): too early or over.
  const gigState = remindState({ eventDate, now, after });
  const memberState = (userId: string) => remindState({ eventDate, now, after, last: stamps[userId] ?? lastRemindAt(eventId, userId) });
  const all = counts.ready === counts.total;
  // Someone the viewer could remind (never themselves).
  const othersNotReady = counts.notReady.some((m) => m.userId !== currentUserId);
  return (
    <div className={cn('bg-card rounded-[16px] p-4 flex flex-col gap-3', className)} role="group" aria-label={t('Offline')}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex items-center gap-3 text-left min-h-11 flex-1 min-w-0"
          onClick={() => !all && setOpen((o) => !o)}
          aria-expanded={all ? undefined : open}
          disabled={all}
        >
          <Wifi className={cn('w-5 h-5 shrink-0', all ? 'text-success' : 'text-muted-foreground')} aria-hidden />
          <span className="flex flex-col gap-0.5 flex-1 min-w-0">
            <span className="bw-body-md">{counts.total === 1 ? t('Offline: {n} of {m} member ready', { n: counts.ready, m: 1 }) : t('Offline: {n} of {m} members ready', { n: counts.ready, m: counts.total })}</span>
            <span className="bw-body-sm text-muted-foreground">
              {all ? t('Everyone has the setlist on their phone.') : t('Who has the setlist on their phone for no signal.')}
            </span>
          </span>
          {!all && <ChevronDown className={cn('w-4 h-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />}
        </button>
        <AcademyHelpButton article="offline-members-ready" size="sm" />
      </div>
      {othersNotReady && gigState.kind === 'early' && (
        // More than 7 days before the gig: when it will work, not a button that fails (#247).
        <p className="bw-body-sm text-muted-foreground flex items-center gap-2">
          <Bell className="w-4 h-4 shrink-0" aria-hidden />
          {t('Remind from {date}', { date: shortDay(gigState.from) })}
        </p>
      )}
      {open && !all && (
        <ul className="flex flex-col gap-2" aria-label={t('Not ready yet')}>
          {counts.notReady.map((m) => {
            const r = reminded[m.userId!];
            const me = m.userId === currentUserId;
            const state = memberState(m.userId!);
            return (
              <li key={m.userId} className="flex items-center gap-3 min-h-11">
                <span className="bw-body-md flex-1 min-w-0 truncate">{me ? t('You') : m.name}</span>
                {me || state.kind === 'early' || state.kind === 'closed' ? null : state.kind === 'reminded' ? (
                  <span className="bw-label-sm text-muted-foreground text-right" role="status">
                    {t('Reminded at {time}', { time: shortTime(state.at) })}
                  </span>
                ) : r === 'refused' ? (
                  <span className="bw-label-sm text-muted-foreground text-right" role="status">
                    {t('Already reminded in the last 6 hours')}
                  </span>
                ) : (
                  <PillButton
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    icon={<Bell className="w-4 h-4" />}
                    onClick={() => remind(m.userId!)}
                    disabled={!online || r === 'sending'}
                    aria-label={t('Remind {name}', { name: m.name })}
                  >
                    {r === 'failed' ? t('Try again') : t('Remind')}
                  </PillButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

/** Hidden, and nothing runs, while the live pack is switched off (app_flags live_pack, docs/flags.md). */
export const OfflineMembersRow: React.FC<{
  eventId: string;
  /** The gig's day (YYYY-MM-DD): Remind works from 7 days before (#247). */
  eventDate?: string | null;
  nightFrom?: (day: string) => string | null;
  members: ResolvedMember[];
  online: boolean;
  /** The viewer: never reminded; counted as ready when this device holds the setlist. */
  currentUserId?: string;
  selfReady?: boolean;
  className?: string;
}> = (props) => (useFlag('live_pack') ? <OfflineMembersRowInner {...props} /> : null);
