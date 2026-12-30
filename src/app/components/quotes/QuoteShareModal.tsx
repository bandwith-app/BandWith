import { useTravelCheck } from '@/lib/quoteTravelCheck';
import { createPortal } from 'react-dom';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { useSystemBack } from '@/lib/backStack';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { Capacitor } from '@capacitor/core';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Download,
  Share2,
  Mail,
  MessageCircle,
  Copy,
  Check,
  IconSettings,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  RefreshCw,
  Send,
  Smartphone,
  Link,
} from '@/app/components/icons';
import { Quote, type QuoteStatus } from '@/app/data/quotes';
import {
  BandPricingSettings,
  DEFAULT_BAND_PRICING,
  getBandPricing,
  hasBankAccount,
} from '@/lib/services/pricing';
import {
  generateQuotePdf,
  QuotePdfGenerationResult,
  uploadQuotePdfForSharing,
} from '@/lib/services/quotePdf';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { shareMoneyLines, shareTotalLine } from './QuoteShareModal.parts';
import { quoteMoneyIn } from '@/lib/quoteMoneyIn';
import { acceptedMessage, changeMessage } from '@/lib/services/clientMessage';
import { optionLetter } from './QuoteOptionsComparison';
import { outdatedProposalOption, unpricedProposalOption } from '@/lib/quoteOptionFloor';
import { currencySymbol } from '@/lib/currency';
import { dbQuoteToAppQuote, isUuid, sendQuote } from '@/lib/services/quotes';
import { clientAnswerNotice } from '@/lib/quoteAnswer';
import { shareFile, openFile, openExternal } from '@/lib/nativeFiles';
import { whatsappUrl } from '@/lib/whatsapp';
import { HeaderAction, IconButton } from '@/app/components/bw/Screen';
import { useWordFit, WORD_FIT_STEPS } from '@/app/components/bw/useWordFit';
import { RailCover } from '@/lib/railActions';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { OnlineDepositLinks } from '@/app/components/quotes/OnlineDeposit';
import { useT, dateName, getLocale, languageName, translate, intlLocale, useLocaleReady, type Locale } from '@/lib/i18n';
import { docLanguageFor, rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { DocLanguagePicker } from '@/app/components/bw/DocLanguagePicker';
import { fetchBandPlan } from '@/lib/usePlan';
import { madeWithMark } from '@/lib/planText';
import {
  buildClientQuoteSnapshot,
  clientLinkMessage,
  type QuoteLinkRow,
  getQuoteContact,
  getQuoteEmailWait,
  getQuoteLinkState,
  isLinkChangedError,
  isVersionChangedError,
  lastQuoteEmailAt,
  sameQuoteContact,
  sameQuoteTerms,
  type QuoteContact,
  markQuoteLinkSent,
  publishQuoteLink,
  getQuoteGigSchedule,
  getAcceptedSchedule,
  gigScheduleConflict,
  withAcceptedSchedule,
  type QuoteGigSchedule,
  quoteLinkUrl,
  rotateQuoteLink,
  sendQuoteEmail,
  QUOTE_EMAIL_NOT_SENT,
  undoQuoteLinkEmailSend,
  type QuoteChannel,
  type QuoteLinkStatus,
  type QuoteMessageKind,
} from '@/lib/services/quoteLinks';
import { quoteMarkedBy } from '@/lib/services/quoteMarkedBy';
import { acceptedView } from '@/lib/services/acceptedVersion';
import { apartText, type QuoteDifference } from '@/lib/services/quoteVersion';
import { ChangedCard } from '@/app/components/contracts/ContractGets';
import { forgetSend, noteSendAsked, rememberSend } from '@/lib/unfinishedSends';
import { useAlive } from '@/lib/useAlive';
import { onTrialStarted, planLimitHit } from '@/lib/planLimit';
import { notePlanUse } from '@/lib/planNudge';
import { useClientEventNote } from '@/lib/clientEventNote';
import { offersOptions, quoteBandSize, quoteOccasion } from '@/lib/quoteFacts';

export interface QuoteShareModalProps {
  isOpen: boolean;
  quote: Partial<Quote>;
  bandId?: string;
  bandName?: string;
  onClose: () => void;
  onOpenBandSettings?: () => void;
  /**
   * Called when a quote this sheet has as a draft went out (a share channel completed), with what it is now: Sent,
   * or further on when the client was quicker than this copy.
   */
  onSent?: (quoteId: string, status: QuoteStatus) => void;
  /**
   * What the message with the client's link says (migration 099): the
   * first send, a reminder, or "the quote was updated".
   */
  kind?: QuoteMessageKind;
  /** The band's people: who recorded a yes given by phone is named on the PDF. */
  members?: readonly { user_id: string; profile?: unknown }[];
  /** "Ask the client about the change", on an accepted quote whose price changed since: opens it with the question ready. */
  onAskClient?: (quoteId: string) => void;
  /** The client's link changed (sent, reminded, new link). */
  onLinkChanged?: () => void;
  /**
   * "Send quote" in the iPad composer (Figma iPad · 06 "Quote / New"): email
   * the client's link once, as soon as the link and the PDF are ready. Without
   * the client's email it says so and the other channels stay available.
   */
  autoSendEmail?: boolean;
  /** "Change", beside the address the link goes to: the quote in its editor. Without it, the quote's own page. */
  onChangeRecipient?: () => void;
}

/** The quote's status from its client page's. */
const quoteStatusOf = (page?: QuoteLinkStatus | null): QuoteStatus =>
  page === 'accepted' ? 'ACCEPTED' : page === 'declined' ? 'DECLINED' : page === 'discussing' ? 'NEGOTIATING' : page === 'viewed' ? 'VIEWED' : 'SENT';

const isIOS = () =>
  Capacitor.getPlatform() === 'ios' || (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent));

/** "Send to Northwind": a long first name on a narrow phone is drawn smaller, never cut in two. */
const SendTitle: React.FC<{ children: string }> = ({ children }) => {
  const ref = useRef<HTMLHeadingElement>(null);
  const size = useWordFit(ref, WORD_FIT_STEPS.lg);
  return (
    <h1 ref={ref} id="quote-send-title" className="bw-display-lg [overflow-wrap:anywhere]" style={size ? { fontSize: size } : undefined}>
      {children}
    </h1>
  );
};

