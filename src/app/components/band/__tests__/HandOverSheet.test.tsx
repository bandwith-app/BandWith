import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// UX audit 12-15, E-1 (254): the sheet that hands the band over.
const handOverAdmin = vi.fn(async (..._a: unknown[]) => ({ error: null as string | null }));
vi.mock('@/lib/services/handOver', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/handOver')>()),
  handOverAdmin: (...a: unknown[]) => handOverAdmin(...a),
}));

import { HandOverSheet } from '@/app/components/band/HandOverSheet';
import { handOverCandidates } from '@/lib/services/handOver';

const two = [{ userId: 'alex', name: 'Alex Kim' }, { userId: 'jo', name: 'Jo Park' }];

beforeEach(() => handOverAdmin.mockClear());

describe('HandOverSheet', () => {
  it('with several members, nothing happens until one is picked; then that one becomes the admin', async () => {
    const onDone = vi.fn();
    render(<HandOverSheet open bandId="b1" bandName="Velvet Static" candidates={two} onClose={() => {}} onDone={onDone} />);
    const go = screen.getByRole('button', { name: 'Hand over' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Jo Park' }));
    expect(screen.getByText('Make Jo Park the admin and become a member. You can leave the band after that.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make Jo Park the admin' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ userId: 'jo', name: 'Jo Park' }));
    expect(handOverAdmin).toHaveBeenCalledWith('b1', 'jo');
  });

  it('a refusal stays on the sheet with its message', async () => {
    handOverAdmin.mockResolvedValueOnce({ error: 'Could not hand the band over. Check your connection and try again.' });
    const onDone = vi.fn();
    render(<HandOverSheet open bandId="b1" candidates={[two[0]]} onClose={() => {}} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Make Alex Kim the admin' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Could not hand the band over. Check your connection and try again.');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('only active members who are not admins can take it, never the caller', () => {
    const rows = [
      { user_id: 'me', role: 'admin', is_active: true },
      { user_id: 'sam', role: 'admin', is_active: true },
      { user_id: 'alex', role: 'member', is_active: true },
      { user_id: 'old', role: 'member', is_active: false },
    ];
    expect(handOverCandidates(rows, 'me', (r) => r.user_id.toUpperCase())).toEqual([{ userId: 'alex', name: 'ALEX' }]);
  });
});
