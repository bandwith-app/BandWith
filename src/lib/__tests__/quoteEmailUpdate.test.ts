/**
 * Point 10 (owner, Dec 15): "I edit a quote I already sent, and the second
 * email doesn't go." The one-email-a-minute guard (round 4) is there for a
 * double tap on the same version; an edit is a new version, published after
 * the last email: its update may go after a short floor, and a send that
 * has to wait says how long (never silent).
 */
import { describe, it, expect } from 'vitest';
import {
  claimQuoteEmailSlot,
  quoteEmailWaitMs,
  QUOTE_EMAIL_INTERVAL_MS,
  QUOTE_EMAIL_UPDATE_FLOOR_MS,
  type ClaimClient,
} from '../../../supabase/functions/_shared/quote-email-claim';

const RAW = import.meta.glob('../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sendEmail = Object.values(RAW)[0];

const LINK = '33333333-3333-4333-8333-333333333333';
const at = (s: string) => Date.parse(s);

/** One quote_links row; the conditional update runs as Postgres would (or = any of the conditions). */
const table = (row: { last_emailed_at: string | null }) => {
  const client: ClaimClient = {
    from: () => ({
      update: (values: Record<string, unknown>) => {
        const conds: Array<(r: typeof row) => boolean> = [];
        const apply = () => {
          const hit = conds.every((c) => c(row));
          if (hit) Object.assign(row, values);
          return hit;
        };
        const f: any = {
          eq: (col: string, v: unknown) => { if (col !== 'id') conds.push((r: any) => r[col] === v); return f; },
          or: (expr: string) => {
            const cutoff = expr.split('last_emailed_at.lt.')[1];
            conds.push((r) => r.last_emailed_at === null || r.last_emailed_at < cutoff);
            return f;
          },
          select: () => Promise.resolve({ data: apply() ? [{ id: LINK }] : [], error: null }),
          then: (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res),
        };
        return f;
      },
    }),
  };
  return { client, row };
};

describe('quoteEmailWaitMs (point 10)', () => {
  it('nothing emailed yet: no wait', () => {
    expect(quoteEmailWaitMs({ lastEmailedAt: null, versionAt: null }, at('2026-12-15T15:00:00Z'))).toBe(0);
  });
  it('the same version again within the minute: the rest of the minute', () => {
    const wait = quoteEmailWaitMs(
      { lastEmailedAt: '2026-12-15T15:00:00.000Z', versionAt: '2026-12-15T14:50:00.000Z' },
      at('2026-12-15T15:00:20Z'),
    );
    expect(wait).toBe(40_000);
  });
  it('an edit published after the last email: only the short floor', () => {
    const last = '2026-12-15T15:00:00.000Z';
    const edited = '2026-12-15T15:00:15.000Z';
    expect(quoteEmailWaitMs({ lastEmailedAt: last, versionAt: edited }, at('2026-12-15T15:00:20Z'))).toBe(0);
    expect(quoteEmailWaitMs({ lastEmailedAt: last, versionAt: edited }, at('2026-12-15T15:00:04Z'))).toBe(QUOTE_EMAIL_UPDATE_FLOOR_MS - 4_000);
    expect(QUOTE_EMAIL_UPDATE_FLOOR_MS).toBeLessThan(QUOTE_EMAIL_INTERVAL_MS);
  });
});

describe('claimQuoteEmailSlot with the version (point 10)', () => {
  it('the update of an edit 20 s after the first email gets the slot', async () => {
    const t = table({ last_emailed_at: '2026-12-15T15:00:00.000Z' });
    const slot = await claimQuoteEmailSlot(t.client, LINK, '2026-12-15T15:00:00.000Z', QUOTE_EMAIL_INTERVAL_MS, at('2026-12-15T15:00:20Z'), '2026-12-15T15:00:15.000Z');
    expect(slot).not.toBeNull();
    expect(t.row.last_emailed_at).toBe('2026-12-15T15:00:20.000Z');
  });
  it('two taps on that update: the second gets nothing (the first email is after the version now)', async () => {
    const t = table({ last_emailed_at: '2026-12-15T15:00:00.000Z' });
    const v = '2026-12-15T15:00:15.000Z';
    const [a, b] = await Promise.all([
      claimQuoteEmailSlot(t.client, LINK, '2026-12-15T15:00:00.000Z', QUOTE_EMAIL_INTERVAL_MS, at('2026-12-15T15:00:20Z'), v),
      claimQuoteEmailSlot(t.client, LINK, '2026-12-15T15:00:00.000Z', QUOTE_EMAIL_INTERVAL_MS, at('2026-12-15T15:00:20.005Z'), v),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
  });
  it('the same version within the minute: still nothing', async () => {
    const t = table({ last_emailed_at: '2026-12-15T15:00:00.000Z' });
    expect(await claimQuoteEmailSlot(t.client, LINK, '2026-12-15T15:00:00.000Z', QUOTE_EMAIL_INTERVAL_MS, at('2026-12-15T15:00:20Z'), '2026-12-15T14:00:00.000Z')).toBeNull();
  });
});

describe('send-email says how long to wait (point 10)', () => {
  it('every too_soon answer carries retry_after, and the quote email reads version_at', () => {
    const replies = sendEmail.match(/code: "too_soon"[^\n]*/g) ?? [];
    expect(replies.length).toBeGreaterThanOrEqual(4);
    for (const r of replies) expect(r).toContain('retry_after');
    expect(sendEmail).toMatch(/QUOTE_LINK_COLUMNS =[\s\S]{0,200}version_at/);
    expect(sendEmail).toContain('quoteEmailWaitMs(');
  });
});
