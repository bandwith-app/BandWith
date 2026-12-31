import { TravelStartForm } from '@/app/components/travel/Travel';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { useTravelStart } from '@/lib/travel';
import { useSystemBack } from '@/lib/backStack';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { readLocalPref, loadNotificationPrefs, saveNotificationPref } from '@/lib/services/notificationPrefs';
import { exportMyData } from '@/lib/services/dataExport';
import { Toggle, IconButton, NavBackButton, PillButton, Selector, SectionBack } from '@/app/components/bw';
import { BarTitle } from '@/app/components/bw/BarTitle';
import { motion } from 'motion/react';
import { BrandLogo } from '@/app/components/ui/BrandLogo';
import {
  Bell,
  BellOff,
  Mail,
  Sparkles,
  Play,
  ArrowLeft,
  Eye,
  Lock,
  Sun,
  Star,
  MessageCircle,
  MessageSquare,
  Globe,
  Trash2,
  AlertCircle,
  ChevronRight,
  Download,
  Smartphone,
  FileText,
  MapPin,
  Navigation,
  Check,
  BookOpen,
  RotateCcw,
  Crown,
  Calendar,
  BarChart3,
  WifiOff,
} from '@/app/components/icons';
import { CalendarSyncSection } from '@/app/components/settings/CalendarSyncSection';
import type { NearbyDate } from '@/lib/offline/nearbyReady';
import { OfflineLiveSection } from '@/app/components/settings/OfflineLiveSection';
import { PlanSection } from '@/app/components/plans/PlanSection';
import { PlanCard } from '@/app/components/plans/PlanCard';
import { MemberPlanRow, memberPlanRowShown } from '@/app/components/plans/MemberPlanRow';
import { notificationStatusText } from '@/lib/notificationStatus';
import { useOptionalBand } from '@/lib/BandContext';
import { usePlan } from '@/lib/usePlan';
import { planName } from '@/lib/planText';
import { LegalSheet, type LegalDoc } from '@/app/components/legal/LegalSheet';
import { AcademySheet } from '@/app/components/academy/AcademySheet';
import { listMyDeputyGigs } from '@/lib/services/deputies';
import { settingsTourRole, START_TOUR_EVENT, type StartTourDetail } from '@/lib/tourRole';
import { NewBadge, useNewBadge } from '@/app/components/onboarding/NewBadge';
import type { AcademyTarget } from '@/lib/academy';
import { useAppVersion } from '@/lib/appVersion';
import { allowAndroidInstalls, androidInstallMessage, openAndroidUpdate, useAndroidInstallState, useAndroidUpdate } from '@/lib/androidUpdate';
import { asFinishedDeletion, deleteMyAccount } from '@/lib/services/account';
import { confirmDeletionWithApple, hasNativeAppleSignIn, tellMaybeInAppleAccount, usesAppleSignIn } from '@/lib/appleSignIn';
import { deletionPaidLine, deletionCheck, type DeletionCheck } from '@/lib/deletionCheck';
import { AccountOpenLines } from '@/app/components/band/OpenBeforeGoing';
import { fetchBandPlan } from '@/lib/usePlan';
import { openStoreManage } from '@/lib/storeManage';
import { fetchMySubscriptions } from '@/lib/mySubscriptions';
import { personName } from '@/lib/personName';
import { HandOverSheet } from '@/app/components/band/HandOverSheet';
import { useAuth } from '@/lib/AuthContext';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { askNotificationPermission, checkPushPermissions, openNotificationSettings } from '@/lib/services/pushNotifications';
import { useTheme } from '@/lib/ThemeContext';
import { cn } from '@/app/components/ui/utils';
import { useRailLayout } from '@/lib/deviceRegions';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { usePosture, useLaptopPoseEnabled, setLaptopPoseEnabled } from '@/lib/posture';
import { setDistanceUnit, useDistanceUnit } from '@/lib/units';
import { useT, useLocalePref, setLocalePref, getLocale, deviceLocale, formatList, languageName, LANGUAGES } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { appLockSupported, authenticateDevice, setAppLockEnabled, useAppLockEnabled } from '@/lib/appLock';
import { analyticsAvailable, setAnalyticsConsent, useAnalyticsConsent, useAnalyticsConsentSaveFailed } from '@/lib/appAnalytics';
import { BwSheet, ScreenHeader } from '@/app/components/bw/Screen';
import { CARD, GROUP, IconTile, PRESSABLE, ROW, RowText } from '@/app/components/settings/rows';
import { QuietLiveSetting } from '@/app/components/dashboard/QuietLive';
import { PasswordRow } from '@/app/components/settings/PasswordRow';
import { CrashReportsRow } from '@/app/components/settings/CrashReportsRow';
import { BlockedPeople } from '@/app/components/settings/BlockedPeople';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { saveErrorText } from '@/lib/offline/saveErrorText';

type SettingsSection = 'notifications' | 'calendar' | 'offline' | 'plan' | 'appearance' | 'units' | 'start' | 'privacy' | 'duo' | 'help' | 'about' | 'language';

interface SettingsViewProps {
  onClose: () => void;
  initialSection?: string;
  isAdmin?: boolean;
  /** No real band (`!useBandFeatures()`): the deputy or the solo tour (src/lib/tourRole.ts). */
  isSolo?: boolean;
  /**
   * Opened over a sheet or page in front (the plan from a share sheet's limit
   * message, 12-20 case 17): Settings comes in front of it, and closing it
   * returns there.
   */
  front?: boolean;
  /** Its Back, named for where it returns ("Back to the quote"). */
  backLabel?: string;
  /** Bumped each time a section is asked for while Settings is open (case 28). */
  sectionAsk?: number;
  /** The dates of the next 7 days (Offline & live says which are ready with no signal). */
  nearby?: NearbyDate[];
}

/* Card / Icon tile building blocks: ../components/settings/rows.tsx */

