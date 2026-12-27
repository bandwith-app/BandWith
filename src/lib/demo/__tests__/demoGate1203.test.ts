/**
 * Release gate 12-03, demo data:
 * - the "quote accepted" notification was 35 days old with no name or amount:
 *   past the finance card's 30 days, and forced it read "The client accepted the quote" with no money.
 * - the band chat said "17:00", "18:30": a New York band writes 5 PM.
 */
import { describe, expect, it } from 'vitest';
import { buildSeed } from '../seed';
import { FINANCE_ATTENTION_MAX_AGE_DAYS, financeAttentionView, isFinanceAttention } from '@/lib/financeAttention';
import type { Notification } from '@/lib/services/notifications';

const seed = buildSeed();
const DAY = 86_400_000;

describe('demo seed, gate 12-03', () => {
  it('the wedding quote was accepted recently, by name and for an amount, like the server says it', () => {
    const n = seed.notifications.find((x) => x.type === 'quote_accepted')! as unknown as Notification;
    expect(Date.now() - Date.parse(n.created_at)).toBeLessThan(FINANCE_ATTENTION_MAX_AGE_DAYS * DAY);
    // Unread, it is a finance card for the admin (the demo keeps it read: no pop-up on opening).
    expect(isFinanceAttention({ ...n, read: false }, () => true)).toBe(true);
    const view = financeAttentionView(n);
    expect(view.headline).toBe('Emma Parker accepted the quote');
    expect(view.amount).toBe('$3,200.00');
    expect(view.context).toMatch(/^Hudson Valley Wedding · Q-\d{4}-0014$/);
  });

  it('the wedding story stays in order: quote sent, accepted, contract signed, deposit paid, then the gig', () => {
    const quote = seed.quotes.find((q) => q.event_name === 'Hudson Valley Wedding')!;
    const link = seed.quote_links.find((l) => l.quote_id === quote.id)!;
    const contract = seed.contracts.find((c) => c.title === 'Wedding performance agreement')!;
    const wedding = seed.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    const notice = seed.notifications.find((x) => x.type === 'quote_accepted')!;
    const t = (s: string) => Date.parse(s);
    expect(t(quote.sent_at)).toBeLessThan(t(quote.responded_at));
    expect(link.responded_at).toBe(quote.responded_at);
    expect(notice.created_at).toBe(quote.responded_at);
    expect(t(quote.responded_at)).toBeLessThan(t(contract.signed_at));
    expect(t(contract.signed_at)).toBeLessThan(t(`${wedding.deposit_paid_on}T23:59:59`));
    expect(t(`${wedding.deposit_paid_on}T00:00:00`)).toBeLessThan(t(`${wedding.event_date}T00:00:00`));
  });

  it('the wedding has one balance: the quote, the gig and the contract say the same money', () => {
    const quote = seed.quotes.find((q) => q.event_name === 'Hudson Valley Wedding')!;
    const wedding = seed.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    const contract = seed.contracts.find((c) => c.title === 'Wedding performance agreement')!;
    expect(quote.total).toBe(wedding.fee);
    expect(wedding.deposit_amount).toBe((quote.total * quote.deposit_percentage) / 100);
    const balance = `$${(quote.total - wedding.deposit_amount).toLocaleString('en-US')}`;
    expect(balance).toBe('$2,240');
    expect(contract.content).toContain(`the balance of ${balance}`);
  });

  it('the band chat writes times the American way (5 PM, not 17:00)', () => {
    const texts = seed.messages.map((m) => String(m.content));
    expect(texts.filter((s) => /\b([01]?\d|2[0-3]):[0-5]\d\b/.test(s) && !/\b(AM|PM)\b/.test(s))).toEqual([]);
    expect(texts.join(' ')).toMatch(/5 PM/);
  });
});
