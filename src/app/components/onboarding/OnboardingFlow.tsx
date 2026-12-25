import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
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
import IntentSelector from './IntentSelector';
import BandCreation from './BandCreation';
import ProfileSetup from './ProfileSetup';
import InviteMembers from './InviteMembers';
import AddSongs from './AddSongs';
import CompletionScreen from './CompletionScreen';
import JoinerInviteLanding from './JoinerInviteLanding';
import JoinerWelcomeBand from './JoinerWelcomeBand';
import JoinerEmailLookup from './JoinerEmailLookup';
import JoinerNoInvites from './JoinerNoInvites';
import JoinMyBand from './JoinMyBand';
import { PendingInvitesPrompt } from '@/app/components/notifications/PendingInvitesPrompt';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { declineInvitation, declineInvitationByToken, inviteErrorMessage, InviteError, requestJoinWithInvite, joinRequestStatus } from '@/lib/services/invitations';
import { closeTopOverlay, isEditableTarget } from '@/lib/overlayBack';
import { DuoAuthLayout } from './DuoAuthLayout';
import { useLaptopPose } from '@/app/components/duo';
import { cn } from '@/app/components/ui/utils';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { PillButton } from '@/app/components/bw/Form';
import { brandPlan, flowScreen } from './onboardingSteps';
import { t } from '@/lib/i18n';
import { AUTH_SCREEN_PARAM, START_PARAM, authScreenFromUrl, dropUrlParams } from '@/lib/authCallback';

interface OnboardingFlowProps {
  onComplete: () => void;
  inviteToken?: string;
  /** Opened from a deputy reply link: the band that asked (shown on the welcome screen). */
  deputyBand?: string | null;
}

