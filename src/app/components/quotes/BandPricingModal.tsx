import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AboveButton, AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { createPortal } from 'react-dom';
import { stageUnitsFor, withStageUnits, type StageUnits } from '@/lib/stageUnits';
import { useSystemBack } from '@/lib/backStack';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Plus,
  Minus,
  Trash2,
  RotateCcw,
  MapPin,
  Upload,
  Image,
  Edit3,
  FileSignature,
  ChevronDown,
  AlertTriangle,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { Toggle } from '@/app/components/bw';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { DotAmount } from '@/app/components/strong/DotAmount';
import { BwSheet, IconButton, FoldColumn, ScreenHeader } from '@/app/components/bw/Screen';
import { ConfirmSheet, FormSheet } from '@/app/components/bw/Sheets';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { useBand } from '@/lib/BandContext';
import { getBandBrandingDetails, updateBand } from '@/lib/services/bands';
import { CURRENCIES, COUNTRY_TAX_PRESETS, countryName, currencySymbol as symbolFor, findCountryPreset, type CurrencyCode } from '@/lib/currency';
import type { PerformanceType } from '@/app/data/quotes';
import {
  DEFAULT_BAND_PRICING,
  DEFAULT_QUOTE_DISCLAIMER,
  bankRegionOf,
  type BankRegion,
  WEDDING_SERVICE_PRESETS,
  CLUB_ROCK_SERVICE_PRESETS,
  CORPORATE_JAZZ_PRESETS,
  getBandPricing,
  changedPricingKeys,
  isCachedPricing,
  isFallbackPricing,
  isNeverSavedPricing,
  PricesNotReadError,
  resetRatesAndServices,
  ratesNeverSet,
  saveBandPricingChanges,
  startingTax,
  uploadBandBrandingAsset,
  calculateSmartQuote,
  calculateTravelFeeFromSettings,
  hasBankAccount,
  type BandPricingSettings,
  type CustomService,
  type CustomServiceCategory,
  type CustomServiceUnit,
  type LineupPackagePreset,
  type TravelCalcMode,
  type BandMarkupType,
  usualLineupSize,
} from '@/lib/services/pricing';
import { ONLINE_DEPOSITS_ENABLED } from '@/lib/services/pricing';
import { safePaymentUrl } from '@/lib/quoteBalance';
import { quoteTaxCountry, quoteTaxNeutralText, quoteTaxText } from '@/lib/quoteTax';
import { t, useT, intlLocale } from '@/lib/i18n';
import { builtinText } from '@/lib/i18n/builtins';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useSaveAction } from '@/lib/saveAction';
import { UserError, userMessage } from '@/lib/userError';
import { brandingImageError } from '@/lib/brandingImageError';

export type PricingModalTabType = 'branding' | 'rates' | 'production' | 'services' | 'commercial';

interface BandPricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  bandId?: string;
  initialTab?: PricingModalTabType;
  onSaved?: (settings: BandPricingSettings) => void;
  /** Name, tagline and logo are edited in one place, the band's details: this opens them. */
  onEditBandDetails?: () => void;
}

type TabType = PricingModalTabType;
const TAB_ORDER: TabType[] = ['rates', 'services', 'production', 'commercial', 'branding'];

// 132: older twins kept in step with a field on screen (one change, not two).
const TWIN_KEYS = new Set(['core_members_chosen', 'core_member_rate', 'margin_divisor', 'session_musician_rate', 'band_origin_lat', 'band_origin_lng']);
// 133: where a key changed elsewhere is shown, to name it in "Compare".
const RATES_KEYS = new Set([
  'pricing_mode', 'base_musician_rate', 'use_roster_member_fees', 'enable_external_sub_rate', 'external_sub_rate',
  'lineup_packages', 'core_members_count', 'core_members_chosen', 'core_member_rate', 'session_musician_rate', 'ceremony_musician_fee',
  'cocktail_musician_fee', 'dj_hourly_rate', 'band_markup_type', 'band_markup_value', 'margin_divisor',
]);
const COMMERCIAL_KEYS = new Set([
  'currency', 'country', 'seasonal_pricing_enabled', 'peak_season_multiplier', 'low_season_multiplier',
  'mid_season_multiplier', 'rounding_step', 'peak_months', 'off_peak_months', 'default_vat_rate',
  'default_deposit_rate', 'default_validity_days',
]);
const tabOfKey = (key: string): PricingModalTabType =>
  RATES_KEYS.has(key)
    ? 'rates'
    : COMMERCIAL_KEYS.has(key)
      ? 'commercial'
      : key === 'custom_services'
        ? 'services'
        : /^(band_origin_|travel_|free_travel_|default_travel_|default_production_|production_)/.test(key)
          ? 'production'
          : 'branding';

// The price list's copy of the band's details: shown from the band when empty.
const BAND_DETAIL_KEYS = ['band_logo_url', 'band_origin_address'] as const;
type BandDetailKey = (typeof BAND_DETAIL_KEYS)[number];

import { formatDistance, fromUnit, ratePerKm, ratePerUnit, toUnit, unitSingular, useDistanceUnit, type DistanceUnit } from '@/lib/units';
import { BrandColorPicker } from './BrandColorPicker';
import { BandRiderScreen } from '@/app/components/event/rider/BandRider';
import { useOptionalAuth } from '@/lib/AuthContext';
import { SelectPill } from '@/app/components/bw/SelectPill';
import { pickerAccept } from '@/lib/filePick';
import { tickWords } from '@/lib/tickWords';

const UNIT_LABELS: Record<CustomServiceUnit, string> = {
  flat: 'Flat Fee',
  per_person: 'Per Musician',
  per_hour: 'Per Hour',
  per_km: 'Per KM',
};
/** Service unit label in the chosen distance unit ("Per mile"). */
const unitLabel = (u: CustomServiceUnit, d: DistanceUnit) =>
  u === 'per_km'
    ? d === 'mi' ? t('Per mile') : t('Per km')
    : u === 'per_person' ? t('Per Musician') : u === 'per_hour' ? t('Per Hour') : t('Flat Fee');
/** Prices charged per distance are stored per km and shown per chosen unit. */
const shownPrice = (srv: { price: number; unit: CustomServiceUnit }, d: DistanceUnit) =>
  srv.unit === 'per_km' ? ratePerUnit(srv.price, d) : srv.price;

const categoryLabel = (c: CustomServiceCategory): string | undefined =>
  c === 'performance'
    ? t('Performance')
    : c === 'production'
      ? t('Production & AV')
      : c === 'logistics'
        ? t('Logistics')
        : c === 'custom'
          ? t('Custom Add-on')
          : undefined;

const inferPerformanceTypeFromCount = (count: number): PerformanceType => {
  if (count <= 1) return 'solo';
  if (count === 2) return 'duo';
  if (count === 3) return 'trio';
  return 'full_band';
};

/* The parts of the page's folds (2.0): plain rows on the fold's card, no card in a card. */

/** A part of a fold: its name small, a line only where it explains, then its rows. */
const Section: React.FC<{ title: string; hint?: React.ReactNode; action?: React.ReactNode; spot?: string; children: React.ReactNode }> = ({
  title,
  hint,
  action,
  spot,
  children,
}) => (
  <section data-pricing-part={spot} className="flex flex-col gap-3 pt-5 border-t border-border first:pt-0 first:border-t-0">
    <div data-large-stack className="flex items-end justify-between gap-3">
      <div className="flex flex-col gap-1 min-w-0">
        <h4 className="bw-whole-words bw-label-md text-foreground [overflow-wrap:anywhere]">{title}</h4>
        {hint && <p className="bw-body-sm text-muted-foreground">{hint}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
    {children}
  </section>
);

/** Rows that belong together, one under the other. */
const Group: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <div className={cn('flex flex-col gap-2', className)}>{children}</div>
);

/** One setting: its name and a line on the left, its control on the right (under it, where there's no room). */
const SettingRow: React.FC<{
  label: React.ReactNode;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}> = ({ label, hint, children, onClick, className }) => (
  <div data-large-stack onClick={onClick} className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 py-1 min-h-11', onClick && 'cursor-pointer', className)}>
    <div className="flex-1 basis-[140px] flex flex-col gap-1 min-w-0">
      <span className="bw-body-lg text-foreground [overflow-wrap:anywhere]">{label}</span>
      {hint && <span className="bw-body-sm text-muted-foreground">{hint}</span>}
    </div>
    {children && <div className="shrink-0 ml-auto">{children}</div>}
  </div>
);

/** Card row with a Figma Toggle; the whole row toggles. */
const ToggleRow: React.FC<{ label: React.ReactNode; hint?: React.ReactNode; checked: boolean; onToggle: () => void }> = ({
  label,
  hint,
  checked,
  onToggle,
}) => (
  <SettingRow label={label} hint={hint} onClick={onToggle}>
    <Toggle
      checked={checked}
      onCheckedChange={onToggle}
      onClick={(e) => e.stopPropagation()}
      aria-label={typeof label === 'string' ? label : undefined}
    />
  </SettingRow>
);

/** Numeric pill input with an optional prefix (currency / ±) and suffix (%, km, days). */
interface NumberPillProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'> {
  label: string;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  /** lg = 52pt full width (Figma Input) · md = 44pt compact (inside rows). */
  size?: 'lg' | 'md';
}
const NumberPill: React.FC<NumberPillProps> = ({ label, prefix, suffix, size = 'md', className, ...rest }) => (
  <label
    className={cn(
      'flex items-center gap-1.5 rounded-full bg-field border border-border px-4 text-foreground',
      'focus-within:border-2 focus-within:border-foreground transition-[border-color]',
      size === 'lg' ? 'h-[52px] w-full' : 'h-11 w-32',
      className,
    )}
  >
    <span className="sr-only">{label}</span>
    {prefix != null && <span className="bw-body-md text-muted-foreground shrink-0">{prefix}</span>}
    <input
      type="number"
      className={cn(
        'flex-1 min-w-0 w-full bg-transparent outline-none bw-body-lg tabular-nums',
        size === 'lg' ? 'text-left' : 'text-right',
      )}
      {...rest}
    />
    {suffix != null && <span className="bw-label-sm text-muted-foreground shrink-0">{suffix}</span>}
  </label>
);

/** Figma stepper: Outline "−", Value/MD number, Filled "+". */
const Stepper: React.FC<{ value: React.ReactNode; label: string; onDec: () => void; onInc: () => void }> = ({
  value,
  label,
  onDec,
  onInc,
}) => (
  <div className="flex items-center gap-3">
    <IconButton size="sm" label={t('Decrease {label}', { label })} icon={<Minus />} onClick={onDec} />
    <span className="bw-value-md min-w-8 text-center tabular-nums">{value}</span>
    <IconButton size="sm" variant="filled" label={t('Increase {label}', { label })} icon={<Plus />} onClick={onInc} />
  </div>
);

