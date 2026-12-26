/**
 * Data export: real rows from Supabase, errors abort, file goes to shareFile.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetUser = vi.fn();
const results: Record<string, { data: unknown; error: unknown }> = {};
const calls: Record<string, Array<[string, ...unknown[]]>> = {};
const mockShareFile = vi.fn();
const rpcCalls: Array<[string, unknown]> = [];

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    calls[table] = [];
    const chain: any = {
      select: (...a: unknown[]) => { calls[table].push(['select', ...a]); return chain; },
      eq: (...a: unknown[]) => { calls[table].push(['eq', ...a]); return chain; },
      is: (...a: unknown[]) => { calls[table].push(['is', ...a]); return chain; },
      range: (...a: unknown[]) => { calls[table].push(['range', ...a]); return chain; },
      order: (...a: unknown[]) => { calls[table].push(['order', ...a]); return chain; },
      maybeSingle: () => Promise.resolve(results[table]),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(results[table]).then(res, rej),
    };
    return chain;
  };
  // Fees come from bw_event_member_money (071), never from the table.
  const rpc = (fn: string, args?: unknown) => {
    rpcCalls.push([fn, args]);
    return Promise.resolve(results[`rpc:${fn}`] ?? { data: [], error: null });
  };
  return { supabase: { from, rpc }, getSafeUser: () => mockGetUser() };
});

vi.mock('@/lib/nativeFiles', () => ({
  shareFile: (...args: unknown[]) => mockShareFile(...args),
}));

import { buildMyDataExport, exportMyData } from '../dataExport';

beforeEach(() => {
  mockShareFile.mockReset().mockResolvedValue('shared');
  mockGetUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'me@example.com' } }, error: null });
  results.profiles = { data: { id: 'u1', full_name: 'Me', instrument: 'Keys' }, error: null };
  results.band_members = {
    data: [{ band_id: 'b1', role: 'admin', instrument: 'keys', stage_name: null, is_active: true, joined_at: '2026-01-01', left_at: null, bands: { name: 'The Band' } }],
    error: null,
  };
  results.events = { data: [{ id: 'e1', title: 'Solo set', band_id: null, created_by: 'u1' }], error: null };
  results.event_members = { data: [{ id: 'em1', event_id: 'e1', user_id: 'u1', status: 'confirmed' }], error: null };
  results['rpc:bw_event_member_money'] = { data: [{ event_id: 'e1', user_id: 'u1', fee: 120, paid_at: null }], error: null };
  results.member_payout_prefs = { data: { method: 'venmo', handle: 'me-keys', updated_at: '2026-12-05T10:00:00Z' }, error: null };
  rpcCalls.length = 0;
  delete results['rpc:bw_payout_receipts'];
  results['rpc:bw_my_space'] = { data: null, error: null };
  delete results['rpc:bw_my_kept_nights'];
});

describe('buildMyDataExport', () => {
  it('collects profile, memberships, personal gigs and own event_members rows', async () => {
    const out = await buildMyDataExport();
    expect(out.account).toEqual({ id: 'u1', email: 'me@example.com' });
    expect(out.profile).toEqual({ id: 'u1', full_name: 'Me', instrument: 'Keys' });
    expect(out.memberships).toEqual([
      { band_id: 'b1', band_name: 'The Band', role: 'admin', instrument: 'keys', stage_name: null, is_active: true, joined_at: '2026-01-01', left_at: null },
    ]);
    expect(out.personalGigs).toHaveLength(1);
    expect(out.eventMemberships).toHaveLength(1);
    expect(out.eventMemberships[0]).toMatchObject({ id: 'em1', fee: 120, paid_at: null });

    // Only the user's own rows are requested.
    expect(calls.profiles).toContainEqual(['eq', 'id', 'u1']);
    expect(calls.band_members).toContainEqual(['eq', 'user_id', 'u1']);
    expect(calls.events).toContainEqual(['is', 'band_id', null]);
    expect(calls.events).toContainEqual(['eq', 'created_by', 'u1']);
    expect(calls.event_members).toContainEqual(['eq', 'user_id', 'u1']);
  });

  it('how the person wants to be paid (221) is theirs: it is in the export', async () => {
    const out = await buildMyDataExport();
    expect(out.payoutPreference).toEqual({ method: 'venmo', handle: 'me-keys', updated_at: '2026-12-05T10:00:00Z' });
    expect(calls.member_payout_prefs).toContainEqual(['eq', 'user_id', 'u1']);
    // Never set: null, not left out.
    results.member_payout_prefs = { data: null, error: null };
    expect((await buildMyDataExport()).payoutPreference).toBeNull();
  });

  it('a database before 221 has no preferences: the export still works', async () => {
    results.member_payout_prefs = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.member_payout_prefs' in the schema cache" } };
    const out = await buildMyDataExport();
    expect(out.payoutPreference).toBeNull();
    expect(out.eventMemberships).toHaveLength(1);
  });

  it('a preference that cannot be read aborts the export', async () => {
    results.member_payout_prefs = { data: null, error: { code: '500', message: 'boom' } };
    await expect(buildMyDataExport()).rejects.toThrow(/payout preference: boom/);
  });

  it('their own payout receipts (221) are in the export, with who closed each one', async () => {
    results['rpc:bw_payout_receipts'] = {
      data: [
        { event_id: 'e1', user_id: 'u1', received_at: '2026-12-01T18:00:00Z', by_member: true, by_admin: false },
        { event_id: 'e2', user_id: 'u1', received_at: '2026-12-02T18:00:00Z', by_member: false, by_admin: true },
        { event_id: 'e3', user_id: 'u1', received_at: '2026-10-01T18:00:00Z', by_member: false, by_admin: false },
        // Never somebody else's, whatever the function answers.
        { event_id: 'e1', user_id: 'u2', received_at: '2026-12-01T19:00:00Z', by_member: true, by_admin: false },
      ],
      error: null,
    };
    const out = await buildMyDataExport();
    expect(out.payoutReceipts).toEqual([
      { event_id: 'e1', received_at: '2026-12-01T18:00:00Z', closed_by: 'me' },
      { event_id: 'e2', received_at: '2026-12-02T18:00:00Z', closed_by: 'admin' },
      // Paid before payouts were confirmed: nobody closed it by hand.
      { event_id: 'e3', received_at: '2026-10-01T18:00:00Z', closed_by: null },
    ]);
    // null = "all of my own": the function then answers with the caller's rows only.
    expect(rpcCalls).toContainEqual(['bw_payout_receipts', { p_event_ids: null }]);
  });

  it('no receipts yet, or a database before 221: an empty list, the export still works', async () => {
    expect((await buildMyDataExport()).payoutReceipts).toEqual([]);
    results['rpc:bw_payout_receipts'] = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_payout_receipts(p_event_ids) in the schema cache' } };
    const out = await buildMyDataExport();
    expect(out.payoutReceipts).toEqual([]);
    expect(out.payoutPreference).toEqual({ method: 'venmo', handle: 'me-keys', updated_at: '2026-12-05T10:00:00Z' });
  });

  it('receipts that cannot be read abort the export', async () => {
    results['rpc:bw_payout_receipts'] = { data: null, error: { code: '500', message: 'boom' } };
    await expect(buildMyDataExport()).rejects.toThrow(/payout receipts: boom/);
  });

  it('aborts on a Supabase error instead of exporting partial data', async () => {
    results.events = { data: null, error: { message: 'permission denied for table events' } };
    await expect(buildMyDataExport()).rejects.toThrow(/personal gigs: permission denied/);
  });

  it('the nights they played at repeating rehearsals (339) are in the export', async () => {
    const nights = [{ event_id: 'r1', nights: ['2026-12-01', '2026-12-08'], counts_from: '2026-12-10' }, { event_id: 'r2', nights: [], counts_from: null }];
    results['rpc:bw_my_kept_nights'] = { data: nights, error: null };
    expect((await buildMyDataExport()).rehearsalNights).toEqual(nights);
    // A database before 339: none, and the export still works. Any other error stops it.
    results['rpc:bw_my_kept_nights'] = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_my_kept_nights without parameters in the schema cache' } };
    expect((await buildMyDataExport()).rehearsalNights).toEqual([]);
    results['rpc:bw_my_kept_nights'] = { data: null, error: { code: '500', message: 'boom' } };
    await expect(buildMyDataExport()).rejects.toThrow(/rehearsal nights: boom/);
  });

  it('My songs: their own songs and setlists, from their own place only', async () => {
    results['rpc:bw_my_space'] = { data: 'place-1', error: null };
    results.songs = { data: [{ id: 's1', band_id: 'place-1', title: 'Kitchen Radio' }], error: null };
    results.setlists = { data: [{ id: 'l1', name: 'Solo set', setlist_songs: [{ song_id: 's1', position: 1 }] }], error: null };
    const out = await buildMyDataExport();
    expect(out.mySongs).toEqual([{ id: 's1', band_id: 'place-1', title: 'Kitchen Radio' }]);
    expect(out.mySetlists).toHaveLength(1);
    expect(calls.songs).toContainEqual(['eq', 'band_id', 'place-1']);
    expect(calls.setlists).toContainEqual(['eq', 'band_id', 'place-1']);
    // Looking doesn't make one.
    expect(rpcCalls).toContainEqual(['bw_my_space', { p_create: false }]);
    results.songs = { data: null, error: { message: 'boom' } };
    await expect(buildMyDataExport()).rejects.toThrow(/your songs: boom/);
  });

  it('My songs never opened, or a database before 325: empty lists, the export still works', async () => {
    expect(await buildMyDataExport()).toMatchObject({ mySongs: [], mySetlists: [] });
    results['rpc:bw_my_space'] = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_my_space(p_create) in the schema cache' } };
    expect(await buildMyDataExport()).toMatchObject({ mySongs: [], mySetlists: [] });
  });

  it('requires a signed-in user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(buildMyDataExport()).rejects.toThrow(/signed in/);
  });
});

describe('exportMyData', () => {
  it('shares a JSON file', async () => {
    await expect(exportMyData()).resolves.toBe('shared');
    expect(mockShareFile).toHaveBeenCalledTimes(1);
    const [blob, name, opts] = mockShareFile.mock.calls[0] as [Blob, string, { title?: string }];
    expect(blob.type).toBe('application/json');
    expect(name).toMatch(/^bandwith-export-\d{4}-\d{2}-\d{2}\.json$/);
    expect(opts.title).toBeTruthy();
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    const parsed = JSON.parse(text);
    expect(parsed.format).toBe('bandwith-user-export');
    expect(parsed.personalGigs[0].title).toBe('Solo set');
  });

  it('does not share when the export fails', async () => {
    results.profiles = { data: null, error: { message: 'boom' } };
    await expect(exportMyData()).rejects.toThrow(/profile: boom/);
    expect(mockShareFile).not.toHaveBeenCalled();
  });
});
