/**
 * Links that open inside the app (feedback 12-20, case 56).
 *
 * A song's links (YouTube, Ultimate Guitar, Dropbox, any https page) and the
 * links in a chat message open in the in-app browser on a phone or tablet,
 * with Close (Done on iPhone) back to the same screen, like the big "Open in
 * Spotify" button already did. Maps, WhatsApp, the phone, text messages,
 * mail and payment links keep their own app. On a computer (the web) a link
 * opens a new tab, as before.
 */
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { openExternal } from '@/lib/nativeFiles';
import { lockGate } from '@/lib/liveLock';
import { isInternalAppUrl } from '@/lib/internalUrl';
import { APP_URL } from '@/lib/appUrl';
import { openInviteToken } from '@/lib/inviteOpen';
import { inviteTokenFromUrl } from '@/lib/services/invitations';

const OWN_APP_SCHEMES = /^(tel|sms|mailto|whatsapp|geo|maps|comgooglemaps|waze|venmo|cashme|zellepay):/i;

/** Hosts whose links belong in their own app (maps, WhatsApp, payments). */
const OWN_APP_HOSTS: Array<(host: string, path: string) => boolean> = [
  // Maps
  (h) => /^maps\.google\.[a-z.]+$/.test(h),
  (h, p) => /^(www\.)?google\.[a-z.]+$/.test(h) && /^\/maps(\/|$)/.test(p),
  (h) => h === 'maps.app.goo.gl',
  (h, p) => h === 'goo.gl' && /^\/maps(\/|$)/.test(p),
  (h) => h === 'maps.apple.com',
  (h) => h === 'waze.com' || h.endsWith('.waze.com'),
  // WhatsApp
  (h) => h === 'wa.me' || h === 'api.whatsapp.com' || h === 'chat.whatsapp.com',
  // Payments
  (h) => h === 'venmo.com' || h.endsWith('.venmo.com'),
  (h) => h === 'paypal.me' || h === 'www.paypal.me' || h === 'paypal.com' || h.endsWith('.paypal.com'),
  (h) => h === 'cash.app',
  (h) => h === 'buy.stripe.com' || h === 'checkout.stripe.com',
  (h) => h === 'square.link' || h === 'checkout.square.site',
  (h) => h === 'enroll.zellepay.com' || h === 'zellepay.com' || h === 'www.zellepay.com',
];

/** True when the link has an app of its own (maps, WhatsApp, the phone, mail, payments). */
export function keepsOwnApp(url: string): boolean {
  if (OWN_APP_SCHEMES.test(url.trim())) return true;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase();
  return OWN_APP_HOSTS.some((test) => test(host, u.pathname));
}

/** The token of our own invite link (`<app>/invite?invite=`, or `/?invite=` sent before), else null. */
function ownInviteToken(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase() === new URL(APP_URL).hostname ? inviteTokenFromUrl(url) : null;
  } catch {
    return null;
  }
}

const isWebLink = (url: string) => /^https?:\/\//i.test(url.trim());

/**
 * Opens a link: inside the app (in-app browser, with Close) on a phone or
 * tablet, unless it has an app of its own; a new tab on the web. A script,
 * an address of the app itself or anything that isn't a link is never opened.
 */
export async function openLinkInApp(url: string): Promise<void> {
  if (lockGate()) return;
  const link = (url || '').trim();
  if (!link || isInternalAppUrl(link)) return;
  if (!isWebLink(link) && !OWN_APP_SCHEMES.test(link)) return;
  if (Capacitor.isNativePlatform() && isWebLink(link) && !keepsOwnApp(link)) {
    // Fourth walk U3: an invite of ours is the app's to open; in the in-app browser the person is signed out.
    // Our other links (/get, a quote, a sub's reply page) stay web pages.
    const invite = ownInviteToken(link);
    if (invite) return openInviteToken(invite);
    try {
      await Browser.open({ url: link });
      return;
    } catch {
      // No in-app browser: the system opens it.
    }
  }
  await openExternal(link);
}
