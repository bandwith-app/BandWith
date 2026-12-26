/**
 * The quote journey, Q5 (Dec 26), point 2: Send was tapped and the app was closed before the
 * end. At the next opening it goes on from where it was: one version, one email, one line.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ quote: null as any, link: null as any, activity: [] as any[], emails: 0, versions: 1, emailAnswer: null as any, wait: 0 }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), getQuote: async () => ({ data: server.quote, error: null }) }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: async () => ({ data: { link: server.link && { ...server.link }, activity: [...server.activity] }, error: null }),
  lastQuoteEmailAt: async () => server.link?.last_emailed_at ?? null,
  getQuoteEmailWait: async () => server.wait,
  // As the server: the version read must be the one there; the same content is no new version.
  publishClientVersion: async (q: any, _b: string, _n: string, _l: string, token: string | null, version: number) => {
    if ((server.link?.version ?? 0) !== version || (server.link?.token ?? null) !== token) return { data: null, error: new Error('BW_VERSION_CHANGED') };
    server.link ??= { id: 'l1', token: 'tok', status: 'draft', version: 0, revoked_at: null, last_emailed_at: null };
    if (server.link.day !== q.eventDate) {
      server.link.version += 1;
      server.link.day = q.eventDate;
      if (server.link.status !== 'draft') server.activity.push({ kind: 'updated', version: server.link.version, created_at: new Date().toISOString() });
    }
    return { data: { token: server.link.token, status: server.link.status, version: server.link.version, revoked: false }, error: null };
  },
  markQuoteLinkSent: async () => {
    server.activity.push({ kind: server.link.status === 'draft' ? 'sent' : 'resent', version: server.link.version, created_at: new Date().toISOString() });
    if (server.link.status === 'draft') server.link.status = 'sent';
    return { data: server.link.status, error: null };
  },
  sendQuoteEmail: async () => {
    if (server.emailAnswer) return server.emailAnswer;
    server.emails += 1;
    server.link.last_emailed_at = new Date(Date.now() + server.emails).toISOString();
    return { ok: true };
  },
  undoQuoteLinkEmailSend: async () => {
    server.activity.pop();
    return { data: true, error: null };
  },
}));

import { finishQuoteSends } from '../finishQuoteSend';
import { dbQuoteToAppQuote } from '../quotes';
import { forgetSend, noteSendAsked, rememberSend, reopenUnfinishedSends, setUnfinishedSendsOwner, unfinishedSends } from '@/lib/unfinishedSends';

const Q = '22222222-2222-4222-8222-222222222222';
const names = { band: 'Velvet Static' };
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const old = '2026-11-01T10:00:00.000Z';

beforeEach(() => {
  localStorage.clear();
  setUnfinishedSendsOwner('me');
  server.quote = { id: Q, band_id: 'band', client_name: 'Nora Patel', client_email: 'nora@example.com', event_name: 'Winter Party', event_date: day(40), valid_until: day(20), status: 'negotiating', total: 2400, currency: 'USD', musicians: [] };
  server.link = { id: 'l1', token: 'tok', lang: 'en', status: 'discussing', version: 1, day: day(33), revoked_at: null, last_emailed_at: old };
  server.activity = [{ kind: 'sent', version: 1, created_at: old }];
  server.emails = 0;
  server.emailAnswer = null;
  server.wait = 0;
});
/** The tap on Send, then the app is gone. */
const tapped = (kind: 'sent' | 'updated' = 'updated') => {
  rememberSend(dbQuoteToAppQuote(server.quote), 'band', kind);
  reopenUnfinishedSends();
};

