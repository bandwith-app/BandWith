// Review of #736, M3: what the admin is told comes from the server's result,
// and a failed read never reads as "emailed".
import { describe, it, expect, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) }, isDemoMode: false }));

import { emailedRequests, latestSubEmails, oldOffEmails } from '../services/deputies';

const row = (request_id: string, emailed: boolean, created_at: string, kind = 'withdrawn') => ({ request_id, emailed, created_at, kind });

describe('emailedRequests', () => {
  it('takes the latest withdrawn or cancelled row of each request', async () => {
    rpc.mockResolvedValue({
      data: [row('r1', true, '2027-01-01'), row('r1', false, '2027-01-02'), row('r2', true, '2027-01-02', 'cancelled'), row('r3', true, '2027-01-02', 'changed')],
      error: null,
    });
    expect([...(await emailedRequests(['r1', 'r2', 'r3', 'r4']))]).toEqual(['r2']);
    expect(rpc).toHaveBeenCalledWith('bw_sub_email_results', { p_request_ids: ['r1', 'r2', 'r3', 'r4'] });
  });

  it('an "off" email they already had is not the one for now', async () => {
    rpc.mockResolvedValue({ data: [row('r1', true, '2027-01-01', 'cancelled'), row('r2', true, '2027-01-02', 'cancelled')], error: null });
    expect([...(await emailedRequests(['r1', 'r2'], new Map([['r1', '2027-01-01'], ['r2', '2027-01-01']])))]).toEqual(['r2']);
  });

  // Second re-review: off, back on, off again within 10 minutes.
  it('an old "off" counts as old only when the last change was refused (the admin wrote "on")', async () => {
    rpc.mockResolvedValue({
      data: [
        row('told', true, '2027-01-02', 'cancelled'), row('told', false, '2027-01-01', 'changed'),
        row('still-off', true, '2027-01-02', 'cancelled'), row('still-off', true, '2027-01-01', 'changed'),
        row('never', true, '2027-01-02', 'cancelled'),
      ],
      error: null,
    });
    expect(await oldOffEmails(['told', 'still-off', 'never'])).toEqual(new Map([['told', '2027-01-02']]));
    expect((await emailedRequests(['told'], null)).size).toBe(0);
    rpc.mockResolvedValue({ data: null, error: { message: 'no such function' } });
    expect(await oldOffEmails(['told'])).toBeNull();
  });

  it('an error, a rejection or no ids: nobody counts as emailed', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect((await emailedRequests(['r1'])).size).toBe(0);
    rpc.mockRejectedValue(new Error('offline'));
    expect((await emailedRequests(['r1'])).size).toBe(0);
    rpc.mockClear();
    await emailedRequests([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('a long residency: read 200 at a time; unread is null, never "nobody"', async () => {
    rpc.mockReset().mockImplementation(async (_fn: string, a: { p_request_ids: string[] }) => ({ data: a.p_request_ids.map((id) => row(id, true, '2027-01-01', 'cancelled')), error: null }));
    expect((await emailedRequests(Array.from({ length: 450 }, (_, i) => `r${i}`))).size).toBe(450);
    expect(rpc).toHaveBeenCalledTimes(3);
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await latestSubEmails(['r1'], ['changed'])).toBeNull();
  });
});
