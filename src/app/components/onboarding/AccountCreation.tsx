import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  GoogleBrandIcon,
  AppleBrandIcon,
} from '@/app/components/icons';
import { useAuth } from '@/lib/AuthContext';
import { Capacitor } from '@capacitor/core';
import { authErrorKind, authErrorMessage } from '@/lib/authErrors';
import { useOnboarding } from '@/lib/OnboardingContext';
import { FormError, Kicker, OrDivider, PillButton, PillField } from '@/app/components/bw/Form';
import { WizardTop, wizardStep, CLOCK_CLEAR_END } from './OnboardingChrome';
import { ConfirmEmailCode } from './ConfirmEmailCode';
import { loadPendingSignup } from '@/lib/pendingSignup';
import { AcceptTerms } from './AcceptTerms';
import { useT } from '@/lib/i18n';

/** As the server asks, and as on Set new password. */
const MIN_LENGTH = 8;

interface AccountCreationProps {
  onBack: () => void;
  onComplete: () => void;
  prefilledEmail?: string;
  /** Joining with an existing account and a wrong password: "Forgot password?". */
  onForgotPassword?: (email?: string) => void;
  /** "Check your email", confirmed through the email's link instead of its code → "I’ve confirmed it: sign in". */
  onSignIn?: (email?: string) => void;
  /** Joining, for somebody whose account has another address than the invited one: the sign-in form, the invite kept. */
  onOtherAccount?: () => void;
}

