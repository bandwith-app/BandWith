import type { Door } from './device';
import { signupUrl, type SignupSpot } from '../content/site';
import { localizeHref, type Lang } from '../i18n/langs';

/**
 * The next step after a demo, for the device in the visitor's hand and in the
 * page's language: on an iPhone or iPad the Get page at the TestFlight door
 * (with its install video), on Android at the Google Play door, anywhere else the
 * web app's sign-up (it opens right there).
 */
export function platformLink(device: Door, lang: Lang, spot: SignupSpot): { href: string; platform: Door } {
  if (device === 'ios' || device === 'android') return { href: localizeHref(`/get/#${device}`, lang), platform: device };
  return { href: signupUrl(spot), platform: 'web' };
}
