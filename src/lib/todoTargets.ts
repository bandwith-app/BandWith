/** What a to-do or a to-do list can go on: the band's gigs, rehearsals and quotes to come that are saved, soonest first. */
import { isCancelledGig } from './eventStatus';
import { t } from './i18n';
import { byNextNight, type NightRow } from './nextNight';

export interface TodoTarget {
  id: string;
  title: string;
  date: string;
  kind: 'gig' | 'rehearsal' | 'quote';
}

export function todoTargets(events: readonly unknown[], bandId: string | null | undefined, now: Date = new Date()): TodoTarget[] {
  const mine = (events as (NightRow & Record<string, any>)[]).filter((e) => (!bandId || e.band_id === bandId) && !e._isPendingSync && !isCancelledGig(e as never));
  return byNextNight(mine, now)
    .map((e) => ({
      id: String(e.eventId || e.id || ''),
      title: e.title || t('Untitled'),
      date: e.night,
      kind: (e.eventType === 'rehearsal' || e.status === 'REHEARSAL' ? 'rehearsal' : e.status === 'TENTATIVE' || e.status === 'QUOTE' || e.eventType === 'quote' ? 'quote' : 'gig') as TodoTarget['kind'],
    }))
    .filter((e) => /^[0-9a-f-]{36}$/i.test(e.id))
    .slice(0, 60);
}
