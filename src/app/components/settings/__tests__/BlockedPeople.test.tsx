import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));
import { BlockedPeople } from '../BlockedPeople';

const row = { user_id: 'u1', full_name: 'Jonah P.', avatar_url: null, blocked_at: '2026-12-23T15:00:00Z' };
beforeEach(() => rpc.mockReset());
afterEach(cleanup);
const open = () => {
  render(<BlockedPeople userId="me" />);
  fireEvent.click(screen.getByRole('button', { name: /^Blocked people/ }));
};

describe('Settings › Blocked people', () => {
  it('lists them, and Unblock takes one off', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'bw_my_blocks' ? { data: [row], error: null } : { data: null, error: null }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Unblock Jonah P.' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('bw_unblock_user', { p_user: 'u1' }));
    expect(await screen.findByText(/^You haven’t blocked anyone/)).toBeTruthy();
  });

  it('a list that didn’t load says so, never "nobody"', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    open();
    expect(await screen.findByText('Couldn’t load the list.')).toBeTruthy();
    expect(screen.queryByText(/^You haven’t blocked anyone/)).toBeNull();
    rpc.mockResolvedValueOnce({ data: [row], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Jonah P.')).toBeTruthy();
  });

  it('an unblock that failed keeps the person in the list', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'bw_my_blocks' ? { data: [row], error: null } : { data: null, error: { message: 'boom' } }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Unblock Jonah P.' }));
    expect(await screen.findByText('That didn’t work. Try again.')).toBeTruthy();
    expect(screen.getByText('Jonah P.')).toBeTruthy();
  });
});
