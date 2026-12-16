import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { OnboardingSheet, CLOCK_CLEAR_END } from '../OnboardingChrome';

// iPhone Duo, closed: the clock block sat over the sheet's close button and
// the wizard titles (ux-band 12-15, W1 Duo shots). The rows step left of it.

afterEach(cleanup);

describe('Onboarding clears the Duo clock when closed', () => {
  it('the rule only applies closed with the clock on the right', () => {
    expect(CLOCK_CLEAR_END).toContain('[data-bw-posture=closed][data-bw-status-edge=right]');
    expect(CLOCK_CLEAR_END).toContain('--bw-status-clear-x');
  });

  it('a sheet’s title row (with its close button) steps aside', () => {
    render(
      <OnboardingSheet title="Invite details" onClose={() => {}} closeIcon={<span>x</span>}>
        <p>body</p>
      </OnboardingSheet>,
    );
    const row = screen.getByRole('button', { name: 'Close' }).parentElement!;
    expect(row.className).toContain(CLOCK_CLEAR_END);
  });
});
