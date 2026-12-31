import { FIND_SUB } from '@/app/components/event/EventSpots';
import { MEMBERS_LIST, leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { keptRead } from '@/lib/offline/keptCopy';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { useBlockedIds } from '@/lib/blockedPeople';
import { openBlock, openReport } from '@/lib/moderation';
import { useBlockActions } from '@/app/components/moderation/ModerationHost';
import { keyboardSafeTap } from '@/lib/keyboardSafeTap';
import { usePlan } from '@/lib/usePlan';
import { limitFor } from '@/lib/plans';
import { showPlanLimit } from '@/lib/planLimit';
import { canCoManage, leaveBandBlock, memberInstrument } from '@/lib/bandMembership';
import { deletionRefusalMessage } from '@/lib/deletionRefusal';
import { motion, AnimatePresence } from 'motion/react';
import {
  Copy,
  Plus,
  Mail,
  Crown,
  Trash2,
  UserCog,
  Loader2,
  UserPlus,
  Check,
  ChevronRight,
  Send,
  Search,
  X,
  LogOut,
  InstrumentIcon,
  Users,
  UserCheck,
  Music,
  AlertTriangle,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import {
  deleteBand,
  getBandMembers,
  removeMember,
  updateMemberRole,
  updateMemberBandDetails,
  searchUsers,
} from '@/lib/services/bands';
import { canPickContact, pickContactEmail } from '@/lib/pickContact';
import { AlreadyInBandError, inviteToBand } from '@/lib/services/invitations';
import type { BandMember } from '@/lib/services/bands';
import { DotText } from '@/app/components/bw';
import { askSpot, spot, useSpotAsk, useSpotRead } from '@/lib/spotlight';
import { MemberDetail } from '@/app/components/band/MemberDetail';
import { LIST_TITLE, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { HandOverSheet } from '@/app/components/band/HandOverSheet';
import { handOverCandidates, type HandOverCandidate } from '@/lib/services/handOver';
import { createChat, chatErrorMessage } from '@/lib/services/chats';
import { ScreenHeader, BwSheet } from '@/app/components/bw/Screen';
import { RowMenu } from '@/app/components/bw/AnchoredMenu';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { PILL_WRAPS } from '@/app/components/gear/KitParts';
import { personFirstName, personInitials, personName } from '@/lib/personName';
import { userMessage } from '@/lib/userError';
import { runGuarded } from '@/lib/unsavedGuard';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { EmptyState, NoMatch, SkeletonRows } from '@/app/components/ui/EmptyState';
import { ActionError, AskAdminHere } from '@/app/components/bw/SaveStatus';
import { useKeptPart } from '@/app/components/bw/keptPart';
import { DeputiesSection } from '@/app/components/band/DeputiesSection';
import { BandRequiredScreen } from '@/app/components/band/BandRequired';
import { useBandFeatures } from '@/lib/bandFeatures';
import { PendingInvitesSection } from '@/app/components/band/PendingInvitesSection';
import { JoinRequestsSection } from '@/app/components/band/JoinRequestsSection';
import { canShareText, copyText, shareText } from '@/lib/shareText';
import { inviteMessage } from '@/lib/inviteMessage';
import { InviteBandSheet, useBandLink } from '@/app/components/band/InviteBandSheet';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { INVITE_SHEET_EVENT, takeInviteSheetRequest, DELETE_BAND_SHEET_EVENT, takeDeleteBandSheetRequest } from '@/app/components/notifications/InviteNoticeActions';
import { dateName, intlLocale, useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { useRestingId, useRestingTouch } from '@/lib/restingPane';
import { isValidEmail } from '@/lib/services/contracts';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { instrumentText } from '@/lib/instruments';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { HubLayout, useHubShell, type HubTab } from '@/app/components/bw/HubLayout';
import { showAppToast } from '@/lib/appToast';
import { useAlive } from '@/lib/useAlive';
import { listMemberGigsToCome, type MemberGig } from '@/lib/services/lineupSpots';
import { must, useLoad } from '@/lib/loadState';
import { placeOf } from '@/lib/bandTab';
import { BandOpenLines, LeavingFacts, OwedToThemLine, useLeaving } from '@/app/components/band/OpenBeforeGoing';

/** Small stat card (Figma: label + 24pt dot value). */
const StatCard: React.FC<{ label: string; value: number; delay: number }> = ({ label, value, delay }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay }}
    className="flex-1 min-w-0 flex flex-col gap-1 px-4 py-3 rounded-[24px] bg-card text-card-foreground"
  >
    <span className="bw-label-sm truncate">{label}</span>
    <DotText text={value} size={24} label={`${label}: ${value}`} />
  </motion.div>
);

/** Figma "Avatar" 44: photo or initials on a circle. */
const Avatar: React.FC<{ src?: string | null; alt: string; initials: string; accent?: boolean; className?: string }> = ({
  src,
  alt,
  initials,
  accent,
  className,
}) => (
  <span
    // Large text: the initials stay inside their circle.
    data-held-size
    style={{ '--held-size': '18px' } as React.CSSProperties}
    className={cn(
      'w-11 h-11 rounded-full flex items-center justify-center shrink-0 overflow-hidden bw-h3',
      accent ? 'bg-accent text-accent-foreground' : 'bg-white text-black',
      className,
    )}
  >
    {src ? (
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-cover"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    ) : (
      initials
    )}
  </span>
);

interface BandMembersViewProps {
  onClose: () => void;
  /** No band (solo schedule): "Band required" offers this. */
  onCreateBand?: () => void;
  /** Case 192: "Find a sub" on a gig that lost a removed member opens it over Band members. */
  onOpenEvent?: (eventId: string) => void;
  /** A gig's page is open over this one: the list of gigs to fill waits under it and comes back (second walk H5). */
  covered?: boolean;
}

interface SearchUser {
  id: string;
  /** Masked (gi•••@gmail.com) unless the exact address was searched. */
  email: string;
  email_exact?: boolean;
  full_name?: string;
  avatar_url?: string;
}

type MemberTab = 'all' | 'band' | 'deputies' | 'admins';

/**
 * A question opened from a member's page. On a tablet held upright that page is a
 * panel at z 105 (tablet.css): a sheet under it can't be read or pressed.
 */
const OVER_MEMBER = 108;

export const BandMembersView: React.FC<BandMembersViewProps> = ({ onClose, onCreateBand, onOpenEvent, covered }) => {
  const t = useT();
  const { selectedBand, bands, isAdmin, refreshBands, refreshMembers, loading: bandsLoading } = useBand();
  // No real band (src/lib/bandFeatures.ts): there are no members to load, ever.
  const bandFeatures = useBandFeatures();
  // A band account whose bands could not be loaded: no band is coming either.
  // (Only while the band list is still loading is the loader below right.)
  const bandsNotLoaded = bandFeatures && !selectedBand?.id && !bandsLoading && !bands?.length;
  const { profile: currentProfile, user: authUser } = useAuth();
  const blockedIds = useBlockedIds(authUser?.id);
  const { unblock } = useBlockActions(authUser?.id);
  const [detailId, setDetailId] = useState<string | null>(null);
  const hubShell = useHubShell();
  /** Two columns: somebody's page is always beside the list (restingPane.ts), and Back leaves Members. */
  const beside = hubShell === 'rail' || hubShell === 'book';
  // Android Back and Escape close the member detail first, then Members;
  // a changed instrument or fee there asks first (Dec 20 feedback 213).
  useSystemBack(!!detailId && !beside, () => runGuarded(() => setDetailId(null)));
  // "Ask an admin" on a refused change (219): already in Members, so back to the list, where the admins are.
  const askAdminHere = useCallback(() => {
    runGuarded(() => {
      setDetailId(null);
      setMemberAlert(null);
    });
  }, []);
  const [members, setMembers] = useState<BandMember[]>([]);
  const [loading, setLoading] = useState(true);
  // A row's menu is the top layer: Back and Escape close just the menu.
  const [showInvite, setShowInvite] = useState(false);
  /** The band's one link first (349); one person by email is a row in it, or all there is on a server without links. */
  const [byMail, setByMail] = useState(false);
  const [bandLink, setBandLink, reloadBandLink] = useBandLink(selectedBand?.id, isAdmin);
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef('');
  searchRef.current = searchQuery;
  const [searchResults, setSearchResults] = useState<SearchUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member');
  const [inviting, setInviting] = useState(false);
  const [inviteeId, setInviteeId] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [inviteShare, setInviteShare] = useState<{ code: string; url: string | null; name: string; email?: string } | null>(null);
  // Dec 20 feedback 199: the email did not go; the sheet says so (never "sent").
  const [inviteWarn, setInviteWarn] = useState(false);
  const inviteResult = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inviteSuccess) inviteResult.current?.scrollIntoView?.({ block: 'nearest' });
  }, [inviteSuccess]);
  const [codeCopied, setCodeCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 207: "See Marta" when the person invited is already in the band.
  const [errorAction, setErrorAction] = useState<{ label: string; onClick: () => void } | null>(null);
  const [inviteMode, setInviteMode] = useState<'search' | 'email'>('search');
  const [invitesReload, setInvitesReload] = useState(0);
  // Part U · U1.5 tablet shell: tab, search and the deputies' count for the tabs.
  const [memberTab, setMemberTab] = useState<MemberTab>('all');
  const [memberFind, setMemberFind] = useState('');
  /** null: they could not be read (the list says so, with Try again). */
  // Back on this page after something opened over it: the same person, on the same tab and search.
  useLeftOpen('members', 'person', detailId, setDetailId, { scope: selectedBand?.id });
  useLeftOpen('members', 'tab', memberTab, setMemberTab, { inList: true });
  useLeftOpen('members', 'search', memberFind, setMemberFind, { inList: true });
  const [deputyCount, setDeputyCount] = useState<number | null | undefined>(undefined);
  const countDeputies = useCallback((n: number | null) => setDeputyCount((was) => n ?? was ?? null), []);

  const alive = useAlive();
  // Dec 20 feedback 212: a read that failed is not an empty band.
  const [loadFailed, setLoadFailed] = useState(false);
  const bandNow = useRef(selectedBand?.id);
  bandNow.current = selectedBand?.id;
  const bandShown = useRef(selectedBand?.id);
  useEffect(() => {
    // Another band: the first one's people go at once, and its own are not "just joined".
    if (bandShown.current !== selectedBand?.id) {
      bandShown.current = selectedBand?.id;
      setDetailId(null);
      setHandedTo(null);
      setMembers([]);
      setSavedAt(null);
      setLoadedBand(null);
      setDeputyCount(undefined);
      loadedNow.current = null;
      knownIds.current = null;
      setJustJoined(new Set());
    }
    if (selectedBand?.id) {
      fetchMembers();
    }
  }, [selectedBand?.id]);

  // "Invite someone else" on a declined invite's notice (Dec 20 feedback 202)
  // opens this screen with its Invite sheet.
  useEffect(() => {
    if (!isAdmin) return;
    // `opening`: the request is what opened Members (not asked while it was already on screen).
    const take = (opening: boolean) => {
      if (!takeInviteSheetRequest()) return;
      if (opening) onlyTheSheet.current = true;
      setShowInvite(true);
    };
    take(true);
    const asked = () => take(false);
    window.addEventListener(INVITE_SHEET_EVENT, asked);
    return () => window.removeEventListener(INVITE_SHEET_EVENT, asked);
  }, [isAdmin]);

  // Dec 20 feedback 214: someone joins, leaves or changes role while the list
  // is open. The band context reloads the rosters on those notices and when
  // the app comes back (BandContext); the open list follows it, and a person
  // who arrived meanwhile says "just joined".
  const knownIds = useRef<Set<string> | null>(null);
  const [justJoined, setJustJoined] = useState<Set<string>>(() => new Set());
  const rosterKey = (selectedBand?.members ?? [])
    .map((m) => `${m.user_id}:${m.role}:${m.is_active !== false}`)
    .sort()
    .join('|');
  const lastRosterKey = useRef(rosterKey);
  useEffect(() => {
    if (lastRosterKey.current === rosterKey) return;
    lastRosterKey.current = rosterKey;
    if (selectedBand?.id) void fetchMembers(true);
  }, [rosterKey]);

  // The band whose roster is on screen.
  const [loadedBand, setLoadedBand] = useState<string | null>(null);
  /** The same, for a read asked as the band changed. */
  const loadedNow = useRef<string | null>(null);
  /** The people on screen are the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  useCopyAsShown('members', selectedBand?.id, members, { fresh: () => savedAt === null && !!loadedBand && loadedBand === selectedBand?.id });
  const fetchMembers = async (quiet = false) => {
    if (!selectedBand?.id) return false;
    if (!quiet) setLoading(true);
    const bandId = selectedBand.id;
    const { data, error, savedAt: at } = await keptRead('members', bandId, () => getBandMembers(bandId));
    // Closed, or another band on screen by now: not its people.
    if (!alive.current || bandNow.current !== selectedBand.id) return false;
    if (at && data) {
      // Newer people already on screen stay; nobody "just joined" from a copy.
      if (loadedNow.current !== bandId) {
        setMembers(data);
        setSavedAt(at);
      }
      setLoadFailed(false);
      setLoading(false);
      return false;
    }
    if (data) {
      setSavedAt(null);
      setMembers(data);
      setLoadedBand(selectedBand.id);
      loadedNow.current = selectedBand.id;
      const ids = new Set(data.map((m) => m.user_id));
      if (knownIds.current) {
        const known = knownIds.current;
        const arrived = data.filter((m) => !known.has(m.user_id)).map((m) => m.user_id);
        if (arrived.length) setJustJoined((prev) => new Set([...prev, ...arrived]));
      }
      knownIds.current = ids;
    }
    // 212: a read that failed says so (never the server's text, never "no members").
    setLoadFailed(!!error || !data);
    setLoading(false);
    // Event pickers read the roster from the band context: same people there.
    if (data && !quiet) void refreshMembers?.();
    return !!data && !error;
  };
  useBackOnline(() => fetchMembers(true), savedAt !== null || loadFailed);

  // "Sam joined": their row, whatever tab or search was left here.
  const memberAsk = useSpotAsk('member');
  useSpotRead('member', !loading && !loadFailed && loadedBand === selectedBand?.id, () => fetchMembers(true), null, selectedBand?.id);
  /** Two columns: whose page stands there by itself after that, as long as they are in the list. */
  const [askedMember, setAskedMember] = useState<string | null>(null);
  /** The tab it was seen on: from another tab, or another person, it doesn't come back by itself. */
  const askedSeen = useRef<string | null>(null);
  useEffect(() => {
    if (!memberAsk) return;
    askedSeen.current = null;
    setAskedMember(memberAsk.id ?? null);
    setMemberTab('band');
    setMemberFind('');
    // Beside the list (landscape, the open Duo) an open person stays; elsewhere they cover it (a fee typed there asks first).
    if (detailId && hubShell !== 'rail' && hubShell !== 'book') runGuarded(() => setDetailId(null));
  }, [memberAsk]);

  const [pendingRemoval, setPendingRemoval] = useState<BandMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [memberNotice, setMemberNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flashNotice = (text: string) => {
    clearTimeout(noticeTimer.current);
    setHandedTo(null);
    setMemberNotice(text);
    noticeTimer.current = setTimeout(() => setMemberNotice(null), 5000);
  };
  // H11: handed over: it stays, with "Leave band", until used (or the band changes).
  const [handedTo, setHandedTo] = useState<string | null>(null);
  // Dec 20 feedback 211: what did not work on a member (Make admin, Message,
  // a rule that said no) shows in their open page, or in the list when no
  // page is open, and stays until the user acts; never a 5-second line
  // behind the page.
  const [memberAlert, setMemberAlert] = useState<{ memberId: string; message: string; retry?: () => void } | null>(null);
  useEffect(() => setMemberAlert(null), [detailId]);
  // A notification about the members, with somebody's page over the list: the list, and Back returns to that page.
  useEffect(() => {
    const showList = () => setDetailId(null);
    window.addEventListener(MEMBERS_LIST, showList);
    return () => window.removeEventListener(MEMBERS_LIST, showList);
  }, []);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const adminCount = members.filter((m) => m.role === 'admin').length;
  /** Another admin than me once they are removed: the ones the server tells (292). */
  const othersTold = members.some((m) => m.role === 'admin' && m.user_id !== authUser?.id && m.user_id !== pendingRemoval?.user_id);
  const isLastAdmin = (member: BandMember) => member.role === 'admin' && adminCount <= 1;

  // Case 192: the gigs to come that count the member, read before Remove (never an
  // empty list when they can't be read); after it, each offers "Find a sub".
  const [removed, setRemoved] = useState<{ name: string; userId: string; gigs: MemberGig[] } | null>(null);
  // useLoad (#739): read for the member whose sheet is open; a late answer
  // for another member is dropped (L8, review of #736).
  const removalUserId = pendingRemoval?.user_id ?? null;
  const removalLoad = useLoad(
    async () => must(await listMemberGigsToCome(String(selectedBand?.id), String(removalUserId))),
    [selectedBand?.id, pendingRemoval?.id],
    { enabled: !!pendingRemoval && !!selectedBand?.id && !!removalUserId },
  );
  const removalGigs: { state: 'loading' | 'ok' | 'failed'; gigs: MemberGig[] } =
    !!pendingRemoval && (!selectedBand?.id || !removalUserId)
      ? { state: 'ok', gigs: [] }
      : removalLoad.status === 'ready'
        ? { state: 'ok', gigs: removalLoad.data }
        : { state: removalLoad.status === 'error' ? 'failed' : 'loading', gigs: [] };
  const gigDay = (day: string | null) => {
    if (!day) return t('Date to be confirmed');
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    return dateName(new Date(y, m - 1, d), { month: 'short', day: 'numeric' });
  };
  // "Club night · Jan 15 · Needs bass" (the D wireframe of case 192).
  const gigLine = (g: MemberGig) =>
    [gigDay(g.date), g.role ? t('Needs {part}', { part: intlLocale().startsWith('de') ? instrumentText(g.role) : instrumentText(g.role).toLowerCase() }) : null].filter(Boolean).join(' · ');
  const closeRemoval = () => {
    if (removing) return;
    setPendingRemoval(null);
    setRemoved(null);
    setRemoveError(null);
  };

  const handleRemoveMember = (member: BandMember) => {
    setMemberAlert(null);
    if (isLastAdmin(member)) {
      setMemberAlert({ memberId: member.id, message: t('A band needs at least one admin. Make someone else admin first.') });
      return;
    }
    setRemoved(null);
    setRemoveError(null);
    setPendingRemoval(member);
  };

  const confirmRemoveMember = async () => {
    if (!pendingRemoval || removing || removalGigs.state !== 'ok') return;
    setRemoving(true);
    setRemoveError(null);
    const { error } = await removeMember(pendingRemoval.id, selectedBand?.id);
    setRemoving(false);
    if (error) {
      // In the confirm, by its button (211): an account being deleted, or 0 rows (219), says why.
      setRemoveError(userMessage(error, t('{name} is still in the band. Not removed', { name: memberLabel(pendingRemoval) })));
      return;
    }
    // The database notifies the removed member and the band (migration 046), frees
    // their spots on the gigs to come and tells the other admins (292).
    setMembers((prev) => prev.filter((m) => m.id !== pendingRemoval.id));
    if (detailId === pendingRemoval.id) setDetailId(null);
    if (removalGigs.gigs.length > 0) setRemoved({ name: personName(pendingRemoval.profile, t('This member')), userId: String(pendingRemoval.user_id ?? ''), gigs: removalGigs.gigs });
    setPendingRemoval(null);
    // Off the lineup pickers too, without waiting for the band's notice.
    void refreshMembers?.();
  };
  const removalName = personName(pendingRemoval?.profile, t('This member'));

  // Leave band: the signed-in user's own row. A member always can; an admin
  // only while another admin stays (a band needs one).
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leavingLoad = useLeaving(leaveOpen ? selectedBand?.id : null, authUser?.id);
  const myRow = authUser?.id ? members.find((m) => m.user_id === authUser.id) : undefined;
  // Hand the band over (E-1, 254): from Member detail (that member) or the Leave band notice (a pick).
  const [handOver, setHandOver] = useState<{ candidates: HandOverCandidate[]; lead?: string } | null>(null);
  const memberLabel = (m: BandMember) => m.stage_name || personName(m.profile, t('Unknown'));
  // Dec 20 feedback 216: alone in the band (a test band), leaving is deleting it.
  const aloneInBand = !!myRow && myRow.role === 'admin' && members.length === 1;
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Opened only for a sheet asked from another page (Invite, Delete band): cancelled, this page leaves
  // with it and the person is where they asked.
  const onlyTheSheet = useRef(false);
  // 216 as drawn: Settings' band card asks for the Delete sheet (alone in the band).
  // Re-review N2: the request is for one band, and is used up (or dropped) as
  // soon as that band's roster is here.
  useEffect(() => {
    const bandId = selectedBand?.id;
    if (!bandId || loadedBand !== bandId) return;
    const take = (opening: boolean) => {
      if (!takeDeleteBandSheetRequest(bandId) || !aloneInBand) return;
      if (opening) onlyTheSheet.current = true;
      setDeleteOpen(true);
    };
    take(true);
    const asked = () => take(false);
    window.addEventListener(DELETE_BAND_SHEET_EVENT, asked);
    return () => window.removeEventListener(DELETE_BAND_SHEET_EVENT, asked);
  }, [aloneInBand, loadedBand, selectedBand?.id]);
  const handleLeave = () => {
    if (aloneInBand) {
      setDetailId(null);
      setDeleteOpen(true);
      return;
    }
    if (leaveBandBlock(members, authUser?.id) === 'last_admin') {
      setDetailId(null);
      const candidates = handOverCandidates(members, authUser?.id, memberLabel);
      if (candidates.length === 0) {
        flashNotice(t("You're the only admin. Make someone else admin before you leave."));
        return;
      }
      setHandOver({ candidates, lead: t("You're the only admin. Hand the band over to someone first, then you can leave.") });
      return;
    }
    setLeaveOpen(true);
  };
  const handOverDone = (to: HandOverCandidate) => {
    setHandOver(null);
    setDetailId(null);
    setMembers((prev) => prev.map((m) =>
      m.user_id === to.userId ? { ...m, role: 'admin' } : m.user_id === authUser?.id ? { ...m, role: 'member' } : m));
    setMemberNotice(null);
    setHandedTo(to.name);
    void refreshMembers?.();
    void refreshBands();
  };
  const [deleteName, setDeleteName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const bandNameTyped = deleteName.trim().toLowerCase() === (selectedBand?.name ?? '').trim().toLowerCase() && deleteName.trim() !== '';
  const closeDelete = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setDeleteName('');
    setDeleteError(null);
    if (onlyTheSheet.current) {
      onlyTheSheet.current = false;
      onClose();
    }
  };
  const confirmDelete = async () => {
    if (!selectedBand?.id || !bandNameTyped || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const { error } = await deleteBand(selectedBand.id);
    if (!alive.current) return;
    setDeleting(false);
    if (error) {
      setDeleteError(deletionRefusalMessage(error) ?? t('{band} was not deleted. Try again.', { band: selectedBand.name }));
      return;
    }
    setDeleteOpen(false);
    onClose();
    showAppToast(t('{band} was deleted.', { band: selectedBand.name }), 'success');
    await refreshBands();
  };

  const confirmLeave = async () => {
    if (!myRow || leaving) return;
    setLeaving(true);
    const { error } = await removeMember(myRow.id);
    if (error) {
      setLeaving(false);
      setLeaveOpen(false);
      setDetailId(null);
      flashNotice(deletionRefusalMessage(error) ?? t('Could not leave the band. Try again.'));
      return;
    }
    // The database tells the band (046). Back to another band, or to the
    // no-band start like any account without one.
    setLeaving(false);
    setLeaveOpen(false);
    setDetailId(null);
    onClose();
    // Said wherever I land: another band, or the start with none (second walk C3).
    showAppToast(selectedBand?.name ? t('You left {band}.', { band: selectedBand.name }) : t('You left the band.'), 'success');
    await refreshBands();
  };

  // Admins: the member's instrument in this band and default fee (money: admins only).
  const handleSaveBandDetails = async (
    member: BandMember,
    details: { instrument: string | null; default_fee: number | null },
  ): Promise<void> => {
    // Thrown: the page says it in words, next to Save (0 rows = not an admin any more, 219).
    const { error } = await updateMemberBandDetails(member.id, details);
    if (error) throw error;
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== member.id) return m;
        const { default_fee: _old, ...rest } = m;
        return {
          ...rest,
          instrument: details.instrument ?? undefined,
          ...(details.default_fee != null ? { default_fee: details.default_fee } : {}),
        };
      }),
    );
    // Wizards and quotes read the band's members from the band context.
    void refreshBands();
  };

  // H8: asked once, both ways, saying what the role opens.
  const [pendingRole, setPendingRole] = useState<BandMember | null>(null);
  const askToggleRole = (member: BandMember) => {
    setMemberAlert(null);
    if (member.role === 'admin' && isLastAdmin(member)) {
      setMemberAlert({ memberId: member.id, message: t('A band needs at least one admin. Make someone else admin first.') });
      return;
    }
    setPendingRole(member);
  };
  const handleToggleRole = async (member: BandMember) => {
    setPendingRole(null);
    setMemberAlert(null);
    const newRole = member.role === 'admin' ? 'member' : 'admin';
    if (newRole === 'member' && isLastAdmin(member)) {
      setMemberAlert({ memberId: member.id, message: t('A band needs at least one admin. Make someone else admin first.') });
      return;
    }
    const { error } = await updateMemberRole(member.id, newRole);
    if (error) {
      // The role did not change: the button stays as it was (219), the reason stays by it (211).
      const name = memberLabel(member);
      setMemberAlert({
        memberId: member.id,
        message: userMessage(
          error,
          newRole === 'admin' ? t('{name} is still a member. Not saved', { name }) : t('{name} is still an admin. Not saved', { name }),
        ),
        retry: () => void handleToggleRole(member),
      });
      return;
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, role: newRole } : m)),
    );
  };

  const handleEmailMember = (email: string) => {
    window.location.href = `mailto:${email}`;
  };

  const searchTicket = useRef(0);
  const handleSearch = useCallback(
    async (query: string) => {
      if (!selectedBand?.id || query.trim().length < 3) {
        setSearchResults([]);
        return;
      }
      setIsSearching(true);
      // A slower, older search must not replace the newest results.
      const ticket = ++searchTicket.current;
      const { data, error: searchError } = await searchUsers(query, selectedBand.id);
      if (ticket !== searchTicket.current) return;
      if (data) setSearchResults(data);
      if (searchError) setError(userMessage(searchError, t('Search didn’t work')));
      setIsSearching(false);
    },
    [selectedBand?.id],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (inviteMode === 'search') {
        handleSearch(searchQuery);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, handleSearch, inviteMode]);

  // Everyone joins by accepting an invitation (no one is added without consent).
  // Existing users see the invite in the app; new users get an email + link.
  const sendInvite = async (target: { email?: string; userId?: string }, displayName: string) => {
    if (!selectedBand?.id) return false;
    const typed = searchRef.current;
    setInviting(true);
    setError(null);
    setErrorAction(null);
    try {
      const result = await inviteToBand({
        bandId: selectedBand.id,
        ...target,
        role: inviteRole,
        inviterName: currentProfile?.full_name ?? undefined,
      });
      // The new invite shows under Invited until they join.
      setInvitesReload((n) => n + 1);
      // Dec 20 feedback 209: the sheet stays open for the next person; only
      // the field empties. 210: the code shown is always this person's (or
      // none), never the one before.
      setSearchQuery('');
      setSearchResults([]);
      // Review M1 (208): the next person in the open sheet starts as Member again.
      setInviteRole('member');
      const share = result.token ? { code: result.token, url: result.inviteUrl, name: displayName, email: target.email } : null;
      // 199/201: "sent" only when the email went. Without it an account still
      // sees the invite in the app; a new person needs the link shared.
      // Re-review N4: refused as sent minutes ago is not "Email not sent".
      setInviteWarn(!result.emailSent && !result.emailRecent);
      if (result.emailRecent) {
        setInviteShare(result.kind === 'existing_user' ? null : share);
        setInviteSuccess(t('Email already sent to {name} a few minutes ago.', { name: displayName }));
      } else if (result.kind === 'existing_user') {
        setInviteShare(result.emailSent ? null : share);
        setInviteSuccess(
          result.emailSent
            ? t('Invite sent to {name}, in the app and by email.', { name: displayName })
            : t('{name} sees the invite in the app. Email not sent: share the link too.', { name: displayName }),
        );
      } else {
        // New person: the code and a Share button stay (copying after an
        // await is blocked on iOS, and the email may not have gone).
        setInviteShare(share);
        setInviteSuccess(
          result.emailSent
            ? t('Invite emailed to {name}. You can also share it directly.', { name: displayName })
            : t('Email not sent to {name}. Share the invite so they can join.', { name: displayName })
        );
      }
      return true;
    } catch (e) {
      if (e instanceof AlreadyInBandError) {
        // Someone else typed meanwhile: it would hide their Invite button.
        if (searchRef.current !== typed) return false;
        // 207: who, in words, and their page (never the library's "non-2xx").
        const email = target.email?.toLowerCase();
        const m = members.find(
          (x) => (!!target.userId && x.user_id === target.userId) || (!!email && x.profile?.email?.toLowerCase() === email),
        );
        setError(t('{name} is already in this band', { name: m ? memberLabel(m) : displayName }));
        if (m) {
          setErrorAction({
            label: t('See {name}', { name: m.stage_name || personFirstName(m.profile, memberLabel(m)) }),
            onClick: () => {
              closeInvite();
              setDetailId(m.id);
            },
          });
        }
      } else {
        // Rule 6: never the server's text (review L1).
        setError(userMessage(e, t('We couldn’t send the invite.')));
      }
      return false;
    } finally {
      setInviting(false);
    }
  };

  const handleAddUser = async (user: SearchUser) => {
    // Search results only carry a masked email: invite by id, the server
    // looks the address up.
    await sendInvite(
      user.email_exact ? { email: user.email } : { userId: user.id },
      user.full_name || user.email
    );
  };

  const handleInviteByEmail = async () => {
    if (!selectedBand?.id || !searchQuery || !isValidEmail(searchQuery)) return;
    const email = searchQuery.trim().toLowerCase();
    await sendInvite({ email }, email);
  };

  const getInitials = (member: BandMember) => {
    if (member.profile?.full_name) {
      return member.profile.full_name
        .split(' ')
        .map((n: string) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
    }
    return personInitials(member.profile, '??');
  };

  // Paid plans: the plan is the band's, not the person's (no "Pro" badge on
  // people); one more admin must fit the band's admins limit.
  const bandPlan = usePlan(selectedBand?.id);
  // A band someone pays for is not deleted from here: its plan ends first.
  const paidPlan =
    !!bandPlan?.source && bandPlan.source !== 'grant' && bandPlan.source !== 'trial' &&
    !!bandPlan.status && !['canceled', 'ended'].includes(bandPlan.status);
  const activeAdmins = members.filter((m) => m.role === 'admin' && m.is_active !== false).length;
  const adminLimit = limitFor(bandPlan, 'admins');
  const canBeAdmin = (_member: BandMember): boolean => canCoManage(bandPlan, activeAdmins);

  const stats = useMemo(() => {
    const admins = members.filter((m) => m.role === 'admin').length;
    const regularMembers = members.filter((m) => m.role === 'member').length;
    return { total: members.length, admins, members: regularMembers };
  }, [members]);

  const firstAdmin = members.find((m) => m.role === 'admin' && m.is_active !== false && m.user_id !== authUser?.id);

  const closeInvite = () => {
    onlyTheSheet.current = false;
    setShowInvite(false);
    setByMail(false);
    setInviteShare(null);
    setInviteSuccess(null);
    setInviteWarn(false);
    // Dec 20 feedback 208: every invite starts as Member (Admin sees clients and money).
    setInviteRole('member');
    setSearchQuery('');
    setSearchResults([]);
    setError(null);
    setErrorAction(null);
  };

  // The person closed the sheet: with nothing sent or shared, nothing to see in Members.
  const cancelInvite = () => {
    const leave = onlyTheSheet.current && !inviteShare && !inviteSuccess;
    closeInvite();
    if (leave) onClose();
  };

  // Who the button invites: the one person found, the one picked among more, or the address typed.
  const typedLongEnough = searchQuery.trim().length >= 3;
  const invitee = typedLongEnough && !errorAction ? searchResults.find((u) => u.id === inviteeId) ?? (searchResults.length === 1 ? searchResults[0] : undefined) : undefined;
  const byEmail = typedLongEnough && searchResults.length === 0 && !isSearching && !errorAction && isValidEmail(searchQuery);
  const inviteName = invitee ? invitee.full_name || invitee.email : byEmail ? searchQuery.trim() : null;
  const inviteMissing = !typedLongEnough ? t('Type a name or an email.') : !invitee && searchResults.length > 1 ? t('Pick who to invite.') : null;

  const shareInvite = async () => {
    if (!inviteShare) return;
    const text = inviteMessage({ band: selectedBand?.name, ...inviteShare });
    const done = await shareText(t('BandWith invite'), text);
    if (done === 'failed') setError(t('Couldn’t copy the invite link. Try again.'));
    if (done === 'copied') setInviteSuccess(t('Copied. Send it to {name}.', { name: inviteShare.name }));
  };

  const userInitials = (user: SearchUser) =>
    user.full_name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || user.email.slice(0, 2).toUpperCase();

  const memberContext =
    !loading && members.length > 0
      ? [
          stats.total === 1 ? t('1 member') : t('{count} members', { count: stats.total }),
          stats.admins === 1 ? t('1 admin') : t('{count} admins', { count: stats.admins }),
        ].join(' · ')
      : undefined;
  // Tablet shell tabs (a/20): Everyone · Band · Deputies · Admins. Deputies
  // are the admins' list only. Phones keep everything on one page.
  // Walk 3-T T1: a list not read yet, or never read with no signal, has no number: "0 admins" was a lie.
  const unread = members.length === 0 && (loading || loadFailed);
  const memberTabs: HubTab[] = [
    ...(isAdmin
      ? [{ key: 'all', label: t('Everyone'), count: unread || deputyCount == null ? undefined : members.length + deputyCount }]
      : []),
    { key: 'band', label: t('Band'), count: unread ? undefined : members.length },
    ...(isAdmin ? [{ key: 'deputies', label: t('Subs'), count: deputyCount ?? undefined }] : []),
    { key: 'admins', label: t('Admins'), count: unread ? undefined : stats.admins },
  ];
  const tabKeys = memberTabs.map((x) => x.key);
  const activeTab: MemberTab = hubShell ? (tabKeys.includes(memberTab) ? memberTab : (tabKeys[0] as MemberTab)) : 'all';
  const showMemberList = activeTab !== 'deputies';
  const showInvites = activeTab === 'all' || activeTab === 'band';
  const showDeputies = activeTab === 'all' || activeTab === 'deputies';
  const visibleMembers = useMemo(() => {
    const q = hubShell ? memberFind.trim().toLowerCase() : '';
    return members.filter((m) => {
      if (activeTab === 'admins' && m.role !== 'admin') return false;
      if (!q) return true;
      const name = (m.stage_name || personName(m.profile, '')).toLowerCase();
      return name.includes(q) || instrumentText(memberInstrument(m)).toLowerCase().includes(q);
    });
  }, [members, activeTab, memberFind, hubShell]);

  const [coverageShown, setCoverageShown] = useState(false);
  const subs = useKeptPart();
  const showCoverage = beside && activeTab === 'deputies' && coverageShown;
  const asked = askedMember ? members.find((m) => m.user_id === askedMember && (activeTab !== 'admins' || m.role === 'admin')) : undefined;
  const restingId = useRestingId({
    on: beside && showMemberList,
    open: detailId,
    ids: members.map((m) => m.id),
    // "Sam joined": Sam's. Else their own page: what comes next for them, and their money.
    first: (asked ?? visibleMembers.find((m) => m.user_id === authUser?.id) ?? visibleMembers[0])?.id,
    scope: `${selectedBand?.id} ${activeTab} ${asked?.id ?? ''}`,
  });
  useRestingTouch(!!restingId, () => setDetailId(restingId));
  /** Whose page is on screen. */
  const shownId = showCoverage ? null : restingId ?? detailId;
  useEffect(() => {
    if (!askedMember || !beside) return;
    const itsPage = !!shownId && members.find((m) => m.id === shownId)?.user_id === askedMember;
    if (askedSeen.current === null) askedSeen.current = itsPage ? activeTab : null;
    // (Nobody beside, on the same tab: something else is in front, or the list is read again.)
    else if (askedSeen.current !== activeTab || (shownId && !itsPage)) setAskedMember(null);
  }, [askedMember, beside, shownId, activeTab, members]);

  const laptop = useLaptopPose();
  const statsRow = (
    <div className="flex gap-2">
      <StatCard label={t('Total')} value={stats.total} delay={0.05} />
      <StatCard label={t('Admins')} value={stats.admins} delay={0.1} />
      <StatCard label={t('Members')} value={stats.members} delay={0.15} />
    </div>
  );

  // Two lines: the first word, then the rest ("Band / members").
  const [titleFirst, ...titleRest] = t('Members').split(' ');
  const screenTitle = titleRest.length ? <>{titleFirst}<br />{titleRest.join(' ')}</> : titleFirst;

  if (!bandFeatures || bandsNotLoaded) {
    return (
      <BandRequiredScreen
        onBack={onClose}
        title={screenTitle}
        onCreateBand={onCreateBand}
        notLoaded={bandsNotLoaded}
        onRetry={() => void refreshBands?.()}
      />
    );
  }

  // Part U · U1.5: on a tablet the hub is the shell (rail or top tabs, list,
  // detail beside it or sliding over); phones and the Duo keep the page below.
  const memberContent = (
    <>
        {memberNotice && (
          <p role="alert" className="bw-body-sm text-destructive">{memberNotice}</p>
        )}
        {handedTo && (
          <div role="status" className="flex flex-col gap-3 p-4 rounded-[24px] bg-card text-card-foreground">
            <span className="flex items-center gap-3 bw-body-md">
              <Check className="w-[18px] h-[18px] shrink-0 text-success" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{t('{name} is now the admin.', { name: handedTo })}</span>
            </span>
            {myRow && (
              <PillButton variant="outline" icon={<LogOut className="w-4 h-4" />} onClick={handleLeave}>
                {t('Leave band')}
              </PillButton>
            )}
          </div>
        )}
        {/* 211: a failure on a member whose page isn't open stays here, with Try again. */}
        {memberAlert && memberAlert.memberId !== shownId && (
          <ActionError message={memberAlert.message} onRetry={memberAlert.retry} />
        )}
        {/* Who waits for an answer comes first: under a long list nobody saw them (349). */}
        {isAdmin && !loading && !unread && selectedBand?.id && authUser?.id && showInvites && (
          <JoinRequestsSection userId={authUser.id} bandId={selectedBand.id} onApproved={() => void fetchMembers(true)} />
        )}
        {loading ? (
          <SkeletonRows look="cards" lead="circle" />
        ) : loadFailed && members.length === 0 ? (
          <LoadFailed message={t('Couldn’t load your band')} onRetry={() => void fetchMembers()} />
        ) : members.length === 0 ? (
          <EmptyState title={t('No members yet')}>{t('Invite your bandmates to collaborate.')}</EmptyState>
        ) : (
          <>
            {/* Phone: the counts are the line under the title (U1.3). */}
            <SavedCopyLine savedAt={savedAt} />

            <NoMatch
              read
              when={showMemberList && visibleMembers.length === 0}
              query={hubShell ? memberFind : ''}
              onClear={() => setMemberFind('')}
              filter={activeTab === 'admins' ? { name: t('Admins'), onClear: () => setMemberTab('all') } : null}
            />
            {showMemberList && visibleMembers.length > 0 && (
            <ul className="flex flex-col gap-4" aria-label={t('All members')}>
              {visibleMembers.map((member, i) => {
                const name = member.stage_name || personName(member.profile, t('Unknown'));
                const roleLabel = member.role === 'admin' ? t('Admin') : member.role === 'member' ? t('Member') : member.role;
                const isMe = !!authUser?.id && member.user_id === authUser.id;
                return (
                  <motion.li
                    key={member.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.04, 0.3) }}
                    className="flex flex-col gap-4"
                  >
                    <div
                      // The whole row opens the person (their button stretches over it, the
                      // "…" menu sits above): owner, 11 Dec, a tap anywhere on a card.
                      data-testid="member-row"
                      {...spot('member', member.user_id)}
                      className={cn(
                        // Larger text: the menu and the arrow go under the name, which keeps its words whole.
                        'relative flex flex-wrap items-center justify-end gap-3 p-4 pr-3 rounded-[24px] border-[1.5px]',
                        // Tablet shell (a/20): the member open beside the list is the selected row (inverse + check).
                        hubShell && shownId === member.id
                          ? 'bw-row-open border-transparent'
                          : cn('bg-card text-card-foreground', shownId === member.id ? 'border-foreground' : 'border-transparent'),
                      )}
                    >
                      <button
                        type="button"
                        data-spot-focus
                        data-hub-row
                        aria-current={hubShell && shownId === member.id ? 'true' : undefined}
                        // Another member's row replaces the open page: a changed fee there asks first (213).
                        onClick={() =>
                          runGuarded(() => {
                            setDetailId(member.id);
                          })
                        }
                        aria-label={t('Open {name}', { name })}
                        className="flex-1 basis-40 min-w-0 flex items-center gap-3 text-left after:absolute after:inset-0 after:rounded-[24px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--ring)]"
                      >
                      <Avatar
                        src={member.profile?.avatar_url}
                        alt={personName(member.profile)}
                        initials={getInitials(member)}
                      />
                      <div className="flex-1 min-w-0 flex flex-col gap-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={cn(ROW_TITLE, 'min-w-0')}>{name}</span>
                        </div>
                        <span className={'flex items-start gap-1.5 min-w-0 bw-label-sm text-muted-foreground'}>
                          {memberInstrument(member) && (
                            <InstrumentIcon instrumentId={memberInstrument(member)} className="w-3.5 h-3.5 shrink-0 mt-[0.2em]" aria-hidden />
                          )}
                          {/* Wraps on narrow screens: "just joined" is never cut (Dec 20 feedback 214). */}
                          <span className="min-w-0 break-words">{[instrumentText(memberInstrument(member)), roleLabel, justJoined.has(member.user_id) ? t('just joined') : null].filter(Boolean).join('\u00a0· ')}</span>
                        </span>
                      </div>
                      </button>
                      {/* The row opens the person: the arrow says so. "…" is the admins' shortcut; a member's email and Leave band are on the page. */}
                      <div className="flex items-center shrink-0">
                      {isAdmin && <RowMenu
                        label={t('Actions for {name}', { name })}
                        name={name}
                        actions={[
                          ...(member.profile?.email ? [{ label: t('Email'), icon: <Mail />, run: () => handleEmailMember(member.profile!.email) }] : []),
                          ...(isMe ? [{ label: aloneInBand ? t('Delete band') : t('Leave band'), icon: aloneInBand ? <Trash2 /> : <LogOut />, danger: true, run: handleLeave }] : []),
                          ...(!isMe
                            ? [
                                member.role === 'admin'
                                  ? { label: t('Make member'), icon: <UserCog />, run: () => askToggleRole(member) }
                                  : canBeAdmin(member)
                                    ? { label: t('Make admin'), icon: <Crown />, run: () => askToggleRole(member) }
                                    : {
                                        label: t('Make admin'),
                                        icon: <Crown />,
                                        hint: (adminLimit ?? activeAdmins) === 1 ? t('Your band’s plan has room for one admin.') : t('Your band’s plan has room for {count} admins.', { count: adminLimit ?? activeAdmins }),
                                        // No dead end (owner 12-13): the plan sheet says why and the way to more admins.
                                        run: () => showPlanLimit({ key: 'admins', bandId: selectedBand?.id ? String(selectedBand.id) : null, used: activeAdmins, limit: adminLimit }),
                                      },
                                { label: t('Remove from band'), icon: <Trash2 />, danger: true, run: () => handleRemoveMember(member) },
                              ]
                            : []),
                        ]}
                      />}
                      {hubShell && shownId === member.id ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
            )}
          </>
        )}
        {isAdmin && !loading && !unread && selectedBand?.id && showInvites && (
          <PendingInvitesSection
            bandId={selectedBand.id}
            bandName={selectedBand.name}
            inviterName={currentProfile?.full_name ?? undefined}
            reloadKey={invitesReload}
          />
        )}
        {/* 349: somebody not an admin who wants to bring a person in. Nobody else invites, so it says who can. */}
        {!isAdmin && !loading && !loadFailed && firstAdmin && (
          <HubGroup title={t('Someone missing?')}>
            <HubRow
              icon={<UserPlus />}
              title={t('Ask {name} to invite them', { name: firstAdmin.stage_name || personFirstName(firstAdmin.profile, memberLabel(firstAdmin)) })}
              line={t('Only admins can invite')}
              onClick={() => setDetailId(firstAdmin.id)}
            />
          </HubGroup>
        )}
        <div ref={subs.slot} className="contents" />
    </>
  );
  const memberDetail = (
    <>
      {/* Member detail (Figma "Band / Member detail – stats"): trailing pane on the open Duo, detail column on a tablet. */}
      <AnimatePresence>
        {(() => {
          const m = shownId ? members.find((x) => x.id === shownId) : undefined;
          if (!m || !selectedBand?.id) return null;
          const self = !!authUser?.id && m.user_id === authUser.id;
          // createChat lets a member write only to admins.
          const blocked = blockedIds.has(m.user_id);
          const canMessage = !self && !blocked && (isAdmin || m.role === 'admin');
          const person = { id: m.user_id, name: m.stage_name || personName(m.profile, t('Member')) };
          const unblockThem = async () => {
            setMemberAlert(null);
            const problem = await unblock(person);
            if (problem) setMemberAlert({ memberId: m.id, message: problem, retry: () => void unblockThem() });
          };
          const message = async () => {
            setMemberAlert(null);
            const { data, error } = await createChat({ type: 'direct', participant_ids: [m.user_id] });
            if (error || !data) {
              // In her page, by the button, with Try again (211).
              setMemberAlert({ memberId: m.id, message: chatErrorMessage(error, t('Could not open the chat. Try again.')), retry: () => void message() });
              return;
            }
            // Review: an unsaved change on her page asks first. The chat opens in front: Back returns to her page.
            runGuarded(() => {
              window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'chat', chatId: data.id } }));
            });
          };
          return (
            <MemberDetail
              key={m.id}
              member={m}
              beside={beside}
              bandId={selectedBand.id}
              bandName={selectedBand.name}
              viewerId={authUser?.id}
              viewerIsAdmin={isAdmin}
              initials={getInitials(m)}
              canBeAdmin={canBeAdmin(m)}
              adminLimit={{
                line: (adminLimit ?? activeAdmins) === 1 ? t('Your band’s plan has room for one admin.') : t('Your band’s plan has room for {count} admins.', { count: adminLimit ?? activeAdmins }),
                onOpen: () => showPlanLimit({ key: 'admins', bandId: selectedBand?.id ? String(selectedBand.id) : null, used: activeAdmins, limit: adminLimit }),
              }}
              onClose={() => setDetailId(null)}
              actionError={memberAlert?.memberId === m.id ? { message: memberAlert.message, onRetry: memberAlert.retry } : null}
              onMessage={canMessage ? () => void message() : undefined}
              onReport={self ? undefined : () => openReport({ kind: 'person', id: m.user_id, person })}
              onBlock={self || blocked ? undefined : () => openBlock(person, { from: 'card', bandId: selectedBand.id })}
              onUnblock={!self && blocked ? () => void unblockThem() : undefined}
              onToggleRole={isAdmin && !self ? () => askToggleRole(m) : undefined}
              // The confirm opens over her page; a failure stays in the confirm (211).
              onRemove={isAdmin && !self ? () => handleRemoveMember(m) : undefined}
              onLeave={self ? handleLeave : undefined}
              leaveDeletesBand={self && aloneInBand}
              onHandOver={
                isAdmin && !self && m.role !== 'admin' && m.is_active !== false
                  ? () => setHandOver({ candidates: [{ userId: m.user_id, name: memberLabel(m) }] })
                  : undefined
              }
              onSaveBandDetails={isAdmin ? (details) => handleSaveBandDetails(m, details) : undefined}
            />
          );
        })()}
      </AnimatePresence>

    </>
  );
  const memberOverlays = (
    <>
      {selectedBand && (
        <HandOverSheet
          open={!!handOver}
          bandId={selectedBand.id}
          bandName={selectedBand.name}
          candidates={handOver?.candidates ?? []}
          lead={handOver?.lead}
          zIndex={OVER_MEMBER}
          onClose={() => setHandOver(null)}
          onDone={handOverDone}
        />
      )}

      <BwSheet
        tone="light"
        open={leaveOpen}
        onClose={() => !leaving && setLeaveOpen(false)}
        overline={selectedBand?.name}
        title={t('Leave {band}?', { band: selectedBand?.name || t('the band') })}
        zIndex={OVER_MEMBER}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <PillButton variant="outline" onClick={() => setLeaveOpen(false)} disabled={leaving}>
              {t('Cancel')}
            </PillButton>
            <PillButton variant="danger" loading={leaving} disabled={leavingLoad.status === 'loading'} icon={<LogOut className="w-4 h-4" />} onClick={confirmLeave}>
              {t('Leave band')}
            </PillButton>
          </div>
        }
      >
        <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
          <p>{t("You lose access to the band's events, chats and repertoire. An admin can invite you again later.")}</p>
          <LeavingFacts load={leavingLoad} bandName={selectedBand?.name || t('the band')} />
        </div>
      </BwSheet>

      {/* H8: making or unmaking an admin asks once. */}
      <BwSheet
        tone="light"
        open={!!pendingRole}
        onClose={() => setPendingRole(null)}
        overline={selectedBand?.name}
        title={pendingRole?.role === 'admin'
          ? t('Make {name} a member?', { name: pendingRole ? memberLabel(pendingRole) : '' })
          : t('Make {name} an admin?', { name: pendingRole ? memberLabel(pendingRole) : '' })}
        zIndex={OVER_MEMBER}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <PillButton variant="outline" onClick={() => setPendingRole(null)}>
              {t('Cancel')}
            </PillButton>
            <PillButton onClick={() => pendingRole && void handleToggleRole(pendingRole)}>
              {pendingRole?.role === 'admin' ? t('Make member') : t('Make admin')}
            </PillButton>
          </div>
        }
      >
        <p className="bw-body-md text-muted-foreground">
          {pendingRole?.role === 'admin'
            ? t('A member sees gigs, rehearsals and songs, and only their own fee. Admin access to clients, money and editing ends.')
            : t('An admin edits everything in the band and sees clients and money.')}
        </p>
      </BwSheet>

      {/* Dec 20 feedback 216: alone in the band, leaving is deleting it (typed name to confirm). */}
      <BwSheet
        tone="light"
        open={deleteOpen}
        onClose={closeDelete}
        overline={selectedBand?.name}
        title={t('Delete {band}?', { band: selectedBand?.name || t('the band') })}
        zIndex={OVER_MEMBER}
        footer={
          paidPlan ? (
            <PillButton variant="outline" onClick={closeDelete}>{t('Close')}</PillButton>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <PillButton variant="outline" onClick={closeDelete} disabled={deleting}>
                {t('Cancel')}
              </PillButton>
              <PillButton loading={deleting} disabled={!bandNameTyped} className="bg-destructive-solid text-white" icon={<Trash2 className="w-4 h-4" />} onClick={() => void confirmDelete()}>
                {t('Delete band')}
              </PillButton>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-4">
          {paidPlan ? (
            <p className="bw-body-md text-muted-foreground">
              {t('{band} has a paid plan. End the plan in {place} first, then you can delete the band.', { place: placeOf('plan', t), band: selectedBand?.name || t('the band') })}
            </p>
          ) : (
            <>
              <p className="bw-body-md text-muted-foreground">
                {t('You’re the only one in {band}, so leaving deletes it. Gigs, songs and quotes go too.', { band: selectedBand?.name || t('the band') })}
              </p>
              {deleteOpen && selectedBand?.id && authUser?.id && (
                <BandOpenLines bandId={selectedBand.id} userId={authUser.id} bandName={selectedBand.name} />
              )}
              <PillField
                label={t('Type the band’s name')}
                value={deleteName}
                onChange={(e) => setDeleteName(e.target.value)}
                placeholder={selectedBand?.name}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
              />
              {deleteError && <p role="alert" className="bw-body-sm text-destructive">{deleteError}</p>}
            </>
          )}
        </div>
      </BwSheet>

      {/* Invite member */}
      <BwSheet
        tone="light"
        open={!!pendingRemoval || (!!removed && !covered)}
        onClose={closeRemoval}
        overline={selectedBand?.name}
        title={removed ? t('{name} removed', { name: removed.name, context: 'member' }) : t('Remove from band?')}
        zIndex={OVER_MEMBER}
        footer={
          removed ? (
            <PillButton variant="outline" onClick={closeRemoval}>
              {t('Done')}
            </PillButton>
          ) : removalGigs.state !== 'ok' ? (
            <PillButton variant="outline" onClick={closeRemoval} disabled={removing}>
              {t('Cancel')}
            </PillButton>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <PillButton variant="outline" onClick={closeRemoval} disabled={removing}>
                {t('Cancel')}
              </PillButton>
              <PillButton variant="danger" loading={removing} icon={<Trash2 className="w-4 h-4" />} onClick={confirmRemoveMember}>
                {t('Remove')}
              </PillButton>
            </div>
          )
        }
      >
        {removed ? (
          <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
            <p>{t('Their spot is open on these gigs. Find a sub on each:')}</p>
            <ul className="flex flex-col gap-2" aria-label={t('Gigs that need a sub')}>
              {removed.gigs.map((g) => (
                <li key={g.eventId} className="flex items-center gap-3 rounded-[16px] bg-card px-3 py-2.5">
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className={cn(LIST_TITLE, 'text-foreground')}>{g.title}</span>
                    <span className="bw-body-sm text-muted-foreground">{gigLine(g)}</span>
                  </span>
                  {onOpenEvent && (
                    <PillButton
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      className="shrink-0"
                      onClick={() => {
                        // The gig opens over Band members on its subs, as from Home; closing it comes back to this list.
                        onOpenEvent(g.eventId);
                        askSpot({ kind: 'lineup', id: removed.userId, parts: [FIND_SUB] }, { scope: g.eventId });
                      }}
                    >
                      {t('Find a sub', { context: 'button' })}
                    </PillButton>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
            <p>
              {t("{name} loses access to the band's events, chats and repertoire. You can invite them again later.", { name: removalName })}
            </p>
            {pendingRemoval?.user_id && selectedBand?.id && (
              <OwedToThemLine bandId={selectedBand.id} userId={pendingRemoval.user_id} name={removalName} />
            )}
            {removalGigs.state === 'loading' ? (
              <p role="status" className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                {t('Checking {name}’s gigs…', { name: removalName })}
              </p>
            ) : removalGigs.state === 'failed' ? (
              <LoadFailed compact message={t('Couldn’t check {name}’s gigs.', { name: removalName })} onRetry={removalLoad.retry} />
            ) : removalGigs.gigs.length > 0 ? (
              <>
                <ul className="flex flex-col gap-2" aria-label={t('Gigs that lose {name}', { name: removalName })}>
                  {removalGigs.gigs.map((g) => (
                    <li key={g.eventId} className="flex flex-col rounded-[16px] bg-card px-3 py-2.5">
                      <span className={cn(LIST_TITLE, 'text-foreground')}>{g.title}</span>
                      <span className="bw-body-sm text-muted-foreground truncate">{gigLine(g)}</span>
                    </li>
                  ))}
                </ul>
                <p>
                  {othersTold
                    ? removalGigs.gigs.length === 1
                      ? t('Their spot opens on 1 gig: you find a sub there, and the other admins are told.')
                      : t('Their spot opens on {count} gigs: you find a sub on each, and the other admins are told.', { count: removalGigs.gigs.length })
                    : removalGigs.gigs.length === 1
                      ? t('Their spot opens on 1 gig: you find a sub there.')
                      : t('Their spot opens on {count} gigs: you find a sub on each.', { count: removalGigs.gigs.length })}
                </p>
              </>
            ) : null}
            {removeError && <ActionError message={removeError} onRetry={() => void confirmRemoveMember()} retrying={removing} />}
          </div>
        )}
      </BwSheet>

      {selectedBand?.id && (
        <InviteBandSheet
          open={showInvite && !byMail && bandLink !== null}
          onClose={cancelInvite}
          bandId={selectedBand.id}
          bandName={selectedBand.name}
          adminName={personFirstName(currentProfile, '') || null}
          link={bandLink}
          onLink={setBandLink}
          reload={reloadBandLink}
          onByEmail={() => setByMail(true)}
        />
      )}
      <BwSheet tone="light" open={showInvite && (byMail || bandLink === null)} onClose={cancelInvite} overline={selectedBand?.name} title={t('One person by email')} zIndex={102}
        footer={
          // Always there: pale until it knows who, and saying what is missing. One lime, however many people the search finds.
          <div data-keep-keyboard="" className="flex flex-col gap-2">
            {inviteShare && !searchQuery ? (
              // Sent: sharing it is what comes next, in sight on every screen; typing brings Invite back for the next person.
              <BottomAction tells words={canShareText() ? t('Share invite') : t('Copy invite')} about={inviteShare.name}
                icon={canShareText() ? <Send className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                onClick={() => void shareInvite()}
              />
            ) : (
              <>
                {inviteMissing && <p className="bw-body-sm text-muted-foreground text-center">{inviteMissing}</p>}
                <BottomAction tells words={t('Invite', { context: 'verb' })} about={inviteName || null} spoken={inviteName ? t('Invite {name}', { name: inviteName }) : undefined}
                className={PILL_WRAPS}
                icon={<Send className="w-4 h-4 shrink-0" />}
                loading={inviting}
                disabled={!inviteName}
                {...keyboardSafeTap(() => {
                  if (inviting || !inviteName) return;
                  if (invitee) void handleAddUser(invitee);
                  else void handleInviteByEmail();
                })}
               />
              </>
            )}
          </div>
        }
      >
        {/* data-keep-keyboard: a tap on a result, a role or Invite works on the
            first touch, while typing (closing the keyboard first would drop the
            bottom sheet under the finger and the tap would miss). */}
        <div data-keep-keyboard="" className="flex flex-col gap-3">
          {/* What happened to the last one, first: it is what the person looks for after Invite (A10). */}
          {inviteSuccess && (
            <div ref={inviteResult} role={inviteWarn ? 'alert' : 'status'} className="flex items-center gap-3 p-4 rounded-[16px] bg-card">
              {inviteWarn
                ? <AlertTriangle className="w-[18px] h-[18px] shrink-0" aria-hidden />
                : <Check className="w-[18px] h-[18px] shrink-0 text-success" />}
              <span className="bw-body-sm [overflow-wrap:anywhere]">{inviteSuccess}</span>
            </div>
          )}
          {inviteShare && (
            <div className="flex flex-col gap-2 p-4 rounded-[16px] bg-card">
              {/* 210: whose code this is. */}
              <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{t('Invite code · {name}', { name: inviteShare.name })}</span>
              <span className="bw-body-sm font-mono select-all [overflow-wrap:anywhere]">{inviteShare.code}</span>
              <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                {inviteShare.email
                  ? t('They open the link and sign up with {email}.', { email: inviteShare.email })
                  : t('They open the link and sign in with the email they use on BandWith.')}
              </span>
              <PillButton
                variant="outline"
                size="sm"
                fullWidth={false}
                className="self-start"
                icon={codeCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                onClick={() => {
                  void copyText(inviteShare.code).then((done) => {
                    if (done === 'failed') return setError(t('Could not copy. Use Share instead.'));
                    setCodeCopied(true);
                    setTimeout(() => setCodeCopied(false), 2000);
                  });
                }}
              >
                {codeCopied ? t('Copied') : t('Copy code')}
              </PillButton>
            </div>
          )}

          {/* The same field as every other search in a sheet. */}
          <PillField
            hideLabel
            label={t('Search BandWith users')}
            icon={<Search className="w-5 h-5" />}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              // "Marta is already in this band" was about the text before (207).
              setError(null);
              setErrorAction(null);
            }}
            placeholder={t('Name or email address…')}
            autoComplete="off"
            trailing={
              isSearching ? (
                <Loader2 className="w-[18px] h-[18px] shrink-0 animate-spin text-muted-foreground" />
              ) : searchQuery ? (
                <button type="button" {...keyboardSafeTap(() => setSearchQuery(''))} aria-label={t('Clear search')} className="relative -m-2 p-2 shrink-0 text-muted-foreground after:absolute after:-inset-1.5">
                  <X className="w-4 h-4" />
                </button>
              ) : undefined
            }
          />

          {canPickContact() && (
            <PillButton
              variant="outline"
              size="sm"
              icon={<Users className="w-[18px] h-[18px]" />}
              onClick={async () => {
                const email = await pickContactEmail();
                if (email === null) return;
                setErrorAction(null);
                setError(email ? null : t('That contact has no email address.'));
                if (email) setSearchQuery(email);
              }}
            >
              {t('Import from contacts')}
            </PillButton>
          )}

          {/* Access first: chosen before the Invite button below (UX review 12-15). */}
          <section className="flex flex-col gap-3">
            <h3 className="bw-label-sm text-muted-foreground">{t('Access')}</h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'member', label: t('Member'), desc: t('Sees gigs, rehearsals and songs, and only their own fee') },
                  { value: 'admin', label: t('Admin'), desc: t('Edits everything, sees clients and money') },
                ] as const
              ).map((role) => {
                const selected = inviteRole === role.value;
                return (
                  <button
                    key={role.value}
                    type="button"
                    aria-pressed={selected}
                    {...keyboardSafeTap(() => setInviteRole(role.value))}
                    className={cn(
                      'flex flex-col gap-1 p-4 rounded-[24px] text-left active:scale-[0.98] transition-[transform,background-color]',
                      selected ? 'bg-foreground text-background' : 'bg-card text-foreground',
                    )}
                  >
                    <span className="bw-label-md flex items-center gap-1.5">
                      {selected && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                      {role.label}
                    </span>
                    <span className={cn('bw-body-sm', !selected && 'text-muted-foreground')}>{role.desc}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {error && <ActionError message={error} action={errorAction ?? undefined} />}

          {/* Results */}
          {searchResults.length > 0 && (
            <section className="flex flex-col gap-3">
              <h3 className="bw-label-sm text-muted-foreground">{t('Found in BandWith')}</h3>
              <div role="radiogroup" aria-label={t('Found in BandWith')} className="flex flex-col gap-2">
                {searchResults.map((user) => {
                  const picked = invitee?.id === user.id;
                  return (
                    <button
                      key={user.id}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      {...keyboardSafeTap(() => setInviteeId(user.id))}
                      className={cn(
                        'flex items-center gap-3 p-3 rounded-[24px] text-left active:scale-[0.98] transition-[transform,background-color]',
                        picked ? 'bg-foreground text-background' : 'bg-card text-foreground',
                      )}
                    >
                      <Avatar src={user.avatar_url} alt={user.full_name || user.email} initials={userInitials(user)} />
                      <span className="flex-1 min-w-0 flex flex-col gap-1">
                        <span className="bw-label-md [overflow-wrap:anywhere]">{user.full_name || t('No name')}</span>
                        <span className={cn('bw-body-sm [overflow-wrap:anywhere]', !picked && 'text-muted-foreground')}>{user.email}</span>
                      </span>
                      {picked && <Check className="w-5 h-5 shrink-0" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* No results: invite by email */}
          {/* Not under "… is already in this band" (207), which said the opposite. */}
          {searchQuery.trim().length >= 3 && searchResults.length === 0 && !isSearching && !errorAction && (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <UserPlus className="w-8 h-8 text-muted-foreground" />
              <p className="bw-body-sm text-muted-foreground">
                {/* "mar@" is not an address yet: no invite until it is a whole one. */}
                {!searchQuery.includes('@')
                  ? t('Nobody on BandWith by that name. Type their email to invite them.')
                  : isValidEmail(searchQuery)
                    ? t('Not on BandWith yet. We’ll email them a link to join {band}.', { band: selectedBand?.name || t('the band') })
                    : t('Enter a valid email address.')}
              </p>
            </div>
          )}
        </div>
      </BwSheet>
    </>
  );

  // The same place in both layouts: a tablet turned or a foldable closed keeps what is being typed (a member's
  // instrument and fee, a sub).
  const over = (
    <React.Fragment key="over">
      {memberDetail}
      {memberOverlays}
      {isAdmin && !loading && selectedBand?.id && showDeputies && subs.keep(
        <DeputiesSection
          bandId={selectedBand.id}
          bandName={selectedBand.name}
          members={members.map((m) => ({ name: m.stage_name || personName(m.profile, t('Unknown')), instrument: memberInstrument(m) }))}
          onCount={countDeputies}
          coverageBeside={beside && activeTab === 'deputies'}
          onCoverage={setCoverageShown}
        />,
      )}
    </React.Fragment>
  );

  if (hubShell) {
    return (
      <AskAdminHere.Provider value={askAdminHere}>
        <HubLayout
          data-testid="members-hub"
          hub="members"
          title={t('Members')}
          overline={selectedBand?.name}
          context={memberContext}
          onBack={onClose}
          actions={<AcademyHelpButton article="band-members" />}
          search={members.length > 0 ? { value: memberFind, onChange: setMemberFind, placeholder: t('Name, instrument…') } : undefined}
          tabs={memberTabs}
          // Not `memberTab`: a member has no Everyone, and no tab was marked (the band's is what is listed).
          tab={activeTab}
          closeDetailOnTab={false}
          onTab={(k) =>
            runGuarded(() => {
              setDetailId(null);
              setMemberTab(k as MemberTab);
            })
          }
          primary={isAdmin && !loading && !(loadFailed && members.length === 0) ? (variant) => (
        <PillButton size="main" variant={variant} icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => setShowInvite(true)}>
          {t('Invite the band')}
        </PillButton>
          ) : undefined}
          detailOpen={showCoverage || !!shownId}
          waiting={loading || (activeTab === 'deputies' && deputyCount === undefined)}
          onCloseDetail={() => runGuarded(() => setDetailId(null))}
          // Said only with somebody in the list to pick (a sub's row has no page of gigs and pay).
          start={
            loading
              ? undefined
              : loadFailed && members.length === 0
                ? { failed: { message: t('Couldn’t load your band'), onRetry: () => void fetchMembers() } }
                : members.length === 0
                  ? { empty: true, title: t('No members yet'), line: t('Invite your bandmates to collaborate.') }
                  : undefined
          }
          emptyDetail={showMemberList && visibleMembers.length > 0 ? t('Pick someone to see their gigs and pay.') : undefined}
        >
          {memberContent}
        </HubLayout>
        {over}
      </AskAdminHere.Provider>
    );
  }

  return (
    <AskAdminHere.Provider value={askAdminHere}>
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      {...leftScroll('members', `list ${activeTab}`)}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      <ScreenHeader
        onBack={onClose}
        overline={selectedBand?.name}
        title={screenTitle}
        collapseTitle={t('Members')}
        // Part U · U1.3: the counts are one line, the people come first.
        context={memberContext}
        actions={
          <>
            <AcademyHelpButton article="band-members" />
            {/* Part U · U1.1: no "+" here; "Invite the band" at the bottom is the one primary. */}
          </>
        }
      >
        {/* Duo Laptop: the band's numbers sit on the Display, the people on the Deck. */}
        {laptop && !loading && members.length > 0 && <div className="bw-hub-fold">{statsRow}</div>}
      </ScreenHeader>

      <div className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: isAdmin ? 24 : 'calc(var(--safe-bottom) + 40px)' }}>
        {memberContent}
      </div>

      {/* Primary CTA (Figma Button, lime) */}
      {isAdmin && !loading && !(loadFailed && members.length === 0) && (
        // z-20: above the rows' "…" buttons (z-10), which showed through on Duo closed.
        <div className="bw-sticky-cta sticky bottom-0 z-20 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="max-w-2xl mx-auto w-full">
            <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => setShowInvite(true)}>
              {t('Invite the band')}
            </PillButton>
          </div>
        </div>
      )}
    </motion.div>
    {over}
    </AskAdminHere.Provider>
  );
};
