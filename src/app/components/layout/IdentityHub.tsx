import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { createPortal } from 'react-dom';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { readLocalPref, loadNotificationPrefs } from '@/lib/services/notificationPrefs';
import { holdPushStateOnFailure, restorePushStateAfterWipe } from '@/lib/pushRevocation';
import { supabase as authClient } from '@/lib/supabase';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { motion, AnimatePresence } from 'motion/react';
import { HEADER_SPRING } from '@/styles/motion';
import {
  Plus,
  ArrowUpRight,
  LogOut,
  Music,
  Box,
  FileSignature,
  CheckSquare,
  CurrencyIcon,
  Users,
  Wallet,
  Mail,
  IconSettings,
  Check,
  Upload,
  Trash2,
  Folder,
  Bell,
  Calendar,
  ChevronDown,
  Crown,
  Link as LinkIcon,
  Lock,
  ScrollText,
  Search,
  UserPlus,
  Star,
} from '@/app/components/icons';
import { requestInviteSheet } from '@/app/components/notifications/InviteNoticeActions';
import { askSpot } from '@/lib/spotlight';
import { usePaymentOnItsWay } from '@/lib/planArrival';
import { openBandFiles } from '@/lib/bandFilesPage';
import { BandAvatar } from '@/app/components/bw';
import { IconButton, NavBackButton, SearchField } from '@/app/components/bw/Screen';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { searchHub, type HubPlace } from '@/app/components/band/hub/hubSearch';
import { appLockSupported } from '@/lib/appLock';
import { analyticsAvailable } from '@/lib/appAnalytics';
import { hubWords } from '@/app/components/band/hub/hubWords';
import { useLeaveReview } from '@/app/components/band/hub/useLeaveReview';
import { useRailCover } from '@/lib/railActions';
import { longestWord } from '@/lib/textScale';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { Band } from '@/app/data/bands';
import { NotificationItem } from '@/app/data/notifications';
import { useAuth } from '@/lib/AuthContext';
import { signOutCancelled } from '@/lib/signOutGate';
import { useBand } from '@/lib/BandContext';
import { useBandFeatures } from '@/lib/bandFeatures';
import { updateBand } from '@/lib/services/bands';
import { BandColorPicker } from '@/app/components/band/BandColorPicker';
import { memberPlanRowShown } from '@/app/components/plans/MemberPlanRow';
import { notificationStatusText } from '@/lib/notificationStatus';
import { Capacitor } from '@capacitor/core';
import { usePlan } from '@/lib/usePlan';
import { mustNotBuy, planLine, planName, planUpgradeShown } from '@/lib/planText';
import { usePosture } from '@/lib/posture';
import { chosenBandColor, resolveBandColors, withBandColor, type BandColorKey } from '@/lib/bandColor';
import {
  uploadBandBrandingAsset,
  saveBandPricingChanges,
  clearBandPricingIfUnchanged,
  isNeverSavedPricing,
  PricesNotReadError,
  type BandPricingSettings,
} from '@/lib/services/pricing';
import { personName, personInitials, hasRealName } from '@/lib/personName';
import { isHiddenAppleEmail } from '@/lib/appleAccount';
import { wipeAfterFailedSignOut } from '@/lib/signOutWipe';
import { markSignOutFailed } from '@/lib/signOutNotice';
import { useT } from '@/lib/i18n';
import { NoMatch } from '@/app/components/ui/EmptyState';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { StartColumn, StartRows, type StartRow } from '@/app/components/bw/StartPage';
import { useAppVersion } from '@/lib/appVersion';
import { NewBadge, useNewBadge } from '@/app/components/onboarding/NewBadge';
import { useOnline } from '@/lib/offline/useOnline';
import { assetStatusParts, EMPTY_ASSET_STATUS, type AssetId, type AssetStatusCounts, type StatusPart, statusPartText } from '@/lib/assetStatus';
import { instrumentText } from '@/lib/instruments';
import { UserError, userMessage } from '@/lib/userError';
import { NotSavedError, RefusedError, useSaveAction } from '@/lib/saveAction';
import { runGuarded } from '@/lib/unsavedGuard';
import { ActionError, SaveStatus } from '@/app/components/bw/SaveStatus';
import { brandingImageError } from '@/lib/brandingImageError';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { useSystemBack } from '@/lib/backStack';
import { t as translate } from '@/lib/i18n';
import { pickerAccept } from '@/lib/filePick';

/**
 * What the band row that came back did not take (276): the server can keep
 * a detail as it was (a rule on the name, another admin's write first).
 * Null when everything sent is there.
 */
export function unsavedBandDetails(
  sent: { name: string; description: string | null; home_base_address: string | null; logo_url: string | null },
  saved: { name?: string | null; description?: string | null; home_base_address?: string | null; logo_url?: string | null } | null | undefined,
): string | null {
  if (!saved) return null;
  const norm = (v: string | null | undefined) => (v ?? '').trim();
  const missed: string[] = [];
  if (norm(saved.name) !== norm(sent.name)) missed.push(translate('Name not saved'));
  if ('description' in saved && norm(saved.description) !== norm(sent.description)) missed.push(translate('Bio not saved'));
  if ('home_base_address' in saved && norm(saved.home_base_address) !== norm(sent.home_base_address)) missed.push(translate('City not saved'));
  if ('logo_url' in saved && norm(saved.logo_url) !== norm(sent.logo_url)) missed.push(translate('Logo not saved'));
  if (missed.length === 0) return null;
  return missed.length === 1 ? missed[0] : translate('Some band details were not saved');
}

interface NotificationGroup {
  type: string;
  items: NotificationItem[];
}

/** The Band page's two tabs: the band's, and the person's own with the app's settings. */
/** A band's name too long for one line goes on two or three smaller ones, as in iPad's column: never cut. */
const HEAD_LINES = [{ size: 20, lines: 2 }, { size: 16, lines: 3 }] as const;

export type BandHalf = 'band' | 'you';

export interface IdentityHubProps {
  isOpen: boolean;
  onClose: () => void;
  bands: Band[];
  selectedBand: Band;
  setSelectedBand: (band: Band) => void;
  notificationGroups?: NotificationGroup[];
  unreadCount?: number;
  onNotificationClick?: (ids: number[], actionType: string) => void;
  onMarkAsRead?: (id: number) => void;
  onMarkGroupAsRead?: (ids: number[]) => void;
  entityCounts?: { templates: number; documents: number; inventory: number; repertoire: number; status?: AssetStatusCounts; unread?: AssetId[]; stale?: AssetId[]; bandId?: string };
  onEntityDetailClick?: (label: string) => void;
  onEditProfile?: () => void;
  onEditBand?: () => void;
  onAddEntity?: () => void;
  onOpenPricing?: () => void;
  onOpenBandSettings?: () => void;
  /** Band details are open: the app says so, as for every page beside this one. Left out, this page keeps it itself. */
  editingBand?: boolean;
  /** Open beneath what covers it (a gig, a notification): what was typed is still there. */
  bandDetailsKept?: boolean;
  onEditingBand?: (on: boolean) => void;
  onOpenBandFiles?: (bandId: string) => void;
  onOpenSettings?: (section?: string) => void;
  onBandUpdated?: () => void;
  /** Bands that have this account as a deputy (086): shows "Sub gigs". */
  deputyBandCount?: number;
  onOpenDeputyGigs?: () => void;
  /** "My money": the signed-in member's own pay in the current band (UX audit 12-15 D-1). */
  onOpenMyMoney?: () => void;
  /** Which of the page's two tabs is shown: the band's, or the person's own with the app's settings. */
  half?: BandHalf;
  /** A tab picked: what was open beside the list leaves first. */
  onHalf?: (half: BandHalf) => void;
  /** The tab left, put back on the way back to this opening of the page (src/app/nav/leftOpen.ts). */
  onRestoreHalf?: (half: BandHalf) => void;
  /** Delete band, for an admin alone in it: Members opens with its sheet. */
  onDeleteBand?: (bandId: string) => void;
  /** The page that stands beside this one on a wide screen: its row says so. */
  openBeside?: 'profile' | 'files' | 'pricing' | 'money' | 'band' | 'newBand' | null;
  /** The musician's own songs, across bands (My songs); left out, its row isn't there. */
  onOpenMySongs?: () => void;
  mySongsLine?: string;
  /** The band's name tapped: the sheet with every band, New band and Join a band. */
  onSwitchBand?: () => void;
  /** How the riders of the next gigs stand ("1 to send"). */
  ridersLine?: string | null;
}

