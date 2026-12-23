/**
 * Sign in with Apple on iPhone and iPad: the system sheet
 * (ios/App/App/AppleSignInPlugin.swift), then the token goes to Supabase.
 * No web page opens, so there is nothing that can stay blank (App Review,
 * December 2026, iPad). Web and Android keep Apple's page (`signInWithOAuth`).
 *
 * Supabase accepts the token only while the app's bundle ID is among the
 * Apple provider's client IDs, after the Services ID the web uses. Both
 * belong to the same Apple team, so a person gets the same account either way.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { AuthError, User } from '@supabase/supabase-js';
import { realName } from './personName';
import { supabase } from './supabase';

type AppleAnswer =
  | { cancelled: true }
  | { cancelled: false; identityToken: string; nonce: string; givenName: string; familyName: string };

type AppleConfirmAnswer =
  | { status: 'confirmed'; authorizationCode: string }
  | { status: 'cancelled' | 'unlinked' | 'unavailable' };

const BwAppleSignIn = registerPlugin<{
  signIn(): Promise<AppleAnswer>;
  confirm(options: { user: string }): Promise<AppleConfirmAnswer>;
}>('BwAppleSignIn');

/** True where the system sheet exists: the iPhone and iPad app. */
export const hasNativeAppleSignIn = () =>
  Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('BwAppleSignIn');

/**
 * Apple gives the name once, at the person's first sign-in, and not inside
 * the token: the account was just created without it. Kept on the profile
 * only while that has no name, then on the account (whose update makes the
 * app read the profile again). The sign-in never waits for it to work.
 */
async function keepName(user: User, name: string): Promise<void> {
  if (!name || realName(user.user_metadata?.full_name, user.email)) return;
  try {
    await supabase.from('profiles').update({ full_name: name }).eq('id', user.id).is('full_name', null);
    await supabase.auth.updateUser({ data: { full_name: name } });
  } catch {
    // The person can add the name in their profile.
  }
}

/** Closing the sheet is not an error: nothing to tell the person. */
export async function signInWithAppleSheet(): Promise<{ error: AuthError | null }> {
  let answer: AppleAnswer;
  try {
    answer = await BwAppleSignIn.signIn();
  } catch (err) {
    console.error('[Apple] The sign-in sheet failed:', err);
    return { error: err as AuthError };
  }
  if (answer.cancelled) return { error: null };
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: answer.identityToken,
    nonce: answer.nonce,
  });
  if (error) {
    console.error('[Apple] The server refused the sign-in:', error.message);
    return { error };
  }
  if (data.user) await keepName(data.user, `${answer.givenName} ${answer.familyName}`.trim());
  return { error: null };
}

/** The account can be opened with Sign in with Apple (maybe with other ways too). */
export function usesAppleSignIn(user: User | null | undefined): boolean {
  const meta = user?.app_metadata;
  return meta?.provider === 'apple' || (Array.isArray(meta?.providers) && meta.providers.includes('apple'));
}

/**
 * Before an account made with Apple is deleted (App Store guideline 5.1.1(v)):
 * Apple's sheet confirms it and gives a fresh code, with which the server takes
 * BandWith off the person's Apple Account (delete-account). Apple's tokens are
 * never stored, so older accounts work too.
 * - `not_confirmed`: the sheet was closed or failed. Nothing is deleted yet;
 *   the person can try again or go on without Apple.
 * - `unlinked`: they already removed BandWith themselves.
 * - `unavailable`: this device can't confirm for that Apple Account.
 */
export async function confirmDeletionWithApple(
  user: User,
): Promise<{ kind: 'code'; code: string } | { kind: 'not_confirmed' | 'unlinked' | 'unavailable' }> {
  const apple = user.identities?.find((i) => i.provider === 'apple');
  const id = apple?.identity_data?.sub ?? apple?.id;
  if (typeof id !== 'string' || !id) return { kind: 'unavailable' };
  try {
    const answer = await BwAppleSignIn.confirm({ user: id });
    if (answer.status === 'confirmed') return { kind: 'code', code: answer.authorizationCode };
    return { kind: answer.status === 'cancelled' ? 'not_confirmed' : answer.status };
  } catch (err) {
    console.error('[Apple] The confirmation sheet failed:', err);
    return { kind: 'not_confirmed' };
  }
}

// ── After the deletion: "BandWith is still in your Apple Account" ──
// Told once the account is gone, over the welcome screen (AppleAccountNotice).
let tell: (() => void) | null = null;

/** The sheet that says it; returns its unregister. */
export function onStillInAppleAccount(show: () => void): () => void {
  tell = show;
  return () => {
    if (tell === show) tell = null;
  };
}

export const tellStillInAppleAccount = () => tell?.();
