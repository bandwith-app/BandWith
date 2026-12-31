import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useFormBandName } from '@/app/components/bw/FormTitle';
import { AboveButton, AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { useNudge } from '@/app/components/bw/useNudge';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { lineupWords } from '@/lib/lineupWords';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Plus,
  Minus,
  Phone,
  Sparkles,
  Check,
  Copy,
  Briefcase,
  Users,
  Mic2,
  Sliders,
  Music,
  Edit3,
  Send,
  Eye,
  Share2,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { getEventAccentColor } from '@/app/components/ui/WizardAccentRail';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { KeepAddress } from '@/app/components/ui/KeepAddress';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { DatePicker } from '@/app/components/ui/DatePicker';
import { BottomAction, DotText, Toggle } from '@/app/components/bw';
import { DotAmount } from '@/app/components/strong/DotAmount';
import { HeaderAction, IconButton, NavBackButton } from '@/app/components/bw/Screen';
import { RailCover } from '@/lib/railActions';
import { useSystemBack } from '@/lib/backStack';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { SelectPill } from '@/app/components/bw/SelectPill';
import { FormCard, FormRow, ROW_FIELD, RowInput } from '@/app/components/bw/FormRow';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { formDraftKey, useFormDraft } from '@/lib/formDraft';
import { newLocalId } from '@/lib/sessionUser';
import { showAppToast } from '@/lib/appToast';
import { leaveQuoteDraft, openQuoteDraft } from '@/lib/quoteDraftSlots';
import type { QuoteTemplateTask } from './newQuoteHost';
import { useClientAnswerWatch } from './useClientAnswerWatch';
import { editedFieldsOf, editOnTop, onlyTyped, putEditBack, same, typedByPart, type QuoteEditCopy, type QuotePart } from './quoteEditCopy';
import { askWhenOpen } from '@/lib/askAboutChange';
import { AlsoThatDay } from '@/app/components/event/AlsoThatDay';
import { useAlsoThatDay } from '@/app/components/event/useAlsoThatDay';
import { QuoteChangeSheet, type ChangeOutcome } from '@/app/components/quotes/QuoteChange';
import { prepareQuoteChange, type PreparedChange } from '@/lib/services/quoteChange';
import { canAskClient, type AskClient } from '@/lib/services/acceptedVersion';
import { changedQuoteLineup, dbQuoteToAppQuote, getQuote, quoteUpdateRecord } from '@/lib/services/quotes';
import { isTbdVenue as venueIsTbd } from '@/lib/venueTbd';
import { useOptionalAuth } from '@/lib/AuthContext';
import { FormError, PillButton, PillField } from '@/app/components/bw/Form';
import { createPortal } from 'react-dom';
import {
  Quote,
  QuoteEventType,
  PerformanceType,
  CancellationPolicy,
  PaymentMethod,
  QuoteMusician,
  QuoteCustomItem,
  QuotePackageOption,
  QuoteSelectedMoment,
  BAND_MEMBERS,
  calculateVAT,
} from '@/app/data/quotes';
import { useBand } from '@/lib/BandContext';
import { isValidityPast } from '@/lib/quoteExpiry';
import { moneyTogether } from '@/lib/moneyTogether';
import { todayLocal } from '@/lib/dates';
import {
  calculateQuoteTotals,
  calculateTotalsFromSubtotal,
  calculateDepositAmount,
  formatQuoteMoney,
  roundPercent,
} from '@/lib/services/quoteMath';
import { glueLabelToNumber } from '@/lib/glueLabelToNumber';
import { samePlace } from '@/lib/samePlace';
import { needsTravelCheck, setTravelCheck } from '@/lib/quoteTravelCheck';
import {
  getBandPricing,
  isFallbackPricing,
  cachedBandCountry,
  DEFAULT_BAND_PRICING,
  calculateLineupBaseFromSettings,
  calculateTravelFeeFromSettings,
  type BandPricingSettings,
  type CustomService,
  type LineupPackagePreset,
  maskedBankAccount,
  usualLineupSize,
} from '@/lib/services/pricing';
import { calculateTravelDistance, venueFields } from '@/lib/services/location';
import { lazyLayer } from '@/app/components/ui/lazyLayer';
import { getRecentVenues, hqPlaceLabel, venueRouteQuery, type RecentVenue } from '@/lib/recentVenues';
import { formatDistance, fromUnit, ratePerUnit, toUnit, useDistanceUnit } from '@/lib/units';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useTitleBelow } from '@/app/components/bw/useTitleBelow';
import { QuoteDeskMode, quoteDeskLinesFromQuote, useLaptopPose, useLeadingCompanion, type QuoteDeskLine } from '@/app/components/duo';
import { LiveQuotePreview } from '@/app/components/duo/previews/LiveQuotePreview';
import { personInitials, personName } from '@/lib/personName';
import { durationLabel } from '@/lib/gigDuration';
import { t, useT, intlLocale, getLocale, translate, dateName, useLocaleReady, type Locale } from '@/lib/i18n';
import { contactsLeft, newClientNeedsNewLink } from '@/lib/newClientLink';
import { docLanguageFor, rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { DocLanguagePicker } from '@/app/components/bw/DocLanguagePicker';
import { BwSheet } from '@/app/components/bw/Screen';
import { ComposerPreview, ComposerShell, useComposerLayout } from '@/app/components/composer/Composer';
import { neutralTaxText, quoteTaxCountry, quoteTaxLabel, quoteTaxNeutralLabel, quoteTaxText } from '@/lib/quoteTax';
import { MiniNumber } from './MiniNumber';
import { isSavedQuote, keptFee, localDatePlus, quoteAsOpened, quoteValidUntil } from './quoteEditOpen';
import { sameQuoteMusician, uniqueQuoteMusicians } from '@/lib/quoteMusicians';
import { NumberPickButton } from '@/app/components/ui/NumberPicker';
import { MAX_QUOTE_OPTIONS, QuoteOptionsComparison, optionLetter } from './QuoteOptionsComparison';
import { firstOptionBelowExtras, firstUnpricedOption, optionExtrasFloor } from '@/lib/quoteOptionFloor';
import { builtinText } from '@/lib/i18n/builtins';
import { instrumentText } from '@/lib/instruments';
import { COUNTRY_TAX_PRESETS, countryName, currencySymbol as symbolOf, findCountryPreset } from '@/lib/currency';
import { clockRange } from '@/lib/clock';
import { useDeckActionsHeight } from '@/app/hooks/useDeckActionsHeight';
import { clientInstrument, lineupName } from '@/lib/clientText';
import { quoteBandSize } from '@/lib/quoteFacts';
import { windowMinutes } from '@/lib/gigDuration';
import { getUsualSets, SET_MINUTES, setsFit, shorterSets, startingSets, type Sets } from '@/lib/usualSets';
import { withThisTry } from '@/lib/quoteSaveAgain';
import { tickWords } from '@/lib/tickWords';

/** The last look before sending: every page of the client's PDF (it brings the PDF code, so it loads on demand). */
const QuoteSendPreview = lazyLayer(() => import('./QuoteSendPreview').then(m => ({ default: m.QuoteSendPreview })));

export interface QuoteBandMember {
  id: string;
  name: string;
  role: string;
  initials?: string;
  fee?: string;
  user_id?: string;
  /** What they play (band_members.instrument); `role` is the app role, never shown to clients. */
  instrument?: string | null;
}

// The band's price list, opened on Travel & sound from the venue's "Change" (band HQ).
const BandPricingModal = lazyLayer(() => import('./BandPricingModal').then(m => ({ default: m.BandPricingModal })));

export const MOMENT_DURATION_OPTIONS = SET_MINUTES;

/** Likely values the number pickers offer (owner, Dec 15); any other value can still be typed. */
export const QUOTE_PICK = {
  sets: [1, 2, 3, 4, 5, 6, 7, 8],
  guests: [25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750],
  distance: [0, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150],
  discountPercent: [5, 10, 15, 20, 25, 30, 40, 50],
  discountAmount: [50, 100, 150, 200, 250, 300, 500, 750, 1000],
  taxRate: [0, 4, 5, 6, 6.625, 7, 8, 8.875, 10, 19, 20, 21, 22],
  musicians: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
} as const;

// 'pub' is a wizard-level split of the legacy 'club' value (Figma: 7 chips).
// quotes.event_type is a free VARCHAR, so both persist as-is; existing 'club'
// quotes keep selecting the "Club" chip.
type WizardEventType = QuoteEventType | 'pub';

const EVENT_TYPE_OPTIONS: {
  value: WizardEventType;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'wedding', get label() { return t('Wedding'); }, get subtitle() { return t('Ceremony, dinner & party'); }, icon: Sparkles },
  { value: 'corporate', get label() { return t('Corporate'); }, get subtitle() { return t('Company gala & summits'); }, icon: Briefcase },
  { value: 'private', get label() { return t('Private party'); }, get subtitle() { return t('Birthdays & celebrations'); }, icon: Users },
  { value: 'festival', get label() { return t('Festival'); }, get subtitle() { return t('Open-air & main stages'); }, icon: Music },
  { value: 'club', get label() { return t('Club'); }, get subtitle() { return t('Live music & night venue'); }, icon: Mic2 },
  { value: 'pub', get label() { return t('Pub'); }, get subtitle() { return t('Pub & bar sets'); }, icon: Mic2 },
  { value: 'other', get label() { return t('Other'); }, get subtitle() { return t('Tailored event setup'); }, icon: Sliders },
];

/** Human label for a stored event type (falls back to a capitalised raw value). */
const eventTypeLabel = (value?: string | null): string => {
  if (!value) return '';
  const opt = EVENT_TYPE_OPTIONS.find(o => o.value === value);
  return opt ? opt.label : value.charAt(0).toUpperCase() + value.slice(1);
};

const getEventMonthFromDate = (dateStr?: string): number | undefined => {
  if (!dateStr) return undefined;
  const parts = dateStr.split('-');
  if (parts.length >= 2) {
    const m = parseInt(parts[1], 10);
    if (m >= 1 && m <= 12) return m;
  }
  return undefined;
};

const calcMusicianAutoFee = (
  musicianId: string,
  currentSelectedIds: string[],
  settings: BandPricingSettings,
  musiciansList: QuoteMusician[]
): number => {
  const member = musiciansList.find(m => m.id === musicianId || m.userId === musicianId);
  if (settings.use_roster_member_fees && member?.fee && member.fee > 0) {
    return member.fee;
  }
  const idx = currentSelectedIds.includes(musicianId)
    ? currentSelectedIds.indexOf(musicianId)
    : currentSelectedIds.length;
  const useSubRate =
    Boolean(settings.enable_external_sub_rate) && idx >= (settings.core_members_count || 4);
  if (useSubRate) {
    return settings.external_sub_rate || settings.session_musician_rate || 200;
  }
  return settings.base_musician_rate || settings.core_member_rate || 250;
};

/* ─────────────────────────────────────────────────────────────────────────
 * Local building blocks for the Figma "Quote / New" frames (28:2, 28:166,
 * 28:299). Labels are Label/SM, inputs are 52pt pills on bg/field, choice
 * chips are fully rounded, cards are bg/card r24 p16.
 * ───────────────────────────────────────────────────────────────────────── */

const FieldLabel: React.FC<{ children: React.ReactNode; className?: string; htmlFor?: string }> = ({ children, className, htmlFor }) => (
  <label htmlFor={htmlFor} className={cn('bw-label-sm text-muted-foreground', className)}>
    {children}
  </label>
);

