/**
 * The brand page beside the onboarding (open iPhone Duo, iPad, a computer): its named steps and the
 * wizard header's "STEP 1 OF 2" are the same count.
 */
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { DuoAuthBrand } from '../DuoAuthLayout';
import { StepIndicator } from '../OnboardingChrome';
import { brandPlan, wizardStep } from '../onboardingSteps';
import { setLocalePref, t } from '@/lib/i18n';

const rows = (container: HTMLElement) =>
  [...container.querySelectorAll('ol > li')].map((li) => ({ text: (li.textContent ?? '').trim(), lit: li.getAttribute('aria-current') === 'step' }));
const headline = (container: HTMLElement) => container.querySelector('.bw-display-lg')?.textContent ?? '';

beforeEach(() => setLocalePref('en'));

describe('The brand page’s steps', () => {
  it('names the two steps and where they end, and lights the one on screen', () => {
    const first = render(<DuoAuthBrand plan={brandPlan('creator', 'account')} />);
    expect(headline(first.container)).toBe('Set upyour account.');
    expect(rows(first.container)).toEqual([{ text: '1  Create account', lit: true }, { text: '2  How do you start?', lit: false }, { text: 'Home', lit: false }]);
    // An invite, a band or none: not chosen yet, so nobody is told to set up a band (12-13, and 2.0).
    expect(first.container.querySelector('ol')!.textContent).not.toMatch(/\bband/i);
    first.unmount();
    const second = render(<DuoAuthBrand plan={brandPlan('creator', 'band')} />);
    expect(headline(second.container)).toBe('Set upyour band.');
    expect(rows(second.container).filter((r) => r.lit)).toEqual([{ text: '2  Your band', lit: true }]);
  });

  it('is translated', () => {
    setLocalePref('it');
    const { container } = render(<DuoAuthBrand plan={brandPlan('creator', 'account')} />);
    expect(headline(container)).toBe(`${t('Set up')}${t('your account.')}`);
    expect(t('How do you start?')).not.toBe('How do you start?');
    expect(container.textContent).toContain(t('How do you start?'));
  });

  it('without a plan (sign in, joining) it is the plain brand page', () => {
    const { container } = render(<DuoAuthBrand />);
    expect(headline(container)).toBe('Run theband.');
    expect(container.querySelector('ol')).toBeNull();
  });
});

describe('The wizard header’s pills', () => {
  it('draw one pill per step of the path', () => {
    const { step, total } = wizardStep('joiner', 'profile');
    const { container } = render(<StepIndicator step={step} total={total} />);
    expect(container.querySelectorAll('span')).toHaveLength(total);
  });
});