// The email lookup only says whether an invite is waiting (never which band):
// the invite itself is shown once signed in with that address.
type JoinerSubStep = 'email-lookup' | 'no-invites' | 'invite-waiting';
type ScreenMode = 'welcome' | 'sign-in' | 'forgot-password' | 'flow';

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  onComplete,
  inviteToken,
  deputyBand,
}) => {
  const { isAuthenticated, user, authError, signOut } = useAuth();
  const {
    path,
    currentStep,
    startOnboarding,
    goToStep: goToAnyStep,
    completeOnboarding,
    finishApprovedJoin,
    acceptInviteCode,
    loadInviteData,
    inviteData,
    inviteToken: linkToken,
    pendingInvitationId,
    joinEarly,
    resetOnboarding,
    bandId: onboardingBandId,
    discardOnboardingBand,
    bandData: onboardingBandData,
    savedSongIds: onboardingSavedSongs = [],
    sentInvites: onboardingSentInvites = {},
  } = useOnboarding();
  // Dec 20 feedback 221: "Just my own gigs" after the band was made asks
  // first, saying what goes with it.
  // Review M4: "Join my band" is the other way back from the band; it asks too.
  const laptop = useLaptopPose();
  const [confirmSolo, setConfirmSolo] = useState<false | 'solo' | 'join'>(false);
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
  const goSolo = () => {
    if (gone()) return;
    startOnboarding('solo');
    goToStep(1);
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
  const [signUpFromLink, setSignUpFromLink] = useState(
    () => urlScreen === 'sign-up' && !isAuthenticated && !inviteToken && !path
  );
  const [screenMode, setScreenMode] = useState<ScreenMode>(() =>
    urlScreen && urlScreen !== 'sign-up' ? urlScreen : path || signUpFromLink ? 'flow' : 'welcome'
  );
  // Before the first paint, so Welcome never shows on the way to the form.
  useLayoutEffect(() => {
    if (!signUpFromLink) return;
    startOnboarding('creator');
    setSignUpFromLink(false);
  }, [signUpFromLink, startOnboarding]);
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
  const [isLoading, setIsLoading] = useState(!!inviteToken);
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
  // "Join my band" from "What brings you here?" (signed in, no invite link).
  const [joinMyBand, setJoinMyBand] = useState(false);

  // Modal and back handling refs
  const closeInviteInputRef = useRef<(() => boolean) | null>(null);
  const closeAddSongsModalRef = useRef<(() => boolean) | null>(null);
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
    joinMyBand,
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
      joinMyBand,
    };
  });

  // Opened signed in with nothing started (web: back from Google / Apple or
  // an email link, which reload the page): continue at "What brings you
  // here?", not on the welcome screen that offers to sign in.
  useEffect(() => {
    if (isAuthenticated && !path && !inviteToken) {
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

  // When user authenticates while on sign-in screen, go back to flow
  useEffect(() => {
    if (isAuthenticated && screenMode === 'sign-in') {
      if (!path) {
        startOnboarding('creator');
      }
      setScreenMode('flow');
    }
  }, [isAuthenticated, screenMode, path, startOnboarding]);

  // Handle invite token on mount. Dec 20 feedback 204: no connection (or a
  // server that didn't answer) is not a dead invite: it says so, with Try again.
  const [inviteLinkProblem, setInviteLinkProblem] = useState<'network' | 'server' | null>(null);
  const stepRef = useRef({ path, step: currentStep, token: linkToken });
  stepRef.current = { path, step: currentStep, token: linkToken };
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
      setIsLoading(false);
      if (result === 'ok') {
        startOnboarding('joiner');
        setScreenMode('flow');
      } else if (result === 'network' || result === 'server') {
        setInviteLinkProblem(result);
      } else {
        setInviteCodeError(
          t('This invite link isn’t valid any more. Ask your band admin for a new one.')
        );
      }
    });
  }, [inviteToken, loadInviteData, startOnboarding]);
  useEffect(() => {
    openInviteLink();
  }, [openInviteLink]);
  // Back online: try the link again by itself.
  useEffect(() => {
    if (inviteLinkProblem !== 'network') return;
    window.addEventListener('online', openInviteLink);
    return () => window.removeEventListener('online', openInviteLink);
  }, [inviteLinkProblem, openInviteLink]);

  const handleBackToWelcome = useCallback(() => {
    resetOnboarding();
    setJoinMyBand(false);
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
    setDeclineError(null);
    setDeclining(true);
    try {
      if (isAuthenticated && invitationId) await declineInvitation(invitationId);
      else if (linkToken) await declineInvitationByToken(linkToken);
    } catch (e) {
      // Already declined, accepted or expired: nothing left to decline.
      if (!(e instanceof InviteError && (e.code === 'invite_not_found' || e.code === 'invite_expired'))) {
        setDeclining(false);
        setDeclineError(
          e instanceof InviteError && e.code === 'network'
            ? e.message
            : t('We couldn’t decline the invite. Try again.')
        );
        return;
      }
    }
    setDeclining(false);
    handleBackToWelcome();
  }, [declining, isAuthenticated, linkToken, handleBackToWelcome]);

  const askToJoin = useCallback(async () => {
    if (!linkToken || askingJoin) return;
    setAskingJoin(true);
    setJoinError(null);
    try {
      const r = await requestJoinWithInvite(linkToken);
      if (r.status === 'member') {
        await finishApprovedJoin();
        if (!gone()) onComplete();
        return;
      }
      if (r.requestId) setJoinRequest({ id: r.requestId, status: 'pending' });
    } catch (e) {
      setJoinError(e instanceof Error && e.name === 'InviteError' ? e.message : t('We couldn’t send your request. Try again.'));
    } finally {
      setAskingJoin(false);
    }
  }, [linkToken, askingJoin, finishApprovedJoin, onComplete, gone]);

  const checkJoinRequest = useCallback(async (quiet = false) => {
    if (!joinRequest || joinRequest.status !== 'pending') return;
    if (!quiet) setCheckingJoin(true);
    try {
      const status = await joinRequestStatus(joinRequest.id);
      if (status === 'approved') {
        await finishApprovedJoin();
        if (!gone()) onComplete();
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
  }, [joinRequest, finishApprovedJoin, onComplete, gone]);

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
        await completeOnboarding();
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
      return;
    }
    if (gone()) {
      completingRef.current = false;
      setCompleting(false);
      return;
    }
    onComplete();
  }, [completeOnboarding, onComplete, path, inviteData, lookupEmail, user?.email, gone]);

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
      startOnboarding('joiner');
      setScreenMode('flow');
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
    // …or a modal in AddSongs (custom song, import)
    if (closeAddSongsModalRef.current && closeAddSongsModalRef.current()) {
      return true;
    }

    const s = backNavStateRef.current;

    // "Join my band" -> "What brings you here?"
    if (s.joinMyBand) {
      setJoinMyBand(false);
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

    // 5. Flow navigation: CREATOR PATH
    if (s.path === 'creator') {
      // Step 0: Account creation (if not authenticated)
      // Step 1: Intent selector
      if (!s.isAuthenticated || s.currentStep <= 1) {
        handleBackToWelcome();
        return true;
      }
      // Step 2: Band creation -> back to Intent selector (step 1)
      if (s.currentStep === 2) {
        goToStep(1);
        return true;
      }
      // Step 3: Profile setup -> back to Band creation (step 2)
      if (s.currentStep === 3) {
        goToStep(2);
        return true;
      }
      // Step 4: Invite members -> back to Profile setup (step 3)
      if (s.currentStep === 4) {
        goToStep(3);
        return true;
      }
      // Step 5: Add songs -> back to Invite members (step 4)
      if (s.currentStep === 5) {
        goToStep(4);
        return true;
      }
      // Step 6: Completion screen -> back to Add songs (step 5)
      if (s.currentStep === 6) {
        goToStep(5);
        return true;
      }
    }

    // 6. Flow navigation: SOLO PATH
    if (s.path === 'solo') {
      // Step 1: Profile setup -> return to Intent selector in creator path
      if (s.currentStep <= 1) {
        startOnboarding('creator');
        goToStep(1);
        return true;
      }
      // Step 2: Completion -> back to Profile setup (step 1)
      if (s.currentStep === 2) {
        goToStep(1);
        return true;
      }
    }

    // 7. Flow navigation: JOINER PATH
    if (s.path === 'joiner') {
      if (s.currentStep === 0) {
        if (s.inviteData) {
          handleBackToWelcome();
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
  }, [handleBackToWelcome, goToStep, startOnboarding]);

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
    const arm = () => window.history.pushState({ ...(window.history.state || {}), bwBack: true }, '');
    if (!window.history.state?.bwBack) arm();
    const onPop = () => {
      if (handleBackRef.current()) arm();
      else window.history.back();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // iPhone Duo, open: BRAND page on the left (with the named steps during
  // onboarding), the screen on the right (Figma "Duo · 01").
  const brand =
    screenMode === 'flow' && (path === 'creator' || path === 'solo')
      ? brandPlan(path, flowScreen(path, isAuthenticated, currentStep))
      : undefined;
  const duo = (node: React.ReactNode) => (
    <DuoAuthLayout
      plan={brand}
      screenKey={`${screenMode}-${path}-${currentStep}-${joinerSubStep}-${isAuthenticated}-${joinMyBand}`}
    >
      {node}
    </DuoAuthLayout>
  );

  // The one render before the sign-up link's form (never painted).
  if (signUpFromLink) {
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
        onBack={() => setScreenMode('welcome')}
        onSuccess={() => {
          // Auth state change will be handled by the useEffect above
        }}
        onForgotPassword={(typed) => {
          setForgotFrom('sign-in');
          setForgotEmail(typed ?? '');
          setScreenMode('forgot-password');
        }}
        onCreateAccount={() => {
          startOnboarding('creator');
          setScreenMode('flow');
        }}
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
              className="fixed left-1/2 -translate-x-1/2 z-[250] px-4 py-2 rounded-full text-xs font-semibold text-white/95 bg-black/65 dark:bg-zinc-900/75 backdrop-blur-md border border-white/10 shadow-lg text-center whitespace-nowrap pointer-events-none select-none max-w-[85vw]"
              style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
            >
              {exitToast}
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  // ─── CREATOR FLOW ───

  if (path === 'creator') {
    const renderCreatorStep = () => {
      // Step 0: Not yet authenticated -> show account creation
      if (!isAuthenticated) {
        return (
          <AccountCreation
            key="account"
            onBack={handleBackToWelcome}
            onComplete={() => goToStep(1)}
            prefilledEmail={lookupEmail || undefined}
            onSignIn={() => setScreenMode('sign-in')}
          />
        );
      }

      // "Join my band": paste the invite, or wait for one to this email.
      if (currentStep <= 1 && joinMyBand) {
        return (
          <JoinMyBand
            key="join-my-band"
            onBack={() => setJoinMyBand(false)}
            loading={inviteCodeLoading}
            error={inviteCodeError}
            onSubmitCode={(code) => {
              void handleInviteCodeSubmit(code).then((ok) => {
                // The invite is shown (joiner path); Back from it returns to Welcome.
                if (!ok) return;
                setJoinMyBand(false);
                // A band made here before (Back from "Tell us about you"): the empty band goes.
                if (onboardingBandId) void discardOnboardingBand();
              });
            }}
            onJoined={joined}
          />
        );
      }

      // Step 0 or 1: Authenticated intent selector
      if (currentStep <= 1) {
        return (
          <>
            <IntentSelector
              key="intent"
              onSelectSolo={() => {
                // Back from "Name your band" after it was made: the band goes, after asking.
                if (onboardingBandId) {
                  setRemoveError(null);
                  setConfirmSolo('solo');
                  return;
                }
                goSolo();
              }}
              onSelectBand={() => goToStep(2)}
              onSelectJoin={() => {
                setInviteCodeError(null);
                if (onboardingBandId) {
                  setRemoveError(null);
                  setConfirmSolo('join');
                  return;
                }
                setJoinMyBand(true);
              }}
              onBack={handleBackToWelcome}
            />
            <ConfirmSheet
              open={!!confirmSolo}
              title={t('Remove {band}?', { band: onboardingBandData?.name || t('the band') })}
              body={confirmSolo && (() => {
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
                const next = confirmSolo;
                setRemoving(true);
                setRemoveError(null);
                void discardOnboardingBand().then((ok) => {
                  setRemoving(false);
                  if (!ok) {
                    // Review L6: the band stayed on the server: say so, nothing moves on.
                    setRemoveError(t('We couldn’t remove {band}. Check your connection and try again.', { band: onboardingBandData?.name || t('the band') }));
                    return;
                  }
                  setConfirmSolo(false);
                  if (gone()) return;
                  if (next === 'join') setJoinMyBand(true);
                  else goSolo();
                });
              }}
              onCancel={() => {
                // Re-review N3: while the band is being removed, the sheet waits for the answer.
                if (removing) return;
                setConfirmSolo(false);
                setRemoveError(null);
              }}
            />
            {/* Signed in with an invite already waiting (sent to this email) */}
            <PendingInvitesPrompt userId={user?.id} onJoined={joined} />
          </>
        );
      }

      switch (currentStep) {
        case 2:
          return <BandCreation key="band" onBack={() => goToStep(1)} onComplete={() => goToStep(3)} />;
        case 3:
          return <ProfileSetup key="profile" onBack={() => goToStep(2)} onComplete={() => goToStep(4)} />;
        case 4:
          return <InviteMembers key="invite" onBack={() => goToStep(3)} onComplete={() => goToStep(5)} />;
        case 5:
          return (
            <AddSongs
              key="songs"
              onBack={() => goToStep(4)}
              onComplete={() => goToStep(6)}
              closeModalRef={closeAddSongsModalRef}
            />
          );
        case 6:
          return <CompletionScreen key="complete" onComplete={handleComplete} loading={completing} error={completeError} />;
        default:
          return null;
      }
    };

    return duo(
      <AnimatePresence mode="wait">
        <motion.div
          key={`creator-${currentStep}-${isAuthenticated}-${joinMyBand}`}
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -50 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          className="min-h-screen"
        >
          {renderCreatorStep()}
        </motion.div>
      </AnimatePresence>
    );
  }

  // ─── SOLO FLOW ───

  if (path === 'solo') {
    const renderSoloStep = () => {
      if (!isAuthenticated) {
        return (
          <AccountCreation
            key="solo-account"
            onBack={handleBackToWelcome}
            onComplete={() => goToStep(1)}
            onSignIn={() => setScreenMode('sign-in')}
          />
        );
      }

      // Step 1: Profile setup for solo artist
      if (currentStep <= 1) {
        return (
          <ProfileSetup
            key="solo-profile"
            onBack={() => {
              startOnboarding('creator');
              goToStep(1);
            }}
            onComplete={() => goToStep(2)}
          />
        );
      }

      // Step 2: Completion
      return <CompletionScreen key="solo-complete" onComplete={handleComplete} loading={completing} error={completeError} />;
    };

    return duo(
      <AnimatePresence mode="wait">
        <motion.div
          key={`solo-${currentStep}-${isAuthenticated}`}
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -50 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          className="min-h-screen"
        >
          {renderSoloStep()}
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
    const handleAcceptInvite = () => goToStep(1);

    // Signed in with the invited address, the pending invite shows on
    // "What brings you here?" (PendingInvitesPrompt).
    const openAsCreator = () => {
      resetOnboarding();
      startOnboarding('creator');
      setScreenMode('flow');
    };

    const renderJoinerStep = () => {
      if (currentStep === 0) {
        if (inviteData) {
          return (
            <JoinerInviteLanding
              key="invite-landing-token"
              inviteData={inviteData}
              onAccept={handleAcceptInvite}
              onDecline={() => void handleDeclineInvite(inviteData.id)}
              onBack={handleBackToWelcome}
              declining={declining}
              declineError={declineError}
            />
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
            onSignIn={() => setScreenMode('sign-in')}
          />
        );
      }

      // Step 1 or 2: Profile setup
      if (currentStep === 1 || currentStep === 2) {
        return (
          <ProfileSetup
            key="joiner-profile"
            onBack={() => goToStep(0)}
            onComplete={() => goToStep(3)}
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
            className="fixed left-1/2 -translate-x-1/2 z-[250] px-4 py-2 rounded-full text-xs font-semibold text-white/95 bg-black/65 dark:bg-zinc-900/75 backdrop-blur-md border border-white/10 shadow-lg text-center whitespace-nowrap pointer-events-none select-none max-w-[85vw]"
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
