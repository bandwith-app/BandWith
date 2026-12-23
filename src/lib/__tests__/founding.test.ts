import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { founderLines, foundingPromise, parseFounderStatus, type FounderStatus } from '../founding';
import type { Entitlements } from '../plans';

const now = new Date('2027-02-01T12:00:00Z');
const ent = (over: Partial<Entitlements> = {}): Entitlements => ({
  enforced: true, plan: 'pro', source: 'grant', status: 'active', trialEndsAt: null, grantUntil: '2027-04-01T04:00:00Z',
  isPayer: false, isAdmin: true, limits: {}, usage: {}, checkout: false, notice: null, ...over,
});
const status = (over: Partial<FounderStatus> = {}): FounderStatus => ({
  founder: true, partner: false, windowUntil: '2027-04-01T04:00:00Z', bandleaderFounder: true, upcoming: null, ...over,
});

describe('founding: reading the server (220 bw_founder_status)', () => {
  it('reads every field; anything else is no status', () => {
    expect(parseFounderStatus({ founder: true, partner: false, window_until: '2027-04-01T04:00:00Z', bandleader_founder: true })).toEqual(status());
    expect(parseFounderStatus({ founder: 'yes', window_until: 3 })).toEqual({ founder: false, partner: false, windowUntil: null, bandleaderFounder: false, upcoming: null });
    expect(parseFounderStatus({ upcoming: { before: '2027-04-01', free_pro: true } })?.upcoming).toEqual({ before: '2027-04-01', freePro: true });
    expect(parseFounderStatus({ upcoming: { free_pro: true } })?.upcoming).toBeNull();
    expect(parseFounderStatus(null)).toBeNull();
  });
});

describe('founding: the promise before the plans start (312)', () => {
  it('the price, with the free months only when the band will have them; nothing when the server says nothing', () => {
    const say = (freePro: boolean) => foundingPromise(status({ founder: false, upcoming: { before: '2027-04-01', freePro } }))?.body;
    expect(say(false)).toBe('Choose a plan before April 1, 2027 and the founding price stays for as long as the plan is active.');
    expect(say(true)).toBe('When plans start, this band has Pro free until April 1, 2027. Choose a plan before then and the founding price stays for as long as the plan is active.');
    expect(foundingPromise(status())).toBeNull();
    expect(foundingPromise(null)).toBeNull();
  });
});

describe('founding: the lines in Settings → Plan (plan §0.4)', () => {
  it('in the window, on the founding grant: Pro free until the date, the price kept if chosen before', () => {
    expect(founderLines(status(), ent(), now)).toEqual({
      title: 'Founding band',
      body: expect.stringMatching(/^Pro is free until .*2027\. Choose a plan before then and the founding price stays for as long as the plan is active\.$/),
    });
  });

  it('in the window, on a trial or Free: choose before the date', () => {
    expect(founderLines(status(), ent({ source: 'trial' }), now)?.body).toMatch(/^Choose a plan before .*2027 and the founding price stays/);
  });

  it('12-20 #174: in the window, a plan already paid (web or store): the founding price is kept, nothing to choose', () => {
    for (const source of ['paddle', 'apple', 'google'] as const) {
      expect(founderLines(status(), ent({ source }), now)?.body).toBe('Your plan keeps the founding price for as long as it stays active.');
    }
  });

  it('after the window, a plan bought at the founding price: kept while active', () => {
    expect(founderLines(status({ windowUntil: '2027-01-15T00:00:00Z' }), ent({ source: 'apple' }), now)?.body).toBe(
      'Your plan keeps the founding price for as long as it stays active.',
    );
  });

  it('nothing for a band that is not founding, for members, or while the plans are off', () => {
    expect(founderLines(status({ founder: false }), ent(), now)).toBeNull();
    expect(founderLines(status(), ent({ isAdmin: false }), now)).toBeNull();
    expect(founderLines(status(), ent({ enforced: false }), now)).toBeNull();
    expect(founderLines(null, ent(), now)).toBeNull();
  });
});
