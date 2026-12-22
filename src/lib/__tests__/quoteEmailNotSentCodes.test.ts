/**
 * Review 2, L-c (12-20 #139): every failure of send-email's quote-link
 * handler before the email slot is taken sent nothing, and says so with a
 * code, so the app takes back the send it recorded first. After the slot is
 * taken an unexpected error may have gone out: no code, as before.
 */
import { describe, it, expect } from 'vitest';
import { QUOTE_EMAIL_NOT_SENT } from '@/lib/services/quoteLinks';

const RAW = import.meta.glob('../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sendEmail = Object.values(RAW)[0];
const handler = sendEmail.slice(sendEmail.indexOf('async function sendQuoteClientEmail('), sendEmail.indexOf('async function sendQuoteClientEmailInner('));

describe('codes for an email that was refused before it could go', () => {
  it('the app reads them as "nothing went out"', () => {
    for (const code of ['not_admin', 'no_link', 'link_off', 'not_sent']) expect(QUOTE_EMAIL_NOT_SENT.has(code)).toBe(true);
    // A timeout or a 5xx with no code may have gone: still not in the set.
    expect(QUOTE_EMAIL_NOT_SENT.has('too_soon')).toBe(false);
  });

  it('send-email maps 403/404/410 and pre-claim errors to them, and rethrows once claimed', () => {
    expect(handler).toMatch(/status === 403 \? "not_admin"/);
    expect(handler).toMatch(/status === 404 \? "no_link"/);
    expect(handler).toMatch(/status === 410 \? "link_off"/);
    expect(handler).toMatch(/"not_sent"/);
    expect(handler).toMatch(/if \(progress\.claimed\) throw e;/);
    // The flag flips right after the slot is taken, before the send.
    expect(sendEmail).toMatch(/progress\.claimed = true;\s*console\.log\(`Sending \$\{type\} \(\$\{kind\}\) email`\)/);
  });
});
