import React from 'react';
import { emailedRequests } from '@/lib/services/deputies';
import type { DeputyRequestContext } from './AskDeputySheet';
import { TellSubsSheet, type SubToTell } from './TellSubsSheet';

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
