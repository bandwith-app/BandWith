import React, { useEffect, useId, useRef, useState } from 'react';
import { useLargeText } from '@/lib/textScale';
import { cn } from '@/app/components/ui/utils';
import { AlertCircle, Check } from '@/app/components/icons';
import { supabase, getAuthCallbackUrl } from '@/lib/supabase';
import { signUpReturnUrl } from '@/lib/pendingInvite';
import { authErrorMessage } from '@/lib/authErrors';
import { callbackProblemText } from '@/lib/authCallback';
import {
  SIGNUP_CODE_LENGTH,
  SIGNUP_CODE_OTP_TYPE,
  SIGNUP_CODE_RESEND_COOLDOWN_MS,
  codeDigits,
  codeFromText,
  resendWaitSeconds,
  signupCodeErrorKind,
  signupCodeErrorMessage,
} from '@/lib/signupCode';
import { ActionSheet } from '@/app/components/bw/Sheets';
import { BackButton, FormError, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { WizardTop } from './OnboardingChrome';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { Capacitor } from '@capacitor/core';
import { isKeyboardOpen, requestFieldReveal } from '@/lib/keyboardInsets';
import { useLaptopKeyboard } from '@/app/hooks/useLaptopKeyboard';
import { canReadClipboard, clipboardBlocked, readClipboardText } from '@/lib/clipboardText';
import { mailFor, openMailApp, webmailFor, type OpenMail } from '@/lib/openMail';
import { clearPendingSignup, loadPendingSignup, savePendingSignup, type PendingSignup } from '@/lib/pendingSignup';

/** What the onboarding was doing, kept with the page in case the phone closes the app. */
export type KeepWithCode = Pick<PendingSignup, 'path' | 'invite' | 'link'>;

interface ConfirmEmailCodeProps {
  /** The address the code was sent to. */
  email: string;
  /** The screen this page belongs to: it opens on it again if the phone closed the app meanwhile. */
  from: PendingSignup['from'];
  keep?: KeepWithCode;
  /** Left out (Sign in, E-13): a plain Back, no step count. */
  step?: number;
  total?: number;
  /**
   * The code went out some time ago, from another screen or another visit
   * (Sign in on an unconfirmed address, UX audit 12-15 · E-13): a new one can
   * be sent at once, and a refused code may be wrong or expired.
   */
  codeSentEarlier?: boolean;
  /** Back to the Create account form. */
  onBack: () => void;
  /** The code was right: the person is signed in. */
  onVerified: () => void;
  /** Confirmed through the link in the email instead: the sign-in screen. */
  onSignIn?: () => void;
  /**
   * The phone app came back from the email's link with an error (the link had
   * expired, was already used…): said here, where a new code can be sent.
   */
  linkError?: string | null;
  /** The link error is on screen: the parent can drop its copy. */
  onLinkErrorShown?: () => void;
}

/**
 * "Check your email": the confirmation email carries a code (and, below it,
 * the link older app versions use). Typing the code here confirms the address
 * and signs the person in, so the phone app never hands over to the browser.
 *
 * The way to the code is through the mail app: "Open mail" opens the inbox (or
 * isn't there), "Paste code" brings the code in with one tap (the clipboard is
 * read only then), and the page is as it was left on the way back, even if the
 * phone closed the app meanwhile (lib/pendingSignup).
 *
 * Laid out like the Create account form (`.bw-fold-form`): on the Duo in
 * Laptop pose the title holds the Display and the code and buttons lie on the
 * Deck, nothing across the fold.
 */
export const ConfirmEmailCode: React.FC<ConfirmEmailCodeProps> = ({
  email,
  from,
  keep,
  step,
  total,
  onBack,
  onVerified,
  onSignIn,
  linkError,
  onLinkErrorShown,
  codeSentEarlier = false,
}) => {
  const t = useT();
  const hintId = useId();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** Left for the mail app, and the phone closed this one: as it was. */
  const [kept] = useState(() => {
    const entry = loadPendingSignup();
    return entry?.email === email && entry.from === from ? entry : null;
  });
  const fieldRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(kept?.code ?? '');
  const [verifying, setVerifying] = useState(false);
  const verifyingRef = useRef(false);
  /** The code itself was refused (wrong, expired): shown on the field. */
  const [codeError, setCodeError] = useState<string | null>(null);
  /** Anything else (no connection, too many attempts, a resend that failed). */
  const [error, setError] = useState<string | null>(null);
  /** When the last code went out: the sign-up itself, then each "Send a new code". */
  const [sentAt, setSentAt] = useState(() => kept?.sentAt ?? Date.now());
  /** False until this screen sends a code itself (codeSentEarlier): its age is unknown. */
  const [sentKnown, setSentKnown] = useState(kept?.sentKnown ?? !codeSentEarlier);
  const [resend, setResend] = useState<'idle' | 'sending' | 'sent'>('idle');
  /**
   * "Send a new code" waits until then: a minute after every email (Supabase
   * sends one a minute per address), the sign-up's own included, or as long
   * as Supabase says when it refuses one for coming too soon.
   */
  const [resendAt, setResendAt] = useState(() => kept?.resendAt ?? (codeSentEarlier ? Date.now() : Date.now() + SIGNUP_CODE_RESEND_COOLDOWN_MS));
  const [now, setNow] = useState(() => Date.now());
  const waitSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  // Checking a code and sending a new one never overlap: a new code makes the
  // one being checked worthless, and would empty the field under its answer.
  const resendingRef = useRef(false);

  const keepPath = keep?.path ?? null;
  const keepInvite = keep?.invite ?? null;
  useEffect(() => {
    savePendingSignup({ from, path: keepPath, invite: keepInvite, email, code, sentAt, sentKnown, resendAt });
  }, [from, keepPath, keepInvite, email, code, sentAt, sentKnown, resendAt]);
  // Left (right code, Back, sign in): nothing to come back to. A closed app never gets here.
  useEffect(() => clearPendingSignup, []);

  const [canPaste, setCanPaste] = useState(canReadClipboard);
  /** Under the field: nothing to paste. */
  const [pasteNote, setPasteNote] = useState(false);
  const [mail, setMail] = useState<OpenMail | null>(() => {
    const href = webmailFor(email);
    return href && !Capacitor.isNativePlatform() ? { kind: 'web', href } : null;
  });
  const [choosingMail, setChoosingMail] = useState(false);
  useEffect(() => {
    let on = true;
    void mailFor(email).then((found) => on && setMail(found));
    return () => {
      on = false;
    };
  }, [email]);

  // Back from the mail app or its tab: ready for the code.
  useEffect(() => {
    const back = () => {
      // (Not under the sheet that asks which mail app.)
      if (document.visibilityState !== 'visible' || document.activeElement?.closest('[role=dialog]')) return;
      fieldRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  // Android's system Back (and Escape) does what the Back button here does:
  // the Create account form, its fields kept. Without it the onboarding's own
  // back handling only knew "step 1" and left for the Welcome screen.
  useSystemBack(true, () => {
    onBack();
  });

  // Keyboard up: Verify is pinned above it (see the bar below), so a refusal
  // shown under the field could end behind that bar. It is brought above it.
  const formRef = useRef<HTMLFormElement>(null);
  /** Duo Laptop pose, keyboard up: Verify sits on the code's line. */
  const laptopKeyboard = useLaptopKeyboard();
  const verifyBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!(codeError || pasteNote) || !isKeyboardOpen()) return;
    const frame = requestAnimationFrame(() => {
      const message = formRef.current?.querySelector<HTMLElement>('[role="alert"]');
      const bar = verifyBarRef.current;
      if (!message || !bar) return;
      // Laptop pose: Verify is on the field's line; the line with its
      // message is placed again on the strip above the keys (or the Display).
      if (laptopKeyboard) {
        requestFieldReveal();
        return;
      }
      if (getComputedStyle(bar).position !== 'sticky') return;
      // From where the bar really is: keyboardInsets may have padded the
      // scroller under the field, and a pinned bar rests above that padding.
      message.style.scrollMarginBottom = `${Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) + 8}px`;
      message.scrollIntoView?.({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [codeError, pasteNote, laptopKeyboard]);

  // A dead link from the email (any callback problem that isn't its own
  // sentence): on this screen the way out is a new code.
  useEffect(() => {
    if (!linkError) return;
    setCodeError(null);
    setError(
      linkError === callbackProblemText('link_expired', false).body
        ? t('This link has expired or was already used. Ask for a new one.')
        : linkError,
    );
    onLinkErrorShown?.();
    // Only when a new error arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkError]);

  // The seconds left before "Send a new code", one tick a second.
  useEffect(() => {
    if (Date.now() >= resendAt) return;
    const timer = setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at >= resendAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);
  const waitFor = (ms: number) => {
    const at = Date.now();
    setNow(at);
    setResendAt(at + ms);
  };

  const refuse = (err: unknown) => {
    verifyingRef.current = false;
    setVerifying(false);
    if (signupCodeErrorKind(err, sentAt) === 'other') setError(authErrorMessage(err));
    else if (!sentKnown) setCodeError(t('That code doesn’t match or has expired. Send a new one.'));
    else setCodeError(signupCodeErrorMessage(err, sentAt));
  };

  const verify = async (token: string) => {
    if (verifyingRef.current || resendingRef.current || token.length !== SIGNUP_CODE_LENGTH) return;
    verifyingRef.current = true;
    setVerifying(true);
    setPasteNote(false);
    setError(null);
    setCodeError(null);
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({ email, token, type: SIGNUP_CODE_OTP_TYPE });
      if (!mountedRef.current) return;
      if (verifyError || !data?.session) {
        refuse(verifyError);
        return;
      }
      // Signed in: the spinner stays until the onboarding takes over.
      onVerified();
    } catch (err) {
      if (mountedRef.current) refuse(err);
    }
  };

  /** What is in the field now; the last digit verifies on its own. */
  const accept = (next: string) => {
    setCode(next);
    setCodeError(null);
    setPasteNote(false);
    setError(null);
    if (next.length === SIGNUP_CODE_LENGTH && next !== code) void verify(next);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    // A whole code replaces what was typed, wherever the cursor is. Anything
    // shorter goes in as typed text (and is cleaned by onChange); a longer
    // number (a phone, a date) is not cut into a code.
    const text = e.clipboardData.getData('text');
    if (!codeFromText(text) && codeDigits(text).length !== SIGNUP_CODE_LENGTH) return;
    e.preventDefault();
    takeCode(text);
  };

  /** The code in a copied text, checked at once; without one, said so and the field left as it was. */
  const takeCode = (text: string) => {
    const found = codeFromText(text);
    setError(null);
    setCodeError(null);
    if (!found) {
      setPasteNote(true);
      return;
    }
    setCode(found);
    void verify(found);
  };

  /** Paste code: the only place the clipboard is read, on the tap. Its text is never kept or logged. */
  const pasteCode = async () => {
    if (verifyingRef.current || resendingRef.current) return;
    let text: string | null = null;
    try {
      text = await readClipboardText();
    } catch {
      // iPhone's own "Paste" not tapped, or refused: the person's choice, no error.
      if (await clipboardBlocked()) setCanPaste(false);
    }
    if (!mountedRef.current) return;
    if (text !== null) takeCode(text);
    fieldRef.current?.focus({ preventScroll: true });
  };

  const openApp = async (id: string) => {
    setError(null);
    if (!(await openMailApp(id)) && mountedRef.current) {
      setError(t('We couldn’t open your mail app. Open it yourself and copy the code.'));
    }
  };
  const openMail = () => {
    if (mail?.kind === 'web') window.open(mail.href, '_blank', 'noopener,noreferrer');
    else if (mail?.apps.length === 1) void openApp(mail.apps[0].id);
    else if (mail) setChoosingMail(true);
  };

  const handleResend = async () => {
    if (resend === 'sending' || waitSeconds > 0 || verifyingRef.current || resendingRef.current) return;
    resendingRef.current = true;
    setResend('sending');
    setError(null);
    let resendError: unknown = null;
    try {
      ({ error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: signUpReturnUrl(getAuthCallbackUrl) },
      }));
    } catch (err) {
      resendError = err;
    }
    resendingRef.current = false;
    if (!mountedRef.current) return;
    if (resendError) {
      // Too soon after the last email: that one is on its way, often in spam.
      const wait = resendWaitSeconds(resendError);
      if (wait !== null) {
        setError(t('We just sent you a code. Check your inbox and your spam folder.'));
        waitFor(wait * 1000);
      } else {
        setError(authErrorMessage(resendError));
      }
      setResend('idle');
      return;
    }
    // The code sent before no longer works.
    setCode('');
    setCodeError(null);
    setPasteNote(false);
    setSentAt(Date.now());
    setSentKnown(true);
    waitFor(SIGNUP_CODE_RESEND_COOLDOWN_MS);
    setResend('sent');
  };

  const [sentBefore, sentAfter = ''] = (codeSentEarlier
    ? t('Confirm your email first. Enter the {digits}-digit code we emailed to {email}, or send a new one.', { digits: SIGNUP_CODE_LENGTH, email: '\u0000' })
    : canPaste
      ? t('We sent a {digits}-digit code to {email}. Copy it from the email and paste it here.', { digits: SIGNUP_CODE_LENGTH, email: '\u0000' })
      : t(
        'We sent a {digits}-digit code to {email}. Enter it here to confirm your address and finish creating your account.',
        { digits: SIGNUP_CODE_LENGTH, email: '\u0000' },
      )
  ).split('\u0000');

  const busy = verifying || resend === 'sending';
  /** What shares the field's line: a column each, none left empty. */
  const beside = [canPaste, laptopKeyboard && mail, laptopKeyboard].filter(Boolean);
  // With the phone's text enlarged there is no room beside the six digits: they have the line, the buttons the next one.
  const large = useLargeText();
  const besideRow = large ? 'row-start-4 mt-2' : 'row-start-2';
  // One lime: the way to the email until a digit is in, then Verify.
  const toMail = !!mail && !code;
  const openMailButton = mail && (
    <PillButton variant={toMail ? 'primary' : 'outline'} fullWidth={false} onClick={openMail} className={laptopKeyboard ? 'shrink-0 h-[52px]' : 'grow'}>
      {t('Open mail')}
    </PillButton>
  );

  return (
    // `bw-code-*`: the narrower measure and quiet links of a computer window (onboarding-desktop.css).
    <div className="bw-auth-screen bw-code-screen bw-fold-form min-h-[100dvh] bg-background text-foreground flex flex-col">
      <div className="shrink-0" style={{ paddingTop: 'var(--safe-top)' }}>
        <div className="h-14 shrink-0 flex items-center px-4 bw-status-clear">
          {step && total ? <WizardTop onBack={onBack} step={step} total={total} /> : <BackButton onClick={onBack} />}
        </div>
        {/* Closed iPhone Duo, upright: the clock / camera block reaches down
            beside the title and the first lines, wider than the top bar's
            clearance covers, so they stop before it like the top bar does. */}
        <div className="flex flex-col px-4 pt-2 gap-5 [[data-bw-posture=closed][data-bw-status-edge=right]_&]:pe-[max(1rem,var(--bw-status-clear-x))]">
          <Kicker overline={t('Account')} title={t('Check your email')} />
          <p role="status" className="bw-auth-lede text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground -mt-1 break-words">
            {sentBefore}
            <span className="text-foreground font-medium">{email}</span>
            {sentAfter}
          </p>
        </div>
      </div>
      <form
        id="confirm-email-code-form"
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
        className="bw-code-form flex-1 flex flex-col px-4 pt-5 pb-6 gap-5"
      >
        {error && <FormError>{error}</FormError>}
        <div className="flex flex-col gap-2">
        {/* The label and a refusal take the line's whole width; between them the
            field and what goes with it, side by side. */}
        {/* Duo Laptop pose, keyboard up: only a strip above the keys (or none:
            the field then rests on the Display above the fold) is left, and
            Verify below the field ended under the keys. There Verify joins
            the field's line (index.css hides the field's label visually). */}
        <div data-bw-field-box className="bw-code-line grid gap-x-2 items-center" style={{ gridTemplateColumns: large ? `repeat(${beside.length || 1}, minmax(0, 1fr))` : ['minmax(0, 1fr)', ...beside.map(() => 'auto')].join(' ') }}>
        <PillField
          ref={fieldRef}
          label={t('Confirmation code')}
          type="text"
          name="one-time-code"
          value={code}
          onChange={(e) => accept(codeDigits(e.target.value))}
          onPaste={handlePaste}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={'0'.repeat(SIGNUP_CODE_LENGTH)}
          readOnly={busy}
          // A refusal is about the digits in the field: never on an empty one.
          error={code ? codeError : null}
          // The last digit sends the code and the screen changes: said before it happens.
          aria-describedby={hintId}
          className={cn('bw-code-field contents [&>label]:col-span-full [&>label]:row-start-1 [&>label]:mb-2 [&>div]:row-start-2 [&>p]:row-start-3 [&>p]:col-span-full [&>p]:mt-2 max-[340px]:[&>div>svg]:hidden', large ? '[&>div]:col-span-full' : '[&>div]:col-start-1')}
          // Small phones: six digits and the button beside them, whole (at 320 px the error keeps its words and red line).
          inputClassName="text-center text-[24px] max-[374px]:text-[20px] tracking-[0.3em] max-[340px]:tracking-[0.2em] tabular-nums placeholder:tracking-[0.3em] max-[340px]:placeholder:tracking-[0.2em]"
          autoFocus
        />
        {canPaste && (
          <PillButton
            variant="outline"
            fullWidth={false}
            onClick={() => void pasteCode()}
            // The keyboard stays as it is: the field keeps the focus.
            onMouseDown={(e) => e.preventDefault()}
            disabled={busy}
            className={cn('bw-code-paste shrink-0 h-[52px] [&>:first-child]:mr-px', besideRow)}
          >
            {t('Paste code')}
          </PillButton>
        )}
        {laptopKeyboard && openMailButton && <div className={cn('flex', besideRow)}>{openMailButton}</div>}
        {laptopKeyboard && (
          <PillButton
            type="submit"
            variant={toMail ? 'outline' : 'primary'}
            fullWidth={false}
            loading={verifying}
            disabled={code.length !== SIGNUP_CODE_LENGTH || resend === 'sending'}
            className={cn('shrink-0 h-[52px]', besideRow)}
          >
            {t('Verify')}
          </PillButton>
        )}
        </div>
        {pasteNote && (
          <p role="alert" className="flex items-start gap-2 text-[14px] leading-[1.4] font-medium">
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden />
            {t('There’s no {digits}-digit code to paste. Copy it from the email and try again.', { digits: SIGNUP_CODE_LENGTH })}
          </p>
        )}
        <p id={hintId} className="text-[14px] leading-[1.4] text-muted-foreground">
          {t('The code is checked as soon as you enter the last digit.')} {t('No email? Check your spam folder.')}
        </p>
        </div>
      </form>
      {/* Keyboard up (keyboardInsets.ts marks <html>): Verify stays pinned just
          above it, where keyboardInsets already keeps the field clear of a
          pinned footer; the secondary buttons are reached by scrolling. Not in
          the Duo's Laptop pose: there Verify sits on the field's line. */}
      <div
        ref={verifyBarRef}
        className="bw-code-verify shrink-0 px-4 pt-3 pb-3 bg-background [html[data-keyboard=open][data-bw-posture=tabletop]_&]:hidden [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:sticky [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:bottom-0 [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:z-10 [html[data-keyboard=open]:not([data-bw-posture=tabletop])_&]:py-2"
      >
        {/* Side by side, so both are in sight above the keyboard; too long in some
            language or on a small phone, Verify goes on top. */}
        {!laptopKeyboard && (
          <div className="flex flex-wrap-reverse gap-2">
          {openMailButton}
          <PillButton
            type="submit"
            variant={toMail ? 'outline' : 'primary'}
            fullWidth={false}
            className="grow"
            form="confirm-email-code-form"
            loading={verifying}
            disabled={code.length !== SIGNUP_CODE_LENGTH || resend === 'sending'}
            icon={<Check className="w-5 h-5" />}
          >
            {t('Verify')}
          </PillButton>
          </div>
        )}
      </div>
      {mail?.kind === 'apps' && (
        <ActionSheet
          open={choosingMail}
          onClose={() => setChoosingMail(false)}
          title={t('Open mail')}
          actions={mail.apps.map((app) => ({ key: app.id, label: app.name, onSelect: () => void openApp(app.id) }))}
        />
      )}
      <div className="bw-code-actions shrink-0 px-4 flex flex-col gap-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <PillButton variant="ghost" size="md" onClick={handleResend} loading={resend === 'sending'} disabled={waitSeconds > 0 || verifying}>
          {waitSeconds === 0
            ? t('Send a new code')
            : resend === 'sent'
              ? t('New code sent')
              : t('Send a new code ({seconds} s)', { seconds: waitSeconds })}
        </PillButton>
        {onSignIn && (
          <PillButton variant="ghost" size="md" onClick={onSignIn}>
            {t('I’ve confirmed it: sign in')}
          </PillButton>
        )}
      </div>
      {/* Keyboard up and the page scrolled: the top bar leaves behind the
          status bar's own strip instead of sliding under the clock. */}
      <div
        aria-hidden="true"
        className="hidden [html[data-keyboard=open]_&]:block fixed top-0 inset-x-0 z-10 bg-background"
        style={{ height: 'var(--safe-top-inset, 0px)' }}
      />
    </div>
  );
};

export default ConfirmEmailCode;
