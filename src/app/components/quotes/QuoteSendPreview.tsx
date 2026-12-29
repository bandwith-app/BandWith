import React, { useEffect, useId, useMemo, useState } from 'react';
import { AboveButton } from '@/app/components/bw/AboveButton';
import { AlsoThatDay } from '@/app/components/event/AlsoThatDay';
import { AlertCircle, Loader2, Send, Share2 } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import type { Quote } from '@/app/data/quotes';
import type { BandPricingSettings } from '@/lib/services/pricing';
import { generateQuotePdf } from '@/lib/services/quotePdf';
import { fetchBandPlan } from '@/lib/usePlan';
import { madeWithMark } from '@/lib/planText';
import { useClientEventNote } from '@/lib/clientEventNote';
import { isUuid } from '@/lib/services/quotes';
import { useAlive } from '@/lib/useAlive';
import { useT, dateName, type Locale } from '@/lib/i18n';
import { currencySymbol } from '@/lib/currency';
import { formatMoneyExact } from '@/lib/services/quoteMath';

export interface QuoteSendPreviewProps {
  open: boolean;
  onClose: () => void;
  /** The quote as Save would write it now (no number yet: the database gives it on save). */
  quote: Partial<Quote>;
  bandId?: string;
  bandName: string;
  /** The band's own price list (landed): the PDF is drawn from it, never from the defaults. */
  settings: BandPricingSettings | null;
  /** The language the client reads. */
  lang: Locale;
  /** Save, then email the client's link straight away. */
  onSend: () => void;
  /** Save, then pick a channel (WhatsApp, text, email, link, PDF). */
  onShare: () => void;
  busy?: boolean;
  /** Something still changes the amounts (a route's travel fee being priced): wait, then draw (audit 12-17 02 #8). */
  pending?: boolean;
  /** The place changed and nobody has checked the travel fee since: said before it goes. */
  travelCheck?: boolean;
  /** The band is booked that day already ("Hudson Valley Wedding · 8:30 PM"). */
  alsoThatDay?: string;
}

/**
 * The last look before a new quote goes out: every page of the PDF exactly as the
 * client will get it (summary page of a multi-option quote included), with
 * "Send to client" as the way forward.
 */
