/**
 * 2.0: the account, then one screen. The wizard header ("STEP 2 OF 2") and the brand page's list read
 * the same lists, on every path.
 */
import { describe, it, expect } from 'vitest';
import { WIZARD_ORDER, brandPlan, flowScreen, wizardStep, wizardTotal } from '../onboardingSteps';

describe('wizardStep', () => {
  it('every path has two steps', () => {
    for (const path of ['creator', 'solo', 'joiner'] as const) expect(wizardTotal(path)).toBe(2);
    expect(wizardStep('creator', 'band')).toEqual({ step: 2, total: 2 });
    expect(wizardStep('solo', 'band')).toEqual({ step: 2, total: 2 });
    expect(wizardStep('joiner', 'profile')).toEqual({ step: 2, total: 2 });
    expect(wizardStep(null, 'account')).toEqual({ step: 1, total: 2 });
  });

  it('numbers every step of a path once, in order', () => {
    for (const path of ['creator', 'solo', 'joiner'] as const) {
      expect(WIZARD_ORDER[path].map((screen) => wizardStep(path, screen).step)).toEqual(WIZARD_ORDER[path].map((_, i) => i + 1));
    }
  });
});

describe('brandPlan', () => {
  it('lights the step the header shows, with the ones before it done', () => {
    for (const path of ['creator', 'solo'] as const) {
      for (const signedIn of [false, true]) {
        const screen = flowScreen(signedIn);
        const plan = brandPlan(path, screen);
        expect(plan).toMatchObject(wizardStep(path, screen));
        expect(plan.rows.filter((r) => r.state === 'current').map((r) => r.n)).toEqual([plan.step]);
        expect(plan.rows.filter((r) => r.state === 'done')).toHaveLength(plan.step - 1);
      }
    }
  });

  it('is about the account until there is one, then about the band', () => {
    expect(brandPlan('creator', 'account').subject).toBe('account');
    expect(brandPlan('creator', 'band').subject).toBe('band');
  });
});
