// @vitest-environment node
import { describe, expect, it } from 'vitest';
import header from '@/app/components/layout/Header.tsx?raw';
import settings from '@/app/views/SettingsView.tsx?raw';
import tour from '@/app/components/onboarding/GuidedTour.tsx?raw';

/**
 * UX audit 12-15 · help entry points: A-14 (a "?" on the phone's Home),
 * A-15 (no second "Help & support" inside Help & support, no stale
 * English-only note), A-18 ("Later", since the tour comes back).
 */
describe('help entry points', () => {
  it('A-14: the phone header has the Home "?" too, opening the Home guide', () => {
    const phone = header.slice(header.indexOf('{!railOwnsChrome && <div'));
    expect(phone).toMatch(/activeTab === 'Home'\) && \(\s*<AcademyHelpButton article=\{[^}]*'home-screen'\}/);
  });
  it('A-15: the inner row is Contact & FAQ; the guides are no longer said to be English-only', () => {
    expect(settings).toContain("t('Contact & FAQ')");
    expect(settings).not.toContain('The guides are in English for now.');
    expect(settings.match(/title=\{t\('Help & support'\)\}/g) ?? []).toHaveLength(0);
  });
  it('A-18: the button that brings the tour back later says Later', () => {
    expect(tour).toContain("{t('Later')}");
    expect(tour).not.toContain("{t('Skip')}");
  });
});
