import React, { useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useLoad } from '@/lib/loadState';
import { useT } from '@/lib/i18n';
import type { OwingClient } from '@/lib/moneyOverview';
import { fetchLinkedQuote } from '@/app/components/event/QuoteSections';
import { BalanceRequestSheet } from '@/app/components/quotes/BalanceRequestSheet';
import { useWayBack } from '@/app/hooks/useAfterClose';
import { RemindClientSheet } from './RemindClientSheet';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/** There is something to send: the balance of a quote, or a message of the admin's own once the gig has passed. */
export const canAsk = (c: OwingClient) => (!!c.quoteId && !c.rest) || c.state !== 'notYet';
/** The word of the button, the same in Money and on Home. */
export const askWord = (c: Pick<OwingClient, 'asked' | 'quoteId' | 'rest'>, t: ReturnType<typeof useT>) =>
  c.asked || !c.quoteId || c.rest ? t('Remind') : t('Request balance');

/**
 * Loads the gig's quote, then opens the existing final balance sheet (a reminder is sent only
 * from there, by hand). "Set up payments" as on the gig (178): the sheet closes, Pricing opens,
 * and (183, review M1) the sheet opens again when Pricing closes, saved or not. While Pricing is
 * open the sheet stays mounted, closed, so what was typed (other payments, note, cash note, due
 * date, ways) is still there on the way back; `resume` tells the sheet it is that way back.
 */
const BalanceLayer: React.FC<{ client: OwingClient; open: boolean; resume: number; bandId: string; bandName: string; onClose: () => void; onChanged: () => void; onOpenBandSettings?: (afterClose?: () => void) => void; onHide: () => void; onReopen: () => void; onOpenEvent?: (eventId: string) => void }> = ({ client, open, resume, bandId, bandName, onClose, onChanged, onOpenBandSettings, onHide, onReopen, onOpenEvent }) => {
  const t = useT();
  // 177: the sheet opens at once. It says it is loading, then shows the balance (in the same
  // place, review L4), or that the quote did not load, with Try again (never nothing, never
  // stuck until the page is left). A quote no longer there (deleted, or not visible) says so,
  // with the gig to open instead (review L5): trying again would not bring it back.
  const load = useLoad(() => fetchLinkedQuote(client.eventId, client.quoteId ?? undefined), [client.eventId, client.quoteId]);
  if (load.status !== 'ready' || !load.data) {
    const gone = load.status === 'ready';
    return (
      <BwSheet open={open} onClose={onClose} closeLabel={t('Close sheet')} zIndex={130} overline={t('Admin only')} title={t('Final balance')}>
        <div className="flex flex-col gap-4" aria-busy={load.status === 'loading'} data-testid="balance-loading">
          {gone ? (
            <ActionError
              message={t('This quote is no longer there')}
              action={onOpenEvent ? { label: t('Open the gig'), onClick: () => { onClose(); onOpenEvent(client.eventId); } } : undefined}
            />
          ) : load.status === 'error' ? (
            <LoadFailed message={t('Couldn’t load the quote')} onRetry={load.retry} />
          ) : (
            <SkeletonRows look="plain" count={3} />
          )}
        </div>
      </BwSheet>
    );
  }
  // The client never accepted this quote: it has no balance to ask or to close. The admin's own message, and Mark as paid.
  if (load.data.status !== 'ACCEPTED') return <RemindClientSheet open={open} onClose={onClose} client={client} bandId={bandId} bandName={bandName} onOpenEvent={onOpenEvent} onChanged={onChanged} />;
  return (
    <BalanceRequestSheet
      open={open}
      // The loading sheet was in this place: the balance shows there, without rising again.
      // Back from Pricing it rises as any sheet.
      appear={resume > 0}
      onClose={onClose}
      quote={load.data}
      bandId={bandId}
      bandName={bandName}
      eventId={client.eventId}
      onChanged={onChanged}
      onOpenGig={onOpenEvent ? (eventId) => { onClose(); onOpenEvent(eventId); } : undefined}
      resume={resume}
      onOpenPricing={
        onOpenBandSettings
          ? () => {
              onHide();
              onOpenBandSettings(onReopen);
            }
          : undefined
      }
    />
  );
};

/**
 * Asking a client who owes, from Money and from Home's "Your turn": `ask` opens the final
 * balance of the gig's quote, or, with no quote (or only the rest of a price raised after it was
 * paid: that balance is closed), a message of the admin's own; `layer` is
 * rendered by the page. `wayBack` names the page that asks: Pricing hands back to that one.
 */
export function useAskClient({ bandId, bandName, wayBack, onChanged, onOpenEvent, onOpenBandSettings }: {
  bandId: string;
  bandName: string;
  wayBack: string;
  onChanged: () => void;
  onOpenEvent?: (eventId: string) => void;
  onOpenBandSettings?: (afterClose?: () => void) => void;
}): { ask: (c: OwingClient) => void; layer: React.ReactNode } {
  // Review M1: the client whose balance sheet is mounted, whether it shows (closed while Pricing is open), and the way back from Pricing.
  const [balance, setBalance] = useState<{ client: OwingClient; open: boolean; resume: number } | null>(null);
  // Another band: the client asked about is the other one's.
  const [askedIn, setAskedIn] = useState(bandId);
  if (askedIn !== bandId) {
    setAskedIn(bandId);
    setBalance(null);
  }
  const ask = (c: OwingClient) => setBalance((b) => ({ client: c, open: true, resume: b?.client.eventId === c.eventId ? b.resume : 0 }));
  const reopen = useWayBack<OwingClient>(`balance:${wayBack}:${bandId}`, (c) => setBalance((b) => ({ client: c, open: true, resume: (b?.client.eventId === c.eventId ? b.resume : 0) + 1 })));
  const layer = !balance ? null : !balance.client.quoteId || balance.client.rest ? (
    <RemindClientSheet key={balance.client.eventId} open={balance.open} onClose={() => setBalance(null)} client={balance.client} bandId={bandId} bandName={bandName} onOpenEvent={onOpenEvent} onChanged={onChanged} />
  ) : (
    <BalanceLayer
      key={balance.client.eventId}
      client={balance.client}
      open={balance.open}
      resume={balance.resume}
      bandId={bandId}
      bandName={bandName}
      onClose={() => setBalance(null)}
      onChanged={onChanged}
      onOpenBandSettings={onOpenBandSettings}
      onHide={() => setBalance((b) => (b ? { ...b, open: false } : b))}
      onReopen={() => reopen(balance.client)}
      onOpenEvent={onOpenEvent}
    />
  );
  return { ask, layer };
}
