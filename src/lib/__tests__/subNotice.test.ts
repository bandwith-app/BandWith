// Dec 20 feedback, cases 282 and 193: a sub with no BandWith account taken off
// a gig (the request withdrawn, or the sub deleted from Subs) was never told.
// Migration 292 queues an email row (server only); send-email claims it once
// (bw_sub_email_claim), renders "sub-notice" and frees the row when Resend
// refuses it, so the next try still sends.
import { describe, expect, it } from 'vitest';
import { subNoticeDate, subNoticeEmail } from '../../../supabase/functions/_shared/sub-notice';
import { EMAIL_TEMPLATES, renderEmail } from '../../../supabase/functions/_shared/email-templates';

const RAW = import.meta.glob('../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sendEmail = Object.values(RAW)[0];

const row = (over: Record<string, unknown> = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'withdrawn',
  email: ' Sam@Example.com ',
  deputy_name: 'Sam Okafor',
  band_name: 'The Hudson Line',
  event_title: 'Rooftop Session',
  event_date: '2027-01-23',
  venue: 'Westlight, Brooklyn',
  ...over,
});

describe('sub-notice email (282, 193)', () => {
  it('writes the gig for a sub with no account, in US English', () => {
    const mail = subNoticeEmail(row(), 'https://app.bandwith.fun');
    expect(mail?.to).toBe('sam@example.com');
    expect(mail?.vars).toMatchObject({ DeputyName: 'Sam Okafor', BandName: 'The Hudson Line', EventName: 'Rooftop Session', EventDate: 'Sat, Jan 23, 2027', Venue: 'Westlight, Brooklyn' });
    expect(subNoticeDate(null)).toBe('Date to be confirmed');
  });

  it('L6: one email for a sub taken off several gigs names each of them', () => {
    const mail = subNoticeEmail(
      row({
        event_title: 'Club night',
        event_date: '2027-01-15',
        venue: 'Mercury Lounge, New York',
        more_gigs: [{ title: 'Rooftop Session', date: '2027-01-23', venue: 'Westlight, Brooklyn' }],
      }),
      'https://app.bandwith.fun',
    );
    expect(mail?.vars).toMatchObject({
      EventName: 'Club night and 1 other gig',
      GigList: 'Fri, Jan 15, 2027 · Club night · Mercury Lounge, New York\nSat, Jan 23, 2027 · Rooftop Session · Westlight, Brooklyn',
    });
    const many = subNoticeEmail(
      row({ more_gigs: [1, 2, 3].map((n) => ({ title: `Gig ${n}`, date: null, venue: null })) }),
      'x',
    );
    expect(many?.vars.EventName).toBe('Rooftop Session and 3 other gigs');
    expect(many?.vars.GigList.split('\n')).toHaveLength(4);
    expect(many?.vars.GigList.split('\n')[1]).toBe('Date to be confirmed · Gig 1');
  });

  it('N1/N5: the subject is fixed text; many gigs get one row each in the body', () => {
    const one = subNoticeEmail(row({ band_name: 'FREE MONEY http://evil.example', event_title: 'Click here' }), 'x')!;
    expect(renderEmail('sub-notice', one.vars).subject).toBe('A gig you were asked for is off');
    const gigs = [1, 2, 3].map((n) => ({ title: `Gig ${n} <b>`, date: `2027-02-0${n}`, venue: `Hall ${n}` }));
    const many = subNoticeEmail(row({ more_gigs: gigs }), 'x')!;
    const mail = renderEmail('sub-notice', many.vars);
    expect(mail.subject).toBe('Gigs you were asked for are off');
    expect(mail.html).toContain('Mon, Feb 1, 2027 · Gig 1 &lt;b&gt; · Hall 1<br>');
    expect(mail.html).toContain('Rooftop Session and 3 other gigs');
    expect(mail.html).not.toMatch(/\{\{\w+\}\}/);
  });

  it('sends nothing without a valid address or for another kind', () => {
    expect(subNoticeEmail(row({ email: 'not an email' }), 'x')).toBeNull();
    expect(subNoticeEmail(row({ kind: 'other' }), 'x')).toBeNull();
    expect(subNoticeEmail(null, 'x')).toBeNull();
  });

  it('the template says they are no longer needed, escaped, with no button to an app they lack', () => {
    expect(EMAIL_TEMPLATES['sub-notice']).toBeDefined();
    const mail = subNoticeEmail(row({ band_name: 'R&B <Crew>' }), 'https://app.bandwith.fun')!;
    const { subject, html } = renderEmail('sub-notice', mail.vars);
    // Re-review N1: the subject has no free text; the band's words stay in the escaped body.
    expect(subject).toBe('A gig you were asked for is off');
    expect(subject).not.toContain('Crew');
    expect(html).toContain('R&amp;B &lt;Crew&gt;');
    expect(html).toContain('Sat, Jan 23, 2027');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
    expect(html).not.toContain('Open BandWith');
  });

  it('send-email: server only, claimed once, released when Resend refuses', () => {
    const fn = sendEmail.slice(sendEmail.indexOf('async function sendSubNotice'));
    expect(sendEmail).toMatch(/type as string\) === "sub_notice"\) \{\s*if \(!dispatchSecret\)/);
    expect(fn).toContain('rpc("bw_sub_email_claim"');
    expect(fn).toContain('rpc("bw_sub_email_release"');
    expect(fn.indexOf('bw_sub_email_claim')).toBeLessThan(fn.indexOf('resend("/emails"'));
  });
});
