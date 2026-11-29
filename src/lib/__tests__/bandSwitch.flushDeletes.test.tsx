import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, act, fireEvent } from '@testing-library/react';

// U2.5: deletes still waiting for their Undo run before another band shows.
const h = vi.hoisted(() => ({ flush: vi.fn(async () => {}) }));
vi.mock('../deferredDelete', () => ({ flushDeletes: h.flush }));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'admin' } }) }));
vi.mock('../offline/storage', () => ({
  getOfflineItem: vi.fn(async () => null),
  setOfflineItem: vi.fn(async () => {}),
  getCacheKey: (...parts: unknown[]) => parts.join(':'),
  syncCachedRoles: vi.fn(async () => false),
}));
vi.mock('../services/pricing', () => ({ getBandPricing: vi.fn(async () => ({})) }));
vi.mock('../services/bands', () => ({
  getBands: vi.fn(async () => ({
    data: [
      { id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [] },
      { id: 'b2', name: 'Harbor Lights', user_role: 'admin', members: [] },
    ],
    error: null,
  })),
  getBand: vi.fn(),
}));
vi.mock('../services/notifications', () => ({ subscribeToNotifications: () => () => {} }));
vi.mock('../appResume', () => ({ onAppResume: () => () => {} }));

import { BandProvider, useBand } from '../BandContext';

function Switcher() {
  const { selectedBand, selectBand } = useBand();
  return (
    <div>
      <span data-testid="band">{selectedBand?.id ?? ''}</span>
      <button onClick={() => void selectBand(selectedBand?.id === 'b1' ? 'b2' : 'b1')}>switch</button>
    </div>
  );
}

afterEach(cleanup);

describe('U2.5: a band switch runs the deletes waiting for Undo', () => {
  it('flushes when the selected band changes, not on every render', async () => {
    render(<BandProvider><Switcher /></BandProvider>);
    await waitFor(() => expect(screen.getByTestId('band').textContent).not.toBe(''));
    const first = screen.getByTestId('band').textContent;
    h.flush.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'switch' }));
    });
    await waitFor(() => expect(screen.getByTestId('band').textContent).not.toBe(first));
    expect(h.flush).toHaveBeenCalledTimes(1);
  });
});
