import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// Walk B (B5): "Going 1 of 5", and the only way to ask the others again was outside the app.
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

import { useRemind } from '@/app/hooks/useRemind';
import { RemindWaiting } from '../RemindWaiting';

const Lineup: React.FC<{ enabled?: boolean }> = ({ enabled = true }) => <RemindWaiting remind={useRemind('event', 'ev-1', enabled)} />;
const who = (name: string, over = {}) => ({ user_id: `u-${name}`, name, reminded_at: null, said_free: false, ...over });
let rows: ReturnType<typeof who>[];
let send: () => { data: unknown; error: unknown };
beforeEach(() => {
  rows = [who('Mia'), who('Jo')];
  send = () => {
    const at = new Date().toISOString();
    rows = rows.map((r) => ({ ...r, reminded_at: r.reminded_at ?? (at as never) }));
    return { data: { sent: ['u-Mia', 'u-Jo'], waiting: [] }, error: null };
  };
  rpc.mockReset().mockImplementation(async (fn: string) => (fn === 'bw_lineup_waiting' ? { data: rows, error: null } : send()));
});
afterEach(cleanup);

describe('Remind', () => {
  it('says who gets it, asks them, and then says when they can be asked again', async () => {
    render(<Lineup />);
    expect(await screen.findByText('No answer from Mia and Jo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remind' }));
    expect(await screen.findByText(/^Reminded: Mia and Jo\. You can remind them again after .+\.$/)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('bw_remind_unanswered', { p_kind: 'event', p_id: 'ev-1' });
    expect(screen.queryByRole('button', { name: 'Remind' })).toBeNull();
  });

  it('one reminded today, one added since: only the new one is asked', async () => {
    rows = [who('Mia', { reminded_at: new Date().toISOString() }), who('Kim')];
    render(<Lineup />);
    expect(await screen.findByText('No answer from Kim')).toBeTruthy();
    expect(screen.getByText(/^Reminded: Mia\./)).toBeTruthy();
  });

  it('not sent: said, and the button stays', async () => {
    send = () => ({ data: null, error: { message: 'Failed to fetch' } });
    render(<Lineup />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remind' }));
    expect(await screen.findByText('No reminder went out. Check your connection and try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remind' })).toBeTruthy();
  });

  it('nothing where everybody answered, for who is not an admin, or on a database without 350', async () => {
    rows = [];
    const { rerender } = render(<Lineup />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByTestId('remind-waiting')).toBeNull();
    rpc.mockReset();
    rerender(<Lineup enabled={false} />);
    await act(async () => {});
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    rerender(<Lineup />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByTestId('remind-waiting')).toBeNull();
  });
});
