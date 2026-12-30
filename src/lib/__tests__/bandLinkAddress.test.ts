import { describe, expect, it } from 'vitest';
import { isJoinRequestNews } from '@/lib/bandMembership';
import { isSignInReturn, CONFIRM_FLAG } from '@/lib/authCallback';
import { bandLinkReturn, forgetInvite, markInviteLink, openInvite, signUpReturnUrl } from '@/lib/pendingInvite';
import { bandLinkUrl, inviteTokenFromUrl, parseInviteCode } from '@/lib/services/invitations';

/**
 * The band's link has an address of its own, which the apps of 2.0.2 and 2.1.0 neither open nor read: they know
 * `?invite=` and a token with its dashes.
 */
const TOKEN = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
/** What 2.0.2 and 2.1.0 look for in a link tapped and in a code pasted. */
const OLD_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe('the address of the band’s link', () => {
  it('is nothing to the older apps', () => {
    const url = new URL(bandLinkUrl(TOKEN));
    expect(url.pathname).toBe('/join');
    expect(url.searchParams.has('invite')).toBe(false);
    expect(OLD_UUID.test(url.href)).toBe(false);
  });
  it('is read by this one: opened, or pasted with the message around it', () => {
    const url = bandLinkUrl(TOKEN);
    expect(inviteTokenFromUrl(url)).toBe(TOKEN);
    expect(parseInviteCode(url)).toBe(TOKEN);
    expect(parseInviteCode(`Join Hudson Line\n${url}\nBandWith: https://bandwith.fun/get/`)).toBe(TOKEN);
    expect(inviteTokenFromUrl(`${url}&code=abc`)).toBe(TOKEN);
    expect(inviteTokenFromUrl('https://app.bandwith.fun/join?band=nothing')).toBeNull();
  });
});

describe('a request arriving, or closing, while a card is open', () => {
  it('has the cards read again', () => {
    expect(isJoinRequestNews('system', { kind: 'join_request' })).toBe(true);
    expect(isJoinRequestNews('system', { kind: 'join_requests_many' })).toBe(true);
    expect(isJoinRequestNews('system', { kind: 'join_request_approved' })).toBe(false);
    expect(isJoinRequestNews('event_update', {})).toBe(false);
  });
});

describe('the confirmation email of an account made from the link', () => {
  it('comes back to the link, also on another device', () => {
    forgetInvite();
    openInvite(TOKEN);
    expect(bandLinkReturn()).toBeUndefined();
    markInviteLink(TOKEN);
    openInvite(TOKEN);
    expect(bandLinkReturn()).toEqual({ band: TOKEN.replace(/-/g, '') });
    forgetInvite(TOKEN);
  });

  it('uses the web app’s own address, which the sign-in service always accepts; the phone app takes it back', () => {
    const callback = (p?: Record<string, string>) => `app.example://auth/callback${p ? `?${new URLSearchParams(p)}` : ''}`;
    forgetInvite();
    expect(signUpReturnUrl(callback)).toBe(`app.example://auth/callback?${CONFIRM_FLAG}=1`);
    openInvite(TOKEN);
    markInviteLink(TOKEN);
    expect(signUpReturnUrl(callback)).toBe(`${window.location.origin}/join?band=${TOKEN.replace(/-/g, '')}`);
    forgetInvite(TOKEN);
    expect(isSignInReturn('https://app.bandwith.fun/join?band=x&code=abc')).toBe(true);
    expect(isSignInReturn('https://app.bandwith.fun/join?band=x')).toBe(false);
    expect(isSignInReturn('app.bandwith.mobile://auth/callback?code=abc')).toBe(true);
  });
});
