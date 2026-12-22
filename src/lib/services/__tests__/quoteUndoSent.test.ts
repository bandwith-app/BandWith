/** Round 2 L-4: Undo of "Mark as sent" tells "changed" from "gone or not yours". */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = { method: string; args: unknown[] };
const h = vi.hoisted(() => ({ updateRows: [] as unknown[], readRow: null as unknown, calls: [] as { method: string; args: unknown[] }[] }));
vi.mock('@/lib/supabase', () => {
  const make = (mode: 'update' | 'read') => {
    const q: any = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === 'then') return (res: (v: unknown) => void) => res(mode === 'update' ? { data: h.updateRows, error: null } : { data: h.readRow, error: null });
          return (...args: unknown[]) => {
            h.calls.push({ method: `${mode}.${String(prop)}`, args });
            return q;
          };
        },
      },
    );
    return q;
  };
  return {
    supabase: {
      from: () => ({
        update: (...a: unknown[]) => {
          h.calls.push({ method: 'update', args: a });
          return make('update');
        },
        select: (...a: unknown[]) => {
          h.calls.push({ method: 'select', args: a });
          return make('read');
        },
      }),
    },
    getSafeUser: vi.fn(),
  };
});

import { undoQuoteSent } from '../quotes';

beforeEach(() => {
  h.updateRows = [];
  h.readRow = null;
  h.calls = [];
});

describe('undoQuoteSent', () => {
  it('written: the quote back to draft, matching the same send (sent_at)', async () => {
    h.updateRows = [{ id: 'q1', status: 'draft' }];
    const r = await undoQuoteSent('q1', '2026-12-21T17:00:00Z');
    expect(r).toMatchObject({ changed: false, error: null });
    expect(h.calls.some((c: Call) => c.method === 'update.eq' && c.args[0] === 'sent_at' && c.args[1] === '2026-12-21T17:00:00Z')).toBe(true);
  });

  it('nothing written and the quote is there: changed', async () => {
    h.readRow = { id: 'q1' };
    expect(await undoQuoteSent('q1')).toEqual({ data: null, changed: true, error: null });
  });

  it('nothing written and the quote is not readable (deleted, or RLS): an error, not "changed"', async () => {
    h.readRow = null;
    const r = await undoQuoteSent('q1');
    expect(r.changed).toBe(false);
    expect(r.gone).toBe(true);
    expect(r.error).toBeTruthy();
  });
});
