import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { onSplashGone, splashGone, splashHold, splashPark, whenSplashStill } from '@/lib/splash';
import { setStatusBarTone } from '@/lib/systemBars';
import { Fingerprint, ScanFace, Lock, Eye, EyeOff, LogOut } from '@/app/components/icons';
import { BrandMark } from '@/app/components/bw/BrandMark';
import { FormError, PillButton, PillField } from '@/app/components/bw/Form';
import './app-lock.css';
import { useAuth } from '@/lib/AuthContext';
import { supabase } from '@/lib/supabase';
import { authenticateDevice, getDeviceAuthInfo, type DeviceAuthInfo } from '@/lib/appLock';
import { useOnline } from '@/app/components/event/useLivePack';
import { useT } from '@/lib/i18n';
import { authErrorKind, authErrorMessage } from '@/lib/authErrors';

interface AppLockScreenProps {
  /** Called once the owner proved it's them. */
  onUnlock: () => void;
}

/** The logo's side when this screen draws it itself (app-lock.css sizes its place). */
const MARK = 112;

/**
 * Shown on a cold start with a saved session (see src/lib/appLock.ts).
 * Nothing of the app is mounted behind it. Ways in: Face ID / Touch ID /
 * fingerprint with the device passcode as the system's own fallback, the
 * account password, or signing out (which needs a full sign-in to get back).
 *
 * It is the still logo of the launch splash (index.html): the system check comes
 * over it by itself, and a yes opens the app from there, with no page in between.
 * Only a check that didn't go through shows the choices, and the logo moves up
 * for them. Black in both themes, like the splash.
 */
