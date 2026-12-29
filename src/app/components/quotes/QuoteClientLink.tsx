import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clockRange } from '@/lib/clock';
import { onAsk, takeAsk } from '@/lib/askAboutChange';
import { createPortal } from 'react-dom';
import { AlertTriangle,
  ArrowUpRight,
  Bell,
  CalendarPlus,
  Check,
  Copy,
  FileSignature,
  MessageSquare,
  RefreshCw,
  Receipt,
  Send,
  Wallet,
  X,
} from '@/app/components/icons';
import { Card } from '@/app/components/bw/Screen';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { quoteStateText, quoteTurn, signalsOf } from '@/lib/quoteTurn';
import { earlierClient } from '@/lib/earlierClient';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PillButton } from '@/app/components/bw/Form';
import { NamedLabel } from '@/app/components/bw/NamedLabel';
import { cn } from '@/app/components/ui/utils';
import { dateName, clockTime, useT, intlLocale, loadLocale, useLocaleReady, type Locale } from '@/lib/i18n';
import { openExternal } from '@/lib/nativeFiles';
import type { Quote } from '@/app/data/quotes';
import {
  getBalanceGig,
  getQuoteLinkState,
  quoteLinkUrl,
  replyNoticeMessage,
  isLinkChangedError,
  recipientChangedAt,
  replyToQuoteClient,
  revokeQuoteLink,
  rotateQuoteLink,
  sendQuoteEmail,
  type QuoteActivity,
  type QuoteLinkRow,
  getQuoteGigSchedule,
  gigSchedulePatch,
  type QuoteGigSchedule,
  type QuoteMessageKind,
} from '@/lib/services/quoteLinks';
import { isQuoteMovedError, quoteUpdateRecord, updateQuote } from '@/lib/services/quotes';
import { acceptedDifferences, acceptedFields, canKeep, keepAccepted } from '@/lib/services/acceptedVersion';
import { acceptedWords, askAboutChange, differenceText, untoldDifferences, type QuoteDifference } from '@/lib/services/quoteVersion';
import { balanceToAskAgain } from '@/lib/quoteBalance';
import { PendingChange, ReplaceFirst } from '@/app/components/quotes/QuoteChange';
import { samePlace } from '@/lib/services/acceptedQuote';
import { updateEvent } from '@/lib/services/events';
import { eventContractState } from '@/lib/services/contracts';
import { contractStateText } from '@/lib/contractForm';
import { useAlive } from '@/lib/useAlive';
import { useOptionalAuth } from '@/lib/AuthContext';
import { formDraftKey, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { useLoad } from '@/lib/loadState';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { isTbdVenue } from '@/lib/venueTbd';
import { isQuoteExpired } from '@/lib/quoteExpiry';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { formatQuoteMoney, quoteDepositMoney, quoteDepositPercent } from '@/lib/services/quoteMath';
import { currencySymbol } from '@/lib/currency';
import { paidGigOf } from '@/lib/paidAmount';
import { clientPaidOf, isSettled, paidWords } from '@/app/components/money/clientPaid';
import { noteQuoteGigStatus, useQuoteConfirmFailure } from '@/lib/quoteConfirmFailures';
import { quoteOccasion } from '@/lib/quoteFacts';
import { TellClientSheet } from './TellClientSheet';
import { askSpot, spot, useSpotAsk, useSpotLoaded, type SpotAsk } from '@/lib/spotlight';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * The client's confirmation link of a quote (migration 099), in the quote
 * detail: where the client is (Sent → Viewed → Discussing → Accepted /
 * Declined), the conversation with the reply box, the timeline, and the
 * link's actions (remind, preview, copy, new link, turn off). After the
 * client accepts: "Create gig from quote" and "Prepare contract".
 */
export interface QuoteClientLinkProps {
  quote: Quote;
  /** Opens the send sheet with this message. */
  onSend: (kind: QuoteMessageKind) => void;
  /** Bumped by the parent after the send sheet changed the link. */
  refreshKey?: number;
  /** The client has not been told what is saved: the quote's own "Sent to" line names nobody. */
  onNotTold?: (notTold: boolean) => void;
  /** The quote's status changed on the client's side (refresh the list). */
  onStatusSeen?: (status: string, how: { opening: boolean; byClient: boolean }) => void;
  onCreateGig?: () => void;
  /** Opens the quote's gig as it is (a gig that cannot be confirmed: a retry would not help). */
  onOpenGig?: () => void;
  creatingGig?: boolean;
  /** The quote's own card already offers Try again for the gig: its row here only says the state. */
  gigRetryAbove?: boolean;
  /** Unused since 148: the gig itself is read (confirmed or not). */
  hasGig?: boolean;
  onPrepareContract?: (gigId: string | null) => void;
  /** Opens the final balance (saldo, migration 168). */
  onBalance?: () => void;
  /** Opens "Deposit received" (migration 168). */
  onDeposit?: () => void;
  notify?: (text: string, tone?: 'ok' | 'error') => void;
  signer?: string | null;
  /** F9: who in the band recorded an answer. */
  adminName?: (userId: string) => string | null;
  /** 352: this quote took the place of the first one the client accepted for the day. */
  onReplaced?: (eventId: string | null) => void;
  /** 156: an expired quote goes out again with a new date (the editor offers the renewal). */
  onRenew?: () => void;
  /** 2.0: a declined quote starts again from a copy. */
  onCopy?: () => void;
  /** 2.0: the bar fixed at the bottom of the quote: its one button, the next step, goes there. */
  bar?: HTMLElement | null;
  /** The Duo as a laptop: where it stands and what the client said are read here, on the upright half; every button stays below. */
  top?: HTMLElement | null;
  /** 2.0: opened from the list to answer the client: the reply is ready to type. */
  startReply?: boolean;
  /** 2.0: the band's own record of an answer given by phone, under where it stands. */
  answeredElsewhere?: React.ReactNode;
  /** An accepted quote's gig, once read: its status, '' without a gig. */
  onGigStatus?: (status: string) => void;
  /** The gig was moved from here to the quote's place. */
  onGigMoved?: (eventId: string) => void;
  /** Signs the messages to the client: there is a reply, a change is asked (352). */
  bandName?: string | null;
  /** The quote went back to what the client accepted: it is read again. */
  onQuoteChanged?: () => void;
  /** 2.0: the quote's own parts (prices, client), between its history and the link's tools. */
  children?: React.ReactNode;
}

const POLL_MS = 20_000;

/** The page's one main button. */
interface PageAct {
  /** One or two words. */
  words: string;
  /** What they are about, over the button. */
  about?: string;
  /** The whole sentence, for a screen reader. */
  spoken?: string;
  icon: React.ReactNode;
  onClick: () => void;
  loading?: boolean;
}

/** How far the client's page is, and the quote as it was read. A draft, or one settled in the app, follows nothing. */
const LINK_STEP: Record<string, number> = { sent: 1, viewed: 2, discussing: 3, accepted: 4, declined: 4 };
const QUOTE_STEP: Record<string, number> = { SENT: 1, VIEWED: 2, NEGOTIATING: 3 };

const NO_DIFFERENCE: QuoteDifference[] = [];
/** A button among words: as wide as they are, on two lines when they need it. */
const WRAPS = 'self-start mt-1 max-w-full h-auto min-h-11 py-3 whitespace-normal [overflow-wrap:anywhere] leading-tight';
/** What is not the same, a line each. */
const Differences: React.FC<{ lines: string[]; children?: React.ReactNode }> = ({ lines, children }) => (
  <div className="flex flex-col gap-1.5" data-testid="quote-differences">
    {lines.map((line) => (
      <p key={line} className="bw-body-md [overflow-wrap:anywhere]">{line}</p>
    ))}
    {children}
  </div>
);

const OpenGigButton: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const t = useT();
  return (
    <PillButton size="md" variant="outline" fullWidth={false} className={WRAPS} onClick={onClick}>
      {t('Open gig')}
    </PillButton>
  );
};
/** The gig was moved and the quote wasn't (or the other way round): both, and what it stops. */
const GigApart: React.FC<{ quote: Quote; gig: QuoteGigSchedule; day: boolean; onOpenGig?: () => void }> = ({ quote, gig, day, onOpenGig }) => {
  const t = useT();
  const dayWords = (iso?: string | null) => {
    const d = iso ? parseLocalDate(iso.slice(0, 10)) : null;
    return d && !isNaN(d.getTime()) ? dateName(d, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  };
  return (
    <div className="flex flex-col gap-1.5" data-testid="quote-gig-apart">
      <p className="bw-body-md">
        {day
          ? t('The gig is on {gig} now. Your quote says {quote}.', { gig: dayWords(gig.date), quote: dayWords(quote.eventDate) })
          : t('The gig is at {gig} now. Your quote says {quote}.', {
              gig: clockRange(gig.start || quote.eventTimeStart, gig.end),
              quote: clockRange(quote.eventTimeStart || gig.start, quote.eventTimeEnd),
            })}
      </p>
      <p className="bw-body-md">{t('The client can’t accept it until they match.')}</p>
      {onOpenGig && <OpenGigButton onClick={onOpenGig} />}
    </div>
  );
};

/** History rows shown before "Show all". */
const HISTORY_ROWS = 3;

/** 147: the reply typed to the client, kept on the device until it is sent. */
interface ReplyDraft {
  reply: string;
  link: { id?: string; token: string } | null;
  to: string | null;
  /** "Ask the client about the change": the question as BandWith wrote it, with the prices of then. */
  asked?: string;
}

export const QuoteClientLink: React.FC<QuoteClientLinkProps> = ({
  quote,
  onSend,
  refreshKey = 0,
  onStatusSeen,
  onNotTold,
  onCreateGig,
  onOpenGig,
  creatingGig,
  gigRetryAbove,
  onPrepareContract,
  onBalance,
  onDeposit,
  notify,
  signer,
  adminName,
  onReplaced,
  onRenew,
  onCopy,
  bar,
  top,
  startReply,
  answeredElsewhere,
  onGigStatus,
  onGigMoved,
  onQuoteChanged,
  bandName,
  children,
}) => {
  const t = useT();
  const [link, setLink] = useState<QuoteLinkRow | null>(null);
  const [activity, setActivity] = useState<QuoteActivity[]>([]);
  // 146: read for this quote (or not: "couldn't load", never the "send it" card).
  const [readState, setReadState] = useState<{ quoteId: string; failed: boolean } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const loaded = readState?.quoteId === quote.id;
  const readFailed = loaded && readState.failed;
  // 147: the reply is a draft on this device until it is sent (another quote, a reload, the app closed).
  const auth = useOptionalAuth();
  const draftKey = formDraftKey('quote-reply', auth?.user?.id, String(quote.id));
  const [restored] = useState(() => readFormDraft<ReplyDraft>(draftKey)?.value ?? null);
  const [reply, setReply] = useState(restored?.reply ?? '');
  // Round 4: the link (client) a draft reply was started on. It is sent on
  // that link only: if the quote goes to another client meanwhile, the
  // draft is never sent to them.
  const [draftLink, setDraftLink] = useState<{ id?: string; token: string } | null>(restored?.link ?? null);
  // Round 5: who the draft was written to (the loaded conversation's
  // client). The same link written to someone else since (a corrected
  // name or email): a banner, and no send until the admin confirms.
  const [draftTo, setDraftTo] = useState<string | null>(restored?.to ?? null);
  const [askedWords, setAskedWords] = useState(restored?.asked ?? '');
  const draft = useFormDraft<ReplyDraft>(draftKey, { reply, link: draftLink, to: draftTo, ...(askedWords ? { asked: askedWords } : {}) }, !!reply.trim());
  // Review L1: the reply erased by hand leaves no draft behind.
  const lastReply = useRef({ key: draftKey, reply });
  useEffect(() => {
    const before = lastReply.current;
    lastReply.current = { key: draftKey, reply };
    if (before.key === draftKey && before.reply.trim() && !reply.trim()) draft.clear();
  }, [draftKey, reply, draft]);
  // Another quote in the same panel: its own draft (and nothing of this one's link).
  const keyRef = useRef(draftKey);
  useEffect(() => {
    if (keyRef.current === draftKey) return;
    keyRef.current = draftKey;
    const d = readFormDraft<ReplyDraft>(draftKey)?.value ?? null;
    setReply(d?.reply ?? '');
    setDraftLink(d?.link ?? null);
    setDraftTo(d?.to ?? null);
    setAskedWords(d?.asked ?? '');
  }, [draftKey]);
  const [replying, setReplying] = useState(false);
  const [movingGig, setMovingGig] = useState(false);
  const [keeping, setKeeping] = useState(false);
  // 2.0: the box to write in opens from the page's button; a draft waiting there keeps it open.
  const [replyOpen, setReplyOpen] = useState(!!startReply);
  const replyBox = useRef<HTMLTextAreaElement | null>(null);
  const writing = replyOpen || !!reply.trim();
  const focusReply = useRef(!!startReply);
  const [allHistory, setAllHistory] = useState(false);
  const [confirm, setConfirm] = useState<'rotate' | 'revoke' | null>(null);
  /** "New link" asked in the fold below: its question opens there, not in the card higher up. */
  const [askedBelow, setAskedBelow] = useState(false);
  const [copied, setCopied] = useState(false);
  const lastStatus = useRef<string | null>(null);
  // Kept in a ref so a new callback from the parent doesn't reload the state.
  const onStatusSeenRef = useRef(onStatusSeen);
  onStatusSeenRef.current = onStatusSeen;
  const quoteStatusRef = useRef<string>(quote.status);
  quoteStatusRef.current = quote.status;

  const alive = useAlive();
  // The spot a notification asked for here: the client's answer, their message, or that they opened it.
  const ask = useSpotAsk('quote', String(quote.id));
  const [asked, setAsked] = useState<{ quoteId: string; ask: SpotAsk } | null>(ask ? { quoteId: quote.id, ask } : null);
  // Asked while another quote was still in this panel: it is about the one that opens now.
  if (ask && (ask.at !== asked?.ask.at || asked.quoteId !== quote.id)) setAsked({ quoteId: quote.id, ask });
  // Another quote in the same panel: nothing was asked of it.
  const wanted = asked?.quoteId === quote.id ? asked.ask : null;
  const wantedAt = wanted?.at ?? 0;
  const wantedAtRef = useRef(wantedAt);
  wantedAtRef.current = wantedAt;
  // Which ask the link was read for: before that, what is on screen may be older than the notification.
  const [readFor, setReadFor] = useState(0);
  const upToDate = wantedAt > 0 && readFor >= wantedAt;
  // Never "gone": an answer undone or a link replaced still has its state to show (spotAt, below).
  useSpotLoaded('quote', false, String(quote.id));
  const quoteIdRef = useRef(quote.id);
  quoteIdRef.current = quote.id;
  // Another quote: nothing of the previous one's link stays on screen.
  useEffect(() => {
    setLink(null);
    setActivity([]);
    lastStatus.current = null;
  }, [quote.id]);
  const load = useCallback(async () => {
    const id = quote.id;
    // Any read started after the ask will do: the first one can fail while the phone is still getting its signal.
    const forAsk = wantedAtRef.current;
    const { data, error } = await getQuoteLinkState(id);
    if (!alive.current || quoteIdRef.current !== id) return;
    if (error || !data) {
      // 146: a later read that fails keeps what was read; a first one says it couldn't load.
      setReadState((s) => (s && s.quoteId === id && !s.failed ? s : { quoteId: id, failed: true }));
      return;
    }
    setReadState({ quoteId: id, failed: false });
    setLink(data.link);
    setActivity(data.activity);
    const status = data.link?.status ?? null;
    // The first look too: the quote may have been read before the client opened it, wrote or answered (Q7).
    const opening = !lastStatus.current;
    const news = opening ? (LINK_STEP[status ?? ''] ?? 0) > (QUOTE_STEP[quoteStatusRef.current] ?? 9) : status !== lastStatus.current;
    if (status && news) {
      const answer = data.activity.filter((a) => a.kind === status).slice(-1)[0];
      onStatusSeenRef.current?.(status, { opening, byClient: !!answer && !answer.actor_id });
    }
    lastStatus.current = status;
    setReadFor((n) => Math.max(n, forAsk));
  }, [quote.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey, wantedAt]);

  // 148, 142: after the yes, the gig as it is (confirmed or not, the deposit recorded on it).
  const wantsSteps = quote.status === 'ACCEPTED' && !!(onCreateGig || onDeposit || onBalance);
  // Review H1: a tentative gig is normal after the yes; red only once a confirm failed here.
  const confirmFailure = useQuoteConfirmFailure(quote.id);
  const confirmFailed = confirmFailure !== null;
  const gigLoad = useLoad(
    async () => {
      const res = await getBalanceGig(String(quote.id), quote.convertedToEventId || null);
      if (res.error) throw res.error;
      return res.data ?? null;
    },
    [quote.id, quote.convertedToEventId],
    { enabled: wantsSteps },
  );
  const reloadGig = gigLoad.reload;
  // The gig's own contract: said as it stands, and opened. No second one from here.
  const contractGig = gigLoad.data?.id ?? quote.convertedToEventId ?? null;
  const contractLoad = useLoad(
    async () => {
      const res = await eventContractState(String(contractGig));
      if (res.error) throw res.error;
      return res.data?.state ?? null;
    },
    [contractGig, refreshKey],
    { enabled: quote.status === 'ACCEPTED' && !!onPrepareContract && !!contractGig },
  );
  // L-2: a read that shows the gig confirmed or played ends an old failure.
  const gigReadStatus = gigLoad.data ? gigLoad.data.status : undefined;
  const onGigStatusRef = useRef(onGigStatus);
  onGigStatusRef.current = onGigStatus;
  useEffect(() => {
    if (gigLoad.data !== undefined) onGigStatusRef.current?.(String(gigReadStatus || '').toLowerCase());
  }, [gigLoad.data, gigReadStatus]);
  useEffect(() => {
    if (gigReadStatus) noteQuoteGigStatus(quote.id, gigReadStatus);
  }, [gigReadStatus, confirmFailure, quote.id]);
  const wantsStepsRef = useRef(wantsSteps);
  wantsStepsRef.current = wantsSteps;
  useEffect(() => {
    if (refreshKey && wantsStepsRef.current) reloadGig();
  }, [refreshKey, reloadGig]);

  // The gig moved on its own page: until the quote says the same, the client can't accept it and nothing can go out.
  const notAnswered = !['ACCEPTED', 'DECLINED', 'ARCHIVED'].includes(quote.status);
  const daysLoad = useLoad(() => getQuoteGigSchedule(quote, quote.bandId), [quote.id, quote.convertedToEventId, quote.eventDate, quote.eventTimeStart, quote.eventTimeEnd], { enabled: notAnswered });
  const gigDays = daysLoad.data ?? null;
  const toGigDay = notAnswered ? gigSchedulePatch(quote, gigDays) : null;
  const reloadDays = daysLoad.reload;
  const reloadDaysRef = useRef<() => void>(() => undefined);
  reloadDaysRef.current = () => {
    if (notAnswered) reloadDays();
  };
  const [matching, setMatching] = useState(false);
  const matchGig = async () => {
    if (!toGigDay || matching) return;
    setMatching(true);
    const { error } = await updateQuote(String(quote.id), quoteUpdateRecord(toGigDay, '', quote));
    if (!alive.current) return;
    setMatching(false);
    if (error) notify?.(t('The quote was not changed. Try again.'), 'error');
    else {
      notify?.(t('The quote has the gig’s date and time now. Send the update to the client.'));
      onQuoteChanged?.();
    }
  };

  const retryRead = async () => {
    setRetrying(true);
    // What the notification was about is lit once the read goes through.
    if (wanted && !upToDate) askSpot(wanted, { scope: String(quote.id) });
    await load();
    if (alive.current) setRetrying(false);
  };

  useEffect(() => {
    const tick = () => {
      if (document.hidden) return;
      void load();
      if (wantsStepsRef.current) reloadGig();
      reloadDaysRef.current();
    };
    const timer = window.setInterval(tick, POLL_MS);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, [load, reloadGig]);

  // One clock per language (U1.8): "26 Nov, 9:41 AM" in English, "26 nov, 09:41" elsewhere.
  const when = (iso: string) => {
    const d = new Date(iso);
    return `${dateName(d, { day: 'numeric', month: 'short' })}, ${clockTime(d)}`;
  };

  const messages = useMemo(() => activity.filter((a) => a.kind === 'client_message' || a.kind === 'band_reply'), [activity]);
  const changedAt = useMemo(() => recipientChangedAt(activity), [activity]);
  // 183: written on another link (the quote's previous client).
  const fromPrevious = (m: QuoteActivity) => (m.link_id && link?.id ? m.link_id !== link.id : !!changedAt && m.created_at < changedAt);
  const hadPrevious = !!changedAt || messages.some(fromPrevious);
  const timeline = useMemo(() => activity.filter((a) => a.kind !== 'client_message' && a.kind !== 'band_reply').slice().reverse(), [activity]);

  // An edit the client hasn't been told about: the last "updated" after the last send.
  const announced = useMemo(() => {
    let lastSend = -1;
    let lastUpdate = -1;
    activity.forEach((a, i) => {
      if (a.kind === 'sent' || a.kind === 'resent' || a.kind === 'reminded') lastSend = i;
      if (a.kind === 'updated') lastUpdate = i;
    });
    return lastUpdate <= lastSend;
  }, [activity]);
  // 2.0: and what is saved against the version they have, or (once they said yes on their page)
  // the one they accepted. An app closed before the publish leaves nothing in the history.
  const [behind, setBehind] = useState<{ quoteId: string; untold: QuoteDifference[]; accepted: QuoteDifference[] } | null>(null);
  const saidYes = link?.status === 'accepted' && !activity.filter((a) => a.kind === 'accepted').slice(-1)[0]?.actor_id;
  useEffect(() => {
    let current = true;
    void Promise.all([
      untoldDifferences(quote, link),
      acceptedDifferences(quote, saidYes ? { snapshot: link?.accepted_snapshot, lang: link?.lang } : null),
    ])
      .then(([untold, accepted]) => current && setBehind({ quoteId: quote.id, untold, accepted }))
      .catch(() => current && setBehind(null));
    return () => {
      current = false;
    };
  }, [quote, link, saidYes]);
  const untold = behind?.quoteId === quote.id ? behind.untold : NO_DIFFERENCE;
  const acceptedOther = behind?.quoteId === quote.id ? behind.accepted : NO_DIFFERENCE;
  const unannounced = !announced || untold.length > 0;
  // I2: read below, once where the quote stands is known.
  const notTold = useRef(false);
  useEffect(() => onNotTold?.(notTold.current));
  // The question kept as a draft has the prices of when it was written: untouched, it is written again;
  // with the person's own words in it, it stays and it is said.
  const linkLang = useLocaleReady((link?.lang ?? 'en') as Locale);
  const askWords = askedWords && linkLang && behind?.quoteId === quote.id && link?.status === 'accepted' ? (acceptedOther.length ? askAboutChange(acceptedOther, link.lang) : '') : null;
  const askBehind = askWords !== null && askWords !== askedWords;
  useEffect(() => {
    if (!askBehind || reply.trim() !== askedWords.trim()) return;
    setReply(askWords!);
    setAskedWords(askWords!);
  }, [askBehind, askWords, askedWords, reply]);
  // "Ask the client about the change", from the contract or the PDF: ready once what they accepted is read.
  const askNow = useRef<(() => void) | null>(null);
  const [, wokenByAsk] = useState(0);
  useEffect(() => onAsk(() => wokenByAsk((n) => n + 1)), []);
  useEffect(() => {
    if (askNow.current && takeAsk(quote.id)) askNow.current();
  });

  // 306: the day the deposit was marked received (still received).
  const depositAt = useMemo(() => {
    let at: string | null = null;
    for (const a of activity) {
      if (a.kind === 'deposit_received') at = a.created_at;
      if (a.kind === 'deposit_reopened') at = null;
    }
    return at;
  }, [activity]);
  const dayOf = (iso: string) => dateName(new Date(iso), { month: 'short', day: 'numeric' });

  // 156: past its date the quote is Expired here too, as in the list and on the client's page.
  const expired = isQuoteExpired(quote.status, quote.validUntil);
  const validDay = quote.validUntil ? parseLocalDate(String(quote.validUntil).slice(0, 10)) : null;

  // 148: after the yes, one step at a time, each with its state; the next one is the button.
  // linkKnown (review M2): the link was read, so what the balance is is known.
  // heading (review L6): off where the section's own title already says "Next steps".
  // 2.0: the button is not drawn here but handed back: it is the page's one main button.
  const nextSteps = ({ linkKnown = true, settle = null }: { linkKnown?: boolean; settle?: PageAct | null } = {}): { body: React.ReactNode; act: PageAct | null } => {
    const line = 'border-border';
    const muted = 'text-muted-foreground';
    const contract = onPrepareContract ? (
      <PillButton variant="outline" size="md" icon={<FileSignature className="w-4 h-4" />} onClick={() => onPrepareContract(contractGig)}>
        {!contractGig || contractLoad.data === null ? t('Prepare contract') : contractLoad.data ? contractStateText(contractLoad.data, t) : t('Contract')}
      </PillButton>
    ) : null;
    if (!wantsSteps) return { body: contract, act: null };
    // 182: a gig that couldn't be read offers nothing to mark.
    if (gigLoad.status === 'error' && gigLoad.data === undefined) {
      return {
        act: null,
        body: (
          <div className="flex flex-col gap-2">
            <LoadFailed compact message={t('Couldn’t check the gig and the deposit')} onRetry={gigLoad.retry} />
            {contract}
          </div>
        ),
      };
    }
    if (gigLoad.data === undefined) {
      return {
        act: null,
        body: (
          <SkeletonRows look="plain" count={1} />
        ),
      };
    }
    const gig = gigLoad.data;
    const gigStatus = String(gig?.status || '').toLowerCase();
    const gigState =
      !gig ? 'none' : gigStatus === 'cancelled' ? 'cancelled' : gigStatus === 'confirmed' || gigStatus === 'completed' ? 'confirmed' : 'pending';
    const gigFailed = gigState === 'pending' && confirmFailed;
    const depositAsked = quote.depositRequired !== false && quoteDepositPercent(quote) > 0;
    const depositDone = !!gig?.deposit_paid;
    const balancePaid = !!link?.balance_paid_at || gig?.payment_status === 'paid';
    const paid = gig ? clientPaidOf({ ...paidGigOf(gig as unknown as Record<string, unknown>, link?.deposit_received_amount), cancelled: gigState === 'cancelled' }) : null;
    const gigMoney = (n: number) => formatQuoteMoney(n, currencySymbol(gig?.currency || quote.currency), intlLocale());
    const balanceAsked = !!link?.balance_sent_at;
    // They said yes to another price after it was asked: what is left is the band's to ask, before the gig too.
    const balanceAgain = balanceToAskAgain(link) && link?.change?.status !== 'asked';
    // Before the gig a booked quote leads to its gig; the balance is asked for once it was played (or from its row).
    const gigDay = String(gig?.event_date || quote.eventDate || '').slice(0, 10);
    const gigPlayed = !onOpenGig || !gig || (!!gigDay && gigDay <= todayLocal());
    const depositDue = !!onDeposit && depositAsked && !depositDone && gigState !== 'cancelled' && !balanceAgain;
    // As the sheet it opens: the gig's own amount, else the quote's.
    const depositSum = Number(gig?.deposit_amount) > 0 ? Number(gig?.deposit_amount) : quoteDepositMoney(quote);
    const depositMoney = depositSum > 0 ? formatQuoteMoney(depositSum, currencySymbol((quote.currency || gig?.currency || 'EUR').toUpperCase()), intlLocale()) : '';
    // The gig first, as in the list (quoteTurn): without it the musicians know nothing.
    const gigFirst = !!onCreateGig && (gigState === 'none' || (gigState === 'pending' && !gigFailed));
    const rows: { key: string; label: string; value: string; done: boolean; warn?: boolean; action?: { label: string; onClick: () => void; loading?: boolean } }[] = [];
    // A deposit recorded on the gig always has its row, asked for or not (review L3).
    if (onDeposit && (depositAsked || depositDone)) {
      rows.push({
        key: 'deposit',
        label: t('Deposit'),
        value: depositDone ? (depositAt ? t('Received · {date}', { date: dayOf(depositAt) }) : t('Received')) : t('Not received yet'),
        done: depositDone,
        action: depositDone ? { label: t('Change'), onClick: onDeposit } : depositDue && gigFirst ? { label: t('Mark deposit received'), onClick: onDeposit } : undefined,
      });
    }
    if (onCreateGig || gig) {
      rows.push({
        key: 'gig',
        label: t('Gig'),
        value:
          gigState === 'confirmed'
            ? t('Confirmed', { context: 'gig' })
            : gigState === 'pending'
              ? t('Not confirmed yet')
              : gigState === 'cancelled'
                ? t('Canceled')
                : t('Not created yet'),
        done: gigState === 'confirmed',
        warn: gigFailed,
        // 142: confirming it failed here: Try again confirms it and opens it.
        action:
          onOpenGig && ((confirmFailure === 'open' && gigState !== 'confirmed') || gigState === 'cancelled')
            ? { label: t('Open gig'), onClick: onOpenGig }
            : onCreateGig && gigFailed && confirmFailure !== 'open'
            ? gigRetryAbove ? undefined : { label: t('Try again'), onClick: onCreateGig, loading: creatingGig }
            : onCreateGig && gigState === 'confirmed'
              ? { label: t('Open', { context: 'verb' }), onClick: onCreateGig, loading: creatingGig }
              : undefined,
      });
    }
    if (onBalance && linkKnown) {
      rows.push({
        key: 'balance',
        label: t('Balance'),
        value: paid ? paidWords(paid, gigMoney, t) : balancePaid ? t('Paid') : balanceAsked ? t('Asked') : balanceAgain ? t('To ask again') : t('Not asked yet'),
        done: balancePaid && (!paid || isSettled(paid)),
        // L-5: a cancelled or missing gig has no balance to open; one paid before it was cancelled does (Undo, for money given back).
        action: (gigState === 'cancelled' && !balancePaid) || gigState === 'none' ? undefined : { label: t('Open', { context: 'verb' }), onClick: onBalance },
      });
    }
    const primary =
      gigFirst && onCreateGig
        ? { words: gigState === 'none' ? t('Create gig') : t('Confirm gig'), spoken: gigState === 'none' ? t('Create gig from quote') : t('Confirm & open gig'), icon: <CalendarPlus className="w-4 h-4" />, onClick: onCreateGig, loading: !!creatingGig }
        : depositDue && onDeposit
          ? {
              words: t('Mark received'),
              about: depositMoney ? t('Deposit {amount}', { amount: depositMoney }) : t('Deposit'),
              spoken: t('Mark deposit received'),
              icon: <Receipt className="w-4 h-4" />,
              onClick: onDeposit,
              loading: false,
            }
          : // More came in than the price is now: said before any balance is asked.
            onBalance && linkKnown && paid?.gap?.unsettled
            ? { words: t('Open balance'), icon: <Wallet className="w-4 h-4" />, onClick: onBalance, loading: false }
            : onBalance && linkKnown && !balancePaid && !balanceAsked && gigState !== 'cancelled' && (gigPlayed || balanceAgain)
            ? { words: t('Request balance'), icon: <Wallet className="w-4 h-4" />, onClick: onBalance, loading: false }
            : onBalance && linkKnown && paid?.gap?.owed && gigPlayed
            ? { words: t('Open balance'), icon: <Wallet className="w-4 h-4" />, onClick: onBalance, loading: false }
            : // Nothing left to do on the quote: an earlier version they accepted is settled first, else it leads to its gig.
              settle
              ? settle
              : onOpenGig && gig
                ? { words: t('Open gig'), icon: <ArrowUpRight className="w-4 h-4" />, onClick: onOpenGig, loading: false }
                : null;
    // What the main button does has no second button on its row.
    const same = primary?.onClick === onBalance ? 'balance' : primary && (primary.onClick === onOpenGig || primary.onClick === onCreateGig) ? 'gig' : null;
    for (const r of rows) if (r.key === same) r.action = undefined;
    const body = (
      <div className="flex flex-col gap-3" data-testid="quote-next-steps">
        <ul className="flex flex-col">
          {rows.map((r, i) => (
            <li key={r.key} className={cn('flex items-center gap-3 py-2 min-h-11 flex-wrap', i > 0 && `border-t ${line}`)}>
              <span className={cn('bw-body-sm flex-1 min-w-[96px]', muted)}>{r.label}</span>
              {/* The state and its button go to a second row together: a button alone there belongs to nothing. */}
              <span className="ml-auto max-w-full flex items-center gap-3">
                <span data-warn={r.warn || undefined} className="bw-label-md min-w-0 inline-flex items-center gap-1.5 [overflow-wrap:anywhere]">
                  {r.warn && <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />}
                  {r.done && <Check className="w-4 h-4 shrink-0" />}
                  {r.value}
                </span>
                {r.action && (
                  <PillButton size="sm" variant="outline" fullWidth={false} className="shrink-0" loading={r.action.loading} onClick={r.action.onClick}>
                    {r.action.label}
                  </PillButton>
                )}
              </span>
            </li>
          ))}
        </ul>
        {contract}
      </div>
    );
    return { body, act: primary };
  };

  const channelName = (c: string | null) =>
    c === 'whatsapp' ? 'WhatsApp' : c === 'sms' ? t('Text message') : c === 'email' ? t('Email', { context: 'channel' }) : c === 'copy' ? t('copied link') : null;

  const activityText = (a: QuoteActivity): string => {
    const via = channelName(a.channel);
    switch (a.kind) {
      case 'sent':
        return via ? t('Sent via {channel}', { channel: via }) : t('Sent');
      case 'resent':
        return via ? t('Sent again via {channel}', { channel: via }) : t('Sent again');
      case 'reminded':
        return via ? t('Reminder sent via {channel}', { channel: via }) : t('Reminder sent');
      case 'viewed':
        return t('Opened by the client');
      case 'updated':
        return t('Quote updated · version {n}', { n: a.version ?? '' });
      case 'accepted':
        return a.actor_id && adminName?.(a.actor_id) ? t('Marked as accepted by {name}', { name: adminName(a.actor_id)! }) : t('Accepted by {name}', { name: a.body || t('the client') });
      case 'change_declined':
        return a.body ? t('The client said no to the change: “{reason}”', { reason: a.body }) : t('The client said no to the change');
      case 'change_withdrawn':
        return t('Change taken back');
      case 'declined':
        return a.body ? t('Declined: “{reason}”', { reason: a.body }) : t('Declined');
      case 'link_rotated':
        // 183: the client changed, the old client's link stopped working.
        return a.body === 'recipient_changed' ? t('New link for the new client') : t('New link created');
      case 'link_revoked':
        return t('Link turned off');
      case 'balance_requested':
        return via ? t('Balance requested via {channel}', { channel: via }) : t('Balance requested');
      case 'balance_updated':
        return t('Balance updated');
      case 'balance_reminded':
        return via ? t('Balance reminder via {channel}', { channel: via }) : t('Balance reminder sent');
      case 'balance_paid':
        return t('Balance received');
      case 'balance_reopened':
        return t('Balance open again');
      case 'deposit_received':
        return a.body === 'transfer'
          ? t('Deposit received · bank transfer')
          : a.body === 'cash'
            ? t('Deposit received · cash')
            : t('Deposit received');
      case 'deposit_reopened':
        return t('Deposit marked as not received');
      default:
        return '';
    }
  };

  // Round 5: the client of the loaded conversation (the link's recipient
  // as published), else the quote's contact (before 183's first publish).
  const recipientName = (link?.recipient_name ?? '').trim() || quote.clientName || t('Client');
  const recipientEmail = link && link.recipient_email !== undefined ? link.recipient_email || '' : quote.clientEmail || '';
  const recipientKey = `${recipientName.toLowerCase()}|${recipientEmail.toLowerCase()}`;
  const editReply = (value: string) => {
    setReply(value);
    if (!value.trim()) {
      setAskedWords('');
      setDraftLink(null);
      setDraftTo(null);
    } else {
      if (!draftLink && link) setDraftLink({ id: link.id, token: link.token });
      if (draftTo === null) setDraftTo(recipientKey);
    }
  };
  // Round 4: the quote went to another client since this draft was started.
  const draftOrphaned =
    !!reply.trim() && !!draftLink && (!link || (draftLink.id && link.id ? draftLink.id !== link.id : draftLink.token !== link.token));
  // Round 5: same link, another recipient than when the draft started.
  const draftReaddressed = !!reply.trim() && !draftOrphaned && draftTo !== null && draftTo !== recipientKey;
  const discardDraft = () => {
    setReply('');
    setAskedWords('');
    setDraftLink(null);
    setDraftTo(null);
    draft.clear();
  };
  const copyDraft = () => {
    try {
      navigator.clipboard.writeText(reply).then(
        () => notify?.(t('Copied')),
        () => notify?.(t('Could not copy the text.'), 'error'),
      );
    } catch {
      notify?.(t('Could not copy the text.'), 'error');
    }
  };

  // Shown wherever the panel is (the new client's link starts as a draft):
  // the text is the admin's, never sent to the new client.
  const orphanNotice = draftOrphaned ? (
    <div role="alert" className="flex flex-col gap-2 rounded-[20px] border border-border p-4">
      <p className="bw-body-sm">{t('The recipient changed: this draft was for the previous client.')}</p>
      <div className="grid grid-cols-2 gap-2">
        <PillButton size="md" variant="outline" icon={<Copy className="w-4 h-4" />} onClick={copyDraft}>
          {t('Copy')}
        </PillButton>
        <PillButton size="md" variant="outline" onClick={discardDraft}>
          {t('Discard')}
        </PillButton>
      </div>
    </div>
  ) : null;

  const readdressNotice = draftReaddressed ? (
    <div role="alert" data-testid="quote-reply-readdressed" className="flex flex-col gap-2 rounded-[20px] border border-border p-4">
      <p className="bw-body-sm">{t('This conversation is now with {name}. Check your reply before you send it.', { name: [recipientName, recipientEmail].filter(Boolean).join(' · ') })}</p>
      <PillButton size="md" variant="outline" className="!whitespace-normal !leading-[1.1]" onClick={() => setDraftTo(recipientKey)}>
        {t('Write to {name}', { name: recipientName })}
      </PillButton>
    </div>
  ) : null;

  const [tellClient, setTellClient] = useState<string | null>(null);
  const sendReply = async () => {
    const body = reply.trim();
    if (!body || replying || draftOrphaned || draftReaddressed) return;
    // Round 6: the same link renewed since the draft started ("New link",
    // same client): the draft follows it to the new token. Another link (a
    // new client) never gets it: draftOrphaned above.
    const on = draftLink && link && draftLink.id && draftLink.id === link.id
      ? { id: link.id, token: link.token }
      : draftLink ?? (link ? { id: link.id, token: link.token } : null);
    setReplying(true);
    // 183: on the link the draft was written on; if the quote went to
    // another client since, nothing is written (it never reaches them).
    const { error } = await replyToQuoteClient(quote.id, body, on?.token);
    if (error) {
      setReplying(false);
      if (isLinkChangedError(error)) {
        // The draft stays; the panel reloads the link: renewed, it follows
        // it; another client's, the draft shows Copy / Discard.
        notify?.(t('The client link changed meanwhile. Your reply was not sent: check it and send it again.'), 'error');
        void load();
      } else notify?.(t('Your reply was not sent. Try again.'), 'error');
      return;
    }
    setReply('');
    setAskedWords('');
    setDraftLink(null);
    setDraftTo(null);
    draft.clear();
    setReplyOpen(false);
    let emailed = false;
    // Round 4: the email of that same link (the server sends nothing if it was replaced).
    if (recipientEmail) emailed = (await sendQuoteEmail(quote.id, 'reply', on?.id)).ok;
    setReplying(false);
    if (emailed || !on?.token) notify?.(emailed ? t('Reply sent. The client also got it by email.') : t('Reply sent. It shows on the client’s page.'));
    else {
      // Nothing told them (B10): the message with their link, in their language.
      const lang = link?.lang ?? 'en';
      await loadLocale(lang).catch(() => undefined);
      if (alive.current) setTellClient(replyNoticeMessage(quote, { bandName, url: quoteLinkUrl(on.token), lang, to: link?.recipient_name || quote.clientName }));
    }
    void load();
  };

  const copyLink = () => {
    if (!link) return;
    try {
      navigator.clipboard.writeText(quoteLinkUrl(link.token)).then(
        () => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        },
        () => notify?.(t('Could not copy the link.'), 'error'),
      );
    } catch {
      notify?.(t('Could not copy the link.'), 'error');
    }
  };

  const runConfirm = async () => {
    const what = confirm;
    setConfirm(null);
    if (what === 'rotate') {
      const { error } = await rotateQuoteLink(quote.id);
      notify?.(error ? t('Could not create a new link. Try again.') : t('New link ready. The old one no longer works.'), error ? 'error' : 'ok');
    } else if (what === 'revoke') {
      const { error } = await revokeQuoteLink(quote.id);
      notify?.(error ? t('Could not turn off the link. Try again.') : t('Link turned off. The client can no longer open it.'), error ? 'error' : 'ok');
    }
    void load();
  };

  // Where that spot is: the accepted card or the reason, the client's latest message, else the row that says how far the quote is.
  const lastFromClient = messages.filter((m) => m.kind === 'client_message').slice(-1)[0];
  /** With a question on top the card is about that: that they opened it is its row in "What happened". */
  let openedRow: string | null = null;
  const spotAt = (here: 'accepted' | 'declined' | 'message' | 'opened' | 'steps', shown: { accepted: boolean; declined: boolean }) => {
    if (!wanted?.id || !upToDate) return {};
    const place =
      wanted.id === 'message' && lastFromClient
        ? 'message'
        : wanted.id === 'answer' && shown.accepted
          ? 'accepted'
          : wanted.id === 'answer' && shown.declined
            ? 'declined'
            : wanted.id === 'viewed' && openedRow
              ? 'opened'
              : 'steps';
    return place === here ? spot('quote', wanted.id) : {};
  };

  // ── 2.0: where it stands, then its one next step ──────────────────────────
  const clientName = (quote.clientCompany || quote.clientName || '').trim();
  // Each text is written out where it is used, so the check of the translations sees it.
  const toClient = (named: (name: string) => string, plain: string) => (clientName ? <NamedLabel named={named(clientName)} plain={plain} /> : plain);

  /** The page's main button: in the bar at the bottom of the quote, or here when it has none (a test, an embed). */
  const mainButton = (act: PageAct | null) => {
    if (!act) return null;
    const button = <BottomAction {...act} data-testid="quote-main-action" />;
    return bar ? createPortal(button, bar) : button;
  };
  /** Read from a distance, in the quote's own colour (duo-panes.css). */
  const upThere = (body: React.ReactNode, mark: object = {}) =>
    top &&
    createPortal(
      <div className="rounded-[24px]" data-spot-around="" {...mark}>
        <div className="rounded-[24px] p-4 flex flex-col gap-2">{body}</div>
      </div>,
      top,
    );
  const openReply = () => {
    focusReply.current = true;
    setReplyOpen(true);
  };

  if (!loaded) {
    return (
      <>
        <SkeletonRows count={2} />
        {children}
      </>
    );
  }

  // 146: the link couldn't be read: say so, never "send the quote" for one already out.
  if (readFailed) {
    const steps = quote.status === 'ACCEPTED' && (wantsSteps || onPrepareContract) ? nextSteps({ linkKnown: false }) : null;
    return (
      <>
        <section className="@container flex flex-col gap-3" aria-label={t('Client confirmation')}>
          <LoadFailed message={t('Couldn’t load the link')} onRetry={() => void retryRead()} retrying={retrying} />
          {steps && <Card className="gap-2">{steps.body}</Card>}
          {mainButton(steps?.act ?? null)}
        </section>
        {answeredElsewhere}
        {children}
      </>
    );
  }

  const gig = gigLoad.data ?? null;
  const read = signalsOf(link, activity, gig, gig);
  const known = { ...read, ...(untold.length ? { changed: true } : {}), ...(toGigDay ? { gigApart: true } : {}) };
  // An answer recorded in the app (by phone, in person) counts as the
  // client's answer here too, even before the link itself shows it.
  const linkFinal = link?.status === 'accepted' || link?.status === 'declined';
  const status = linkFinal ? link!.status : quote.status === 'ACCEPTED' ? 'accepted' : quote.status === 'DECLINED' ? 'declined' : link?.status ?? 'draft';
  const answeredInApp = !linkFinal && status !== link?.status;
  // F9: a yes recorded in the app is said with who recorded it, never as the client's own.
  const lastYes = status === 'accepted' ? activity.filter((a) => a.kind === 'accepted').slice(-1)[0] : undefined;
  const markedBy = lastYes?.actor_id ? adminName?.(lastYes.actor_id) ?? null : null;
  const final = status === 'accepted' || status === 'declined';
  const turn = quoteTurn(
    { ...quote, status: status === 'accepted' ? 'ACCEPTED' : status === 'declined' ? 'DECLINED' : status === 'discussing' ? 'NEGOTIATING' : status === 'viewed' ? 'VIEWED' : quote.status },
    quote.status === 'ACCEPTED' && gigLoad.data === undefined ? { ...known, gig: 'unknown' } : known,
  );
  const tone = turn.group === 'turn' ? 'bg-accent' : turn.group === 'booked' ? 'bg-foreground' : turn.group === 'waiting' ? 'bg-accent-quote' : 'bg-muted-foreground/60';
  // I2: the link another person was given, still the one that opens this quote.
  const earlier = !final && link && !link.revoked_at ? earlierClient(quote.id, link.token, quote.clientName || '') : null;
  notTold.current = !final && (!!known.changed || !!known.newClient || !!earlier);
  const stateLabel = (
    <h2 className="flex items-baseline gap-2 bw-label-sm text-muted-foreground" data-testid="quote-state">
      <span aria-hidden className={cn('w-2 h-2 rounded-full shrink-0', top && tone === 'bg-accent-quote' ? 'bg-current' : tone)} />
      {quoteStateText(turn.state, t)}
    </h2>
  );

  const replaceFirst = status === 'accepted' && onReplaced ? <ReplaceFirst quote={quote} notify={notify} onReplaced={onReplaced} /> : null;

  if (!link || link.status === 'draft') {
    // Answered outside the link (by phone, in person) or closed: nothing to
    // send; an accepted quote still gets its next steps.
    if (['ACCEPTED', 'DECLINED', 'EXPIRED', 'ARCHIVED'].includes(quote.status)) {
      const steps = quote.status === 'ACCEPTED' && (onCreateGig || onPrepareContract || onBalance || onDeposit) ? nextSteps() : null;
      const again = quote.status === 'DECLINED' && onCopy ? { words: t('Make a copy'), icon: <Copy className="w-4 h-4" />, onClick: onCopy } : null;
      return (
        <>
          <section className="@container flex flex-col gap-3" aria-label={t('Next steps')}>
            {upThere(stateLabel, steps ? {} : spotAt('steps', { accepted: false, declined: false }))}
            {(!top || steps) && (
              <Card className="gap-3" {...spotAt('steps', { accepted: false, declined: false })}>
                {!top && stateLabel}
                {markedBy && <p className="bw-body-md">{t('Marked as accepted by {name}', { name: markedBy })}</p>}
                {steps?.body}
              </Card>
            )}
            {mainButton(steps?.act ?? again)}
          </section>
          {replaceFirst}
          {children}
        </>
      );
    }
    const notSent = (
      <>
        {stateLabel}
        <p className="bw-body-md">
          {t('The client gets a personal link: they accept it, decline it or ask you a question without an account, and you see it here.')}
        </p>
      </>
    );
    return (
      <>
        <section className="flex flex-col gap-3" aria-label={t('Client confirmation')}>
          {orphanNotice}
          {top ? upThere(notSent) : <Card className="gap-2">{notSent}</Card>}
          {mainButton(
            turn.step === 'renew' && onRenew
              ? { words: t('Renew'), about: t('Send with a new date'), spoken: t('Send with a new date'), icon: <Send className="w-4 h-4" />, onClick: onRenew }
              : { words: t('Send'), about: clientName ? t('To {name}', { name: clientName }) : t('To the client'), spoken: clientName ? t('Send to {name}', { name: clientName }) : t('Send to client'), icon: <Send className="w-4 h-4" />, onClick: () => onSend('sent') },
          )}
        </section>
        {answeredElsewhere}
        {children}
      </>
    );
  }

  // 245: the option the client chose on the page (the server keeps its id on the quote).
  const chosen = quote.acceptedOptionId ? quote.quoteOptions?.find((o) => o.id === quote.acceptedOptionId) : undefined;
  const chosenOption = chosen ? chosen.name || chosen.label || chosen.lineupLabel || null : null;
  const revoked = !!link.revoked_at;
  const declineReason = status === 'declined' ? link.decline_reason : null;
  const answer = { accepted: status === 'accepted', declined: !!declineReason };
  const asking = turn.state === 'question' && !!lastFromClient;
  if (asking) openedRow = (allHistory ? timeline : timeline.slice(0, HISTORY_ROWS)).find((a) => a.kind === 'viewed')?.id ?? null;
  const lastSent = activity.filter((a) => a.kind === 'sent' || a.kind === 'resent').slice(-1)[0]?.created_at ?? link.sent_at;
  const lastReplyAt = messages.filter((m) => m.kind === 'band_reply').slice(-1)[0]?.created_at ?? null;
  // An earlier version accepted (2.0): what they accepted holds. One tap puts the quote back to it; or
  // the client is asked about the change in the conversation, since their yes can't be taken back here.
  const acceptedVersion = { snapshot: link.accepted_snapshot, lang: link.lang };
  const keepable = acceptedOther.length > 0 && canKeep(quote, acceptedVersion, acceptedOther);
  const keepAct: PageAct = { words: t('Keep it'), about: acceptedWords(acceptedOther, t), spoken: t('Keep what the client accepted'), icon: <Check className="w-4 h-4" />, onClick: () => void keepTheirs(), loading: keeping || movingGig };
  const steps = status === 'accepted' ? nextSteps({ settle: keepable ? keepAct : null }) : null;
  const keepInBar = steps?.act === keepAct;

  const act: PageAct | null = revoked && !final
    ? { words: t('New link'), spoken: t('Create a new link'), icon: <RefreshCw className="w-4 h-4" />, onClick: () => { setAskedBelow(false); setConfirm('rotate'); } }
    : steps
      ? steps.act
      : status === 'declined'
        ? onCopy ? { words: t('Make a copy'), icon: <Copy className="w-4 h-4" />, onClick: onCopy } : null
        : asking
          ? { words: t('Reply'), spoken: clientName ? t('Reply to {name}', { name: clientName }) : t('Reply to the client'), icon: <MessageSquare className="w-4 h-4" />, onClick: openReply }
          : expired
            ? onRenew ? { words: t('Renew'), about: t('Send with a new date'), spoken: t('Send with a new date'), icon: <Send className="w-4 h-4" />, onClick: onRenew } : null
            : turn.state === 'gig_apart'
              ? { words: t('Use'), about: toGigDay?.eventDate ? t('The gig’s date') : t('The gig’s time'), spoken: toGigDay?.eventDate ? t('Use the gig’s date') : t('Use the gig’s time'), icon: <Check className="w-4 h-4" />, onClick: () => void matchGig(), loading: matching }
            : unannounced
              ? { words: t('Send'), about: clientName ? t('The update, to {name}', { name: clientName }) : t('The update'), spoken: t('Send the update'), icon: <Send className="w-4 h-4" />, onClick: () => onSend('updated') }
              : turn.step === 'remind'
                ? { words: t('Remind'), about: clientName || t('The client'), spoken: clientName ? t('Remind {name}', { name: clientName }) : t('Remind client'), icon: <Bell className="w-4 h-4" />, onClick: () => onSend('reminder') }
                : // Told a moment ago: the client gets a few days (quoteTurn). A reminder stays among the link's tools.
                  null;

  const said = (m: QuoteActivity) => (
    <li
      key={m.id}
      {...(m === lastFromClient ? spotAt('message', answer) : {})}
      className={cn(
        'max-w-[92%] rounded-[18px] px-4 py-3 bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]',
        m.kind === 'band_reply' ? 'self-end bg-surface-inverse text-surface-inverse-foreground rounded-br-[6px]' : 'self-start bg-foreground/[0.06] rounded-bl-[6px]',
      )}
    >
      {m.body}
      <span className="block mt-1 bw-label-xs opacity-60">
        {(m.kind === 'band_reply' ? t('You') : fromPrevious(m) ? t('Previous client') : recipientName) + ' · '}
        <span className="whitespace-nowrap">{when(m.created_at)}</span>
      </span>
    </li>
  );

  const replyForm = !revoked && writing && (
    <div className="flex flex-col gap-2">
      <label htmlFor={`quote-reply-${quote.id}`} className="bw-label-sm text-muted-foreground">
        {t('Reply to the client')}
      </label>
      <textarea
        id={`quote-reply-${quote.id}`}
        ref={(el) => {
          replyBox.current = el;
          if (el && focusReply.current) {
            focusReply.current = false;
            el.focus({ preventScroll: true });
            el.scrollIntoView?.({ block: 'center' });
          }
        }}
        value={reply}
        onChange={(e) => {
          // Erased by hand: the box stays open.
          setReplyOpen(true);
          editReply(e.target.value);
        }}
        maxLength={2000}
        rows={3}
        placeholder={t('e.g. Sure, I added the DJ set: the quote is updated.')}
        className="w-full rounded-[20px] bg-field border border-border p-4 bw-body-md text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-foreground resize-none"
      />
      {reply.trim() && draftKey && !draftOrphaned && (
        <p className="bw-label-xs text-muted-foreground">{t('Draft · kept on this device until you send it.')}</p>
      )}
      {orphanNotice}
      {readdressNotice}
      {askBehind && !!reply.trim() && (
        <p role="status" data-testid="quote-reply-behind" className="bw-body-sm">{t('The quote changed since you wrote this. Check your message before you send it.')}</p>
      )}
      <PillButton size="lg" loading={replying} disabled={!reply.trim() || draftOrphaned || draftReaddressed} icon={<Send className="w-4 h-4" />} onClick={() => void sendReply()}>
        {t('Send reply')}
      </PillButton>
      {hadPrevious && !draftOrphaned && <p className="bw-body-sm">{t('You’re writing to {name}', { name: recipientName })}</p>}
      <p className="bw-body-sm text-muted-foreground">
        {recipientEmail
          ? t('Your reply shows on the client’s page, and {email} gets it by email.', { email: recipientEmail })
          : t('Your reply shows on the client’s page.')}
      </p>
    </div>
  );

  // The place they accepted is the gig's. Another one is the admin's to choose, and the band is told as of any change of place.
  const yours = { venue: isTbdVenue(quote.venueName) ? null : quote.venueName || null, city: quote.venueCity || null };
  const theirs = { venue: isTbdVenue(link.accepted_snapshot?.venue) ? null : link.accepted_snapshot?.venue || null, city: link.accepted_snapshot?.city || null };
  const gigAtTheirs = !!gig && samePlace(theirs, { venue: isTbdVenue(gig.venue_name) ? null : gig.venue_name || null, city: gig.venue_city || null });
  const gigConfirmed = String(gig?.status || '').toLowerCase() === 'confirmed';
  const elsewhere = acceptedOther.some((d) => d.fact === 'place' || d.fact === 'city') && (gigAtTheirs || (!!gig && !gigConfirmed)) ? yours.venue || yours.city : null;
  const moveGig = async () => {
    if (!gig || movingGig) return;
    setMovingGig(true);
    const { error } = await updateEvent(gig.id, { venue_name: yours.venue, venue: yours.venue, venue_city: yours.city, venue_address: quote.venueAddress || null } as Parameters<typeof updateEvent>[1]);
    if (!alive.current) return;
    setMovingGig(false);
    if (error) notify?.(t('Could not move the gig. Try again.'), 'error');
    else {
      notify?.(t('The gig is at {place} now. The band is told.', { place: yours.venue || yours.city || '' }));
      onGigMoved?.(gig.id);
    }
    reloadGig();
  };

  const keepTheirs = async () => {
    if (keeping) return;
    setKeeping(true);
    const { error } = await keepAccepted(quote, acceptedVersion, acceptedOther);
    // The gig followed the quote to the other place: it goes back too.
    const gigAtOurs = !!gig && samePlace(yours, { venue: isTbdVenue(gig.venue_name) ? null : gig.venue_name || null, city: gig.venue_city || null });
    const back = acceptedFields(quote, acceptedVersion, acceptedOther);
    const placeDiffers = acceptedOther.some((d) => d.fact === 'place' || d.fact === 'city');
    const moved = !error && gig && placeDiffers && gigAtOurs && !gigAtTheirs
      ? await updateEvent(gig.id, { venue_name: theirs.venue, venue: theirs.venue, venue_city: theirs.city, ...('venueAddress' in back ? { venue_address: back.venueAddress ?? null } : {}) } as unknown as Parameters<typeof updateEvent>[1])
      : null;
    if (!alive.current) return;
    setKeeping(false);
    if (isQuoteMovedError(error)) {
      // Another admin saved it since: read again, to look and decide on what it says now.
      notify?.(t('This quote was changed meanwhile, so nothing was saved. Check it, then try again.'), 'error');
      onQuoteChanged?.();
      void load();
      reloadGig();
      return;
    }
    if (error) {
      notify?.(t('The quote was not changed. Try again.'), 'error');
      return;
    }
    if (moved?.error) notify?.(t('Could not move the gig. Try again.'), 'error');
    else notify?.(t('The quote says what the client accepted.'));
    if (moved && !moved.error && gig) onGigMoved?.(gig.id);
    onQuoteChanged?.();
    reloadGig();
  };
  const askClient = () => {
    void loadLocale(link.lang).catch(() => undefined).then(() => {
      if (!alive.current) return;
      if (!reply.trim()) {
        const words = askAboutChange(acceptedOther, link.lang);
        editReply(words);
        setAskedWords(words);
      }
      openReply();
    });
  };
  askNow.current = link.status === 'accepted' && acceptedOther.length > 0 && !link.revoked_at ? askClient : null;
  // Asked, or the client wrote since their yes: the change can be settled on the gig.
  const spokenSince = messages.some((m) => !!link.responded_at && m.created_at > link.responded_at);

  const dayText = (iso: string | null | undefined) => (iso ? dayOf(iso) : '');
  /** An earlier version accepted: what can be done about it. */
  const settle = status === 'accepted' && acceptedOther.length > 0 && (
    <>
      {elsewhere && !gigConfirmed && <p className="bw-body-sm text-muted-foreground">{t('The gig takes the place they accepted.')}</p>}
      {/* The bar has it when nothing else is due on the quote. */}
      {keepable && !keepInBar && (
        <PillButton size="md" variant="outline" fullWidth={false} className={WRAPS} loading={keeping} disabled={keeping || movingGig} onClick={() => void keepTheirs()}>
          {t('Keep what the client accepted')}
        </PillButton>
      )}
      {!spokenSince && !revoked && (
        <PillButton size="md" variant={keepInBar ? 'outline' : 'ghost'} fullWidth={false} className={WRAPS} onClick={askClient}>
          {t('Ask the client about the change')}
        </PillButton>
      )}
      {spokenSince && elsewhere && gigConfirmed && (
        <PillButton size="md" variant="ghost" fullWidth={false} className={WRAPS} loading={movingGig} disabled={movingGig || keeping} onClick={() => void moveGig()}>
          {t('Move the gig to {place}', { place: elsewhere })}
        </PillButton>
      )}
    </>
  );
  const stateLine = (): React.ReactNode => {
    if (status === 'accepted') {
      return (
        <>
          <p className="bw-body-md">
            {markedBy
              ? t('Marked as accepted by {name}', { name: markedBy })
              : answeredInApp
              ? t('You marked this quote as accepted.')
              : t('Accepted by {name} on {date} · version {n}', {
                  name: link.accepted_name || t('the client'),
                  date: link.responded_at ? when(link.responded_at) : '',
                  n: link.accepted_version ?? link.version,
                  // "version 1" stays together: the number alone on a line says nothing.
                }).replace(/ (?=\S+$)/, '\u00a0')}
          </p>
          {/* 245 (point 8): the option the client chose on the page; the quote is that option now. */}
          {chosenOption && (
            <p className="bw-label-md" data-testid="quote-chosen-option">
              {t('The client chose {option}', { option: chosenOption })}
            </p>
          )}
          {acceptedOther.length > 0 && (
            <Differences lines={acceptedOther.map((d) => differenceText(d, t, true))}>{!top && settle}</Differences>
          )}
        </>
      );
    }
    if (declineReason) return <p className="bw-body-md">{t('Declined: “{reason}”', { reason: declineReason })}</p>;
    if (status === 'declined') return answeredInApp ? <p className="bw-body-md">{t('You marked this quote as declined.')}</p> : null;
    if (revoked) return <p className="bw-body-md">{t('The link of this quote is turned off.')}</p>;
    // 156: past its date the client can't accept it: the way on is a new date, not a reminder.
    if (expired) {
      return (
        <p className="bw-body-md">
          {validDay && !isNaN(validDay.getTime())
            ? t('Expired: it was valid until {date}. The client can no longer accept it.', { date: dateName(validDay, { month: 'short', day: 'numeric' }) })
            : t('Expired: the client can no longer accept it.')}
        </p>
      );
    }
    if (asking) return null;
    if (turn.state === 'gig_apart' && gigDays) return <GigApart quote={quote} gig={gigDays} day={!!toGigDay?.eventDate} onOpenGig={top ? undefined : onOpenGig} />;
    if (untold.length) return <Differences lines={untold.map((d) => differenceText(d, t))} />;
    if (unannounced) return <p className="bw-body-md">{t('The client’s page already shows version {n}. Let them know.', { n: link.version })}</p>;
    if (turn.state === 'replied' && lastReplyAt) return <p className="bw-body-md">{t('You replied on {date}. No answer yet.', { date: dayText(lastReplyAt) })}</p>;
    if (link.first_viewed_at) {
      return <p className="bw-body-md">{t('{name} opened it on {date}. No answer yet.', { name: recipientName, date: dayText(link.first_viewed_at) })}</p>;
    }
    if (turn.state === 'sent_today') return <p className="bw-body-md">{t('You get a notification when {name} answers.', { name: recipientName })}</p>;
    return lastSent ? <p className="bw-body-md">{t('Sent on {date}. {name} hasn’t opened it yet.', { name: recipientName, date: dayText(lastSent) })}</p> : null;
  };

  const confirmCard = confirm && (
    <Card role="alertdialog" aria-labelledby="quote-link-confirm" className="gap-3 border border-foreground">
      <p id="quote-link-confirm" className="bw-body-md">
        {confirm === 'rotate'
          ? t('Create a new link? The one the client has stops working; send them the new one.')
          : t('Turn off the link? The client can no longer open the quote until you create a new link.')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <PillButton variant="outline" size="md" onClick={() => setConfirm(null)}>
          {t('Cancel')}
        </PillButton>
        <PillButton variant={confirm === 'revoke' ? 'danger' : 'primary'} size="md" onClick={() => void runConfirm()}>
          {confirm === 'rotate' ? t('New link') : t('Turn off')}
        </PillButton>
      </div>
    </Card>
  );

  const stands = { ...(answer.accepted ? spotAt('accepted', answer) : answer.declined ? spotAt('declined', answer) : {}), ...spotAt('steps', answer) };
  // The question is in the card above: the rest of the conversation under it, whole.
  const others = asking ? messages.filter((m) => m !== lastFromClient) : messages;
  const shownHistory = allHistory ? timeline : timeline.slice(0, HISTORY_ROWS);

  return (
    <>
      {/* What waits for the client comes before what they accepted: on a phone the accepted card fills the screen. */}
      {status === 'accepted' && !revoked && link.change?.status === 'asked' && link.accepted_snapshot && (
        <PendingChange
          quote={quote}
          link={link}
          sent={activity.some((a) => (a.kind === 'sent' || a.kind === 'resent') && a.created_at > link.change!.at)}
          bandName={bandName || ''}
          signer={signer}
          notify={notify}
          onChanged={(settled) => {
            void load();
            if (settled) {
              reloadGig();
              onQuoteChanged?.();
            }
          }}
        />
      )}
      <section className="@container flex flex-col gap-3" aria-label={t('Client confirmation')}>
        {/* The outline of a notification's spot goes around the card, in the page's ink. */}
        {upThere(
          <>
            {stateLabel}
            {stateLine()}
            {asking && lastFromClient && (
              <div {...spotAt('message', answer)} className="flex flex-col gap-1" aria-live="polite">
                <p className="bw-body-lg whitespace-pre-wrap [overflow-wrap:anywhere]">{lastFromClient.body}</p>
                <p className="bw-label-xs">{`${fromPrevious(lastFromClient) ? t('Previous client') : recipientName} · ${when(lastFromClient.created_at)}`}</p>
              </div>
            )}
          </>,
          stands,
        )}
        {earlier && (
          <Card className="gap-2 items-start">
            <p className="bw-body-md">{t('{name} still has this link, and it now shows this quote.', { name: earlier })}</p>
            <PillButton size="md" variant="outline" fullWidth={false} data-testid="quote-earlier-new-link" onClick={() => { setAskedBelow(false); setConfirm('rotate'); }}>
              {t('New link')}
            </PillButton>
            {confirm === 'rotate' && !askedBelow && confirmCard}
          </Card>
        )}
        {(!top || steps || (asking && writing && !revoked) || (turn.state === 'gig_apart' && !!onOpenGig)) && (
          <div className="rounded-[24px]" data-spot-around="" {...(top ? {} : stands)}>
            <Card className="gap-3">
              {!top && stateLabel}
              {!top && stateLine()}
              {!top && asking && lastFromClient && <ol className="flex flex-col" aria-live="polite">{said(lastFromClient)}</ol>}
              {top && settle && <div className="flex flex-col gap-1.5">{settle}</div>}
              {steps?.body}
              {top && turn.state === 'gig_apart' && onOpenGig && <OpenGigButton onClick={onOpenGig} />}
              {/* Not beside "Contract signed", nor while it isn't known yet: the two contradicted each other. */}
              {status === 'accepted' && !answeredInApp && !markedBy && !(onPrepareContract && contractGig && (contractLoad.data === undefined || contractLoad.data === 'signed')) && (
                <p className="bw-body-sm text-muted-foreground">{t('A recorded acceptance, not a signature: formal signing stays in Contracts.')}</p>
              )}
              {asking && replyForm}
            </Card>
          </div>
        )}
        {/* While a reply is being written, Send reply is the button. */}
        {!(writing && asking) && mainButton(act)}
      </section>

      {replaceFirst}

      {revoked && confirmCard}

      {/* Conversation: what was said before, and a way to write first. */}
      {(others.length > 0 || (!asking && !revoked)) && (
        <Card className="gap-3" data-testid="quote-conversation">
          <h3 className={ROW_TITLE}>{t('Conversation')}</h3>
          {others.length > 0 && (
            <ol className="flex flex-col gap-2" aria-live="polite">
              {others.map((m, i) => (
                <React.Fragment key={m.id}>
                  {/* Round 4: where the conversation with the current client starts. */}
                  {i > 0 && fromPrevious(others[i - 1]) && !fromPrevious(m) && (
                    <li role="separator" className="self-stretch flex items-center gap-2 bw-label-xs text-muted-foreground">
                      <span className="h-px flex-1 bg-border" />
                      {t('From here: {name}', { name: recipientName })}
                      <span className="h-px flex-1 bg-border" />
                    </li>
                  )}
                  {said(m)}
                </React.Fragment>
              ))}
            </ol>
          )}
          {!asking && replyForm}
          {!asking && !revoked && !writing && (
            <PillButton size="md" variant="outline" fullWidth={false} className="self-start max-w-full !whitespace-normal !leading-[1.1] text-left" icon={<MessageSquare className="w-4 h-4 shrink-0" />} onClick={openReply}>
              {toClient((name) => t('Write to {name}', { name }), t('Write to the client'))}
            </PillButton>
          )}
        </Card>
      )}

      {/* What happened, the latest first */}
      {timeline.length > 0 && (
        <Card className="gap-2" data-testid="quote-history">
          <h3 className={ROW_TITLE}>{t('What happened')}</h3>
          <ol className="flex flex-col">
            {shownHistory.map((a, i) => (
              <li key={a.id} data-large-stack data-spot-around="" {...(a.id === openedRow ? spotAt('opened', answer) : {})} className={cn('flex items-baseline justify-between gap-3 py-2', i > 0 && 'border-t border-border')}>
                <span className="bw-body-sm min-w-0 [overflow-wrap:anywhere]">{activityText(a)}</span>
                <span className="bw-label-xs text-muted-foreground shrink-0">{when(a.created_at)}</span>
              </li>
            ))}
          </ol>
          {timeline.length > HISTORY_ROWS && !allHistory && (
            <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" onClick={() => setAllHistory(true)}>
              {t('{count} more', { count: timeline.length - HISTORY_ROWS })}
            </PillButton>
          )}
        </Card>
      )}

      {answeredElsewhere}

      {!revoked && (
        <button
          type="button"
          onClick={() => void openExternal(quoteLinkUrl(link.token, { preview: true }))}
          className="w-full min-h-[64px] rounded-[24px] bg-card text-card-foreground px-4 py-3 flex items-center gap-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
        >
          <span className={cn(ROW_TITLE, 'flex-1 min-w-0')}>{t('What the client sees')}</span>
          <ArrowUpRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      )}

      {children}

      {/* The link's tools */}
      <FoldCard title={t('The client’s link')} summary={revoked ? t('Turned off') : t('Copy it, replace it or turn it off')} testId="quote-link-tools">
        <div className="grid grid-cols-2 gap-2">
          {!revoked && (
            <PillButton variant="outline" size="md" className="col-span-2" icon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} onClick={copyLink}>
              {copied ? t('Copied!') : t('Copy link')}
            </PillButton>
          )}
          {/* Not the page's own button now (a question first, or sent only now): still one tap here. */}
          {!revoked && !final && !expired && turn.step !== 'remind' && (
            <PillButton variant="outline" size="md" className="col-span-2" icon={<Bell className="w-4 h-4" />} onClick={() => onSend('reminder')}>
              {t('Remind client')}
            </PillButton>
          )}
          <PillButton variant="outline" size="md" className={cn(revoked && 'col-span-2')} icon={<RefreshCw className="w-4 h-4" />} onClick={() => { setAskedBelow(true); setConfirm('rotate'); }}>
            {t('New link')}
          </PillButton>
          {!revoked && (
            <PillButton variant="outline" size="md" icon={<X className="w-4 h-4" />} onClick={() => setConfirm('revoke')}>
              {t('Turn off link')}
            </PillButton>
          )}
        </div>
        {!revoked && !(earlier && confirm === 'rotate' && !askedBelow) && confirmCard}
      </FoldCard>
      <TellClientSheet
        open={!!tellClient}
        onClose={() => setTellClient(null)}
        name={recipientName}
        phone={quote.clientPhone}
        email={recipientEmail}
        subject={bandName ? t('{band}: {event}', { band: bandName, event: quoteOccasion(quote, link.lang).text }) : quoteOccasion(quote, link.lang).text}
        text={tellClient ?? ''}
        bandId={quote.bandId}
      />
    </>
  );
};
