import type { SongChart } from '@/lib/ireal';
import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { isDeviceAccount } from './deviceAccount';
import { offeredSiteSetlist, putOffSiteSetlist, siteTitleKey, siteTitles, type SiteList, type SiteSongDetails } from './siteSetlist';
import { applySiteSetlist, keepSiteChoices } from './services/siteSetlistApply';
import { listIdentity } from './songListImport';
import { t } from './i18n';
import {
  supabase,
  getOnboardingProgress,
  updateOnboardingProgress,
  createOnboardingProgress,
} from './supabase';
import {
  acceptInvitation,
  invitationState,
  InviteError,
  inviteErrorMessage,
  inviteToBand,
  parseInviteCode,
  previewInvitation,
} from './services/invitations';
import { lookBandLink, type BandLinkLook } from './services/bandLink';
import { createBand, deleteBand, updateBand } from './services/bands';
import { saveBandCurrency } from './services/pricing';
import type { CurrencyCode } from './currency';
import { insertSongRows, type SongSource } from './services/songs';
import { storeOnboardingBandLogo } from './onboardingBandLogo';
import {
  clearOnboardingResume,
  loadOnboardingResume,
  saveOnboardingResume,
  type SavedOnboarding,
  type SentInvite,
} from './onboardingResume';
import type { InviteData } from '@/app/components/onboarding/JoinerInviteLanding';
import { forgetInvite } from './pendingInvite';

// Onboarding step definitions
export type OnboardingPath = 'solo' | 'creator' | 'joiner';

export const CREATOR_STEPS = [
  'welcome',
  'account',
  'intent',
  'band',
  'profile',
  'invite',
  'songs',
  'complete',
] as const;

export const SOLO_STEPS = ['account', 'profile', 'complete'] as const;

export const JOINER_STEPS = [
  'invite-landing',
  'account',
  'profile',
  'welcome-band',
] as const;

/**
 * Joiner: the moment to accept the invite = the account exists (signed in,
 * past the invite screen) and there is an invite to accept (OnboardingFlow).
 */
/** What opening an invite link found (Dec 20 feedback 204). */
export type InviteLoadResult = 'ok' | 'link' | 'invalid' | 'network' | 'server';

export function shouldJoinEarly(s: {
  path: OnboardingPath | null;
  isAuthenticated: boolean;
  currentStep: number;
  inviteToken: string | null;
  pendingInvitationId: string | null;
}): boolean {
  return s.path === 'joiner' && s.isAuthenticated && s.currentStep >= 1 && !!(s.inviteToken || s.pendingInvitationId);
}

export type CreatorStep = (typeof CREATOR_STEPS)[number];
export type JoinerStep = (typeof JOINER_STEPS)[number];
export type OnboardingStep = CreatorStep | JoinerStep;

// Instrument options (rendered with <InstrumentIcon instrumentId={id} />)
export { INSTRUMENTS } from './instrumentChoices';

// Member invite
export interface MemberInvite {
  email: string;
  name?: string;
  role?: string;
  instruments?: string[];
  permission?: 'admin' | 'member';
}

// Song
export interface OnboardingSong {
  id: string;
  title: string;
  artist?: string;
  duration?: number; // seconds
  bpm?: number;
  key?: string;
  genre?: string;
  /** 'catalog': picked from the built-in list (P5). */
  source?: 'manual' | 'spotify' | 'apple' | 'import' | 'catalog';
  /** Imported from iReal Pro (song editor redesign, 12-15): kept on the song. */
  chordChart?: SongChart;
  lyrics?: string;
  /** From the setlist made on the website (siteSetlist.ts). */
  siteKey?: string;
}

/** songs.source (199) for a song added during onboarding. */
/**
 * The name as the profile saves it. None given (Sign in with Apple without a
 * name): the column is left as it is, never overwritten with an empty name.
 */
const nameToSave = (name: string | null | undefined): { full_name?: string } => (name?.trim() ? { full_name: name.trim() } : {});

export const onboardingSongSource = (s: OnboardingSong['source']): SongSource =>
  s === 'catalog' ? 'catalog' : s === 'import' || s === 'spotify' || s === 'apple' ? 'import' : 'manual';

// Context state
interface OnboardingState {
  // Flow control
  path: OnboardingPath | null;
  currentStep: number;
  isComplete: boolean;
  startedAt: Date | null;

  // Invite token / code logic
  /** Token from an invite link / pasted code (preferred way to accept). */
  inviteToken: string | null;
  /** The band's one link (349) instead of an invitation: BandLinkFlow has its own way in. */
  bandLink: BandLinkLook | null;
  /** Band preview shown on the invite landing screen. */
  inviteData: InviteData | null;
  /** Invitation picked from the email lookup (accepted by id + email match). */
  pendingInvitationId: string | null;
  /** The invite was accepted right after the account was made (joinEarly). */
  joinedEarly: boolean;
  /** Its band. */
  joinedBandId: string | null;
  /** That answer is on its way: nobody else asks about the same invite. */
  joiningEarly: boolean;

  // Collected data
  // (Never the password: signing up or verifying the code returns the session.)
  accountData: {
    email: string;
    authMethod?: 'email' | 'google' | 'apple';
  } | null;

  bandData: {
    name: string;
    avatarUrl?: string;
    /** What its fees and quotes are in, as picked on "Name your band". */
    currency?: CurrencyCode;
  } | null;

  profileData: {
    fullName: string;
    instruments: string[];
    customInstrument?: string;
    phone?: string;
  } | null;

  invites: MemberInvite[];
  songs: OnboardingSong[];

