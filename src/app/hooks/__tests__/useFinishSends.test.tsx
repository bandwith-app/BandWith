/** 2.0 (Q5): the app opened again after a send was cut short: once the bands are read, it goes on, and the app says it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';

const finish = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/finishQuoteSend', () => ({ finishQuoteSends: finish }));

import { useFinishSends } from '../useFinishSends';
import { QUOTE_SENDS_FINISHED, rememberSend, reopenUnfinishedSends, setUnfinishedSendsOwner } from '@/lib/unfinishedSends';

const sent = { result: 'sent', quoteId: 'q1', name: 'Nora Patel' };
beforeEach(() => {
  localStorage.clear();
  finish.mockReset().mockResolvedValue([sent]);
});
afterEach(cleanup);

it('waits for the bands, then finishes, says it and has Home read again', async () => {
  setUnfinishedSendsOwner('me');
  rememberSend({ id: 'q1', clientEmail: 'nora@example.com' }, 'band', 'updated');
  reopenUnfinishedSends();
  const said = vi.fn();
  const news = vi.fn();
  window.addEventListener(QUOTE_SENDS_FINISHED, news);
  const { rerender } = renderHook(({ bands }: { bands: Record<string, string> | null }) => useFinishSends('me', bands, said), { initialProps: { bands: null as Record<string, string> | null } });
  expect(finish).not.toHaveBeenCalled();
  rerender({ bands: { band: 'Velvet Static' } });
  await waitFor(() => expect(said).toHaveBeenCalledWith(sent));
  expect(finish).toHaveBeenCalledWith({ band: 'Velvet Static' });
  expect(news).toHaveBeenCalledTimes(1);
  window.removeEventListener(QUOTE_SENDS_FINISHED, news);
});

it('somebody else’s send on this device is not this account’s', async () => {
  setUnfinishedSendsOwner('somebody');
  rememberSend({ id: 'q1', clientEmail: 'nora@example.com' }, 'band', 'updated');
  reopenUnfinishedSends();
  renderHook(() => useFinishSends('me', { band: 'Velvet Static' }, vi.fn()));
  await new Promise((r) => setTimeout(r, 20));
  expect(finish).not.toHaveBeenCalled();
});
