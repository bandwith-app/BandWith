// A sub without an account hears of a change, a cancel and the day before by
// email (block 8 of the 12-20 plan, cases 278, 281, 283; migration 298's
// bw_sub_email_queue, send-email type "sub_notice", template "sub-notice").
import { describe, expect, it } from 'vitest';
import { subNoticeVars, isQueueId, type SubNoticeRow } from '../../../supabase/functions/_shared/sub-notice';
import { renderEmail } from '../../../supabase/functions/_shared/email-templates';

const APP = 'https://app.bandwith.fun';
const TOKEN = 'ab'.repeat(32);
const row = (over: Partial<SubNoticeRow> = {}, content: Record<string, unknown> = {}): SubNoticeRow => ({
  id: '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  kind: 'changed',
  to_email: 'Sam@Example.com',
  request_id: '11111111-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  sent_at: '2026-12-21T15:00:00Z',
  content: {
    subject: 'Rooftop Session has changed',
    kicker: 'Gig changed',
    headline: 'New time and venue',
    intro: 'Velvet Static changed the gig you were asked to play: time and venue.',
    button: 'See the gig',
    when_label: 'When', when: 'Thu, Jan 22 · 9 PM',
    where_label: 'Where', where: 'The Roof, Brooklyn',
    why: 'You get this because Velvet Static asked you to play this gig.',
    band: 'Velvet Static', token: TOKEN,
    ...content,
  },
  ...over,
});

describe('subNoticeVars', () => {
  it('a change: the address, the words and the reply link', () => {
    const r = subNoticeVars(row(), 'pending', APP);
    expect(r).toMatchObject({ to: 'sam@example.com' });
    if (!('vars' in r)) throw new Error('skipped');
    expect(r.vars.Subject).toBe('Rooftop Session has changed');
    expect(r.vars.LinkURL).toBe(`${APP}/deputy.html?t=${TOKEN}`);
    expect(r.vars.When).toBe('Thu, Jan 22 · 9 PM');
    expect(r.vars.Where).toBe('The Roof, Brooklyn');
  });

  it('the email shows the change, when and where, and the button to the reply page', () => {
    const r = subNoticeVars(row(), 'available', APP);
    if (!('vars' in r)) throw new Error('skipped');
    const { subject, html } = renderEmail('sub-notice', r.vars);
    expect(subject).toBe('Rooftop Session has changed');
    expect(html).toContain('New time and venue');
    expect(html).toContain('Thu, Jan 22 · 9 PM');
    expect(html).toContain('The Roof, Brooklyn');
    expect(html).toContain(`href="${APP}/deputy.html?t=${TOKEN}"`);
    expect(html).toContain('See the gig');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
  });

  it('a deleted gig (no token) or a cancel: no button', () => {
    for (const r of [subNoticeVars(row({}, { token: null }), 'pending', APP), subNoticeVars(row({ kind: 'cancelled' }), 'cancelled', APP)]) {
      if (!('vars' in r)) throw new Error('skipped');
      expect(r.vars.LinkURL).toBe('');
      expect(renderEmail('sub-notice', r.vars).html).not.toContain('deputy.html');
    }
  });

  it('no place: no "Where" line', () => {
    const r = subNoticeVars(row({}, { where: null }), 'pending', APP);
    if (!('vars' in r)) throw new Error('skipped');
    expect(renderEmail('sub-notice', r.vars).html).not.toContain('>Where<');
  });

  it('a change once they said no, or a reminder when not booked: nothing', () => {
    expect(subNoticeVars(row(), 'unavailable', APP)).toEqual({ skip: 'no longer asked' });
    expect(subNoticeVars(row({ kind: 'reminder' }), 'pending', APP)).toEqual({ skip: 'not playing' });
    expect('vars' in subNoticeVars(row({ kind: 'reminder' }), 'available', APP)).toBe(true);
  });

  it('a cancel goes even when the request is gone (the gig was deleted)', () => {
    expect('vars' in subNoticeVars(row({ kind: 'cancelled', request_id: null }, { token: null }), null, APP)).toBe(true);
  });

  it('not flushed yet, a bad address, an unknown kind or no text: nothing', () => {
    expect(subNoticeVars(null, 'pending', APP)).toEqual({ skip: 'no such email' });
    expect(subNoticeVars(row({ sent_at: null }), 'pending', APP)).toEqual({ skip: 'not due yet' });
    expect(subNoticeVars(row({ to_email: 'nope' }), 'pending', APP)).toEqual({ skip: 'no address' });
    expect(subNoticeVars(row({ kind: 'other' }), 'pending', APP)).toEqual({ skip: 'unknown kind' });
    expect(subNoticeVars(row({}, { subject: '' }), 'pending', APP)).toEqual({ skip: 'no text' });
  });

  it('line breaks never reach the subject; a token that is not one makes no link', () => {
    const r = subNoticeVars(row({}, { subject: 'A\r\nBcc: x@y.z', token: '../evil' }), 'pending', APP);
    if (!('vars' in r)) throw new Error('skipped');
    expect(r.vars.Subject).toBe('A Bcc: x@y.z');
    expect(r.vars.LinkURL).toBe('');
  });

  it('only a queue id is accepted', () => {
    expect(isQueueId('3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f')).toBe(true);
    expect(isQueueId("1' OR 1=1")).toBe(false);
    expect(isQueueId(undefined)).toBe(false);
  });
});
