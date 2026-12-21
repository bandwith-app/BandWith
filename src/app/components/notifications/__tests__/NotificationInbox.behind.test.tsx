/**
 * 12-20 case 18, review B1: a gig or chat opened from the Inbox comes to the
 * front. One pane: the Inbox waits behind it, not drawn over it. Two panes:
 * the list stays beside it as a plain region (no own detail page, no modal).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

const layout = { rail: false, twoPane: false, wide: false, railEdge: 'right' };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => layout,
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { NotificationDetailModal } from '../NotificationDetailModal';

afterEach(cleanup);

const notif = (id: string, title: string) => ({
  id,
  type: 'general',
  title,
  body: 'Body',
  data: {},
  created_at: new Date().toISOString(),
  read: false,
});

const inbox = (behind: boolean) => (
  <NotificationDetailModal
    isOpen
    onClose={() => {}}
    notification={null}
    notifications={[notif('n1', 'Lyrics correction'), notif('n2', 'Vote on rehearsal dates')]}
    {...({ behind } as Record<string, unknown>)}
  />
);

describe('the Inbox behind a page opened from it', () => {
  it('one pane: not drawn while the page is in front, back when it closes', async () => {
    layout.twoPane = false;
    layout.rail = false;
    const { rerender } = render(inbox(true));
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
    expect(screen.queryByText('Vote on rehearsal dates')).toBeNull();
    rerender(inbox(false));
    expect(await screen.findByRole('dialog', { name: 'Notifications' })).toBeTruthy();
  });

  it('two panes: the list stays, as a region, with no detail page over the page beside it', () => {
    layout.twoPane = true;
    layout.rail = true;
    render(inbox(true));
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
    const list = screen.getByRole('region', { name: 'Notifications' });
    expect(list.getAttribute('aria-modal')).toBeNull();
    expect(screen.getAllByText('Vote on rehearsal dates').length).toBeGreaterThan(0);
    expect(screen.queryByRole('region', { name: 'Lyrics correction' })).toBeNull();
  });
});
