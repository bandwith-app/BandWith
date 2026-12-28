/**
 * Band Service Tests
 * 
 * These tests verify the band service functionality.
 * Run with: npm test or vitest
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Create mock functions
const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

// Mock Supabase client - must be before imports
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: () => mockGetUser(),
    },
    from: (table: string) => mockFrom(table),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

// Import after mocking
import { getBands, createBand, getBandMembers } from '../bands';

describe('Band Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'test-user-id' } },
    });
    mockRpc.mockResolvedValue({ data: [], error: null });
  });

  describe('getBands', () => {
    // The gig's page names who to call on the day: an admin's number, which Members already shows.
    it('reads each member’s phone', async () => {
      const asked: string[] = [];
      mockFrom.mockImplementation((table: string) => {
        const rows = table === 'band_members' ? [{ band_id: 'b1', role: 'member', user_id: 'u1', bands: { id: 'b1', name: 'Velvet Static' } }] : [];
        const chain: any = {
          select: (columns: string) => { if (table === 'band_members') asked.push(columns); return chain; },
          eq: () => chain,
          in: () => chain,
          then: (ok: any, bad: any) => Promise.resolve({ data: rows, error: null }).then(ok, bad),
        };
        return chain;
      });
      await getBands();
      expect(asked.find((c) => c.includes('profile:profiles'))).toMatch(/\bphone\b/);
    });

    it('should return an empty array when user has no bands', async () => {
      // Make the mock chainable for multiple `.eq()` calls:
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      });

      const result = await getBands();
      
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    });

    it('should return error when not authenticated', async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
      });

      const result = await getBands();
      
      expect(result.error).toBeTruthy();
      expect(result.data).toBeNull();
    });
  });

  // 362: 'metric' or 'imperial' for each of my bands, as the venue reads them.
  describe('stage units', () => {
    const rows = () => {
      mockFrom.mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: [{ band_id: 'b1', role: 'member', bands: { id: 'b1', name: 'Coast', pricing_currency: 'EUR' } }], error: null }) }),
          in: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }),
        }),
      }));
    };
    it('come with the band', async () => {
      rows();
      mockRpc.mockImplementation((fn: string) => Promise.resolve(fn === 'bw_my_stage_units' ? { data: [{ band_id: 'b1', units: 'imperial' }], error: null } : { data: [], error: null }));
      expect((await getBands()).data?.[0]).toMatchObject({ id: 'b1', stage_units_auto: 'imperial' });
    });
    it('a server without them leaves the band as before', async () => {
      rows();
      mockRpc.mockImplementation((fn: string) => (fn === 'bw_my_stage_units' ? Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'not found' } }) : Promise.resolve({ data: [], error: null })));
      const r = await getBands();
      expect(r.error).toBeNull();
      expect(r.data?.[0]).not.toHaveProperty('stage_units_auto');
    });
  });

  describe('createBand', () => {
    it('what the creator plays goes on their own row; a failure there leaves the band made', async () => {
      const band = { id: 'b9', name: 'Brass Tacks' };
      const upsert = vi.fn().mockResolvedValue({ error: new Error('offline') });
      mockFrom.mockImplementation((table: string) =>
        table === 'band_members' ? { upsert } : { insert: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: band, error: null }) }) }) },
      );
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = await createBand({ name: 'Brass Tacks', instrument: 'guitar, Banjo' });
      expect(upsert).toHaveBeenCalledWith({ band_id: 'b9', user_id: 'test-user-id', role: 'admin', instrument: 'guitar, Banjo' }, { onConflict: 'band_id,user_id' });
      expect(result).toEqual({ data: band, error: null });
    });

    it('should create a band with required fields', async () => {
      const mockBand = {
        id: 'new-band-id',
        name: 'Test Band',
        plan: 'free',
      };

      // First call - insert band
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: mockBand, error: null }),
          }),
        }),
      });

      // Second call - insert band_member
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockResolvedValue({ error: null }),
      });

      const result = await createBand({
        name: 'Test Band',
      });

      expect(result.error).toBeNull();
      expect(result.data?.name).toBe('Test Band');
    });

    it('inserts genre and website when given', async () => {
      mockFrom.mockReset();
      const insert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: { id: 'b1', name: 'Wed Band' }, error: null }),
        }),
      });
      mockFrom.mockReturnValueOnce({ insert });

      const result = await createBand({ name: 'Wed Band', genre: 'Wedding band', website: ' https://wed.band ' });

      expect(result.error).toBeNull();
      expect(insert).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Wed Band', genre: 'Wedding band', website: 'https://wed.band', created_by: 'test-user-id' })
      );
    });

    it('stores null genre/website when omitted', async () => {
      mockFrom.mockReset();
      const insert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: { id: 'b2', name: 'Plain' }, error: null }),
        }),
      });
      mockFrom.mockReturnValueOnce({ insert });

      await createBand({ name: 'Plain' });

      expect(insert).toHaveBeenCalledWith(expect.objectContaining({ genre: null, website: null }));
    });

    it('saves the device time zone on the new band (the band’s month for plan counts)', async () => {
      mockFrom.mockReset();
      const insert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: { id: 'b3', name: 'Coast' }, error: null }),
        }),
      });
      mockFrom.mockReturnValueOnce({ insert });
      const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/Los_Angeles' } as Intl.ResolvedDateTimeFormatOptions);

      await createBand({ name: 'Coast' });

      spy.mockRestore();
      expect(insert).toHaveBeenCalledWith(expect.objectContaining({ time_zone: 'America/Los_Angeles' }));
    });

    // Dec 22: no currency was sent, so the column's default made every band a euro one.
    const insertedIn = async (timeZone: string, input: Parameters<typeof createBand>[0]) => {
      mockFrom.mockReset();
      const insert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: { id: 'b4', name: 'Coast' }, error: null }) }),
      });
      mockFrom.mockReturnValueOnce({ insert });
      const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
      await createBand(input);
      spy.mockRestore();
      return (insert.mock.calls[0][0] as { pricing_settings?: unknown }).pricing_settings;
    };

    it('a new band has the currency of where the device is', async () => {
      expect(await insertedIn('America/New_York', { name: 'Coast' })).toEqual({ currency: 'USD' });
      expect(await insertedIn('Europe/London', { name: 'Coast' })).toEqual({ currency: 'GBP' });
      expect(await insertedIn('Pacific/Auckland', { name: 'Coast' })).toEqual({ currency: 'USD' });
    });

    it('the currency picked on the form wins', async () => {
      expect(await insertedIn('America/New_York', { name: 'Coast', currency: 'EUR' })).toEqual({ currency: 'EUR' });
    });

    it('creates the band without a time zone when the server has no such column yet', async () => {
      mockFrom.mockReset();
      const first = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: { code: '42703', message: 'column "time_zone" of relation "bands" does not exist' } }),
        }),
      });
      const second = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: { id: 'b4', name: 'Old Server' }, error: null }),
        }),
      });
      mockFrom.mockReturnValueOnce({ insert: first }).mockReturnValueOnce({ insert: second });

      const result = await createBand({ name: 'Old Server' });

      expect(result.error).toBeNull();
      expect(result.data?.name).toBe('Old Server');
      expect(second).toHaveBeenCalledWith(expect.not.objectContaining({ time_zone: expect.anything() }));
      expect(second.mock.calls[0][0].slug).toBe(first.mock.calls[0][0].slug);
    });

    it('does not retry other errors', async () => {
      mockFrom.mockReset();
      const insert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate' } }),
        }),
      });
      mockFrom.mockReturnValueOnce({ insert });

      const result = await createBand({ name: 'Twice' });

      expect(result.error).toBeTruthy();
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });

    it('should fail without a name', async () => {
      const result = await createBand({
        name: '',
      });

      expect(result.error).toBeTruthy();
    });
  });

  describe('getBandMembers', () => {
    it('should return members for a valid band', async () => {
      const mockMembers = [
        { id: '1', band_id: 'band-id', user_id: 'user-1', role: 'admin' },
        { id: '2', band_id: 'band-id', user_id: 'user-2', role: 'member' },
      ];

      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: mockMembers, error: null }),
            }),
          }),
        }),
      });

      const result = await getBandMembers('band-id');
      
      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(2);
    });

    it('reads no fee columns and takes the fees from bw_band_member_fees (076)', async () => {
      const select = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: [
                { id: '1', band_id: 'band-id', user_id: 'test-user-id', role: 'member' },
                { id: '2', band_id: 'band-id', user_id: 'user-2', role: 'member' },
              ],
              error: null,
            }),
          }),
        }),
      });
      mockFrom.mockReturnValue({ select });
      mockRpc.mockResolvedValue({ data: [{ band_id: 'band-id', user_id: 'test-user-id', default_fee: 300, fee_percentage: null }], error: null });

      const result = await getBandMembers('band-id');

      const cols = String(select.mock.calls[0][0]);
      expect(cols).not.toMatch(/\*|fee/);
      expect(mockRpc).toHaveBeenCalledWith('bw_band_member_fees', { p_band_ids: ['band-id'] });
      expect(result.data?.[0].default_fee).toBe(300);
      expect(result.data?.[1].default_fee).toBeUndefined();
    });
  });
});
