/** The quote journey, Q7 (Dec 26): a notice about a quote has everything that shows quotes read again. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useQuoteNews } from '../useQuoteNews';

const n = (id: string, type: string, min: number) => ({ id, type, created_at: new Date(Date.UTC(2026, 11, 26, 7, min)).toISOString() });
afterEach(cleanup);

it('once per new notice about a quote, not for the first list, others or one taken away', () => {
  const read = vi.fn();
  const { rerender, result } = renderHook(({ list }) => useQuoteNews(list, read), { initialProps: { list: null as ReturnType<typeof n>[] | null } });
  const first = [n('a', 'quote_message', 1)];
  rerender({ list: first });
  expect(read).not.toHaveBeenCalled();
  rerender({ list: [n('b', 'event_update', 2), ...first] });
  expect(read).not.toHaveBeenCalled();
  rerender({ list: [n('c', 'quote_accepted', 3), ...first] });
  expect(read).toHaveBeenCalledTimes(1);
  expect(result.current).toBe('c');
  rerender({ list: [{ ...n('c', 'quote_accepted', 3), read: true } as ReturnType<typeof n>, ...first] });
  rerender({ list: first });
  expect(read).toHaveBeenCalledTimes(1);
});

it('the first one ever counts', () => {
  const read = vi.fn();
  const { rerender } = renderHook(({ list }) => useQuoteNews(list, read), { initialProps: { list: [] as ReturnType<typeof n>[] } });
  rerender({ list: [n('c', 'quote_accepted', 3)] });
  expect(read).toHaveBeenCalledTimes(1);
});
