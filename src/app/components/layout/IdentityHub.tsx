import React, { useState, useRef, useEffect } from 'react';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { useRevealOnOpen } from '@/app/hooks/useRevealOnOpen';
import { useDockAway } from '@/app/hooks/useDockAway';
import { readLocalPref, loadNotificationPrefs } from '@/lib/services/notificationPrefs';
import { exportMyData } from '@/lib/services/dataExport';
import { holdPushStateOnFailure, restorePushStateAfterWipe } from '@/lib/pushRevocation';
import { supabase as authClient } from '@/lib/supabase';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { motion, AnimatePresence } from 'motion/react';
import { HEADER_SPRING } from '@/styles/motion';
import {
  X,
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
  ChevronRight,
  Download,
  IconSettings,
  Check,
  Edit3,
  Upload,
  Trash2,
  Folder,
  Bell,
  RotateCcw,
} from '@/app/components/icons';
import { requestDeleteBandSheet } from '@/app/components/notifications/InviteNoticeActions';
import { openBandFiles } from '@/lib/bandFilesPage';
import { BandAvatar, DotText } from '@/app/components/bw';
import { HeaderAction, IconButton, Tag, ListRow } from '@/app/components/bw/Screen';
import { useRailCover, useRailOwnsChrome } from '@/lib/railActions';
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
import { PlanCard } from '@/app/components/plans/PlanCard';
import { MemberPlanRow, memberPlanRowShown } from '@/app/components/plans/MemberPlanRow';
import { notificationStatusText } from '@/lib/notificationStatus';
import { Capacitor } from '@capacitor/core';
import { usePlan } from '@/lib/usePlan';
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
import { useAppVersion } from '@/lib/appVersion';
import { NewBadge, useNewBadge } from '@/app/components/onboarding/NewBadge';
import { uuidToNumericId } from '@/lib/numericId';
import { assetStatusParts, EMPTY_ASSET_STATUS, type AssetId, type AssetStatusCounts, statusPartText } from '@/lib/assetStatus';
import { instrumentText } from '@/lib/instruments';
import { UserError, userMessage } from '@/lib/userError';
import { NotSavedError, RefusedError, useSaveAction } from '@/lib/saveAction';
import { runGuarded } from '@/lib/unsavedGuard';
import { ActionError, SaveStatus } from '@/app/components/bw/SaveStatus';
import { brandingImageError } from '@/lib/brandingImageError';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { useSystemBack } from '@/lib/backStack';
import { t as translate } from '@/lib/i18n';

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

export interface IdentityHubProps {
  isOpen: boolean;
  onClose: () => void;
  showCloseButton?: boolean;
  bands: Band[];
  selectedBand: Band;
  setSelectedBand: (band: Band) => void;
  notificationGroups?: NotificationGroup[];
  unreadCount?: number;
  onNotificationClick?: (ids: number[], actionType: string) => void;
  onMarkAsRead?: (id: number) => void;
  onMarkGroupAsRead?: (ids: number[]) => void;
  entityCounts?: { templates: number; documents: number; inventory: number; repertoire: number; status?: AssetStatusCounts; unread?: AssetId[] };
  onEntityDetailClick?: (label: string) => void;
  onEditProfile?: () => void;
  onEditBand?: () => void;
  onAddEntity?: () => void;
  onOpenPricing?: () => void;
  onOpenBandSettings?: () => void;
  /** Opened from Band settings' "Edit band details": the band card opens in edit mode. */
  startEditingBand?: boolean;
  onOpenSettings?: (section?: string) => void;
  onBandUpdated?: () => void;
  /** Bands that have this account as a deputy (086): shows "Sub gigs". */
  deputyBandCount?: number;
  onOpenDeputyGigs?: () => void;
  /** "My money": the signed-in member's own pay in the current band (UX audit 12-15 D-1). */
  onOpenMyMoney?: () => void;
}