/** One of a few, side by side. */
const Segmented = <T extends string>({
  options,
  onSelect,
  label,
}: {
  options: { id: T; label: string; active: boolean }[];
  onSelect: (id: T) => void;
  label: string;
}) => (
  <div role="radiogroup" aria-label={label} className="flex gap-1 p-1 rounded-[26px] bg-foreground/[0.06]">
    {options.map((opt) => (
      <button
        key={opt.id}
        type="button"
        role="radio"
        aria-checked={opt.active}
        onClick={() => onSelect(opt.id)}
        className={cn(
          'flex-1 min-w-0 min-h-11 px-2 py-2 rounded-full bw-button-sm leading-tight text-center transition-colors',
          opt.active ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-foreground',
        )}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

/** Round check: on the band's quotes, or not (packages, services). */
const CheckDot: React.FC<{ checked: boolean; onClick: () => void; label: string }> = ({ checked, onClick, label }) => (
  <button type="button" role="checkbox" aria-checked={checked} aria-label={label} title={label} onClick={onClick} className="-m-2.5 p-2.5 shrink-0">
    <span
      className={cn(
        'w-6 h-6 rounded-full flex items-center justify-center transition-colors',
        checked ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border-[1.5px] border-foreground/30 text-transparent',
      )}
    >
      <Check className="w-3.5 h-3.5" />
    </span>
  </button>
);

export const BandPricingModal: React.FC<BandPricingModalProps> = ({
  isOpen,
  onClose,
  bandId = 'default',
  initialTab = 'rates',
  onSaved,
  onEditBandDetails,
}) => {
  const t = useT();
  const laptop = useLaptopPose();
  const { isAdmin, selectedBand, refreshBands } = useBand();
  const authUserId = useOptionalAuth()?.user?.id;
  const effectiveBandId = bandId !== 'default' ? bandId : (selectedBand?.id || 'default');

  const [settings, setSettings] = useState<BandPricingSettings>(DEFAULT_BAND_PRICING);
  // Each part folds to one row with what it holds now; the one asked for is open. Several can be open at once.
  const [openParts, setOpenParts] = useState<TabType[]>([initialTab]);
  const isPartOpen = (id: TabType) => openParts.includes(id);
  const setPart = (id: TabType, on: boolean) => setOpenParts((now) => (on ? [...now.filter((x) => x !== id), id] : now.filter((x) => x !== id)));
  /** Opened from elsewhere on the page (or asked for as it opens): that part, at its top. */
  const pageRef = useRef<HTMLDivElement | null>(null);
  const showPart = (id: TabType, part?: string) => {
    setPart(id, true);
    window.requestAnimationFrame(() => {
      const el = pageRef.current?.querySelector<HTMLElement>(part ? `[data-pricing-part="${part}"]` : `[data-testid="pricing-${id}"]`);
      el?.scrollIntoView?.({ block: 'start' });
    });
  };
  const [confirmingReset, setConfirmingReset] = useState(false);
  // The band's own prices: until they are read nothing can be saved, so the app's
  // defaults never replace them (12-20, case 130). Try again reads them again.
  const [pricesLoad, setPricesLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [pricesAttempt, setPricesAttempt] = useState(0);
  const pricesReady = pricesLoad === 'ready';
  // Save read the band's prices again and couldn't: nothing written, the edits stay here.
  const [savePricesFailed, setSavePricesFailed] = useState(false);
  // The settings as read, before any edit: Save writes only what differs from them.
  const loadedPricesRef = useRef<BandPricingSettings | null>(null);
  const [presetFeedback, setPresetFeedback] = useState<string | null>(null);
  const [isSubRateOpen, setIsSubRateOpen] = useState(false);
  // Stage units (src/lib/stageUnits.ts): the band's, until an admin picks here; saved in bands.settings.
  const [stageUnitsPick, setStageUnitsPick] = useState<StageUnits | null>(null);
  // The band rider (plan R6) opens over these settings and comes back to them.
  const [bandRiderOpen, setBandRiderOpen] = useState(false);
  const bandLineup = useMemo(
    () =>
      (selectedBand?.members ?? [])
        .filter((m) => m.is_active !== false)
        .map((m) => ({ id: m.user_id as string | undefined, name: m.stage_name || m.profile?.full_name || '', instrument: m.instrument || m.profile?.instrument || null }))
        .filter((m) => m.name),
    [selectedBand?.members],
  );
  const stageUnits: StageUnits = stageUnitsPick ?? stageUnitsFor({ ...(selectedBand ?? {}), country: settings.country });

  // Branding & Signature state
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [signatureMode, setSignatureMode] = useState<'upload' | 'draw'>('upload');
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawingSig, setIsDrawingSig] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);
  // 134: the signature picture couldn't be used: why, under its button.
  const [sigError, setSigError] = useState<string | null>(null);
  // 133: the prices were changed elsewhere while edits are on screen (kept): the new read.
  const [elsewhere, setElsewhere] = useState<{ res: BandPricingSettings; keys: string[] } | null>(null);
  const [comparing, setComparing] = useState(false);
  // 135: the band's own home address / stage units still to write (the price list is saved).
  const pendingBandRef = useRef<{ home?: string; units?: StageUnits }>({});
  const [bandSyncFailed, setBandSyncFailed] = useState<{ home: boolean; units: boolean } | null>(null);

  // New service form state
  const [newServiceName, setNewServiceName] = useState('');
  const [newServicePrice, setNewServicePrice] = useState('');
  const [newServiceCategory, setNewServiceCategory] = useState<CustomServiceCategory>('performance');
  const [newServiceUnit, setNewServiceUnit] = useState<CustomServiceUnit>('flat');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [showAddService, setShowAddService] = useState(false);
  // 12-20 #137: a service of the list, open to change everything (its description too).
  const [serviceEdit, setServiceEdit] = useState<{
    id: string;
    name: string;
    description: string;
    price: string;
    unit: CustomServiceUnit;
    category: CustomServiceCategory;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setOpenParts([initialTab]);
  }, [isOpen, initialTab]);
  // Not the first part: in view once the prices are here.
  useEffect(() => {
    if (!isOpen || !pricesReady || initialTab === TAB_ORDER[0]) return;
    const id = window.requestAnimationFrame(() => pageRef.current?.querySelector<HTMLElement>(`[data-testid="pricing-${initialTab}"]`)?.scrollIntoView?.({ block: 'start' }));
    return () => window.cancelAnimationFrame(id);
  }, [isOpen, pricesReady, initialTab]);

  // First setup only (the band's price list was never saved): the form fills an empty logo and
  // home base from the band's details, and Save writes them where the prices are still empty.
  // A saved price list shows its own values: an empty one may have been cleared on purpose, so
  // the band's home base is only a hint in the field. Save compares with this same object, so
  // only what was changed here is written. A key the user touched in this sheet is never filled.
  const touchedBandKeysRef = useRef<Set<BandDetailKey>>(new Set());
  // First setup: the keys the prices had empty, to fill at Save with the band's details then.
  const emptyInPricesRef = useRef<BandDetailKey[]>([]);
  // Nobody has set this band's rates yet (asked of the answer itself: a copy doesn't know).
  const ratesUnsetRef = useRef(false);
  const withBandDetails = (res: BandPricingSettings, firstSetup: boolean): BandPricingSettings => {
    const fromBand = (key: BandDetailKey, value: string | null | undefined) =>
      res[key] || (firstSetup && !touchedBandKeysRef.current.has(key) ? value || '' : '');
    return {
      ...res,
      band_logo_url: fromBand('band_logo_url', selectedBand?.logo_url),
      band_origin_address: fromBand('band_origin_address', selectedBand?.home_base_address),
    };
  };
  const showPrices = (res: BandPricingSettings) => {
    const firstSetup = isNeverSavedPricing(res);
    ratesUnsetRef.current = ratesNeverSet(res);
    const shown = withBandDetails(res, firstSetup);
    emptyInPricesRef.current = firstSetup ? BAND_DETAIL_KEYS.filter((key) => !res[key]) : [];
    loadedPricesRef.current = shown;
    setSettings(shown);
  };
  // Touched, not only changed: typed into and put back still counts.
  useEffect(() => {
    const base = loadedPricesRef.current;
    if (pricesLoad !== 'ready' || !base) return;
    for (const key of BAND_DETAIL_KEYS) if (settings[key] !== base[key]) touchedBandKeysRef.current.add(key);
  }, [pricesLoad, settings.band_logo_url, settings.band_origin_address]);

  // The band whose prices this sheet has read since it opened: a later read (after a save,
  // or the band's details changing) keeps the form on screen instead of "Loading".
  const pricesReadForRef = useRef<string | null>(null);
  // What is on screen now, for a later read to tell whether the admin is typing.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // M-2: counted up by every save; a read answers only if no save started or ended since it began.
  const readGenRef = useRef(0);
  // 133 (review M1): another admin may save the prices alone (no band detail changes):
  // the sheet reads them again when this window comes back.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (!isOpen) return;
    const back = () => {
      if (document.visibilityState === 'hidden') return;
      if (pricesReadForRef.current) setFocusTick((n) => n + 1);
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen || !effectiveBandId) {
      pricesReadForRef.current = null;
      touchedBandKeysRef.current = new Set();
      setPricesLoad('loading');
      setSavePricesFailed(false);
      setElsewhere(null);
      setComparing(false);
      setSigError(null);
      setBandSyncFailed(null);
      pendingBandRef.current = {};
      return;
    }
    let current = true;
    const reread = pricesReadForRef.current === effectiveBandId;
    const readGen = readGenRef.current;
    if (!reread) {
      touchedBandKeysRef.current = new Set();
      setPricesLoad('loading');
      setSavePricesFailed(false);
    }
    getBandPricing(effectiveBandId)
      .then((res) => {
        if (!current) return;
        // M-2: a save came in between: this answer is older than what was saved.
        if (reread && readGen !== readGenRef.current) return;
        // The app's defaults answered in place of the band's prices (offline, no copy
        // here): nothing to show or save. Prices already read stay as they are.
        if (isFallbackPricing(res)) {
          if (!reread) setPricesLoad('failed');
          return;
        }
        // A later read that only found this device's copy keeps what is on screen.
        if (reread && isCachedPricing(res)) return;
        // A later read in the background (the band's details changed) never replaces what
        // the admin is typing: unsaved edits stay, and Save still writes only those.
        const base = loadedPricesRef.current;
        if (reread && base && Object.keys(changedPricingKeys(base, settingsRef.current)).length > 0) {
          // 133: and says so when the prices did change there, with Compare.
          const keys = Object.keys(changedPricingKeys(base, withBandDetails(res, isNeverSavedPricing(res))));
          if (keys.length > 0) setElsewhere({ res, keys });
          return;
        }
        setElsewhere(null);
        setComparing(false);
        pricesReadForRef.current = effectiveBandId;
        showPrices(res);
        // L-3: a re-read keeps the sub-rate section as the admin left it.
        if (!reread) setIsSubRateOpen(Boolean(res.enable_external_sub_rate));
        setPricesLoad('ready');
      })
      .catch(() => {
        if (current && !reread) setPricesLoad('failed');
      });
    // L-3: a re-read must not close the reset confirmation.
    if (!reread) setConfirmingReset(false);
    return () => {
      current = false;
    };
  }, [isOpen, effectiveBandId, pricesAttempt, focusTick, selectedBand?.name, selectedBand?.description, selectedBand?.logo_url, selectedBand?.home_base_address]);

  const currencySymbol = symbolFor(settings.currency);
  const distanceUnit = useDistanceUnit();
  const countryPreset = findCountryPreset(settings.country);
  // The sample's tax word: sales tax in the US, VAT elsewhere, a neutral "Tax" while
  // no country is known (dollar bands read as US); no tax, just the total (12-15).
  const sampleTaxRate = Number(settings.default_vat_rate) || 0;
  const sampleTax =
    sampleTaxRate <= 0
      ? ''
      : quoteTaxCountry(settings.country, settings.currency)
        ? quoteTaxText(t, { vatRate: sampleTaxRate, currency: settings.currency }, settings.country)
        : quoteTaxNeutralText(t, { vatRate: sampleTaxRate });

  const handleSignatureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSignature(true);
    setSigError(null);
    try {
      const url = await uploadBandBrandingAsset(effectiveBandId, file, 'signature');
      setSettings((prev) => ({ ...prev, signature_url: url }));
    } catch (err) {
      // 134: the old signature stays; the reason shows under the button.
      setSigError(brandingImageError(err, t('The signature was not uploaded')));
    } finally {
      setUploadingSignature(false);
      e.target.value = '';
    }
  };

  const getCanvasPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const startSigDraw = (clientX: number, clientY: number) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(canvas, clientX, clientY);
    setIsDrawingSig(true);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const moveSigDraw = (clientX: number, clientY: number) => {
    if (!isDrawingSig) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(canvas, clientX, clientY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endSigDraw = () => {
    if (!isDrawingSig) return;
    setIsDrawingSig(false);
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    setSettings((prev) => ({ ...prev, signature_url: dataUrl }));
  };

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSettings((prev) => ({ ...prev, signature_url: '' }));
  };

  const activeFullPackage = useMemo(() => {
    const active = (settings.lineup_packages || []).filter((p) => p.is_active);
    return (
      active.find((p) => p.performanceType === 'full_band') ||
      active[active.length - 1] ||
      settings.lineup_packages?.[0]
    );
  }, [settings.lineup_packages]);

  const lineupSize = usualLineupSize(settings, bandLineup.length);
  const sampleMusiciansCount =
    settings.pricing_mode === 'flat_packages'
      ? activeFullPackage?.musiciansCount || lineupSize
      : lineupSize;

  // Live quote benchmark calculation (80 km one-way trip, standard PA)
  const sampleQuote = useMemo(() => {
    return calculateSmartQuote(
      {
        musiciansCount: sampleMusiciansCount,
        performanceType:
          settings.pricing_mode === 'flat_packages'
            ? activeFullPackage?.performanceType || 'full_band'
            : 'full_band',
        distanceKm: 80,
        productionTier:
          settings.default_production_mode === 'client_provided' ||
          settings.default_production_mode === 'none'
            ? 'none'
            : 'standard',
      },
      settings
    );
  }, [settings, sampleMusiciansCount, activeFullPackage]);

  const sampleTravel80Km = useMemo(() => {
    return calculateTravelFeeFromSettings(80, sampleMusiciansCount, settings);
  }, [settings, sampleMusiciansCount]);

  // 136: a card link that isn't https:// is never saved (the balance would drop it).
  const linkInvalid = !!settings.stripe_payment_link && !safePaymentUrl(settings.stripe_payment_link);

  /**
   * `servicesOnly`: the services list to save alone (a service edited in its sheet): everything
   * else typed on this screen and not saved yet stays unsaved, as typed (12-20 review M4).
   */
  const persistNow = async (servicesOnly?: CustomService[]) => {
    // Never the app's defaults over the band's prices: only what was read can be saved.
    if (!pricesReady) throw new UserError(t("Couldn't load your prices."));
    if (linkInvalid && !servicesOnly) throw new UserError(t('Fix the link to save.'));
    setSavePricesFailed(false);
    setBandSyncFailed(null);
    let saved: BandPricingSettings;
    let originChanged = false;
    const loadedBefore = loadedPricesRef.current;
    try {
      // Only what was changed here, over the band's prices read again now: a copy on this
      // device (or one changed meanwhile on another) is never written back whole.
      const edited = servicesOnly
        ? { ...(loadedPricesRef.current ?? settings), custom_services: servicesOnly, band_id: effectiveBandId }
        : { ...settings, band_id: effectiveBandId };
      const changes = changedPricingKeys(loadedPricesRef.current ?? edited, edited);
      // Empty in the prices and left alone here: the band's details as saved now (another
      // device may have changed them), written only where the prices are still empty.
      const toFill = servicesOnly ? [] : emptyInPricesRef.current.filter((key) => !(key in changes) && !touchedBandKeysRef.current.has(key));
      const fillIfEmpty: Partial<BandPricingSettings> = {};
      if (toFill.length > 0 && effectiveBandId !== 'default') {
        const { data: band } = await getBandBrandingDetails(effectiveBandId);
        if (band?.logo_url && toFill.includes('band_logo_url')) fillIfEmpty.band_logo_url = band.logo_url;
        if (band?.home_base_address && toFill.includes('band_origin_address')) fillIfEmpty.band_origin_address = band.home_base_address;
      }
      saved = await saveBandPricingChanges(effectiveBandId, changes, { fillIfEmpty, ratesShown: !servicesOnly && isPartOpen('rates') });
      originChanged = 'band_origin_address' in changes;
    } catch (err) {
      // Not saved: the edit stays here to try again, nothing says Saved.
      if (err instanceof PricesNotReadError) setSavePricesFailed(true);
      throw err;
    }
    // What was typed on the screen and is not saved yet (a services-only save keeps it).
    const unsaved = servicesOnly && loadedBefore ? changedPricingKeys(loadedBefore, settingsRef.current) : {};
    // The services just saved; a list changed since (a retry of an older save) stays as typed.
    if (JSON.stringify(settingsRef.current.custom_services) === JSON.stringify(servicesOnly)) delete (unsaved as Record<string, unknown>).custom_services;
    const keepsEdits = Object.keys(unsaved).length > 0;
    showPrices(saved);
    if (keepsEdits) setSettings((cur) => ({ ...cur, ...unsaved }));
    // Saved over the prices read again: what changed elsewhere is in, with these edits.
    if (!keepsEdits) {
      setElsewhere(null);
      setComparing(false);
    }
    // An open quote PDF preview re-renders with the new branding / bank details.
    window.dispatchEvent(new CustomEvent('bw:band-pricing-saved'));
    if (onSaved) onSaved(saved);
    if (!servicesOnly && effectiveBandId && effectiveBandId !== 'default') {
      // Name, tagline and logo are not written here: they are edited in the band's details only.
      // The home base only when it was changed here: the quotes' own starting point can differ.
      // 135: kept until the band takes it, so Try again writes it even with no new edit.
      if (originChanged) {
        if (saved.band_origin_address) pendingBandRef.current.home = saved.band_origin_address;
        else delete pendingBandRef.current.home;
      }
      if (stageUnitsPick) pendingBandRef.current.units = stageUnitsPick;
      const pending = pendingBandRef.current;
      const bandUpdates = {
        ...(pending.home ? { home_base_address: pending.home } : {}),
        ...(pending.units ? { settings: withStageUnits(selectedBand?.settings, pending.units) } : {}),
      };
      if (Object.keys(bandUpdates).length > 0) {
        // updateBand answers a failure (a refusal reads zero rows: an error too) instead of throwing it.
        const { error: bandError } = await updateBand(effectiveBandId, bandUpdates);
        if (bandError) {
          const failed = { home: !!pending.home, units: !!pending.units };
          setBandSyncFailed(failed);
          const what =
            failed.home && failed.units
              ? t('Address and stage units not saved')
              : failed.home
                ? t('Address not saved')
                : t('Stage units not saved');
          throw new UserError(userMessage(bandError, what));
        }
        pendingBandRef.current = {};
      }
      try {
        await refreshBands();
      } catch {
        /* the band list catches up on its next read */
      }
    }
  };
  // M-2: a read of the prices that started before a save (or while it ran) must not put the
  // old prices back over it: the save moves the generation on, at its start and at its end.
  const persist = async (servicesOnly?: CustomService[]) => {
    readGenRef.current += 1;
    try {
      await persistNow(servicesOnly);
    } finally {
      readGenRef.current += 1;
    }
  };
  const save = useSaveAction(persist, { fallback: t('Not saved'), savedFor: 2000 });
  const saving = save.saving;
  const savedSuccess = save.state.status === 'saved';

  // 132: what differs from the prices as read (and the band's own details still to write).
  const pricingChanges = pricesReady && loadedPricesRef.current ? Object.keys(changedPricingKeys(loadedPricesRef.current, settings)) : [];
  const unitsChanged =
    stageUnitsPick !== null && stageUnitsPick !== stageUnitsFor({ ...(selectedBand ?? {}), country: settings.country });
  const changeCount = pricingChanges.filter((key) => !TWIN_KEYS.has(key)).length + (unitsChanged ? 1 : 0);
  const dirty = isOpen && isAdmin && pricesReady && (pricingChanges.length > 0 || unitsChanged || !!bandSyncFailed);
  const guard = useLeaveGuard({
    dirty,
    busy: saving,
    onSave: () => save.run(),
    saveError: save.error,
    onLeave: onClose,
    title: changeCount > 1 ? t('Save {count} changes?', { count: changeCount }) : undefined,
  });
  const close = () => guard.leave(onClose);

  useSystemBack(isOpen, close);

  if (!isOpen) return null;

  if (!isAdmin) {
    return (
      <BwSheet
        open
        onClose={onClose}
        zIndex={180}
        title={t('Only admins')}
        footer={<PillButton variant="outline" onClick={onClose}>{t('Close')}</PillButton>}
      >
        <p className="bw-body-md text-muted-foreground">{t('The band’s admins set the prices and the quotes.')}</p>
      </BwSheet>
    );
  }

  // 12-20 #137: tapping a service opens it whole; Save changes it and saves the prices.
  const openServiceEdit = (srv: CustomService) =>
    setServiceEdit({
      id: srv.id,
      name: builtinText(srv.name),
      description: builtinText(srv.description || ''),
      price: String(shownPrice(srv, distanceUnit)),
      unit: srv.unit,
      category: srv.category,
    });
  const saveServiceEdit = () => {
    const edit = serviceEdit;
    if (!edit || !edit.name.trim()) return;
    const services = settings.custom_services.map((s) => {
      if (s.id !== edit.id) return s;
      // Only what was changed in the sheet is written (12-20 review M3, L1): the sheet shows
      // the built-in texts in the app's language, and a price shown rounded; saving those back
      // untouched would freeze the language of a built-in service, and move a per-km rate.
      const name = edit.name.trim();
      const description = edit.description.trim();
      const shownPriceText = String(shownPrice(s, distanceUnit));
      const shown = Math.max(0, parseFloat(edit.price) || 0);
      return {
        ...s,
        name: name === builtinText(s.name) ? s.name : name,
        description: description === builtinText(s.description || '') ? s.description : description || undefined,
        price: edit.price === shownPriceText && edit.unit === s.unit ? s.price : edit.unit === 'per_km' ? ratePerKm(shown, distanceUnit) : shown,
        unit: edit.unit,
        category: edit.category,
      };
    });
    setSettings((cur) => ({ ...cur, custom_services: services }));
    setServiceEdit(null);
    void save.run(services);
  };

  // Only rates and services go back to the defaults; currency, tax, bank and band details stay (131).
  const handleReset = () => {
    setSettings((prev) => ({ ...resetRatesAndServices(prev), band_id: effectiveBandId }));
    setConfirmingReset(false);
  };

  // ── Lineup Package Handlers ───────────────────────────────────
  const handleUpdatePackage = (id: string, patch: Partial<LineupPackagePreset>) => {
    setSettings((prev) => ({
      ...prev,
      lineup_packages: prev.lineup_packages.map((pkg) => {
        if (pkg.id !== id) return pkg;
        const nextCount = patch.musiciansCount ?? pkg.musiciansCount;
        return {
          ...pkg,
          ...patch,
          performanceType:
            patch.performanceType ??
            (patch.musiciansCount !== undefined
              ? inferPerformanceTypeFromCount(nextCount)
              : pkg.performanceType),
        };
      }),
    }));
  };

  const handleAddFormationPackage = () => {
    const nextCount =
      (settings.lineup_packages[settings.lineup_packages.length - 1]?.musiciansCount || 4) + 1;
    const newPkg: LineupPackagePreset = {
      id: `pkg-${Date.now()}`,
      name: t('{count}-Piece Band', { count: nextCount }),
      performanceType: inferPerformanceTypeFromCount(nextCount),
      musiciansCount: nextCount,
      flatPrice: nextCount * (settings.base_musician_rate || 250),
      is_active: true,
    };
    setSettings((prev) => ({
      ...prev,
      lineup_packages: [...prev.lineup_packages, newPkg],
    }));
  };

  const handleRemovePackage = (id: string) => {
    if (settings.lineup_packages.length <= 1) return;
    setSettings((prev) => ({
      ...prev,
      lineup_packages: prev.lineup_packages.filter((p) => p.id !== id),
    }));
  };

  // ──Markup Handler ─────────────────────────────────────────────
  const handleMarkupTypeChange = (type: BandMarkupType) => {
    const nextVal =
      type === 'none'
        ? 0
        : settings.band_markup_value > 0
          ? settings.band_markup_value
          : type === 'percent'
            ? 15
            : 150;
    const nextDivisor =
      type === 'percent' && nextVal > 0
        ? Math.max(0.1, Number((1 - nextVal / 100).toFixed(2)))
        : 1;
    setSettings((prev) => ({
      ...prev,
      band_markup_type: type,
      band_markup_value: nextVal,
      margin_divisor: nextDivisor,
    }));
  };

  const handleMarkupValueChange = (val: number) => {
    const clamped =
      settings.band_markup_type === 'percent' ? Math.max(0, Math.min(90, val)) : Math.max(0, val);
    const nextDivisor =
      settings.band_markup_type === 'percent' && clamped > 0
        ? Math.max(0.1, Number((1 - clamped / 100).toFixed(2)))
        : 1;
    setSettings((prev) => ({
      ...prev,
      band_markup_value: clamped,
      margin_divisor: nextDivisor,
    }));
  };

  // ── Unified Services Catalog Handlers ─────────────────────────
  const handleAppendPresetBundle = (presets: CustomService[], label: string) => {
    setSettings((prev) => {
      const existingNames = new Set(
        prev.custom_services.map((s) => s.name.trim().toLowerCase())
      );
      const existingIds = new Set(prev.custom_services.map((s) => s.id));
      const toAdd = presets
        .filter(
          (p) => !existingIds.has(p.id) && !existingNames.has(p.name.trim().toLowerCase())
        )
        .map((p) => ({ ...p, is_active: true }));

      setPresetFeedback(
        toAdd.length > 0
          ? toAdd.length === 1
            ? t('Added {count} {label} item', { count: toAdd.length, label })
            : t('Added {count} {label} items', { count: toAdd.length, label })
          : t('All {label} presets are already in your catalog', { label })
      );
      setTimeout(() => setPresetFeedback(null), 2600);

      if (toAdd.length === 0) return prev;
      return {
        ...prev,
        custom_services: [...prev.custom_services, ...toAdd],
      };
    });
  };

  const handleAddService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServiceName.trim()) return;
    const newSrv: CustomService = {
      id: `srv-${Date.now()}`,
      name: newServiceName.trim(),
      category: newServiceCategory,
      description: newServiceDesc.trim() || undefined,
      price: newServiceUnit === 'per_km'
        ? ratePerKm(Math.max(0, parseFloat(newServicePrice) || 0), distanceUnit)
        : Math.max(0, parseFloat(newServicePrice) || 0),
      unit: newServiceUnit,
      is_active: true,
    };
    setSettings((prev) => ({
      ...prev,
      custom_services: [...prev.custom_services, newSrv],
    }));
    setNewServiceName('');
    setNewServicePrice('');
    setNewServiceDesc('');
    setShowAddService(false);
  };

  const handleUpdateService = (id: string, patch: Partial<CustomService>) => {
    setSettings((prev) => ({
      ...prev,
      custom_services: prev.custom_services.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      ),
    }));
  };

  const handleDeleteService = (id: string) => {
    setSettings((prev) => ({
      ...prev,
      custom_services: prev.custom_services.filter((s) => s.id !== id),
    }));
  };

  const handleToggleService = (id: string) => {
    setSettings((prev) => ({
      ...prev,
      custom_services: prev.custom_services.map((s) =>
        s.id === id ? { ...s, is_active: !s.is_active } : s
      ),
    }));
  };

  // Seasonal percentages
  const peakSurgePercent = Math.round(((settings.peak_season_multiplier || 1) - 1) * 100);
  const lowDiscountPercent = Math.round((1 - (settings.low_season_multiplier || 1)) * 100);


  const partName: Record<TabType, string> = {
    rates: t('Lineup & rates'),
    services: t('Sets & add-ons'),
    production: t('Travel & sound'),
    commercial: t('Rules & tax'),
    branding: t('Branding & payment'),
  };
  const money = (n: number) => `${currencySymbol}${n.toLocaleString(intlLocale())}`;
  const inUse = settings.custom_services.filter((x) => x.is_active);
  const taxName = countryPreset ? t(countryPreset.taxLabel) : t('Tax');
  const missing = { bank: !hasBankAccount(settings), signature: !settings.signature_url };
  /** What each part holds now, read on its row while it is folded. */
  const partSummary: Record<TabType, string> = {
    rates: [
      settings.pricing_mode === 'flat_packages'
        ? (settings.lineup_packages || []).filter((x) => x.is_active).map((x) => `${builtinText(x.name) || t('Lineup')} ${money(x.flatPrice)}`).join(' · ') || t('Flat packages')
        : t('{amount} per musician', { amount: money(settings.base_musician_rate) }),
      settings.band_markup_type === 'percent' && settings.band_markup_value ? `+${settings.band_markup_value}%` : settings.band_markup_type === 'fixed' && settings.band_markup_value ? `+${money(settings.band_markup_value)}` : '',
    ].filter(Boolean).join(' · '),
    services: inUse.length
      ? [...inUse.slice(0, 3).map((x) => builtinText(x.name)), inUse.length > 3 ? `+${inUse.length - 3}` : ''].filter(Boolean).join(' · ')
      : t('Nothing on your quotes yet'),
    production: [
      `${t('Travel')}: ${settings.default_travel_included ? t('Included') : t('Separate fee')}`,
      `${t('Sound')}: ${settings.default_production_mode === 'included' ? t('Included') : settings.default_production_mode === 'separate' ? t('Separate fee') : t('Client / venue')}`,
    ].join(' · '),
    commercial: [
      countryPreset ? countryName(countryPreset) : '',
      settings.currency || 'EUR',
      `${taxName} ${settings.default_vat_rate}%`,
      t('Deposit {percent}%', { percent: settings.default_deposit_rate }),
      settings.default_validity_days === 1 ? t('{count} day', { count: 1 }) : t('{count} days', { count: settings.default_validity_days ?? 30 }),
    ].filter(Boolean).join(' · '),
    branding: [settings.signer_name, missing.bank ? '' : settings.bank_name || t('Bank account'), settings.contact_email].filter(Boolean).join(' · ') || t('Logo, signature, bank account, contacts'),
  };
  const part = (id: TabType, children: React.ReactNode) => (
    <FoldCard key={id} testId={`pricing-${id}`} title={partName[id]} summary={partSummary[id]} open={isPartOpen(id)} onOpenChange={(on) => setPart(id, on)}>
      <div className="@container flex flex-col gap-6 pb-1">{children}</div>
    </FoldCard>
  );

  const sampleLabel =
    settings.pricing_mode === 'flat_packages'
      ? `${activeFullPackage?.name || t('Full band')} · ${sampleMusiciansCount === 1 ? t('{count} musician', { count: sampleMusiciansCount }) : t('{count} musicians', { count: sampleMusiciansCount })} · ${formatDistance(80, distanceUnit)}`
      : `${sampleMusiciansCount === 1 ? t('{count} musician', { count: sampleMusiciansCount }) : t('{count} musicians', { count: sampleMusiciansCount })} · ${formatDistance(80, distanceUnit)}`;
  const sampleNet = `${currencySymbol}${sampleQuote.netTotal.toLocaleString(intlLocale())}`;

  // The band rider takes the whole screen; these settings (and what was typed
  // in them) are still here when it closes. Its editors sit at z 130.
  if (bandRiderOpen && effectiveBandId && effectiveBandId !== 'default') {
    return createPortal(
      <>
        <BandRiderScreen
          key={effectiveBandId}
          bandId={effectiveBandId}
          bandName={selectedBand?.name || ''}
          lineup={bandLineup}
          units={stageUnits}
          userId={authUserId}
          onClose={() => setBandRiderOpen(false)}
        />
        {/* A move made meanwhile (tab bar, notification) still asks about the prices beneath. */}
        {guard.sheet}
      </>,
      document.body,
    );
  }

  // Portaled above everything (z-130), so it also opens on top of a quote
  // detail / PDF sheet when reached from "Complete your band branding".
  const sampleParts: [string, string][] = [
    [t('Lineup'), `${money(sampleQuote.coreMusiciansCost)}${sampleQuote.bandMarkupCost > 0 ? ` + ${t('extra {amount}', { amount: money(sampleQuote.bandMarkupCost) })}` : ''}`],
    [t('Sound'), sampleQuote.productionCost > 0 ? money(sampleQuote.productionCost) : t('incl.')],
    [t('Travel'), sampleQuote.travelCost > 0 ? money(sampleQuote.travelCost) : t('incl.')],
    ...(sampleTax ? [[t('Incl. {tax}', { tax: sampleTax }), money(sampleQuote.totalWithVat)] as [string, string]] : []),
  ];
  // What a quote comes to with these prices.
  const sample = pricesReady && (
    <div data-testid="pricing-sample" className="[@media(max-height:480px)]:hidden flex flex-col gap-1">
      <div data-large-stack className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="bw-label-sm">{t('Sample quote')}</span>
          <span className="bw-body-sm text-muted-foreground line-clamp-2">{sampleLabel}</span>
        </div>
        <div className="shrink-0 max-w-[55%]">
          <DotAmount text={sampleNet} size={32} label={t('Net {amount}', { amount: sampleNet })} className="bw-h2" />
        </div>
      </div>
      {!laptop && (
        <p className="bw-label-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Lineup')} {money(sampleQuote.coreMusiciansCost)}
          {sampleQuote.bandMarkupCost > 0 ? ` + ${t('extra {amount}', { amount: money(sampleQuote.bandMarkupCost) })}` : ''}
          {` · ${t('Sound')} `}
          {sampleQuote.productionCost > 0 ? money(sampleQuote.productionCost) : t('incl.')}
          {` · ${t('Travel')} `}
          {sampleQuote.travelCost > 0 ? money(sampleQuote.travelCost) : t('incl.')}
          {sampleTax ? ` · ${t('Incl. {tax}', { tax: sampleTax })} ${money(sampleQuote.totalWithVat)}` : ''}
        </p>
      )}
      {/* The Duo as a laptop has room on the upright half: what the price is made of, one line each. */}
      {laptop && (
        <dl className="mt-3 flex flex-col">
          {sampleParts.map(([name, value]) => (
            <div key={name} className="flex items-baseline justify-between gap-4 py-2 border-b border-border last:border-b-0">
              <dt className="bw-body-md min-w-0 [overflow-wrap:anywhere]">{name}</dt>
              <dd className="bw-body-md tabular-nums shrink-0">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );

  return createPortal(
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-detail bw-pane-one fixed inset-0 z-[130] bg-background text-foreground flex flex-col overflow-hidden"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      <AboveButtonHome>
      {/* bw-fold-form: on the Duo as a laptop the title and the sample quote hold the upright half, the parts scroll on the flat one. */}
      <div ref={pageRef} className="bw-fold-form @container flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
        <FoldColumn split={laptop}>
        <div className={laptop ? 'max-w-2xl mx-auto w-full bg-background' : 'contents'}>
          <ScreenHeader pane onBack={close} backLabel={t('Close pricing')} overline={selectedBand?.name} title={t('Prices & quotes')} collapseTitle={laptop ? undefined : t('Prices & quotes')} />
          {laptop && <div className="px-4 pt-6">{sample}</div>}
        </div>

        {/* Main content */}
        <div className="px-4 pt-4 pb-8 flex flex-col gap-3 max-w-2xl mx-auto w-full">
          {/* The band's prices are not here yet: no form of the app's defaults to edit or save. */}
          {pricesLoad === 'loading' && (
            <p role="status" className="py-10 bw-body-md text-muted-foreground text-center">
              {t('Loading your price list…')}
            </p>
          )}
          {/* 133: prices changed elsewhere while editing: the edits stay, and the form says so. */}
          {pricesReady && elsewhere && (
            <div role="status" data-testid="pricing-changed-elsewhere" className="rounded-[20px] border border-border p-4 flex flex-col gap-3">
              <p className="bw-body-sm text-foreground">{t('Prices changed elsewhere.')}</p>
              {comparing && (
                <>
                  <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {t('Changed elsewhere: {sections}.', {
                      sections: TAB_ORDER
                        .filter((id) => elsewhere.keys.some((key) => tabOfKey(key) === id))
                        .map((id) => partName[id])
                        .join(', '),
                    })}
                  </p>
                  <p className="bw-body-sm text-muted-foreground">
                    {elsewhere.keys.some((key) => pricingChanges.includes(key))
                      ? t('Save keeps their changes and yours; where you both changed the same thing, yours is saved.')
                      : t('Save keeps their changes and adds yours.')}
                  </p>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {!comparing ? (
                  <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setComparing(true)}>
                    {t('Compare')}
                  </PillButton>
                ) : (
                  <>
                    <PillButton
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      onClick={() => {
                        // Their prices on screen, these edits dropped.
                        showPrices(elsewhere.res);
                        setIsSubRateOpen(Boolean(elsewhere.res.enable_external_sub_rate));
                        setElsewhere(null);
                        setComparing(false);
                      }}
                    >
                      {t('Use the saved prices')}
                    </PillButton>
                    <PillButton
                      size="sm"
                      variant="ghost"
                      fullWidth={false}
                      onClick={() => {
                        setElsewhere(null);
                        setComparing(false);
                      }}
                    >
                      {t('Keep mine')}
                    </PillButton>
                  </>
                )}
              </div>
            </div>
          )}
          {pricesLoad === 'failed' && (
            <div className="py-10 flex flex-col items-center gap-4 text-center">
              <p role="alert" className="bw-body-md text-foreground">
                {t("Couldn't load your prices.")}
              </p>
              <PillButton
                size="md"
                variant="outline"
                fullWidth={false}
                icon={<RotateCcw className="w-4 h-4" />}
                onClick={() => setPricesAttempt((n) => n + 1)}
              >
                {t('Try again')}
              </PillButton>
            </div>
          )}
          {/* What the client would miss on a quote: one line, and where to add it. */}
          {pricesReady && (missing.bank || missing.signature) && (
            <div data-testid="pricing-missing" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1 pb-1">
              <p className="flex-1 basis-[180px] min-w-0 flex items-start gap-2 bw-body-md text-foreground">
                <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden />
                <span className="min-w-0">
                  {missing.bank && missing.signature
                    ? t('Your quotes have no bank details and no signature.')
                    : missing.bank
                      ? t('Your quotes have no bank details.')
                      : t('Your quotes have no signature.')}
                </span>
              </p>
              <PillButton size="md" variant="outline" fullWidth={false} onClick={() => showPart('branding', missing.bank ? 'bank' : 'signature')}>
                {t('Add')}
              </PillButton>
            </div>
          )}
          {pricesReady && part('rates',
            <>
              <Section
                title={t('Base pricing model')}
                hint={
                  settings.pricing_mode === 'flat_packages'
                    ? t('Fixed flat prices for Solo, Duo, Trio, Full Band or custom acts.')
                    : t('Sum individual member fees or multiply lineup size by a standard rate.')
                }
              >
                <Segmented
                  label={t('Base pricing model')}
                  options={[
                    { id: 'per_musician', label: t('Per-musician rate'), active: settings.pricing_mode === 'per_musician' },
                    { id: 'flat_packages', label: t('Flat packages'), active: settings.pricing_mode === 'flat_packages' },
                  ]}
                  onSelect={(id) => setSettings({ ...settings, pricing_mode: id })}
                />
              </Section>

              {/* Mode A: per-musician rate */}
              {settings.pricing_mode === 'per_musician' && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-2">
                    <span className="bw-label-sm text-muted-foreground">{t('Default fee per musician')}</span>
                    <NumberPill
                      size="lg"
                      label={t('Default fee per musician')}
                      prefix={currencySymbol}
                      min="0"
                      value={settings.base_musician_rate}
                      onChange={(e) => {
                        const rate = Math.max(0, Number(e.target.value));
                        setSettings({
                          ...settings,
                          base_musician_rate: rate,
                          core_member_rate: rate,
                        });
                      }}
                    />
                    <span className="bw-body-sm text-muted-foreground">{t('Used when no custom roster fee is set.')}</span>
                  </div>

                  <ToggleRow
                    label={t('Use individual member fees')}
                    hint={t('Taken from each roster profile when available')}
                    checked={settings.use_roster_member_fees}
                    onToggle={() =>
                      setSettings({
                        ...settings,
                        use_roster_member_fees: !settings.use_roster_member_fees,
                      })
                    }
                  />

                  <SettingRow label={t('Default lineup size')} hint={t('Members pre-selected on a new quote')}>
                    <Stepper
                      label={t('default lineup size')}
                      value={lineupSize}
                      onDec={() =>
                        setSettings({
                          ...settings,
                          core_members_count: Math.max(1, lineupSize - 1),
                          core_members_chosen: true,
                        })
                      }
                      onInc={() =>
                        setSettings({
                          ...settings,
                          core_members_count: Math.min(15, lineupSize + 1),
                          core_members_chosen: true,
                        })
                      }
                    />
                  </SettingRow>

                  {/* Optional collapsible external / guest musician fee */}
                  <div className="overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setIsSubRateOpen(!isSubRateOpen)}
                      aria-expanded={isSubRateOpen}
                      className="w-full min-h-11 py-1 flex items-center justify-between gap-3 text-left rounded-[12px] focus-visible:outline-2 focus-visible:outline-foreground"
                    >
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="bw-body-lg text-foreground">{t('External / guest musician fee')}</span>
                          <span className="bw-label-sm text-muted-foreground">
                            {settings.enable_external_sub_rate
                              ? `${currencySymbol}${settings.external_sub_rate ?? settings.session_musician_rate}`
                              : t('Optional')}
                          </span>
                        </div>
                        <span className="bw-body-sm text-muted-foreground">
                          {t('Different rate for session subs or extra horn/string guests beyond your default lineup')}
                        </span>
                      </div>
                      <ChevronDown className={cn('w-5 h-5 transition-transform shrink-0', isSubRateOpen && 'rotate-180')} />
                    </button>

                    <AnimatePresence initial={false}>
                      {isSubRateOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="pt-3 pb-1 flex flex-wrap items-center justify-between gap-3">
                            <label className="flex items-center gap-3 min-w-0 cursor-pointer">
                              <Toggle
                                checked={!!settings.enable_external_sub_rate}
                                onCheckedChange={() =>
                                  setSettings({
                                    ...settings,
                                    enable_external_sub_rate: !settings.enable_external_sub_rate,
                                  })
                                }
                                aria-label={t('A different rate for subs and guests')}
                              />
                              <span className="bw-body-sm text-foreground">{t('Separate sub rate')}</span>
                            </label>
                            <NumberPill
                              label={t('External / sub musician rate')}
                              prefix={currencySymbol}
                              min="0"
                              value={settings.external_sub_rate ?? settings.session_musician_rate}
                              onChange={(e) => {
                                const rate = Math.max(0, Number(e.target.value));
                                setSettings({
                                  ...settings,
                                  enable_external_sub_rate: true,
                                  external_sub_rate: rate,
                                  session_musician_rate: rate,
                                });
                              }}
                            />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              )}

              {/* Mode A: formation packages, compact (Figma). Same data/handlers as
                  flat mode; the flat price only applies in Flat packages mode. */}
              {settings.pricing_mode === 'per_musician' && (
                <Section
                  title={t('Lineup packages')}
                  hint={t('Prices apply when the base pricing model is Flat packages.')}
                >
                  <ul className="divide-y divide-border">
                    {settings.lineup_packages.map((pkg) => (
                      <li
                        key={pkg.id}
                        className={cn('flex items-center gap-3 py-3 transition-opacity', !pkg.is_active && 'opacity-60')}
                      >
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <input
                            type="text"
                            value={builtinText(pkg.name)}
                            onChange={(e) => handleUpdatePackage(pkg.id, { name: e.target.value })}
                            placeholder={t('Lineup name')}
                            aria-label={t('Lineup name')}
                            className="w-full min-w-0 bg-transparent outline-none bw-label-md text-foreground placeholder:text-muted-foreground/60 border-b border-transparent focus:border-foreground"
                          />
                          <span className="bw-body-sm text-muted-foreground">
                            {pkg.musiciansCount === 1 ? t('{count} musician', { count: pkg.musiciansCount }) : t('{count} musicians', { count: pkg.musiciansCount })}
                          </span>
                        </div>
                        <NumberPill
                          label={t('{name} package price ({symbol})', { name: builtinText(pkg.name) || t('Lineup'), symbol: currencySymbol.trim() })}
                          prefix={currencySymbol}
                          min="0"
                          className="w-28 shrink-0"
                          value={pkg.flatPrice}
                          onChange={(e) =>
                            handleUpdatePackage(pkg.id, {
                              flatPrice: Math.max(0, Number(e.target.value)),
                            })
                          }
                        />
                        {settings.lineup_packages.length > 1 && (
                          <IconButton
                            size="sm"
                            variant="ghost"
                            label={t('Remove {name}', { name: builtinText(pkg.name) || t('lineup') })}
                            icon={<Trash2 />}
                            onClick={() => handleRemovePackage(pkg.id)}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                  <PillButton variant="outline" size="md" icon={<Plus className="w-4 h-4" />} onClick={handleAddFormationPackage}>
                    {t('Add package')}
                  </PillButton>
                </Section>
              )}

              {/* Mode B: flat lineup packages */}
              {settings.pricing_mode === 'flat_packages' && (
                <Section title={t('Lineup packages')}>
                  <div className="flex flex-col">
                    {settings.lineup_packages.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="py-4 border-t border-border first:border-t-0 first:pt-0 flex flex-col gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <CheckDot
                            checked={pkg.is_active}
                            label={pkg.is_active ? t('Hide {name} in quotes', { name: builtinText(pkg.name) || t('lineup') }) : t('Show {name} in quotes', { name: builtinText(pkg.name) || t('lineup') })}
                            onClick={() => handleUpdatePackage(pkg.id, { is_active: !pkg.is_active })}
                          />
                          <input
                            type="text"
                            value={builtinText(pkg.name)}
                            onChange={(e) => handleUpdatePackage(pkg.id, { name: e.target.value })}
                            placeholder={t('Lineup name')}
                            aria-label={t('Lineup name')}
                            className={cn('flex-1 min-w-0 bg-transparent outline-none bw-label-md text-foreground placeholder:text-muted-foreground/60 border-b border-transparent focus:border-foreground', tickWords(pkg.is_active))}
                          />
                          {settings.lineup_packages.length > 1 && (
                            <IconButton
                              size="sm"
                              variant="ghost"
                              label={t('Remove lineup')}
                              icon={<Trash2 />}
                              onClick={() => handleRemovePackage(pkg.id)}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <Stepper
                            label={t('musician count')}
                            value={pkg.musiciansCount}
                            onDec={() =>
                              handleUpdatePackage(pkg.id, {
                                musiciansCount: Math.max(1, pkg.musiciansCount - 1),
                              })
                            }
                            onInc={() =>
                              handleUpdatePackage(pkg.id, {
                                musiciansCount: Math.min(20, pkg.musiciansCount + 1),
                              })
                            }
                          />
                          <NumberPill
                            label={t('Flat package price ({symbol})', { symbol: currencySymbol.trim() })}
                            prefix={currencySymbol}
                            min="0"
                            value={pkg.flatPrice}
                            onChange={(e) =>
                              handleUpdatePackage(pkg.id, {
                                flatPrice: Math.max(0, Number(e.target.value)),
                              })
                            }
                          />
                        </div>
                        <span className={cn('bw-body-sm text-muted-foreground', tickWords(pkg.is_active))}>
                          {pkg.musiciansCount === 1 ? t('{count} musician', { count: pkg.musiciansCount }) : t('{count} musicians', { count: pkg.musiciansCount })}
                        </span>
                      </div>
                    ))}
                  </div>
                  <PillButton variant="outline" size="lg" icon={<Plus className="w-[18px] h-[18px]" />} onClick={handleAddFormationPackage}>
                    {t('Add package')}
                  </PillButton>
                </Section>
              )}

              {/* Extra on top of the musicians (band fund / agency cut) */}
              <Section
                title={t('Extra on top of the musicians')}
                hint={t('Optional amount added to the musicians’ fees: for band savings, gear wear or an agency cut.')}
              >
                <Segmented
                  label={t('Extra on top of the musicians')}
                  options={[
                    { id: 'none' as BandMarkupType, label: t('None'), active: settings.band_markup_type === 'none' },
                    { id: 'percent' as BandMarkupType, label: '+ %', active: settings.band_markup_type === 'percent' },
                    { id: 'fixed' as BandMarkupType, label: t('Fixed {symbol}', { symbol: currencySymbol.trim() }), active: settings.band_markup_type === 'fixed' },
                  ]}
                  onSelect={handleMarkupTypeChange}
                />
                {settings.band_markup_type !== 'none' && (
                  <SettingRow
                    label={settings.band_markup_type === 'fixed' ? t('Same amount on every gig') : t('Percent of the musicians’ fees')}
                    hint={
                      settings.band_markup_type === 'fixed'
                        ? t('Adds {amount} to every quote base fee', { amount: `${currencySymbol}${settings.band_markup_value}` })
                        : t('Adds +{percent}% ({amount} on the sample quote)', { percent: settings.band_markup_value, amount: `${currencySymbol}${sampleQuote.bandMarkupCost.toLocaleString(intlLocale())}` })
                    }
                  >
                    <NumberPill
                      label={settings.band_markup_type === 'fixed' ? t('Amount per gig') : t('Extra percentage')}
                      prefix={settings.band_markup_type === 'fixed' ? currencySymbol : undefined}
                      suffix={settings.band_markup_type === 'percent' ? '%' : undefined}
                      min="0"
                      max={settings.band_markup_type === 'percent' ? 90 : undefined}
                      value={settings.band_markup_value}
                      onChange={(e) => handleMarkupValueChange(Number(e.target.value))}
                    />
                  </SettingRow>
                )}
              </Section>
            </>,
          )}

          {pricesReady && part('services',
            <>
              <Section
                title={t('Sets & add-ons catalog')}
                hint={t('The ones in use are ready to tap when you write a quote.')}
                action={
                  <PillButton
                    size="sm"
                    variant="outline"
                    fullWidth={false}
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={() => setShowAddService(!showAddService)}
                    aria-expanded={showAddService}
                  >
                    {t('Add extra')}
                  </PillButton>
                }
              >
                {/* Quick-add presets */}
                <Group>
                  <span className="bw-label-sm text-muted-foreground">{t('Quick-add starter presets')}</span>
                  <div className="flex flex-wrap gap-2">
                    <PillButton
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      icon={<Plus className="w-3.5 h-3.5" />}
                      onClick={() => handleAppendPresetBundle(WEDDING_SERVICE_PRESETS, t('Wedding'))}
                    >
                      {t('Wedding sets')}
                    </PillButton>
                    <PillButton
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      icon={<Plus className="w-3.5 h-3.5" />}
                      onClick={() => handleAppendPresetBundle(CLUB_ROCK_SERVICE_PRESETS, t('Club / Show'))}
                    >
                      {t('Club / show extras')}
                    </PillButton>
                    <PillButton
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      icon={<Plus className="w-3.5 h-3.5" />}
                      onClick={() => handleAppendPresetBundle(CORPORATE_JAZZ_PRESETS, t('Corporate / AV'))}
                    >
                      {t('Corporate / AV')}
                    </PillButton>
                  </div>
                  {presetFeedback && (
                    <p role="status" className="bw-body-sm text-foreground inline-flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      {presetFeedback}
                    </p>
                  )}
                </Group>

                {/* New custom add-on form */}
                <AnimatePresence>
                  {showAddService && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleAddService}
                      className="overflow-hidden"
                    >
                      <Group className="gap-4 pt-2">
                        <h3 className="bw-h3">{t('New set or add-on')}</h3>
                        <PillField
                          label={t('Service name')}
                          placeholder={t('Ceremony duo, sax guest…')}
                          value={newServiceName}
                          onChange={(e) => setNewServiceName(e.target.value)}
                          required
                        />
                        <PillField
                          label={t('Price')}
                          type="number"
                          min="0"
                          placeholder="0"
                          icon={<span className="bw-body-md text-muted-foreground">{currencySymbol}</span>}
                          value={newServicePrice}
                          onChange={(e) => setNewServicePrice(e.target.value)}
                          required
                        />
                        <div className="grid grid-cols-2 gap-3">
                          <label className="flex flex-col gap-2 min-w-0">
                            <span className="bw-label-sm text-muted-foreground">{t('Category')}</span>
                            <SelectPill
                              value={newServiceCategory}
                              onChange={(e) => setNewServiceCategory(e.target.value as CustomServiceCategory)}
                            >
                              <option value="performance">{t('Performance')}</option>
                              <option value="production">{t('Production & AV')}</option>
                              <option value="logistics">{t('Logistics')}</option>
                              <option value="custom">{t('Custom Add-on')}</option>
                            </SelectPill>
                          </label>
                          <label className="flex flex-col gap-2 min-w-0">
                            <span className="bw-label-sm text-muted-foreground">{t('Unit')}</span>
                            <SelectPill value={newServiceUnit} onChange={(e) => setNewServiceUnit(e.target.value as CustomServiceUnit)}>
                              <option value="flat">{t('Flat Fee')}</option>
                              <option value="per_person">{t('Per Musician')}</option>
                              <option value="per_hour">{t('Per Hour')}</option>
                              <option value="per_km">{unitLabel('per_km', distanceUnit)}</option>
                            </SelectPill>
                          </label>
                        </div>
                        <PillField
                          label={t('Description (optional)')}
                          placeholder={t('Shown on the quote PDF')}
                          value={newServiceDesc}
                          onChange={(e) => setNewServiceDesc(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <PillButton type="button" size="md" variant="ghost" fullWidth={false} onClick={() => setShowAddService(false)}>
                            {t('Cancel')}
                          </PillButton>
                          <PillButton type="submit" size="md" variant="dark" fullWidth={false} icon={<Plus className="w-4 h-4" />}>
                            {t('Add to catalog')}
                          </PillButton>
                        </div>
                      </Group>
                    </motion.form>
                  )}
                </AnimatePresence>

                {/* Inline editable service rows */}
                <div className="flex flex-col">
                  {settings.custom_services.map((srv) => (
                    <div
                      key={srv.id}
                      className="py-4 border-t border-border first:border-t-0 first:pt-0 flex flex-col gap-3"
                    >
                      <div data-large-stack className="flex items-start gap-3 min-w-0">
                        <CheckDot
                          checked={srv.is_active}
                          label={srv.is_active ? t('On your quotes') : t('Hidden from your quotes')}
                          onClick={() => handleToggleService(srv.id)}
                        />
                        {/* 12-20 #137: tap the service to change everything, its description too. */}
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          data-testid="pricing-service-open"
                          onClick={() => openServiceEdit(srv)}
                          className={cn('flex-1 min-w-0 flex flex-col gap-1 text-left min-h-11 -my-1 py-1 rounded-[8px] focus-visible:outline-2 focus-visible:outline-foreground', tickWords(srv.is_active))}
                        >
                          <span
                            className={cn(
                              'bw-body-lg text-foreground [overflow-wrap:anywhere]',
                              !srv.is_active && 'line-through text-muted-foreground',
                            )}
                          >
                            {builtinText(srv.name)}
                          </span>
                          {srv.description && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{builtinText(srv.description)}</span>}
                        </button>
                        <span className={cn('mt-1.5 shrink-0 bw-label-xs text-muted-foreground', tickWords(srv.is_active))}>{categoryLabel(srv.category) || srv.category}</span>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <NumberPill
                          label={t('Service price')}
                          prefix={currencySymbol}
                          min="0"
                          className="w-28"
                          value={shownPrice(srv, distanceUnit)}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value));
                            handleUpdateService(srv.id, { price: srv.unit === 'per_km' ? ratePerKm(v, distanceUnit) : v });
                          }}
                        />
                        <SelectPill
                          value={srv.unit}
                          onChange={(e) => {
                            // Keep the number on screen when switching to or from a per-distance price.
                            const next = e.target.value as CustomServiceUnit;
                            const shown = shownPrice(srv, distanceUnit);
                            handleUpdateService(srv.id, { unit: next, price: next === 'per_km' ? ratePerKm(shown, distanceUnit) : shown });
                          }}
                          aria-label={t('Service pricing unit')}
                          className="flex-1 min-w-0 max-w-[160px]"
                        >
                          {(Object.keys(UNIT_LABELS) as CustomServiceUnit[]).map((u) => (
                            <option key={u} value={u}>
                              {unitLabel(u, distanceUnit)}
                            </option>
                          ))}
                        </SelectPill>
                        <IconButton size="sm" variant="ghost" label={t('Delete service')} icon={<Trash2 />} onClick={() => handleDeleteService(srv.id)} />
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            </>,
          )}

          <FormSheet
            open={!!serviceEdit}
            onClose={() => setServiceEdit(null)}
            title={t('Edit service')}
            primary={{ label: t('Save'), onClick: saveServiceEdit, disabled: !serviceEdit?.name.trim(), loading: saving }}
          >
            {serviceEdit && (
              <div className="flex flex-col gap-4">
                <PillField
                  label={t('Service name')}
                  value={serviceEdit.name}
                  onChange={(e) => setServiceEdit((s) => (s ? { ...s, name: e.target.value } : s))}
                  required
                />
                <PillField
                  label={t('Description')}
                  placeholder={t('Shown on the quote PDF')}
                  value={serviceEdit.description}
                  onChange={(e) => setServiceEdit((s) => (s ? { ...s, description: e.target.value } : s))}
                />
                <PillField
                  label={t('Price')}
                  type="number"
                  min="0"
                  inputMode="decimal"
                  icon={<span className="bw-body-md text-muted-foreground">{currencySymbol}</span>}
                  value={serviceEdit.price}
                  onChange={(e) => setServiceEdit((s) => (s ? { ...s, price: e.target.value } : s))}
                />
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-2 min-w-0">
                    <span className="bw-label-sm text-muted-foreground">{t('Unit')}</span>
                    <SelectPill
                      value={serviceEdit.unit}
                      onChange={(e) => setServiceEdit((s) => (s ? { ...s, unit: e.target.value as CustomServiceUnit } : s))}
                    >
                      {(Object.keys(UNIT_LABELS) as CustomServiceUnit[]).map((u) => (
                        <option key={u} value={u}>
                          {unitLabel(u, distanceUnit)}
                        </option>
                      ))}
                    </SelectPill>
                  </label>
                  <label className="flex flex-col gap-2 min-w-0">
                    <span className="bw-label-sm text-muted-foreground">{t('Category')}</span>
                    <SelectPill
                      value={serviceEdit.category}
                      onChange={(e) => setServiceEdit((s) => (s ? { ...s, category: e.target.value as CustomServiceCategory } : s))}
                    >
                      <option value="performance">{t('Performance')}</option>
                      <option value="production">{t('Production & AV')}</option>
                      <option value="logistics">{t('Logistics')}</option>
                      <option value="custom">{t('Custom Add-on')}</option>
                    </SelectPill>
                  </label>
                </div>
              </div>
            )}
          </FormSheet>

          {pricesReady && part('production',
            <>
              <Section title={t('Travel & mileage rules')} hint={t('Home base, free local radius and mileage calculation.')}>
                {/* Band home base */}
                <Group>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="bw-body-lg text-foreground">{t('Band home base')}</span>
                    {typeof settings.band_origin_lat === 'number' && typeof settings.band_origin_lng === 'number' && (
                      <span className="inline-flex items-center gap-1.5 bw-label-sm text-muted-foreground">
                        <Check className="w-4 h-4" aria-hidden />
                        {t('Found on the map')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border focus-within:border-2 focus-within:border-foreground">
                    <MapPin className="w-5 h-5 shrink-0 text-foreground" />
                    <div className="flex-1 min-w-0">
                      <VenueAutocomplete
                        value={settings.band_origin_address}
                        // From the latest settings too: the field hands its text
                        // back late on a pick, just before `onSelect` below.
                        onChange={(val) => setSettings((s) => ({ ...s, band_origin_address: val }))}
                        onSelect={(place) => {
                          const formatted =
                            place.fullAddress ||
                            [place.address, place.city, place.country].filter(Boolean).join(', ') ||
                            place.name;
                          // From the latest settings: the pick can land late
                          // (place details), after other fields changed.
                          setSettings((s) => ({
                            ...s,
                            band_origin_address: formatted,
                            band_origin_lat: place.latitude,
                            band_origin_lng: place.longitude,
                          }));
                        }}
                        placeholder={t('City or rehearsal studio')}
                        className="border-0 pb-0 text-lg font-medium normal-case placeholder:text-muted-foreground/60"
                      />
                    </div>
                  </div>
                  {/* Said once, by the footer's error (review L7): here only where. */}
                  {bandSyncFailed?.home && (
                    <p className="bw-body-sm text-destructive">
                      {t('Address not saved')}
                    </p>
                  )}
                  {/* Not in the price list (maybe cleared on purpose): the band's home base only as a hint. */}
                  {!settings.band_origin_address && selectedBand?.home_base_address && (
                    <p className="bw-body-sm text-muted-foreground">
                      {t("Band's home base: {address}", { address: selectedBand.home_base_address })}
                    </p>
                  )}
                </Group>

                {/* Default travel policy */}
                <Group>
                  <span className="bw-body-lg text-foreground">{t('Default travel policy')}</span>
                  <Segmented
                    label={t('Default travel policy')}
                    options={[
                      { id: 'included', label: t('Included in base'), active: !!settings.default_travel_included },
                      { id: 'separate', label: t('Separate fee'), active: !settings.default_travel_included },
                    ]}
                    onSelect={(id) =>
                      setSettings({
                        ...settings,
                        default_travel_included: id === 'included',
                        default_travel_mode: id === 'included' ? 'included' : 'separate',
                      })
                    }
                  />
                </Group>

                {/* Travel calculation mode */}
                <Group>
                  <div className="flex flex-col gap-1">
                    <span className="bw-body-lg text-foreground">{t('Travel calculation mode')}</span>
                    <span className="bw-body-sm text-muted-foreground">{t('Applied to round-trip distance beyond your free local radius')}</span>
                  </div>
                  <Segmented
                    label={t('Travel calculation mode')}
                    options={(
                      [
                        { id: 'per_vehicle', label: t('Per vehicle') },
                        { id: 'per_musician', label: t('Per musician') },
                        { id: 'flat_km', label: distanceUnit === 'mi' ? t('Flat per mile') : t('Flat per km') },
                      ] as { id: TravelCalcMode; label: string }[]
                    ).map((m) => ({ ...m, active: settings.travel_calc_mode === m.id }))}
                    onSelect={(id) => setSettings({ ...settings, travel_calc_mode: id })}
                  />
                  {settings.travel_calc_mode === 'per_vehicle' && (
                    <div className="flex items-center justify-between gap-4 pt-1">
                      <div className="flex flex-col gap-1 min-w-0">
                        <span className="bw-body-lg text-foreground">{t('Number of vehicles')}</span>
                        <span className="bw-body-sm text-muted-foreground">{t('Cars or vans travelling to the venue')}</span>
                      </div>
                      <Stepper
                        label={t('number of vehicles')}
                        value={settings.travel_vehicles_count || 1}
                        onDec={() =>
                          setSettings({
                            ...settings,
                            travel_vehicles_count: Math.max(1, (settings.travel_vehicles_count || 1) - 1),
                          })
                        }
                        onInc={() =>
                          setSettings({
                            ...settings,
                            travel_vehicles_count: Math.min(10, (settings.travel_vehicles_count || 1) + 1),
                          })
                        }
                      />
                    </div>
                  )}
                </Group>

                <div className="@container"><div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-2">
                  <SettingRow label={t('Free local radius')} hint={distanceUnit === 'mi' ? t('One-way miles included at {amount}', { amount: `${currencySymbol}0` }) : t('One-way km included at {amount}', { amount: `${currencySymbol}0` })}>
                    <NumberPill
                      label={distanceUnit === 'mi' ? t('Free local radius in miles') : t('Free local radius in km')}
                      suffix={distanceUnit}
                      min="0"
                      className="w-28"
                      value={toUnit(settings.free_travel_radius_km, distanceUnit)}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          free_travel_radius_km: fromUnit(Math.max(0, Number(e.target.value)), distanceUnit),
                        })
                      }
                    />
                  </SettingRow>
                  <SettingRow label={distanceUnit === 'mi' ? t('Rate per mile') : t('Rate per km')} hint={t('Fuel & vehicle wear')}>
                    <NumberPill
                      label={distanceUnit === 'mi' ? t('Rate per mile') : t('Rate per km')}
                      prefix={currencySymbol}
                      step="0.05"
                      min="0"
                      className="w-28"
                      value={ratePerUnit(settings.travel_rate_per_km, distanceUnit)}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          travel_rate_per_km: ratePerKm(Math.max(0, Number(e.target.value)), distanceUnit),
                        })
                      }
                    />
                  </SettingRow>
                </div></div>

                <p className="bw-body-sm text-muted-foreground">
                  {t('Example: a')} <strong className="text-foreground">{formatDistance(80, distanceUnit)}</strong>{' '}
                  {t('one-way gig ({billable} billable beyond the {radius} free radius, ×2 round-trip) comes to', {
                    billable: formatDistance(Math.max(0, 80 - (settings.free_travel_radius_km || 0)), distanceUnit),
                    radius: formatDistance(settings.free_travel_radius_km || 0, distanceUnit),
                  })}{' '}
                  <strong className="text-foreground">
                    {currencySymbol}
                    {sampleTravel80Km}
                  </strong>
                  {` ${settings.default_travel_included ? t('(included in base by default).') : t('(billed separately by default).')}`}
                </p>
              </Section>

              <Section title={t('Sound & lighting packages')} hint={t('Default PA policy and production package prices.')}>
                <Group>
                  <span className="bw-body-lg text-foreground">{t('Default production policy')}</span>
                  <Segmented
                    label={t('Default production policy')}
                    options={(
                      [
                        { id: 'included', label: t('Included') },
                        { id: 'separate', label: t('Separate fee') },
                        { id: 'client_provided', label: t('Client / venue') },
                      ] as const
                    ).map((pol) => ({
                      id: pol.id,
                      label: pol.label,
                      active:
                        settings.default_production_mode === pol.id ||
                        (pol.id === 'client_provided' && settings.default_production_mode === 'none'),
                    }))}
                    onSelect={(id) =>
                      setSettings({
                        ...settings,
                        default_production_mode: id,
                        default_production_tier: id === 'client_provided' ? 'none' : 'standard',
                      })
                    }
                  />
                </Group>

                <SettingRow label={t('Standard PA & lighting (≤150 guests)')} hint={t('Compact PA system & basic stage wash lighting')}>
                  <NumberPill
                    label={t('Standard PA & lighting fee')}
                    prefix={currencySymbol}
                    min="0"
                    value={settings.production_standard_fee}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        production_standard_fee: Math.max(0, Number(e.target.value)),
                      })
                    }
                  />
                </SettingRow>
                <SettingRow label={t('Pro PA & full lighting (150–300+ guests)')} hint={t('High-output PA with subs, full light show & technician')}>
                  <NumberPill
                    label={t('Pro PA & full lighting fee')}
                    prefix={currencySymbol}
                    min="0"
                    value={settings.production_pro_fee}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        production_pro_fee: Math.max(0, Number(e.target.value)),
                      })
                    }
                  />
                </SettingRow>
                <SettingRow label={t('Extra zone sound fee')} hint={t('Independent speaker & wireless mic for a second area')}>
                  <NumberPill
                    label={t('Extra zone sound fee')}
                    prefix={currencySymbol}
                    min="0"
                    value={settings.production_extra_location_fee}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        production_extra_location_fee: Math.max(0, Number(e.target.value)),
                      })
                    }
                  />
                </SettingRow>
              </Section>

              <Section title={t('Rider & stage')} hint={t('Units on the stage plot, the rider PDF and the standard rider text.')}>
                <Group>
                  <span className="bw-body-lg text-foreground">{t('Stage units')}</span>
                  <Segmented
                    label={t('Stage units')}
                    options={(
                      [
                        { id: 'imperial', label: t('Feet · 120 V') },
                        { id: 'metric', label: t('Meters · 230 V') },
                      ] as const
                    ).map((u) => ({ id: u.id, label: u.label, active: stageUnits === u.id }))}
                    onSelect={(id) => setStageUnitsPick(id)}
                  />
                </Group>
                {/* Plan R6: the band's own rider, the template every new gig starts from. */}
                {effectiveBandId && effectiveBandId !== 'default' && (
                  <Group>
                    <span className="bw-body-lg text-foreground">{t('Band rider')}</span>
                    <span className="bw-body-sm text-muted-foreground">
                      {t('Your usual stage plot, input list and who brings what. New gigs start from it.')}
                    </span>
                    <PillButton size="md" variant="outline" onClick={() => setBandRiderOpen(true)}>
                      {t('OPEN BAND RIDER')}
                    </PillButton>
                  </Group>
                )}
              </Section>
            </>,
          )}

          {pricesReady && part('commercial',
            <>
              <Section
                title={t('Country & currency')}
                hint={t('Where the band invoices from. Picking a country sets the currency and its standard VAT rate; you can still change both.')}
              >
                <div role="radiogroup" aria-label={t('Country')} className="flex flex-wrap gap-2">
                  {COUNTRY_TAX_PRESETS.map((c) => (
                    <Selector
                      key={c.code}
                      size="md"
                      selected={settings.country === c.code}
                      onClick={() =>
                        setSettings({
                          ...settings,
                          country: c.code,
                          currency: c.currency,
                          default_vat_rate: c.vatRate,
                        })
                      }
                    >
                      {countryName(c)}
                    </Selector>
                  ))}
                  <Selector
                    size="md"
                    selected={!countryPreset}
                    onClick={() => setSettings({ ...settings, country: undefined })}
                  >
                    {t('Other')}
                  </Selector>
                </div>
                <Segmented
                  label={t('Currency')}
                  options={CURRENCIES.map((c) => ({
                    id: c.code as CurrencyCode,
                    label: `${c.code} ${c.symbol.trim() === c.code ? '' : c.symbol}`.trim(),
                    active: (settings.currency || 'EUR') === c.code,
                  }))}
                  onSelect={(code) => {
                    // No country and no rates set yet: the tax is still the app's, so it goes with the currency.
                    const taxIsOurs = !settings.country && ratesUnsetRef.current
                      && settings.default_vat_rate === startingTax(settings.currency);
                    setSettings({ ...settings, currency: code, ...(taxIsOurs ? { default_vat_rate: startingTax(code) } : {}) });
                  }}
                />
                {countryPreset?.note && <p className="bw-body-sm text-muted-foreground">{t(countryPreset.note)}</p>}
              </Section>

              <Section title={t('Seasonal pricing')} hint={t('Optional peak / off-peak adjustments based on the event month.')}>
                <ToggleRow
                  label={t('Enable seasonal pricing')}
                  hint={t('Apply peak & off-peak multipliers automatically when an event date is chosen')}
                  checked={!!settings.seasonal_pricing_enabled}
                  onToggle={() =>
                    setSettings({
                      ...settings,
                      seasonal_pricing_enabled: !settings.seasonal_pricing_enabled,
                    })
                  }
                />
                <AnimatePresence initial={false}>
                  {settings.seasonal_pricing_enabled && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden flex flex-col gap-3"
                    >
                      <SettingRow label={t('Peak season extra')} hint={t('May, Jun, Sep & Oct (high-demand months)')}>
                        <NumberPill
                          label={t('Peak season extra percentage')}
                          prefix="+"
                          suffix="%"
                          min="0"
                          max="100"
                          step="5"
                          className="w-28"
                          value={peakSurgePercent}
                          onChange={(e) => {
                            const pct = Math.max(0, Math.min(100, Number(e.target.value)));
                            setSettings({
                              ...settings,
                              peak_season_multiplier: Number((1 + pct / 100).toFixed(2)),
                            });
                          }}
                        />
                      </SettingRow>
                      <SettingRow label={t('Off-peak season discount')} hint={t('Jan, Feb, Mar & Nov (off-peak incentive)')}>
                        <NumberPill
                          label={t('Off-peak season discount percentage')}
                          prefix="−"
                          suffix="%"
                          min="0"
                          max="50"
                          step="5"
                          className="w-28"
                          value={lowDiscountPercent}
                          onChange={(e) => {
                            const pct = Math.max(0, Math.min(50, Number(e.target.value)));
                            setSettings({
                              ...settings,
                              low_season_multiplier: Number((1 - pct / 100).toFixed(2)),
                            });
                          }}
                        />
                      </SettingRow>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Section>

              <Section title={t('Tax, deposit & validity')} hint={t('Default VAT rate, booking deposit and quote expiry window.')}>
                <SettingRow
                  label={countryPreset ? t('Default {tax} rate', { tax: t(countryPreset.taxLabel) }) : t('Default tax / VAT rate')}
                  hint={
                    countryPreset && countryPreset.vatRate !== settings.default_vat_rate
                      ? t('Standard rate in {country} is {rate}%. Applied to the net total on client quotes', { country: countryName(countryPreset), rate: countryPreset.vatRate })
                      : t('Applied to the net total on client quotes. Live shows may qualify for a reduced rate: check with your accountant')
                  }
                >
                  <NumberPill
                    label={t('Default VAT rate')}
                    suffix="%"
                    min="0"
                    max="50"
                    step="0.1"
                    inputMode="decimal"
                    className="w-28"
                    value={settings.default_vat_rate}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        default_vat_rate: Math.max(0, Number(e.target.value)),
                      })
                    }
                  />
                </SettingRow>
                <SettingRow label={t('Booking deposit')} hint={t('Advance required to lock in the event date')}>
                  <NumberPill
                    label={t('Booking deposit percentage')}
                    suffix="%"
                    min="0"
                    max="100"
                    step="5"
                    className="w-28"
                    value={settings.default_deposit_rate}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        default_deposit_rate: Math.max(0, Math.min(100, Number(e.target.value))),
                      })
                    }
                  />
                </SettingRow>
                <SettingRow label={t('Default validity')} hint={t('Days a quote stays valid from the issue date')}>
                  <NumberPill
                    label={t('Default validity in days')}
                    suffix={t('days')}
                    min="1"
                    max="365"
                    className="w-32"
                    value={settings.default_validity_days ?? 30}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        default_validity_days: Math.max(1, Number(e.target.value)),
                      })
                    }
                  />
                </SettingRow>
              </Section>
            </>,
          )}

          {pricesReady && part('branding',
            <>
              <Section
                title={t('Band identity, logo & sign-off')}
                hint={t('Band name, tagline, logo and authorized signer shown in the app and on your quote PDFs.')}
              >
                {/* Name, tagline and logo: shown here, edited in one place (the band's details). */}
                <Group className="flex-row items-center gap-4 flex-wrap">
                  <div className="w-20 h-20 rounded-[16px] bg-field border border-border flex items-center justify-center overflow-hidden shrink-0">
                    {settings.band_logo_url || selectedBand?.logo_url ? (
                      <img src={settings.band_logo_url || selectedBand?.logo_url || ''} alt={t('Band logo')} className="w-full h-full object-contain p-2" />
                    ) : (
                      <Image className="w-7 h-7 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-[160px] flex flex-col gap-1">
                    <span className="bw-label-md text-foreground [overflow-wrap:anywhere]">{selectedBand?.name || t('Your band name')}</span>
                    <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{selectedBand?.description || t('No tagline yet')}</span>
                  </div>
                  {onEditBandDetails && (
                    <PillButton size="sm" variant="outline" fullWidth={false} icon={<Edit3 className="w-3.5 h-3.5" />} onClick={() => guard.leave(onEditBandDetails)} className="shrink-0">
                      {t('Edit band details')}
                    </PillButton>
                  )}
                </Group>
                <p className="bw-body-sm text-muted-foreground -mt-2">{t('Name, tagline and logo are changed in one place: the band’s details. PNG, JPG or SVG logos with a transparent or white background work best on PDFs.')}</p>

                {/* Quote + invoice redesign: the colour of the client's documents */}
                <Group>
                  <BrandColorPicker value={settings.brand_color} onChange={(brand_color) => setSettings({ ...settings, brand_color })} />
                </Group>

                <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-4">
                  <PillField
                    label={t('Signer full name')}
                    placeholder={t('Full name')}
                    value={settings.signer_name || ''}
                    onChange={(e) => setSettings({ ...settings, signer_name: e.target.value })}
                  />
                  <PillField
                    label={t('Signer role / title (optional)')}
                    placeholder={t('e.g. Bandleader')}
                    value={settings.signer_role || ''}
                    onChange={(e) => setSettings({ ...settings, signer_role: e.target.value })}
                  />
                </div>

                {/* Signature upload or draw pad */}
                <div data-pricing-part="signature" className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="bw-body-lg text-foreground">{t('Authorized signature (optional)')}</span>
                    <span className="bw-body-sm text-muted-foreground">{t("Appears bottom-right of the quote PDF above the signer's name.")}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Selector size="md" selected={signatureMode === 'upload'} onClick={() => setSignatureMode('upload')}>
                      {t('Upload image')}
                    </Selector>
                    <Selector size="md" selected={signatureMode === 'draw'} onClick={() => setSignatureMode('draw')}>
                      {t('Draw signature')}
                    </Selector>
                  </div>

                  {signatureMode === 'upload' ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="h-16 min-w-[160px] flex-1 px-4 rounded-[16px] bg-white border border-border flex items-center justify-center overflow-hidden">
                        {settings.signature_url ? (
                          <img src={settings.signature_url} alt={t('Signature preview')} className="max-h-12 w-auto object-contain" />
                        ) : (
                          <span className="bw-body-sm text-black/40">{t('No signature uploaded')}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input ref={sigInputRef} type="file" accept={pickerAccept('image/*')} onChange={handleSignatureFileChange} className="hidden" />
                        <PillButton
                          size="sm"
                          variant="outline"
                          fullWidth={false}
                          loading={uploadingSignature}
                          icon={<FileSignature className="w-3.5 h-3.5" />}
                          onClick={() => sigInputRef.current?.click()}
                        >
                          {settings.signature_url ? t('Replace') : t('Upload PNG')}
                        </PillButton>
                        {settings.signature_url && (
                          <IconButton
                            size="sm"
                            variant="ghost"
                            label={t('Remove signature')}
                            icon={<Trash2 />}
                            onClick={() => setSettings({ ...settings, signature_url: '' })}
                          />
                        )}
                      </div>
                      {sigError && (
                        <ActionError
                          className="w-full"
                          message={sigError}
                          action={{ label: t('Choose another'), onClick: () => sigInputRef.current?.click() }}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="relative w-full h-32 rounded-[16px] bg-white border border-border overflow-hidden touch-none">
                        <canvas
                          ref={sigCanvasRef}
                          width={600}
                          height={180}
                          onMouseDown={(e) => startSigDraw(e.clientX, e.clientY)}
                          onMouseMove={(e) => moveSigDraw(e.clientX, e.clientY)}
                          onMouseUp={endSigDraw}
                          onMouseLeave={endSigDraw}
                          onTouchStart={(e) => {
                            const touch = e.touches[0];
                            if (touch) startSigDraw(touch.clientX, touch.clientY);
                          }}
                          onTouchMove={(e) => {
                            const touch = e.touches[0];
                            if (touch) moveSigDraw(touch.clientX, touch.clientY);
                          }}
                          onTouchEnd={endSigDraw}
                          className="w-full h-full cursor-crosshair"
                        />
                        <div className="pointer-events-none absolute bottom-2 left-3 right-3 border-b border-black/15 pb-1">
                          <span className="bw-label-xs text-black/30">{t('Sign above the line')}</span>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <PillButton size="sm" variant="ghost" fullWidth={false} onClick={clearSigCanvas}>
                          {t('Clear pad')}
                        </PillButton>
                      </div>
                    </div>
                  )}
                </div>
              </Section>

              <Section spot="bank" title={t('Payment & bank account')} hint={t('Printed on quotes when bank details are enabled. Pick the format your bank uses.')}>
                {(() => {
                  const region = bankRegionOf(settings);
                  const setRegion = (r: BankRegion) => setSettings({ ...settings, bank_region: r });
                  return (
                    <>
                      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Bank account format')}>
                        <Selector size="md" selected={region === 'eu'} onClick={() => setRegion('eu')}>
                          {t('Europe · IBAN')}
                        </Selector>
                        <Selector size="md" selected={region === 'us'} onClick={() => setRegion('us')}>
                          {t('USA · ABA routing')}
                        </Selector>
                        <Selector size="md" selected={region === 'other'} onClick={() => setRegion('other')}>
                          {t('Other · SWIFT')}
                        </Selector>
                      </div>
                      <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-4">
                        <PillField
                          label={t('Account holder')}
                          placeholder={t('Name on the bank account')}
                          autoComplete="off"
                          value={settings.bank_account_holder || ''}
                          onChange={(e) => setSettings({ ...settings, bank_account_holder: e.target.value })}
                        />
                        {region === 'eu' ? (
                          <PillField
                            label="IBAN"
                            placeholder={t('Starts with the country code (ES, IT, DE…)')}
                            autoComplete="off"
                            autoCapitalize="characters"
                            className="[&_input]:font-mono [&_input::placeholder]:font-sans"
                            value={settings.bank_iban || ''}
                            onChange={(e) => setSettings({ ...settings, bank_iban: e.target.value.toUpperCase() })}
                          />
                        ) : (
                          <PillField
                            label={t('Account number')}
                            placeholder={region === 'us' ? t('Checking or savings account') : t('Bank account number')}
                            autoComplete="off"
                            inputMode={region === 'us' ? 'numeric' : undefined}
                            className="[&_input]:font-mono [&_input::placeholder]:font-sans"
                            value={settings.bank_account_number || ''}
                            onChange={(e) => setSettings({ ...settings, bank_account_number: e.target.value })}
                          />
                        )}
                        {region === 'us' && (
                          <PillField
                            label={t('Routing number (ABA)')}
                            placeholder={t('9 digits')}
                            autoComplete="off"
                            inputMode="numeric"
                            maxLength={9}
                            className="[&_input]:font-mono [&_input::placeholder]:font-sans"
                            value={settings.bank_routing_number || ''}
                            onChange={(e) =>
                              setSettings({ ...settings, bank_routing_number: e.target.value.replace(/\D/g, '').slice(0, 9) })
                            }
                          />
                        )}
                        <PillField
                          label={region === 'eu' ? t('BIC (optional)') : region === 'us' ? t('SWIFT, for international wires (optional)') : 'SWIFT / BIC'}
                          placeholder={t('8 or 11 characters')}
                          autoComplete="off"
                          autoCapitalize="characters"
                          className="[&_input]:font-mono [&_input::placeholder]:font-sans"
                          value={settings.bank_bic_swift || ''}
                          onChange={(e) => setSettings({ ...settings, bank_bic_swift: e.target.value.toUpperCase() })}
                        />
                        <PillField
                          label={t('Bank name (optional)')}
                          placeholder={t('Your bank')}
                          value={settings.bank_name || ''}
                          onChange={(e) => setSettings({ ...settings, bank_name: e.target.value })}
                        />
                      </div>
                    </>
                  );
                })()}
                <PillField
                  label={t('Default payment terms')}
                  placeholder={t('e.g. Deposit on booking, balance on the event date')}
                  value={settings.default_payment_terms || ''}
                  onChange={(e) => setSettings({ ...settings, default_payment_terms: e.target.value })}
                />
                {/* Card payments: the band's own Stripe payment link, offered on the final balance (168).
                    BandWith never takes the money. PayPal shows only with ONLINE_DEPOSITS_ENABLED. */}
                <div data-pricing-part="card" className="flex flex-col gap-3 pt-2">
                  <span className="bw-label-sm text-muted-foreground">{t('Card payments')}</span>
                  <PillField
                    label={t('Stripe payment link')}
                    placeholder="https://buy.stripe.com/…"
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={settings.stripe_payment_link || ''}
                    onChange={(e) => setSettings({ ...settings, stripe_payment_link: e.target.value.trim() })}
                    error={
                      settings.stripe_payment_link && !safePaymentUrl(settings.stripe_payment_link)
                        ? t('Paste a link that starts with https://')
                        : undefined
                    }
                  />
                  <p className="bw-body-sm text-muted-foreground">
                    {t('Made in your Stripe account. The final balance shows the client a button to pay by card; the money goes straight to you.')}
                  </p>
                  {ONLINE_DEPOSITS_ENABLED && (
                    <>
                      <span className="bw-label-sm text-muted-foreground pt-2">{t('Online deposit links')}</span>
                      <PillField
                        label={t('PayPal link')}
                        placeholder="https://paypal.me/…"
                        value={settings.paypal_link || ''}
                        onChange={(e) => setSettings({ ...settings, paypal_link: e.target.value })}
                      />
                    </>
                  )}
                </div>
              </Section>

              <Section title={t('Band contact & legal details')} hint={t('Contact details and optional fiscal information for agency or corporate quotes.')}>
                <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-4">
                  <PillField
                    label={t('Booking contact email')}
                    type="email"
                    placeholder="booking@yourband.com"
                    value={settings.contact_email || ''}
                    onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
                  />
                  <PillField
                    label={t('Contact phone / WhatsApp')}
                    type="tel"
                    placeholder={t('Phone with country code')}
                    value={settings.contact_phone || ''}
                    onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
                  />
                  <PillField
                    label={t('Website / portfolio (optional)')}
                    placeholder="yourband.com"
                    value={settings.website || ''}
                    onChange={(e) => setSettings({ ...settings, website: e.target.value })}
                  />
                  <PillField
                    label={t('Legal / company name (optional)')}
                    placeholder={t('Registered company name')}
                    value={settings.legal_company_name || ''}
                    onChange={(e) => setSettings({ ...settings, legal_company_name: e.target.value })}
                  />
                  <PillField
                    label={t('Tax / VAT ID (optional)')}
                    placeholder={t('VAT number, EIN or tax ID')}
                    value={settings.tax_vat_id || ''}
                    onChange={(e) => setSettings({ ...settings, tax_vat_id: e.target.value })}
                  />
                  <PillField
                    label={t('Registered legal address (optional)')}
                    placeholder={t('Street, city, postcode, country')}
                    value={settings.legal_address || ''}
                    onChange={(e) => setSettings({ ...settings, legal_address: e.target.value })}
                  />
                </div>
              </Section>

              <Section
                title={t('Quote PDF disclaimer')}
                hint={t('Validity note printed beneath the event date on PDF quotes. Use {days} for the validity period.')}
                action={
                  <PillButton
                    size="sm"
                    variant="ghost"
                    fullWidth={false}
                    className="-mr-3"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        default_quote_disclaimer: DEFAULT_QUOTE_DISCLAIMER,
                      })
                    }
                  >
                    {t('Reset text')}
                  </PillButton>
                }
              >
                <label className="flex flex-col gap-2">
                  <span className="sr-only">{t('Default quote disclaimer text')}</span>
                  <textarea
                    rows={4}
                    value={settings.default_quote_disclaimer || DEFAULT_QUOTE_DISCLAIMER}
                    onChange={(e) => setSettings({ ...settings, default_quote_disclaimer: e.target.value })}
                    className="w-full rounded-[24px] bg-field border border-border p-4 bw-body-sm text-foreground outline-none focus:border-foreground resize-none"
                  />
                </label>
              </Section>
            </>,
          )}
          <AboveButtonSlot />
          {/* Every rate and service, not one part's: at the end of the page. */}
          {pricesReady && (
            <div className="pt-3 px-1">
              <PillButton size="md" variant="outline" fullWidth={false} icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={() => setConfirmingReset(true)}>
                {t('Reset to recommended defaults')}
              </PillButton>
              <ConfirmSheet
                open={confirmingReset}
                title={t('Reset rates and services?')}
                body={t('They go back to the recommended defaults. Currency, tax, payment and band details stay as they are.')}
                confirmLabel={t('Reset')}
                destructive
                onConfirm={handleReset}
                onCancel={() => setConfirmingReset(false)}
                zIndex={180}
              />
            </div>
          )}
        </div>
        </FoldColumn>
      </div>

      {/* What a quote comes to with these prices, always in sight, and Save: the same foot as New quote. */}
      <div className="shrink-0 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <div className="px-4 max-w-2xl mx-auto w-full flex flex-col gap-3">
          {!laptop && <AboveButton>{sample}</AboveButton>}
          {save.error && !savePricesFailed && <ActionError message={save.error} onRetry={() => void save.retry()} retrying={saving} />}
          {savePricesFailed && (
            <p role="alert" className="bw-body-sm text-destructive text-center">
              {t("Couldn't load your prices.")}
            </p>
          )}
          {pricesReady && linkInvalid && (
            <button
              type="button"
              className="self-center min-h-11 px-4 rounded-full border-[1.5px] border-border-strong bw-button-sm text-foreground"
              onClick={() => showPart('branding', 'card')}
            >
              {t('Fix the link to save.')}
            </button>
          )}
          <PillButton spoken={savedSuccess || savePricesFailed ? undefined : t('Save changes')}
            // Rates nobody set yet, on the screen: Save says they are right as they are.
            idle={!dirty && !savePricesFailed && !save.unsettled && !savedSuccess && !(ratesUnsetRef.current && isPartOpen('rates'))}
            onClick={() => void save.run()}
            loading={saving}
            disabled={!pricesReady || linkInvalid}
            icon={savePricesFailed ? <RotateCcw className="w-[18px] h-[18px]" /> : <Check className="w-[18px] h-[18px]" />}
          >
            {savedSuccess ? t('Saved') : savePricesFailed ? t('Try again') : t('Save')}
          </PillButton>
        </div>
      </div>
      </AboveButtonHome>
      {guard.sheet}
    </motion.div>,
    document.body,
  );
};
