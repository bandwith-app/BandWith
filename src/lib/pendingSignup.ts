/**
 * The sign-up waiting for its code, kept on the device while "Check your email" is open: the way to
 * the code is through the mail app, and the phone may close this one meanwhile (Android does, often).
 * Before, it opened again on Welcome, and the person had to start over with the code in hand.
 *
 * ConfirmEmailCode writes it at every change and removes it when the page is left (the code was
 * right, Back, "I've confirmed it"): what is found at start-up is a page the system closed. It lasts
 * the code's hour. Never the password; in the phone apps it is kept as long as that, in a browser
 * only in this tab, so the next person on a shared computer finds nothing.
 */
import { Capacitor } from '@capacitor/core';
import { SIGNUP_CODE_RESEND_COOLDOWN_MS, SIGNUP_CODE_TTL_MS, codeDigits } from '@/lib/signupCode';
import type { OnboardingPath } from '@/lib/OnboardingContext';

/** A `bw:` key: signing out clears it with the rest. */
const KEY = 'bw:pending-signup';

export interface PendingSignup {
  /** The screen the page belongs to: its Back goes there. */
  from: 'sign-up' | 'sign-in';
  path: OnboardingPath | null;
  /** The invite being joined, or it would be lost with the app. */
  invite: string | null;
  /** The invite is the band's link (349): its page is read again before the code's. */
  link?: true;
  email: string;
  /** What is in the field. */
  code: string;
  /** When the last code went out (or this page opened, if that isn't known). */
  sentAt: number;
  sentKnown: boolean;
  /** "Send a new code" rests until then. */
  resendAt: number;
}

const store = (): Storage => (Capacitor.isNativePlatform() ? localStorage : sessionStorage);

export function savePendingSignup(entry: PendingSignup): void {
  try {
    store().setItem(KEY, JSON.stringify(entry));
  } catch {
    // Storage full or blocked: as before it existed.
  }
}

export function clearPendingSignup(): void {
  try {
    store().removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}

export function loadPendingSignup(now: number = Date.now()): PendingSignup | null {
  try {
    const raw = store().getItem(KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as PendingSignup;
    const age = now - entry.sentAt;
    // (A minute of slack: a phone's clock is put right by itself.)
    if (!entry.email || !(age >= -60_000 && age <= SIGNUP_CODE_TTL_MS)) {
      clearPendingSignup();
      return null;
    }
    return {
      ...entry,
      code: codeDigits(entry.code ?? ''),
      resendAt: Math.min(entry.resendAt, now + SIGNUP_CODE_RESEND_COOLDOWN_MS),
    };
  } catch {
    return null;
  }
}
