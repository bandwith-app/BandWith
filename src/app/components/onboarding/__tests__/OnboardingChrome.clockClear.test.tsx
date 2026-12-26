import { describe, it, expect } from 'vitest';
import { CLOCK_CLEAR_END } from '../OnboardingChrome';

// iPhone Duo, closed: the clock block sat over the wizard titles (ux-band 12-15, W1 Duo shots). The rows step left of it.

describe('Onboarding clears the Duo clock when closed', () => {
  it('the rule only applies closed with the clock on the right', () => {
    expect(CLOCK_CLEAR_END).toContain('[data-bw-posture=closed][data-bw-status-edge=right]');
    expect(CLOCK_CLEAR_END).toContain('--bw-status-clear-x');
  });
});