/** Choice chip (Figma Selector): selected is black with a check. */
const Chip: React.FC<{
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  /** @deprecated Part U: every selected chip is black; kept so old call sites still type-check. */
  tone?: 'inverse' | 'accent';
  className?: string;
  title?: string;
  disabled?: boolean;
}> = ({ selected, onClick, children, className, title, disabled }) => (
  <button
    type="button"
    aria-pressed={selected}
    data-chip
    onClick={onClick}
    title={title}
    disabled={disabled}
    className={cn(
      'inline-flex items-center gap-1.5 rounded-full bw-label-sm whitespace-nowrap shrink-0 transition-colors active:scale-[var(--press-scale,0.97)] disabled:opacity-40',
      'min-h-11 px-4',
      selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
      className,
    )}
  >
    {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
    {children}
  </button>
);

/** Segmented control: pill track, selected option in inverse. */
const Segmented = <T extends string>({
  options,
  value,
  onSelect,
  label,
  track = 'card',
  disabled,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onSelect: (id: T) => void;
  label: string;
  track?: 'card' | 'field';
  disabled?: boolean | ((id: T) => boolean);
}) => (
  <div role="radiogroup" aria-label={label} className={cn('flex gap-1 p-1 rounded-full', track === 'card' ? 'bg-card' : 'bg-field')}>
    {options.map(opt => (
      <button
        key={opt.id}
        type="button"
        role="radio"
        aria-checked={value === opt.id}
        disabled={typeof disabled === 'function' ? disabled(opt.id) : disabled}
        onClick={() => onSelect(opt.id)}
        className={cn(
          'flex-1 min-w-0 min-h-11 px-2 py-1.5 rounded-full bw-button-sm leading-tight text-center transition-colors disabled:opacity-40',
          value === opt.id ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-foreground',
        )}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

/** Figma stepper card (Number of sets / Mins per set): Label/SM, − dot value +. */
const StepperCard: React.FC<{
  label: string;
  value: number;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
  /** Tapping the value opens the number picker with these values. */
  pick?: { options: readonly number[]; onPick: (value: number) => void; format?: (value: number) => string };
}> = ({ label, value, onDec, onInc, decDisabled, incDisabled, pick }) => {
  const t = useT();
  const dotSize = String(value).length > 2 ? 22 : 28;
  return (
  <div className="flex flex-col gap-3 p-4 rounded-[24px] bg-card min-w-0">
    <span className="bw-label-sm text-muted-foreground truncate">{label}</span>
    {/* gap-1 and a smaller 3-digit value: "− 120 +" fits the closed dual-screen phone's half-width card. */}
    <div className="flex items-center justify-between gap-1">
      <IconButton size="sm" label={t('Decrease {label}', { label: label.toLowerCase() })} icon={<Minus />} onClick={onDec} disabled={decDisabled} />
      {pick ? (
        <NumberPickButton label={label} value={value} options={pick.options} format={pick.format} onPick={pick.onPick} className="min-w-0 h-11 px-0 rounded-xl">
          <DotText text={value} size={dotSize} label={`${label}: ${value}`} />
        </NumberPickButton>
      ) : (
        <DotText text={value} size={dotSize} label={`${label}: ${value}`} />
      )}
      <IconButton size="sm" variant="filled" label={t('Increase {label}', { label: label.toLowerCase() })} icon={<Plus />} onClick={onInc} disabled={incDisabled} />
    </div>
  </div>
  );
};

/** Review breakdown row: Body/MD label, Label/MD value. */
const LedgerRow: React.FC<{ label: string; value: string; tone?: 'success' }> = ({ label, value, tone }) => (
  <div className="flex items-baseline justify-between gap-3">
    <span className="bw-body-md text-muted-foreground min-w-0">{label}</span>
    <span className={cn('bw-label-md shrink-0', tone === 'success' ? 'text-success' : 'text-foreground')}>{value}</span>
  </div>
);

export interface QuoteCreationWizardProps {
  onClose: () => void;
  /** Something else was opened (a row of the list, the menu): the edit closes and nothing opens again in front of it. */
  onDismiss?: () => void;
  /** `share`: the user tapped Share, open the PDF/share sheet after saving. */
  /**
   * Save the quote. When it returns a promise the wizard shows the save
   * buttons as busy until it settles; the parent closes the wizard on success
   * and leaves it open (with everything typed) on failure.
   */
  onCreate: (
    quote: Partial<Quote>,
    opts?: {
      share?: boolean;
      /** Unused since 178: every member gets the hold card from the server. */
      askAvailability?: boolean;
      /** "Send quote" (iPad composer): also email the client's link once it is ready. */
      send?: boolean;
      /** Saved on the way to a waiting draft ("Open it"): don't close the editor. */
      openSavedDraft?: boolean;
      /** The quote as saved now, when it is newer than the one opened: this edit is on top of it. */
      base?: Partial<Quote>;
      /** "Ask the client about the change": once saved, the quote opens, its question ready to send. */
      ask?: boolean;
      /** The client said yes while this was open and only what they never see changed: the day they did, said once saved. */
      acceptedOn?: string;
    },
    // Resolves false when nothing was saved (the wizard stays open as typed); 'moved' when the quote is
    // no longer the one the edit started from: the wizard compares the two, and saves again or asks.
  ) => void | Promise<void | boolean | 'moved'>;
  initialEventId?: string;
  initialEventTitle?: string;
  initialClientName?: string;
  initialData?: Partial<Quote>;
  bandMembers?: QuoteBandMember[];
  /** False when no event is linked or created (Quotes → New quote): no hold to promise. */
  holdsDate?: boolean;
  /**
   * Case 156: where the editor opens. 'validity': on the quote's validity
   * (an expired quote sent again with a new date): the billing section open
   * and its Validity field in view.
   */
  startAt?: 'validity';
  /** Started with a to-do list from the calendar: a new start, never over the saved draft (2nd review M1). */
  startedWithTasks?: boolean;
  /** That to-do list: kept in the device draft, so it comes back with it. */
  templateTasks?: QuoteTemplateTask[];
  /**
   * The quote on screen is no longer the one the parent started ("Open it", "Start
   * over"): the parent forgets what it started it with (day, to-do list, client, title).
   */
  onForgetStart?: () => void;
  /** A draft was restored or opened: its own to-do list (none: undefined), for the parent to add on save. */
  onDraftTasks?: (tasks: QuoteTemplateTask[] | undefined) => void;
  /**
   * Case 145: "Reload the quote" opened the editor again on the quote as saved now:
   * the parent's own copy (the baseline its save compares with) moves to it.
   */
  onReloaded?: (quote: Partial<Quote>) => void;
  /** 352: an accepted quote's change was asked to the client (`saved`: they had said yes already, and it is in). Without it the edit is saved as it is. */
  onChangeAsked?: (quoteId: string, saved: boolean) => void;
  /** The client answered while the quote is open here: the quote as saved now, for the parent's list. */
  onAnswerSeen?: (quote: Quote) => void;
  /**
   * Review M2: the parent discards this editor from outside (another quote opened over
   * it): it calls this first, so the draft kept on the device goes with it (the editor
   * unmounting would write it again).
   */
  discardRef?: React.MutableRefObject<(() => void) | null>;
}

/**
 * The currency a quote is written in: an existing quote's own (changing the
 * band's pricing currency must not turn a $1,000 quote into €1,000), the
 * band's for a new one.
 */
export function quoteCurrencyFor(initialData: Partial<Quote> | undefined, bandCurrency: string | null | undefined): string {
  const own = String(initialData?.currency || '').trim().toUpperCase();
  const saved = !!(initialData?.id || initialData?.quoteNumber);
  if (saved && /^[A-Z]{3}$/.test(own)) return own;
  return String(bandCurrency || '').trim().toUpperCase() || 'EUR';
}

/** What a quote keeps on the device while it is typed (124), a new one or an edit. */
/** The place changed: travel was worked out again, or its fee is the person's to check. */
type TravelNote = 'again' | 'check' | null;
interface QuoteWizardDraft {
  quote: Partial<Quote>;
  step: number;
  packageId: string;
  feeByHand: boolean;
  validityPicked: boolean;
  templateTasks?: QuoteTemplateTask[];
  /** The place its miles are for, and what is said when it changed (see settleTypedPlace). */
  travelPlace?: string;
  travelNote?: TravelNote;
  /** The id it is saved with: the same after the app was closed, so a save whose answer was lost is found. */
  saveAs?: SaveAs;
  /** A custom request typed and not added yet. */
  line?: CustomLine | null;
  /** An edit of a saved quote: what changed, and the version it started from (quoteEditCopy). */
  edit?: QuoteEditCopy;
}
/** The custom request being typed (`id`: one already in the quote, opened to change it). */
interface CustomLine {
  id?: string;
  name: string;
  price: string;
  quantity: string;
}
const customLineOf = (item?: QuoteCustomItem): CustomLine =>
  item
    ? { id: item.id, name: item.name || item.description || '', price: String(item.price ?? item.amount ?? ''), quantity: String(item.quantity || 1) }
    : { name: '', price: '', quantity: '1' };
/** A long label goes on two lines on a small phone or with large text, never out of its button. */
const TWO_LINES = 'h-auto min-h-14 py-3 whitespace-normal [overflow-wrap:anywhere] leading-tight';

/** `tried`: a save with this id was sent. */
interface SaveAs {
  id: string;
  tried?: boolean;
  /** What the last tries sent. */
  sent?: Partial<Quote>[];
}

/**
 * Case 145: "Reload the quote" opens the wizard again on the quote as saved
 * now (the client's answer in it). What was changed waits on the device, offered
 * by "Continue your changes".
 */
/** The quote as the server has it now; null when it can't be read (no signal, too slow); 'gone' when there is none for this person. */
const quoteSavedNow = async (id: string): Promise<Partial<Quote> | 'gone' | null> => {
  try {
    const read = await Promise.race([getQuote(id), new Promise<null>((done) => setTimeout(() => done(null), 5000))]);
    if (read?.data) return dbQuoteToAppQuote(read.data);
    return (read?.error as { code?: string } | null | undefined)?.code === 'PGRST116' ? 'gone' : null;
  } catch {
    return null;
  }
};

export const QuoteCreationWizard: React.FC<QuoteCreationWizardProps> = (props) => {
  // `detached`: a saved draft was opened ("Open it"), so what this editor was started with is gone.
  const [reloaded, setReloaded] = useState<{ n: number; quote?: Partial<Quote>; fresh?: boolean; openKey?: string; leftKey?: string | null; detached?: boolean } | null>(null);
  const detached = !!reloaded?.detached;
  return (
    <QuoteWizardForm
      key={reloaded?.n ?? 0}
      {...props}
      {...(detached ? { initialEventTitle: undefined, initialClientName: undefined, startedWithTasks: false } : {})}
      initialData={detached ? reloaded?.quote : (reloaded?.quote ?? props.initialData)}
      freshStart={!!reloaded?.fresh}
      openKey={reloaded?.openKey}
      onOpenDraft={async (openKey) => {
        // An edit goes back over the quote as it is now, not over the one this phone had.
        const saved = detached ? reloaded?.quote : (reloaded?.quote ?? props.initialData);
        if (isSavedQuote(saved)) {
          const now = saved?.id ? await quoteSavedNow(saved.id) : null;
          const newer = now && now !== 'gone' && now.updatedAt !== saved?.updatedAt ? now : null;
          if (newer) props.onReloaded?.(newer);
          setReloaded((prev) => ({ n: (prev?.n ?? 0) + 1, quote: newer ?? prev?.quote, openKey }));
          return;
        }
        setReloaded((prev) => ({ n: (prev?.n ?? 0) + 1, openKey, detached: true }));
        props.onForgetStart?.();
      }}
      onChangedSince={(now, openKey) => {
        props.onReloaded?.(now);
        setReloaded((prev) => ({ n: (prev?.n ?? 0) + 1, quote: now, openKey }));
      }}
      onReloadQuote={(quote) => {
        props.onReloaded?.(quote);
        setReloaded((prev) => ({ n: (prev?.n ?? 0) + 1, quote, detached: prev?.detached }));
      }}
      leftKey={reloaded?.leftKey}
      onStartOver={(leftKey) => {
        setReloaded((prev) => ({ n: (prev?.n ?? 0) + 1, quote: prev?.quote, fresh: true, leftKey, detached: prev?.detached }));
        props.onForgetStart?.();
      }}
    />
  );
};

const QuoteWizardForm: React.FC<
  Omit<QuoteCreationWizardProps, 'onForgetStart'> & {
    onReloadQuote: (quote: Partial<Quote>) => void;
    /** Not saved: a part changed here was changed by someone else too. Opens again on the newer quote, with the edit put back over it. */
    onChangedSince: (now: Partial<Quote>, openKey: string) => void;
    onStartOver: (leftKey: string | null) => void;
    /** The draft "Start over" just left: offered first, to undo a mis-tap. */
    leftKey?: string | null;
    onOpenDraft: (key: string) => void | Promise<void>;
    freshStart: boolean;
    openKey?: string;
  }
> = ({
  onClose,
  onDismiss,
  onCreate,
  initialEventTitle,
  initialClientName,
  initialData: initialDataProp,
  bandMembers,
  holdsDate = true,
  onAnswerSeen,
  onReloadQuote,
  onChangedSince,
  onChangeAsked,
  onStartOver,
  onOpenDraft,
  freshStart,
  openKey,
  leftKey,
  discardRef,
  startAt,
  startedWithTasks,
  templateTasks,
  onDraftTasks,
}) => {
  const t = useT();
  // 12-20 #293: the quote this editor was opened on, for as long as it is open.
  // Its id, number and fields go together: a parent that later passes another
  // quote (a notification opening quote B over the open editor of quote A)
  // never gets A's fields saved under B's id. To edit another quote the parent
  // opens a new editor (keyed by the quote's id). A saved quote opens with the
  // charges it bills as stored (#295).
  const { selectedBand, refreshMembers } = useBand();
  const formBand = useFormBandName();
  // 124: a new quote keeps what was typed on this device (reload, the app
  // closed by the phone, a screen that took over): it opens again as it was
  // left, until it is saved or discarded. Per user and band.
  const userId = useOptionalAuth()?.user?.id ?? null;
  // Review L8: the key is the band the quote was opened in, for as long as it is open
  // (a band switched meanwhile never writes this draft under the other band).
  // 2nd review L5: frozen on the first non-null value (user and band known), not on the first
  // render: a cold start with the user still loading keeps its drafts.
  // A saved quote keeps its edit too, under its own id: it opens as saved, and offers it.
  const [savedQuote] = useState(() => (isSavedQuote(initialDataProp) ? quoteAsOpened(initialDataProp) : undefined));
  const baseKeyNow = savedQuote
    ? formDraftKey('quote-edit', userId, selectedBand?.id, savedQuote.id ?? savedQuote.quoteNumber)
    : formDraftKey('quote-new', userId, selectedBand?.id);
  const firstRenderRef = useRef(true);
  // The draft slots (lib/quoteDraftSlots): which one is this editor's, what it opens on,
  // and which waiting drafts it offers. Decided once, when the key is known.
  // Review M1: a quote started from a day in the calendar, a client, a title or a to-do
  // list is a new start: it never opens on a saved draft nor writes over one. A key that
  // came late never restores over what may be typed already.
  const draftRef = useRef<ReturnType<typeof openQuoteDraft<QuoteWizardDraft>> | null>(null);
  if (!draftRef.current && baseKeyNow) {
    const plainStart =
      !savedQuote &&
      !startedWithTasks &&
      !initialEventTitle &&
      !initialClientName &&
      !Object.values(initialDataProp ?? {}).some((v) => v !== undefined && v !== null && v !== '');
    draftRef.current = openQuoteDraft<QuoteWizardDraft>(baseKeyNow, { plainStart, atMount: firstRenderRef.current, fresh: freshStart, openKey });
  }
  firstRenderRef.current = false;
  const draftKey = draftRef.current?.key ?? null;
  const restoredDraft = draftRef.current?.restored ?? null;
  const waitingDrafts = [...(draftRef.current?.others ?? [])].sort((a, b) => Number(b.key === leftKey) - Number(a.key === leftKey));
  const restored = restoredDraft?.value ?? null;
  // Kept for every Save of this quote: one whose answer was lost is never made twice (lib/quoteSaveAgain).
  // The draft holds this very object, so what is written in it here is in the draft too.
  const saveAsRef = useRef<SaveAs | null>(null);
  saveAsRef.current ??= restored?.saveAs?.id ? { ...restored.saveAs } : { id: newLocalId() };
  // A restored draft keeps its own to-do list (the parent's catches up after mount).
  const draftTasks = restored ? restored.templateTasks : templateTasks;
  useEffect(() => {
    if (restored) onDraftTasks?.(restored.templateTasks);
  }, []);
  // The device draft's clear(), set once useFormDraft below has run (a save clears it).
  const deviceDraftRef = useRef<{ clear: () => void; moveTo: (key: string) => boolean; store: (evenUntouched?: boolean) => boolean } | null>(null);
  const editCopyRef = useRef<QuoteEditCopy | undefined>(undefined);
  if (discardRef) discardRef.current = () => deviceDraftRef.current?.clear();
  useEffect(
    () => () => {
      if (discardRef) discardRef.current = null;
    },
    [discardRef]
  );
  const [putBack] = useState(() => (savedQuote && restored?.edit ? putEditBack(savedQuote, restored.quote, restored.edit) : null));
  const [initialData] = useState(() =>
    putBack ? putBack.quote : quoteAsOpened(restored ? { ...initialDataProp, ...restored.quote } : initialDataProp)
  );
  // What the price rules call "as it opened": the quote as saved, never with an edit put back in it.
  const asSaved = savedQuote ?? initialData;
  /** Of a restored draft: this field is the person's (an edit brings back only what they changed). */
  const typedBefore = (field: string) => !!restored && (!putBack || putBack.changed.includes(field));
  // The musicians to pick from: the roster as it is now.
  useEffect(() => {
    void refreshMembers?.();
  }, []);
  const [pricingSettings, setPricingSettings] = useState<BandPricingSettings>(DEFAULT_BAND_PRICING);
  // The band whose price list has landed (getBandPricing below). Until then the
  // settings are the app's defaults: no add-on from them is offered and no tax word
  // is guessed from them (Codex on main, 12-14).
  const [pricingLoadedFor, setPricingLoadedFor] = useState<string | null>(null);
  // The band whose answer was the app's defaults (offline, nothing cached): its list won't come.
  const [pricingFallbackFor, setPricingFallbackFor] = useState<string | null>(null);
  // Asks for the band's list again (Save while it's unavailable, back online).
  const [pricingReload, setPricingReload] = useState(0);
  // What the user set by hand: the band's list, landing late, never overwrites it.
  // A draft restored from the device (124) is the user's: the list never overwrites it.
  const depositTouchedRef = useRef(!!restored);
  const validityTouchedRef = useRef(!!restored);
  const travelTouchedRef = useRef(!!restored);
  const travelFeeTypedRef = useRef(false);
  // A travel mode picked since the last venue: that venue's distance then prices only the fee.
  const travelModeSinceVenueRef = useRef(false);
  // The place the miles and the fee are for: another one typed over it can't keep them.
  const travelPlaceRef = useRef((typedBefore('venueName') ? restored?.travelPlace : null) ?? initialData?.venueName ?? '');
  const [travelNote, setTravelNote] = useState<TravelNote>(
    // A place put back over miles saved by someone else: its fee is the person's to check.
    typedBefore('venueName') && putBack?.theirs.includes('travel')
      ? 'check'
      : ((typedBefore('venueName') ? restored?.travelNote : null) ?? (needsTravelCheck(initialData?.id) ? 'check' : null))
  );
  // A new place's answer is on its way: 'typed' says how it went, 'picked' only when nothing was found.
  const placeChangedRef = useRef<'typed' | 'picked' | null>(null);
  const productionTouchedRef = useRef(!!restored);
  // The band `pricingSettings` came from: after a switch they are another band's (or its
  // fallback) until this band's answer lands (Codex on #593).
  const [pricingSettingsFor, setPricingSettingsFor] = useState<string | null>(null);
  const currentBandId = selectedBand?.id || 'default';
  const pricingLoaded = pricingLoadedFor === currentBandId && pricingSettingsFor === currentBandId;
  // Offline with nothing cached: the band's list won't come until it's asked for again.
  const pricingOffline = !pricingLoaded && pricingFallbackFor === currentBandId;
  const pricingLoadedRef = useRef(pricingLoaded);
  pricingLoadedRef.current = pricingLoaded;
  // The band's own recent venues (its gigs and quotes) as one-tap chips under Venue.
  const [recentVenues, setRecentVenues] = useState<RecentVenue[]>([]);
  useEffect(() => {
    let live = true;
    setRecentVenues([]);
    getRecentVenues(currentBandId)
      .then(v => {
        if (live) setRecentVenues(v);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [currentBandId]);
  // The price list open on Travel & sound, to set or change the band HQ.
  const [hqSettingsOpen, setHqSettingsOpen] = useState(false);
  // Distances are kept in km; per-distance services are priced and counted in the chosen unit.
  const distanceUnit = useDistanceUnit();
  // 08 #9: a saved quote keeps its own currency; the band's is for new quotes.
  const quoteCurrency = quoteCurrencyFor(initialData, pricingSettings.currency);
  // The band's word for the tax, by the rule the PDF and the client's page use (quoteTax.ts, #582):
  // Sales tax for a US band (or one with no country invoicing in dollars), VAT elsewhere.
  // Until the band's pricing has loaded (the defaults have no country), the country its last load
  // cached: a New York band read "VAT 21%" for a moment (Codex on #587). Only the word: the
  // pricing itself waits for the load (starting from the cache could save stale prices).
  const cachedCountry = cachedBandCountry(selectedBand?.id);
  // Before the load the settings are the defaults, or a band we just left (Claude review).
  const bandCountry = (pricingLoaded ? pricingSettings.country : undefined) || cachedCountry || undefined;
  // With nothing cached, the defaults' euro made a New York band read "VAT" until the
  // load: until the band's country is known, the neutral word ("Tax").
  const taxKnown = pricingLoaded || !!cachedCountry;
  const bandTaxCountry = quoteTaxCountry(bandCountry, quoteCurrency);
  const salesTax = bandTaxCountry === 'US';
  const tax = (vat: string, sales: string, vars?: Record<string, string | number>) =>
    t(taxKnown ? (salesTax ? sales : vat) : neutralTaxText(vat), vars);
  const currencySymbol = useMemo(() => symbolOf(quoteCurrency), [quoteCurrency]);

  const availableMusicians = useMemo<QuoteMusician[]>(() => {
    if (bandMembers && bandMembers.length > 0) {
      return bandMembers.map(m => ({
        id: m.id,
        userId: m.user_id,
        name: m.name,
        // Their instrument, never their band role ('admin' reached a client's quote, 12-02).
        instrument: clientInstrument(m.instrument),
        fee: m.fee && parseFloat(m.fee) > 0 ? parseFloat(m.fee) : undefined,
        isExternal: false,
        isAvailable: true,
      }));
    }
    if (selectedBand?.members && selectedBand.members.length > 0) {
      return selectedBand.members.map(m => ({
        id: m.id,
        userId: m.user_id,
        name: personName(m.profile),
        instrument: clientInstrument(m.instrument || m.profile?.instrument),
        fee: m.default_fee && Number(m.default_fee) > 0 ? Number(m.default_fee) : undefined,
        isExternal: false,
        isAvailable: true,
      }));
    }
    return BAND_MEMBERS;
  }, [bandMembers, selectedBand?.members]);

  const getAutoFeeForMusician = useCallback(
    (
      musicianId: string,
      currentSelectedIds: string[],
      settings: BandPricingSettings = pricingSettings,
      musicianObj?: QuoteMusician
    ): number => {
      const list = musicianObj ? [...availableMusicians, musicianObj] : availableMusicians;
      return calcMusicianAutoFee(musicianId, currentSelectedIds, settings, list);
    },
    [availableMusicians, pricingSettings]
  );

  const isEditing = Boolean(initialData?.id || initialData?.quoteNumber);
  // 183 round 4: an accepted quote keeps its client (the server refuses another one).
  const acceptedNote =
    isEditing && String(initialData?.status || '').toUpperCase() === 'ACCEPTED' ? (
      <p className="bw-body-sm text-muted-foreground" data-testid="quote-accepted-client-note">
        {t('The client accepted this quote. Change it, and they are asked about it before anything counts. For someone else, make a copy.')}
      </p>
    ) : null;
  // Ask the lineup for availability now (RSVP), before the client accepts.

  // Case 145: the client answers while this quote is open: say so, offer to reload it.
  const clientWatch = useClientAnswerWatch(
    initialData?.id,
    isEditing && isSavedQuote(initialData),
    ['ACCEPTED', 'DECLINED'].includes(String(initialData?.status || '').toUpperCase())
  );
  const clientAnswer = clientWatch.answer;
  const answerSeenRef = useRef(onAnswerSeen);
  answerSeenRef.current = onAnswerSeen;
  useEffect(() => {
    if (clientAnswer) answerSeenRef.current?.(clientAnswer.quote);
  }, [clientAnswer]);
  // "Keep editing" was chosen: saving now keeps the band's version over the answer (review M5).
  const [keptOverAnswer, setKeptOverAnswer] = useState<null | 'accepted' | 'declined'>(null);
  const keptOverRef = useRef<Partial<Quote> | undefined>(undefined);
  const clientAnswerBanner = clientAnswer ? (
    <div role="status" data-testid="quote-client-answered" className="rounded-2xl border border-border bg-muted/40 p-4 flex flex-col gap-3">
      <p className="bw-body-md">
        {(() => {
          const client = clientAnswer.client || t('The client');
          const total = formatQuoteMoney(clientAnswer.total, symbolOf(clientAnswer.currency || quoteCurrency), intlLocale());
          // Review L7: marked by someone in the band, not the client's own answer.
          if (clientAnswer.byBand) {
            return clientAnswer.kind === 'declined'
              ? t('Someone in your band marked the quote as declined while you were editing.')
              : t('Someone in your band marked the quote as accepted while you were editing. The total is now {total}.', { total });
          }
          if (clientAnswer.kind === 'declined') return t('{client} declined the quote while you were editing.', { client });
          return clientAnswer.option
            ? t('{client} chose {option} while you were editing. The total is now {total}.', { client, option: clientAnswer.option, total })
            : t('{client} accepted the quote while you were editing. The total is now {total}.', { client, total });
        })()}
      </p>
      <div className="flex flex-wrap gap-2">
        <PillButton
          size="sm"
          fullWidth={false}
          onClick={() => {
            deviceDraftRef.current?.store();
            onReloadQuote(clientAnswer.quote);
          }}
        >
          {t('Reload the quote')}
        </PillButton>
        <PillButton
          size="sm"
          variant="outline"
          fullWidth={false}
          onClick={() => {
            setKeptOverAnswer(clientAnswer.kind);
            keptOverRef.current = clientAnswer.quote;
            clientWatch.dismiss();
          }}
        >
          {t('Keep editing')}
        </PillButton>
      </div>
    </div>
  ) : keptOverAnswer ? (
    <p role="status" data-testid="quote-kept-over-answer" className="bw-body-sm text-muted-foreground">
      {keptOverAnswer === 'declined'
        ? t('Saving now keeps your version of the quote, over the answer it got.')
        : t('Saving now keeps your version of the quote, over the client’s choice.')}
    </p>
  ) : null;
  // Review M1: a new quote opened on the draft kept on this device says so, and offers a
  // fresh start (the draft stays, and is offered). Every other draft waiting on this device
  // is offered too: the one "Start over" just left, else the newest; the rest behind "Show {n} more".
  const [showAllDrafts, setShowAllDrafts] = useState(false);
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const notStoredText = t('This device couldn’t keep the draft: it may be out of space. Keep this open, or copy your text.');
  // The parts of the quote by the names they have on this page, and what had been typed in one.
  const partName: Record<QuotePart, string> = {
    client: t('Client'), date: t('Date'), time: t('Time'), place: t('Place'), lineup: t('Lineup'), price: t('Price and discount'),
    tax: t('Tax'), deposit: t('Deposit'), travel: t('Travel, sound and hotel'), event: t('Kind of event and details'),
    terms: t('Terms and options'), notes: t('Notes'),
  };
  const typedWords = (q: Partial<Quote>) => {
    const money = (n: number | undefined) => (n ? formatQuoteMoney(n, currencySymbol, intlLocale()) : null);
    return [
      q.clientName, q.clientEmail, q.clientPhone, q.clientCompany,
      q.eventDate && dateName(new Date(`${q.eventDate}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }),
      clockRange(q.eventTimeStart, q.eventTimeEnd),
      q.venueName, q.venueAddress, q.venueCity,
      q.musicians?.map((m) => m.name).join(', '),
      q.numberOfSets && (q.numberOfSets === 1 ? t('{count} set', { count: 1 }) : t('{count} sets', { count: q.numberOfSets })),
      q.setDuration && t('{count} min', { count: q.setDuration }),
      ...(q.customItems ?? []).map((i) => [i.name || i.description, money(i.price ?? i.amount)].filter(Boolean).join(' ')),
      money(q.baseFee),
      q.discountValue && t('Discount {amount}', { amount: q.discountType === 'fixed' ? String(money(q.discountValue)) : `${q.discountValue}%` }),
      q.vatRate !== undefined && `${q.vatRate}%`,
      q.depositPercentage !== undefined && `${q.depositPercentage}%`,
      money(q.travelFee), money(q.soundFee), money(q.accommodationFee), money(q.mealsFee),
      q.eventName, eventTypeLabel(q.eventType), q.guestCount && (Number(q.guestCount) === 1 ? t('1 guest') : t('{count} guests', { count: q.guestCount })),
      ...(q.quoteOptions ?? []).map((o) => o.name || o.label),
      q.clientNotes, q.internalNotes, q.specialRequests, q.quoteDescription,
    ].filter(Boolean).join(' · ');
  };
  const startOver = () => {
    // The draft waits on this device: not stored there, starting over would lose what was typed.
    if (deviceDraftRef.current?.store() === false) {
      showAppToast(notStoredText, 'error');
      return;
    }
    onStartOver(draftKey && leaveQuoteDraft(draftKey, (to) => !!deviceDraftRef.current?.moveTo(to)));
  };
  const draftName = (value: QuoteWizardDraft | undefined) =>
    value?.quote?.eventName?.trim() || value?.quote?.clientName?.trim() || t('New quote');
  const bannerClass = 'rounded-2xl border border-border bg-muted/40 p-4 flex flex-wrap items-center justify-between gap-3';
  const bannerDate = (savedAt: string) => ({ date: dateName(new Date(savedAt), { day: 'numeric', month: 'short' }) });
  const draftBanner =
    restoredDraft || waitingDrafts.length > 0 ? (
      <div className="flex flex-col gap-2">
        {restoredDraft && (
          <div role="status" data-testid="quote-draft-restored" className={bannerClass}>
            <p className="bw-body-md min-w-0">
              {isEditing
                ? t('Continuing your changes from {date}', bannerDate(restoredDraft.savedAt))
                : t('Continuing your draft from {date}', bannerDate(restoredDraft.savedAt))}
            </p>
            {putBack && putBack.theirs.length + putBack.shown.length > 0 && (
              <div className="basis-full flex flex-col gap-2 bw-body-md" data-testid="quote-changed-since">
                {putBack.theirs.length > 0 && (
                  <p>{t('The saved quote has changed since then: {parts}.', { parts: putBack.theirs.map((p) => partName[p]).join(', ') })}</p>
                )}
                {putBack.shown.length > 0 && (
                  <>
                    <p>{t('What you had typed here was not put back over it:')}</p>
                    <ul className="flex flex-col gap-1">
                      {putBack.shown.map(({ part, typed }, i) => (
                        <li key={i} className="[overflow-wrap:anywhere]">
                          <span className="bw-label-md">{partName[part]}</span>
                          {typedWords(typed) && <span className="block select-text whitespace-pre-line">{typedWords(typed)}</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={startOver}>
              {isEditing ? t('See it as saved') : t('Start over')}
            </PillButton>
          </div>
        )}
        {(showAllDrafts ? waitingDrafts : waitingDrafts.slice(0, 1)).map(({ key, draft }) => (
          <div key={key} role="status" data-testid="quote-draft-saved-elsewhere" className={bannerClass}>
            <div className="min-w-0 max-w-full">
              {!isEditing && <p className="bw-label-md break-words">{draftName(draft.value)}</p>}
              <p className="bw-body-md">
                {isEditing
                  ? t('You have unsaved changes from {date}.', bannerDate(draft.savedAt))
                  : t('You have an unsaved draft from {date}.', bannerDate(draft.savedAt))}
              </p>
            </div>
            <PillButton
              size="sm"
              variant="outline"
              fullWidth={false}
              loading={openingKey === key}
              onClick={() => {
                if (isEditing) {
                  // What was typed since waits too, in its own copy.
                  if (deviceDraftRef.current?.store() === false) return void showAppToast(notStoredText, 'error');
                  setOpeningKey(key);
                  void onOpenDraft(key);
                  return;
                }
                const open = () => {
                  // This quote's own draft only: saved, discarded or never typed.
                  deviceDraftRef.current?.clear();
                  onOpenDraft(key);
                };
                // This quote has typing: the leave question first (Save / Discard / Keep editing).
                guard.leave(open, () => saveForLeave(true));
              }}
            >
              {isEditing ? t('Continue your changes') : t('Open it')}
            </PillButton>
          </div>
        ))}
        {!showAllDrafts && waitingDrafts.length > 1 && (
          <PillButton size="sm" variant="ghost" fullWidth={false} className="self-start" onClick={() => setShowAllDrafts(true)}>
            {t('Show {n} more', { n: waitingDrafts.length - 1 })}
          </PillButton>
        )}
      </div>
    ) : null;

  // Case 156: the Validity field in view (and focused) when the editor opens on it.
  const validitySelectRef = useRef<HTMLSelectElement | null>(null);
  useEffect(() => {
    if (startAt !== 'validity') return;
    const id = window.setTimeout(() => {
      const el = validitySelectRef.current;
      if (!el) return;
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
      el.focus({ preventScroll: true });
    }, 350);
    return () => window.clearTimeout(id);
  }, [startAt]);

  // One page for a new quote and for an edit (2.0): opened on its validity (Renew), it has Terms open.
  const [termsOpen, setTermsOpen] = useState(startAt === 'validity' || !!initialData?.includeProposalSummary);
  // Preview & send pressed with no date: said by the button and on the date's row.
  const { nudged: dateNudge, nudge: askDate, settle: dateSettled } = useNudge('quote-row-date', 'center');

  // Lineup bar expansion in Step 1
  const [isRosterExpanded, setIsRosterExpanded] = useState(false);

  // === FORM STATE ===
  const [clientName, setClientName] = useState(
    initialData?.clientName || initialClientName || ''
  );
  const [clientEmail, setClientEmail] = useState(initialData?.clientEmail || '');
  const [clientPhone, setClientPhone] = useState(initialData?.clientPhone || '');
  const [clientCompany, setClientCompany] = useState(initialData?.clientCompany || '');
  const [eventName, setEventName] = useState(
    initialData?.eventName || initialData?.eventTitle || initialEventTitle || ''
  );

  // No kind picked = none said (2.0): it started as a wedding, and a client who never said so read "Wedding - Dana".
  const [eventType, setEventType] = useState<WizardEventType | ''>(initialData?.eventType || '');
  /** A second tap on the kind takes it back. */
  const pickEventType = (value: WizardEventType) => setEventType(cur => (cur === value ? '' : value));

  const activeAccentColor = useMemo(() => getEventAccentColor(eventType, 'quote'), [eventType]);

  // 121: a new quote starts with no date (it used to be today, and the band got a
  // date on hold for today without anyone picking it). Members are asked to keep
  // the date free only once a day is picked.
  const [eventDate, setEventDate] = useState(initialData?.eventDate || '');
  // Review 12-20 #9: a saved quote without a start time keeps none (its date on hold is
  // not moved to 8 PM); a new quote starts at 8 PM. The end time likewise (final audit
  // 12-20): no 11:30 PM written to a saved quote, or pushed to its date on hold.
  const [eventTimeStart, setEventTimeStart] = useState(initialData?.eventTimeStart || (isSavedQuote(initialData) ? '' : '20:00'));
  const [eventTimeEnd, setEventTimeEnd] = useState(initialData?.eventTimeEnd || (isSavedQuote(initialData) ? '' : '23:30'));
  const [guestCount, setGuestCount] = useState<number | undefined>(initialData?.guestCount);
  const [venueName, setVenueName] = useState(initialData?.venueName || '');
  const [venueAddress, setVenueAddress] = useState(initialData?.venueAddress || '');
  const [venueCity, setVenueCity] = useState(initialData?.venueCity || '');
  // 153: the venue's country is the one picked (a venue from the search sets it), else
  // the band's for a new quote. It was a hidden "IT" for every quote, a New York band's too.
  const [venueCountryOwn, setVenueCountry] = useState(initialData?.venueCountry || '');
  const venueCountry = venueCountryOwn || (isSavedQuote(initialData) ? '' : bandCountry || '');
  const [indoorOutdoor, setIndoorOutdoor] = useState<'indoor' | 'outdoor' | 'hybrid'>(
    initialData?.indoorOutdoor || 'indoor'
  );

  const [performanceType, setPerformanceType] = useState<PerformanceType>(
    initialData?.performanceType || 'full_band'
  );
  const [selectedPackageId, setSelectedPackageId] = useState<string>(restored?.packageId ?? '');
  // F6: until someone picks them, the sets are the band's usual ones, or fit the hours. Picked, they stay, and
  // get shorter only with a night made shorter: the client never reads more music than the night lasts.
  const [usualSets, setUsualSets] = useState<Sets | null>(null);
  useEffect(() => {
    let live = true;
    setUsualSets(null);
    getUsualSets(currentBandId).then(s => live && setUsualSets(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [currentBandId]);
  const [pickedSets, setPickedSets] = useState<Sets | null>(() =>
    initialData?.numberOfSets && initialData.setDuration ? { count: initialData.numberOfSets, minutes: initialData.setDuration } : null
  );
  const nightMinutes = windowMinutes(eventTimeStart, eventTimeEnd);
  const [openedNight] = useState(nightMinutes);
  const { count: numberOfSets, minutes: setDuration } = !pickedSets
    ? startingSets(usualSets, nightMinutes)
    : nightMinutes === openedNight ? pickedSets : shorterSets(pickedSets, nightMinutes);
  const setNumberOfSets = (count: number) => setPickedSets(shorterSets({ count, minutes: setDuration }, nightMinutes));
  const setSetDuration = (minutes: number) => setPickedSets({ count: numberOfSets, minutes });
  const setLengths = MOMENT_DURATION_OPTIONS.filter(minutes => setsFit({ count: numberOfSets, minutes }, nightMinutes));
  const [breakDuration] = useState(initialData?.breakDuration || 15);

  // 12-20 #294: a saved lineup with someone twice opens with them once.
  const [selectedMusicians, setSelectedMusicians] = useState<QuoteMusician[]>(() =>
    uniqueQuoteMusicians(initialData?.musicians?.filter(m => !m.isExternal) || [])
  );
  const [externalMusicians] = useState<QuoteMusician[]>(
    initialData?.musicians?.filter(m => m.isExternal) || []
  );
  const [selectedGenres] = useState<string[]>(initialData?.genres || []);
  const [specialRequests, setSpecialRequests] = useState(initialData?.specialRequests || '');

  // Preserve any legacy selectedMoments on existing saved quotes
  const [legacySelectedMoments] = useState<QuoteSelectedMoment[]>(
    initialData?.selectedMoments || []
  );

  // Billing & VAT
  // 153: the client's billing country, the band's for a new quote (it was a hidden "IT").
  const [billingCountryOwn] = useState(initialData?.billingCountry || '');
  const billingCountry = billingCountryOwn || (isSavedQuote(initialData) ? '' : bandCountry || '');
  const [vatNumber] = useState(initialData?.vatNumber || '');
  const [fiscalCode] = useState(initialData?.fiscalCode || '');
  const [vatExempt, setVatExempt] = useState(initialData?.vatExempt || false);
  const [reverseCharge] = useState(initialData?.reverseCharge || false);
  const [baseFee, setBaseFee] = useState(initialData?.baseFee || 0);
  const [baseFeeManuallyEdited, setBaseFeeManuallyEdited] = useState(
    restored && (!putBack || typedBefore('baseFee')) ? restored.feeByHand : Boolean(initialData?.baseFee)
  );
  const baseFeeManualRef = useRef(baseFeeManuallyEdited);
  baseFeeManualRef.current = baseFeeManuallyEdited;
  const [travelIncluded, setTravelIncluded] = useState(
    initialData?.travelIncluded !== undefined ? initialData.travelIncluded : false
  );
  const [travelFee, setTravelFee] = useState(initialData?.travelFee || 0);
  const [travelDistanceKm, setTravelDistanceKm] = useState<number | undefined>(
    initialData?.travelDistanceKm
  );
  const [isCalculatingDistance, setIsCalculatingDistance] = useState(false);
  // The distance as it is being typed, until its box is left: the pill would turn into text at the first
  // digit, and the whole miles shown back would make "12.25" a 125.
  const [distanceTyped, setDistanceTyped] = useState<{ box: 'pill' | 'travel'; text: string } | null>(null);
  // A route being worked out takes the pill's box away, and with it what was typed there.
  useEffect(() => {
    if (isCalculatingDistance) setDistanceTyped(null);
  }, [isCalculatingDistance]);
  // Each route asked gets a number: an answer for an older one (another band's origin,
  // a distance typed since, a route given up on) is dropped.
  const routeSeqRef = useRef(0);

  const [accommodationNeeded, setAccommodationNeeded] = useState(
    initialData?.accommodationNeeded || false
  );
  const [accommodationFee, setAccommodationFee] = useState(initialData?.accommodationFee || 0);
  const [mealsIncluded, setMealsIncluded] = useState(
    initialData?.mealsIncluded !== undefined ? initialData.mealsIncluded : true
  );
  const [mealsFee, setMealsFee] = useState(initialData?.mealsFee || 0);
  // 149: who sees to the band's meals (shown on the quote; a separate fee is billed).
  const [mealsMode, setMealsMode] = useState<'included' | 'separate' | 'client_provided'>(
    initialData?.mealsMode || (initialData?.mealsIncluded === false ? 'separate' : 'included')
  );
  const [soundIncluded, setSoundIncluded] = useState(
    initialData?.soundIncluded !== undefined ? initialData.soundIncluded : true
  );
  const [soundFee, setSoundFee] = useState(initialData?.soundFee || 0);
  const [lightsIncluded] = useState(
    initialData?.lightsIncluded !== undefined ? initialData.lightsIncluded : true
  );
  const [lightsFee] = useState(initialData?.lightsFee || 0);
  const [backlineIncluded] = useState(
    initialData?.backlineIncluded !== undefined ? initialData.backlineIncluded : true
  );
  const [backlineFee] = useState(initialData?.backlineFee || 0);
  const [customItems, setCustomItems] = useState<QuoteCustomItem[]>(
    initialData?.customItems || []
  );
  // "+ Custom request": a line typed for this quote only (name, price, quantity).
  const [customDraft, setCustomDraft] = useState<CustomLine | null>(() => {
    const line = restored?.line;
    if (!line) return null;
    // One opened to change it, and gone from the quote since: a new one.
    return line.id && !initialData?.customItems?.some((it) => it.id === line.id) ? { ...line, id: undefined } : line;
  });
  // The add-ons picked from a band's list (not typed by hand, not the saved quote's own):
  // on a new quote they go the moment the band changes, at that band's prices or not
  // (Codex on #593: shared ids, a save before the next list lands).
  const [pickedFromList, setPickedFromList] = useState<{ bandId: string; ids: string[] }>({ bandId: currentBandId, ids: [] });
  if (pickedFromList.bandId !== currentBandId) {
    const dropped = pickedFromList.ids;
    setPickedFromList({ bandId: currentBandId, ids: [] });
    if (!isEditing && dropped.length) setCustomItems(prev => prev.filter(it => !dropped.includes(it.id)));
  }
  const [discountType, setDiscountType] = useState<'none' | 'percentage' | 'fixed'>(
    initialData?.discountType || 'none'
  );
  const [discountInput, setDiscountValue] = useState(initialData?.discountValue || 0);
  // Codex r10 #9: a percentage at the precision quoteMath prices it (2 decimals), shown and saved as used.
  const discountValue = discountType === 'percentage' ? roundPercent(discountInput, 2) : discountInput;
  const [discountReason] = useState(initialData?.discountReason || '');
  const [validityDays, setValidityDays] = useState(initialData?.validityDays || 30);
  // 12-20 #125: a validity picked in this editor (a saved quote keeps its date until then).
  const [validityPicked, setValidityPicked] = useState((!putBack || typedBefore('validityDays')) && !!restored?.validityPicked);
  const [depositRequired, setDepositRequired] = useState(
    initialData?.depositRequired !== undefined ? initialData.depositRequired : true
  );
  // A saved 0% is no deposit, not the 30% default (Codex, 12-15).
  const [depositPercentage, setDepositPercentage] = useState(
    initialData?.depositPercentage ?? 30
  );
  const [depositDueDate] = useState(initialData?.depositDueDate || 'on_acceptance');
  const [balanceDueDate] = useState(initialData?.balanceDueDate || '7_days_after');
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(
    initialData?.paymentMethods || ['bank_transfer']
  );
  const [cancellationPolicy, setCancellationPolicy] = useState<CancellationPolicy>(
    initialData?.cancellationPolicy || 'moderate'
  );
  const [cancellationTerms] = useState(initialData?.cancellationTerms || '');
  const [clientNotes, setClientNotes] = useState(initialData?.clientNotes || '');
  const [internalNotes, setInternalNotes] = useState(initialData?.internalNotes || '');

  // Extended PDF & Proposal fields
  const [quoteDescription, setQuoteDescription] = useState(
    initialData?.quoteDescription || ''
  );
  const [productionTier, setProductionTier] = useState<'standard' | 'pro' | 'custom' | 'none'>(
    initialData?.productionTier || 'standard'
  );
  const [travelMode, setTravelMode] = useState<'included' | 'separate' | 'client_provided'>(
    initialData?.travelMode ||
      (initialData?.travelIncluded === true ? 'included' : 'separate')
  );
  const [accommodationMode, setAccommodationMode] = useState<
    'none' | 'included' | 'separate' | 'client_provided'
  >(
    initialData?.accommodationMode ||
      (initialData?.accommodationNeeded
        ? (initialData?.accommodationFee || 0) > 0
          ? 'separate'
          : 'included'
        : 'included')
  );
  // 12-20 #295, review #5: the charges as the quote opened: one left alone keeps its stored
  // fee and how it is shown (the client page and the PDF), whatever the editor's rule says.
  // An edit put back is not "as it opened": its own values are compared with the saved ones.
  const [openedMeals] = useState(() => ({
    included: putBack ? (asSaved?.mealsIncluded ?? true) : mealsIncluded,
    fee: putBack ? asSaved?.mealsFee || 0 : mealsFee,
  }));
  const [openedCharges] = useState(() => ({
    soundIncluded: putBack ? (asSaved?.soundIncluded ?? true) : soundIncluded,
    soundFee: putBack ? asSaved?.soundFee || 0 : soundFee,
    productionTier: putBack ? asSaved?.productionTier || 'standard' : productionTier,
    travelMode: putBack ? asSaved?.travelMode || (asSaved?.travelIncluded === true ? 'included' : 'separate') : travelMode,
    travelIncluded: putBack ? (asSaved?.travelIncluded ?? false) : travelIncluded,
    travelFee: putBack ? asSaved?.travelFee || 0 : travelFee,
    accommodationMode: putBack
      ? asSaved?.accommodationMode || (asSaved?.accommodationNeeded && (asSaved.accommodationFee || 0) > 0 ? 'separate' : 'included')
      : accommodationMode,
    accommodationNeeded: putBack ? asSaved?.accommodationNeeded || false : accommodationNeeded,
    accommodationFee: putBack ? asSaved?.accommodationFee || 0 : accommodationFee,
  }));
  const [accommodationRooms, setAccommodationRooms] = useState<number>(
    initialData?.accommodationRooms || 3
  );
  const [accommodationNights, setAccommodationNights] = useState<number>(
    initialData?.accommodationNights || 1
  );
  // 151: the hotel is priced per room, per night: rooms × nights × rate is the fee
  // (rooms and nights used to change nothing). A saved fee opens as its rate.
  // Review L4: the rate keeps its cents past the second decimal: a lump sum of $1,000 for 3
  // rooms is $333.33…, so changing the rooms or nights never moves it by a cent.
  const [accommodationRate, setAccommodationRate] = useState<number>(() => {
    const n = (initialData?.accommodationRooms || 3) * (initialData?.accommodationNights || 1);
    const fee = Number(initialData?.accommodationFee) || 0;
    return fee > 0 && n > 0 ? fee / n : 0;
  });
  const priceHotel = (rooms: number, nights: number, rate: number) => {
    setAccommodationRooms(rooms);
    setAccommodationNights(nights);
    setAccommodationRate(rate);
    setAccommodationFee(Math.round(rooms * nights * rate * 100) / 100);
  };
  const [showBankDetailsOnPdf, setShowBankDetailsOnPdf] = useState<boolean>(
    initialData?.showBankDetailsOnPdf !== undefined ? initialData.showBankDetailsOnPdf : true
  );
  const [customVatRate, setCustomVatRate] = useState<number | null>(
    initialData?.vatRate !== undefined ? initialData.vatRate : null
  );
  const [includeProposalSummary, setIncludeProposalSummary] = useState<boolean>(
    Boolean(initialData?.includeProposalSummary)
  );
  const [quoteOptions, setQuoteOptions] = useState<QuotePackageOption[]>(
    initialData?.quoteOptions || []
  );
  // The options are priced from a band's list (tax, deposit, packages): on a new quote
  // they go when the band changes (Codex, 12-15).
  const [optionsBandId, setOptionsBandId] = useState(currentBandId);
  if (optionsBandId !== currentBandId) {
    setOptionsBandId(currentBandId);
    if (!isEditing) {
      setQuoteOptions([]);
      setIncludeProposalSummary(false);
    }
  }

  // Helper to compute lineup base from current selection + pricingSettings
  const computeLineupBase = useCallback(
    (
      musiciansList: QuoteMusician[],
      perfType: PerformanceType,
      pkgId: string | undefined,
      dateStr: string,
      settings: BandPricingSettings
    ): number => {
      const rosterSum = musiciansList.reduce((sum, m) => sum + (m.fee || 0), 0);
      const calc = calculateLineupBaseFromSettings({
        packageId: pkgId,
        performanceType: perfType,
        musiciansCount: Math.max(1, musiciansList.length || settings.core_members_count || 1),
        rosterFeesSum: rosterSum,
        eventMonth: getEventMonthFromDate(dateStr),
        settings,
      });
      return calc.totalLineupBase;
    },
    []
  );

  // Smart Initialization on Load: once per band, on the band's own list.
  const initializedForRef = useRef<string | null>(null);
  // The band whose list last landed, and that list (to keep it over a later fallback, and
  // to drop its add-ons from a new quote when the band changes).
  const loadedPricingRef = useRef<{ bandId: string; settings: BandPricingSettings } | null>(null);
  // The band whose deposit and validity the quote took: once per band, so a later answer
  // (the members' list refreshing) never undoes a deposit picked by hand.
  const termsAppliedForRef = useRef<string | null>(null);

  useEffect(() => {
    const effectiveBandId = selectedBand?.id || 'default';
    let isCancelled = false;

    getBandPricing(effectiveBandId).then(settings => {
      if (isCancelled) return;
      const last = loadedPricingRef.current;
      const fallback = isFallbackPricing(settings);
      // Offline with nothing cached the answer is the app's defaults, not the band's list:
      // never "loaded" on them, and a list that already landed for this band comes back
      // (a later refresh, or a return from another band) (Codex on #593).
      if (fallback && last?.bandId === effectiveBandId) {
        setPricingSettings(last.settings);
        setPricingSettingsFor(effectiveBandId);
        return;
      }
      if (!fallback) {
        loadedPricingRef.current = { bandId: effectiveBandId, settings };
        setPricingLoadedFor(effectiveBandId);
        setPricingFallbackFor(f => (f === effectiveBandId ? null : f));
      } else {
        setPricingFallbackFor(effectiveBandId);
      }
      setPricingSettings(settings);
      setPricingSettingsFor(effectiveBandId);
      // The app's defaults set nothing up (lineup, fee, production, deposit): the band's
      // own list does, when it lands.
      if (fallback) return;

      if (
        !isEditing &&
        initializedForRef.current !== effectiveBandId &&
        !initialData?.baseFee &&
        (!initialData?.musicians || initialData.musicians.length === 0)
      ) {
        initializedForRef.current = effectiveBandId;

        if (settings.pricing_mode === 'flat_packages') {
          const activePkgs = (settings.lineup_packages || []).filter(p => p.is_active);
          const fullPkg =
            activePkgs.find(p => p.performanceType === 'full_band') ||
            activePkgs[activePkgs.length - 1] ||
            settings.lineup_packages[0];

          if (fullPkg) {
            setSelectedPackageId(fullPkg.id);
            setPerformanceType(fullPkg.performanceType);
            const targetCount = Math.min(fullPkg.musiciansCount, availableMusicians.length);
            const targetRoster = availableMusicians.slice(0, targetCount);
            setSelectedMusicians(targetRoster);
            const computed = calculateLineupBaseFromSettings({
              packageId: fullPkg.id,
              performanceType: fullPkg.performanceType,
              musiciansCount: fullPkg.musiciansCount,
              eventMonth: getEventMonthFromDate(eventDate),
              settings,
            });
            if (!baseFeeManualRef.current) setBaseFee(computed.totalLineupBase);
          }
        } else {
          // 'per_musician' mode: everybody, unless the band's price list says how many (usualLineupSize).
          const desiredCount = usualLineupSize(settings, availableMusicians.length);
          const targetCount =
            availableMusicians.length > 0
              ? Math.min(desiredCount, availableMusicians.length)
              : desiredCount;

          if (availableMusicians.length > 0) {
            const slice = availableMusicians.slice(0, targetCount);
            const sliceIds = slice.map(m => m.id);
            const populated = slice.map((m, idx) => ({
              ...m,
              fee: calcMusicianAutoFee(m.id, sliceIds.slice(0, idx), settings, availableMusicians),
            }));
            setSelectedMusicians(populated);
            setPerformanceType(
              targetCount <= 1
                ? 'solo'
                : targetCount === 2
                  ? 'duo'
                  : targetCount === 3
                    ? 'trio'
                    : 'full_band'
            );
            const rosterSum = populated.reduce((sum, m) => sum + (m.fee || 0), 0);
            const computed = calculateLineupBaseFromSettings({
              performanceType: 'full_band',
              musiciansCount: populated.length,
              rosterFeesSum: rosterSum,
              eventMonth: getEventMonthFromDate(eventDate),
              settings,
            });
            if (!baseFeeManualRef.current) setBaseFee(computed.totalLineupBase);
          } else {
            const computed = calculateLineupBaseFromSettings({
              performanceType: 'full_band',
              musiciansCount: targetCount,
              eventMonth: getEventMonthFromDate(eventDate),
              settings,
            });
            if (!baseFeeManualRef.current) setBaseFee(computed.totalLineupBase);
          }
        }

        // Apply default Travel & Production policies from settings
        if (initialData?.travelMode === undefined && initialData?.travelIncluded === undefined && !travelTouchedRef.current) {
          const isTravInc =
            Boolean(settings.default_travel_included) ||
            settings.default_travel_mode === 'included';
          setTravelIncluded(isTravInc);
          setTravelMode(
            isTravInc
              ? 'included'
              : settings.default_travel_mode === 'client_provided'
                ? 'client_provided'
                : 'separate'
          );
        }

        if (initialData?.productionTier === undefined && initialData?.soundIncluded === undefined && !productionTouchedRef.current) {
          if (
            settings.default_production_mode === 'client_provided' ||
            settings.default_production_mode === 'none'
          ) {
            setProductionTier('none');
            setSoundIncluded(true);
            setSoundFee(0);
          } else if (settings.default_production_mode === 'separate') {
            const defTier =
              settings.default_production_tier === 'pro' ? 'pro' : 'standard';
            setProductionTier(defTier);
            setSoundIncluded(false);
            setSoundFee(
              defTier === 'pro'
                ? settings.production_pro_fee || 600
                : settings.production_standard_fee || 300
            );
          } else {
            setProductionTier('standard');
            setSoundIncluded(true);
            setSoundFee(0);
          }
        }
      }

      if (!isEditing && termsAppliedForRef.current !== effectiveBandId) {
        termsAppliedForRef.current = effectiveBandId;
        if (settings.default_deposit_rate !== undefined && !depositTouchedRef.current) {
          setDepositPercentage(settings.default_deposit_rate);
          setDepositRequired(settings.default_deposit_rate > 0);
        }
        if (settings.default_validity_days && !validityTouchedRef.current) {
          setValidityDays(settings.default_validity_days);
        }
      }
    }).catch(err => {
      // Never in practice (getBandPricing answers from its cache or the defaults): add-ons stay
      // hidden and the tax word neutral, rather than guessed.
      console.warn('[quote] band pricing failed to load:', err);
    });

    return () => {
      isCancelled = true;
    };
  }, [
    selectedBand?.id,
    availableMusicians,
    initialData?.baseFee,
    initialData?.musicians,
    initialData?.travelMode,
    initialData?.travelIncluded,
    initialData?.productionTier,
    initialData?.soundIncluded,
    isEditing,
    eventDate,
    pricingReload,
  ]);

  // Re-apply seasonal adjustment when eventDate changes (if seasonal_pricing_enabled and not manually overridden)
  useEffect(() => {
    // Only on the band's own list: never the defaults (another band whose list hasn't landed).
    if (initializedForRef.current === null || baseFeeManuallyEdited || !pricingLoaded) return;
    if (!pricingSettings.seasonal_pricing_enabled) return;
    const nextBase = computeLineupBase(
      selectedMusicians,
      performanceType,
      selectedPackageId,
      eventDate,
      pricingSettings
    );
    setBaseFee(nextBase);
  }, [
    eventDate,
    pricingSettings,
    pricingLoaded,
    baseFeeManuallyEdited,
    selectedMusicians,
    performanceType,
    selectedPackageId,
    computeLineupBase,
  ]);

  const allMusicians = useMemo(
    () => [...selectedMusicians, ...externalMusicians],
    [selectedMusicians, externalMusicians]
  );
  // The band's size as the client will read it. Which package a saved quote was sold with isn't kept,
  // only its size. It stays while the lineup is as it was; with packages, also after a change when it
  // was larger than the names (one no larger may be just their number: the names count then).
  const flatPackages = pricingSettings.pricing_mode === 'flat_packages';
  const sizePackage = flatPackages ? pricingSettings.lineup_packages?.find(p => p.id === selectedPackageId) : undefined;
  const openedNames = asSaved?.musicians?.length ?? 0;
  const keepsSavedSize = allMusicians.length === openedNames || (flatPackages && (initialData?.musicianCount ?? 0) > openedNames);
  const bandSize = quoteBandSize(
    { musicians: allMusicians, musicianCount: sizePackage?.musiciansCount || (isEditing && keepsSavedSize ? initialData?.musicianCount : 0) },
    pricingSettings.core_members_count,
  );

  // Sync per_person / per_km service quantities in customItems when lineup count or travel distance changes
  useEffect(() => {
    // The defaults' prices would overwrite a saved quote's add-ons before the band's list lands.
    if (!pricingLoaded) return;
    const serviceById = new Map(
      (pricingSettings.custom_services || []).map(s => [s.id, s])
    );
    setCustomItems(prev => {
      let changed = false;
      const next = prev.map(item => {
        const srv = serviceById.get(item.id);
        if (!srv) return item;
        if (srv.unit === 'per_person') {
          const targetQty = Math.max(
            1,
            allMusicians.length || pricingSettings.core_members_count || 1
          );
          if (item.quantity !== targetQty) {
            changed = true;
            return { ...item, quantity: targetQty, price: srv.price, amount: srv.price };
          }
        } else if (srv.unit === 'per_km' && travelDistanceKm && travelDistanceKm > 0) {
          const targetQty = Math.max(1, toUnit(travelDistanceKm, distanceUnit));
          const unitPrice = ratePerUnit(srv.price, distanceUnit);
          if (item.quantity !== targetQty || item.price !== unitPrice) {
            changed = true;
            return { ...item, quantity: targetQty, price: unitPrice, amount: unitPrice };
          }
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [pricingLoaded, allMusicians.length, travelDistanceKm, distanceUnit, pricingSettings.custom_services, pricingSettings.core_members_count]);

  // Distance & Flexible Travel Calculation
  const [travelPending, setTravelPendingState] = useState<'auto' | 'manual' | null>(null);
  // Counted: asked for again in the moment the last one was answered, 'auto' stayed 'auto', nothing priced it and
  // Save waited for a fee that never came.
  const [travelAsks, setTravelAsks] = useState(0);
  const setTravelPending = useCallback((next: React.SetStateAction<'auto' | 'manual' | null>) => {
    setTravelPendingState(next);
    if (typeof next === 'string') setTravelAsks(n => n + 1);
  }, []);
  // A venue picked before the band's list landed (its origin address is in the list).
  // A new quote started with its place ("Only a possible date?"): its miles are asked for too, as when it is picked here.
  const [venuePending, setVenuePending] = useState<{ place: string } | null>(() => {
    const from = initialData;
    if (!from || restored || isSavedQuote(from) || !from.venueName || venueIsTbd(from.venueName) || from.travelDistanceKm != null || from.travelFee) return null;
    return { place: [from.venueAddress || from.venueName, from.venueCity].filter(Boolean).join(', ') };
  });
  // The one already asked for: the answer can be drawn before the null that takes it off, and it was asked again and again.
  const venueAskedRef = useRef<{ place: string } | null>(null);
  // Another band: the distance is priced again at its rates (unless the fee was typed).
  const [travelBandId, setTravelBandId] = useState(currentBandId);
  if (travelBandId !== currentBandId) {
    setTravelBandId(currentBandId);
    if (!isEditing) {
      // The new band's production prices and defaults, not the last band's.
      productionTouchedRef.current = false;
      const venueLoc = [venueAddress || venueName, venueCity].filter(Boolean).join(', ');
      const routeAsked = venuePending !== null || isCalculatingDistance;
      if (!travelFeeTypedRef.current && venueLoc && venueName !== builtinText('TBD') && (routeAsked || (travelDistanceKm ?? 0) > 0)) {
        // The venue's distance from the new band's origin: the last band's (or its route
        // still on the way) is dropped, and with no answer the distance stays empty.
        routeSeqRef.current += 1;
        setIsCalculatingDistance(false);
        setTravelDistanceKm(undefined);
        setTravelPending('manual');
        setVenuePending({ place: venueLoc });
      } else if ((travelDistanceKm ?? 0) > 0 && !travelFeeTypedRef.current) {
        // A distance typed by hand: priced again at the new band's rates.
        setTravelPending('manual');
      }
    }
  }
  const computeTravelFeeForDistance = useCallback(
    (oneWayKm: number) => {
      const freeRadius = pricingSettings.free_travel_radius_km || 0;
      const billableKm = Math.max(0, oneWayKm - freeRadius);
      if (billableKm <= 0) return 0;

      const musiciansCount = Math.max(
        1,
        allMusicians.length || pricingSettings.core_members_count || 1
      );
      return calculateTravelFeeFromSettings(oneWayKm, musiciansCount, pricingSettings);
    },
    [pricingSettings, allMusicians.length]
  );

  // A venue picked by the user: its distance (and fee, and mode) start afresh.
  // The last venue's distance goes at once: a pick whose route fails must never
  // keep showing the distance of the venue before it (owner, Dec 15).
  const pickVenueForTravel = (venueLoc: string, name: string) => {
    placeChangedRef.current = placeChangedRef.current || (travelDistanceKm ?? 0) > 0 || travelFee > 0 ? 'picked' : null;
    travelPlaceRef.current = name;
    setTravelNote(null);
    travelFeeTypedRef.current = false;
    travelModeSinceVenueRef.current = false;
    setTravelDistanceKm(undefined);
    setTravelPending('auto');
    void handleCalculateDistance(venueLoc);
  };
  // No venue yet (TBD): no distance, no travel fee, and no route still on the way.
  const clearVenueTravel = () => {
    placeChangedRef.current = null;
    travelPlaceRef.current = '';
    setTravelNote(null);
    routeSeqRef.current += 1;
    setIsCalculatingDistance(false);
    setVenuePending(null);
    travelFeeTypedRef.current = false;
    travelModeSinceVenueRef.current = false;
    setTravelDistanceKm(undefined);
    setTravelPending('auto');
  };
  const handleCalculateDistance = async (venueLoc: string, originOverride?: string) => {
    if (!pricingLoadedRef.current) {
      setVenuePending({ place: venueLoc });
      return;
    }
    const originAddress =
      originOverride ||
      pricingSettings.band_origin_address ||
      (selectedBand as any)?.location ||
      (selectedBand as any)?.address;
    const answered = (found: boolean) => {
      const changed = placeChangedRef.current;
      placeChangedRef.current = null;
      if (changed && !(found && changed === 'picked')) setTravelNote(found && !travelFeeTypedRef.current ? 'again' : 'check');
      // Asked for again from a new HQ, and found: nothing left to check.
      else if (!changed && found && !travelFeeTypedRef.current) setTravelNote((n) => (n === 'check' ? null : n));
    };
    if (!venueLoc || !originAddress) return answered(false);
    const seq = ++routeSeqRef.current;
    setIsCalculatingDistance(true);
    try {
      const origin =
        typeof originAddress === 'string' ? { address: originAddress } : originAddress;
      const distResult = await calculateTravelDistance(origin, { address: venueLoc });
      if (seq !== routeSeqRef.current) return;
      if (distResult != null) {
        // Fee and mode from the band's list (now, or when it lands): never the defaults'.
        // A fee typed or a mode picked since the venue was chosen is the user's.
        setTravelDistanceKm(distResult.distanceKm);
        setTravelPending(travelFeeTypedRef.current ? null : travelModeSinceVenueRef.current ? 'manual' : 'auto');
      }
      answered(distResult != null);
    } catch {
      if (seq === routeSeqRef.current) answered(false);
    } finally {
      if (seq === routeSeqRef.current) setIsCalculatingDistance(false);
    }
  };

  /** Travel is as the person says: for the place on the quote now, with nothing left to check. */
  const travelChecked = () => {
    placeChangedRef.current = null;
    travelPlaceRef.current = venueName;
    setTravelNote(null);
  };
  const [droppedPlace, setDroppedPlace] = useState<{ venue: string; address: string; city: string } | null>(null);
  // Offered while another name stands with no address of its own.
  const keepable = droppedPlace && !venueAddress && !venueCity && venueName.trim() && venueName.trim() !== builtinText('TBD') && !samePlace(venueName, droppedPlace.venue) ? droppedPlace : null;
  const keepAddress = () => {
    if (!keepable) return;
    setVenueAddress(keepable.address);
    setVenueCity(keepable.city);
    setDroppedPlace(null);
    pickVenueForTravel([keepable.address, keepable.city].filter(Boolean).join(', '), venueName.trim());
  };
  /**
   * A place typed over another (the field left, or Save and Preview pressed): the first one's address, miles and
   * fee are not this one's. The new miles are asked for; with no answer the quote says the fee is to be checked.
   * A fee typed by hand stays. The same place written a bit differently changes nothing. True when it changed.
   */
  const settleTypedPlace = (): boolean => {
    const name = venueName.trim();
    const before = travelPlaceRef.current.trim();
    if (name === before) return false;
    if (venueIsTbd(before)) {
      // Miles or a fee typed before the place had a name are for this one.
      travelPlaceRef.current = name;
      return false;
    }
    if (samePlace(name, before, [venueAddress, venueCity].filter(Boolean).join(' '))) return false;
    // Walk 7, F2: offered back with one tap.
    if (venueAddress || venueCity) setDroppedPlace({ venue: before, address: venueAddress, city: venueCity });
    setVenueAddress('');
    setVenueCity('');
    // A saved quote doesn't say who wrote its fee: one its miles don't explain (or can't yet) is the person's.
    const feeByHand =
      travelFeeTypedRef.current ||
      (travelFee > 0 && !travelPending && (!pricingLoaded || !travelDistanceKm || travelFee !== computeTravelFeeForDistance(travelDistanceKm)));
    travelFeeTypedRef.current = feeByHand;
    const charged = (travelDistanceKm ?? 0) > 0 || travelFee > 0 || feeByHand || venuePending !== null || isCalculatingDistance;
    if (venueIsTbd(name) && !feeByHand) {
      clearVenueTravel();
      return true;
    }
    travelPlaceRef.current = name;
    if (!charged) return false;
    setTravelNote(null);
    setTravelDistanceKm(undefined);
    if (!feeByHand) {
      // Who pays for travel was agreed, not worked out: only the fee follows the new place.
      if (travelMode === 'client_provided') travelModeSinceVenueRef.current = true;
      setTravelPending('manual');
    }
    placeChangedRef.current = 'typed';
    void handleCalculateDistance(venueIsTbd(name) ? '' : name);
    return true;
  };

  const handleManualDistanceChange = (kmVal?: number) => {
    travelChecked();
    // A new distance is priced again, over a fee typed for the old one; a venue's
    // route still on the way doesn't overwrite it.
    routeSeqRef.current += 1;
    setIsCalculatingDistance(false);
    setVenuePending(null);
    travelTouchedRef.current = true;
    travelFeeTypedRef.current = false;
    setTravelDistanceKm(kmVal);
    setTravelPending('manual');
  };
  /** Both boxes of the distance: the pill's and the one under Travel & transport. */
  const distanceInput = (box: 'pill' | 'travel') => ({
    value: distanceTyped?.box === box ? distanceTyped.text : travelDistanceKm != null ? toUnit(travelDistanceKm, distanceUnit) : '',
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => setDistanceTyped({ box, text: e.target.value }),
    onBlur: () => setDistanceTyped(null),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setDistanceTyped({ box, text: e.target.value });
      handleManualDistanceChange(e.target.value ? fromUnit(Math.max(0, parseFloat(e.target.value)), distanceUnit) : undefined);
    },
  });

  // A distance waiting to be priced: from the band's list, once it has landed (a fee from
  // the defaults' rates stayed on the quote after the list came, Codex 12-15).
  useEffect(() => {
    if (!venuePending || !pricingLoaded || venueAskedRef.current === venuePending) return;
    venueAskedRef.current = venuePending;
    setVenuePending(null);
    void handleCalculateDistance(venuePending.place);
  });
  useEffect(() => {
    if (!travelPending || !pricingLoaded) return;
    const how = travelPending;
    setTravelPending(null);
    const km = travelDistanceKm;
    if (!km || km <= 0) {
      setTravelFee(0);
      if (how === 'auto') {
        setTravelMode('included');
        setTravelIncluded(true);
      }
      return;
    }
    const billableKm = Math.max(0, km - (pricingSettings.free_travel_radius_km || 0));
    setTravelFee(billableKm > 0 ? computeTravelFeeForDistance(km) : 0);
    if (how === 'auto') {
      const included = Boolean(pricingSettings.default_travel_included) || billableKm === 0;
      setTravelMode(included ? 'included' : 'separate');
      setTravelIncluded(included);
    }
  }, [travelPending, travelAsks, pricingLoaded, travelDistanceKm, pricingSettings, computeTravelFeeForDistance, setTravelPending]);

  // Totals
  const vatRateRaw = useMemo(() => {
    if (vatExempt || reverseCharge) return 0;
    if (customVatRate !== null) return customVatRate;
    if (pricingSettings.default_vat_rate !== undefined && pricingSettings.default_vat_rate >= 0) {
      return pricingSettings.default_vat_rate;
    }
    return calculateVAT(
      billingCountry,
      'IT',
      Boolean(vatNumber),
      Boolean(clientCompany),
      vatExempt,
      reverseCharge
    );
  }, [
    billingCountry,
    vatNumber,
    clientCompany,
    vatExempt,
    reverseCharge,
    customVatRate,
    pricingSettings.default_vat_rate,
  ]);
  // Codex r10 #9: the rate at the precision quoteMath prices it (3 decimals), shown and saved as used.
  const vatRate = roundPercent(vatRateRaw, 3);

  const musiciansTotal = useMemo(() => {
    return selectedMusicians.reduce((sum, m) => sum + (m.fee || 0), 0);
  }, [selectedMusicians]);

  const legacyMomentsTotal = useMemo(
    () => legacySelectedMoments.reduce((sum, m) => sum + (m.price || 0), 0),
    [legacySelectedMoments]
  );

  const customItemsTotal = useMemo(
    () =>
      customItems.reduce(
        (sum, item) => sum + (item.price ?? item.amount ?? 0) * (item.quantity || 1),
        0
      ),
    [customItems]
  );

  const normalizedCustomItemsForCalc = useMemo<QuoteCustomItem[]>(
    () =>
      customItems.map(it => ({
        ...it,
        amount: it.price ?? it.amount ?? 0,
        price: it.price ?? it.amount ?? 0,
        quantity: it.quantity || 1,
      })),
    [customItems]
  );

  const lineupBaseAmount = useMemo(() => {
    return baseFee > 0 ? baseFee : musiciansTotal > 0 ? musiciansTotal : 0;
  }, [baseFee, musiciansTotal]);

  const travelUnchanged =
    travelMode === openedCharges.travelMode && travelIncluded === openedCharges.travelIncluded && travelFee === openedCharges.travelFee;
  const accommodationUnchanged =
    accommodationMode === openedCharges.accommodationMode &&
    accommodationNeeded === openedCharges.accommodationNeeded &&
    accommodationFee === openedCharges.accommodationFee;
  const soundUnchanged =
    soundIncluded === openedCharges.soundIncluded && soundFee === openedCharges.soundFee && productionTier === openedCharges.productionTier;
  const effectiveTravelFee = keptFee({
    saved: isEditing, unchanged: travelUnchanged, stored: asSaved?.travelFee,
    computed: travelMode === 'separate' && !travelIncluded ? travelFee : 0,
  });
  const effectiveAccommodationFee = keptFee({
    saved: isEditing, unchanged: accommodationUnchanged, stored: asSaved?.accommodationFee,
    computed: accommodationMode === 'separate' && accommodationNeeded ? accommodationFee : 0,
  });
  const effectiveSoundFee = keptFee({
    saved: isEditing, unchanged: soundUnchanged, stored: asSaved?.soundFee,
    computed: !soundIncluded && productionTier !== 'none' ? soundFee : 0,
  });
  // 149: meals have their control (More details): a saved quote's stay as stored until changed.
  const mealsUnchanged = mealsIncluded === openedMeals.included && mealsFee === openedMeals.fee;
  const effectiveMealsFee = keptFee({ saved: isEditing, unchanged: mealsUnchanged, stored: asSaved?.mealsFee, computed: mealsIncluded ? 0 : mealsFee });
  // Lights and backline have no control here: a saved quote's stay as stored.
  const effectiveLightsFee = keptFee({ saved: isEditing, unchanged: true, stored: initialData?.lightsFee, computed: lightsIncluded ? 0 : lightsFee });
  const effectiveBacklineFee = keptFee({ saved: isEditing, unchanged: true, stored: initialData?.backlineFee, computed: backlineIncluded ? 0 : backlineFee });

  // 151: what the hotel line says: the sum, or who sees to it.
  const hotelLine =
    accommodationMode === 'separate'
      ? t('{rooms} × {nights} × {rate} = {amount}', {
          rooms: accommodationRooms === 1 ? t('1 room') : t('{count} rooms', { count: accommodationRooms }),
          nights: accommodationNights === 1 ? t('1 night', { context: 'hotel' }) : t('{count} nights', { count: accommodationNights }),
          // 2nd review L3: the rate is rounded to the cent; when the sum of the fee is a cent off
          // rooms × nights × that rate, the line says the rate is rounded.
          rate:
            formatQuoteMoney(accommodationRate, currencySymbol, intlLocale()) +
            (Math.abs(accommodationRooms * accommodationNights * (Math.round(accommodationRate * 100) / 100) - effectiveAccommodationFee) >= 0.005 ? ` ${t('(rounded)')}` : ''),
          amount: formatQuoteMoney(effectiveAccommodationFee, currencySymbol, intlLocale()),
        })
      : accommodationMode === 'included'
        ? t('Hotel included in the fee')
        : accommodationMode === 'client_provided'
          ? t('Hotel paid by the client')
          : t('Not needed');
  const travelAndProductionAmount =
    effectiveTravelFee +
    effectiveAccommodationFee +
    effectiveSoundFee +
    effectiveMealsFee +
    effectiveLightsFee +
    effectiveBacklineFee;

  const setsAndExtrasAmount = legacyMomentsTotal + customItemsTotal;

  // Shared quote math (src/lib/services/quoteMath.ts): same numbers on screen, in the PDF and in the DB
  const totals = useMemo(() => {
    const effectiveBase = lineupBaseAmount + legacyMomentsTotal;
    const res = calculateQuoteTotals({
      lineItems: [
        { amount: effectiveBase },
        { amount: effectiveTravelFee },
        { amount: effectiveAccommodationFee },
        { amount: effectiveMealsFee },
        { amount: effectiveSoundFee },
        { amount: effectiveLightsFee },
        { amount: effectiveBacklineFee },
        ...normalizedCustomItemsForCalc.map(it => ({ amount: it.amount, quantity: it.quantity })),
      ],
      discountType,
      discountValue,
      vatRate,
      vatExempt,
      reverseCharge,
    });
    return {
      subtotal: res.subtotal,
      discountAmount: res.discount,
      netAmount: res.net,
      vatAmount: res.vat,
      total: res.total,
    };
  }, [
    lineupBaseAmount,
    legacyMomentsTotal,
    effectiveTravelFee,
    effectiveAccommodationFee,
    effectiveMealsFee,
    effectiveSoundFee,
    effectiveLightsFee,
    effectiveBacklineFee,
    normalizedCustomItemsForCalc,
    discountType,
    discountValue,
    vatRate,
    vatExempt,
    reverseCharge,
  ]);

  // 12-20 #125: a saved quote keeps its "valid until" (an expired offer stays
  // expired) until a validity is picked here; a new one counts from today.
  const validUntilDate = useMemo(
    () =>
      quoteValidUntil({
        saved: isEditing ? initialData?.validUntil : null,
        validityChanged: validityPicked,
        validityDays,
      }),
    [validityDays, validityPicked, isEditing, initialData?.validUntil]
  );

  const calculatedDurationBadge = useMemo(() => {
    if (!eventTimeStart || !eventTimeEnd) return '';
    const [sh, sm] = eventTimeStart.split(':').map(Number);
    const [eh, em] = eventTimeEnd.split(':').map(Number);
    if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return '';
    let totalMinutes = eh * 60 + em - (sh * 60 + sm);
    if (totalMinutes < 0) totalMinutes += 24 * 60;
    if (totalMinutes === 0) return '';
    return durationLabel(totalMinutes, t);
  }, [eventTimeStart, eventTimeEnd, t]);

  const formattedDateStr = useMemo(() => {
    if (!eventDate) return t('DATE TBD');
    const d = new Date(eventDate + 'T00:00:00');
    if (isNaN(d.getTime())) return eventDate;
    return dateName(d, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [eventDate, t]);

  const getEffectiveTitle = useCallback(() => {
    if (eventName.trim()) return eventName.trim();
    // Saved as the title: English as before, otherwise in the app language.
    const typeLabel = eventType
      ? getLocale() === 'en'
        ? eventType.charAt(0).toUpperCase() + eventType.slice(1)
        : eventTypeLabel(eventType)
      : '';
    if (clientName.trim()) {
      return typeLabel
        ? `${typeLabel} - ${clientName.trim()}`
        : clientName.trim();
    }
    return typeLabel ? t('{type} Quote', { type: typeLabel }) : t('New Quote');
  }, [eventName, clientName, eventType, t]);

  // 12-20 #129: the lineup changed while the fee was one set by hand (or a
  // saved quote's): the fee stays, and Recalculate offers this lineup's price.
  // Review #3: a quote saved with someone twice opens without the copy; the fee it
  // inflated stays until Recalculate (shown at once).
  const [feeKeptOverLineup, setFeeKeptOverLineup] = useState(() => {
    const own = initialData?.musicians?.filter(m => !m.isExternal) || [];
    return uniqueQuoteMusicians(own).length < own.length;
  });
  // Review #4: per musician only (a package has its own price, picked with it).
  const keepFee = () => {
    if (pricingSettings.pricing_mode !== 'per_musician' || !baseFeeManuallyEdited) return false;
    setFeeKeptOverLineup(true);
    return true;
  };
  // Review #4: one price for a lineup, for the fee that follows it and for Recalculate:
  // a musician fee typed in the quote counts (the band's roster fees as the band set).
  // Block 7: saved with the quote; older quotes without it are guessed below.
  const [musicianFeesTyped, setMusicianFeesTyped] = useState(() => initialData?.musicianFeesTyped === true);
  const lineupBaseFor = useCallback(
    (list: QuoteMusician[], perf: PerformanceType, feesTyped: boolean) =>
      computeLineupBase(
        list,
        perf,
        pricingSettings.pricing_mode === 'flat_packages' ? selectedPackageId || undefined : undefined,
        eventDate,
        feesTyped && pricingSettings.pricing_mode === 'per_musician'
          ? { ...pricingSettings, use_roster_member_fees: true }
          : pricingSettings
      ),
    [computeLineupBase, selectedPackageId, eventDate, pricingSettings]
  );
  // Second review #5: musician fees typed in an earlier session still count (checked once,
  // when the band's list has loaded). Third review: only real fees (above 0) that are not
  // their automatic one, and only when the saved fee followed them (not a fee set by hand
  // over fees saved at an older rate). Block 7: only for quotes saved before the flag was.
  const savedFeesCheckedRef = useRef(false);
  const feesTypedSaved = typeof initialData?.musicianFeesTyped === 'boolean';
  useEffect(() => {
    if (savedFeesCheckedRef.current || !pricingLoaded || !isEditing || feesTypedSaved) return;
    savedFeesCheckedRef.current = true;
    // The lineup as it opens (members once; externals are not in its price or sub-rate order).
    const savedList = uniqueQuoteMusicians((asSaved?.musicians || []).filter(m => !m.isExternal));
    const ids: string[] = [];
    const anyTyped = savedList.some(m => {
      const key = m.userId || m.id;
      const auto = calcMusicianAutoFee(key, ids, pricingSettings, availableMusicians);
      ids.push(key);
      const fee = Number(m.fee) || 0;
      return fee > 0 && fee !== auto;
    });
    if (!anyTyped) return;
    const perf = asSaved?.performanceType || 'full_band';
    const withTyped = lineupBaseFor(savedList, perf, true);
    if (Number(asSaved?.baseFee) === withTyped && withTyped !== lineupBaseFor(savedList, perf, false)) {
      setMusicianFeesTyped(true);
    }
  }, [pricingLoaded, isEditing, feesTypedSaved, asSaved, pricingSettings, availableMusicians, lineupBaseFor]);
  const recalculatedBase = useMemo(
    () => lineupBaseFor(selectedMusicians, performanceType, musicianFeesTyped),
    [lineupBaseFor, selectedMusicians, performanceType, musicianFeesTyped]
  );
  const showRecalculate = feeKeptOverLineup && pricingLoaded && recalculatedBase !== baseFee;
  const recalculateFee = () => {
    setBaseFeeManuallyEdited(false);
    setFeeKeptOverLineup(false);
    setBaseFee(recalculatedBase);
  };
  const renderRecalculate = () =>
    showRecalculate ? (
      <div className="flex items-center justify-between gap-3" data-testid="quote-fee-recalculate">
        <span className="bw-body-sm text-muted-foreground min-w-0">
          {t('Your fee stays. This lineup comes to {amount}.', {
            amount: formatQuoteMoney(recalculatedBase, currencySymbol, intlLocale()),
          })}
        </span>
        <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" onClick={recalculateFee}>
          {t('Recalculate')}
        </PillButton>
      </div>
    ) : null;

  // Select a Flat Lineup Package (when pricing_mode === 'flat_packages')
  const selectFlatPackage = (pkg: LineupPackagePreset) => {
    if (!pricingLoaded) return;
    setSelectedPackageId(pkg.id);
    setPerformanceType(pkg.performanceType);
    // Review #4: a package comes with its price (the fee kept over a lineup is per musician).
    setBaseFeeManuallyEdited(false);
    setFeeKeptOverLineup(false);

    const targetCount = Math.min(pkg.musiciansCount, availableMusicians.length);
    const nextRoster = availableMusicians.slice(0, targetCount);
    setSelectedMusicians(nextRoster);

    const computed = calculateLineupBaseFromSettings({
      packageId: pkg.id,
      performanceType: pkg.performanceType,
      musiciansCount: pkg.musiciansCount,
      eventMonth: getEventMonthFromDate(eventDate),
      settings: pricingSettings,
    });
    setBaseFee(computed.totalLineupBase);
  };

  // Select a Preset Formation (when pricing_mode === 'per_musician')
  /** How many play in it, of who is in the band. */
  const presetSize = (type: PerformanceType) => {
    const fullCount = usualLineupSize(pricingSettings, availableMusicians.length);
    const countMap: Record<PerformanceType, number> = {
      solo: 1,
      duo: 2,
      trio: 3,
      full_band: fullCount,
      dj_set: 1,
      acoustic: 2,
    };
    const desired = countMap[type] || 1;
    return Math.min(desired, availableMusicians.length);
  };
  const selectPresetLineup = (type: PerformanceType) => {
    if (!pricingLoaded) return;
    setPerformanceType(type);
    const count = presetSize(type);
    const target = availableMusicians.slice(0, count);
    const targetIds = target.map(m => m.id);
    const updated = target.map((m, idx) => {
      const fee = getAutoFeeForMusician(m.id, targetIds.slice(0, idx), pricingSettings, m);
      return { ...m, fee };
    });
    setSelectedMusicians(updated);
    // The formation's own fees: none typed any more.
    setMusicianFeesTyped(false);
    if (keepFee()) return;
    setBaseFee(lineupBaseFor(updated, type, false));
  };

  const toggleMusician = (musician: QuoteMusician) => {
    // Their fees come from the band's list.
    if (!pricingLoaded) return;
    // 12-20 #294: the roster's entry and the saved quote's entry of one person
    // match by profile: someone in the quote is ticked, and a tap takes them out.
    const isSelected = selectedMusicians.some(m => sameQuoteMusician(m, musician));
    let updated: QuoteMusician[];
    if (isSelected) {
      updated = selectedMusicians.filter(m => !sameQuoteMusician(m, musician));
    } else {
      const currentIds = selectedMusicians.map(m => m.id);
      const autoFee = getAutoFeeForMusician(musician.id, currentIds, pricingSettings, musician);
      updated = [...selectedMusicians, { ...musician, fee: autoFee }];
    }
    setSelectedMusicians(updated);

    if (pricingSettings.pricing_mode === 'per_musician') {
      const nextPerf: PerformanceType =
        updated.length <= 1
          ? 'solo'
          : updated.length === 2
            ? 'duo'
            : updated.length === 3
              ? 'trio'
              : 'full_band';
      setPerformanceType(nextPerf);
      // 12-20 #129: a fee set by hand (or the saved quote's) stays; Recalculate offers this lineup's.
      if (keepFee()) return;
      setBaseFee(lineupBaseFor(updated, nextPerf, musicianFeesTyped));
    }
  };

  const updateMusicianFee = (musician: QuoteMusician, fee: number) => {
    if (!pricingLoaded) return;
    const keep = keepFee();
    setMusicianFeesTyped(true);
    setSelectedMusicians(prev => {
      const updated = prev.map(m => (sameQuoteMusician(m, musician) ? { ...m, fee } : m));
      if (pricingSettings.pricing_mode === 'per_musician' && !keep) setBaseFee(lineupBaseFor(updated, performanceType, true));
      return updated;
    });
  };

  // Service Chip Quantity Helper & 1-Tap Toggle
  const getServiceAutoQty = useCallback(
    (srv: Pick<CustomService, 'unit' | 'default_duration_mins'>): number => {
      if (srv.unit === 'per_person') {
        return Math.max(1, allMusicians.length || pricingSettings.core_members_count || 1);
      }
      if (srv.unit === 'per_km') {
        return Math.max(1, travelDistanceKm ? toUnit(travelDistanceKm, distanceUnit) : 50);
      }
      if (srv.unit === 'per_hour' && srv.default_duration_mins) {
        return Math.max(1, Math.round(srv.default_duration_mins / 60));
      }
      return 1;
    },
    [allMusicians.length, pricingSettings.core_members_count, travelDistanceKm, distanceUnit]
  );
  /** Catalog price per unit of the line: per-distance services in the chosen unit. */
  const servicePrice = (srv: Pick<CustomService, 'unit' | 'price'>) =>
    srv.unit === 'per_km' ? ratePerUnit(srv.price, distanceUnit) : srv.price;

  const toggleBandCustomService = (srv: CustomService) => {
    if (!pricingLoaded) return;
    const exists = customItems.some(it => it.id === srv.id || it.name === srv.name);
    setPickedFromList(p => ({ ...p, ids: exists ? p.ids.filter(id => id !== srv.id) : [...p.ids, srv.id] }));
    setCustomItems(prev => {
      const exists = prev.some(it => it.id === srv.id || it.name === srv.name);
      if (exists) {
        return prev.filter(it => it.id !== srv.id && it.name !== srv.name);
      }
      const qty = getServiceAutoQty(srv);
      return [
        ...prev,
        {
          id: srv.id,
          name: srv.name,
          description: srv.description,
          price: servicePrice(srv),
          amount: servicePrice(srv),
          quantity: qty,
          taxable: true,
        },
      ];
    });
  };

  const computePackageOption = useCallback(
    (
      id: string,
      name: string,
      musiciansCount: number,
      instrumentsText: string,
      grossFee: number,
      discountPct: number
    ): QuotePackageOption => {
      const clampedPct = Math.min(100, Math.max(0, Number.isFinite(discountPct) ? discountPct : 0));
      const vRate = vatExempt || reverseCharge ? 0 : vatRate;
      const optTotals = calculateTotalsFromSubtotal(grossFee, {
        discountType: 'percentage',
        discountValue: clampedPct,
        vatRate: vRate,
      });
      const discAmt = optTotals.discount;
      const netSub = optTotals.net;
      const vAmt = optTotals.vat;
      const totWithVat = optTotals.total;
      const depPct = depositRequired ? depositPercentage : 0;
      const depAmt = calculateDepositAmount(totWithVat, depPct);
      return {
        id,
        name,
        label: name,
        lineupLabel: `${musiciansCount} Musicians`,
        musiciansCount,
        instrumentsSummary: instrumentsText,
        instrumentsDetail: instrumentsText,
        instrumentsText,
        setsCount: numberOfSets,
        setDurationMinutes: setDuration,
        grossFee: optTotals.subtotal,
        discountPercent: clampedPct,
        discountAmount: discAmt,
        netSubtotal: netSub,
        vatRate: vRate,
        vatAmount: vAmt,
        totalWithVat: totWithVat,
        depositPercentage: depPct,
        depositAmount: depAmt,
      };
    },
    [vatExempt, reverseCharge, vatRate, depositRequired, depositPercentage, numberOfSets, setDuration]
  );

  // 128: the options the app makes follow the quote: the first is the quote as it
  // is now (no $500 floor any more), each next one a musician more; with flat
  // packages, each package with the quote's extras. One rule for making them and
  // for keeping them in step when the lineup or the quote changes. An option
  // changed by hand (auto: false) stays as typed.
  const optionStepFee =
    pricingSettings.external_sub_rate || pricingSettings.base_musician_rate || pricingSettings.session_musician_rate || 250;
  const optionDiscount = discountType === 'percentage' && discountValue > 0 ? discountValue : 0;
  const activeOptionPackages = (pricingSettings.lineup_packages || []).filter(p => p.is_active);
  const autoOption = (i: number, id: string, packageId?: string): QuotePackageOption => {
    const pkg =
      pricingSettings.pricing_mode === 'flat_packages' && packageId ? activeOptionPackages.find(p => p.id === packageId) : undefined;
    if (pkg) {
      return {
        ...computePackageOption(
          id,
          pkg.name,
          pkg.musiciansCount,
          pkg.description || (pkg.musiciansCount === 1 ? t('1 musician') : t('{count} Musicians', { count: pkg.musiciansCount })),
          pkg.flatPrice + setsAndExtrasAmount + travelAndProductionAmount,
          optionDiscount
        ),
        auto: true,
        packageId: pkg.id,
        autoStep: i,
      };
    }
    const count = Math.max(2, bandSize) + i;
    const base = Math.round(totals.subtotal) || optionStepFee;
    return {
      ...computePackageOption(
        id,
        `${count}pc Lineup`,
        count,
        i === 0 ? `${count} Musicians` : i === 1 ? `${count} Musicians (+ Guest / Horn)` : `${count} Musicians (+ Full Section)`,
        base + optionStepFee * i,
        optionDiscount
      ),
      auto: true,
      autoStep: i,
    };
  };
  // Review L6: what an automatic option made earlier keeps when it follows the quote again:
  // the words typed in it.
  const followQuote = (o: QuotePackageOption, i: number): QuotePackageOption => {
    // Its own place (a removed one never moves the others), else its place in the list.
    const next = autoOption(o.autoStep ?? i, o.id, o.packageId);
    return o.wordsByHand
      ? {
          ...next,
          name: o.name,
          label: o.label,
          instrumentsSummary: o.instrumentsSummary,
          instrumentsDetail: o.instrumentsDetail,
          instrumentsText: o.instrumentsText,
          wordsByHand: true,
        }
      : next;
  };

  const handleToggleProposalSummary = (enabled: boolean) => {
    // The options are priced (tax, deposit, packages) from the band's list; turning them off needs none.
    if (enabled && !pricingLoaded) return;
    setIncludeProposalSummary(enabled);
    if (enabled && quoteOptions.length === 0) {
      if (pricingSettings.pricing_mode === 'flat_packages' && activeOptionPackages.length > 0) {
        setQuoteOptions(activeOptionPackages.map((pkg, i) => autoOption(i, `opt-${i + 1}`, pkg.id)));
        return;
      }
      setQuoteOptions([0, 1, 2].map(i => autoOption(i, `opt-${i + 1}`)));
    }
  };

  const addPackageOption = () => {
    if (quoteOptions.length >= MAX_QUOTE_OPTIONS) return;
    const step = quoteOptions.reduce((m, o, i) => Math.max(m, (o.autoStep ?? i) + 1), 0);
    setQuoteOptions([...quoteOptions, autoOption(step, `opt-${Date.now()}`)]);
  };

  // 128: the quote moved (lineup, fee, extras, travel, the band's list): the app's
  // options move with it. Not on the list's first landing (a saved quote opens
  // with its options as stored).
  const optionBasis = pricingLoaded
    ? JSON.stringify([
        Math.round(totals.subtotal),
        bandSize,
        optionStepFee,
        optionDiscount,
        pricingSettings.pricing_mode,
        activeOptionPackages.map(p => [p.id, p.flatPrice, p.musiciansCount]),
        setsAndExtrasAmount + travelAndProductionAmount,
      ])
    : null;
  const optionBasisRef = useRef<string | null>(null);
  useEffect(() => {
    if (optionBasis === null) return;
    const prev = optionBasisRef.current;
    optionBasisRef.current = optionBasis;
    if (prev === null) {
      // Review L6: the first landing. An option of an older quote (no `auto` kept) that is exactly
      // what the app would make now was the app's: it follows the quote from here.
      setQuoteOptions(list => {
        if (!list.some(o => o.auto === undefined)) return list;
        return list.map((o, i) => {
          if (o.auto !== undefined) return o;
          const made = autoOption(i, o.id, o.packageId);
          const same =
            Number(o.grossFee) === made.grossFee && o.musiciansCount === made.musiciansCount && (o.name || o.label) === made.name;
          return same ? { ...o, auto: true, autoStep: i } : o;
        });
      });
      return;
    }
    if (prev === optionBasis) return;
    setQuoteOptions(list => {
      if (!list.some(o => o.auto)) return list;
      return list.map((o, i) => {
        if (!o.auto) return o;
        const next = followQuote(o, i);
        return JSON.stringify(next) === JSON.stringify(o) ? o : next;
      });
    });
  });

  const updatePackageOption = (id: string, patch: Partial<QuotePackageOption>) => {
    setQuoteOptions(prev =>
      prev.map(opt => {
        if (opt.id !== id) return opt;
        const merged = { ...opt, ...patch };
        // A new size: the words the app wrote with the old one follow ("5pc Lineup", "5 Musicians (+ Guest / Horn)").
        if (patch.musiciansCount && patch.musiciansCount !== opt.musiciansCount) {
          const size = String(patch.musiciansCount);
          const resize = (words: string | undefined) => (words ?? '').replace(/^\d+(?=pc Lineup$| Musicians( \(\+ (Guest \/ Horn|Full Section)\))?$)/, size);
          merged.name = resize(merged.name);
          merged.label = resize(merged.label);
          merged.instrumentsText = resize(merged.instrumentsText);
          merged.instrumentsDetail = resize(merged.instrumentsDetail);
        }
        // 128: changed by hand: it stays as typed from now on. Review L6: only its words
        // (name, lineup words) typed: its fee still follows the quote.
        const moneyByHand = (['grossFee', 'musiciansCount', 'discountPercent'] as const).some(
          k => k in patch && patch[k] !== opt[k]
        );
        const wordsByHand =
          opt.wordsByHand ||
          ('name' in patch && patch.name !== opt.name) ||
          ('instrumentsText' in patch && patch.instrumentsText !== opt.instrumentsText);
        return {
          ...computePackageOption(
            merged.id,
            merged.name || merged.label || '',
            merged.musiciansCount,
            merged.instrumentsText || merged.instrumentsDetail || '',
            merged.grossFee,
            merged.discountPercent
          ),
          auto: opt.auto === true && !moneyByHand,
          ...(opt.packageId ? { packageId: opt.packageId } : {}),
          ...(opt.autoStep !== undefined ? { autoStep: opt.autoStep } : {}),
          ...(wordsByHand ? { wordsByHand: true } : {}),
        };
      })
    );
  };

  const removePackageOption = (id: string) => {
    setQuoteOptions(prev => prev.filter(o => o.id !== id));
  };

  // Codex delta 12-17 (B2): every option priced with the quote's tax and deposit
  // as they are now. An option keeps the numbers of when it was made or last
  // edited; VAT exempt or "no deposit" switched on later would otherwise go out
  // on the client's page with the old tax and deposit.
  const pricedQuoteOptions = useMemo(
    () =>
      quoteOptions.map(opt => ({
        ...opt,
        ...computePackageOption(
          opt.id,
          opt.name || opt.label || '',
          opt.musiciansCount,
          opt.instrumentsText || opt.instrumentsDetail || '',
          Number(opt.grossFee) || 0,
          opt.discountPercent
        ),
        // Only the money follows the quote; the option's own words stay.
        name: opt.name,
        label: opt.label,
        lineupLabel: opt.lineupLabel,
        instrumentsSummary: opt.instrumentsSummary,
        instrumentsDetail: opt.instrumentsDetail,
        instrumentsText: opt.instrumentsText,
      })),
    [quoteOptions, computePackageOption]
  );

  // A save is running: the buttons show a spinner and a second tap does nothing.
  const [submitting, setSubmitting] = useState(false);
  /** The quote as Save would write it now. */
  const buildQuoteData = (): Partial<Quote> => {
    const finalEventName = getEffectiveTitle();
    const finalClientName = clientName.trim() || 'Client';

    const depositAmt = depositRequired ? calculateDepositAmount(totals.total, depositPercentage) : 0;

    const quoteData: Partial<Quote> = {
      ...(initialData?.id ? { id: initialData.id } : {}),
      // New quotes get their number from the database on insert (services/quotes.ts createQuote);
      // the caller must put the DB number on the quote before the PDF/share step.
      ...(initialData?.quoteNumber ? { quoteNumber: initialData.quoteNumber } : {}),
      // Saved as a draft; it becomes SENT only after a share channel completes (QuoteShareModal).
      status: initialData?.status || 'DRAFT',
      clientName: finalClientName,
      clientEmail: clientEmail.trim() || '',
      clientPhone: clientPhone.trim() || undefined,
      clientCompany: clientCompany.trim() || undefined,
      eventName: finalEventName,
      eventType: eventType as QuoteEventType,
      ...(initialData?.gigForBand ? { gigForBand: initialData.gigForBand } : {}),
      // 121: no day picked, none saved (no date on hold either).
      eventDate: eventDate || undefined,
      eventTimeStart: eventTimeStart || (isEditing ? '' : '20:00'),
      eventTimeEnd: eventTimeEnd || undefined,
      guestCount,
      // A venue still to be decided is saved empty (shown as the translated "TBD"), never the word.
      venueName: venueIsTbd(venueName) ? '' : venueName,
      venueAddress: venueAddress || undefined,
      venueCity: venueCity || '',
      venueCountry,
      indoorOutdoor,
      performanceType,
      setDuration,
      numberOfSets,
      breakDuration,
      musicians: allMusicians,
      musicianCount: bandSize,
      genres: selectedGenres,
      specialRequests: specialRequests || undefined,
      billingCountry,
      vatNumber: vatNumber || undefined,
      fiscalCode: fiscalCode || undefined,
      vatRate,
      vatExempt,
      reverseCharge,
      currency: quoteCurrency,
      baseFee: lineupBaseAmount,
      // Review #5: a charge left alone is saved as stored (how the client page shows it).
      travelIncluded: isEditing && travelUnchanged && asSaved?.travelIncluded !== undefined ? asSaved.travelIncluded : travelMode !== 'separate',
      travelFee: effectiveTravelFee,
      travelDistanceKm,
      // Second review LOW 4: travel left alone keeps its stored mode, none included (a quote
      // saved before the mode existed): the PDF's travel line reads it.
      travelMode: isEditing && travelUnchanged ? asSaved?.travelMode : travelMode,
      accommodationNeeded:
        isEditing && accommodationUnchanged && asSaved?.accommodationNeeded !== undefined
          ? asSaved.accommodationNeeded
          : accommodationMode === 'separate',
      accommodationFee: effectiveAccommodationFee,
      accommodationMode,
      accommodationRooms,
      accommodationNights,
      mealsIncluded,
      mealsFee: effectiveMealsFee,
      mealsMode,
      musicianFeesTyped,
      soundIncluded,
      soundFee: effectiveSoundFee,
      lightsIncluded,
      lightsFee: effectiveLightsFee,
      backlineIncluded,
      backlineFee: effectiveBacklineFee,
      productionTier,
      customItems: normalizedCustomItemsForCalc,
      selectedMoments: legacySelectedMoments.length > 0 ? legacySelectedMoments : undefined,
      discountType,
      discountValue,
      discountReason: discountReason || undefined,
      ...totals,
      depositAmount: depositAmt,
      validityDays,
      validUntil: validUntilDate,
      depositRequired,
      depositPercentage,
      depositDueDate,
      balanceDueDate,
      paymentMethods,
      cancellationPolicy,
      cancellationTerms: cancellationTerms || undefined,
      clientNotes: clientNotes || undefined,
      internalNotes: internalNotes || undefined,
      quoteDescription: quoteDescription.trim() || undefined,
      showBankDetailsOnPdf,
      includeProposalSummary,
      quoteOptions: includeProposalSummary ? pricedQuoteOptions : undefined,
      sentAt: initialData?.sentAt,
      createdAt: initialData?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      eventTitle: finalEventName,
    };
    return quoteData;
  };

  // A new quote takes its currency, tax and deposit from the band's price list: Save or
  // Send pressed before it lands waits for it, rather than going out on the app's
  // defaults (a New York band's quote saved in euro with 21% VAT). A saved quote keeps
  // its own, so editing saves at once.
  const [pendingCreate, setPendingCreate] = useState<{ share: boolean; send: boolean; bandId: string } | null>(null);
  // Why the quote couldn't be saved: offline (no list), or a list that is taking too long.
  const [pricingMissing, setPricingMissing] = useState<false | 'offline' | 'slow' | 'route' | 'option' | 'unpriced'>(false);
  // Codex audit 12-17 (02 #7): no option below the extras every option includes.
  const optionExtras = optionExtrasFloor({ subtotal: totals.subtotal, lineupBase: lineupBaseAmount });
  const optionBelowExtras = includeProposalSummary ? firstOptionBelowExtras(pricedQuoteOptions, optionExtras) : -1;
  // Codex delta 12-17 (B1): no option without a price (an emptied fee reads 0).
  const optionUnpriced = includeProposalSummary ? firstUnpricedOption(pricedQuoteOptions) : -1;
  // A new quote waits for the band's list; an edit only when a distance waits to be priced.
  const waitsForPricing = (!isEditing || travelPending !== null || venuePending !== null) && !pricingLoaded;
  const pricingUnavailable = waitsForPricing && pricingOffline;
  const busy = submitting || pendingCreate !== null;
  // The band whose list has landed and settled: the render after it landed, once the
  // effects it set off (seasonal fee, add-on quantities, travel) have applied.
  const [pricingSettledFor, setPricingSettledFor] = useState<string | null>(null);

  const travelBusy = travelPending !== null || venuePending !== null || isCalculatingDistance;
  // Review 12-20 #1: asked once per editor; Renew saves once the new date is worked out.
  const clientHasQuote = ['SENT', 'VIEWED', 'NEGOTIATING'].includes(String(initialData?.status || ''));
  const renewAnsweredRef = useRef(false);
  const [renewAsk, setRenewAsk] = useState<{ share: boolean; send: boolean } | null>(null);
  const [renewThen, setRenewThen] = useState<{ share: boolean; send: boolean } | null>(null);
  useEffect(() => {
    if (!renewThen || !validityPicked) return;
    const next = renewThen;
    setRenewThen(null);
    handleCreate(next.share, next.send);
  });
  // A custom request typed and not added is not in the price yet: never saved or sent without it unsaid.
  const lineWaits = () => {
    if (lineTyped) showAppToast(t('Add or cancel the custom request you are typing first.'), 'error');
    return lineTyped;
  };
  const handleCreate = (sendImmediately = true, sendToClient = false) => {
    if (submitting || lineWaits()) return;
    // A tap on Save can leave the keyboard, and the place field, where they were.
    const placeChanged = settleTypedPlace();
    // Review 12-20 #1: an expired quote going to the client (shared, sent, or the update
    // of one the client has) is offered a renewal first: kept on an edit, its date had passed.
    if (
      !renewAnsweredRef.current &&
      // The app's expiry rule (quoteExpiry, 099): more than a day past, whatever the status
      // (a draft being shared expires the same way once it is out).
      isValidityPast(validUntilDate) &&
      (sendImmediately || sendToClient || clientHasQuote)
    ) {
      setRenewAsk({ share: sendImmediately, send: sendToClient });
      return;
    }
    if (optionUnpriced >= 0) {
      setPricingMissing('unpriced');
      return;
    }
    if (optionBelowExtras >= 0) {
      setPricingMissing('option');
      return;
    }
    // A later press can only hold a waiting save back (Send → draft), never push it on.
    if (pendingCreate) {
      setPendingCreate(p => (p ? { ...p, share: p.share && sendImmediately, send: p.send && sendToClient } : p));
      return;
    }
    if (waitsForPricing) {
      if (pricingUnavailable) {
        // Ask again (back online?): the save waits for the answer.
        setPricingFallbackFor(null);
        setPricingReload(n => n + 1);
      }
      setPendingCreate({ share: sendImmediately, send: sendToClient, bandId: currentBandId });
      return;
    }
    // A distance still being worked out or priced: the save waits for its fee.
    if (placeChanged || travelBusy) {
      setPendingCreate({ share: sendImmediately, send: sendToClient, bandId: currentBandId });
      return;
    }
    saveQuote(sendImmediately, sendToClient);
  };

  // The leave question's Save (useLeaveGuard): the same save as the form's own
  // button, answered once it is done: true when it went through, false when it
  // stopped (a price list that can't load, an option to fix) or the parent said
  // nothing was saved. The parent closes the wizard on success.
  const leaveSaveRef = useRef<{ resolve: (ok: boolean) => void; inFlight: boolean; openSavedDraft: boolean } | null>(null);
  const settleLeaveSave = (w: { resolve: (ok: boolean) => void } | null, ok: boolean) => {
    if (!w || leaveSaveRef.current !== w) return;
    leaveSaveRef.current = null;
    w.resolve(ok);
  };
  const saveForLeave = (openSavedDraft = false) =>
    new Promise<boolean>(resolve => {
      leaveSaveRef.current = { resolve, inFlight: false, openSavedDraft };
      handleCreate(false);
    });
  // It stopped before saving: no save running, none waiting for the list, and no
  // renewal question open (review L1: the Renew sheet's answer decides the save).
  useEffect(() => {
    const w = leaveSaveRef.current;
    if (w && !w.inFlight && !pendingCreate && !submitting && !renewAsk && !renewThen) settleLeaveSave(w, false);
  });

  /**
   * The quote was changed since this editor opened (another admin, the client): the edit goes on top of it
   * as it is now. A part changed on both sides is never written over: the editor opens again on the newer
   * quote, says what changed, and shows what had been typed here.
   */
  // Accepted or declined since this editor opened: the person chooses before anything is saved.
  const [answeredSince, setAnsweredSince] = useState<{ now: Partial<Quote>; as: 'ACCEPTED' | 'DECLINED'; ask: AskClient | null; choose: (goOn: boolean) => void } | null>(null);
  const answerSince = (goOn: boolean) => {
    setAnsweredSince(null);
    answeredSince?.choose(goOn);
  };
  // Deleted, or this person can no longer change it: said, and what was typed can be copied.
  const [gone, setGone] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  const saveOnTop = async (typed: Partial<Quote>, opts: NonNullable<Parameters<typeof onCreate>[1]>): Promise<void | boolean> => {
    let triedOn: string | undefined;
    let asks = false;
    // The answer they chose to save over: remembered for the next save only once this one has held.
    let seen = keptOverRef.current;
    let overYes = false;
    let acceptedOn: string | undefined;
    for (let tries = 0; savedQuote?.id && editCopyRef.current && tries < 3; tries++) {
      const now = await quoteSavedNow(String(savedQuote.id));
      if (!now) break;
      // Refused again on the very version just read: nobody moved it, it isn't this person's to change any more.
      if (now === 'gone' || (triedOn && now.updatedAt === triedOn)) {
        deviceDraftRef.current?.store(true);
        setGone(true);
        return false;
      }
      // Over the client's yes, only what was typed: never what the form shows where the quote had nothing.
      const overAccepted = String(now.status || '').toUpperCase() === 'ACCEPTED';
      const { quote, parts, answered } = editOnTop(now, overAccepted ? onlyTyped(typed, savedQuote, typedFieldsRef.current) : typed, savedQuote, editCopyRef.current, seen);
      if (overAccepted && !parts && !writesOver(quote, now)) return closeUnsaved();
      if (answered) {
        // Offered only when there is something to ask and a page to ask it on.
        const ask = answered === 'ACCEPTED' ? await canAskClient(quote, now).catch(() => undefined) : null;
        if (ask === undefined) break;
        // Only what the client never sees changed: there is nothing to choose, it is saved as it would have been.
        acceptedOn = ask === 'same' ? now.respondedAt : undefined;
        if (ask !== 'same' && !(await new Promise<boolean>((choose) => setAnsweredSince({ now, as: answered, ask, choose })))) return false;
        asks = ask === 'ask';
        overYes = !!ask;
        seen = now;
        // Declined: they go on editing, and the next save is theirs to make.
        if (!parts && !ask) {
          keptOverRef.current = now;
          setKeptOverAnswer('declined');
          clientWatch.dismiss();
          return false;
        }
      }
      if (parts) {
        deviceDraftRef.current?.store(true);
        showAppToast(t('This quote was changed meanwhile, so nothing was saved. What you typed is kept: check it, then save again.'), 'error');
        if (draftKey) setTimeout(() => onChangedSince(now, draftKey), 0);
        return false;
      }
      triedOn = now.updatedAt;
      const saveIt = () => onCreate(quote, { ...opts, base: now, ...(asks ? { ask: true } : {}), ...(overYes ? { share: false, send: false } : {}), ...(acceptedOn ? { acceptedOn } : {}) });
      // Accepted when it was opened, or meanwhile and they chose to ask: the client's yes first (352).
      const r = await (overAccepted && onChangeAsked && (!answered || asks) ? askFirst(quote, now, saveIt) : saveIt());
      if (r === 'moved') continue;
      if (r !== false) keptOverRef.current = seen;
      if (asks && r !== false && !onChangeAsked) askWhenOpen(String(savedQuote.id));
      return r;
    }
    showAppToast(t('This quote was changed meanwhile, and it couldn’t be read again. Nothing was saved: try again in a moment.'), 'error');
    return false;
  };
  /** The fields of the form the person changed, read as it is saved. */
  const typedFieldsRef = useRef<ReadonlySet<string>>(new Set());
  const typedFieldsNowRef = useRef<(form: Partial<Quote>) => Set<string>>((form) => new Set(Object.keys(form)));
  const writesOver = (quote: Partial<Quote>, now: Partial<Quote>) =>
    Object.keys(quoteUpdateRecord(quote, '', now)).some((k) => k !== 'edit_base_at') || !!changedQuoteLineup(quote.musicians, now.musicians ?? []);
  /** Nothing typed: nothing to save, nothing to ask. The question "Save your changes?" closes by itself. */
  const closeUnsaved = (): true => {
    if (!leaveSaveRef.current) setTimeout(onClose, 0);
    return true;
  };
  // 352: over the client's yes nothing is saved by itself: they are asked first, and see what changes.
  const [change, setChange] = useState<{ of: PreparedChange; choose: (outcome: ChangeOutcome) => void } | null>(null);
  const askFirst = async (quote: Partial<Quote>, base: Partial<Quote>, saveIt: () => ReturnType<typeof onCreate>): Promise<void | boolean | 'moved'> => {
    let of: PreparedChange | null;
    try {
      of = await prepareQuoteChange(base, quote, currentBandId, selectedBand?.name || '');
    } catch {
      showAppToast(t('What the client accepted couldn’t be read, so nothing was saved. Try again in a moment.'), 'error');
      return false;
    }
    if (!of) return saveIt();
    const prepared = of;
    const outcome = await new Promise<ChangeOutcome>((choose) => setChange({ of: prepared, choose }));
    setChange(null);
    if (!outcome) return false;
    if (outcome.how === 'moved') return 'moved';
    showAppToast(
      outcome.how === 'said'
        ? t('The quote and the gig say the change now.')
        : outcome.emailed
          ? t('Asked by email. You get a notification when they answer.')
          : outcome.emailed === false
            ? t('It’s on their page, but the email didn’t go out. Send it from the quote.')
            : t('It’s on their page. Send them the link from the quote.'),
      outcome.how === 'asked' && outcome.emailed === false ? 'error' : 'success',
    );
    onChangeAsked!(String(base.id), outcome.how === 'said');
    return true;
  };
  const saveQuote = (sendImmediately: boolean, sendToClient: boolean) => {
    setPricingMissing(false);
    const formData = buildQuoteData();
    typedFieldsRef.current = typedFieldsNowRef.current(formData);
    // Over the client's yes, only what was typed is saved.
    const accepted = String(savedQuote?.status || '').toUpperCase() === 'ACCEPTED';
    const quoteData = accepted ? onlyTyped(formData, savedQuote!, typedFieldsRef.current) : formData;
    if (accepted && savedQuote!.updatedAt && !sendImmediately && !sendToClient && !writesOver(quoteData, savedQuote!)) {
      const w = leaveSaveRef.current;
      closeUnsaved();
      deviceDraftRef.current?.clear();
      settleLeaveSave(w, true);
      return;
    }
    const saveAs = saveAsRef.current!;
    if (!quoteData.id) {
      const sent = saveAs.sent ?? [];
      saveAs.sent = withThisTry(sent, quoteData);
      quoteData.sentBefore = sent;
      quoteData.saveId = saveAs.id;
      // A draft brought back may have been sent just before the app was closed.
      quoteData.saveAgain = !!saveAs.tried || !!restored?.saveAs;
      saveAs.tried = true;
      quoteData.notKept = deviceDraftRef.current?.store(true) === false;
    }
    const w = leaveSaveRef.current;
    if (w) w.inFlight = true;
    const opts = {
      share: sendImmediately,
      ...(sendToClient ? { send: true } : {}),
      ...(w?.openSavedDraft ? { openSavedDraft: true } : {}),
    };
    const saveIt = () => onCreate(quoteData, opts);
    const first = accepted && onChangeAsked && savedQuote!.updatedAt ? askFirst(quoteData, savedQuote!, saveIt) : saveIt();
    const pending = first && typeof first.then === 'function' ? first.then((r) => (r === 'moved' ? saveOnTop(quoteData, opts) : r)) : first;
    // Saved: the draft kept on the device goes (124). The parent answers false
    // when nothing was saved (the wizard stays open with everything typed).
    const done = (ok: boolean) => {
      if (ok) deviceDraftRef.current?.clear();
      if (ok) setTravelCheck(quoteData.id ?? quoteData.saveId, travelNote === 'check');
      settleLeaveSave(w, ok);
    };
    if (pending && typeof (pending as Promise<unknown>).then === 'function') {
      setSubmitting(true);
      (pending as Promise<unknown>)
        .then(r => done(r !== false), () => done(false))
        .finally(() => setSubmitting(false));
    } else {
      done(true);
    }
  };

  useEffect(() => {
    setPricingSettledFor(pricingLoaded ? currentBandId : null);
  }, [pricingLoaded, currentBandId]);

  // The list landed and settled: the waiting Save or Send goes out with it. Offline with
  // nothing cached it won't come: say so instead of saving on the defaults. A save
  // pressed for another band is dropped.
  useEffect(() => {
    if (pricingLoaded && (pricingMissing === 'offline' || pricingMissing === 'slow')) setPricingMissing(false);
    if (!pendingCreate) return;
    if (pendingCreate.bandId !== currentBandId) {
      setPendingCreate(null);
    } else if (
      (pricingLoaded || (isEditing && !waitsForPricing)) &&
      (pricingSettledFor === currentBandId || (isEditing && !waitsForPricing)) &&
      !travelBusy
    ) {
      const p = pendingCreate;
      setPendingCreate(null);
      if (!submitting) saveQuote(p.share, p.send);
    } else if (pricingUnavailable) {
      setPendingCreate(null);
      setPricingMissing('offline');
    }
  });

  // No answer in time (a request that hangs): the buttons don't spin for ever.
  useEffect(() => {
    if (!pendingCreate) return;
    const id = window.setTimeout(() => {
      setPendingCreate(null);
      if (pricingLoadedRef.current) {
        // The list is here, the venue's route isn't: give that up (the distance can be
        // typed, or the venue picked again), so the next Save isn't held by it.
        routeSeqRef.current += 1;
        setIsCalculatingDistance(false);
        setVenuePending(null);
        if (placeChangedRef.current) setTravelNote('check');
        placeChangedRef.current = null;
        // The distance on the quote was the venue before's: cleared (fee 0) unless typed.
        if (!travelFeeTypedRef.current) {
          setTravelDistanceKm(undefined);
          setTravelPending('manual');
        }
        setPricingMissing('route');
        return;
      }
      setPricingFallbackFor(currentBandId);
      setPricingMissing('slow');
    }, 15000);
    return () => window.clearTimeout(id);
  }, [pendingCreate, currentBandId]);

  // Back online: ask for the band's list again.
  useEffect(() => {
    const retry = () => {
      if (!pricingLoadedRef.current) setPricingReload(n => n + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  // It sits over the wizard's header: it goes by itself (or on a tap), never hiding ✕ for good.
  useEffect(() => {
    if (!pricingMissing) return;
    const id = window.setTimeout(() => setPricingMissing(false), 6000);
    return () => window.clearTimeout(id);
  }, [pricingMissing]);
  // Block 7 low (b): the Deck's scroll room follows the pinned bar, notice included.
  const deckActionsRef = useDeckActionsHeight();
  const pricingMissingText =
    pricingMissing === 'unpriced'
      ? t('Option {letter} has no price. Enter its fee to save.', { letter: optionLetter(Math.max(0, optionUnpriced)) })
      : pricingMissing === 'option'
      ? t('Option {letter} is below the extras on this quote ({amount}). Raise its fee to save.', {
          letter: optionLetter(Math.max(0, optionBelowExtras)),
          amount: formatQuoteMoney(optionExtras, currencySymbol, intlLocale()),
        })
      : pricingMissing === 'route'
      ? t("The venue's distance is taking a while, so travel isn't priced yet. Enter the distance or try again.")
      : pricingMissing === 'slow'
      ? t("Your band's price list is taking a while, so this quote can't be saved yet. Try again in a moment.")
      : t("Your band's price list hasn't loaded, so this quote can't be saved yet. Connect to the internet and try again.");
  const pricingMissingNotice = <FormError>{pricingMissingText}</FormError>;
  // While a save waits for the list, the quote can't change under it (a recipient
  // edited after Send, Codex 12-15): the pane is held, the list says it's loading.
  // 'pane': inside the wizard's own pane (phone, Duo closed / open). 'screen': over the
  // whole screen, above the composer or the laptop pose's Deck (z 105) and under the Duo
  // rail (z 190); in the laptop pose the words sit on the lower screen, off the fold.
  const pendingOverlay = (where: 'pane' | 'screen', lowerScreen = false) => {
    if (!pendingCreate) return null;
    const layer = (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          where === 'screen' ? 'fixed inset-0 z-[184]' : 'absolute inset-0 z-[6]',
          'flex justify-center bg-background/70 backdrop-blur-[2px]',
          lowerScreen ? 'items-end pb-[22vh]' : 'items-center'
        )}
      >
        <p className="px-5 py-3 rounded-full bg-card border border-border bw-body-md text-foreground">{t('Loading your price list…')}</p>
      </div>
    );
    return where === 'screen' && typeof document !== 'undefined' ? createPortal(layer, document.body) : layer;
  };
  // The tablet composer: on <body>, above it and its sheets, under the Duo rail (z-190).
  const pricingMissingBanner =
    pricingMissing && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-x-4 top-[calc(env(safe-area-inset-top,0px)+12px)] z-[185] mx-auto max-w-md bg-background rounded-[20px] border border-border"
            onClick={() => setPricingMissing(false)}
          >
            {pricingMissingNotice}
          </div>,
          document.body,
        )
      : null;

  // Only the band's own list, once it has landed (the defaults' add-ons, at the
  // defaults' prices, could be picked and saved while it loaded).
  const activeCatalogServices = useMemo(
    () => (pricingLoaded ? (pricingSettings.custom_services || []).filter(s => s.is_active) : []),
    [pricingLoaded, pricingSettings.custom_services]
  );

  const activePackages = useMemo(
    () => (pricingSettings.lineup_packages || []).filter(p => p.is_active),
    [pricingSettings.lineup_packages]
  );

  // Shared Lineup + Extra Sets UI block (used in Step 1 and Edit Accordion 03)
  const lineupCount = selectedMusicians.length;
  // Review #8: someone in the saved quote who is no longer in the band is still a row
  // (ticked; a tap takes them out), so "N of M" counts what the list shows.
  const rosterRows = [
    ...availableMusicians,
    ...selectedMusicians.filter(m => !m.isExternal && !availableMusicians.some(a => sameQuoteMusician(a, m))),
  ];
  // Lines on this quote that are not from the band's catalog (typed here or in the drawer).
  const quoteOnlyItems = customItems.filter(
    it => !activeCatalogServices.some(srv => it.id === srv.id || it.name === srv.name),
  );
  const openCustomRequest = (item?: QuoteCustomItem) =>
    setCustomDraft(customLineOf(item));
  const draftPrice = customDraft ? Math.max(0, parseFloat(customDraft.price.replace(',', '.')) || 0) : 0;
  const draftQty = customDraft ? Math.max(1, parseInt(customDraft.quantity) || 1) : 1;
  const draftReady = !!customDraft && customDraft.name.trim().length > 0;
  /** Something typed in the custom request that is not in the quote yet. */
  const lineTyped = (() => {
    if (!customDraft) return false;
    const item = customDraft.id ? customItems.find(it => it.id === customDraft.id) : undefined;
    const from = item ? customLineOf(item) : customLineOf();
    return customDraft.name !== from.name || customDraft.price !== from.price || customDraft.quantity !== from.quantity;
  })();
  const saveCustomRequest = () => {
    if (!customDraft || !draftReady) return;
    const line: QuoteCustomItem = {
      id: customDraft.id || `custom-${Date.now()}`,
      name: customDraft.name.trim(),
      price: draftPrice,
      amount: draftPrice,
      quantity: draftQty,
      taxable: true,
    };
    setCustomItems(prev =>
      customDraft.id ? prev.map(it => (it.id === customDraft.id ? { ...it, ...line } : it)) : [...prev, line],
    );
    setCustomDraft(null);
  };
  const removeCustomRequest = () => {
    if (customDraft?.id) setCustomItems(prev => prev.filter(it => it.id !== customDraft.id));
    setCustomDraft(null);
  };

  const renderCustomRequestForm = () =>
    customDraft && (
      <div
        role="group"
        aria-label={customDraft.id ? t('Edit custom request') : t('New custom request')}
        className="flex flex-col gap-3 p-4 rounded-[24px] bg-card"
      >
        <span className="bw-label-sm text-muted-foreground">
          {customDraft.id ? t('Edit custom request') : t('New custom request')}
        </span>
        <input
          type="text"
          aria-label={t('Request name')}
          value={customDraft.name}
          autoFocus={!restored?.line}
          onChange={e => setCustomDraft(d => (d ? { ...d, name: e.target.value } : d))}
          onKeyDown={e => {
            if (e.key === 'Enter') saveCustomRequest();
          }}
          placeholder={t('e.g. Ceremony string duo, extra hour')}
          className="w-full h-11 px-4 rounded-full bg-field border border-border bw-body-md text-foreground outline-none focus:border-foreground placeholder:text-muted-foreground/60"
        />
        <div className="grid grid-cols-2 gap-3">
          <MiniNumber
            label={t('Price')}
            aria-label={t('Price')}
            prefix={currencySymbol}
            min="0"
            inputMode="decimal"
            placeholder="0"
            value={customDraft.price}
            onChange={e => setCustomDraft(d => (d ? { ...d, price: e.target.value } : d))}
          />
          <MiniNumber
            label={t('Quantity')}
            aria-label={t('Quantity')}
            prefix="×"
            min="1"
            inputMode="numeric"
            value={customDraft.quantity}
            onChange={e => setCustomDraft(d => (d ? { ...d, quantity: e.target.value } : d))}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="bw-label-sm text-foreground tabular-nums">
            {draftQty > 1 ? `${draftQty} × ${currencySymbol}${draftPrice.toLocaleString(intlLocale())} = ` : ''}
            {currencySymbol}
            {(draftPrice * draftQty).toLocaleString(intlLocale())}
          </span>
          <div className="flex items-center gap-2">
            <PillButton variant="outline" size="sm" fullWidth={false} onClick={customDraft.id ? removeCustomRequest : () => setCustomDraft(null)}>
              {customDraft.id ? t('Remove') : t('Cancel')}
            </PillButton>
            <PillButton size="sm" fullWidth={false} icon={<Check className="w-4 h-4" />} disabled={!draftReady} onClick={saveCustomRequest}>
              {customDraft.id ? t('Save') : t('Add')}
            </PillButton>
          </div>
        </div>
      </div>
    );

  const renderLineupAndExtraSetsSection = () => (
    <div className="flex flex-col gap-4">
      {/* Lineup: adapts to pricingSettings.pricing_mode */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <FieldLabel>{t('Who’s playing')}</FieldLabel>
          {pricingSettings.pricing_mode === 'per_musician' && (
            <span className="bw-label-xs text-muted-foreground">
              {t('{count} of {total} selected', { count: lineupCount, total: rosterRows.length })}
            </span>
          )}
        </div>
        {/* The band's packages and rates, once its list has landed: before, these were
            the app's defaults (their prices), and a tap priced the lineup from them. */}
        {!pricingLoaded ? (
          <p className="bw-body-sm text-muted-foreground">
            {pricingOffline ? t("Your price list isn't available offline.") : t('Loading your price list…')}
          </p>
        ) : (
        <div className="flex flex-wrap gap-2">
          {pricingSettings.pricing_mode === 'flat_packages'
            ? activePackages.map(pkg => {
                const isSelected =
                  selectedPackageId === pkg.id || (!selectedPackageId && performanceType === pkg.performanceType);
                return (
                  <Chip key={pkg.id} selected={isSelected} onClick={() => selectFlatPackage(pkg)} title={pkg.musiciansCount === 1 ? t('{count} musician', { count: 1 }) : t('{count} musicians', { count: pkg.musiciansCount })}>
                    {builtinText(pkg.name)}
                    <span className="opacity-60">
                      {currencySymbol}
                      {pkg.flatPrice.toLocaleString(intlLocale())}
                    </span>
                  </Chip>
                );
              })
            : [
                { label: t('Solo'), type: 'solo' as PerformanceType },
                { label: t('Duo'), type: 'duo' as PerformanceType },
                { label: t('Trio'), type: 'trio' as PerformanceType },
                { label: t('Full band'), type: 'full_band' as PerformanceType },
              ].map(preset => (
                <Chip key={preset.label} // Somebody left out by hand: it is no longer that one, as in the gig's form.
                  selected={performanceType === preset.type && (lineupCount === presetSize(preset.type) || (preset.type === 'full_band' && lineupCount === availableMusicians.length))}
                  onClick={() => selectPresetLineup(preset.type)}>
                  {preset.label}
                </Chip>
              ))}
        </div>
        )}
      </div>

      {/* Lineup card: count + customise, avatars, fee */}
      <div className="flex flex-col gap-4 p-4 rounded-[24px] bg-card">
        <div className="flex items-center justify-between gap-3">
          <span className="bw-label-sm text-foreground">
            {lineupCount === 1 ? t('{count} musician', { count: lineupCount }) : t('{count} musicians', { count: lineupCount })}
          </span>
          {rosterRows.length > 0 && (
            <PillButton
              variant="outline"
              size="sm"
              fullWidth={false}
              onClick={() => setIsRosterExpanded(!isRosterExpanded)}
              // The roster's fees come from the band's list.
              disabled={!pricingLoaded}
              aria-expanded={isRosterExpanded}
              icon={isRosterExpanded ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
            >
              {isRosterExpanded ? t('Done') : t('Customize')}
            </PillButton>
          )}
        </div>

        {lineupCount > 0 && (
          <div data-faces className="flex items-center -space-x-1.5">
            {selectedMusicians.slice(0, 6).map(m => (
              <span
                key={m.id}
                title={m.name}
                className="w-11 h-11 rounded-full border-[1.5px] border-foreground bg-field text-foreground bw-label-md flex items-center justify-center shrink-0"
              >
                {personInitials({ full_name: m.name })}
              </span>
            ))}
            {lineupCount > 6 && (
              <span className="w-11 h-11 rounded-full border-[1.5px] border-foreground bg-surface-inverse text-surface-inverse-foreground bw-label-md flex items-center justify-center shrink-0">
                +{lineupCount - 6}
              </span>
            )}
          </div>
        )}

        {/* Collapsible member fee checklist */}
        <AnimatePresence>
          {isRosterExpanded && (
            <motion.ul
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden flex flex-col divide-y divide-border border-y border-border"
            >
              {rosterRows.map(musician => {
                // 12-20 #294: matched by profile (a saved quote's entry has the profile id).
                const isSelected = selectedMusicians.some(m => sameQuoteMusician(m, musician));
                const currentMusician = selectedMusicians.find(m => sameQuoteMusician(m, musician));
                return (
                  <li key={musician.id} className="flex items-center justify-between gap-3 py-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={() => toggleMusician(musician)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <DotCheckbox checked={isSelected} activeColor="var(--surface-inverse)" inactiveColor="var(--border)" />
                      <span className={cn('min-w-0 flex flex-col', tickWords(isSelected))}>
                        <span className="bw-body-md font-medium truncate">{musician.name}</span>
                        <span className="bw-label-xs text-muted-foreground truncate">{instrumentText(musician.instrument) || t('Musician')}</span>
                      </span>
                    </button>
                    {isSelected && pricingSettings.pricing_mode === 'per_musician' && (
                      <MiniNumber
                        size="sm"
                        label={t('Fee for {name}', { name: musician.name })}
                        prefix={currencySymbol}
                        className="w-28 shrink-0"
                        value={currentMusician?.fee || ''}
                        onChange={e => updateMusicianFee(musician, parseFloat(e.target.value) || 0)}
                        placeholder="0"
                      />
                    )}
                  </li>
                );
              })}
            </motion.ul>
          )}
        </AnimatePresence>

        <div className="flex items-baseline justify-between gap-3">
          <span className="bw-body-md text-muted-foreground min-w-0">
            {pricingSettings.pricing_mode === 'flat_packages' ? t('Package fee') : t('Musician fees')}
            {pricingSettings.band_markup_type !== 'none' && pricingSettings.band_markup_value > 0
              ? pricingSettings.band_markup_type === 'percent'
                ? ` · ${t('incl. +{value}% fund', { value: pricingSettings.band_markup_value })}`
                : ` · ${t('incl. +{amount} fund', { amount: `${currencySymbol}${pricingSettings.band_markup_value}` })}`
              : ''}
          </span>
          <span className="bw-label-md text-foreground shrink-0">
            {currencySymbol}
            {lineupBaseAmount.toLocaleString(intlLocale())}
          </span>
        </div>
        {renderRecalculate()}
      </div>

      {/* Extra sets & add-ons: 1-tap chips from the band's catalog, plus requests
          typed for this quote only ("+ Custom request", owner Dec 15). */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <FieldLabel>{t('Extra sets & add-ons (optional)')}</FieldLabel>
          {customItemsTotal > 0 && (
            <span className="bw-label-sm text-foreground">
              +{currencySymbol}
              {customItemsTotal.toLocaleString(intlLocale())}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {activeCatalogServices.map(srv => {
            const isAdded = customItems.some(it => it.id === srv.id || it.name === srv.name);
            const qty = getServiceAutoQty(srv);
            const lineTotal = servicePrice(srv) * qty;
            return (
              <Chip key={srv.id} selected={isAdded} onClick={() => toggleBandCustomService(srv)}>
                {/* The chip draws its own check once added. */}
                {!isAdded && <Plus className="w-3 h-3 shrink-0" />}
                <span className="truncate max-w-[180px]">{builtinText(srv.name)}</span>
                <span className={cn(!isAdded && 'opacity-85')}>
                  · {currencySymbol}
                  {lineTotal.toLocaleString(intlLocale())}
                </span>
              </Chip>
            );
          })}
          {quoteOnlyItems.map(it => {
            const qty = it.quantity || 1;
            const lineTotal = (it.price ?? it.amount ?? 0) * qty;
            return (
              <Chip
                key={it.id}
                selected
                title={t('Edit {name}', { name: it.name || t('custom request') })}
                onClick={() => openCustomRequest(it)}
              >
                <span className="truncate max-w-[180px]">{it.name || t('Custom request')}</span>
                <span>
                  {qty > 1 ? ` ×${qty}` : ''} · {currencySymbol}
                  {lineTotal.toLocaleString(intlLocale())}
                </span>
              </Chip>
            );
          })}
          {!customDraft && (
            <Chip selected={false} onClick={() => openCustomRequest()}>
              <Plus className="w-3 h-3 shrink-0" />
              {t('Custom request')}
            </Chip>
          )}
        </div>
        {customDraft && renderCustomRequestForm()}
      </div>
    </div>
  );

  // Travel, the row under Place: once there is a place or a distance.
  const showInlineTravelPill =
    (Boolean(venueName.trim()) && venueName.trim().toUpperCase() !== 'TBD' && venueName.trim() !== builtinText('TBD')) ||
    (travelDistanceKm != null && travelDistanceKm > 0);

  /** How much of the distance the band's price list charges for. */
  const travelAllowance = () => {
    const freeRadius = pricingSettings.free_travel_radius_km || 0;
    const billableKm = travelDistanceKm != null ? Math.max(0, travelDistanceKm - freeRadius) : 0;
    return billableKm === 0
      ? t('≤{distance} free', { distance: formatDistance(freeRadius, distanceUnit) })
      : t('{distance} billable', { distance: formatDistance(billableKm, distanceUnit) });
  };

  // Where the distance is measured from, and a way to change it. `distance`: said here too.
  const renderTravelOrigin = () => {
    if (!showInlineTravelPill) return null;
    const hqPlace = hqPlaceLabel(pricingSettings.band_origin_address || (selectedBand as { location?: string } | null)?.location);
    return (
      <p data-testid="quote-travel-line" className="flex flex-wrap items-center gap-x-1 min-w-0 px-1 bw-body-sm text-muted-foreground">
        {travelDistanceKm != null && travelDistanceKm > 0 && (
          <span className="w-full">
            {[t('{distance} one way', { distance: formatDistance(travelDistanceKm, distanceUnit) }), travelAllowance()].join(' · ')}
          </span>
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {hqPlace ? t('From band HQ: {place}', { place: hqPlace }) : t('No band HQ set yet')}
        </span>
        <PillButton size="sm" variant="outline" fullWidth={false} className="shrink-0" onClick={() => setHqSettingsOpen(true)} aria-label={hqPlace ? t('Change band HQ') : t('Set band HQ')}>
          {hqPlace ? t('Change') : t('Set it')}
        </PillButton>
      </p>
    );
  };

  /** The distance; how travel is charged and the band HQ are in Travel, sound and hotel. */
  const renderTravelRow = () => {
    if (!showInlineTravelPill && !travelChangedLine) return null;
    const modeLabel =
      travelMode === 'separate' && travelFee > 0
        ? `+${currencySymbol}${travelFee}`
        : travelMode === 'client_provided'
          ? t('Client')
          : t('Included').toLocaleLowerCase(intlLocale());
    const known = travelDistanceKm != null && travelDistanceKm > 0 && distanceTyped?.box !== 'pill';
    const asked = distanceUnit === 'mi' ? t('One-way travel distance in miles') : t('One-way travel distance in km');

    return (
      <FormRow label={t('Travel')} htmlFor={isCalculatingDistance || known ? undefined : 'quote-travel-distance'} testId="quote-row-travel">
        {showInlineTravelPill && (
          <div data-testid="quote-travel-pill" className="min-h-11 flex items-center gap-2 min-w-0">
            {isCalculatingDistance ? (
              <span className="bw-body-md text-muted-foreground">{t('Calculating travel distance…')}</span>
            ) : known ? (
              // Measured from the band HQ (renderTravelOrigin).
              <span className={ROW_TITLE}>
                {t('{distance} one way', { distance: formatDistance(travelDistanceKm, distanceUnit) })}
                {' · '}
                {modeLabel}
              </span>
            ) : (
              <>
                {/* No arrows of the browser: a tap in the middle of the box hit one, and 45 became 145. */}
                <RowInput
                  id="quote-travel-distance"
                  type="number"
                  min="0"
                  {...distanceInput('pill')}
                  placeholder={distanceUnit === 'mi' ? t('Miles one way') : t('Km one way')}
                  aria-label={asked}
                  className="flex-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <NumberPickButton
                  label={asked}
                  value={travelDistanceKm != null ? toUnit(travelDistanceKm, distanceUnit) : null}
                  options={QUOTE_PICK.distance}
                  format={d => `${d} ${distanceUnit}`}
                  onPick={d => handleManualDistanceChange(fromUnit(d, distanceUnit))}
                />
              </>
            )}
          </div>
        )}
        {travelChangedLine}
      </FormRow>
    );
  };

  /** Never silently: the miles are the new place's, or the fee is to be checked. */
  const travelChangedLine = travelNote && !isCalculatingDistance && (
    <div className="flex items-center gap-3">
      <p role="status" data-testid="quote-travel-changed" className={cn('flex-1 min-w-0 py-1 bw-body-sm text-foreground', travelNote === 'check' && 'font-bold')}>
        {travelNote === 'check' ? t('Travel fee: check it, the place changed') : t('The place changed: travel is worked out again')}
      </p>
      {travelNote === 'check' && travelFeeTypedRef.current && (
        <PillButton size="sm" variant="outline" fullWidth={false} className="shrink-0" onClick={travelChecked}>
          {t('Keep {amount}', { amount: formatQuoteMoney(travelFee, currencySymbol, intlLocale()) })}
        </PillButton>
      )}
    </div>
  );

  // 149: the quote's other details (company, indoor or outdoor, special requests, meals, internal notes), under Kind of event and details.
  const TEXTAREA = 'w-full rounded-[24px] bg-field border border-border p-4 bw-body-md text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-foreground resize-none';
  const moreDetailsFields = () => (
        <div className="flex flex-col gap-4">
          <PillField
            label={t('Company')}
            icon={<Briefcase className="w-5 h-5" />}
            value={clientCompany}
            onChange={e => setClientCompany(e.target.value)}
            placeholder={t('Company name (optional)')}
            autoComplete="off"
          />
          <div className="flex flex-col gap-2">
            <FieldLabel>{t('Indoor or outdoor')}</FieldLabel>
            <Segmented
              label={t('Indoor or outdoor')}
              track="field"
              value={indoorOutdoor}
              onSelect={setIndoorOutdoor}
              options={[
                { id: 'indoor', label: t('Indoor') },
                { id: 'outdoor', label: t('Outdoor') },
                { id: 'hybrid', label: t('Both') },
              ]}
            />
          </div>
          <div className="flex flex-col gap-2">
            <FieldLabel htmlFor="quote-special-requests">{t('Special requests')}</FieldLabel>
            <textarea
              id="quote-special-requests"
              value={specialRequests}
              onChange={e => setSpecialRequests(e.target.value)}
              placeholder={t('First dance song, a surprise, the dress code…')}
              rows={2}
              className={TEXTAREA}
            />
          </div>
          <div className="flex flex-col gap-2">
            <FieldLabel>{t('Meals for the band')}</FieldLabel>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Meals for the band')}>
              {(
                [
                  { id: 'included', label: t('Included') },
                  { id: 'separate', label: t('Separate fee') },
                  { id: 'client_provided', label: t('Client provides') },
                ] as const
              ).map(opt => (
                <Chip
                  key={opt.id}
                  selected={mealsMode === opt.id}
                  onClick={() => {
                    setMealsMode(opt.id);
                    setMealsIncluded(opt.id !== 'separate');
                  }}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
            {mealsMode === 'separate' && (
              <MiniNumber
                label={t('Meals fee')}
                prefix={currencySymbol}
                value={mealsFee || ''}
                onChange={e => setMealsFee(Math.max(0, parseFloat(e.target.value) || 0))}
                placeholder="0"
              />
            )}
          </div>
          <div className="flex flex-col gap-2">
            <FieldLabel htmlFor="quote-internal-notes">{t('Internal notes')}</FieldLabel>
            <textarea
              id="quote-internal-notes"
              value={internalNotes}
              onChange={e => setInternalNotes(e.target.value)}
              placeholder={t('Only admins see this')}
              rows={2}
              className={TEXTAREA}
            />
            <span className="bw-body-sm text-muted-foreground">{t('Only admins see this. Never on the quote or the client page.')}</span>
          </div>
        </div>
  );

  // ── STEP 02: DATE, VENUE & AUTO-TRAVEL ──────────────────────
  const seasonLabel =
    pricingSettings.seasonal_pricing_enabled && eventDate
      ? pricingSettings.peak_months?.includes(getEventMonthFromDate(eventDate) || 0)
        ? t('Peak season rate')
        : pricingSettings.off_peak_months?.includes(getEventMonthFromDate(eventDate) || 0)
          ? t('Off-peak rate')
          : t('Standard season')
      : null;

  const isTbdVenue = !venueName.trim() || venueName.trim() === builtinText('TBD') || venueName.trim().toUpperCase() === 'TBD';
  const pickTbdVenue = () => {
    setVenueName(builtinText('TBD'));
    setVenueAddress('');
    setVenueCity('');
    clearVenueTravel();
  };
  const pickRecentVenue = (v: RecentVenue) => {
    setVenueName(v.name);
    setVenueAddress(v.address || '');
    setVenueCity(v.city || '');
    if (v.country) setVenueCountry(v.country);
    pickVenueForTravel(venueRouteQuery(v), v.name);
  };

  const selectPlace: React.ComponentProps<typeof VenueAutocomplete>['onSelect'] = place => {
    const { location, isNamedPlace } = venueFields(place);
    setVenueName(location);
    // The street is the venue itself when the pick is just an address.
    setVenueAddress(isNamedPlace ? place.address || '' : '');
    // Walk 7, F2: no other place's city stays.
    setVenueCity(place.city || '');
    if (place.country) setVenueCountry(place.country);
    pickVenueForTravel(place.fullAddress || place.address || place.name || place.city || '', location);
  };
  // 121: said under the date. A day gone by can be saved (a record), never sent as an offer.
  const datePassed = !isEditing && !!eventDate && eventDate < todayLocal();
  const alsoThatDay = useAlsoThatDay(selectedBand?.id ? String(selectedBand.id) : null, eventDate, initialData?.convertedToEventId);
  const dateNotes = (
    <>
      <AlsoThatDay what={alsoThatDay} testId="quote-also-that-day" />
      {!isEditing && holdsDate && !eventDate && (
        <span className="bw-body-sm text-muted-foreground" data-testid="quote-date-hint">
          {t('The band is told only when you pick a date.')}
        </span>
      )}
      {datePassed && (
        <span className="bw-body-sm text-muted-foreground" role="note" data-testid="quote-date-past">
          {t('This date has already passed.')}
        </span>
      )}
    </>
  );
  // 153: the country the quote is saved with, shown and changeable.
  const countryField = (
      <div className="flex flex-col gap-2">
        <FieldLabel htmlFor="quote-venue-country">{t('Country')}</FieldLabel>
        <SelectPill
          size="md"
          id="quote-venue-country"
          value={venueCountry}
          onChange={e => setVenueCountry(e.target.value)}
        >
          {!venueCountry && <option value="">{t('Pick a country')}</option>}
          {[
            ...COUNTRY_TAX_PRESETS,
            ...(venueCountry && !findCountryPreset(venueCountry) ? [{ code: venueCountry, name: venueCountry }] : []),
          ].map(c => (
            <option key={c.code} value={c.code}>
              {countryName(c)}
            </option>
          ))}
        </SelectPill>
      </div>
  );
  const hqSettings = hqSettingsOpen && (
          <BandPricingModal
            isOpen
            initialTab="production"
            bandId={currentBandId}
            onClose={() => setHqSettingsOpen(false)}
            onSaved={settings => {
              // The list just saved is the band's list: the quote follows it, and the
              // venue's distance is worked out again from the (new) HQ.
              loadedPricingRef.current = { bandId: currentBandId, settings };
              setPricingSettings(settings);
              setPricingSettingsFor(currentBandId);
              const venueLoc = [venueAddress || venueName, venueCity].filter(Boolean).join(', ');
              if (!isTbdVenue && venueLoc) {
                travelFeeTypedRef.current = false;
                setTravelDistanceKm(undefined);
                setTravelPending('auto');
                void handleCalculateDistance(venueLoc, settings.band_origin_address || undefined);
              }
            }}
          />
      );
  const setsFields = (
      // One under the other in the narrow columns of a tablet on its side: side by side, "120 +" ran out of the card.
      <div className="grid grid-cols-2 lg:max-xl:grid-cols-1 gap-3">
        <StepperCard
          label={t('Number of sets')}
          value={numberOfSets}
          onDec={() => setNumberOfSets(Math.max(1, numberOfSets - 1))}
          onInc={() => setNumberOfSets(Math.min(8, numberOfSets + 1))}
          decDisabled={numberOfSets <= 1}
          incDisabled={numberOfSets >= 8}
          pick={{ options: QUOTE_PICK.sets, onPick: setNumberOfSets }}
        />
        <StepperCard
          label={t('Mins per set')}
          value={setDuration}
          onDec={() => {
            const prev = [...MOMENT_DURATION_OPTIONS].reverse().find(m => m < setDuration);
            if (prev != null) setSetDuration(prev);
          }}
          onInc={() => {
            const next = setLengths.find(m => m > setDuration);
            if (next != null) setSetDuration(next);
          }}
          decDisabled={setDuration <= MOMENT_DURATION_OPTIONS[0]}
          incDisabled={!setLengths.some(m => m > setDuration)}
          pick={{ options: setLengths, onPick: setSetDuration, format: m => t('{minutes} min', { minutes: m }) }}
        />
        {!setsFit({ count: numberOfSets, minutes: setDuration }, nightMinutes) && (
          <p className="col-span-full bw-body-sm text-muted-foreground" data-testid="quote-sets-too-long">
            {t('That’s more music than the gig is long: shorten the sets, or move the end.')}
          </p>
        )}
      </div>
  );
  const guestsField = (
      <PillField
        label={t('Guest count (optional)')}
        type="number"
        min="0"
        inputMode="numeric"
        icon={<Users className="w-5 h-5" />}
        value={guestCount ?? ''}
        onChange={e => setGuestCount(e.target.value ? Math.max(0, parseInt(e.target.value)) : undefined)}
        placeholder="150"
        trailing={<NumberPickButton label={t('Guest count')} value={guestCount} options={QUOTE_PICK.guests} onPick={setGuestCount} />}
      />
  );
  // Shared Inner Controls for Drawer 1: Billing, Discounts, VAT & Deposit
  const maskedIban = maskedBankAccount(pricingSettings);

  // 152: the validity set in the band's price list (once it has loaded).
  const bandValidityDays = pricingLoaded && pricingSettings.default_validity_days > 0 ? pricingSettings.default_validity_days : null;
  // The parts of the price, one by one: each a row of the one-page form, all together on an edit and the tablet.
  const priceFields = (
    <>
      {/* The band's price, when it is not the sum of the fees */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="bw-label-sm text-foreground">{t('Band fee')}</span>
          <span className="bw-body-sm text-muted-foreground">
            {pricingSettings.pricing_mode === 'flat_packages'
              ? t('Package lineup fee')
              : t('Musicians sum: {amount}', { amount: `${currencySymbol}${musiciansTotal.toLocaleString(intlLocale())}` })}
          </span>
        </div>
        <MiniNumber
          label={t('Band fee')}
          prefix={currencySymbol}
          className="w-32 shrink-0"
          value={baseFee || ''}
          onChange={e => {
            setBaseFeeManuallyEdited(true);
            setFeeKeptOverLineup(false);
            setBaseFee(parseFloat(e.target.value) || 0);
          }}
          placeholder="0"
        />
      </div>
      {renderRecalculate()}

      {/* Package discount */}
      <div className="flex flex-col gap-2">
        <FieldLabel>{t('Package discount')}</FieldLabel>
        <Segmented
          label={t('Package discount')}
          track="field"
          value={discountType}
          options={[
            { id: 'none', label: t('None') },
            { id: 'percentage', label: t('% off') },
            { id: 'fixed', label: t('{currency} off', { currency: currencySymbol.trim() }) },
          ]}
          onSelect={id => {
            setDiscountType(id);
            if (id === 'none') setDiscountValue(0);
            else if (id === 'percentage' && discountValue === 0) setDiscountValue(10);
          }}
        />
        {discountType !== 'none' && (
          <div className="flex items-center justify-between gap-3 pt-1">
            {discountType === 'percentage' && (
              <div className="flex flex-wrap gap-2">
                {[5, 10, 15, 20].map(pct => (
                  <Chip key={pct} selected={discountValue === pct} onClick={() => setDiscountValue(pct)}>
                    {pct}%
                  </Chip>
                ))}
              </div>
            )}
            <MiniNumber
              label={t('Discount value')}
              className="w-28 ml-auto shrink-0"
              min="0"
              max={discountType === 'percentage' ? 100 : undefined}
              suffix={discountType === 'percentage' ? '%' : currencySymbol.trim()}
              value={discountValue || ''}
              onChange={e => {
                const v = Math.max(0, parseFloat(e.target.value) || 0);
                setDiscountValue(discountType === 'percentage' ? Math.min(100, v) : v);
              }}
              pick={
                discountType === 'percentage'
                  ? { options: QUOTE_PICK.discountPercent, onPick: setDiscountValue, format: v => `${v}%` }
                  : { options: QUOTE_PICK.discountAmount, onPick: setDiscountValue, format: v => formatQuoteMoney(v, currencySymbol, intlLocale()) }
              }
            />
          </div>
        )}
      </div>
    </>
  );
  const taxField = (
        <div className="flex flex-col justify-end gap-2 min-w-0">
          {/* "Sales tax" alone: "Sales tax rate" took two lines on the closed Duo (the field says %). */}
          <FieldLabel>{tax('VAT rate', 'Sales tax')}</FieldLabel>
          {vatExempt ? (
            <span className="h-11 px-3 rounded-full bg-field border border-border bw-body-lg flex items-center text-muted-foreground">0%</span>
          ) : (
            <MiniNumber
              label={tax('VAT rate', 'Sales tax rate')}
              suffix="%"
              min="0"
              max="50"
              value={vatRate}
              onChange={e => setCustomVatRate(Math.max(0, parseFloat(e.target.value) || 0))}
              pick={{ options: QUOTE_PICK.taxRate, onPick: setCustomVatRate, format: v => `${v.toLocaleString(intlLocale())}%` }}
            />
          )}
        </div>
  );
  const depositField = (
        <div className="flex flex-col justify-end gap-2 min-w-0">
          <FieldLabel>{t('Deposit')}</FieldLabel>
          <SelectPill
            size="md"
            aria-label={t('Booking deposit')}
            value={depositPercentage}
            onChange={e => {
              const pct = parseInt(e.target.value) || 0;
              depositTouchedRef.current = true;
              setDepositPercentage(pct);
              setDepositRequired(pct > 0);
            }}
          >
            {Array.from(new Set([0, 20, 30, 50, depositPercentage])).sort((a, b) => a - b).map(pct => (
              <option key={pct} value={pct}>
                {pct === 0 ? t('None', { context: 'deposit' }) : `${pct}%`}
              </option>
            ))}
          </SelectPill>
        </div>
  );
  const validityField = (
        <div className="flex flex-col justify-end gap-2 min-w-0">
          <FieldLabel>{t('Validity')}</FieldLabel>
          <SelectPill
            size="md"
            ref={validitySelectRef}
            data-testid="quote-validity"
            aria-label={t('Quote validity (until {date})', { date: dateName(new Date(`${validUntilDate}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }) })}
            value={validityDays}
            onChange={e => {
              validityTouchedRef.current = true;
              setValidityPicked(true);
              setValidityDays(parseInt(e.target.value) || 30);
            }}
          >
            {/* 152: the band's own validity (and the quote's) are in the list, the band's marked. */}
            {Array.from(new Set([7, 14, 30, 60, 90, ...(bandValidityDays ? [bandValidityDays] : []), validityDays]))
              .sort((a, b) => a - b)
              .map(days => (
                <option key={days} value={days}>
                  {days === 1 ? (days === bandValidityDays ? t('{count} day · yours', { count: 1 }) : t('{count} day', { count: 1 })) : days === bandValidityDays ? t('{count} days · yours', { count: days }) : t('{count} days', { count: days })}
                </option>
              ))}
          </SelectPill>
        </div>
  );
  const validityLine = (
      <div className="flex items-center justify-between gap-3 -mt-2">
        <span className="bw-body-sm text-muted-foreground min-w-0">{t('Valid until {date}', { date: dateName(new Date(`${validUntilDate}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }) })}</span>
        {/* Review 12-20 #1: the saved date stays on an edit (#125); picking the validity
            already shown changes nothing, so the saved quote can be renewed from today here. */}
        {isEditing && !validityPicked && validUntilDate !== localDatePlus(new Date(), validityDays) && (
          <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" onClick={() => setValidityPicked(true)}>
            {t('Renew from today')}
          </PillButton>
        )}
      </div>
  );
  const taxExemptRow = (
        <div
          onClick={() => setVatExempt(!vatExempt)}
          className="flex items-center justify-between gap-3 p-4 rounded-[16px] bg-background cursor-pointer"
        >
          <span className="flex flex-col gap-1 min-w-0">
            <span className="bw-body-lg">{tax('VAT exempt', 'Sales tax exempt')}</span>
            <span className="bw-body-sm text-muted-foreground">{tax('Quote at 0% VAT', 'Quote at 0% sales tax')}</span>
          </span>
          <Toggle checked={vatExempt} onCheckedChange={() => setVatExempt(!vatExempt)} onClick={e => e.stopPropagation()} aria-label={tax('VAT exempt', 'Sales tax exempt')} />
        </div>
  );
  const bankDetailsRow = (
        <div
          onClick={() => setShowBankDetailsOnPdf(!showBankDetailsOnPdf)}
          className="flex items-center justify-between gap-3 p-4 rounded-[16px] bg-background cursor-pointer"
        >
          <span className="flex flex-col gap-1 min-w-0">
            <span className="bw-body-lg">{t('Show bank details on PDF')}</span>
            <span className="bw-body-sm text-muted-foreground truncate">{maskedIban || t('Add your bank account in Branding & payment')}</span>
          </span>
          <Toggle
            checked={showBankDetailsOnPdf}
            onCheckedChange={() => setShowBankDetailsOnPdf(!showBankDetailsOnPdf)}
            onClick={e => e.stopPropagation()}
            aria-label={t('Show bank details on PDF')}
          />
        </div>
  );

  // Shared Inner Controls for Drawer 2: Production, Travel, Hotel & Custom Items
  const renderLogisticsAndCustomItemsControls = () => (
    <div className="flex flex-col gap-5">
      {/* Sound & lighting tier */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FieldLabel>{t('Sound & lighting production')}</FieldLabel>
          {productionTier !== 'none' && (
            <Chip
              selected={soundIncluded}
              disabled={!pricingLoaded}
              onClick={() => {
                if (!pricingLoaded) return;
                productionTouchedRef.current = true;
                const nextIncluded = !soundIncluded;
                setSoundIncluded(nextIncluded);
                if (!nextIncluded && soundFee === 0) {
                  setSoundFee(
                    productionTier === 'pro'
                      ? pricingSettings.production_pro_fee || 600
                      : pricingSettings.production_standard_fee || 300
                  );
                }
              }}
            >
              {soundIncluded ? t('Included in base') : t('Separate fee')}
            </Chip>
          )}
        </div>
        <Segmented
          label={t('Sound & lighting production')}
          track="field"
          // The fee a tier brings is the band's: not from the defaults while its list loads
          // (Client PA has none).
          disabled={pricingLoaded ? undefined : id => id !== 'none'}
          value={productionTier as 'standard' | 'pro' | 'none'}
          options={[
            { id: 'standard', label: t('Standard PA') },
            { id: 'pro', label: t('Pro PA') },
            { id: 'none', label: t('Client PA') },
          ]}
          onSelect={id => {
            if (!pricingLoaded && id !== 'none') return;
            productionTouchedRef.current = true;
            setProductionTier(id);
            if (id === 'none') {
              setSoundFee(0);
            } else if (!soundIncluded) {
              setSoundFee(id === 'pro' ? pricingSettings.production_pro_fee || 600 : pricingSettings.production_standard_fee || 300);
            }
          }}
        />
        {!soundIncluded && productionTier !== 'none' && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="bw-body-md text-muted-foreground">{t('Production fee')}</span>
            <MiniNumber
              label={t('Production fee')}
              prefix={currencySymbol}
              className="w-32"
              value={soundFee || ''}
              onChange={e => setSoundFee(parseFloat(e.target.value) || 0)}
            />
          </div>
        )}
      </div>

      {/* Travel */}
      <div className="flex flex-col gap-2">
        <FieldLabel>{t('Travel & transport')}</FieldLabel>
        <Segmented
          label={t('Travel & transport')}
          track="field"
          value={travelMode as 'included' | 'separate' | 'client_provided'}
          options={[
            { id: 'included', label: t('Included') },
            { id: 'separate', label: t('Separate fee') },
            { id: 'client_provided', label: t('Client arranged') },
          ]}
          onSelect={id => {
            travelTouchedRef.current = true;
            setTravelMode(id);
            setTravelIncluded(id !== 'separate');
            // The mode is the user's now: a waiting distance only prices the fee.
            travelModeSinceVenueRef.current = true;
            if (id === 'client_provided') travelChecked();
              setTravelPending(p => (p === 'auto' ? 'manual' : p));
            if (id === 'separate' && travelFee === 0 && travelDistanceKm && travelDistanceKm > 0 && !travelFeeTypedRef.current) setTravelPending('manual');
          }}
        />
        {travelMode === 'separate' && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <MiniNumber
              label={distanceUnit === 'mi' ? t('One-way distance in miles') : t('One-way distance in km')}
              suffix={distanceUnit}
              {...distanceInput('travel')}
              placeholder="0"
              pick={{ options: QUOTE_PICK.distance, onPick: d => handleManualDistanceChange(fromUnit(d, distanceUnit)), format: d => `${d} ${distanceUnit}` }}
            />
            <MiniNumber
              label={t('Travel fee')}
              prefix={currencySymbol}
              value={travelFee || ''}
              onChange={e => {
                // A fee typed by hand wins over one priced from the distance.
                travelTouchedRef.current = true;
                travelFeeTypedRef.current = true;
                travelChecked();
                setTravelPending(null);
                setTravelFee(parseFloat(e.target.value) || 0);
              }}
              placeholder="0"
            />
          </div>
        )}
      </div>

      {/* Hotel / accommodation */}
      <div className="flex flex-col gap-2">
        <FieldLabel>{t('Hotel & accommodation')}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'included', label: t('Included') },
              { id: 'separate', label: t('Separate fee') },
              { id: 'client_provided', label: t('Client hotel') },
              { id: 'none', label: t('Not needed') },
            ] as const
          ).map(opt => (
            <Chip
              key={opt.id}
              selected={accommodationMode === opt.id}
              onClick={() => {
                setAccommodationMode(opt.id);
                setAccommodationNeeded(opt.id === 'separate');
              }}
            >
              {opt.label}
            </Chip>
          ))}
        </div>
        {accommodationMode === 'separate' && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            <MiniNumber
              label={t('Rooms')}
              suffix={accommodationRooms === 1 ? t('room') : t('rooms')}
              min="1"
              value={accommodationRooms}
              onChange={e => priceHotel(Math.max(1, parseInt(e.target.value) || 1), accommodationNights, accommodationRate)}
            />
            <MiniNumber
              label={t('Nights')}
              suffix={accommodationNights === 1 ? t('nt') : t('nts')}
              min="1"
              value={accommodationNights}
              onChange={e => priceHotel(accommodationRooms, Math.max(1, parseInt(e.target.value) || 1), accommodationRate)}
            />
            <MiniNumber
              label={t('Per room, per night')}
              prefix={currencySymbol}
              value={accommodationRate ? Math.round(accommodationRate * 100) / 100 : ''}
              onChange={e => priceHotel(accommodationRooms, accommodationNights, Math.max(0, parseFloat(e.target.value) || 0))}
              placeholder="0"
            />
          </div>
        )}
        {accommodationMode !== 'none' && (
          <span className="bw-body-sm text-muted-foreground" data-testid="quote-hotel-line">
            {hotelLine}
          </span>
        )}
      </div>

      {/* Selected sets & one-off custom line items */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <FieldLabel>{t('Selected sets & custom items')}</FieldLabel>
          <PillButton
            size="sm"
            variant="ghost"
            fullWidth={false}
            className="-mr-3"
            icon={<Plus className="w-3.5 h-3.5" />}
            onClick={() =>
              setCustomItems(prev => [
                ...prev,
                // Empty: the band names and prices it (no guessed "Custom Line Item" at 150, 12-02 #6).
                { id: `item-${Date.now()}`, name: '', amount: 0, price: 0, quantity: 1, taxable: true },
              ])
            }
          >
            {t('Add item')}
          </PillButton>
        </div>

        {customItems.length === 0 ? (
          <span className="bw-body-sm text-muted-foreground">{t('No extra sets or custom line items added.')}</span>
        ) : (
          <ul className="flex flex-col gap-2">
            {customItems.map((item, idx) => (
              <li key={item.id || idx} className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label={t('Item name')}
                  value={builtinText(item.name || item.description || '')}
                  onChange={e =>
                    setCustomItems(prev => prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)))
                  }
                  className="flex-1 min-w-0 h-11 px-4 rounded-full bg-field border border-border bw-body-sm font-medium text-foreground outline-none focus:border-foreground"
                  placeholder={t('Item name…')}
                />
                <MiniNumber
                  label={t('Quantity')}
                  prefix="×"
                  min="1"
                  className="w-16 shrink-0 px-2.5"
                  value={item.quantity || 1}
                  onChange={e => {
                    const q = Math.max(1, parseInt(e.target.value) || 1);
                    setCustomItems(prev => prev.map((it, i) => (i === idx ? { ...it, quantity: q } : it)));
                  }}
                />
                <MiniNumber
                  label={t('Price')}
                  prefix={currencySymbol}
                  className="w-24 shrink-0"
                  value={item.price ?? item.amount ?? 0}
                  onChange={e => {
                    const val = parseFloat(e.target.value) || 0;
                    setCustomItems(prev => prev.map((it, i) => (i === idx ? { ...it, price: val, amount: val } : it)));
                  }}
                />
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={t('Remove item')}
                  icon={<X />}
                  onClick={() => setCustomItems(prev => prev.filter((_, i) => i !== idx))}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  // Shared Inner Controls for Drawer 3: Multi-Option Proposal & Contract Terms
  const renderProposalAndTermsControls = () => (
    <div className="flex flex-col gap-5">
      {/* Multi-option tier comparison */}
      <div className="flex flex-col gap-3">
        <div
          onClick={() => handleToggleProposalSummary(!includeProposalSummary)}
          className="flex items-center justify-between gap-3 p-4 rounded-[16px] bg-background cursor-pointer"
        >
          <span className="flex flex-col gap-1 min-w-0">
            <span className="bw-body-lg">{t('Multi-option comparison')}</span>
            <span className="bw-body-sm text-muted-foreground">{t('Compare lineup sizes or packages side by side in the PDF.')}</span>
          </span>
          <Toggle
            checked={includeProposalSummary}
            disabled={!pricingLoaded && !includeProposalSummary}
            onCheckedChange={() => handleToggleProposalSummary(!includeProposalSummary)}
            onClick={e => e.stopPropagation()}
            aria-label={t('Multi-option proposal comparison table')}
          />
        </div>

        {includeProposalSummary && (
          <QuoteOptionsComparison
            options={pricedQuoteOptions}
            currencySymbol={currencySymbol}
            taxCaption={opt =>
              opt.vatAmount > 0
                ? tax('incl. VAT {amount}', 'incl. sales tax {amount}', { amount: formatQuoteMoney(opt.vatAmount, currencySymbol, intlLocale()) })
                : null
            }
            taxRowLabel={taxKnown ? quoteTaxText(t, { vatExempt, reverseCharge, vatRate, currency: quoteCurrency }, bandCountry) || null : null}
            onUpdate={updatePackageOption}
            onRemove={removePackageOption}
            onAdd={addPackageOption}
            addDisabled={!pricingLoaded}
            minGrossFee={optionExtras}
          />
        )}
      </div>

      <PillField
        label={t('Quote subtitle (optional)')}
        value={quoteDescription}
        onChange={e => setQuoteDescription(e.target.value)}
        placeholder={t('Formal quote for an event in {place}', { place: venueName || venueCity || t('Venue') })}
      />

      {/* Payment methods */}
      <div className="flex flex-col gap-2">
        <FieldLabel>{t('Payment methods')}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'bank_transfer', label: t('Bank transfer') },
            { id: 'credit_card', label: t('Credit card') },
            { id: 'cash', label: t('Cash') },
            { id: 'paypal', label: 'PayPal' },
          ].map(m => {
            const isChecked = paymentMethods.includes(m.id as PaymentMethod);
            return (
              <Chip
                key={m.id}
                selected={isChecked}
                onClick={() => {
                  if (isChecked) {
                    setPaymentMethods(paymentMethods.filter(p => p !== m.id));
                  } else {
                    setPaymentMethods([...paymentMethods, m.id as PaymentMethod]);
                  }
                }}
              >
                {m.label}
              </Chip>
            );
          })}
        </div>
      </div>

      {/* Cancellation policy */}
      <div className="flex flex-col gap-2">
        <FieldLabel>{t('Cancellation policy')}</FieldLabel>
        <Segmented
          label={t('Cancellation policy')}
          track="field"
          value={cancellationPolicy as CancellationPolicy}
          options={(['flexible', 'moderate', 'strict'] as CancellationPolicy[]).map(pol => ({
            id: pol,
            label: pol === 'flexible' ? t('Flexible') : pol === 'moderate' ? t('Moderate') : t('Strict'),
          }))}
          onSelect={id => setCancellationPolicy(id)}
        />
      </div>

      {/* Client notes */}
      <div className="flex flex-col gap-2">
        <FieldLabel htmlFor="quote-client-notes">{t('Client message / notes')}</FieldLabel>
        <textarea
          id="quote-client-notes"
          value={clientNotes}
          onChange={e => setClientNotes(e.target.value)}
          placeholder={t('Notes or conditions shown on the quote document…')}
          rows={3}
          className="w-full rounded-[24px] bg-field border border-border p-4 bw-body-md text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-foreground resize-none"
        />
      </div>
    </div>
  );

  // ── THE ONE PAGE ────────────────────────────────────────────
  /** No tax at all (not an exemption, which is said): the screens leave its line out. */
  const noTax = !vatExempt && !reverseCharge && !(vatRate > 0);
  const setsWords = numberOfSets === 1 ? t('1 set of {minutes} min', { minutes: setDuration }) : t('{sets} sets of {minutes} min', { sets: numberOfSets, minutes: setDuration });
  const PERFORMANCE_LABEL: Record<string, string> = {
    solo: t('Solo'),
    duo: t('Duo'),
    trio: t('Trio'),
    full_band: t('Full band'),
    dj_set: t('DJ set'),
    acoustic: t('Acoustic'),
  };
  // Who plays, in the same words as New gig; a DJ set and an acoustic one keep their name.
  const lineupLine = lineupCount === 0 ? t('Who plays') : performanceType === 'dj_set' || performanceType === 'acoustic' ? `${PERFORMANCE_LABEL[performanceType]} · ${lineupCount === 1 ? t('{count} musician', { count: lineupCount }) : t('{count} musicians', { count: lineupCount })}` : lineupWords(t, lineupCount, availableMusicians.length);
  const extrasNames = customItems.map(it => builtinText(it.name || it.description)).filter(Boolean) as string[];
  const logisticsSummary = [
    productionTier === 'pro' ? t('Pro PA') : productionTier === 'none' ? t('Client PA') : productionTier === 'custom' ? t('Custom PA') : t('Standard PA'),
    travelMode === 'included' ? t('travel included') : travelMode === 'separate' ? (effectiveTravelFee > 0 ? t('travel {amount}', { amount: formatQuoteMoney(effectiveTravelFee, currencySymbol, intlLocale()) }) : null) : t('travel by client'),
    // 151: the hotel, as the total counts it.
    accommodationMode === 'separate'
      ? t('hotel {amount}', { amount: formatQuoteMoney(effectiveAccommodationFee, currencySymbol, intlLocale()) })
      : accommodationMode === 'included'
        ? t('hotel included')
        : accommodationMode === 'client_provided'
          ? t('hotel paid by the client')
          : null,
    !customItems.length ? null : customItems.length === 1 ? t('{count} custom item', { count: customItems.length }) : t('{count} custom items', { count: customItems.length }),
  ]
    .filter(Boolean)
    .join(' · ');
  const proposalSummary = [
    includeProposalSummary && quoteOptions.length > 1 ? t('{count} option tiers', { count: quoteOptions.length }) : t('Single option'),
    paymentMethods.length > 0
      ? paymentMethods
          .map(p => (p === 'bank_transfer' ? t('bank transfer') : p === 'credit_card' ? t('credit card') : p === 'cash' ? t('cash') : p.replace(/_/g, ' ')))
          .join(', ')
      : t('No payment method'),
    cancellationPolicy === 'flexible'
      ? t('flexible cancellation')
      : cancellationPolicy === 'moderate'
        ? t('moderate cancellation')
        : cancellationPolicy === 'strict'
          ? t('strict cancellation')
          : t('{policy} cancellation', { policy: cancellationPolicy }),
    clientNotes ? t('notes added') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // F2: rows and total add up as they read.
  const ledgerMoney = moneyTogether([lineupBaseAmount, setsAndExtrasAmount, travelAndProductionAmount, totals.discountAmount, noTax ? 0 : totals.vatAmount, totals.total], currencySymbol, intlLocale());
  const priceLedger = (
    <div className="flex flex-col gap-3" data-testid="quote-breakdown">
      <LedgerRow
        label={`${t('Lineup')} · ${setsWords}`}
        value={ledgerMoney(lineupBaseAmount)}
      />
      <LedgerRow
        label={`${t('Sets & extras')}${customItems.length > 0 ? ` (${customItems.length})` : ''}`}
        value={ledgerMoney(setsAndExtrasAmount)}
      />
      <LedgerRow
        label={t('Travel & production')}
        value={travelAndProductionAmount > 0 ? ledgerMoney(travelAndProductionAmount) : t('Included')}
      />
      {totals.discountAmount > 0 && (
        <LedgerRow label={t('Discount')} value={`−${ledgerMoney(totals.discountAmount)}`} tone="success" />
      )}
      {!noTax && (
        <LedgerRow
          label={tax('VAT {rate}', 'Sales tax {rate}', { rate: vatExempt || reverseCharge ? t('0% (exempt)') : `${vatRate}%` })}
          value={ledgerMoney(totals.vatAmount)}
        />
      )}
      <hr className="border-0 h-px bg-border" />
      <div className="flex items-baseline justify-between gap-3">
        <span className="bw-label-sm text-foreground">
          {t('Total')}{depositRequired && depositPercentage > 0 ? ` · ${t('{percent}% deposit', { percent: depositPercentage })}` : ''}
        </span>
        <span className="bw-value-md text-foreground shrink-0">{ledgerMoney(totals.total)}</span>
      </div>
    </div>
  );
  const dayWords = (n: number) => (n === 1 ? t('{count} day', { count: n }) : t('{count} days', { count: n }));
  // 2.0: who, when, where and who plays; the band's price list does the rest. Everything
  // else keeps its place below, closed, saying what it holds now.
  const renderFormRows = () => (
    <>
      {acceptedNote}
      <FormCard>
        <FormRow label={t('Client')} htmlFor="quote-client-name" cue="type">
          <RowInput id="quote-client-name" value={clientName} onChange={e => setClientName(e.target.value)} placeholder={t('Client full name')} />
        </FormRow>
        {isEditing && newClientNeedsNewLink(asSaved, clientName) && (() => {
          const left = contactsLeft(asSaved, clientEmail, clientPhone);
          return (
            <div role="status" className="flex flex-col gap-1 px-4 pb-3 bw-body-sm [overflow-wrap:anywhere]" data-testid="quote-new-link-note">
              <p className="text-muted-foreground">{t('The client gets a new link. The old one stops working.')}</p>
              {left.email && <p className="font-medium">{t('The email is still {email}. Check it’s the new client’s.', { email: left.email })}</p>}
              {left.phone && <p className="font-medium">{t('The phone number is still {phone}. Check it’s the new client’s.', { phone: left.phone })}</p>}
            </div>
          );
        })()}
        <FormRow label={t('Client email')} htmlFor="quote-client-email" cue="type">
          <RowInput
            id="quote-client-email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            value={clientEmail}
            onChange={e => setClientEmail(e.target.value)}
            placeholder={t('Where the quote goes')}
          />
        </FormRow>
        <FormRow label={t('Date')} side={seasonLabel ? <span className="bw-label-xs text-muted-foreground">{seasonLabel}</span> : undefined} testId="quote-row-date" cue="pick">
          <DatePicker
            value={eventDate}
            onChange={d => {
              dateSettled();
              setEventDate(d);
            }}
            accentColor={activeAccentColor}
            placeholder={t('Pick a date')}
            lead
            className={ROW_FIELD}
            showIcon={false}
            availability={{ bandId: selectedBand?.id, start: eventTimeStart, end: eventTimeEnd }}
          />
          <div className="pb-1 empty:hidden">{dateNotes}</div>
        </FormRow>
        <div className="grid grid-cols-2 divide-x divide-border">
          <FormRow label={t('Starts')} cue="pick">
            <TimePicker value={eventTimeStart} onChange={val => setEventTimeStart(val)} placeholder={t('Time')} accentColor={activeAccentColor} textSize="text-[19px]" showIcon={false} className={ROW_FIELD} />
          </FormRow>
          <FormRow label={t('Ends')} side={calculatedDurationBadge ? <span className="bw-label-sm text-muted-foreground">{calculatedDurationBadge}</span> : undefined} cue="pick">
            <TimePicker value={eventTimeEnd} onChange={val => setEventTimeEnd(val)} placeholder={t('Time')} accentColor={activeAccentColor} align="end" textSize="text-[19px]" showIcon={false} className={ROW_FIELD} />
          </FormRow>
        </div>
        <FormRow label={t('Place')} testId="quote-row-place" cue="type">
          <div onBlur={settleTypedPlace}>
            <VenueAutocomplete value={venueName} onChange={val => setVenueName(val)} onSelect={selectPlace} placeholder={t('Venue or address')} className={ROW_FIELD} below={<KeepAddress offer={keepable ? keepable.address.split(',')[0].trim() || keepable.city : null} onKeep={keepAddress} />} />
          </div>
          {isTbdVenue ? (
            // The band's own recent venues (gigs and quotes, latest first), or "not known yet".
            <div role="group" aria-label={t('Recent venues')} className="flex flex-wrap gap-2 pt-1 pb-2">
              {recentVenues.map(v => (
                <Chip key={`${v.name}|${v.city || ''}`} selected={false} title={[v.address, v.city].filter(Boolean).join(', ') || undefined} onClick={() => pickRecentVenue(v)}>
                  <span className="truncate max-w-[200px]">{v.name}</span>
                </Chip>
              ))}
              <Chip selected={!!venueName.trim()} onClick={pickTbdVenue}>
                {t('TBD')}
              </Chip>
            </div>
          ) : (
            (venueAddress || venueCity) && (
              <p className="bw-body-sm text-muted-foreground pb-1 [overflow-wrap:anywhere]">{[venueAddress, venueCity].filter(Boolean).join(', ')}</p>
            )
          )}
        </FormRow>
        {renderTravelRow()}
        <FoldCard
          bare
          testId="quote-lineup"
          defaultOpen={!!restored?.line}
          title={t('Lineup')}
          value={lineupLine}
          side={pricingLoaded ? `${currencySymbol}${(lineupBaseAmount + setsAndExtrasAmount).toLocaleString(intlLocale())}` : undefined}
          summary={[
            setsWords,
            ...extrasNames,
          ].join(' · ')}
        >
          <div className="flex flex-col gap-4 pb-1">
            {/* The fold is the card: with a second one inside, 120 ran into its +. */}
            <div className="[&>.grid>*]:p-0 [&>.grid>*]:rounded-none [&>.grid]:gap-6">{setsFields}</div>
            {renderLineupAndExtraSetsSection()}
          </div>
        </FoldCard>
      </FormCard>
    </>
  );
  const renderMoreTools = () => (
    <>
      <section className="flex flex-col gap-3">
        <HomeLabel>{t('More tools')}</HomeLabel>
        <FormCard testId="quote-extras">
          <FoldCard bare testId="quote-price" title={t('Price and discount')} summary={totals.discountAmount > 0 ? t('Discount {amount}', { amount: `−${formatQuoteMoney(totals.discountAmount, currencySymbol, intlLocale())}` }) : t('No discount')}>
            <div className="flex flex-col gap-4">
              {priceFields}
              {priceLedger}
            </div>
          </FoldCard>
          <FoldCard bare testId="quote-tax" title={tax('VAT', 'Sales tax')} summary={vatExempt || reverseCharge ? tax('VAT exempt', 'Sales tax exempt') : noTax ? t('None', { context: 'tax' }) : `${vatRate}% · ${formatQuoteMoney(totals.vatAmount, currencySymbol, intlLocale())}`}>
            {taxField}
            {taxExemptRow}
          </FoldCard>
          <FoldCard
            bare
            testId="quote-deposit"
            title={t('Deposit')}
            summary={depositRequired && depositPercentage > 0 ? `${depositPercentage}% · ${formatQuoteMoney(calculateDepositAmount(totals.total, depositPercentage), currencySymbol, intlLocale())}` : t('None', { context: 'deposit' })}
          >
            {depositField}
            {bankDetailsRow}
          </FoldCard>
          <FoldCard bare testId="quote-travel-sound" title={t('Travel, sound and hotel')} summary={<span className="block first-letter:uppercase">{logisticsSummary}</span>}>
            <div className="pb-4 empty:hidden">{renderTravelOrigin()}</div>
            {renderLogisticsAndCustomItemsControls()}
          </FoldCard>
          <FoldCard
            bare
            testId="quote-event"
            title={t('Kind of event and details')}
            summary={[eventTypeLabel(eventType), guestCount ? t('~{count} guests', { count: guestCount }) : null, clientPhone.trim() || null, clientCompany.trim() || null].filter(Boolean).join(' · ')}
          >
            <div className="flex flex-col gap-4 pb-1">
              <div className="flex flex-col gap-2">
                <FieldLabel>{t('Event type')}</FieldLabel>
                <div className="flex flex-wrap gap-2">
                  {EVENT_TYPE_OPTIONS.map(opt => (
                    <Chip key={opt.value} tone="accent" selected={eventType === opt.value} title={opt.subtitle} onClick={() => pickEventType(opt.value)}>
                      {opt.label}
                    </Chip>
                  ))}
                </div>
              </div>
              <PillField label={t('Event title')} value={eventName} onChange={e => setEventName(e.target.value)} placeholder={getEffectiveTitle()} autoComplete="off" />
              {guestsField}
              <PillField label={t('Client phone')} type="tel" icon={<Phone className="w-5 h-5" />} value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder={t('Phone with country code')} />
              {countryField}
              {moreDetailsFields()}
            </div>
          </FoldCard>
          <FoldCard
            bare
            testId="quote-terms"
            title={t('Terms and options')}
            open={termsOpen}
            onOpenChange={setTermsOpen}
            summary={[t('Valid {days}', { days: dayWords(validityDays) }), proposalSummary].join(' · ')}
          >
            {validityField}
            {validityLine}
            {renderProposalAndTermsControls()}
          </FoldCard>
        </FormCard>
      </section>
      {hqSettings}
    </>
  );
  const renderOnePage = () => (
    <div className="flex flex-col gap-6 pb-2" data-testid="quote-one-page">
      {renderFormRows()}
      {renderMoreTools()}

      {/* Date on hold (178): every member gets a hold card, no toggle. */}
      {!isEditing && holdsDate && (
        <p className="bw-body-sm text-muted-foreground">{t('Members are asked to keep the date free. They see only the day, time and place, not the client or the fee.')}</p>
      )}
    </div>
  );

  // The total and the deposit, always in sight above the actions. On the page's own ground, as New gig's foot: black is for music.
  const estimateSubtitle = [
    vatExempt || reverseCharge
      ? tax('VAT exempt', 'Sales tax exempt')
      : noTax ? null : tax('VAT {rate}% {amount}', 'Sales tax {rate}% {amount}', { rate: vatRate, amount: formatQuoteMoney(totals.vatAmount, currencySymbol, intlLocale()) }),
    depositRequired && depositPercentage > 0
      ? t('Deposit {amount}', { amount: formatQuoteMoney(calculateDepositAmount(totals.total, depositPercentage), currencySymbol, intlLocale()) })
      : t('No deposit'),
  ].filter(Boolean).join(' · ');
  const totalLabel = formatQuoteMoney(totals.total, currencySymbol, intlLocale());

  const renderLiveEstimateBar = () => (
    <div className="px-4 pt-3 bg-background" data-testid="quote-estimate">
      <div data-large-stack className="max-w-xl mx-auto w-full flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="bw-label-sm">{t('Total estimate')}</span>
          {/* Never cut (the deposit went in Spanish at 320 px). Each number stays with the word before it ("VAT 21% €220.50" whole); a long
              tax name ("Impuesto sobre las ventas 8.875% $88,75" on a phone) can break between its words. */}
          <span className="bw-body-sm text-muted-foreground">
            {estimateSubtitle.split(' · ').map((part, i) => (
              <React.Fragment key={i}>
                {i > 0 && ' · '}
                <span>{glueLabelToNumber(part)}</span>
              </React.Fragment>
            ))}
          </span>
        </div>
        <div className="shrink-0 max-w-[55%]">
          <DotAmount text={totalLabel} size={32} label={t('Total estimate {amount}', { amount: totalLabel })} className="bw-h2" />
        </div>
      </div>
    </div>
  );

  const headerPadTop = { paddingTop: 'var(--wizard-header-pt, calc(var(--safe-top) + 8px))' };
  const footerPadBottom = { paddingBottom: 'calc(var(--safe-bottom) + 16px)' };

  // ── iPhone Duo ──────────────────────────────────────────────
  // Laptop pose (QuoteDeskMode): the quote's lines as the client reads them.
  // Fixed amounts (lineup, travel, production) are single lines; custom items
  // keep their quantity steppers. Same inputs as `totals`, so the same total.
  const deskLines = useMemo<QuoteDeskLine[]>(() => {
    const fixed: QuoteDeskLine[] = [
      { id: 'f-lineup', description: t('Lineup base ({sets} × {minutes} min)', { sets: numberOfSets, minutes: setDuration }), unitPrice: lineupBaseAmount },
      { id: 'f-travel', description: t('Travel'), unitPrice: effectiveTravelFee },
      { id: 'f-accommodation', description: t('Accommodation'), unitPrice: effectiveAccommodationFee },
      { id: 'f-meals', description: t('Meals'), unitPrice: effectiveMealsFee },
      { id: 'f-sound', description: t('Sound'), unitPrice: effectiveSoundFee },
      { id: 'f-lights', description: t('Lights'), unitPrice: effectiveLightsFee },
      { id: 'f-backline', description: t('Backline'), unitPrice: effectiveBacklineFee },
    ]
      .filter(l => l.unitPrice > 0)
      .map(l => ({ ...l, quantity: 1, adjustable: false }));
    // Quantity of per-person / per-km catalog services follows the lineup / distance.
    const synced = new Set(
      (pricingSettings.custom_services || []).filter(srv => srv.unit === 'per_person' || srv.unit === 'per_km').map(srv => srv.id)
    );
    const rest = quoteDeskLinesFromQuote({
      // `totals` counts every legacy moment, included or not.
      selectedMoments: legacySelectedMoments.map(m => ({ ...m, included: true })),
      customItems: normalizedCustomItemsForCalc,
    }).map(l => (l.id.startsWith('c-') && synced.has(l.id.slice(2)) ? { ...l, adjustable: false } : l));
    return [...fixed, ...rest];
  }, [
    numberOfSets,
    setDuration,
    lineupBaseAmount,
    effectiveTravelFee,
    effectiveAccommodationFee,
    effectiveMealsFee,
    effectiveSoundFee,
    effectiveLightsFee,
    effectiveBacklineFee,
    pricingSettings.custom_services,
    legacySelectedMoments,
    normalizedCustomItemsForCalc,
    t,
  ]);

  const handleDeskQuantityChange = (lineId: string, quantity: number) => {
    if (!lineId.startsWith('c-')) return;
    const itemId = lineId.slice(2);
    setCustomItems(prev => prev.map(it => (it.id === itemId ? { ...it, quantity: Math.max(1, quantity) } : it)));
  };

  // Same default line as "Add item" in Production & travel.
  const handleDeskAddLine = () => {
    setCustomItems(prev => [
      ...prev,
      { id: `item-${Date.now()}`, name: '', amount: 0, price: 0, quantity: 1, taxable: true },
    ]);
  };

  // Send = save and open the share sheet, like the wizard's Share button.
  // With `form` (the wizard's steps) the Deck edits the quote through them
  // instead, so it can't be sent without a client.
  const renderQuoteDesk = (form?: React.ReactNode) => (
    <QuoteDeskMode
      form={form}
      title={getEffectiveTitle()}
      quoteNumber={initialData?.quoteNumber}
      clientName={clientName.trim() || undefined}
      clientCompany={clientCompany.trim() || undefined}
      eventDate={eventDate || undefined}
      venue={[venueName, venueCity].filter(Boolean).join(', ') || undefined}
      lines={deskLines}
      discountType={discountType}
      discountValue={discountValue}
      vatRate={vatRate}
      vatExempt={vatExempt}
      reverseCharge={reverseCharge}
      billingCountry={billingCountry}
      taxCountry={bandTaxCountry}
      taxKnown={taxKnown}
      depositPercentage={depositRequired ? depositPercentage : undefined}
      onQuantityChange={handleDeskQuantityChange}
      onAddLine={handleDeskAddLine}
      onSend={() => handleCreate(true)}
      sendDisabled={busy || gone || datePassed || (!isEditing && !eventDate)}
    />
  );
  const quoteDesk = renderQuoteDesk();

  // iPad (Figma iPad · 06 "Quote / New"): every step on one screen with the
  // quote as the client will read it, in the client's language. Phones and
  // the iPhone Duo keep the steps. Same state, totals and save as the steps.
  const composerLayout = useComposerLayout();
  const titleBar = useTitleBelow();
  // The app's messages show above the total and the buttons.
  const footRef = useToastClear();
  // Laptop pose: the quote preview covers the wizard, whose form moves to the Deck.
  const laptopPose = useLaptopPose();
  const composerOn = composerLayout.composer && !isEditing;
  // Preview & send: the client's PDF, page by page, before the quote goes out.
  const [sendPreviewOpen, setSendPreviewOpen] = useState(false);
  // An option below the extras can't be saved or sent (audit 12-17): the
  // preview stops at the same check, so no PDF of it is drawn.
  const openSendPreview = () => {
    if (lineWaits()) return;
    if (optionUnpriced >= 0) {
      setPricingMissing('unpriced');
      return;
    }
    if (optionBelowExtras >= 0) {
      setPricingMissing('option');
      return;
    }
    settleTypedPlace();
    setSendPreviewOpen(true);
  };
  /** Preview & send, on every size: with no date to send, it goes to the date and says so. */
  const askSendPreview = () => {
    if (eventDate && !datePassed) return openSendPreview();
    askDate();
  };
  const docClientKey = clientEmail.trim() || clientName.trim();
  const [docLang, setDocLang] = useState<Locale>(() => docLanguageFor(docClientKey));
  const docLangPicked = useRef(false);
  // The client's language may not be the app's: load it (the preview renders again once it's in).
  useLocaleReady(docLang);
  useEffect(() => {
    // Follows the client typed in (their remembered language) until a language is picked here.
    if (!docLangPicked.current) setDocLang(docLanguageFor(docClientKey));
  }, [docClientKey]);

  // Book layout (Figma "Duo · 06"): the live quote stands on the
  // leading page while the form is on the other.
  useLeadingCompanion(
    <LiveQuotePreview
      title={getEffectiveTitle()}
      typeLabel={eventType ? eventTypeLabel(eventType) : null}
      quoteNumber={initialData?.quoteNumber}
      client={[clientName.trim(), clientCompany.trim()].filter(Boolean).join(' · ') || null}
      clientEmail={clientEmail.trim() || null}
      dateLabel={eventDate ? formattedDateStr : null}
      timeLabel={clockRange(eventTimeStart, eventTimeEnd) || null}
      venue={venueName}
      city={venueCity}
      lineup={`${lineupLine} · ${setsWords}`}
      lineupNames={selectedMusicians.map(m => m.name).filter(Boolean)}
      rows={[
        { label: `${t('Lineup')} · ${setsWords}`, value: formatQuoteMoney(lineupBaseAmount, currencySymbol, intlLocale()) },
        ...(setsAndExtrasAmount === 0 && customItems.length === 0
          ? []
          : [{
              label: `${t('Sets & extras')}${customItems.length > 0 ? ` (${customItems.length})` : ''}`,
              value: formatQuoteMoney(setsAndExtrasAmount, currencySymbol, intlLocale()),
            }]),
        {
          label: t('Travel & production'),
          value: travelAndProductionAmount > 0 ? formatQuoteMoney(travelAndProductionAmount, currencySymbol, intlLocale()) : t('Included'),
        },
        ...(totals.discountAmount > 0
          ? [{ label: t('Discount'), value: `−${formatQuoteMoney(totals.discountAmount, currencySymbol, intlLocale())}`, tone: 'success' as const }]
          : []),
        ...(noTax
          ? []
          : [{
              label: tax('VAT {rate}', 'Sales tax {rate}', { rate: vatExempt || reverseCharge ? t('0% (exempt)') : `${vatRate}%` }),
              value: formatQuoteMoney(totals.vatAmount, currencySymbol, intlLocale()),
            }]),
      ]}
      total={formatQuoteMoney(totals.total, currencySymbol, intlLocale())}
      totalLabel={`${t('Total')}${depositRequired && depositPercentage > 0 ? ` · ${t('{percent}% deposit', { percent: depositPercentage })}` : ''}`}
    />,
    !isEditing && !composerOn
  );

  // ── EDIT MODE RENDER ────────────────────────────────────────
  // iPhone Duo: the wizard's close sits in the system column under the clock
  // (Figma "Closed · Quote / New – 1 Event & lineup").
  // Closing a new quote with something typed in asks to save it as a draft
  // (status DRAFT, listed under Drafts on the home screen and in Quotes).
  // 124: everything the user sets counts (lineup, sets, fee, deposit, terms,
  // tax, options, payment, travel, sound, hotel, the extras' own content), and
  // it is kept on the device until saved or discarded. Decided per field like
  // the editor below: what the form settles by itself (the band's list landing,
  // the roster, a route) moves that field's baseline; what changes during the
  // user's own input, tap or key is the user's.
  // An input, tap or key of the user's is being handled (until its renders are done).
  const userActRef = useRef(false);
  // Listened to for new quotes too (124).
  React.useEffect(() => {
    let held = false;
    let timer: number | undefined;
    const act = () => {
      userActRef.current = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (userActRef.current = held), 0);
    };
    const down = () => ((held = true), act());
    const up = () => ((held = false), act());
    const kinds = ['input', 'change', 'click', 'keydown'] as const;
    for (const k of kinds) document.addEventListener(k, act, true);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    return () => {
      for (const k of kinds) document.removeEventListener(k, act, true);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      window.clearTimeout(timer);
    };
  }, []);
  const draftQuote: Partial<Quote> = {
    clientName, clientEmail, clientPhone, clientCompany, eventName, eventType: eventType as QuoteEventType, eventDate,
    eventTimeStart, eventTimeEnd, guestCount, venueName, venueAddress, venueCity, venueCountry: venueCountryOwn, indoorOutdoor,
    performanceType, setDuration, numberOfSets, musicians: allMusicians, vatExempt,
    ...(customVatRate !== null ? { vatRate: customVatRate } : {}),
    baseFee, travelIncluded, travelFee, travelDistanceKm, travelMode,
    accommodationNeeded, accommodationFee, accommodationMode, accommodationRooms, accommodationNights,
    soundIncluded, soundFee, productionTier, mealsIncluded, mealsFee, mealsMode, customItems,
    discountType, discountValue: discountInput, validityDays, depositRequired, depositPercentage,
    paymentMethods, cancellationPolicy, clientNotes, internalNotes, specialRequests, quoteDescription,
    showBankDetailsOnPdf, includeProposalSummary, quoteOptions, musicianFeesTyped,
    ...(initialData?.gigForBand ? { gigForBand: initialData.gigForBand } : {}),
  };
  // What a new quote also settles by itself: from the band's list, the roster, the venue's route.
  const NEW_SETTLED_BY_FORM = new Set([
    'baseFee', 'musicians', 'performanceType', 'travelIncluded', 'travelFee', 'travelDistanceKm', 'travelMode',
    'soundIncluded', 'soundFee', 'productionTier', 'customItems', 'quoteOptions', 'includeProposalSummary',
    'depositRequired', 'depositPercentage', 'validityDays', 'numberOfSets', 'setDuration',
  ]);
  const newBaselineRef = useRef<Record<string, string> | null>(null);
  const newLastRef = useRef<Record<string, string> | null>(null);
  const newTouchedRef = useRef(new Set<string>());
  const newPricingRef = useRef(pricingSettings);
  let typedDirty = false;
  // An edit keeps the fields changed by the person (the form settles the rest by itself).
  let changedFields: string[] = [];
  {
    const snap: Record<string, string> = {};
    for (const [k, v] of Object.entries(draftQuote)) snap[k] = JSON.stringify(v ?? null);
    const pricingRender = newPricingRef.current !== pricingSettings;
    newPricingRef.current = pricingSettings;
    const base = newBaselineRef.current;
    const last = newLastRef.current;
    if (!base) newBaselineRef.current = { ...snap };
    else if (last) {
      for (const [k, v] of Object.entries(snap)) {
        if (last[k] === v) continue;
        // What only the user sets (a time from the wheel changes with no input event) never moves.
        if (!NEW_SETTLED_BY_FORM.has(k)) continue;
        if (userActRef.current && !pricingRender) newTouchedRef.current.add(k);
        else if (!newTouchedRef.current.has(k)) base[k] = v;
      }
    }
    newLastRef.current = snap;
    const b = newBaselineRef.current!;
    // A draft brought back from the device is unsaved work from the start.
    changedFields = Object.keys(snap).filter((k) => b[k] !== snap[k]);
    typedDirty = !!restored || lineTyped || changedFields.length > 0;
  }

  // Editing a saved quote: Back, X and Cancel ask first when something
  // changed (audit 10 #5: Back went past the editor and dropped the edits).
  // Decided by the values, never by input events (a time wheel changes the
  // time with none). Two groups:
  // - what only the user sets (client, date and times, venue, notes…) is
  //   compared with the quote as it opened;
  // - what the form also settles by itself from the band's pricing (fees,
  //   totals, currency, extras, deposit…) is compared per field: a field the
  //   user changed (in the render of an input, a tap or a key: touched) keeps
  //   the value it opened with as its baseline; a field the form changes on
  //   its own (the pricing arriving, however late, and what follows from it)
  //   moves its baseline along, unless the user touched it.
  const SETTLED_BY_FORM = [
    'currency', 'baseFee', 'musicianCount', 'musicians', 'performanceType',
    'travelIncluded', 'travelFee', 'travelDistanceKm', 'travelMode',
    'accommodationFee', 'mealsFee', 'lightsFee', 'backlineFee',
    'productionTier', 'soundIncluded', 'soundFee', 'customItems', 'quoteOptions',
    'depositAmount', 'depositRequired', 'depositPercentage', 'validityDays', 'validUntil',
    'subtotal', 'discountAmount', 'netAmount', 'vatAmount', 'total', 'totalWithVat',
  ];
  const editBaselineRef = useRef<{ own: string; settled: Record<string, string> } | null>(null);
  const editLastRef = useRef<Record<string, string> | null>(null);
  const editTouchedRef = useRef(new Set<string>());
  const editPricingRef = useRef(pricingSettings);
  const editSnapshot = isEditing
    ? (() => {
        const { createdAt: _c, updatedAt: _u, ...rest } = buildQuoteData() as Record<string, unknown>;
        const own: Record<string, unknown> = {};
        const settled: Record<string, string> = {};
        for (const [k, v] of Object.entries(rest)) {
          if (SETTLED_BY_FORM.includes(k)) settled[k] = JSON.stringify(v ?? null);
          else own[k] = v;
        }
        return { own: JSON.stringify(own), settled };
      })()
    : null;
  if (editSnapshot) {
    const base = editBaselineRef.current;
    const last = editLastRef.current;
    // The band's pricing arrived in this very render: what it changed is the form's.
    const pricingRender = editPricingRef.current !== pricingSettings;
    editPricingRef.current = pricingSettings;
    if (!base) editBaselineRef.current = { own: editSnapshot.own, settled: { ...editSnapshot.settled } };
    else if (last) {
      // Only the fields that changed in this render, by whom it changed them.
      for (const [k, v] of Object.entries(editSnapshot.settled)) {
        if (last[k] === v) continue;
        if (userActRef.current && !pricingRender) editTouchedRef.current.add(k);
        else if (!editTouchedRef.current.has(k)) base.settled[k] = v;
      }
    }
    editLastRef.current = editSnapshot.settled;
  }
  // The fields of this edit: brought back from the device, and changed since.
  const editedNow = [...new Set([...(putBack?.changed ?? []), ...changedFields, ...(validityPicked ? ['validityDays'] : [])])];
  // The same, and what the form shows otherwise than when it opened (what it settles by itself moves along).
  typedFieldsNowRef.current = (form) => {
    const base = editBaselineRef.current;
    if (!base) return new Set(Object.keys(form));
    const opened = JSON.parse(base.own) as Record<string, unknown>;
    const moved = Object.entries(form).filter(([k, v]) => JSON.stringify(v ?? null) !== (k in base.settled ? base.settled[k] : JSON.stringify(opened[k] ?? null)));
    return new Set([...moved.map(([k]) => k), ...editedNow]);
  };
  const editDirty =
    !!editSnapshot &&
    !!editBaselineRef.current &&
    (lineTyped ||
      (putBack
        ? // Brought back from the device: unsaved work from the start, until it says what the saved quote says.
          putBack.shown.length > 0 || editedNow.some((k) => k === 'validityDays' || !same(k, draftQuote[k as keyof Quote], savedQuote?.[k as keyof Quote]))
        : editSnapshot.own !== editBaselineRef.current.own ||
          Object.entries(editSnapshot.settled).some(([k, v]) => editBaselineRef.current!.settled[k] !== v)));
  const editCopy: QuoteEditCopy | undefined = savedQuote && {
    changed: editedNow,
    opened: editedFieldsOf(savedQuote),
    ...(putBack?.shown.length ? { shown: putBack.shown } : {}),
  };
  editCopyRef.current = editCopy;
  const goneText = t('This quote was deleted, or you can no longer change it. Copy what you typed to keep it.');
  const typedHere = gone ? [...(putBack?.shown ?? []), ...typedByPart(draftQuote, editedNow)] : [];
  const copyTyped = async () => {
    try {
      await navigator.clipboard.writeText(typedHere.map((p) => `${partName[p.part]}: ${typedWords(p.typed)}`).join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const goneBanner = gone ? (
    <div role="alert" data-testid="quote-gone" className="rounded-2xl border border-border bg-muted/40 p-4 flex flex-col gap-3 bw-body-md max-h-[40vh] overflow-y-auto">
      <p>{goneText}</p>
      <ul className="flex flex-col gap-1">
        {typedHere.map(({ part, typed }, i) => (
          <li key={i} className="[overflow-wrap:anywhere]">
            <span className="bw-label-md">{partName[part]}</span>
            {typedWords(typed) && <span className="block select-text whitespace-pre-line">{typedWords(typed)}</span>}
          </li>
        ))}
      </ul>
      {copied === false && <p>{t('Couldn’t copy. Select the text and copy it yourself.')}</p>}
    </div>
  ) : null;
  const deviceDraft = useFormDraft<QuoteWizardDraft>(
    draftKey,
    {
      quote: draftQuote, step: 0, packageId: selectedPackageId, feeByHand: baseFeeManuallyEdited, validityPicked, templateTasks: draftTasks,
      travelPlace: travelPlaceRef.current, travelNote, saveAs: saveAsRef.current, line: lineTyped ? customDraft : null, edit: editCopy,
    },
    isEditing ? editDirty : typedDirty,
    undefined,
    true
  );
  deviceDraftRef.current = deviceDraft;
  // One question for every way out (b2 leave guard): X, Cancel, Back, the rail,
  // and any screen that takes over (the tab bar, a notification or push, the
  // Inbox, the menu) through runGuarded, for a new quote and for one opened to
  // edit (from Quotes, or from its gig). A new quote: "Save this quote as a
  // draft?"; an edit: "Save your changes?". Save runs the same save as the
  // form's own button and leaves only once it went through.
  // Review L5: a draft with a date is held for the band (a hold card); one with no date is not.
  const draftHint = eventDate
    ? t('Saved as a draft quote, not sent to the client. Members see only a hold card with the day, time and place. Find it under Drafts on the home screen, in Quotes, and on its day in the calendar.')
    : t('Saved as a draft quote, not sent to the client. With no date yet, the band is told nothing. Find it under Drafts on the home screen and in Quotes.');
  const guard = useLeaveGuard({
    dirty: isEditing ? editDirty : typedDirty,
    onSave: gone ? undefined : () => saveForLeave(),
    saveError: gone ? goneText : pricingMissing ? pricingMissingText : null,
    kind: isEditing ? 'changes' : 'draft',
    title: gone ? undefined : isEditing ? t('Save your changes?') : t('Save this quote as a draft?'),
    body: gone ? undefined : isEditing ? t('You changed this quote. Save to keep the changes, or discard them.') : draftHint,
    // Discarded: nothing comes back next time.
    onDiscard: () => deviceDraft.clear(),
    // Review H1: a Discard from navigation (a notification, the tab bar) closes the wizard too.
    onLeave: onDismiss ?? onClose,
    busy,
  });
  const requestCloseRef = useRef<() => void>(onClose);
  requestCloseRef.current = () => guard.leave(onClose);
  const requestClose = useCallback(() => requestCloseRef.current(), []);
  const requestEditClose = requestClose;
  useLeavesWithList(isEditing, onDismiss ?? onClose, { typed: true });
  useSystemBack(true, () => {
    requestClose();
    return true;
  });

  // The client answered between the opening and the save: nothing is written before the choice.
  const answeredSheet = (
    <BwSheet
      open={!!answeredSince}
      onClose={() => answerSince(false)}
      title={
        answeredSince?.as === 'DECLINED'
          ? t('This quote was declined while you were editing.')
          : t('This quote was accepted while you were editing.')
      }
      closeLabel={t('Cancel')}
      tone="light"
      zIndex={180}
      portal
      footer={
        <div className="flex flex-col gap-2">
          <BottomAction words={answeredSince?.as === 'DECLINED' ? t('Reload') : t('Keep it')} about={answeredSince?.as === 'DECLINED' ? null : t('What the client accepted')} spoken={answeredSince?.as === 'DECLINED' ? t('Reload the quote') : t('Keep what the client accepted')}
            className={TWO_LINES}
            onClick={() => {
              const now = answeredSince!.now;
              deviceDraftRef.current?.store(true);
              answerSince(false);
              // Once the save has ended: this editor is replaced.
              setTimeout(() => onReloadQuote(now), 0);
            }}
           />
          <PillButton
            variant="outline"
            className={TWO_LINES}
            onClick={() => answerSince(true)}
          >
            {answeredSince?.as === 'DECLINED' ? t('Keep editing') : answeredSince?.ask === 'ask' ? t('Ask the client about the change') : t('Save anyway')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-2 bw-body-md">
        {answeredSince?.as === 'ACCEPTED' && (
          <p>{t('Total accepted: {total}', { total: formatQuoteMoney(Number(answeredSince.now.total) || 0, symbolOf(String(answeredSince.now.currency || quoteCurrency)), intlLocale()) })}</p>
        )}
        {answeredSince?.ask && answeredSince.ask !== 'ask' && (
          <p data-testid="quote-nothing-to-ask">
            {answeredSince.ask === 'linkOff'
              ? t('The client’s link is turned off, so you can’t ask them there. If the change matters to them, tell them yourself.')
              : t('The client didn’t accept on their page, so you can’t ask them there. If the change matters to them, tell them yourself.')}
          </p>
        )}
        <p className="text-muted-foreground">
          {answeredSince?.as === 'DECLINED'
            ? t('Your changes aren’t saved yet.')
            : t('Your changes aren’t saved yet. Keep what the client accepted and they wait on this device.')}
        </p>
      </div>
    </BwSheet>
  );

  // Over the client's yes: on every layout, or a save there waits for a question nobody sees.
  const yesSheets = (
    <>
      {answeredSheet}
      <QuoteChangeSheet change={change?.of ?? null} onDone={(outcome) => change?.choose(outcome)} />
    </>
  );

  // Review 12-20 #1: an expired quote about to reach the client.
  const renewSheet = (
    <BwSheet
      open={!!renewAsk}
      onClose={() => setRenewAsk(null)}
      overline={t('Expired')}
      title={t('Renew this quote?')}
      closeLabel={t('Cancel')}
      tone="light"
      zIndex={180}
      portal
      footer={
        <div className="flex flex-col gap-2">
          <PillButton spoken={validityDays === 1 ? t('Renew for {count} day', { count: 1 }) : t('Renew for {count} days', { count: validityDays })}
            onClick={() => {
              renewAnsweredRef.current = true;
              setValidityPicked(true);
              setRenewThen(renewAsk);
              setRenewAsk(null);
            }}
          >
            {t('Renew')}
          </PillButton>
          <PillButton
            variant="outline"
            onClick={() => {
              renewAnsweredRef.current = true;
              const next = renewAsk;
              setRenewAsk(null);
              if (next) handleCreate(next.share, next.send);
            }}
          >
            {t('Keep the old date')}
          </PillButton>
        </div>
      }
    >
      <p className="bw-body-md text-muted-foreground">
        {validityDays === 1
          ? t('This quote expired on {date}. Renew it for {count} day?', {
          date: dateName(new Date(`${validUntilDate}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }),
          count: validityDays,
        })
          : t('This quote expired on {date}. Renew it for {count} days?', {
          date: dateName(new Date(`${validUntilDate}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }),
          count: validityDays,
        })}
      </p>
    </BwSheet>
  );

  const sendPreview = sendPreviewOpen ? (
    <QuoteSendPreview
      open
      onClose={() => setSendPreviewOpen(false)}
      quote={buildQuoteData()}
      bandId={currentBandId ? String(currentBandId) : undefined}
      bandName={selectedBand?.name || 'Band'}
      settings={waitsForPricing ? null : pricingSettings}
      lang={docLang}
      busy={busy}
      pending={travelBusy}
      travelCheck={travelNote === 'check'}
      alsoThatDay={alsoThatDay}
      onSend={() => {
        setSendPreviewOpen(false);
        handleCreate(true, true);
      }}
      onShare={() => {
        setSendPreviewOpen(false);
        handleCreate(true);
      }}
    />
  ) : null;

  if (isEditing) {
    // Leaving without saving is the X at the top (it asks first when something changed).
    const editActions = gone ? (
      <BottomAction words={copied ? t('Copied') : t('Copy')} about={t('What you typed')} spoken={copied ? undefined : t('Copy what you typed')} className={TWO_LINES} icon={copied ? <Check className="w-[18px] h-[18px]" /> : <Copy className="w-[18px] h-[18px]" />} onClick={() => void copyTyped()} />
    ) : (
      // On a narrow phone with a long language they go one above the other, the main one last.
      <div className="flex flex-wrap gap-2">
        <PillButton variant="outline" fullWidth={false} className="px-5 flex-[1_0_auto]" disabled={busy} onClick={() => handleCreate(false)}>
          {t('Save')}
        </PillButton>
        <PillButton spoken={t('Save & share')} className="flex-[8_0_auto] w-auto px-5" icon={<Share2 className="w-[18px] h-[18px]" />} loading={busy} onClick={() => handleCreate(true)}>
          {t('Share')}
        </PillButton>
      </div>
    );
    const editActionsWithNotice = pricingMissing ? (
      <div className="flex flex-col gap-3">
        <div onClick={() => setPricingMissing(false)}>{pricingMissingNotice}</div>
        {editActions}
      </div>
    ) : (
      editActions
    );
    return (
      <motion.div
        data-modal-open="true"
        data-wizard-type="quote"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        style={{ '--wizard-accent': activeAccentColor } as React.CSSProperties}
        className="bw-pane-detail fixed inset-0 z-[100] bg-background text-foreground flex flex-col h-full overflow-hidden"
      >
        <header className="shrink-0 px-4 pb-4 bg-background" style={headerPadTop}>
          <div className="max-w-xl mx-auto w-full flex items-start gap-3">
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <MetaLine className="bw-label-sm text-muted-foreground" text={[t('Editing'), initialData?.quoteNumber || t('Quote'), eventType ? eventTypeLabel(eventType) : null].filter(Boolean).join(' · ')} />
              <h1 className="bw-h1 [overflow-wrap:anywhere]">{getEffectiveTitle()}</h1>
              <span className="bw-body-sm text-muted-foreground">
                {[formattedDateStr, clockRange(eventTimeStart, eventTimeEnd), venueName || t('Venue TBD')].filter(Boolean).join(' · ')}
              </span>
            </div>
            <RailCover pane />
            <HeaderAction pane label={t('Close')} icon={<X />} onClick={requestEditClose} />
          </div>
        </header>
        {(goneBanner || clientAnswerBanner) && (
          <div className="shrink-0 px-4 pb-3">
            <div className="max-w-xl mx-auto w-full">{goneBanner || clientAnswerBanner}</div>
          </div>
        )}

        <AboveButtonHome>
        <PeekingScrollContainer className="flex-1 px-4 pt-2 pb-6 min-h-0">
          <div className="max-w-xl mx-auto w-full">
            {!laptopPose && draftBanner && <div className="mb-4">{draftBanner}</div>}
            {!laptopPose && renderOnePage()}
          </div>
          {!laptopPose && <AboveButtonSlot className="max-w-xl mx-auto w-full pt-6" />}
        </PeekingScrollContainer>

        <div ref={footRef} className="shrink-0">
          <AboveButton>{renderLiveEstimateBar()}</AboveButton>
          <div className="px-4 pt-4 bg-background" style={footerPadBottom}>
            <div className="max-w-xl mx-auto w-full">{!laptopPose && editActionsWithNotice}</div>
          </div>
        </div>
        </AboveButtonHome>
        {/* Laptop pose: the same sections and actions on the Deck. Like the
            new-quote steps (and the gig wizard), the actions stay pinned to
            the Deck's bottom edge above the bar (`.bw-deck-actions`): in the
            flow they scrolled under its pill (Close + profile), and a tap on
            Save & share's left half closed the editor (urgent 12-20). */}
        {renderQuoteDesk(
          <>
            <AboveButtonHome>
            {draftBanner && <div className="mb-4">{draftBanner}</div>}
            {renderOnePage()}
            <AboveButtonSlot />
            <div className="bw-deck-actions sticky bottom-0 z-[1] mt-auto -mx-4 -mb-3 px-4 py-3 bg-background">
              <div ref={deckActionsRef}>{editActionsWithNotice}</div>
            </div>
            </AboveButtonHome>
          </>,
        )}
        {pendingOverlay(laptopPose ? 'screen' : 'pane', laptopPose)}
        {renewSheet}
        {yesSheets}
        {guard.sheet}
      </motion.div>
    );
  }

  // ── TABLET COMPOSER (Figma iPad · 06 "Quote / New") ─────────
  // What is still missing, never in the way: only the day is needed to send. On every layout, above the button that waits.
  const missingLine = !eventDate ? (
    <p role={dateNudge ? 'alert' : undefined} data-testid="quote-date-needed" className={cn('bw-body-sm [text-wrap:balance]', dateNudge ? 'text-foreground' : 'text-muted-foreground')}>
      {t('Pick the date to send it. You can save it as a draft without one.')}
    </p>
  ) : datePassed ? (
    <p role={dateNudge ? 'alert' : undefined} data-testid="quote-date-gone" className={cn('bw-body-sm', dateNudge ? 'text-foreground' : 'text-muted-foreground')}>
      {t('This date has already passed. Change it to send the quote.')}
    </p>
  ) : !clientName.trim() ? (
    <p data-testid="quote-still-missing" className="bw-body-sm text-muted-foreground">{t('Still missing: the client’s name.')}</p>
  ) : null;

  const renderComposer = () => {
    const landscape = composerLayout.landscape;
    const tr = (source: string, vars?: Record<string, string | number>) => translate(docLang, source, vars);
    const docTag = intlLocale(docLang);
    const money = (n: number) => formatQuoteMoney(n, currencySymbol, docTag);
    const canSend = !!eventDate && !datePassed;
    const productionAmount = effectiveSoundFee + effectiveLightsFee + effectiveBacklineFee;
    const docDate = eventDate
      ? dateName(new Date(eventDate + 'T00:00:00'), {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }, docLang)
      : tr('Date TBD');
    const validUntilLabel = dateName(new Date(validUntilDate + 'T00:00:00'), { day: 'numeric', month: 'short' }, docLang);
    const depositAmount = depositRequired ? calculateDepositAmount(totals.total, depositPercentage) : 0;
    const bandInitials = (selectedBand?.name || 'BW')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0]?.toUpperCase())
      .join('');

    const docLines: { label: string; detail?: string; value: string }[] = [
      {
        label: tr('MAIN BAND'),
        detail: [bandSize ? lineupName(bandSize, docLang) : '', `${numberOfSets} × ${setDuration} min`].filter(Boolean).join(' · '),
        value: money(lineupBaseAmount + legacyMomentsTotal),
      },
      ...(productionTier !== 'none'
        ? [{ label: tr('MUSICAL PRODUCTION'), value: productionAmount > 0 ? money(productionAmount) : tr('included') }]
        : []),
      ...customItems.map((it, i) => {
        const n = normalizedCustomItemsForCalc[i];
        const amount = (n?.amount || 0) * (n?.quantity || 1);
        return {
          label: (builtinText(it.name || it.description, docLang) || tr('EXTRA SERVICE')).toUpperCase(),
          detail: (n?.quantity || 1) > 1 ? `× ${n?.quantity}` : undefined,
          value: amount > 0 ? money(amount) : tr('included'),
        };
      }),
      ...(effectiveTravelFee > 0
        ? [
            {
              label: tr('TRAVEL & LOGISTICS'),
              detail: travelDistanceKm ? tr('{distance} round trip', { distance: formatDistance(travelDistanceKm * 2) }) : undefined,
              value: money(effectiveTravelFee),
            },
          ]
        : []),
      ...(effectiveAccommodationFee > 0 ? [{ label: tr('ACCOMMODATION'), value: money(effectiveAccommodationFee) }] : []),
      ...(effectiveMealsFee > 0 ? [{ label: tr('CATERING / MEALS'), value: money(effectiveMealsFee) }] : []),
    ];
    // The same tax line the client gets in the PDF (quoteTax.ts): "Sales tax
    // (exempt)" for a US band, none at all when there is nothing to say.
    // Until the band's country is known, the neutral word (the total still holds the tax, so
    // the row stays: it would guess VAT).
    const vatLabel = taxKnown
      ? quoteTaxLabel(docLang, { vatExempt, reverseCharge, vatRate, currency: quoteCurrency }, bandCountry)
      : quoteTaxNeutralLabel(docLang, { vatExempt, reverseCharge, vatRate });

    const paper = (
      <article
        lang={docLang}
        aria-label={t('Quote preview')}
        className="rounded-[20px] bg-white text-black p-5 flex flex-col gap-3 min-w-0"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="w-9 h-9 rounded-[10px] bg-black text-[var(--accent-gig)] flex items-center justify-center bw-label-sm shrink-0">
            {bandInitials}
          </span>
          <span className="flex flex-col items-end gap-0.5 min-w-0">
            <span className="bw-label-xs text-black/60">{tr('Event Quote')}</span>
            <span className="bw-label-sm truncate">{initialData?.quoteNumber || '—'}</span>
          </span>
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <h3 className="bw-h1 [overflow-wrap:anywhere]">{getEffectiveTitle()}</h3>
          <p className="bw-body-sm text-black/60 [overflow-wrap:anywhere]">
            {[clientCompany.trim() || clientName.trim() || tr('Client TBD'), venueName.trim(), docDate].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex flex-col">
          {docLines.map((l, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3 py-2 border-t border-black/10 min-w-0">
              <span className="bw-body-sm min-w-0">
                <span className="font-semibold">{l.label}</span>
                {l.detail ? <span className="text-black/60"> · {l.detail}</span> : null}
              </span>
              <span className="bw-body-sm tabular-nums shrink-0">{l.value}</span>
            </div>
          ))}
          {totals.discountAmount > 0 && (
            <div className="flex items-baseline justify-between gap-3 py-2 border-t border-black/10">
              <span className="bw-body-sm text-black/60 min-w-0">
                {tr('Package Discount Applied ({amount})', {
                  amount: discountType === 'percentage' ? `${discountValue}%` : money(totals.discountAmount),
                })}
              </span>
              <span className="bw-body-sm tabular-nums shrink-0">−{money(totals.discountAmount)}</span>
            </div>
          )}
          {vatLabel && (
            <div className="flex items-baseline justify-between gap-3 py-2 border-t border-black/10">
              <span className="bw-body-sm text-black/60">{vatLabel}</span>
              <span className="bw-body-sm tabular-nums text-black/60 shrink-0">{money(totals.vatAmount)}</span>
            </div>
          )}
        </div>
        <div
          className="rounded-[14px] bg-black text-[var(--accent-gig)] px-4 py-3 flex items-center justify-between gap-3"
          style={{ '--dot-off': 'rgba(255,255,255,0.12)' } as React.CSSProperties}
        >
          <span className="bw-label-xs text-white">{tr('TOTAL:')}</span>
          <DotText text={money(totals.total)} size={22} showGrid label={money(totals.total)} />
        </div>
        <p className="bw-label-xs text-black/60 [overflow-wrap:anywhere]">
          {[
            depositRequired && depositPercentage > 0
              ? `${tr('Advance Deposit ({percent}%)', { percent: depositPercentage })} · ${money(depositAmount)}`
              : null,
            `${tr('Validity:')} ${validUntilLabel}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </article>
    );

    const preview = (
      <ComposerPreview
        label={t('PDF')}
        caption={t('As the client sees it')}
        className={cn(landscape && 'sticky top-0 min-h-[min(720px,calc(100dvh-140px))]')}
        footer={
          // Figma iPad · 06: Share (PDF, link, any channel) and Send quote
          // (the client's link by email, straight away). Both save first.
          <div className="flex flex-col gap-3">
          {missingLine}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-3">
            <PillButton
              size="lg"
              variant="outline"
              icon={<Share2 className="w-5 h-5" />}
              disabled={!canSend || busy}
              onClick={() => handleCreate(true)}
            >
              {t('Share')}
            </PillButton>
            <PillButton spoken={t('Preview & send')}
              size="lg"
              icon={<Send className="w-5 h-5" />}
              loading={busy}
              onClick={askSendPreview}
              style={{ backgroundColor: 'var(--accent-gig)', color: 'var(--accent-gig-fg)' }}
            >
              {t('Preview')}
            </PillButton>
          </div>
          </div>
        }
      >
        {paper}
        <DocLanguagePicker
          value={docLang}
          onChange={l => {
            docLangPicked.current = true;
            rememberDocLanguage(docClientKey, l);
            setDocLang(l);
          }}
        />
        {!isEditing && holdsDate && (
          <span className="bw-body-sm text-muted-foreground">{t('Members are asked to keep the date free. They see only the day, time and place, not the client or the fee.')}</span>
        )}
      </ComposerPreview>
    );

    return (
      <>
        <ComposerShell
          kind="quote"
          title={t('New quote')}
          subline={[t('Draft'), selectedBand?.name].filter(Boolean).join(' · ')}
          closeLabel={t('Close')}
          onClose={requestClose}
          onSaveDraft={() => handleCreate(false)}
          accent="var(--accent-gig)"
          accentFg="var(--accent-gig-fg)"
        >
          {draftBanner && <div className="mb-4">{draftBanner}</div>}
          <div className="grid grid-cols-2 gap-6 items-start">
            <div className="flex flex-col gap-6 min-w-0">
              {renderFormRows()}
              {renderMoreTools()}
            </div>
            <div className="min-w-0 sticky top-0">{preview}</div>
          </div>
        </ComposerShell>
        {quoteDesk}
        {pricingMissingBanner}
        {pendingOverlay('screen')}
        {sendPreview}
        {renewSheet}
        {yesSheets}
        {guard.sheet}
      </>
    );
  };

  // ── CREATION MODE RENDER (3-ZONE SHELL) ─────────────────────
  if (composerOn) return renderComposer();
  const stepBody = (
    <>
      {draftBanner && <div className="mb-4">{draftBanner}</div>}
      {renderOnePage()}
    </>
  );
  const stepActions = (
    <div className="flex flex-col gap-3">
      {missingLine && <AboveButton stay={dateNudge && (!eventDate || datePassed)}>{missingLine}</AboveButton>}
      <div className={cn(laptopPose && 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] gap-3')}>
        {/* In the laptop pose the header with Save draft is under the quote's preview. */}
        {laptopPose && (
          <AboveButton>
            <PillButton variant="outline" className="min-w-0" disabled={busy} onClick={() => handleCreate(false)}>
              {t('Save draft')}
            </PillButton>
          </AboveButton>
        )}
        <BottomAction words={t('Preview')} spoken={t('Preview & send')} icon={<Eye className="w-5 h-5" />} loading={busy} onClick={askSendPreview} />
      </div>
    </div>
  );
  // The wizard (phone, Duo): the notice sits right above the buttons just pressed, in the
  // flow, so it never covers the header, never crosses the open Duo's fold, and stays on
  // the screen with the buttons in the laptop pose.
  const stepActionsWithNotice = pricingMissing ? (
    <div className="flex flex-col gap-3">
      <div onClick={() => setPricingMissing(false)}>{pricingMissingNotice}</div>
      {stepActions}
    </div>
  ) : (
    stepActions
  );
  return (
    <motion.div
      data-modal-open="true"
      data-wizard-type="quote"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      style={{ '--wizard-accent': activeAccentColor } as React.CSSProperties}
      className="bw-pane-detail fixed inset-0 z-[100] bg-background text-foreground flex flex-col h-full overflow-hidden"
    >
      {/* Header: back · title · Save draft */}
      <header className="shrink-0 px-4 pb-3 bg-background" style={headerPadTop}>
        <div className="max-w-xl mx-auto w-full flex flex-col gap-3">
          {/* Review L3: when Save draft leaves the title no room (a small phone, a longer language), it goes on its own line. */}
          <div ref={titleBar.row} className={cn('flex items-center gap-3 min-h-11', titleBar.below && 'flex-wrap justify-between')}>
            <NavBackButton pane onClick={requestClose} />
            <h1 data-testid="quote-wizard-title" className={cn('min-w-0 bw-h2', titleBar.below ? 'order-last basis-full' : 'flex-1 truncate')}>
              {formBand && <span className="block bw-label-sm text-muted-foreground truncate" data-testid="form-band">{formBand}</span>}
              <span ref={titleBar.text} className="whitespace-nowrap">{t('New quote')}</span>
            </h1>
            {/* 157: Save draft on every step and screen, as on the tablet and computer. */}
            <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" loading={busy} onClick={() => handleCreate(false)}>
              {t('Save draft')}
            </PillButton>
          </div>
        </div>
      </header>

      {/* Scrollable body (on the Deck in Laptop pose, see renderQuoteDesk) */}
      <AboveButtonHome>
      <PeekingScrollContainer className="flex-1 px-4 pt-2 pb-6 min-h-0">
        <div className="max-w-xl mx-auto w-full">{!laptopPose && stepBody}</div>
        {!laptopPose && <AboveButtonSlot className="max-w-xl mx-auto w-full pt-6" />}
      </PeekingScrollContainer>

      {/* Footer: the total, always in sight, and the one main action. */}
      <div ref={footRef} className="shrink-0 bg-background">
        <AboveButton>{renderLiveEstimateBar()}</AboveButton>
        <div className="px-4 pt-3" style={footerPadBottom}>
          <div className="max-w-xl mx-auto w-full">{!laptopPose && stepActionsWithNotice}</div>
        </div>
      </div>
      </AboveButtonHome>
      {renderQuoteDesk(
        <>
          <AboveButtonHome>
          {stepBody}
          <AboveButtonSlot />
          {/* Like the gig wizard's, the actions stay in reach on the Deck,
              pinned to its bottom edge above the bar (`.bw-deck-actions`). */}
          <div className="bw-deck-actions sticky bottom-0 z-[1] mt-auto -mx-4 -mb-3 px-4 py-3 bg-background">
            <div ref={deckActionsRef}>{stepActionsWithNotice}</div>
          </div>
          </AboveButtonHome>
        </>,
      )}
      {pendingOverlay(laptopPose ? 'screen' : 'pane', laptopPose)}
      {sendPreview}
      {renewSheet}
      {yesSheets}
      {guard.sheet}
    </motion.div>
  );
};