  /**
   * The band made on "Name your band" (UX review 12-13, #1): from then on
   * every step saves into a band that exists, so closing the app halfway
   * no longer loses it. Null before that step, on the solo path, and when
   * the account's plan defers the band to after payment.
   */
  bandId: string | null;
  /** Invites already sent from the onboarding, by email (never sent twice). */
  sentInvites: Record<string, SentInvite>;
  /** Onboarding songs already in the band's repertoire, by onboarding id. */
  savedSongIds: string[];
  /**
   * Dec 20 feedback 222: songs whose save failed (onboarding ids), and 200:
   * invites that could not be sent (emails). The last screen says so, with
   * Try again. Not kept on the device: the next try finds them again.
   */
  failedSongIds: string[];
  failedInvites: string[];
  /** The setlist from the website whose songs the songs step was given (its entry's id). */
  siteListId: string | null;
  /** Its setlist, once made in the band; or that it could not be saved yet. */
  siteSetlistName: string | null;
  siteSetlistFailed: boolean;
  /** The list those songs came from expired, or a newer one took its place. */
  siteListNotice: 'gone' | 'replaced' | null;

  // Checklist
  checklistDismissed: boolean;
}

interface OnboardingContextType extends OnboardingState {
  // Navigation
  startOnboarding: (path: OnboardingPath) => void;
  nextStep: () => void;
  prevStep: () => void;
  skipStep: () => void;
  goToStep: (step: number) => void;
  resetOnboarding: () => void;
  completeOnboarding: () => Promise<void>;
  /**
   * UX audit E-14: an admin approved this account's join request (256), so
   * the membership already exists: save the profile and finish, no accept.
   */
  finishApprovedJoin: () => Promise<void>;
  /** Approved, and they still have to say their name and what they play: the band is there, the steps go on. */
  joinApproved: () => void;
  /**
   * Joiner: accepts the invite as soon as the account exists, so closing the
   * app before the last screen doesn't leave the person outside the band.
   * Never throws; false when it didn't work (the last screen tries again and
   * says why).
   */
  joinEarly: () => Promise<boolean>;

  /**
   * "Name your band" → Continue: creates the band (or renames the one made
   * already, after Back). Never throws; `ok: false` with a message to show.
   */
  saveBand: (data: { name: string; avatarUrl?: string; currency?: CurrencyCode }) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** "Just my own gigs" chosen after the band was made: the empty band goes. */
  /** False when the server kept the band (nothing changed here then). */
  discardOnboardingBand: () => Promise<boolean>;
  /** "Ready to rock": invites one more bandmate now (the band exists). Throws on failure. */
  inviteNow: (invite: MemberInvite) => Promise<SentInvite>;
  /** The last screen's Try again: the songs and invites that did not go (222, 200). */
  retryUnsaved: () => Promise<void>;
  /** Picks up a saved onboarding (onboardingResume) after a reload or an app kill. */
  resumeOnboarding: (saved: SavedOnboarding) => void;

  // Data setters
  setAccountData: (data: OnboardingState['accountData']) => void;
  setBandData: (data: OnboardingState['bandData']) => void;
  setProfileData: (data: OnboardingState['profileData']) => void;
  setPendingInvitationId: (id: string | null) => void;
  /** Validates a pasted invite code or link and loads its band preview. */
  acceptInviteCode: (code: string) => Promise<{ ok: true; link?: true } | { ok: false; error: string }>;
  addInvite: (invite: MemberInvite) => void;
  removeInvite: (email: string) => void;
  addSong: (song: OnboardingSong) => void;
  removeSong: (id: string) => void;
  addSongs: (songs: OnboardingSong[]) => void;
  /** Puts the waiting website setlist's songs in the songs step, once. */
  seedSiteSetlist: () => void;

  // Invite flow
  setInviteToken: (token: string) => void;
  setBandLink: (link: BandLinkLook) => void;
  /** The invite behind a link: 'ok', 'invalid' (gone or expired), or 'network' / 'server' (it may still be good, 204). */
  loadInviteData: (token: string) => Promise<InviteLoadResult>;

  // Checklist
  dismissChecklist: () => void;

  // Helpers
  getSteps: () => readonly string[];
  getCurrentStepName: () => string;
  getProgress: () => number;