export const QuoteSendPreview: React.FC<QuoteSendPreviewProps> = ({
  open,
  onClose,
  quote,
  bandId,
  bandName,
  settings,
  lang,
  onSend,
  onShare,
  busy,
  pending = false,
  travelCheck = false,
  alsoThatDay,
}) => {
  const t = useT();
  const alive = useAlive();
  const [pages, setPages] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const email = (quote.clientEmail || '').trim();
  const clientEvent = useClientEventNote(bandId, open, { quoteId: isUuid(quote.id) ? String(quote.id) : null, eventId: !isUuid(quote.id) && isUuid(quote.eventId) ? String(quote.eventId) : null });

  // Drawn when it opens, on Try again, and again whenever the quote itself
  // changes under the sheet (a travel fee landing): the preview is always the
  // PDF the client gets (audit 12-17 02 #8). Nothing is drawn while pending.
  // The save stamps (now, on every render of the wizard) are not content.
  const quoteKey = useMemo(() => {
    const { createdAt: _c, updatedAt: _u, ...content } = quote;
    return JSON.stringify(content);
  }, [quote]);
  const summaryId = useId();
  useEffect(() => {
    if (!open || !settings) return;
    if (pending) {
      setPages(null);
      setFailed(false);
      return;
    }
    setPages(null);
    setFailed(false);
    void (async () => {
      try {
        const plan = bandId ? await fetchBandPlan(bandId).catch(() => null) : null;
        const pdf = await generateQuotePdf(quote, bandName, settings, lang, { madeWith: madeWithMark(plan) });
        if (alive.current) setPages(pdf.pageDataUrls);
      } catch (err) {
        console.error('[QuoteSendPreview] PDF not drawn:', err);
        if (alive.current) setFailed(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settings, attempt, pending, quoteKey]);

  // What the pages say, as text: page images alone give a screen reader only
  // their number (audit 12-17 05 #7).
  const sym = currencySymbol(quote.currency);
  const amount = (n: unknown) => formatMoneyExact(Number(n) || 0, sym);
  const options = (quote.quoteOptions || []).filter((o) => o && (o.label || o.name));
  const validUntil = quote.validUntil ? dateName(new Date(`${String(quote.validUntil).slice(0, 10)}T12:00:00`), { month: 'long', day: 'numeric', year: 'numeric' }) : '';

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      overline={t('As the client sees it')}
      title={t('Preview')}
      tone="light"
      zIndex={106}
      className="bw-sheet-roomy"
      footer={
        <div className="flex flex-col gap-2">
          {/* To read before Send: beside it at every text size. */}
          {travelCheck && (
            <p role="status" data-testid="quote-travel-changed" className="bw-body-sm font-bold text-foreground text-center">{t('Travel fee: check it, the place changed')}</p>
          )}
          <AlsoThatDay what={alsoThatDay} className="justify-center" testId="quote-send-also-that-day" />
          <AboveButton>
          <p className="bw-body-sm text-muted-foreground text-center">
            {email
              ? t('Saves the quote and emails {email} the link to it, with the PDF.', { email })
              : t('No client email: saves the quote, then you pick how to send it.')}
          </p>
          {clientEvent && <p className="bw-body-sm text-foreground text-center" data-testid="client-event-note">{clientEvent}</p>}
          </AboveButton>
          {/* One under the other when a language's words do not fit side by side. */}
          <div className="flex flex-wrap gap-2">
            <PillButton variant="outline" fullWidth={false} className="flex-1 min-w-max" icon={<Share2 className="w-[18px] h-[18px]" />} disabled={busy} onClick={onShare}>
              {t('Other ways')}
            </PillButton>
            <PillButton fullWidth={false} className="flex-[1.6] min-w-max" spoken={t('Send to client')} icon={<Send className="w-[18px] h-[18px]" />} loading={busy} disabled={!pages} onClick={email ? onSend : onShare}>
              {t('Send')}
            </PillButton>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-2" data-testid="quote-send-preview">
        {!pages && !failed && (
          <div role="status" className="flex items-center justify-center gap-2 min-h-[16rem] rounded-[16px] bg-white text-black/60 bw-body-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t('Preparing the quote…')}
          </div>
        )}
        {failed && (
          <div role="alert" className="flex flex-col items-center gap-3 p-6 rounded-[16px] bg-card text-center">
            <AlertCircle className="w-6 h-6" />
            <span className="bw-body-sm">{t('The PDF could not be created.')}</span>
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setAttempt(n => n + 1)}>
              {t('Try again')}
            </PillButton>
          </div>
        )}
        {pages && (
          <div id={summaryId} className="sr-only" data-testid="quote-preview-summary">
            <p>{[...new Set([quote.clientName, quote.eventName].filter(Boolean))].join(' · ')}</p>
            {options.length > 1 ? (
              <ul>
                {options.map((o) => (
                  <li key={o.id}>
                    {o.label || o.name}: {amount(o.totalWithVat)}
                  </li>
                ))}
              </ul>
            ) : (
              quote.total != null && <p>{t('Total')}: {amount(quote.total)}</p>
            )}
            {!!Number(quote.depositAmount) && options.length <= 1 && (
              <p>
                {t('Deposit')}: {amount(quote.depositAmount)}
              </p>
            )}
            {validUntil && <p>{t('Valid until {date}', { date: validUntil })}</p>}
            {quote.paymentTermsText && <p>{quote.paymentTermsText}</p>}
          </div>
        )}
        {pages?.map((src, i) => (
          <figure key={i} className="m-0 flex flex-col gap-1.5">
            <img
              src={src}
              aria-describedby={summaryId}
              alt={t('Page {page} of {count}', { page: i + 1, count: pages.length })}
              className="w-full h-auto rounded-[8px] bg-white border border-border"
            />
            {pages.length > 1 && (
              <figcaption className="bw-label-xs text-muted-foreground text-center">
                {t('Page {page} of {count}', { page: i + 1, count: pages.length })}
              </figcaption>
            )}
          </figure>
        ))}
        {pages && <p className="bw-body-sm text-muted-foreground text-center">{t('The quote number is added when you send it.')}</p>}
      </div>
    </BwSheet>
  );
};

export default QuoteSendPreview;
