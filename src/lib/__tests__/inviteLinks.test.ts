/**
 * A band invite opens the installed app, on iPhone and on Android, and nothing else of the web app does: sign-in,
 * password reset, the client's pages and the calendars stay in the browser.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { bandLinkUrl, inviteLink, parseInviteCode } from '../services/invitations';
import { inviteLink as serverLink } from '../../../supabase/functions/_shared/invite-email';
import { EMAIL_TEMPLATES } from '../../../supabase/functions/_shared/email-templates';
import { APP_STORE_URL, PLAY_STORE_URL } from '../storeBanner';
import { APP_URL } from '../appUrl';

let read: (path: string) => string;
beforeAll(async () => {
  const FS = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  read = (path) => readFileSync(path, 'utf8');
});

const TOKEN = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';
const OLD = `${APP_URL}/?invite=${TOKEN}`;
const NOT_INVITES = [
  '/', '/?go=invite&band=b1', '/?go=gig&band=b1', '/?start=signup', '/?auth=sign-in', '/?auth=reset', '/invite', '/invite?invite=', '/invites?invite=x',
  '/auth/callback?code=x', '/auth/callback?code=x&type=recovery', '/auth/callback?token_hash=x&type=signup', '/quote.html?t=x', '/rider.html?t=x', '/contract.html?t=x',
  '/deputy.html?t=x', '/deputy.html?stop=x', '/unsubscribe.html?u=x&s=y', '/calendar.ics?token=x', '/academy/', '/legal/terms.html', '/auth/callback?invite=x', '/quote.html?invite=x',
].map((p) => APP_URL + p);

/** As Apple matches a component: `*` any text, `?` one character; every query item named has to match. */
const glob = (pattern: string, value: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`).test(value);
type Component = { '/': string; '?'?: Record<string, string> };
const onIphone = (link: string) => {
  const url = new URL(link);
  const { applinks } = JSON.parse(read('public/.well-known/apple-app-site-association')) as { applinks: { details: { appIDs: string[]; components: Component[] }[] } };
  expect(applinks.details.map((d) => d.appIDs)).toEqual([['EXXP64DV5K.app.bandwith.mobile']]);
  return applinks.details[0].components.some((c) => glob(c['/'], url.pathname) && Object.entries(c['?'] ?? {}).every(([k, p]) => glob(p, url.searchParams.get(k) ?? '')));
};
/** The one verified filter of the manifest; Android sees the path, never the query. */
const onAndroid = (link: string) => {
  const url = new URL(link);
  const verified = [...read('android/app/src/main/AndroidManifest.xml').matchAll(/<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/g)];
  expect(verified).toHaveLength(1);
  const data = [...verified[0][1].matchAll(/<data ([^>]*)\/>/g)].map((m) => m[1]);
  expect(data).toHaveLength(2);
  return data.some((d) => {
    const of = (name: string) => d.match(new RegExp(`android:${name}="([^"]*)"`))?.[1];
    return of('scheme') === url.protocol.slice(0, -1) && of('host') === url.host && of('path') === url.pathname;
  });
};

describe('the link of an invite', () => {
  it('opens the installed app on both; on iPhone the older one too', () => {
    const link = inviteLink(TOKEN);
    expect(link).toBe(`${APP_URL}/invite?invite=${TOKEN}`);
    expect([onIphone(link), onAndroid(link), onIphone(OLD)]).toEqual([true, true, true]);
  });

  it('nothing else of the web app opens it', () => {
    expect(NOT_INVITES.filter(onIphone)).toEqual([]);
    // With no token, Android would open the app on its Home: nobody is given that address.
    expect(NOT_INVITES.filter(onAndroid).filter((l) => !['/invite', '/join'].includes(new URL(l).pathname))).toEqual([]);
  });

  it('the band’s link: Android’s new app takes it; on iPhone it stays in the browser, so the older apps never get it', () => {
    const link = bandLinkUrl(TOKEN);
    expect([onAndroid(link), onIphone(link)]).toEqual([true, false]);
    const vercel = JSON.parse(read('vercel.json')) as { rewrites: unknown[] };
    expect(vercel.rewrites).toContainEqual({ source: '/join', destination: '/index.html' });
  });

  it('every app version reads it, pasted or opened; the web answers it', () => {
    expect(parseInviteCode(inviteLink(TOKEN))).toBe(TOKEN);
    expect(parseInviteCode(OLD)).toBe(TOKEN);
    const vercel = JSON.parse(read('vercel.json')) as { rewrites: unknown[]; headers: { source: string; headers: unknown[] }[] };
    expect(vercel.rewrites).toContainEqual({ source: '/invite', destination: '/index.html' });
    // The file has no extension: said to be JSON, or Apple doesn't read it.
    expect(vercel.headers.find((h) => h.source === '/.well-known/apple-app-site-association')?.headers).toContainEqual({ key: 'Content-Type', value: 'application/json' });
  });

  it('the server sends the new one only when told that the web app answering it is out', () => {
    expect(serverLink(APP_URL, TOKEN)).toBe(OLD);
    expect(serverLink(APP_URL, TOKEN, '')).toBe(OLD);
    expect(serverLink(APP_URL, TOKEN, '/invite')).toBe(inviteLink(TOKEN));
    for (const fn of ['invite-member', 'send-email']) expect(read(`supabase/functions/${fn}/index.ts`)).not.toMatch(/\/\?invite=/);
  });

  it('the app asks for this one domain, and the Android file names the app of Google Play', () => {
    const domains = read('ios/App/App/App.entitlements').match(/associated-domains<\/key>\s*<array>([\s\S]*?)<\/array>/)![1];
    expect([...domains.matchAll(/<string>(.*?)<\/string>/g)].map((m) => m[1])).toEqual([`applinks:${new URL(APP_URL).host}`]);
    const [android] = JSON.parse(read('public/.well-known/assetlinks.json')) as { target: { package_name: string; sha256_cert_fingerprints: string[] } }[];
    expect(android.target.package_name).toBe('fun.bandwith.app');
    // Google Play's keys: the one in use, its post-quantum one, and the one before Dec 7, 2026, which older phones may still get. Never the upload key.
    expect(android.target.sha256_cert_fingerprints).toHaveLength(3);
    for (const print of android.target.sha256_cert_fingerprints) expect(print).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});

describe('the app in the emails of who is new', () => {
  it.each([['band-invite', 'Accept invite'], ['invite-reminder', 'Accept invite'], ['welcome', 'Open BandWith']] as const)('%s: both stores, after its one button', (name, button) => {
    const { html } = EMAIL_TEMPLATES[name];
    for (const store of [APP_STORE_URL, PLAY_STORE_URL]) expect(html.indexOf(store)).toBeGreaterThan(html.indexOf(button));
    expect(html).toBe(read(`supabase/email-templates/${name}.html`));
  });

  it('the confirmation too, under its code and its link', () => {
    // In English: the file chooses its language inside (signInEmails.test.ts).
    const html = read('supabase/email-templates/confirm-signup.html').replace(/\{\{if eq \$l [\s\S]*?\{\{else\}\}([\s\S]*?)\{\{end\}\}/g, '$1');
    for (const store of [APP_STORE_URL, PLAY_STORE_URL]) expect(html.indexOf(store)).toBeGreaterThan(html.indexOf('Confirm with this link'));
  });
});