export const SettingsView: React.FC<SettingsViewProps> = ({
  onClose,
  initialSection = 'notifications',
  isAdmin = false,
  isSolo = false,
  front = false,
  backLabel,
  sectionAsk = 0,
  nearby,
}) => {
  const { signOut, user } = useAuth();
  const appVersion = useAppVersion();
  const androidUpdate = useAndroidUpdate();
  const { state: androidInstall } = useAndroidInstallState();
  const { mode, setMode, resolvedTheme } = useTheme();
  const t = useT();
  // The installed phone app (push works there); false on the web (#230).
  const phoneApp = Capacitor.isNativePlatform();
  const localePref = useLocalePref();

  // Paid plans (P3a): the band's plan, read from the server (bw_band_entitlements).
  const bandCtx = useOptionalBand();
  const planBand = bandCtx?.selectedBand ?? null;
  // The latest bands, for a check run again after a hand-over refreshed them.
  const bandsRef = useRef(bandCtx?.bands ?? []);
  bandsRef.current = bandCtx?.bands ?? [];
  const plan = usePlan(planBand?.id);

  const themeLabel = mode === 'system' ? t('System') : mode === 'dark' ? t('Dark') : t('Light');

  // iPhone Duo: only where the device reports posture (fold / hinge / Duo
  // status column); ordinary phones never see it.
  // The Duo's Laptop pose setting: only on a foldable, not on an iPad (P9).
  const { foldable: postureDetected } = usePosture();
  const laptopPoseEnabled = useLaptopPoseEnabled();
  const distanceUnit = useDistanceUnit();
  const { start: travelStart } = useTravelStart();
  const appLockAvailable = appLockSupported();
  const analyticsConsent = useAnalyticsConsent();
  // Storage full: the answer holds for this run only (a no stays a no), and the row says so.
  const analyticsSaveFailed = useAnalyticsConsentSaveFailed();
  const appLockOn = useAppLockEnabled();
  const [appLockBusy, setAppLockBusy] = useState(false);
  // Turning the lock off asks for the same check as unlocking.
  const handleToggleAppLock = async (on: boolean) => {
    if (on) {
      setAppLockEnabled(true);
      return;
    }
    setAppLockBusy(true);
    const result = await authenticateDevice(t('Turn off app lock'), { cancel: t('Cancel'), title: t('Turn off app lock') });
    setAppLockBusy(false);
    if (result === 'ok' || result === 'unavailable') setAppLockEnabled(false);
  };

  const SECTIONS: {
    id: SettingsSection;
    label: string;
    hint?: string;
    value?: string;
    icon: React.ComponentType<{ className?: string }>;
    /** E-7: what the setting applies to (the Academy's "Applies to" column). */
    group?: 'account' | 'phone';
  }[] = [
    // #230: on the web push never arrives; the hint says what this page offers here.
    { id: 'notifications', label: t('Notifications'), hint: phoneApp ? t('Push and email') : t('Email notifications'), icon: Bell, group: 'account' },
    { id: 'calendar', label: t('Calendar sync'), hint: t('Your events in Apple or Google Calendar'), icon: Calendar, group: 'account' },
    // Stays while live_pack is off: what is on the device can still be seen and deleted.
    { id: 'offline' as const, label: t('Offline & sync'), hint: t('Setlists on this device for no signal'), icon: WifiOff, group: 'phone' as const },
    ...(planBand ? [{ id: 'plan' as const, label: t('Plan'), hint: t('Your band’s plan'), value: planName(plan), icon: Crown }] : []),
    { id: 'appearance', label: t('Appearance'), hint: t('Light, dark or system'), value: themeLabel, icon: Sun, group: 'phone' },
    { id: 'units', label: t('Units'), hint: t('Distances in km or miles'), value: distanceUnit === 'mi' ? t('Miles') : t('Kilometres'), icon: Navigation, group: 'phone' },
    { id: 'start', label: t('Where you start from'), hint: t('For the travel time to a gig'), value: travelStart ? undefined : t('Not set'), icon: MapPin, group: 'phone' },
    { id: 'privacy', label: t('Privacy & account'), hint: appLockAvailable ? t('App lock, gig privacy, export, delete account') : t('Gig privacy, export, delete account'), icon: Lock, group: 'account' },
    ...(postureDetected
      ? [{ id: 'duo' as const, label: t('iPhone Duo'), hint: t('Laptop pose'), value: laptopPoseEnabled ? t('On') : t('Off'), icon: Smartphone, group: 'phone' as const }]
      : []),
    { id: 'language', label: t('Language'), value: LANGUAGES.find((l) => l.id === getLocale())?.name ?? 'English', icon: MessageSquare, group: 'phone' },
    { id: 'help', label: t('Help & support'), hint: t('Answers and what you can do in the app'), icon: Mail },
    { id: 'about', label: t('About'), hint: androidUpdate ? t('BandWith {version} is available', { version: androidUpdate.version }) : appVersion ? t('Version {version}', { version: appVersion }) : undefined, icon: Star },
  ];
  const isKnownSection = (v?: string): v is SettingsSection =>
    !!v && SECTIONS.some((sec) => sec.id === v);

  // 'main' (or nothing) opens the section list; a known id opens that section.
  const openedFromMenu = !isKnownSection(initialSection);
  const [activeSection, setActiveSection] = useState<SettingsSection | null>(
    isKnownSection(initialSection) ? initialSection : null
  );

  // Back on Settings after something opened over it: the same section.
  useLeftOpen('settings', 'section', activeSection, setActiveSection, { inList: true });

  // iPhone Duo, open (Figma "Duo · 09"): the list stays on the leading page
  // and the section you are changing is on the trailing page, so one is
  // always selected (Notifications first).
  const { twoPane } = useRailLayout();
  // Laptop pose (one pane): Settings is a hub like the Account hub it opens
  // from. That puts it over the page's own fold split (Band desk, Planner:
  // z-70, later in #root; index.css hides a split while a hub is open), and
  // its top bar holds the Display so the rows scroll on the Deck, never
  // resting on the fold.
  const laptop = useLaptopPose();
  const selectedSection: SettingsSection | null = twoPane ? activeSection ?? 'notifications' : activeSection;

  // Every section starts at its top. The list and a section share one scrolling
  // layer (and in two panes the sections share theirs), so without this a row
  // low in the list opened its section halfway down. Back finds the list where it was.
  const layerRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);
  useLayoutEffect(() => {
    if (layerRef.current) layerRef.current.scrollTop = twoPane || !activeSection ? listTop.current : 0;
  }, [activeSection, twoPane]);
  useLayoutEffect(() => {
    if (detailRef.current) detailRef.current.scrollTop = 0;
  }, [selectedSection]);
  // Beside its page, the row that is lit is also seen: one low in the list, asked for by the search, was under its foot.
  useLayoutEffect(() => {
    if (twoPane) layerRef.current?.querySelector('nav [aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedSection, twoPane]);

  const handleBack = () => {
    if (twoPane) {
      onClose();
      return;
    }
    if (activeSection && openedFromMenu) {
      setActiveSection(null);
      return;
    }
    onClose();
  };

  // A section asked for while Settings is open (the plan from its message,
  // over Notifications) shows that section (12-20 case 28).
  const askSeen = useRef(sectionAsk);
  useEffect(() => {
    if (askSeen.current === sectionAsk) return;
    askSeen.current = sectionAsk;
    if (isKnownSection(initialSection)) setActiveSection(initialSection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionAsk, initialSection]);

  // System Back (Android) from a section returns to the list, like the header back.
  useSystemBack(!twoPane && !!activeSection && openedFromMenu, () => setActiveSection(null));

  const [pushEnabled, setPushEnabled] = useState(() => readLocalPref('push'));
  const [chatEnabled, setChatEnabled] = useState(() => readLocalPref('chat'));
  const [emailEnabled, setEmailEnabled] = useState(() => readLocalPref('email'));
  const [productUpdatesEnabled, setProductUpdatesEnabled] = useState(() => readLocalPref('product_updates'));
  useEffect(() => {
    let cancelled = false;
    loadNotificationPrefs().then((prefs) => {
      if (cancelled || !prefs) return;
      if (prefs.push !== undefined) setPushEnabled(prefs.push);
      if (prefs.chat !== undefined) setChatEnabled(prefs.chat);
      if (prefs.email !== undefined) setEmailEnabled(prefs.email);
      if (prefs.product_updates !== undefined) setProductUpdatesEnabled(prefs.product_updates);
    });
    return () => { cancelled = true; };
  }, []);

  const [notifError, setNotifError] = useState<string | null>(null);
  // Plain words, never the raw error (it's for the log): offline says so (audit 12-15 C-16).
  const notifSaveError = (error: { message?: string }): string => {
    console.warn('notification setting not saved:', error.message);
    return saveErrorText(getIsNetworkOnline(), t);
  };

  const handleTogglePush = (val: boolean) => {
    setPushEnabled(val);
    setNotifError(null);
    saveNotificationPref('push', val).then(({ error }) => {
      if (error) {
        setPushEnabled(!val);
        setNotifError(notifSaveError(error));
      }
    });
  };

  const handleToggleChat = (val: boolean) => {
    setChatEnabled(val);
    setNotifError(null);
    saveNotificationPref('chat', val).then(({ error }) => {
      if (error) {
        setChatEnabled(!val);
        setNotifError(notifSaveError(error));
      }
    });
  };

  const handleToggleEmail = (val: boolean) => {
    setEmailEnabled(val);
    setNotifError(null);
    saveNotificationPref('email', val).then(({ error }) => {
      if (error) {
        setEmailEnabled(!val);
        setNotifError(notifSaveError(error));
      }
    });
  };

  const handleToggleProductUpdates = (val: boolean) => {
    setProductUpdatesEnabled(val);
    setNotifError(null);
    saveNotificationPref('product_updates', val).then(({ error }) => {
      if (error) {
        setProductUpdatesEnabled(!val);
        setNotifError(notifSaveError(error));
      }
    });
  };

  /* Export my data (dataExport.ts) */
  const [exporting, setExporting] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null);
  const [academy, setAcademy] = useState<AcademyTarget | undefined>(undefined);
  const role = isAdmin ? 'admin' : 'member';
  // "Show the tour again": the role's tour; with no band a deputy's or the solo one (src/lib/tourRole.ts).
  const [deputyBands, setDeputyBands] = useState<number | null>(null);
  useEffect(() => {
    if (!isSolo) return;
    let alive = true;
    void listMyDeputyGigs().then(({ data, error }) => {
      if (alive && !error) setDeputyBands(data.bands.length);
    });
    return () => {
      alive = false;
    };
  }, [isSolo]);
  const tourRole = settingsTourRole({ isSolo, isAdmin, deputyBands });
  // What's new (Part N): "New" on Help & support and on the tour row until the tour is opened from here.
  const tourBadge = useNewBadge('tour');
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


  // The toggle is the account's choice; the phone can still block BandWith's
  // notifications. Checked again whenever the app comes back to the front
  // (e.g. after turning them on in the phone's settings).
  const [devicePush, setDevicePush] = useState<'granted' | 'denied' | 'prompt' | 'unavailable'>('unavailable');
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let alive = true;
    let handle: PluginListenerHandle | null = null;
    const check = () => { void checkPushPermissions().then((s) => { if (alive) setDevicePush(s); }); };
    check();
    CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) check(); })
      .then((h) => { if (alive) handle = h; else void h.remove(); })
      .catch(() => {});
    return () => { alive = false; void handle?.remove(); };
  }, []);
  const devicePushOff = pushEnabled && (devicePush === 'denied' || devicePush === 'prompt');
  const fixDevicePush = () => {
    if (devicePush === 'prompt' && user?.id) {
      void askNotificationPermission(user.id).then(() => checkPushPermissions()).then(setDevicePush);
    } else {
      void openNotificationSettings().catch(() => {});
    }
  };

  const notificationStatus = notificationStatusText(t, { push: pushEnabled, email: emailEnabled, pushBlocked: devicePushOff, web: !phoneApp });

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Sign in with Apple: on iPhone and iPad Apple's sheet confirms, then BandWith leaves the Apple Account too.
  const appleAccount = usesAppleSignIn(user);
  const appleSheet = appleAccount && hasNativeAppleSignIn();
  const [appleNotConfirmed, setAppleNotConfirmed] = useState(false);

  // E-2: what deleting does to the bands, checked before the dialog asks for DELETE.
  const [deleteCheck, setDeleteCheck] = useState<DeletionCheck | null>(null);
  const [checkingDelete, setCheckingDelete] = useState(false);
  const [handOverBand, setHandOverBand] = useState<DeletionCheck['blockers'][number] | null>(null);
  const blocked = !!deleteCheck && deleteCheck.blockers.length > 0;
  const runDeleteCheck = async () => {
    if (!user?.id) return null;
    const c = await deletionCheck(
      bandsRef.current,
      user.id,
      (m) => m.stage_name || personName(m.profile, t('Unknown')),
      (id) => fetchBandPlan(id, true),
      fetchMySubscriptions,
    );
    setDeleteCheck(c);
    return c;
  };
  const openDeleteConfirm = async () => {
    if (checkingDelete) return;
    setCheckingDelete(true);
    await runDeleteCheck().catch(() => null);
    setCheckingDelete(false);
    setShowDeleteConfirm(true);
  };
  const closeDeleteConfirm = () => {
    if (deleting) return;
    setShowDeleteConfirm(false);
    setDeleteText('');
    setDeleteError(null);
    setAppleNotConfirmed(false);
  };

  const deleteTyped = deleteText.trim().toUpperCase() === 'DELETE';
  const handleDeleteAccount = async (withoutApple = false) => {
    if (!deleteTyped || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    setAppleNotConfirmed(false);
    const confirmed = user && appleSheet && !withoutApple ? await confirmDeletionWithApple(user) : null;
    // Closed or failed: nothing is deleted, and there is a way on without Apple.
    if (confirmed?.kind === 'not_confirmed') {
      setDeleting(false);
      setAppleNotConfirmed(true);
      return;
    }
    // Committed (round 6, Claude): the server finishes it within minutes,
    // so this device signs out as after a deletion that finished.
    const result = asFinishedDeletion(await deleteMyAccount(confirmed?.kind === 'code' ? confirmed.code : undefined));
    if (result.ok) {
      // Its unsent chat messages go with it (sign-out alone keeps them).
      await import('@/lib/chatOutbox').then((m) => m.discardChatOutbox(user?.id)).catch(() => {});
      // Quick sign-in (Face ID) must not keep the deleted account's session.
      await import('@/lib/services/biometric')
        .then((m) => m.forgetQuickSignInFor(user?.id, user?.email))
        .catch(() => {});
      // The account no longer exists: clear the local session and its unsent changes.
      await signOut({ discardPendingWrites: true }).catch(() => {});
      onClose();
      if (appleSheet && result.apple !== 'revoked') tellMaybeInAppleAccount();
      return;
    }
    setDeleting(false);
    if (result.reason === 'admin_of_bands') {
      const names = result.bands.filter(Boolean);
      const list = names.length === 0 ? t('your band') : formatList(names);
      setDeleteError(t('Hand {bands} over to another member first.', { bands: list }));
      void bandCtx?.refreshBands?.().then(() => runDeleteCheck()).catch(() => {});
    } else {
      setDeleteError(result.message);
    }
  };

  const getSectionTitle = (section: SettingsSection | null = activeSection): string => {
    switch (section) {
      case 'notifications': return t('Notifications');
      case 'calendar': return t('Calendar sync');
      case 'offline': return t('Offline & sync');
      case 'plan': return t('Plan');
      case 'appearance': return t('Appearance');
      case 'units': return t('Units');
      case 'start': return t('Where you start from');
      case 'privacy': return t('Privacy & account');
      case 'duo': return t('iPhone Duo');
      case 'help': return t('Help & support');
      case 'about': return t('About');
      case 'language': return t('Language');
      default: return t('App settings');
    }
  };

  // E-7: grouped by what they apply to. E-4/W-5: a member's plan is one plain line, under their own rows.
  const memberPlan = !!planBand && memberPlanRowShown(plan);
  const sectionRows = (group: 'account' | 'phone' | undefined) => SECTIONS.filter((sec) => sec.id !== 'plan' && sec.group === group);
  const groupHeader = (label: string) => <h2 className="bw-label-sm text-muted-foreground px-1 pt-2">{label}</h2>;
  const bandGroup = planBand && (
    <>
      {groupHeader(t('Your band'))}
      {memberPlan ? (
        <MemberPlanRow bandId={String(planBand.id)} bandName={planBand.name} />
      ) : (
        <PlanCard
          bandId={String(planBand.id)}
          bandName={planBand.name}
          selected={twoPane && selectedSection === 'plan'}
          onOpen={() => setActiveSection('plan')}
        />
      )}
    </>
  );
  const renderMenu = () => (
    <nav aria-label={t('Settings sections')} className="flex flex-col gap-3">
      {/* The band's plan: first for whoever manages or pays for it (owner 12-13). */}
      {!memberPlan && !laptop && bandGroup}
      {groupHeader(t('Your account'))}
      <div className={GROUP}>{sectionRows('account').map(renderSectionRow)}</div>
      {groupHeader(t('This device'))}
      <div className={GROUP}>{sectionRows('phone').map(renderSectionRow)}</div>
      {memberPlan && !laptop && bandGroup}
      <div aria-hidden className="h-1" />
      <div className={GROUP}>{sectionRows(undefined).map(renderSectionRow)}</div>
    </nav>
  );
  function renderSectionRow(sec: (typeof SECTIONS)[number]) {
        const Icon = sec.icon;
        const selected = twoPane && selectedSection === sec.id;
        return (
          <button
            key={sec.id}
            type="button"
            onClick={() => setActiveSection(sec.id)}
            aria-current={selected ? 'page' : undefined}
            className={cn(ROW, PRESSABLE, 'min-h-[72px]', selected && 'bw-row-open')}
          >
            <IconTile>
              <Icon />
            </IconTile>
            <RowText title={sec.label} hint={sec.hint} />
            {sec.id === 'help' && tourBadge.shown && tourRole && <NewBadge />}
            {sec.value && (
              <span className="bw-label-sm text-muted-foreground shrink-0">{sec.value}</span>
            )}
            {selected ? <Check aria-hidden className="w-5 h-5 shrink-0" /> : <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />}
          </button>
        );
  }

  const renderNotificationsSection = () => (
    <div className="flex flex-col gap-3">
      {/* What is on now, to read: it was a black band that looked like a button. */}
      <p role="status" className="bw-label-md px-1">{notificationStatus}</p>

      {devicePushOff && (
        <button type="button" onClick={fixDevicePush} className={cn(CARD, ROW, PRESSABLE)}>
          <IconTile>
            <BellOff />
          </IconTile>
          <RowText
            title={devicePush === 'denied' ? t('Notifications are off on this device') : t('Allow notifications on this device')}
            hint={
              devicePush === 'denied'
                ? t('Turn them on in your phone’s settings. Until then, chat messages and gig alerts won’t reach you.')
                : t('Tap to allow them. Until then, chat messages and gig alerts won’t reach you.')
            }
          />
          <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
        </button>
      )}

      <div className={GROUP}>
        {/* 12-20 #230: push reaches only the phone app; on the web no switch pretends it works here. */}
        {phoneApp ? (
          <div className={ROW}>
            <IconTile>
              <Bell />
            </IconTile>
            <RowText title={t('Push notifications')} hint={t('Gig invites, polls, chat messages')} />
            <Toggle
              checked={pushEnabled}
              onCheckedChange={handleTogglePush}
              aria-label={t('Push notifications')}
            />
          </div>
        ) : (
          <p className="bw-body-sm text-muted-foreground p-4">{t('Push works in the phone app.')}</p>
        )}
        {/* Walk C10: a loud chat turned off by itself, never the invites and the reminders with it. */}
        {phoneApp && (
          <div className={ROW}>
            <IconTile>
              <MessageCircle />
            </IconTile>
            <RowText
              title={t('Chat messages')}
              hint={pushEnabled ? t('Mentions still notify you. New messages stay counted in the app.') : t('Off while push notifications are off')}
            />
            <Toggle
              checked={pushEnabled && chatEnabled}
              disabled={!pushEnabled}
              onCheckedChange={handleToggleChat}
              aria-label={t('Chat messages')}
            />
          </div>
        )}
        <div className={ROW}>
          <IconTile>
            <Mail />
          </IconTile>
          <RowText title={t('Email notifications')} hint={t('Invites and new members by email')} />
          <Toggle
            checked={emailEnabled}
            onCheckedChange={handleToggleEmail}
            aria-label={t('Email notifications')}
          />
        </div>
        <div className={ROW}>
          <IconTile>
            <Sparkles />
          </IconTile>
          <RowText
            title={t('Product news')}
            hint={emailEnabled ? t('What’s new in BandWith, a few times a year') : t('Off while email notifications are off')}
          />
          <Toggle
            checked={emailEnabled && productUpdatesEnabled}
            disabled={!emailEnabled}
            onCheckedChange={handleToggleProductUpdates}
            aria-label={t('Product news emails')}
          />
        </div>
      </div>

      <div className={GROUP}>
        <QuietLiveSetting />
      </div>

      {notifError && (
        <p role="alert" className="bw-body-sm text-destructive">
          {notifError}
        </p>
      )}

      {phoneApp && (
        <p className="bw-body-sm text-muted-foreground">
          {t('To quiet only one chat, open its Options and tap Mute this chat.')}
        </p>
      )}
      {phoneApp && (
        <p className="bw-body-sm text-muted-foreground">
          {t('Urgent invites and polls always show a pop-up, even when push is off.')}
        </p>
      )}
    </div>
  );

  const renderAppearanceSection = () => (
    <div className={cn(CARD, 'p-4 flex flex-col gap-3')}>
      <div className="flex items-center justify-between gap-3">
        <span className="bw-label-sm text-muted-foreground">{t('Theme')}</span>
        <span className="bw-label-sm text-muted-foreground">{resolvedTheme === 'dark' ? t('Current: dark mode') : t('Current: light mode')}</span>
      </div>
      <div role="group" aria-label={t('Theme')} className="flex items-center gap-2">
        {[
          { id: 'light' as const, label: t('Light') },
          { id: 'dark' as const, label: t('Dark') },
          { id: 'system' as const, label: t('System') },
        ].map((th) => (
          <Selector
            key={th.id}
            size="md"
            selected={mode === th.id}
            onClick={() => setMode(th.id)}
            className="flex-1 min-w-0 justify-center"
          >
            {th.label}
          </Selector>
        ))}
      </div>
    </div>
  );

  const renderUnitsSection = () => (
    <div className={cn(CARD, 'p-4 flex flex-col gap-3')}>
      <span className="bw-label-sm text-muted-foreground">{t('Distance')}</span>
      <div role="group" aria-label={t('Distance unit')} className="flex items-center gap-2">
        {[
          { id: 'km' as const, label: t('Kilometres') },
          { id: 'mi' as const, label: t('Miles') },
        ].map((u) => (
          <Selector
            key={u.id}
            size="md"
            selected={distanceUnit === u.id}
            onClick={() => setDistanceUnit(u.id)}
            className="flex-1 min-w-0 justify-center"
          >
            {u.label}
          </Selector>
        ))}
      </div>
      <p className="bw-body-sm text-muted-foreground">
        {t("Travel distances and rates in quotes and pricing, and wind speed in the weather. Saved quotes and prices don't change, only how they're shown on this device.")}
      </p>
    </div>
  );

  const renderPrivacySection = () => (
    <div className="flex flex-col gap-3">
      <div className={GROUP}>
      <PasswordRow />
      {appLockAvailable && (
        <div className={cn(CARD, ROW)}>
          <IconTile>
            <Lock />
          </IconTile>
          <RowText
            title={t('App lock')}
            hint={t('When BandWith starts again after being closed, ask for Face ID, fingerprint or the device passcode')}
          />
          <Toggle
            checked={appLockOn}
            onCheckedChange={(on: boolean) => void handleToggleAppLock(on)}
            disabled={appLockBusy}
            aria-label={t('App lock')}
          />
        </div>
      )}
      {analyticsAvailable() && (
        <div className={cn(CARD, ROW)}>
          <IconTile>
            <BarChart3 />
          </IconTile>
          <RowText
            title={t('Anonymous usage statistics')}
            hint={
              <>
                {t('Which screens are used and how often, to improve BandWith. Never your songs, gigs, messages or contacts, and nothing for ads.')}
                {analyticsSaveFailed && (
                  <span role="alert" className="block mt-1 text-destructive">
                    {t("Couldn't save the choice, free up some space")}
                  </span>
                )}
              </>
            }
          />
          <Toggle
            checked={analyticsConsent === 'granted'}
            onCheckedChange={(on: boolean) => void setAnalyticsConsent(on ? 'granted' : 'denied')}
            aria-label={t('Anonymous usage statistics')}
          />
        </div>
      )}
      <CrashReportsRow />
      </div>
      <div className={GROUP}>
      <BlockedPeople userId={user?.id} />
      {/* Personal gigs are private by design (only their creator can read them,
          migration 056): bands never see their title or venue. */}
      <div className={cn(CARD, 'p-4 flex items-center gap-3')}>
        <IconTile>
          <Eye />
        </IconTile>
        <RowText
          title={t('Personal gigs stay private')}
          hint={t('Only you see their title and venue. Bands only see that you’re busy.')}
        />
      </div>
      <button
        type="button"
        onClick={handleExport}
        disabled={exporting}
        aria-busy={exporting}
        className={cn(CARD, ROW, PRESSABLE, 'disabled:opacity-60')}
      >
        <IconTile>
          <Download />
        </IconTile>
        <RowText title={t('Export my data')} hint={exporting ? t('Preparing your file…') : t('Download a JSON copy')} />
        <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
      </button>
      </div>
      {exportError && (
        <p role="alert" className="bw-body-sm text-destructive">
          {exportError}
        </p>
      )}

      <div className={cn(CARD, 'flex flex-col')}>
        {(['terms', 'privacy'] as const).map((doc, i) => (
          <button
            key={doc}
            type="button"
            onClick={() => setLegalDoc(doc)}
            className={cn(ROW, PRESSABLE, i > 0 && 'border-t border-border')}
          >
            <IconTile>
              <FileText />
            </IconTile>
            <RowText title={doc === 'terms' ? t('Terms of Service') : t('Privacy Policy')} hint={doc === 'terms' ? t('The rules for using BandWith') : t('How your data is used and protected')} />
            <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
          </button>
        ))}
      </div>
      <LegalSheet doc={legalDoc} onClose={() => setLegalDoc(null)} />

      <div className={cn(CARD, 'p-4 flex flex-col gap-3 border-[1.5px] border-destructive')}>
        <div className="flex items-center gap-3">
          <Trash2 aria-hidden className="w-5 h-5 text-destructive shrink-0" />
          <span className="bw-h2 text-destructive">{t('Delete account')}</span>
        </div>
        <p className="bw-body-md text-foreground">
          {t('Permanently removes your profile, personal gigs and direct messages. Your messages in band, gig and group chats stay, shown as from a former member. If you are the only admin of a band with other members, hand it over first; bands where you are alone are deleted with your account.')}
        </p>
        <PillButton
          variant="danger"
          size="md"
          fullWidth={false}
          onClick={() => void openDeleteConfirm()}
          loading={checkingDelete}
          icon={<Trash2 aria-hidden className="w-[18px] h-[18px]" />}
          className="self-start"
        >
          {t('Delete account')}
        </PillButton>
      </div>
    </div>
  );

  // The help page ships with the app (public/legal/help.html): it opens
  // offline, and is the same page on the web. So does the Academy (academy/).
  const renderHelpSection = () => (
    <>
      <div className={GROUP}>
      <button
        type="button"
        onClick={() => setAcademy({ role })}
        className={cn(ROW, PRESSABLE)}
      >
        <IconTile>
          <BookOpen />
        </IconTile>
        <RowText title={t('BandWith Academy')} hint={t('Guides for every role and device')} />
        <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
      </button>
      {/* The guided tour of this account's role: AuthenticatedApp closes Settings and runs it on the main screen. */}
      {tourRole && (
        <button
          type="button"
          onClick={() => {
            tourBadge.seen();
            window.dispatchEvent(new CustomEvent<StartTourDetail>(START_TOUR_EVENT, { detail: { role: tourRole } }));
          }}
          className={cn(ROW, PRESSABLE)}
        >
          <IconTile>
            <RotateCcw />
          </IconTile>
          <RowText title={t('Show the tour again')} hint={t('A short tour of the main controls')} />
          {tourBadge.shown && <NewBadge />}
          <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
        </button>
      )}
      <button
        type="button"
        onClick={() => setLegalDoc('help')}
        className={cn(ROW, PRESSABLE)}
      >
        <IconTile>
          <Mail />
        </IconTile>
        {/* UX audit A-15: not a second "Help & support" inside Help & support. */}
        <RowText title={t('Contact & FAQ')} hint={t('Write to us, and quick answers')} />
        <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
      </button>
      </div>
      <LegalSheet doc={legalDoc} onClose={() => setLegalDoc(null)} />
      <AcademySheet target={academy} onClose={() => setAcademy(undefined)} />
    </>
  );

  const renderAboutSection = () => (
    <div className={cn(CARD, 'p-5 flex flex-col gap-4')}>
      <BrandLogo variant="waveform" lockup="horizontal" className="h-8" textClassName="text-2xl" />
      {appVersion && <span className="bw-label-sm text-muted-foreground">{t('Version {version}', { version: appVersion })}</span>}
      {androidUpdate && (() => {
        // In-app install (src/lib/androidUpdate.ts): progress on the button,
        // Android's one-time permission and errors in a line under it.
        const status = androidInstall.phase !== 'idle' && androidInstall.version === androidUpdate.version ? androidInstall : null;
        const message = status ? androidInstallMessage(status, t) : null;
        return (
          <div className="flex flex-col items-start gap-2">
            {status?.phase === 'permission' ? (
              <PillButton variant="dark" size="md" fullWidth={false} onClick={() => void allowAndroidInstalls()}>
                {t('Allow')}
              </PillButton>
            ) : (
              <PillButton
                variant="dark"
                size="md"
                fullWidth={false}
                disabled={status?.phase === 'downloading'}
                onClick={() => void openAndroidUpdate(androidUpdate, 'settings')}
              >
                {status?.phase === 'downloading' ? message : t('Update to {version}', { version: androidUpdate.version })}
              </PillButton>
            )}
            {message && status?.phase !== 'downloading' && (
              <p
                role={status?.phase === 'error' ? 'alert' : 'status'}
                className={cn('bw-body-sm', status?.phase === 'error' ? 'text-destructive' : 'text-muted-foreground')}
              >
                {message}
              </p>
            )}
          </div>
        );
      })()}
      <p className="bw-body-sm text-muted-foreground">
        {t('All workspace data is encrypted in transit and at rest. Built for musicians, managers, and touring crews.')}
      </p>
    </div>
  );

  // Settings › Language: Automatic follows the phone; the names are written in their own language.
  const renderLanguageSection = () => {
    const options: { id: 'system' | (typeof LANGUAGES)[number]['id']; title: string; hint?: string }[] = [
      { id: 'system', title: t('Automatic'), hint: t('Same as this device: {language}', { language: languageName(deviceLocale()) }) },
      ...LANGUAGES.map((l) => ({ id: l.id, title: l.name })),
    ];
    return (
      <div className="flex flex-col gap-3">
        <div role="radiogroup" aria-label={t('Language')} className={cn(CARD, 'flex flex-col')}>
          {options.map((o, i) => {
            const selected = localePref === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={selected}
                lang={o.id === 'system' ? undefined : o.id}
                onClick={() => setLocalePref(o.id)}
                className={cn(ROW, PRESSABLE, 'min-h-[60px]', i > 0 && 'border-t border-border')}
              >
                {o.id === 'system' ? (
                  <IconTile>
                    <Globe />
                  </IconTile>
                ) : null}
                <RowText title={o.title} hint={o.hint} />
                {selected && <Check aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />}
              </button>
            );
          })}
        </div>
        <p className="bw-body-sm text-muted-foreground">
          {t('Some screens, notifications and emails are still in English while translations are being added.')}
        </p>
      </div>
    );
  };

  const renderDuoSection = () => (
    <div className={cn(CARD, ROW)}>
      <IconTile>
        <Smartphone />
      </IconTile>
      <RowText title={t('Laptop pose')} hint={t('Switch layouts when the phone is half open on a table')} />
      <Toggle
        checked={laptopPoseEnabled}
        onCheckedChange={(on: boolean) => setLaptopPoseEnabled(on)}
        aria-label={t('Laptop pose')}
      />
    </div>
  );

  const renderSection = (section: SettingsSection | null) => (
    <>
      {section === null && renderMenu()}
      {section === 'notifications' && renderNotificationsSection()}
      {section === 'calendar' && <CalendarSyncSection />}
      {section === 'offline' && <OfflineLiveSection userId={user?.id} nearby={nearby} />}
      {section === 'plan' && <PlanSection />}
      {section === 'appearance' && renderAppearanceSection()}
      {section === 'units' && renderUnitsSection()}
      {section === 'start' && <div className={cn(CARD, 'p-4')}><TravelStartForm /></div>}
      {section === 'privacy' && renderPrivacySection()}
      {section === 'duo' && renderDuoSection()}
      {section === 'help' && renderHelpSection()}
      {section === 'about' && renderAboutSection()}
      {section === 'language' && renderLanguageSection()}
    </>
  );

  /* Figma: Top Bar — back circle + H2 title. On the Duo, Back is in the rail. */
  const renderTopBar = (title: string, withBack: boolean, fold?: React.ReactNode) => (
    <div
      className={cn('bw-hub-head px-4 shrink-0 bg-[var(--bg)] sticky top-0 z-30', !laptop && 'bw-status-clear')}
      style={{
        paddingTop: 'calc(var(--safe-top) + 8px)',
      }}
    >
      {/* As a laptop the title keeps the column of the cards and stops before the clock. */}
      <div
        className="max-w-xl mx-auto w-full min-h-14 py-1 flex items-center gap-3"
        style={laptop ? { paddingRight: 'max(0px, calc(var(--bw-status-clear-x, 0px) - (100vw - 36rem) / 2))' } : undefined}
      >
        {withBack && (backLabel ? <SectionBack label={backLabel} full onClick={handleBack} /> : <NavBackButton size="sm" onClick={handleBack} />)}
        <BarTitle>{title}</BarTitle>
      </div>
      {fold && (
        <div className="bw-hub-fold absolute left-0 right-0 bottom-0 px-4" style={{ paddingBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h) + 12px)' }}>
          <div className="max-w-xl mx-auto w-full flex flex-col gap-3">{fold}</div>
        </div>
      )}
    </div>
  );

  /* Bottom spacer: the nav bar is hidden here, so only the home indicator needs clearing */
  const bottomSpacer = (
    <div
      className="shrink-0 pointer-events-none"
      style={{ height: 'calc(var(--safe-bottom) + 40px)' }}
      aria-hidden="true"
    />
  );

  const slideUp = {
    initial: { y: '100%' },
    animate: { y: 0 },
    exit: { y: '100%' },
    transition: { type: 'tween' as const, duration: 0.3, ease: [0.32, 0.72, 0, 1] as [number, number, number, number] },
  };
  const layerClass = (front ? 'fixed inset-0 z-[150]' : 'fixed inset-0 z-[70]') + ' bg-[var(--bg)] text-foreground overflow-y-auto overflow-x-hidden flex flex-col min-h-screen';
  const layerStyle: React.CSSProperties = { overscrollBehaviorX: 'none', touchAction: 'pan-y' };

  return (
    <>
    <motion.div
      ref={layerRef}
      onScroll={(e) => { if (twoPane || !activeSection) listTop.current = e.currentTarget.scrollTop; }}
      {...slideUp}
      {...leftScroll('settings', twoPane ? 'list' : activeSection ?? 'list')}
      className={cn(layerClass, (twoPane || laptop) && 'bw-pane-hub')}
      style={layerStyle}
    >
      {/* iPhone Duo as a laptop: the band's plan rests on the Display, the rows are on the Deck. */}
      {/* The page itself has the large title of every page (2.0); what is inside it the small one beside Back, and so
          when it lies over another page and Back says which ("Back to the quote"). */}
      {!laptop && !backLabel && (twoPane || activeSection === null) ? (
        <ScreenHeader sticky collapseTitle={getSectionTitle(null)} onBack={handleBack} title={getSectionTitle(null)} className="max-w-[608px] mx-auto w-full" />
      ) : (
        renderTopBar(twoPane ? getSectionTitle(null) : getSectionTitle(), true, laptop && !activeSection ? bandGroup : undefined)
      )}

      {/* Content */}
      <div className="px-4 pt-3 pb-2 max-w-[608px] mx-auto w-full flex flex-col gap-3">
        {/* On two columns the list stays the list, under the delete question too: that one is a sheet, and the page it is about is beside. */}
        {renderSection(twoPane ? null : activeSection)}

        {/* Footer */}
        <p className="bw-label-sm text-muted-foreground pt-1">{appVersion ? t('v{version} · Encrypted in transit and at rest', { version: appVersion }) : t('Encrypted in transit and at rest')}</p>

        {bottomSpacer}
      </div>
    </motion.div>

    {twoPane && selectedSection && (
      <motion.div
        key="settings-detail"
        ref={detailRef}
        {...slideUp}
        className={cn(layerClass, 'bw-pane-detail bw-pane-one')}
        style={layerStyle}
      >
        {renderTopBar(getSectionTitle(selectedSection), false)}
        <div className="px-4 pt-3 pb-2 max-w-[608px] mx-auto w-full flex flex-col gap-3">
          {renderSection(selectedSection)}
          {bottomSpacer}
        </div>
      </motion.div>
    )}

      {/* Delete account, asked from the bottom like every other question (12-26: it was a red box in the middle). */}
      <BwSheet
        open={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        title={t('Delete account?')}
        describedBy={appleAccount && !blocked ? 'delete-account-desc delete-account-apple' : 'delete-account-desc'}
        zIndex={front ? 160 : 80}
        footer={
          <div className="flex gap-3">
            <PillButton variant="outline" className="flex-1" onClick={closeDeleteConfirm} disabled={deleting}>
              {blocked ? t('Close') : t('Cancel')}
            </PillButton>
            {!blocked && (
            <PillButton
              variant="dark"
              className="flex-1 bg-destructive-solid text-white"
              onClick={() => void handleDeleteAccount()}
              disabled={deleting || !deleteTyped}
              aria-busy={deleting}
              loading={deleting}
              icon={<Trash2 aria-hidden className="w-5 h-5" />}
            >
              {deleting ? t('Deleting…') : t('Delete')}
            </PillButton>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <p id="delete-account-desc" className="bw-body-md text-muted-foreground">
            {t("This can't be undone. Your profile, personal gigs and direct messages will be deleted. Your messages in band, gig and group chats stay, shown as from a former member.")}
          </p>
          {showDeleteConfirm && !blocked && user?.id && <AccountOpenLines bands={bandsRef.current} userId={user.id} />}
          {blocked ? (
            <div className="flex flex-col gap-3" role="group" aria-label={t('Hand over first')}>
              {deleteCheck!.blockers.map((b) => (
                <div key={b.id} className="flex flex-col gap-2 rounded-2xl border border-destructive p-3">
                  <p className="bw-body-md text-foreground">
                    {t('You’re the only admin of {band}. Hand it over before you delete your account.', { band: b.name })}
                  </p>
                  <PillButton variant="outline" size="sm" icon={<Crown aria-hidden className="w-4 h-4" />} onClick={() => setHandOverBand(b)}>
                    {t('Hand over {band}', { band: b.name })}
                  </PillButton>
                </div>
              ))}
            </div>
          ) : (
            deleteCheck && (deleteCheck.paid.length > 0 || deleteCheck.alone.length > 0 || deleteCheck.planUnknown) && (
              <div className="flex flex-col gap-2">
                {deleteCheck.paid.map((p) => (
                  <div key={`${p.id}:${p.plan}:${p.source}`} className="flex flex-col gap-2 rounded-2xl bg-field p-3">
                    <p className="bw-body-md text-foreground">{deletionPaidLine(p, Capacitor.getPlatform() === 'ios')}</p>
                    {p.source !== 'paddle' && (
                      <PillButton variant="outline" size="sm" onClick={() => void openStoreManage(p.source as 'apple' | 'google')}>
                        {t('Manage subscription')}
                      </PillButton>
                    )}
                  </div>
                ))}
                {deleteCheck.planUnknown && (
                  <p className="bw-body-sm text-muted-foreground">
                    {t('If you pay for Pro in an app store, cancel it there too: deleting your account doesn’t stop it.')}
                  </p>
                )}
                {deleteCheck.alone.length > 0 && (
                  <p className="bw-body-sm text-muted-foreground">
                    {t('Bands where you’re the only member are deleted too: {bands}.', { bands: formatList(deleteCheck.alone.map((a) => a.name)) })}
                  </p>
                )}
              </div>
            )
          )}
          {appleAccount && !blocked && (
            <p id="delete-account-apple" className="bw-body-sm text-muted-foreground">
              {appleSheet
                ? t('If Apple asks, confirm: BandWith is then removed from your Apple Account too.')
                : t('BandWith stays in your Apple Account until you remove it: account.apple.com › Sign-In & Security › Sign in with Apple.')}
            </p>
          )}
          {!blocked && (
          <div className="flex flex-col gap-2">
            <label htmlFor="delete-account-confirm" className="bw-label-sm text-muted-foreground">
              {t('Type DELETE to confirm')}
            </label>
            <div
              className={cn(
                'h-[52px] rounded-full bg-field px-4 flex items-center gap-3 transition-colors',
                deleteError ? 'border-2 border-destructive' : 'border border-border focus-within:border-2 focus-within:border-foreground'
              )}
            >
              <input
                id="delete-account-confirm"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                autoFocus
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void handleDeleteAccount(); }}
                disabled={deleting}
                aria-invalid={!!deleteError}
                className="flex-1 min-w-0 bg-transparent bw-body-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
              />
              {deleteError && (
                <AlertCircle aria-hidden className="w-5 h-5 text-destructive shrink-0" />
              )}
            </div>
            {deleteError && (
              <p role="alert" className="bw-body-sm text-destructive">
                {deleteError}
              </p>
            )}
            {appleNotConfirmed && (
              <>
                <p role="alert" className="bw-body-sm text-destructive">
                  {t('Apple didn’t confirm, so nothing was deleted. Try again, or go on without Apple.')}
                </p>
                <PillButton
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDeleteAccount(true)}
                  disabled={deleting || !deleteTyped}
                >
                  {t('Delete without Apple')}
                </PillButton>
              </>
            )}
          </div>
          )}
        </div>
      </BwSheet>
      {handOverBand && (
        <HandOverSheet
          open
          bandId={handOverBand.id}
          bandName={handOverBand.name}
          candidates={handOverBand.candidates}
          zIndex={front ? 170 : 120}
          onClose={() => setHandOverBand(null)}
          onDone={() => {
            setHandOverBand(null);
            void Promise.resolve(bandCtx?.refreshBands?.()).then(() => runDeleteCheck()).catch(() => {});
          }}
        />
      )}
    </>
  );
};
