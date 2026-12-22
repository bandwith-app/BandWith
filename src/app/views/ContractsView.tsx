import React, { useState, useEffect, useMemo, useCallback, useId } from 'react';
import { useSystemBack } from '@/lib/backStack';
import { AnchoredMenu } from '@/app/components/bw/AnchoredMenu';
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
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { todayLocal } from '@/lib/dates';
import { shareLink, openFile } from '@/lib/nativeFiles';
import { showAppToast } from '@/lib/appToast';
import { openSongResource } from '@/lib/services/songFiles';
import {
  changedAfterSending,
  contractOfGig,
  gigFill,
  gigMovedTo,
  moveDateInTextChecked,
  relinkGig,
  type GigFill,
  type QuoteTerms,
} from '@/lib/contractForm';
import { ContractSendSheet, type SendCheck } from '@/app/components/contracts/ContractSendSheet';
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
  fetchBandName,
  formatContractDate,
  isRider,
  isValidEmail,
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
import { DotText } from '@/app/components/bw';
import { ScreenHeader, IconButton, SearchField, Card, BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import { useT, intlLocale, getLocale, dateName, type Locale } from '@/lib/i18n';
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { fetchBandPlan } from '@/lib/usePlan';
import { bandWithFooter } from '@/lib/planText';
import { notePlanUse } from '@/lib/planNudge';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { isRefusal, useSaveAction } from '@/lib/saveAction';
import { clearFormDraft, formDraftKey, keepFormDraft, moveFormDraft, readFormDraft, useFormDraft, writeFormDraft } from '@/lib/formDraft';

/** Opens the new-contract form filled from an accepted quote (migration 099). */
export interface ContractPrefill {
  eventId: string | null;
  eventName: string;
  clientName: string;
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
  /** The band's stage units (stageUnitsFor): the standard rider text and the PDF's stage size. */
  stageUnits?: StageUnits;
}

/** Figma "Status": dot colour + Label/XS. */
const STATUS_DOT: Record<ContractStatus, string> = {
  draft: 'bg-accent-past',
  sent: 'bg-info',
  viewed: 'bg-warning',
  signed: 'bg-success',
  expired: 'bg-destructive',
};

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

const StatusDot: React.FC<{ status: ContractStatus; rider?: boolean; changed?: boolean }> = ({ status, rider, changed }) => {
  const t = useT();
  const statusLabel = useStatusLabel(rider);
  return (
    <span className="flex items-center gap-1.5 shrink-0">
      <span className={cn('w-2 h-2 rounded-full', changed ? 'bg-warning' : STATUS_DOT[rider && status === 'viewed' ? 'sent' : status] ?? 'bg-muted-foreground')} aria-hidden />
      {/* 12-20 #168: edited after it went out: the client has the old version. */}
      <span className="bw-label-xs">{changed ? t('Changed') : statusLabel(status)}</span>
    </span>
  );
};

/** Small stat card (Figma: label + 24pt dot value). */
const StatCard: React.FC<{ label: string; value: number; inverse?: boolean }> = ({ label, value, inverse }) => (
  <div
    className={cn(
      'flex-1 min-w-0 flex flex-col gap-1 px-4 py-3 rounded-[24px]',
      inverse ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-card text-card-foreground',
    )}
  >
    <span className="bw-label-sm truncate">{label}</span>
    <DotText text={value} size={24} label={`${label}: ${value}`} />
  </div>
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
const FORM_KEYS = Object.keys(EMPTY_FORM) as Array<keyof DocForm>;
const sameForm = (a: DocForm, b: DocForm) => FORM_KEYS.every((k) => (a[k] ?? null) === (b[k] ?? null));
/** The draft on the device, with the form it was typed over: a document that changed since is never replaced by it unasked (audit of #754, M5). */
type DocDraft = DocForm & { base?: DocForm; behind?: OfferedDraft };
type OfferedDraft = { value: DocDraft; savedAt: string };
/** `front` with the draft that waited before it kept behind it: a new one never takes an older one away. */
const inFront = (front: DocDraft, older: OfferedDraft | null | undefined): DocDraft =>
  older && !sameForm(front, older.value) ? { ...front, behind: older } : { ...front, behind: older?.value.behind };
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

const BandContracts: React.FC<ContractsViewProps> = ({ onBack, bandId, prefill, openForEvent, stageUnits = 'metric' }) => {
  const t = useT();
  const docStatusLabel = useStatusLabel();
  const riderStatusLabel = useStatusLabel(true);
  const statusLabel = (status: ContractStatus, c?: Contract | null) =>
    c && changedAfterSending(c) ? t('Changed after sending') : c && isRider(c) ? riderStatusLabel(status) : docStatusLabel(status);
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
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  /** The "…" button of the open menu: the menu sits by it, on <body>. */
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  // The menu sits on <body>: its button points at it, so a focus trap counts it in the button's layer.
  const menuId = useId();
  // A row's menu is the top layer: Back and Escape close just the menu.
  useSystemBack(!!menuOpenId, () => setMenuOpenId(null));
  const [showCreateModal, setShowCreateModal] = useState(false);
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
  const [pendingDelete, setPendingDelete] = useState<Contract | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Send to client sheet (12-20 #167: ContractSendSheet).
  const [sendingId, setSendingId] = useState<string | null>(null);
  /** 12-20 #162: what the linked gig (or the quote) wrote into the form, to replace when another gig is picked. */
  const [gigFilled, setGigFilled] = useState<GigFill | null>(null);
  /** 12-20 #165: the accepted quote's terms the new contract starts from. */
  const [quoteTerms, setQuoteTerms] = useState<QuoteTerms | null>(null);
  /** 12-20 #170: the linked gigs' dates (gig id → date). */
  const [gigDates, setGigDates] = useState<Record<string, string | null>>({});
  /** 12-20 #166: the signed copy being attached (contract id). */
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const attachInput = React.useRef<HTMLInputElement>(null);
  const attachFor = React.useRef<Contract | null>(null);
  /** Review H1: a signed contract's gig moved; asked before it goes back to Draft. */
  const [confirmFollow, setConfirmFollow] = useState<{ contract: Contract; date: string } | null>(null);
  /** The rows as they are now, for an Undo tapped later. */
  const latest = React.useRef<Contract[]>([]);
  latest.current = contracts;

  const today = todayLocal();
  const viewingContract = contracts.find((c) => c.id === viewingId) ?? null;
  const sendingContract = contracts.find((c) => c.id === sendingId) ?? null;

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
  };

  // Dec 20 feedback 164: a long form keeps a draft on this device (Back, a
  // reload, the app closed); reopening the same document brings it back.
  const userId = useOptionalAuth()?.user?.id;
  const draftKeyFor = (slot: string | null) => formDraftKey('contract', userId, bandId, slot);
  /** Where a draft from before the document changed waits, until it is opened or discarded. */
  const olderDraftKeyFor = (slot: string | null) => formDraftKey('contract', userId, bandId, slot, 'older');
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

  const openCreate = () => {
    resetForm();
    // An open document sheet would cover the new document's screen.
    setViewingId(null);
    setMenuOpenId(null);
    openForm('new', EMPTY_FORM);
  };

  const openEdit = (contract: Contract) => {
    setMenuOpenId(null);
    setViewingId(null);
    resetForm();
    editDocument(contract);
    openForm(contract.id, formOf(contract));
  };

  /** The form edits `contract`, as it is in this row. */
  const editDocument = (contract: Contract) => {
    setEditingId(contract.id);
    editingRow.current = contract;
    setConflict(null);
    // A linked gig's fields: picking another gig replaces them (#162).
    const { eventName, eventDate, clientName, clientEmail, title } = formOf(contract);
    setGigFilled(contract.event_id ? { eventName, eventDate, clientName, clientEmail, title } : null);
  };

  // From an accepted quote: the form opens filled with its gig and client.
  useEffect(() => {
    if (!prefill) return;
    resetForm();
    // #165: from a quote, its fee, deposit, place and cancellation are the terms.
    const terms = prefill.fromQuote ?? null;
    const title = prefill.eventName ? `${t('Performance agreement')} · ${prefill.eventName}` : t('Performance agreement');
    if (terms) setQuoteTerms(terms);
    setGigFilled({ eventName: prefill.eventName, eventDate: prefill.eventDate.slice(0, 10), clientName: prefill.clientName, clientEmail: prefill.clientEmail, title });
    openForm(`quote-${prefill.eventId ?? 'none'}`, {
      ...EMPTY_FORM,
      type: 'contract',
      eventId: prefill.eventId,
      eventName: prefill.eventName,
      clientName: prefill.clientName,
      clientEmail: prefill.clientEmail,
      eventDate: prefill.eventDate.slice(0, 10),
      notes: [terms?.notes, prefill.notes].filter(Boolean).join('\n\n'),
      title,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  /**
   * Picking a band event fills what the document needs from it. 12-20 #162:
   * everything the previous gig filled is replaced, or emptied when the new
   * gig has none (its email, its title); what the band typed stays.
   */
  const linkEvent = (ev: LinkableEvent | null) => {
    const kind = formType === 'rider' ? t('Technical rider') : t('Performance agreement');
    const next = gigFill(ev, kind);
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
  };

  // Upcoming gigs to link, loaded when the form opens.
  useEffect(() => {
    if (!showCreateModal) return;
    let alive = true;
    setEventsFailed(false);
    listLinkableEvents(bandId).then(
      (rows) => {
        if (alive) setLinkableEvents(rows);
      },
      () => {
        if (alive) setEventsFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [showCreateModal, bandId, eventsAttempt]);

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
  // 219: refused for good (no longer an admin, or the document is gone).
  const [refused, setRefused] = useState(false);
  const formDirty = showCreateModal && !refused && !sameForm(formValue, formBase);
  const draftKey = showCreateModal ? draftKeyFor(draftSlot) : null;
  const draftValue: DocDraft = { ...formValue, base: formBase };
  const formDraft = useFormDraft(draftKey, draftValue, formDirty);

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
    const { data, error } = editingId ? await saveContractEdits(editingId, fields, before) : await createContract({ bandId, ...fields });
    if (takeFresh(error)) setConflict((error as ContractChangedError).fresh);
    if (error) throw error;
    if (!data) throw new Error('Not saved');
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
        setContracts((prev) => [data, ...prev]);
        // #171: the new document opens at once, in a tab and a search that show it.
        const tabShowsIt = selectedTab === 'All' || (selectedTab === 'Riders') === isRider(data);
        if (!tabShowsIt) setSelectedTab(isRider(data) ? 'Riders' : 'Contracts');
        setSearchQuery('');
        showAppToast(isRider(data) ? t('Rider created') : t('Contract created'), 'success');
      }
      setViewingId(data.id);
      // Saved for real: the draft on the device goes.
      formDraft.clear();
      resetForm();
      setShowCreateModal(false);
    },
  });
  const saving = persist.saving;
  const handleSaveContract = () => {
    if (!formTitle.trim() || !formClientName.trim() || emailError || saving) return;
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
    // On the device before it leaves its place there.
    if (draftKey) writeFormDraft(draftKey, { ...opened, base: formBase });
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
  useSystemBack(showCreateModal, () => formGuard.leave(closeForm));

  const loadContracts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await listContracts(bandId);
    if (error) setLoadError(error.message);
    else setContracts(data || []);
    setLoading(false);
  }, [bandId]);

  useEffect(() => {
    loadContracts();
  }, [loadContracts]);

  // #169: opened from a gig with its contract: that contract opens, not the bare list.
  const focusedFor = React.useRef<string | null>(null);
  useEffect(() => {
    if (!openForEvent || loading || focusedFor.current === openForEvent) return;
    focusedFor.current = openForEvent;
    const own = contractOfGig(contracts, openForEvent);
    if (!own) return;
    setSelectedTab('All');
    setSearchQuery('');
    setViewingId(own.id);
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

  const q = searchQuery.toLowerCase();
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

  const stats = useMemo(() => {
    const statuses = contracts.map((c) => effectiveStatus(c, today));
    return {
      total: contracts.length,
      signed: statuses.filter((s) => s === 'signed').length,
      pending: statuses.filter((s) => s === 'draft' || s === 'sent' || s === 'viewed').length,
    };
  }, [contracts, today]);

  const getTabCount = (tab: typeof TABS[number]) => {
    if (tab === 'All') return contracts.length;
    return contracts.filter((c) => (tab === 'Riders' ? isRider(c) : !isRider(c))).length;
  };

  const handleDelete = async (contract: Contract) => {
    setMenuOpenId(null);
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
    setContracts((prev) => prev.filter((c) => c.id !== contract.id));
    if (viewingId === contract.id) setViewingId(null);
  };

  const handleView = (contract: Contract) => {
    setActionError(null);
    setViewingId(contract.id);
    setMenuOpenId(null);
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
    setMenuOpenId(null);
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
    const { data, error } = await updateContract(contract.id, {
      status: contract.status === 'viewed' ? 'viewed' : 'sent',
      sent_at: new Date().toISOString(),
    });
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
    setMenuOpenId(null);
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
    setMenuOpenId(null);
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
    setMenuOpenId(null);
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
    setMenuOpenId(null);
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
    setMenuOpenId(null);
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
  // Part U · U1.5 (c): on a tablet the hub shell, the open document beside the list.
  const hubShell = useHubShell();
  useSystemBack(!!hubShell && !!viewingId, () => setViewingId(null));
  const showCreateCta = !loading && !loadError && contracts.length > 0;
  const overview = contracts.length > 0 ? (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2" aria-label={t('{signed} of {total} signed', { signed: stats.signed, total: stats.total })}>
      <StatCard label={t('Total docs')} value={stats.total} inverse />
      <StatCard label={t('Signed')} value={stats.signed} />
      <StatCard label={t('Pending')} value={stats.pending} />
    </motion.div>
  ) : null;

  /* The open document: its facts and its actions. On the dark sheet (phones,
     the Duo) or light in the tablet hub's detail column. */
  const docInfo = (c: Contract, light: boolean) => (
          <div className="flex flex-col gap-2">
            {actionError && <FormError>{actionError}</FormError>}
            {notMarked && actionError === notMarked.message && (
              <PillButton variant="outline" className={cn(WRAP, 'self-start')} icon={<Send className="w-[18px] h-[18px] shrink-0" />} loading={isBusy(notMarked.contract.id, 'link')} disabled={!!busy} onClick={handleMarkRiderSent}>
                {t('Mark as sent')}
              </PillButton>
            )}
            {notice && <p role="status" className="bw-body-sm text-success">{notice}</p>}
            {/* 12-20 #170: the gig moved away from the document's date. */}
            {(() => {
              const moved = gigMovedTo(c, gigDates);
              if (!moved) return null;
              const resend = !!c.sent_at || c.status === 'signed';
              return (
                <div
                  data-testid="gig-moved"
                  className={cn('flex flex-col gap-3 p-4 rounded-[16px] min-w-0', light ? 'bg-card text-card-foreground' : 'bg-sheet-foreground/[0.08]')}
                >
                  <p className="flex items-start gap-2 bw-body-md [overflow-wrap:anywhere]">
                    <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5 text-warning" aria-hidden />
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
                <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5 text-warning" aria-hidden />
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
            {c.event_name && <SheetInfo light={light} label={t('Event')}>{c.event_name}</SheetInfo>}
            <div className="grid grid-cols-2 gap-2">
              <SheetInfo light={light} label={t('Client')} className="[&>div:last-child]:truncate">{c.client_name || '—'}</SheetInfo>
              <SheetInfo light={light} label={t('Event date')}>{formatContractDate(c.event_date, intlLocale()) || '—'}</SheetInfo>
            </div>
            {c.client_email && <SheetInfo light={light} label={t('Client email')}>{c.client_email}</SheetInfo>}
            <SheetInfo light={light} label={t('Document type')}>{isRider(c) ? t('Rider') : t('Contract')}</SheetInfo>
            {c.expires_at && <SheetInfo light={light} label={t('Valid until')}>{formatContractDate(c.expires_at, intlLocale())}</SheetInfo>}
            {isRider(c) && <SheetInfo light={light} label={t('Version')}>{`v${c.version ?? 1}`}</SheetInfo>}
            {c.sent_at && <SheetInfo light={light} label={t('Sent')}>{formatContractDate(c.sent_at, intlLocale())}</SheetInfo>}
            {c.signed_at && <SheetInfo light={light} label={t('Signed')}>{formatContractDate(c.signed_at, intlLocale())}</SheetInfo>}
            {c.content && (
              <SheetInfo light={light} label={isRider(c) ? t('Requirements & notes') : t('Notes & terms')}>
                <p className="whitespace-pre-wrap bw-body-md">{c.content}</p>
              </SheetInfo>
            )}
          </div>
  );
  // Review H2: two pills share a row on a 320 px phone; their labels wrap
  // (de "UNTERSCHRIEBENE KOPIE ANHÄNGEN") instead of running out of it.
  const docActions = (c: Contract, light: boolean) => (
            <div className="flex flex-col gap-2" data-testid="doc-actions">
              <div className="flex gap-2 min-w-0">
                <PillButton
                  variant={light ? 'outline' : 'white'}
                  className={WRAP}
                  icon={<Download className="w-[18px] h-[18px] shrink-0" />}
                  loading={isBusy(c.id, 'download')}
                  disabled={!!busy}
                  onClick={() => handleDownloadPdf(c)}
                >
                  PDF
                </PillButton>
                {c.status !== 'signed' && (
                  <PillButton className={WRAP} icon={<Send className="w-[18px] h-[18px] shrink-0" />} disabled={!!busy} onClick={() => openSend(c)}>
                    {changedAfterSending(c) ? t('Send again') : c.sent_at ? t('Resend') : t('Send')}
                  </PillButton>
                )}
              </div>
              {/* On a row of its own: the longest label of the screen. */}
              {c.status === 'signed' && !isRider(c) && !c.file_url && (
                <PillButton className={WRAP} icon={<Paperclip className="w-[18px] h-[18px] shrink-0" />} loading={attachingId === c.id} disabled={!!busy || !!attachingId} onClick={() => pickSignedCopy(c)}>
                  {t('Attach the signed copy')}
                </PillButton>
              )}
              {c.status !== 'signed' && (
                <div className="flex gap-2 min-w-0">
                  <PillButton
                    variant="outline"
                    className={cn(WRAP, light ? undefined : SHEET_OUTLINE)}
                    icon={<Pencil className="w-[18px] h-[18px] shrink-0" />}
                    disabled={!!busy}
                    onClick={() => openEdit(c)}
                  >
                    {t('Edit')}
                  </PillButton>
                  {isRider(c) ? (
                    <PillButton
                      variant="outline"
                      className={cn(WRAP, light ? undefined : SHEET_OUTLINE)}
                      icon={<Link className="w-[18px] h-[18px] shrink-0" />}
                      loading={isBusy(c.id, 'link')}
                      disabled={!!busy}
                      onClick={() => handleShareRiderLink(c)}
                    >
                      {t('Web link')}
                    </PillButton>
                  ) : (
                    <PillButton
                      variant="outline"
                      className={cn(WRAP, light ? undefined : SHEET_OUTLINE)}
                      icon={<FileSignature className="w-[18px] h-[18px] shrink-0" />}
                      loading={isBusy(c.id, 'sign')}
                      disabled={!!busy}
                      onClick={() => handleMarkSigned(c)}
                    >
                      {t('Mark as signed')}
                    </PillButton>
                  )}
                </div>
              )}
            </div>
  );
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
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : loadError ? (
          <Card className="items-center text-center py-10 gap-4" role="alert">
            <FileText className="w-10 h-10 text-muted-foreground" />
            <div className="flex flex-col gap-1">
              <h2 className="bw-h3">{t('Couldn\'t load documents')}</h2>
              <p className="bw-body-sm text-muted-foreground max-w-xs [overflow-wrap:anywhere]">{loadError}</p>
            </div>
            <PillButton size="md" fullWidth={false} icon={<RefreshCw className="w-4 h-4" />} onClick={loadContracts}>
              {t('Try again')}
            </PillButton>
          </Card>
        ) : contracts.length === 0 ? (
          <Card className="items-center text-center py-10 gap-4">
            <FileText className="w-10 h-10 text-muted-foreground" />
            <div className="flex flex-col gap-1">
              <h2 className="bw-h3">{t('No documents yet')}</h2>
              <p className="bw-body-sm text-muted-foreground max-w-xs">
                {t('Keep your band performance agreements and technical riders organised in one place.')}
              </p>
            </div>
            <PillButton
              size="md"
              fullWidth={false}
              icon={<Plus className="w-4 h-4" />}
              onClick={openCreate}
            >
              {t('Create first document')}
            </PillButton>
          </Card>
        ) : filteredContracts.length === 0 ? (
          <Card className="items-center text-center py-8">
            <h2 className="bw-h3">{t('No matches')}</h2>
            <p className="bw-body-sm text-muted-foreground">{t('No documents match your search or filter.')}</p>
          </Card>
        ) : (
          // isolate: the cards' raised parts (chip, "…" button, menu) stack inside the list, so they scroll under the pinned "Create document".
          <ul className="isolate flex flex-col gap-4" aria-label={t('Documents ({count})', { count: filteredContracts.length })}>
            {filteredContracts.map((contract, index) => {
              const rider = isRider(contract);
              const TypeIcon = rider ? ScrollText : FileText;
              const status = effectiveStatus(contract, today);
              // Figma: "Client · Event date …" (event name only when it adds something).
              const showEventName =
                !!contract.event_name && !sameText(contract.event_name, contract.title) && !sameText(contract.event_name, contract.client_name);
              const meta = [
                contract.client_name,
                showEventName ? contract.event_name : null,
                contract.event_date ? t('Event date {date}', { date: formatContractDate(contract.event_date, intlLocale()) }) : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const moved = gigMovedTo(contract, gigDates);
              const rowBusy = isBusy(contract.id);
              const open = !!hubShell && viewingId === contract.id;
              return (
                <motion.li
                  key={contract.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index * 0.03, 0.3) }}
                  className="relative"
                >
                  <Card className={cn('relative gap-2', open && 'bg-surface-inverse text-surface-inverse-foreground')}>
                    <div className="flex items-center gap-3">
                      <TypeIcon className="w-[22px] h-[22px] shrink-0" aria-label={rider ? t('Rider') : t('Contract')} />
                      <div className="flex-1" />
                      <StatusDot status={status} rider={rider} changed={changedAfterSending(contract)} />
                      {open && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                      <button
                        type="button"
                        onClick={(e) => {
                          setMenuAnchor(e.currentTarget);
                          setMenuOpenId(menuOpenId === contract.id ? null : contract.id);
                        }}
                        aria-label={t('Actions for {title}', { title: contract.title })}
                        aria-expanded={menuOpenId === contract.id}
                        aria-haspopup="menu"
                        aria-controls={menuOpenId === contract.id ? menuId : undefined}
                        disabled={rowBusy}
                        className={cn('relative z-10 -m-3 p-3', !open && 'text-foreground')}
                      >
                        {rowBusy ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : <MoreHorizontal className="w-[18px] h-[18px]" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleView(contract)}
                      aria-current={open ? 'true' : undefined}
                      className="text-left flex flex-col gap-2 after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
                    >
                      <h3 className={cn('bw-h3 [overflow-wrap:anywhere]', !open && 'text-foreground')}>{contract.title}</h3>
                      {meta && <p className={cn('bw-body-sm line-clamp-2', open ? 'opacity-70' : 'text-muted-foreground')}>{meta}</p>}
                      {moved && (
                        <p className="flex items-center gap-1.5 bw-body-sm font-medium">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-warning" aria-hidden />
                          {t('The gig moved to {date}.', { date: formatContractDate(moved, intlLocale()) })}
                        </p>
                      )}
                    </button>
                    {rider && contract.event_id && (
                      <span className="relative z-10 pointer-events-none self-start max-w-full block h-7 leading-7 px-3 rounded-full bg-accent text-accent-foreground bw-label-xs truncate">
                        {[
                          t('Linked to {event}', { event: contract.event_name || t('a gig') }),
                          `v${contract.version ?? 1}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                          .toUpperCase()}
                      </span>
                    )}
                  </Card>

                  {/* On <body>: inside the list (its own stacking context, so the
                      cards scroll under the pinned footer) a menu opening upward
                      went under the page title (release gate 12-03). */}
                  {menuOpenId === contract.id && (
                    <AnchoredMenu
                      id={menuId}
                      anchor={menuAnchor}
                      onClose={() => setMenuOpenId(null)}
                      className="min-w-[180px] p-1 rounded-[16px] bg-popover text-popover-foreground shadow-lg border border-border"
                    >
                        {[
                          { label: t('View'), icon: <Eye className="w-4 h-4" />, run: () => handleView(contract) },
                          // Native: the PDF opens in the viewer or the share sheet, nothing is downloaded.
                          { label: Capacitor.isNativePlatform() ? t('Open PDF') : t('Download PDF'), icon: <Download className="w-4 h-4" />, run: () => handleDownloadPdf(contract) },
                          ...(contract.status !== 'signed'
                            ? [
                                { label: t('Edit'), icon: <Pencil className="w-4 h-4" />, run: () => openEdit(contract) },
                                {
                                  label: changedAfterSending(contract) ? t('Send again') : contract.sent_at ? t('Resend to client') : t('Send to client'),
                                  icon: <Send className="w-4 h-4" />,
                                  run: () => openSend(contract),
                                },
                                ...(rider
                                  ? [
                                      { label: t('Share web link'), icon: <Link className="w-4 h-4" />, run: () => handleShareRiderLink(contract) },
                                      { label: t('New version'), icon: <Copy className="w-4 h-4" />, run: () => handleNewVersion(contract) },
                                    ]
                                  : [{ label: t('Mark as signed'), icon: <FileSignature className="w-4 h-4" />, run: () => handleMarkSigned(contract) }]),
                              ]
                            : !rider
                              ? [{ label: contract.file_url ? t('Replace the signed copy') : t('Attach the signed copy'), icon: <Paperclip className="w-4 h-4" />, run: () => pickSignedCopy(contract) }]
                              : []),
                          {
                            label: t('Delete'),
                            icon: <Trash2 className="w-4 h-4" />,
                            run: () => {
                              setMenuOpenId(null);
                              setPendingDelete(contract);
                            },
                            danger: true,
                          },
                        ].map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={item.run}
                            className={cn(
                              'w-full h-11 px-3 flex items-center gap-3 rounded-[12px] bw-body-sm font-medium text-left hover:bg-foreground/[0.06]',
                              'danger' in item && item.danger ? 'text-destructive' : 'text-foreground',
                            )}
                          >
                            {item.icon}
                            {item.label}
                          </button>
                        ))}
                    </AnchoredMenu>
                  )}
                </motion.li>
              );
            })}
          </ul>
        )}
    </>
  );
  const docOverlays = (
    <>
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
            className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] flex flex-col bg-background text-foreground"
          >
            <ScreenHeader
                pane
              onBack={() => formGuard.leave(closeForm)}
              overline={editingId ? t('Edit document') : t('New document')}
              title={editingId ? (formType === 'contract' ? t('Edit contract') : t('Edit rider')) : formType === 'contract' ? t('Create contract') : t('Create rider')}
              titleSize="h1"
            />

            <div className="flex-1 overflow-y-auto px-4 pt-6 pb-8 max-w-xl mx-auto w-full flex flex-col gap-6">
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

              {(linkableEvents.length > 0 || formEventId || eventsFailed) && (
                <fieldset className="flex flex-col gap-2">
                  <legend className="bw-label-sm text-muted-foreground mb-2">{t('For a band event')}</legend>
                  {eventsFailed && (
                    <LoadFailed compact message={t('Couldn’t load your gigs')} onRetry={() => setEventsAttempt((n) => n + 1)} />
                  )}
                  {(!eventsFailed || formEventId) && (
                  <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none]">
                    <Selector size="md" selected={!formEventId} onClick={() => linkEvent(null)} className="shrink-0">
                      {t('None')}
                    </Selector>
                    {formEventId && !linkableEvents.some((e) => e.id === formEventId) && (
                      <Selector size="md" selected className="shrink-0">
                        {formEventName || t('Linked event')}
                      </Selector>
                    )}
                    {linkableEvents.map((ev) => (
                      <Selector key={ev.id} size="md" selected={formEventId === ev.id} onClick={() => linkEvent(ev)} className="shrink-0 max-w-[260px]">
                        {ev.title}
                        {/* " · " between the gig and its date: the chip's label is one line of text. */}
                        {ev.event_date && <span className="opacity-60">{` · ${formatContractDate(ev.event_date, intlLocale())}`}</span>}
                      </Selector>
                    ))}
                  </div>
                  )}
                  {!eventsFailed && <p className="bw-body-sm text-muted-foreground">{t('Fills in the event, date and client from the gig.')}</p>}
                </fieldset>
              )}

              <PillField
                label={t('Document title *')}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={t('Performance agreement 2026')}
              />
              <PillField
                label={t('Event name')}
                value={formEventName}
                onChange={(e) => setFormEventName(e.target.value)}
                placeholder={t('Annual gala night')}
              />
              <PillField
                label={t('Client / venue *')}
                value={formClientName}
                onChange={(e) => setFormClientName(e.target.value)}
                placeholder="Hotel Arts & Club"
              />
              <PillField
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
                hint={formEventId && gigFilled && !gigFilled.clientEmail && !formClientEmail.trim() ? t('Not in the gig, add it') : undefined}
              />
              <div className="grid grid-cols-2 gap-3">
                <PillField label={t('Event date')} type="date" value={formEventDate} onChange={(e) => setFormEventDate(e.target.value)} />
                <PillField label={t('Valid until')} type="date" value={formValidUntil} onChange={(e) => setFormValidUntil(e.target.value)} />
              </div>

              {/* 12-20 #165: what the accepted quote agreed, already in the terms below. */}
              {quoteTerms && formType === 'contract' && (
                <section aria-label={t('From the quote')} data-testid="from-quote" className="flex flex-col gap-2 p-4 rounded-[24px] bg-card text-card-foreground">
                  <p className="bw-label-sm text-muted-foreground">{t('From the quote')}</p>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
                    {[
                      [t('Fee'), quoteTerms.fee],
                      [t('Deposit'), quoteTerms.deposit],
                      [t('When and where'), quoteTerms.whenWhere],
                      [t('Cancellation'), quoteTerms.cancellation],
                    ]
                      .filter(([, v]) => !!v)
                      .map(([label, value]) => (
                        <React.Fragment key={label}>
                          <dt className="bw-body-sm text-muted-foreground">{label}</dt>
                          <dd className="bw-body-md [overflow-wrap:anywhere]">{value}</dd>
                        </React.Fragment>
                      ))}
                  </dl>
                </section>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="contract-notes" className="bw-label-sm text-muted-foreground">
                    {formType === 'rider' ? t('Requirements & notes') : t('Notes & terms')}
                  </label>
                  {!formNotes.trim() && (
                    <button
                      type="button"
                      // #165: from a quote, its own fee, deposit and cancellation, never the standard ones.
                      onClick={() => setFormNotes(quoteTerms && formType === 'contract' ? quoteTerms.notes : standardTerms(formType, getLocale(), stageUnits))}
                      className="inline-flex items-center gap-1.5 h-9 bw-button-sm text-foreground"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden />
                      {formType === 'rider' ? t('Use standard rider') : t('Use standard terms')}
                    </button>
                  )}
                </div>
                <textarea
                  id="contract-notes"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={t('Technical specifications, load-in requirements, hospitality…')}
                  rows={formNotes.length > 200 ? 12 : 5}
                  className="w-full px-4 py-3.5 rounded-[24px] bg-field border border-border bw-body-lg text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-2 focus:border-foreground resize-none"
                />
              </div>
              </fieldset>
            </div>

            <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              <div className="max-w-xl mx-auto w-full flex flex-col gap-2">
                {conflict ? (
                  <div className="flex flex-col gap-3" data-testid="contract-changed">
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
                      <PillButton
                        onClick={handleSaveContract}
                        loading={saving}
                        disabled={!formTitle.trim() || !formClientName.trim() || !!emailError}
                        icon={<FileText className="w-[18px] h-[18px]" />}
                      >
                        {editingId ? t('Save changes') : formType === 'contract' ? t('Create contract') : t('Create rider')}
                      </PillButton>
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
        open={!hubShell && !!viewingContract}
        onClose={() => setViewingId(null)}
        overline={viewingContract ? statusLabel(effectiveStatus(viewingContract, today), viewingContract) : undefined}
        title={viewingContract?.title ?? ''}
        zIndex={110}
        footer={
          viewingContract && (
            docActions(viewingContract, false)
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
      />

      {/* 12-20 #166: the signed copy, kept with the contract (admins only). */}
      <input
        ref={attachInput}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.heic,.webp,application/pdf,image/*"
        className="hidden"
        data-testid="signed-copy-input"
        aria-label={t('Attach the signed copy')}
        onChange={(e) => void attachSignedCopy(e.target.files?.[0])}
      />

      {/* Review H1: the client signed this version; updating it asks first. */}
      <DeleteChatSheet
        open={!!confirmFollow}
        tone="neutral"
        title={t('Update the signed contract?')}
        body={confirmFollow ? t('The client signed the {date} version. It goes back to Draft and needs signing again.', { date: formatContractDate(confirmFollow.contract.event_date, intlLocale()) }) : undefined}
        confirmLabel={t('Update and send again')}
        confirmIcon={<RefreshCw className="w-[18px] h-[18px]" />}
        onCancel={() => setConfirmFollow(null)}
        onConfirm={() => confirmFollow && void followGig(confirmFollow.contract, confirmFollow.date)}
      />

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
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
            className="bw-pane-detail bw-doc-detail fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
            style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
            role="dialog"
            aria-label={viewingContract.title}
            data-testid="doc-detail"
          >
            <ScreenHeader
              pane
              onBack={() => setViewingId(null)}
              overline={statusLabel(effectiveStatus(viewingContract, today), viewingContract)}
              title={viewingContract.title}
              titleSize="h1"
            />
            <div className="flex-1 px-4 pt-2 pb-4 w-full">{docInfo(viewingContract, true)}</div>
            <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              {docActions(viewingContract, true)}
            </div>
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
          title={t('Contracts & docs')}
          overline={t('Legal & riders')}
          onBack={onBack}
          backLabel={t('Go back')}
          actions={<AcademyHelpButton article="contracts-and-docs" />}
          search={contracts.length > 0 ? { value: searchQuery, onChange: setSearchQuery, placeholder: t('Search by title, client or event…') } : undefined}
          tabs={TABS.map((x) => ({ key: x, label: tabLabel(x), count: getTabCount(x) }))}
          tab={selectedTab}
          onTab={(k) => setSelectedTab(k as (typeof TABS)[number])}
          extra={
            contracts.length > 0 && !loading ? (
              hubShell === 'rail' ? (
                <dl className="flex flex-col gap-2 pt-2" data-testid="contract-stats">
                  {[
                    { label: t('Total docs'), value: stats.total },
                    { label: t('Signed'), value: stats.signed },
                    { label: t('Pending'), value: stats.pending },
                  ].map((r) => (
                    <div key={r.label} className="flex items-center justify-between gap-3">
                      <dt className="bw-label-xs text-muted-foreground">{r.label}</dt>
                      <dd className="bw-label-md tabular-nums">{r.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                overview
              )
            ) : undefined
          }
          primary={
            showCreateCta ? (
              <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={openCreate}>
                {t('Create document')}
              </PillButton>
            ) : undefined
          }
          detailOpen={!!viewingContract}
          onCloseDetail={() => setViewingId(null)}
          emptyDetail={t('Pick a document to see it, send it or mark it signed.')}
        >
          {docList}
        </HubLayout>
        {docDetail}
        {docOverlays}
      </>
    );
  }

  /** Tabs (Figma Selector MD with counts). */
  const filters = (
    <div className="flex flex-wrap gap-2">
      {TABS.map((tab) => (
        <Selector key={tab} size="md" selected={selectedTab === tab} onClick={() => setSelectedTab(tab)} count={getTabCount(tab)}>
          {tabLabel(tab)}
        </Selector>
      ))}
    </div>
  );

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
      style={{
        overscrollBehaviorX: 'none',
        touchAction: 'pan-y',
      }}
    >
      <ScreenHeader
        sticky
        onBack={onBack}
        backLabel={t('Go back')}
        overline={t('Legal & riders')}
        title={t('Contracts & docs')}
        actions={
          <>
            <AcademyHelpButton article="contracts-and-docs" />
            {/* Part U · U1.1: no "+" here; "Create document" at the bottom is the one primary. */}
          </>
        }
      >
        {/* Duo Laptop: the summary and the filters on the Display (the search is in the rail),
            the list alone on the Deck (release gate 2, N3: the Display held the title over an
            empty area, the filters took the Deck's top). */}
        {laptop && (
          <div className="bw-hub-fold flex flex-col gap-4">
            {overview}
            {filters}
          </div>
        )}
      </ScreenHeader>

      <div className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: showCreateCta ? 24 : 'calc(var(--safe-bottom) + 40px)' }}>
        <SearchField value={searchQuery} onChange={setSearchQuery} label={t('Search documents')} placeholder={t('Search by title, client or event…')} />

        {!laptop && filters}

        {/* Overview. Duo Laptop: on the Display. */}
        {!laptop && overview}

        {docList}
      </div>

      {/* Part U · U1.1: the screen's one primary, pinned at the bottom (the empty state has its own). */}
      {showCreateCta && (
        <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="max-w-2xl mx-auto w-full">
            <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={openCreate}>
              {t('Create document')}
            </PillButton>
          </div>
        </div>
      )}

      {docOverlays}
    </motion.div>
  );
};

export default ContractsView;
