import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Eye, Link, Mail, MessageCircle, Send } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PillButton, PillField, FormError } from '@/app/components/bw/Form';
import { SendChannels, type SendChannel } from '@/app/components/bw/SendChannels';
import { DocLanguagePicker } from '@/app/components/bw/DocLanguagePicker';
import { useT, useLocaleReady, translate, loadLocale, type Locale } from '@/lib/i18n';
import { docLanguageFor, rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { ChangedCard } from './ContractGets';
import { openExternal, openFile, shareFile } from '@/lib/nativeFiles';
import { showAppToast } from '@/lib/appToast';
import { showPlanLimit } from '@/lib/planLimit';
import { useClientEventNote } from '@/lib/clientEventNote';
import { useOnline } from '@/lib/offline/useOnline';
import { buildLinkMessage, buildSendMessage, contractFileName, isRider, isValidEmail, mailtoUrl, sameDocument, type Contract } from '@/lib/services/contracts';

/**
 * 12-20 #167: a contract (or rider) goes out like a quote. The send screen
 * opens with Send at its bottom (by email, to the client: as in Final balance) and
 * the other ways in the page (Copy link, WhatsApp), the preview of the PDF
 * under them, the client's language and the message below. Only Email needs the client's address: WhatsApp and Copy link
 * don't ask for it.
 *
 * Same layout and words as the quote's send screen (QuoteShareModal,
 * #138), through the shared `SendChannels`, and (review M1) the same way
 * out: a contract has a client page (/contract.html, migration 297) and
 * BandWith emails its link (send-email, type `contract`); Copy link and
 * WhatsApp hand the client the same link with the message. The page offers
 * the PDF, so nothing is saved to attach by hand. Each send is checked
 * against the plan first and recorded (Sent) as it goes.
 *
 * A rider keeps its PDF: the share sheet (phone, tablet) or saved and handed
 * to the mail app / WhatsApp on a computer, where the band confirms it
 * went; its Copy link is the venue's web link (onCopyRiderLink).
 */

type Channel = 'email' | 'whatsapp';
type LinkChannel = Channel | 'copy';

export interface ContractSendSheetProps {
  contract: Contract | null;
  bandName: string | null;
  onClose: () => void;
  /** The PDF in the client's language. */
  makePdf: (contract: Contract, lang: Locale) => Promise<Blob>;
  /** F11: may it go now? false when the plan refused (its sheet opens by itself) or on an error already shown. */
  checkSend: (contract: Contract, typedEmail?: string) => Promise<SendCheck>;
  /**
   * Records the send; resolves to an error to show, or null. `went.shown`: the version that goes out, the only one
   * marked (C1); `went.out`: it has gone already.
   */
  markSent: (contract: Contract, email: string | null, went?: { shown: Contract; out: boolean }) => Promise<string | null>;
  /** Riders: copy the venue's web link (records it as sent). */
  onCopyRiderLink?: (contract: Contract) => Promise<void>;
  /** Review M1: the contract's client link (/contract.html) in the client's language. */
  contractLink?: (contract: Contract, lang: Locale) => Promise<{ data: string | null; error: Error | null }>;
  /** Review M1: BandWith emails the client the link (the address saved on the contract first). */
  emailContract?: (contract: Contract, to: string, lang: Locale) => Promise<{ ok: boolean; code?: string; marked?: boolean }>;
  /** 2.0: the client accepted another price than the contract says. */
  accepted?: React.ReactNode;
  /** Dec 22: fee, date and venue as the document says them, over the ways to send it. */
  gets?: string;
  /** What its gig says now and the document doesn't. */
  changed?: string[];
  onSeeChanges?: () => void;
  /** Review 2 M3: the email went out and the server marked the contract Sent: close, nothing more to record. */
  emailedAndMarked?: (contract: Contract) => void;
}

/**
 * `now`: fine to send, and the document as the server has it: what goes out, and what is marked.
 * `changed`: it can't go out as it is on the screen: why, in words.
 */
export type SendCheck = 'ok' | 'limit' | 'error' | { now: Contract } | { changed: string };

/** Starts a clipboard write inside the tap (iOS keeps it only there) for a text that comes later. */
const copyLater = (text: Promise<string>): Promise<void> => {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      return navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((v) => new Blob([v], { type: 'text/plain' })) })]);
    }
  } catch {
    /* the fallback below */
  }
  return text.then((v) => navigator.clipboard.writeText(v));
};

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

