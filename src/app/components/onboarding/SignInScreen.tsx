import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Fingerprint,
  ScanFace,
  GoogleBrandIcon,
  AppleBrandIcon,
} from '@/app/components/icons';
import { useAuth } from '@/lib/AuthContext';
import { supabase } from '@/lib/supabase';
import { Capacitor } from '@capacitor/core';
import { authErrorMessage, authErrorKind } from '@/lib/authErrors';
import { leaveQuickSignInOffer } from '@/lib/quickSignInOffer';
import { ConfirmEmailCode, type KeepWithCode } from './ConfirmEmailCode';
import { loadPendingSignup } from '@/lib/pendingSignup';
import { AcceptTerms } from './AcceptTerms';
import { quickSignInDeclined } from '@/lib/quickSignInPrompt';
import { BackButton, FormError, Kicker, OrDivider, PillButton, PillField } from '@/app/components/bw/Form';
import { CLOCK_CLEAR_END } from './OnboardingChrome';
import type { BiometricStatus } from '@/lib/services/biometric';
import { useT } from '@/lib/i18n';

interface SignInScreenProps {
  onBack: () => void;
  onSuccess: () => void;
  onForgotPassword: (email?: string) => void;
  /** "New here? Create an account" */
  onCreateAccount?: () => void;
  /** An invite being joined: kept with the code's page if the phone closes the app. */
  keepWithCode?: KeepWithCode;
  /** Why they are here, over the form ("This invite was already used. Sign in to open …"). */
  note?: string | null;
  /** The address typed on "Create account", when it has an account already. */
  initialEmail?: string;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  onBack,
  onSuccess,
  onForgotPassword,
  onCreateAccount,
  keepWithCode,
  note,
  initialEmail,
}) => {
  const t = useT();
  const { signIn, signInWithGoogle, signInWithApple, isAuthenticated, authError, clearAuthError } = useAuth();

  /** The phone closed the app while the code was awaited: straight to its page again. */
  const [waiting] = useState(() => {
    const entry = loadPendingSignup();
    return entry?.from === 'sign-in' ? entry.email : null;
  });
  const [email, setEmail] = useState(waiting ?? initialEmail ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Wrong email or password: the hint for people who signed up with Google or Apple (E-16). */
  const [oauthHint, setOauthHint] = useState(false);
  /** The address is not confirmed yet: its 6-digit code is asked here (E-13). */
  const [confirmEmail, setConfirmEmail] = useState<string | null>(waiting);

  // A sign-in that came back to the app and failed (expired link, Google /
  // Apple cancelled): say it here.
  useEffect(() => {
    if (!authError) return;
    setError(authError);
    setLoading(false);
    clearAuthError();
  }, [authError, clearAuthError]);

  // Biometric state — module loaded lazily to avoid native plugin in entry chunk
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus | null>(null);
  const biometricModuleRef = useRef<typeof import('@/lib/services/biometric') | null>(null);
  const mountedRef = useRef(true);
  const onSuccessRef = useRef(onSuccess);

  useEffect(() => {
    mountedRef.current = true;
    onSuccessRef.current = onSuccess;
    return () => { mountedRef.current = false; };
  }, [onSuccess]);

  // Load biometric module on mount
  useEffect(() => {
    (async () => {
      try {
        const bioModule = await import('@/lib/services/biometric');
        biometricModuleRef.current = bioModule;
        const status = await bioModule.checkBiometricAvailability({ allowWebTest: import.meta.env.DEV });
        if (mountedRef.current) {
          setBiometricStatus(status);
        }
      } catch (err) {
        console.log('[SignIn] Biometric check failed:', err);
      }
    })();
  }, []);

  // Watch for OAuth completing via deep link
  useEffect(() => {
    if (isAuthenticated) {
      onSuccessRef.current();
    }
  }, [isAuthenticated]);

  // ── Biometric login (when credentials already saved) ──
  const handleBiometricLogin = async (mod?: typeof import('@/lib/services/biometric')) => {
    const bioModule = mod || biometricModuleRef.current;
    if (!bioModule) return;

    setLoading(true);
    setError(null);

    try {
      const quick = await bioModule.getQuickSignIn(undefined, { allowWebTest: import.meta.env.DEV });
      if (!mountedRef.current) return;
      if (!quick) {
        setLoading(false);
        return;
      }
      const forget = async (message: string) => {
        await bioModule.deleteBiometricCredentials();
        if (!mountedRef.current) return;
        setBiometricStatus((prev) => (prev ? { ...prev, hasCredentials: false, email: undefined } : prev));
        setError(message);
        setLoading(false);
      };
      if (quick.kind === 'session') {
        // Resume the account's session from its refresh token.
        const { data, error } = await supabase.auth.refreshSession({ refresh_token: quick.refreshToken });
        if (!mountedRef.current) return;
        if (error || !data.session) {
          await forget(t('Quick sign-in expired. Sign in with your password once to turn it back on.'));
          return;
        }
        await bioModule.updateStoredSession(data.session);
        onSuccess();
        return;
      }
      // Older build: a saved password. Use it once, then keep the token instead.
      const { error } = await signIn(quick.email, quick.password);
      if (!mountedRef.current) return;
      if (error) {
        if (/invalid login credentials/i.test(error.message)) {
          await forget(t('Your password changed. Sign in with it once to turn quick sign-in back on.'));
          return;
        }
        setError(authErrorMessage(error));
        setLoading(false);
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      await bioModule.updateStoredSession(session);
      onSuccess();
    } catch {
      if (!mountedRef.current) return;
      setError(t('{name} didn’t work. Try again or use your password.', { name: getBiometryDisplayName(biometricStatus?.biometryType) }));
      setLoading(false);
    }
  };

  /** A failed password sign-in, said the way the person can act on it. */
  const showSignInError = (err: unknown, mail: string) => {
    if (authErrorKind(err) === 'email_not_confirmed') {
      // E-13: the email carries a code, not a link: ask for it here.
      setConfirmEmail(mail.trim());
      setError(null);
      setOauthHint(false);
      return;
    }
    setError(authErrorMessage(err));
    setOauthHint(authErrorKind(err) === 'invalid_credentials');
  };

  /**
   * Password sign-in. Quick sign-in is offered AFTER it worked (E-17): the
   * signed-in app asks, from a note left here (QuickSignInOffer).
   */
  const signInWithPassword = async (mail: string, pass: string) => {
    setLoading(true);
    setError(null);
    setOauthHint(false);

    try {
      const { error } = await signIn(mail, pass);
      if (!mountedRef.current) return;
      if (error) {
        showSignInError(error, mail);
        setLoading(false);
        return;
      }
      const typed = mail.trim().toLowerCase();
      const bio = biometricStatus;
      if (
        bio?.isAvailable &&
        !quickSignInDeclined(typed) &&
        (!bio.hasCredentials || (bio.email && bio.email !== typed))
      ) {
        leaveQuickSignInOffer({ email: typed, replacing: bio.hasCredentials && bio.email ? bio.email : undefined });
      }
      onSuccess();
    } catch (err) {
      if (!mountedRef.current) return;
      showSignInError(err, mail);
      setLoading(false);
    }
  };

  const handleOAuthGoogle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);
    setError(null);
    const { error } = await signInWithGoogle();
    if (!mountedRef.current) return;
    if (error) {
      setError(authErrorMessage(error));
    }
    setLoading(false);
  };

  const handleOAuthApple = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);
    setError(null);
    const { error } = await signInWithApple();
    if (!mountedRef.current) return;
    if (error) setError(authErrorMessage(error));
    // Native: the in-app browser is open now. If it is closed without
    // signing in, the buttons must work again (web: the page redirects).
    if (error || Capacitor.isNativePlatform()) setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent | React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!email || !password) {
      setError(t('Please enter email and password'));
      return;
    }

    setError(null);
    await signInWithPassword(email, password);
  };

  const getBiometryDisplayName = (type?: string) => {
    switch (type) {
      case 'faceId': return 'Face ID';
      case 'touchId': return 'Touch ID';
      case 'fingerprint': return t('Fingerprint');
      case 'iris': return t('Iris');
      default: return t('Biometric');
    }
  };

  const canUseBiometric = !!(biometricStatus?.isAvailable && biometricStatus.hasCredentials);
  const biometryName = getBiometryDisplayName(biometricStatus?.biometryType);
  const BiometryIcon = biometricStatus?.biometryType === 'faceId' ? ScanFace : Fingerprint;

  // AuthScreen's layout, split in two blocks so the Duo in Laptop pose can
  // use the full-screen form layout (`.bw-fold-form`): the title and the
  // Google / Apple buttons hold the Display, the email form starts on the
  // Deck, so no field lies across the fold. Elsewhere it looks the same.
  // E-13: signed up but never typed the code: confirm here, then signed in.
  if (confirmEmail) {
    return (
      <ConfirmEmailCode
        email={confirmEmail}
        from="sign-in"
        keep={keepWithCode}
        codeSentEarlier
        onBack={() => {
          setConfirmEmail(null);
          setLoading(false);
        }}
        onVerified={() => onSuccess()}
      />
    );
  }

  const enter = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35 } };
  return (
    <div className="bw-auth-screen bw-fold-form min-h-[100dvh] bg-background text-foreground flex flex-col">
      <div className="shrink-0" style={{ paddingTop: 'var(--safe-top)' }}>
        <div className="h-14 shrink-0 flex items-center px-4 bw-status-clear">
          <BackButton onClick={onBack} className="bw-lone-back" />
        </div>
        <motion.div className="flex flex-col gap-5 px-4 pt-4" {...enter}>
        <Kicker overline={t('Welcome back')} title={t('Sign in')} className={CLOCK_CLEAR_END} />
        {note && <p role="status" className="bw-body-md text-muted-foreground -mt-1 [overflow-wrap:anywhere]">{note}</p>}

        {/* Closed iPhone Duo, upright: the clock block reaches down beside the title, and Google starts under it. */}
        <div className="flex flex-col gap-3 [[data-bw-posture=closed][data-bw-status-edge=right]_&]:pt-6">
          <PillButton
            variant="white"
            onClick={handleOAuthGoogle}
            disabled={loading}
            icon={<GoogleBrandIcon className="w-5 h-5" />}
          >
            {t('Continue with Google')}
          </PillButton>
          <PillButton
            variant="white"
            onClick={handleOAuthApple}
            disabled={loading}
            icon={<AppleBrandIcon className="w-5 h-5" />}
          >
            {t('Continue with Apple')}
          </PillButton>
          {/* A first time with Google or Apple makes the account here too. */}
          <AcceptTerms />
        </div>
        </motion.div>
      </div>

      <div className="flex-1 flex flex-col px-4 pt-5 pb-6 [[data-bw-posture=closed][data-bw-status-edge=right]_&]:pb-2">
      {/* With the keyboard up a field comes to rest over the middle: Sign in is under it (keyboardInsets.ts centres it). */}
      <motion.form id="sign-in-form" className="flex flex-col gap-5 [html[data-keyboard=open]_&_input]:scroll-mb-12" onSubmit={handleSubmit} noValidate {...enter}>
        <OrDivider />

        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              <FormError>{error}</FormError>
              {oauthHint && (
                <p className="bw-body-sm text-muted-foreground mt-2">
                  {t('Signed up with Google or Apple? Use that button above. Or reset your password.')}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <PillField
          label={t('Email')}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourband.com"
          icon={<Mail className="w-5 h-5" strokeWidth={1.75} />}
        />
        <PillField
          label={t('Password')}
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t('Your password')}
          icon={<Lock className="w-5 h-5" strokeWidth={1.75} />}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t('Hide password') : t('Show password')}
              className="-m-2 p-2 text-muted-foreground"
            >
              {showPassword ? <EyeOff className="w-5 h-5" strokeWidth={1.75} /> : <Eye className="w-5 h-5" strokeWidth={1.75} />}
            </button>
          }
        />

        <div className="flex items-center justify-end -mx-3">
          <PillButton variant="ghost" size="sm" fullWidth={false} onClick={() => onForgotPassword(email.trim())} className="text-muted-foreground">
            {t('Forgot password?')}
          </PillButton>
        </div>
      </motion.form>
      </div>
      {/* At the foot of the page, as on Create account. With the keyboard up only Sign in stays, right above it, and no taller than it must be: on a phone on its side it covered the field. */}
      <div className="shrink-0 px-4 pt-3 pb-[calc(var(--safe-bottom)+16px)] [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:py-2 flex flex-col gap-3 bg-background [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:sticky [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:bottom-0 [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:z-10 [html[data-keyboard=open]_&>:not([type=submit])]:hidden">
        {/* Full-size biometric sign-in, as easy to hit as the main button. */}
        {canUseBiometric && (
          <PillButton
            variant="outline"
            onClick={() => handleBiometricLogin()}
            disabled={loading}
            icon={<BiometryIcon className="w-6 h-6" strokeWidth={1.75} />}
          >
            {t('Use {name}', { name: biometryName })}
          </PillButton>
        )}
        {canUseBiometric && biometricStatus?.email && (
          <p className="bw-body-sm text-muted-foreground -mt-1 text-center break-all">{biometricStatus.email}</p>
        )}
        <PillButton
          type="submit"
          form="sign-in-form"
          loading={loading}
          disabled={!email || !password}
          icon={<ArrowRight className="w-5 h-5" />}
        >
          {t('Sign in')}
        </PillButton>
        {onCreateAccount && (
          <p className="bw-body-sm text-muted-foreground">
            {t('New here?')}{' '}
            <button type="button" onClick={onCreateAccount} className="underline underline-offset-4 text-foreground">
              {t('Create an account')}
            </button>
          </p>
        )}
      </div>
    </div>
  );
};

export default SignInScreen;
