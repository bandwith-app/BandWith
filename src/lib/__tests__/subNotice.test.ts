// A sub without an account hears of a change, a cancel and the day before by
// email (block 8 of the 12-20 plan, cases 278, 281, 283; 292's outbox
// with migration 298's words, send-email type "sub_notice", template "sub-notice").
import { describe, expect, it } from 'vitest';
import { subNoticeVars, isOutboxId, type SubNoticeRow } from '../../../supabase/functions/_shared/sub-notice';
import { renderEmail } from '../../../supabase/functions/_shared/email-templates';
import sendEmail from '../../../supabase/functions/send-email/index.ts?raw';

const APP = 'https://app.bandwith.fun';
const TOKEN = 'ab'.repeat(32);
const STOP = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const req = (status: string, token = TOKEN) => ({ status, token });
const row = (over: Partial<SubNoticeRow> = {}, payload: Record<string, unknown> = {}): SubNoticeRow => ({
  id: '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  kind: 'changed',
  email: 'Sam@Example.com',
  request_id: '11111111-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  stop_token: STOP,
  payload: {
    subject: 'A gig you were asked to play has changed',
    kicker: 'Gig changed',
    headline: 'New time and venue',
    intro: 'Velvet Static changed the gig you were asked to play: time and venue.',
    button: 'See the gig',
    when_label: 'When', when: 'Thu, Jan 22 · 9 PM',
    where_label: 'Where', where: 'The Roof, Brooklyn',
    why: 'You get this because Velvet Static asked you to play this gig.',
    band: 'Velvet Static',
    ...payload,
  },
  ...over,
});

// send-email's own part, read as text (it runs on Deno): claimed first, then
// marked sent, or given back when it did not go.
describe('sendSubNotice', () => {
  const body = sendEmail.slice(sendEmail.indexOf('async function sendSubNotice('), sendEmail.indexOf('\n}\n', sendEmail.indexOf('async function sendSubNotice(')));
  it('claims the row, sends it once and gives it back when it fails', () => {
    const at = (t: string) => { expect(body, t).toContain(t); return body.indexOf(t); };
    expect(at('rpc("bw_sub_email_claim"')).toBeLessThan(at('resend("/emails"'));
    expect(at('resend("/emails"')).toBeLessThan(at('rpc("bw_sub_email_sent"'));
    expect(at('subEmailIdempotencyKey(id)')).toBeGreaterThan(0);
    // The mail app's own Unsubscribe button (292's shared headers).
    expect(at('subUnsubscribeHeaders(')).toBeGreaterThan(at('resend("/emails"'));
    expect(body.slice(at('} catch (e) {'))).toContain('rpc("bw_sub_email_release"');
  });
});

describe('subNoticeVars', () => {
  it('a change: the address, the words and the reply link', () => {
    const r = subNoticeVars(row(), req('pending'), APP);
    expect(r).toMatchObject({ to: 'sam@example.com' });
    if (!('vars' in r)) throw new Error('skipped');
    expect(r.vars.Subject).toBe('A gig you were asked to play has changed');
    expect(r.vars.LinkURL).toBe(`${APP}/deputy.html?t=${TOKEN}`);
    expect(r.vars.When).toBe('Thu, Jan 22 · 9 PM');
    expect(r.vars.Where).toBe('The Roof, Brooklyn');
  });

  it('the email shows the change, when and where, and the button to the reply page', () => {
    const r = subNoticeVars(row(), req('available'), APP);
    if (!('vars' in r)) throw new Error('skipped');
    const { subject, html } = renderEmail('sub-notice', r.vars);
    expect(subject).toBe('A gig you were asked to play has changed');
    expect(html).toContain('New time and venue');
    expect(html).toContain('Thu, Jan 22 · 9 PM');
    expect(html).toContain('The Roof, Brooklyn');
    expect(html).toContain(`href="${APP}/deputy.html?t=${TOKEN}"`);
    expect(html).toContain('See the gig');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
  });

  it('every kind has the link that stops these emails, in the email\u2019s language', () => {
    for (const [kind, status] of [['changed', 'pending'], ['cancelled', 'cancelled'], ['reminder', 'available']]) {
      const r = subNoticeVars(row({ kind }, { stop: 'Non ricevere più queste email' }), req(status), APP);
      if (!('vars' in r)) throw new Error('skipped');
      const { html } = renderEmail('sub-notice', r.vars);
      expect(html).toContain(`href="${APP}/deputy.html?stop=${STOP}"`);
      expect(html).toContain('Non ricevere più queste email');
    }
  });

  it('no stop link, or an address that could be two: not sent', () => {
    expect(subNoticeVars(row({ stop_token: null }), req('pending'), APP)).toEqual({ skip: 'no stop link' });
    for (const email of ['a@example.com,b@example.com', '"Sam"<sam@example.com>', 'sam@example.com;x@example.com']) {
      expect(subNoticeVars(row({ email }), req('pending'), APP), email).toEqual({ skip: 'no address' });
    }
  });

  it('a deleted gig (the request is gone) or a cancel: no button', () => {
    for (const r of [subNoticeVars(row({ kind: 'cancelled' }), null, APP), subNoticeVars(row({ kind: 'cancelled' }), req('cancelled'), APP)]) {
      if (!('vars' in r)) throw new Error('skipped');
      expect(r.vars.LinkURL).toBe('');
      expect(renderEmail('sub-notice', r.vars).html).not.toContain('deputy.html?t=');
    }
  });

  it('no place: no "Where" line', () => {
    const r = subNoticeVars(row({}, { where: null }), req('pending'), APP);
    if (!('vars' in r)) throw new Error('skipped');
    expect(renderEmail('sub-notice', r.vars).html).not.toContain('>Where<');
  });

  it('a change once they said no, or a reminder when not booked: nothing', () => {
    expect(subNoticeVars(row(), req('unavailable'), APP)).toEqual({ skip: 'no longer asked' });
    expect(subNoticeVars(row({ kind: 'reminder' }), req('pending'), APP)).toEqual({ skip: 'not playing' });
    expect('vars' in subNoticeVars(row({ kind: 'reminder' }), req('available'), APP)).toBe(true);
  });

  it('a cancel goes even when the request is gone (the gig was deleted)', () => {
    expect('vars' in subNoticeVars(row({ kind: 'cancelled', request_id: null }), null, APP)).toBe(true);
  });

  it('a bad address, an unknown kind or no text: nothing', () => {
    expect(subNoticeVars(row({ email: 'nope' }), req('pending'), APP)).toEqual({ skip: 'no address' });
    expect(subNoticeVars(row({ kind: 'other' }), req('pending'), APP)).toEqual({ skip: 'unknown kind' });
    expect(subNoticeVars(row({}, { subject: '' }), req('pending'), APP)).toEqual({ skip: 'no text' });
  });

  it('line breaks never reach the subject; a token that is not one makes no link', () => {
    const r = subNoticeVars(row({}, { subject: 'A\r\nBcc: x@y.z' }), req('pending', '../evil'), APP);
    if (!('vars' in r)) throw new Error('skipped');
    expect(r.vars.Subject).toBe('A Bcc: x@y.z');
    expect(r.vars.LinkURL).toBe('');
  });

  it('only an outbox id is accepted', () => {
    expect(isOutboxId('3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f')).toBe(true);
    expect(isOutboxId("1' OR 1=1")).toBe(false);
    expect(isOutboxId(undefined)).toBe(false);
  });
});
