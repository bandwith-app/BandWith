import { t } from '@/lib/i18n';
import { authErrorKind, authErrorMessage } from '@/lib/authErrors';

/**
 * Sign-up confirmation by code. After "Create account" with email and
 * password, the confirmation email carries a code that is typed into "Check
 * your email" (ConfirmEmailCode.tsx); the link in the same email stays as a
 * fallback, and is all that older app versions know.
 *
 * Everything the code depends on is here, in one place.
 */

/**
 * Digits in the code. Must equal the Supabase project's setting
 * Authentication → Sign In / Providers → Email → "Email OTP length":
 * the app asks for exactly this many digits.
 */
export const SIGNUP_CODE_LENGTH = 6;

/**
 * How long a code lasts: Supabase's "Email OTP expiration", 3600 s by
 * default. The server never says whether a refused code was wrong or too old
 * (both are `otp_expired`), so this only picks the sentence: a code refused
 * later than this after it was sent has surely expired.
 */
export const SIGNUP_CODE_TTL_MS = 60 * 60_000;

/**
 * Supabase sends one email a minute per address (Authentication → Rate
 * Limits → "Minimum interval per user", 60 s): "Send a new code" rests that
 * long after every email, the sign-up's own included.
 */
export const SIGNUP_CODE_RESEND_COOLDOWN_MS = 60_000;

/**
 * A resend refused for coming too soon (429): how many seconds to wait, from
 * Supabase's "you can only request this after 52 seconds", or a whole minute
 * when it doesn't say. Null for any other refusal.
 */
export function resendWaitSeconds(error: unknown): number | null {
  if (authErrorKind(error) !== 'rate_limit') return null;
  const message = String((error as { message?: unknown } | null)?.message ?? '');
  const seconds = Number(/after (\d+) seconds?/i.exec(message)?.[1]);
  return seconds > 0 ? seconds : SIGNUP_CODE_RESEND_COOLDOWN_MS / 1000;
}

/**
 * The verifyOtp type for a sign-up code. In @supabase/auth-js 2.108 `signup`
 * and `magiclink` are deprecated for verifyOtp and `email` is "an OTP sent to
 * the user's email during sign-up or sign-in" (its own example for a sign-up
 * code); the server picks the sign-up confirmation for an address that isn't
 * confirmed yet. Resending still takes `signup` (ResendParams).
 */
export const SIGNUP_CODE_OTP_TYPE = 'email' as const;

/** The digits of what was typed or pasted ("482 913", "Your code: 482913"), the code's length at most. */
export const codeDigits = (raw: string): string => raw.replace(/\D/g, '').slice(0, SIGNUP_CODE_LENGTH);

/**
 * Digits written as one number: "482 913", but also the pieces of "(917) 555-0142", "2026-12-25",
 * "1,482,913". Never across lines, nor past the end of a sentence ("482913. It works for 60…").
 */
const NUMBER = /\d(?:(?:[ \t\u00a0\u2009\u202f]{1,2}|[ \u00a0]?[()/+-]{1,2}[ \u00a0]?|[.,:])?\d)*/g;
const ONE_CODE = /^(?:\d{6}|\d{3}[^\d/.,:+()]\d{3}|\d(?:[^\d/.,:+()-]\d){5})$/;

/**
 * The code in a text copied from somewhere (Paste code): the digits alone or the email's whole line.
 * Exactly the code's length and standing alone, so a phone number, a date, an amount or a link is
 * never cut into one; two different ones give nothing, there is no guessing which.
 */
export function codeFromText(raw: string): string | null {
  const found = new Set<string>();
  for (const m of raw.matchAll(NUMBER)) {
    const start = m.index ?? 0;
    const before = raw.charAt(start - 1);
    const after = raw.charAt(start + m[0].length);
    if (/[\w=/&%+.-]/.test(before) || /[\w=/&%-]/.test(after)) continue;
    if (!ONE_CODE.test(m[0])) continue;
    const digits = m[0].replace(/\D/g, '');
    if (digits.length === SIGNUP_CODE_LENGTH) found.add(digits);
  }
  return found.size === 1 ? [...found][0] : null;
}

export type SignupCodeErrorKind = 'wrong' | 'expired' | 'other';

/**
 * Why the code was refused. `sentAt` is when the last code was sent from this
 * screen (the sign-up itself, or "Send a new code").
 */
export function signupCodeErrorKind(error: unknown, sentAt: number, now: number = Date.now()): SignupCodeErrorKind {
  // `otp_expired` ("Token has expired or is invalid") lands on link_expired.
  if (authErrorKind(error) !== 'link_expired') return 'other';
  return now - sentAt > SIGNUP_CODE_TTL_MS ? 'expired' : 'wrong';
}

/** A sentence for the user, in the app's language. */
export function signupCodeErrorMessage(error: unknown, sentAt: number, now: number = Date.now()): string {
  switch (signupCodeErrorKind(error, sentAt, now)) {
    case 'wrong':
      return t('That code doesn’t match. Check it and try again, or send a new one.');
    case 'expired':
      return t('This code has expired. Send a new one.');
    default:
      return authErrorMessage(error);
  }
}
