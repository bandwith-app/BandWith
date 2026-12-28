import React, { useState, useEffect, useMemo, useLayoutEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useOnboarding, OnboardingPath, shouldJoinEarly } from '@/lib/OnboardingContext';
import { useAuth } from '@/lib/AuthContext';
import { isDeviceAccount } from '@/lib/deviceAccount';

import WelcomeScreen from './WelcomeScreen';
import SignInScreen from './SignInScreen';
import ForgotPasswordScreen from './ForgotPasswordScreen';
import AccountCreation from './AccountCreation';
import YourBand, { type AboutYou } from './YourBand';
import { yourBandTyped } from '@/lib/yourBandDraft';
import HowToStart from './HowToStart';
import ProfileSetup from './ProfileSetup';
import JoinerInviteLanding from './JoinerInviteLanding';
import JoinerWelcomeBand from './JoinerWelcomeBand';
import InviteDeclined from './InviteDeclined';
import JoinerEmailLookup from './JoinerEmailLookup';
import JoinerNoInvites from './JoinerNoInvites';
import JoinMyBand from './JoinMyBand';
import BandLinkFlow from './BandLinkFlow';
import { myJoinRequests } from '@/lib/services/bandLink';
import { PendingInvitesPrompt } from '@/app/components/notifications/PendingInvitesPrompt';
import { SMALL_TOAST } from '@/app/components/bw/smallToast';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { declineInvitation, declineInvitationByToken, invitationState, inviteErrorMessage, InviteError, parseInviteCode, requestJoinWithInvite, joinRequestStatus, undeclineInvitation } from '@/lib/services/invitations';
import { forgetInvite, inviteOpenings, keptInvite, markInviteAccepted, markInviteAsked, openInvite, setInviteAside } from '@/lib/pendingInvite';
import { loadOnboardingResume } from '@/lib/onboardingResume';
import { closeTopOverlay, isEditableTarget } from '@/lib/overlayBack';
import { DuoAuthLayout } from './DuoAuthLayout';
import { useLaptopPose } from '@/app/components/duo';
import { cn } from '@/app/components/ui/utils';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { PillButton } from '@/app/components/bw/Form';
import { brandPlan, flowScreen } from './onboardingSteps';
import { t } from '@/lib/i18n';
import { onWebBack } from '@/lib/webBack';
import { clearPendingSignup, loadPendingSignup } from '@/lib/pendingSignup';
import { AUTH_SCREEN_PARAM, START_PARAM, authScreenFromUrl, dropUrlParams } from '@/lib/authCallback';

interface OnboardingFlowProps {
  onComplete: () => void;
  inviteToken?: string;
  /** Which opening of this run it is (pendingInvite.ts); 0: not tapped now, kept on the device from before. */
  inviteOpened?: number;
  /** Opened from a deputy reply link: the band that asked (shown on the welcome screen). */
  deputyBand?: string | null;
}

// The email lookup only says whether an invite is waiting (never which band):
// the invite itself is shown once signed in with that address.
type JoinerSubStep = 'email-lookup' | 'no-invites' | 'invite-waiting';
type ScreenMode = 'welcome' | 'sign-in' | 'forgot-password' | 'flow';

