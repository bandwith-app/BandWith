import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { depositCameIn, keptSaid, paidCents, type PaidGig } from '@/lib/paidAmount';
import { depositReceivedOn, setKept } from '@/lib/services/gigPayment';
import { AmountChoice, useAmountChoice } from './AmountChoice';
import { tellPaidChanged } from './useMarkPaid';

/** The deposit a quote recorded as received; null: none there, not read yet, or no quote asked about. */
export function useDepositOnQuote(quoteId: string | null | undefined): number | null {
  const [read, setRead] = useState<{ quoteId: string; amount: number | null } | null>(null);
  useEffect(() => {
    if (!quoteId) return;
    let live = true;
    void depositReceivedOn(quoteId).then((amount) => live && setRead({ quoteId, amount }), () => undefined);
    return () => {
      live = false;
    };
  }, [quoteId]);
  return quoteId && read?.quoteId === quoteId ? read.amount : null;
}

interface KeptProps {
  eventId: string;
  /** What had come in: the whole payment, or what came of the deposit. */
  received: number;
  /** null: no admin has said it yet. */
  kept: number | null;
  money: (n: number) => string;
  onChanged?: () => void;
}

/**
 * A cancelled gig the client had paid something for: how much of it the band kept (338). Only what the
 * admin says is recorded; until then it reads "Not answered yet" and all of it counts as received.
 * `quoteId`: when only a deposit came in, the amount this quote recorded as received is the one that counts
 * (Money's rule), whatever the gig's deposit says now; less than it, when less had come in.
 */
export const KeptMoney: React.FC<Omit<KeptProps, 'received' | 'kept'> & { client: PaidGig; quoteId?: string | null }> = ({ client, quoteId, ...given }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const paid = paidCents(client);
  const onQuote = useDepositOnQuote(paid === null ? quoteId : null);
  const props = { ...given, received: paid === null ? depositCameIn({ ...client, deposit: onQuote ?? client.deposit }) : paid / 100, kept: keptSaid(client) };
  const { received, kept, money } = props;
  if (received <= 0) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="kept-money">
      <p className="bw-body-md">
        {t('The client had paid {amount}.', { amount: money(received) })}{' '}
        <span className="font-semibold">
          {kept == null ? t('How much did you keep? Not answered yet.') : kept > 0 ? t('You kept {amount}.', { amount: money(Math.min(kept, received)) }) : t('You kept nothing.')}
        </span>
      </p>
      <PillButton variant={kept == null ? 'primary' : 'outline'} size="md" fullWidth={false} onClick={() => setOpen(true)}>
        {kept == null ? t('Say how much') : t('Change')}
      </PillButton>
      {open && <KeptSheet {...props} onClose={() => setOpen(false)} />}
    </div>
  );
};

const KeptSheet: React.FC<KeptProps & { onClose: () => void }> = ({ eventId, received, kept, money, onClose, onChanged }) => {
  const t = useT();
  const online = useOnline();
  const part = (share: number) => Math.round(received * share * 100) / 100;
  const had = t('The client had paid {amount}.', { amount: money(received) });
  const choice = useAmountChoice({
    options: [
      { label: t('All of it'), value: received },
      { label: t('Half of it'), value: part(0.5) },
      { label: t('A quarter of it'), value: part(0.25) },
      { label: t('None of it'), value: 0 },
    ],
    now: kept,
    max: received,
    tooMuch: had,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (choice.value == null || busy) return;
    setBusy(true);
    setError(null);
    const { error: failed } = await setKept(eventId, choice.value);
    setBusy(false);
    if (failed) return setError(t('Could not save. Try again.'));
    tellPaidChanged();
    onChanged?.();
    onClose();
  };
  return (
    <BwSheet
      open
      onClose={onClose}
      closeLabel={t('Close sheet')}
      zIndex={130}
      overline={t('Admin only')}
      title={t('How much did you keep?')}
      footer={
        <PillButton variant="primary" loading={busy} disabled={choice.value == null || !online} onClick={() => void save()}>
          {t('Save')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground">{had}</p>
        <AmountChoice label={t('How much did you keep?')} choice={choice} money={money} />
        {error && <ActionError message={error} />}
        {!online && <p className="bw-body-sm text-muted-foreground">{t('Needs internet: you’re offline.')}</p>}
      </div>
    </BwSheet>
  );
};
