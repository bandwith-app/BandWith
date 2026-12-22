import React from 'react';
import { emailedRequests, listDeputyRequests } from '@/lib/services/deputies';
import type { DeputyRequestContext } from './AskDeputySheet';
import { TellSubsSheet, subsNotEmailed, subsToTell, type SubToTell } from './TellSubsSheet';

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
  const told = await emailedRequests(pending.subs.map((s) => s.request.id));
  const subs = pending.subs.filter((s) => !told.has(s.request.id));
  if (subs.length > 0) show?.({ ...pending, subs });
}

/**
 * Cancel gig (Dec 20 feedback #75, case 194): the gig stays, so the subs are
 * read before it is off and the ones our email did not go to are listed after.
 * `asked`: the sheet is open (its page says Put the gig back, so no toast over
 * it); `unread`: the subs could not be read, never "nobody to tell".
 */
export async function readSubsBeforeCancel(ctx: DeputyRequestContext): Promise<() => Promise<'none' | 'asked' | 'unread'>> {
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

export const TellAfterDeleteHost: React.FC = () => {
  const [pending, setPending] = React.useState<Pending | null>(null);
  React.useEffect(() => {
    show = setPending;
    return () => {
      show = null;
    };
  }, []);
  if (!pending) return null;
  return <TellSubsSheet open onClose={() => setPending(null)} ctx={pending.ctx} subs={pending.subs} reason="called_off" notEmailed />;
};