export const ContractSendSheet: React.FC<ContractSendSheetProps> = ({ contract, bandName, onClose, makePdf, checkSend, markSent, onCopyRiderLink, contractLink, emailContract, emailedAndMarked, gets, changed, accepted, onSeeChanges }) => {
  const t = useT();
  const [email, setEmail] = useState('');
  const [lang, setLang] = useState<Locale>('en');
  useLocaleReady(lang);
  // It goes out now or not at all (the plan check, the link, the record of the send): said before the tap.
  const online = useOnline();
  const [busy, setBusy] = useState<Channel | 'preview' | 'link' | 'confirm' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Handed to the mail app / WhatsApp on a computer: did it go? */
  const [handedTo, setHandedTo] = useState<Channel | null>(null);
  /** Review 2 M3: BandWith emailed it, but the contract could not be marked Sent: "Mark as sent" retries that alone. */
  const [emailedNotMarked, setEmailedNotMarked] = useState(false);
  /** Audit of #754, M3: no clear answer after the email was asked for: the address it may have reached. */
  const [unconfirmed, setUnconfirmedNow] = useState<string | null>(null);
  /** Closing this screen doesn't settle it: opened again, it still says so (contract id → address). */
  const unconfirmedOf = useRef(new Map<string, string>());
  const setUnconfirmed = (contractId: string, to: string) => {
    unconfirmedOf.current.set(contractId, to);
    setUnconfirmedNow(to);
  };

  const id = contract?.id ?? null;
  const clientEvent = useClientEventNote(contract?.band_id, !!contract && !isRider(contract) && !contract.sent_at, { contractId: id });
  useEffect(() => {
    if (!contract) return;
    setEmail(contract.client_email ?? '');
    setLang(docLanguageFor(contract.client_email || contract.client_name));
    setError(null);
    setHandedTo(null);
    setEmailedNotMarked(false);
    setUnconfirmedNow(unconfirmedOf.current.get(contract.id) ?? null);
    setBusy(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The address saved on the contract changed while this is open (another admin corrected it): it shows here,
  // unless another one was typed. Never the old one, written back by the next try.
  const savedEmail = useRef(contract?.client_email ?? '');
  useEffect(() => {
    const was = savedEmail.current;
    savedEmail.current = contract?.client_email ?? '';
    setEmail((typed) => (typed.trim() === was.trim() ? savedEmail.current : typed));
  }, [contract?.client_email]);

  const close = () => {
    if (busy) return;
    onClose();
  };

  /** The version whose PDF was handed over. A newer one on the screen: it is that one to send, not to mark. */
  const handedOver = useRef<Contract | null>(null);
  useEffect(() => {
    if (handedTo && contract && handedOver.current && !sameDocument(handedOver.current, contract)) setHandedTo(null);
  }, [contract, handedTo]);

  const recipient = contract?.client_name?.trim();
  /** Review M1: a contract goes out as its client link (a rider keeps its PDF). */
  const byLink = !!contract && !isRider(contract) && !!contractLink && !!emailContract;
  const message = contract
    ? byLink
      ? buildLinkMessage(contract, bandName, lang, t('(link to the contract)'))
      : buildSendMessage({ ...contract, client_email: isValidEmail(email) ? email.trim() : contract.client_email }, bandName, lang)
    : null;

  const finish = async (c: Contract, to: string | null, went?: { shown: Contract; out: boolean }) => {
    const err = await markSent(c, to, went);
    if (err) {
      setError(err);
      return false;
    }
    unconfirmedOf.current.delete(c.id);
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
      const allowed = await checkSend(contract, to);
      if (allowed !== 'ok' && !(typeof allowed === 'object' && 'now' in allowed)) {
        pending?.close();
        if (typeof allowed === 'object') setError(allowed.changed);
        return;
      }
      const shown = allowed === 'ok' ? contract : allowed.now;
      if (to && isValidEmail(to)) rememberDocLanguage(to, lang);
      await loadLocale(lang);
      // Review L1: only a valid address goes into the PDF (WhatsApp needs none).
      const c = { ...shown, client_email: isValidEmail(to) ? to : shown.client_email };
      const { subject, body } = buildSendMessage(c, bandName, lang);
      const blob = await makePdf(c, lang);
      const name = contractFileName(c);
      if (shares) {
        // Phone, tablet: the share sheet with the PDF and the message (Mail, WhatsApp, any app).
        const result = await shareFile(blob, name, { title: subject, text: body, dialogTitle: t('Send to client') });
        if (result === 'cancelled') return;
        if (result === 'shared') {
          await finish(c, channel === 'email' ? to : null, { shown, out: true });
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
      handedOver.current = shown;
      setHandedTo(channel);
    } catch (err) {
      pending?.close();
      console.warn('[contracts] send:', err);
      setError(t('Couldn\'t share the document. {message}', { message: t('Something went wrong. Please try again.') }));
    } finally {
      setBusy(null);
    }
  };

  /**
   * Review M1: a contract's ways out. The plan is checked, the link made
   * (the same one every time), then: Email, BandWith emails it and the send
   * is recorded; WhatsApp and Copy link, the send is recorded before the
   * client gets the link (F11), then the message with the link goes out.
   */
  const sendLink = async (channel: LinkChannel) => {
    if (!contract || busy || !contractLink || !emailContract) return;
    const to = email.trim();
    if (channel === 'email' && !isValidEmail(to)) {
      setError(t('Enter the client email address.'));
      return;
    }
    setBusy(channel === 'copy' ? 'link' : channel);
    setError(null);
    // WhatsApp on a computer: its window opens in the tap (a popup blocker allows only that).
    let pending: Window | null = null;
    if (channel === 'whatsapp' && !Capacitor.isNativePlatform()) {
      try {
        pending = window.open('', '_blank');
        if (pending) pending.opener = null;
      } catch {
        pending = null;
      }
    }
    // Copy link: the clipboard write starts in the tap too; its text comes once the send is recorded.
    let giveText: (text: string) => void = () => undefined;
    let noText: () => void = () => undefined;
    const text = new Promise<string>((resolve, reject) => {
      giveText = resolve;
      noText = () => reject(new Error('not sent'));
    });
    text.catch(() => undefined);
    const copied = channel === 'copy' ? copyLater(text) : null;
    copied?.catch(() => undefined);
    let delivered = false;
    try {
      const allowed = await checkSend(contract, to);
      if (allowed !== 'ok' && !(typeof allowed === 'object' && 'now' in allowed)) {
        if (typeof allowed === 'object') setError(allowed.changed);
        return;
      }
      const shown = allowed === 'ok' ? contract : allowed.now;
      if (isValidEmail(to)) rememberDocLanguage(to, lang);
      await loadLocale(lang);
      const link = await contractLink(shown, lang);
      if (link.error || !link.data) {
        setError(`${t('Could not create the link.')} ${t('Check your connection and try again.')}`);
        return;
      }
      const c = { ...shown, client_email: isValidEmail(to) ? to : shown.client_email };
      if (channel === 'email') {
        // The contract as it is saved: the address goes on it first when it changed.
        const res = await emailContract(shown, to, lang);
        if (!res.ok) {
          // Review 3, L2: the plan's client allowance is the plan prompt (as the check before the send), not "Share the link instead".
          if (res.code === 'plan_limit') {
            showPlanLimit({ key: 'client_events_month' });
            return;
          }
          if (res.code === 'unconfirmed') {
            setUnconfirmed(contract.id, to);
            return;
          }
          setError(
            res.code === 'too_soon'
              ? t('An email was just sent. Wait a minute and try again.')
              : res.code === 'daily_limit'
                ? t('The band reached today\'s limit of contract emails. Share the link instead, or try again tomorrow.')
                : res.code === 'user_daily_limit'
                  ? t('You reached today\'s limit of contract emails. Share the link instead, or try again tomorrow.')
                  : res.code === 'contract_signed'
                    ? t('This contract is signed, so it isn\'t emailed again.')
                    : res.code === 'email_not_configured'
                      ? t('Email is not set up on the server yet. Share the link instead.')
                      : res.code === 'changed'
                      ? t('This document changed meanwhile, so nothing was changed. It now shows as it is: check it and try again.')
                      : t('The email could not be sent. Share the link instead.'),
          );
          return;
        }
        delivered = true;
        unconfirmedOf.current.delete(contract.id);
        setUnconfirmedNow(null);
        showAppToast(t('Email sent to {email}', { email: to }), 'success');
        if (res.marked !== false) {
          emailedAndMarked?.(c);
          return;
        }
        // Review 4, L1: the allowance ran out while it was on its way: the plan prompt, then the same "not marked" state.
        if (res.code === 'plan_limit') showPlanLimit({ key: 'client_events_month' });
        // It went out but the server could not mark it Sent: say so, with "Mark as sent".
        setError(t('Shared, but not marked as sent.'));
        setEmailedNotMarked(true);
        return;
      }
      // F11: recorded (Sent) before the client gets the link.
      if (!(await finish(c, null, { shown, out: false }))) return;
      const { body } = buildLinkMessage(c, bandName, lang, link.data);
      delivered = true;
      if (channel === 'copy') {
        giveText(body);
        try {
          await copied;
          showAppToast(t('Link copied'), 'success');
        } catch {
          showAppToast(t('Could not copy the link.'), 'error');
        }
        return;
      }
      const wa = `https://wa.me/?text=${encodeURIComponent(body)}`;
      if (pending) pending.location.href = wa;
      else await openExternal(wa);
    } catch (err) {
      console.warn('[contracts] send link:', err);
      setError(t('Couldn\'t share the document. {message}', { message: t('Something went wrong. Please try again.') }));
    } finally {
      if (!delivered) {
        pending?.close();
        noText();
      }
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
    // By link, the address was saved on the contract before the email: written again, it could undo a correction.
    // A PDF: only the version that was handed over is marked. A link always shows the current one.
    const shown = !byLink && handedTo ? handedOver.current : null;
    await finish(contract, !byLink && handedTo === 'email' ? email.trim() : null, shown ? { shown, out: true } : undefined);
    setBusy(null);
  };

  /** The other ways to send it; the email is the button at the bottom. */
  const channels: SendChannel[] = contract && byLink
    ? [
        { id: 'link', label: t('Copy link'), icon: <Link className="w-[18px] h-[18px]" />, onClick: () => void sendLink('copy'), loading: busy === 'link', disabled: !!busy && busy !== 'link' },
        { id: 'whatsapp', label: t('WhatsApp'), icon: <MessageCircle className="w-[18px] h-[18px]" />, onClick: () => void sendLink('whatsapp'), loading: busy === 'whatsapp', disabled: !!busy && busy !== 'whatsapp' },
      ]
    : contract
    ? [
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
        !contract ? undefined : (
          <div className="flex flex-col gap-2">
            {error && <FormError>{error}</FormError>}
            {clientEvent && !handedTo && !emailedNotMarked && (
              <p className="bw-body-sm text-sheet-foreground text-center" data-testid="client-event-note">{clientEvent}</p>
            )}
            {handedTo || emailedNotMarked ? (
            <>
            <PillButton icon={<Send className="w-[18px] h-[18px]" />} loading={busy === 'confirm'} onClick={confirmSent}>
              {t('Mark as sent')}
            </PillButton>
            <PillButton variant="outline" className="border-sheet-foreground text-sheet-foreground" disabled={!!busy} onClick={close}>
              {emailedNotMarked ? t('Close') : t('Not sent yet')}
            </PillButton>
            </>
            ) : (
              <BottomAction
                tells
                words={t('Send')}
                about={isValidEmail(email) ? t('By email to {name}', { name: email.trim() }) : t('Enter the client email address.')}
                spoken={t('Send by email')}
                icon={<Mail />}
                loading={busy === 'email'}
                disabled={!online || (!!busy && busy !== 'email')}
                onClick={() => void (byLink ? sendLink('email') : send('email'))}
              />
            )}
          </div>
        )
      }
    >
      {contract && message && (
        <div className="flex flex-col gap-4" data-testid="contract-send">
          {emailedNotMarked ? null : handedTo ? (
            <p className="bw-body-md text-sheet-foreground/85 [overflow-wrap:anywhere]">
              {handedTo === 'email'
                ? t('The PDF was saved and your email app opened with the message to {email}. Attach the PDF, send the email, then mark the document as sent.', { email: email.trim() })
                : t('The PDF was saved and WhatsApp opened with the message. Attach the PDF, send it, then mark the document as sent.')}
            </p>
          ) : (
            <>
              {unconfirmed && (
                <section role="alert" data-testid="contract-email-unconfirmed" className="flex flex-col gap-3 p-4 rounded-[16px] min-w-0 bg-sheet-foreground/[0.08]">
                  <h3 className="bw-label-md text-sheet-foreground">{t('We couldn’t confirm the email')}</h3>
                  <p className="bw-body-sm text-sheet-foreground/85 [overflow-wrap:anywhere]">
                    {t('{email} may or may not have received it: check with them before you send it again.', { email: unconfirmed })}
                  </p>
                  {contract.status !== 'signed' && (
                    <PillButton size="sm" variant="outline" fullWidth={false} className="self-start border-sheet-foreground text-sheet-foreground" loading={busy === 'confirm'} disabled={!!busy && busy !== 'confirm'} onClick={confirmSent}>
                      {t('Mark as sent')}
                    </PillButton>
                  )}
                </section>
              )}
              {gets && (
                <p className="bw-body-md text-sheet-foreground [overflow-wrap:anywhere]" data-testid="send-gets">
                  <span className="sr-only">{`${t('What the client gets')}: `}</span>
                  {gets}
                  {!isValidEmail(email) && <span className="block bw-body-sm text-sheet-foreground/85">{t('No email yet. A link works too.')}</span>}
                </p>
              )}
              {accepted}
              {!!changed?.length && (
                <ChangedCard light={false} title={t('This contract doesn’t match its gig.')} lines={changed}>
                  <PillButton size="md" variant="outline" fullWidth={false} className="border-sheet-foreground text-sheet-foreground h-auto min-h-11 py-2 whitespace-normal" onClick={onSeeChanges} disabled={!!busy}>
                    {t('See the contract')}
                  </PillButton>
                </ChangedCard>
              )}
              {!online && (
                <p className="bw-body-sm text-sheet-foreground/85" data-testid="contract-send-offline">
                  {t('Sending needs internet: you’re offline. The document stays here, ready to send.')}
                </p>
              )}
              <div className="flex flex-col gap-2">
                <h3 className="bw-label-sm text-sheet-foreground/70">{t('Other ways')}</h3>
                <SendChannels label={t('How to send it')} channels={online ? channels : channels.map((c) => ({ ...c, disabled: true }))} />
              </div>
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
                label={t('Client email')}
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="events@venue.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                hint={byLink ? t('BandWith emails the client a link to the contract, with the PDF on its page.') : t('Only Send needs an email address.')}
                error={email.trim() && !isValidEmail(email) ? t('Enter a valid email address.') : null}
              />
              <DocLanguagePicker value={lang} onChange={setLang} labelClassName="text-sheet-foreground/70" />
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
