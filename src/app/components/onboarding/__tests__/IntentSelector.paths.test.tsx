/**
 * "What brings you here?" (UX review 12-13, #5/#6): a musician told about
 * BandWith by their bandleader taps Get started instead of the link and
 * found only "Solo schedule" and "Manage my band". There is a third way in,
 * "Join my band", the band comes first, and the FREE / ADMIN tags (they made
 * running a band read as paid) are gone.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/OnboardingContext', () => ({ useOnboarding: () => ({ path: 'creator' }) }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'alex.rivera@example.com' }, signOut: vi.fn() }),
}));

import { IntentSelector } from '../IntentSelector';
import { t } from '@/lib/i18n';

const renderIt = () => {
  const props = { onSelectSolo: vi.fn(), onSelectBand: vi.fn(), onSelectJoin: vi.fn(), onBack: vi.fn() };
  render(<IntentSelector {...props} />);
  return props;
};

describe('What brings you here?', () => {
  it('offers three paths, the band first', () => {
    renderIt();
    const names = screen.getAllByRole('radio').map((r) => r.textContent ?? '');
    expect(names).toHaveLength(3);
    expect(names[0]).toMatch(/Manage my band/);
    expect(names[1]).toMatch(/Join my band/);
    expect(names[2]).toMatch(/Solo schedule/);
  });

  it('has no FREE / ADMIN tags on the cards', () => {
    renderIt();
    for (const card of screen.getAllByRole('radio')) {
      const words = [...card.querySelectorAll('span')].map((s) => s.textContent?.trim());
      expect(words).not.toContain(t('Free'));
      expect(words).not.toContain(t('Admin'));
    }
  });

  it('Join my band leads to joining, not to making a band', () => {
    const props = renderIt();
    fireEvent.click(screen.getByRole('radio', { name: /Join my band/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(props.onSelectJoin).toHaveBeenCalledTimes(1);
    expect(props.onSelectBand).not.toHaveBeenCalled();
    expect(props.onSelectSolo).not.toHaveBeenCalled();
  });
});
