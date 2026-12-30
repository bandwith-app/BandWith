import { Capacitor } from '@capacitor/core';
import { t } from '@/lib/i18n';
import { APP_STORE_URL, PLAY_STORE_URL } from './storeBanner';

/** Where the app is, at the end of a message that invites. */
export const whereTheAppIs = (): string[] =>
  Capacitor.getPlatform() === 'ios' ? ['BandWith: https://bandwith.fun/get/'] : [`App Store: ${APP_STORE_URL}`, `Google Play: ${PLAY_STORE_URL}`];

/**
 * What goes with one person's invite: the link, the address it is for (another one is asked again: walk A2),
 * and where the app is. From an iPhone or iPad, our page with every store: Apple wants no other store named there (2.3.10).
 */
export const inviteMessage = (invite: { band?: string | null; email?: string | null; url?: string | null; code: string }): string =>
  [
    invite.band ? t('Join {band} on BandWith: gigs, rehearsals and setlists in one app.', { band: invite.band }) : t('Join our band on BandWith.'),
    invite.email ? t('Sign up with {email}.', { email: invite.email }) : null,
    invite.url ?? t('Invite code: {code}', { code: invite.code }),
    ...whereTheAppIs(),
  ].filter(Boolean).join('\n');
