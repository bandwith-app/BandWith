import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { checkoutHere, checkoutOpen, checkoutRefusal, parseCheckoutOffer, sandboxNoteShown } from '../checkout';

// The app's tsconfig has no Node types, hence the loose import.
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };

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

  it('the "Test checkout (sandbox)" note shows on the web only, never in the store builds (App Store 2.2)', () => {
    const o = (x: object) => parseCheckoutOffer({ plan: 'pro', ...x })!;
    const sandbox = [o({ ok: false, reason: 'off', sandbox: true })];
    expect(sandboxNoteShown(sandbox, 'web')).toBe(true);
    expect(sandboxNoteShown(sandbox, 'ios')).toBe(false);
    expect(sandboxNoteShown(sandbox, 'android')).toBe(false);
    expect(sandboxNoteShown([o({ ok: true })], 'web')).toBe(false);
    expect(sandboxNoteShown([], 'web')).toBe(false);
  });

  it('Settings › Plan asks sandboxNoteShown before writing the note', () => {
    const src = readFileSync(`${process.cwd()}/src/app/components/plans/PlanSection.tsx`, 'utf8');
    const at = src.indexOf("t('Test checkout (sandbox)')");
    expect(at).toBeGreaterThan(-1);
    expect(src.slice(Math.max(0, at - 160), at)).toMatch(/sandboxNoteShown\(buyPlans\)\s*&&\s*<span[^>]*>\{$/);
  });
});
