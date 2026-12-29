import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useLocale } from './index';

/**
 * Keeps profiles.preferred_language equal to the app's language, so texts the
 * server writes for this account (pushes to and about deputies, 088) are in
 * the language the person reads the app in. One write per change, none when
 * the profile already says so.
 */
export function useServerLocaleSync(
  userId: string | null | undefined,
  serverLang: string | null | undefined,
  /** The account's own data (auth user_metadata): the sign-in emails choose their language from it. */
  account?: Record<string, unknown> | null,
) {
  const locale = useLocale();
  const accountLang = account ? String(account.language ?? '') : null;
  const saved = useRef<{ userId: string; lang: string; over: string } | null>(null);
  useEffect(() => {
    if (!userId || accountLang === null) return;
    const last = saved.current;
    const has = last && last.userId === userId && last.over === accountLang ? last.lang : accountLang;
    if (has === locale) return;
    const entry = { userId, lang: locale, over: accountLang };
    saved.current = entry;
    const retry = () => { if (saved.current === entry) saved.current = null; };
    void supabase.auth.updateUser({ data: { language: locale } }).then(({ error }) => { if (error) retry(); }, retry);
  }, [userId, accountLang, locale]);
  // The last value written, and the profile value it was written over: the
  // profile in memory isn't read again after the write, so until it changes
  // the server holds what we sent (switching back to the profile's old
  // language must still be written).
  const sent = useRef<{ userId: string; lang: string; over: string | null | undefined } | null>(null);
  useEffect(() => {
    if (!userId) return;
    // Profile still loading (undefined until it is read): wait, or every
    // cold launch writes the language again (Claude #297 review).
    if (serverLang === undefined) return;
    const last = sent.current;
    const serverHas = last && last.userId === userId && last.over === serverLang ? last.lang : serverLang;
    if (serverHas === locale) return;
    const entry = { userId, lang: locale, over: serverLang };
    sent.current = entry;
    void supabase
      .from('profiles')
      .update({ preferred_language: locale })
      .eq('id', userId)
      .then(({ error }) => {
        // Try again on the next render (back online, next launch).
        if (error && sent.current === entry) sent.current = null;
      });
  }, [userId, serverLang, locale]);
}
