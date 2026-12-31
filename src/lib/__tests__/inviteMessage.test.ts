import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inviteMessage } from '../inviteMessage';
import { bandLinkMessage } from '../services/bandLink';
import { OTHER_PLATFORMS } from '../../../academy/content/ios';

afterEach(() => void vi.restoreAllMocks());
const invite = { band: 'Velvet Static', email: 'sam@example.com', url: 'https://app.bandwith.fun/invite/abc', code: 'abc' };

describe('the message that goes with an invite', () => {
  it('says which address it is for, the link, and both stores', () => {
    const text = inviteMessage(invite);
    for (const part of ['Velvet Static', 'sam@example.com', invite.url, 'apps.apple.com', 'play.google.com']) expect(text).toContain(part);
  });

  it('from an iPhone or iPad names no other store: our page has them all', () => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    const text = inviteMessage(invite);
    expect(text).not.toMatch(OTHER_PLATFORMS);
    expect(text).not.toContain('play.google.com');
    expect(text).toContain('https://bandwith.fun/get/');
  });
});

describe('the message that goes with the band’s link', () => {
  it('says where the app is, on both stores', () => {
    const text = bandLinkMessage('Velvet Static', 'abc', 'Leo');
    for (const part of ['Velvet Static', '/join?band=abc', 'apps.apple.com', 'play.google.com']) expect(text).toContain(part);
  });

  it('from an iPhone or iPad names no other store', () => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    const text = bandLinkMessage('Velvet Static', 'abc', 'Leo');
    expect(text).not.toMatch(OTHER_PLATFORMS);
    expect(text).not.toContain('play.google.com');
    expect(text).toContain('https://bandwith.fun/get/');
  });
});
