import React from 'react';
import { latestSubEmails, listDeputyRequests } from '@/lib/services/deputies';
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

let armed: Pending | null = null;
let show: ((p: Pending) => void) | null = null;

export const armTellAfterDelete = (pending: Pending): void => {
  armed = pending.subs.length > 0 ? pending : null;
};

export async function fireTellAfterDelete(eventId: string): Promise<void> {
  const pending = armed;
  if (!pending || pending.eventId !== eventId) return;
  armed = null;
  const subs = await notEmailed(pending.subs);
  if (subs.length > 0) show?.({ ...pending, subs });
}

/**
 * Cancel gig (Dec 20 feedback #75, case 194): the gig stays, so the subs are
 * read before it is off and the ones our email did not go to are listed after.
 * `asked`: the sheet is open (its page says Put the gig back, so no toast over
 * it); `unread`: the subs could not be read, never "nobody to tell".
 */
export type SubsTold = 'none' | 'asked' | 'unread';
export async function readSubsBeforeCancel(ctx: DeputyRequestContext): Promise<() => Promise<SubsTold>> {
  const requests = await listDeputyRequests(ctx.eventId);
  const subs = requests.error ? null : await subsToTell(ctx.bandId, requests.data, 'called_off');
  return async () => {
    if (!subs || subs.error) return 'unread';
    const list = await subsNotEmailed(subs);
    if (list.length === 0) return 'none';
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
export async function readSubsBeforeBackOn(ctx: DeputyRequestContext): Promise<() => Promise<SubsTold>> {
  const notTold = await subsNotToldBackOn(ctx);
  return async () => {
    const list = await notTold();
    if (!list) return 'unread';
    if (list.length === 0) return 'none';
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
    const gig = nightsOff.get(s.request.event_id)!;
    const seen = byDeputy.get(s.deputy.id);
    if (seen) seen.gigs!.push(gig);
    else byDeputy.set(s.deputy.id, { ...s, gigs: [gig] });
  }
  return [...byDeputy.values()];
}

export const TellAfterDeleteHost: React.FC = () => {
  const [pending, setPending] = React.useState<Pending | null>(null);
  React.useEffect(() => {
    show = setPending;
    return () => {
      show = null;
    };
  }, []);
  if (!pending) return null;
  return <TellSubsSheet open onClose={() => setPending(null)} ctx={pending.ctx} subs={pending.subs} reason={pending.reason ?? 'called_off'} notEmailed />;
};
