import { keptRead } from '@/lib/offline/keptCopy';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { useFormBandName } from '@/app/components/bw/FormTitle';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { useSystemBack } from '@/lib/backStack';
import { besideList, paneMotion, useHubWaits, waitsUnder, useRestingId, useRestingTouch } from '@/lib/restingPane';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { Capacitor } from '@capacitor/core';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  FileText,
  Send,
  MoreHorizontal,
  Eye,
  Download,
  Trash2,
  Loader2,
  ScrollText,
  FileSignature,
  RefreshCw,
  Pencil,
  Sparkles,
  Link,
  Copy,
  Check,
  Paperclip,
  AlertTriangle,
  ChevronRight,
  ChevronDown,
} from '@/app/components/icons';
import { StatusDot, type StatusTone } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { parseLocalDate } from '@/lib/dates';
import { shareLink, openFile } from '@/lib/nativeFiles';
import { showAppToast } from '@/lib/appToast';
import { openSongResource } from '@/lib/services/songFiles';
import {
  changedAfterSending,
  contractOfGig,
  contractStateOf,
  contractStateText,
  contractClient,
  gigFill,
  gigOnNight,
  gigWithClient,
  gigMovedTo,
  withGigHours,
  moveDateInTextChecked,
  relinkGig,
  riderOfGig,
  type GigDate,
  type GigFill,
  type QuoteTerms,
} from '@/lib/contractForm';
import { ContractSendSheet, type SendCheck } from '@/app/components/contracts/ContractSendSheet';
import { ContractGigPicker, type UnfinishedDraft } from '@/app/components/contracts/ContractGigPicker';
import { ChangedCard, GetsCard, changeWords, getsLine, moneyWords, whatClientGets } from '@/app/components/contracts/ContractGets';
import { useGigNow } from '@/app/components/contracts/useGigNow';
import { placeIn } from '@/lib/contractPlace';
import { dropOver, keepOver, readOver } from '@/lib/contractOver';
import { apartIn, factsOfDocument, factsOfGig, gigChanges, olderDateIn, otherFeeIn, placeLine, placeNamed, relinkOver, saysAmount, saysDeposit, saysPlace, sameMoney, stillAsksPaid, termsAt, updateDraft, withPlace, type WrittenOver } from '@/lib/contractFacts';
import { ContractPaper, ContractProgress, factsOf, nextStep, statusWords } from '@/app/components/contracts/ContractDocument';
import { quoteTermsByGig } from '@/lib/services/contractStart';
import { apartText } from '@/lib/services/quoteVersion';
import { useFocusTrap } from '@/lib/focusTrap';
import { usePaneFocus } from '@/lib/paneFocus';
import { useRailLayout } from '@/lib/deviceRegions';
import { getEventStage, getEventTimes, riderShareLink } from '@/lib/services/eventStage';
import { getBandStage } from '@/lib/services/bandStage';
import { riderDocumentStage } from '@/lib/bandRider';
import type { StageData } from '@/lib/stagePlot';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import {
  STATUS_LABEL,
  buildContractPdfReady,
  contractFileName,
  createContract,
  deleteContract,
  effectiveStatus,
  waitsForSignature,
  fetchBandName,
  formatContractDate,
  isRider,
  gigPlayed,
  riderDone,
  isValidEmail,
  linkedGig,
  linkedGigDates,
  listContracts,
  listLinkableEvents,
  saveContractEdits,
  standardTerms,
  type LinkableEvent,
  markContractSent,
  fetchContract,
  checkContractSend,
  contractShareLink,
  sendContractEmail,
  markContractSigned,
  markRiderSent,
  updateContract,
  ContractChangedError,
  sameDocument,
  removeSignedCopy,
  saveSignedCopy,
  signedCopyType,
  SIGNED_COPY_MAX_BYTES,
  type Contract,
  type ContractStatus,
} from '@/lib/services/contracts';
import type { StageUnits } from '@/lib/stageUnits';
import { planLimitHit } from '@/lib/planLimit';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { ScreenHeader, IconButton, SearchField, BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import { FilterRow } from '@/app/components/bw/FilterRow';
import { useT, intlLocale, getLocale, dateName, type Locale } from '@/lib/i18n';
import { newUuid } from '@/lib/uuid';
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { fetchBandPlan } from '@/lib/usePlan';
import { bandWithFooter } from '@/lib/planText';
import { notePlanUse } from '@/lib/planNudge';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { useLeavesForNotice } from '@/app/nav/useLeavesWithList';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { isRefusal, useSaveAction } from '@/lib/saveAction';
import { clearFormDraft, formDraftKey, keepFormDraft, listFormDraftKeys, moveFormDraft, readFormDraft, useFormDraft, writeFormDraft } from '@/lib/formDraft';
import { useToastClear } from '@/app/hooks/useToastClear';
import { EmptyState, NoMatch, SkeletonRows } from '@/app/components/ui/EmptyState';
import { pickerAccept } from '@/lib/filePick';

/** Opens the new-contract form filled from an accepted quote (migration 099). */
export interface ContractPrefill {
  eventId: string | null;
  eventName: string;
  /** The person, and their company when there is one: the contract is with it (contractClient). */
  clientName: string;
  clientCompany?: string;
  clientEmail: string;
  eventDate: string;
  notes?: string;
  /** 12-20 #165: from an accepted quote, its fee, deposit, date and place and cancellation. */
  fromQuote?: QuoteTerms;
}

interface ContractsViewProps {
  onBack: () => void;
  bandId: string;
  prefill?: ContractPrefill | null;
  /** 12-20 #169: opened from a gig that has its contract: that contract opens. */
  openForEvent?: string | null;
  /** "Ask the client about the change": the quote opens with the question ready. */
  onAskClient?: (quoteId: string) => void;
  /** The band's stage units (stageUnitsFor): the standard rider text and the PDF's stage size. */
  stageUnits?: StageUnits;
}

/** Out and not signed yet waits: an empty dot, read or not (the words say which). */
const STATUS_DOT: Record<ContractStatus, StatusTone> = { draft: 'off', sent: 'wait', viewed: 'wait', signed: 'yes', expired: 'no' };

/**
 * Status label for display (the status itself stays the stored value).
 * Riders never show "seen": one sent as a PDF can't tell, so it stays Sent.
 */
const useStatusLabel = (rider = false) => {
  const t = useT();
  return useCallback(
    (status: ContractStatus): string => {
      const labels: Record<ContractStatus, string> = {
        draft: t('Draft'),
        sent: t('Sent'),
        viewed: rider ? t('Sent') : t('Viewed'),
        signed: t('Signed'),
        expired: t('Expired'),
      };
      return labels[status] ?? STATUS_LABEL[status] ?? status;
    },
    [t, rider],
  );
};

/** Dec 22: where it stands in words ("Viewed Nov 14 · not signed yet"), the dot beside them. 12-20 #168: edited after it went out, it says so. */
const StatusLine: React.FC<{ contract: Contract; status: ContractStatus; words: string }> = ({ contract, status, words }) => (
  <span className="flex items-baseline gap-2 bw-label-xs text-muted-foreground" data-testid="doc-status">
    <StatusDot tone={changedAfterSending(contract) ? 'wait' : STATUS_DOT[status] ?? 'off'} className="self-center" />
    <span className="min-w-0 [overflow-wrap:anywhere]">{words}</span>
  </span>
);

/** Info row on the dark sheet. */
const SheetInfo: React.FC<{ label: string; children: React.ReactNode; className?: string; light?: boolean }> = ({ label, children, className, light }) => (
  <div className={cn('flex flex-col gap-1 p-4 rounded-[16px] min-w-0', light ? 'bg-card text-card-foreground' : 'bg-sheet-foreground/[0.08]', className)}>
    <p className={cn('bw-label-sm', light ? 'text-muted-foreground' : 'text-sheet-foreground/70')}>{label}</p>
    <div className="bw-body-lg [overflow-wrap:anywhere]">{children}</div>
  </div>
);

/** Outline button readable on the dark sheet. */
const SHEET_OUTLINE = 'border-sheet-foreground text-sheet-foreground';
/** Review H2: a pill whose label may wrap to two lines (it grows, never overflows). */
const WRAP = 'min-w-0 h-auto min-h-14 py-3 whitespace-normal leading-tight text-center';
const WRAP_MD = 'min-w-0 h-auto min-h-11 py-2 whitespace-normal leading-tight text-center';

const TABS = ['All', 'Contracts', 'Riders'] as const;

type DocPlace = 'turn' | 'waiting' | 'done';
const PLACES: DocPlace[] = ['turn', 'waiting', 'done'];

const sameText = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

type BusyKind = 'download' | 'sign' | 'delete' | 'link' | 'version';

/** What the new / edit document form holds (its draft on the device, Dec 20 feedback 164). */
interface DocForm {
  type: 'contract' | 'rider';
  title: string;
  eventName: string;
  clientName: string;
  clientEmail: string;
  eventDate: string;
  validUntil: string;
  notes: string;
  eventId: string | null;
}
const EMPTY_FORM: DocForm = {
  type: 'contract',
  title: '',
  eventName: '',
  clientName: '',
  clientEmail: '',
  eventDate: '',
  validUntil: '',
  notes: '',
  eventId: null,
};
/** Where the draft of a gig's new document is kept. "Prepare contract" on its quote is the same document. */
const slotOfGig = (type: DocForm['type'], eventId: string) => `${type === 'rider' ? 'rider' : 'quote'}-${eventId}`;
const textId = 'contract-notes';
/** The end of that place for another contract of a gig that has one. */
const AGAIN = '-again';
/** A new document's draft, not an existing document's. */
const NEW_SLOT = /^(new|nogig|rider|other|quote-.+|rider-.+)$/;
const FORM_KEYS = Object.keys(EMPTY_FORM) as Array<keyof DocForm>;
const sameForm = (a: DocForm, b: DocForm) => FORM_KEYS.every((k) => (a[k] ?? null) === (b[k] ?? null));
/** The draft on the device, with the form it was typed over: a document that changed since is never replaced by it unasked (audit of #754, M5). */
/** `terms`: what the accepted quote agreed, when the document starts from one. */
type DocDraft = DocForm & { base?: DocForm; behind?: OfferedDraft; terms?: QuoteTerms | null; /** The text was written without `terms`. */ apart?: boolean; /** What the gig said when it was written. */ over?: WrittenOver | null; /** A new document's own id, the same at every try. */ rowId?: string };
type OfferedDraft = { value: DocDraft; savedAt: string };
/** `front` with the draft that waited before it kept behind it: a new one never takes an older one away. */
const inFront = (front: DocDraft, older: OfferedDraft | null | undefined): DocDraft =>
  older && !sameForm(front, older.value) ? { ...front, behind: older } : { ...front, behind: older?.value.behind };
/** What the gig said, from a draft kept before the app wrote it down: what the form opened with. */
const baseFacts = (base: DocForm): WrittenOver => ({ date: base.eventDate, client: base.clientName, email: base.clientEmail, ...(placeNamed(base.notes) ? { venue: placeNamed(base.notes) } : {}) });
/** Never gone to the client: the only documents the app offers to rewrite. */
const neverSent = (c: Contract): boolean => !isRider(c) && c.status === 'draft' && !c.sent_at;
const formOf = (c: Contract): DocForm => ({
  type: isRider(c) ? 'rider' : 'contract',
  title: c.title,
  eventName: c.event_name ?? '',
  clientName: c.client_name ?? '',
  clientEmail: c.client_email ?? '',
  eventDate: c.event_date?.slice(0, 10) ?? '',
  validUntil: c.expires_at?.slice(0, 10) ?? '',
  notes: c.content ?? '',
  eventId: c.event_id ?? null,
});

/**
 * One screen per band: with the band switched while it is open, nothing of the first one stays or
 * lands late under the other (its documents, client names, an answer still on its way). What it was
 * opened with (a quote, a gig) was the first band's too.
 */
export const ContractsView: React.FC<ContractsViewProps> = ({ prefill, openForEvent, ...props }) => {
  const openedWith = React.useRef({ band: props.bandId as string | null, prefill, openForEvent });
  if (openedWith.current.prefill !== prefill || openedWith.current.openForEvent !== openForEvent) openedWith.current = { band: props.bandId, prefill, openForEvent };
  else if (openedWith.current.band !== props.bandId) openedWith.current.band = null;
  const own = openedWith.current.band !== null;
  return <BandContracts key={props.bandId} {...props} prefill={own ? prefill : null} openForEvent={own ? openForEvent : null} />;
};

const BandContracts: React.FC<ContractsViewProps> = ({ onBack, bandId, prefill, openForEvent, stageUnits = 'metric', onAskClient }) => {
  const t = useT();
  const formBand = useFormBandName();
  const docStatusLabel = useStatusLabel();
  const riderStatusLabel = useStatusLabel(true);
  const statusLabel = (status: ContractStatus, c?: Contract | null) =>
    c && changedAfterSending(c) ? t('Changed since you sent it') : c && isRider(c) ? riderStatusLabel(status) : c && status === 'signed' ? t('Marked as signed') : docStatusLabel(status);
  const tabLabel = (tab: typeof TABS[number]) => (tab === 'All' ? t('All') : tab === 'Contracts' ? t('Contracts') : t('Riders'));
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** A rider's link went out but its Sent status couldn't be saved: "Mark as sent" saves it (block 6 D drawing). */
  const [notMarked, setNotMarked] = useState<{ contract: Contract; message: string } | null>(null);
  const [busy, setBusy] = useState<{ id: string; kind: BusyKind } | null>(null);
  const [bandName, setBandName] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTab, setSelectedTab] = useState<typeof TABS[number]>('All');
  /** The document whose ··· is open. */
  const [menuFor, setMenuFor] = useState<Contract | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  /** Dec 22: a new document starts from its gig. Open under the form too: Back from the form returns here. */
  const [picking, setPicking] = useState<'contract' | 'rider' | null>(null);
  /** What opened the form from the picker (a gig's id, a draft's slot): the focus goes back to it. */
  const [pickedId, setPickedId] = useState<string | null>(null);
  /** Opened for a gig whose accepted quote is still being read. */
  const [preparing, setPreparing] = useState(false);
  const stopPreparing = React.useRef<() => void>(() => {});
  useSystemBack(preparing, () => stopPreparing.current());
  /** The new document: its closed "Details", its text being written, and what is missing once Send was tapped. */
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [missingShown, setMissingShown] = useState(false);
  /** Opened from a gig whose quotes could not be read: said, with Try again (the gig's id). */
  const [quoteUnread, setQuoteUnread] = useState<string | null>(null);
  const [rereading, setRereading] = useState(false);
  /** The text was written without the quote's terms as they are now: said by them. */
  const [termsApart, setTermsApart] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);

  // Create form state
  const [formType, setFormType] = useState<'contract' | 'rider'>('contract');
  const [formTitle, setFormTitle] = useState('');
  const [formEventName, setFormEventName] = useState('');
  const [formClientName, setFormClientName] = useState('');
  const [formClientEmail, setFormClientEmail] = useState('');
  const [formEventDate, setFormEventDate] = useState('');
  const [formValidUntil, setFormValidUntil] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formEventId, setFormEventId] = useState<string | null>(null);
  /** The form as it was opened (empty, the document, the quote's prefill): changes are measured against it. */
  const [formBase, setFormBase] = useState<DocForm>(EMPTY_FORM);
  /** Whose draft the form keeps: 'new', the document's id, or the quote's gig. */
  const [draftSlot, setDraftSlot] = useState<string | null>(null);
  /** Set when the form edits an existing document. */
  const [editingId, setEditingId] = useState<string | null>(null);
  /** The document as the form was opened on it: the only version Save writes over. */
  const editingRow = React.useRef<Contract | null>(null);
  /** Someone changed the document while it was being edited: the row as it is now. */
  const [conflict, setConflict] = useState<Contract | null>(null);
  /** A draft from before the document changed: offered, never put in the form unasked. */
  const [offeredDraft, setOfferedDraft] = useState<OfferedDraft | null>(null);
  const [linkableEvents, setLinkableEvents] = useState<LinkableEvent[]>([]);
  // Dec 20 feedback 172: the gigs not loaded is said, with Try again, not a vanished choice.
  const [eventsFailed, setEventsFailed] = useState(false);
  const [eventsAttempt, setEventsAttempt] = useState(0);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  /** Each gig's accepted quote, as contract terms. */
  const [gigTerms, setGigTerms] = useState<Record<string, QuoteTerms>>({});
  const [pendingDelete, setPendingDelete] = useState<Contract | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Send to client sheet (12-20 #167: ContractSendSheet).
  const [sendingId, setSendingId] = useState<string | null>(null);
  /** 12-20 #162: what the linked gig (or the quote) wrote into the form, to replace when another gig is picked. */
  const [gigFilled, setGigFilled] = useState<GigFill | null>(null);
  /** 12-20 #165: the accepted quote's terms the new contract starts from. */
  const [quoteTerms, setQuoteTerms] = useState<QuoteTerms | null>(null);
  /** What the gig said when the form's text was written: what changed since is told from it. */
  const [writtenOver, setWrittenOver] = useState<WrittenOver | null>(null);
  /** Asked before a rewrite takes the place of words the person typed. */
  const [confirmRewrite, setConfirmRewrite] = useState(false);
  /** Send was tapped with nothing to read: said by the text. */
  const [textMissing, setTextMissing] = useState(false);
  /** Made here, so a second save after a lost answer finds the first instead of making another document. */
  const rowId = React.useRef(newUuid());
  /** "Keep it as it is" is on the device, not in the state: this shows it. */
  const [, setKeptTick] = useState(0);
  /** 12-20 #170: the linked gigs' dates (gig id → date). */
  const [gigDates, setGigDates] = useState<Record<string, GigDate>>({});
  /** 12-20 #166: the signed copy being attached (contract id). */
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const attachInput = React.useRef<HTMLInputElement>(null);
  const attachFor = React.useRef<Contract | null>(null);
  /** Review H1: a signed contract's gig moved; asked before it goes back to Draft. */
  const [confirmFollow, setConfirmFollow] = useState<{ contract: Contract; date: string } | null>(null);
  /** The rows as they are now, for an Undo tapped later. */
  const latest = React.useRef<Contract[]>([]);
  latest.current = contracts;

  const now = new Date();
  /** With the hours of its gig: past midnight a show still on isn't over. */
  const timed = (c: Contract): Contract => withGigHours(c, gigDates);
  /** A gig's date on its chip: with no year when it is this season's, so its name has the room. */
  const chipDay = (iso: string) => {
    const day = parseLocalDate(iso.slice(0, 10));
    return Math.abs(day.getTime() - Date.now()) < 183 * 86_400_000 ? dateName(day, { month: 'short', day: 'numeric' }) : formatContractDate(iso, intlLocale());
  };
  // Dec 20 feedback 164: a long form keeps a draft on this device (Back, a
  // reload, the app closed); reopening the same document brings it back.
  const userId = useOptionalAuth()?.user?.id;
  const draftKeyFor = (slot: string | null) => formDraftKey('contract', userId, bandId, slot);
  /** Where a draft from before the document changed waits, until it is opened or discarded. */
  const olderDraftKeyFor = (slot: string | null) => formDraftKey('contract', userId, bandId, slot, 'older');
  /** What the gig said when a saved contract was written, kept on this device. */
  const overOf = (c: Contract) => readOver(userId, bandId, c);
  /** Without it, only what the document itself says: its date, and the place its text names. */
  const overOrText = (c: Contract): WrittenOver => overOf(c) ?? { gig: c.event_id, date: c.event_date?.slice(0, 10) ?? '', ...(placeNamed(c.content ?? '') ? { venue: placeNamed(c.content ?? '') } : {}) };
  /** #170, but a date the band already chose to keep, or wrote over this one of the gig, isn't said again. */
  const movedTo = (c: Contract): string | null => {
    const moved = gigMovedTo(c, gigDates);
    return moved && neverSent(c) && overOf(c)?.date === moved ? null : moved;
  };

  const q = searchQuery.trim().toLowerCase();
  // The documents that are done, unfolded by hand.
  const [doneShown, setDoneShown] = useState(false);
  const filteredContracts = contracts.filter((contract) => {
    const matchesSearch =
      contract.title.toLowerCase().includes(q) ||
      (contract.event_name ?? '').toLowerCase().includes(q) ||
      (contract.client_name ?? '').toLowerCase().includes(q);
    const matchesTab =
      selectedTab === 'All' ||
      (selectedTab === 'Contracts' && !isRider(contract)) ||
      (selectedTab === 'Riders' && isRider(contract));
    return matchesSearch && matchesTab;
  });

  /** Whose turn it is with each document: to send or put right, waiting for the client, done (signed, or a rider that went out or whose gig was played). */
  const placeOf = (c: Contract): DocPlace => {
    const status = effectiveStatus(timed(c), now);
    if (!movedTo(c) && riderDone(timed(c), now)) return 'done';
    if (movedTo(c) || (status !== 'signed' && (status === 'draft' || status === 'expired' || changedAfterSending(c)))) return 'turn';
    return waitsForSignature(timed(c), now) ? 'waiting' : 'done';
  };

  const hubShell = useHubShell();
  const twoUp = hubShell === 'rail' || hubShell === 'book';
  const waits = useHubWaits('contracts');
  /** Two columns: a document is always beside the list (restingPane.ts), the first that waits for the band, or for the client. */
  const beside = hubShell === 'rail' || hubShell === 'book';
  const restingId = useRestingId({
    on: beside && !loading,
    open: viewingId,
    ids: contracts.map((c) => c.id),
    first: PLACES.flatMap((place) => filteredContracts.filter((c) => placeOf(c) === place))[0]?.id,
    scope: `${bandId} ${selectedTab}`,
  });
  useRestingTouch(!!restingId, () => setViewingId(restingId));
  // Back on this page after something opened over it: the same document, on the same tab and search.
  useLeftOpen('contracts', 'document', viewingId, setViewingId, { scope: bandId });
  useLeftOpen('contracts', 'tab', selectedTab, setSelectedTab, { inList: true });
  useLeftOpen('contracts', 'search', searchQuery, setSearchQuery, { inList: true });
  useLeftOpen('contracts', 'done', doneShown, setDoneShown, { inList: true });
  const shownId = restingId ?? viewingId;
  const viewingContract = contracts.find((c) => c.id === shownId) ?? null;
  const sendingContract = contracts.find((c) => c.id === sendingId) ?? null;
  /** The row marked as open: what stands beside the list, none while a new one is started there. */
  const litId = showCreateModal ? editingId : picking || preparing ? null : shownId;

  /** The gig of the document in front, as it is now. */
  const inFrontOf = sendingContract ?? (showCreateModal ? null : viewingContract);
  const gigNow = useGigNow(
    bandId,
    sendingContract || !showCreateModal ? (inFrontOf && !isRider(inFrontOf) && inFrontOf.status !== 'signed' ? inFrontOf.event_id ?? null : null) : formType === 'contract' ? formEventId : null,
    sendingContract ? `send:${sendingContract.id}` : showCreateModal ? `form:${editingId ?? draftSlot ?? ''}` : viewingContract ? `view:${viewingContract.id}` : null,
  );
  const listedGig = linkableEvents.find((e) => e.id === formEventId) ?? null;
  const formGigNow = (gigNow && gigNow.id === formEventId ? gigNow.gig : null) ?? listedGig;
  const formGig = formGigNow && gigOnNight(formGigNow, formEventDate);
  /** "Keep this date" was chosen on this document for the day its gig has now: that isn't asked again, nor put in. Another date or gig picked here ends it, as saving does. */
  const keptDate = (() => {
    const row = editingId ? editingRow.current : null;
    const own = row?.event_date?.slice(0, 10);
    return !!own && row!.event_id === formEventId && formEventDate === own && !!row!.gig_date_kept && row!.gig_date_kept.slice(0, 10) === formGig?.event_date?.slice(0, 10) ? own : null;
  })();
  const liveFacts = formGig ? { ...factsOfGig(formGig, gigNow && gigNow.id === formEventId ? gigNow.terms : undefined), ...(keptDate ? { date: keptDate } : {}) } : null;

  const setForm = (f: DocForm) => {
    setFormType(f.type === 'rider' ? 'rider' : 'contract');
    setFormTitle(f.title ?? '');
    setFormEventName(f.eventName ?? '');
    setFormClientName(f.clientName ?? '');
    setFormClientEmail(f.clientEmail ?? '');
    setFormEventDate(f.eventDate ?? '');
    setFormValidUntil(f.validUntil ?? '');
    setFormNotes(f.notes ?? '');
    setFormEventId(f.eventId ?? null);
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setFormBase(EMPTY_FORM);
    setEditingId(null);
    editingRow.current = null;
    setConflict(null);
    setOfferedDraft(null);
    setGigFilled(null);
    setQuoteTerms(null);
    setDetailsOpen(false);
    setWriting(false);
    setMissingShown(false);
    setQuoteUnread(null);
    setTermsApart(false);
    setWrittenOver(null);
    setConfirmRewrite(false);
    setTextMissing(false);
    rowId.current = newUuid();
  };

  const otherDateWords = (date: string) => t('The text still says {date}, not the gig’s date. Change it before you send.', { date: formatContractDate(date, intlLocale()) });
  const changesTitle = (over: WrittenOver | null) =>
    over?.client !== undefined && !over.relinked ? t('The gig changed since this text was written.') : t('This contract doesn’t match its gig.');
  /** New, or never gone to the client. A sent one is the client's, as it went. */
  const canRewrite = () => !editingRow.current || neverSent(editingRow.current);
  /** Opens the form on `loaded`, or on its draft when one was kept of this same version. */
  const openForm = (slot: string, loaded: DocForm) => {
    setFormBase(loaded);
    setDraftSlot(slot);
    const key = draftKeyFor(slot);
    const olderKey = olderDraftKeyFor(slot);
    const draft = readFormDraft<DocDraft>(key);
    // A draft from an earlier version of the app doesn't say what it was typed over.
    const sameVersion = !!draft && (slot === 'new' || (!!draft.value.base && sameForm(draft.value.base, loaded)));
    setForm(draft && sameVersion ? { ...EMPTY_FORM, ...draft.value } : loaded);
    // Said again each time the text comes back, not only the first.
    setTermsApart(sameVersion && !!draft?.value.apart);
    if (draft && sameVersion && draft.value.over) setWrittenOver(draft.value.over);
    if (draft && sameVersion && draft.value.rowId) rowId.current = draft.value.rowId;
    // Kept apart, so what is typed in this version never takes its place on the device.
    if (key && olderKey && draft && !sameVersion) {
      if (sameForm({ ...EMPTY_FORM, ...draft.value }, loaded)) clearFormDraft(key);
      else {
        const older = readFormDraft<DocDraft>(olderKey);
        // One waits there already: both are kept, the newer in front. Storage full or blocked: the
        // draft's own place is freed first, then it is kept (in memory at worst).
        if (older || !moveFormDraft(key, olderKey)) {
          clearFormDraft(key);
          writeFormDraft(olderKey, inFront(draft.value, older), draft.savedAt);
        }
      }
    }
    setOfferedDraft(readFormDraft<DocDraft>(olderKey));
    persist.reset();
    setShowCreateModal(true);
  };

  const startPicking = () => {
    // An open document sheet would cover the new document's screen.
    setViewingId(null);
    setPickedId(null);
    setPicking(selectedTab === 'Riders' ? 'rider' : 'contract');
  };
  /** Two pages side by side: the list can be tapped with a document still being written, which asks first. */
  const leaveForm = (then: () => void) => {
    if (preparing) stopPreparing.current();
    if (!showCreateModal) then();
    else
      formGuard.leave(() => {
        closeForm();
        then();
      });
  };
  const openCreate = () => leaveForm(startPicking);

  const kindTitle = (type: DocForm['type']) => (type === 'rider' ? t('Technical rider') : t('Performance agreement'));
  /** The page for a new document, filled with what the app knows: the gig, then its quote's terms or the standard ones. */
  const startNew = (slot: string, type: DocForm['type'], eventId: string | null, fill: GigFill, terms: QuoteTerms | null, text?: string, venue?: string | null) => {
    resetForm();
    // The quote keeps the date and place it was accepted with; the contract is for the gig as it is now.
    const at = terms ? termsAt(terms, { date: fill.eventDate, venue: venue ?? '' }) : null;
    if (at) setQuoteTerms(at);
    setGigFilled(fill);
    const notes = text ?? at?.notes ?? standardTerms(type, getLocale(), stageUnits);
    setWriting(!notes);
    if (eventId && type === 'contract') {
      const place = venue === undefined ? placeNamed(notes) || undefined : venue ?? '';
      setWrittenOver({ date: fill.eventDate, client: fill.clientName, email: fill.clientEmail, ...(place === undefined ? {} : { venue: place }), ...(at ? { fee: at.fee, deposit: at.deposit } : {}) });
    }
    openForm(slot, { ...EMPTY_FORM, type, eventId, ...fill, notes });
  };
  const pickGig = (gig: LinkableEvent) => {
    const type = picking ?? 'contract';
    const own = type === 'rider' ? riderOfGig(contracts, gig.id) : contractOfGig(contracts, gig.id);
    if (own) {
      setPicking(null);
      handleView(own);
      return;
    }
    setPickedId(gig.id);
    startNew(slotOfGig(type, gig.id), type, gig.id, gigFill(gig, kindTitle(type)), type === 'contract' ? gigTerms[gig.id] ?? null : null, undefined, gig.venue_name);
  };
  /** On purpose, from the contract the gig has: that one was turned down, ran out, or the gig needs a second. */
  const startAnother = (contract: Contract) => {
    const gigId = contract.event_id;
    if (!gigId) return;
    leaveForm(() => {
      setViewingId(null);
      setPicking(null);
      setActionError(null);
      let alive = true;
      setPreparing(true);
      stopPreparing.current = () => {
        alive = false;
        setPreparing(false);
      };
      void Promise.all([linkedGig(gigId), quoteTermsByGig(bandId).then((all) => all[gigId] ?? null, () => undefined)]).then(([gig, terms]) => {
        if (!alive) return;
        setPreparing(false);
        const fill = gigFill(
          gig ? gigWithClient(gig, terms) : { title: contract.event_name ?? '', event_date: contract.event_date ?? null, client_name: contract.client_name ?? null, client_email: contract.client_email ?? null, venue_name: null },
          t('Performance agreement'),
        );
        const nth = latest.current.filter((c) => c.event_id === gigId && !isRider(c)).length + 1;
        startNew(`${slotOfGig('contract', gigId)}${AGAIN}`, 'contract', gigId, { ...fill, title: `${fill.title} · ${nth}` }, terms ?? null, terms === undefined ? '' : undefined, gig ? gig.venue_name : undefined);
        if (terms === undefined) setQuoteUnread(gigId);
      });
    });
  };
  const pickNoGig = () => {
    const type = picking ?? 'contract';
    const slot = type === 'rider' ? 'rider' : 'nogig';
    setPickedId(slot);
    startNew(slot, type, null, gigFill(null, kindTitle(type)), null);
  };
  const pickBlank = () => {
    setPickedId('other');
    startNew('other', 'contract', null, { ...gigFill(null, ''), title: '' }, null, '');
  };
  /** A document typed and left: it opens as it was, over what it was typed on. */
  const pickDraft = (slot: string) => {
    const key = draftKeyFor(slot);
    const olderKey = olderDraftKeyFor(slot);
    let draft = readFormDraft<DocDraft>(key);
    if (!draft) {
      // Only one put aside is left: it takes its place back, and the one behind it waits there instead.
      const older = readFormDraft<DocDraft>(olderKey);
      if (!older || !key) return;
      const { behind = null, ...value } = older.value;
      clearFormDraft(olderKey);
      writeFormDraft(key, value, older.savedAt);
      if (behind) writeFormDraft(olderKey, behind.value, behind.savedAt);
      draft = { value, savedAt: older.savedAt };
    }
    setPickedId(slot);
    resetForm();
    setQuoteTerms(draft.value.terms ?? null);
    const base = { ...EMPTY_FORM, ...(draft.value.base ?? {}) };
    setGigFilled({ eventName: base.eventName, eventDate: base.eventDate, clientName: base.clientName, clientEmail: base.clientEmail, title: base.title });
    setWriting(!draft.value.notes?.trim());
    if (base.eventId && base.type === 'contract') setWrittenOver(baseFacts(base));
    openForm(slot, base);
  };

  const openEdit = (contract: Contract, forText = false) => {
    leaveForm(() => {
      setPicking(null);
      setViewingId(null);
      resetForm();
      editDocument(contract);
      // Editing is what was asked for: everything open.
      setDetailsOpen(true);
      setWriting(true);
      openForm(contract.id, formOf(contract));
      if (forText) askForText();
    });
  };

  /** The form edits `contract`, as it is in this row. */
  const editDocument = (contract: Contract) => {
    setEditingId(contract.id);
    editingRow.current = contract;
    setConflict(null);
    // A linked gig's fields: picking another gig replaces them (#162).
    const { eventName, eventDate, clientName, clientEmail, title } = formOf(contract);
    setGigFilled(contract.event_id ? { eventName, eventDate, clientName, clientEmail, title } : null);
    // Never sent: what its gig changed since can be put in. A sent one is the client's, as it went.
    setWrittenOver(neverSent(contract) && contract.event_id ? overOrText(contract) : null);
  };

  const openOwn = (own: Contract) => {
    setSelectedTab('All');
    setSearchQuery('');
    setViewingId(own.id);
  };
  // From a gig, or from its accepted quote: the contract it has opens. A second one is made only from there.
  const [startFrom, setStartFrom] = useState<ContractPrefill | null>(null);
  const settledPrefill = React.useRef<ContractPrefill | null>(null);
  useEffect(() => {
    if (!prefill || settledPrefill.current === prefill) return;
    setPicking(null);
    if (loading) {
      setPreparing(true);
      stopPreparing.current = () => {
        settledPrefill.current = prefill;
        setPreparing(false);
      };
      return;
    }
    settledPrefill.current = prefill;
    setPreparing(false);
    const own = prefill.eventId ? contractOfGig(contracts, prefill.eventId) : null;
    if (own) openOwn(own);
    else setStartFrom(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening, on the documents as first read
  }, [prefill, loading]);
  // None yet: straight to the document, filled with its gig and client.
  useEffect(() => {
    const prefill = startFrom;
    if (!prefill) return;
    let alive = true;
    setPicking(null);
    const open = (terms: QuoteTerms | null, text?: string) => {
      const title = prefill.eventName ? `${t('Performance agreement')} · ${prefill.eventName}` : t('Performance agreement');
      const client = gigWithClient({ client_name: prefill.clientName, client_company: prefill.clientCompany, client_email: prefill.clientEmail }, terms);
      const fill: GigFill = { eventName: prefill.eventName, eventDate: prefill.eventDate.slice(0, 10), clientName: contractClient(client), clientEmail: client.client_email || '', title };
      const at = terms ? termsAt(terms, { date: fill.eventDate }) : null;
      const own = [at?.notes, prefill.notes].filter(Boolean).join('\n\n');
      startNew(slotOfGig('contract', prefill.eventId ?? 'none'), 'contract', prefill.eventId, fill, terms, own || text);
    };
    // #165: from a quote, its fee, deposit, place and cancellation are the terms.
    if (prefill.fromQuote || !prefill.eventId) {
      open(prefill.fromQuote ?? null);
      return;
    }
    // From the gig: its quote, when it has one, says the fee.
    setPreparing(true);
    stopPreparing.current = () => {
      alive = false;
      setPreparing(false);
    };
    void quoteTermsByGig(bandId)
      .then(
        (terms) => () => open(terms[prefill.eventId!] ?? null),
        // Not read: no terms are written for it, the text starts empty ("Use standard terms" is there).
        () => () => {
          open(null, '');
          setQuoteUnread(prefill.eventId);
        },
      )
      .then((go) => {
        if (!alive) return;
        setPreparing(false);
        go();
      });
    return () => {
      alive = false;
      setPreparing(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startFrom]);

  /** The quote's terms, asked again: they go in the text only while nothing is written there. */
  const written = React.useRef('');
  written.current = formNotes;
  const unreadNow = React.useRef<string | null>(null);
  unreadNow.current = quoteUnread;
  const rereadQuote = () => {
    const gig = quoteUnread;
    if (!gig || rereading) return;
    setRereading(true);
    quoteTermsByGig(bandId)
      .then((all) => {
        // Another document meanwhile: not its quote.
        if (unreadNow.current !== gig) return;
        const terms = all[gig] ? termsAt(all[gig], liveFacts ?? { date: formEventDate }) : null;
        setQuoteUnread(null);
        setQuoteTerms(terms);
        // The standard terms put in meanwhile are nobody's words: the quote's take their place.
        const standard = standardTerms('contract', getLocale(), stageUnits);
        if (written.current.trim() && written.current !== standard) {
          setTermsApart(!!terms);
          return;
        }
        const notes = terms?.notes ?? standard;
        if (terms) setWrittenOver((o) => o && { ...o, fee: terms.fee, deposit: terms.deposit });
        setFormNotes(notes);
        setFormBase((b) => ({ ...b, notes }));
        setWriting(false);
      })
      .catch(() => {
        /* still said, with Try again */
      })
      .finally(() => setRereading(false));
  };

  /**
   * Picking a band event fills what the document needs from it. 12-20 #162:
   * everything the previous gig filled is replaced, or emptied when the new
   * gig has none (its email, its title); what the band typed stays.
   */
  const linkEvent = (ev: LinkableEvent | null) => {
    const next = gigFill(ev && gigWithClient(ev, gigTerms[ev.id]), kindTitle(formType));
    const form = relinkGig(
      { eventName: formEventName, eventDate: formEventDate, clientName: formClientName, clientEmail: formClientEmail, title: formTitle },
      gigFilled,
      next,
    );
    setFormEventId(ev ? ev.id : null);
    setFormEventName(form.eventName);
    setFormEventDate(form.eventDate);
    setFormClientName(form.clientName);
    setFormClientEmail(form.clientEmail);
    setFormTitle(form.title);
    setGigFilled(next);
    // The text was written for the gig before: its date, its place and its money are still in it.
    setWrittenOver(
      relinkOver(
        // Nothing is offered for a sent one, but what its text still says of the other gig is said there too.
        writtenOver ?? (editingRow.current && overOrText(editingRow.current)),
        { gig: formEventId, date: formEventDate, text: formNotes, fee: quoteTerms?.fee ?? readTerms?.fee },
        { gig: ev?.id ?? null, date: form.eventDate, client: next.clientName, email: next.clientEmail },
      ),
    );
    setQuoteTerms(null);
    setTermsApart(false);
    setQuoteUnread(null);
  };

  // The gigs to choose from, with the picker or the form. The picker reads their accepted quotes too, and shows
  // none until both are in: a contract never says "standard terms" for a gig whose quote wasn't read.
  // 'picker' starts a read of its own: the form shows its gigs even when their quotes weren't read (only the client's company needs them there).
  const gigsFor = picking ? 'picker' : showCreateModal ? 'form' : null;
  useEffect(() => {
    if (!gigsFor) return;
    let alive = true;
    setEventsFailed(false);
    setEventsLoaded(false);
    Promise.all([listLinkableEvents(bandId), gigsFor === 'picker' ? quoteTermsByGig(bandId) : quoteTermsByGig(bandId).catch((): Record<string, QuoteTerms> => ({}))]).then(
      ([rows, terms]) => {
        if (!alive) return;
        setLinkableEvents(rows);
        setGigTerms(terms);
        setEventsLoaded(true);
      },
      () => {
        if (alive) setEventsFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [gigsFor, bandId, eventsAttempt]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const replaceContract = (row: Contract) => setContracts((prev) => prev.map((c) => (c.id === row.id ? row : c)));
  /** The document changed since it was loaded: the list shows it as it is now. */
  const takeFresh = (error: unknown): boolean => {
    if (!(error instanceof ContractChangedError)) return false;
    replaceContract(error.fresh);
    return true;
  };
  /** An Undo that wasn't written: the document changed since, or no connection. */
  const undoFailed = (error: unknown) =>
    showAppToast(takeFresh(error) ? t('Couldn’t undo: the document changed since.') : t('Couldn\'t undo it. Check your connection and try again.'), 'error');

  const emailError = formClientEmail.trim() && !isValidEmail(formClientEmail) ? t('Enter a valid email address.') : null;

  const formValue: DocForm = {
    type: formType,
    title: formTitle,
    eventName: formEventName,
    clientName: formClientName,
    clientEmail: formClientEmail,
    eventDate: formEventDate,
    validUntil: formValidUntil,
    notes: formNotes,
    eventId: formEventId,
  };
  /** What the app doesn't know goes on top of a new document; the rest is in Details. */
  const asked = {
    title: !editingId && !formBase.title,
    client: !editingId && !gigFilled?.clientName,
    email: !editingId && !gigFilled?.clientEmail,
    event: !editingId && !formEventId && !gigFilled?.eventName && draftSlot !== 'other',
  };
  // 219: refused for good (no longer an admin, or the document is gone).
  const [refused, setRefused] = useState(false);
  const formDirty = showCreateModal && !refused && !sameForm(formValue, formBase);
  const draftKey = showCreateModal ? draftKeyFor(draftSlot) : null;
  const draftValue: DocDraft = { ...formValue, base: formBase, terms: quoteTerms, apart: termsApart, over: writtenOver, rowId: editingId ? undefined : rowId.current };
  const formDraft = useFormDraft(draftKey, draftValue, formDirty, undefined, showCreateModal && !refused);

  const unsentForm = showCreateModal && formType === 'contract' && (!editingId || (canRewrite() && !!writtenOver));
  const formFacts = factsOfDocument({ date: formEventDate, client: formClientName, email: formClientEmail, text: formNotes }, writtenOver);
  const otherFee = otherFeeIn(formNotes, writtenOver, formEventId, quoteTerms);
  /** What the gig says now and the text doesn't. */
  const formChanges = unsentForm && formEventId ? gigChanges(writtenOver, liveFacts, formFacts) : [];
  /** Said on its own when it isn't among the changes (a sent contract, or the gig not read). */
  const olderDate = formChanges.some((c) => c.what === 'date') ? undefined : olderDateIn(formNotes, writtenOver);
  const apartNow = termsApart && !!quoteTerms && !!formNotes.trim() && formNotes !== quoteTerms.notes;
  const formGets = whatClientGets(t, { text: formNotes, date: formEventDate, venue: liveFacts?.venue ?? '', terms: quoteTerms });
  // The quote read again with the document in front: another fee, or the first one it has.
  const readTerms = gigNow && gigNow.id === formEventId && showCreateModal ? gigNow.terms : undefined;
  useEffect(() => {
    if (!readTerms || !unsentForm || quoteUnread) return;
    if (quoteTerms && sameMoney(quoteTerms, readTerms)) return;
    setQuoteTerms(termsAt(readTerms, liveFacts));
    // Another amount than the quote's, chosen by the band when the quote said the same as now: the card shows it, no more.
    const known = !!writtenOver?.fee && sameMoney({ fee: writtenOver.fee, deposit: writtenOver.deposit ?? '' }, readTerms);
    setTermsApart(!!formNotes.trim() && !known && !(saysAmount(formNotes, readTerms.fee) && saysDeposit(formNotes, readTerms.deposit)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each time it is read
  }, [readTerms]);
  const canAddPlace = !editingId && !!liveFacts?.venue && !!formNotes.trim() && !formChanges.length && !apartNow && placeIn(formNotes) === null && !saysPlace(formNotes, liveFacts.venue);
  const addPlace = () => setFormNotes(withPlace(formNotes, placeLine(formEventDate, '', liveFacts?.venue ?? '')));

  /** What changed goes in; words the person wrote stay, unless the quote's terms take the text's place (asked first). */
  const rewriteDraft = () => {
    setConfirmRewrite(false);
    // Sent meanwhile: the client's, as it went.
    if (!canRewrite()) return;
    const before = { form: formValue, over: writtenOver, apart: termsApart, filled: gigFilled, terms: quoteTerms };
    const next = updateDraft({ fill: { eventName: formEventName, eventDate: formEventDate, clientName: formClientName, clientEmail: formClientEmail, title: formTitle }, notes: formNotes }, formChanges);
    const terms = quoteTerms && termsAt(quoteTerms, liveFacts);
    setQuoteTerms(terms);
    setForm({ ...formValue, ...next.fill, notes: apartNow && terms ? terms.notes : next.notes });
    setGigFilled(gigFilled && { ...gigFilled, ...Object.fromEntries(formChanges.filter((c) => c.what !== 'venue').map((c) => [{ date: 'eventDate', client: 'clientName', email: 'clientEmail', venue: '' }[c.what], c.now])) });
    setWrittenOver({ ...writtenOver, ...liveFacts, relinked: undefined, textDate: undefined, ...(terms ? { fee: terms.fee, deposit: terms.deposit } : {}) });
    setTermsApart(false);
    const after = { ...formValue, ...next.fill, notes: apartNow && terms ? terms.notes : next.notes };
    showAppToast(t('Draft updated'), 'success', {
      label: t('Undo'),
      onClick: () => {
        if (openForm_.current?.key !== draftKey) return;
        // Typed since: Undo would take those words away.
        if (!sameForm(openForm_.current.form, after)) {
          showAppToast(t('You changed the text since, so it stays as it is.'), 'info');
          return;
        }
        setForm(before.form);
        setWrittenOver(before.over);
        setTermsApart(before.apart);
        setGigFilled(before.filled);
        setQuoteTerms(before.terms);
      },
    });
  };
  /** The form an Undo tapped later is for. */
  const openForm_ = React.useRef<{ key: string | null; form: DocForm } | null>(null);
  openForm_.current = showCreateModal ? { key: draftKey, form: formValue } : null;
  const askRewrite = () => (apartNow ? setConfirmRewrite(true) : rewriteDraft());
  const keepDraftAsIs = () => {
    const over = { ...writtenOver, ...liveFacts, relinked: undefined, textDate: undefined };
    // For the document as it is saved; another gig picked here is only the form's until it is saved.
    if (editingId && editingRow.current?.event_id === formEventId) keepOver(userId, bandId, editingId, { ...over, gig: formEventId });
    setWrittenOver(over);
  };
  const rewriteButton = (
    <PillButton size="md" variant="outline" fullWidth={false} className={cn(WRAP_MD, 'self-start')} icon={<RefreshCw className="w-4 h-4 shrink-0" />} onClick={askRewrite}>
      {t('Update the draft')}
    </PillButton>
  );

  const writeDocument = async () => {
    const fields = {
      type: formType,
      title: formTitle,
      clientName: formClientName,
      clientEmail: formClientEmail,
      eventName: formEventName,
      eventDate: formEventDate,
      expiresOn: formValidUntil,
      content: formNotes,
      eventId: formEventId,
    };
    const before = editingId ? editingRow.current : null;
    const { data, error } = editingId ? await saveContractEdits(editingId, fields, before) : await createContract({ id: rowId.current, bandId, ...fields });
    if (takeFresh(error)) setConflict((error as ContractChangedError).fresh);
    if (error) throw error;
    if (!data) throw new Error('Not saved');
    // What it was written over, for the next time it is opened.
    if (writtenOver) {
      keepOver(userId, bandId, data.id, { ...writtenOver, gig: data.event_id ?? null, ...(quoteTerms && !apartNow ? { fee: quoteTerms.fee, deposit: quoteTerms.deposit } : {}) });
    }
    return { data, before, edited: !!editingId };
  };
  // The form closes on save: what was saved as the app toast (below), a failure stays by the button.
  const persist = useSaveAction(writeDocument, {
    fallback: editingId ? t('Could not save the changes.') : t('Could not create the document.'),
    saved: false,
    onSaved: ({ data, before, edited }) => {
      if (edited) {
        replaceContract(data);
        // #168: the client has the version sent before: the document says so and offers Send again.
        if (changedAfterSending(data) && !(before && changedAfterSending(before))) setNotice(t('Changes saved. The client still has the version sent before.'));
        else showAppToast(t('Changes saved'), 'success');
      } else {
        // Found at a second try, it may be in the list already.
        setContracts((prev) => [data, ...prev.filter((c) => c.id !== data.id)]);
        // #171: the new document opens at once, in a tab and a search that show it.
        const tabShowsIt = selectedTab === 'All' || (selectedTab === 'Riders') === isRider(data);
        if (!tabShowsIt) setSelectedTab(isRider(data) ? 'Riders' : 'Contracts');
        setSearchQuery('');
        // The send screen opening right after says it, and a notice would cover it.
        if (!sendAfter.current) showAppToast(isRider(data) ? t('Rider created') : t('Contract created'), 'success');
      }
      setViewingId(data.id);
      setPicking(null);
      // Saved, now the ways to send it, over the document.
      if (sendAfter.current && !edited) openSend(data);
      sendAfter.current = false;
      // Saved for real: the draft on the device goes.
      formDraft.clear();
      resetForm();
      setShowCreateModal(false);
    },
  });
  const saving = persist.saving;
  /** Send on a new document: it is saved first, then the send screen opens. */
  const sendAfter = React.useRef(false);
  const titleRef = React.useRef<HTMLInputElement>(null);
  const clientRef = React.useRef<HTMLInputElement>(null);
  const emailRef = React.useRef<HTMLInputElement>(null);
  /** The field to bring to the person, once it is on the screen. */
  const [goTo, setGoTo] = useState<{ field: 'title' | 'client' | 'email' | 'text' } | null>(null);
  useEffect(() => {
    if (!goTo) return;
    const el = goTo.field === 'text' ? document.getElementById(textId) : { title: titleRef, client: clientRef, email: emailRef }[goTo.field].current;
    el?.focus();
    el?.scrollIntoView?.({ block: 'center' });
  }, [goTo]);
  const titleError = missingShown && !formTitle.trim() ? t('Add a title.') : null;
  const clientError = missingShown && !formClientName.trim() ? t('Add the client’s name.') : null;
  /** A contract with nothing to read isn't sent: its text is asked for, where it goes. */
  const askForText = () => {
    setTextMissing(true);
    setWriting(true);
    setGoTo({ field: 'text' });
  };
  const handleSaveContract = (thenSend = false) => {
    if (saving) return;
    const field = !formTitle.trim() ? 'title' : !formClientName.trim() ? 'client' : emailError ? 'email' : thenSend && formType === 'contract' && !formNotes.trim() ? 'text' : null;
    if (field === 'text') {
      askForText();
      return;
    }
    if (field) {
      // Said by the field, which opens and takes the focus.
      setMissingShown(true);
      if (!asked[field]) setDetailsOpen(true);
      setGoTo({ field });
      return;
    }
    sendAfter.current = thenSend;
    void persist.run();
  };
  // ...then the saved document shows again, read-only (a new one keeps what was typed, to read).
  useEffect(() => {
    setRefused(persist.refused);
    if (persist.refused && editingId) {
      // As the server has it: a version someone else saved meanwhile, when mine was sent over that one.
      const saved = editingRow.current ? formOf(editingRow.current) : formBase;
      setFormBase(saved);
      setForm(saved);
      // Nor on this device: opening it again shows it as saved.
      formDraft.clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [persist.refused]);
  /** Changed meanwhile: the saved version in the form; what was typed is offered above it, as a draft. */
  const loadLatest = () => {
    if (!conflict || saving) return;
    persist.reset();
    if (conflict.status === 'signed') {
      // Not edited any more: the document itself, with what was typed kept on the device.
      if (draftKey) writeFormDraft(draftKey, draftValue);
      closeForm();
      setViewingId(conflict.id);
      return;
    }
    editDocument(conflict);
    setFormBase(formOf(conflict));
    setForm(formOf(conflict));
    // What was typed stays, as a draft of the version it was typed over. Its first copy goes
    // before: on a full device it makes the room.
    formDraft.clear();
    offerDraft({ value: inFront(draftValue, offeredDraft), savedAt: new Date().toISOString() });
  };
  /** ...or what was typed goes over it. */
  const saveMineInstead = () => {
    if (!conflict || saving) return;
    editingRow.current = conflict;
    setConflict(null);
    handleSaveContract();
  };
  /** Keeps `draft` as the one offered above the form, on the device too; null: none. */
  const offerDraft = (draft: OfferedDraft | null) => {
    const key = olderDraftKeyFor(draftSlot);
    if (draft) writeFormDraft(key, draft.value, draft.savedAt);
    else clearFormDraft(key);
    setOfferedDraft(draft);
  };
  /** The older draft goes in the form; what was typed there meanwhile takes its place in the offer. */
  const openOfferedDraft = () => {
    if (!offeredDraft) return;
    const { behind = null, ...value } = offeredDraft.value;
    const opened = { ...EMPTY_FORM, ...value };
    setForm(opened);
    // Written over another version of the quote (or none): its text may state another fee.
    const apart = !!quoteTerms && (!!value.apart || value.terms?.notes !== quoteTerms.notes);
    setTermsApart(apart);
    // Each draft is a document of its own.
    if (!editingId) rowId.current = value.rowId ?? newUuid();
    const over = value.over ?? (value.base && value.eventId && !editingId ? baseFacts(value.base) : writtenOver);
    setWrittenOver(over);
    // On the device before it leaves its place there.
    if (draftKey) writeFormDraft(draftKey, { ...opened, base: formBase, terms: quoteTerms, apart, over, rowId: editingId ? undefined : rowId.current });
    offerDraft(formDirty ? { value: inFront(draftValue, behind), savedAt: new Date().toISOString() } : behind);
  };
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  const refusedRef = React.useRef(false);
  refusedRef.current = persist.refused;
  useEffect(() => {
    if (!refusedRef.current) resetSave();
  }, [formType, formTitle, formEventName, formClientName, formClientEmail, formEventDate, formValidUntil, formNotes, formEventId, resetSave]);

  const closeForm = () => setShowCreateModal(false);
  // Something typed: every way out asks "Save as a draft?" (Dec 20 feedback 164).
  // Save draft keeps it on this device and leaves; Discard drops it.
  const formGuard = useLeaveGuard({
    dirty: formDirty,
    busy: saving,
    kind: 'draft',
    onSave: draftKey ? () => keepFormDraft(draftKey, draftValue) : undefined,
    onDiscard: () => formDraft.clear(),
    saveError: persist.error,
    // A navigation that was confirmed (Save draft / Discard) closes the form too.
    onLeave: closeForm,
  });
  // The new / edit document form is a layer too: the system Back (Android,
  // Escape, the Duo rail) leaves the form like its own Back, not the screen,
  // and asks first when something was typed.
  useSystemBack(!!picking && !showCreateModal, () => setPicking(null));
  // Both: the picker waits under the form it started.
  useLeavesForNotice(!!picking || showCreateModal, () => { setPicking(null); closeForm(); });
  useSystemBack(showCreateModal, () => formGuard.leave(closeForm));

  /** The documents on screen are the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const freshFor = useRef<string | null>(null);
  useCopyAsShown('contracts', bandId, contracts, { fresh: () => freshFor.current === bandId });
  const loadContracts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error, savedAt: at } = await keptRead('contracts', bandId, () => listContracts(bandId), () => freshFor.current === bandId);
    if (error) setLoadError(error.message);
    else {
      if (!at) freshFor.current = bandId;
      setSavedAt(at ?? null);
      setContracts(data || []);
    }
    setLoading(false);
  }, [bandId]);

  useEffect(() => {
    loadContracts();
  }, [loadContracts]);
  useBackOnline(loadContracts, savedAt !== null || !!loadError);

  // #169: opened from a gig with its contract: that contract opens, not the bare list.
  const focusedFor = React.useRef<string | null>(null);
  useEffect(() => {
    if (!openForEvent || loading || focusedFor.current === openForEvent) return;
    focusedFor.current = openForEvent;
    const own = contractOfGig(contracts, openForEvent);
    if (own) openOwn(own);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [openForEvent, loading, contracts]);

  // #170: the linked gigs' dates, to tell when a gig moved away from its document.
  const linkedIds = contracts.map((c) => c.event_id).filter((x): x is string => !!x).sort().join(',');
  useEffect(() => {
    if (!linkedIds) return;
    let alive = true;
    void linkedGigDates(linkedIds.split(',')).then((dates) => alive && setGigDates(dates));
    return () => {
      alive = false;
    };
  }, [linkedIds]);

  useEffect(() => {
    let alive = true;
    fetchBandName(bandId).then((name) => alive && setBandName(name));
    return () => {
      alive = false;
    };
  }, [bandId]);

  const getTabCount = (tab: typeof TABS[number]) => {
    if (tab === 'All') return contracts.length;
    return contracts.filter((c) => (tab === 'Riders' ? isRider(c) : !isRider(c))).length;
  };

  const handleDelete = async (contract: Contract) => {
    if (busy) return;
    setBusy({ id: contract.id, kind: 'delete' });
    setActionError(null);
    // Review B1: its signed copy goes with it.
    const { error } = await deleteContract(contract.id, contract);
    setBusy(null);
    setPendingDelete(null);
    if (error) {
      setActionError(t('Couldn\'t delete "{title}". {message}', { title: contract.title, message: takeFresh(error) || isRefusal(error) ? error.message : t('Check your connection and try again.') }));
      return;
    }
    dropOver(userId, bandId, contract.id);
    setContracts((prev) => prev.filter((c) => c.id !== contract.id));
    if (viewingId === contract.id) setViewingId(null);
  };

  const handleView = (contract: Contract) => {
    leaveForm(() => {
      setActionError(null);
      setPicking(null);
      setViewingId(contract.id);
    });
  };

  /**
   * A rider prints the tech pack, like the Rider section: its gig's stage
   * plot, input list and who brings what, or the band rider when the gig
   * has none saved (or the rider has no gig). Contracts print their terms.
   */
  const stageFor = async (contract: Contract): Promise<StageData | null> => {
    if (!isRider(contract)) return null;
    const [gig, band] = await Promise.all([
      contract.event_id ? getEventStage(contract.event_id).then((r) => r.data).catch(() => null) : Promise.resolve(null),
      getBandStage(bandId).then((r) => r.data).catch(() => null),
    ]);
    return riderDocumentStage(gig, band);
  };

  /** Riders: the venue's read-only web link; opening it marks the rider seen. */
  const handleShareRiderLink = async (contract: Contract) => {
    if (busy) return;
    setBusy({ id: contract.id, kind: 'link' });
    setActionError(null);
    try {
      const { data: url, error } = await riderShareLink(contract.id);
      if (error || !url) {
        console.warn('[contracts] rider link:', error);
        setActionError(`${t('Could not create the link.')} ${t('Check your connection and try again.')}`);
        return;
      }
      const res = await shareLink(url, {
        title: contract.title,
        text: t('Technical rider for {event}: stage plot, input list and who brings what.', { event: contract.event_name || contract.title }),
        dialogTitle: t('Share rider link'),
      });
      if (res === 'copied') setNotice(t('Link copied'));
      if (res !== 'cancelled' && !contract.sent_at) await recordRiderSent(contract);
    } catch (err) {
      console.warn('[contracts] share link:', err);
      setActionError(t('Could not share the link.'));
    } finally {
      setBusy(null);
    }
  };

  /**
   * The rider's link went out: it is Sent. When that can't be saved, the
   * message says so with "Mark as sent", which saves it without sharing again.
   */
  const recordRiderSent = async (contract: Contract): Promise<boolean> => {
    const { data, error } = await markRiderSent(contract.id);
    if (error || !data) {
      console.warn('[contracts] rider sent:', error);
      const message = t('Shared, but not marked as sent.');
      // Never a "Link copied" beside it, as if all was done.
      setNotice(null);
      setNotMarked({ contract, message });
      setActionError(message);
      return false;
    }
    setNotMarked(null);
    replaceContract(data);
    void notePlanUse(bandId, 'client_events_month');
    return true;
  };

  const handleMarkRiderSent = async () => {
    const contract = notMarked?.contract;
    if (!contract || busy) return;
    setBusy({ id: contract.id, kind: 'link' });
    setActionError(null);
    try {
      if (await recordRiderSent(contract)) showAppToast(t('Marked as sent'), 'success');
    } finally {
      setBusy(null);
    }
  };

  /** Riders: a new version goes back to draft; sent and seen start again. */
  const handleNewVersion = async (contract: Contract) => {
    if (busy) return;
    setBusy({ id: contract.id, kind: 'version' });
    setActionError(null);
    const { data, error } = await updateContract(contract.id, {
      version: Math.min(999, (contract.version ?? 1) + 1),
      status: 'draft',
      sent_at: null,
      viewed_at: null,
    }, contract);
    setBusy(null);
    if (error || !data) {
      takeFresh(error);
      setActionError(error?.message || t('Could not update the document.'));
      return;
    }
    replaceContract(data);
    setNotice(t('Rider v{n}: share it again so the venue sees the new version.', { n: data.version ?? 1 }));
  };

  const handleDownloadPdf = async (contract: Contract) => {
    if (busy) return;
    setBusy({ id: contract.id, kind: 'download' });
    setActionError(null);
    try {
      const stage = await stageFor(contract);
      const bandWith = bandWithFooter(await fetchBandPlan(bandId).catch(() => null));
      const lang = docLanguageFor(contract.client_email || contract.client_name);
      const times = stage && contract.event_id ? await getEventTimes(contract.event_id) : undefined;
      const blob = await buildContractPdfReady(contract, { bandName, lang, stage, stageUnits, bandWith, times });
      // Opens the PDF (Android's viewer, iOS Quick Look); the web downloads it.
      const result = await openFile(blob, contractFileName(contract));
      if (result === 'downloaded') setNotice(t('PDF downloaded'));
    } catch (err) {
      console.warn('[contracts] export:', err);
      setActionError(t('Couldn\'t export "{title}". {message}', { title: contract.title, message: t('Something went wrong. Please try again.') }));
    } finally {
      setBusy(null);
    }
  };

  /**
   * 12-20 #166: one tap signs it, and the toast offers Undo (back to how it
   * was). The signed copy can then be attached.
   */
  const handleMarkSigned = async (contract: Contract) => {
    if (busy) return;
    setBusy({ id: contract.id, kind: 'sign' });
    setActionError(null);
    const { data, error, over = contract, already } = await markContractSigned(contract.id, undefined, contract);
    setBusy(null);
    if (error || !data) {
      takeFresh(error);
      setActionError(t('Couldn\'t mark "{title}" as signed. {message}', { title: contract.title, message: error?.message ?? '' }).trim());
      return;
    }
    replaceContract(data);
    // Signed already, by someone else or by a try whose answer was lost: nothing here to undo.
    showAppToast(t('Marked as signed'), 'success', already ? undefined : {
      label: t('Undo'),
      onClick: async () => {
        // Review L2: a copy attached since goes too (it was never signed after all).
        const now = latest.current.find((x) => x.id === contract.id) ?? data;
        if (now.status !== 'signed') {
          showAppToast(t('Couldn’t undo: the document changed since.'), 'error');
          return;
        }
        const back = await updateContract(contract.id, { status: over.status, signed_at: over.signed_at ?? null, file_url: over.file_url ?? null }, now, { strict: true });
        if (back.error || !back.data) {
          undoFailed(back.error);
          return;
        }
        replaceContract(back.data);
        if (now.file_url && now.file_url !== (over.file_url ?? null)) void removeSignedCopy(contract, now.file_url);
      },
    });
  };

  /** #166: pick the signed copy (PDF or picture); the contract keeps it, for the band's admins only (review B1). */
  const pickSignedCopy = (contract: Contract) => {
    setActionError(null);
    attachFor.current = contract;
    attachInput.current?.click();
  };

  const attachSignedCopy = async (file: File | undefined) => {
    const contract = attachFor.current;
    attachFor.current = null;
    if (attachInput.current) attachInput.current.value = '';
    if (!file || !contract) return;
    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
    const name = `${t('{title} (signed)', { title: contract.title })}${ext}`;
    if (!signedCopyType({ name, type: file.type })) {
      setActionError(t('Attach a PDF or a picture of the signed contract.'));
      return;
    }
    if (!file.size) {
      setActionError(t('{name} is empty.', { name: file.name }));
      return;
    }
    if (file.size > SIGNED_COPY_MAX_BYTES) {
      setActionError(t('This file is over {mb} MB.', { mb: 25 }));
      return;
    }
    setAttachingId(contract.id);
    try {
      // The row as it is now: Replace removes the copy it had.
      const now = latest.current.find((x) => x.id === contract.id) ?? contract;
      const { data, error } = await saveSignedCopy(now, file, name);
      if (error || !data) throw error ?? new Error('not saved');
      replaceContract(data);
      showAppToast(t('Signed copy attached'), 'success');
    } catch (err) {
      console.warn('[contracts] signed copy:', err);
      setActionError(t('The signed copy wasn’t attached. Check your connection and try again.'));
    } finally {
      setAttachingId(null);
    }
  };

  const openSignedCopy = async (contract: Contract) => {
    setActionError(null);
    if (!contract.file_url || !(await openSongResource(contract.file_url))) {
      setActionError(t('The signed copy didn’t open. Check your connection and try again.'));
    }
  };

  /**
   * #170: the gig moved: the document takes its new date (and in its text),
   * goes back to Draft when the client had it, and the send screen opens.
   * A rider becomes its next version. Review H1: a signed contract asks
   * first, and every update has Undo (back to how it was, signed copy too).
   */
  const handleFollowGig = (contract: Contract, date: string) => {
    if (busy) return;
    if (!isRider(contract) && contract.status === 'signed') {
      setConfirmFollow({ contract, date });
      return;
    }
    void followGig(contract, date);
  };

  const followGig = async (contract: Contract, date: string) => {
    setConfirmFollow(null);
    if (busy) return;
    setBusy({ id: contract.id, kind: 'version' });
    setActionError(null);
    setNotice(null);
    const moved = moveDateInTextChecked(contract.content, contract.event_date!.slice(0, 10), date);
    const patch: Partial<Contract> = isRider(contract)
      ? { event_date: date, content: moved.text, gig_date_kept: null, version: Math.min(999, (contract.version ?? 1) + 1), status: 'draft', sent_at: null, viewed_at: null }
      : { event_date: date, content: moved.text, gig_date_kept: null, status: 'draft', signed_at: null };
    const { data, error, over = contract, already } = await updateContract(contract.id, patch, contract);
    // Undo puts back the row it was written over (emailed since the list was read: Sent, not Draft).
    const before = Object.fromEntries([...Object.keys(patch), 'file_url'].map((k) => [k, (over as unknown as Record<string, unknown>)[k] ?? null])) as Partial<Contract>;
    setBusy(null);
    if (error || !data) {
      takeFresh(error);
      setActionError(error?.message || t('Could not update the document.'));
      return;
    }
    replaceContract(data);
    // Review M2: the old date wasn't found in the text: the admin checks it.
    if (contract.content && !moved.found) setActionError(t('Check the date in Notes & terms'));
    showAppToast(t('Date updated'), 'success', already ? undefined : {
      label: t('Undo'),
      onClick: async () => {
        // Only over the version it made: not once that one was sent, edited or signed (audit L2).
        const back = await updateContract(contract.id, before, data, { strict: true });
        if (back.error || !back.data) {
          undoFailed(back.error);
          return;
        }
        setSendingId((id) => (id === contract.id ? null : id));
        replaceContract(back.data);
      },
    });
    if (data.sent_at || contract.sent_at || contract.status === 'signed') openSend(data);
  };

  /** Review M3: the document keeps its date; the warning goes until the gig moves again. */
  const keepDate = async (contract: Contract, gigDate: string) => {
    if (busy) return;
    setBusy({ id: contract.id, kind: 'version' });
    setActionError(null);
    const { data, error, already } = await updateContract(contract.id, { gig_date_kept: gigDate }, contract);
    setBusy(null);
    if (error || !data) {
      takeFresh(error);
      setActionError(error?.message || t('Could not update the document.'));
      return;
    }
    replaceContract(data);
    showAppToast(t('The document keeps its date'), 'success', already ? undefined : {
      label: t('Undo'),
      onClick: async () => {
        const back = await updateContract(contract.id, { gig_date_kept: contract.gig_date_kept ?? null }, data);
        if (back.data) replaceContract(back.data);
        else undoFailed(back.error);
      },
    });
  };

  const openSend = (contract: Contract) => {
    if (!isRider(contract) && contract.status === 'draft' && !contract.content?.trim()) {
      openEdit(contract, true);
      return;
    }
    // The send screen opens over the document (b2-nav: nothing beneath is
    // closed first); closing it returns to the document.
    setSendingId(contract.id);
  };

  /** #167: the send screen's checks and its record of the send. */
  const makeSendPdf = async (contract: Contract, lang: Locale) => {
    const stage = await stageFor(contract);
    const bandWith = bandWithFooter(await fetchBandPlan(bandId).catch(() => null));
    const times = stage && contract.event_id ? await getEventTimes(contract.event_id) : undefined;
    return await buildContractPdfReady(contract, { bandName, lang, stage, stageUnits, bandWith, times });
  };

  const checkSend = async (contract: Contract, typedEmail?: string): Promise<SendCheck> => {
    // Audit of #764 (C1, C3, C4): only what is on the screen goes out. Changed or signed since: said, with the
    // document as it is now. Not read (no connection): nothing goes out unseen.
    const { data: now, error } = await fetchContract(contract.id);
    // Deleted, or no longer an admin: trying again won't help, so its own words.
    if (error && isRefusal(error)) return { changed: t('This document was deleted, or you can’t manage it anymore.') };
    if (!now) throw new Error('not read');
    replaceContract(now);
    // The address typed here is on it already: this send's own first try, whose answer was lost.
    const shown = sameText(now.client_email, typedEmail) ? { ...contract, client_email: now.client_email } : contract;
    // Signed is never sent again, also on a second tap, when the screen shows it signed.
    if (now.status === 'signed' || !sameDocument(shown, now)) return { changed: new ContractChangedError(now).message };
    // F11 (12-13): the month's client-event limit, checked before the PDF goes out.
    const check = await checkContractSend(contract.id);
    if (!check.error) return { now };
    if (planLimitHit(check.error)) return 'limit';
    throw new Error('check failed');
  };

  const markSent = async (contract: Contract, email: string | null, went?: { shown: Contract; out: boolean }): Promise<string | null> => {
    const { data, error } = await markContractSent(contract.id, email, undefined, went?.shown);
    if (error || !data) {
      if (takeFresh(error)) return went?.out ? `${t('Shared, but not marked as sent.')} ${error!.message}` : error!.message;
      // The link goes out only once this is recorded: nothing was shared.
      if (went && !went.out) return error?.message ?? t('Could not update the document.');
      return t('The document was shared, but its status couldn\'t be updated. {message}', { message: error?.message ?? '' }).trim();
    }
    replaceContract(data);
    setSendingId(null);
    // #171: it says so.
    showAppToast(t('Marked as sent'), 'success');
    // It may have used the month's last client event: the admin's heads-up (planNudge).
    void notePlanUse(bandId, 'client_events_month');
    return null;
  };

  /**
   * Review M1: the client's address is saved on the contract (send-email reads it there), then BandWith emails the link.
   * Review 2 M3: the server marks a Draft contract Sent once the email is accepted; here the contract is only reloaded.
   */
  const emailContract = async (contract: Contract, to: string, lang: Locale): Promise<{ ok: boolean; code?: string; marked?: boolean }> => {
    let before = contract;
    if ((contract.client_email ?? '').trim().toLowerCase() !== to.trim().toLowerCase()) {
      const { data, error } = await updateContract(contract.id, { client_email: to.trim() }, contract);
      if (error || !data) return { ok: false, code: takeFresh(error) ? 'changed' : 'not_saved' };
      replaceContract(data);
      before = data;
    }
    // As the server has it now: what this send changes is measured on it, and a text changed or signed since isn't sent unseen.
    const now = (await fetchContract(contract.id)).data;
    if (!now) return { ok: false, code: 'not_read' };
    replaceContract(now);
    // Compared with what the screen showed, but for the address just saved.
    if (!sameDocument({ ...contract, client_email: before.client_email }, now)) return { ok: false, code: now.status === 'signed' ? 'contract_signed' : 'changed' };
    before = now;
    const res = await sendContractEmail(contract.id, lang);
    // Refused with its reason, or before anything was sent: nothing went out.
    const refused = !res.ok && (!!res.code || (!!res.httpStatus && res.httpStatus < 500));
    if (refused) return res;
    const fresh = (await fetchContract(contract.id)).data;
    if (fresh) replaceContract(fresh);
    if (res.ok) return res;
    // Audit of #754, M3: no clear answer. The server stamps emailed_at before it asks for the email, and takes it back when none went out.
    const stamped = !!fresh && (fresh.emailed_at ?? null) !== (before.emailed_at ?? null);
    // Marked Sent by the server: the email was accepted, only the answer was lost.
    if (stamped && before.status === 'draft' && fresh.status !== 'draft' && sameText(fresh.client_email, to)) return { ok: true, marked: true };
    // The server's own failure, with no email stamped: nothing went out.
    if (fresh && !stamped && res.httpStatus === 500) return res;
    return { ok: false, code: 'unconfirmed' };
  };

  /** The email went out and the server marked the contract Sent: the send screen closes. */
  const emailedAndMarked = () => {
    setSendingId(null);
    // It may have used the month's last client event: the admin's heads-up (planNudge).
    void notePlanUse(bandId, 'client_events_month');
  };

  const isBusy = (id: string, kind?: BusyKind) => !!busy && busy.id === id && (!kind || busy.kind === kind);

  const laptop = useLaptopPose();
  // One page: the new document is a modal page (focus in, and back to what opened it). Two: it sits beside the list.
  const { twoPane } = useRailLayout();
  const formRef = React.useRef<HTMLDivElement | null>(null);
  const editTextRef = React.useRef<HTMLButtonElement | null>(null);
  const docRef = React.useRef<HTMLDivElement | null>(null);
  const formStays = React.useRef(false);
  formStays.current = showCreateModal && twoPane;
  useFocusTrap(formRef, showCreateModal && !twoPane, { stays: formStays });
  usePaneFocus(formRef, showCreateModal, twoPane, editingId ?? draftSlot);
  // Part U · U1.5 (c): on a tablet the hub shell, the open document beside the list.
  useSystemBack(!!hubShell && !beside && !!viewingId, () => setViewingId(null));
  usePaneFocus(docRef, !!hubShell && !beside && !!viewingContract, true, viewingId);
  const showCreateCta = !loading && !loadError;
  /** Nothing to choose between with one kind only. */
  /** A row's ···: the Options sheet, as on a gig (Dec 26). */
  const rowActions = (contract: Contract): SheetAction[] => {
    const rider = isRider(contract);
    return [
      { key: 'view', label: t('View'), icon: <Eye />, onSelect: () => handleView(contract) },
      // Native: the PDF opens in the viewer or the share sheet, nothing is downloaded.
      { key: 'pdf', label: Capacitor.isNativePlatform() ? t('Open PDF') : t('Download PDF'), icon: <Download />, onSelect: () => handleDownloadPdf(contract) },
      ...(contract.status !== 'signed'
        ? [
            { key: 'edit', label: t('Edit'), icon: <Pencil />, onSelect: () => openEdit(contract) },
            // Its gig was played: the client isn't waiting for it. Edited to a date to come, it can go out again.
            ...(gigPlayed(timed(contract), now)
              ? []
              : [{
                  key: 'send', label: changedAfterSending(contract) ? t('Send again') : contract.sent_at ? t('Resend to client') : t('Send to client'),
                  icon: <Send />,
                  onSelect: () => openSend(contract),
                }]),
            ...(rider
              ? [
                  { key: 'share-link', label: t('Share web link'), icon: <Link />, onSelect: () => handleShareRiderLink(contract) },
                  { key: 'new-version', label: t('New version'), icon: <Copy />, onSelect: () => handleNewVersion(contract) },
                ]
              : [{ key: 'signed', label: t('Mark as signed'), icon: <FileSignature />, onSelect: () => handleMarkSigned(contract) }]),
          ]
        : !rider
          ? [{ key: 'attach', label: contract.file_url ? t('Replace the signed copy') : t('Attach the signed copy'), icon: <Paperclip />, onSelect: () => pickSignedCopy(contract) }]
          : []),
      ...(!rider && contract.event_id ? [{ key: 'another', label: t('Another contract for this gig'), icon: <Plus />, onSelect: () => startAnother(contract) }] : []),
      {
        key: 'delete', label: t('Delete'),
        icon: <Trash2 />,
        onSelect: () => setPendingDelete(contract),
        danger: true,
      },
    ];
  };
  // The sheet keeps its words while it goes down.
  // The app's messages show above the button at the bottom, on the list and on a document.
  const listBar = useToastClear();
  const pageBar = useToastClear();
  const menuShown = useRef<Contract | null>(null);
  if (menuFor) menuShown.current = menuFor;
  const bothKinds = contracts.some(isRider) && contracts.some((c) => !isRider(c));

  /* The open document: its facts and its actions. On the dark sheet (phones,
     the Duo) or light in the tablet hub's detail column. */
  /** What a saved contract's gig or quote says now and it doesn't, in words; its date alone has its own card (#170). */
  const docChanges = (c: Contract): string[] => {
    if (isRider(c) || c.status === 'signed' || !gigNow || gigNow.id !== c.event_id) return [];
    const now = gigNow.gig ? factsOfGig(gigOnNight(gigNow.gig, c.event_date), gigNow.terms) : null;
    const text = c.content ?? '';
    const known = overOf(c);
    const was = overOrText(c);
    const here = factsOfDocument({ date: c.event_date?.slice(0, 10) ?? '', client: c.client_name ?? '', email: c.client_email ?? '', text }, was);
    const all = gigChanges(was, now, here).filter((x) => !(x.what === 'date' && (c.gig_date_kept?.slice(0, 10) === x.now || !neverSent(c))));
    // The quote's money: another one than when it was written; not known, only said before it goes out.
    const terms = text.trim() ? gigNow.terms : null;
    const moved = !!terms && (known?.fee ? !sameMoney({ fee: known.fee, deposit: known.deposit ?? '' }, terms) : neverSent(c));
    const money = !terms || !moved ? [] : !saysAmount(text, terms.fee) ? [moneyWords('fee', terms.fee, t)] : !saysDeposit(text, terms.deposit) ? [moneyWords('deposit', terms.deposit, t)] : [];
    if (stillAsksPaid(text, gigNow.terms)) money.push(t('The client has paid it all. The text still says money is due. Change it before you send.'));
    const older = olderDateIn(text, known);
    if (older && !all.some((x) => x.what === 'date')) money.push(otherDateWords(older));
    const other = otherFeeIn(text, known, c.event_id ?? null, gigNow.terms);
    if (other) money.push(t('The text still has the fee of the other gig, {fee}. Change it before you send.', { fee: other }));
    return !money.length && !older && all.every((x) => x.what === 'date') ? [] : [...all.map((x) => changeWords(x, t)), ...money];
  };
  const changesCard = (c: Contract, light: boolean) => {
    const lines = docChanges(c);
    if (!lines.length) return null;
    const title = changesTitle(overOf(c));
    if (!neverSent(c)) return <ChangedCard light={light} title={title} lines={lines} note={t('The client still has it as you sent it. To change it, tap Edit, then send it again.')} />;
    return (
      <ChangedCard light={light} title={title} lines={lines}>
        <PillButton size="md" variant="outline" fullWidth={false} className={cn(WRAP_MD, light ? undefined : SHEET_OUTLINE)} icon={<RefreshCw className="w-4 h-4 shrink-0" />} disabled={!!busy} onClick={() => openEdit(c)}>
          {t('Review and update')}
        </PillButton>
        <PillButton
          size="md"
          variant="ghost"
          fullWidth={false}
          className={cn(WRAP_MD, light ? undefined : 'text-sheet-foreground')}
          onClick={() => {
            keepOver(userId, bandId, c.id, { ...overOrText(c), relinked: undefined, textDate: undefined, otherFee: undefined, ...(gigNow?.gig ? factsOfGig(gigOnNight(gigNow.gig, c.event_date), gigNow.terms) : {}), ...(gigNow?.terms ? { fee: gigNow.terms.fee, deposit: gigNow.terms.deposit } : {}) });
            setKeptTick((n) => n + 1);
          }}
        >
          {t('Keep it as it is')}
        </PillButton>
      </ChangedCard>
    );
  };

  /** The quote's price is not the one the client accepted, and the text says the quote's. Nothing is rewritten: it is said while it can still be put right. */
  const apartCard = (text: string, terms: QuoteTerms | null | undefined, light: boolean) => {
    const lines = apartIn(text, terms);
    if (!lines.length) return null;
    return (
      <ChangedCard light={light} title={t('The client accepted an earlier version')} lines={lines.map((d) => apartText(d, t, 'contract'))}>
        {onAskClient && (
          <PillButton size="md" variant="outline" fullWidth={false} className={cn(WRAP_MD, light ? undefined : SHEET_OUTLINE)} disabled={!!busy} onClick={() => askAbout(terms!.apart!.quoteId)}>
            {t('Ask the client about the change')}
          </PillButton>
        )}
      </ChangedCard>
    );
  };
  const askAbout = (quoteId: string) =>
    leaveForm(() => {
      setSendingId(null);
      onAskClient?.(quoteId);
    });
  /** The same, of a contract saved and not out yet. */
  const apartOfDoc = (c: Contract) => (isRider(c) || c.status === 'signed' || !neverSent(c) || !gigNow || gigNow.id !== c.event_id ? null : gigNow.terms);

  const docInfo = (c: Contract, light: boolean) => (
          <div className="flex flex-col gap-2">
            {actionError && <FormError>{actionError}</FormError>}
            {notMarked && actionError === notMarked.message && (
              <PillButton variant="outline" className={cn(WRAP, 'self-start')} icon={<Send className="w-[18px] h-[18px] shrink-0" />} loading={isBusy(notMarked.contract.id, 'link')} disabled={!!busy} onClick={handleMarkRiderSent}>
                {t('Mark as sent')}
              </PillButton>
            )}
            {notice && <p role="status" className="bw-body-sm text-success">{notice}</p>}
            <ContractProgress contract={timed(c)} now={now} light={light} />
            {changesCard(c, light)}
            {apartCard(c.content ?? '', apartOfDoc(c), light)}
            {/* 12-20 #170: the gig moved away from the document's date. */}
            {(() => {
              const moved = movedTo(c);
              // Told with the rest, on a draft.
              if (!moved || (neverSent(c) && docChanges(c).length)) return null;
              const resend = !!c.sent_at || c.status === 'signed';
              return (
                <div
                  data-testid="gig-moved"
                  className={cn('flex flex-col gap-3 p-4 rounded-[16px] min-w-0', light ? 'bg-card text-card-foreground' : 'bg-sheet-foreground/[0.08]')}
                >
                  <p className="flex items-start gap-2 bw-body-md [overflow-wrap:anywhere]">
                    <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden />
                    {t('The gig moved to {date}.', { date: formatContractDate(moved, intlLocale()) })}
                  </p>
                  {/* Review H2: long labels (de, es, fr, it) wrap instead of running out at 320 px. */}
                  <PillButton size="md" className={WRAP_MD} icon={<RefreshCw className="w-4 h-4 shrink-0" />} loading={isBusy(c.id, 'version')} disabled={!!busy} onClick={() => handleFollowGig(c, moved)}>
                    {resend ? t('Update and send again') : t('Update the date')}
                  </PillButton>
                  {/* Review M3: the date the client agreed stays; the warning goes. */}
                  <PillButton
                    size="md"
                    variant="outline"
                    className={cn(WRAP_MD, light ? undefined : SHEET_OUTLINE)}
                    disabled={!!busy}
                    onClick={() => void keepDate(c, moved)}
                  >
                    {t('Keep this date')}
                  </PillButton>
                </div>
              );
            })()}
            {/* 12-20 #168: edited after the client got it. */}
            {changedAfterSending(c) && (
              <p data-testid="changed-after-sending" className={cn('flex items-start gap-2 p-4 rounded-[16px] bw-body-md [overflow-wrap:anywhere]', light ? 'bg-card text-card-foreground' : 'bg-sheet-foreground/[0.08]')}>
                <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden />
                {t('Changed after sending: the client still has the version sent before.')}
              </p>
            )}
            {/* 12-20 #166: the signed copy the client sent back. Review H1/L2:
                shown whenever the contract has one; once the contract went back
                to Draft it is the copy of the version signed before. */}
            {!isRider(c) && (
              c.file_url ? (
                <SheetInfo light={light} label={c.status === 'signed' ? t('Signed copy') : t('Signed copy of the earlier version')}>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <PillButton size="sm" fullWidth={false} variant={light ? 'outline' : 'white'} icon={<Eye className="w-4 h-4" />} onClick={() => void openSignedCopy(c)}>
                      {t('View')}
                    </PillButton>
                    {c.status === 'signed' && (
                      <PillButton
                        size="sm"
                        fullWidth={false}
                        variant="outline"
                        className={light ? undefined : SHEET_OUTLINE}
                        icon={<Paperclip className="w-4 h-4" />}
                        loading={attachingId === c.id}
                        disabled={!!attachingId}
                        onClick={() => pickSignedCopy(c)}
                      >
                        {t('Replace')}
                      </PillButton>
                    )}
                  </div>
                </SheetInfo>
              ) : null
            )}
            {docActions(c, light, 'more')}
            {/* The document as the client reads it. */}
            <ContractPaper
              band={bandName}
              title={c.title}
              headingLevel="p"
              facts={factsOf(t, { client: c.client_name, email: c.client_email, event: c.event_name, date: c.event_date?.slice(0, 10), until: c.expires_at?.slice(0, 10), version: isRider(c) ? c.version ?? 1 : null })}
              text={c.content ?? ''}
              empty={<p className="bw-body-md text-muted-foreground">{c.status === 'signed' ? t('This document has no text.') : t('No text yet. Tap Edit to write it.')}</p>}
            />
            {!isRider(c) && c.event_id && (
              <PillButton size="md" variant="ghost" className={cn(WRAP_MD, light ? undefined : 'text-sheet-foreground')} icon={<Plus className="w-4 h-4 shrink-0" />} disabled={!!busy} onClick={() => startAnother(c)}>
                {t('Another contract for this gig')}
              </PillButton>
            )}
          </div>
  );
  // Dec 22: one lime button, the next thing to do with it; the rest under it, smaller. Review H2: labels wrap
  // (de "UNTERSCHRIEBENE KOPIE ANHÄNGEN") instead of running out of a 320 px phone.
  /** The next step in the thumb's reach (`next`), or the other actions, in the page under where it stands (`more`). */
  const docActions = (c: Contract, light: boolean, part: 'next' | 'more') => {
    const next = nextStep(timed(c), now);
    const big = { className: WRAP };
    const small = { size: 'md' as const, variant: 'outline' as const, fullWidth: false, className: cn(WRAP_MD, 'flex-1 basis-auto', light ? undefined : SHEET_OUTLINE) };
    const icon = (Icon: typeof Send, isNext: boolean) => <Icon className={cn('shrink-0', isNext ? 'w-[18px] h-[18px]' : 'w-4 h-4')} />;
    const open = c.status !== 'signed';
    const send = (isNext: boolean) => (
      <PillButton key="send" {...(isNext ? big : small)} icon={icon(Send, isNext)} disabled={!!busy} onClick={() => openSend(c)}>
        {changedAfterSending(c) ? t('Send again') : c.sent_at ? t('Resend') : t('Send')}
      </PillButton>
    );
    const sign = (isNext: boolean) => (
      <PillButton key="sign" {...(isNext ? big : small)} icon={icon(FileSignature, isNext)} loading={isBusy(c.id, 'sign')} disabled={!!busy} onClick={() => handleMarkSigned(c)}>
        {t('Mark as signed')}
      </PillButton>
    );
    const edit = (isNext: boolean) => (
      <PillButton key="edit" {...(isNext ? big : small)} icon={icon(Pencil, isNext)} disabled={!!busy} onClick={() => openEdit(c)}>
        {t('Edit')}
      </PillButton>
    );
    if (part === 'next')
      return next && (
      <div data-testid="doc-next">
        {next === 'send' && send(true)}
        {next === 'sign' && sign(true)}
        {next === 'edit' && edit(true)}
        {next === 'attach' && (
          <BottomAction words={t('Attach')} about={t('The signed copy')} spoken={t('Attach the signed copy')} className={WRAP} icon={icon(Paperclip, true)} loading={attachingId === c.id} disabled={!!busy || !!attachingId} onClick={() => pickSignedCopy(c)} />
        )}
      </div>
      );
    return (
        <div className="flex flex-wrap gap-2 min-w-0 pb-2" data-testid="doc-actions">
          {open && next !== 'send' && !gigPlayed(timed(c), now) && send(false)}
          {open && next !== 'edit' && edit(false)}
          {open && !isRider(c) && next !== 'sign' && sign(false)}
          {open && isRider(c) && (
            <PillButton {...small} icon={icon(Link, false)} loading={isBusy(c.id, 'link')} disabled={!!busy} onClick={() => handleShareRiderLink(c)}>
              {t('Web link')}
            </PillButton>
          )}
          <PillButton {...small} icon={icon(Download, false)} loading={isBusy(c.id, 'download')} disabled={!!busy} onClick={() => handleDownloadPdf(c)}>
            PDF
          </PillButton>
        </div>
    );
  };
  const docList = (
    <>
        {actionError && !viewingContract && <FormError>{actionError}</FormError>}
        {notMarked && actionError === notMarked.message && !viewingContract && (
          <PillButton variant="outline" className={cn(WRAP, 'self-start')} icon={<Send className="w-[18px] h-[18px] shrink-0" />} loading={isBusy(notMarked.contract.id, 'link')} disabled={!!busy} onClick={handleMarkRiderSent}>
            {t('Mark as sent')}
          </PillButton>
        )}
        {notice && !viewingContract && (
          <p role="status" className="bw-body-sm text-success">{notice}</p>
        )}

        {/* Documents */}
        <SavedCopyLine savedAt={savedAt} />
        <NoMatch
          read={!loading && !loadError}
          when={contracts.length > 0 && filteredContracts.length === 0}
          query={searchQuery}
          onClear={() => setSearchQuery('')}
          filter={selectedTab === 'All' ? null : { name: tabLabel(selectedTab), onClear: () => setSelectedTab('All') }}
        />
        {loading ? (
          <SkeletonRows label={t('Loading documents')} lead="date" withAction />
        ) : loadError ? (
          <LoadFailed message={t('Couldn\'t load documents')} onRetry={loadContracts} />
        ) : contracts.length === 0 ? (
          twoUp ? null : <EmptyState title={t('No documents yet')}>{t('Pick a gig and the contract fills itself in. You read it and send it.')}</EmptyState>
        ) : filteredContracts.length === 0 ? null : (
          <div className="flex flex-col gap-6" data-testid="docs-list">
          {PLACES.map((place) => {
            const docs = filteredContracts.filter((c) => placeOf(c) === place);
            if (!docs.length) return null;
            const name = place === 'turn' ? t('Your turn') : place === 'waiting' ? t('Waiting for the client') : t('Done', { context: 'docs' });
            // A long tail of done ones waits folded, unless it is all there is or it is being looked for.
            const folds = place === 'done' && !q && docs.length > 3 && docs.length < filteredContracts.length;
            const shown = !folds || doneShown;
            return (
          <section key={place} className="flex flex-col gap-3" aria-label={name} data-testid={`docs-${place}`}>
            {folds ? (
              <button type="button" aria-expanded={shown} aria-controls="docs-done-list" onClick={() => setDoneShown((v) => !v)} className="min-h-11 flex items-center gap-2 text-left bw-label-md text-foreground">
                <span className="flex-1">{name} · {docs.length}</span>
                <ChevronDown className={cn('w-5 h-5 transition-transform motion-reduce:transition-none', shown && 'rotate-180')} aria-hidden />
              </button>
            ) : (
              <HomeLabel turn={place === 'turn'}>{name} · {docs.length}</HomeLabel>
            )}
          {/* isolate: the rows' raised parts ("…", the next step) stack inside the list, so they scroll under the pinned new-document button. */}
          {shown && (
          <ul id={place === 'done' ? 'docs-done-list' : undefined} className="isolate rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border" aria-label={t('Documents ({count})', { count: docs.length })}>
            {docs.map((contract) => {
              const rider = isRider(contract);
              const status = effectiveStatus(timed(contract), now);
              const showEventName =
                !!contract.event_name && !sameText(contract.event_name, contract.title) && !sameText(contract.event_name, contract.client_name);
              const on = contract.event_date ? parseLocalDate(contract.event_date.slice(0, 10)) : null;
              const gigDay = on && !isNaN(on.getTime()) ? on : null;
              const meta = [
                rider ? `${t('Rider')} v${contract.version ?? 1}` : t('Contract'),
                contract.client_name,
                showEventName ? contract.event_name : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const moved = movedTo(contract);
              const rowBusy = isBusy(contract.id);
              const open = !!hubShell && litId === contract.id;
              const next = place === 'done' ? null : nextStep(timed(contract), now);
              const step =
                next === 'send'
                  ? { label: changedAfterSending(contract) ? t('Send again') : contract.sent_at ? t('Resend') : t('Send'), run: () => openSend(contract) }
                  : next === 'sign'
                    ? { label: t('Mark as signed'), run: () => handleMarkSigned(contract) }
                    : next === 'edit'
                      ? { label: t('Edit'), run: () => openEdit(contract) }
                      : next === 'attach'
                        ? { label: t('Attach the signed copy'), run: () => pickSignedCopy(contract) }
                        : null;
              return (
                <li key={contract.id} className={cn('@container relative px-4 py-3', open && 'bw-row-open')}>
                  {/* The next step under the words; beside them where there is room. */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] @[560px]:grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 items-start">
                    <button
                      type="button"
                      onClick={() => handleView(contract)}
                      aria-current={open ? 'true' : undefined}
                      data-hub-row
                      data-large-stack
                      className="min-w-0 min-h-11 flex flex-wrap items-start gap-x-3 gap-y-1 text-left rounded-[16px] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-foreground after:absolute after:inset-0 after:content-['']"
                    >
                      {/* The title is written first, for who listens: it tells one row from the next. The day and the state are seen before it. */}
                      <span className="flex-1 basis-32 min-w-0 flex flex-col gap-1">
                        <span role="heading" aria-level={3} className={cn(ROW_TITLE, 'line-clamp-2 [overflow-wrap:anywhere]')}>{contract.title}</span>
                        <span className="order-first"><StatusLine contract={contract} status={status} words={statusWords(timed(contract), now, t)} /></span>
                        <span><MetaLine text={meta} className="bw-label-sm text-muted-foreground" /></span>
                        {moved && (
                          <span className="flex items-start gap-1.5 bw-body-sm font-medium">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                            {t('The gig moved to {date}.', { date: formatContractDate(moved, intlLocale()) })}
                          </span>
                        )}
                      </span>
                      {/* The gig's day, as in the quotes' and the calendar's rows. */}
                      <span className="order-first w-11 shrink-0 flex flex-col items-center gap-0.5 pt-0.5 text-center">
                        {gigDay ? (
                          <>
                            <span className="bw-label-xs text-muted-foreground">{dateName(gigDay, { month: 'short' })}</span>
                            <span className={ROW_TITLE}>{gigDay.getDate()}</span>
                            {gigDay.getFullYear() !== now.getFullYear() && <span className="bw-label-xs text-muted-foreground">{gigDay.getFullYear()}</span>}
                          </>
                        ) : rider ? (
                          <ScrollText className="w-[22px] h-[22px] mt-1" aria-hidden />
                        ) : (
                          <FileText className="w-[22px] h-[22px] mt-1" aria-hidden />
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        // Safari gives no focus to a tapped button: what the sheet opens gives it back here.
                        e.currentTarget.focus({ preventScroll: true });
                        setMenuFor(contract);
                      }}
                      aria-label={t('Actions for {title}', { title: contract.title })}
                      aria-haspopup="dialog"
                      disabled={rowBusy}
                      className="@[560px]:col-start-3 relative z-10 shrink-0 -mr-2 w-11 h-11 flex items-center justify-center rounded-full text-foreground"
                    >
                      {rowBusy ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : <MoreHorizontal className="w-[18px] h-[18px]" />}
                    </button>
                  {/* Open beside the list, its next step is there, at the foot of its page. */}
                  {step && !(beside && open) && (
                    <button
                      type="button"
                      onClick={step.run}
                      disabled={!!busy || !!attachingId}
                      aria-label={`${step.label}: ${contract.title}`}
                      className="col-span-2 @[560px]:col-span-1 @[560px]:col-start-2 @[560px]:row-start-1 relative z-10 justify-self-end mt-2 @[560px]:mt-0 min-h-11 px-4 py-1 rounded-full border-[1.5px] border-foreground/40 bw-label-sm text-foreground transition-transform active:scale-[var(--press-scale,0.97)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                    >
                      {step.label}
                    </button>
                  )}
                  </div>

                </li>
              );
            })}
          </ul>
          )}
          </section>
            );
          })}
          </div>
        )}
    </>
  );
  /** Whether something typed for this new document waits on the device. */
  const draftWaits = (slot: string) => !!readFormDraft(draftKeyFor(slot)) || !!readFormDraft(olderDraftKeyFor(slot));
  const pickerOpen = !!picking && !showCreateModal;
  const pickable = useMemo(
    () =>
      pickerOpen
        ? linkableEvents.map((e) => ({
            // As it is said in the list, so it goes in the document.
            ...gigWithClient(e, gigTerms[e.id]),
            has: !!(picking === 'rider' ? riderOfGig(contracts, e.id) : contractOfGig(contracts, e.id)),
            quoted: !!gigTerms[e.id],
            unfinished: draftWaits(slotOfGig(picking ?? 'contract', e.id)),
          }))
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the drafts are read again each time the picker opens
    [pickerOpen, picking, linkableEvents, contracts, gigTerms],
  );
  /** The drafts no gig in the list opens (no gig, a blank document, a gig that has passed or got its document since). */
  const unfinished = useMemo<UnfinishedDraft[]>(() => {
    const prefix = draftKeyFor('-')?.slice(0, -1);
    if (!pickerOpen || !prefix) return [];
    const listed = new Set(pickable.filter((g) => !g.has).map((g) => slotOfGig(picking ?? 'contract', g.id)));
    const slots = new Set(
      listFormDraftKeys('contract')
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length).split(':')[0])
        .filter((slot) => NEW_SLOT.test(slot) && !listed.has(slot)),
    );
    return [...slots]
      .map((slot) => ({ slot, draft: readFormDraft<DocDraft>(draftKeyFor(slot)) ?? readFormDraft<DocDraft>(olderDraftKeyFor(slot)) }))
      .filter((x): x is { slot: string; draft: OfferedDraft } => !!x.draft && (x.draft.value.type === 'rider') === (picking === 'rider'))
      .sort((a, b) => b.draft.savedAt.localeCompare(a.draft.savedAt))
      .map(({ slot, draft }) => ({ slot, title: draft.value.title?.trim() || draft.value.eventName?.trim() || '', savedAt: draft.savedAt }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [pickerOpen, picking, pickable]);
  /** The gig has its contract already: said, not a second one by mistake. */
  const already = showCreateModal && !editingId && formType === 'contract' && formEventId ? contractOfGig(contracts.filter((c) => c.id !== rowId.current), formEventId) : null;
  /** Started on purpose, next to the one the gig has. */
  const another = !!draftSlot?.endsWith(AGAIN);
  const openAlready = () =>
    formGuard.leave(() => {
      closeForm();
      setPicking(null);
      setViewingId(already!.id);
    });
  /** What is typed here becomes that second one: its draft moves with it. */
  const makeAnother = () => {
    const slot = `${slotOfGig('contract', formEventId!)}${AGAIN}`;
    const key = draftKeyFor(slot);
    if (draftKey && key && !readFormDraft(key)) moveFormDraft(draftKey, key);
    setDraftSlot(slot);
  };
  const formHeading = editingId ? (formType === 'contract' ? t('Edit contract') : t('Edit rider')) : t('Read it, then send it');
  const facts = factsOf(t, { client: formClientName, email: formClientEmail, event: formEventName, date: formEventDate, until: formValidUntil });
  const titleField = (
    <PillField ref={titleRef} label={t('Document title *')} value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder={t('Performance agreement 2026')} error={titleError} />
  );
  const clientField = (
    <PillField ref={clientRef} label={t('Client / venue *')} value={formClientName} onChange={(e) => setFormClientName(e.target.value)} placeholder="Hotel Arts & Club" autoComplete="off" error={clientError} />
  );
  const emailField = (
    <PillField
      ref={emailRef}
      label={t('Client email')}
      type="email"
      inputMode="email"
      autoCapitalize="none"
      autoCorrect="off"
      value={formClientEmail}
      onChange={(e) => setFormClientEmail(e.target.value)}
      placeholder="events@venue.com"
      error={emailError}
      // #162: the gig picked has no email: say so instead of keeping the previous client's.
      hint={asked.email ? t('Only to send it by email.') : formEventId && gigFilled && !gigFilled.clientEmail && !formClientEmail.trim() ? t('Not in the gig, add it') : undefined}
    />
  );
  const eventField = <PillField label={t('Event name')} value={formEventName} onChange={(e) => setFormEventName(e.target.value)} placeholder={t('Annual gala night')} />;
  const dateField = <PillField label={t('Event date')} type="date" value={formEventDate} onChange={(e) => setFormEventDate(e.target.value)} />;
  const untilField = <PillField label={t('Valid until')} type="date" value={formValidUntil} onChange={(e) => setFormValidUntil(e.target.value)} />;
  const detailsLine = [asked.client ? '' : formClientName, asked.event ? '' : formatContractDate(formEventDate || null, intlLocale()), formValidUntil ? t('Valid until {date}', { date: formatContractDate(formValidUntil, intlLocale()) }) : t('No end date')].filter(Boolean).join(' · ');
  const standard = formType === 'contract' && !quoteTerms && formNotes === standardTerms('contract', getLocale(), stageUnits);
  const textError = textMissing && !formNotes.trim();
  const editText = () => {
    setWriting(true);
    window.requestAnimationFrame(() => document.getElementById(textId)?.focus());
  };
  const textDone = () => {
    setWriting(false);
    window.requestAnimationFrame(() => editTextRef.current?.focus());
  };
  /** The document's text: as the client reads it, or being written. */
  const docText = writing ? (
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={textId} className="bw-label-sm text-muted-foreground">
            {formType === 'rider' ? t('Requirements & notes') : t('Notes & terms')}
          </label>
          {formNotes.trim() ? (
            !editingId && (
              <button type="button" onClick={textDone} className="inline-flex items-center gap-1.5 min-h-11 px-1 bw-button-sm text-foreground">
                <Check className="w-4 h-4" aria-hidden />
                {t('Done')}
              </button>
            )
          ) : (
            <button
              type="button"
              // #165: from a quote, its own fee, deposit and cancellation, never the standard ones.
              onClick={() => {
                setFormNotes(quoteTerms && formType === 'contract' ? quoteTerms.notes : standardTerms(formType, getLocale(), stageUnits));
                setTermsApart(false);
              }}
              className="inline-flex items-center gap-1.5 min-h-11 px-1 bw-button-sm text-foreground"
            >
              <Sparkles className="w-4 h-4" aria-hidden />
              {formType === 'rider' ? t('Use standard rider') : t('Use standard terms')}
            </button>
          )}
        </div>
        <textarea
          id={textId}
          value={formNotes}
          onChange={(e) => setFormNotes(e.target.value)}
          placeholder={t('Technical specifications, load-in requirements, hospitality…')}
          rows={formNotes.length > 200 ? 12 : 5}
          aria-invalid={textError || undefined}
          aria-describedby={textError ? `${textId}-error` : undefined}
          className="w-full px-4 py-3.5 rounded-[24px] bg-field border border-border bw-body-lg text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-2 focus:border-foreground resize-none"
        />
        {textError && (
          <div id={`${textId}-error`}>
            <FormError>{t('Write the text first: it is what the client gets.')}</FormError>
          </div>
        )}
      </div>
    ) : (
      <ContractPaper
        band={bandName}
        title={formTitle}
        facts={facts}
        text={formNotes}
        action={
          <button
            ref={editTextRef}
            type="button"
            onClick={editText}
            className="self-start inline-flex items-center gap-2 min-h-11 px-4 rounded-full border border-foreground bw-button-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2"
          >
            <Pencil className="w-4 h-4" aria-hidden />
            {t('Edit the text')}
          </button>
        }
      />
    );
  /** What the app filled in by itself: closed, there to check or change. */
  const detailsRow = (
    <section className="rounded-[24px] bg-card text-card-foreground">
      <button
        type="button"
        aria-expanded={detailsOpen}
        aria-controls="contract-details"
        onClick={() => setDetailsOpen((v) => !v)}
        className="w-full min-h-14 px-4 py-3 flex items-center gap-3 rounded-[24px] text-left outline-none focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="bw-label-md">{t('Details')}</span>
          {!detailsOpen && <span className="bw-body-sm text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{detailsLine}</span>}
        </span>
        <ChevronRight className={cn('w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none', detailsOpen && 'rotate-90')} aria-hidden />
      </button>
      <div id="contract-details" hidden={!detailsOpen} className={cn('px-4 pt-2 pb-5 flex-col gap-6', detailsOpen && 'flex')}>
        {detailsOpen && (
          <>
            {editingId && (
              <fieldset className="flex flex-col gap-2">
                <legend className="bw-label-sm text-muted-foreground mb-2">{t('Document type')}</legend>
                <div className="flex flex-wrap gap-2">
                  <Selector size="md" selected={formType === 'contract'} onClick={() => setFormType('contract')} icon={<FileText className="w-4 h-4" />}>
                    {t('Contract')}
                  </Selector>
                  <Selector size="md" selected={formType === 'rider'} onClick={() => setFormType('rider')} icon={<ScrollText className="w-4 h-4" />}>
                    {t('Rider')}
                  </Selector>
                </div>
              </fieldset>
            )}
            {(!!editingId || draftSlot === 'other' || draftSlot === 'new') && (linkableEvents.length > 0 || formEventId || eventsFailed) && (
              <fieldset className="min-w-0 flex flex-col gap-2">
                <legend className="bw-label-sm text-muted-foreground mb-2">{t('For a band event')}</legend>
                {eventsFailed && (
                  <LoadFailed compact message={t('Couldn’t load your gigs')} onRetry={() => setEventsAttempt((n) => n + 1)} />
                )}
                {(!eventsFailed || formEventId) && (
                <FilterRow
                  label={t('For a band event')}
                  choices={[
                    { key: '', label: t('None') },
                    // The one it has isn't in the list (over, or not read yet): it is still named.
                    ...(formEventId && !linkableEvents.some((e) => e.id === formEventId) ? [{ key: formEventId, label: formEventName || t('Linked event'), end: '' }] : []),
                    ...linkableEvents.map((ev) => ({ key: ev.id, label: ev.title, end: ev.event_date ? chipDay(ev.event_date) : '' })),
                  ]}
                  value={formEventId ?? ''}
                  onPick={(id) => {
                    const gig = linkableEvents.find((e) => e.id === id);
                    if (gig || !id) linkEvent(gig ?? null);
                  }}
                />
                )}
                {!eventsFailed && <p className="bw-body-sm text-muted-foreground">{t('Fills in the event, date and client from the gig.')}</p>}
              </fieldset>
            )}
            {!asked.title && titleField}
            {!asked.event && eventField}
            {!asked.client && clientField}
            {!asked.email && emailField}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3">
              {!asked.event && dateField}
              {untilField}
            </div>
          </>
        )}
      </div>
    </section>
  );
  const gets = formType === 'contract' && draftSlot !== 'other' && (
    <GetsCard gets={formGets} email={formClientEmail} terms={quoteTerms} onAddPlace={canAddPlace ? addPlace : undefined}>
      {apartNow && (
        <p role="status" data-testid="terms-apart" className="flex items-start gap-2 bw-body-md">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
          <span className="min-w-0">{t('The text below was written without these terms. Check it before you send.')}</span>
        </p>
      )}
      {apartNow && !formChanges.length && canRewrite() && rewriteButton}
      {olderDate && (
        <p role="status" data-testid="other-date" className="flex items-start gap-2 bw-body-md">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
          <span className="min-w-0">{otherDateWords(olderDate)}</span>
        </p>
      )}
      {otherFee && (
        <p role="status" data-testid="other-fee" className="flex items-start gap-2 bw-body-md">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
          <span className="min-w-0">{t('The text still has the fee of the other gig, {fee}. Change it before you send.', { fee: otherFee })}</span>
        </p>
      )}
    </GetsCard>
  );
  const asksSomething = asked.title || asked.client || asked.email || asked.event;
  const askedFields = asksSomething && (
    <>
      {asked.title && titleField}
      {asked.client && clientField}
      {asked.email && emailField}
      {asked.event && (
        <>
          {eventField}
          {dateField}
        </>
      )}
    </>
  );
  // On the Duo as a laptop, over the fold: what the client gets, to read while the fields are filled in under it. A rider and
  // a blank document: the page itself, as it is so far. Never a field: the hinge moved while typing would make it again.
  const paperUp = laptop && !gets;
  const docTop =
    gets || (writing ? <ContractPaper band={bandName} title={formTitle.trim() || t('Untitled document')} facts={facts} text="" headingLevel="p" /> : docText);

  const docOverlays = (
    <>
      {createPortal(
        <>
          {pickerOpen && (
            <ContractGigPicker
              kind={picking ?? 'contract'}
              gigs={pickable}
              loading={!eventsLoaded}
              failed={eventsFailed}
              onRetry={() => setEventsAttempt((n) => n + 1)}
              drafts={unfinished}
              onDraft={pickDraft}
              onPick={pickGig}
              onNoGig={pickNoGig}
              onRider={() => setPicking('rider')}
              onBlank={pickBlank}
              onBack={() => setPicking(null)}
              returnTo={pickedId}
            />
          )}
          {preparing && (
            <div className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] flex flex-col bg-background text-foreground" data-bw-composer="">
              <ScreenHeader pane onBack={() => stopPreparing.current()} overline={formBand ?? t('New document')} title={t('New contract')} titleSize="h1" />
              <SkeletonRows label={t('Loading documents')} className="m-4 w-auto" />
            </div>
          )}
        </>,
        document.body,
      )}
      {/* Create document — full screen */}
      {/* On <body>, not inside the list-column hub, which clips fixed layers. */}
      {createPortal(
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'tween', duration: 0.25 }}
            // A composer: on a tablet the nav steps away and the form fills the
            // pane with its action at the bottom (tablet.css); in Duo Laptop
            // pose the header holds the Display, fields and action the Deck.
            data-bw-composer=""
            ref={formRef}
            tabIndex={-1}
            role={twoPane ? 'region' : 'dialog'}
            aria-modal={twoPane ? undefined : 'true'}
            aria-label={formHeading}
            data-testid="contract-form"
            className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] flex flex-col bg-background text-foreground outline-none"
          >
            <div className={cn('shrink-0 flex flex-col', laptop && 'max-h-[var(--bw-display-h)]')}>
              <ScreenHeader
                pane
                onBack={() => formGuard.leave(closeForm)}
                overline={[formBand, editingId ? t('Edit document') : formType === 'rider' ? t('New rider') : draftSlot === 'other' ? t('New document') : t('New contract')].filter(Boolean).join(' · ')}
                title={formHeading}
                titleSize="h1"
              />
              {laptop && (
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <fieldset disabled={refused} className="px-4 pt-4 pb-3 w-full flex flex-col gap-6">{docTop}</fieldset>
                </div>
              )}
            </div>

            <div className={cn('flex-1 overflow-y-auto px-4 pt-6 pb-8 w-full flex flex-col gap-6', !laptop && 'max-w-xl')}>
              {offeredDraft && !refused && (
                <div role="status" data-testid="contract-draft-offered" className="rounded-2xl border border-border bg-muted/40 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 max-w-full">
                    <p className="bw-body-md">{t('You have an unsaved draft from {date}.', { date: dateName(new Date(offeredDraft.savedAt), { day: 'numeric', month: 'short' }) })}</p>
                    {editingId && offeredDraft.value.base && !sameForm(offeredDraft.value.base, formBase) && <p className="bw-body-sm text-muted-foreground">{t('The document changed since then. Here it is as saved.')}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <PillButton size="sm" variant="outline" fullWidth={false} onClick={openOfferedDraft}>
                      {t('Open it')}
                    </PillButton>
                    <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => offerDraft(offeredDraft.value.behind ?? null)}>
                      {t('Discard')}
                    </PillButton>
                  </div>
                </div>
              )}
              <fieldset disabled={refused} className="contents">
              {already && another && (
                <p role="status" data-testid="another-contract" className="bw-body-md">{t('Another contract for this gig. The one it has stays as it is.')}</p>
              )}
              {already && !another && (
                <div role="status" data-testid="already-has-contract" className="rounded-[20px] bg-card p-4 flex flex-col gap-1">
                  <p className="bw-body-md min-w-0">{t('This gig already has a contract.')}</p>
                  <p className="bw-body-sm text-muted-foreground min-w-0">{contractStateText(contractStateOf([already]), t)}</p>
                </div>
              )}

              {unsentForm && apartCard(formNotes, readTerms ?? quoteTerms, true)}
              {formChanges.length > 0 && (
                <ChangedCard
                  light
                  title={changesTitle(writtenOver)}
                  lines={formChanges.map((c) => changeWords(c, t))}
                >
                  {rewriteButton}
                  <PillButton size="md" variant="ghost" fullWidth={false} className={WRAP_MD} onClick={keepDraftAsIs}>
                    {t('Keep it as it is')}
                  </PillButton>
                </ChangedCard>
              )}

              {/* What the app doesn't know: the only fields to fill in. */}
              {askedFields}

              {/* 12-20 #165, Dec 22: what the client gets, always in view: Details closed hides none of it. */}
              {!laptop && !editingId && gets}

              {standard && !editingId && <p className="bw-body-md" data-testid="standard-terms">{t('These are the standard terms: they don’t say your fee. Add it before you send.')}</p>}

              {quoteUnread && <LoadFailed compact message={t('Couldn’t load the quote')} onRetry={rereadQuote} retrying={rereading} />}
              {/* Being changed, Details first: contract or rider, tapped in it, never moves it under the finger. */}
              {!!editingId && detailsRow}
              {!laptop && !!editingId && gets}
              {(writing || !paperUp) && docText}
              {!editingId && detailsRow}
              </fieldset>
            </div>

            <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              <div className={cn('w-full flex flex-col gap-2', !laptop && 'max-w-[544px]')}>
                {conflict ? (
                  <div className="flex flex-col gap-3" data-bar-panel data-testid="contract-changed">
                    <p role="alert" className="bw-body-md flex gap-3 items-start">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                      <span className="min-w-0">
                        {conflict.status === 'signed'
                          ? t('This contract was signed while you were editing, so it can’t be changed. Your changes were not saved.')
                          : t('Someone else changed this document while you were editing. Your changes are still here, not saved yet.')}
                      </span>
                    </p>
                    {conflict.status !== 'signed' && (
                      <p className="bw-body-sm text-muted-foreground">{t('Load the latest version to see their changes (yours stay as a draft), or save yours over theirs.')}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <PillButton size="md" variant="outline" fullWidth={false} onClick={loadLatest} disabled={saving}>
                        {t('Load the latest version')}
                      </PillButton>
                      {conflict.status !== 'signed' && (
                        <PillButton size="md" variant="dark" fullWidth={false} onClick={saveMineInstead} loading={saving} disabled={!formTitle.trim() || !formClientName.trim() || !!emailError}>
                          {t('Save mine instead')}
                        </PillButton>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <SaveStatus save={persist} />
                    {!refused && (
                      editingId ? (
                        <PillButton spoken={t('Save changes')} className={WRAP} onClick={() => handleSaveContract()} loading={saving} idle={!formDirty && !persist.unsettled} icon={<FileText className="w-[18px] h-[18px]" />}>
                          {t('Save')}
                        </PillButton>
                      ) : already && !another ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <PillButton fullWidth={false} className={cn(WRAP, 'flex-[2_1_240px]')} onClick={openAlready} icon={<FileText className="w-[18px] h-[18px]" />}>
                            {t('Open contract')}
                          </PillButton>
                          <PillButton size="md" variant="ghost" fullWidth={false} className={cn(WRAP_MD, 'flex-[1_1_160px]')} onClick={makeAnother}>
                            {t('Make another contract')}
                          </PillButton>
                        </div>
                      ) : (
                        // Side by side where there is room: on a low screen the document keeps the height.
                        <div className="flex flex-wrap items-center gap-2">
                          <PillButton fullWidth={false} className={cn(WRAP, 'flex-[2_1_240px]')} onClick={() => handleSaveContract(true)} loading={saving && sendAfter.current} disabled={saving} icon={<Send className="w-[18px] h-[18px]" />}>
                            {t('Send')}
                          </PillButton>
                          <PillButton size="md" variant="ghost" fullWidth={false} className={cn(WRAP_MD, 'flex-[1_1_160px]')} onClick={() => handleSaveContract()} loading={saving && !sendAfter.current} disabled={saving}>
                            {t('Save for later')}
                          </PillButton>
                        </div>
                      )
                    )}
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}

      {/* Leaving the form with something typed: "Save as a draft?" (Dec 20 feedback 164). */}
      {formGuard.sheet}

      {/* View document (Figma Sheet, Style=Dark) */}
      <BwSheet
        // A gig or a chat opened from a notification is in front: the document waits beneath, as it was.
        open={!hubShell && !!viewingContract && !waits}
        scrolls={viewingContract ? leftScroll('contracts', `document ${viewingContract.id}`) : undefined}
        onClose={() => setViewingId(null)}
        overline={viewingContract ? statusLabel(effectiveStatus(timed(viewingContract), now), viewingContract) : undefined}
        title={viewingContract?.title ?? ''}
        zIndex={110}
        footer={
          viewingContract && (
            docActions(viewingContract, false, 'next')
          )
        }
      >
        {viewingContract && docInfo(viewingContract, false)}
      </BwSheet>

      {/* Send to client (12-20 #167: the ways to send first, like a quote). */}
      <ContractSendSheet
        contract={sendingContract}
        bandName={bandName}
        onClose={() => setSendingId(null)}
        makePdf={makeSendPdf}
        checkSend={checkSend}
        markSent={markSent}
        onCopyRiderLink={async (c) => {
          await handleShareRiderLink(c);
          setSendingId(null);
        }}
        contractLink={(c, lang) => contractShareLink(c.id, lang)}
        emailContract={emailContract}
        emailedAndMarked={emailedAndMarked}
        gets={sendingContract && !isRider(sendingContract) ? getsLine(t, whatClientGets(t, { text: sendingContract.content ?? '', date: sendingContract.event_date?.slice(0, 10) ?? '', venue: gigNow?.id === sendingContract.event_id && gigNow?.gig ? factsOfGig(gigNow.gig, gigNow.terms).venue : '', terms: gigNow?.id === sendingContract.event_id ? gigNow?.terms : null })) : undefined}
        changed={sendingContract ? docChanges(sendingContract) : undefined}
        accepted={sendingContract ? apartCard(sendingContract.content ?? '', apartOfDoc(sendingContract), false) : undefined}
        onSeeChanges={() => {
          setViewingId(sendingId);
          setSendingId(null);
        }}
      />

      {/* 12-20 #166: the signed copy, kept with the contract (admins only). */}
      <input
        ref={attachInput}
        type="file"
        accept={pickerAccept('.pdf,.png,.jpg,.jpeg,.heic,.webp,application/pdf,image/*')}
        className="hidden"
        data-testid="signed-copy-input"
        aria-label={t('Attach the signed copy')}
        onChange={(e) => void attachSignedCopy(e.target.files?.[0])}
      />

      <DeleteChatSheet
        open={confirmRewrite}
        tone="neutral"
        title={t('Replace the text?')}
        body={t('The quote’s terms take the place of the text, with anything you wrote in it. You can undo it.')}
        confirmLabel={t('Replace it')}
        confirmIcon={<RefreshCw className="w-[18px] h-[18px]" />}
        onCancel={() => setConfirmRewrite(false)}
        onConfirm={rewriteDraft}
      />
      {/* Review H1: the client signed this version; updating it asks first. */}
      <DeleteChatSheet
        open={!!confirmFollow}
        tone="neutral"
        title={t('Update the signed contract?')}
        body={confirmFollow ? t('The client signed the {date} version. It goes back to Draft and needs signing again.', { date: formatContractDate(confirmFollow.contract.event_date, intlLocale()) }) : undefined}
        confirmLabel={t('Update')}
        confirmIcon={<RefreshCw className="w-[18px] h-[18px]" />}
        onCancel={() => setConfirmFollow(null)}
        onConfirm={() => confirmFollow && void followGig(confirmFollow.contract, confirmFollow.date)}
      />

      <OptionsSheet open={!!menuFor} onClose={() => setMenuFor(null)} overline={menuShown.current?.title} zIndex={110} actions={menuShown.current ? rowActions(menuShown.current) : []} />

      <DeleteChatSheet
        open={!!pendingDelete}
        title={pendingDelete ? t('Delete "{title}"?', { title: pendingDelete.title }) : undefined}
        body={t('The document is removed for the whole band. Copies already sent to the client are not affected.')}
        deleting={!!pendingDelete && isBusy(pendingDelete.id, 'delete')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && handleDelete(pendingDelete)}
      />
    </>
  );
  // Tablet hub: the open document in the detail column, or sliding over.
  const docDetail =
    hubShell &&
    createPortal(
      <AnimatePresence>
        {viewingContract && (
          <motion.div
            key={viewingContract.id}
            {...paneMotion(beside)}
            {...besideList(beside)}
            {...waitsUnder(waits)}
            {...leftScroll('contracts', `document ${viewingContract.id}`)}
            className="bw-pane-detail bw-doc-detail fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden outline-none"
            style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
            ref={docRef}
            tabIndex={-1}
            role={beside ? 'region' : 'dialog'}
            aria-label={viewingContract.title}
            data-testid="doc-detail"
          >
            {beside ? (
              <PaneHead title={viewingContract.title} facts={statusLabel(effectiveStatus(timed(viewingContract), now), viewingContract)} />
            ) : (
              <ScreenHeader
                pane
                onBack={() => setViewingId(null)}
                overline={statusLabel(effectiveStatus(timed(viewingContract), now), viewingContract)}
                title={viewingContract.title}
                titleSize="h1"
              />
            )}
            <div className="bw-pane-col flex-1 px-4 pt-2 pb-4 w-full">{docInfo(viewingContract, true)}</div>
            {nextStep(timed(viewingContract), now) && (
              <div ref={pageBar} className="bw-sticky-cta bw-pane-col sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
                {docActions(viewingContract, true, 'next')}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
    );

  if (hubShell) {
    return (
      <>
        <HubLayout
          data-testid="contracts-hub"
          hub="contracts"
          title={t('Contracts & docs')}
          overline={bandName || undefined}
          onBack={onBack}
          backLabel={t('Go back')}
          actions={<AcademyHelpButton article="contracts-and-docs" />}
          search={contracts.length > 0 ? { value: searchQuery, onChange: setSearchQuery, placeholder: t('Search') } : undefined}
          tabs={bothKinds ? TABS.map((x) => ({ key: x, label: tabLabel(x), count: getTabCount(x) })) : undefined}
          tab={selectedTab}
          closeDetailOnTab={false}
          onTab={(k) =>
            leaveForm(() => {
              setViewingId(null);
              setSelectedTab(k as (typeof TABS)[number]);
            })
          }
          primary={
            showCreateCta ? (
              (variant) => (
                <PillButton size="main" variant={variant} icon={<Plus className="w-[18px] h-[18px]" />} onClick={openCreate}>
                  {selectedTab === 'Riders' ? t('New rider') : t('New contract')}
                </PillButton>
              )
            ) : undefined
          }
          waiting={loading}
          // Also a document being made or edited: upright, the list behind it is dimmed too, and a tap there
          // leaves it as its Back does (something written asks first).
          detailOpen={!!viewingContract || pickerOpen || preparing || showCreateModal}
          onCloseDetail={() =>
            leaveForm(() => {
              setPicking(null);
              setViewingId(null);
            })
          }
          start={
            loadError
              ? { failed: { message: t('Couldn\'t load documents'), onRetry: loadContracts } }
              : contracts.length
                ? { line: filteredContracts.length ? t('Pick a document to see it, send it or mark it signed.') : undefined }
                : { empty: true, title: t('No documents yet'), line: t('Pick a gig and the contract fills itself in. You read it and send it.') }
          }
        >
          {docList}
        </HubLayout>
        {docDetail}
        <React.Fragment key="over">{docOverlays}</React.Fragment>
      </>
    );
  }

  const filters = bothKinds && (
    <FilterRow label={t('Filter by type')} choices={TABS.map((key) => ({ key, label: tabLabel(key), count: getTabCount(key) }))} value={selectedTab} onPick={setSelectedTab} />
  );

  return (
    <>
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      data-testid="contracts-hub"
      {...leftScroll('contracts', `list ${selectedTab}`)}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
      style={{
        overscrollBehaviorX: 'none',
        touchAction: 'pan-y',
      }}
    >
      <ScreenHeader
        sticky
        collapseTitle={t('Contracts & docs')}
        onBack={onBack}
        backLabel={t('Go back')}
        overline={bandName || undefined}
        title={t('Contracts & docs')}
        actions={
          <>
            <AcademyHelpButton article="contracts-and-docs" />
            {/* Part U · U1.1: no "+" here; the new-document button at the bottom is the one primary. */}
          </>
        }
      >
        {/* Duo Laptop: the summary and the filters on the Display (the search is in the rail),
            the list alone on the Deck (release gate 2, N3: the Display held the title over an
            empty area, the filters took the Deck's top). */}
        {laptop && (
          <div className="bw-hub-fold flex flex-col gap-4">{filters}</div>
        )}
      </ScreenHeader>

      <div className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: showCreateCta ? 24 : 'calc(var(--safe-bottom) + 40px)' }}>
        {contracts.length > 0 && <SearchField value={searchQuery} onChange={setSearchQuery} label={t('Search documents')} placeholder={t('Search')} />}

        {!laptop && filters}

        {docList}
      </div>

      {/* Part U · U1.1: the screen's one primary, pinned at the bottom, with an empty list too. */}
      {showCreateCta && (
        <div ref={listBar} className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="max-w-2xl mx-auto w-full">
            <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={openCreate}>
              {selectedTab === 'Riders' ? t('New rider') : t('New contract')}
            </PillButton>
          </div>
        </div>
      )}

    </motion.div>
    {/* The form is the same one with two columns and without: folded while typing, it keeps the field and the keyboard. */}
    <React.Fragment key="over">{docOverlays}</React.Fragment>
    </>
  );
};

export default ContractsView;
