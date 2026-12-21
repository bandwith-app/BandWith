/**
 * Dec 20 feedback 284 and 285: a date taken off a repeating rehearsal, or a
 * new poll: subs with no account who were not emailed are listed for the
 * admin, never a silent miss. Made-up band (New York).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  requests: [] as Record<string, unknown>[],
  requestsError: null as unknown,
  deputies: [] as { id: string; user_id: string | null }[],
  results: [] as { request_id: string; kind: string; emailed: boolean; created_at: string }[],
}));
vi.mock('@/lib/supabase', () => {
  const answer = (table: string) =>
    table === 'deputy_requests' ? { data: db.requestsError ? null : db.requests, error: db.requestsError }
      : table === 'band_deputies' ? { data: db.deputies, error: null }
        : table === 'bands' ? { data: { name: 'The Hudson Line' }, error: null }
          : { data: { title: 'Summer Wedding', for_event_id: 'gig-1' }, error: null };
  return {
    supabase: {
      from: (table: string) => {
        const q: any = new Proxy({}, { get: (_t, p) => (p === 'then' ? (r: (v: unknown) => void) => r(answer(table)) : p === 'maybeSingle' ? async () => answer(table) : () => q) });
        return q;
      },
      rpc: async () => ({ data: db.results, error: null }),
    },
  };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', () => ({ showAppToast: toast }));

import { clearRehearsalTellForTests, closeRehearsalTell, currentRehearsalTell, tellSubsNotEmailed } from '@/lib/rehearsalTell';

const req = (id: string, event_id: string, deputy_id: string, name: string, status = 'available') => ({ id, event_id, deputy_id, deputy_name: name, token: `tok-${id}`, status });
const result = (request_id: string, emailed: boolean, at: string, kind = 'rehearsal') => ({ request_id, kind, emailed, created_at: at });
const skipped = () => tellSubsNotEmailed({ what: 'skipped', bandId: 'b1', eventId: 'reh-1', whenLabel: 'Tue, Jan 12' });
const names = () => currentRehearsalTell()?.subs.map((s) => s.name) ?? [];

beforeEach(() => {
  Object.assign(db, {
    requests: [req('r-nina', 'reh-1', 'd-nina', 'Nina Alvarez'), req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor'), req('g-sam', 'gig-1', 'd-sam', 'Sam Okafor')],
    requestsError: null,
    deputies: [{ id: 'd-nina', user_id: 'u-nina' }, { id: 'd-sam', user_id: null }],
    results: [],
  });
  toast.mockClear();
  clearRehearsalTellForTests();
});

describe('subs not emailed', () => {
  it('no email for Sam: listed, with the rehearsal’s own link; Nina is on BandWith', async () => {
    await skipped();
    expect(currentRehearsalTell()).toMatchObject({ what: 'skipped', gigTitle: 'Summer Wedding', whenLabel: 'Tue, Jan 12' });
    expect(names()).toEqual(['Sam Okafor']);
    expect(currentRehearsalTell()?.subs[0].token).toBe('tok-r-sam');
  });

  it('emailed (counted on his request for the gig): nothing to do', async () => {
    db.results = [result('g-sam', true, '2027-01-05T10:00:00Z')];
    await skipped();
    expect(names()).toEqual([]);
  });

  it('an older email does not hide a refused one', async () => {
    db.results = [result('g-sam', false, '2027-01-05T11:00:00Z'), result('g-sam', true, '2027-01-05T10:00:00Z')];
    await skipped();
    expect(names()).toEqual(['Sam Okafor']);
  });

  it('an email about something else is not this one', async () => {
    db.results = [result('g-sam', true, '2027-01-05T10:00:00Z', 'changed')];
    await skipped();
    expect(names()).toEqual(['Sam Okafor']);
  });

  it('who said no is not told', async () => {
    db.requests = [req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor', 'unavailable')];
    await skipped();
    expect(names()).toEqual([]);
  });

  it('the subs cannot be read: said, never silent', async () => {
    db.requestsError = { message: 'Failed to fetch' };
    await skipped();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Couldn’t check if the subs were told'), 'error');
  });

  it('two changes: one sheet after the other', async () => {
    await skipped();
    await tellSubsNotEmailed({ what: 'skipped', bandId: 'b1', eventId: 'reh-1', whenLabel: 'Tue, Jan 19' });
    expect(currentRehearsalTell()?.whenLabel).toBe('Tue, Jan 12');
    closeRehearsalTell();
    expect(currentRehearsalTell()?.whenLabel).toBe('Tue, Jan 19');
  });
});
