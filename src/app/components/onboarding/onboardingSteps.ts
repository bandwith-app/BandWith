import type { OnboardingPath } from '@/lib/OnboardingContext';

/* ─────────────────────────────────────────────────────────────────────────
 * The onboarding's steps, in one place. The wizard header ("STEP 2 OF 2")
 * and the brand page's named list count from these lists, so they cannot
 * disagree. 2.0: the account, then one screen; the rest is on Home.
 * ───────────────────────────────────────────────────────────────────────── */

/** A screen that counts as a step. */
export type WizardScreen = 'account' | 'band' | 'profile';

/** The steps of each path, in order. */
export const WIZARD_ORDER: Record<OnboardingPath, readonly WizardScreen[]> = {
  creator: ['account', 'band'],
  solo: ['account', 'band'],
  joiner: ['account', 'profile'],
};

const orderOf = (path: OnboardingPath | null | undefined) => WIZARD_ORDER[path ?? 'creator'];

/** How many steps a path has. */
export function wizardTotal(path: OnboardingPath | null | undefined): number {
  return orderOf(path).length;
}

/** Step number and total for a screen, depending on the onboarding path. */
export function wizardStep(path: OnboardingPath | null | undefined, screen: WizardScreen): { step: number; total: number } {
  const order = orderOf(path);
  const i = order.indexOf(screen);
  return { step: i < 0 ? 1 : i + 1, total: order.length };
}

/** The screen OnboardingFlow shows on the creator and solo paths: signed out, the account form. */
export function flowScreen(isAuthenticated: boolean): WizardScreen {
  return isAuthenticated ? 'band' : 'account';
}

export type BrandRowState = 'done' | 'current' | 'upcoming';

export interface BrandRow {
  id: WizardScreen;
  n: number;
  state: BrandRowState;
}

export interface BrandPlan {
  /** What the headline is about: the account until it is there, then the band. */
  subject: 'account' | 'band';
  rows: BrandRow[];
  /** The step the header shows ("STEP {step} OF {total}"). */
  step: number;
  total: number;
}

/** The brand page's list for the screen shown. */
export function brandPlan(path: 'creator' | 'solo', screen: WizardScreen): BrandPlan {
  const { step, total } = wizardStep(path, screen);
  return {
    subject: screen === 'account' ? 'account' : 'band',
    rows: WIZARD_ORDER[path].map((id, i) => ({ id, n: i + 1, state: step > i + 1 ? 'done' : step === i + 1 ? 'current' : 'upcoming' })),
    step,
    total,
  };
}