const initialsOf = (name: string, fallback = 'BW') =>
  name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || fallback;

export const IdentityHub: React.FC<IdentityHubProps> = ({
  isOpen,
  onClose,
  selectedBand,
  entityCounts,
  onEntityDetailClick,
  onEditProfile,
  onEditBand,
  onAddEntity,
  onOpenPricing,
  editingBand,
  bandDetailsKept,
  onEditingBand,
  onOpenBandFiles = openBandFiles,
  onOpenBandSettings,
  onOpenSettings,
  deputyBandCount = 0,
  onOpenDeputyGigs,
  onOpenMyMoney,
  half: halfAsked = 'band',
  onHalf,
  onRestoreHalf,
  onDeleteBand,
  openBeside = null,
  onOpenMySongs,
  mySongsLine,
  onSwitchBand,
  ridersLine,
  onBandUpdated,
}) => {
  const { signOut: signOutOrThrow, user, profile } = useAuth();
  // A sign-out that throws is answered by a wipe below: the push revocation
  // it queued and a pending token deletion survive it (#287 round 10).
  // Held for this account only: anyone else signing in (here or in another
  // tab) before the restore drops it.
  const signOut = holdPushStateOnFailure(signOutOrThrow, {
    owner: () => user?.id,
    watchSignedIn: (onUser) => {
      const { data } = authClient.auth.onAuthStateChange((_event, session) => onUser(session?.user?.id ?? null));
      return () => data.subscription.unsubscribe();
    },
  });
  const t = useT();
  // Duo Laptop: the profile card sits on the Display, the rest on the Deck.
  const laptop = useLaptopPose();
  const { foldable } = usePosture();
  const appVersion = useAppVersion();
  // No real band (src/lib/bandFeatures.ts): a personal-calendar placeholder, so
  // no members and no band assets, only the way to a band.
  const isSolo = !useBandFeatures();
  const tourBadge = useNewBadge('tour');
  const {
    isAdmin: isBandAdmin,
    selectedBand: activeBandDetails,
    bands: realBandsList,
    refreshBands,
  } = useBand();

  // --bw-head-top: Laptop pose on iPhone Duo starts top bars beside the clock
  // block instead of below it (index.css); elsewhere it is unset.
  const topInset = 'max(var(--bw-head-top, var(--safe-top)), 12px)';

  // iPhone Duo: the profile covers the screen beneath, so its Back/Search
  // leave the rail; the hub keeps its own close (Figma "Identity / Who you are").
  useRailCover(isOpen, false, false);

  const [isScrolled, setIsScrolled] = useState(false);
  const isScrolledRef = useRef(false);
  // With no band there is one page, the person's own: no tabs.
  const half: BandHalf = isSolo ? 'you' : halfAsked;
  // Each tab keeps its own place in the scroll.
  const scroller = useRef<HTMLDivElement>(null);
  const tabScroll = useRef<Record<BandHalf, number>>({ band: 0, you: 0 });
  const shownHalf = useRef(half);
  // Read as the other tab is drawn, before this one goes: a slow device says it was scrolled only later.
  if (shownHalf.current !== half && scroller.current) tabScroll.current[shownHalf.current] = scroller.current.scrollTop;
  useLayoutEffect(() => {
    if (shownHalf.current === half) return;
    shownHalf.current = half;
    if (scroller.current) scroller.current.scrollTop = tabScroll.current[half];
  }, [half]);
  useLeftOpen<BandHalf>('identity', 'half', half, (was) => onRestoreHalf?.(was), { inList: true });

  useEffect(() => {
    if (!isOpen) {
      isScrolledRef.current = false;
      setIsScrolled(false);
      tabScroll.current = { band: 0, you: 0 };
    }
  }, [isOpen]);

  const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    tabScroll.current[shownHalf.current] = top;
    if (!isScrolledRef.current && top > 20) {
      isScrolledRef.current = true;
      setIsScrolled(true);
    } else if (isScrolledRef.current && top < 8) {
      isScrolledRef.current = false;
      setIsScrolled(false);
    }
  };

  const [editingHere, setEditingHere] = useState(false);
  const isEditingBandDetails = editingBand ?? editingHere;
  const setIsEditingBandDetails = onEditingBand ?? setEditingHere;
  const [editBandName, setEditBandName] = useState('');
  const [editBandDescription, setEditBandDescription] = useState('');
  const [editBandCity, setEditBandCity] = useState('');
  // Coordinates of the picked suggestion (travel fees use them); null when typed by hand.
  const [editBandCoords, setEditBandCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [editBandLogoUrl, setEditBandLogoUrl] = useState('');
  // Calendar color (lib/bandColor): the band's pick, null = Automatic.
  const savedBandColor = chosenBandColor(activeBandDetails?.settings);
  const [editBandColor, setEditBandColor] = useState<BandColorKey | null>(savedBandColor);
  // What Automatic gives this band among the viewer's bands.
  const automaticBandColor = activeBandDetails?.id
    ? resolveBandColors((realBandsList ?? []).map((b) => (b.id === activeBandDetails.id ? { id: b.id } : b)))[activeBandDetails.id]?.key
    : undefined;
  const [uploadingBandLogo, setUploadingBandLogo] = useState(false);
  // A picture that was not taken, said under its button (134).
  const [bandLogoError, setBandLogoError] = useState<string | null>(null);
  const bandLogoInputRef = useRef<HTMLInputElement | null>(null);

  // The band's details as the form last took them from the server: another
  // admin's save (277) changes what they changed, never what I typed.
  const serverBandDetails = {
    id: activeBandDetails?.id ?? null,
    name: activeBandDetails?.name || selectedBand.name || '',
    description: activeBandDetails?.description || '',
    city: activeBandDetails?.home_base_address || '',
    logo: activeBandDetails?.logo_url || '',
  };
  const bandFormBase = useRef(serverBandDetails);
  const editingBandRef = useRef(isEditingBandDetails);
  editingBandRef.current = isEditingBandDetails;
  /** The save running: its band, and the form (bandFormTurn) it was sent from. */
  const savingBandRef = useRef<{ id: string | null; turn: number } | null>(null);
  // Counts the times the form opened, closed or changed band: a save or a logo on its way belongs to one only.
  const bandFormTurn = useRef(0);
  /** Which details another admin changed while the form was open. */
  const [bandChangedElsewhere, setBandChangedElsewhere] = useState<Array<'name' | 'description' | 'city' | 'logo'>>([]);

  useEffect(() => {
    const server = serverBandDetails;
    const base = bandFormBase.current;
    bandFormBase.current = server;
    const sameBand = base.id === server.id;
    const saving = !!server.id && savingBandRef.current?.id === server.id && savingBandRef.current.turn === bandFormTurn.current;
    if (sameBand && editingBandRef.current && !saving) {
      // Typing while another admin saved (277): the form stays open; a detail
      // I left alone takes their value, one I changed keeps mine.
      const changed = (['name', 'description', 'city', 'logo'] as const).filter((k) => base[k] !== server[k]);
      if (changed.length === 0) return;
      const setters = { name: setEditBandName, description: setEditBandDescription, city: setEditBandCity, logo: setEditBandLogoUrl };
      for (const k of changed) setters[k]((mine) => (mine === base[k] ? server[k] : mine));
      setBandChangedElsewhere((was) => Array.from(new Set([...was, ...changed])));
      return;
    }
    setEditBandName(server.name);
    setEditBandDescription(server.description);
    setEditBandCity(server.city);
    setEditBandLogoUrl(server.logo);
    setEditBandColor(savedBandColor);
    // A place picked before belongs to that edit only.
    setEditBandCoords(null);
    setBandChangedElsewhere([]);
    setBandLogoError(null);
    if (!sameBand || !saving) setIsEditingBandDetails(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    savedBandColor,
    activeBandDetails?.id,
    activeBandDetails?.name,
    activeBandDetails?.description,
    activeBandDetails?.home_base_address,
    activeBandDetails?.logo_url,
    selectedBand.name,
  ]);

  const handleBandLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const turn = bandFormTurn.current;
    const here = () => bandFormTurn.current === turn;
    setUploadingBandLogo(true);
    setBandLogoError(null);
    try {
      const bandIdStr = activeBandDetails?.id || String(selectedBand.id || 'default');
      const url = await uploadBandBrandingAsset(bandIdStr, file, 'logo');
      if (here()) setEditBandLogoUrl(url);
    } catch (err) {
      console.error('Band logo upload failed:', err);
      if (here()) setBandLogoError(brandingImageError(err, t('The logo was not uploaded')));
    } finally {
      if (here()) setUploadingBandLogo(false);
      e.target.value = '';
    }
  };

  /** Saves the band's details; throws, in words, whatever was not saved (270, 275, 276). */
  const writeBandIdentity = async () => {
    const trimmedName = editBandName.trim();
    if (!trimmedName) throw new UserError(t('Give the band a name.'));
    const mine = { id: activeBandDetails?.id ?? null, turn: bandFormTurn.current };
    savingBandRef.current = mine;
    try {
      if (activeBandDetails?.id) {
        // The quotes' copy of the logo and home base changes only with them: a new name
        // or tagline writes nothing into the price list.
        const logoChanged = (editBandLogoUrl || '') !== (activeBandDetails.logo_url || '');
        const cityChanged = editBandCity.trim() !== (activeBandDetails.home_base_address || '').trim() || !!editBandCoords;
        const pricingChanges: Partial<BandPricingSettings> = {
          // Removed here: off the quotes too.
          ...(logoChanged ? { band_logo_url: editBandLogoUrl || '' } : {}),
          // A home base taken away leaves the quotes' starting point as it is.
          ...(cityChanged
            ? editBandCity.trim()
              ? {
                  band_origin_address: editBandCity.trim(),
                  // A new place without a picked point drops the old point
                  // (hub review): travel is never measured from the old place.
                  ...(editBandCoords
                    ? { band_origin_lat: editBandCoords.lat, band_origin_lng: editBandCoords.lng }
                    : { band_origin_lat: null as unknown as number, band_origin_lng: null as unknown as number }),
                }
              : // Emptied here: emptied on the quotes too, its point included, never back on reopening (275).
                { band_origin_address: '', band_origin_lat: null as unknown as number, band_origin_lng: null as unknown as number }
            : {}),
        };
        // A band with no price list yet (made in onboarding): the one written now also gets the
        // band's other detail, unchanged here, so its quotes have both the logo and the home base.
        // The service fills only on that first setup and only where still empty.
        const fillIfEmpty: Partial<BandPricingSettings> = {
          ...(!logoChanged && activeBandDetails.logo_url ? { band_logo_url: activeBandDetails.logo_url } : {}),
          ...(!cityChanged && activeBandDetails.home_base_address
            ? {
                band_origin_address: activeBandDetails.home_base_address,
                ...(typeof activeBandDetails.home_base_latitude === 'number' && typeof activeBandDetails.home_base_longitude === 'number'
                  ? { band_origin_lat: activeBandDetails.home_base_latitude, band_origin_lng: activeBandDetails.home_base_longitude }
                  : {}),
              }
            : {}),
        };
        // The price list first: when its save can't go through, the band is not half-saved.
        let pricesBefore: BandPricingSettings | null = null;
        let pricesWritten: BandPricingSettings | null = null;
        if (Object.keys(pricingChanges).length > 0) {
          try {
            pricesWritten = await saveBandPricingChanges(activeBandDetails.id, pricingChanges, {
              onRead: (read) => {
                pricesBefore = read;
              },
              fillIfEmpty,
            });
          } catch (err) {
            if (err instanceof PricesNotReadError) {
              // The band's prices couldn't be read: nothing is saved, Try again sends it all again.
              throw new UserError(t("Couldn't load your prices."));
            }
            throw err;
          }
        }
        try {
          // updateBand answers a failure instead of throwing it.
          const sent = {
            name: trimmedName,
            // null empties it; undefined left the old text in place (275).
            description: editBandDescription.trim() || null,
            home_base_address: editBandCity.trim() || null,
            // Its point follows the place (hub review): a picked one is written, an
            // emptied or retyped place drops the old one, so no travel from the old place.
            ...(editBandCoords
              ? { home_base_latitude: editBandCoords.lat, home_base_longitude: editBandCoords.lng }
              : editBandCity.trim() !== (activeBandDetails.home_base_address || '').trim()
                ? { home_base_latitude: null, home_base_longitude: null }
                : {}),
            // null takes the logo away; leaving the key out kept the old one (12-06).
            logo_url: editBandLogoUrl || null,
            // Only when changed: the other settings are not rewritten from a copy that may be old.
            ...(editBandColor !== savedBandColor ? { settings: withBandColor(activeBandDetails.settings, editBandColor) } : {}),
          };
          const res = await updateBand(activeBandDetails.id, sent as Parameters<typeof updateBand>[1]);
          // A refused update answers no row (PGRST116): not "Saved".
          if ((res.error as { code?: string } | null)?.code === 'PGRST116') throw new RefusedError(t('Not saved. You can’t change this anymore: ask a band admin.'));
          if (res.error) throw res.error;
          // The server can keep a detail as it was (276): what came back says what was saved.
          const notSaved = unsavedBandDetails(sent, res.data);
          if (notSaved) throw new NotSavedError(notSaved);
        } catch (err) {
          // The band didn't take it: its quotes get back what they had, so both still agree.
          const before = pricesBefore as BandPricingSettings | null;
          if (before && pricesWritten && isNeverSavedPricing(before)) {
            // It had no price list: take the one just written back (only if still unchanged),
            // never a list of defaults written as the undo.
            await clearBandPricingIfUnchanged(activeBandDetails.id, pricesWritten, before.currency).catch((undoErr) =>
              console.error('Failed to put the quotes back:', undoErr),
            );
          } else if (before) {
            const undo = Object.fromEntries(
              Object.keys(pricingChanges).map((key) => [key, before[key as keyof BandPricingSettings]]),
            ) as Partial<BandPricingSettings>;
            await saveBandPricingChanges(activeBandDetails.id, undo).catch((undoErr) =>
              console.error('Failed to put the quotes back:', undoErr),
            );
          }
          throw err;
        }
        await refreshBands();
        onBandUpdated?.();
      }
    } finally {
      if (savingBandRef.current === mine) savingBandRef.current = null;
    }
  };
  // The error stays by Save with Try again; "Saved" as the toast once the form closes.
  const bandSave = useSaveAction(writeBandIdentity, {
    fallback: t('Band details not saved'),
    toast: true,
    // The active band can change under the hub: its details are never the other one's.
    target: { id: serverBandDetails.id, name: serverBandDetails.name },
    onSaved: () => {
      setEditBandCoords(null);
      setBandChangedElsewhere([]);
      setIsEditingBandDetails(false);
    },
  });
  const savingBandDetails = bandSave.saving;
  // Something typed in the band's details: closing the hub or Back asks first.
  const bandFormDirty =
    isOpen &&
    // Covered by a gig or a notification, what was typed is still there, and still asked about.
    (isEditingBandDetails || !!bandDetailsKept) &&
    (editBandName.trim() !== serverBandDetails.name.trim() ||
      editBandDescription.trim() !== serverBandDetails.description.trim() ||
      editBandCity.trim() !== serverBandDetails.city.trim() ||
      editBandLogoUrl !== serverBandDetails.logo ||
      editBandColor !== savedBandColor ||
      !!editBandCoords ||
      // A picture on its way counts: leaving now would lose it.
      uploadingBandLogo);
  const showSavedBand = () => {
    setEditBandName(serverBandDetails.name);
    setEditBandDescription(serverBandDetails.description);
    setEditBandCity(serverBandDetails.city);
    setEditBandLogoUrl(serverBandDetails.logo);
    setEditBandColor(savedBandColor);
    setEditBandCoords(null);
    setBandChangedElsewhere([]);
    setBandLogoError(null);
  };
  // 219: refused for good (no longer an admin): what is saved, never what was typed.
  useEffect(() => {
    if (bandSave.refused) showSavedBand();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [bandSave.refused]);
  const closeBandForm = () => {
    showSavedBand();
    bandSave.reset();
    setIsEditingBandDetails(false);
  };
  const bandGuard = useLeaveGuard({
    dirty: bandFormDirty,
    busy: savingBandDetails,
    onSave: editBandName.trim() && !uploadingBandLogo ? () => bandSave.run() : undefined,
    saveError: bandSave.error,
    onLeave: closeBandForm,
  });
  useSystemBack(isOpen && isEditingBandDetails && !isSolo && (isBandAdmin || selectedBand.role === 'ADMIN'), () => {
    if (!savingBandDetails) bandGuard.leave(closeBandForm);
    return true;
  });
  const handleSaveBandIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBandName.trim() || uploadingBandLogo) return;
    void bandSave.run();
  };
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetBandSave } = bandSave;
  // Not the saved values put back by a refusal (219): its reason stays, and the fields read-only.
  const bandRefusedRef = useRef(false);
  bandRefusedRef.current = bandSave.refused;
  useEffect(() => {
    if (!bandRefusedRef.current) resetBandSave();
  }, [editBandName, editBandDescription, editBandCity, editBandLogoUrl, editBandColor, resetBandSave]);
  // A form just opened starts clean, and a logo picked in the one before it is not this one's.
  useEffect(() => {
    bandFormTurn.current += 1;
    setUploadingBandLogo(false);
    if (isEditingBandDetails) resetBandSave();
  }, [isEditingBandDetails, activeBandDetails?.id, resetBandSave]);

  const [pushEnabled, setPushEnabled] = useState(() => readLocalPref('push'));
  const [emailEnabled, setEmailEnabled] = useState(() => readLocalPref('email'));
  useEffect(() => {
    let cancelled = false;
    loadNotificationPrefs().then((prefs) => {
      if (cancelled || !prefs) return;
      if (prefs.push !== undefined) setPushEnabled(prefs.push);
      if (prefs.email !== undefined) setEmailEnabled(prefs.email);
    });
    return () => { cancelled = true; };
  }, []);

  // E-6: no master toggle here (it set push AND email, undoing Settings' own choices); the row opens Settings.

  // Sending queued offline edits first can take a few seconds: one tap only.
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const logOutOrWipe = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      const res = await signOut();
      // Called off ("You have N unsent changes" closed): still signed in.
      if (signOutCancelled(res)) {
        setSigningOut(false);
        return;
      }
      const { error } = res;
      if (error) {
        // Still signed in: reloading would only bring the session back.
        console.error('Logout failed:', error);
        setSignOutError(t('Couldn’t sign out. Try again.'));
        setSigningOut(false);
        return;
      }
      onClose();
      window.location.href = '/';
    } catch (e) {
      console.error('Logout failed:', e);
      // Wiped, but not what sign-out keeps (the refused notes, the recordings' cleanup marks, #296 round 7),
      // nor the device's privacy choices (a crash-report opt-out stays off, #277): signOutWipe keeps both.
      await wipeAfterFailedSignOut();
      window.location.href = '/';
      restorePushStateAfterWipe();
    }
  };
  // The wipe itself can fail (#296's async wipe, Claude delta review #287
  // r10): the held push state still comes back, then the page reloads.
  // If the session survived it, the reload brings the person back signed
  // in: the app then says so once (signOutNotice.ts), instead of nothing.
  const handleLogout = () =>
    logOutOrWipe().catch((e) => {
      console.error('Logout wipe failed:', e);
      restorePushStateAfterWipe();
      markSignOutFailed();
      window.location.href = '/';
    });

  // #230: on the web (not the phone app) push never arrives: the row says only what works here.
  const notificationStatus = notificationStatusText(t, { push: pushEnabled, email: emailEnabled, web: !Capacitor.isNativePlatform() });
  // E-4: members see the band's plan as one line under their band (a member who pays keeps the card).
  const bandPlan = usePlan(!isSolo && activeBandDetails?.id ? String(activeBandDetails.id) : null);
  const memberPlan = memberPlanRowShown(bandPlan);
  // Just paid: the plan is on its way, so nothing here sells one (walk 12-28, G3).
  const { payment } = usePaymentOnItsWay(bandPlan?.isAdmin && activeBandDetails?.id ? String(activeBandDetails.id) : null);

  const displayName = personName({ full_name: profile?.full_name, email: user?.email }, t('User'));
  const displayEmail = user?.email || t('No email attached');
  // No name yet: the address stands in for it, and the card asks for a name.
  const missingName = !hasRealName({ full_name: profile?.full_name, email: user?.email });
  const displayInitials = personInitials({ full_name: profile?.full_name, email: user?.email }, 'BW');

  const roleLabel = selectedBand.role || (profile?.role ? profile.role.toUpperCase() : 'MEMBER');
  // Admin of a band: with no band there is nothing to run (no Edit, settings or pricing).
  const isAdmin = !isSolo && (isBandAdmin || roleLabel === 'ADMIN');

  const rosterMembers = activeBandDetails?.members || [];
  const lineupCount =
    selectedBand.members || activeBandDetails?.member_count || rosterMembers.length || 1;
  const myBandMember = rosterMembers.find((m) => m.user_id === user?.id);
  // Role tag under the name: profile instrument first, then this band's lineup entry.
  const formatInstrument = (raw?: string | null) => instrumentText(raw) || null;
  const myInstrument = formatInstrument(profile?.instrument) || formatInstrument(myBandMember?.instrument);
  const bandInitials =
    selectedBand.initials ||
    selectedBand.name
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() ||
    'BW';

  // With no signal, or after a read that failed, the rows say what was known, the same way; only the page's own "All in order" waits.
  const online = useOnline();
  // Contracts hold the client and the gig price: admins only (migration 075).
  const statusParts = assetStatusParts(entityCounts?.status ?? EMPTY_ASSET_STATUS, {
    repertoire: entityCounts?.repertoire ?? 0,
    inventory: entityCounts?.inventory ?? 0,
    documents: entityCounts?.documents ?? 0,
    templates: entityCounts?.templates ?? 0,
  });
  // Counted for this band, or nothing is known yet: not "0 songs", not "All in order".
  const counted = !!entityCounts?.bandId && (!activeBandDetails?.id || entityCounts.bandId === String(activeBandDetails.id));
  /** Could not be counted (no signal, never counted here) or not read yet: no number, never "0 songs". */
  const uncounted = (id: AssetId) => !counted || !!entityCounts?.unread?.includes(id);
  /** A tool's row: how many and how it stands ("17 songs · 2 learning"), and the same words for a screen reader. */
  const toolRow = (id: AssetId, title: string, icon: React.ReactNode, count?: number, unit?: string) => {
    const parts = counted ? statusParts[id] : [];
    const said = count === undefined || uncounted(id) ? [] : [`${count} ${unit}`];
    const words = parts.map(statusPartText);
    return (
      <HubRow
        testId={id === 'INVENTORY' ? 'hub-gear' : undefined}
        icon={icon}
        title={title}
        line={[...said, ...words].join(' · ')}
        attention={parts.some((p) => p.attention)}
        ariaLabel={[said.length ? `${title}: ${said[0]}` : title, ...words].join(', ')}
        onClick={() => onEntityDetailClick?.(id)}
      />
    );
  };

  // Who can do what a member can't (2.0): said by name, never a button that refuses.
  const adminNames = rosterMembers
    .filter((m) => m.role === 'admin' && m.is_active !== false)
    .map((m) => m.stage_name || personName(m.profile, ''))
    .filter(Boolean);
  const askAdmin = adminNames.length > 0 ? t('Ask {name}', { name: adminNames.slice(0, 2).join(` ${t('or')} `) }) : t('Ask a band admin');

  // Alone in the band (a test band): leaving it is deleting it (216).
  const aloneAdmin = isAdmin && rosterMembers.filter((m) => m.is_active !== false).length === 1 && rosterMembers.some((m) => m.user_id === user?.id);

  const leaveBandForm = () => {
    if (!savingBandDetails) bandGuard.leave(closeBandForm);
  };
  // The band's logo and color: over its name on the page; on the Duo as a laptop they are on the upright half.
  const bandLook = (
    <>
      {/* Logo row: in a narrow pane (phone, closed Duo) the buttons go under the text instead of cutting it. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="w-12 h-12 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center overflow-hidden shrink-0">
          {editBandLogoUrl ? (
            <img
              src={editBandLogoUrl}
              alt={t('Band logo')}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="bw-label-md">{bandInitials}</span>
          )}
        </div>
        <div className="flex flex-col min-w-0 flex-1 basis-[8rem] gap-0.5">
          <span className="bw-label-md text-foreground whitespace-nowrap">{t('Band logo')}</span>
          <span className="bw-body-sm text-muted-foreground">
            {t('Band card, switcher & quote PDFs')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <PillButton
            size="sm"
            variant="outline"
            fullWidth={false}
            onClick={() => bandLogoInputRef.current?.click()}
            loading={uploadingBandLogo}
            // The save closes the form: a picture picked now would be lost.
            disabled={savingBandDetails}
            icon={<Upload aria-hidden className="w-3.5 h-3.5" />}
          >
            {editBandLogoUrl ? t('Change') : t('Upload')}
          </PillButton>
          {editBandLogoUrl && (
            <IconButton
              label={t('Remove logo')}
              variant="ghost"
              size="sm"
              icon={<Trash2 aria-hidden />}
              onClick={() => setEditBandLogoUrl('')}
              className="text-destructive"
            />
          )}
        </div>
      </div>

      {bandLogoError && (
        <ActionError
          message={bandLogoError}
          action={{ label: t('Choose another'), onClick: () => bandLogoInputRef.current?.click() }}
        />
      )}

      <BandColorPicker value={editBandColor} onChange={setEditBandColor} automatic={automaticBandColor} />
    </>
  );
  // The band's details on their own page, as Edit profile.
  const bandDetailsPage = createPortal(
    <AnimatePresence>
      {isOpen && isEditingBandDetails && isAdmin && (
        <motion.form
          key="band-details"
          aria-labelledby="band-details-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onSubmit={handleSaveBandIdentity}
          className="bw-pane-detail bw-pane-one bw-identity-detail bw-fold-form fixed inset-0 z-[100] flex flex-col overflow-hidden bg-background text-foreground"
        >
          {/* On the Duo as a laptop: logo and color on the upright half, under the title; the fields and Save on the
              Deck, all in view. Typing, the page scrolls as one. */}
          <div className={cn('shrink-0 flex flex-col', laptop && 'max-h-[var(--bw-display-h)]')}>
            <header className="px-4 shrink-0 bg-background" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
              <div className="max-w-xl mx-auto w-full flex items-center gap-3 min-h-11">
                <NavBackButton label={t('Go back')} onClick={leaveBandForm} />
                <h2 id="band-details-title" className="bw-h2 text-foreground min-w-0 [overflow-wrap:anywhere]">{t('Edit band details')}</h2>
              </div>
            </header>
            {laptop && (
              <div className="flex-1 min-h-0 overflow-y-auto px-4">
                <div className="pt-6 pb-3 max-w-xl mx-auto w-full flex flex-col gap-6">
                  <fieldset disabled={bandSave.refused} className="contents">{bandLook}</fieldset>
                </div>
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto px-4">
            <div className={cn('max-w-xl mx-auto w-full flex flex-col', laptop ? 'pt-3 pb-3 gap-5' : 'pt-6 pb-6 gap-6')}>
              {/* Refused for good (219): the saved details, read-only. */}
              <fieldset disabled={bandSave.refused} className="contents">
                {!laptop && bandLook}
                {/* Kept here in every pose: the Duo folded while a picture is being chosen doesn't lose it. */}
                <input
                  ref={bandLogoInputRef}
                  type="file"
                  accept={pickerAccept('image/*')}
                  onChange={handleBandLogoFileChange}
                  className="hidden"
                />

                <PillField
                  id="hub-band-name"
                  label={t('Band name')}
                  type="text"
                  required
                  value={editBandName}
                  onChange={(e) => setEditBandName(e.target.value)}
                  placeholder={t('e.g. Bandazz')}
                />

                {/* Home base city with place suggestions (same search as venues). */}
                <div className="flex flex-col gap-2 w-full">
                  <label htmlFor="hub-band-city" className="bw-label-sm text-muted-foreground">
                    {t('Home base city')}
                  </label>
                  <div className="flex items-center gap-3 h-[52px] px-4 rounded-full border bg-field border-border text-foreground focus-within:border-2 focus-within:border-foreground">
                    <VenueAutocomplete
                      inputId="hub-band-city"
                      value={editBandCity}
                      onChange={(val) => {
                        setEditBandCity(val);
                        setEditBandCoords(null);
                      }}
                      onSelect={(place) => {
                        setEditBandCity(
                          [place.city || place.name, place.country].filter(Boolean).join(', ') || place.name,
                        );
                        setEditBandCoords(
                          typeof place.latitude === 'number' && typeof place.longitude === 'number'
                            ? { lat: place.latitude, lng: place.longitude }
                            : null,
                        );
                      }}
                      heading={t('Suggested places')}
                      placeholder={t('Start typing a city')}
                      className="text-[18px] font-medium normal-case"
                    />
                  </div>
                </div>

                <PillField
                  id="hub-band-bio"
                  label={t('Band bio / tagline (optional)')}
                  type="text"
                  value={editBandDescription}
                  onChange={(e) => setEditBandDescription(e.target.value)}
                  placeholder={t('e.g. Live Funk, Soul & Disco Collective')}
                />
                </fieldset>

                {aloneAdmin && activeBandDetails?.id && onDeleteBand && !bandSave.refused && (
                  <div className="flex flex-col gap-2 pt-2">
                    <PillButton
                      type="button"
                      variant="outline"
                      onClick={() => onDeleteBand(String(activeBandDetails.id))}
                      icon={<Trash2 aria-hidden className="w-5 h-5" />}
                      className="border-destructive text-destructive"
                    >
                      {t('Delete band')}
                    </PillButton>
                    <p className="px-1 bw-body-sm text-muted-foreground">{t('You are the only one in it')}</p>
                  </div>
                )}

                {bandChangedElsewhere.length > 0 && (
                  <p role="status" className="bw-body-sm text-muted-foreground">
                    {bandChangedElsewhere.length > 1
                      ? t('Another admin just changed these details.')
                      : bandChangedElsewhere[0] === 'name'
                        ? t('Another admin just changed the name.')
                        : bandChangedElsewhere[0] === 'city'
                          ? t('Another admin just changed the city.')
                          : bandChangedElsewhere[0] === 'logo'
                            ? t('Another admin just changed the logo.')
                            : t('Another admin just changed the bio.')}
                  </p>
                )}
            </div>
          </div>
          <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            <div className="max-w-xl mx-auto w-full flex flex-col gap-2">
              <SaveStatus save={bandSave} />
              {!bandSave.refused && (
                <PillButton spoken={t('Save changes')}
                  type="submit"
                  loading={savingBandDetails}
                  idle={!bandFormDirty && !bandSave.unsettled}
                  disabled={!editBandName.trim() || uploadingBandLogo}
                  icon={<Check aria-hidden className="w-[18px] h-[18px]" />}
                >
                  {t('Save')}
                </PillButton>
              )}
            </div>
          </div>
        </motion.form>
      )}
    </AnimatePresence>,
    document.body,
  );

  const openMembers = () => onEditBand?.();
  const openTool = (id: string) => onEntityDetailClick?.(id);
  const openFiles = () => activeBandDetails?.id && onOpenBandFiles(activeBandDetails.id);
  const openSettings = (section: string) => onOpenSettings?.(section);
  const review = useLeaveReview();

  // Everything on this page, and what is inside each: found by its name (2.0).
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);
  const noop = () => undefined;
  const w = hubWords(t);
  const places: HubPlace[] = [
    ...(isSolo
      ? []
      : [
          { id: 'members', title: t('Members'), inside: [{ title: t('Invite the band'), words: w.invite }, t('Pending invites'), { title: t('Leave band'), words: w.leaveBand }, t('Sub musicians')], open: openMembers },
          { id: 'repertoire', words: w.repertoire, title: t('Repertoire'), inside: [t('Songs'), t('Setlists'), t('Lyrics'), t('Chords')], open: () => openTool('REPERTOIRE') },
          { id: 'gear', words: w.gear, title: t('Gear'), inside: [t('Inventory'), t('Kits')], open: () => openTool('INVENTORY') },
          { id: 'todos', words: w.todos, title: t('To-dos'), inside: [t('To-do lists')], open: () => openTool('TODOS') },
          { id: 'riders', words: w.riders, title: t('Riders & stage'), inside: [t('Technical rider'), t('Stage plot'), t('Input list'), t('Monitor mixes')], open: () => openTool('RIDERS') },
          { id: 'documents', words: w.documents, title: t('Contracts & docs'), inside: [t('Contracts')], open: isAdmin ? () => openTool('DOCUMENTS') : noop, locked: isAdmin ? undefined : askAdmin },
          { id: 'files', words: w.files, title: t('Band files'), open: openFiles },
          { id: 'prices', words: w.prices, title: t('Prices & quotes'), inside: [t('Pricing, fees & services'), { title: t('Bank account'), words: w.bank }, { title: t('Musician fees'), words: w.fees }, t('Quote PDF style')], open: isAdmin ? () => onOpenPricing?.() : noop, locked: isAdmin ? undefined : askAdmin },
          {
            id: 'band',
            words: w.bandDetails,
            title: t('Band details'),
            inside: [t('Band name'), t('Band logo'), t('Band color'), t('Home base city'), t('Band bio'), ...(aloneAdmin ? [t('Delete band')] : [])],
            open: isAdmin ? () => { setQuery(''); setIsEditingBandDetails(true); } : noop,
            locked: isAdmin ? undefined : askAdmin,
          },
          ...(onSwitchBand ? [{ id: 'switch', words: w.switchBand, title: t('Switch band'), inside: [t('New band'), t('Join a band')], open: onSwitchBand }] : []),
        ]),
    { id: 'profile', words: w.profile, title: t('Your profile'), inside: [t('Your name'), t('Photo'), t('Instrument'), t('Phone')], open: () => onEditProfile?.() },
    ...(onOpenMyMoney ? [{ id: 'money', words: w.money, title: t('My money'), open: onOpenMyMoney }] : []),
    ...(onOpenMySongs ? [{ id: 'mysongs', title: t('My songs'), open: onOpenMySongs }] : []),
    ...(deputyBandCount > 0 && onOpenDeputyGigs ? [{ id: 'subs', title: t('Sub gigs'), open: onOpenDeputyGigs }] : []),
    ...(onOpenSettings
      ? [
          ...(isSolo ? [] : [{ id: 'plan', words: w.plan, title: t('Plan'), inside: [t('Upgrade'), t('Manage subscription')], open: memberPlan ? noop : () => openSettings('plan'), locked: memberPlan ? askAdmin : undefined }]),
          { id: 'notifications', words: w.notifications, title: t('Notifications'), inside: [t('Push notifications'), t('Email notifications'), t('Product news')], open: () => openSettings('notifications') },
          { id: 'calendar', words: w.calendar, title: t('Calendar sync'), inside: ['Google Calendar', 'Apple Calendar'], open: () => openSettings('calendar') },
          {
            id: 'privacy',
            title: t('Privacy & account'),
            inside: [{ title: t('Password'), words: w.password }, ...(appLockSupported() ? [{ title: t('App lock'), words: w.lock }] : []), t('Blocked people'), ...(analyticsAvailable() ? [t('Anonymous usage statistics')] : []), t('Send crash reports'), { title: t('Export my data'), words: w.export }, t('Terms of Service'), t('Privacy Policy'), { title: t('Delete account'), words: w.deleteAccount }],
            open: () => openSettings('privacy'),
          },
          { id: 'appearance', words: w.appearance, title: t('Appearance'), inside: [t('Theme'), t('Light'), t('Dark')], open: () => openSettings('appearance') },
          { id: 'language', words: w.language, title: t('Language'), open: () => openSettings('language') },
          { id: 'units', words: w.units, title: t('Units'), inside: [t('Kilometres'), t('Miles')], open: () => openSettings('units') },
          { id: 'start', title: t('Where you start from'), inside: [t('Address')], open: () => openSettings('start') },
          { id: 'offline', words: w.offline, title: t('Offline & sync'), open: () => openSettings('offline') },
          { id: 'duo', title: t('Laptop pose'), open: () => openSettings('duo') },
          { id: 'help', words: w.help, title: t('Help & support'), inside: [t('BandWith Academy'), t('Show the tour again'), t('Contact & FAQ')], open: () => openSettings('help') },
          { id: 'review', words: w.review, title: t('Leave a review'), open: review.open },
          { id: 'about', words: w.about, title: t('About'), open: () => openSettings('about') },
        ]
      : []),
    { id: 'signout', words: w.signOut, title: t('Sign out'), open: () => runGuarded(() => void handleLogout()) },
  ].filter((p) => p.id !== 'duo' || foldable);
  const found = searchHub(places, query);

  const searchField = <SearchField inline value={query} onChange={setQuery} label={t('Find a tool or a setting')} placeholder={t('Find a tool or a setting')} shortHint={t('Search')} />;

  const profileFace = profile?.avatar_url ? (
    <img src={profile.avatar_url} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
  ) : (
    <span aria-hidden data-held-size className="w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 text-foreground bw-label-md [--held-size:14px] flex items-center justify-center shrink-0">{displayInitials}</span>
  );

  const memberFaces = rosterMembers.length > 0 && (
    <span data-faces className="flex items-center shrink-0" aria-hidden>
      {rosterMembers.slice(0, 4).map((m) => {
        const mName = m.stage_name || personName(m.profile, 'M');
        const face = 'w-7 h-7 rounded-full -mr-1.5 last:mr-0 ring-2 ring-card shrink-0';
        return m.profile?.avatar_url ? (
          <img key={m.id} src={m.profile.avatar_url} alt="" className={cn(face, 'object-cover')} />
        ) : (
          <span key={m.id} className={cn(face, 'bg-background text-foreground bw-label-xs flex items-center justify-center')}>{initialsOf(mName, 'M')}</span>
        );
      })}
      {lineupCount > 4 && (
        <span className="w-7 h-7 rounded-full bg-background text-foreground bw-label-xs flex items-center justify-center ring-2 ring-card shrink-0">+{lineupCount - 4}</span>
      )}
    </span>
  );

  // First of all when it is missing: the band sees an address instead of a person.
  const nameAsk = missingName && (
    <button
      type="button"
      onClick={() => onEditProfile?.()}
      className="w-full rounded-[24px] bg-accent text-accent-foreground px-5 py-4 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="bw-label-md">{t('Add your name')}</span>
        <span className="bw-body-sm">{isHiddenAppleEmail(user?.email) ? t('Your band sees “Member” until you do.') : t('Your band sees your email until you do.')}</span>
      </span>
      <ArrowUpRight aria-hidden className="w-4 h-4 shrink-0" />
    </button>
  );

  // The band's plan, as words in its row: an upgrade when the plans are on, a payment on its way, what is wrong with one.
  const planTrouble = !!bandPlan?.enforced && (bandPlan.status === 'past_due' || mustNotBuy(bandPlan));
  const planSays = !bandPlan
    ? t('Checking your band’s plan…')
    : payment
      ? payment.mine
        ? t('Payment received, turning your plan on')
        : t('A payment for this plan is on its way')
      : planUpgradeShown(bandPlan)
        ? `${planName(bandPlan)} · ${t('Upgrade')}`
        : planTrouble || (bandPlan.enforced && (bandPlan.source === 'trial' || bandPlan.source === 'grant' || (!!bandPlan.billing?.holds && bandPlan.billing.state !== 'active')))
          ? `${planName(bandPlan)} · ${planLine(bandPlan, new Date())}`
          : planName(bandPlan);
  const planRow = onOpenSettings && <HubRow testId="plan-row" icon={<Crown />} title={t('Plan')} line={planSays} attention={planTrouble && !payment} onClick={() => openSettings('plan')} />;
  const bandGroup = !isSolo && (
    <>
      <HubGroup title={t('Music & stage')}>
        {toolRow('REPERTOIRE', t('Repertoire'), <Music />, entityCounts?.repertoire ?? 0, t('songs'))}
        <HubRow
          icon={<CheckSquare />}
          testId="hub-todos"
          title={t('To-dos')}
          line={counted && statusParts.TEMPLATES.length > 0 ? statusParts.TEMPLATES.map(statusPartText).join(' · ') : t('What each gig still needs')}
          attention={counted && statusParts.TEMPLATES.some((p) => p.attention)}
          onClick={() => openTool('TODOS')}
        />
        <HubRow icon={<ScrollText />} testId="hub-riders" title={t('Riders & stage')} line={ridersLine ?? t('Stage plot, inputs, who brings what')} onClick={() => openTool('RIDERS')} />
        {toolRow('INVENTORY', t('Gear'), <Box />, entityCounts?.inventory ?? 0, t('items'))}
      </HubGroup>
      <HubGroup title={t('People & files')} note={isAdmin ? undefined : t('Prices, contracts and the band’s details are the admins’: {ask}.', { ask: askAdmin.charAt(0).toLowerCase() + askAdmin.slice(1) })}>
        <HubRow
          icon={<Users />}
          title={t('Members')}
          line={lineupCount === 1 ? t('{count} musician', { count: lineupCount }) : t('{count} musicians', { count: lineupCount })}
          faces={memberFaces}
          ariaLabel={t('Members ({count})', { count: lineupCount })}
          onClick={openMembers}
        />
        {activeBandDetails?.id && <HubRow icon={<Folder />} title={t('Band files')} line={t('Shared with everyone')} ariaLabel={t('Band files')} open={openBeside === 'files'} onClick={openFiles} />}
      </HubGroup>
      {isAdmin && (
        <HubGroup title={t('Admins only')}>
          {toolRow('DOCUMENTS', t('Contracts & docs'), <FileSignature />, entityCounts?.documents ?? 0, t('files'))}
          <HubRow icon={<CurrencyIcon />} title={t('Prices & quotes')} line={t('Fees, services, bank account, PDF style')} open={openBeside === 'pricing'} onClick={() => onOpenPricing?.()} />
          <HubRow
            leading={<BandAvatar logoUrl={activeBandDetails?.logo_url} initials={bandInitials} alt="" className="w-11 h-11 border-[1.5px] border-border bw-label-md" heldSize={14} />}
            title={t('Band details')}
            line={activeBandDetails?.home_base_address || t('Name, logo, color, home base')}
            ariaLabel={t('Edit band details')}
            open={isEditingBandDetails}
            onClick={() => setIsEditingBandDetails(true)}
          />
          {planRow}
        </HubGroup>
      )}
      {/* A member who pays for the band still reaches the plan; any other member reads one line (E-4). */}
      {!isAdmin && !!bandPlan && onOpenSettings && (
        <HubGroup title={t('Plan')}>
          {memberPlan ? (
            <HubRow
              testId="member-plan-row"
              icon={<Crown />}
              title={t('{band} is on {plan}', { band: activeBandDetails?.name || selectedBand.name, plan: planName(bandPlan) })}
              line={t('Your admin manages the plan; you never pay for the band.')}
            />
          ) : (
            planRow
          )}
        </HubGroup>
      )}
    </>
  );

  // No band yet: the ways to one, and nothing that would need it.
  const noBandGroup = isSolo && (
    <HubGroup title={t('Playing in a band too?')} label={t('My calendar')}>
      <HubRow icon={<Plus />} title={t('Create a band')} line={t('Songs, gigs and people in one place')} ariaLabel={t('Create a band')} onClick={() => onAddEntity?.()} />
      {onSwitchBand && <HubRow icon={<LinkIcon />} title={t('Join a band')} line={t('With the code or the link they sent you')} ariaLabel={t('Join a band')} onClick={onSwitchBand} />}
    </HubGroup>
  );

  const mineGroup = (
    <HubGroup title={t('Your things')}>
      <HubRow
        leading={profileFace}
        title={displayName}
        line={missingName ? t('No name yet') : [myInstrument, t('Name, photo, instruments')].filter(Boolean).join(' · ')}
        ariaLabel={`${t('Edit profile')}: ${displayName}`}
        open={openBeside === 'profile'}
        onClick={() => onEditProfile?.()}
      />
      {onOpenMySongs && <HubRow icon={<Music />} title={t('My songs')} line={mySongsLine ?? t('Private, in every band you play in')} ariaLabel={t('My songs')} onClick={onOpenMySongs} />}
      {onOpenMyMoney && <HubRow icon={<Wallet />} title={t('My money')} line={t('Your pay, gig by gig')} open={openBeside === 'money'} onClick={onOpenMyMoney} />}
      {deputyBandCount > 0 && onOpenDeputyGigs && (
        <HubRow icon={<UserPlus />} title={t('Sub gigs')} line={deputyBandCount === 1 ? t('Requests from 1 band') : t('Requests from {count} bands', { count: deputyBandCount })} onClick={onOpenDeputyGigs} />
      )}
    </HubGroup>
  );

  const appGroup = onOpenSettings && (
    <HubGroup title={t('Settings')}>
      <HubRow icon={<Bell />} title={t('Notifications')} line={notificationStatus} onClick={() => openSettings('notifications')} />
      <HubRow icon={<Calendar />} title={t('Calendar sync')} line={t('Apple or Google Calendar')} onClick={() => openSettings('calendar')} />
      <HubRow icon={<IconSettings />} title={t('App settings')} line={t('Theme, language, units, offline')} onClick={() => openSettings('main')} />
      <HubRow icon={<Lock />} title={t('Privacy & account')} line={appLockSupported() ? t('App lock, your data, delete account') : t('Your data, delete account')} onClick={() => openSettings('privacy')} />
      <HubRow icon={<Mail />} title={t('Help & support')} line={t('Guides, the tour, write to us')} trailing={tourBadge.shown ? <NewBadge /> : undefined} onClick={() => openSettings('help')} />
      <HubRow icon={<Star />} title={t('Leave a review')} line={review.line} onClick={review.open} />
    </HubGroup>
  );

  // Beside the band's half, under whatever is opened there: what needs a look, who plays, and the way to add somebody.
  const lookText = (p: StatusPart) => {
    const n = p.count ?? 0;
    if (p.key === 'learning') return n === 1 ? t('1 song to learn') : t('{count} songs to learn', { count: n });
    if (p.key === 'toSign') return n === 1 ? t('1 contract to sign') : t('{count} contracts to sign', { count: n });
    if (p.key === 'due') return n === 1 ? t('1 to-do due this week') : t('{count} to-dos due this week', { count: n });
    if (p.key === 'repair') return n === 1 ? t('1 item in repair') : t('{count} items in repair', { count: n });
    return statusPartText(p);
  };
  // What could not be read (offline, an error) is never taken for "nothing waiting". Contracts are the admins'.
  const mine = (id: AssetId) => isAdmin || id !== 'DOCUMENTS';
  const notAllRead = !!entityCounts?.unread?.some(mine);
  const earlier = !online || !!entityCounts?.stale?.some(mine);
  const looks: StartRow[] = !counted ? [] : ([
    ['REPERTOIRE', t('Repertoire'), <Music key="r" />, () => openTool('REPERTOIRE')],
    ['TEMPLATES', t('To-dos'), <CheckSquare key="t" />, () => openTool('TODOS')],
    ['INVENTORY', t('Gear'), <Box key="g" />, () => openTool('INVENTORY')],
    ...(isAdmin ? [['DOCUMENTS', t('Contracts & docs'), <FileSignature key="d" />, () => openTool('DOCUMENTS')]] : []),
  ] as [AssetId, string, React.ReactNode, () => void][])
    // Songs that are ready ask for nothing: only what is still to do.
    .map(([id, title, icon, onClick]) => ({ icon, title: statusParts[id].filter((p) => ['learning', 'repair', 'missing', 'toSign', 'drafts', 'overdue', 'due'].includes(p.key)).map(lookText).join(' · '), line: title, onClick }))
    .filter((r) => r.title);
  // Everybody who plays, the column scrolls; one tapped opens their page in Members.
  const people: StartRow[] = rosterMembers.filter((m) => m.is_active !== false).map((m) => {
    const name = m.stage_name || personName(m.profile, 'M');
    return {
      id: String(m.id),
      icon: m.profile?.avatar_url ? <img src={m.profile.avatar_url} alt="" className="w-11 h-11 rounded-full object-cover" /> : <span className="bw-label-md">{initialsOf(name, 'M')}</span>,
      title: name,
      line: [formatInstrument(m.instrument), m.role === 'admin' ? t('Admin') : null].filter(Boolean).join(' · '),
      onClick: () => {
        if (m.user_id) askSpot({ kind: 'member', id: String(m.user_id) });
        openMembers();
      },
    };
  });
  const invite = () => {
    requestInviteSheet();
    openMembers();
  };
  const nothingLeft = counted && !notAllRead && looks.length === 0;
  const nothingWaiting = nothingLeft && !earlier;
  const besideTheBand = isOpen && half === 'band' && !isEditingBandDetails && (
    <StartColumn
      title={nothingWaiting ? t('All in order') : t('Needs a look')}
      line={
        !counted ? t('Checking…')
          : notAllRead || (nothingLeft && earlier) ? t('Not everything could be checked.')
          : nothingWaiting ? t('Nothing to learn, fix or sign, and no to-do due this week.')
          : undefined
      }
      rows={looks}
      testId="band-start"
      action={isAdmin ? <PillButton variant={people.length > 1 ? 'outline' : undefined} icon={<UserPlus aria-hidden className="w-5 h-5" />} onClick={invite}>{t('Invite', { context: 'verb' })}</PillButton> : undefined}
    >
      {people.length > 0 && <section aria-label={t('Who plays')} className="flex flex-col gap-3"><HomeLabel>{t('Who plays')}</HomeLabel><StartRows rows={people} /></section>}
    </StartColumn>
  );

  const results = (
    <section aria-label={t('Search results')} className="flex flex-col gap-3">
      {found.length > 0 && (
        <ul className="flex flex-col rounded-[24px] overflow-hidden bg-card divide-y divide-border">
          {found.map((m) => (
            <HubRow
              key={m.key}
              icon={m.place.locked ? <Lock /> : <Search />}
              title={m.title}
              line={[m.where, m.place.locked].filter(Boolean).join(' · ') || undefined}
              onClick={m.place.locked ? undefined : m.place.open}
            />
          ))}
        </ul>
      )}
    </section>
  );

  // The band's name on top, like Home; tapped, it changes band.
  const headName = isSolo ? displayName.split('@')[0] : activeBandDetails?.name || selectedBand.name;
  const headTall = !isSolo && onSwitchBand ? 92 : 72;
  const headTitle = (
    <motion.span
      data-head-part
      initial={false}
      animate={{ scale: isScrolled ? 0.52 : 1, y: isScrolled ? 6 : 5 }}
      transition={HEADER_SPRING}
      style={{ willChange: 'transform' }}
      className="block origin-top-left"
    >
      <FitText as="h1" text={headName} sizes={FIT.header} maxLines={1} thenLines={HEAD_LINES} className="bw-display text-foreground" data-head-name="" style={{ '--longest': longestWord(headName) } as React.CSSProperties} />
    </motion.span>
  );

  return (
    <>
    {bandDetailsPage}
    {besideTheBand}
    {bandGuard.sheet}
    {review.sheet}
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'tween', duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
          ref={scroller}
          onScroll={handleContainerScroll}
          {...leftScroll('identity', half)}
          className="bw-pane-hub fixed inset-0 z-[60] bg-background text-foreground overflow-y-auto overflow-x-hidden flex flex-col min-h-screen outline-none"
          style={{
            overscrollBehaviorX: 'none',
            touchAction: 'pan-y',
          }}
        >
          {/* ═══ STICKY HEADER (Expanded -> Compact Morph, Zero Layout Shift) ═══ */}
          <div
            className="bw-hub-head sticky top-0 z-30 shrink-0 pointer-events-none select-none"
            data-band-head={laptop ? undefined : ''}
            style={{ height: `calc(${topInset} + ${headTall}px)`, overflowAnchor: 'none' }}
          >
            <div className="absolute top-0 left-0 right-0 px-4 pointer-events-auto bg-background" style={{ paddingTop: topInset }}>
              <motion.div
                initial={false}
                animate={{ height: isScrolled ? 54 : headTall }}
                transition={HEADER_SPRING}
                data-home-head=""
                style={{ willChange: 'height', '--head-room': '0px' } as React.CSSProperties}
                className="max-w-[34rem] mx-auto w-full relative overflow-hidden"
              >
                <div className="flex flex-col bw-status-clear-shift">
                  <motion.span
                    data-head-part
                    initial={false}
                    animate={{ y: isScrolled ? 4 : 0, scale: isScrolled ? 0.9 : 1 }}
                    transition={HEADER_SPRING}
                    style={{ willChange: 'transform' }}
                    className="flex items-center gap-1.5 h-[14px] origin-top-left"
                  >
                    {/* No dot: red says "needs a look" in the rows below, lime says "live". */}
                    <span className="bw-label-sm text-muted-foreground leading-none">{isSolo ? t('Solo schedule') : isAdmin ? t('Admin') : t('Member')}</span>
                  </motion.span>
                  {!isSolo && onSwitchBand ? (
                    <button type="button" onClick={onSwitchBand} className="text-left flex flex-col cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[8px]">
                      {headTitle}
                      <motion.span
                        data-head-part
                        data-head-chevron
                        initial={false}
                        animate={{ y: isScrolled ? -14 : 11, opacity: isScrolled ? 0 : 1 }}
                        transition={HEADER_SPRING}
                        className="flex items-center gap-1.5 text-muted-foreground"
                      >
                        <span className="bw-label-sm leading-none">{t('Switch band')}</span>
                        <ChevronDown aria-hidden className="w-3 h-3" />
                      </motion.span>
                    </button>
                  ) : (
                    headTitle
                  )}
                </div>
                {/* No X (2.0): Band is a tab, and the tabs are the way out, as on Calendar and Chat. */}
              </motion.div>
            </div>
            {laptop && (
              <div className="bw-hub-fold absolute left-0 right-0 bottom-0 px-4 pointer-events-auto" style={{ paddingBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h) + 12px)' }}>
                <div className="max-w-xl mx-auto w-full">{searchField}</div>
              </div>
            )}
          </div>

          {/* ═══ SCROLLABLE CONTENT: the band's, then mine, then the app's (2.0) ═══ */}
          <div className="px-4 pt-4 pb-2 max-w-[608px] mx-auto w-full flex flex-col gap-8">
            {!isSolo && !query.trim() && (
              <SegmentedTabs label={t('What this page shows')} tabs={[{ value: 'band', label: t('The band'), name: true }, { value: 'you', label: t('You & settings'), name: true }]} value={half} onChange={(v) => { if (v !== half) onHalf?.(v); }} panelId={(v) => `bw-band-tab-${v}`} className="-mb-4" />
            )}
            {!laptop && searchField}
            <NoMatch read when={found.length === 0} query={query} onClear={() => setQuery('')} />
            {/* There before it says something, as NoMatch: a reader says only what changes in a place it knows. */}
            <p role="status" className="bw-label-sm text-muted-foreground -mb-5 empty:sr-only">
              {!query.trim() || found.length === 0 ? null : found.length === 1 ? t('1 result') : t('{count} results', { count: found.length })}
            </p>
            {query.trim() ? (
              results
            ) : (
              <>
                {nameAsk}
                {/* The tab picked, as a tab panel; with no band there are no tabs. */}
                <div
                  id={`bw-band-tab-${half}`}
                  {...(isSolo ? {} : { role: 'tabpanel', 'aria-label': half === 'band' ? t('The band') : t('You & settings') })}
                  className="flex flex-col gap-8"
                >
                {half === 'band' ? bandGroup : <>
                {noBandGroup}
                {mineGroup}
                {appGroup}
                {signOutError && (
                  <p role="alert" className="bw-body-sm text-destructive">
                    {signOutError}
                  </p>
                )}
                <PillButton
                  variant="outline"
                  // The profile can be half-typed in the column beside this one.
                  onClick={() => runGuarded(() => void handleLogout())}
                  loading={signingOut}
                  title={t('Sign out ({email})', { email: displayEmail })}
                  icon={<LogOut aria-hidden className="w-5 h-5" />}
                  className="border-destructive text-destructive"
                >
                  {t('Sign out')}
                </PillButton>
                <p className="-mt-4 bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {displayEmail}
                  <br />
                  {appVersion ? t('v{version} · Encrypted in transit and at rest', { version: appVersion }) : t('Encrypted in transit and at rest')}
                </p>
                </>}
                </div>
              </>
            )}

            {/* Bottom clearance spacer ensuring the footer cleanly clears the floating navbar */}
            <div className="shrink-0 pointer-events-none" style={{ height: 'var(--content-bottom-clearance, 136px)' }} aria-hidden="true" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
};