  // Persistence
  saveToServer: () => Promise<void>;
  loadFromServer: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextType | undefined>(
  undefined
);

export const useOnboarding = () => {
  const context = useContext(OnboardingContext);
  if (context === undefined) {
    throw new Error('useOnboarding must be used within an OnboardingProvider');
  }
  return context;
};

interface OnboardingProviderProps {
  children: ReactNode;
}

const initialState: OnboardingState = {
  path: null,
  currentStep: 0,
  isComplete: false,
  startedAt: null,
  inviteToken: null,
  bandLink: null,
  inviteData: null,
  pendingInvitationId: null,
  joinedEarly: false,
  joinedBandId: null,
  joiningEarly: false,
  accountData: null,
  bandData: null,
  profileData: null,
  invites: [],
  songs: [],
  bandId: null,
  sentInvites: {},
  savedSongIds: [],
  failedSongIds: [],
  failedInvites: [],
  siteListId: null,
  siteSetlistName: null,
  siteSetlistFailed: false,
  siteListNotice: null,
  checklistDismissed: false,
};

/** Is this token the band's link? Only "no connection" is an answer of its own; anything else goes on as an invitation. */
const bandLinkOf = (token: string): Promise<BandLinkLook | null> =>
  lookBandLink(token).catch((e) => {
    if (e instanceof InviteError && e.code === 'network') throw e;
    return null;
  });

/** The same link again (the app drew the page again after the sign-up): the step stays. */
const withBandLink = (prev: OnboardingState, link: BandLinkLook): OnboardingState => ({
  ...prev,
  bandLink: link,
  inviteToken: null,
  inviteData: null,
  pendingInvitationId: null,
  path: 'joiner',
  currentStep: prev.path === 'joiner' && (!prev.bandLink || prev.bandLink.token === link.token) ? prev.currentStep : 0,
});

/** Profile tiers that may create a band (the P0001 guard on bands). */
const BAND_TIERS = ['single_band', 'multi_band', 'unlimited'];

/**
 * The step's songs that are songs of the website's list: what the list's save
 * keeps of it, with what was typed. The same title by another artist is not
 * one of them (it is saved as its own song).
 */
function siteChoices(list: SiteList, songs: OnboardingSong[]) {
  const include = new Set<string>();
  const own = new Map<string, SiteSongDetails>();
  const ids = new Set<string>();
  for (const { key } of siteTitles(list)) {
    // The list's own row first: what was typed wins over it.
    const same = songs.filter((x) => siteTitleKey(x.title) === key).sort((a, b) => Number(!a.siteKey) - Number(!b.siteKey));
    if (!same.length) continue;
    const artist = same.find((x) => x.artist?.trim())?.artist;
    const details: SiteSongDetails = {};
    for (const x of same) {
      if (x.artist?.trim() && listIdentity('', x.artist) !== listIdentity('', artist)) continue;
      ids.add(x.id);
      for (const f of ['artist', 'key', 'bpm', 'duration', 'genre', 'lyrics', 'chordChart'] as const) {
        if (x[f]) Object.assign(details, { [f]: x[f] });
      }
    }
    include.add(key);
    own.set(key, details);
  }
  return { include, own, ids };
}

export const OnboardingProvider: React.FC<OnboardingProviderProps> = ({
  children,
}) => {
  const { user, refreshProfile } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<OnboardingState>(initialState);
  // The steps belong to the account that is on them. Somebody else signed in with no sign-out
  // in between: they start from nothing, before any effect below can save A's steps as theirs.
  // (No account yet, then one: that is the sign-up itself, and what was typed stays.)
  const [owner, setOwner] = useState(userId);
  if (owner !== userId) {
    setOwner(userId);
    if (owner && userId) setState(initialState);
  }
  // An answer to something this account asked for, come after it left the device, changes nothing.
  // (A setter of its own: the step actions below keep the same identity through a sign-up.)
  const setMine = useCallback<typeof setState>(
    (next) => {
      if (!userId || isDeviceAccount(userId)) setState(next);
    },
    [userId],
  );
  // The latest state for the async savers (a step's effect runs after its
  // commit, so this is never behind what the screen shows).
  const stateRef = useRef(state);
  stateRef.current = state;

  // Get steps based on path
  const getSteps = useCallback(() => {
    if (state.path === 'creator') return CREATOR_STEPS;
    if (state.path === 'solo') return SOLO_STEPS;
    return JOINER_STEPS;
  }, [state.path]);

  // Get current step name
  const getCurrentStepName = useCallback(() => {
    const steps = getSteps();
    return steps[state.currentStep] || steps[0];
  }, [state.currentStep, getSteps]);

  // Get progress percentage
  const getProgress = useCallback(() => {
    const steps = getSteps();
    return Math.round((state.currentStep / (steps.length - 1)) * 100);
  }, [state.currentStep, getSteps]);

  // Start onboarding
  const startOnboarding = useCallback((path: OnboardingPath) => {
    setState((prev) => ({
      ...prev,
      path,
      currentStep: 0,
      startedAt: new Date(),
      isComplete: false,
    }));
  }, []);

  // Navigation
  const nextStep = useCallback(() => {
    setState((prev) => {
      const steps =
        prev.path === 'creator'
          ? CREATOR_STEPS
          : prev.path === 'solo'
          ? SOLO_STEPS
          : JOINER_STEPS;
      const newStep = Math.min(prev.currentStep + 1, steps.length - 1);
      return { ...prev, currentStep: newStep };
    });
  }, []);

  const prevStep = useCallback(() => {
    setState((prev) => ({
      ...prev,
      currentStep: Math.max(prev.currentStep - 1, 0),
    }));
  }, []);

  const skipStep = useCallback(() => {
    nextStep();
  }, [nextStep]);

  const goToStep = useCallback((step: number) => {
    setState((prev) => ({
      ...prev,
      currentStep: step,
    }));
  }, []);

  // Reset to initial state (go back to welcome)
  const resetOnboarding = useCallback(() => {
    clearOnboardingResume();
    setState(initialState);
  }, []);

  // Joiner: accept as soon as the account exists (see the type). Accepting
  // twice is harmless on the server, so completeOnboarding still calls it.
  const joiningRef = React.useRef<Promise<boolean> | null>(null);
  const joinEarly = useCallback(async (): Promise<boolean> => {
    if (!user || state.path !== 'joiner' || !(state.inviteToken || state.pendingInvitationId)) return false;
    if (state.joinedEarly) return true;
    // Sent to another address: the server would refuse it. That page asks the band instead (256).
    const invited = state.inviteToken ? state.inviteData?.email : null;
    if (invited && user.email && invited.toLowerCase() !== user.email.toLowerCase()) return false;
    if (joiningRef.current) return joiningRef.current;
    const ref = state.inviteToken ? { token: state.inviteToken } : { invitationId: state.pendingInvitationId! };
    let run: Promise<boolean> | null = null;
    setMine((prev) => ({ ...prev, joiningEarly: true }));
    run = (async () => {
      try {
        const bandId = await acceptInvitation(ref);
        forgetInvite();
        setMine((prev) => (prev.path === 'joiner' ? { ...prev, joinedEarly: true, joinedBandId: bandId } : prev));
        return true;
      } catch {
        return false;
      } finally {
        if (joiningRef.current === run) joiningRef.current = null;
        setMine((prev) => ({ ...prev, joiningEarly: false }));
      }
    })();
    joiningRef.current = run;
    return run;
  }, [user, state.path, state.inviteToken, state.inviteData, state.pendingInvitationId, state.joinedEarly, setMine]);

  // ═══════════════════════════════════════════════════════════════
  // Saving as the steps go (UX review 12-13, #1)
  // ═══════════════════════════════════════════════════════════════

  /**
   * A first band needs at least the free single-band tier on the profile
   * (the bands insert checks it, P0001). False: the plan defers the band
   * to after payment (completeOnboarding keeps the name for then).
   */
  const ensureBandTier = useCallback(async (): Promise<boolean> => {
    if (!user) return false;
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('user_mode, sub_tier')
      .eq('id', user.id)
      .single();
    let subTier = profileRow?.sub_tier;
    if (!subTier || subTier === 'free_member') {
      const { error: tierErr } = await supabase
        .from('profiles')
        .update({ sub_tier: 'single_band', user_mode: 'band_admin', role: 'admin' })
        .eq('id', user.id);
      if (!tierErr) subTier = 'single_band';
    }
    return BAND_TIERS.includes(subTier ?? '');
  }, [user]);

  // What is being saved, and the copy kept on the device, are one account's: the next starts its own.
  useEffect(() => {
    if (userId && !loadOnboardingResume(userId)) clearOnboardingResume();
    return () => {
      joiningRef.current = null;
      savingBandRef.current = null;
      sendingInvitesRef.current = null;
      savingSongsRef.current = null;
    };
  }, [userId]);

  const savingBandRef = useRef<Promise<{ ok: true } | { ok: false; error: string }> | null>(null);
  const saveBand = useCallback(
    async (data: { name: string; avatarUrl?: string; currency?: CurrencyCode }): Promise<{ ok: true } | { ok: false; error: string }> => {
      setState((prev) => ({ ...prev, bandData: data }));
      if (!user || stateRef.current.path !== 'creator') return { ok: true };
      if (savingBandRef.current) return savingBandRef.current;
      let run: Promise<{ ok: true } | { ok: false; error: string }> | null = null;
      run = (async (): Promise<{ ok: true } | { ok: false; error: string }> => {
        const existing = stateRef.current.bandId;
        try {
          if (existing) {
            // Back to "Name your band" and Continue again: the same band, renamed.
            const { error } = await updateBand(existing, { name: data.name });
            if (error) throw error;
            if (data.currency) await saveBandCurrency(existing, data.currency);
            await storeOnboardingBandLogo(existing, data.avatarUrl);
            return { ok: true };
          }
          if (!(await ensureBandTier())) return { ok: true };
          // Left meanwhile: the band would be made as the next person's.
          if (!isDeviceAccount(user.id)) return { ok: true };
          const { data: band, error } = await createBand({ name: data.name, logo_url: data.avatarUrl, currency: data.currency });
          if (error || !band) throw error ?? new Error('Band creation failed');
          // The creator's admin row (handle_new_band adds it on the server; the
          // same upsert the last screen always did, now right after the band).
          const { error: memberError } = await supabase
            .from('band_members')
            .upsert({ band_id: band.id, user_id: user.id, role: 'admin' }, { onConflict: 'band_id,user_id' });
          if (memberError) console.error('Member Upsert Error:', memberError);
          // The photo was kept small and inline until the band existed: to Storage now, as its admin.
          await storeOnboardingBandLogo(band.id, data.avatarUrl);
          if (!isDeviceAccount(user.id)) return { ok: true };
          setMine((prev) => ({ ...prev, bandId: band.id }));
          stateRef.current = { ...stateRef.current, bandId: band.id };
          return { ok: true };
        } catch (err) {
          console.error('[Onboarding] Saving the band failed:', err);
          return { ok: false, error: t('We couldn’t create the band. Check your connection and try again.') };
        } finally {
          if (savingBandRef.current === run) savingBandRef.current = null;
        }
      })();
      savingBandRef.current = run;
      return run;
    },
    [user, ensureBandTier, setMine],
  );

  const discardOnboardingBand = useCallback(async () => {
    const bandId = stateRef.current.bandId;
    if (!bandId) return true;
    // Review L6: removed on the server first; a refusal keeps the band here too, and is told.
    const { error } = await deleteBand(bandId);
    if (error) {
      console.warn('[Onboarding] The band could not be removed:', error);
      return false;
    }
    setMine((prev) => ({ ...prev, bandId: null, sentInvites: {}, savedSongIds: [], failedSongIds: [], failedInvites: [] }));
    return true;
  }, [setMine]);

  /** The profile and the creator's instrument in the band (also done again at the end). */
  const saveCreatorProfile = useCallback(async () => {
    const s = stateRef.current;
    if (!user || s.path !== 'creator' || !s.bandId || !s.profileData) return;
    const { error: profileError } = await supabase
      .from('profiles')
      .update({
        ...nameToSave(s.profileData.fullName),
        instrument: s.profileData.instruments?.join(', '),
        phone: s.profileData.phone,
      })
      .eq('id', user.id);
    if (profileError) console.warn('[Onboarding] Saving the profile failed (tried again at the end):', profileError);
    if (!isDeviceAccount(user.id)) return;
    const { error: memberError } = await supabase
      .from('band_members')
      .upsert(
        {
          band_id: s.bandId,
          user_id: user.id,
          role: 'admin',
          instrument: s.profileData.instruments?.join(', '),
        },
        { onConflict: 'band_id,user_id' },
      );
    if (memberError) console.warn('[Onboarding] Saving the instrument failed (tried again at the end):', memberError);
  }, [user]);

  const sendInvite = useCallback(
    async (bandId: string, invite: MemberInvite): Promise<SentInvite> => {
      let result: Awaited<ReturnType<typeof inviteToBand>>;
      try {
        result = await inviteToBand({
          bandId,
          email: invite.email,
          role: invite.permission === 'admin' ? 'admin' : 'member',
          inviterName: stateRef.current.profileData?.fullName || undefined,
          // 220: they join with the name and instrument typed here.
          inviteeName: invite.name,
          inviteeInstrument: invite.instruments?.length ? invite.instruments.join(', ') : invite.role,
        });
      } catch (err) {
        const failed = (list: string[]) => (list.includes(invite.email) ? list : [...list, invite.email]);
        setMine((prev) => ({ ...prev, failedInvites: failed(prev.failedInvites) }));
        stateRef.current = { ...stateRef.current, failedInvites: failed(stateRef.current.failedInvites) };
        throw err;
      }
      // Dec 20 feedback 200: "sent" only when the email went, for an account
      // too (it still sees the invite in the app; the link is there to share).
      const sent: SentInvite = {
        inviteUrl: result.inviteUrl,
        // Refused as sent minutes ago: that email went (review M2).
        emailSent: result.emailSent || !!result.emailRecent,
        ...(result.emailRecent ? { emailRecent: true } : {}),
        ...(result.detailsSaved === false ? { detailsSaved: false } : {}),
      };
      if (userId && !isDeviceAccount(userId)) return sent;
      const ok = (list: string[]) => list.filter((e) => e !== invite.email);
      setMine((prev) => ({ ...prev, sentInvites: { ...prev.sentInvites, [invite.email]: sent }, failedInvites: ok(prev.failedInvites) }));
      stateRef.current = {
        ...stateRef.current,
        sentInvites: { ...stateRef.current.sentInvites, [invite.email]: sent },
        failedInvites: ok(stateRef.current.failedInvites),
      };
      return sent;
    },
    [setMine, userId],
  );

  /** Every queued invite not sent yet (Invite step done; and again at the end). */
  const sendingInvitesRef = useRef<Promise<void> | null>(null);
  const sendPendingInvites = useCallback(async () => {
    if (sendingInvitesRef.current) return sendingInvitesRef.current;
    const run = (async () => {
      const s = stateRef.current;
      if (!user || !s.bandId) return;
      for (const invite of s.invites) {
        if (!isDeviceAccount(user.id)) return;
        if (stateRef.current.sentInvites[invite.email]) continue;
        try {
          await sendInvite(s.bandId, invite);
        } catch (inviteError) {
          console.error('Failed to send invitation to', invite.email, inviteError);
        }
      }
    })().finally(() => {
      if (sendingInvitesRef.current === run) sendingInvitesRef.current = null;
    });
    sendingInvitesRef.current = run;
    return run;
  }, [user, sendInvite]);

  const inviteNow = useCallback(
    async (asked: MemberInvite): Promise<SentInvite> => {
      const s = stateRef.current;
      if (!s.bandId) throw new Error('No band yet');
      // The last screen asks only for the address: someone invited in the step before
      // keeps the role, name and instrument chosen there (an admin invite stays one).
      const invite = s.invites.find((i) => i.email.toLowerCase() === asked.email.toLowerCase()) ?? asked;
      const sent = await sendInvite(s.bandId, invite);
      setMine((prev) =>
        prev.invites.some((i) => i.email === invite.email) ? prev : { ...prev, invites: [...prev.invites, invite] },
      );
      return sent;
    },
    [sendInvite, setMine],
  );

  /** The repertoire step's songs not in the band yet (step done; and again at the end). */
  const savingSongsRef = useRef<Promise<void> | null>(null);
  const saveSongs = useCallback(async () => {
    if (savingSongsRef.current) return savingSongsRef.current;
    const run = (async () => {
      const s = stateRef.current;
      if (!user || !s.bandId) return;
      // A setlist from the website: its songs are saved with it (deduped, ids remembered for a retry).
      const waiting = s.siteListId ? offeredSiteSetlist(user.id) : null;
      const site = waiting && waiting.id === s.siteListId ? waiting : null;
      let songs = s.songs;
      // It expired, or another took its place: its songs not saved yet go with it.
      if (s.siteListId && !site && !s.siteSetlistName) {
        const stale = new Set(songs.filter((x) => x.siteKey && !s.savedSongIds.includes(x.id)).map((x) => x.id));
        if (stale.size) {
          songs = songs.filter((x) => !stale.has(x.id));
          const drop = (now: OnboardingState): OnboardingState => ({
            ...now,
            songs: now.songs.filter((x) => !stale.has(x.id)),
            siteListNotice: waiting ? 'replaced' : 'gone',
          });
          setMine(drop);
          stateRef.current = drop(stateRef.current);
        }
      }
      const listed = site ? siteChoices(site.list, songs) : null;
      // Before anything is sent: what was taken off and typed, for a later try.
      if (site && listed?.include.size) keepSiteChoices(s.bandId, listed, user.id);
      for (const song of songs) {
        if (!isDeviceAccount(user.id)) return;
        if (stateRef.current.savedSongIds.includes(song.id) || listed?.ids.has(song.id)) continue;
        const { error } = await insertSongRows([
          {
            band_id: s.bandId,
            added_by: user.id,
            title: song.title,
            artist: song.artist,
            duration_seconds: song.duration,
            bpm: song.bpm,
            key: song.key,
            genre: song.genre,
            source: onboardingSongSource(song.source),
            ...(song.chordChart ? { chord_chart: song.chordChart } : {}),
            ...(song.lyrics ? { lyrics: song.lyrics } : {}),
          },
        ]);
        if (!isDeviceAccount(user.id)) return;
        if (error) {
          console.warn('[Onboarding] Saving a song failed (tried again at the end):', error);
          // 222: the last screen counts it as not saved, with Try again.
          const failed = (list: string[]) => (list.includes(song.id) ? list : [...list, song.id]);
          setMine((prev) => ({ ...prev, failedSongIds: failed(prev.failedSongIds) }));
          stateRef.current = { ...stateRef.current, failedSongIds: failed(stateRef.current.failedSongIds) };
          continue;
        }
        const ok = (list: string[]) => list.filter((id) => id !== song.id);
        setMine((prev) => ({ ...prev, savedSongIds: [...prev.savedSongIds, song.id], failedSongIds: ok(prev.failedSongIds) }));
        stateRef.current = {
          ...stateRef.current,
          savedSongIds: [...stateRef.current.savedSongIds, song.id],
          failedSongIds: ok(stateRef.current.failedSongIds),
        };
      }
      if (!site || !listed || !isDeviceAccount(user.id)) return;
      // Every song of it taken off: no setlist, and no question about it later on.
      if (!listed.include.size) {
        putOffSiteSetlist(user.id);
        return;
      }
      const withList = listed.ids;
      const result = await applySiteSetlist(s.bandId, { include: listed.include, own: listed.own });
      if (!isDeviceAccount(user.id)) return;
      if (!result.ok) console.warn('[Onboarding] Saving the setlist failed (tried again at the end)');
      const songsIn = result.ok || result.songsAdded;
      const settle = (now: OnboardingState): OnboardingState => ({
        ...now,
        savedSongIds: songsIn ? [...new Set([...now.savedSongIds, ...withList])] : now.savedSongIds,
        failedSongIds: songsIn
          ? now.failedSongIds.filter((id) => !withList.has(id))
          : [...new Set([...now.failedSongIds, ...[...withList].filter((id) => !now.savedSongIds.includes(id))])],
        siteSetlistName: result.ok ? result.name : now.siteSetlistName,
        siteSetlistFailed: !result.ok,
      });
      setMine(settle);
      stateRef.current = settle(stateRef.current);
    })().finally(() => {
      if (savingSongsRef.current === run) savingSongsRef.current = null;
    });
    savingSongsRef.current = run;
    return run;
  }, [user, setMine]);

  const retryUnsaved = useCallback(async () => {
    await sendPendingInvites();
    await saveSongs();
  }, [sendPendingInvites, saveSongs]);

  // Each step saves what the one before collected, once its screen is done
  // (after the commit: a Skip that emptied the list is already in the state).
  // Creator steps: 2 band, 3 profile, 4 invite, 5 songs, 6 finish.
  useEffect(() => {
    if (state.path !== 'creator' || !state.bandId || state.isComplete) return;
    if (state.currentStep >= 4) void saveCreatorProfile();
    if (state.currentStep >= 5) void sendPendingInvites();
    if (state.currentStep >= 6) void saveSongs();
  }, [state.path, state.bandId, state.currentStep, state.isComplete, saveCreatorProfile, sendPendingInvites, saveSongs]);

  // Kept on the device as it goes (onboardingResume): a reload or an app the
  // system closed reopens this step. Forgotten once done, or on the joiner path.
  useEffect(() => {
    if (!user?.id) return;
    if (state.isComplete || state.path === 'joiner') {
      clearOnboardingResume();
      return;
    }
    if ((state.path !== 'creator' && state.path !== 'solo') || state.currentStep < 1) return;
    saveOnboardingResume({
      v: 1,
      userId: user.id,
      path: state.path,
      currentStep: state.currentStep,
      bandId: state.bandId,
      bandData: state.bandData,
      profileData: state.profileData,
      invites: state.invites,
      sentInvites: state.sentInvites,
      songs: state.songs,
      savedSongIds: state.savedSongIds,
      ...(state.siteListId ? { siteListId: state.siteListId } : {}),
      startedAt: state.startedAt ? state.startedAt.toISOString() : null,
      savedAt: Date.now(),
    });
  }, [user?.id, state]);

  const resumeOnboarding = useCallback((saved: SavedOnboarding) => {
    setState((prev) => ({
      ...prev,
      path: saved.path,
      currentStep: saved.currentStep,
      isComplete: false,
      startedAt: saved.startedAt ? new Date(saved.startedAt) : new Date(),
      bandId: saved.bandId,
      bandData: saved.bandData,
      profileData: saved.profileData,
      invites: saved.invites ?? [],
      sentInvites: saved.sentInvites ?? {},
      songs: saved.songs ?? [],
      savedSongIds: saved.savedSongIds ?? [],
      siteListId: saved.siteListId ?? null,
    }));
  }, []);

  // Complete onboarding
  const finishApprovedJoin = useCallback(async () => {
    if (!user) return;
    forgetInvite();
    const duration = state.startedAt ? Math.round((Date.now() - state.startedAt.getTime()) / 1000) : 0;
    if (state.profileData) {
      await supabase
        .from('profiles')
        .update({
          ...nameToSave(state.profileData.fullName),
          instrument: state.profileData.instruments?.join(', '),
          phone: state.profileData.phone,
        })
        .eq('id', user.id);
    }
    await updateOnboardingProgress(user.id, { path: 'joiner', completed_at: new Date().toISOString(), duration_seconds: duration });
    await refreshProfile();
    setMine((prev) => ({ ...prev, isComplete: true }));
  }, [user, state.startedAt, state.profileData, refreshProfile, setMine]);

  const joinApproved = useCallback(() => {
    forgetInvite();
    setMine((prev) => ({ ...prev, joinedEarly: true }));
  }, [setMine]);

  const completeOnboarding = useCallback(async () => {
    if (!user) return;

    const duration = state.startedAt
      ? Math.round((Date.now() - state.startedAt.getTime()) / 1000)
      : 0;

    // ═══════════════════════════════════════════════════════════════
    // 1) Joiner path — accept the invitation on the server
    //    (bw_accept_invitation checks the email and adds the membership;
    //    the client can't insert itself into band_members).
    //    Throws InviteError so the UI can tell the user what went wrong.
    // ═══════════════════════════════════════════════════════════════
    if (state.path === 'joiner' && (state.inviteToken || state.pendingInvitationId)) {
      if (state.profileData) {
        await supabase
          .from('profiles')
          .update({
            ...nameToSave(state.profileData.fullName),
            instrument: state.profileData.instruments?.join(', '),
            phone: state.profileData.phone,
          })
          .eq('id', user.id);
      }

      if (!isDeviceAccount(user.id)) return;
      await acceptInvitation(
        state.inviteToken
          ? { token: state.inviteToken }
          : { invitationId: state.pendingInvitationId! }
      );
      forgetInvite();

      await updateOnboardingProgress(user.id, {
        path: 'joiner',
        completed_at: new Date().toISOString(),
        duration_seconds: duration,
      });

      // Joining switches a solo account to member (trigger 034).
      await refreshProfile();
      setMine((prev) => ({ ...prev, isComplete: true }));
      return;
    }

    // Determine whether the user is going solo (no band created) or creating a band
    const isGoingSolo = state.path !== 'creator' || !state.bandData;

    // ═══════════════════════════════════════════════════════════════
    // 2) Update profile — Branching Intent (Solo vs Band Admin)
    // ═══════════════════════════════════════════════════════════════
    // Throws on failure: the completion screen stays, says so and offers to
    // try again (nothing else has been saved yet at this point).
    if (state.profileData) {
      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          ...nameToSave(state.profileData.fullName),
          // "No band yet" may leave it for later: what the profile has stays.
          instrument: state.profileData.instruments?.join(', ') || undefined,
          phone: state.profileData.phone,
          user_mode: isGoingSolo ? 'solo' : 'band_admin',
          ...(isGoingSolo ? {} : { role: 'admin', sub_tier: 'single_band' }),
        })
        .eq('id', user.id);
      if (profileError) throw profileError;
    }

    // ═══════════════════════════════════════════════════════════════
    // 3) Solo path — Mark complete and route to personal calendar
    // ═══════════════════════════════════════════════════════════════
    if (isGoingSolo) {
      await updateOnboardingProgress(user.id, {
        path: state.path ?? 'solo',
        completed_at: new Date().toISOString(),
        duration_seconds: duration,
      });

      // The app picks solo or band mode from the profile: read it again now.
      await refreshProfile();
      setMine((prev) => ({
        ...prev,
        isComplete: true,
      }));
      return;
    }

    // ── From here on we know the user wants to create a band ──

    // The band was made on "Name your band": finish what the steps may not
    // have saved yet (each of these skips what is done already).
    const madeBandId = stateRef.current.bandId;
    if (madeBandId) {
      const { error: memberError } = await supabase
        .from('band_members')
        .upsert(
          {
            band_id: madeBandId,
            user_id: user.id,
            role: 'admin',
            instrument: state.profileData?.instruments?.join(', '),
          },
          { onConflict: 'band_id,user_id' },
        );
      if (memberError) console.error('Member Upsert Error:', memberError);
      await sendPendingInvites();
      await saveSongs();
      await updateOnboardingProgress(user.id, {
        path: 'creator',
        completed_at: new Date().toISOString(),
        duration_seconds: duration,
      });
      if (!isDeviceAccount(user.id)) return;
      clearOnboardingResume();
      await refreshProfile();
      setMine((prev) => ({ ...prev, isComplete: true }));
      return;
    }

    // ═══════════════════════════════════════════════════════════════
    // 4) Free Trial & Subscription Gate
    // ═══════════════════════════════════════════════════════════════
    const { data: profileData } = await supabase
      .from('profiles')
      .select('user_mode, sub_tier')
      .eq('id', user.id)
      .single();

    let subTier = profileData?.sub_tier;

    // Ensure first-time band creators get at least the free 'single_band' Indie Act tier
    if (!subTier || subTier === 'free_member') {
      const { error: tierErr } = await supabase
        .from('profiles')
        .update({ sub_tier: 'single_band', user_mode: 'band_admin', role: 'admin' })
        .eq('id', user.id);
      if (!tierErr) {
        subTier = 'single_band';
      }
    }

    const canCreateBands =
      subTier === 'single_band' ||
      subTier === 'multi_band' ||
      subTier === 'unlimited';

    if (!canCreateBands) {
      console.warn(
        'P0001 GUARD: User lacks active trial or plan. Deferring band creation until after payment.',
      );

      await updateOnboardingProgress(user.id, {
        path: 'creator',
        completed_at: new Date().toISOString(),
        duration_seconds: duration,
      });

      await refreshProfile();
      setMine((prev) => ({ ...prev, isComplete: true }));
      return;
    }

    // ═══════════════════════════════════════════════════════════════
    // 5) Create band (User is validated)
    // ═══════════════════════════════════════════════════════════════
    // Left meanwhile: the band would be made as the next person's.
    if (!isDeviceAccount(user.id)) return;
    // Same path as "Add band" in the app (services/bands.createBand).
    const { data: band, error: bandError } = await createBand({
      name: state.bandData!.name,
      logo_url: state.bandData!.avatarUrl,
      currency: state.bandData!.currency,
    });

    if (bandError || !band) {
      console.error('CRITICAL: Band Creation Failed:', bandError);
      throw bandError ?? new Error('Band creation failed');
    }

    const { error: memberError } = await supabase
      .from('band_members')
      .upsert(
        {
          band_id: band.id,
          user_id: user.id,
          role: 'admin',
          instrument: state.profileData?.instruments?.join(', '),
        },
        { onConflict: 'band_id,user_id' },
      );

    if (memberError) console.error('Member Upsert Error:', memberError);

    // The photo was kept small and inline until the band existed: move it
    // to Storage now, as its admin (stays inline if the upload isn't possible).
    await storeOnboardingBandLogo(band.id, state.bandData!.avatarUrl);

    // Invitations go through the invite-member edge function (admin check,
    // band_invitations row, email with the invite link for new users).
    for (const invite of state.invites) {
      try {
        await inviteToBand({
          bandId: band.id,
          email: invite.email,
          role: invite.permission === 'admin' ? 'admin' : 'member',
          inviterName: state.profileData?.fullName || undefined,
        });
      } catch (inviteError) {
        console.error('Failed to send invitation to', invite.email, inviteError);
      }
    }

    stateRef.current = { ...stateRef.current, bandId: band.id };
    await saveSongs();

    // Mark onboarding complete
    await updateOnboardingProgress(user.id, {
      path: 'creator',
      completed_at: new Date().toISOString(),
      duration_seconds: duration,
    });

    await refreshProfile();
    setMine((prev) => ({
      ...prev,
      isComplete: true,
    }));
  }, [user, state, refreshProfile, sendPendingInvites, saveSongs]);

  // Data setters
  const setAccountData = useCallback(
    (data: OnboardingState['accountData']) => {
      setState((prev) => ({ ...prev, accountData: data }));
    },
    []
  );

  const setBandData = useCallback((data: OnboardingState['bandData']) => {
    setState((prev) => ({ ...prev, bandData: data }));
  }, []);

  const setProfileData = useCallback(
    (data: OnboardingState['profileData']) => {
      setState((prev) => ({ ...prev, profileData: data }));
    },
    []
  );

  const setPendingInvitationId = useCallback((id: string | null) => {
    setState((prev) => ({ ...prev, pendingInvitationId: id }));
  }, []);

  // Validate a pasted invite code / link and load the band preview.
  // Joining happens at the end of the joiner flow (completeOnboarding).
  const acceptInviteCode = useCallback(
    async (code: string): Promise<{ ok: true; link?: true } | { ok: false; error: string }> => {
      const token = parseInviteCode(code);
      if (!token) return { ok: false, error: inviteErrorMessage('invalid_code') };
      try {
        const link = await bandLinkOf(token);
        if (link) {
          setMine((prev) => withBandLink(prev, link));
          return { ok: true, link: true };
        }
        const data = await previewInvitation(token);
        setMine((prev) => ({
          ...prev,
          bandLink: null,
          inviteToken: token,
          inviteData: data,
          pendingInvitationId: null,
        }));
        return { ok: true };
      } catch (err) {
        // Pasted again by who has joined with it.
        if (err instanceof InviteError && err.code === 'invite_not_found' && ['accepted', 'member'].includes((await invitationState(token))?.state ?? ''))
          return { ok: false, error: inviteErrorMessage('invite_used') };
        return {
          ok: false,
          error: err instanceof InviteError ? err.message : inviteErrorMessage('network'),
        };
      }
    },
    [setMine]
  );

  const addInvite = useCallback((invite: MemberInvite) => {
    setState((prev) => ({
      ...prev,
      invites: [...prev.invites, invite],
    }));
  }, []);

  const removeInvite = useCallback((email: string) => {
    setState((prev) => ({
      ...prev,
      invites: prev.invites.filter((i) => i.email !== email),
    }));
  }, []);

  const addSong = useCallback((song: OnboardingSong) => {
    setState((prev) => ({
      ...prev,
      songs: [...prev.songs, song],
    }));
  }, []);

  const removeSong = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      songs: prev.songs.filter((s) => s.id !== id),
    }));
  }, []);

  const addSongs = useCallback((songs: OnboardingSong[]) => {
    setState((prev) => ({
      ...prev,
      songs: [...prev.songs, ...songs],
    }));
  }, []);

  const seedSiteSetlist = useCallback(() => {
    const entry = offeredSiteSetlist(user?.id);
    setState((prev) => {
      if (entry && prev.siteListId === entry.id) return prev;
      // Songs of a list that expired, or that a newer one replaced, leave the step.
      const stale = new Set(
        prev.siteListId
          ? prev.songs.filter((s) => s.siteKey && s.id.startsWith(`site-${prev.siteListId}-`) && !prev.savedSongIds.includes(s.id))
          : [],
      );
      if (!entry && !stale.size) return prev;
      const kept = prev.songs.filter((s) => !stale.has(s));
      const have = new Set(kept.map((s) => siteTitleKey(s.title)));
      const fresh = (entry ? siteTitles(entry.list) : [])
        .filter(({ key }) => !have.has(key))
        .map(({ key, song }, i): OnboardingSong => ({
          id: `site-${entry!.id}-${i}`,
          title: song.title,
          key: song.key,
          bpm: song.bpm,
          duration: song.duration,
          source: 'import',
          siteKey: key,
        }));
      return {
        ...prev,
        siteListId: entry?.id ?? null,
        siteListNotice: stale.size ? (entry ? 'replaced' : 'gone') : prev.siteListNotice,
        songs: [...fresh, ...kept],
      };
    });
  }, [user?.id]);

  // Invite flow
  const setInviteToken = useCallback((token: string) => {
    setState((prev) => ({ ...prev, inviteToken: token }));
  }, []);

  const setBandLink = useCallback((link: BandLinkLook) => setMine((prev) => withBandLink(prev, link)), [setMine]);

  const loadInviteData = useCallback(async (token: string): Promise<InviteLoadResult> => {
    const parsed = parseInviteCode(token);
    if (!parsed) return 'invalid';
    try {
      const link = await bandLinkOf(parsed);
      if (link) {
        setState((prev) => withBandLink(prev, link));
        return 'link';
      }
      const data = await previewInvitation(parsed);
      setState((prev) => ({
        ...prev,
        bandLink: null,
        inviteToken: parsed,
        inviteData: data,
        pendingInvitationId: null,
        path: 'joiner',
      }));
      return 'ok';
    } catch (e) {
      // Dec 20 feedback 204: no answer is not "this invite isn't valid".
      if (e instanceof InviteError && (e.code === 'network' || e.code === 'server')) return e.code;
      return 'invalid';
    }
  }, []);

  // Checklist
  const dismissChecklist = useCallback(() => {
    setState((prev) => ({ ...prev, checklistDismissed: true }));
    if (user && state.path) {
      updateOnboardingProgress(user.id, { path: state.path, checklist_dismissed: true });
    }
  }, [user, state.path]);

  // Persistence
  const saveToServer = useCallback(async () => {
    if (!user || !state.path) return;

    await updateOnboardingProgress(user.id, {
      path: state.path,
      current_step: state.currentStep,
    });
  }, [user, state.path, state.currentStep]);

  const loadFromServer = useCallback(async () => {
    if (!user) return;

    const { data } = await getOnboardingProgress(user.id);
    if (data) {
      setMine((prev) => ({
        ...prev,
        path: data.path as OnboardingPath,
        currentStep: data.current_step || 0,
        isComplete: !!data.completed_at,
        checklistDismissed: data.checklist_dismissed || false,
      }));
    }
  }, [user, setMine]);

  const value: OnboardingContextType = {
    ...state,
    startOnboarding,
    nextStep,
    prevStep,
    skipStep,
    goToStep,
    resetOnboarding,
    completeOnboarding,
    finishApprovedJoin,
    joinApproved,
    joinEarly,
    saveBand,
    discardOnboardingBand,
    retryUnsaved,
    inviteNow,
    resumeOnboarding,
    setAccountData,
    setBandData,
    setProfileData,
    setPendingInvitationId,
    acceptInviteCode,
    addInvite,
    removeInvite,
    addSong,
    removeSong,
    addSongs,
    seedSiteSetlist,
    setInviteToken,
    loadInviteData,
    setBandLink,
    dismissChecklist,
    getSteps,
    getCurrentStepName,
    getProgress,
    saveToServer,
    loadFromServer,
  };

  return (
    <OnboardingContext.Provider value={value}>
      {children}
    </OnboardingContext.Provider>
  );
};

export default OnboardingContext;