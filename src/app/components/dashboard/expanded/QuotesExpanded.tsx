import { useLeftOpen } from '@/app/nav/leftOpen';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { StartColumn, useSideBySide } from '@/app/components/bw/StartPage';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { groupQuotes, quoteStepLabel } from '@/lib/quoteTurn';
import { useWayBack } from '@/app/hooks/useAfterClose';
import { motion, AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { deletionRefusalMessage } from '@/lib/deletionRefusal';
import { quoteSavedWords } from '@/lib/services/linkedQuoteEvent';
import {
  ChevronDown,
  Loader2,
  Plus,
  Search,
} from '@/app/components/icons';
import { Card, IconButton, SearchField } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { QuoteGroups } from '@/app/components/quotes/QuoteGroups';
import { useQuoteSignals } from '@/app/components/quotes/useQuoteSignals';
import { quoteStateText, quoteTurn, type QuoteTurn } from '@/lib/quoteTurn';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { ExpandedCardWrapper, ExpandedTopBar } from './ExpandedCardWrapper';
import { 
  Quote as MockQuote, 
  QuoteStatus,
} from '@/app/data/quotes';
import type { Quote } from '@/app/data/quotes';
import { lazyLayer } from '@/app/components/ui/lazyLayer';
import type { QuoteTemplateTask } from '@/app/components/quotes/newQuoteHost';
// The wizard is the biggest screen: its own chunk, not part of the signed-in
// app that every user loads. Warmed up while this list is open (below).
const loadQuoteWizard = () => import('@/app/components/quotes/QuoteCreationWizard').then((m) => ({ default: m.QuoteCreationWizard }));
const QuoteCreationWizard = lazyLayer(loadQuoteWizard);
import { QuoteDetailModal } from '@/app/components/quotes/QuoteDetailModal';
import { QuoteShareModal } from '@/app/components/quotes/QuoteShareModal';
import type { Quote as RealQuote } from '@/lib/services/quotes';
import {
  createQuote as createQuoteDB,
  updateQuote as updateQuoteDB,
  deleteQuote as deleteQuoteDB,
  duplicateQuote as duplicateQuoteDB,
  sendQuote as sendQuoteDB,
  markQuoteOutcome,
  undoQuoteOutcome,
  isAnsweredMeanwhileError,
  type QuoteOutcomeUndo,
  retryOutcomeOnClientLink,
  appQuoteToDbRecord,
  quoteUpdateRecord,
  appMusiciansToDb,
  putQuoteLineupOnGig,
  dbQuoteToAppQuote,
  saveQuoteWithLineup,
  isLineupChangedError,
  isQuoteMovedError,
  getQuote,
  type QuoteLineupSaved,
  changedQuoteLineup,
  syncQuoteHoldEvent,
  holdQuoteDate,
  isUuid,
  gigFromAcceptedQuote,
  undoQuoteSent,
} from '@/lib/services/quotes';
import { acceptedTerms } from '@/lib/services/contractStart';
import { askWhenOpen } from '@/lib/askAboutChange';
import { clearQuoteConfirmFailed, markQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';
import { isGigMismatchError, republishClientQuote, type QuoteMessageKind } from '@/lib/services/quoteLinks';
import { rememberSend } from '@/lib/unfinishedSends';
import { shareStepAfterEdit } from '@/lib/quoteUpdateStep';
import { LINEUP_BY_HAND, clearLineupOwed, clearQuoteHoldFailed, lineupOwed, markLineupOwed, markQuoteHoldFailed, quoteHoldFailed } from '@/lib/quoteHoldFailed';
import type { QuoteTerms } from '@/lib/contractForm';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { eventContractState } from '@/lib/services/contracts';
import type { ContractPrefill } from '@/app/views/ContractsView';
import { useBand } from '@/lib/BandContext';
import { getActiveSymbol as sym, useCurrency, currencySymbol } from '@/lib/currency';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { dateName, useT, intlLocale, localDecimal } from '@/lib/i18n';
import { useBeneath, usePageInFront, type PageInFrontRef } from '@/app/nav/useBeneath';
import { shownQuoteStatus } from '@/lib/quoteExpiry';
import { quoteErrorText } from '@/lib/quoteSaveError';
import { DeleteQuoteSheet } from '@/app/components/quotes/DeleteQuoteSheet';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { isPipelineQuote, quotePipeline, type PipelineTotal } from '@/lib/quotePipeline';
import { parseLocalDate } from '@/lib/dates';
import { cn } from '@/app/components/ui/utils';
import { MoneyHead } from '@/app/components/money/MoneyOverviewCards';
import { getBandPricing, type CustomService } from '@/lib/services/pricing';
import { showAppToast, dismissAppToast } from '@/lib/appToast';
import { hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';
import { outcomeMessage, clientAnswerNotice, gigReasonText, type GigStep } from '@/lib/quoteAnswer';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EmptyState, NoMatch, SkeletonRows } from '@/app/components/ui/EmptyState';
import { PageAction } from '@/app/components/bw/PageAction';

interface QuotesExpandedProps {
  bandId: string;
  onClose: () => void;
  /** Null: not read yet, or the read failed (`loadFailed`). */
  realQuotes?: RealQuote[] | null;
  quoteStats?: {
    totalQuotes: number;
    pendingQuotes: number;
    acceptedQuotes: number;
    totalPipeline: number;
    acceptedRevenue: number;
    pipeline?: PipelineTotal[];
    /** 12-20 #155: the accepted quotes, one total per currency. */
    accepted?: PipelineTotal[];
  } | null;
  loading?: boolean;
  /** The last read of the quotes failed. */
  loadFailed?: boolean;
  onRetryLoad?: () => void;
  /** Optional app-level toast; when absent an inline banner is shown. */
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  /** Optional: called after a successful create/update/delete so the parent can refetch. */
  onQuotesChanged?: () => void;
  /** Opens Band settings (Pricing modal, "Branding & payment" tab) from the share sheet. */
  /** Opens Pricing; `afterClose` runs when it closes (183). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
  /** Opens a gig (after "Create gig from quote"). */
  onOpenEvent?: (eventId: string) => void;
  /** Opens Contracts with a new contract filled from the quote. */
  onPrepareContract?: (prefill: ContractPrefill) => void;
  /** The gig has a contract: that one opens. */
  onOpenContract?: (eventId: string) => void;
  /** A quote to open right away (from a notification), then cleared. */
  focusQuoteId?: string | null;
  /** The last page key handed out when it was asked for (`nav.now().seq`): a gig opened since is in front of it. */
  focusAskedAt?: number;
  /** The gig or chat on screen (its key): one opened after a quote is in front of it. */
  frontKey?: number | null;
  /** The quote's id (true: a new one's editor) while it is what the user sees, else false. */
  pageInFrontRef?: PageInFrontRef<boolean | string>;
  /** The step the button on Home named for it: done as from its row here. */
  focusTurn?: QuoteTurn;
  /** The quote asked for comes from a row of Home: closed, the page goes with it. */
  focusFromHome?: boolean;
  onFocusConsumed?: () => void;
  /**
   * 08 #10: a new quote takes the app's own save path (the tentative event
   * holding the date, the lineup, the availability request when asked),
   * as from the calendar. Without it, the quote alone is created here.
   */
  onCreateNew?: (
    quote: Partial<Quote>,
    opts: { share?: boolean; askAvailability?: boolean; send?: boolean } | undefined,
    close: () => void,
    openShare: (quote: Partial<Quote>, autoSend: boolean) => void,
    /** The to-do list of a restored or opened draft, to add to its event. */
    templateTasks?: QuoteTemplateTask[],
    // False: nothing was saved.
  ) => Promise<boolean>;
  /**
   * 12-20 #308: a quote's gig was confirmed (or put back on hold) from here:
   * the calendar and an open gig page follow at once, no reload.
   */
  onGigChanged?: (eventId: string) => void;
  /** The newest notice about a quote: a new one has the open quote and the list read again. */
  newsKey?: string | null;
}

/** 12-20 #150: the list's filters (All · Sent · Accepted). */
type QuoteListFilter = 'all' | 'sent' | 'accepted';

/** Sent: out with the client and still open (sent, viewed, discussing); Accepted: accepted. */
export const quoteInFilter = (shown: QuoteStatus | string, filter: QuoteListFilter): boolean =>
  filter === 'all' ||
  (filter === 'sent' && ['SENT', 'VIEWED', 'NEGOTIATING'].includes(String(shown))) ||
  (filter === 'accepted' && shown === 'ACCEPTED');

const fold = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** The search: the client (name, company, email), the event (title, venue) or the quote's number. */
export const quoteMatches = (
  q: Pick<Quote, 'clientName' | 'clientCompany' | 'clientEmail' | 'eventTitle' | 'eventName' | 'venueName' | 'quoteNumber'>,
  query: string,
): boolean => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold([q.clientName, q.clientCompany, q.clientEmail, q.eventTitle, q.eventName, q.venueName, q.quoteNumber].join(' '));
  return words.every((w) => hay.includes(w));
};

/** "Gig Dec 31 · sent Oct 27": the gig's day (with the year when it isn't this year), and when it went out. */
export const quoteCardDates = (
  q: Pick<Quote, 'eventDate' | 'sentAt' | 'status'>,
  t: (s: string, vars?: Record<string, string | number>) => string,
  now: Date = new Date(),
): string => {
  const day = (d: Date) =>
    dateName(d, { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  const gig = q.eventDate ? parseLocalDate(String(q.eventDate).slice(0, 10)) : null;
  const sent = q.sentAt && q.status !== 'DRAFT' ? new Date(q.sentAt) : null;
  return [
    gig && !isNaN(gig.getTime()) ? t('Gig {date}', { date: day(gig) }) : t('No date yet'),
    sent && !isNaN(sent.getTime()) ? t('sent {date}', { date: day(sent) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

export const QuotesExpanded: React.FC<QuotesExpandedProps> = ({
  bandId,
  onClose,
  realQuotes,
  loading,
  loadFailed,
  onRetryLoad,
  onShowToast,
  onQuotesChanged,
  onOpenBandSettings,
  onOpenEvent,
  onPrepareContract,
  onOpenContract,
  focusQuoteId,
  focusAskedAt,
  frontKey,
  pageInFrontRef,
  focusTurn,
  focusFromHome,
  onFocusConsumed,
  onCreateNew,
  onGigChanged,
  newsKey,
}) => {
  const t = useT();
  const laptop = useLaptopPose();
  const { code: bandCurrency } = useCurrency(); // re-render money labels when the band currency changes
  const { selectedBand } = useBand();
  // "New quote" and "Edit" open the wizard: fetch its code now, so it opens at once.
  useEffect(() => {
    void loadQuoteWizard().catch(() => undefined);
  }, []);
  // Real band id: BandContext first, then the prop (only if it is a real UUID, never a mock id)
  const currentBandId: string | null =
    (selectedBand?.id && isUuid(selectedBand.id) ? selectedBand.id : null) ||
    (isUuid(bandId) ? bandId : null);

  // Review 12-20 M2: the band's price list names the lines of quotes saved before #122/#123
  // (they stored a service's description only). Read once; without it they read as before.
  const [services, setServices] = useState<Pick<CustomService, 'id' | 'name' | 'description'>[] | null>(null);
  useEffect(() => {
    if (!currentBandId) return;
    let current = true;
    getBandPricing(currentBandId)
      .then((p) => {
        if (current && Array.isArray(p?.custom_services)) setServices(p.custom_services);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [currentBandId]);

  // Review 12-20 (2) L3: copies whose delete failed (offline): out of the list and the pipeline
  // until the delete is confirmed, retried when the device is back online.
  const failedCopyDeletesRef = useRef<Set<string>>(new Set());

  // Q7: what the client answered on their page, until the quote read says it too: a list read just
  // before the answer (or one that can't be read now) never takes the answer back.
  const clientAnswers = useRef(new Map<string, QuoteStatus>());
  const asAnswered = <Q extends Quote>(q: Q): Q => {
    const said = clientAnswers.current.get(q.id);
    if (!said) return q;
    if (['SENT', 'VIEWED', 'NEGOTIATING'].includes(q.status)) return { ...q, status: said };
    clientAnswers.current.delete(q.id);
    return q;
  };

  // Convert real quotes to display format (real quote number, VAT, discount etc. from the DB)
  const convertRealQuotes = (rq: RealQuote[]): MockQuote[] => rq
    .filter((q) => !failedCopyDeletesRef.current.has(q.id))
    .map((q) => asAnswered(dbQuoteToAppQuote(q, services)));

  // Quote data state - use real quotes only
  const [quotes, setQuotes] = useState<MockQuote[]>(
    realQuotes && realQuotes.length > 0 ? convertRealQuotes(realQuotes) : []
  );

  // Update quotes when realQuotes changes (including when it becomes empty)
  useEffect(() => {
    if (realQuotes) {
      const now = convertRealQuotes(realQuotes);
      setQuotes(now);
      // The open quote follows, unless what is on screen is newer (just saved or answered here).
      setSelectedQuote((open) => {
        const row = open && now.find((q) => q.id === open.id);
        return row && Date.parse(row.updatedAt ?? '') > Date.parse(open.updatedAt ?? '') ? row : open;
      });
    } else if (realQuotes === null) {
      // Another band whose quotes aren't here yet (or didn't load): never the old band's,
      // nor one of them open (its contract would be made in this band).
      setQuotes([]);
      setSelectedQuote(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realQuotes]);
  // The price list arrives on its own: it only names the old lines (#122/#123). The rest of the
  // list stays as it is here: reading it again from realQuotes would undo a "Mark as sent" or an
  // answer made in the meantime, on the list and on the open quote.
  useEffect(() => {
    if (!services || !realQuotes) return;
    setQuotes((prev) =>
      prev.map((q) => {
        const real = realQuotes.find((r) => r.id === q.id);
        if (!real || JSON.stringify(q.customItems) !== JSON.stringify(dbQuoteToAppQuote(real).customItems)) return q;
        return { ...q, customItems: dbQuoteToAppQuote(real, services).customItems };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services]);

  // Feedback: app toast if provided, otherwise an inline banner
  const [inlineMessage, setInlineMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!inlineMessage) return;
    const timer = setTimeout(() => setInlineMessage(null), inlineMessage.type === 'error' ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [inlineMessage]);

  const notify = useCallback(
    (text: string, type: 'success' | 'error' | 'info' = 'info') => {
      if (onShowToast) onShowToast(text, type);
      else setInlineMessage({ text, type });
    },
    [onShowToast]
  );

  // Translated text only: the server's own message goes to the console.
  const errorText = (err: unknown, fallback: string) => {
    console.warn(`[quotes] ${fallback}:`, err);
    return quoteErrorText(err, fallback, t);
  };
  // A quote's own currency, cents only when it has them.
  const quoteMoney = (q: Pick<Quote, 'total' | 'currency'>) =>
    formatQuoteMoney(q.total || 0, q.currency ? currencySymbol(q.currency) : sym(), intlLocale());
  
  // Modal states
  const [isCreating, setIsCreating] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  // Round 6: bumped to open the wizard again on a quote reloaded after a refused save.
  const [wizardKey, setWizardKey] = useState(0);
  // Review 12-20 H2: a Duplicate is inserted before its editor opens; one closed without a save
  // is no quote (it would stay a draft in the list and the pipeline), so it is taken back.
  const unsavedCopyRef = useRef<string | null>(null);
  // Review 12-20 (2) M2 + (3) M3: quotes whose date hold failed earlier (at creation, in the hold,
  // or before it, when the sync that comes first failed) are remembered per quote in this device (lib/quoteHoldFailed), so the next
  // save tries again even after Quotes was closed and opened (session-only, not durable).
  // Review (3) L5 + (4) H1: the editor closed (or Quotes left) while a copy's save ran: the id of
  // that copy is recorded, and if the save fails the copy is discarded when it ends, only if
  // it is still the copy being edited and its editor is closed.
  const discardAfterSaveRef = useRef<string | null>(null);
  const editorOpenRef = useRef(false);
  editorOpenRef.current = isCreating;
  // The quote in the editor (null: a new one), for a read that ends after the editor opened.
  const editingIdRef = useRef<string | null>(null);
  editingIdRef.current = editingQuote?.id ?? null;
  // Picked again in the list while it waits beneath a gig: in front of it (a new page for useBeneath).
  // `over`: asked for before it could open (its notification, the list still loading).
  const [pick, setPick] = useState<{ n: number; over?: number }>({ n: 0 });
  const openPage = isCreating ? `editor:${pick.n}` : selectedQuote ? `${selectedQuote.id}:${pick.n}` : null;
  const beneath = useBeneath(openPage, frontKey, pick);
  // Another quote waiting for the editor to close opens where the editor was: beneath the gig over it, or over
  // the one it was over, never over a gig opened since.
  const heldOver = useRef<number | undefined>(undefined);
  if (isCreating) heldOver.current = beneath && frontKey != null ? frontKey - 1 : frontKey ?? 0;
  usePageInFront(pageInFrontRef, openPage !== null && !beneath && ((isCreating ? editingQuote?.id : selectedQuote?.id) || true));
  // Review 12-20 (2) L4: a save is running (the copy under it is not discarded).
  const savingRef = useRef(false);
  const duplicatingRef = useRef(false);
  const [sharingQuote, setSharingQuote] = useState<Partial<Quote> | null>(null);
  const sharingRef = useRef(false);
  sharingRef.current = !!sharingQuote;
  const [sharingAutoSend, setSharingAutoSend] = useState(false);
  // Point 10: "Send the update" after an edit of a quote the client already has.
  const [sharingKind, setSharingKind] = useState<QuoteMessageKind>('sent');
  
  const [creatingGig, setCreatingGig] = useState(false);

  // A notification about a quote opens it (once the list has it).
  // 12-20 #293: with a quote open in the editor, the app asks first (keep
  // editing, or discard and open the other quote): opened over the editor,
  // its "Edit quote" saved the open quote's fields onto the other one.
  const [focusWhileEditing, setFocusWhileEditing] = useState<MockQuote | null>(null);
  // Review M2: the open new quote's way to drop the draft it keeps on the device.
  const wizardDiscardRef = useRef<(() => void) | null>(null);
  // The to-do list of the device draft the new quote's editor is on.
  /** "+" over a copy not saved yet, with nothing typed. */
  const [askCopy, setAskCopy] = useState(false);
  const [newQuoteTasks, setNewQuoteTasks] = useState<QuoteTemplateTask[] | undefined>(undefined);
  useEffect(() => {
    if (isCreating) return;
    setNewQuoteTasks(undefined);
    setAskCopy(false);
  }, [isCreating]);
  // The editor closed under the question (its save ended): nothing left to ask, the other quote opens,
  // once the share sheet of the one just saved is closed too.
  useEffect(() => {
    if (isCreating || sharingQuote || !focusWhileEditing) return;
    setFocusWhileEditing(null);
    setPick((p) => ({ n: p.n + 1, over: heldOver.current }));
    setSelectedQuote(focusWhileEditing);
  }, [isCreating, sharingQuote, focusWhileEditing]);
  // Review #2: every way to another quote (a notification, a row of the list beside the
  // editor on iPad and Duo, its Edit) goes through this one question. Review #6: the quote
  // already in the editor is no other quote: nothing to ask.
  const openQuote = (q: MockQuote) => {
    fromHome.current = null;
    setPick((p) => ({ n: p.n + 1 }));
    if (!isCreating || (q.id !== editingQuote?.id && nothingTyped())) {
      if (isCreating) closeEditor();
      setFocusWhileEditing(null);
      setSelectedQuote(q);
      return;
    }
    // (The one in the editor picked: another one still waiting for its answer is not wanted any more.)
    setFocusWhileEditing(editingQuote?.id && q.id === editingQuote.id ? null : q);
  };
  // (Here and above: a quote waiting for the share sheet to close gives way to what the user picks now.)
  const startNewQuote = () => {
    // Beside the list with a quote being changed: asked about first, then the new one opens. (One already being
    // written is the new quote.)
    if (isCreating) {
      // (Not while it saves, which would close the new one.)
      if (!editingQuote || savingRef.current) return;
      const go = () => {
        closeEditor();
        setWantsNew(true);
      };
      // A copy not saved yet would go with its editor: asked too, though nothing was typed.
      if (unsavedCopyRef.current && !hasUnsavedChanges()) setAskCopy(true);
      else runGuarded(go);
      return;
    }
    setFocusWhileEditing(null);
    setSelectedQuote(null);
    setIsCreating(true);
  };
  const closeEditor = () => {
    discardUnsavedCopy();
    setIsCreating(false);
    setEditingQuote(null);
  };
  /** The quote in the editor is as it was opened: nothing to ask. (A copy not saved yet would go with it.) */
  const nothingTyped = () => !!editingQuote && !unsavedCopyRef.current && !savingRef.current && !hasUnsavedChanges();
  // Once the share sheet of the one just saved is closed, as for another quote above.
  const [wantsNew, setWantsNew] = useState(false);
  const [republishing, setRepublishing] = useState(false);
  const [heldShare, setHeldShare] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (!heldShare || isCreating || sharingQuote) return;
    setHeldShare(null);
    heldShare();
  }, [heldShare, isCreating, sharingQuote]);
  useEffect(() => {
    if (!wantsNew || isCreating || sharingQuote || republishing) return;
    setWantsNew(false);
    startNewQuote();
  });
  // 159: the quote of a notification is not in the list (deleted, or the list is older):
  // read it; gone, say so instead of opening the list in silence.
  const checkedFocus = useRef<string | null>(null);
  const [missingFocus, setMissingFocus] = useState<{ id: string; state: 'checking' | 'deleted' | 'error' } | null>(null);
  // The quote opened from Home, until it is closed or another one is picked.
  const fromHome = useRef<string | null>(null);
  // Back from a page that took this one's place (its contract): the quote that was open, not the list.
  useLeftOpen('card', 'quote', selectedQuote ? `${fromHome.current === selectedQuote.id ? 'home' : 'list'}:${selectedQuote.id}` : null, (was) => {
    const [from, id] = was.split(':');
    const q = quotes.find((x) => x.id === id);
    if (!q) return;
    if (from === 'home') fromHome.current = id;
    setSelectedQuote(q);
  }, { scope: bandId, ready: !loading });
  const editorFromHome = useRef<string | null>(null);
  const checkMissing = useCallback(
    async (id: string, over?: number, home?: boolean) => {
      setMissingFocus({ id, state: 'checking' });
      const { data, error } = await getQuote(id);
      const code = (error as { code?: string } | null)?.code;
      if (data) {
        setMissingFocus(null);
        const q = dbQuoteToAppQuote(data);
        setQuotes((prev) => (prev.some((x) => x.id === q.id) ? prev : [q, ...prev]));
        setPick((p) => ({ n: p.n + 1, over }));
        // An editor opened during the read: what is typed there is never covered, the app asks.
        if (editorOpenRef.current) setFocusWhileEditing(editingIdRef.current === q.id ? null : q);
        else if (sharingRef.current) {
          // Nor the share sheet of the quote just saved: it opens once that is closed.
          heldOver.current = over;
          setFocusWhileEditing(q);
        } else {
          fromHome.current = home ? q.id : null;
          setSelectedQuote(q);
        }
        return;
      }
      setMissingFocus({ id, state: !error || code === 'PGRST116' ? 'deleted' : 'error' });
    },
    []
  );
  const takeStepRef = useRef<((q: Quote, turn: QuoteTurn) => void) | null>(null);
  useEffect(() => {
    if (!focusQuoteId) {
      // Review L2: consumed: the same notification tapped again is checked again.
      checkedFocus.current = null;
      return;
    }
    const q = quotes.find((x) => x.id === focusQuoteId);
    if (!q) {
      // Only once the list is read: before that the quote may still come.
      if (loading || !realQuotes || !isUuid(focusQuoteId) || checkedFocus.current === focusQuoteId) return;
      // In the list just read, not yet on screen: it opens on the next render.
      if (realQuotes.some((r) => r.id === focusQuoteId)) return;
      checkedFocus.current = focusQuoteId;
      onFocusConsumed?.();
      void checkMissing(focusQuoteId, focusAskedAt, focusFromHome);
      return;
    }
    // Also when it waits beneath a gig: in front again (not of one opened since it was asked for).
    setPick((p) => ({ n: p.n + 1, over: focusAskedAt }));
    fromHome.current = focusFromHome && !isCreating ? q.id : null;
    if (!isCreating) {
      setFocusWhileEditing(null);
      if (focusTurn?.step) takeStepRef.current?.(q, focusTurn);
      else setSelectedQuote(q);
      // Again: a step that opens the quote passes through openQuote, which forgets it.
      fromHome.current = focusFromHome ? q.id : null;
    } else setFocusWhileEditing(editingQuote?.id && q.id === editingQuote.id ? null : q);
    onFocusConsumed?.();
  }, [focusQuoteId, focusAskedAt, focusTurn, focusFromHome, quotes, onFocusConsumed, isCreating, editingQuote?.id, loading, realQuotes, checkMissing]);

  // 183: back from Pricing to the quote that opened it. A gig from a notification over
  // Pricing takes this page off screen, and Back draws it anew with no quote open: the
  // quote opens again first, then what it brings back (its balance sheet).
  const [afterReturn, setAfterReturn] = useState<(() => void) | null>(null);
  const returnToQuote = useWayBack<{ quote: Quote; then?: () => void }>(`quotes:${currentBandId ?? bandId}`, ({ quote, then }) => {
    // Another quote opened in the meantime (its notification) stays.
    if (selectedQuote && selectedQuote.id !== quote.id) return;
    if (!selectedQuote) setSelectedQuote(quotes.find((q) => q.id === quote.id) ?? quote);
    setAfterReturn(() => then ?? null);
  });
  useEffect(() => {
    if (!afterReturn || !selectedQuote) return;
    setAfterReturn(null);
    afterReturn();
  }, [afterReturn, selectedQuote]);

  // Chart interaction
  const [activeChartId, setActiveChartId] = useState<string | null>(null);

  // The status shown: open quotes past their "valid until" are Expired, as
  // on the client's page (lib/quoteExpiry); the stored status is unchanged.
  const shownStatus = (q: Pick<Quote, 'status' | 'validUntil'>): QuoteStatus => shownQuoteStatus(q.status, q.validUntil);

  // 12-20 #155: one rule with Home's card (lib/quotePipeline): the open quotes, drafts and
  // quotes out with the client not past their date, one total per currency. Worked out from
  // the list on screen, so it follows every change made here at once.
  const pipeline = quotePipeline(quotes, { firstCurrency: bandCurrency, fallbackCurrency: bandCurrency });
  const activeQuotes = quotes.filter(q => isPipelineQuote(q));

  // 12-20 #150: find a quote by client or event, and show the ones out with the client or accepted.
  const [query, setQuery] = useState('');
  const [listFilter, setListFilter] = useState<QuoteListFilter>('all');
  const [searching, setSearching] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  // 2.0: whose turn it is, read for the whole list; again once an open quote or a sheet is closed.
  const { signals } = useQuoteSignals(currentBandId, quotes, `${!!selectedQuote}:${!!sharingQuote}:${newsKey ?? ''}`);
  // What the row's button asked the quote to open on (the reply, the deposit, the balance).
  const [start, setStart] = useState<{ quoteId: string; what: 'reply' | 'deposit' | 'balance' } | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    // Closed, not only "none open yet": asked for from Home, the step comes with the page itself.
    if (!selectedQuote && wasOpen.current) setStart(null);
    wasOpen.current = !!selectedQuote;
  }, [selectedQuote]);
  const shownQuotes = quotes.filter((q) => quoteInFilter(shownStatus(q), listFilter) && quoteMatches(q, query));

  /** The editor closed: a copy that was never saved is deleted (and leaves the list). */
  const onQuotesChangedRef = useRef(onQuotesChanged);
  onQuotesChangedRef.current = onQuotesChanged;
  const deleteCopy = useCallback(async (id: string) => {
    try {
      const { error } = await deleteQuoteDB(id);
      if (error) throw error;
      failedCopyDeletesRef.current.delete(id);
      onQuotesChangedRef.current?.();
    } catch (e) {
      // Not deleted (offline): kept out of the list until it is, and tried again.
      console.warn('[quotes] unsaved copy not deleted:', e);
      failedCopyDeletesRef.current.add(id);
    }
  }, []);
  const retryCopyDeletes = useCallback(() => {
    for (const id of Array.from(failedCopyDeletesRef.current)) void deleteCopy(id);
  }, [deleteCopy]);
  useEffect(() => {
    window.addEventListener('online', retryCopyDeletes);
    return () => window.removeEventListener('online', retryCopyDeletes);
  }, [retryCopyDeletes]);
  const discardUnsavedCopy = useCallback(() => {
    const id = unsavedCopyRef.current;
    if (!id) return;
    // Review L4: the editor closed while the copy's save is running: the row stays, and is a
    // quote once the save lands.
    if (savingRef.current) {
      discardAfterSaveRef.current = id;
      return;
    }
    discardAfterSaveRef.current = null;
    unsavedCopyRef.current = null;
    setQuotes((prev) => prev.filter((q) => q.id !== id));
    // (Review (3) L6: a delete that failed is lost if Quotes is left before it is back online; the
    // copy is then a draft the user can delete from the list.)
    failedCopyDeletesRef.current.add(id);
    retryCopyDeletes();
  }, [retryCopyDeletes]);
  // Leaving Quotes with the copy still in the editor.
  // Review (5) M: its editor is gone with it: a save still running that then fails discards the copy.
  useEffect(() => () => {
    editorOpenRef.current = false;
    discardUnsavedCopy();
  }, [discardUnsavedCopy]);

  // Handlers (all persist through src/lib/services/quotes.ts; optimistic changes are reverted on failure)
  const handleCreateQuote = async (quoteData: Partial<Quote>, opts?: { share?: boolean; askAvailability?: boolean; send?: boolean; openSavedDraft?: boolean; base?: Partial<Quote>; acceptedOn?: string }) => {
    // False: nothing was saved (the wizard stays open as typed, its leave question with Try again).
    if (isSaving) return false;
    if (!currentBandId) {
      notify(t('No band selected — cannot save the quote'), 'error');
      return false;
    }

    const existing = quoteData.id ? quotes.find(q => q.id === quoteData.id) : undefined;
    if (!existing && onCreateNew) {
      setIsSaving(true);
      try {
        return await onCreateNew(
          quoteData,
          opts,
          () => {
            // Saved on the way to a waiting draft ("Open it"): the editor stays, to open it.
            if (opts?.openSavedDraft) return;
            setIsCreating(false);
            setEditingQuote(null);
          },
          (q, autoSend) => {
            setSharingAutoSend(autoSend);
            setSharingQuote(q);
          },
          newQuoteTasks,
        );
      } finally {
        setIsSaving(false);
      }
    }
    const record = appQuoteToDbRecord(quoteData, currentBandId);
    setIsSaving(true);
    savingRef.current = true;
    discardAfterSaveRef.current = null;

    try {
      if (existing && isUuid(existing.id)) {
        // ── Edit an existing quote (optimistic, reverted on failure) ──
        const previous = quotes;
        const optimistic = { ...existing, ...quoteData, quoteNumber: existing.quoteNumber } as MockQuote;
        setQuotes(prev => prev.map(q => (q.id === existing.id ? optimistic : q)));

        // Only what changed, never the status the wizard was opened with (183).
        // Round 5: the quote as the wizard opened it, never the list as it
        // reloaded since: its read time (updated_at) is what the server's
        // stale-edit check compares with a change of client.
        const baseline = (opts?.base as MockQuote | undefined) ?? (editingQuote && editingQuote.id === existing.id ? editingQuote : existing);
        const updates = quoteUpdateRecord(quoteData, currentBandId, baseline);
        // Round 5: only a lineup changed in the wizard, checked against the
        // one it opened with: a save of the venue alone never brings back a
        // musician or a fee someone else changed meanwhile.
        // Round 6: the quote and that lineup in one call (185): a lineup
        // changed meanwhile refuses both, so the total never counts it.
        const lineupEdit = changedQuoteLineup(quoteData.musicians, baseline.musicians);
        const { data, lineup, error, lineupError } = lineupEdit
          ? await saveQuoteWithLineup(existing.id, updates, lineupEdit, baseline.updatedAt)
          : { ...(await updateQuoteDB(existing.id, updates, baseline.updatedAt)), lineup: null, lineupError: null };
        if (error || !data) {
          setQuotes(previous);
          // Changed by someone else since: the editor compares, and saves again or asks.
          if (isQuoteMovedError(error)) return 'moved' as const;
          if (isLineupChangedError(error)) {
            // Nothing was saved: the wizard opens again on the quote and lineup as stored now.
            const fresh = await getQuote(existing.id);
            if (!fresh.data) {
              // Not reloaded (r9): the wizard would keep the old lineup, so it closes.
              setIsCreating(false);
              setEditingQuote(null);
              notify(t('Someone else changed this quote’s lineup meanwhile, so nothing was saved, and the quote could not be reloaded. Close it and open it again.'), 'error');
              return false;
            }
            const reloaded = dbQuoteToAppQuote(fresh.data) as MockQuote;
            setQuotes(prev => prev.map(q => (q.id === existing.id ? reloaded : q)));
            setEditingQuote(reloaded);
            setWizardKey(k => k + 1);
            notify(t('Someone else changed this quote’s lineup meanwhile, so nothing was saved. The quote now shows the lineup as it is: make your change again.'), 'error');
            return false;
          }
          notify(errorText(error, t('Failed to update quote')), 'error');
          return false; // keep the wizard open so nothing is lost
        }

        // Saved: a copy is a quote now (kept even when something after this fails).
        const copyFirstSave = unsavedCopyRef.current === existing.id;
        if (copyFirstSave) unsavedCopyRef.current = null;
        // The lineup is saved with the quote (185): the screens show what is stored.
        let roster = existing.musicians;
        let savedLineup: QuoteLineupSaved['musicians'] | null = null;
        // Round 4: the gig on hold got the lineup with the quote (one transaction).
        let lineupOnHold = false;
        let gigConfirmed = false;
        if (lineupEdit) {
          if (lineupError || !lineup) {
            // A database before round 6's 185: the quote was saved alone.
            setQuotes(prev => prev.map(q => (q.id === existing.id ? ({ ...existing, ...dbQuoteToAppQuote(data), musicians: existing.musicians } as MockQuote) : q)));
            notify(errorText(lineupError, t('Quote saved, but the lineup was not')), 'error');
            // Review (2nd) M2: the quote IS saved but the typed lineup is not: answer false, so the
            // leave question stays open ("Not saved") and the lineup is never lost. The baseline
            // moves to the saved quote first (with its stored lineup), so the next Save retries
            // only the lineup. The device draft is not cleared.
            setEditingQuote({ ...existing, ...dbQuoteToAppQuote(data), musicians: existing.musicians } as MockQuote);
            return false;
          }
          savedLineup = lineup.musicians;
          lineupOnHold = lineup.synced;
          gigConfirmed = lineup.confirmed;
          roster = dbQuoteToAppQuote({ ...data, musicians: lineup.musicians }).musicians;
        }
        const saved = { ...quoteData, ...dbQuoteToAppQuote(data), musicians: roster } as MockQuote;
        // The date on hold follows the quote (date, place, fee, lineup), so
        // accepting it confirms the gig as quoted. The quote stays saved.
        let hold: { data: string | null; error: Error | null; confirmed?: boolean; lineupError?: Error | null; gigFound?: boolean } = gigConfirmed
          ? { data: null, error: null, confirmed: true }
          : await syncQuoteHoldEvent(existing.id, saved, lineupOnHold ? null : savedLineup, (baseline.musicians || []).map((m) => m.userId), baseline);
        // A gig whose lineup failed to go on earlier gets it with this save (the roster as saved).
        if (lineupOwed(existing.id) && !hold.error) {
          const failed = hold.data && !lineupEdit ? await putQuoteLineupOnGig(hold.data, appMusiciansToDb(saved.musicians)) : null;
          // (A lineup done by hand in the gig stays as it is; said when the gig is confirmed.)
          if (failed) hold = failed === LINEUP_BY_HAND ? hold : { ...hold, lineupError: failed };
          else if (hold.data || hold.confirmed) clearLineupOwed(existing.id);
        }
        // 12-20 #126: a quote that has a date and no gig on hold (a copy, whose date is picked
        // now) gets it held, as a new quote's is (only through the app's own save path). Review
        // H1: whether it is held follows the stored quote (holdQuoteDate reads it), never what the
        // editor opened with: a first try that failed leaves a date and no hold, and the next
        // save holds it.
        // Review (2) M2: only when it is due: a copy's first save, a hold that failed earlier, or a
        // date this save set or changed. A draft whose date is as it was, with the event the user
        // removed, is not held again.
        // Review (4) M2: a failed sync of an event that exists never sets the flag (only a failed
        // creation does); nothing to sync and nothing to hold clears it.
        if (!hold.error && (saved.convertedToEventId || hold.data)) clearQuoteHoldFailed(existing.id);
        const holdDue = copyFirstSave || (quoteHoldFailed(existing.id) && !saved.convertedToEventId) || (baseline.eventDate || '') !== (saved.eventDate || '');
        // A quote the client has already, saved without a date and dated now (or dated by a save
        // whose hold failed): held too. One that had a date and no event stays as it is.
        const dateAdded = ['SENT', 'VIEWED', 'NEGOTIATING'].includes(saved.status) && (!baseline.eventDate || quoteHoldFailed(existing.id));
        const canHold = holdDue && !!onCreateNew && !!saved.eventDate && (saved.status === 'DRAFT' || dateAdded);
        // Review (5) H: the sync failed before the hold could be tried, on a quote with no gig: the
        // hold is still owed (the next save's date is no longer a change). With a gig linked it is not.
        if (canHold && hold.error && !hold.gigFound && !saved.convertedToEventId) markQuoteHoldFailed(existing.id);
        if (canHold && !hold.data && !hold.error && !hold.confirmed) {
          hold = await holdQuoteDate(existing.id, currentBandId, saved, appMusiciansToDb(saved.musicians), { dateAdded });
          if (hold.error) markQuoteHoldFailed(existing.id);
          else clearQuoteHoldFailed(existing.id);
          if (hold.data) saved.convertedToEventId = hold.data;
          if (hold.lineupError) markLineupOwed(existing.id);
          else if (hold.data) clearLineupOwed(existing.id);
        }
        // Review (4) M2: this save ended with no error: nothing is owed any more (no event to keep
        // in step and nothing due to hold), so a stale flag never re-creates a removed gig.
        if (!hold.error) clearQuoteHoldFailed(existing.id);
        setQuotes(prev => prev.map(q => (q.id === existing.id ? saved : q)));
        setIsCreating(false);
        setEditingQuote(null);
        // 12-20 case 7: saved, the quote shows again, updated (not the list).
        setSelectedQuote(saved);
        if (hold.error) {
          console.warn('[quotes] date on hold not updated:', hold.error);
          notify(t('Quote updated, but its calendar event was not. Save the quote again to update it.'), 'error');
        } else if (hold.lineupError) {
          console.warn('[quotes] lineup not added to the gig on hold:', hold.lineupError);
          notify(t('Quote updated and its date held, but the lineup was not added to the gig. Save the quote again to add it.'), 'error');
        } else if (hold.confirmed) notify(t('The gig was confirmed meanwhile: the quote is saved, the gig’s lineup was not changed.'), 'success');
        else notify(quoteSavedWords(opts?.acceptedOn, t), 'success');
        onQuotesChanged?.();
        // Already sent with the client link: the page shows the new version.
        // Point 10: then the next step, once it does (the sheet would race
        // that publish): the update sheet for a quote the client already has,
        // emailing it by itself on Send to client.
        if (opts?.send) rememberSend(saved, currentBandId, saved.status === 'DRAFT' ? 'sent' : 'updated');
        // A new quote waiting for this one ("+") lets the client's sheet come first, but not for long on a slow signal.
        setRepublishing(true);
        window.setTimeout(() => setRepublishing(false), 4000);
        void republishClientQuote(saved, currentBandId, selectedBand?.name || 'Band', existing.clientName).then((republished) => {
          const { data: version, error: pubError, newRecipient } = republished;
          // Re-audit #1, round 3: the gig did not follow the quote: nothing published.
          if (pubError && isGigMismatchError(pubError)) notify(t('This quote and its gig have different dates or times. Change the date or time from the gig itself, or set the quote to the gig’s, then send it again.'), 'error');
          else if (pubError) notify(t('The client page could not be updated. Try again.'), 'error');
          else if (newRecipient) notify(t('New client, new link: the old one no longer works. Send the quote to the new client.'), 'success');
          else if (version && version > 1) notify(t('The client’s page now shows version {n}.', { n: version }), 'success');
          const step = shareStepAfterEdit(opts, republished);
          if (!step) return;
          const share = () => {
            setSharingKind(step.kind);
            setSharingAutoSend(step.autoSend);
            setSharingQuote(saved);
          };
          // Never over a quote being written meanwhile: once its editor is closed.
          if (editorOpenRef.current) setHeldShare(() => share);
          else share();
        }).finally(() => setRepublishing(false));
        return true;
      }

      // ── Create: the DB assigns the quote number; share/PDF only after the insert returns ──
      const { data, error } = await createQuoteDB(record, appMusiciansToDb(quoteData.musicians));
      if (error || !data) {
        notify(errorText(error, t('Failed to create quote')), 'error');
        return false; // keep the wizard open so nothing is lost
      }

      const { id: _localId, ...rest } = quoteData;
      const saved = {
        ...rest,
        ...dbQuoteToAppQuote(data),
        // keep wizard-only presentation fields (moments, options, musicians) for the share/PDF step
        musicians: quoteData.musicians || [],
        selectedMoments: quoteData.selectedMoments,
        quoteOptions: quoteData.quoteOptions,
        includeProposalSummary: quoteData.includeProposalSummary,
      } as MockQuote;

      setQuotes(prev => [saved, ...prev]);
      if (!opts?.openSavedDraft) {
        setIsCreating(false);
        setEditingQuote(null);
      }
      notify(t('Quote {number} saved', { number: String(saved.quoteNumber) }), 'success');
      onQuotesChanged?.();
      if (opts?.share) setSharingQuote(saved);
      return true;
    } finally {
      setIsSaving(false);
      savingRef.current = false;
      // Review (3) L5: closed during the save and the copy was not saved: discard it now.
      const flagged = discardAfterSaveRef.current;
      discardAfterSaveRef.current = null;
      if (flagged && flagged === unsavedCopyRef.current && !editorOpenRef.current) discardUnsavedCopy();
    }
  };

  // 158: the quote stays open, now Sent, and the app says so with Undo.
  const setQuoteStatus = (id: string, patch: Partial<MockQuote>) => {
    setQuotes(prev => prev.map(q => (q.id === id ? { ...q, ...patch } : q)));
    setSelectedQuote(prev => (prev && prev.id === id ? { ...prev, ...patch } : prev));
  };
  const handleSendQuote = async (quote: Quote) => {
    const before: Partial<MockQuote> = { status: quote.status as QuoteStatus, sentAt: quote.sentAt };
    // Never this phone's time as `updatedAt`: a clock ahead would keep the open quote from following the server's.
    setQuoteStatus(quote.id, { status: 'SENT' as QuoteStatus });

    const { data, error, sent } = await sendQuoteDB(quote.id);
    if (error || !data) {
      setQuoteStatus(quote.id, before);
      notify(errorText(error, t('Failed to mark quote as sent')), 'error');
      return;
    }
    const saved = dbQuoteToAppQuote(data);
    if (sent === false) {
      // This copy was behind: nothing was written, so nothing to undo. The quote as it is, and what the client said.
      replaceQuote(quote.id, () => saved as MockQuote);
      onQuotesChanged?.();
      const answer = clientAnswerNotice({ ...quote, status: 'DRAFT' }, saved, t, (n) => quoteMoney({ total: n, currency: saved.currency }));
      if (answer) notify(answer, 'success');
      else if (saved.status === 'SENT') showAppToast(t('Marked as sent'), 'success');
      return;
    }
    setQuoteStatus(quote.id, { status: saved.status, sentAt: saved.sentAt, updatedAt: saved.updatedAt });
    onQuotesChanged?.();
    showAppToast(t('Marked as sent'), 'success', {
      label: t('Undo'),
      onClick: async () => {
        setQuoteStatus(quote.id, { status: 'DRAFT' as QuoteStatus, sentAt: undefined });
        // Review M3: only while it is still sent (not viewed or answered since).
        const back = await undoQuoteSent(quote.id, (data as { sent_at?: string | null }).sent_at ?? null);
        if (back.error || !back.data) {
          setQuoteStatus(quote.id, { status: saved.status, sentAt: saved.sentAt });
          // L-4: when it changed, show it as it is now (not as it was sent) and refresh the list.
          if (back.changed || back.gone) {
            const fresh = await getQuote(quote.id);
            if (fresh.data) {
              const now = dbQuoteToAppQuote(fresh.data);
              setQuoteStatus(quote.id, { status: now.status, sentAt: now.sentAt, updatedAt: now.updatedAt });
            }
            onQuotesChanged?.();
          }
          notify(back.changed ? t('Couldn’t undo: the quote changed since.') : back.gone ? t('Couldn’t undo: the quote was deleted or you can’t change it.') : errorText(back.error, t('Couldn’t undo. Try again.')), 'error');
          return;
        }
        onQuotesChanged?.();
      },
    });
  };

  // 12-20 #142 #144: the band's record of the client's answer. Two steps with
  // their results (the quote, then its gig), and an Undo for a mistaken tap.
  // The quote stays open, showing the answer.
  const [answerSteps, setAnswerSteps] = useState<Record<string, { gig: GigStep; undo: QuoteOutcomeUndo | null; toast?: string; undoUntil?: number }>>({});
  // (`toast` is the id showAppToast returned for the step's Undo toast.)
  const answerStepsRef = useRef(answerSteps);
  answerStepsRef.current = answerSteps;
  const [answering, setAnswering] = useState(false);
  // An Undo is in flight (a second tap, on the toast or the quote, waits for it).
  const undoingRef = useRef(false);
  const [undoing, setUndoing] = useState(false);
  // The Undo is gone once the quote's gig moved on (Try again, Create gig, a deposit) or the client answered.
  const dropUndo = (quoteId: string) => {
    // The toast's own Undo goes with it (it would be refused by the server anyway).
    const step = answerStepsRef.current[quoteId];
    if (step?.undo) dismissAppToast(step.toast);
    setAnswerSteps(prev => (prev[quoteId]?.undo ? { ...prev, [quoteId]: { ...prev[quoteId], undo: null } } : prev));
  };
  // The answer's gig step follows what happened to the gig since (its row in Next steps, a deposit).
  const setGigStep = (quoteId: string, gig: GigStep) =>
    setAnswerSteps(prev => (prev[quoteId] ? { ...prev, [quoteId]: { ...prev[quoteId], gig } } : prev));
  const [retryingGig, setRetryingGig] = useState(false);
  const replaceQuote = (id: string, next: (q: MockQuote) => MockQuote) => {
    setQuotes(prev => prev.map(q => (q.id === id ? next(q) : q)));
    setSelectedQuote(prev => (prev && prev.id === id ? (next(prev as MockQuote) as Quote) : prev));
  };

  // An Undo is for a tap made by mistake: its button is gone after 10 minutes (the server says 'too_late' too).
  // `undoUntil` counts from when the step returned here (not the server's time:
  // the device's clock may be off), and a timer re-renders when it passes.
  const [, setUndoTick] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const open = Object.values(answerSteps).flatMap(s => (s.undo && s.undoUntil && s.undoUntil > now ? [s.undoUntil] : []));
    if (!open.length) return;
    const timer = setTimeout(() => setUndoTick(n => n + 1), Math.min(...open) - now);
    return () => clearTimeout(timer);
  });

  const undoOutcome = async (quoteId: string, undo: QuoteOutcomeUndo) => {
    if (undoingRef.current) return;
    undoingRef.current = true;
    setUndoing(true);
    const toast = answerSteps[quoteId]?.toast;
    // The toast's own Undo goes with it: one tap, one Undo.
    if (toast) dismissAppToast(toast);
    try {
      const { data, error } = await undoQuoteOutcome(quoteId, undo);
      if (error || !data) {
        notify(errorText(error, t('Could not undo it')), 'error');
        return;
      }
      let back = data.undone ? data.quote : null;
      if (!data.undone && data.reason === 'too_late') {
        // Review 4 L4: not "the quote changed": the 10 minutes are over.
        dropUndo(quoteId);
        notify(t('Too late to undo: it’s been more than 10 minutes.'), 'error');
        return;
      }
      if (!data.undone) {
        // "Changed": the quote may already be what it was before (an Undo that
        // landed twice, or on another device): that is done, not an error.
        const fresh = await getQuote(quoteId);
        const before = String((undo as { quote?: { status?: unknown } }).quote?.status ?? '').toLowerCase();
        if (fresh.data && before && String(fresh.data.status ?? '').toLowerCase() === before) back = fresh.data;
        else {
          if (fresh.data) {
            const now = dbQuoteToAppQuote(fresh.data) as MockQuote;
            replaceQuote(quoteId, q => ({ ...now, musicians: q.musicians } as MockQuote));
          }
          dropUndo(quoteId);
          notify(t('Can’t undo it: the quote changed meanwhile.'), 'error');
          onQuotesChanged?.();
          return;
        }
      }
      if (!back) {
        notify(t('Can’t undo it: the quote changed meanwhile.'), 'error');
        return;
      }
      const reopened = back;
      replaceQuote(quoteId, q => ({ ...q, ...dbQuoteToAppQuote(reopened), musicians: q.musicians } as MockQuote));
      setAnswerSteps(prev => {
        const { [quoteId]: _gone, ...rest } = prev;
        return rest;
      });
      clearQuoteConfirmFailed(quoteId);
      notify(t('Answer undone'), 'success');
      const gig = (undo as { event?: { id?: string } | null }).event?.id;
      if (gig) onGigChanged?.(gig);
      onQuotesChanged?.();
    } finally {
      undoingRef.current = false;
      setUndoing(false);
    }
  };

  const gigWithoutLineup = (created = false) =>
    created
      ? t('Gig created, but its lineup was not added. Add the musicians in the gig.')
      : t('The gig is confirmed, but its lineup was not added. Add the musicians in the gig.');

  const handleSetOutcome = async (quote: Quote, outcome: 'ACCEPTED' | 'DECLINED') => {
    if (answering) return;
    const previous = quotes;
    replaceQuote(quote.id, q => ({ ...q, status: outcome as QuoteStatus }));
    setAnswering(true);
    const { data, error } = await markQuoteOutcome(quote.id, outcome === 'ACCEPTED' ? 'accepted' : 'declined');
    setAnswering(false);
    if (error || !data) {
      setQuotes(previous);
      setSelectedQuote(prev => (prev && prev.id === quote.id ? quote : prev));
      if (isAnsweredMeanwhileError(error)) {
        // The client (or another admin) answered first: show their answer.
        const fresh = await getQuote(quote.id);
        if (fresh.data) {
          const now = dbQuoteToAppQuote(fresh.data) as MockQuote;
          replaceQuote(quote.id, () => now);
        }
        notify(t('This quote was answered meanwhile: it now shows the answer.'), 'error');
        onQuotesChanged?.();
        return;
      }
      notify(errorText(error, t('Could not update the quote')), 'error');
      return;
    }
    const saved = { ...quote, ...dbQuoteToAppQuote(data.quote), musicians: quote.musicians } as MockQuote;
    replaceQuote(quote.id, () => saved);
    const msg = data.lineupError ? { message: gigWithoutLineup(), type: 'error' as const } : outcomeMessage(outcome, data.gig, t);
    const undo = data.undo;
    const toast = undo ? showAppToast(msg.message, msg.type, { label: t('Undo'), onClick: () => undoOutcome(quote.id, undo) }) : undefined;
    setAnswerSteps(prev => ({ ...prev, [quote.id]: { gig: data.gig, undo: data.undo, undoUntil: Date.now() + 10 * 60 * 1000, ...(toast ? { toast } : {}) } }));
    if (!undo) notify(msg.message, msg.type);
    if (data.gig?.confirmed) onGigChanged?.(data.gig.eventId);
    // The gig's row in Next steps says the same as the answer's own card.
    if (data.gig && !data.gig.confirmed) markQuoteConfirmFailed(quote.id, data.gig.reason ? 'open' : 'retry');
    // 12-20 #143: the client's page still offers Accept and Decline: the admin is told, with Try again.
    if (data.pageError) warnClientPageNotUpdated(quote.id, outcome === 'ACCEPTED' ? 'accepted' : 'declined');
    onQuotesChanged?.();
  };

  const warnClientPageNotUpdated = (quoteId: string, outcome: 'accepted' | 'declined') =>
    showAppToast(
      outcome === 'accepted'
        ? t('The client’s page was not updated: it still asks them to accept. Try again.')
        : t('The client’s page was not updated: it still asks them to answer. Try again.'),
      'error',
      {
        label: t('Try again'),
        onClick: async () => {
          // Review L14: the answer read again first; changed meanwhile: not written.
          const again = await retryOutcomeOnClientLink(quoteId, outcome);
          if (again === 'changed') showAppToast(t('This quote’s answer changed meanwhile, so the client’s page was left as it is.'), 'info');
          else if (again) warnClientPageNotUpdated(quoteId, outcome);
          else showAppToast(t('The client’s page now shows the answer.'), 'success');
        },
      },
    );

  // "Try again" on the gig's step (12-20 #142): the shared confirm step again.
  const handleRetryGig = async (quote: Quote) => {
    if (retryingGig) return;
    setRetryingGig(true);
    const { data, error } = await gigFromAcceptedQuote(quote.id);
    setRetryingGig(false);
    if (error || !data || data.confirmed !== true || data.reason) {
      // A gig that can never be confirmed (cancelled, played, not on hold) says why, with no "Try again" left.
      const reason = error ? undefined : data?.reason;
      markQuoteConfirmFailed(quote.id, reason ? 'open' : 'retry');
      if (reason) {
        setAnswerSteps(prev => ({ ...prev, [quote.id]: { ...prev[quote.id], gig: { eventId: prev[quote.id]?.gig?.eventId ?? quote.eventId ?? '', confirmed: false, reason }, undo: prev[quote.id]?.undo ?? null } }));
        notify(gigReasonText(reason, t), 'error');
        return;
      }
      notify(deletionRefusalMessage(error) ?? errorText(error, t('The gig is still not confirmed')), 'error');
      return;
    }
    clearQuoteConfirmFailed(quote.id);
    replaceQuote(quote.id, q => ({ ...q, convertedToEventId: data.eventId, eventId: data.eventId } as MockQuote));
    // The gig moved on: the answer's Undo is gone (the server refuses it too), its toast with it.
    dismissAppToast(answerStepsRef.current[quote.id]?.toast);
    setAnswerSteps(prev => ({ ...prev, [quote.id]: { gig: { eventId: data.eventId, confirmed: true }, undo: null } }));
    // A gig made just now comes with the quote's lineup.
    if (data.lineupError) notify(gigWithoutLineup(data.created), 'error');
    else if (data.inviteError) notify(t('The gig is confirmed, but its lineup wasn’t told. Open the gig to try again.'), 'error');
    else notify(t('Gig confirmed'), 'success');
    onGigChanged?.(data.eventId);
    onQuotesChanged?.();
  };

  // 12-20 #145: the client answered on their page while the quote is open
  // here: the status at once, then the quote as stored (an option they chose
  // changes its total and deposit). Open in the editor: the app says so.
  const handleClientStatus = async (q: Quote, status: string, how?: { opening: boolean; byClient: boolean }) => {
    const next = (status === 'discussing' ? 'NEGOTIATING' : status.toUpperCase()) as QuoteStatus;
    if (!['SENT', 'VIEWED', 'NEGOTIATING', 'ACCEPTED', 'DECLINED'].includes(next)) return;
    if (how?.byClient && (next === 'ACCEPTED' || next === 'DECLINED')) clientAnswers.current.set(q.id, next);
    else clientAnswers.current.delete(q.id);
    if (next === q.status) return;
    dropUndo(q.id);
    replaceQuote(q.id, x => ({ ...x, status: next }));
    const fresh = await getQuote(q.id);
    if (fresh.data) {
      const now = asAnswered(dbQuoteToAppQuote(fresh.data) as MockQuote);
      replaceQuote(q.id, () => now);
      // In the editor too: its own banner says it, with "Reload the quote" (useClientAnswerWatch).
      const editing = isCreating && editingQuote?.id === q.id;
      // Just opened: the page says it.
      const msg = editing || how?.opening ? null : clientAnswerNotice(q, now, t, (n) => quoteMoney({ total: n, currency: now.currency }));
      if (msg) notify(msg, 'success');
    }
    onQuotesChanged?.();
  };

  const handleDuplicateQuote = async (quote: Quote) => {
    if (duplicatingRef.current) return;
    duplicatingRef.current = true;
    try {
      // Review L5: the detail stays open until the copy's editor is open; on a failure the
      // user is still on the quote they were looking at.
      const { data, error } = await duplicateQuoteDB(quote.id);
      if (error || !data) {
        notify(errorText(error, t('Failed to duplicate quote')), 'error');
        return;
      }
      // 12-20 #126: the copy opens at once in the editor, to pick its date (it has none yet)
      // and send it, valid from today; the list has it as a draft meanwhile. Review H2: until
      // it is saved it is only a copy being written: closing the editor takes it back.
      const copy = { ...dbQuoteToAppQuote(data, services), musicians: quote.musicians } as MockQuote;
      unsavedCopyRef.current = copy.id;
      discardAfterSaveRef.current = null;
      setQuotes(prev => [copy, ...prev]);
      // Review L4: its title ends in "(copy)", which the client would read.
      notify(t('Quote duplicated as {number}. Its title ends in “(copy)”: rename it before you send it.', { number: String(data.quote_number) }), 'success');
      onQuotesChanged?.();
      setEditingQuote(copy);
      setWizardKey(k => k + 1);
      setIsCreating(true);
      setSelectedQuote(null);
    } finally {
      duplicatingRef.current = false;
    }
  };

  // Delete asks first in the app's own sheet, like every other delete.
  const [confirmDelete, setConfirmDelete] = useState<Quote | null>(null);
  const [deletingQuote, setDeletingQuote] = useState(false);
  const handleDeleteQuote = (quote: Quote) => setConfirmDelete(quote);

  const deleteConfirmed = async () => {
    const quote = confirmDelete;
    if (!quote || deletingQuote) return;
    setDeletingQuote(true);
    const previous = quotes;
    setQuotes(prev => prev.filter(q => q.id !== quote.id));
    setSelectedQuote(null);

    // Its tentative calendar event goes too, so the date is free again.
    const { error, eventError } = await deleteQuoteDB(quote.id);
    setDeletingQuote(false);
    setConfirmDelete(null);
    if (error) {
      setQuotes(previous);
      notify(errorText(error, t('Failed to delete quote')), 'error');
      return;
    }
    notify(
      eventError ? t('Quote deleted, but its date is still held in the calendar. Delete that event from the calendar.') : t('Quote deleted'),
      eventError ? 'error' : 'success',
    );
    onQuotesChanged?.();
  };

  const handleCreateGig = async (quote: Quote) => {
    if (creatingGig) return;
    setCreatingGig(true);
    const { data, error } = await gigFromAcceptedQuote(quote.id);
    setCreatingGig(false);
    if (error || !data) {
      // Review H1: the quote's "Not confirmed yet" turns red, with Try again.
      markQuoteConfirmFailed(quote.id);
      // An account deletion in the way (180) says so, in the app's words.
      notify(deletionRefusalMessage(error) ?? errorText(error, t('Could not confirm the gig')), 'error');
      return;
    }
    setQuotes(prev => prev.map(q => (q.id === quote.id ? { ...q, convertedToEventId: data.eventId, eventId: data.eventId } : q)));
    // H-1: the server did not confirm it (cancelled, say): never "Gig confirmed". A retry
    // cannot fix that, so the row offers Open gig.
    if (data.confirmed !== true) {
      markQuoteConfirmFailed(quote.id, 'open');
      setGigStep(quote.id, { eventId: data.eventId, confirmed: false, ...(data.reason ? { reason: data.reason } : {}) });
      notify(t('The gig was not confirmed. Open it to see why.'), 'error');
      onQuotesChanged?.();
      return;
    }
    clearQuoteConfirmFailed(quote.id);
    dropUndo(quote.id);
    setGigStep(quote.id, { eventId: data.eventId, confirmed: true });
    onGigChanged?.(data.eventId);
    notify(
      data.lineupError
        ? gigWithoutLineup(data.created)
        : data.inviteError
          ? t('The gig is confirmed, but its lineup wasn’t told. Open the gig to try again.')
        : data.created
          ? t('Gig created from the quote')
          : t('Gig confirmed'),
      data.lineupError || data.inviteError ? 'error' : 'success',
    );
    onQuotesChanged?.();
    // Come from Home: the gig opens over Home, and closes back to it. Else the quote stays beneath the gig.
    backHome(quote.id);
    onOpenEvent?.(data.eventId);
  };

  const handlePrepareContract = async (quote: Quote, gigId: string | null) => {
    const eventId = quote.convertedToEventId || gigId;
    // One is there: it opens, never a second one. Not read: Contracts looks again before it starts one.
    if (eventId && onOpenContract && (await eventContractState(eventId)).data) {
      setSelectedQuote(null);
      onOpenContract(eventId);
      return;
    }
    // What came in is said beside the sums agreed.
    let recorded: Record<string, unknown> | null = null;
    if (eventId) {
      try {
        const { data } = await getEventPrivate([eventId]);
        recorded = data[0]?.private ?? null;
      } catch {
        /* not said then */
      }
    }
    // 2.0: the contract says what the client accepted, not a change made meanwhile.
    let fromQuote: QuoteTerms;
    try {
      fromQuote = await acceptedTerms(quote, recorded);
    } catch {
      notify(t('Couldn’t read what the client accepted. Try again.'), 'error');
      return;
    }
    setSelectedQuote(null);
    onPrepareContract?.({
      eventId,
      eventName: quote.eventName || quote.eventTitle || '',
      clientName: quote.clientName || '',
      clientCompany: quote.clientCompany || '',
      clientEmail: quote.clientEmail || '',
      eventDate: quote.eventDate || '',
      // 12-20 #165: the fee, deposit, place and cancellation the client accepted.
      fromQuote,
    });
  };

  /** The quote as it is now; `gigToo`: its gig took the change. */
  const rereadQuote = async (id: string, gigToo: boolean) => {
    const { data } = await getQuote(id);
    if (data) {
      const now = dbQuoteToAppQuote(data, services) as MockQuote;
      replaceQuote(id, () => now);
      if (gigToo && now.convertedToEventId) onGigChanged?.(now.convertedToEventId);
    }
    onQuotesChanged?.();
  };

  const handleEditQuote = (quote: Quote) => {
    // Review #2: another quote's Edit while one is in the editor asks first.
    if (isCreating && editingQuote?.id !== quote.id && !nothingTyped()) {
      setFocusWhileEditing(quote as MockQuote);
      return;
    }
    setSelectedQuote(null);
    setEditingQuote(quote);
    // For now, just open creation wizard - in full implementation would pre-populate
    setIsCreating(true);
  };

  // 2.0: the button on a quote's row goes straight to its next step.
  /** Closed what Home opened: the page goes with it (walk L4). */
  const backHome = (id: string) => {
    if (fromHome.current !== id) return;
    fromHome.current = null;
    editorFromHome.current = null;
    onClose();
  };
  const takeStep = (q: MockQuote, turn: QuoteTurn) => {
    const share = (kind: QuoteMessageKind) => {
      setSharingAutoSend(false);
      setSharingKind(kind);
      setSharingQuote(q);
    };
    switch (turn.step) {
      case 'send':
        return share('sent');
      case 'update':
        return share('updated');
      case 'remind':
        return share('reminder');
      case 'renew':
        editorFromHome.current = fromHome.current;
        return handleEditQuote(q);
      case 'gig':
        // From Home: that quote on screen while its gig is made, never the list.
        if (fromHome.current === q.id) setSelectedQuote(q);
        return void handleCreateGig(q);
      case 'reply':
      case 'deposit':
      case 'balance':
        setStart({ quoteId: q.id, what: turn.step });
        return openQuote(q);
      default:
        return openQuote(q);
    }
  };
  takeStepRef.current = takeStep;

  const chartQuotes = activeQuotes.slice(0, 7);
  const kShort = (amount: number, currency?: string | null) =>
    `${currency ? currencySymbol(currency) : sym()}${localDecimal((amount / 1000).toFixed(1))}k`;
  const chartMax = Math.max(12000, ...chartQuotes.map(q => q.total));
  const CHART_ROWS = 8;

  const dayOf = (ymd?: string | null) => {
    const d = ymd ? parseLocalDate(ymd) : null;
    return d && !isNaN(d.getTime()) ? dateName(d, { month: 'short', day: 'numeric' }) : null;
  };
  /** One dot column per open quote: height = value, the lime mark = your turn, as in the list. `named`: each with its amount and its day (the Duo as a laptop). */
  const chart = (named: boolean) => (
    <>
          {chartQuotes.length === 0 ? (
            <p className="bw-body-sm text-muted-foreground py-6 text-center">{t('No pipeline data')}</p>
          ) : (
            <div className={cn('flex justify-around gap-2', !named && 'pt-6')}>
              {chartQuotes.map((quote, qi) => {
                const turn = quoteTurn(quote, signals?.[quote.id]);
                const yours = turn.group === 'turn';
                const lit = Math.max(2, Math.round(Math.min(1, quote.total / chartMax) * CHART_ROWS));
                const isActive = activeChartId === quote.id;
                return (
                  <button
                    type="button"
                    key={quote.id}
                    onClick={() => (named ? openQuote(quote) : setActiveChartId(isActive ? null : quote.id))}
                    aria-label={`${quote.eventTitle || quote.clientName}: ${quoteMoney(quote)}${yours ? ` · ${quoteStateText(turn.state, t)}` : ''}`}
                    className="relative flex flex-col gap-1 items-center cursor-pointer group"
                  >
                    <span
                      className={
                        named
                          ? 'mb-1 bw-label-sm whitespace-nowrap'
                          : 'absolute -top-6 left-1/2 -translate-x-1/2 h-5 px-1.5 rounded-full bg-surface-inverse text-surface-inverse-foreground bw-label-xs inline-flex items-center whitespace-nowrap pointer-events-none transition-opacity ' +
                            (isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')
                      }
                    >
                      {kShort(quote.total, quote.currency)}
                    </span>
                    {Array.from({ length: CHART_ROWS }).map((_, r) => {
                      const fromBottom = CHART_ROWS - 1 - r;
                      const on = fromBottom < lit;
                      return (
                        <span
                          key={`${r}-${on ? 'on' : 'off'}`}
                          className={'w-2.5 h-2.5 rounded-full block' + (on ? ' bw-dot-rise' : '')}
                          style={{
                            backgroundColor: on ? 'var(--dot-on)' : 'var(--dot-off)',
                            ['--d' as string]: `${250 + qi * 60 + fromBottom * 35}ms`,
                          }}
                        />
                      );
                    })}
                    <span className="mt-1 min-h-2 flex items-center gap-1.5 bw-label-sm text-muted-foreground whitespace-nowrap">
                      {yours && <span aria-hidden className="w-2 h-2 rounded-full shrink-0 bg-accent" />}
                      {named && (dayOf(quote.eventDate) ?? t('TBD'))}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
    </>
  );

  /* 2.0: what the open quotes are worth, in one calm line (what waits for you is first); the chart opens under it. */
  const worth = pipeline.length > 0 && !searching && (
          <section className="max-w-[760px] w-full mx-auto" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-expanded={chartOpen}
              aria-controls="quotes-chart"
              onClick={() => setChartOpen((v) => !v)}
              className="w-full min-h-11 flex items-center gap-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
            >
              {/* 12-20 #155: one total per currency, never dollars and euros added up. */}
              <span className="flex-1 min-w-0 flex flex-col gap-2" data-testid="quotes-pipeline">
                {pipeline.map((row) => (
                  <span key={row.currency} data-testid={`quotes-pipeline-${row.currency}`} className="flex items-baseline gap-x-2 gap-y-1 flex-wrap min-w-0 bw-label-sm text-muted-foreground">
                    <span>
                      {row.count === 1 ? t('{count} open quote', { count: row.count }) : t('{count} open quotes', { count: row.count })}
                    </span>
                    <span aria-hidden>·</span>
                    <span className="tabular-nums">{formatQuoteMoney(row.total, currencySymbol(row.currency), intlLocale())}</span>
                  </span>
                ))}
              </span>
              <ChevronDown className={'w-5 h-5 shrink-0 text-muted-foreground transition-transform' + (chartOpen ? ' rotate-180' : '')} aria-hidden />
            </button>
            {chartOpen && (
              <Card id="quotes-chart" data-testid="quotes-chart" className="mt-1 p-5 pt-4">
                {chart(false)}
              </Card>
            )}
          </section>
        );

  /** Not one quote, and the list was read: the first is the page's main button, at its foot. */
  const none = quotes.length === 0 && !(loadFailed && !realQuotes) && !(loading && !realQuotes);
  // Two columns with no quote open: the right one says how to go on (bw/StartPage.tsx).
  const side = useSideBySide();
  const resting = side && !selectedQuote && !isCreating;
  /** The first row's step is already the lime one. */
  const top = groupQuotes(shownQuotes, signals)[0];
  const limeRow = !!top && top.group !== 'closed' && !!quoteStepLabel(top.rows[0].turn, t);
  /** The Duo as a laptop: the upright half is read from a distance, so the total is big and nothing is folded. */
  const worthUpright = pipeline.length > 0 && !searching && (
    <section data-bw-display className="max-w-[728px] w-full mx-auto flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-col gap-3" data-testid="quotes-pipeline">
        {pipeline.map((row, i) => (
          <div key={row.currency} data-testid={`quotes-pipeline-${row.currency}`}>
            <MoneyHead
              title={row.count === 1 ? t('{count} open quote', { count: row.count }) : t('{count} open quotes', { count: row.count })}
              total={formatQuoteMoney(row.total, currencySymbol(row.currency), intlLocale())}
              rank={i === 0 ? 1 : 2}
            />
          </div>
        ))}
      </div>
      {chartQuotes.length > 0 && <Card data-testid="quotes-chart">{chart(true)}</Card>}
    </section>
  );

  return (
    <ExpandedCardWrapper
      backgroundColor="var(--bg)"
      onClose={onClose}
      origin={{ top: '40%', left: '3%', right: '58%', bottom: '42%' }}
    >
      <ExpandedTopBar
        title={t('Quotes')}
        onBack={onClose}
        // A quote open beside the list (iPad, Duo open) gives way to the new one:
        // the detail (z-120) would otherwise cover the wizard (z-100).
        actions={
          <>
            <AcademyHelpButton article="quotes-overview" />
            {quotes.length > 0 && (
              <IconButton
                label={t('Search quotes')}
                icon={<Search />}
                aria-expanded={searching}
                onClick={() => {
                  setSearching((v) => !v);
                  setQuery('');
                  setListFilter('all');
                }}
              />
            )}
            {!none && !resting && <IconButton label={t('New quote')} variant="filled" icon={<Plus />} onClick={startNewQuote} />}
          </>
        }
        display={laptop ? worthUpright : null}
      />

      <div
        className="@container bw-clear-deck-bar flex-1 flex flex-col gap-7 px-4 pt-2 max-w-[760px] w-full mx-auto bg-background text-foreground"
        style={{ paddingBottom: none ? 0 : 'calc(var(--safe-bottom) + 40px)' }}
        onClick={() => setActiveChartId(null)}
      >
        {searching && quotes.length > 0 && (
          <div className="flex flex-col gap-3 min-w-0">
            <SearchField value={query} onChange={setQuery} label={t('Search quotes')} placeholder={t('Client or event')} inline autoFocus />
            <SegmentedTabs<QuoteListFilter>
              label={t('Show quotes')}
              value={listFilter}
              onChange={setListFilter}
              tabs={[
                { value: 'all', label: t('All') },
                { value: 'sent', label: t('Sent') },
                { value: 'accepted', label: t('Accepted') },
              ]}
            />
          </div>
        )}

        {!laptop && worth}

        {/* 159: the quote a notification named is gone (or couldn't be read). */}
        {missingFocus && missingFocus.state !== 'checking' && (
          missingFocus.state === 'deleted' ? (
            <Card role="status" className="gap-3">
              <span className="bw-label-sm text-muted-foreground">{t('Quote')}</span>
              <p className="bw-body-md">{t('This quote was deleted.')}</p>
              <PillButton
                variant="outline"
                size="md"
                fullWidth={false}
                className="self-start"
                onClick={() => setMissingFocus(null)}
              >
                {t('See all quotes')}
              </PillButton>
            </Card>
          ) : (
            <LoadFailed message={t('Couldn’t open this quote')} onRetry={() => void checkMissing(missingFocus.id, frontKey ?? 0)} />
          )
        )}

          <SaidBeside.Provider value={resting && loadFailed && !realQuotes ? [t('Couldn’t load your quotes')] : []}>
          {/* Quotes made here before the list came: the rest isn't read yet. */}
          <NoMatch
            read={!!realQuotes || !(loading || loadFailed)}
            when={quotes.length > 0 && shownQuotes.length === 0}
            unread={loadFailed ? <LoadFailed message={t('Couldn’t load your quotes')} onRetry={onRetryLoad} retrying={loading} /> : <SkeletonRows />}
            query={query}
            onClear={() => setQuery('')}
            filter={listFilter === 'all' ? null : { name: listFilter === 'sent' ? t('Sent') : t('Accepted'), onClear: () => setListFilter('all') }}
          />
          {quotes.length === 0 && loadFailed && !realQuotes ? (
            // Never "No quotes yet" for a list that didn't load (audit of #754, M1).
            <LoadFailed message={t('Couldn’t load your quotes')} onRetry={onRetryLoad} retrying={loading} />
          ) : quotes.length === 0 ? (
            resting || (loading && !realQuotes) ? null : (
              <EmptyState title={t('No quotes yet')} data-testid="quotes-empty">{t('Create your first quote to get started.')}</EmptyState>
            )
          ) : shownQuotes.length === 0 ? null : (
            <QuoteGroups
              quotes={shownQuotes}
              signals={signals}
              money={quoteMoney}
              busy={creatingGig}
              openClosed={searching && (!!query.trim() || listFilter !== 'all')}
              openId={side && !isCreating && !beneath ? selectedQuote?.id : null}
              onOpen={openQuote}
              onStep={takeStep}
            />
          )}
          </SaidBeside.Provider>
          {resting && (
            <StartColumn
              testId="quotes-start"
              title={none ? t('No quotes yet') : t('Your quotes')}
              children={loadFailed && !realQuotes ? <LoadFailed message={t('Couldn’t load your quotes')} onRetry={onRetryLoad} retrying={loading} /> : undefined}
              line={none ? t('Create your first quote to get started.') : !(loadFailed && !realQuotes) && shownQuotes.length && !(loading && !realQuotes) ? t('Tap a quote to read it here.') : undefined}
              action={
                <PillButton variant={limeRow ? 'outline' : 'primary'} icon={<Plus className="w-5 h-5" />} onClick={startNewQuote}>
                  {t('New quote')}
                </PillButton>
              }
            />
          )}
          {none && !side && (
            <PageAction>
              <PillButton icon={<Plus className="w-5 h-5" />} onClick={startNewQuote}>
                {t('New quote')}
              </PillButton>
            </PageAction>
          )}
      </div>

      {/* Toasts and the screens a quote opens render at the top of the
          document: this card lives inside the home scroller, which keeps fixed
          layers on the leading page in iOS WebKit, and on the iPhone Duo they
          open on the trailing page (Figma "Duo · 06 Quotes"). */}
      {createPortal(
        <>
          {/* Inline feedback (used when no app-level toast is provided) */}
          <AnimatePresence>
            {inlineMessage && (
              <motion.div
                role={inlineMessage.type === 'error' ? 'alert' : 'status'}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                onClick={() => setInlineMessage(null)}
                className={
                  'bw-pane-leading-float fixed left-4 right-4 bw-status-clear-inset top-[max(var(--safe-top),16px)] z-[300] mx-auto max-w-md rounded-[16px] px-4 py-3 bw-body-sm font-medium cursor-pointer ' +
                  (inlineMessage.type === 'error'
                    ? 'bg-destructive-solid text-destructive-foreground'
                    : 'bg-surface-inverse text-surface-inverse-foreground')
                }
              >
                {inlineMessage.text}
              </motion.div>
            )}
          </AnimatePresence>

          {isSaving && (
            <div
              role="status"
              className="bw-pane-leading-center fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--safe-bottom)+24px)] z-[300] flex items-center gap-2 h-9 rounded-full bg-surface-inverse text-surface-inverse-foreground px-4 bw-label-sm"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              {t('Saving quote…')}
            </div>
          )}

          {/* Quote Creation Wizard */}
          <AnimatePresence>
            {isCreating && !beneath && (
              <QuoteCreationWizard
                // 12-20 #293: one editor per quote: another quote never reuses this one's fields.
                key={`quote-wizard-${editingQuote?.id ?? 'new'}-${wizardKey}`}
                onClose={() => {
                  // A copy never saved goes with its editor: there is no quote to go back to.
                  const back = editingQuote;
                  const copyGoes = !!back?.id && back.id === unsavedCopyRef.current;
                  discardUnsavedCopy();
                  setIsCreating(false);
                  setEditingQuote(null);
                  // 12-20 case 7: Cancel on an edit goes back to that quote.
                  if (back?.id && !copyGoes) setSelectedQuote(quotes.find((q) => q.id === back.id) ?? back);
                  // Home's button opened the editor itself: there is no quote page to go back to.
                  if (back?.id && editorFromHome.current === back.id) {
                    setSelectedQuote(null);
                    backHome(back.id);
                  }
                }}
                onDismiss={() => {
                  discardUnsavedCopy();
                  setIsCreating(false);
                  setEditingQuote(null);
                }}
                onCreate={handleCreateQuote}
                initialData={editingQuote || undefined}
                initialClientName={editingQuote?.clientName}
                discardRef={wizardDiscardRef}
                templateTasks={newQuoteTasks}
                onDraftTasks={setNewQuoteTasks}
                onForgetStart={() => setNewQuoteTasks(undefined)}
                // 352: the client is asked about the change (or had said yes already): the quote shows it.
                onChangeAsked={(id, saved) => {
                  const back = quotes.find((q) => q.id === id) ?? editingQuote;
                  setIsCreating(false);
                  setEditingQuote(null);
                  if (back) setSelectedQuote(back as MockQuote);
                  void rereadQuote(id, saved);
                }}
                // Case 145 (review M5): reloaded on the quote as saved now: the baseline moves with it.
                onReloaded={(fresh) => {
                  setEditingQuote(fresh as Quote);
                  setQuotes(prev => prev.map(q => (q.id === fresh.id ? ({ ...q, ...fresh } as MockQuote) : q)));
                }}
                // Answered while it is open here: the list says so even if the editor is closed without saving.
                onAnswerSeen={(fresh) => {
                  setQuotes(prev => prev.map(q => (q.id === fresh.id ? ({ ...q, ...fresh } as MockQuote) : q)));
                  onQuotesChanged?.();
                }}
                // A new quote saved through the app (onCreateNew) holds its
                // date with a tentative event; the bare create does not.
                holdsDate={!!onCreateNew}
              />
            )}
          </AnimatePresence>

          {/* 12-20 #293: a notification about a quote while one is in the editor. */}
          <UnsavedChangesSheet
            // Not over a gig opened since: it waits with the editor, for Back.
            open={!!focusWhileEditing && isCreating && !beneath}
            title={t('Open another quote?')}
            body={
              editingQuote?.quoteNumber
                ? t('You are editing {current}. Keep editing, or discard your changes and open {next}.', {
                    current: String(editingQuote.quoteNumber),
                    next: String(focusWhileEditing?.quoteNumber || t('the other quote')),
                  })
                : t('You are writing a new quote. Keep editing, or discard it and open {next}.', {
                    next: String(focusWhileEditing?.quoteNumber || t('the other quote')),
                  })
            }
            onKeepEditing={() => setFocusWhileEditing(null)}
            onDiscard={() => {
              const next = focusWhileEditing;
              setFocusWhileEditing(null);
              discardUnsavedCopy();
              // Review M2: a new quote discarded here keeps no draft on the device.
              wizardDiscardRef.current?.();
              setIsCreating(false);
              setEditingQuote(null);
              if (next) setSelectedQuote(quotes.find((x) => x.id === next.id) ?? next);
            }}
          />

          <UnsavedChangesSheet
            open={askCopy && isCreating && !beneath}
            title={t('Start a new quote?')}
            body={t('The copy {number} isn’t saved yet. Keep editing, or discard it and start a new quote.', { number: String(editingQuote?.quoteNumber ?? '') })}
            onKeepEditing={() => setAskCopy(false)}
            onDiscard={() => {
              setAskCopy(false);
              closeEditor();
              setWantsNew(true);
            }}
          />

          {/* Quote Detail Modal */}
          <AnimatePresence>
            {selectedQuote && !beneath && (
              <QuoteDetailModal
                quote={selectedQuote}
                start={start?.quoteId === selectedQuote.id ? start.what : undefined}
                onClose={() => {
                  setSelectedQuote(null);
                  backHome(selectedQuote.id);
                }}
                onEdit={handleEditQuote}
                onSend={handleSendQuote}
                onDuplicate={handleDuplicateQuote}
                onDelete={handleDeleteQuote}
                onSetOutcome={handleSetOutcome}
                answering={answering}
                gigStep={selectedQuote.status === 'ACCEPTED' ? answerSteps[selectedQuote.id]?.gig ?? null : null}
                onRetryGig={handleRetryGig}
                retryingGig={retryingGig}
                undoing={undoing}
                onUndoOutcome={
                  answerSteps[selectedQuote.id]?.undo && Date.now() < (answerSteps[selectedQuote.id]!.undoUntil ?? 0) && ['ACCEPTED', 'DECLINED'].includes(selectedQuote.status)
                    ? () => undoOutcome(selectedQuote.id, answerSteps[selectedQuote.id]!.undo!)
                    : undefined
                }
                onOpenBandSettings={onOpenBandSettings ? (then) => onOpenBandSettings(() => returnToQuote({ quote: selectedQuote, then })) : undefined}
                // The client opened, answered or wrote: the list and this quote follow.
                onClientStatus={(q, status, how) => void handleClientStatus(q, status, how)}
                newsKey={newsKey}
                onCreateGig={handleCreateGig}
                onOpenGig={(q, eventId) => {
                  const id = eventId || q.convertedToEventId || q.eventId;
                  if (!id) {
                    notify(t('Could not find the gig. Refresh and try again.'), 'error');
                    return;
                  }
                  onOpenEvent?.(id);
                }}
                onGigMoved={(eventId) => onGigChanged?.(eventId)}
                onQuoteChanged={(q) => void rereadQuote(q.id, true)}
                onReplaced={(q, eventId) => {
                  void rereadQuote(q.id, true);
                  if (eventId) onGigChanged?.(eventId);
                }}
                onDepositChanged={(q, eventId, confirmed) => {
                  dropUndo(q.id);
                  if (confirmed && eventId) setGigStep(q.id, { eventId, confirmed: true });
                  if (eventId) setQuotes(prev => prev.map(x => (x.id === q.id ? { ...x, convertedToEventId: eventId, eventId } : x)));
                  // 12-20 #308: the gig the deposit confirmed is on the calendar at once.
                  if (eventId) onGigChanged?.(eventId);
                  onQuotesChanged?.();
                }}
                creatingGig={creatingGig}
                onPrepareContract={onPrepareContract ? handlePrepareContract : undefined}
                notify={(text, tone) => notify(text, tone === 'error' ? 'error' : 'success')}
                onSent={(q) => {
                  setQuotes(prev => prev.map(x => (x.id === q.id ? { ...x, status: q.status as QuoteStatus, sentAt: new Date().toISOString() } : x)));
                  setSelectedQuote(prev => (prev && prev.id === q.id ? { ...prev, status: q.status } : prev));
                  onQuotesChanged?.();
                }}
              />
            )}
          </AnimatePresence>

          {/* Quote Share Modal */}
          <AnimatePresence>
            {sharingQuote && (
              <QuoteShareModal
                members={selectedBand?.members}
                isOpen={!!sharingQuote}
                onClose={() => {
                  setSharingQuote(null);
                  setSharingAutoSend(false);
                  setSharingKind('sent');
                  if (!selectedQuote && !isCreating && sharingQuote.id) backHome(sharingQuote.id);
                }}
                quote={sharingQuote}
                kind={sharingKind}
                autoSendEmail={sharingAutoSend}
                onChangeRecipient={() => handleEditQuote(sharingQuote as Quote)}
                onAskClient={(id) => {
                  const q = quotes.find((x) => x.id === id);
                  if (!q) return;
                  askWhenOpen(id);
                  openQuote(q);
                }}
                bandId={currentBandId || bandId || 'default'}
                bandName={selectedBand?.name || 'Band'}
                onOpenBandSettings={onOpenBandSettings ? () => onOpenBandSettings() : undefined}
                onSent={(id, status) => {
                  const sentAt = new Date().toISOString();
                  // F5: the open quote too, which stays beneath after "Save & share": it went on saying "Not sent yet".
                  setQuoteStatus(id, { status, sentAt });
                  setSharingQuote(prev => (prev && prev.id === id ? { ...prev, status, sentAt } : prev));
                  onQuotesChanged?.();
                }}
              />
            )}
          </AnimatePresence>

          <DeleteQuoteSheet
            quote={confirmDelete}
            deleting={deletingQuote}
            onCancel={() => !deletingQuote && setConfirmDelete(null)}
            onConfirm={() => void deleteConfirmed()}
            onOpenGig={onOpenEvent ? (eventId) => {
              setConfirmDelete(null);
              onOpenEvent(eventId);
            } : undefined}
          />
        </>,
        document.body,
      )}
    </ExpandedCardWrapper>
  );
};
