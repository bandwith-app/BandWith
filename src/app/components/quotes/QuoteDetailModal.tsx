import { askWhenOpen } from '@/lib/askAboutChange';
import { leftScroll } from '@/app/nav/leftOpen';
import { useTravelCheck } from '@/lib/quoteTravelCheck';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { useWayBack } from '@/app/hooks/useAfterClose';
import { measureToastClear, useToastClear } from '@/app/hooks/useToastClear';
import { BalanceRequestSheet } from '@/app/components/quotes/BalanceRequestSheet';
import { DepositReceivedSheet } from '@/app/components/quotes/DepositReceivedSheet';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Copy, Edit2, MapPin, MoreHorizontal, RotateCcw, Share2, Trash2, X } from '@/app/components/icons';
import { Quote, getEventTypeLabel } from '@/app/data/quotes';
import { WeatherWidget } from '@/app/components/ui/WeatherWidget';
import { useBand } from '@/lib/BandContext';
import { QuoteShareModal } from './QuoteShareModal';
import { totalsForQuote, formatQuoteMoney, calculateDepositAmount, quoteDepositPercent } from '@/lib/services/quoteMath';
import { parseLocalDate } from '@/lib/dates';
import { currencySymbol } from '@/lib/currency';
import { FitText } from '@/app/components/bw/FitText';
import { BigDate } from '@/app/components/strong/BigDate';
import { Facts } from '@/app/components/strong/Facts';
import { useRailOwnsChrome } from '@/lib/railActions';
import { cn } from '@/app/components/ui/utils';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { Card, HeaderAction, NavBackButton } from '@/app/components/bw/Screen';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { PillButton } from '@/app/components/bw/Form';
import { OnlineDepositLinks } from '@/app/components/quotes/OnlineDeposit';
import { useT, dateName, intlLocale, getLocale } from '@/lib/i18n';
import { builtinText } from '@/lib/i18n/builtins';
import { isUuid } from '@/lib/services/quotes';
import { gigReasonText, type GigStep } from '@/lib/quoteAnswer';
import { clientQuoteItems, type QuoteMessageKind } from '@/lib/services/quoteLinks';
import { QuoteClientLink } from './QuoteClientLink';
import { DateHoldAnswers } from '@/app/components/dashboard/DateHoldAnswers';
import { clockRange } from '@/lib/clock';
import { AlsoThatDay } from '@/app/components/event/AlsoThatDay';
import { useAlsoThatDay } from '@/app/components/event/useAlsoThatDay';
import { quoteBandSize } from '@/lib/quoteFacts';
import { cachedBandPricing, getBandPricing, type BandPricingSettings } from '@/lib/services/pricing';
import { personName } from '@/lib/personName';
import { useQuoteTaxLabel } from '@/app/components/quotes/useQuoteTaxLabel';
import { shownQuoteStatus } from '@/lib/quoteExpiry';
import { useSystemBack } from '@/lib/backStack';
import { spotScope } from '@/lib/spotlight';