describe('a send cut short', () => {
  it('before anything left: the new version, one email, one line; the opening after does nothing', async () => {
    tapped();
    expect(await finishQuoteSends(names)).toEqual([{ result: 'sent', quoteId: Q, name: 'Nora Patel' }]);
    expect([server.link.version, server.emails]).toEqual([2, 1]);
    expect(server.activity.map((a) => a.kind)).toEqual(['sent', 'updated', 'resent']);
    reopenUnfinishedSends();
    expect(await finishQuoteSends(names)).toEqual([]);
    expect(server.emails).toBe(1);
  });

  it('asked twice at once: one email', async () => {
    tapped();
    await Promise.all([finishQuoteSends(names), finishQuoteSends(names)]);
    expect(server.emails).toBe(1);
  });

  it('after the publish: the same version goes out', async () => {
    tapped();
    server.link.version = 2;
    server.link.day = day(40);
    server.activity.push({ kind: 'updated', version: 2, created_at: new Date().toISOString() });
    await finishQuoteSends(names);
    expect([server.link.version, server.emails]).toEqual([2, 1]);
  });

  it('after it was recorded, the email not asked for: only the email', async () => {
    tapped();
    server.link.version = 2;
    server.link.day = day(40);
    server.activity.push({ kind: 'updated', version: 2, created_at: new Date().toISOString() }, { kind: 'resent', version: 2, created_at: new Date().toISOString() });
    noteSendAsked(Q, { version: 2, emailedBefore: old });
    await finishQuoteSends(names);
    expect(server.emails).toBe(1);
    expect(server.activity.filter((a) => a.kind === 'resent')).toHaveLength(1);
  });

  it('the email had gone: nothing is sent and nothing is said', async () => {
    tapped();
    noteSendAsked(Q, { version: 2, emailedBefore: old });
    server.link.last_emailed_at = '2026-11-20T10:00:00.000Z';
    expect(await finishQuoteSends(names)).toEqual([{ result: 'nothing', quoteId: Q }]);
    expect(server.emails).toBe(0);
    expect(unfinishedSends()).toEqual([]);
  });

  it('a first send of a draft', async () => {
    server.link = null;
    server.activity = [];
    server.quote.status = 'draft';
    tapped('sent');
    expect((await finishQuoteSends(names))[0].result).toBe('sent');
    expect([server.link.version, server.link.status, server.emails]).toEqual([1, 'sent', 1]);
  });

  it.each([
    ['changed again since', () => { server.quote.event_date = day(50); }],
    ['accepted meanwhile', () => { server.quote.status = 'accepted'; }],
    ['its link turned off', () => { server.link.revoked_at = old; }],
    ['past its date', () => undefined],
  ])('%s: left as it is', async (what, change) => {
    if (what === 'past its date') server.quote.valid_until = day(-3);
    tapped();
    change();
    expect((await finishQuoteSends(names))[0].result).toBe('nothing');
    expect([server.link.version, server.emails]).toEqual([1, 0]);
  });

  // Dec 26: the server's time against the phone's.
  it.each([['right', 0], ['five hours ahead', 5], ['five hours behind', -5]])('told from another phone, this one’s clock %s: not twice', async (_clock, hours) => {
    const real = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(real + hours * 3_600_000);
    tapped();
    const at = (min: number) => new Date(real + min * 60_000).toISOString();
    Object.assign(server.link, { version: 2, day: server.quote.event_date, last_emailed_at: at(2) });
    server.activity.push({ kind: 'updated', version: 2, created_at: at(1) }, { kind: 'resent', version: 2, created_at: at(2) });
    const [r] = await finishQuoteSends(names);
    clock.mockRestore();
    expect(r.result).toBe('nothing');
    expect([server.link.version, server.emails]).toEqual([2, 0]);
  });
  it('the last send was before the tap, this phone’s clock behind it: the change still goes', async () => {
    const real = Date.now();
    server.activity[0].created_at = new Date(real - 60 * 60_000).toISOString();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(real - 5 * 3_600_000);
    tapped();
    const [r] = await finishQuoteSends(names);
    clock.mockRestore();
    expect(r.result).toBe('sent');
    expect([server.link.version, server.emails]).toEqual([2, 1]);
  });

  it('the email can’t go: it is said, and the send is taken back', async () => {
    server.emailAnswer = { ok: false, code: 'email_not_configured' };
    tapped();
    expect((await finishQuoteSends(names))[0].result).toBe('failed');
    expect(server.activity.map((a) => a.kind)).toEqual(['sent', 'updated']);
    expect(unfinishedSends()).toEqual([]);
  });

  it('no answer about the email: asked again at the next opening, still once', async () => {
    server.emailAnswer = { ok: false };
    tapped();
    expect((await finishQuoteSends(names))[0].result).toBe('later');
    server.emailAnswer = null;
    expect((await finishQuoteSends(names))[0].result).toBe('sent');
    expect(server.activity.filter((a) => a.kind === 'resent')).toHaveLength(1);
  });

  it('what this opening is sending is its own screen’s; a send given up is gone', async () => {
    rememberSend(dbQuoteToAppQuote(server.quote), 'band', 'updated');
    expect(await finishQuoteSends(names)).toEqual([]);
    reopenUnfinishedSends();
    expect(unfinishedSends()).toHaveLength(1);
    forgetSend(Q);
    expect(await finishQuoteSends(names)).toEqual([]);
  });

  it('a band of somebody else, or no client’s email: nothing', async () => {
    tapped();
    expect(await finishQuoteSends({})).toEqual([]);
    forgetSend(Q);
    server.quote.client_email = null;
    tapped();
    expect(unfinishedSends()).toEqual([]);
  });
});