export const AppLockScreen: React.FC<AppLockScreenProps> = ({ onUnlock }) => {
  const t = useT();
  const { user, signOut } = useAuth();
  const online = useOnline();
  const [info, setInfo] = useState<DeviceAuthInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [revealPassword, setRevealPassword] = useState(false);
  const [checkingPassword, setCheckingPassword] = useState(false);
  const autoPrompted = useRef(false);
  /** The system said it can't ask, although the check thought it could: don't ask again by itself. */
  const refused = useRef(false);
  const mounted = useRef(true);
  /** The system's own check has answered at least once, and not with a yes. */
  const [asked, setAsked] = useState(false);
  const [splashOn, setSplashOn] = useState(() => !splashGone());
  const markRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const release = splashHold();
    const offGone = onSplashGone(() => setSplashOn(false));
    const restoreBars = setStatusBarTone('dark');
    return () => {
      release();
      offGone();
      restoreBars();
    };
  }, []);

  const choices = asked || info?.canCheck === false;
  // The splash's logo goes where this screen has room for it, and follows it
  // (the keyboard, the password field, a phone that folds or turns).
  useEffect(() => {
    const el = markRef.current;
    if (!choices || !splashOn || !el) return;
    let live = true;
    const park = () => {
      const r = el.getBoundingClientRect();
      if (live) splashPark({ x: r.left + r.width / 2, y: r.top + r.height / 2, side: r.width });
    };
    void whenSplashStill().then(park);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(park) : null;
    observer?.observe(el.parentElement ?? el);
    window.addEventListener('resize', park);
    return () => {
      live = false;
      observer?.disconnect();
      window.removeEventListener('resize', park);
    };
  }, [choices, splashOn]);

  const email = (user?.email || '').toLowerCase();
  // The password way in only makes sense for accounts that have one (not Google/Apple only).
  const hasPassword = !!email && (user?.identities ?? []).some((i) => i.provider === 'email');

  const deviceName =
    info?.kind === 'faceId'
      ? 'Face ID'
      : info?.kind === 'touchId'
        ? 'Touch ID'
        : info?.kind === 'passcode'
          ? t('device passcode')
          : info?.kind === 'iris'
            ? t('iris')
            : t('fingerprint');
  const DeviceIcon = info?.kind === 'faceId' ? ScanFace : info?.kind === 'passcode' ? Lock : Fingerprint;

  useEffect(() => {
    mounted.current = true;
    void getDeviceAuthInfo().then((res) => {
      if (!mounted.current) return;
      setInfo(res);
      if (!res.canCheck) setShowPassword(true);
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  const unlockWithDevice = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await authenticateDevice(t('Unlock BandWith'), { cancel: t('Cancel'), title: t('Unlock BandWith') });
    if (!mounted.current) return;
    setBusy(false);
    if (result === 'ok') {
      onUnlock();
      return;
    }
    setAsked(true);
    if (result === 'unavailable') {
      refused.current = true;
      setInfo((prev) => (prev ? { ...prev, canCheck: false } : prev));
      setShowPassword(true);
      setError(hasPassword ? t('This device can’t check it’s you. Enter your password.') : null);
      return;
    }
    if (result === 'failed') setError(t('Couldn’t check it’s you. Try again.'));
  }, [busy, hasPassword, onUnlock, t]);

  // No screen lock on this device: it can still get one while this screen is up
  // (Settings, then back here), and it opens the app with no signal too. So the
  // check runs again on every return; once it can ask, it does (below).
  const canCheck = info?.canCheck;
  useEffect(() => {
    if (canCheck !== false) return;
    const again = () => {
      if (refused.current || document.visibilityState !== 'visible') return;
      void getDeviceAuthInfo().then((res) => {
        if (!mounted.current || !res.canCheck) return;
        setError(null);
        setShowPassword(false);
        autoPrompted.current = false;
        setInfo(res);
      });
    };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [canCheck]);

  // Ask straight away, as the system lock screen does, but only once the launch
  // splash's logo stands still (never over the pieces coming in).
  const unlockRef = useRef(unlockWithDevice);
  unlockRef.current = unlockWithDevice;
  useEffect(() => {
    if (!info?.canCheck || autoPrompted.current) return;
    autoPrompted.current = true;
    void whenSplashStill().then(() =>
      requestAnimationFrame(() => {
        if (mounted.current) void unlockRef.current();
      }),
    );
  }, [info]);

  // Android Back on the lock screen leaves the app instead of going anywhere in it.
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    let remove: (() => void) | undefined;
    let disposed = false;
    void import('@capacitor/app').then(({ App }) =>
      App.addListener('backButton', () => {
        void App.minimizeApp();
      }).then((h) => {
        if (disposed) h.remove();
        else remove = () => h.remove();
      })
    );
    return () => {
      disposed = true;
      remove?.();
    };
  }, []);

  const unlockWithPassword = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (!password || checkingPassword) return;
    setCheckingPassword(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (!mounted.current) return;
    setCheckingPassword(false);
    if (signInError) {
      setError(authErrorKind(signInError) === 'invalid_credentials' ? t('Wrong password.') : authErrorMessage(signInError));
      return;
    }
    setPassword('');
    onUnlock();
  };

  const body = !info
    ? ''
    : info.canCheck
      ? t('Use {name} to open your bands.', { name: deviceName })
      : !online
        ? t('With no internet, BandWith can’t check your account. Turn on a screen lock (a passcode is enough) in this device’s settings and come back here: it opens with no signal too.')
        : hasPassword
          ? t('Enter your account password to open your bands.')
          : t('Sign in again to open your bands.');

  return (
    <div className="bw-lock dark text-foreground" data-choices={choices || undefined} style={splashOn ? undefined : { background: '#050505' }}>
      <h1 className="sr-only">{t('Locked')}</h1>
      {/* The logo's place. The splash's own logo stands here; without one, this screen draws it. */}
      <div className="bw-lock-stage">
        <div ref={markRef} className="bw-lock-mark" data-testid="lock-mark">
          {!splashOn && <BrandMark size={MARK} color="#D5FB46" title="" />}
        </div>
      </div>
      {choices && (
        <motion.div
          className="bw-lock-choices"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: splashOn ? 0.2 : 0, ease: [0.23, 1, 0.32, 1] }}
        >
          <div className="flex flex-col gap-1 text-center">
            <p className="bw-body-md text-foreground">{body}</p>
            {email && <p className="bw-body-sm text-muted-foreground break-all">{email}</p>}
          </div>

          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                <FormError>{error}</FormError>
              </motion.div>
            )}
          </AnimatePresence>

          {info?.canCheck && (
            <PillButton
              onClick={() => void unlockWithDevice()}
              loading={busy}
              icon={<DeviceIcon className="w-6 h-6" strokeWidth={1.75} />}
            >
              {t('Unlock with {name}', { name: deviceName })}
            </PillButton>
          )}

          {hasPassword && !showPassword && (
            <PillButton variant="outline" onClick={() => setShowPassword(true)} disabled={busy}>
              {t('Use password')}
            </PillButton>
          )}

          {hasPassword && showPassword && (
            <form className="flex flex-col gap-3" onSubmit={unlockWithPassword} noValidate>
              <PillField
                label={t('Password')}
                type={revealPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('Your password')}
                icon={<Lock className="w-5 h-5" strokeWidth={1.75} />}
                trailing={
                  <button
                    type="button"
                    onClick={() => setRevealPassword((v) => !v)}
                    aria-label={revealPassword ? t('Hide password') : t('Show password')}
                    className="-m-2 p-2 text-muted-foreground"
                  >
                    {revealPassword ? <EyeOff className="w-5 h-5" strokeWidth={1.75} /> : <Eye className="w-5 h-5" strokeWidth={1.75} />}
                  </button>
                }
              />
              <PillButton type="submit" variant={info?.canCheck ? 'outline' : 'primary'} loading={checkingPassword} disabled={!password}>
                {t('Unlock')}
              </PillButton>
            </form>
          )}

          <PillButton
            variant="ghost"
            size="md"
            className="text-muted-foreground"
            onClick={() => void signOut()}
            disabled={busy || checkingPassword}
            icon={<LogOut className="w-[18px] h-[18px]" />}
          >
            {t('Sign out')}
          </PillButton>
        </motion.div>
      )}
    </div>
  );
};

export default AppLockScreen;
