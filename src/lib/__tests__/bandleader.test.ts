import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { bandleaderAdvice, bandleaderBandLine, parseBandleaderOffer, type BandleaderBand, type BandleaderOffer } from '../bandleader';
import { planLine } from '../planText';
import type { Entitlements } from '../plans';

const now = new Date('2026-12-01T12:00:00Z');
const band = (over: Partial<BandleaderBand> = {}): BandleaderBand => ({
  bandId: 'b1',
  name: 'The Low Notes',
  plan: 'free',
  paidBy: null,
  covered: false,
  coveredUntil: null,
  otherEndsAt: null,
  grantUntil: null,
  needsPro: false,
  ...over,
});
const offer = (bands: BandleaderBand[], over: Partial<BandleaderOffer> = {}): BandleaderOffer => ({
  eligible: bands.length >= 2,
  cap: 5,
  account: null,
  bands,
  ...over,
});

describe('bandleader: reading the server’s offer (222 bw_bandleader_offer)', () => {
  it('reads every field, snake case to camel case', () => {
    const o = parseBandleaderOffer({
      eligible: true,
      cap: 5,
      account: { status: 'active', current_period_end: '2026-12-31T00:00:00Z', cancel_at: null },
      bands: [
        { band_id: 'b1', name: 'Hudson Horns', plan: 'bandleader', paid_by: 'me', covered: true, covered_until: null, other_ends_at: null, grant_until: null, needs_pro: true },
        { band_id: 'b2', name: 'Jersey Shore Trio', plan: 'pro', paid_by: 'other', covered: false, covered_until: null, other_ends_at: '2026-12-20T00:00:00Z', grant_until: null, needs_pro: true },
      ],
    });
    expect(o?.eligible).toBe(true);
    expect(o?.cap).toBe(5);
    expect(o?.account).toEqual({ status: 'active', currentPeriodEnd: '2026-12-31T00:00:00Z', cancelAt: null });
    expect(o?.bands[1]).toMatchObject({ bandId: 'b2', paidBy: 'other', otherEndsAt: '2026-12-20T00:00:00Z', needsPro: true });
  });

  it('anything unreadable is no offer, and unknown values are dropped', () => {
    expect(parseBandleaderOffer(null)).toBeNull();
    expect(parseBandleaderOffer('x')).toBeNull();
    const o = parseBandleaderOffer({ eligible: 'yes', cap: -2, bands: [{ band_id: 'b', name: 'x', plan: 'gold', paid_by: 'boss' }, { name: 'no id' }] });
    expect(o).toEqual({ eligible: false, cap: null, account: null, bands: [expect.objectContaining({ bandId: 'b', plan: 'free', paidBy: null })] });
  });
});

describe('bandleader: the advice before paying (plan §0.2)', () => {
  it('one admin band: never offered', () => {
    expect(bandleaderAdvice(offer([band({ needsPro: true })]))).toBeNull();
    expect(bandleaderAdvice(null)).toBeNull();
  });

  it('only one band needs Pro: Pro on that band costs less', () => {
    const a = bandleaderAdvice(offer([band({ name: 'Hudson Horns', needsPro: true }), band({ bandId: 'b2' })]));
    expect(a).toEqual({ kind: 'pro_cheaper', text: 'Only Hudson Horns needs Pro right now. Pro on that band costs less than Bandleader.' });
  });

  it('no band needs Pro yet', () => {
    expect(bandleaderAdvice(offer([band(), band({ bandId: 'b2' })]))?.kind).toBe('none');
  });

  it('two or more need Pro: one payment for all of them, with the cap', () => {
    const two = bandleaderAdvice(offer([band({ needsPro: true }), band({ bandId: 'b2', needsPro: true }), band({ bandId: 'b3' })]));
    expect(two).toEqual({ kind: 'bandleader', text: '2 of your bands need Pro. Bandleader gives Pro to up to 5 bands you run, with one payment.' });
  });

  it('the payer: how many bands the plan covers', () => {
    const a = bandleaderAdvice(
      offer([band({ covered: true, plan: 'bandleader' }), band({ bandId: 'b2', covered: true, plan: 'bandleader' }), band({ bandId: 'b3' })], {
        account: { status: 'active', currentPeriodEnd: null, cancelAt: null },
      }),
    );
    expect(a).toEqual({ kind: 'payer', text: 'Your Bandleader plan covers 2 of 5 bands.' });
  });
});

describe('bandleader: one line per band', () => {
  it('covered, leaving, paid by someone else, paid by you, offered, trial, free', () => {
    expect(bandleaderBandLine(band({ covered: true, plan: 'bandleader' }), now)).toBe('Covered by your Bandleader plan.');
    expect(bandleaderBandLine(band({ plan: 'bandleader', coveredUntil: '2026-12-20T12:00:00Z' }), now)).toMatch(/^Covered until .*2026.*: you’re no longer its admin\.$/);
    expect(bandleaderBandLine(band({ plan: 'pro', paidBy: 'other', otherEndsAt: '2026-12-20T12:00:00Z' }), now)).toMatch(/^On Pro, paid by another admin\. It can join Bandleader on .*2026\.$/);
    expect(bandleaderBandLine(band({ plan: 'pro', paidBy: 'other' }), now)).toBe('On Pro, paid by another admin.');
    expect(bandleaderBandLine(band({ plan: 'pro', paidBy: 'me' }), now)).toBe('On Pro, paid by you. Bandleader covers it once that plan ends.');
    // 12-20 #174 (migration 280): a Bandleader takes a band's founding months: said before paying.
    expect(bandleaderBandLine(band({ plan: 'pro', paidBy: 'bandwith', grantUntil: '2027-03-01T12:00:00Z', foundingUntil: '2027-03-01T12:00:00Z' }), now))
      .toMatch(/^Founding months until .*2027\. Bandleader covers it from the first payment, and they end then\.$/);
    expect(parseBandleaderOffer({ eligible: true, bands: [{ band_id: 'b1', plan: 'pro', paid_by: 'bandwith', founding_until: '2027-03-01T12:00:00Z' }] })?.bands[0].foundingUntil)
      .toBe('2027-03-01T12:00:00Z');
    expect(bandleaderBandLine(band({ plan: 'pro', paidBy: 'bandwith' }), now)).toBe('Offered by BandWith.');
    expect(bandleaderBandLine(band({ plan: 'pro' }), now)).toBe('On a Pro trial.');
    expect(bandleaderBandLine(band({ needsPro: true }), now)).toBe('On Free, at a Free limit.');
    expect(bandleaderBandLine(band(), now)).toBe('On Free.');
  });
});

describe('plan text: a Bandleader band', () => {
  const ent = (over: Partial<Entitlements>): Entitlements => ({
    enforced: true, plan: 'bandleader', source: 'paddle', status: 'active', trialEndsAt: null, grantUntil: null,
    isPayer: false, isAdmin: true, limits: {}, usage: {}, checkout: false, notice: null, ...over,
  });
  it('says whose Bandleader plan covers it', () => {
    expect(planLine(ent({ isPayer: true }), now)).toBe('Covered by your Bandleader plan.');
    expect(planLine(ent({}), now)).toBe('Covered by another admin’s Bandleader plan.');
  });
});
