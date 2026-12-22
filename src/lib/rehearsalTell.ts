/**
 * Subs who were not emailed about a rehearsal, waiting for the admin to write
 * to them: one sheet for the whole app (RehearsalSubsToTellSheet, shown by
 * AuthenticatedApp), opened by whoever saved the change. A second change while
 * the sheet is open waits for its turn, never replaces it.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { showAppToast } from '@/lib/appToast';
import { ACTION_TOAST_MS } from '@/app/hooks/useSaveToast';
import { clockLabel } from '@/lib/clock';
import { intlLocale, t } from '@/lib/i18n';
import { rehearsalSubsNotEmailed, type SubToWrite } from '@/lib/services/rehearsalSubs';

export interface RehearsalTell {
  /** invite: asked to a rehearsal; skipped: one date is off; moved: it went to another day; restored: it is on again; poll: pick your dates. */
  what: 'invite' | 'skipped' | 'moved' | 'restored' | 'poll';
  /** Where a moved date went. */
  movedTo?: string;
  /** "event:date" of a "skipped" sheet, so a restore can take it back. */
  dateKey?: string;
  bandId: string;
  bandName: string;
  /** The gig it is for; the rehearsal's own title when there is none. */
  gigTitle: string;
  /** The rehearsal's day and time (the date itself for "skipped" and "restored"; empty for a poll). */
  whenLabel: string;
  subs: SubToWrite[];
}

