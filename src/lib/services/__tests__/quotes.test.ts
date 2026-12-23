/**
 * Quote Service Tests
 *
 * Verifies DB-assigned quote numbers, the half-written-quote cleanup and the app -> DB mapping.
 * Run with: npm test or vitest
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetSafeUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

// Mock Supabase client - must be before imports
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
    rpc: (fn: string, args: unknown) => mockRpc(fn, args),
  },
  getSafeUser: () => mockGetSafeUser(),
}));

// Import after mocking
import { onChatsGone } from '@/lib/chatsGone';
import { createQuote, deleteQuote, duplicateQuote, appQuoteToDbRecord, appMusiciansToDb, quoteUpdateRecord } from '../quotes';

const BAND_ID = '11111111-1111-4111-8111-111111111111';
const QUOTE_ID = '22222222-2222-4222-8222-222222222222';

/** quotes table mock: insert().select().single() and delete().eq() */
const quotesTable = (insertResult: unknown, deleteEq = vi.fn().mockResolvedValue({ error: null })) => {
  const insert = vi.fn().mockReturnValue({
    select: () => ({ single: () => Promise.resolve(insertResult) }),
  });
  return { insert, delete: vi.fn().mockReturnValue({ eq: deleteEq }), deleteEq };
};

describe('Quote Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSafeUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  });

  describe('createQuote', () => {
    it('uses the band-scoped DB quote number and ignores any client number', async () => {
      mockRpc.mockResolvedValue({ data: 'BW-2026-0007', error: null });
      const table = quotesTable({ data: { id: QUOTE_ID, quote_number: 'BW-2026-0007' }, error: null });
      mockFrom.mockReturnValue(table);

      const { data, error } = await createQuote({ band_id: BAND_ID, client_name: 'A', quote_number: 'BW-2026-9999' });

      expect(error).toBeNull();
      expect(data?.quote_number).toBe('BW-2026-0007');
      expect(mockRpc).toHaveBeenCalledWith('generate_quote_number', { p_band_id: BAND_ID });
      expect(table.insert).toHaveBeenCalledWith(
        expect.objectContaining({ quote_number: 'BW-2026-0007', created_by: 'user-1', band_id: BAND_ID })
      );
    });

    it('falls back to the legacy RPC only when the new signature does not exist yet', async () => {
      mockRpc
        .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } })
        .mockResolvedValueOnce({ data: 'BW-2026-0003', error: null });
      mockFrom.mockReturnValue(quotesTable({ data: { id: QUOTE_ID, quote_number: 'BW-2026-0003' }, error: null }));

      const { data, error } = await createQuote({ band_id: BAND_ID, client_name: 'A' });

      expect(error).toBeNull();
      expect(data?.quote_number).toBe('BW-2026-0003');
      expect(mockRpc).toHaveBeenNthCalledWith(2, 'generate_quote_number', { band_prefix: 'BW' });
    });

    it('returns an error (no random number, no insert) when the RPC refuses', async () => {
      mockRpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Only active band admins' } });
      const table = quotesTable({ data: null, error: null });
      mockFrom.mockReturnValue(table);

      const { data, error } = await createQuote({ band_id: BAND_ID, client_name: 'A' });

      expect(data).toBeNull();
      expect(error?.message).toContain('Only active band admins');
      expect(table.insert).not.toHaveBeenCalled();
    });

    it('requires a band id', async () => {
      const { error } = await createQuote({ client_name: 'A' });
      expect(error?.message).toMatch(/band/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('deletes the quote and returns an error when the musicians insert fails', async () => {
      mockRpc.mockResolvedValue({ data: 'BW-2026-0001', error: null });
      const table = quotesTable({ data: { id: QUOTE_ID, quote_number: 'BW-2026-0001' }, error: null });
      const musiciansInsert = vi.fn().mockResolvedValue({ error: { message: 'rls violation' } });
      mockFrom.mockImplementation((name: string) =>
        name === 'quote_musicians' ? { insert: musiciansInsert } : table
      );

      const { data, error } = await createQuote({ band_id: BAND_ID, client_name: 'A' }, [
        { name: 'Drummer', instrument: 'Drums', fee: 100 },
      ]);

      expect(data).toBeNull();
      expect(error?.message).toContain('rls violation');
      expect(table.delete).toHaveBeenCalled();
      expect(table.deleteEq).toHaveBeenCalledWith('id', QUOTE_ID);
    });
  });

  // Re-audit #7 (final audit 12-18): the copy of a quote whose gig was deleted is a new booking,
  // not a retired one (268's gig_retired_at would hide its "create the gig" and "Date confirmed" cards).
  describe('duplicateQuote', () => {
    it('does not copy gig_retired_at, the status or the gig link', async () => {
      mockRpc.mockResolvedValue({ data: 'BW-2026-0011', error: null });
      const original = {
        id: QUOTE_ID, band_id: BAND_ID, quote_number: 'BW-2026-0004', status: 'accepted', client_name: 'Riverside Events',
        converted_to_event_id: '33333333-3333-4333-8333-333333333333', gig_retired_at: '2026-12-18T15:00:00Z', total: 4200,
        band: { id: BAND_ID, name: 'The Hudson Horns' },
      };
      const insert = vi.fn().mockReturnValue({ select: () => ({ single: () => Promise.resolve({ data: { id: 'new' }, error: null }) }) });
      mockFrom.mockImplementation((table: string) =>
        table === 'quote_musicians'
          ? { select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }
          : { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: original, error: null }) }) }), insert },
      );

      const { error } = await duplicateQuote(QUOTE_ID);

      expect(error).toBeNull();
      const row = insert.mock.calls[0][0];
      expect(row).not.toHaveProperty('gig_retired_at');
      expect(row).not.toHaveProperty('converted_to_event_id');
      expect(row).toMatchObject({ status: 'draft', client_name: 'Riverside Events', quote_number: 'BW-2026-0011' });
    });

    // Urgent 12-20 review #1: a copy is a new offer. With "valid until" kept on
    // an edit (#125), a copy of an expired quote went out already expired.
    it('a copy is valid from today for the original validity, not until the original date', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 20, 12));
      try {
        mockRpc.mockResolvedValue({ data: 'BW-2026-0012', error: null });
        const original = { id: QUOTE_ID, band_id: BAND_ID, quote_number: 'BW-2026-0004', status: 'sent', client_name: 'Riverside Events', valid_until: '2026-11-01', presentation: { validityDays: 14 } };
        const insert = vi.fn().mockReturnValue({ select: () => ({ single: () => Promise.resolve({ data: { id: 'new' }, error: null }) }) });
        mockFrom.mockImplementation((table: string) =>
          table === 'quote_musicians'
            ? { select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }
            : { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: original, error: null }) }) }), insert },
        );
        await duplicateQuote(QUOTE_ID);
        // The validity lives in presentation.validityDays (there is no validity_days column).
        expect(insert.mock.calls[0][0]).toMatchObject({ valid_until: '2027-01-03', presentation: { validityDays: 14 } });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('deleteQuote', () => {
    /** quotes: select(link) and delete(); events: delete().eq().eq() recorded. */
    const tables = (opts: { deleted: unknown[]; heldId?: string | null; eventError?: { message: string } | null; eventsGone?: string[] }) => {
      const eventDeletes: Array<Array<[string, unknown]>> = [];
      const eventsTable = {
        delete: () => {
          const filters: Array<[string, unknown]> = [];
          eventDeletes.push(filters);
          const chain: any = {
            eq: (col: string, val: unknown) => { filters.push([col, val]); return chain; },
            select: () => chain,
            then: (res: (v: unknown) => unknown) => Promise.resolve({ data: (opts.eventsGone ?? []).map((id) => ({ id })), error: opts.eventError ?? null }).then(res),
          };
          return chain;
        },
      };
      const quotesTable = {
        select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { converted_to_event_id: opts.heldId ?? null }, error: null }) }) }),
        delete: () => ({ eq: () => ({ select: () => Promise.resolve({ data: opts.deleted, error: null }) }) }),
      };
      mockFrom.mockImplementation((name: string) => (name === 'events' ? eventsTable : quotesTable));
      return { eventDeletes };
    };

    it('reports an error when RLS filtered the row (0 rows deleted), and keeps the event', async () => {
      const { eventDeletes } = tables({ deleted: [], heldId: 'ev-1' });
      const { error } = await deleteQuote(QUOTE_ID);
      expect(error?.message).toMatch(/permission|not found/i);
      expect(eventDeletes).toHaveLength(0);
    });

    it('succeeds when the row was deleted and frees the tentative date', async () => {
      const { eventDeletes } = tables({ deleted: [{ id: QUOTE_ID }], heldId: 'ev-1' });
      const { error, eventError } = await deleteQuote(QUOTE_ID);
      expect(error).toBeNull();
      expect(eventError).toBeNull();
      // Only tentative events: a gig confirmed from the quote stays.
      expect(eventDeletes).toContainEqual([['id', 'ev-1'], ['status', 'tentative']]);
      expect(eventDeletes).toContainEqual([['quote_id', QUOTE_ID], ['status', 'tentative']]);
    });

    it('the chat of a gig on hold goes with it; a gig confirmed from the quote stays, and its chat too', async () => {
      const gone: unknown[] = [];
      const off = onChatsGone((g) => gone.push(g));
      tables({ deleted: [{ id: QUOTE_ID }], heldId: 'ev-1' });
      await deleteQuote(QUOTE_ID);
      expect(gone).toEqual([]);
      tables({ deleted: [{ id: QUOTE_ID }], heldId: 'ev-1', eventsGone: ['ev-1'] });
      await deleteQuote(QUOTE_ID);
      expect(gone).toEqual([{ eventIds: ['ev-1', 'ev-1'] }]);
      off();
    });

    it('says so when the quote went but its event could not be deleted', async () => {
      tables({ deleted: [{ id: QUOTE_ID }], heldId: 'ev-1', eventError: { message: 'offline' } });
      const { error, eventError } = await deleteQuote(QUOTE_ID);
      expect(error).toBeNull();
      expect(eventError?.message).toBe('offline');
    });
  });

  describe('appQuoteToDbRecord', () => {
    // Codex r3 #2: quotes.deposit_percentage is numeric(5,2) (live). A 12.5%
    // deposit stored as 13 gave the quote another deposit than its options
    // and its page, so the client's acceptance came back "stale".
    it('keeps a deposit percentage with decimals (12.5% stays 12.5%)', () => {
      const rec = appQuoteToDbRecord({ status: 'SENT', clientName: 'Emma', subtotal: 3000, depositRequired: true, depositPercentage: 12.5 }, BAND_ID);
      expect(rec.deposit_percentage).toBe(12.5);
      expect(appQuoteToDbRecord({ status: 'SENT', clientName: 'Emma', depositPercentage: 33.333 }, BAND_ID).deposit_percentage).toBe(33.33);
    });

    it('stores VAT as a rate and a percentage discount as a percentage (not as amounts)', () => {
      const rec = appQuoteToDbRecord(
        {
          status: 'SENT',
          clientName: 'Mario',
          subtotal: 2000,
          discountType: 'percentage',
          discountValue: 10,
          vatRate: 22,
        },
        BAND_ID
      );
      expect(rec).toMatchObject({
        band_id: BAND_ID,
        status: 'sent',
        vat_rate: 22,
        discount_type: 'percentage',
        discount_value: 10,
        subtotal: 2000,
        discount_amount: 200,
        net_amount: 1800,
        vat_amount: 396,
        total: 2196,
      });
      expect(rec.sent_at).toBeTruthy();
      expect(rec.quote_number).toBeUndefined();
    });

    it('clamps a fixed discount larger than the subtotal', () => {
      const rec = appQuoteToDbRecord(
        { clientName: 'A', subtotal: 300, discountType: 'fixed', discountValue: 500, vatRate: 22 },
        BAND_ID
      );
      expect(rec).toMatchObject({ discount_amount: 300, net_amount: 0, vat_amount: 0, total: 0 });
    });

    // 183 review: supabase-js drops undefined from an UPDATE, so a cleared
    // contact kept the old client's email / phone in the database.
    it('a cleared client email or phone is written as null (both directions)', () => {
      const toPhoneOnly = appQuoteToDbRecord({ clientName: 'Jordan Lee', clientEmail: '', clientPhone: '+1 646 555 0199' }, BAND_ID);
      expect(toPhoneOnly).toHaveProperty('client_email', null);
      expect(JSON.parse(JSON.stringify(toPhoneOnly)).client_email).toBeNull();
      const toEmailOnly = appQuoteToDbRecord({ clientName: 'Jordan Lee', clientEmail: 'jordan@example.com', clientPhone: '  ' }, BAND_ID);
      expect(toEmailOnly).toHaveProperty('client_phone', null);
      expect(JSON.parse(JSON.stringify(toEmailOnly)).client_phone).toBeNull();
    });

    it('an edit does not write the status a screen loaded earlier', () => {
      const rec = quoteUpdateRecord({ status: 'VIEWED', clientName: 'Jordan Lee', sentAt: '2026-11-01T10:00:00Z' }, BAND_ID, {});
      expect(rec).not.toHaveProperty('status');
      expect(rec).not.toHaveProperty('sent_at');
      expect(rec).not.toHaveProperty('band_id');
      expect(rec.client_name).toBe('Jordan Lee');
    });

    it('only keeps real profile ids for musicians', () => {
      const rows = appMusiciansToDb([
        { id: 'm1', userId: '33333333-3333-4333-8333-333333333333', name: 'A', instrument: 'Bass', isExternal: false, isAvailable: true },
        { id: 'm2', userId: 'ext-1', name: 'B', instrument: 'Sax', isExternal: true, isAvailable: true, fee: 120.005 },
      ]);
      expect(rows[0].user_id).toBe('33333333-3333-4333-8333-333333333333');
      expect(rows[1].user_id).toBeUndefined();
      expect(rows[1].fee).toBe(120.01);
    });
  });
});
