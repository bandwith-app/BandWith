import { expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

// Third review of train 4: a reload with no answer emptied the list, and the expense sheet open on one closed.
const read = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/transactions', () => ({ getGigExpenses: read, deleteTransaction: vi.fn() }));
import { useGigExpenses } from '../useGigExpenses';

const parking = { id: 'x40', title: 'Parking', amount: 40, date: '2026-11-10' };

it('keeps the gig’s list when a reload fails; another gig never shows it', async () => {
  read.mockResolvedValueOnce({ data: [parking], error: null });
  const { result, rerender } = renderHook(({ id }) => useGigExpenses(id, true), { initialProps: { id: 'e1' } });
  await waitFor(() => expect(result.current.expenses).toHaveLength(1));
  read.mockResolvedValue({ data: [], error: new Error('Failed to fetch') });
  act(() => result.current.reload());
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.expenses).toEqual([parking]);
  rerender({ id: 'e2' });
  await waitFor(() => expect(result.current.expenses).toEqual([]));
});
