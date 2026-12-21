/**
 * Subs who were not emailed about a rehearsal, waiting for the admin to write
 * to them: one sheet for the whole app (RehearsalSubsToTellSheet, shown by
 * AuthenticatedApp), opened by whoever saved the change. A second change while
 * the sheet is open waits for its turn, never replaces it.
 */
import { useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { showAppToast } from '@/lib/appToast';
import { clockLabel } from '@/lib/clock';
import { intlLocale, t } from '@/lib/i18n';
import { rehearsalSubsNotEmailed, type SubToWrite } from '@/lib/services/rehearsalSubs';

export interface RehearsalTell {
  /** invite: asked to a rehearsal; skipped: one date is off; poll: pick your dates. */
  what: 'invite' | 'skipped' | 'poll';
  bandId: string;
  bandName: string;
  /** The gig it is for; the rehearsal's own title when there is none. */
  gigTitle: string;
  /** The rehearsal's day and time (the skipped date for "skipped"; empty for a poll). */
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

/** Opens the sheet with these subs; the band's and the gig's names are read here. */
export async function openRehearsalTell(o: { what: RehearsalTell['what']; bandId: string; gigId: string; whenLabel: string; subs: SubToWrite[] }): Promise<void> {
  if (o.subs.length === 0) return;
  const [band, gig] = await Promise.all([
    supabase.from('bands').select('name').eq('id', o.bandId).maybeSingle(),
    supabase.from('events').select('title').eq('id', o.gigId).maybeSingle(),
  ]).catch(() => [null, null]);
  tellRehearsalSubs({
    what: o.what,
    bandId: o.bandId,
    bandName: (band?.data as { name?: string } | null)?.name || t('the band'),
    gigTitle: (gig?.data as { title?: string } | null)?.title || t('Gig'),
    whenLabel: o.whenLabel,
    subs: o.subs,
  });
}

/**
 * After a date is taken off (284) or a poll opens (285): whoever was not
 * emailed is listed for the admin. Not knowing is said too, never silent.
 */
export async function tellSubsNotEmailed(o: { what: 'skipped' | 'poll'; bandId: string; eventId: string; whenLabel?: string }): Promise<void> {
  try {
    let gigId: string | null = null;
    if (o.what === 'skipped') {
      const { data, error } = await supabase.from('events').select('for_event_id').eq('id', o.eventId).maybeSingle();
      if (error) throw error;
      gigId = (data as { for_event_id?: string | null } | null)?.for_event_id ?? null;
    }
    const subs = await rehearsalSubsNotEmailed(o.eventId, gigId);
    await openRehearsalTell({ what: o.what, bandId: o.bandId, gigId: gigId ?? o.eventId, whenLabel: o.whenLabel ?? '', subs });
  } catch (err) {
    console.warn('Could not check which subs were emailed:', err);
    showAppToast(t('Couldn’t check if the subs were told. Message them yourself.'), 'error');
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

/** Tests only. */
export function clearRehearsalTellForTests(): void {
  queue = [];
  emit();
}
