import { supabase } from '@/lib/supabase';
import { getSafeUser, isDemoMode } from '@/lib/supabase';

/**
 * Server-side notification preferences (profiles.notification_preferences).
 * The push dispatcher (migration 048) skips push when `push` is false; `chat` = false
 * stops only the pushes of chat messages (send-push; a mention still rings, the unread
 * count and the bell stay).
 * `email` = false stops the band emails sent by the server (member joined,
 * invite reminders and expiries, product news); `product_updates` = false
 * stops only product news (065). Missing keys mean on.
 */
export type NotificationPrefKey = 'push' | 'chat' | 'email' | 'product_updates';

const LOCAL_KEY: Record<NotificationPrefKey, string> = {
  push: 'bandwith_push_notifs',
  chat: 'bandwith_chat_notifs',
  email: 'bandwith_email_notifs',
  product_updates: 'bandwith_product_updates',
};

/**
 * UX audit W-10: in Europe product news is opt-in (GDPR / ePrivacy), so it
 * starts off there. Read from the device's time zone: no location asked.
 */
export const inEurope = (timeZone?: string): boolean => {
  let tz = timeZone;
  if (tz === undefined) {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      tz = '';
    }
  }
  return /^Europe\//.test(tz || '') || /^Atlantic\/(Canary|Madeira|Azores|Faroe|Reykjavik)$/.test(tz || '');
};

/** A preference never chosen: on, except product news in Europe. */
export const defaultPref = (key: NotificationPrefKey, timeZone?: string): boolean =>
  key === 'product_updates' ? !inEurope(timeZone) : true;

export const readLocalPref = (key: NotificationPrefKey): boolean => {
  try {
    const v = localStorage.getItem(LOCAL_KEY[key]);
    return v === null ? defaultPref(key) : v !== 'false';
  } catch {
    return defaultPref(key);
  }
};

const writeLocalPref = (key: NotificationPrefKey, value: boolean) => {
  try {
    localStorage.setItem(LOCAL_KEY[key], String(value));
  } catch {
    /* storage unavailable */
  }
};

export const loadNotificationPrefs = async (): Promise<Partial<Record<NotificationPrefKey, boolean>> | null> => {
  const { data: { user } } = await getSafeUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('notification_preferences')
    .eq('id', user.id)
    .maybeSingle();
  if (error || !data) return null;
  const prefs = (data.notification_preferences || {}) as Record<string, unknown>;
  const out: Partial<Record<NotificationPrefKey, boolean>> = {};
  (['push', 'chat', 'email', 'product_updates'] as NotificationPrefKey[]).forEach((k) => {
    if (typeof prefs[k] === 'boolean') {
      out[k] = prefs[k] as boolean;
      writeLocalPref(k, prefs[k] as boolean);
    }
  });
  return out;
};

/**
 * UX audit W-10: product news never chosen, on a device in Europe: saved as
 * off on the profile, so the server (065, 230) sends none until the person
 * turns it on in Settings. Once per account; a choice already made stays.
 */
export const settleProductUpdatesDefault = async (timeZone?: string): Promise<'saved' | 'kept' | 'failed'> => {
  // The demo profile gets no news, and a start-up write there would rewrite
  // the demo's whole stored database (src/lib/demo/demoClient.ts persist).
  if (isDemoMode) return 'kept';
  if (!inEurope(timeZone)) return 'kept';
  // 'failed' (offline, server error): the caller tries again later, since the
  // server reads a missing choice as yes (Codex audit 12-17 #7).
  const prefs = await loadNotificationPrefs();
  if (!prefs) return 'failed';
  if (prefs.product_updates !== undefined) return 'kept';
  const { error } = await saveNotificationPrefs({ product_updates: false });
  return error ? 'failed' : 'saved';
};

/**
 * Saves one or more preferences in a single profile update (so a master
 * toggle can't leave push and email half-saved). The local cache is only
 * updated once the server accepted the change.
 */
export const saveNotificationPrefs = async (
  values: Partial<Record<NotificationPrefKey, boolean>>
): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not signed in');
    const { data: current, error: readError } = await supabase
      .from('profiles')
      .select('notification_preferences')
      .eq('id', user.id)
      .maybeSingle();
    if (readError) throw readError;
    const merged = { ...((current?.notification_preferences as Record<string, unknown>) || {}), ...values };
    const { error } = await supabase.from('profiles').update({ notification_preferences: merged }).eq('id', user.id);
    if (error) throw error;
    (Object.keys(values) as NotificationPrefKey[]).forEach((k) => {
      const v = values[k];
      if (typeof v === 'boolean') writeLocalPref(k, v);
    });
    return { error: null };
  } catch (error: any) {
    return { error: error instanceof Error ? error : new Error(error?.message || 'Could not save notification settings') };
  }
};

export const saveNotificationPref = (key: NotificationPrefKey, value: boolean): Promise<{ error: Error | null }> =>
  saveNotificationPrefs({ [key]: value });
