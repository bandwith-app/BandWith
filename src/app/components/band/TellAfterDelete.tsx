import React from 'react';
import { latestSubEmails, listDeputyRequests } from '@/lib/services/deputies';
import { getEvent } from '@/lib/services/events';
import { onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { dateName, t } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { useNavOptional, useWaitsBehind } from '@/app/nav/useNav';
import { formatTime12 } from '@/app/components/event/format';
import type { DeputyRequestContext } from './AskDeputySheet';
import { TellSubsSheet, notEmailed, subsNotEmailed, subsToTell, type SubToTell, type TellReason } from './TellSubsSheet';

/**
 * Review of #736, M3: our email to a booked sub can be held back (a limit, a
 * changed address, stopped), and the deleted gig's page is gone by the time
 * the server has decided. EventDetail arms this before deleting; the app fires
 * it once the gig is deleted, and the host below lists the subs not emailed.
 */
interface Pending {
  eventId: string;
  ctx: DeputyRequestContext;
  subs: SubToTell[];
  reason?: TellReason;
}

/** By gig: an Undo with no answer can fire one after another gig was deleted. */
const armed = new Map<string, Pending>();
let show: ((p: Pending) => void) | null = null;
let isOn: ((eventId: string) => void) | null = null;

// The subs' names and private links are for the account that asked: the sheets on screen go with
// it (AuthenticatedApp is mounted again), and a check still under way opens nothing for the next one.
onDeviceAccountLeaves(() => {
  armed.clear();
});

/** The gig is on again: an "it is off" message still waiting is not true any more (of a residency ended early: that night's). */
const withoutOff = (queue: Pending[], eventId: string): Pending[] =>
  queue.flatMap((p) => {
    if (p.reason && p.reason !== 'called_off') return [p];
    const subs = p.subs.flatMap((s) => {
      if (!s.gigs) return p.eventId === eventId ? [] : [s];
      const gigs = s.gigs.filter((g) => g.eventId !== eventId);
      return gigs.length > 0 ? [{ ...s, gigs }] : [];
    });
    return subs.length > 0 ? [{ ...p, subs }] : [];
  });

export const armTellAfterDelete = (pending: Pending): void => {
  if (pending.subs.length > 0) armed.set(pending.eventId, pending);
  else armed.delete(pending.eventId);
};
/** Asked about another way (the queue sent it), or the gig stands after all. */
export const disarmTellAfterDelete = (eventId: string): void => void armed.delete(eventId);

export async function fireTellAfterDelete(eventId: string): Promise<boolean> {
  const pending = armed.get(eventId);
  if (!pending) return false;
  armed.delete(eventId);
  const same = sameAccount();
  const subs = await notEmailed(pending.subs);
  if (subs.length > 0 && same()) show?.({ ...pending, subs });
  return true;
}

/**
 * Cancel gig (Dec 20 feedback #75, case 194): the gig stays, so the subs are
 * read before it is off and the ones our email did not go to are listed after.
 * `asked`: the sheet is open (its page says Put the gig back, so no toast over
 * it); `unread`: the subs could not be read, never "nobody to tell".
 */
export type SubsTold = 'none' | 'asked' | 'unread';
export async function readSubsBeforeCancel(ctx: DeputyRequestContext): Promise<() => Promise<SubsTold>> {
  const same = sameAccount();
  const requests = await listDeputyRequests(ctx.eventId);
  const subs = requests.error ? null : await subsToTell(ctx.bandId, requests.data, 'called_off');
  return async () => {
    if (!subs || subs.error) return 'unread';
    const list = await subsNotEmailed(subs);
    if (list.length === 0 || !same()) return 'none';
    show?.({ eventId: ctx.eventId, ctx, subs: list });
    return 'asked';
  };
}

/**
 * Put the gig back, or its Undo: a sub who heard it is off hears it is on, by
 * our email or, when it is refused (a limit, no address, stopped), from the
 * admin. Read before the gig is on, asked after. A cancel stopped before it
 * went told nobody: nobody to tell now.
 */
export async function subsNotToldBackOn(ctx: DeputyRequestContext): Promise<() => Promise<SubToTell[] | null>> {
  const requests = await listDeputyRequests(ctx.eventId);
  const subs = requests.error ? null : await subsToTell(ctx.bandId, requests.data, 'back_on');
  const ids = subs?.data.map((s) => s.request.id) ?? [];
  const before = await latestSubEmails(ids, ['changed']);
  return async () => {
    isOn?.(ctx.eventId);
    if (!subs || subs.error || !before) return null;
    const [now, off] = await Promise.all([latestSubEmails(ids, ['changed']), latestSubEmails(ids, ['cancelled'])]);
    if (!now || !off) return null;
    return subs.data.filter(({ request: { id } }) => {
      const last = now.get(id);
      if (!last || last.emailed) return false;
      if (last.at !== before.get(id)?.at) return true;
      // The same refusal within 10 minutes is not written again (292): then the
      // cancel says if they heard it is off, from us since or from the admin.
      const cancel = off.get(id);
      return !!cancel && (!cancel.emailed || cancel.at > last.at);
    });
  };
}
/**
 * The same from a message ("Put the gig back" while the gig was being edited): no page of it to take its
 * day and place from, so they are read. Not read: its subs can't be asked for either.
 */
export async function readSubsBeforeBackOnById(eventId: string, bandNameOf: (bandId: string) => string | undefined): Promise<() => Promise<SubsTold>> {
  const same = sameAccount();
  const { data: gig } = await getEvent(eventId);
  if (!gig?.band_id) return async () => {
    isOn?.(eventId);
    return 'unread';
  };
  const day = gig.event_date || gig.date;
  const time = gig.start_time || gig.time;
  // An old gig with no venue has the word "TBD" for one.
  const venue = gig.venue_name === 'TBD' ? null : gig.venue_name;
  return readSubsBeforeBackOn({
    bandId: gig.band_id,
    bandName: bandNameOf(gig.band_id) || 'the band',
    eventId,
    eventTitle: gig.title,
    dateLabel: day ? dateName(parseLocalDate(day), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : t('date to be confirmed'),
    timeLabel: time ? formatTime12(time) : t('Time TBD'),
    loadInLabel: gig.load_in_time ? formatTime12(gig.load_in_time) : null,
    venue: [venue, gig.venue_city].filter(Boolean).join(', ') || null,
    venueFull: [venue, gig.venue_address, gig.venue_city].filter(Boolean).join(', ') || null,
  }, same);
}
export async function readSubsBeforeBackOn(ctx: DeputyRequestContext, same = sameAccount()): Promise<() => Promise<SubsTold>> {
  const notTold = await subsNotToldBackOn(ctx);
  return async () => {
    const list = await notTold();
    if (!list) return 'unread';
    if (list.length === 0 || !same()) return 'none';
    show?.({ eventId: ctx.eventId, ctx, subs: list, reason: 'back_on' });
    return 'asked';
  };
}

/**
 * End a residency early: the subs of the nights that are now off, not
 * emailed, once each with all their nights. Null: they could not be read.
 */
export async function subsOfNightsOff(
  /** Read before the nights were off (subsToTell). */
  subs: { data: SubToTell[]; byEmail?: SubToTell[]; error: unknown } | null,
  nightsOff: Map<string, { title: string; dateLabel: string }>,
): Promise<SubToTell[] | null> {
  if (!subs || subs.error) return null;
  const off = (s: SubToTell) => nightsOff.has(s.request.event_id);
  const byDeputy = new Map<string, SubToTell>();
  for (const s of await subsNotEmailed({ data: subs.data.filter(off), byEmail: subs.byEmail?.filter(off) })) {
    const gig = { ...nightsOff.get(s.request.event_id)!, eventId: s.request.event_id, ...(s.rehearsals ? { rehearsals: true } : {}) };
    const seen = byDeputy.get(s.deputy.id);
    if (seen) seen.gigs!.push(gig);
    else byDeputy.set(s.deputy.id, { ...s, gigs: [gig] });
  }
  return [...byDeputy.values()];
}

/**
 * Lists `subs` for the admin to tell, over whatever page is on screen: kept here, above the
 * screen that asks (a residency), which may close before the message is sent. `same`: sameAccount()
 * taken before the subs were read.
 */
export const tellSubsNow = ({ same, ...told }: { ctx: DeputyRequestContext; subs: SubToTell[]; reason?: TellReason; same: () => boolean }): void => {
  if (same()) show?.({ eventId: told.ctx.eventId, ...told });
};

/** `front`: see useWaitsBehind. A second message waits for its turn, never replaces the first. */
export const TellAfterDeleteHost: React.FC<{ front?: boolean }> = ({ front }) => {
  const [queue, setQueue] = React.useState<Pending[]>([]);
  const { waits } = useWaitsBehind(useNavOptional(), queue.length, front);
  React.useEffect(() => {
    show = (p) => setQueue((q) => [...q, p]);
    isOn = (eventId) => setQueue((q) => withoutOff(q, eventId));
    return () => {
      show = null;
      isOn = null;
    };
  }, []);
  const [pending] = queue;
  if (!pending || waits) return null;
  return <TellSubsSheet open onClose={() => setQueue((q) => q.slice(1))} ctx={pending.ctx} subs={pending.subs} reason={pending.reason ?? 'called_off'} notEmailed />;
};
