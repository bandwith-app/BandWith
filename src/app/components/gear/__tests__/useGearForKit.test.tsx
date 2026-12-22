/** Gear made while a kit is put together: an answer that got lost never leaves two (review, Dec 22). */
import { it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ create: vi.fn(), removeAll: vi.fn() }));
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  createInventoryItems: svc.create,
  deleteInventoryItems: svc.removeAll,
}));

import { useGearForKit } from '../useAddGear';

const mic = (quantity: number) => ({ name: 'SM58', quantity, category: 'Microphones' as const });
const lost = { data: null, error: new TypeError('Failed to fetch') };
const id = (n: number) => svc.create.mock.calls[n][1][0].id as string;

beforeEach(() => {
  svc.create.mockReset().mockImplementation(async (_b: string, i: unknown[]) => ({ data: i, error: null }));
  svc.removeAll.mockReset().mockResolvedValue({ error: null });
});

it('no answer, then changed: the first is taken away before the second goes', async () => {
  const { result } = renderHook(() => useGearForKit('b1', vi.fn()));
  svc.create.mockResolvedValueOnce(lost);
  await expect(result.current.add(mic(4))).rejects.toThrow();
  await result.current.add(mic(5));
  expect(svc.removeAll).toHaveBeenCalledWith([id(0)]);
  expect(svc.removeAll.mock.invocationCallOrder[0]).toBeLessThan(svc.create.mock.invocationCallOrder[1]);
});

it('sent again as it was: the same item, nothing taken away; given up: taken away', async () => {
  const { result } = renderHook(() => useGearForKit('b1', vi.fn()));
  svc.create.mockResolvedValueOnce(lost);
  await expect(result.current.add(mic(4))).rejects.toThrow();
  await result.current.add(mic(4));
  expect(id(1)).toBe(id(0));
  result.current.forget();
  expect(svc.removeAll).not.toHaveBeenCalled();
  svc.create.mockResolvedValueOnce(lost);
  await expect(result.current.add(mic(6))).rejects.toThrow();
  result.current.forget();
  await waitFor(() => expect(svc.removeAll).toHaveBeenCalledWith([id(2)]));
});
