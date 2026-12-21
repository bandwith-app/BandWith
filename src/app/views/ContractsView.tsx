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
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { todayLocal } from '@/lib/dates';
import { shareFile, shareLink, openExternal, openFile } from '@/lib/nativeFiles';
import { getEventStage, getEventTimes, riderShareLink } from '@/lib/services/eventStage';
import { getBandStage } from '@/lib/services/bandStage';
import { riderDocumentStage } from '@/lib/bandRider';
import type { StageData } from '@/lib/stagePlot';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import {
  STATUS_LABEL,
  buildContractPdfReady,
  buildSendMessage,
  contractFileName,
  createContract,
  deleteContract,
  effectiveStatus,
  fetchBandName,
  formatContractDate,
  isRider,
  isValidEmail,
  listContracts,
  listLinkableEvents,
  saveContractEdits,
  standardTerms,
  type LinkableEvent,
  mailtoUrl,
  markContractSent,
  checkContractSend,
  markContractSigned,
  updateContract,
  type Contract,
  type ContractStatus,
} from '@/lib/services/contracts';
import type { StageUnits } from '@/lib/stageUnits';
import { planLimitHit } from '@/lib/planLimit';
import { DotText } from '@/app/components/bw';
import { ScreenHeader, IconButton, SearchField, Card, BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import { useT, intlLocale, translate, getLocale, loadLocale, useLocaleReady, type Locale } from '@/lib/i18n';
import { docLanguageFor, rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { DocLanguagePicker } from '@/app/components/bw/DocLanguagePicker';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { fetchBandPlan } from '@/lib/usePlan';
import { bandWithFooter } from '@/lib/planText';
import { notePlanUse } from '@/lib/planNudge';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { useSaveAction } from '@/lib/saveAction';
import { formDraftKey, readFormDraft, useFormDraft, writeFormDraft } from '@/lib/formDraft';

/** Opens the new-contract form filled from an accepted quote (migration 099). */
export interface ContractPrefill {
  eventId: string | null;
  eventName: string;
  clientName: string;
  clientEmail: string;
  eventDate: string;
  notes?: string;
}

interface ContractsViewProps {
  onBack: () => void;
  bandId: string;
  prefill?: ContractPrefill | null;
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

const StatusDot: React.FC<{ status: ContractStatus; rider?: boolean }> = ({ status, rider }) => {
  const statusLabel = useStatusLabel(rider);
  return (
    <span className="flex items-center gap-1.5 shrink-0">
      <span className={cn('w-2 h-2 rounded-full', STATUS_DOT[rider && status === 'viewed' ? 'sent' : status] ?? 'bg-muted-foreground')} aria-hidden />
      <span className="bw-label-xs">{statusLabel(status)}</span>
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

export const ContractsView: React.FC<ContractsViewProps> = ({ onBack, bandId, prefill, stageUnits = 'metric' }) => {
  const t = useT();
  const docStatusLabel = useStatusLabel();
  const riderStatusLabel = useStatusLabel(true);
  const statusLabel = (status: ContractStatus, c?: Contract | null) => (c && isRider(c) ? riderStatusLabel(status) : docStatusLabel(status));
  const tabLabel = (tab: typeof TABS[number]) => (tab === 'All' ? t('All') : tab === 'Contracts' ? t('Contracts') : t('Riders'));
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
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
  const [linkableEvents, setLinkableEvents] = useState<LinkableEvent[]>([]);
  // Dec 20 feedback 172: the gigs not loaded is said, with Try again, not a vanished choice.
  const [eventsFailed, setEventsFailed] = useState(false);
  const [eventsAttempt, setEventsAttempt] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<Contract | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Send to client sheet
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendEmail, setSendEmail] = useState('');
  const [sendStep, setSendStep] = useState<'compose' | 'confirm'>('compose');
  // Language of the PDF and message the client receives (remembered per client on this device).
  const [sendLang, setSendLang] = useState<Locale>('en');
  // The client's language may not be the app's: load it for the message preview.
  useLocaleReady(sendLang);
  /** How the PDF left the app (drives the confirm copy). */
  const [sendVia, setSendVia] = useState<'share' | 'mail'>('share');
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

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
  };

  // Dec 20 feedback 164: a long form keeps a draft on this device (Back, a
  // reload, the app closed); reopening the same document brings it back.
  const userId = useOptionalAuth()?.user?.id;
  const draftKeyFor = (slot: string | null) => formDraftKey('contract', userId, bandId, slot);
  /** Opens the form on `loaded`, or on its draft when one was kept. */
  const openForm = (slot: string, loaded: DocForm) => {
    setFormBase(loaded);
    setDraftSlot(slot);
    const kept = readFormDraft<DocForm>(draftKeyFor(slot))?.value;
    setForm(kept ? { ...EMPTY_FORM, ...kept } : loaded);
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
    setEditingId(contract.id);
    openForm(contract.id, {
      type: isRider(contract) ? 'rider' : 'contract',
      title: contract.title,
      eventName: contract.event_name ?? '',
      clientName: contract.client_name ?? '',
      clientEmail: contract.client_email ?? '',
      eventDate: contract.event_date?.slice(0, 10) ?? '',
      validUntil: contract.expires_at?.slice(0, 10) ?? '',
      notes: contract.content ?? '',
      eventId: contract.event_id ?? null,
    });
  };

  // From an accepted quote: the form opens filled with its gig and client.
  useEffect(() => {
    if (!prefill) return;
    resetForm();
    openForm(`quote-${prefill.eventId ?? 'none'}`, {
      ...EMPTY_FORM,
      type: 'contract',
      eventId: prefill.eventId,
      eventName: prefill.eventName,
      clientName: prefill.clientName,
      clientEmail: prefill.clientEmail,
      eventDate: prefill.eventDate.slice(0, 10),
      notes: prefill.notes ?? '',
      title: prefill.eventName ? `${t('Performance agreement')} · ${prefill.eventName}` : t('Performance agreement'),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  /** Picking a band event fills what the document needs from it. */
  const linkEvent = (ev: LinkableEvent | null) => {
    if (!ev) {
      setFormEventId(null);
      return;
    }
    setFormEventId(ev.id);
    setFormEventName(ev.title);
    if (ev.event_date) setFormEventDate(ev.event_date.slice(0, 10));
    const client = ev.client_name || ev.venue_name;
    if (client) setFormClientName(client);
    if (ev.client_email) setFormClientEmail(ev.client_email);
    if (!formTitle.trim()) setFormTitle(`${formType === 'rider' ? t('Technical rider') : t('Performance agreement')} · ${ev.title}`);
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
  const formDirty = showCreateModal && !sameForm(formValue, formBase);
  const draftKey = showCreateModal ? draftKeyFor(draftSlot) : null;
  const formDraft = useFormDraft(draftKey, formValue, formDirty);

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
    const { data, error } = editingId ? await saveContractEdits(editingId, fields) : await createContract({ bandId, ...fields });
    if (error) throw error;
    if (!data) throw new Error('Not saved');
    return { data, edited: !!editingId };
  };
  // The form closes on save: "Saved" as the app toast, a failure stays by the button.
  const persist = useSaveAction(writeDocument, {
    fallback: editingId ? t('Could not save the changes.') : t('Could not create the document.'),
    saved: editingId ? t('Changes saved') : t('Saved'),
    toast: true,
    onSaved: ({ data, edited }) => {
      if (edited) replaceContract(data);
      else setContracts((prev) => [data, ...prev]);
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
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  useEffect(() => {
    resetSave();
  }, [formType, formTitle, formEventName, formClientName, formClientEmail, formEventDate, formValidUntil, formNotes, formEventId, resetSave]);

  const closeForm = () => setShowCreateModal(false);
  // Something typed: every way out asks "Save as a draft?" (Dec 20 feedback 164).
  // Save draft keeps it on this device and leaves; Discard drops it.
  const formGuard = useLeaveGuard({
    dirty: formDirty,
    busy: saving,
    kind: 'draft',
    onSave: draftKey ? () => writeFormDraft(draftKey, formValue) : undefined,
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
    const { error } = await deleteContract(contract.id);
    setBusy(null);
    setPendingDelete(null);
    if (error) {
      setActionError(t('Couldn\'t delete "{title}". {message}', { title: contract.title, message: t('Check your connection and try again.') }));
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
      if (res !== 'cancelled' && !contract.sent_at) {
        const { data } = await updateContract(contract.id, {
          status: contract.status === 'viewed' ? 'viewed' : 'sent',
          sent_at: new Date().toISOString(),
        });
        if (data) {
          replaceContract(data);
          void notePlanUse(bandId, 'client_events_month');
        }
      }
    } catch (err) {
      console.warn('[contracts] share link:', err);
      setActionError(t('Could not share the link.'));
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
    });
    setBusy(null);
    if (error || !data) {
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

  const handleMarkSigned = async (contract: Contract) => {
    setMenuOpenId(null);
    if (busy) return;
    setBusy({ id: contract.id, kind: 'sign' });
    setActionError(null);
    const { data, error } = await markContractSigned(contract.id);
    setBusy(null);
    if (error || !data) {
      setActionError(t('Couldn\'t mark "{title}" as signed. {message}', { title: contract.title, message: error?.message ?? '' }).trim());
      return;
    }
    replaceContract(data);
  };

  const openSend = (contract: Contract) => {
    setMenuOpenId(null);
    setViewingId(null);
    setSendEmail(contract.client_email ?? '');
    setSendLang(docLanguageFor(contract.client_email || contract.client_name));
    setSendStep('compose');
    setSendError(null);
    setSendingId(contract.id);
  };

  const closeSend = () => {
    if (sendBusy) return;
    setSendingId(null);
  };

  const finishSend = async (contract: Contract, email: string) => {
    const { data, error } = await markContractSent(contract.id, email);
    if (error || !data) {
      setSendError(t('The document was shared, but its status couldn\'t be updated. {message}', { message: error?.message ?? '' }).trim());
      setSendStep('confirm');
      return;
    }
    replaceContract(data);
    setSendingId(null);
    // It may have used the month's last client event: the admin's heads-up (planNudge).
    void notePlanUse(bandId, 'client_events_month');
  };

  /** Share the PDF with a ready-to-send message; mark as sent only once it has gone out. */
  const handleShareToClient = async () => {
    if (!sendingContract || sendBusy) return;
    const email = sendEmail.trim();
    if (!isValidEmail(email)) {
      setSendError(t('Enter the client email address.'));
      return;
    }
    setSendBusy(true);
    setSendError(null);
    try {
      // F11 (12-13): the month's client-event limit, checked before the PDF goes out.
      const check = await checkContractSend(sendingContract.id);
      if (check.error) {
        if (!planLimitHit(check.error)) setSendError(t('Couldn\'t share the document. {message}', { message: t('Check your connection and try again.') }));
        return;
      }
      const contract = { ...sendingContract, client_email: email };
      rememberDocLanguage(email, sendLang);
      await loadLocale(sendLang);
      const { subject, body } = buildSendMessage(contract, bandName, sendLang);
      const stage = await stageFor(contract);
      const bandWith = bandWithFooter(await fetchBandPlan(bandId).catch(() => null));
      const times = stage && contract.event_id ? await getEventTimes(contract.event_id) : undefined;
      const blob = await buildContractPdfReady(contract, { bandName, lang: sendLang, stage, stageUnits, bandWith, times });
      const result = await shareFile(blob, contractFileName(contract), { title: subject, text: body, dialogTitle: t('Send to client') });
      if (result === 'cancelled') return;
      if (result === 'shared') {
        setSendVia('share');
        await finishSend(sendingContract, email);
        return;
      }
      // No file sharing here (desktop web): the PDF was downloaded, open the
      // mail app pre-filled and let the user confirm once the email is sent.
      await openExternal(mailtoUrl(email, subject, `${body}\n\n${translate(sendLang, '(PDF attached: {file})', { file: contractFileName(contract) })}`));
      setSendVia('mail');
      setSendStep('confirm');
    } catch (err) {
      console.warn('[contracts] share document:', err);
      setSendError(t('Couldn\'t share the document. {message}', { message: t('Something went wrong. Please try again.') }));
    } finally {
      setSendBusy(false);
    }
  };

  const handleConfirmSent = async () => {
    if (!sendingContract || sendBusy) return;
    setSendBusy(true);
    setSendError(null);
    await finishSend(sendingContract, sendEmail.trim());
    setSendBusy(false);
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
            {notice && <p role="status" className="bw-body-sm text-success">{notice}</p>}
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
  const docActions = (c: Contract, light: boolean) => (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <PillButton
                  variant={light ? 'outline' : 'white'}
                  icon={<Download className="w-[18px] h-[18px]" />}
                  loading={isBusy(c.id, 'download')}
                  disabled={!!busy}
                  onClick={() => handleDownloadPdf(c)}
                >
                  PDF
                </PillButton>
                {c.status !== 'signed' && (
                  <PillButton icon={<Send className="w-[18px] h-[18px]" />} disabled={!!busy} onClick={() => openSend(c)}>
                    {c.sent_at ? t('Resend') : t('Send')}
                  </PillButton>
                )}
              </div>
              {c.status !== 'signed' && (
                <div className="flex gap-2">
                  <PillButton
                    variant="outline"
                    className={light ? undefined : SHEET_OUTLINE}
                    icon={<Pencil className="w-[18px] h-[18px]" />}
                    disabled={!!busy}
                    onClick={() => openEdit(c)}
                  >
                    {t('Edit')}
                  </PillButton>
                  {isRider(c) ? (
                    <PillButton
                      variant="outline"
                      className={light ? undefined : SHEET_OUTLINE}
                      icon={<Link className="w-[18px] h-[18px]" />}
                      loading={isBusy(c.id, 'link')}
                      disabled={!!busy}
                      onClick={() => handleShareRiderLink(c)}
                    >
                      {t('Web link')}
                    </PillButton>
                  ) : (
                    <PillButton
                      variant="outline"
                      className={light ? undefined : SHEET_OUTLINE}
                      icon={<FileSignature className="w-[18px] h-[18px]" />}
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
                      <StatusDot status={status} rider={rider} />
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
                                  label: contract.sent_at ? t('Resend to client') : t('Send to client'),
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
              />
              <div className="grid grid-cols-2 gap-3">
                <PillField label={t('Event date')} type="date" value={formEventDate} onChange={(e) => setFormEventDate(e.target.value)} />
                <PillField label={t('Valid until')} type="date" value={formValidUntil} onChange={(e) => setFormValidUntil(e.target.value)} />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="contract-notes" className="bw-label-sm text-muted-foreground">
                    {formType === 'rider' ? t('Requirements & notes') : t('Notes & terms')}
                  </label>
                  {!formNotes.trim() && (
                    <button
                      type="button"
                      onClick={() => setFormNotes(standardTerms(formType, getLocale(), stageUnits))}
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
            </div>

            <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              <div className="max-w-xl mx-auto w-full flex flex-col gap-2">
                <SaveStatus save={persist} />
                <PillButton
                  onClick={handleSaveContract}
                  loading={saving}
                  disabled={!formTitle.trim() || !formClientName.trim() || !!emailError}
                  icon={<FileText className="w-[18px] h-[18px]" />}
                >
                  {editingId ? t('Save changes') : formType === 'contract' ? t('Create contract') : t('Create rider')}
                </PillButton>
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

      {/* Send to client (Figma Sheet, Style=Dark) */}
      <BwSheet
        open={!!sendingContract}
        onClose={closeSend}
        overline={sendingContract?.title}
        title={t('Send to client')}
        zIndex={120}
        footer={
          sendingContract &&
          (sendStep === 'compose' ? (
            <PillButton
              icon={<Send className="w-[18px] h-[18px]" />}
              loading={sendBusy}
              disabled={!sendEmail.trim()}
              onClick={handleShareToClient}
            >
              {t('Share PDF')}
            </PillButton>
          ) : (
            <div className="flex flex-col gap-2">
              <PillButton icon={<Send className="w-[18px] h-[18px]" />} loading={sendBusy} onClick={handleConfirmSent}>
                {t('Mark as sent')}
              </PillButton>
              <PillButton variant="outline" className={SHEET_OUTLINE} disabled={sendBusy} onClick={closeSend}>
                {t('Not sent yet')}
              </PillButton>
            </div>
          ))
        }
      >
        {sendingContract && (
          <div className="flex flex-col gap-4">
            {sendError && <FormError>{sendError}</FormError>}
            {sendStep === 'compose' ? (
              <>
                <PillField
                  tone="sheet"
                  label={t('Client email')}
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder="events@venue.com"
                  value={sendEmail}
                  onChange={(e) => setSendEmail(e.target.value)}
                  error={sendEmail.trim() && !isValidEmail(sendEmail) ? t('Enter a valid email address.') : null}
                />
                <p className="bw-body-sm text-sheet-foreground/70">
                  {t('The PDF opens in the share sheet with a message ready to go. Pick Mail (or any app) and send it to the client. The document is marked as sent once you share it.')}
                </p>
                <DocLanguagePicker tone="sheet" value={sendLang} onChange={setSendLang} labelClassName="text-sheet-foreground/70" />
                <SheetInfo label={t('Message')}>
                  <p className="whitespace-pre-wrap bw-body-md" lang={sendLang}>
                    {buildSendMessage({ ...sendingContract, client_email: sendEmail }, bandName, sendLang).body}
                  </p>
                </SheetInfo>
              </>
            ) : sendVia === 'mail' ? (
              <p className="bw-body-md text-sheet-foreground/85">
                {t('The PDF was saved and your email app opened with the message to {email}. Attach the PDF, send the email, then mark the document as sent.', { email: sendEmail.trim() })}
              </p>
            ) : (
              <p className="bw-body-md text-sheet-foreground/85">
                {t('The PDF was shared. Try marking the document as sent again.')}
              </p>
            )}
          </div>
        )}
      </BwSheet>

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