/* Figma "Who you are": cards sit on bg/card in light and bg/sheet in dark. */
const HUB_CARD = 'bg-card text-card-foreground dark:bg-sheet dark:text-sheet-foreground';

/** The title: Display/LG, then the header's own steps. */
const HUB_TITLE = [44, ...FIT.header] as const;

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
  showCloseButton = false,
  bands,
  selectedBand,
  setSelectedBand,
  entityCounts,
  onEntityDetailClick,
  onEditProfile,
  onEditBand,
  onAddEntity,
  onOpenPricing,
  startEditingBand = false,
  onOpenBandSettings,
  onOpenSettings,
  deputyBandCount = 0,
  onOpenDeputyGigs,
  onOpenMyMoney,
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
  const railChrome = useRailOwnsChrome();

  const [isScrolled, setIsScrolled] = useState(false);
  const isScrolledRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      isScrolledRef.current = false;
      setIsScrolled(false);
    }
  }, [isOpen]);

  const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    if (!isScrolledRef.current && top > 20) {
      isScrolledRef.current = true;
      setIsScrolled(true);
    } else if (isScrolledRef.current && top < 8) {
      isScrolledRef.current = false;
      setIsScrolled(false);
    }
  };

  const [isEditingBandDetails, setIsEditingBandDetails] = useState(false);
  // The form opens inside the band's card: it comes into view, clear of the tab bar.
  const bandFormRef = useRevealOnOpen<HTMLFormElement>(isEditingBandDetails);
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
  // Name, tagline and logo are edited only here: Band settings sends the admin straight to the form.
  useEffect(() => {
    if (isOpen && startEditingBand && isBandAdmin && !isSolo) setIsEditingBandDetails(true);
  }, [isOpen, startEditingBand, isBandAdmin, isSolo]);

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
    isEditingBandDetails &&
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
  useSystemBack(bandFormDirty, () => {
    bandGuard.leave(closeBandForm);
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

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await exportMyData();
    } catch (err) {
      setExportError(userMessage(err, t('Couldn’t export your data.')));
    } finally {
      setExporting(false);
    }
  };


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

  const displayName = personName({ full_name: profile?.full_name, email: user?.email }, t('User'));
  const displayEmail = user?.email || t('No email attached');
  // No name yet: the address stands in for it, and the card asks for a name.
  const missingName = !hasRealName({ full_name: profile?.full_name, email: user?.email });
  const displayInitials = personInitials({ full_name: profile?.full_name, email: user?.email }, 'BW');

  const roleLabel = selectedBand.role || (profile?.role ? profile.role.toUpperCase() : 'MEMBER');
  // Admin of a band: with no band there is nothing to run (no Edit, settings or pricing).
  const isAdmin = !isSolo && (isBandAdmin || roleLabel === 'ADMIN');
  // The band form is open: the dock is away, so no field of it waits under it.
  // Only while the hub is open: closed with the form open, the tab bar
  // stayed away on every screen (12-20 case 27).
  useDockAway(isOpen && isEditingBandDetails && isAdmin);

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

  // Contracts hold the client and the gig price: admins only (migration 075).
  const allAssetShortcuts = [
    {
      id: 'REPERTOIRE',
      label: t('Repertoire'),
      count: entityCounts?.repertoire ?? 0,
      unit: t('songs'),
      icon: Music,
    },
    {
      id: 'INVENTORY',
      label: t('Gear & inventory'),
      count: entityCounts?.inventory ?? 0,
      unit: t('items'),
      icon: Box,
    },
    {
      id: 'DOCUMENTS',
      label: t('Contracts & docs'),
      count: entityCounts?.documents ?? 0,
      unit: t('files'),
      icon: FileSignature,
    },
    {
      id: 'TEMPLATES',
      label: t('To-do lists'),
      count: entityCounts?.templates ?? 0,
      unit: t('lists'),
      icon: CheckSquare,
    },
  ];
  const statusParts = assetStatusParts(entityCounts?.status ?? EMPTY_ASSET_STATUS, {
    repertoire: entityCounts?.repertoire ?? 0,
    inventory: entityCounts?.inventory ?? 0,
    documents: entityCounts?.documents ?? 0,
    templates: entityCounts?.templates ?? 0,
  });
  const partText = statusPartText;
  /** Could not be counted (no signal, never counted here): no number, never "0 songs". */
  const uncounted = (id: string) => !!entityCounts?.unread?.includes(id as AssetId);
  const assetShortcuts = isAdmin
    ? allAssetShortcuts
    : allAssetShortcuts.filter((item) => item.id !== 'DOCUMENTS');

  const profileCard = (
    <section aria-label={t('Your profile')} className={cn('p-5 rounded-[24px]', HUB_CARD)}>
      <div className="flex items-center gap-4">
        {profile?.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt={displayName}
            className="w-16 h-16 rounded-full object-cover shrink-0"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-accent text-accent-foreground bw-h2 flex items-center justify-center shrink-0">
            {displayInitials}
          </div>
        )}
        <div className="flex flex-col min-w-0 flex-1 gap-1">
          <h2
            className={cn(
              'text-foreground line-clamp-2',
              // An address in big uppercase type breaks mid-word: show it as text.
              missingName ? 'bw-body-lg font-semibold [overflow-wrap:anywhere]' : 'bw-h2 break-words'
            )}
          >
            {missingName && displayName.includes('@') ? (
              <>
                {displayName.slice(0, displayName.indexOf('@'))}
                <wbr />
                {displayName.slice(displayName.indexOf('@'))}
              </>
            ) : (
              displayName
            )}
          </h2>
          <span className="bw-body-sm text-muted-foreground truncate">{missingName ? t('No name yet') : displayEmail}</span>
          <div className="flex items-center gap-2 flex-wrap">
            <Tag variant={isAdmin ? 'accent' : 'subtle'}>{myInstrument || (roleLabel === 'ADMIN' ? t('Admin') : roleLabel === 'MEMBER' ? t('Member') : roleLabel)}</Tag>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onEditProfile?.();
          }}
          className="h-9 px-2 -mr-2 rounded-full flex items-center gap-2 text-accent-ink bw-button-sm shrink-0 self-start mt-1 active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Edit3 aria-hidden className="w-3.5 h-3.5" />
          <span>{t('Edit')}</span>
        </button>
      </div>
      {missingName && (
        <button
          type="button"
          onClick={() => onEditProfile?.()}
          className="mt-4 w-full rounded-[16px] bg-accent text-accent-foreground px-4 py-3 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex flex-col gap-0.5 min-w-0">
            <span className="bw-label-md">{t('Add your name')}</span>
            <span className="bw-body-sm opacity-80">{isHiddenAppleEmail(user?.email) ? t('Your band sees “Member” until you do.') : t('Your band sees your email until you do.')}</span>
          </span>
          <ArrowUpRight aria-hidden className="w-4 h-4 shrink-0" />
        </button>
      )}
    </section>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'tween', duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
          onScroll={handleContainerScroll}
          className="bw-pane-hub fixed inset-0 z-[60] bg-background text-foreground overflow-y-auto overflow-x-hidden flex flex-col min-h-screen"
          style={{
            overscrollBehaviorX: 'none',
            touchAction: 'pan-y',
          }}
        >
          {/* ═══ STICKY HEADER (Expanded -> Compact Morph, Zero Layout Shift) ═══ */}
          <div
            className="bw-hub-head sticky top-0 z-30 shrink-0 pointer-events-none select-none"
            style={{
              height: `calc(${topInset} + 72px)`,
              overflowAnchor: 'none',
            }}
          >
            <div
              className={cn(
                'absolute top-0 left-0 right-0 px-4 pointer-events-auto bg-background'
              )}
              style={{
                paddingTop: topInset,
              }}
            >
              <motion.div
                initial={false}
                animate={{
                  height: isScrolled ? 54 : 72,
                }}
                transition={HEADER_SPRING}
                style={{ willChange: 'height' }}
                className="max-w-[34rem] mx-auto w-full relative overflow-hidden"
              >
                <div className="flex flex-col pr-14 pt-2">
                  <motion.span
                    initial={false}
                    animate={{
                      y: isScrolled ? 2 : 0,
                      scale: isScrolled ? 0.9 : 1,
                    }}
                    transition={HEADER_SPRING}
                    style={{ willChange: 'transform' }}
                    className="bw-label-sm text-muted-foreground h-[14px] flex items-center origin-top-left"
                  >
                    {t('You & your band')}
                  </motion.span>
                  <motion.div
                    initial={false}
                    animate={{
                      scale: isScrolled ? 0.55 : 1,
                      y: isScrolled ? 2 : 4,
                    }}
                    transition={HEADER_SPRING}
                    style={{ willChange: 'transform' }}
                    className="origin-top-left"
                  >
                    {/* Fitted to what the X leaves of this pane (it ran under it on the 1024 tablet). */}
                    <FitText as="h1" text={t('Who you are')} sizes={HUB_TITLE} maxLines={1} wholeWords className="bw-display-lg text-foreground" />
                  </motion.div>
                </div>
                {(showCloseButton || railChrome) && (
                  <HeaderAction
                    label={t('Close Account Hub')}
                    variant="filled"
                    railProminent={false}
                    icon={<X />}
                    // Review: Discard forgets the edit too, so no guard is left behind.
                    onClick={() =>
                      bandGuard.leave(() => {
                        closeBandForm();
                        onClose();
                      })
                    }
                    className="absolute top-2 right-0 bw-status-clear-shift"
                  />
                )}
              </motion.div>
            </div>
            {laptop && <div className="bw-hub-fold absolute left-0 right-0 bottom-0 px-4 pointer-events-auto" style={{ paddingBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h) + 12px)' }}><div className="max-w-xl mx-auto w-full">{profileCard}</div></div>}
          </div>

          {/* ═══ SCROLLABLE CONTENT ═══ */}
          <div className="px-4 pt-5 pb-2 max-w-xl mx-auto w-full flex flex-col gap-4">
            {/* ═══ 1. PROFILE CARD ═══ */}
            {!laptop && profileCard}

            {/* My money (D-1): your own pay in this band, one tap from the menu. */}
            {!isSolo && onOpenMyMoney && (
              <ListRow
                className={cn('rounded-[24px] px-5', HUB_CARD)}
                icon={<Wallet aria-hidden className="w-5 h-5" />}
                title={t('My money')}
                subtitle={t('Your pay, gig by gig')}
                onClick={onOpenMyMoney}
              />
            )}

            {/* The band's plan, on the first level and set apart (owner 12-13): Settings → Plan.
                A member's plan is one plain line further down (E-4). */}
            {!isSolo && activeBandDetails?.id && onOpenSettings && !memberPlan && (
              <PlanCard
                bandId={String(activeBandDetails.id)}
                bandName={activeBandDetails.name || selectedBand.name}
                onOpen={() => onOpenSettings('plan')}
              />
            )}

            {/* Deputy for other bands (086): their requests, answered in the app */}
            {deputyBandCount > 0 && onOpenDeputyGigs && (
              <ListRow
                className={cn('rounded-[24px] px-5', HUB_CARD)}
                icon={<Users aria-hidden className="w-5 h-5" />}
                title={t('Sub gigs')}
                subtitle={deputyBandCount === 1 ? t('Requests from 1 band') : t('Requests from {count} bands', { count: deputyBandCount })}
                onClick={onOpenDeputyGigs}
              />
            )}

            {/* ═══ 2. CURRENT BAND & LINEUP ═══ */}
            <section
              aria-label={isSolo ? t('My calendar') : t('Current band')}
              className={cn('p-5 rounded-[24px] flex flex-col gap-4', HUB_CARD)}
            >
              {/* Band identity row */}
              <div className="flex items-center gap-4">
                <BandAvatar
                  logoUrl={activeBandDetails?.logo_url}
                  initials={bandInitials}
                  alt={selectedBand.name}
                  className="w-16 h-16 border-[1.5px] border-border bw-h2"
                />

                <div className="flex flex-col min-w-0 flex-1 gap-2">
                  <h3 className="bw-h2 text-foreground line-clamp-2 break-words">
                    {isSolo ? t('My calendar') : activeBandDetails?.name || selectedBand.name}
                  </h3>
                  <div className="flex items-center gap-1 flex-wrap">
                    {isSolo ? (
                      <Tag>{t('Solo schedule')}</Tag>
                    ) : (
                      <>
                        <Tag>
                          {lineupCount === 1 ? t('{count} musician', { count: lineupCount }) : t('{count} musicians', { count: lineupCount })}
                        </Tag>
                        <Tag>{isAdmin ? t('Band admin') : t('Band member')}</Tag>
                      </>
                    )}
                  </div>
                  {(activeBandDetails?.home_base_address || activeBandDetails?.description) && (
                    <span className="bw-body-sm text-muted-foreground truncate">
                      {[activeBandDetails?.home_base_address, activeBandDetails?.description]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    aria-expanded={isEditingBandDetails}
                    onClick={() => (isEditingBandDetails ? bandGuard.leave(closeBandForm) : setIsEditingBandDetails(true))}
                    className={cn(
                      'h-9 rounded-full flex items-center gap-2 bw-button-sm shrink-0 self-start mt-1 active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isEditingBandDetails
                        ? 'px-3 bg-surface-inverse text-surface-inverse-foreground'
                        : 'px-2 -mr-2 text-accent-ink'
                    )}
                  >
                    {isEditingBandDetails ? (
                      <X aria-hidden className="w-3.5 h-3.5" />
                    ) : (
                      <Edit3 aria-hidden className="w-3.5 h-3.5" />
                    )}
                    <span>{isEditingBandDetails ? t('Close') : t('Edit')}</span>
                  </button>
                )}
              </div>

              {/* Inline Edit Band Name & Details Drawer */}
              <AnimatePresence initial={false}>
                {isEditingBandDetails && isAdmin && (
                  <motion.form
                    ref={bandFormRef}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: 'easeInOut' }}
                    onSubmit={handleSaveBandIdentity}
                    className="overflow-hidden"
                  >
                    <div className="p-4 rounded-[16px] bg-foreground/[0.08] flex flex-col gap-4">
                      {/* Refused for good (219): the saved details, read-only. */}
                      <fieldset disabled={bandSave.refused} className="contents">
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

                        <input
                          ref={bandLogoInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleBandLogoFileChange}
                          className="hidden"
                        />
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

                      <SaveStatus save={bandSave} />

                      <div className="flex items-center gap-3">
                        <PillButton
                          size="md"
                          variant="outline"
                          className="flex-1 min-w-0"
                          // Cancel forgets the edit, a picked place included; with changes it asks first.
                          onClick={() => bandGuard.leave(closeBandForm)}
                        >
                          {bandSave.refused ? t('Close') : t('Cancel')}
                        </PillButton>
                        {!bandSave.refused && <PillButton
                          type="submit"
                          size="md"
                          className="flex-1 min-w-0"
                          loading={savingBandDetails}
                          disabled={!editBandName.trim() || uploadingBandLogo}
                          icon={<Check aria-hidden className="w-4 h-4" />}
                        >
                          {t('Save details')}
                        </PillButton>}
                      </div>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
              {bandGuard.sheet}

              {/* Members pill (opens lineup). No band, no members to open. */}
              {!isSolo && <button
                type="button"
                onClick={() => {
                  onEditBand?.();
                }}
                aria-label={t('Members ({count})', { count: lineupCount })}
                className="w-full px-4 py-3 rounded-full bg-foreground/[0.08] flex items-center gap-3 text-left transition-colors hover:bg-foreground/[0.12] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="bw-label-md text-foreground flex-1 min-w-0 truncate">{t('Members')}</span>
                {rosterMembers.length > 0 ? (
                  <span className="flex items-center shrink-0" aria-hidden>
                    {rosterMembers.slice(0, 4).map((m) => {
                      const mName =
                        m.stage_name || personName(m.profile, 'M');
                      const mInitials = initialsOf(mName, 'M');
                      return m.profile?.avatar_url ? (
                        <img
                          key={m.id}
                          src={m.profile.avatar_url}
                          alt={mName}
                          className="w-7 h-7 rounded-full object-cover -mr-1.5 last:mr-0 ring-2 ring-card shrink-0"
                        />
                      ) : (
                        <span
                          key={m.id}
                          className="w-7 h-7 rounded-full bg-card text-muted-foreground bw-label-sm flex items-center justify-center -mr-1.5 last:mr-0 ring-2 ring-card shrink-0"
                        >
                          {mInitials}
                        </span>
                      );
                    })}
                    {lineupCount > 4 && (
                      <span className="w-7 h-7 rounded-full bg-card text-muted-foreground bw-label-xs flex items-center justify-center ring-2 ring-card shrink-0">
                        +{lineupCount - 4}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-muted-foreground shrink-0">
                    <Users aria-hidden className="w-4 h-4" />
                    <span className="bw-label-sm">{lineupCount}</span>
                  </span>
                )}
                <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
              </button>}

              {isAdmin && (
                <PillButton
                  size="md"
                  variant="outline"
                  icon={<IconSettings aria-hidden className="w-[18px] h-[18px]" />}
                  onClick={() => {
                    if (onOpenBandSettings) {
                      onOpenBandSettings();
                    } else {
                      onOpenPricing?.();
                    }
                  }}
                >
                  {t('Band settings')}
                </PillButton>
              )}

              {/* 216: alone in the band, it can be deleted from here too (the
                  Delete sheet on Band members: name typed, paid plan checked). */}
              {isAdmin && rosterMembers.filter((m) => m.is_active !== false).length === 1 && rosterMembers.some((m) => m.user_id === user?.id) && (
                <PillButton
                  size="md"
                  variant="danger"
                  icon={<Trash2 aria-hidden className="w-[18px] h-[18px]" />}
                  onClick={() => {
                    if (activeBandDetails) requestDeleteBandSheet(activeBandDetails.id);
                    onEditBand?.();
                  }}
                >
                  {t('Delete band')}
                </PillButton>
              )}

              {/* Band Switcher / Multi-Band Section */}
              {bands.length > 1 ? (
                <div className="flex flex-col gap-3 pt-1">
                  <span className="bw-label-sm text-muted-foreground">{t('Your bands ({count})', { count: bands.length })}</span>

                  <div className="flex flex-col gap-2">
                    {bands.map((b) => {
                      // By id: two bands can have the same name.
                      const isActive = b.id === selectedBand.id;
                      const matchedRealBand = realBandsList?.find((rb) => uuidToNumericId(rb.id) === b.id);
                      const itemInitials = b.initials || initialsOf(b.name);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          // Typed details ask first, and a save running is waited for.
                          onClick={() => !isActive && runGuarded(() => setSelectedBand(b))}
                          aria-current={isActive ? 'true' : undefined}
                          className={cn(
                            'w-full px-4 py-3 rounded-[16px] text-left flex items-center gap-3 transition-colors active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isActive
                              ? 'bg-surface-inverse text-surface-inverse-foreground'
                              : 'bg-foreground/[0.08] text-foreground'
                          )}
                        >
                          <BandAvatar
                            logoUrl={matchedRealBand?.logo_url ?? b.logoUrl}
                            initials={itemInitials}
                            alt={b.name}
                            className="w-10 h-10 border-[1.5px] border-black/15 bw-label-md"
                          />
                          <span className="flex flex-col min-w-0 flex-1 gap-0.5">
                            {/* E-10: the role in words, no dot (it meant "not active" here, "member" elsewhere). */}
                            <span className="bw-label-xs">{b.role === 'ADMIN' ? t('Admin') : t('Member')}</span>
                            <span className="bw-h3 truncate">{b.name}</span>
                            <span
                              className={cn(
                                'bw-body-sm truncate',
                                isActive ? 'text-surface-inverse-foreground/70' : 'text-muted-foreground'
                              )}
                            >
                              {b.members === 1 ? t('{count} member', { count: b.members }) : t('{count} members', { count: b.members })}
                            </span>
                          </span>
                          {isActive ? (
                            <Tag variant="subtle" className="bg-background text-foreground">{t('Active')}</Tag>
                          ) : (
                            <span className="bw-label-xs text-muted-foreground shrink-0">{t('Switch')}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <PillButton size="md" variant="outline" icon={<Plus aria-hidden className="w-4 h-4" />} onClick={() => onAddEntity?.()}>
                    {t('New band')}
                  </PillButton>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <span className="bw-body-sm text-muted-foreground">{isSolo ? t('Playing in a band too?') : t('Playing in another act?')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onAddEntity?.();
                    }}
                    className="h-9 px-2 -mr-2 rounded-full text-accent-ink bw-button-sm flex items-center gap-1 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus aria-hidden className="w-3 h-3" /> {isSolo ? t('Create a band') : t('New band')}
                  </button>
                </div>
              )}
            </section>

            {/* ═══ 3. BAND ASSETS & WORKFLOWS ═══ (a band's: none of it with no band) */}
            {!isSolo && (<>
            <h2 className="bw-label-md text-foreground">{t('Band tools')}</h2>

            <div className="grid grid-cols-2 gap-3">
              {assetShortcuts.map((item, index) => {
                const Icon = item.icon;
                // Odd count (members see three): the last card fills the row.
                const spansRow = assetShortcuts.length % 2 === 1 && index === assetShortcuts.length - 1;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onEntityDetailClick?.(item.id);
                    }}
                    aria-label={[uncounted(item.id) ? item.label : `${item.label}: ${item.count} ${item.unit}`, ...(statusParts[item.id as AssetId] ?? []).map(partText)].join(', ')}
                    className={cn(
                      'p-4 rounded-[24px] flex flex-col gap-3 text-left min-w-0 active:scale-[0.98] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      HUB_CARD,
                      spansRow && 'col-span-2',
                    )}
                  >
                    <span className="flex items-center justify-between w-full">
                      <Icon aria-hidden className="w-[22px] h-[22px] text-accent-ink" />
                      <ArrowUpRight aria-hidden className="w-4 h-4 text-foreground" />
                    </span>
                    <span className="bw-label-md text-foreground truncate w-full">{item.label}</span>
                    {!uncounted(item.id) && (
                      <span className="flex items-end gap-1.5 min-w-0">
                        <DotText text={item.count} size={24} />
                        <span className="bw-body-lg leading-none truncate">{item.unit}</span>
                      </span>
                    )}
                    {(statusParts[item.id as AssetId] ?? []).length > 0 && (
                      <span aria-hidden className="flex items-center gap-1.5 min-w-0 w-full bw-body-sm text-muted-foreground">
                        {statusParts[item.id as AssetId].some((p) => p.attention) && (
                          <span className="w-2 h-2 rounded-full bg-destructive shrink-0" />
                        )}
                        <span className="truncate">{statusParts[item.id as AssetId].map(partText).join(' · ')}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {/* The band's shared files (audit 12-15 D-20): members view, admins upload. */}
            {activeBandDetails?.id && (
              <button
                type="button"
                onClick={() => openBandFiles(activeBandDetails.id)}
                className={cn('p-4 rounded-[24px] flex items-center gap-3 min-h-11 text-left active:scale-[0.98] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-ring', HUB_CARD)}
              >
                <Folder aria-hidden className="w-[22px] h-[22px] text-accent-ink shrink-0" />
                <span className="bw-label-md text-foreground flex-1 min-w-0 truncate">{t('Band files')}</span>
                <ArrowUpRight aria-hidden className="w-4 h-4 text-foreground shrink-0" />
              </button>
            )}

            {/* PRICING, FEES & SERVICES (Admin Only) */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => onOpenPricing?.()}
                className="w-full p-4 rounded-[24px] bg-accent text-accent-foreground flex items-center gap-4 text-left transition-transform active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <CurrencyIcon aria-hidden className="w-6 h-6 shrink-0" />
                <span className="flex flex-col gap-1 min-w-0 flex-1">
                  <span className="bw-label-md">{t('Pricing, fees & services')}</span>
                  <span className="bw-body-sm">{t('Logo, bank account, musician fees & quote services')}</span>
                </span>
                <ArrowUpRight aria-hidden className="w-5 h-5 shrink-0" />
              </button>
            )}

            </>)}

            {/* ═══ 4. APP SETTINGS ═══ */}
            <h2 className="bw-label-md text-foreground">{t('App settings')}</h2>

            {/* E-4: a member's view of the plan, under their band, one plain line. */}
            {memberPlan && activeBandDetails?.id && (
              <MemberPlanRow bandId={String(activeBandDetails.id)} bandName={activeBandDetails.name || selectedBand.name} />
            )}

            {/* E-6: the notifications live in Settings; this row says how they are and opens them. */}
            {onOpenSettings && (
              <ListRow
                className="dark:bg-sheet"
                icon={<Bell aria-hidden className="w-5 h-5" />}
                title={t('Notifications')}
                subtitle={notificationStatus}
                onClick={() => onOpenSettings('notifications')}
              />
            )}

            {/* Settings & account (notifications, theme, language, delete account) */}
            {onOpenSettings && (
              <ListRow
                className="dark:bg-sheet"
                icon={<IconSettings />}
                title={t('Settings & account')}
                subtitle={t('Theme, language, privacy, delete account')}
                onClick={() => onOpenSettings('main')}
              />
            )}

            {/* Help & Support: the help page in Settings (bundled, works offline) */}
            {onOpenSettings && (
              <ListRow
                className="dark:bg-sheet"
                icon={<Mail />}
                title={t('Help & support')}
                subtitle={t('Answers and what you can do in the app')}
                // What's new (Part N): leads to "Show the tour again", which carries it too.
                trailing={
                  tourBadge.shown ? (
                    <>
                      <NewBadge />
                      <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
                    </>
                  ) : undefined
                }
                onClick={() => onOpenSettings('help')}
              />
            )}

            {/* Export My Data */}
            <ListRow
              className="dark:bg-sheet"
              icon={<Download />}
              title={t('Export my data')}
              subtitle={exporting ? t('Preparing your file…') : t('Download a JSON copy')}
              onClick={handleExport}
            />
            {exportError && (
              <p role="alert" className="bw-body-sm text-destructive">
                {exportError}
              </p>
            )}

            {/* Sign Out */}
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

            {/* Footer */}
            <p className="bw-label-sm text-muted-foreground">
              {appVersion ? t('v{version} · Encrypted in transit and at rest', { version: appVersion }) : t('Encrypted in transit and at rest')}
            </p>

            {/* Bottom clearance spacer ensuring the footer cleanly clears the floating navbar */}
            <div
              className="shrink-0 pointer-events-none"
              style={{ height: 'var(--content-bottom-clearance, 136px)' }}
              aria-hidden="true"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
