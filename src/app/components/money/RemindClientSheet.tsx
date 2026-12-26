import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw';
import { showAppToast } from '@/lib/appToast';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { clearFormDraft, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { refreshMessage, type DraftFacts, type DraftNews, type KeptMessage } from '@/lib/draftFacts';
import { whatsappUrl } from '@/lib/whatsapp';
import { openExternal } from '@/lib/nativeFiles';
import { getLocale, intlLocale, LANGUAGES, loadLocale, translate, useT, type Locale } from '@/lib/i18n';
import { rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { clientLanguage } from '@/lib/services/clientLanguage';
import { bandCurrencyIfActive, currencySymbol, getActiveSymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { DocLanguagePicker } from '@/app/components/bw/DocLanguagePicker';
import type { OwingClient } from '@/lib/moneyOverview';
import { overviewMoney } from './MoneyOverviewCards';
import { useMarkPaid } from './useMarkPaid';
import { fetchLinkedQuote } from '@/app/components/event/QuoteSections';
import { readAcceptedVersion } from '@/lib/services/acceptedVersion';
import { agreedFromQuote, differsFromAgreed } from '@/lib/gigAmount';
import { useLoad } from '@/lib/loadState';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

const dayIn = (ymd: string, lang: Locale) => new Date(`${ymd}T12:00:00`).toLocaleDateString(intlLocale(lang), { month: 'long', day: 'numeric' });
/** The message as BandWith writes it, and what it says that can change before it goes: a payment recorded, the gig moved. */
const reminderIn = (lang: Locale, client: OwingClient, band: string): { words: string; subject: string; facts: DraftFacts } => {
  const amount = moneyWithCents(client.due, client.currency ? currencySymbol(client.currency) : getActiveSymbol(), intlLocale(lang));
  const date = dayIn(client.gigDate, lang);
  const vars = { name: client.client ?? '', amount, gig: client.title, date, band };
  return {
    words: client.client
      ? translate(lang, 'Hi {name}, a reminder that {amount} is still open for {gig} on {date}. Thank you, {band}', vars)
      : translate(lang, 'Hi, a reminder that {amount} is still open for {gig} on {date}. Thank you, {band}', vars),
    subject: translate(lang, '{gig}: {amount} still open', vars),
    facts: { amount, date, gig: client.title, name: client.client ?? '' },
  };
};

/** What the client said yes to and the gig's price now, when they are not the same. Throws when it can't be read. */
const acceptedApart = async (client: OwingClient, bandId?: string | null): Promise<{ client: string; price: string } | null> => {
  const quote = client.quoteId ? await fetchLinkedQuote(client.eventId, client.quoteId) : null;
  const agreed = agreedFromQuote(quote);
  if (!quote || !agreed) return null;
  const [version, priv] = await Promise.all([readAcceptedVersion(String(quote.id)), getEventPrivate([client.eventId])]);
  if (priv.error) throw priv.error;
  const row = priv.data[0]?.private ?? {};
  const price = Number(row.fee ?? row.price) || 0;
  const total = Number(version?.snapshot?.total) || agreed.total;
  const currency = version?.snapshot?.currency ?? agreed.currency ?? null;
  // A gig in the band's own currency has none of its own.
  const own = client.currency ?? bandCurrencyIfActive(bandId);
  const other = !!currency && !!own && currency !== own;
  return price > 0 && (other || differsFromAgreed(price, { total })) ? { client: overviewMoney(total, currency), price: overviewMoney(price, client.currency) } : null;
};

/**
 * A client who owes for a gig with no quote: there is no client page to send, so the admin
 * sends a message of their own, by email, WhatsApp or anywhere else. BandWith opens the app
 * with the words in it and records nothing; when the money is in, "Mark as paid" is here too.
 */
export const RemindClientSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  client: OwingClient;
  /** Their phone number is read as one of this band's country. */
  bandId?: string | null;
  bandName: string;
  onOpenEvent?: (eventId: string) => void;
  /** After "Mark as paid". */
  onChanged?: () => void;
}> = ({ open, onClose, client, bandId, bandName, onOpenEvent, onChanged }) => {
  const t = useT();
  const payment = useMarkPaid(onChanged);
  const amount = overviewMoney(client.due, client.currency);
  const day = dayIn(client.gigDate, getLocale());
  const draftKey = `remind-client:${client.eventId}`;
  // The words are the client's, in their language: their quote's, the last one used with them, or the one picked here.
  const [lang, setLang] = useState<Locale | null>(null);
  const [known, setKnown] = useState(true);
  const written = lang ? reminderIn(lang, client, bandName) : null;
  const words = written?.words ?? '';
  const facts = written?.facts ?? {};
  const refresh = (kept: KeptMessage) => refreshMessage(kept, facts, ['amount', 'date']);
  const [text, setText] = useState('');
  const [news, setNews] = useState<DraftNews>(null);
  useFormDraft(draftKey, { text, facts, lang: lang ?? undefined } satisfies KeptMessage, !!lang && text !== words);
  const writtenFrom = useRef<{ facts: DraftFacts; words: string; lang: Locale } | null>(null);
  // The same while it is open: another admin records a payment; or another language is picked.
  const factsNow = JSON.stringify([lang, facts]);
  useEffect(() => {
    if (!lang) return;
    const was = writtenFrom.current;
    writtenFrom.current = { facts, words, lang };
    if (!was) {
      const kept = readFormDraft<KeptMessage | string>(draftKey)?.value;
      if (!kept) return setText(words);
      // An earlier app kept the words alone.
      const next = refresh(typeof kept === 'string' ? { text: kept, facts: {} } : kept);
      setText(next.text);
      return setNews(next.news);
    }
    if (JSON.stringify([was.lang, was.facts]) === factsNow) return;
    if (text === was.words) return setText(words);
    // Another language never rewrites what the person wrote: it is offered (below).
    if (was.lang !== lang) return;
    const next = refresh({ text, facts: was.facts });
    setText(next.text);
    if (next.news) setNews(next.news);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of the facts
  }, [factsNow]);
  useEffect(() => {
    if (lang && writtenFrom.current && text === words) clearFormDraft(draftKey);
  }, [lang, text, words, draftKey]);
  const [ownWords, setOwnWords] = useState(false);
  const pickLang = async (l: Locale) => {
    if (l === lang) return;
    rememberDocLanguage(contact?.email || client.client, l);
    setKnown(true);
    await loadLocale(l).catch(() => undefined);
    setOwnWords(text !== words);
    setLang(l);
  };

  const [contact, setContact] = useState<{ email: string; phone: string } | null>(null);
  const [failed, setFailed] = useState(false);
  /** Once: a payment recorded while the sheet is open reads the contact again, never the language picked. */
  const settled = useRef(false);
  const settleLang = async (email: string) => {
    if (settled.current) return;
    const kept = readFormDraft<KeptMessage | string>(draftKey)?.value;
    const theirs = (typeof kept === 'object' ? (kept?.lang as Locale | undefined) : undefined) ?? (await clientLanguage({ quoteId: client.quoteId, bandId, email, name: client.client }));
    await loadLocale(theirs ?? getLocale()).catch(() => undefined);
    if (settled.current) return;
    settled.current = true;
    setKnown(!!theirs);
    setLang(theirs ?? getLocale());
  };
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    void getEventPrivate([client.eventId]).then(
      ({ data, error }) => {
        if (!live) return;
        const row = data[0]?.private ?? {};
        setFailed(!!error);
        setContact({ email: String(row.client_email ?? '').trim(), phone: /\d/.test(String(row.client_phone ?? '')) ? String(row.client_phone).trim() : '' });
        void settleLang(String(row.client_email ?? '').trim());
      },
      () => {
        if (!live) return;
        setFailed(true);
        setContact({ email: '', phone: '' });
        void settleLang('');
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each gig
  }, [open, client.eventId]);

  // A price raised after their yes: said before the message goes, as on the balance of a quote.
  const theirYes = useLoad(() => acceptedApart(client, bandId), [client.eventId, client.quoteId, bandId], { enabled: open });
  const subject = written?.subject ?? '';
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
  const whatsapp = contact?.phone ? () => void openExternal(whatsappUrl(contact.phone, text, bandId)) : null;
  const ways = [
    email && { label: t('Email'), run: email },
    whatsapp && { label: 'WhatsApp', run: whatsapp },
    { label: t('Share or copy'), run: () => void share() },
  ].filter((w) => w !== null);

  return (
    <BwSheet open={open} onClose={onClose} closeLabel={t('Close sheet')} zIndex={130} overline={client.client ? client.title : undefined} title={t('Remind {name}', { name: client.client || client.title })}>
      <div className="flex flex-col gap-4" data-testid="remind-client">
        {lang === null ? (
          <SkeletonRows look="plain" count={3} />
        ) : (
        <>
        <div className="flex flex-col gap-2">
          <DocLanguagePicker value={lang} onChange={(l) => void pickLang(l)} />
          {!known && <p className="bw-body-sm" role="status" data-testid="remind-language">{t('Check the language: this client has none in BandWith yet.')}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="remind-text" className="bw-label-sm text-muted-foreground">{t('Message')}</label>
          <textarea
            id="remind-text"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full resize-none rounded-[24px] bg-field border border-border p-4 bw-body-md text-foreground outline-none focus:border-foreground"
          />
          {ownWords && text !== words && (
            <span className="flex flex-wrap items-center gap-2" role="status">
              <span className="bw-body-md">{t('Your own words stay as you wrote them.')}</span>
              <PillButton size="md" variant="outline" fullWidth={false} className="h-auto min-h-11 py-2 whitespace-normal" onClick={() => setText(words)}>
                {t('Write it again in {language}', { language: LANGUAGES.find((l) => l.id === lang)?.name ?? '' })}
              </PillButton>
            </span>
          )}
          {news && text !== words && (
            <p className="bw-body-md" role="status" data-testid="remind-news">
              {news === 'updated'
                ? t('Something changed since you wrote this, so your message was updated: {amount} still open, gig on {date}. Read it before you send it.', { amount, date: day })
                : t('Something changed since you wrote this: {amount} still open, gig on {date}. Check your message before you send it.', { amount, date: day })}
            </p>
          )}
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
            {theirYes.status === 'ready' && theirYes.data && (
              <p className="bw-body-md" role="status" data-testid="remind-accepted">
                {t('The client accepted {client}. The gig’s price is now {price}.', theirYes.data)}
              </p>
            )}
            {theirYes.status === 'error' && (
              <span className="flex flex-wrap items-center gap-2" role="status">
                <span className="bw-body-md">{t('Couldn’t check what the client accepted. Check the amount before you send it.')}</span>
                <PillButton size="md" variant="outline" fullWidth={false} onClick={theirYes.retry}>
                  {t('Try again')}
                </PillButton>
              </span>
            )}
            <div className="flex flex-col gap-2">
              {ways.map((w, i) => (
                <PillButton key={w.label} variant={i === 0 ? 'primary' : 'outline'} disabled={!text.trim() || theirYes.status === 'loading'} onClick={w.run}>
                  {w.label}
                </PillButton>
              ))}
            </div>
          </>
        )}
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
              onClick={() => void (client.rest ? payment.rest(client.eventId) : payment.mark(client.eventId, true)).then((ok) => ok && onClose())}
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
