// @vitest-environment jsdom
/**
 * Site events (core/track.ts): demo_start, demo_complete and platform_click,
 * sent to GA4 only after a yes to analytics, with the page, its language,
 * the demo and the platform, and nothing about the person. Without consent
 * nothing is sent or queued, and links and demos work the same.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoComplete, initTracking, platformOf, track } from '../src/core/track';
import { platformLink } from '../src/core/platformLink';
import { APP_STORE_URL, signupUrl } from '../src/content/site';

describe('which way into the app a link is', () => {
  it('the App Store, Google Play (and an old TestFlight or APK link), the web sign-up with its spot', () => {
    expect(platformOf('https://play.google.com/store/apps/details?id=fun.bandwith.app')).toEqual({ platform: 'android', spot: '' });
    expect(platformOf(APP_STORE_URL)).toEqual({ platform: 'ios', spot: '' });
    expect(platformOf('https://testflight.apple.com/join/8zJGuprA')).toEqual({ platform: 'ios', spot: '' });
    expect(platformOf('https://github.com/bandwith-app/BandWith/releases/latest/download/BandWith.apk')).toEqual({ platform: 'android', spot: '' });
    expect(platformOf(signupUrl('site-hero'))).toEqual({ platform: 'web', spot: 'site-hero' });
    expect(platformOf(signupUrl('site-poll'))).toEqual({ platform: 'web', spot: 'site-poll' });
  });

  it('anything else is not a platform click', () => {
    for (const href of ['/get/', '/get/#ios', 'https://app.bandwith.fun/', 'https://app.bandwith.fun/academy/en/', 'https://bandwith.fun/features/stage/#try', 'mailto:ciao@bandwith.fun']) {
      expect(platformOf(href), href).toBeNull();
    }
  });
});

describe('the next step after a demo fits the device and the language', () => {
  it('iPhone or iPad: the App Store door; Android: the Google Play door; in the page’s language', () => {
    expect(platformLink('ios', 'en', 'site-poll')).toEqual({ href: '/get/#ios', platform: 'ios' });
    expect(platformLink('ios', 'it', 'site-poll')).toEqual({ href: '/it/get/#ios', platform: 'ios' });
    expect(platformLink('android', 'es', 'site-poll')).toEqual({ href: '/es/get/#android', platform: 'android' });
  });

  it('a computer: the web sign-up, with the spot it came from', () => {
    expect(platformLink('web', 'it', 'site-poll')).toEqual({ href: signupUrl('site-poll'), platform: 'web' });
  });
});

describe('events go out only with consent', () => {
  let gtag: ReturnType<typeof vi.fn>;
  const events = () => gtag.mock.calls.filter((c) => c[0] === 'event').map((c) => [c[1], c[2]]);

  beforeEach(() => {
    gtag = vi.fn();
    window.gtag = gtag;
    window.history.replaceState(null, '', '/it/features/rehearsals-polls/');
    document.body.dataset.page = 'rehearsals-polls';
    document.body.dataset.channel = 'rehearsals-polls';
    document.body.innerHTML =
      '<section id="try-demo"><div data-rp-demo><button type="button" data-act="vote">Tue</button><p>text</p></div></section>' +
      '<a id="tf" href="https://apps.apple.com/app/id6833975020" data-door="ios"><img src="/badges/app-store-en.svg" alt="Download on the App Store"></a>' +
      '<footer class="foot"><a id="su" href="https://app.bandwith.fun/?start=signup&amp;src=site-footer">Start</a></footer>';
  });
  afterEach(() => {
    document.documentElement.removeAttribute('data-consent');
    delete window.gtag;
  });

  it('pending or denied: nothing is sent', () => {
    for (const c of ['pending', 'denied']) {
      document.documentElement.setAttribute('data-consent', c);
      expect(track('demo_start', { demo_type: 'x' })).toBe(false);
    }
    expect(gtag).not.toHaveBeenCalled();
  });

  it('granted: the event carries the page without its language prefix, the language and its own fields', () => {
    document.documentElement.setAttribute('data-consent', 'granted');
    expect(track('platform_click', { platform: 'web', link_spot: 'site-hero' })).toBe(true);
    expect(events()).toEqual([['platform_click', { site_page: '/features/rehearsals-polls/', site_language: 'it', platform: 'web', link_spot: 'site-hero', transport_type: 'beacon' }]]);
  });

  it('on the page: the first demo tap, the demo’s point and a way into the app, once each per view where it counts', async () => {
    document.documentElement.setAttribute('data-consent', 'granted');
    initTracking();
    const btn = document.querySelector<HTMLButtonElement>('[data-act]')!;
    btn.click();
    btn.click();
    document.querySelector<HTMLElement>('#try-demo p')!.click(); // not a control
    demoComplete(btn);
    demoComplete(btn);
    const tf = document.getElementById('tf')!;
    tf.addEventListener('click', (e) => e.preventDefault()); // jsdom: no navigation
    tf.click();
    const su = document.getElementById('su')!;
    su.addEventListener('click', (e) => e.preventDefault());
    su.click();
    expect(events().map(([n, p]) => [n, (p as Record<string, string>).demo_type ?? (p as Record<string, string>).platform, (p as Record<string, string>).link_spot])).toEqual([
      ['demo_start', 'rehearsals-polls', undefined],
      ['demo_complete', 'rehearsals-polls', undefined],
      ['platform_click', 'ios', 'ios'],
      ['platform_click', 'web', 'site-footer'],
    ]);
    // Nothing personal: only these fields.
    for (const [, p] of events()) expect(Object.keys(p as object).sort().every((k) => ['demo_type', 'link_spot', 'platform', 'site_language', 'site_page', 'transport_type'].includes(k))).toBe(true);
  });
});
