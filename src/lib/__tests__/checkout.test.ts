import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } }, isDemoMode: false }));

import { checkoutHere, checkoutOpen, checkoutRefusal, fetchWebPrices, openCheckout, parseCheckoutOffer, sandboxNoteShown, yearSaving } from '../checkout';

// The app's tsconfig has no Node types, hence the loose import.
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };

describe('checkout (L7): the server decides, the app only shows', () => {
  it('reads the offer; anything else is no offer', () => {
    expect(parseCheckoutOffer({ ok: true, reason: null, plan: 'pro', offering: 'founder', sandbox: false })).toEqual({ ok: true, reason: null, plan: 'pro', offering: 'founder', sandbox: false });
    expect(parseCheckoutOffer({ ok: 'yes', plan: 'bandleader', offering: 'x' })).toEqual({ ok: false, reason: null, plan: 'bandleader', offering: 'standard', sandbox: false });
    expect(parseCheckoutOffer({ ok: true, plan: 'pro', other_running: true, payment_late: true })).toMatchObject({ otherRunning: true, paymentLate: true });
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
    // 244 (review 12-13): the new refusals say why.
    expect(checkoutRefusal('granted')).toBe('BandWith already offers this band a plan.');
    expect(checkoutRefusal('pro_running')).toMatch(/Cancel it first/);
    expect(checkoutRefusal('nothing_to_cover')).toBe('None of your bands needs Bandleader right now.');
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

/**
 * Codex review F18 (12-13): Paddle is initialised once per client token,
 * with the first checkout's callback, so a second checkout in the same
 * session refreshed the FIRST band when it was paid. The callback of the
 * checkout that is open now runs.
 */
describe('checkout: the paid band is the one refreshed', () => {
  it('a second checkout in the same session calls its own onDone', async () => {
    let callback: ((e: { name?: string }) => void) | null = null;
    const paddle = {
      Environment: { set: vi.fn() },
      Initialize: vi.fn((o: { eventCallback: (e: { name?: string }) => void }) => (callback = o.eventCallback)),
      Checkout: { open: vi.fn() },
    };
    (window as unknown as { Paddle: unknown }).Paddle = paddle;
    invoke.mockResolvedValue({ data: { priceId: 'pri_1', clientToken: 'tok', customData: {} }, error: null });
    const first = vi.fn();
    const second = vi.fn();
    await openCheckout('band-1', 'pro', 'month', first);
    await openCheckout('band-2', 'pro', 'month', second);
    expect(paddle.Initialize).toHaveBeenCalledTimes(1);
    callback!({ name: 'checkout.completed' });
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    delete (window as unknown as { Paddle?: unknown }).Paddle;
  });
});

// UX audit 12-15, E-5: the web's prices come from Paddle's own preview, before tax.
describe('web prices (E-5)', () => {
  it('the yearly saving is whole percent against twelve months, none below 1%', () => {
    expect(yearSaving(1499, 14900)).toBe(17);
    expect(yearSaving(2499, 24900)).toBe(17);
    expect(yearSaving(1000, 12000)).toBeNull();
    expect(yearSaving(0, 14900)).toBeNull();
  });

  it('asks the checkout function for both periods and Paddle for one preview', async () => {
    invoke.mockReset();
    invoke.mockImplementation(async (_fn: string, o: { body: { period: string } }) => ({
      data: { environment: 'production', clientToken: 'live_tok', priceId: o.body.period === 'month' ? 'pri_m' : 'pri_y' },
      error: null,
    }));
    const preview = vi.fn(async () => ({
      data: {
        details: {
          lineItems: [
            { price: { id: 'pri_m' }, totals: { subtotal: '1499' }, formattedTotals: { subtotal: '$14.99' } },
            { price: { id: 'pri_y' }, totals: { subtotal: '14900' }, formattedTotals: { subtotal: '$149.00' } },
          ],
        },
      },
    }));
    (window as unknown as { Paddle: unknown }).Paddle = { Environment: { set: vi.fn() }, Initialize: vi.fn(), Checkout: { open: vi.fn() }, PricePreview: preview };
    await expect(fetchWebPrices('b1', 'pro')).resolves.toEqual({ month: '$14.99', year: '$149.00', yearSaves: 17 });
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(preview).toHaveBeenCalledWith({ items: [{ priceId: 'pri_m', quantity: 1 }, { priceId: 'pri_y', quantity: 1 }] });
  });

  it('a refused offer or a failed preview gives no prices (the buttons read Monthly / Yearly)', async () => {
    invoke.mockReset();
    invoke.mockResolvedValue({ data: { error: 'not_admin' }, error: null });
    await expect(fetchWebPrices('b1', 'pro')).resolves.toEqual({});
  });
});