interface QuoteDetailModalProps {
  quote: Quote;
  /** 2.0: opened from the list's button on what it asked for: the reply, the deposit, the balance. */
  start?: 'reply' | 'deposit' | 'balance';
  onClose: () => void;
  onEdit?: (quote: Quote) => void;
  onSend?: (quote: Quote) => void;
  onDuplicate?: (quote: Quote) => void;
  onDelete?: (quote: Quote) => void;
  /** Client outcome recorded by the band: accepted or declined. */
  onSetOutcome?: (quote: Quote, outcome: 'ACCEPTED' | 'DECLINED') => void;
  /** A draft was shared from here and is now SENT. */
  onSent?: (quote: Quote) => void;
  /** Opens Pricing; `afterClose` runs when it closes (183: back to the balance sheet). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
  /** The client answered on the quote page (migration 099): refresh the list. */
  onClientStatus?: (quote: Quote, status: string, how?: { opening: boolean; byClient: boolean }) => void;
  /** Changes when a notice about a quote comes in: the client's page is read again at once. */
  newsKey?: string | null;
  /** After acceptance: confirm the quote's gig (or create it) and open it. */
  onCreateGig?: (quote: Quote) => void;
  /** Opens the quote's gig as it is, or the given one (a deposit retry may have made a new gig). */
  onOpenGig?: (quote: Quote, eventId?: string) => void;
  creatingGig?: boolean;
  /** After acceptance: a contract prefilled from the quote. */
  onPrepareContract?: (quote: Quote, gigId: string | null) => void;
  /** Feedback from the client link section. */
  notify?: (text: string, tone?: 'ok' | 'error') => void;
  /** 168: the deposit was recorded (the quote may have a gig now). */
  onDepositChanged?: (quote: Quote, eventId: string | null, confirmed?: boolean) => void;
  /** The gig was moved to the quote's place, from the line that names the accepted one. */
  onGigMoved?: (eventId: string) => void;
  /** The quote went back to what the client accepted: read it again. */
  onQuoteChanged?: (quote: Quote) => void;
  /** 352: this quote took the place of the first one: one gig stays, this one or null. */
  onReplaced?: (quote: Quote, eventId: string | null) => void;
  /** An answer is being recorded (Accepted / Declined pressed). */
  answering?: boolean;
  /**
   * 12-20 #142: the gig's step after "Accepted" (null: none to show). Not
   * confirmed: the two steps are shown with their results, and Try again.
   */
  gigStep?: GigStep;
  onRetryGig?: (quote: Quote) => void;
  retryingGig?: boolean;
  /** 12-20 #144: the answer just recorded here can be taken back. */
  onUndoOutcome?: () => void;
  /** Its Undo is running (the button waits for it). */
  undoing?: boolean;
}

const getCurrencySym = (currency?: string): string => currencySymbol(currency || 'EUR');

/** Figma "Event detail" key/value row: Body/MD label, Label/MD value. */
const KeyValueRow: React.FC<{ label: React.ReactNode; value: React.ReactNode; strong?: boolean; detail?: React.ReactNode }> = ({ label, value, strong, detail }) => (
  <div data-large-stack className="flex items-baseline justify-between gap-3 min-w-0">
    {strong ? (
      <span className="bw-label-sm text-foreground">{label}</span>
    ) : detail ? (
      // 12-20 #123: a line's name, and its description under it (as on the client's page).
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="bw-body-md text-muted-foreground [overflow-wrap:anywhere]">{label}</span>
        <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
      </span>
    ) : (
      <span className="bw-body-md text-muted-foreground min-w-0 [overflow-wrap:anywhere]">{label}</span>
    )}
    <span className={strong ? 'bw-value-md text-foreground shrink-0' : 'bw-label-md text-foreground shrink-0 text-right'}>{value}</span>
  </div>
);

