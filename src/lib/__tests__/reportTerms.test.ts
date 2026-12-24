// App Store guideline 1.2: the Terms say it, and every way in accepts them.
import { describe, expect, it } from 'vitest';
import terms from '../../../public/legal/terms.html?raw';
import privacy from '../../../public/legal/privacy.html?raw';
import privacyEs from '../../../public/legal/privacy-es.html?raw';
import privacyIt from '../../../public/legal/privacy-it.html?raw';
import signUp from '@/app/components/onboarding/AccountCreation.tsx?raw';
import signIn from '@/app/components/onboarding/SignInScreen.tsx?raw';

describe('Terms: no tolerance for objectionable content or abusive people', () => {
  it('says what is not allowed, and that content goes and accounts close', () => {
    expect(terms).toMatch(/No tolerance for objectionable content or abusive people/);
    expect(terms).toMatch(/every report within 24 hours, remove what breaks this rule and close the accounts/);
  });
  it('the privacy page says what a report keeps', () => {
    // The app opens the Italian and Spanish pages too: the same bullets and the same date.
    for (const page of [privacy, privacyIt, privacyEs]) {
      expect(page).toMatch(/id="reports"/);
      expect(page).toMatch(/24 (December|dicembre|de diciembre de) 2026/);
    }
    expect(privacyIt).toMatch(/Segnalazioni di contenuti o persone/);
    expect(privacyEs).toMatch(/Denuncias de contenido o de personas/);
  });
  it('sign-up (email, Apple, Google) and sign-in with Apple or Google accept them', () => {
    expect(signUp).toContain('<AcceptTerms />');
    expect(signIn.indexOf('<AcceptTerms />')).toBeGreaterThan(signIn.indexOf("t('Continue with Apple')"));
  });
});