export const QuoteShareModal: React.FC<QuoteShareModalProps> = ({
  onChangeRecipient,
  isOpen,
  quote: quoteIn,
  bandId,
  bandName = 'Band',
  onClose: onCloseSheet,
  onOpenBandSettings,
  onSent,
  kind = 'sent',
  onLinkChanged,
  onAskClient,
  members,
  autoSendEmail = false,
}) => {
  const t = useT();
  /** Closed by hand before the email was on its way: it is not to go by itself at the next opening. */
  const onClose = () => {
    if (!attemptRef.current) forgetSend(quoteIn.id);
    onCloseSheet();
  };
  // Codex r7 #10: an accepted quote is shared on its agreed terms, without the
  // package's choices (as Final balance does): nothing is left to choose, and an
  // older proposal's options (which an accepted quote can't be edited to fix)
  // don't stop its PDF or link. Codex r10 #8: the options stay with it (the
  // PDF names the chosen one's lineup and instruments); every check and the
  // client page read them only with the summary on.
  const baseQuote = useMemo(
    () => (String(quoteIn.status || '').toUpperCase() === 'ACCEPTED' ? { ...quoteIn, includeProposalSummary: false } : quoteIn),
    [quoteIn],
  );
  // Final audit 12-18, read with the pricing before the PDF is made and before
  // anything can be sent. Re-audit #1 (round 3): a quote whose gig disagrees
  // with it on a date or time is not sent (266 answers "stale"): the admin
  // makes them match first. Re-audit #5: an accepted quote is reshared with
  // the date and times the client accepted (its page keeps them), never a
  // gig moved since.
  const isAccepted = String(quoteIn.status || '').toUpperCase() === 'ACCEPTED';
  const [gig, setGig] = useState<QuoteGigSchedule | null>(null);
  const [acceptedSchedule, setAcceptedSchedule] = useState<QuoteGigSchedule | null>(null);
  // 2.0: and with the lineup, sets, notes, terms and validity they accepted, when the quote says others now.
  const [acceptedParts, setAcceptedParts] = useState<Partial<Quote>>({});
  // A price, a deposit, an option changed after their yes: not put back, said before the PDF or the link goes.
  const [apart, setApart] = useState<QuoteDifference[]>([]);
  const quote = useMemo(
    () => (isAccepted ? { ...withAcceptedSchedule(baseQuote, acceptedSchedule), ...acceptedParts } : baseQuote),
    [isAccepted, baseQuote, acceptedSchedule, acceptedParts],
  );
  const gigMismatch = !isAccepted && gigScheduleConflict(baseQuote, gig);
  // The server doesn't look at the day: a client could still accept a date gone by.
  const datePassed = !isAccepted && !!baseQuote.eventDate && String(baseQuote.eventDate).slice(0, 10) < todayLocal();
  const [settings, setSettings] = useState<BandPricingSettings>(DEFAULT_BAND_PRICING);
  const [pdfResult, setPdfResult] = useState<QuotePdfGenerationResult | null>(null);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [isGenerating, setIsGenerating] = useState(true);
  const [generateError, setGenerateError] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  /** Done a moment later, unless the sheet is gone by then. */
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const waiting = timers.current;
    return () => waiting.forEach(clearTimeout);
  }, []);
  const later = (run: () => void, ms: number) => void timers.current.add(setTimeout(run, ms));
  const [shareFeedback, setShareFeedback] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  /** The client page's status as the last recorded send found it. */
  const linkStatusRef = useRef<QuoteLinkStatus | null>(null);
  /** The link as read when the sheet opened: what their page says. */
  const [linkRow, setLinkRow] = useState<QuoteLinkRow | null>(null);
  const changeAsked = linkRow?.status === 'accepted' && linkRow.change?.status === 'asked' ? linkRow : null;
  // Language of the PDF and of the message the client receives.
  const clientKey = quote.clientEmail || quote.clientName;
  const [docLang, setDocLang] = useState<Locale>(() => docLanguageFor(clientKey));
  // The client's language may not be the app's: load it (the sheet renders again once it's in).
  useLocaleReady(docLang);
  const tr = (source: string, vars?: Record<string, string | number>) => translate(docLang, source, vars);

  const sym = currencySymbol(quote.currency || 'EUR');
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  const baseQuoteRef = useRef(baseQuote);
  baseQuoteRef.current = baseQuote;
  // The quote as given (the gig is read again with every PDF, below).
  const quoteKey = useMemo(() => {
    try { return JSON.stringify(baseQuote); } catch { return String(baseQuote.id || ''); }
  }, [baseQuote]);
  const canUpload = isUuid(bandId);
  // The client's confirmation link: only for a saved quote of a real band.
  const canLink = canUpload && isUuid(quote.id);
  const travelCheck = useTravelCheck(quote.id);
  const membersRef = useRef(members);
  membersRef.current = members;
  const [link, setLink] = useState<{ id?: string; token: string; status: QuoteLinkStatus; revoked: boolean; version?: number } | null>(null);
  const [linkError, setLinkError] = useState(false);
  /** "Try again" after the link could not be read: read again. */
  const [linkTry, setLinkTry] = useState(0);
  // Round 4: the link and the saved quote were read (and match this sheet).
  // Opening the sheet publishes nothing: a send (Copy, WhatsApp, SMS,
  // email) publishes this sheet's version first, on the version it read,
  // and goes out only if that worked.
  const [linkChecked, setLinkChecked] = useState(false);
  const [sending, setSending] = useState<QuoteChannel | null>(null);
  // 183: the quote this sheet was opened with is not the one saved now (the
  // client changed meanwhile, another admin, another device): nothing is
  // shared from it, the sheet asks to open the quote again.
  const [stale, setStale] = useState(false);
  // Round 5/6: the client saved now, read again right before every publish
  // (WhatsApp, SMS, email, Copy). Another one than this sheet's summary and
  // PDF are for: "this quote now goes to X", nothing is published or sent,
  // and the sheet must be opened again (its summary and PDF name the
  // previous client).
  const [recipientNow, setRecipientNow] = useState<{ contact: QuoteContact } | null>(null);
  const [settingsReady, setSettingsReady] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  // 12-20 #139: the email did not go out: said at the top, with Try again and
  // the mail app. `undone`: its send was taken back (a draft stays a draft).
  /**
   * 12-20 #139: the email did not go out (`unconfirmed`: or it may have, the
   * answer never came back). `undone`: the send recorded for it was taken back.
   */
  const [emailFailed, setEmailFailed] = useState<{ to: string; undone: boolean; unconfirmed?: boolean; stillSent?: boolean } | null>(null);
  // 12-20 #140: the PDF or the summary went out, but the quote is still a draft.
  const [notMarked, setNotMarked] = useState(false);
  // The notice is at the top, "Email" in the list far below: at each failure it comes into view. Tapped from the list
  // it is also in focus, so it is read out loud every time; from the bar the button under the finger keeps the focus.
  const failedRef = useRef<HTMLElement>(null);
  const fromListRef = useRef(false);
  useEffect(() => {
    if (!emailFailed) return;
    failedRef.current?.scrollIntoView?.({ block: 'nearest' });
    if (fromListRef.current) failedRef.current?.focus({ preventScroll: true });
    fromListRef.current = false;
  }, [emailFailed]);
  // 12-20 #141: a send refused by the plan's limit (the channel tapped), and
  // whether the Pro trial started since: then "Pro is on" and "Send now".
  const [planPaused, setPlanPaused] = useState<QuoteChannel | null>(null);
  const [proOn, setProOn] = useState(false);
  /** "Send now" was tapped and its way is not the email: the bar stays that same button until it went. */
  const [resend, setResend] = useState<QuoteChannel | null>(null);

  // "Send quote": what happened, kept at the top of the sheet (the flash
  // below the channels is easy to miss when nobody tapped anything).
  const [autoNote, setAutoNote] = useState<{ text: string; tone: 'ok' | 'error' | 'busy' } | null>(null);
  // Item 7: the automatic email went (to this address): the screen becomes the success popup.
  const [sentTo, setSentTo] = useState<string | null>(null);
  // It left from this sheet, some way (email, link or PDF): what is left is Done.
  const [sentNow, setSentNow] = useState(false);
  /** It left some way: Done at the bottom, and what had gone wrong before is over. */
  const itWent = () => {
    setSentNow(true);
    setAutoNote((n) => (n?.tone === 'error' ? null : n));
  };
  /**
   * What the quote became from this sheet, and for which client. Kept when the sheet closes: a page that still holds
   * the draft it was opened with opens it again with the old status. Given to another client, or put back to a draft
   * from its screen, it is a draft again.
   */
  const [marked, setMarked] = useState<{ who: string; status: QuoteStatus } | null>(null);
  const sendingTo = [quote.id, quote.clientName, quote.clientEmail, quote.clientPhone].map((v) => String(v ?? '').trim().toLowerCase()).join('|');
  const openedAsDraft = !quote.status || String(quote.status).toUpperCase() === 'DRAFT';
  useEffect(() => {
    // The page read Sent, and now a draft: forgotten.
    if (!openedAsDraft) return () => setMarked(null);
  }, [openedAsDraft]);
  /** The automatic email was tried: from there the page never says "Preparing the quote…". */
  const [autoTried, setAutoTried] = useState(false);
  const autoPendingRef = useRef(false);
  // Point 10: an email that has to wait (one just went): when it goes by
  // itself, counted down at the top. `recorded`: the send already recorded
  // for that version (the server refused the email after it), so the retry
  // doesn't record it twice.
  const [emailWait, setEmailWait] = useState<{ until: number } | null>(null);
  const [waitTick, setWaitTick] = useState(0);
  // 12-20 #139: the send recorded for the email and not emailed yet:
  // `announced` = the screen beneath was told; `unconfirmed` = an email may
  // have gone for it (never taken back); `statusBefore` = the link's status
  // before it was recorded (put back when it is taken back).
  const recordedRef = useRef<{ token: string; version: number; announced: boolean; unconfirmed?: boolean; statusBefore: QuoteLinkStatus } | null>(null);
  const flash = (text: string, tone: 'ok' | 'error' = 'ok') => {
    if (autoPendingRef.current) {
      autoPendingRef.current = false;
      setAutoNote({ text, tone });
    }
    setShareFeedback({ text, tone });
    later(() => setShareFeedback(null), tone === 'error' ? 5000 : 3000);
  };

  const alive = useAlive();
  // Re-audit #6: each PDF made has its number; regenerating drops the last PDF, its
  // uploaded copy and its upload state together, and a late result of an earlier
  // generation (or of its upload) never replaces a newer one.
  const genRef = useRef(0);
  const loadAndGenerate = useCallback(async () => {
    const gen = ++genRef.current;
    const current = () => alive.current && gen === genRef.current;
    setIsGenerating(true);
    setGenerateError(false);
    setPdfResult(null);
    setUploadedUrl(null);
    setUploadTried(false);
    setIsUploading(false);
    try {
      let loadedSettings = DEFAULT_BAND_PRICING;
      let schedule: QuoteGigSchedule | null = null;
      const base = baseQuoteRef.current;
      const accepted = String(base.status || '').toUpperCase() === 'ACCEPTED';
      if (bandId) {
        [loadedSettings, schedule] = await Promise.all([
          getBandPricing(bandId),
          accepted ? getAcceptedSchedule(String(base.id || '')) : getQuoteGigSchedule(base, bandId),
        ]);
      }
      if (!current()) return;
      if (accepted) setAcceptedSchedule(schedule);
      else setGig(schedule);
      const asRead = accepted ? withAcceptedSchedule(base, schedule) : base;
      const { patch: parts, apart: notTheirs } = accepted ? await acceptedView(asRead) : { patch: {}, apart: [] };
      if (!current()) return;
      setApart(notTheirs);
      setAcceptedParts(parts);
      quoteRef.current = { ...asRead, ...parts };
      setSettings(loadedSettings);
      setSettingsReady(true);
      // Paid plans §4.3: the mark when the band's plan has no branding.
      const plan = bandId ? await fetchBandPlan(bandId).catch(() => null) : null;
      const generated = await generateQuotePdf(quoteRef.current, bandName, loadedSettings, docLang, {
        madeWith: madeWithMark(plan),
        markedBy: accepted ? await quoteMarkedBy(String(base.id || ''), membersRef.current ?? []) : null,
      });
      if (!current()) return;
      setPdfResult(generated);
      setActivePageIndex(0);
    } catch (err) {
      if (!current()) return;
      console.error('[QuoteShareModal] Failed to generate PDF:', err);
      setPdfResult(null);
      setGenerateError(true);
    } finally {
      if (current()) setIsGenerating(false);
    }
    // Regenerate when the quote's content changes, not on every parent
    // render (callers often pass an inline object).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandId, bandName, quoteKey, docLang]);

  useEffect(() => {
    if (!isOpen) return;
    const onPricingSaved = () => {
      setUploadedUrl(null);
      loadAndGenerate();
    };
    window.addEventListener('bw:band-pricing-saved', onPricingSaved);
    return () => window.removeEventListener('bw:band-pricing-saved', onPricingSaved);
  }, [isOpen, loadAndGenerate]);

  // 10 #10: the language is picked once per opening (the remembered one,
  // then the one the client already got on the sent link, unless the admin
  // picks another). The PDF follows it on its own: regenerating must never
  // put the language back to the device's.
  const langPickedRef = useRef(false);
  useEffect(() => {
    if (!isOpen) return;
    setUploadedUrl(null);
    setDocLang(docLanguageFor(clientKey));
    langPickedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);
  useEffect(() => {
    if (isOpen) loadAndGenerate();
  }, [isOpen, loadAndGenerate]);
  /** The client's language from their sent link, unless the admin picked one meanwhile. */
  const docLangRef = useRef(docLang);
  docLangRef.current = docLang;
  const applyLinkLang = (l: Locale) => {
    if (langPickedRef.current || docLangRef.current === l) return;
    // Nothing in the other language gets uploaded or shared.
    setPdfResult(null);
    setUploadedUrl(null);
    setDocLang(l);
  };

  // Reads the link as saved (token, version), so every channel can open
  // synchronously inside the tap. Opening publishes nothing: a quote without
  // a link gets one only when Send or Copy is tapped (publishForSend).
  useEffect(() => {
    if (!isOpen || !canLink) return;
    let cancelled = false;
    setLinkError(false);
    setStale(false);
    setLinkChecked(false);
    (async () => {
      // The link and the client as saved now, never the copy this sheet got.
      const [{ data, error }, contact] = await Promise.all([getQuoteLinkState(String(quote.id)), getQuoteContact(String(quote.id))]);
      if (cancelled) return;
      if (error || contact.error) {
        setLinkError(true);
        return;
      }
      // The client and the price saved now, not the ones of this sheet's copy.
      if (contact.data && !sameQuoteTerms(contact.data, quoteRef.current)) {
        setStale(true);
        return;
      }
      if (data?.link) {
        setLink({ id: data.link.id, token: data.link.token, status: data.link.status, revoked: !!data.link.revoked_at, version: data.link.version });
        // The page and the emails speak the language the client already got. A change that waits is asked in it: a pick made
        // while the link was being read doesn't count.
        if (data.link.status === 'accepted' && data.link.change?.status === 'asked') langPickedRef.current = false;
        if (data.link.status !== 'draft') applyLinkLang(data.link.lang);
        setLinkRow(data.link);
      } else {
        setLink(null);
        setLinkRow(null);
      }
      setLinkChecked(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, canLink, quote.id, linkTry]);

  // The PDF upload finished (with or without a link): "Send quote" can go.
  // State, not a ref: an upload that ends at once (offline, no storage)
  // must still re-render the sheet, or the link would never be published.
  const [uploadTried, setUploadTried] = useState(false);

  const pdfSettled = !isGenerating && !!pdfResult && !isUploading && (!canUpload || !!uploadedUrl || uploadTried);
  // Upload as soon as the PDF exists, so WhatsApp / copy / email can run
  // synchronously inside the tap (iOS blocks clipboard and popups after an await).
  // Re-audit #6: one upload per PDF made, and only the PDF on screen settles it: an
  // earlier PDF's late upload never sets the link's file, the done flag or the spinner
  // (before, setting the URL re-ran this effect, whose cleanup could leave it "uploading").
  const pdfRef = useRef(pdfResult);
  pdfRef.current = pdfResult;
  const uploadStartedFor = useRef<QuotePdfGenerationResult | null>(null);
  useEffect(() => {
    if (!isOpen || !pdfResult || !canUpload || uploadStartedFor.current === pdfResult) return;
    uploadStartedFor.current = pdfResult;
    const mine = () => alive.current && pdfRef.current === pdfResult;
    setIsUploading(true);
    uploadQuotePdfForSharing(String(bandId), quote.quoteNumber || 'DRAFT', pdfResult.pdfBlob, pdfResult.fileName)
      .catch(() => null)
      .then((url) => {
        if (!mine()) return;
        if (url) setUploadedUrl(url);
        setUploadTried(true);
        setIsUploading(false);
      });
  }, [isOpen, pdfResult, canUpload, bandId, quote.quoteNumber, alive]);

  // This sheet stays mounted under its page: opened again, it starts from the send, not from the last time's Done.
  useEffect(() => {
    setSentNow(false);
    setSentTo(null);
  }, [isOpen]);

  // "Send quote": one email to the client once everything is ready.
  const emailLinkRef = useRef<(() => Promise<void>) | null>(null);
  const autoSentRef = useRef(false);
  /** The email try in flight: closed = the sheet closed during it, rec = its recorded send. */
  const attemptRef = useRef<{ closed: boolean; rec: typeof recordedRef.current } | null>(null);
  /** A recorded send of a closed sheet, told to the screen beneath. */
  const announceClosed = () => {
    setMarked({ who: sendingTo, status: quoteStatusOf(linkStatusRef.current) });
    void notePlanUse(bandId, 'client_events_month');
    if (String(quote.status || '').toUpperCase() === 'DRAFT' || !quote.status) onSent?.(String(quote.id), quoteStatusOf(linkStatusRef.current));
    onLinkChanged?.();
  };
  /** A recorded send whose email will not be sent now: taken back, or announced. */
  const takeBackOnClose = (rec: NonNullable<typeof recordedRef.current>) => {
    rec.announced = true;
    if (rec.unconfirmed) {
      announceClosed();
      return;
    }
    void undoQuoteLinkEmailSend(String(quote.id), rec.version).then((back) => {
      if (back.data === true) onLinkChanged?.();
      else announceClosed();
    });
  };
  useEffect(() => {
    if (isOpen) return;
    // 12-20 #139: closed while a recorded email waited (its countdown): that
    // email will never go, so the recorded send is taken back, not announced
    // (review 2, L-b). If it can't be (or the email may have gone: an
    // unconfirmed try), it stays recorded and the screen beneath hears it now.
    const closing = recordedRef.current;
    if (attemptRef.current) {
      // Review 3, L3 / review 4, L1: a try is in flight (it holds this same
      // record): it announces, or takes the send back, itself once it ends.
      // Acting here too would tell the screen beneath twice.
      attemptRef.current.closed = true;
      attemptRef.current.rec = closing;
    } else if (closing && !closing.announced) {
      // A countdown will never end (it only runs while the sheet is open).
      if (emailWait) takeBackOnClose(closing);
      else {
        closing.announced = true;
        announceClosed();
      }
    }
    setRecipientNow(null);
    autoSentRef.current = false;
    setAutoTried(false);
    setUploadTried(false);
    autoPendingRef.current = false;
    setAutoNote(null);
    setEmailWait(null);
    recordedRef.current = null;
    setEmailFailed(null);
    setNotMarked(false);
    setPlanPaused(null);
    setProOn(false);
    setResend(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);
  // 12-20 #141: the trial started from the limit prompt this sheet's send
  // met: this sheet says "Pro is on" (the prompt then adds no toast).
  useEffect(() => {
    if (!isOpen || !planPaused) return;
    return onTrialStarted((detail, event) => {
      if (detail.key !== 'client_events_month' || (bandId && detail.bandId !== bandId)) return;
      event.preventDefault();
      setProOn(true);
    });
  }, [isOpen, planPaused, bandId]);
  // Point 10: the countdown, then the email (only while the sheet is open).
  useEffect(() => {
    if (!emailWait) return;
    const timer = window.setInterval(() => setWaitTick((n) => n + 1), 250);
    return () => window.clearInterval(timer);
  }, [emailWait]);
  useEffect(() => {
    if (!emailWait || Date.now() < emailWait.until) return;
    setEmailWait(null);
    void emailLinkRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailWait, waitTick]);
  // "Send quote" (an explicit send from the wizard): the email, once ready.
  // Codex rev 2 #7: a package with an option that has no price goes nowhere
  // (link, email, PDF, summary) until its fee is entered.
  const unpricedAt = unpricedProposalOption(quote);
  // Run-4 #2: an older proposal priced at other rates than the quote's: saved again first.
  const outdatedAt = unpricedAt < 0 ? outdatedProposalOption(quote) : -1;
  // Something went another way meanwhile (the PDF, while the link could not be read): nothing more goes by itself.
  const autoSendReady = isOpen && autoSendEmail && !sentNow && linkChecked && !link?.revoked && !stale && !datePassed && unpricedAt < 0 && outdatedAt < 0 && settingsReady && pdfSettled;
  useEffect(() => {
    if (!autoSendReady || autoSentRef.current) return;
    autoSentRef.current = true;
    setAutoTried(true);
    autoPendingRef.current = true;
    if (quote.clientEmail) setAutoNote({ text: t('Sending the quote to {email}…', { email: quote.clientEmail }), tone: 'busy' });
    void emailLinkRef.current?.().finally(() => {
      // Nothing was flashed (e.g. the link went away): don't leave "Sending…".
      if (autoPendingRef.current) {
        autoPendingRef.current = false;
        setAutoNote(null);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSendReady]);

  // 12-20 #154: what the client's page will show (a deposit with no way to
  // pay it is said before sending); built when what it reads changes.
  const clientSnap = useMemo(
    () =>
      isOpen && settingsReady && !(stale || unpricedAt >= 0 || outdatedAt >= 0 || gigMismatch)
        ? buildClientQuoteSnapshot(quoteRef.current, docLang, settings)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isOpen, settingsReady, settings, docLang, quote, stale, unpricedAt, outdatedAt, gigMismatch],
  );

  useLeavesWithList(isOpen, onClose);
  useSystemBack(isOpen, onClose);

  const clientEvent = useClientEventNote(bandId, isOpen && canLink && !sentNow && !autoSendEmail, { quoteId: isUuid(quote.id) ? String(quote.id) : null });
  if (!isOpen) return null;

  // Round 4: what the sheet read matches the saved quote; a send publishes first.
  const canShareLink = linkChecked && !link?.revoked && !stale && !gigMismatch && !datePassed && unpricedAt < 0 && outdatedAt < 0 && !recipientNow && settingsReady && !sending;
  /**
   * Whether the client has had nothing yet: what this sheet sent and the link as saved count too, not only the quote
   * the sheet was opened with. Every sentence here about "sent" or "draft" asks this.
   */
  const markedNow = marked?.who === sendingTo ? marked.status : null;
  const isDraft = () => openedAsDraft && !markedNow && (link?.status ?? 'draft') === 'draft';
  /** Nothing of this quote leaves the sheet (PDF channels, summary). */
  const sendBlocked = stale || unpricedAt >= 0 || outdatedAt >= 0 || gigMismatch;

  /**
   * Publish this sheet's version, on the link and the version it read
   * (round 4). Another version published meanwhile, or the link replaced
   * (another client): nothing is written, the sheet asks to open the quote
   * again. Returns what was published, or null (nothing to send).
   */
  const publishForSend = async (): Promise<{ token: string; version: number; linkId?: string } | null> => {
    // Round 6: the client saved now, right before the publish: another one
    // than this summary and PDF are for, nothing goes out.
    if (!(await recipientStill())) return null;
    // A change waits for their answer: the page asks it already. Publishing the quote again would take it away.
    if (changeAsked) {
      const at = (await getQuoteLinkState(String(quote.id))).data?.link;
      if (at?.change?.status === 'asked' && at.token === changeAsked.token && at.version === changeAsked.version) return { token: at.token, version: at.version, linkId: at.id };
      if (at) setStale(true);
      flash(at ? t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.') : t('The client page could not be updated. Try again.'), 'error');
      return null;
    }
    const pub = await publishQuoteLink(
      String(quote.id),
      buildClientQuoteSnapshot(quoteRef.current, docLang, settings),
      docLang,
      uploadedUrl,
      link?.token ?? null,
      // Round 5: the version this sheet read; 0 = it read no link (one made
      // since, by another admin or device: refused, 40001).
      link ? (typeof link.version === 'number' ? link.version : null) : 0,
    );
    if (!pub.data) {
      if (isLinkChangedError(pub.error) || isVersionChangedError(pub.error)) {
        setStale(true);
        flash(t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.'), 'error');
      } else flash(t('The client page could not be updated. Try again.'), 'error');
      return null;
    }
    const linkId = link?.token === pub.data.token ? link.id : undefined;
    setLink({ id: linkId, token: pub.data.token, status: pub.data.status, revoked: pub.data.revoked, version: pub.data.version });
    return { token: pub.data.token, version: pub.data.version, linkId };
  };

  /** The quote with the client this sheet's summary and PDF are for. */
  const current = (): typeof quoteRef.current => quoteRef.current;

  /**
   * Round 5/6: the client saved now. The same as this sheet's summary: go.
   * Another one: nothing goes out, and the sheet says who the quote goes to
   * now and to open it again (a summary and PDF for them are made then).
   * Codex 11-22: the price too (total and currency), as when the sheet
   * opened. A draft with no link has no version for the server to refuse,
   * so another device's new price would go out at this sheet's old one:
   * nothing goes out, the sheet says the quote changed.
   */
  const recipientStill = async (): Promise<boolean> => {
    const saved = await getQuoteContact(String(quote.id));
    if (saved.error || !saved.data) {
      flash(t('The client page could not be updated. Try again.'), 'error');
      return false;
    }
    if (sameQuoteTerms(saved.data, current())) return true;
    if (sameQuoteContact(saved.data, current())) {
      // The same client, another price: the notice a refused publish shows.
      setStale(true);
      flash(t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.'), 'error');
    } else setRecipientNow({ contact: saved.data });
    return false;
  };

  /**
   * Record the send of the version just published, on its link (183).
   * Payments review 12-13 (F11): called BEFORE the channel gets the link, so
   * the month's client-event limit (the server's plan guard) holds: refused,
   * nothing goes out. The plan sheet opens by itself on that refusal.
   */
  const publishAndRecord = async (
    channel: QuoteChannel,
    published: { token: string; version: number },
    /** 12-20 #139: false = the caller says it once the channel worked (the email). */
    announce = true,
  ) => {
    const id = String(quote.id);
    const sent = await markQuoteLinkSent(id, kind === 'reminder' ? 'reminded' : 'sent', channel, { token: published.token, version: published.version });
    if (sent.error) {
      if (planLimitHit(sent.error)) {
        // 12-20 #141: the plan prompt opens by itself; this sheet remembers the send.
        setPlanPaused(channel);
        setProOn(false);
        setResend(null);
        return false;
      }
      if (isLinkChangedError(sent.error) || isVersionChangedError(sent.error)) {
        setStale(true);
        flash(t('The quote changed meanwhile, so this send was not recorded. Close this and open the quote again.'), 'error');
      } else flash(t('The client page could not be updated. Try again.'), 'error');
      return false;
    }
    linkStatusRef.current = sent.data;
    setLink((l) => (l ? { ...l, status: sent.data || l.status } : l));
    setPlanPaused(null);
    setProOn(false);
    if (announce) announceSent();
    return true;
  };

  /** A recorded send, told to the screen beneath (and the plan's heads-up). */
  const announceSent = () => {
    const id = String(quote.id);
    setMarked({ who: sendingTo, status: quoteStatusOf(linkStatusRef.current) });
    setNotMarked(false);
    // It may have used the month's last client event: the admin's heads-up (planNudge).
    void notePlanUse(bandId, 'client_events_month');
    if (String(quote.status || '').toUpperCase() === 'DRAFT' || !quote.status) onSent?.(id, quoteStatusOf(linkStatusRef.current));
    onLinkChanged?.();
  };

  const linkMessage = async (token: string): Promise<string> => {
    const from = { bandName, signer: settings.signer_name };
    if (changeAsked) return changeMessage(current(), changeAsked, from);
    const snapshot = buildClientQuoteSnapshot(quoteRef.current, docLang, settings);
    // Accepted, on their page or by phone (the page has just gone out accepted, 352): never "accept it, decline it".
    if (linkRow?.status === 'accepted') return acceptedMessage(current(), { ...linkRow, token }, snapshot, pdfResult?.moneyRows, docLang, from);
    if (linkStatusRef.current === 'accepted') return acceptedMessage(current(), { token, accepted_snapshot: snapshot }, snapshot, pdfResult?.moneyRows, docLang, from);
    return clientLinkMessage(current(), {
      bandName,
      url: quoteLinkUrl(token),
      lang: docLang,
      kind,
      total: snapshot.totalLabel,
      signer: settings.signer_name,
    });
  };

  const cleanPhone = () => (current().clientPhone || '').replace(/[^0-9+]/g, '');

  const sendLinkVia = (channel: 'whatsapp' | 'sms' | 'copy') => {
    if (!canShareLink) return;
    setSending(channel);
    setRecipientNow(null);
    // Started inside the tap: the publish runs first, and the channel gets
    // the link only once it worked (iOS keeps the clipboard write and the
    // window open for the tap that started them). WhatsApp and SMS: the
    // client saved now is checked first (round 5).
    const job = publishForSend();
    if (channel === 'copy') {
      // F11: the send is recorded before the text exists to be copied.
      const recorded = job.then(async (p) => (p && (await publishAndRecord('copy', p)) ? p : null));
      const text = recorded.then((p) => {
        if (!p) throw new Error('not recorded');
        return linkMessage(p.token);
      });
      const copied = (() => {
        try {
          if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            return navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((v) => new Blob([v], { type: 'text/plain' })) })]);
          }
        } catch {
          /* the fallback below */
        }
        return text.then((v) => navigator.clipboard.writeText(v));
      })();
      void copied
        .then(async () => {
          if (!(await recorded)) return;
          setCopiedLink(true);
          itWent();
          later(() => setCopiedLink(false), 2500);
        })
        .catch(async () => {
          // Not published or not recorded: that step said why already.
          if (await recorded) flash(t('Could not copy the link.'), 'error');
        })
        .finally(() => setSending(null));
      return;
    }
    // WhatsApp on the web: the window opens in the tap and gets its address
    // after the publish (closed if nothing was published).
    const pending = channel === 'whatsapp' && !Capacitor.isNativePlatform() ? window.open('', '_blank') : null;
    void job
      .then(async (p) => {
        // F11: recorded (the plan's limit checked) before the client gets anything.
        if (!p || !(await publishAndRecord(channel, p))) {
          pending?.close();
          return;
        }
        const phone = cleanPhone();
        const text = await linkMessage(p.token);
        const url =
          channel === 'whatsapp'
            ? whatsappUrl(current().clientPhone, text, bandId)
            : `sms:${phone}${isIOS() ? '&' : '?'}body=${encodeURIComponent(text)}`;
        if (pending) {
          try {
            pending.opener = null;
          } catch {
            /* cross-origin */
          }
          pending.location.href = url;
        } else await openExternal(url);
        itWent();
        flash(kind === 'reminder' ? t('Reminder sent') : t('Quote shared'));
      })
      .finally(() => setSending(null));
  };

  /** Point 10: what the email did, at the top of the sheet (a flash at the bottom is easy to miss). */
  const emailNote = (text: string, tone: 'ok' | 'error' | 'busy') => {
    autoPendingRef.current = false;
    setAutoNote({ text, tone });
    if (tone !== 'busy') {
      setShareFeedback({ text, tone });
      later(() => setShareFeedback(null), tone === 'error' ? 5000 : 3000);
    }
  };

  /** Point 10: the email waits (one just went): counted down at the top, then it goes by itself. */
  const waitThenEmail = (ms: number) => {
    autoPendingRef.current = false;
    setAutoNote(null);
    setEmailWait({ until: Date.now() + Math.max(500, ms) });
  };

  const emailLink = async () => {
    if (!canShareLink || emailing) return;
    if (!current().clientEmail) {
      flash(t('Add the client’s email to the quote first.'), 'error');
      return;
    }
    const to = current().clientEmail || '';
    setEmailWait(null);
    setEmailFailed(null);
    setEmailing(true);
    setSending('email');
    setRecipientNow(null);
    emailNote(kind === 'updated' ? t('Sending the update to {email}…', { email: to }) : t('Sending the quote to {email}…', { email: to }), 'busy');
    const attempt = { closed: false, rec: recordedRef.current };
    attemptRef.current = attempt;
    // 2.0: kept on the device until it is over: an app closed on the way finishes it at the next opening.
    if (kind !== 'reminder' && !changeAsked) rememberSend(current(), bandId, kind);
    let waits = false;
    try {
      const id = String(quote.id);
      const statusBefore: QuoteLinkStatus = link?.status ?? 'draft';
      const p = await publishForSend();
      if (!p) {
        setAutoNote(null);
        return;
      }
      const already = recordedRef.current?.token === p.token && recordedRef.current?.version === p.version;
      if (!already) {
        // Point 10: one just went to this link: say when this one goes, and
        // record it only then (a send recorded now would not be emailed).
        const wait = await getQuoteEmailWait(id, p.linkId);
        if (wait > 0) {
          waits = true;
          waitThenEmail(wait);
          return;
        }
        noteSendAsked(id, { version: p.version, emailedBefore: await lastQuoteEmailAt(id).catch(() => null) });
        // F11: recorded (the plan's limit checked) before the email goes;
        // 12-20 #139: told to the screen beneath once the email went.
        if (!(await publishAndRecord('email', p, false))) {
          setAutoNote(null);
          return;
        }
        recordedRef.current = { token: p.token, version: p.version, announced: false, statusBefore };
        attempt.rec = recordedRef.current;
      }
      // Review 2, L-b: this try's own record, kept here: the sheet closing
      // during the await clears the ref, not this one.
      const rec = recordedRef.current;
      /** The recorded send, told to the screen beneath once. */
      const announceOnce = () => {
        if (rec && !rec.announced) {
          rec.announced = true;
          announceSent();
        }
      };
      const res = await sendQuoteEmail(id, kind, p.linkId);
      if (!res.ok && res.code === 'link_changed') {
        announceOnce();
        recordedRef.current = null;
        setStale(true);
        emailNote(t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.'), 'error');
        return;
      }
      if (!res.ok && res.code === 'too_soon') {
        // Recorded already: the retry sends the email only (and is taken
        // back like this one if it does not go out).
        waits = true;
        waitThenEmail((res.retryAfter || 60) * 1000);
        return;
      }
      if (!res.ok && QUOTE_EMAIL_NOT_SENT.has(res.code ?? '')) {
        // 12-20 #139: nothing went out. Never "sent": the send recorded for
        // it (this tap, or before the countdown) is taken back, so a draft
        // stays a draft, and the sheet asks how to go on.
        let undone = false;
        let stillSent = false;
        if (rec && !rec.unconfirmed) {
          const back = await undoQuoteLinkEmailSend(id, p.version);
          undone = back.data === true;
          if (undone) {
            rec.announced = true; // nothing left to tell
            recordedRef.current = null;
            setLink((l) => (l ? { ...l, status: rec.statusBefore } : l));
          } else {
            // Review 3, L2: it could not be taken back: the quote stays marked as sent.
            stillSent = true;
            announceOnce();
          }
        }
        autoPendingRef.current = false;
        setAutoNote(null);
        // Review 2, L-a: after a try that may have gone, a retry that did not
        // go out still can't say "has not received".
        setEmailFailed({ to, undone, ...(rec?.unconfirmed ? { unconfirmed: true } : {}), ...(stillSent ? { stillSent: true } : {}) });
        if (undone) onLinkChanged?.();
        return;
      }
      if (!res.ok) {
        // No answer that says nothing went (a timeout, the connection lost,
        // the mail service's own error): it may have gone. The send stays
        // recorded; the sheet says it could not confirm, with a way to resend.
        announceOnce();
        if (rec) rec.unconfirmed = true;
        autoPendingRef.current = false;
        setAutoNote(null);
        setEmailFailed({ to, undone: false, unconfirmed: true });
        return;
      }
      announceOnce();
      recordedRef.current = null;
      emailNote(kind === 'updated' ? t('Update emailed to {email}', { email: to }) : t('Email sent to {email}', { email: to }), 'ok');
      itWent();
      if (autoSendEmail) setSentTo(to);
    } finally {
      attemptRef.current = null;
      // Over, or said on the sheet: only an email that waits its turn is still to come.
      if (!waits || attempt.closed) forgetSend(String(quote.id));
      // Review 4, L1: the sheet closed during this try: what it left recorded
      // and untold is handled as on close, and nothing waits for the next opening.
      if (attempt.closed) {
        if (attempt.rec && !attempt.rec.announced) takeBackOnClose(attempt.rec);
        recordedRef.current = null;
        setEmailWait(null);
        setEmailFailed(null);
        setAutoNote(null);
      }
      setEmailing(false);
      setSending(null);
    }
  };

  emailLinkRef.current = emailLink;

  /**
   * 12-20 #139: "Send it from my mail app" after the email failed: the same
   * message and link, recorded first (F11), then the mail app opens with it.
   */
  const emailFromMailApp = async () => {
    if (!canShareLink || emailing) return;
    const to = current().clientEmail || '';
    setEmailFailed(null);
    setSending('email');
    try {
      const p = await publishForSend();
      if (!p) return;
      const rec = recordedRef.current;
      const already = rec?.token === p.token && rec?.version === p.version;
      if (!already && !(await publishAndRecord('email', p))) return;
      if (already && rec && !rec.announced) announceSent();
      recordedRef.current = null;
      const subject = tr('{band} — Quote {ref}', { band: bandName, ref: quote.quoteNumber || '' }).trim();
      await openExternal(`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(await linkMessage(p.token))}`);
      emailNote(t('Your mail app opened with the message and the link.'), 'ok');
      itWent();
    } finally {
      setSending(null);
    }
  };

  /** 12-20 #141: "Send now" once Pro is on: the send the limit stopped, on the same channel. */
  const sendAgain = () => {
    const channel = resend ?? planPaused;
    if (!canShareLink) return;
    setProOn(false);
    setPlanPaused(null);
    setResend(channel === 'email' ? null : channel);
    if (channel === 'email') void emailLink();
    else if (channel === 'whatsapp' || channel === 'sms' || channel === 'copy') sendLinkVia(channel);
  };

  const newLink = async () => {
    if (!isUuid(quote.id)) return;
    const { data, error } = await rotateQuoteLink(quote.id);
    if (error || !data) {
      flash(t('Could not create a new link. Try again.'), 'error');
      return;
    }
    setLink((l) => (l ? { ...l, id: undefined, token: data, revoked: false } : l));
    onLinkChanged?.();
    flash(t('New link ready. The old one no longer works.'));
  };

  /**
   * A draft becomes SENT only once it actually left through a channel.
   * 12-20 #140: false when it could not be marked: the sheet says it was
   * shared but not marked, with "Mark as sent".
   */
  const markSent = async (): Promise<boolean> => {
    const id = quote.id;
    if (!isUuid(id) || !openedAsDraft) return true;
    // Asked each time: only a draft is written (sendQuote), and what comes back is the quote as it is by now.
    const { data, error, sent } = await sendQuote(id);
    if (error || !data) {
      console.warn('[QuoteShareModal] Could not mark the quote as sent:', error);
      // Its link went from here already, and marked it: nothing is missing.
      if (!isDraft()) return true;
      setNotMarked(true);
      return false;
    }
    setNotMarked(false);
    // The bar is Done from here: a second tap on "Mark as sent" must not find "Send" there.
    itWent();
    const now = dbQuoteToAppQuote(data);
    setMarked({ who: sendingTo, status: now.status });
    // Nothing was written over an answer: the sheet says it instead of "sent".
    const answer = clientAnswerNotice({ ...quote, status: 'DRAFT' } as Quote, { ...quote, status: now.status } as Quote, t, String);
    if (answer) emailNote(answer, 'ok');
    if (sent !== false) void notePlanUse(bandId, 'client_events_month');
    onSent?.(id, now.status);
    return true;
  };

  const changeDocLang = (l: Locale) => {
    if (l === docLang) return;
    langPickedRef.current = true;
    rememberDocLanguage(clientKey, l);
    // Drop the old PDF and link so nothing in the previous language gets uploaded or shared.
    setPdfResult(null);
    setUploadedUrl(null);
    setDocLang(l);
  };

  // 176/177: PDF messages carry no link. The storage URL outlived "Turn off
  // link", and a link built on the client's token would hand whoever gets the
  // PDF the client page too (Accept, Decline, messages). The PDF goes as a
  // file; the client's own link goes only through "Send to client".
  const buildShareText = () => {
    const eventDateStr = quote.eventDate
      ? parseLocalDate(quote.eventDate).toLocaleDateString(intlLocale(docLang), {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : tr('TBD', { context: 'doc' });
    // The same total, VAT and deposit as the PDF and the client's page, to the cent.
    const snap = buildClientQuoteSnapshot(quote, docLang, settings);
    const docMoney = (n: number) => formatQuoteMoney(n, sym, intlLocale(docLang));
    const validUntilStr = quote.validUntil
      ? dateName(parseLocalDate(quote.validUntil), {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }, docLang)
      : tr('{days} days', { days: quote.validityDays || settings.default_validity_days || 30 });

    const venueLocation = [
      quote.venueName || (quote as any).venue,
      quote.venueCity || (quote as any).city,
    ]
      .filter(Boolean)
      .join(', ');

    const amount = snap.totalLabel;
    const rows = pdfResult?.moneyRows;
    const cameIn = !isAccepted ? null : rows ? quoteMoneyIn(snap.total, snap.currency, snap.deposit?.amount ?? 0, rows.gig, rows.link) : undefined;
    const players = quoteBandSize(quote, settings.core_members_count);
    const lines = [
      quote.clientName ? tr('Hi {name},', { name: quote.clientName }) : tr('Hi there,'),
      ``,
      isAccepted
        ? tr('Here is the quote you accepted from {band} for "{event}":', { band: bandName, event: quoteOccasion(quote, docLang).text })
        : tr('Here is the official event proposal from {band} for "{event}":', {
            band: bandName.toUpperCase(),
            event: quoteOccasion(quote, docLang).text,
          }),
      tr('• Quote Ref: {ref}', { ref: quote.quoteNumber || 'EVT-QUOTE' }),
      tr('• Event Date: {date}', { date: eventDateStr }),
      tr('• Location: {place}', { place: venueLocation || tr('TBD', { context: 'doc' }) }),
      players ? tr('• Lineup: {count} Musicians', { count: players }) : null,
      shareTotalLine(tr, quote, settings, amount),
      ...shareMoneyLines(tr, snap.deposit, cameIn, docMoney, (ymd) => dateName(parseLocalDate(ymd), { day: 'numeric', month: 'short', year: 'numeric' }, docLang)),
      isAccepted ? null : tr('• Valid Until: {date}', { date: validUntilStr }),
      ``,
      isAccepted ? tr('If you have any questions, write to us.') : tr('Please let us know if you have any questions or would like to tailor the package!'),
      tr('Best regards,'),
      settings.signer_name || bandName,
    ].filter((line): line is string => line !== null);

    return lines.join('\n');
  };

  const shareTitle = tr('{band} — Quote {ref}', { band: bandName, ref: quote.quoteNumber || '' }).trim();

  /** WhatsApp or the mail app with the message, to the client when known. */
  const openComposer = (channel: 'whatsapp' | 'email') => {
    const text = buildShareText();
    if (channel === 'whatsapp') {
      void openExternal(whatsappUrl(quote.clientPhone, text, bandId));
    } else {
      void openExternal(`mailto:${encodeURIComponent(quote.clientEmail || '')}?subject=${encodeURIComponent(shareTitle)}&body=${encodeURIComponent(text)}`);
    }
  };

  /**
   * System share sheet with the PDF attached (Mail, WhatsApp, Files, AirDrop…).
   * `channel`: where the user asked to send it. Without file sharing (a
   * desktop browser) the PDF is downloaded and that channel opens with the
   * message, to attach the file there (Codex #281 r2).
   */
  const sharePdf = async (opts: { markAsSent: boolean; withText: boolean; channel?: 'whatsapp' | 'email' }) => {
    if (!pdfResult || sendBlocked) return;
    try {
      const result = await shareFile(pdfResult.pdfBlob, pdfResult.fileName, {
        title: shareTitle,
        text: opts.withText ? buildShareText() : undefined,
      });
      if (result === 'cancelled') return;
      if (result === 'downloaded' && opts.channel) openComposer(opts.channel);
      // 12-20 #140: not marked as sent: the sheet says so instead of "Quote shared".
      if (opts.markAsSent && !(await markSent())) return;
      if (opts.markAsSent) itWent();
      if (result === 'downloaded' && opts.channel) flash(t('PDF downloaded. Attach it to your message.'));
      else if (result === 'downloaded') flash(t('PDF downloaded'));
      else flash(opts.markAsSent ? t('Quote shared') : t('PDF ready'));
    } catch (err) {
      console.error('[QuoteShareModal] Share failed:', err);
      flash(t('Could not share the PDF. Try again.'), 'error');
    }
  };

  const handleNativeShare = () => sharePdf({ markAsSent: true, withText: true });

  /** Download = open the PDF to look at, save or print it (Share opens the system sheet). */
  const handleDownload = async () => {
    if (!pdfResult || sendBlocked) return;
    try {
      const result = await openFile(pdfResult.pdfBlob, pdfResult.fileName);
      if (result === 'downloaded') flash(t('PDF downloaded'));
      else if (result === 'shared') flash(t('PDF ready'));
    } catch (err) {
      console.error('[QuoteShareModal] Save failed:', err);
      flash(t('Could not save the PDF. Try Share instead.'), 'error');
    }
  };

  // WhatsApp and Mail are in the system sheet, with the file attached.
  const handleWhatsAppShare = () => void sharePdf({ markAsSent: true, withText: true, channel: 'whatsapp' });
  const handleEmailShare = () => void sharePdf({ markAsSent: true, withText: true, channel: 'email' });

  const handleCopySummary = () => {
    if (sendBlocked) return;
    const text = buildShareText();
    const done = () => {
      setCopiedSummary(true);
      later(() => setCopiedSummary(false), 2500);
      void markSent().then((ok) => ok && itWent());
    };
    try {
      navigator.clipboard.writeText(text).then(done, () => flash(t('Could not copy. Use Share PDF instead.'), 'error'));
    } catch {
      flash(t('Could not copy. Use Share PDF instead.'), 'error');
    }
  };

  const missingBranding = !settings.band_logo_url || !hasBankAccount(settings);

  // Band settings open on top of this sheet (BandPricingModal is portaled
  // above it); saving there re-renders the PDF here with the new branding.
  const openBandSettings = onOpenBandSettings;
  const pageCount = pdfResult?.pageDataUrls.length ?? 0;

  const shareChannels: {
    key: string;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    onClick: () => void;
    disabled: boolean;
  }[] = [
    {
      key: 'native',
      title: t('Share PDF document'),
      subtitle: t('Native share sheet'),
      icon: <Share2 />,
      onClick: handleNativeShare,
      disabled: sendBlocked || isGenerating || !pdfResult,
    },
    {
      key: 'whatsapp',
      title: 'WhatsApp',
      subtitle: t('Send the PDF file'),
      icon: isUploading ? <Loader2 className="animate-spin" /> : <MessageCircle />,
      onClick: handleWhatsAppShare,
      disabled: sendBlocked || isGenerating || isUploading || !pdfResult,
    },
    {
      key: 'email',
      title: t('Email client'),
      subtitle: t('PDF as attachment'),
      icon: isUploading ? <Loader2 className="animate-spin" /> : <Mail />,
      onClick: handleEmailShare,
      disabled: sendBlocked || isGenerating || isUploading || !pdfResult,
    },
    {
      key: 'download',
      title: Capacitor.isNativePlatform() ? t('Open PDF') : t('Download PDF'),
      subtitle: Capacitor.isNativePlatform() ? t('Look at it, save or print it') : t('Save to your computer'),
      icon: <Download />,
      onClick: handleDownload,
      disabled: sendBlocked || isGenerating || !pdfResult,
    },
    {
      key: 'copy',
      title: copiedSummary ? t('Copied!') : t('Copy summary'),
      subtitle: t('Paste anywhere'),
      icon: copiedSummary ? <Check className="text-success" /> : <Copy />,
      onClick: handleCopySummary,
      disabled: sendBlocked || isGenerating || isUploading || !pdfResult,
    },
  ];

  const linkReady = canShareLink && pdfSettled;
  const firstName = (quote.clientName || '').trim().split(/\s+/)[0];
  const sentHero = !!sentTo && autoSendEmail && !stale;
  const clientEmail = current().clientEmail || '';
  const clientPhone = (current().clientPhone || '').trim();
  const changeRecipient = () => {
    onClose();
    if (onChangeRecipient) onChangeRecipient();
    else window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: String(quote.id) } }));
  };
  /** The page says why nothing can go out as it is: no way to send it at the bottom. */
  const cantSend = canLink
    ? !!link?.revoked || stale || datePassed || gigMismatch || unpricedAt >= 0 || outdatedAt >= 0 || linkError || !!recipientNow
    : sendBlocked;
  /**
   * The screen's one lime action, at the bottom as in Final balance: what went wrong first, then Done once it was
   * sent some way, else the send itself (by email; with no address, WhatsApp; with no client page, the PDF).
   * What is under the finger never becomes another way to send: once something went it stays Done (an email that then
   * fails is tried again from the list), and "Send now" keeps its own way until it went.
   */
  const main: 'mark' | 'again' | 'pro' | 'done' | 'email' | 'whatsapp' | 'pdf' | null = notMarked
    ? 'mark'
    : sentHero || sentNow
      ? 'done'
      : emailFailed
        ? cantSend ? null : 'again'
        : (proOn && planPaused) || resend
          ? cantSend ? null : 'pro'
          : cantSend
            ? null
            : !canLink
              ? 'pdf'
              : clientEmail
                ? 'email'
                : 'whatsapp';
  // The way at the bottom is not in the list too: it comes back here once something was sent.
  const atBottom = main === 'email' || main === 'again' ? 'link-email' : main === 'whatsapp' ? 'link-whatsapp' : main === 'pdf' ? 'native' : null;
  const linkChannels = ([
    {
      key: 'link-email',
      title: t('Email'),
      subtitle: clientEmail ? t('To {email}, with the PDF', { email: clientEmail }) : t('Add the client’s email to the quote first.'),
      icon: emailing ? <Loader2 className="animate-spin" /> : <Mail />,
      onClick: () => {
        fromListRef.current = true;
        void emailLink();
      },
      disabled: !linkReady || emailing || !!emailWait || !clientEmail,
    },
    {
      key: 'link-whatsapp',
      title: 'WhatsApp',
      subtitle: clientPhone ? t('To {address}', { address: clientPhone }) : t('Message with the quote link'),
      icon: <MessageCircle />,
      onClick: () => sendLinkVia('whatsapp'),
      disabled: !linkReady,
    },
    {
      key: 'link-sms',
      title: t('Text message'),
      subtitle: clientPhone ? t('To {address}', { address: clientPhone }) : t('Message with the quote link'),
      icon: <Smartphone />,
      onClick: () => sendLinkVia('sms'),
      disabled: !linkReady,
    },
    {
      key: 'link-copy',
      title: copiedLink ? t('Copied!') : t('Copy message & link'),
      subtitle: t('Paste anywhere'),
      icon: copiedLink ? <Check className="text-success" /> : <Link />,
      onClick: () => sendLinkVia('copy'),
      disabled: !linkReady,
    },
  ] as typeof shareChannels).filter((c) => c.key !== atBottom);
  const pdfChannels = shareChannels.filter((c) => c.key === 'native' || c.key === 'download');
  // 12-20 #138: the screen is about sending: to the client by name (Remind likewise).
  const heading =
    kind === 'reminder'
      ? firstName
        ? t('Remind {name}', { name: firstName })
        : t('Remind client')
      : kind === 'updated'
        ? t('Send the update')
        : firstName
          ? t('Send to {name}', { name: firstName })
          : t('Send to client');
  /** The automatic email is still to come: nothing stops it. */
  const preparing = autoSendEmail && !autoTried && !sentNow && !notMarked && !cantSend;
  /** What keeps the quote from going, and what the person can do about it: in each case the way that is really there. */
  const byHand = t('Share the PDF with the client yourself.');
  const stopped = linkError
    ? t('The client link could not be prepared. Check your connection and try again.')
    : generateError && !sentNow
      ? t('The PDF could not be created. Try again to send the quote.')
      : autoSendEmail && !canLink && !cantSend && !sentNow && !notMarked
        ? byHand
        : null;
  const cannotGo = stopped && [autoSendEmail && !sentNow && !notMarked && !emailFailed ? `${t('Not sent yet')}.` : '', stopped].filter(Boolean).join(' ');
  /** Both are often the same lost connection: one tap for both. */
  const tryAgain = () => {
    if (linkError) setLinkTry((n) => n + 1);
    if (generateError) void loadAndGenerate();
  };
  // 12-20 #154: a deposit with no bank details or payment link: the client's
  // page says the band sends them; the admin is told before sending.
  const noPayDetails = !!clientSnap?.deposit && clientSnap.deposit.amount > 0 && clientSnap.payOnPage === false;

  const renderChannel = (ch: (typeof shareChannels)[number]) => (
    <button
      key={ch.key}
      type="button"
      onClick={ch.onClick}
      disabled={ch.disabled}
      className="w-full flex items-center gap-3 p-4 rounded-[16px] text-left active:scale-[0.99] transition-transform disabled:opacity-40 bg-card text-card-foreground"
    >
      <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5 bg-foreground/[0.08]">
        {ch.icon}
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-body-lg [overflow-wrap:break-word]">{ch.title}</span>
        <span className="bw-body-sm [overflow-wrap:break-word] text-muted-foreground">{ch.subtitle}</span>
      </span>
      <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
    </button>
  );

  // Portaled to <body>: some callers render it inside a scrolling pane, where
  // WKWebView clips fixed children (the Done bar could end up untappable).
  return createPortal(
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ type: 'tween', duration: 0.25 }}
      role="dialog"
      aria-modal="true"
      aria-label={sentHero ? t('Quote sent') : t('Quote PDF ready')}
      data-bw-quote-share=""
      className="bw-pane-detail fixed inset-0 z-[120] flex flex-col bg-background text-foreground"
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div
          className="max-w-[608px] mx-auto w-full px-4 flex flex-col gap-4"
          style={{ paddingTop: 'calc(var(--safe-top) + 16px)', paddingBottom: 24 }}
        >
          {/* Header: kicker + close, then branding / regenerate */}
          <header className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <p className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {[quote.quoteNumber || (isDraft() ? t('Draft') : ''), t('Official quote')].filter(Boolean).join(' · ')}
                </p>
                {!sentHero && <SendTitle>{heading}</SendTitle>}
              </div>
              <RailCover pane />
              <HeaderAction pane label={t('Close')} icon={<X />} onClick={onClose} />
            </div>
            {!sentHero && <div className="flex items-center gap-2">
              {openBandSettings && (
                <PillButton
                  variant="outline"
                  size="sm"
                  fullWidth={false}
                  icon={<IconSettings className="w-3.5 h-3.5" />}
                  onClick={openBandSettings}
                  title={t('Configure band logo, signature & payment details')}
                >
                  {t('Branding & payment')}
                </PillButton>
              )}
            </div>}
          </header>

          {sentHero && (
            <section data-testid="quote-sent-hero" className="flex flex-col items-center text-center gap-4 pt-4 pb-2">
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                className="w-20 h-20 rounded-full bg-success text-success-foreground flex items-center justify-center"
                aria-hidden
              >
                <Check className="w-10 h-10" strokeWidth={2.5} />
              </motion.span>
              <h1 className="bw-display-lg [overflow-wrap:anywhere]">
                {kind === 'updated'
                  ? t('Update sent to {name}', { name: firstName || sentTo })
                  : t('Quote sent to {name}', { name: firstName || sentTo })}
              </h1>
              <p className="bw-body-md text-muted-foreground max-w-sm [overflow-wrap:anywhere]">
                {t('{email} has the link to view the quote, accept it or ask you questions. You get a notification for each answer.', { email: sentTo })}
              </p>
            </section>
          )}

          {/* 12-20 #139: the email did not go out: how to go on, at the top. */}
          {emailFailed && (
            <section ref={failedRef} tabIndex={-1} role="alert" data-testid="quote-email-failed" className="scroll-mt-[calc(var(--safe-top)+16px)] outline-none flex flex-col gap-3 p-4 rounded-[16px] bg-card">
              <h2 className="bw-label-md flex items-center gap-2">
                <AlertCircle className="w-5 h-5 shrink-0 text-destructive" aria-hidden />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {emailFailed.unconfirmed ? t('We couldn’t confirm the email') : t('We couldn’t send the email')}
                </span>
              </h2>
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                {emailFailed.unconfirmed
                  ? t('{email} may or may not have received it. The quote is marked as sent: check with them, or send it again.', { email: emailFailed.to })
                  : emailFailed.undone && isDraft()
                    ? t('{email} has not received the quote. It is still a draft.', { email: emailFailed.to })
                    : (emailFailed.stillSent || openedAsDraft) && markedNow !== 'ACCEPTED' && markedNow !== 'DECLINED'
                      ? t('{email} has not received the email. The quote is still marked as sent.', { email: emailFailed.to })
                      : t('{email} has not received the email.', { email: emailFailed.to })}
              </p>
              <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<Mail className="w-3.5 h-3.5" />} onClick={() => void emailFromMailApp()} disabled={!linkReady || emailing}>
                {t('Send it from my mail app')}
              </PillButton>
            </section>
          )}

          {/* 12-20 #140: it went out, but the quote is still a draft. */}
          {notMarked && (
            <section role="alert" data-testid="quote-not-marked" className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
              <p className="bw-body-sm [overflow-wrap:anywhere]">{t('Shared, but not marked as sent.')}</p>
            </section>
          )}

          {/* 12-20 #141: the trial started from the limit this send met: go on from here. */}
          {proOn && planPaused && (
            <section role="status" data-testid="quote-pro-on" className="flex flex-col gap-3 p-4 rounded-[16px] bg-success text-success-foreground">
              <p className="bw-label-md flex items-center gap-2">
                <Check className="w-5 h-5 shrink-0" aria-hidden />
                {t('Pro is on')}
              </p>
              {isDraft() && (
                <p className="bw-body-sm [overflow-wrap:anywhere]">
                  {t('{event} is not sent yet.', { event: quote.eventName || quote.eventTitle || quote.quoteNumber || t('The quote') })}
                </p>
              )}
            </section>
          )}

          {!sentHero && (() => {
            // Point 10: an email waiting for its turn says when it goes.
            const waitSeconds = emailWait ? Math.max(1, Math.ceil((emailWait.until - Date.now()) / 1000)) : 0;
            const note = emailWait
              ? {
                  text: t('An email just went to {email}. This one goes out in {seconds} s. Keep this screen open.', {
                    email: current().clientEmail || '',
                    seconds: waitSeconds,
                  }),
                  tone: 'busy' as const,
                }
              : autoNote ?? (cannotGo ? { text: cannotGo, tone: 'error' as const } : preparing ? { text: t('Preparing the quote…'), tone: 'busy' as const } : null);
            if (!note) return null;
            const text = (
            <p
              role="status"
              aria-live="polite"
              data-testid="quote-email-note"
              className={`flex items-center gap-2 min-h-11 px-4 py-2 rounded-[16px] bw-body-sm ${
                note.tone === 'error'
                  ? 'bg-destructive-solid text-white'
                  : note.tone === 'ok'
                    ? 'bg-success text-success-foreground'
                    : 'bg-card text-muted-foreground'
              }`}
            >
              {note.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : note.tone === 'ok' ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              )}
              <span className="min-w-0 [overflow-wrap:anywhere]">{note.text}</span>
            </p>
            );
            // What stops it, and the way on right under it.
            return !(cannotGo && note.text === cannotGo && stopped !== byHand) ? text : (
              <div className="flex flex-col gap-3">
                {text}
                <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={tryAgain}>
                  {t('Try again')}
                </PillButton>
              </div>
            );
          })()}

          {/* 12-20 #154: a deposit and no way to pay it on the quote: said before sending. */}
          {!sentHero && noPayDetails && (
            <section role="note" data-testid="quote-no-pay-details" className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
              <p className="bw-label-sm flex items-center gap-2">
                <AlertCircle className="w-5 h-5 shrink-0 text-foreground" aria-hidden />
                <span className="min-w-0 [overflow-wrap:anywhere]">{t('No payment details on this quote')}</span>
              </p>
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                {firstName
                  ? t('{name} will read that you’ll send the payment details for the deposit. Add your bank details or a payment link to show them on the quote.', { name: firstName })
                  : t('Your client will read that you’ll send the payment details for the deposit. Add your bank details or a payment link to show them on the quote.')}
              </p>
              {openBandSettings && (
                <PillButton size="sm" variant="outline" fullWidth={false} icon={<IconSettings className="w-3.5 h-3.5" />} onClick={openBandSettings}>
                  {t('Add payment details')}
                </PillButton>
              )}
            </section>
          )}

          {apart.length > 0 && (
            <ChangedCard light title={t('The client accepted an earlier version')} lines={apart.map((d) => apartText(d, t, 'pdf'))}>
              {onAskClient && !!quoteIn.id && (
                <PillButton
                  size="md"
                  variant="outline"
                  fullWidth={false}
                  className="h-auto min-h-11 py-2 whitespace-normal"
                  onClick={() => {
                    onClose();
                    onAskClient(String(quoteIn.id));
                  }}
                >
                  {t('Ask the client about the change')}
                </PillButton>
              )}
            </ChangedCard>
          )}
          {/* The language of the message, the client's page and the PDF: picked before sending. */}
          {!sentHero && !changeAsked && <DocLanguagePicker value={docLang} onChange={changeDocLang} />}
          {!sentHero && travelCheck && (
            <p role="status" data-testid="quote-travel-changed" className="bw-body-sm font-bold text-foreground">{t('Travel fee: check it, the place changed')}</p>
          )}

          {canLink ? (
            <>
              {/* The client's link (099): accept, decline or discuss on /quote.html */}
              <section className="flex flex-col gap-2" aria-labelledby={sentHero ? 'send-to-client' : 'quote-send-title'}>
                {sentHero && <h2 id="send-to-client" className="bw-label-sm text-muted-foreground pt-2">{t('Share it another way too')}</h2>}
                {!sentHero && <p className="bw-body-sm text-muted-foreground">
                  {changeAsked
                    ? t('The client’s link asks for a yes or no to the change. Until they answer, the quote stays as they accepted it.')
                    : linkRow?.status === 'accepted' || isAccepted
                    ? t('The client’s link shows the quote they accepted, what is paid and what is left.')
                    : firstName
                    ? t('A personal link where {name} can accept the quote, decline it or ask you questions. You get a notification for each answer.', { name: firstName })
                    : t('A personal link where the client can accept the quote, decline it or ask you questions. You get a notification for each answer.')}
                </p>}
                {changeAsked && changeAsked.lang !== getLocale() && (
                  <p className="bw-body-sm text-muted-foreground" data-testid="change-language">
                    {t('The message goes out in {language}, like the client’s page.', { language: languageName(changeAsked.lang) })}
                  </p>
                )}
                {link?.revoked ? (
                  <div className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
                    <p className="bw-body-sm">{t('The link of this quote is turned off.')}</p>
                    <PillButton variant="outline" size="sm" fullWidth={false} icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={() => void newLink()}>
                      {t('Create a new link')}
                    </PillButton>
                  </div>
                ) : stale ? (
                  <p role="alert" className="bw-body-sm text-destructive">{t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.')}</p>
                ) : datePassed ? (
                  <p role="alert" data-testid="quote-date-gone" className="bw-body-sm text-destructive">{t('This date has already passed. Change it to send the quote.')}</p>
                ) : gigMismatch ? (
                  <p role="alert" data-testid="quote-gig-mismatch" className="bw-body-sm text-destructive">
                    {t('This quote and its gig have different dates or times. Change the date or time from the gig itself, or set the quote to the gig’s, then send it again.')}
                  </p>
                ) : unpricedAt >= 0 ? (
                  <p role="alert" data-testid="quote-unpriced-option" className="bw-body-sm text-destructive">
                    {t('Option {letter} has no price. Open the quote and enter its fee to send it.', { letter: optionLetter(unpricedAt) })}
                  </p>
                ) : outdatedAt >= 0 ? (
                  <p role="alert" data-testid="quote-outdated-option" className="bw-body-sm text-destructive">
                    {t('Option {letter} was priced at an older tax or deposit. Open the quote and save it to send it.', { letter: optionLetter(outdatedAt) })}
                  </p>
                ) : linkError ? null : (
                  <>
                    {recipientNow && (
                      <div role="alert" data-testid="quote-recipient-changed" className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
                        <p className="bw-body-sm">
                          {t('This quote now goes to {name}. Nothing was sent: close this and open the quote again.', {
                            name: [recipientNow.contact.client_name, recipientNow.contact.client_email || recipientNow.contact.client_phone].filter(Boolean).join(' · '),
                          })}
                        </p>
                      </div>
                    )}
                    {!sentHero && atBottom && <h2 className="bw-label-sm text-muted-foreground pt-2">{t('Other ways')}</h2>}
                    {/* Emailed already: the other ways first, email again last. */}
                    {(sentHero ? [...linkChannels.slice(1), linkChannels[0]] : linkChannels).map(renderChannel)}
                  </>
                )}
              </section>
              <section className="flex flex-col gap-2">
                <h2 className="bw-label-sm text-muted-foreground pt-2">{t('PDF only')}</h2>
                {pdfChannels.map(renderChannel)}
              </section>
            </>
          ) : (
            <section className="flex flex-col gap-2">
              <h2 className="bw-label-sm text-muted-foreground pt-2">{t('Share quote via')}</h2>
              {shareChannels.filter((c) => c.key !== atBottom).map(renderChannel)}
            </section>
          )}

          {shareFeedback && (
            <p
              role="status"
              className={`self-center inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-full bw-button-sm ${
                shareFeedback.tone === 'ok' ? 'bg-success text-success-foreground' : 'bg-destructive-solid text-white'
              }`}
            >
              {shareFeedback.tone === 'ok' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {shareFeedback.text}
            </p>
          )}

          {/* 12-20 #138: the ways to send come first; the PDF is below, to check it. */}
          {!sentHero && (
            <div className="flex items-center gap-2 pt-4">
              <h2 className="flex-1 min-w-0 bw-label-sm text-muted-foreground">{t('Preview the PDF')}</h2>
              <IconButton
                label={t('Regenerate PDF preview')}
                size="sm"
                icon={<RefreshCw className={isGenerating ? 'animate-spin' : undefined} />}
                onClick={loadAndGenerate}
                disabled={isGenerating}
              />
            </div>
          )}

          {/* A4 preview (already seen in Preview & send once the quote has gone) */}
          {!sentHero && <section className="bg-card rounded-[24px] p-4 flex flex-col items-center gap-3">
            {pageCount > 1 && pdfResult && (
              <div className="w-full flex items-center gap-2">
                <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                  {pdfResult.pageDataUrls.map((_, idx) => {
                    const isSummaryPage = idx === pageCount - 1 && pageCount > 1 && offersOptions(quote);
                    return (
                      <Selector key={idx} selected={activePageIndex === idx} onClick={() => setActivePageIndex(idx)}>
                        {isSummaryPage ? t('Page {page} · Summary', { page: idx + 1 }) : t('Page {page}', { page: idx + 1 })}
                      </Selector>
                    );
                  })}
                </div>
                <IconButton
                  label={t('Previous page')}
                  size="sm"
                  variant="ghost"
                  icon={<ChevronLeft />}
                  onClick={() => setActivePageIndex((p) => Math.max(0, p - 1))}
                  disabled={activePageIndex === 0}
                />
                <IconButton
                  label={t('Next page')}
                  size="sm"
                  variant="ghost"
                  icon={<ChevronRight />}
                  onClick={() => setActivePageIndex((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={activePageIndex === pageCount - 1}
                />
              </div>
            )}

            <div className="relative w-full flex items-center justify-center overflow-hidden">
              {generateError && !isGenerating ? (
                <div className="w-full max-w-[260px] aspect-[1/1.414] bg-card rounded-[16px] flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <AlertCircle className="w-7 h-7 text-destructive" />
                  <p className="bw-body-sm">{t('The PDF could not be created.')}</p>
                  <PillButton variant="outline" size="sm" fullWidth={false} icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={loadAndGenerate}>
                    {t('Try again')}
                  </PillButton>
                </div>
              ) : isGenerating || !pdfResult ? (
                <div className="w-full max-w-[260px] aspect-[1/1.414] bg-white text-black rounded-[16px] flex flex-col items-center justify-center gap-3 p-6">
                  <Loader2 className="w-7 h-7 animate-spin" />
                  <p className="bw-label-xs text-black/60 text-center">{t('Rendering A4 PDF…')}</p>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activePageIndex}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.18 }}
                    src={pdfResult.pageDataUrls[activePageIndex]}
                    alt={t('Quote PDF page {page}', { page: activePageIndex + 1 })}
                    className="max-h-[52vh] w-auto max-w-full object-contain rounded-[16px] bg-white"
                  />
                </AnimatePresence>
              )}
            </div>

            <p className="bw-label-xs text-muted-foreground text-center">
              {pdfResult
                ? t('A4 portrait · Page {page} of {count} · {size} KB', {
                    page: activePageIndex + 1,
                    count: pageCount,
                    size: (pdfResult.pdfBlob.size / 1024).toFixed(0),
                  })
                : t('A4 portrait · Preparing…')}
            </p>
          </section>}

          {/* Missing branding tip */}
          {!sentHero && (!settings.band_logo_url || (missingBranding && !noPayDetails)) && openBandSettings && (
            <button
              type="button"
              onClick={openBandSettings}
              className="w-full flex items-center gap-3 p-4 rounded-[16px] bg-card text-left active:scale-[0.99] transition-transform"
            >
              <AlertCircle className="w-5 h-5 shrink-0 text-foreground" />
              <span className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="bw-label-sm text-foreground">{t('Complete your band branding')}</span>
                <span className="bw-body-sm text-muted-foreground">
                  {!settings.band_logo_url
                    ? t('Add logo and signature to the PDF')
                    : t('Add your bank account to show transfer details on the quote.')}
                </span>
              </span>
              <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
            </button>
          )}

          <OnlineDepositLinks />

        </div>
      </div>

      {/* Before it goes: where to, plainly, with the way to change it. */}
      {(main === 'email' || main === 'again' || (main === 'whatsapp' && clientPhone)) && (
        <div className="shrink-0 w-full max-w-xl mx-auto px-4 pt-3 flex items-center justify-between gap-3" data-testid="quote-send-to">
          <p className="min-w-0 bw-body-md [overflow-wrap:anywhere]">{t('To {address}', { address: main === 'whatsapp' ? clientPhone : clientEmail })}</p>
          {isUuid(quote.id) && (
            <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" disabled={emailing} onClick={changeRecipient}>
              {t('Change')}
            </PillButton>
          )}
        </div>
      )}
      {/* The one main action. The ✕ is the way out; Done only when nothing is left to send. */}
      <div data-testid="quote-send-bar" className="shrink-0 px-4 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <div className="max-w-xl mx-auto w-full flex flex-col gap-2">
          {clientEvent && (main === 'email' || main === 'whatsapp') && (
            <p className="bw-body-sm text-foreground text-center" data-testid="client-event-note">{clientEvent}</p>
          )}
          {main === 'mark' ? (
            <BottomAction words={t('Mark as sent')} icon={<Check />} onClick={() => void markSent()} />
          ) : main === 'pro' ? (
            <BottomAction words={t('Send now')} icon={<Send />} loading={!!sending} disabled={!linkReady} onClick={sendAgain} />
          ) : main === 'email' || main === 'again' ? (
            <BottomAction
              tells
              words={main === 'again' ? (emailFailed?.unconfirmed ? t('Send again') : t('Try again')) : kind === 'reminder' ? t('Remind') : t('Send')}
              about={
                kind === 'updated' && main === 'email'
                  ? t('The update, by email to {name}', { name: firstName || clientEmail })
                  : t('By email to {name}, with the PDF', { name: clientEmail })
              }
              spoken={
                main === 'again'
                  ? undefined
                  : kind === 'updated'
                    ? t('Email the update to {name}', { name: firstName || clientEmail })
                    : kind === 'reminder'
                      ? t('Remind client')
                      : t('Send by email')
              }
              icon={<Mail />}
              loading={emailing}
              disabled={!linkReady || !!emailWait}
              onClick={() => {
                fromListRef.current = false;
                void emailLink();
              }}
            />
          ) : main === 'whatsapp' ? (
            <BottomAction tells words={t('Share')} about={t('On WhatsApp')} spoken={t('Share on WhatsApp')} icon={<MessageCircle />} disabled={!linkReady} onClick={() => sendLinkVia('whatsapp')} />
          ) : main === 'pdf' ? (
            <BottomAction words={t('Share PDF')} icon={<Share2 />} disabled={isGenerating || !pdfResult} onClick={handleNativeShare} />
          ) : (
            <PillButton variant={main === 'done' ? 'primary' : 'outline'} icon={<Check className="w-[18px] h-[18px]" />} onClick={onClose}>
              {t('Done')}
            </PillButton>
          )}
        </div>
      </div>
    </motion.div>,
    document.body,
  );
};