/** Home first: the name the account came with stays, the rest is asked where it is needed. */
const NOTHING_TYPED: AboutYou = { fullName: '', instruments: [] };

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  onComplete,
  inviteToken,
  inviteOpened = 1,
  deputyBand,
}) => {
  const { isAuthenticated, user, profile, authError, signOut } = useAuth();
  const {
    path,
    currentStep,
    startOnboarding,
    goToStep: goToAnyStep,
    completeOnboarding,
    finishApprovedJoin,
    joinApproved,
    acceptInviteCode,
    loadInviteData,
    inviteData,
    inviteToken: linkToken,
    pendingInvitationId,
    joinEarly,
    resetOnboarding,
    bandId: onboardingBandId,
    discardOnboardingBand,
    profileData,
    setProfileData,
    setInviteToken,
    bandLink,
    setBandLink,
    bandData: onboardingBandData,
    savedSongIds: onboardingSavedSongs = [],
    sentInvites: onboardingSentInvites = {},
  } = useOnboarding();
  // Dec 20 feedback 221: "No band yet" and "I have an invite" after the band was made ask first, saying what goes with it.
  const laptop = useLaptopPose();
  const [leavingBand, setLeavingBand] = useState<'solo' | 'join' | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  /**
   * This account signed out, or somebody else is in, while something of its was being saved:
   * what follows (the next step, opening the app) is not for whoever is here now.
   */
  const myId = user?.id;
  const gone = useCallback(() => !!myId && !isDeviceAccount(myId), [myId]);
  const goToStep = useCallback((step: number) => {
    if (!gone()) goToAnyStep(step);
  }, [gone, goToAnyStep]);
  const joined = () => {
    if (!gone()) onComplete();
  };
  /** The last screen is done: the account is finished off once what was typed is in the state. */
  const [finishing, setFinishing] = useState(false);
  const goSolo = (you: AboutYou) => {
    if (gone()) return;
    startOnboarding('solo');
    setProfileData(you);
    goToStep(1);
    setFinishing(true);
  };

  // From an invite: join the band as soon as the account exists. The profile
  // and welcome screens still follow, but closing the app before them no
  // longer leaves the person outside the band (and the admin without the
  // "joined" notice). The last screen accepts again (harmless) and says why
  // if it can't.
  useEffect(() => {
    if (shouldJoinEarly({ path, isAuthenticated, currentStep, inviteToken: linkToken, pendingInvitationId })) {
      void joinEarly();
    }
  }, [path, isAuthenticated, currentStep, linkToken, pendingInvitationId, joinEarly]);

  // Screen mode state. From a dead auth link (/auth/callback error screen):
  // straight to "Reset password" or the sign-in screen. From the site's
  // "Create your account" (/?start=signup), signed out and with no invite:
  // straight to the Create account form (its Back leads to Welcome).
  const [urlScreen] = useState(() => authScreenFromUrl(window.location.search));
  // Kept from before, the invite comes after what was asked for now (a sign-in, a sign-up link, the code's page).
  const inviteKept = !!inviteToken && inviteOpened === 0;
  const [signUpFromLink, setSignUpFromLink] = useState(
    () => urlScreen === 'sign-up' && !isAuthenticated && (!inviteToken || inviteKept) && !path
  );
  // Off to the mail app for the sign-up code and closed by the phone meanwhile: "Check your email"
  // again, on the way it was reached. A link opened now comes first, and once signed in it is over.
  const [codeAwaited, setCodeAwaited] = useState(() => {
    const entry = loadPendingSignup();
    if (!entry || path) return null;
    if (!isAuthenticated && (!inviteToken || inviteKept) && !urlScreen) return entry;
    clearPendingSignup();
    return null;
  });
  const [screenMode, setScreenMode] = useState<ScreenMode>(() =>
    codeAwaited ? (codeAwaited.from === 'sign-in' ? 'sign-in' : 'flow') : urlScreen && urlScreen !== 'sign-up' ? urlScreen : path || signUpFromLink ? 'flow' : 'welcome'
  );
  // Before the first paint, so Welcome never shows on the way to the form.
  useLayoutEffect(() => {
    if (!signUpFromLink) return;
    startOnboarding('creator');
    setSignUpFromLink(false);
  }, [signUpFromLink, startOnboarding]);
  useLayoutEffect(() => {
    if (!codeAwaited) return;
    const { from, path: way, invite } = codeAwaited;
    if (from === 'sign-up' || way) {
      startOnboarding(way ?? 'creator');
      if (way === 'joiner') goToAnyStep(1);
    }
    if (invite && codeAwaited.link) {
      setIsLoading(true);
      void loadInviteData(invite).then(() => setIsLoading(false));
    } else if (invite) {
      // Known at once, so it is joined after the code even if its details can't be read now.
      setInviteToken(invite);
      void loadInviteData(invite);
    }
    setCodeAwaited(null);
  }, [codeAwaited, startOnboarding, goToAnyStep, setInviteToken, loadInviteData]);
  useEffect(() => {
    // Drop them from the address bar so a refresh opens the normal start.
    dropUrlParams([AUTH_SCREEN_PARAM, START_PARAM]);
  }, []);

  // Joiner flow state
  const [joinerSubStep, setJoinerSubStep] = useState<JoinerSubStep>('email-lookup');
  const [lookupEmail, setLookupEmail] = useState('');
  // Where "Forgot password?" goes back to.
  const [forgotFrom, setForgotFrom] = useState<'sign-in' | 'flow'>('sign-in');
  const [forgotEmail, setForgotEmail] = useState('');
  // "Go to dashboard" (creator / solo): one run at a time, and say if it failed.
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const completingRef = useRef(false);
  const [declining, setDeclining] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);
  /** Set aside for now: the steps this account was on are picked up (App), or the page asked for opens first. */
  const [inviteWaits] = useState(
    () => inviteKept && (isAuthenticated ? !!loadOnboardingResume(user?.id) : !!(codeAwaited || urlScreen || authError)),
  );
  const [isLoading, setIsLoading] = useState(!!inviteToken && !inviteWaits);
  const [inviteCodeLoading, setInviteCodeLoading] = useState(false);
  const [inviteCodeError, setInviteCodeError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  // UX audit E-14: the invite is for another address than the one signed in.
  const [joinMismatch, setJoinMismatch] = useState<{ invited: string; current: string } | null>(null);
  // E-14 + 256: this account asked the band's admins to let it in.
  const [joinRequest, setJoinRequest] = useState<{ id: string; status: 'pending' | 'declined' | 'expired' } | null>(null);
  const [askingJoin, setAskingJoin] = useState(false);
  const [checkingJoin, setCheckingJoin] = useState(false);
  const [joining, setJoining] = useState(false);
  /** An admin let this account in: its name and what it plays are still to say. */
  const [approved, setApproved] = useState(false);
  // "Decline" asks once, then says what happened.
  const [askDecline, setAskDecline] = useState(false);
  const [declined, setDeclined] = useState<{ token: string; band: string | null; justNow: boolean; canUndo: boolean } | null>(null);
  const [undoing, setUndoing] = useState(false);
  /** Over the sign-in form: the invite that was opened is already used. */
  const [signInNote, setSignInNote] = useState<string | null>(null);
  /** Typed on "Create account", for an address that has one already. */
  const [signInEmail, setSignInEmail] = useState('');
  // Signed in, no invite link: first how to start, then "Join a band" or "Your band". A band made
  // before (the app closed in between), or being typed, opens on it.
  const [start, setStart] = useState<'choose' | 'band' | 'join' | null>(null);
  // Somebody else signed in: they start from the question.
  useEffect(() => setStart(null), [myId]);
  const bandTyped = useMemo(() => !!yourBandTyped(myId), [myId]);
  const startAt = start ?? (onboardingBandId || bandTyped ? 'band' : 'choose');

  // Modal and back handling refs
  const closeInviteInputRef = useRef<(() => boolean) | null>(null);
  const lastBackPressRef = useRef<number>(0);
  const [exitToast, setExitToast] = useState<string | null>(null);

  // Keep a snapshot of navigation state for the hardware back button handler
  const backNavStateRef = useRef({
    screenMode,
    path,
    currentStep,
    joinerSubStep,
    inviteData,
    isAuthenticated,
    forgotFrom,
    startAt,
    declined: !!declined,
  });

  useEffect(() => {
    backNavStateRef.current = {
      screenMode,
      path,
      currentStep,
      joinerSubStep,
      inviteData,
      isAuthenticated,
      forgotFrom,
      startAt,
      declined: !!declined,
    };
  });

  // Opened signed in with nothing started (web: back from Google / Apple or
  // an email link, which reload the page): continue at "What brings you
  // here?", not on the welcome screen that offers to sign in.
  useEffect(() => {
    if (isAuthenticated && !path && (!inviteToken || inviteWaits)) {
      startOnboarding('creator');
      goToStep(1);
      setScreenMode('flow');
    }
    // Only when the flow opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A sign-in that came back to the app and failed: show it on the sign-in screen.
  useEffect(() => {
    if (authError && !isAuthenticated && screenMode === 'welcome') setScreenMode('sign-in');
  }, [authError, isAuthenticated, screenMode]);


  // Handle invite token on mount. Dec 20 feedback 204: no connection (or a
  // server that didn't answer) is not a dead invite: it says so, with Try again.
  const [inviteLinkProblem, setInviteLinkProblem] = useState<'network' | 'server' | null>(null);
  const stepRef = useRef({ path, step: currentStep, token: linkToken });
  stepRef.current = { path, step: currentStep, token: linkToken };
  /** The opening whose invite is on screen already (a pasted code): not read twice. */
  const shownOpening = useRef(0);
  /** Signed in with nothing to open: how to start. Signed out: the first page. */
  const startOver = useCallback((at: 'choose' | 'join' = 'choose') => {
    if (!isAuthenticated) {
      setScreenMode('welcome');
      return;
    }
    startOnboarding('creator');
    goToStep(1);
    setStart(at === 'join' ? 'join' : null);
    setScreenMode('flow');
  }, [isAuthenticated, startOnboarding, goToStep]);
  /** The invite no longer opens: what became of it (348). Found from before, only one that ran out says so. */
  const notOpenAnyMore = useCallback(async (token: string) => {
    const was = await invitationState(token);
    if (gone()) return;
    setIsLoading(false);
    forgetInvite(token);
    if (was?.state === 'member' && isAuthenticated) {
      onComplete();
      return;
    }
    if (inviteKept) {
      if (was?.state === 'expired') setInviteCodeError(inviteErrorMessage('invite_expired'));
      startOver(was?.state === 'expired' ? 'join' : 'choose');
      return;
    }
    if (was?.state === 'declined' && was.canUndo) {
      setDeclined({ token, band: was.bandName, justNow: false, canUndo: true });
      return;
    }
    if (was?.state === 'accepted' && !isAuthenticated) {
      setSignInNote(was.bandName ? t('This invite was already used. Sign in to open {band}.', { band: was.bandName }) : inviteErrorMessage('invite_used'));
      setScreenMode('sign-in');
      return;
    }
    setInviteCodeError(
      was?.state === 'accepted'
        ? t('It was already used. Ask your band admin for a new one.')
        : was?.state === 'expired'
          ? inviteErrorMessage('invite_expired')
          : t('This invite link isn’t valid any more. Ask your band admin for a new one.'),
    );
    startOver('join');
  }, [gone, inviteKept, isAuthenticated, onComplete, startOver]);
  const openInviteLink = useCallback(() => {
    if (!inviteToken) return;
    // The account was just made from this invite and the app mounted this again:
    // go on where the person was, not back to "You're invited" (Dec 25).
    const at = stepRef.current;
    if (at.path === 'joiner' && at.step > 0 && at.token && inviteToken.includes(at.token)) {
      setIsLoading(false);
      setScreenMode('flow');
      return;
    }
    setIsLoading(true);
    setInviteCodeError(null);
    setInviteLinkProblem(null);
    void loadInviteData(inviteToken).then((result) => {
      if (result === 'invalid') {
        void notOpenAnyMore(inviteToken);
        return;
      }
      setIsLoading(false);
      if (result === 'link') {
        setScreenMode('flow');
      } else if (result === 'ok') {
        startOnboarding('joiner');
        // Back from Google or Apple, which load the page again: they had said yes already.
        if (isAuthenticated && keptInvite()?.token === inviteToken && keptInvite()?.accepted) goToStep(1);
        setScreenMode('flow');
      } else setInviteLinkProblem(result);
    });
  }, [inviteToken, loadInviteData, startOnboarding, notOpenAnyMore, isAuthenticated, goToStep]);
  // Once for each time it is opened: signing in halfway is the same invite, still on screen.
  const openLinkRef = useRef(openInviteLink);
  openLinkRef.current = openInviteLink;
  const waited = useRef(inviteWaits);
  useEffect(() => {
    if (!inviteToken) return;
    if (waited.current) {
      waited.current = false;
      return;
    }
    if (inviteOpened && inviteOpened === shownOpening.current) return;
    openLinkRef.current();
  }, [inviteToken, inviteOpened]);

  // When user authenticates while on sign-in screen, go back to flow: to the invite they came with, if there is one.
  useEffect(() => {
    if (isAuthenticated && screenMode === 'sign-in') {
      setSignInNote(null);
      if (!path && inviteToken) {
        openLinkRef.current();
        return;
      }
      if (!path) {
        startOnboarding('creator');
      }
      setScreenMode('flow');
    }
  }, [isAuthenticated, screenMode, path, startOnboarding, inviteToken]);

  // Signed in with another address than the invited one: said now, before asking for a name and an instrument. The way
  // on is to ask the band (256), or the invited account.
  const invitedEmail = inviteData?.email ?? '';
  useEffect(() => {
    if (path !== 'joiner' || !isAuthenticated || currentStep < 1 || approved || !invitedEmail || !user?.email) return;
    if (invitedEmail.toLowerCase() === user.email.toLowerCase()) return;
    setJoinMismatch({ invited: invitedEmail, current: user.email });
    const asked = keptInvite()?.asked;
    if (asked?.by === user.id) setJoinRequest((r) => r ?? { id: asked.request, status: 'pending' });
    if (currentStep < 3) goToStep(3);
  }, [path, isAuthenticated, currentStep, approved, invitedEmail, user?.email, user?.id, goToStep]);
  // Back online: try the link again by itself.
  useEffect(() => {
    if (inviteLinkProblem !== 'network') return;
    window.addEventListener('online', openInviteLink);
    return () => window.removeEventListener('online', openInviteLink);
  }, [inviteLinkProblem, openInviteLink]);

  const handleBackToWelcome = useCallback(() => {
    resetOnboarding();
    setStart(null);
    setJoinError(null);
    setDeclineError(null);
    setJoinerSubStep('email-lookup');
    setLookupEmail('');
    setScreenMode('welcome');
  }, [resetOnboarding]);

  // "Decline invitation": signed in by id, signed out with the link's token
  // (holding it is the proof). Leave only once the server has it.
  const handleDeclineInvite = useCallback(async (invitationId?: string) => {
    if (declining) return;
    let justNow = true;
    setDeclineError(null);
    setDeclining(true);
    try {
      // By its link: by its id only the invited address can, and with another one nothing happened (106).
      if (linkToken) await declineInvitationByToken(linkToken);
      else if (invitationId) await declineInvitation(invitationId);
    } catch (e) {
      // Already declined, accepted or expired: nothing left to decline.
      if (!(e instanceof InviteError && (e.code === 'invite_not_found' || e.code === 'invite_expired'))) {
        setDeclining(false);
        setAskDecline(false);
        setDeclineError(
          e instanceof InviteError && e.code === 'network'
            ? e.message
            : t('We couldn’t decline the invite. Try again.')
        );
        return;
      }
      justNow = false;
    }
    const was = linkToken ? await invitationState(linkToken) : null;
    if (linkToken) forgetInvite(linkToken);
    setDeclining(false);
    setAskDecline(false);
    if (gone()) return;
    setDeclined({ token: linkToken ?? '', band: was?.bandName ?? inviteData?.band?.name ?? null, justNow, canUndo: was?.state === 'declined' && was.canUndo });
  }, [declining, linkToken, inviteData?.band?.name, gone]);

  /** Back from the invite, not answered: signed in, this account isn't shown it again by itself. */
  const leaveInvite = useCallback(() => {
    setInviteAside(myId);
    handleBackToWelcome();
    startOver();
  }, [handleBackToWelcome, startOver, myId]);
  /** From the page that says it was declined: on to the rest of the app. */
  const leaveDeclined = useCallback(() => {
    setDeclined(null);
    setDeclineError(null);
    handleBackToWelcome();
    startOver();
  }, [handleBackToWelcome, startOver]);
  const openDeclinedAgain = useCallback(async () => {
    if (!declined || undoing) return;
    setUndoing(true);
    setDeclineError(null);
    try {
      await undeclineInvitation(declined.token);
    } catch (e) {
      setUndoing(false);
      setDeclineError(e instanceof InviteError ? e.message : t('We couldn’t open the invite again. Try again.'));
      return;
    }
    setUndoing(false);
    setDeclined(null);
    openInvite(declined.token);
  }, [declined, undoing]);

  /** The band let this account in. A name and an instrument first, if they never said them. */
  const letIn = useCallback(async () => {
    if (gone()) return;
    if (profileData || profile?.instrument) {
      await finishApprovedJoin();
      if (!gone()) onComplete();
      return;
    }
    setApproved(true);
    setJoinMismatch(null);
    setJoinError(null);
    joinApproved();
    goToStep(2);
  }, [gone, profileData, profile?.instrument, finishApprovedJoin, onComplete, joinApproved, goToStep]);

  /** Off the band's link: signed in, how to start; signed out, the first page. */
  const leaveBandLink = useCallback(() => {
    handleBackToWelcome();
    if (!isAuthenticated) return;
    startOnboarding('creator');
    goToStep(1);
    setScreenMode('flow');
  }, [handleBackToWelcome, isAuthenticated, startOnboarding, goToStep]);

  // Asked with the band's link, then a reload, another device, the app just installed: still waiting, not "How do you start?".
  useEffect(() => {
    if (!isAuthenticated || bandLink || inviteToken || onboardingBandId) return;
    let mine = true;
    void myJoinRequests()
      .then((list) => {
        const r = list.find((x) => x.byLink && x.status === 'pending');
        if (!mine || !r || backNavStateRef.current.startAt !== 'choose') return;
        setBandLink({ token: '', state: 'on', bandName: r.bandName, bandLogoUrl: r.bandLogoUrl, inviterName: null, expiresAt: null, me: 'pending', bandId: r.bandId, requestId: r.id });
      })
      .catch(() => {});
    return () => {
      mine = false;
    };
    // Once for each account; leaving the page doesn't bring it back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myId]);

  const askToJoin = useCallback(async () => {
    if (!linkToken || askingJoin) return;
    setAskingJoin(true);
    setJoinError(null);
    try {
      const r = await requestJoinWithInvite(linkToken);
      if (r.status === 'member') {
        await letIn();
        return;
      }
      if (r.requestId) {
        // Closed while waiting for the band: it goes on waiting, it doesn't ask again.
        if (myId) markInviteAsked(linkToken, myId, r.requestId);
        setJoinRequest({ id: r.requestId, status: 'pending' });
      }
    } catch (e) {
      setJoinError(e instanceof Error && e.name === 'InviteError' ? e.message : t('We couldn’t send your request. Try again.'));
    } finally {
      setAskingJoin(false);
    }
  }, [linkToken, askingJoin, letIn, myId]);

  const checkJoinRequest = useCallback(async (quiet = false) => {
    if (!joinRequest || joinRequest.status !== 'pending') return;
    if (!quiet) setCheckingJoin(true);
    try {
      const status = await joinRequestStatus(joinRequest.id);
      if (status === 'approved') {
        await letIn();
        return;
      }
      if (status === 'declined' || status === 'expired' || status === 'cancelled') {
        setJoinRequest({ id: joinRequest.id, status: status === 'declined' ? 'declined' : 'expired' });
        setJoinError(status === 'declined'
          ? t('The band didn’t approve joining with this email. Sign out and use the invited one, or ask an admin to invite this one.')
          : t('This invite has expired. Ask your band admin for a new one.'));
      }
    } finally {
      if (!quiet) setCheckingJoin(false);
    }
  }, [joinRequest, letIn]);

  // While waiting on this screen with the app in front: look again every
  // 20 s, every 60 s after 5 minutes; coming back to the app looks at once.
  // Stops on approve, decline or expiry (status no longer pending).
  useEffect(() => {
    if (joinRequest?.status !== 'pending') return;
    const started = Date.now();
    let timer: number | undefined;
    const schedule = () => {
      const wait = Date.now() - started > 5 * 60_000 ? 60_000 : 20_000;
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') void checkJoinRequest(true);
        schedule();
      }, wait);
    };
    schedule();
    const onVisible = () => { if (document.visibilityState === 'visible') void checkJoinRequest(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [joinRequest?.status, checkJoinRequest]);

  const handleComplete = useCallback(async () => {
    // A second tap while the first is still saving would create the band twice.
    if (completingRef.current) return;
    completingRef.current = true;
    if (path === 'joiner') {
      // Joining can fail (expired invite, different email): stay here and say why.
      setJoining(true);
      setJoinError(null);
      setJoinMismatch(null);
      try {
        // Approved for another address: the band is there, accepting the invite would be refused.
        await (approved ? finishApprovedJoin() : completeOnboarding());
      } catch (e) {
        completingRef.current = false;
        setJoining(false);
        const invitedEmail = inviteData?.email || lookupEmail;
        if (e instanceof InviteError && e.code === 'invite_email_mismatch' && invitedEmail && user?.email) {
          setJoinMismatch({ invited: invitedEmail, current: user.email });
        }
        setJoinError(
          e instanceof InviteError && e.code === 'invite_email_mismatch'
            ? inviteErrorMessage(e.code, invitedEmail || undefined)
            : e instanceof Error && e.name === 'InviteError'
              ? e.message
              : t('We couldn’t add you to the band. Check your connection and try again.')
        );
        return;
      }
      setJoining(false);
      if (gone()) completingRef.current = false;
      else onComplete();
      return;
    }
    setCompleting(true);
    setCompleteError(null);
    try {
      await completeOnboarding();
    } catch (e) {
      // Nothing usable was saved: stay here, say so, and let them try again.
      console.error('Onboarding complete error:', e);
      completingRef.current = false;
      setCompleting(false);
      setCompleteError(t('We couldn’t finish setting up your account. Check your connection and try again.'));
      // "Your band" stays open with what was typed: its button makes a band again.
      if (path === 'solo') {
        startOnboarding('creator');
        goToStep(1);
      }
      return;
    }
    if (gone()) {
      completingRef.current = false;
      setCompleting(false);
      return;
    }
    onComplete();
  }, [completeOnboarding, finishApprovedJoin, approved, onComplete, path, inviteData, lookupEmail, user?.email, gone, startOnboarding, goToStep]);

  useEffect(() => {
    if (!finishing) return;
    setFinishing(false);
    void handleComplete();
  }, [finishing, handleComplete]);

  // Welcome screen: validate a pasted invite code or link, then show the invite.
  const handleInviteCodeSubmit = useCallback(
    async (code: string): Promise<boolean> => {
      setInviteCodeError(null);
      setInviteCodeLoading(true);
      const result = await acceptInviteCode(code);
      setInviteCodeLoading(false);
      if (gone()) return false;
      if (!result.ok) {
        setInviteCodeError(result.error);
        return false;
      }
      if (!result.link) startOnboarding('joiner');
      setScreenMode('flow');
      const token = parseInviteCode(code);
      if (token) {
        openInvite(token);
        shownOpening.current = inviteOpenings(token);
      }
      return true;
    },
    [acceptInviteCode, startOnboarding, gone]
  );

  // Welcome screen: "no code? find my invite by email"
  const handleFindInviteByEmail = useCallback(() => {
    setInviteCodeError(null);
    setJoinerSubStep('email-lookup');
    startOnboarding('joiner');
    setScreenMode('flow');
  }, [startOnboarding]);

  // Unified Back Navigation Handler (used by Android soft key, Escape key, and back buttons)
  // True when it stepped back; false on the root screen (nothing to leave).
  const handleBack = useCallback((): boolean => {
    // 1. A sheet open on top (Terms, invite a member, "Enable Face ID?")
    if (closeTopOverlay()) return true;

    const s = backNavStateRef.current;

    if (s.declined) {
      leaveDeclined();
      return true;
    }

    // 2. Screen modes: forgot-password -> where it was opened from
    if (s.screenMode === 'forgot-password') {
      setScreenMode(s.forgotFrom);
      return true;
    }

    // 3. Screen modes: sign-in -> welcome
    if (s.screenMode === 'sign-in') {
      setScreenMode('welcome');
      return true;
    }

    // 4. Welcome screen (root screen)
    if (s.screenMode === 'welcome' && !s.path) {
      // If inline invite input is open, close it first
      if (closeInviteInputRef.current && closeInviteInputRef.current()) {
        return true;
      }
      // Double tap to exit on Android (iOS apps don't quit themselves; on the
      // web Escape has nothing to leave).
      if (Capacitor.getPlatform() !== 'android') return false;
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        App.exitApp();
      } else {
        lastBackPressRef.current = now;
        setExitToast(t('Tap again to exit'));
        setTimeout(() => setExitToast(null), 2000);
      }
      return true;
    }

    // 5. Flow navigation: CREATOR and SOLO PATHS
    if (s.path === 'creator' || s.path === 'solo') {
      // "Your band" and "Join a band" -> how to start
      if (s.isAuthenticated && s.startAt !== 'choose') {
        setStart('choose');
        return true;
      }
      handleBackToWelcome();
      return true;
    }

    // 6. Flow navigation: JOINER PATH
    if (s.path === 'joiner') {
      if (s.currentStep === 0) {
        if (s.inviteData) {
          leaveInvite();
          return true;
        }
        if (s.joinerSubStep === 'invite-waiting' || s.joinerSubStep === 'no-invites') {
          setJoinerSubStep('email-lookup');
          return true;
        }
        if (s.joinerSubStep === 'email-lookup') {
          handleBackToWelcome();
          return true;
        }
      }
      // Step 1 or higher in joiner -> back to step 0 (invite landing / lookup)
      if (s.currentStep >= 1) {
        goToStep(0);
        return true;
      }
    }

    // Fallback: return to welcome screen
    handleBackToWelcome();
    return true;
  }, [handleBackToWelcome, leaveInvite, leaveDeclined, goToStep, startOnboarding]);

  // Register Capacitor hardware/soft-key back button listener + Escape key for web
  useEffect(() => {
    let removeListener: (() => void) | undefined;

    try {
      const handlerPromise = App.addListener('backButton', () => {
        handleBack();
      });
      handlerPromise.then((h) => {
        removeListener = () => h.remove();
      });
    } catch {
      // Non-native environment
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Escape typed in a field is the field's (keyboard on web / iPad), and
      // not when a sheet above already took it (lib/backStack).
      if (e.key === 'Escape' && !e.defaultPrevented && !isEditableTarget(e.target)) {
        handleBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      if (removeListener) removeListener();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleBack]);

  // Web build: the browser's Back steps back like Escape and Android Back,
  // through one history entry kept on top (as in the signed-in app, which
  // reuses it); on the first screen it leaves as usual.
  const handleBackRef = useRef(handleBack);
  useEffect(() => {
    handleBackRef.current = handleBack;
  }, [handleBack]);
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    return onWebBack(() => handleBackRef.current());
  }, []);

  // iPhone Duo, open: BRAND page on the left (with the named steps during
  // onboarding), the screen on the right (Figma "Duo · 01").
  // Before a band is chosen there are no steps to list.
  const brand =
    screenMode === 'flow' && (path === 'creator' || path === 'solo') && (!isAuthenticated || startAt === 'band')
      ? brandPlan(path, flowScreen(isAuthenticated))
      : undefined;
  const duo = (node: React.ReactNode) => (
    <DuoAuthLayout
      plan={brand}
      screenKey={`${screenMode}-${path}-${currentStep}-${joinerSubStep}-${isAuthenticated}-${startAt}`}
    >
      {node}
    </DuoAuthLayout>
  );

  // The one render before the sign-up link's form, or the code's page (never painted).
  if (signUpFromLink || codeAwaited) {
    return duo(<div className="min-h-screen bg-background" />);
  }

  // Loading state for invite
  if (isLoading) {
    return duo(
      <div
        className="min-h-screen bg-background flex items-center justify-center"
        style={{
          paddingTop: 'var(--safe-top)',
          paddingBottom: 'var(--safe-bottom)',
        }}
      >
        <motion.div
          className="w-12 h-12 border-3 border-accent/20 border-t-accent rounded-full"
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
        />
      </div>
    );
  }

  // An invite link that couldn't be checked (204): still good, Try again.
  if (inviteLinkProblem) {
    return duo(
      <div
        // Laptop pose: the title on the Display, the error and its buttons on the Deck, none across the fold.
        className={cn(
          'bw-fold-form min-h-screen bg-background text-foreground flex flex-col px-6 max-w-md mx-auto w-full',
          !laptop && 'justify-center gap-6',
        )}
        style={{ paddingTop: laptop ? undefined : 'calc(var(--safe-top) + 24px)', paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}
      >
        <div className="flex flex-col gap-1" style={laptop ? { paddingTop: 'calc(var(--safe-top) + 24px)' } : undefined}>
          <p className="bw-label-sm text-muted-foreground">{t('Invite code')}</p>
          <h1 className="bw-h2">{t('Join a band')}</h1>
        </div>
        <div className={cn('flex flex-col gap-6', laptop && 'pt-6')}>
          <ActionError
            message={inviteLinkProblem === 'network' ? t('No connection. Your invite is still good.') : inviteErrorMessage('server')}
            onRetry={openInviteLink}
          />
          <PillButton variant="outline" onClick={() => setInviteLinkProblem(null)}>
            {t('Back')}
          </PillButton>
        </div>
      </div>
    );
  }

  if (declined) {
    return duo(
      <InviteDeclined
        bandName={declined.band}
        justNow={declined.justNow}
        canUndo={declined.canUndo}
        onUndo={() => void openDeclinedAgain()}
        undoing={undoing}
        error={declineError}
        onDone={leaveDeclined}
      />
    );
  }

  // ─── SCREEN MODE ROUTING ───

  if (screenMode === 'forgot-password') {
    return duo(
      <ForgotPasswordScreen
        onBack={() => setScreenMode(forgotFrom)}
        initialEmail={forgotEmail}
      />
    );
  }

  if (screenMode === 'sign-in') {
    return duo(
      <SignInScreen
        onBack={() => {
          setSignInNote(null);
          setScreenMode('welcome');
        }}
        note={signInNote}
        initialEmail={signInEmail}
        onSuccess={() => {
          // Auth state change will be handled by the useEffect above
        }}
        onForgotPassword={(typed) => {
          setForgotFrom('sign-in');
          setForgotEmail(typed ?? '');
          setScreenMode('forgot-password');
        }}
        onCreateAccount={() => {
          setSignInNote(null);
          // From an invite: back to its own form, not to an account without it.
          if (path !== 'joiner') startOnboarding('creator');
          setScreenMode('flow');
        }}
        keepWithCode={bandLink?.token ? { path, invite: bandLink.token, link: true } : { path, invite: linkToken ?? null }}
      />
    );
  }

  if (screenMode === 'welcome' && !path) {
    return duo(
      <>
        <WelcomeScreen
          onGetStarted={() => {
            startOnboarding('creator');
            setScreenMode('flow');
          }}
          onSignIn={() => setScreenMode('sign-in')}
          onInviteCodeSubmit={handleInviteCodeSubmit}
          onFindInviteByEmail={handleFindInviteByEmail}
          inviteCodeLoading={inviteCodeLoading}
          inviteCodeError={inviteCodeError}
          closeInviteInputRef={closeInviteInputRef}
          deputyBand={deputyBand}
        />
        <AnimatePresence>
          {exitToast && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className={`fixed left-1/2 -translate-x-1/2 ${SMALL_TOAST}`}
              style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
            >
              {exitToast}
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  // ─── The band's link (349) ───

  if (bandLink) {
    return duo(
      <BandLinkFlow
        key={bandLink.token || bandLink.requestId}
        look={bandLink}
        onIn={joined}
        onLeave={leaveBandLink}
        onMeanwhile={() => goSolo(NOTHING_TYPED)}
        onForgotPassword={(typed) => {
          setForgotFrom('flow');
          setForgotEmail(typed ?? '');
          setScreenMode('forgot-password');
        }}
        onSignIn={() => setScreenMode('sign-in')}
      />
    );
  }

  // ─── CREATOR AND SOLO FLOW: the account, then "Your band" ───

  if (path === 'creator' || path === 'solo') {
    const renderStart = () => {
      if (!isAuthenticated) {
        return (
          <AccountCreation
            key="account"
            onBack={handleBackToWelcome}
            onComplete={() => goToStep(1)}
            prefilledEmail={lookupEmail || undefined}
            onSignIn={(typed) => {
              setSignInEmail(typed ?? '');
              setScreenMode('sign-in');
            }}
          />
        );
      }

      // "I have an invite": paste it, or wait for one to this email.
      if (startAt === 'join') {
        return (
          <JoinMyBand
            key="join-my-band"
            onBack={() => setStart('choose')}
            loading={inviteCodeLoading}
            error={inviteCodeError}
            onSubmitCode={(code) => {
              void handleInviteCodeSubmit(code).then((ok) => {
                // The invite is shown (joiner path); Back from it returns to Welcome.
                if (!ok) return;
                setStart(null);
                // A band made here before: the empty band goes.
                if (onboardingBandId) void discardOnboardingBand();
              });
            }}
            onJoined={joined}
            onGoHome={onboardingBandId ? undefined : () => {
              setStart('choose');
              goSolo(NOTHING_TYPED);
            }}
          />
        );
      }

      return (
        <>
          {startAt === 'band' ? (
            <YourBand
              key="your-band"
              onBack={() => setStart('choose')}
              loading={completing}
              error={completeError}
              onBandReady={(you) => {
                if (gone()) return;
                setProfileData(you);
                setFinishing(true);
              }}
            />
          ) : (
            <HowToStart
              key="how-to-start"
              onBack={handleBackToWelcome}
              loading={completing}
              error={completeError}
              onCreateBand={() => setStart('band')}
              onNoBand={() => {
                // The band made a moment ago: it goes, after asking.
                if (onboardingBandId) {
                  setRemoveError(null);
                  setLeavingBand('solo');
                  return;
                }
                goSolo(NOTHING_TYPED);
              }}
              onInvite={() => {
                setInviteCodeError(null);
                if (onboardingBandId) {
                  setRemoveError(null);
                  setLeavingBand('join');
                  return;
                }
                setStart('join');
              }}
            />
          )}
          <ConfirmSheet
            open={!!leavingBand}
            title={t('Remove {band}?', { band: onboardingBandData?.name || t('the band') })}
            body={leavingBand && (() => {
              const songs = onboardingSavedSongs.length;
              const invites = Object.keys(onboardingSentInvites).length;
              const songText = songs > 0 ? (songs === 1 ? t('1 song') : t('{count} songs', { count: songs })) : null;
              const inviteText = invites > 0 ? (invites === 1 ? t('1 invite') : t('{count} invites', { count: invites })) : null;
              const items = songText && inviteText ? t('{a} and {b}', { a: songText, b: inviteText }) : songText ?? inviteText;
              const text = !items
                ? t('The band you named goes. You can make one again later.')
                : [t('This removes {items} too.', { items }), inviteText ? t('People you invited can’t join it any more.') : null]
                    .filter(Boolean)
                    .join(' ');
              return (
                <>
                  {text}
                  {removeError && <span role="alert" className="block mt-3 text-destructive">{removeError}</span>}
                </>
              );
            })()}
            busy={removing}
            confirmLabel={t('Remove it')}
            cancelLabel={t('Keep the band')}
            destructive
            onConfirm={() => {
              const next = leavingBand;
              setRemoving(true);
              setRemoveError(null);
              void discardOnboardingBand().then((ok) => {
                setRemoving(false);
                if (!ok) {
                  // Review L6: the band stayed on the server: say so, nothing moves on.
                  setRemoveError(t('We couldn’t remove {band}. Check your connection and try again.', { band: onboardingBandData?.name || t('the band') }));
                  return;
                }
                setLeavingBand(null);
                if (gone()) return;
                if (next === 'solo') goSolo(NOTHING_TYPED);
                else setStart('join');
              });
            }}
            onCancel={() => {
              // Re-review N3: while the band is being removed, the sheet waits for the answer.
              if (removing) return;
              setLeavingBand(null);
              setRemoveError(null);
            }}
          />
          {/* Signed in with an invite already waiting (sent to this email) */}
          <PendingInvitesPrompt userId={user?.id} onJoined={joined} />
        </>
      );
    };

    return duo(
      <AnimatePresence mode="wait">
        <motion.div
          key={`start-${isAuthenticated}-${startAt}`}
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -50 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          className="min-h-screen"
        >
          {renderStart()}
        </motion.div>
      </AnimatePresence>
    );
  }

  // ─── JOINER FLOW ───

  if (path === 'joiner') {
    const handleInvitesFound = (email: string) => {
      setLookupEmail(email);
      setJoinerSubStep('invite-waiting');
    };

    const handleNoInvites = (email: string) => {
      setLookupEmail(email);
      setJoinerSubStep('no-invites');
    };

    // From the invite link (token): accepted at the end of the joiner flow.
    const handleAcceptInvite = () => {
      markInviteAccepted(linkToken);
      goToStep(1);
    };

    // Signed in with the invited address, the pending invite shows on
    // "Your band" (PendingInvitesPrompt).
    const openAsCreator = () => {
      resetOnboarding();
      startOnboarding('creator');
      setScreenMode('flow');
    };

    const renderJoinerStep = () => {
      if (currentStep === 0) {
        if (inviteData) {
          return (
            <>
              <JoinerInviteLanding
                key="invite-landing-token"
                inviteData={inviteData}
                onAccept={handleAcceptInvite}
                onDecline={() => {
                  setDeclineError(null);
                  setAskDecline(true);
                }}
                onBack={leaveInvite}
                declining={declining}
                declineError={declineError}
              />
              <ConfirmSheet
                open={askDecline}
                title={t('Decline {band}?', { band: inviteData.band?.name || t('the band') })}
                body={inviteData.inviter?.full_name ? t('{name} will know.', { name: inviteData.inviter.full_name }) : t('The band will know.')}
                busy={declining}
                confirmLabel={t('Decline invite')}
                cancelLabel={t('Keep the invite')}
                destructive
                onConfirm={() => void handleDeclineInvite(inviteData.id)}
                onCancel={() => {
                  if (!declining) setAskDecline(false);
                }}
              />
            </>
          );
        }
        switch (joinerSubStep) {
          case 'email-lookup':
            return (
              <JoinerEmailLookup
                key="email-lookup"
                onBack={handleBackToWelcome}
                onInvitesFound={handleInvitesFound}
                onNoInvites={handleNoInvites}
              />
            );
          case 'no-invites':
            return (
              <JoinerNoInvites
                key="no-invites"
                email={lookupEmail}
                onBack={() => setJoinerSubStep('email-lookup')}
                onCreateBand={openAsCreator}
              />
            );
          case 'invite-waiting':
            return (
              <JoinerNoInvites
                key="invite-waiting"
                found
                email={lookupEmail}
                onBack={() => setJoinerSubStep('email-lookup')}
                onCreateBand={openAsCreator}
                onSignIn={() => {
                  resetOnboarding();
                  setScreenMode('sign-in');
                }}
              />
            );
          default:
            return null;
        }
      }

      // Step 1: Account creation if not yet authenticated
      if (!isAuthenticated) {
        return (
          <AccountCreation
            key="joiner-account"
            onBack={() => goToStep(0)}
            onComplete={() => goToStep(2)}
            prefilledEmail={inviteData?.email || lookupEmail}
            onForgotPassword={(typed) => {
              setForgotFrom('flow');
              setForgotEmail(typed || inviteData?.email || lookupEmail || '');
              setScreenMode('forgot-password');
            }}
            onSignIn={(typed) => {
              setSignInEmail(typed ?? '');
              setScreenMode('sign-in');
            }}
            onOtherAccount={linkToken ? () => {
              setSignInEmail('');
              setSignInNote(t('Your invite to {band} is kept. Once you’re in, ask to join with this account.', { band: inviteData?.band?.name || t('the band') }));
              setScreenMode('sign-in');
            } : undefined}
          />
        );
      }

      // Step 1 or 2: Profile setup
      if (currentStep === 1 || currentStep === 2) {
        return (
          <ProfileSetup
            key="joiner-profile"
            onBack={() => goToStep(0)}
            onComplete={() => {
              goToStep(3);
              if (!gone()) setFinishing(true);
            }}
          />
        );
      }

      // Step 3: Welcome to band
      return (
        <JoinerWelcomeBand
          key="welcome-band"
          inviteData={inviteData}
          onComplete={handleComplete}
          joining={joining}
          error={joinError}
          mismatch={joinMismatch}
          onAskToJoin={linkToken ? () => void askToJoin() : undefined}
          asking={askingJoin}
          request={joinRequest?.status ?? null}
          onCheckAgain={() => void checkJoinRequest()}
          checking={checkingJoin}
          onSwitchAccount={async () => {
            // Signed out, the joiner flow shows Create account / Sign in again
            // with the invited address filled in.
            await signOut();
            setJoinMismatch(null);
            setJoinRequest(null);
            setJoinError(null);
            goToAnyStep(1);
          }}
        />
      );
    };

    return duo(
      <AnimatePresence mode="wait">
        <motion.div
          key={`joiner-${currentStep}-${joinerSubStep}-${isAuthenticated}`}
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -50 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          className="min-h-screen"
        >
          {renderJoinerStep()}
        </motion.div>
      </AnimatePresence>
    );
  }

  // Fallback: Welcome screen
  return duo(
    <>
      <WelcomeScreen
        onGetStarted={() => {
          startOnboarding('creator');
          setScreenMode('flow');
        }}
        onSignIn={() => setScreenMode('sign-in')}
        onInviteCodeSubmit={handleInviteCodeSubmit}
        onFindInviteByEmail={handleFindInviteByEmail}
        inviteCodeLoading={inviteCodeLoading}
        inviteCodeError={inviteCodeError}
        closeInviteInputRef={closeInviteInputRef}
        deputyBand={deputyBand}
      />
      <AnimatePresence>
        {exitToast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className={`fixed left-1/2 -translate-x-1/2 ${SMALL_TOAST}`}
            style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
          >
            {exitToast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default OnboardingFlow;