export const AccountCreation: React.FC<AccountCreationProps> = ({
  onBack,
  onComplete,
  prefilledEmail,
  onForgotPassword,
  onSignIn,
  onOtherAccount,
}) => {
  const t = useT();
  const { signIn, signUp, signInWithGoogle, signInWithApple, authError, clearAuthError } = useAuth();
  const { setAccountData, path, inviteToken, bandLink } = useOnboarding();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /** The phone closed the app while the code was awaited: straight to its page again. */
  const [waiting] = useState(() => {
    const entry = loadPendingSignup();
    return entry?.from === 'sign-up' ? entry.email : null;
  });
  const [email, setEmail] = useState(waiting ?? (prefilledEmail || ''));
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  /** Email confirmation is on: the account exists once this address is confirmed. */
  const [confirmEmail, setConfirmEmail] = useState<string | null>(waiting);
  /** Joining with an address that already has an account, and the password didn't match. */
  const [wrongPassword, setWrongPassword] = useState(false);
  /** Creating an account for an address that has one: "Sign in" is under the message, with the address. */
  const [registered, setRegistered] = useState(false);
  /** What is missing, said under its own field (the browser had its own bubble for it, in its own words). */
  const [missing, setMissing] = useState<{ name?: string; email?: string; password?: string }>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // A sign-in that came back to the app and failed (Google / Apple, expired link).
  useEffect(() => {
    if (!authError) return;
    setError(authError);
    setLoading(false);
    clearAuthError();
  }, [authError, clearAuthError]);

  const isJoiner = path === 'joiner';
  const isEmailReadonly = isJoiner && !!prefilledEmail;

  const handleOAuthGoogle = async () => {
    setLoading(true);
    setError(null);
    const { error } = await signInWithGoogle();
    if (!mountedRef.current) return;
    if (error) setError(authErrorMessage(error));
    // Native: the in-app browser is open now; closing it must not leave the
    // buttons disabled (web: the page redirects).
    if (error || Capacitor.isNativePlatform()) setLoading(false);
  };

  const handleOAuthApple = async () => {
    setLoading(true);
    setError(null);
    const { error } = await signInWithApple();
    if (!mountedRef.current) return;
    if (error) setError(authErrorMessage(error));
    if (error || Capacitor.isNativePlatform()) setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setWrongPassword(false);
    setRegistered(false);
    const left = {
      ...(!isJoiner && !fullName.trim() && { name: t('Enter your name.') }),
      ...(!/^\S+@\S+$/.test(email.trim()) && { email: t('Enter a valid email address.') }),
      ...(password.length < MIN_LENGTH && { password: t('Use at least {count} characters.', { count: MIN_LENGTH }) }),
    };
    setMissing(left);
    // The first one to fill in is where the keyboard goes, and the page with it.
    const first = left.name ? nameRef : left.email ? emailRef : left.password ? passwordRef : null;
    if (first) {
      first.current?.focus();
      return;
    }
    setLoading(true);

    try {
      if (isJoiner) {
        const { error: signInError } = await signIn(email, password);
        if (signInError) {
          // Supabase answers "invalid credentials" both for a new address and
          // for a wrong password: only then try to create the account.
          if (authErrorKind(signInError) !== 'invalid_credentials') {
            if (!mountedRef.current) return;
            setError(authErrorMessage(signInError));
            setLoading(false);
            return;
          }
          const { error: signUpError, session, existing } = await signUp(email, password, {
            full_name: fullName,
          });
          if (!mountedRef.current) return;
          if (existing || authErrorKind(signUpError) === 'already_registered') {
            // The account exists: the password was wrong.
            setWrongPassword(true);
            setError(t('Wrong password for {email}.', { email }));
            setLoading(false);
            return;
          }
          if (signUpError) {
            setError(authErrorMessage(signUpError));
            setLoading(false);
            return;
          }
          if (!session) {
            setConfirmEmail(email.trim());
            setLoading(false);
            return;
          }
        }
      } else {
        const { error, session, existing } = await signUp(email, password, { full_name: fullName });
        if (!mountedRef.current) return;
        if (error || existing) {
          setRegistered(!!existing || authErrorKind(error) === 'already_registered');
          setError(existing ? t('This email is already registered. Try signing in.') : authErrorMessage(error));
          setLoading(false);
          return;
        }
        if (!session) {
          setConfirmEmail(email.trim());
          setLoading(false);
          return;
        }
      }

      // The session is all the next steps need: the password stays in this form.
      setAccountData({
        email,
        authMethod: 'email',
      });

      setSuccess(t('Account created!'));
      setTimeout(() => {
        if (mountedRef.current) onComplete();
      }, 600);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(authErrorMessage(err));
      setLoading(false);
    }
  };

  const { step, total } = wizardStep(path, 'account');

  // Email confirmation on: no session until the code from the email is typed
  // here (or its link is opened). The right code signs the person in, and the
  // onboarding goes on as after a sign-up that needs no confirmation.
  if (confirmEmail) {
    return (
      <ConfirmEmailCode
        email={confirmEmail}
        from="sign-up"
        keep={bandLink?.token ? { path, invite: bandLink.token, link: true } : { path, invite: inviteToken ?? null }}
        step={step}
        total={total}
        onBack={() => { setConfirmEmail(null); setError(null); }}
        onVerified={() => {
          setAccountData({ email, authMethod: 'email' });
          onComplete();
        }}
        onSignIn={onSignIn ? () => onSignIn(email.trim()) : undefined}
        // The phone app came back from the email's link with an error (effect above).
        linkError={error}
        onLinkErrorShown={() => setError(null)}
      />
    );
  }

  // AuthScreen's layout, split in two blocks so the Duo in Laptop pose can
  // use the full-screen form layout (`.bw-fold-form`, as Sign in does): the
  // title and Google / Apple hold the Display, the email form starts on the
  // Deck, so no field or Show password lies across the fold. Elsewhere it
  // looks the same.
  return (
    <div className="bw-auth-screen bw-fold-form min-h-[100dvh] bg-background text-foreground flex flex-col">
      <div className="shrink-0" style={{ paddingTop: 'var(--safe-top)' }}>
        <div className="h-14 shrink-0 flex items-center px-4 bw-status-clear">
          <WizardTop onBack={onBack} step={step} total={total} />
        </div>
        <div className="flex flex-col px-4 pt-2 gap-5">
          <Kicker overline={t('Account')} title={bandLink ? t('Join {band}', { band: bandLink.bandName }) : isJoiner ? t('Join a band') : t('Create account')} className={CLOCK_CLEAR_END} />
          <p className="text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground -mt-1">
            {bandLink ? t('Already on BandWith? Sign in with the same email.') : isJoiner ? t('One step to join the crew.') : t('Your account first. Then start a band or join yours.')}
          </p>

          {/* OAuth */}
          <div className="grid grid-cols-2 gap-3">
            <PillButton
              variant="white"
              size="md"
              onClick={handleOAuthGoogle}
              disabled={loading}
              icon={<GoogleBrandIcon size={18} className="shrink-0" />}
            >
              Google
            </PillButton>
            <PillButton
              variant="white"
              size="md"
              onClick={handleOAuthApple}
              disabled={loading}
              icon={<AppleBrandIcon size={18} className="shrink-0" />}
            >
              Apple
            </PillButton>
          </div>
          {/* UX audit E-14: Google and Apple accept any address (Apple can hide it): say which one the invite needs. */}
          {isEmailReadonly && (
            <p className="bw-body-sm text-muted-foreground -mt-2">
              {t('Your invite is for {email}. Use Google or Apple only if they use this address.', { email: prefilledEmail })}
            </p>
          )}
        </div>
      </div>
      <div className="flex-1 flex flex-col px-4 pt-5 pb-6 gap-5">
        <OrDivider label={t('or with email')} />

        {/* Form (submitted by the pinned footer CTA via form="account-creation-form") */}
        <form id="account-creation-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <AnimatePresence initial={false}>
            {error && (
              <motion.div
                key="account-error"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                <FormError>{error}</FormError>
                {registered && onSignIn && (
                  <PillButton variant="outline" size="md" onClick={() => onSignIn(email.trim())} className="mt-3">
                    {t('Sign in')}
                  </PillButton>
                )}
                {wrongPassword && onForgotPassword && (
                  <PillButton variant="ghost" size="sm" fullWidth={false} onClick={() => onForgotPassword(email.trim())} className="mt-2 -mx-3 text-muted-foreground">
                    {t('Forgot password?')}
                  </PillButton>
                )}
              </motion.div>
            )}
            {success && (
              <motion.div
                key="account-success"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                <div role="status" className="flex items-center gap-3 p-4 rounded-[20px] border-2 border-success text-success">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <p className="text-[14px] leading-[1.4] font-medium">{success}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {!isJoiner && (
            <PillField
              ref={nameRef}
              label={t('Full name')}
              type="text"
              value={fullName}
              error={missing.name}
              onChange={(e) => {
                setFullName(e.target.value);
                setMissing((m) => ({ ...m, name: undefined }));
              }}
              placeholder={t('Your name')}
              autoComplete="name"
              autoCapitalize="words"
              icon={<User className="w-5 h-5" strokeWidth={1.75} />}
              required
            />
          )}

          <PillField
            ref={emailRef}
            label={t('Email')}
            type="email"
            value={email}
            error={missing.email}
            onChange={(e) => {
              setEmail(e.target.value);
              setMissing((m) => ({ ...m, email: undefined }));
            }}
            placeholder="you@email.com"
            autoComplete="email"
            autoCapitalize="none"
            inputMode="email"
            readOnly={isEmailReadonly}
            className={isEmailReadonly ? 'opacity-50' : undefined}
            icon={<Mail className="w-5 h-5" strokeWidth={1.75} />}
            required
          />

          <PillField
            ref={passwordRef}
            label={t('Password')}
            type={showPassword ? 'text' : 'password'}
            value={password}
            error={missing.password}
            onChange={(e) => {
              setPassword(e.target.value);
              setMissing((m) => ({ ...m, password: undefined }));
            }}
            placeholder={t('Password')}
            autoComplete={isJoiner ? 'current-password' : 'new-password'}
            icon={<Lock className="w-5 h-5" strokeWidth={1.75} />}
            hint={t('Min 8 characters')}
            required
            minLength={MIN_LENGTH}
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
        </form>
        {/* 2-A2: Continue makes an account for the invited address, a second one for whoever already has theirs. */}
        {isEmailReadonly && onOtherAccount && (
          <div className="flex flex-col gap-3">
            <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
              {t('Continue signs you in as {email}, or makes a new account for it.', { email: prefilledEmail })}
            </p>
            <div className="flex flex-col gap-1">
              <p className="bw-label-md">{t('Already on BandWith with another email?')}</p>
              <p className="bw-body-sm text-muted-foreground">
                {t('Sign in with that one. The invite stays, and the band is asked to let that account in.')}
              </p>
            </div>
            <PillButton variant="outline" size="md" onClick={onOtherAccount} disabled={loading}>
              {t('Sign in')}
            </PillButton>
          </div>
        )}
      </div>
      <div className="shrink-0 px-4 pt-3 flex flex-col gap-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <PillButton
            type="submit"
            form="account-creation-form"
            loading={loading}
            icon={<ArrowRight className="w-5 h-5" />}
          >
            {t('Continue')}
          </PillButton>
          <AcceptTerms />
      </div>
    </div>
  );
};

export default AccountCreation;