let queue: RehearsalTell[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function tellRehearsalSubs(next: RehearsalTell): void {
  if (next.subs.length === 0) return;
  queue = [...queue, next];
  emit();
}

export function closeRehearsalTell(): void {
  queue = queue.slice(1);
  emit();
}

/** "Tue, Jan 12 · 7:00 PM"; empty without a date. */
export function rehearsalWhen(date: string | null | undefined, time?: string | null): string {
  const day = new Date(`${String(date ?? '').slice(0, 10)}T00:00:00`);
  const said = Number.isNaN(day.getTime()) ? '' : day.toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
  return [said, clockLabel(time)].filter(Boolean).join(' · ');
}

/**
 * A "date is off" sheet still being prepared. It waits for the notice with
 * Undo to go (it would cover the message), and a restore takes it back.
 */
interface Pending {
  /** A restore is being saved: wait for it. */
  held: Promise<void> | null;
  dropped: boolean;
}
const pending = new Map<string, Pending>();
const keyOf = (eventId: string, date: string) => `${eventId}:${date.slice(0, 10)}`;
const stillWanted = async (p: Pending): Promise<boolean> => {
  while (p.held) await p.held;
  return !p.dropped;
};

/** Opens the sheet with these subs; the band's and the gig's names are read here. */
export async function openRehearsalTell(o: {
  what: RehearsalTell['what'];
  bandId: string;
  gigId: string;
  whenLabel: string;
  subs: SubToWrite[];
  dateKey?: string;
  movedTo?: string;
  /** Asked last, after the reads: false, the sheet is not wanted any more. */
  wanted?: () => Promise<boolean>;
}): Promise<void> {
  if (o.subs.length === 0) return;
  const [band, gig] = await Promise.all([
    supabase.from('bands').select('name').eq('id', o.bandId).maybeSingle(),
    supabase.from('events').select('title').eq('id', o.gigId).maybeSingle(),
  ]).catch(() => [null, null]);
  if (o.wanted && !(await o.wanted())) return;
  tellRehearsalSubs({
    what: o.what,
    dateKey: o.dateKey,
    movedTo: o.movedTo,
    bandId: o.bandId,
    bandName: (band?.data as { name?: string } | null)?.name || t('the band'),
    gigTitle: (gig?.data as { title?: string } | null)?.title || t('Gig'),
    whenLabel: o.whenLabel,
    subs: o.subs,
  });
}

/** Whom the admin writes to about one date (migration 291 decides who). */
interface DateToTell extends SubToWrite {
  off: boolean;
  moved_to?: { day?: string; time?: string; place?: string } | null;
}
async function dateToTell(eventId: string, date: string): Promise<DateToTell[]> {
  const { data, error } = await supabase.rpc('bw_rehearsal_date_to_tell', { p_event_id: eventId, p_date: date.slice(0, 10) });
  // Before 291 the app asked no sub to a rehearsal: nobody to tell.
  if (error && (error as { code?: string }).code !== 'PGRST202') throw error;
  return Array.isArray(data) ? (data as DateToTell[]) : [];
}
const plain = ({ request_id, deputy_id, name, token }: DateToTell): SubToWrite => ({ request_id, deputy_id, name, token });
const gigOf = async (eventId: string): Promise<string | null> => {
  const { data, error } = await supabase.from('events').select('for_event_id').eq('id', eventId).maybeSingle();
  if (error) throw error;
  return (data as { for_event_id?: string | null } | null)?.for_event_id ?? null;
};
const couldNotCheck = () => showAppToast(t('Couldn’t check if the subs were told. Message them yourself.'), 'error');

/**
 * After a date is taken off or moved (284) or a poll opens (285): whoever was
 * not emailed is listed for the admin. Not knowing is said too, never silent.
 * A date taken off waits for the notice with Undo to go (not a moved one,
 * `now`: it has none), and is not said if it is restored.
 */
export async function tellSubsNotEmailed(o: {
  what: 'skipped' | 'poll';
  bandId: string;
  eventId: string;
  date?: string;
  whenLabel?: string;
  now?: boolean;
}): Promise<void> {
  const dateKey = o.what === 'skipped' && o.date ? keyOf(o.eventId, o.date) : undefined;
  const mine: Pending = { held: null, dropped: false };
  let noticeGone: Promise<void> | null = null;
  if (dateKey) {
    const before = pending.get(dateKey);
    if (before) before.dropped = true;
    pending.set(dateKey, mine);
    if (!o.now) noticeGone = new Promise((resolve) => setTimeout(resolve, ACTION_TOAST_MS));
  }
  const wanted = async () => {
    if (noticeGone) await noticeGone;
    return stillWanted(mine);
  };
  const open = { bandId: o.bandId, whenLabel: o.whenLabel ?? '', dateKey, wanted };
  try {
    if (o.what === 'poll') {
      const subs = await rehearsalSubsNotEmailed(o.eventId, null);
      await openRehearsalTell({ ...open, what: 'poll', gigId: o.eventId, subs });
      return;
    }
    const rows = (await dateToTell(o.eventId, o.date ?? '')).filter((r) => r.off);
    if (rows.length === 0) return;
    const to = rows[0].moved_to;
    await openRehearsalTell({
      ...open,
      what: to ? 'moved' : 'skipped',
      movedTo: to ? [rehearsalWhen(to.day, to.time), to.place].filter(Boolean).join(' · ') : undefined,
      gigId: (await gigOf(o.eventId)) ?? o.eventId,
      subs: rows.map(plain),
    });
  } catch (err) {
    console.warn('Could not check which subs were emailed:', err);
    if (await wanted()) couldNotCheck();
  } finally {
    if (dateKey && pending.get(dateKey) === mine) pending.delete(dateKey);
  }
}

/** A date back on: who was told it was off and gets no email saying it is on. */
async function tellSubsBackOn(o: { bandId: string; eventId: string; date: string }): Promise<void> {
  try {
    const subs = (await dateToTell(o.eventId, o.date)).filter((r) => !r.off).map(plain);
    if (subs.length === 0) return;
    const gigId = (await gigOf(o.eventId)) ?? o.eventId;
    await openRehearsalTell({ what: 'restored', bandId: o.bandId, gigId, whenLabel: rehearsalWhen(o.date), subs });
  } catch (err) {
    console.warn('Could not check which subs to tell the date is back:', err);
    couldNotCheck();
  }
}

/**
 * Puts a date back (Undo, Restore) with its subs: a "date is off" sheet not
 * opened yet waits for the save, then is dropped (they were never told, so
 * there is nothing to take back); otherwise whom to write to is listed.
 */
export async function restoreAndTell<R extends { error: unknown }>(
  o: { bandId: string | null | undefined; eventId: string | null | undefined; date: string | null | undefined },
  restore: () => Promise<R>,
): Promise<R> {
  const date = String(o.date ?? '').slice(0, 10);
  const dateKey = o.eventId && date ? keyOf(o.eventId, date) : null;
  const waiting = dateKey ? pending.get(dateKey) : undefined;
  let release = () => {};
  if (waiting) {
    waiting.held = new Promise<void>((resolve) => {
      release = () => {
        waiting.held = null;
        resolve();
      };
    });
  }
  let saved = false;
  try {
    const result = await restore();
    saved = !result.error;
    if (saved && dateKey) {
      if (waiting) {
        waiting.dropped = true;
        pending.delete(dateKey);
      }
      if (queue.some((x) => x.dateKey === dateKey)) {
        queue = queue.filter((x) => x.dateKey !== dateKey);
        emit();
      }
      if (!waiting && o.bandId) void tellSubsBackOn({ bandId: o.bandId, eventId: o.eventId as string, date });
    }
    return result;
  } finally {
    release();
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const currentRehearsalTell = (): RehearsalTell | null => queue[0] ?? null;
export const useRehearsalTell = (): RehearsalTell | null => useSyncExternalStore(subscribe, currentRehearsalTell, () => null);

/**
 * True while no notice is to be drawn: a "Tell …" sheet opened by a restore
 * or a move says what happened itself, and a notice would cover it. The
 * success notice goes; an error waits for the sheet to close. The sheet still
 * opens at once, so nothing is lost if the app is closed.
 */
export function useNoNoticeOverTell(
  tell: RehearsalTell | null,
  toast: { message: string; type: 'success' | 'error' | 'info' } | null,
  clear: (none: null) => void,
): boolean {
  const covers = tell?.what === 'restored' || tell?.what === 'moved';
  useEffect(() => {
    if (covers && toast && toast.type !== 'error') clear(null);
  }, [covers, toast, clear]);
  return covers;
}

/** Tests only. */
export function clearRehearsalTellForTests(): void {
  queue = [];
  pending.clear();
  emit();
}
