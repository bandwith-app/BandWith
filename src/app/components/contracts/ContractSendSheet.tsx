import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Eye, Link, Mail, MessageCircle, Send } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, FormError } from '@/app/components/bw/Form';
import { SendChannels, type SendChannel } from '@/app/components/bw/SendChannels';
import { DocLanguagePicker } from '@/app/components/bw/DocLanguagePicker';
import { useT, useLocaleReady, translate, loadLocale, type Locale } from '@/lib/i18n';
import { docLanguageFor, rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { openExternal, openFile, shareFile } from '@/lib/nativeFiles';
import { buildSendMessage, contractFileName, isRider, isValidEmail, mailtoUrl, type Contract } from '@/lib/services/contracts';

/**
 * 12-20 #167: a contract (or rider) goes out like a quote. The send screen
 * opens on the ways to send it (Email first, the rider's link, WhatsApp),
 * the preview of the PDF under them, the client's language and the message
 * below. Only Email needs the client's address: WhatsApp and the share
 * sheet don't ask for it.
 *
 * Same layout and words as the quote's send screen (QuoteShareModal,
 * #138), through the shared `SendChannels`. What differs is behind the
 * buttons: a quote has a client page and the server emails its link; a
 * contract has neither yet, so its PDF goes through the share sheet (phone,
 * tablet) or is saved and handed to the mail app / WhatsApp on a computer,
 * where the band confirms it went.
 */

type Channel = 'email' | 'whatsapp';

export interface ContractSendSheetProps {
  contract: Contract | null;
  bandName: string | null;
  onClose: () => void;
  /** The PDF in the client's language. */
  makePdf: (contract: Contract, lang: Locale) => Promise<Blob>;
  /** F11: may it go now? false when the plan refused (its sheet opens by itself) or on an error already shown. */
  checkSend: (contract: Contract) => Promise<'ok' | 'limit' | 'error'>;
  /** Records the send; resolves to an error to show, or null. */
  markSent: (contract: Contract, email: string | null) => Promise<string | null>;
  /** Riders: copy the venue's web link (records it as sent). */
  onCopyRiderLink?: (contract: Contract) => Promise<void>;
}

/** Can this device hand a file to another app (native, or a browser with Web Share for files)? */
const canShareFiles = (): boolean => {
  if (Capacitor.isNativePlatform()) return true;
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  try {
    return !!nav.share && !!nav.canShare?.({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
};

export const ContractSendSheet: React.FC<ContractSendSheetProps> = ({ contract, bandName, onClose, makePdf, checkSend, markSent, onCopyRiderLink }) => {
  const t = useT();
  const [email, setEmail] = useState('');
  const [lang, setLang] = useState<Locale>('en');
  useLocaleReady(lang);
  const [busy, setBusy] = useState<Channel | 'preview' | 'link' | 'confirm' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Handed to the mail app / WhatsApp on a computer: did it go? */
  const [handedTo, setHandedTo] = useState<Channel | null>(null);

  const id = contract?.id ?? null;
  useEffect(() => {
    if (!contract) return;
    setEmail(contract.client_email ?? '');
    setLang(docLanguageFor(contract.client_email || contract.client_name));
    setError(null);
    setHandedTo(null);
    setBusy(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const close = () => {
    if (busy) return;
    onClose();
  };

  const recipient = contract?.client_name?.trim();
  const message = contract ? buildSendMessage({ ...contract, client_email: isValidEmail(email) ? email.trim() : contract.client_email }, bandName, lang) : null;

  const finish = async (c: Contract, to: string | null) => {
    const err = await markSent(c, to);
    if (err) {
      setError(err);
      return false;
    }
    return true;
  };

  const send = async (channel: Channel) => {
    if (!contract || busy) return;
    const to = email.trim();
    if (channel === 'email' && !isValidEmail(to)) {
      setError(t('Enter the client email address.'));
      return;
    }
    setBusy(channel);
    setError(null);
    // WhatsApp on a computer: its window opens in the tap (a popup blocker
    // allows only that) and gets its address once the PDF is saved.
    const shares = canShareFiles();
    let pending: Window | null = null;
    if (channel === 'whatsapp' && !shares) {
      try {
        pending = window.open('', '_blank');
        if (pending) pending.opener = null;
      } catch {
        pending = null;
      }
    }
    try {
      const allowed = await checkSend(contract);
      if (allowed !== 'ok') {
        pending?.close();
        return;
      }
      if (to && isValidEmail(to)) rememberDocLanguage(to, lang);
      await loadLocale(lang);
      // Review L1: only a valid address goes into the PDF (WhatsApp needs none).
      const c = { ...contract, client_email: isValidEmail(to) ? to : contract.client_email };
      const { subject, body } = buildSendMessage(c, bandName, lang);
      const blob = await makePdf(c, lang);
      const name = contractFileName(c);
      if (shares) {
        // Phone, tablet: the share sheet with the PDF and the message (Mail, WhatsApp, any app).
        const result = await shareFile(blob, name, { title: subject, text: body, dialogTitle: t('Send to client') });
        if (result === 'cancelled') return;
        if (result === 'shared') {
          await finish(c, channel === 'email' ? to : null);
          return;
        }
      } else {
        await shareFile(blob, name, { title: subject, text: body });
      }
      // A computer: the PDF is saved; the mail app or WhatsApp opens with the message.
      const withFile = `${body}\n\n${translate(lang, '(PDF attached: {file})', { file: name })}`;
      if (channel === 'email') await openExternal(mailtoUrl(to, subject, withFile));
      else {
        const wa = `https://wa.me/?text=${encodeURIComponent(withFile)}`;
        if (pending) pending.location.href = wa;
        else await openExternal(wa);
      }
      setHandedTo(channel);
    } catch (err) {
      pending?.close();
      console.warn('[contracts] send:', err);
      setError(t('Couldn\'t share the document. {message}', { message: t('Something went wrong. Please try again.') }));
    } finally {
      setBusy(null);
    }
  };

  const preview = async () => {
    if (!contract || busy) return;
    setBusy('preview');
    setError(null);
    try {
      await loadLocale(lang);
      const c = { ...contract, client_email: isValidEmail(email) ? email.trim() : contract.client_email };
      await openFile(await makePdf(c, lang), contractFileName(c));
    } catch (err) {
      console.warn('[contracts] preview:', err);
      setError(t('Couldn\'t export "{title}". {message}', { title: contract.title, message: t('Something went wrong. Please try again.') }));
    } finally {
      setBusy(null);
    }
  };

  const confirmSent = async () => {
    if (!contract || busy) return;
    setBusy('confirm');
    setError(null);
    await finish(contract, handedTo === 'email' ? email.trim() : null);
    setBusy(null);
  };

  const channels: SendChannel[] = contract
    ? [
        { id: 'email', label: t('Email'), icon: <Mail className="w-[18px] h-[18px]" />, onClick: () => void send('email'), loading: busy === 'email', disabled: !!busy && busy !== 'email' },
        ...(isRider(contract) && onCopyRiderLink
          ? [{
              id: 'link',
              label: t('Copy link'),
              icon: <Link className="w-[18px] h-[18px]" />,
              loading: busy === 'link',
              disabled: !!busy && busy !== 'link',
              onClick: () => {
                if (busy) return;
                setBusy('link');
                void onCopyRiderLink(contract).finally(() => setBusy(null));
              },
            }]
          : []),
        { id: 'whatsapp', label: t('WhatsApp'), icon: <MessageCircle className="w-[18px] h-[18px]" />, onClick: () => void send('whatsapp'), loading: busy === 'whatsapp', disabled: !!busy && busy !== 'whatsapp' },
      ]
    : [];

  return (
    <BwSheet
      open={!!contract}
      onClose={close}
      overline={contract?.title}
      title={recipient ? t('Send to {name}', { name: recipient }) : t('Send to client')}
      zIndex={120}
      footer={
        contract && handedTo ? (
          <div className="flex flex-col gap-2">
            <PillButton icon={<Send className="w-[18px] h-[18px]" />} loading={busy === 'confirm'} onClick={confirmSent}>
              {t('Mark as sent')}
            </PillButton>
            <PillButton variant="outline" className="border-sheet-foreground text-sheet-foreground" disabled={!!busy} onClick={close}>
              {t('Not sent yet')}
            </PillButton>
          </div>
        ) : undefined
      }
    >
      {contract && message && (
        <div className="flex flex-col gap-4" data-testid="contract-send">
          {error && <FormError>{error}</FormError>}
          {handedTo ? (
            <p className="bw-body-md text-sheet-foreground/85 [overflow-wrap:anywhere]">
              {handedTo === 'email'
                ? t('The PDF was saved and your email app opened with the message to {email}. Attach the PDF, send the email, then mark the document as sent.', { email: email.trim() })
                : t('The PDF was saved and WhatsApp opened with the message. Attach the PDF, send it, then mark the document as sent.')}
            </p>
          ) : (
            <>
              <SendChannels label={t('How to send it')} channels={channels} />
              <PillButton
                variant="ghost"
                className="text-sheet-foreground"
                icon={<Eye className="w-[18px] h-[18px]" />}
                loading={busy === 'preview'}
                disabled={!!busy && busy !== 'preview'}
                onClick={preview}
              >
                {t('Preview the PDF')}
              </PillButton>
              <PillField
                tone="sheet"
                label={t('Client email')}
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="events@venue.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                hint={t('Needed for Email only.')}
                error={email.trim() && !isValidEmail(email) ? t('Enter a valid email address.') : null}
              />
              <DocLanguagePicker tone="sheet" value={lang} onChange={setLang} labelClassName="text-sheet-foreground/70" />
              <div className="flex flex-col gap-1 p-4 rounded-[16px] min-w-0 bg-sheet-foreground/[0.08]">
                <p className="bw-label-sm text-sheet-foreground/70">{t('Message')}</p>
                <p className="whitespace-pre-wrap bw-body-md [overflow-wrap:anywhere]" lang={lang}>
                  {message.body}
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </BwSheet>
  );
};
