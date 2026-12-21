import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { deputyReplyUrl, deputyUpdateText, listDeputies, type Deputy, type DeputyRequest } from '@/lib/services/deputies';
import { intlLocale, useT } from '@/lib/i18n';
import { currencySymbol, getActiveSymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import type { DeputyRequestContext } from './AskDeputySheet';
import { TellSubButtons } from './TellSubButtons';

/** A booked sub with no BandWith account: only the admin's message tells them. */
export interface SubToTell {
  deputy: Deputy;
  request: DeputyRequest;
}

const CHANGE_KEY = /date|time|venue|address|city|location/i;

/** Did this save change what a booked sub needs to know (the day, the times, the place)? */
export const gigChangeForSubs = (patch: Record<string, unknown> | null | undefined): boolean =>
  !!patch && Object.keys(patch).some((k) => CHANGE_KEY.test(k));

/**
 * Case 194: the subs booked for a gig (a yes, or "will confirm") that have no
 * account. Subs on BandWith hear of a change in the app; these do not. An
 * unreadable subs list is an error, never "nobody to tell".
 */
export async function subsToTell(bandId: string, requests: DeputyRequest[]): Promise<{ data: SubToTell[]; error: unknown }> {
  const booked = requests.filter((r) => r.status === 'available' || r.status === 'maybe');
  if (booked.length === 0) return { data: [], error: null };
  const { data, error } = await listDeputies(bandId);
  if (error) return { data: [], error };
  const out: SubToTell[] = [];
  for (const request of booked) {
    const deputy = data.find((d) => d.id === request.deputy_id);
    if (deputy && !deputy.user_id) out.push({ deputy, request });
  }
  return { data: out, error: null };
}

/**
 * After the gig's date, times or place changed: "Sam has no account. Send
 * them the change." with the message ready (Email, WhatsApp, Text message).
 */
export const TellSubsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  ctx: DeputyRequestContext;
  subs: SubToTell[];
}> = ({ open, onClose, ctx, subs }) => {
  const t = useT();
  // As "Find a sub" writes it: the request's own currency, with cents when there are any.
  const money = (n: number, currency?: string | null) => moneyWithCents(n, currency ? currencySymbol(currency) : getActiveSymbol(), intlLocale());
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      overline={`${ctx.eventTitle} · ${ctx.dateLabel}`}
      title={subs.length === 1 ? t('Tell {name}', { name: subs[0].deputy.name }) : t('Tell the booked subs')}
      zIndex={120}
      footer={
        <PillButton variant="white" onClick={onClose}>
          {t('Done')}
        </PillButton>
      }
    >
      <ul className="flex flex-col gap-3" aria-label={t('Subs to tell')}>
        {subs.map(({ deputy, request }) => (
          <li key={request.id} className="rounded-[16px] bg-sheet-foreground/[0.08] p-3 flex flex-col gap-3">
            <p className="bw-body-md text-sheet-foreground">
              {t('{name} has no account. Send them the change.', { name: deputy.name })}
            </p>
            <TellSubButtons
              name={deputy.name}
              phone={deputy.phone}
              email={deputy.email}
              subject={t('{band}: {event} has changed', { band: ctx.bandName, event: ctx.eventTitle })}
              text={deputyUpdateText({
                deputyName: deputy.name,
                bandName: ctx.bandName,
                eventTitle: ctx.eventTitle,
                dateLabel: ctx.dateLabel,
                timeLabel: ctx.timeLabel,
                loadInLabel: ctx.loadInLabel,
                venue: ctx.venueFull || ctx.venue,
                role: request.role,
                fee: request.fee_offered != null ? money(request.fee_offered, request.currency) : null,
                link: request.token ? deputyReplyUrl(request.token) : null,
              })}
            />
          </li>
        ))}
      </ul>
    </BwSheet>
  );
};
