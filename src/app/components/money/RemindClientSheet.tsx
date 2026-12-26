import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw';
import { showAppToast } from '@/lib/appToast';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { clearFormDraft, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { openExternal } from '@/lib/nativeFiles';
import { dateName, useT } from '@/lib/i18n';
import type { OwingClient } from '@/lib/moneyOverview';
import { overviewMoney } from './MoneyOverviewCards';
import { useMarkPaid } from './useMarkPaid';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * A client who owes for a gig with no quote: there is no client page to send, so the admin
 * sends a message of their own, by email, WhatsApp or anywhere else. BandWith opens the app
 * with the words in it and records nothing; when the money is in, "Mark as paid" is here too.
 */
export const RemindClientSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  client: OwingClient;
  bandName: string;
  onOpenEvent?: (eventId: string) => void;
  /** After "Mark as paid". */
  onChanged?: () => void;
}> = ({ open, onClose, client, bandName, onOpenEvent, onChanged }) => {
  const t = useT();
  const payment = useMarkPaid(onChanged);
  const amount = overviewMoney(client.due, client.currency);
  const day = dateName(new Date(`${client.gigDate}T12:00:00`), { month: 'long', day: 'numeric' });
  const words = client.client
    ? t('Hi {name}, a reminder that {amount} is still open for {gig} on {date}. Thank you, {band}', { name: client.client, amount, gig: client.title, date: day, band: bandName })
    : t('Hi, a reminder that {amount} is still open for {gig} on {date}. Thank you, {band}', { amount, gig: client.title, date: day, band: bandName });
  const draftKey = `remind-client:${client.eventId}`;
  const [text, setText] = useState(() => readFormDraft<string>(draftKey)?.value ?? words);
  useFormDraft(draftKey, text, text !== words);
  useEffect(() => {
    if (text === words) clearFormDraft(draftKey);
  }, [text, words, draftKey]);

  const [contact, setContact] = useState<{ email: string; phone: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    void getEventPrivate([client.eventId]).then(
      ({ data, error }) => {
        if (!live) return;
        const row = data[0]?.private ?? {};
        setFailed(!!error);
        setContact({ email: String(row.client_email ?? '').trim(), phone: String(row.client_phone ?? '').replace(/[^0-9]/g, '') });
      },
      () => {
        if (!live) return;
        setFailed(true);
        setContact({ email: '', phone: '' });
      },
    );
    return () => {
      live = false;
    };
  }, [open, client.eventId]);

  const subject = t('{gig}: {amount} still open', { gig: client.title, amount });
  const share = async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import('@capacitor/share');
        await Share.share({ text });
        return;
      }
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch {
      return; // Closed without choosing.
    }
    try {
      await navigator.clipboard.writeText(text);
      showAppToast(t('Message copied'), 'success');
    } catch {
      showAppToast(t('Could not copy the message.'), 'error');
    }
  };
  const email = contact?.email ? () => void openExternal(`mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`) : null;
  const whatsapp = contact?.phone ? () => void openExternal(`https://wa.me/${contact.phone}?text=${encodeURIComponent(text)}`) : null;
  const ways = [
    email && { label: t('Email'), run: email },
    whatsapp && { label: 'WhatsApp', run: whatsapp },
    { label: t('Share or copy'), run: () => void share() },
  ].filter((w) => w !== null);

  return (
    <BwSheet open={open} onClose={onClose} closeLabel={t('Close sheet')} zIndex={130} overline={client.client ? client.title : undefined} title={t('Remind {name}', { name: client.client || client.title })}>
      <div className="flex flex-col gap-4" data-testid="remind-client">
        <div className="flex flex-col gap-2">
          <label htmlFor="remind-text" className="bw-label-sm text-muted-foreground">{t('Message')}</label>
          <textarea
            id="remind-text"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full resize-none rounded-[24px] bg-field border border-border p-4 bw-body-md text-foreground outline-none focus:border-foreground"
          />
        </div>
        {contact === null ? (
          <SkeletonRows look="plain" count={3} />
        ) : (
          <>
            {!email && !whatsapp && (
              <p className="bw-body-sm text-muted-foreground" role="note">
                {failed ? t('Couldn’t read the client’s email and phone. You can still share the message.') : t('This client has no email or phone yet: add them on the gig, or share the message your way.')}
              </p>
            )}
            <div className="flex flex-col gap-2">
              {ways.map((w, i) => (
                <PillButton key={w.label} variant={i === 0 ? 'primary' : 'outline'} disabled={!text.trim()} onClick={w.run}>
                  {w.label}
                </PillButton>
              ))}
            </div>
          </>
        )}
        <div className="flex flex-col gap-2">
          <p className="bw-body-sm text-muted-foreground">{t('You send it yourself: BandWith does not record that you did.')}</p>
          <span className="flex flex-wrap items-center gap-2">
            <PillButton
              variant="outline"
              size="md"
              fullWidth={false}
              disabled={!payment.online}
              loading={payment.busy === client.eventId}
              onClick={() => void payment.mark(client.eventId, true).then((ok) => ok && onClose())}
            >
              {t('Mark as paid')}
            </PillButton>
          {onOpenEvent && (
            <PillButton variant="outline" size="md" fullWidth={false} onClick={() => { onClose(); onOpenEvent(client.eventId); }}>
              {t('Open the gig')}
            </PillButton>
          )}
          </span>
          {!payment.online && <p className="bw-body-sm text-muted-foreground">{t('Needs internet: you’re offline.')}</p>}
        </div>
      </div>
    </BwSheet>
  );
};
