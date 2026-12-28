/**
 * 12-20 block 6 (Contracts), the coordinator's review of 5804f0dbc:
 * B1 the signed copy is the contract's, never a Band files row, and goes
 *    with Replace and with the contract;
 * M2 the gig's new date is written in whichever language the text has, and
 *    the app knows when it found none;
 * M3 "Keep this date" silences the warning for that move only;
 * L4 the contract states the deposit recorded on the gig, else the quote's
 *    stored one.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  ops: [] as { table: string; op: string; arg?: unknown }[],
  uploads: [] as { bucket: string; path: string }[],
  removed: [] as { bucket: string; paths: string[] }[],
  /** What the bucket's signed-contracts folder holds (storage.list). */
  stored: [] as string[],
}));
vi.mock('@/lib/supabase', () => ({
  getSafeUser: vi.fn(),
  supabase: {
    from: (table: string) => {
      const chain = (op: string, arg?: unknown) => {
        db.ops.push({ table, op, arg });
        const rows = op === 'update' ? [{ id: 'c-1', band_id: 'b-1', ...(arg as object) }] : [{ id: 'c-1' }];
        const q: any = { eq: () => q, select: async () => ({ data: rows, error: null }), single: async () => ({ data: rows[0], error: null }) };
        return q;
      };
      return { update: (p: unknown) => chain('update', p), insert: (p: unknown) => chain('insert', p), delete: () => chain('delete') };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => {
          db.uploads.push({ bucket, path });
          return { data: { path }, error: null };
        },
        list: async (_folder: string, opts?: { search?: string }) => ({
          data: db.stored.filter((n) => !opts?.search || n.includes(opts.search)).map((name) => ({ name })),
          error: null,
        }),
        remove: async (paths: string[]) => {
          db.removed.push({ bucket, paths });
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  },
}));

import * as contracts from '@/lib/services/contracts';
import * as form from '@/lib/contractForm';

const signed: contracts.Contract = {
  id: 'c-1',
  band_id: 'b-1',
  event_id: 'e-1',
  type: 'contract',
  title: 'Wedding agreement',
  status: 'signed',
  client_name: 'Emma Parker',
  event_date: '2026-11-21',
  signed_at: '2026-11-10T10:00:00Z',
  created_at: '2026-10-30T10:00:00Z',
};
const pdf = () => new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' });

beforeEach(() => {
  db.ops.length = 0;
  db.uploads.length = 0;
  db.removed.length = 0;
  db.stored = [];
});

describe('B1 the signed copy is the contract\'s, for admins only', () => {
  it('goes in the band\'s private folder under signed-contracts/, with no band_files row', async () => {
    const { data, error } = await contracts.saveSignedCopy(signed, pdf(), 'Wedding agreement (signed).pdf');
    expect(error).toBeNull();
    expect(db.ops.some((o) => o.table === 'band_files')).toBe(false);
    expect(db.uploads).toHaveLength(1);
    expect(db.uploads[0].bucket).toBe('band-files');
    expect(db.uploads[0].path.startsWith('b-1/signed-contracts/c-1-')).toBe(true);
    expect(data?.file_url).toBe(`sb://band-files/${db.uploads[0].path}`);
  });

  it('Replace keeps the earlier copy, under its own path (review 2 L4: Undo must not point to a deleted file)', async () => {
    const old = 'sb://band-files/b-1/signed-contracts/c-1-aaaa-old.pdf';
    const { data } = await contracts.saveSignedCopy({ ...signed, file_url: old }, pdf(), 'Wedding agreement (signed).pdf');
    expect(db.removed).toEqual([]);
    expect(data?.file_url).toBe(`sb://band-files/${db.uploads[0].path}`);
    expect(data?.file_url).not.toBe(old);
    expect(db.uploads[0].path).toMatch(/^b-1\/signed-contracts\/c-1-/);
  });

  it('deleting the contract removes its signed copy and the earlier ones a Replace kept', async () => {
    db.stored = ['c-1-aaaa-old.pdf', 'c-1-bbbb-new.pdf', 'c-2-cccc-other.pdf'];
    const { error } = await contracts.deleteContract('c-1', { band_id: 'b-1', file_url: 'sb://band-files/b-1/signed-contracts/c-1-bbbb-new.pdf' });
    expect(error).toBeNull();
    expect(db.removed).toEqual([
      { bucket: 'band-files', paths: ['b-1/signed-contracts/c-1-bbbb-new.pdf'] },
      { bucket: 'band-files', paths: ['b-1/signed-contracts/c-1-aaaa-old.pdf', 'b-1/signed-contracts/c-1-bbbb-new.pdf'] },
    ]);
  });

  it('only a PDF or a picture is taken', async () => {
    const { error } = await contracts.saveSignedCopy(signed, new File(['x'], 'notes.mp3', { type: 'audio/mpeg' }), 'notes.mp3');
    expect(error).toBeTruthy();
    expect(db.uploads).toHaveLength(0);
  });
});

describe('M2 the new date in any language of the text', () => {
  it('Italian, Spanish, German and French text, long and short forms', () => {
    const it_ = form.moveDateInTextChecked('Data: 21 nov 2026. Pagamento entro il 21 novembre 2026.', '2026-11-21', '2026-11-28');
    expect(it_.found).toBe(true);
    expect(it_.text).toBe('Data: 28 nov 2026. Pagamento entro il 28 novembre 2026.');
    expect(form.moveDateInText('Fecha: 21 de noviembre de 2026', '2026-11-21', '2026-11-28')).toBe('Fecha: 28 de noviembre de 2026');
    expect(form.moveDateInText('Datum: 21. Nov. 2026', '2026-11-21', '2026-11-28')).toBe('Datum: 28. Nov. 2026');
    expect(form.moveDateInText('Le 21 novembre 2026', '2026-11-21', '2026-11-28')).toBe('Le 28 novembre 2026');
  });

  it('never inside another number, and a date just written is not read again', () => {
    expect(form.moveDateInText('Load-in Nov 2, show Nov 21.', '2026-11-02', '2026-11-21')).toBe('Load-in Nov 21, show Nov 21.');
    expect(form.moveDateInText('Nov 21, 2026 and Nov 2', '2026-11-02', '2026-11-21')).toBe('Nov 21, 2026 and Nov 21');
  });

  it('no date in the text: found is false (the screen asks to check Notes & terms)', () => {
    expect(form.moveDateInTextChecked('Two sets of 45 minutes.', '2026-11-21', '2026-11-28')).toEqual({ text: 'Two sets of 45 minutes.', found: false });
  });
});

describe('M3 Keep this date', () => {
  it('the warning goes for this move, and comes back when the gig moves again', () => {
    const kept = { ...signed, gig_date_kept: '2026-11-28' };
    expect(form.gigMovedTo(kept, { 'e-1': '2026-11-28' })).toBeNull();
    expect(form.gigMovedTo(kept, { 'e-1': '2026-12-05' })).toBe('2026-12-05');
  });
});

describe('review 2 M2: "Keep this date" ends when the document\'s date or gig changes', () => {
  const kept = { ...signed, status: 'draft' as const, gig_date_kept: '2026-11-28', event_date: '2026-11-21', client_name: 'Emma Parker' };
  const edits = (over: Partial<contracts.ContractEdits> = {}): contracts.ContractEdits => ({
    type: 'contract', title: 'Wedding agreement', clientName: 'Emma Parker', clientEmail: '', eventName: '', eventDate: '2026-11-21', expiresOn: '', content: '', eventId: 'e-1', ...over,
  });
  const patchOf = () => db.ops.find((o) => o.op === 'update')?.arg as Record<string, unknown>;

  it('a new document date clears it', async () => {
    await contracts.saveContractEdits('c-1', edits({ eventDate: '2026-11-28' }), kept);
    expect(patchOf().gig_date_kept).toBeNull();
  });

  it('another gig clears it', async () => {
    await contracts.saveContractEdits('c-1', edits({ eventId: 'e-2' }), kept);
    expect(patchOf().gig_date_kept).toBeNull();
  });

  it('an edit that keeps the date and the gig leaves it alone', async () => {
    await contracts.saveContractEdits('c-1', edits({ title: 'Wedding agreement v2' }), kept);
    expect('gig_date_kept' in patchOf()).toBe(false);
  });
});

describe('L4 the deposit the contract states', () => {
  const quote = {
    currency: 'USD', total: 3600, depositRequired: true, depositPercentage: 30, eventDate: '2026-11-21', venueName: 'Glenwood Manor', cancellationPolicy: 'flexible' as const,
  };

  it('the quote\'s stored deposit, not one worked out again', () => {
    const terms = form.quoteContractTerms({ ...quote, depositAmount: 1000 });
    expect(terms.deposit).toBe('27.8% · $1,000');
    expect(terms.notes).toContain('($1,000)');
    expect(terms.notes).toContain('$2,600');
  });

  it('what came in changes no term: it is said beside them (Dec 28)', () => {
    const terms = form.quoteContractTerms({ ...quote, depositAmount: 1080 }, 960);
    expect(terms.deposit).toBe('30% · $1,080');
    expect(terms.notes).toContain('($1,080)');
    expect(terms.notes).toContain('$2,520');
    expect(terms.notes).toMatch(/Received as of .+, 20\d\d: \$960\./);
  });
});
