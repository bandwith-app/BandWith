/**
 * Release check 12-02: a Finance notification ("… accepted the quote") showed
 * the € icon in a band that works in dollars. Its icon follows the band's
 * currency.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { NotificationDetailModal } from '../NotificationDetailModal';
import { DollarSign, Euro } from '@/app/components/icons';
import { setActiveCurrency } from '@/lib/currency';

afterEach(() => {
  cleanup();
  setActiveCurrency('EUR', null, true);
});

/** What an icon draws (the sprite has no names in the DOM). */
const drawing = (icon: React.ReactElement) => {
  const { container, unmount } = render(icon);
  const html = container.querySelector('svg')!.innerHTML;
  unmount();
  return html;
};

const inboxIcons = () => {
  render(
    <NotificationDetailModal
      isOpen
      onClose={() => {}}
      notification={null}
      notifications={[
        {
          id: 'n1',
          type: 'quote_accepted',
          title: 'Quote accepted',
          body: 'Aurora Events accepted the quote',
          data: {},
          created_at: new Date().toISOString(),
          read: false,
        },
      ]}
    />,
  );
  const row = screen.getByText('Quote accepted').closest('li, button, [role="button"]') as HTMLElement;
  return Array.from(row.querySelectorAll('svg')).map((svg) => svg.innerHTML);
};

describe('Inbox · Finance icon', () => {
  it('is a dollar sign in a band that works in dollars', () => {
    const [dollar, euro] = [drawing(<DollarSign />), drawing(<Euro />)];
    setActiveCurrency('USD', 'b-1', true);
    const icons = inboxIcons();
    expect(icons).toContain(dollar);
    expect(icons).not.toContain(euro);
  });

  it('stays a euro sign in a band that works in euros', () => {
    const [dollar, euro] = [drawing(<DollarSign />), drawing(<Euro />)];
    setActiveCurrency('EUR', 'b-1', true);
    const icons = inboxIcons();
    expect(icons).toContain(euro);
    expect(icons).not.toContain(dollar);
  });
});