export const QuoteDetailModal: React.FC<QuoteDetailModalProps> = ({
  quote,
  onClose,
  onEdit,
  onSend,
  onDuplicate,
  onDelete,
  onSetOutcome,
  onSent,
  onOpenBandSettings,
  onClientStatus,
  newsKey,
  onCreateGig,
  onOpenGig,
  creatingGig,
  onPrepareContract,
  notify,
  onDepositChanged,
  onGigMoved,
  onQuoteChanged,
  onReplaced,
  answering,
  gigStep,
  onRetryGig,
  retryingGig,
  onUndoOutcome,
  undoing,
  start,
}) => {
  const t = useT();
  const { selectedBand } = useBand();
  const railChrome = useRailOwnsChrome();
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [shareKind, setShareKind] = useState<QuoteMessageKind>('sent');
  const [linkRefresh, setLinkRefresh] = useState(0);
  const newsSeen = useRef(newsKey);
  useEffect(() => {
    if (newsSeen.current === newsKey) return;
    newsSeen.current = newsKey;
    setLinkRefresh((n) => n + 1);
  }, [newsKey]);
  // An answer or a "Try again" just ended: the gig is read again, so its row says what the answer's card says.
  const working = !!answering || !!retryingGig;
  const wasWorking = useRef(working);
  useEffect(() => {
    if (wasWorking.current && !working) setLinkRefresh((n) => n + 1);
    wasWorking.current = working;
  }, [working]);
  const [isBalanceOpen, setIsBalanceOpen] = useState(start === 'balance' && quote.status === 'ACCEPTED');
  // 183, review M2: a new value only when the balance sheet opens again on the way back from Pricing.
  const [balanceResume, setBalanceResume] = useState(0);
  const reopenBalance = useWayBack(`balance:quote:${quote.id}`, () => {
    setBalanceResume((n) => n + 1);
    setIsBalanceOpen(true);
  });
  const [isDepositOpen, setIsDepositOpen] = useState(start === 'deposit' && quote.status === 'ACCEPTED');
  // The bar at the bottom: the client section puts its one main button there.
  const [bar, setBar] = useState<HTMLElement | null>(null);
  /** The Duo as a laptop: what the client said, or where the quote is, under the facts on the upright half. */
  const laptop = useLaptopPose();
  const [top, setTop] = useState<HTMLElement | null>(null);
  // The app's messages ("Quote accepted") show above the next step, never over it.
  const clearOfBar = useToastClear();
  const barRef = useCallback((el: HTMLElement | null) => {
    setBar(el);
    clearOfBar(el);
  }, [clearOfBar]);
  const [gigStatus, setGigStatus] = useState<string | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const topBarRef = useRef<HTMLDivElement>(null);
  const factsRef = useRef<HTMLDivElement>(null);
  const [headGone, setHeadGone] = useState(false);
  // System Back and Escape close the quote, back to the list it was opened
  // from (12-20 case 8), not the whole Quotes page. Its own sheets, opened
  // later, take Back first.
  useSystemBack(true, onClose);
  // Editable until the client accepts or declines; a sent quote's edit is a new version of the client's page.
  const travelCheck = useTravelCheck(quote.id);
  const canEdit = ['DRAFT', 'SENT', 'VIEWED', 'NEGOTIATING'].includes(quote.status);
  // 12-20 #144: why Edit is off, and the way to change it.
  // Not while the answer is still being written: the optimistic state is no answer yet.
  // 352: accepted, it is changed with the client's yes: same quote, same gig.
  const canChange = quote.status === 'ACCEPTED' && !!onEdit && !answering && isUuid(quote.id);
  const editOffLine = canEdit || canChange || answering
    ? null
    : onUndoOutcome
      ? t('To change it, undo or make a copy.')
      : quote.status === 'ACCEPTED' || quote.status === 'DECLINED'
        ? t('The client answered. To change it, make a copy.')
        : t('To change it, make a copy.');
  const openShare = (kind: QuoteMessageKind) => {
    setShareKind(kind);
    setIsShareOpen(true);
  };
  // The band's usual size and deposit, where the quote says none: as its page and PDF read them.
  const pricingBand = quote.bandId || selectedBand?.id;
  const [pricing, setPricing] = useState<Partial<BandPricingSettings> | null>(() => cachedBandPricing(pricingBand));
  useEffect(() => {
    if (!pricingBand) return;
    let live = true;
    getBandPricing(pricingBand).then((p) => { if (live) setPricing(p); }).catch(() => {});
    return () => { live = false; };
  }, [pricingBand]);
  const sym = getCurrencySym(quote.currency);
  const money = (n: number) => formatQuoteMoney(n, sym, intlLocale());

  const eventDate = quote.eventDate ? parseLocalDate(quote.eventDate) : null;
  const hasDate = !!eventDate && !isNaN(eventDate.getTime());

  // Same shared math as the wizard and the PDF, so the amounts always agree
  // (falls back to the stored total only for legacy rows without a subtotal / line items)
  const hasMath = (quote.subtotal || 0) > 0 || (quote.lineItems?.length || 0) > 0;
  const totals = totalsForQuote(quote);
  const displayTotal = hasMath ? totals.total : quote.total || 0;

  const STATUS_LABEL: Record<string, string> = {
    DRAFT: t('Draft'),
    SENT: t('Sent'),
    VIEWED: t('Viewed'),
    ACCEPTED: t('Accepted'),
    DECLINED: t('Declined'),
    EXPIRED: t('Expired'),
    NEGOTIATING: t('Discussing'),
    ARCHIVED: t('Archived'),
  };

  const displayTitle = quote.eventTitle || quote.eventName || t('Untitled');
  const eventTypeLabel = quote.eventType ? t(getEventTypeLabel(quote.eventType)) : '';
  // 156: the status the list shows (an open quote past its date is Expired), never another one here.
  const shownStatus = shownQuoteStatus(quote.status, quote.validUntil);
  const statusLabel = STATUS_LABEL[shownStatus] || shownStatus;
  const hours = clockRange(quote.eventTimeStart, quote.eventTimeEnd) || quote.eventTimeStart || '';
  const client = quote.clientCompany || quote.clientName || t('Client TBD');
  const placeName = quote.venueName || quote.venueCity || '';

  // Line items: stored line items first, otherwise the rows of the PDF and
  // the client's page (band fee, production, moments, extras, travel…).
  const itemRows: { id: string; label: string; detail?: string | null; amount: number | null }[] =
    quote.lineItems && quote.lineItems.length > 0
      ? quote.lineItems.map((li) => ({
          id: li.id,
          label: li.quantity > 1 ? `${builtinText(li.description)} × ${li.quantity}` : builtinText(li.description),
          amount: (li.unitPrice || 0) * (li.quantity || 1),
        }))
      : clientQuoteItems(quote, getLocale(), pricing ?? {}).map((it, i) => ({
          id: `i-${i}`,
          label: it.label,
          detail: it.detail,
          amount: it.amount,
        }));

  const vatRate = quote.vatExempt || quote.reverseCharge ? 0 : quote.vatRate || 0;
  // The band's own word for it: Sales tax in the US, VAT elsewhere, no row without tax (quoteTax.ts).
  const taxLabel = useQuoteTaxLabel({ ...quote, vatRate }, quote.bandId || selectedBand?.id);
  // 0% or "no deposit" means no deposit (not the 30% it used to fall back to).
  const dp = quoteDepositPercent(quote, pricing?.default_deposit_rate);
  const depositAmount = calculateDepositAmount(displayTotal, dp);

  // Validity: days left until validUntil.
  const validUntil = quote.validUntil ? parseLocalDate(quote.validUntil) : null;
  const validDays =
    validUntil && !isNaN(validUntil.getTime())
      ? Math.ceil((validUntil.getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000)
      : null;
  const validLabel =
    // Answered: how long it was valid says nothing any more (12-25: "Expired" beside Accepted).
    validDays == null || ['ACCEPTED', 'DECLINED'].includes(quote.status)
      ? null
      : validDays < 0
        ? t('Expired')
        : validDays === 0
          ? t('Valid today')
          : validDays === 1
            ? t('Valid {count} day', { count: validDays })
            : t('Valid {count} days', { count: validDays });

  // I2: changed and not told, the address on the quote may be one nothing went to.
  const [notTold, setNotTold] = useState(false);
  const sentAt = quote.sentAt ? new Date(quote.sentAt) : null;
  const sentLine =
    sentAt && !isNaN(sentAt.getTime())
      ? `${
          quote.clientEmail && !notTold
            ? t('Sent to {email} on {date}', {
                email: quote.clientEmail,
                date: dateName(sentAt, { month: 'short', day: 'numeric' }),
              })
            : t('Sent on {date}', { date: dateName(sentAt, { month: 'short', day: 'numeric' }) })
        }${quote.viewedAt ? ` · ${t('opened')}` : ''}`
      : quote.status === 'DRAFT'
        ? t('Draft · not sent yet')
        : null;

  const place = [quote.venueName, quote.venueAddress, quote.venueCity].filter(Boolean).join(', ');
  const clientRows = [
    quote.clientCompany ? { label: t('Company'), value: quote.clientCompany } : null,
    { label: t('Contact'), value: quote.clientName || t('Client TBD') },
    quote.clientEmail ? { label: t('Email'), value: quote.clientEmail } : null,
    eventTypeLabel ? { label: t('Event type'), value: eventTypeLabel } : null,
    place ? { label: t('Venue'), value: place } : null,
    { label: t('Guests'), value: quote.guestCount ? `~${quote.guestCount}` : t('TBD') },
    {
      label: t('Musicians'),
      value: quoteBandSize(quote, pricing?.core_members_count) ? String(quoteBandSize(quote, pricing?.core_members_count)) : t('Not set'),
    },
  ].filter(Boolean) as { label: string; value: string }[];


  /** Who in the band recorded an answer. */
  const adminName = (id: string): string | null => {
    const m = (selectedBand?.members ?? []).find((x) => x.user_id === id);
    return m ? personName(m.profile) || null : null;
  };

  const options: SheetAction[] = [
    ...(canEdit && onEdit ? [{ key: 'edit', label: t('Edit quote'), icon: <Edit2 />, onSelect: () => onEdit(quote) }] : []),
    ...(canChange ? [{ key: 'change', label: t('Change this quote'), icon: <Edit2 />, onSelect: () => onEdit!(quote), hint: t('Same quote, same gig: the client is asked about the change.') }] : []),
    ...(onUndoOutcome ? [{ key: 'undo', label: t('Undo'), icon: <RotateCcw />, onSelect: onUndoOutcome, disabled: undoing }] : []),
    ...(onDuplicate ? [{ key: 'copy', label: t('Make a copy'), icon: <Copy />, onSelect: () => onDuplicate(quote), ...(canChange ? { hint: t('For another event or another client.') } : {}) }] : []),
    { key: 'share', label: t('Share quote'), icon: <Share2 />, onSelect: () => openShare('sent') },
    // Only records the status: sending is the page's button.
    ...(quote.status === 'DRAFT' && onSend ? [{ key: 'sent', label: t('Mark as sent'), icon: <Check />, onSelect: () => onSend(quote), hint: t('Records it as sent; doesn’t send anything.') }] : []),
    ...(onDelete ? [{ key: 'delete', label: t('Delete this quote'), icon: <Trash2 />, onSelect: () => onDelete(quote), danger: true }] : []),
  ];

  // F3: said before Send and before the yes; answered, there is nothing left to decide here.
  const open = ['DRAFT', 'SENT', 'VIEWED', 'NEGOTIATING'].includes(quote.status);
  const alsoThatDay = useAlsoThatDay(open ? selectedBand?.id : null, quote.eventDate, quote.convertedToEventId);

  /** An answer given by phone or in person: recorded by the band, never the page's main button. */
  const byPhone = onSetOutcome && ['SENT', 'VIEWED', 'NEGOTIATING'].includes(quote.status) ? (
    <section className="flex flex-col gap-2">
      <span className="bw-label-sm text-muted-foreground">{t('Client answered by phone or in person?')}</span>
      <AlsoThatDay what={alsoThatDay} testId="quote-answer-also-that-day" />
      <div className="grid grid-cols-2 gap-2">
        <PillButton variant="outline" size="md" icon={<Check className="w-4 h-4" />} disabled={answering} onClick={() => onSetOutcome(quote, 'ACCEPTED')}>
          {t('Accepted')}
        </PillButton>
        <PillButton variant="outline" size="md" icon={<X className="w-4 h-4" />} disabled={answering} onClick={() => onSetOutcome(quote, 'DECLINED')}>
          {t('Declined')}
        </PillButton>
      </div>
    </section>
  ) : null;

  /** What the quote says: its prices, the client and the event, each folded to its one fact. */
  const parts = (
    <>
      <FoldCard
        title={t('Prices')}
        testId="quote-prices"
        summary={[money(displayTotal), dp > 0 ? t('Deposit {percent}% · {amount}', { percent: dp, amount: money(depositAmount) }) : t('No deposit')].join(' · ')}
      >
        {itemRows.map((row) => (
          <KeyValueRow key={row.id} label={row.label} detail={row.detail} value={row.amount == null ? t('Included') : money(row.amount)} />
        ))}
        {itemRows.length > 0 && <hr className="border-0 h-px bg-border" />}
        <KeyValueRow label={t('Subtotal')} value={money(hasMath ? totals.subtotal : displayTotal)} />
        {hasMath && totals.discount > 0 && <KeyValueRow label={t('Discount')} value={`−${money(totals.discount)}`} />}
        {hasMath && taxLabel && <KeyValueRow label={taxLabel} value={money(totals.vat)} />}
        <KeyValueRow label={t('Total')} value={money(displayTotal)} strong />
        {/* Online deposit (Stripe / PayPal): nothing while ONLINE_DEPOSITS_ENABLED is off */}
        {dp > 0 && <OnlineDepositLinks amount={money(depositAmount)} />}
      </FoldCard>
      <FoldCard title={t('Client and event')} testId="quote-client" summary={[quote.clientName || t('Client TBD'), quote.venueName || quote.venueCity || t('Venue TBD')].join(' · ')}>
        {clientRows.map((row) => (
          <KeyValueRow key={row.label} label={row.label} value={row.value} />
        ))}
        <WeatherWidget
          eventDate={quote.eventDate}
          location={quote.venueCity || quote.venueName}
          textColor="var(--fg)"
          className="bg-transparent border-0 rounded-none p-0 min-w-0"
        />
      </FoldCard>
      {/* Who can keep the date free (178): the members' answers to the hold. Once the gig is confirmed
          they answer for the gig itself, and "until you confirm" is no longer true. */}
      {quote.convertedToEventId && isUuid(quote.convertedToEventId) && !['DECLINED', 'EXPIRED'].includes(String(quote.status)) && (quote.status !== 'ACCEPTED' || gigStatus === 'tentative' || gigStatus === 'pending') && (
        <DateHoldAnswers eventId={quote.convertedToEventId} />
      )}
      {(quote.quoteNumber || validLabel || sentLine) && (
        <p className="bw-label-xs text-muted-foreground text-center [overflow-wrap:anywhere]">
          {[quote.quoteNumber, validLabel, sentLine].filter(Boolean).join(' · ')}
        </p>
      )}
    </>
  );

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="bw-pane-backdrop fixed inset-0 z-[110] bg-background"
      />

      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        onAnimationComplete={measureToastClear}
        {...spotScope(String(quote.id))}
        onScroll={() => {
          if (topBarRef.current && factsRef.current) setHeadGone(factsRef.current.getBoundingClientRect().top <= topBarRef.current.getBoundingClientRect().bottom);
        }}
        {...leftScroll('card', `quote ${quote.id}`)}
        // iPhone Duo: the quote colour runs under the rail (Figma "Event detail / Quote").
        className={cn(
          'bw-pane-detail bw-quote-page fixed inset-0 z-[118] flex flex-col overflow-y-auto overscroll-contain scroll-pt-28 scroll-pb-32 text-foreground',
          railChrome ? 'bg-accent-quote' : 'bg-background',
        )}
      >
        <AboveButtonHome>
        {/* ═══ HERO (quote colour) ═══ */}
        {/* Back and More stay in reach while the page scrolls under them, as on the gig's page. */}
        <div ref={topBarRef} className="bw-quote-top sticky top-0 z-20 shrink-0 w-full bg-accent-quote text-accent-quote-foreground" data-testid="quote-top-bar">
          <div className="max-w-[640px] mx-auto w-full px-4 pb-2" style={{ paddingTop: 'calc(var(--wizard-header-pt, max(var(--safe-top), 44px)) + 4px)' }}>
            <div className="flex items-center justify-between gap-2 min-h-11 empty:hidden">
              <NavBackButton pane variant="event" onClick={onClose} />
              {/* The name once the page's own has gone under the bar, as on the gig. */}
              {headGone && <span aria-hidden className="flex-1 min-w-0 truncate bw-h3" data-testid="quote-bar-title">{displayTitle}</span>}
              <HeaderAction
                pane
                label={t('Options')}
                variant="event"
                icon={<MoreHorizontal />}
                aria-haspopup="dialog"
                onClick={() => setOptionsOpen(true)}
              />
            </div>

          </div>
        </div>
        <header className="@container shrink-0 w-full bg-accent-quote text-accent-quote-foreground">
          {/* pt-3: room for the accent of "SÁB" or "DÉC", or the bar above cuts it. */}
          <div className="max-w-[640px] mx-auto w-full px-4 pt-3 pb-12 flex flex-col gap-3">
            {/* As the gig's page: the day first, the name second, the rest facts to read. The day is said once. */}
            <div className={cn('flex flex-col gap-3', !laptop && '@min-[640px]:flex-row @min-[640px]:gap-8')}>
              <div className={cn('bw-quote-day', !laptop && '@min-[640px]:w-[270px] @min-[640px]:shrink-0')} data-testid="quote-day">
                <BigDate
                  date={hasDate ? quote.eventDate : null}
                  label={hasDate ? dateName(eventDate!, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : t('Date TBD')}
                  size={100}
                />
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-3">
                <FitText as="h1" text={displayTitle} sizes={[28, 24, 21]} maxLines={2} wholeWords expandable className="bw-display" />
                <div ref={factsRef} className="-mt-1" data-testid="quote-facts">
                  <Facts className="bw-label-sm">
                    {/* Said once: with no title of its own, the client's name is the title. */}
                    {client !== displayTitle && <span className="min-w-0 [overflow-wrap:anywhere]">{client}</span>}
                    <span>{t('Quote')}</span>
                    <span>{statusLabel}</span>
                  </Facts>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                  <div className="flex-1 min-w-[150px] flex flex-col items-start gap-1.5">
                    {placeName && (
                      <span className="flex items-start gap-1.5 bw-label-md">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{placeName}</span>
                      </span>
                    )}
                    {hours && <span className="bw-label-xs">{hours}</span>}
                  </div>
                  <span className="bw-h2 ml-auto max-w-full whitespace-nowrap" data-testid="quote-total">{money(displayTotal)}</span>
                </div>
              </div>
            </div>
            {laptop && <div ref={setTop} className="bw-quote-said empty:hidden" />}
          </div>
        </header>

        {/* ═══ CONTENT SHEET ═══ */}
        <div className="bw-quote-sheet relative -mt-8 rounded-t-[32px] bg-background flex-1">
          <div
            className="max-w-[640px] mx-auto w-full px-4 pt-5 flex flex-col gap-4"
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}
          >
            {/* 12-20 #142: "Accepted" is two steps; the gig's did not go through. */}
            {quote.status === 'ACCEPTED' && gigStep && !gigStep.confirmed && (
              <section className="flex flex-col gap-3" role="alert" data-testid="quote-gig-step">
                <Card>
                  <KeyValueRow label={t('Quote')} value={t('Accepted')} />
                  <div className="flex items-baseline justify-between gap-3 min-w-0">
                    <span className="bw-body-md text-muted-foreground min-w-0 [overflow-wrap:anywhere]">{t('Gig')}</span>
                    <span className="bw-label-md inline-flex items-center gap-1.5 text-right [overflow-wrap:anywhere]">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                      {gigStep.reason ? t('Can’t be confirmed') : t('Not confirmed yet')}
                    </span>
                  </div>
                  <p className="bw-body-sm text-muted-foreground">
                    {gigStep.reason ? gigReasonText(gigStep.reason, t) : t('The musicians are told once the gig is confirmed.')}
                  </p>
                </Card>
                {/* Try again only where it can help: a cancelled, played or no longer held gig never confirms. */}
                {onRetryGig && !gigStep.reason && (
                  <PillButton size="lg" loading={retryingGig} disabled={retryingGig} onClick={() => onRetryGig(quote)}>
                    {t('Try again')}
                  </PillButton>
                )}
              </section>
            )}

            {travelCheck && canEdit && (
              <div className="flex items-center gap-3">
                <p data-testid="quote-travel-changed" className="flex-1 min-w-0 bw-body-md font-bold text-foreground">{t('Travel fee: check it, the place changed')}</p>
                {onEdit && (
                  <PillButton size="sm" variant="outline" fullWidth={false} className="shrink-0" onClick={() => onEdit(quote)}>
                    {t('Edit quote')}
                  </PillButton>
                )}
              </div>
            )}

            {/* Online deposit (Stripe / PayPal): nothing while ONLINE_DEPOSITS_ENABLED is off */}
            {dp > 0 && <OnlineDepositLinks amount={money(depositAmount)} />}

            {/* Not sent yet: read before Send. Sent, it is beside Accepted. */}
            {quote.status === 'DRAFT' && <AlsoThatDay what={alsoThatDay} testId="quote-send-also-that-day" />}

            {/* The client: where it stands, the conversation, what happened (099) */}
            {isUuid(quote.id) ? (
              <QuoteClientLink
                key={quote.id}
                quote={quote}
                onNotTold={setNotTold}
                bandName={selectedBand?.name}
                bar={bar}
                top={laptop ? top : null}
                startReply={start === 'reply'}
                onSend={openShare}
                refreshKey={linkRefresh}
                onStatusSeen={(status, how) => onClientStatus?.(quote, status, how)}
                onCreateGig={onCreateGig ? () => onCreateGig(quote) : undefined}
                onOpenGig={onOpenGig ? () => onOpenGig(quote) : undefined}
                creatingGig={creatingGig}
                // The card above already offers Try again: one button for one step.
                gigRetryAbove={!!onRetryGig && !!gigStep && !gigStep.confirmed && !gigStep.reason}
                hasGig={!!quote.convertedToEventId}
                onPrepareContract={onPrepareContract ? (gigId) => onPrepareContract(quote, gigId) : undefined}
                onBalance={quote.status === 'ACCEPTED' && selectedBand?.id ? () => setIsBalanceOpen(true) : undefined}
                onDeposit={quote.status === 'ACCEPTED' && selectedBand?.id ? () => setIsDepositOpen(true) : undefined}
                notify={notify}
                signer={pricing?.signer_name}
                adminName={adminName}
                onReplaced={onReplaced ? (eventId) => onReplaced(quote, eventId) : undefined}
                onRenew={onEdit && canEdit ? () => onEdit(quote) : undefined}
                onCopy={onDuplicate ? () => onDuplicate(quote) : undefined}
                answeredElsewhere={byPhone}
                onGigStatus={setGigStatus}
                onGigMoved={onGigMoved}
                onQuoteChanged={onQuoteChanged ? () => onQuoteChanged(quote) : undefined}
              >
                {parts}
              </QuoteClientLink>
            ) : (
              <>
                {byPhone}
                {parts}
              </>
            )}
            {/* With large text what the next step is about, its button alone at the bottom. */}
            <AboveButtonSlot className="" />
          </div>
        </div>

        {/* The one next step, always in reach */}
        <div
          ref={barRef}
          role="region"
          aria-label={t('Next step')}
          data-testid="quote-bar"
          className="bw-ed-primary-bar bw-quote-bar sticky bottom-0 z-10 dark bg-sheet text-sheet-foreground rounded-t-[24px] px-4 pt-3 flex flex-col items-center gap-2 empty:hidden [&>*]:w-full [&>*]:max-w-[640px]"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
        />
        </AboveButtonHome>
      </motion.div>

      <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} overline={displayTitle} zIndex={130} actions={options}>
        {editOffLine && <p className="pb-3 bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="quote-edit-off">{editOffLine}</p>}
      </OptionsSheet>

      <QuoteShareModal
        members={selectedBand?.members}
        isOpen={isShareOpen}
        quote={quote}
        bandId={selectedBand?.id}
        bandName={selectedBand?.name}
        onClose={() => setIsShareOpen(false)}
        onOpenBandSettings={onOpenBandSettings ? () => onOpenBandSettings() : undefined}
        onSent={(_id, status) => onSent?.({ ...quote, status })}
        kind={shareKind}
        onAskClient={askWhenOpen}
        onLinkChanged={() => setLinkRefresh((n) => n + 1)}
        onChangeRecipient={canEdit && onEdit ? () => onEdit(quote) : undefined}
      />

      {quote.status === 'ACCEPTED' && selectedBand?.id && isUuid(quote.id) && (
        <DepositReceivedSheet
          open={isDepositOpen}
          onClose={() => {
            setIsDepositOpen(false);
            setLinkRefresh((n) => n + 1);
          }}
          quote={quote}
          onOpenGig={onOpenGig ? (eventId) => onOpenGig(quote, eventId) : undefined}
          onChanged={(r) => {
            setLinkRefresh((n) => n + 1);
            onDepositChanged?.(quote, r.eventId, r.confirmed);
          }}
        />
      )}

      {quote.status === 'ACCEPTED' && selectedBand?.id && isUuid(quote.id) && (
        <BalanceRequestSheet
          open={isBalanceOpen}
          onClose={() => {
            setIsBalanceOpen(false);
            setLinkRefresh((n) => n + 1);
          }}
          quote={quote}
          bandId={selectedBand.id}
          bandName={selectedBand.name}
          eventId={quote.convertedToEventId}
          onAskClient={() => {
            setIsBalanceOpen(false);
            askWhenOpen(quote.id);
          }}
          onOpenGig={onOpenGig ? (eventId) => { setIsBalanceOpen(false); onOpenGig(quote, eventId); } : undefined}
          resume={balanceResume}
          onOpenPricing={
            onOpenBandSettings
              ? () => {
                  setIsBalanceOpen(false);
                  // 183: back from Pricing the balance sheet opens again with the new details.
                  onOpenBandSettings(reopenBalance);
                }
              : undefined
          }
        />
      )}
    </>
  );
};
