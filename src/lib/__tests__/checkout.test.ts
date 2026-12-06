import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { checkoutHere, checkoutOpen, checkoutRefusal, parseCheckoutOffer } from '../checkout';

describe('checkout (L7): the server decides, the app only shows', () => {
  it('reads the offer; anything else is no offer', () => {
    expect(parseCheckoutOffer({ ok: true, reason: null, plan: 'pro', offering: 'founder', sandbox: false })).toEqual({ ok: true, reason: null, plan: 'pro', offering: 'founder', sandbox: false });
    expect(parseCheckoutOffer({ ok: 'yes', plan: 'bandleader', offering: 'x' })).toEqual({ ok: false, reason: null, plan: 'bandleader', offering: 'standard', sandbox: false });
    expect(parseCheckoutOffer({ plan: 'maestro' })).toBeNull();
    expect(parseCheckoutOffer(null)).toBeNull();
  });

  it('buttons when the server says yes, or for the listed test band while checkout is off', () => {
    const o = (x: object) => parseCheckoutOffer({ plan: 'pro', ...x });
    expect(checkoutOpen(o({ ok: true }))).toBe(true);
    expect(checkoutOpen(o({ ok: false, reason: 'off', sandbox: true }))).toBe(true);
    expect(checkoutOpen(o({ ok: false, reason: 'off' }))).toBe(false);
    expect(checkoutOpen(o({ ok: false, reason: 'already_paid', sandbox: true }))).toBe(false);
    expect(checkoutOpen(null)).toBe(false);
  });

  it('the web takes the payment; the phone and tablet apps wait for the stores (L7b)', () => {
    expect(checkoutHere('web')).toBe(true);
    expect(checkoutHere('ios')).toBe(false);
    expect(checkoutHere('android')).toBe(false);
  });

  it('every refusal has words', () => {
    expect(checkoutRefusal('already_paid')).toBe('This band already has a paid plan.');
    expect(checkoutRefusal('needs_two_bands')).toMatch(/two or more bands/);
    expect(checkoutRefusal('off')).toBe('Plans are not open yet.');
    expect(checkoutRefusal(undefined)).toBe('Could not open the checkout. Try again.');
  });
});
