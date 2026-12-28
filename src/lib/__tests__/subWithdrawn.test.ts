import { deputyWithdrawnText } from '@/lib/services/deputies';
// Dec 20 feedback, cases 282 and 193: a sub with no BandWith account taken off
// a gig (the request withdrawn, or the sub deleted from Subs) was never told.
// Migration 292 reserves a row in the sub email outbox (server only);
// send-email (type sub_withdrawn) claims it, renders "sub-withdrawn", marks it
// sent, or releases it when Resend refuses it, so the flush tries again.
import { describe, expect, it } from 'vitest';
import { subWithdrawnDate, subWithdrawnEmail } from '../../../supabase/functions/_shared/sub-withdrawn';
import { EMAIL_TEMPLATES, renderEmail } from '../../../supabase/functions/_shared/email-templates';
import { renderBandEmail } from '../../../supabase/functions/_shared/band-email-words';

const RAW = import.meta.glob('../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sendEmail = Object.values(RAW)[0];

const TOKEN = '22222222-2222-4222-8222-222222222222';
const gig = (over: Record<string, unknown> = {}): { request_id: string; title: string; date: string; venue: string; rehearsals?: boolean } => ({ request_id: 'r1', title: 'Rooftop Session', date: '2027-01-23', venue: 'Westlight, Brooklyn', ...over });
const row = (over: Record<string, unknown> = {}, gigs: ReturnType<typeof gig>[] = [gig()]) => ({
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'withdrawn',
  email: ' Sam@Example.com ',
  stop_token: TOKEN,
  payload: { deputy_name: 'Sam Okafor', band_name: 'The Hudson Line', gigs },
  ...over,
});
const APP = 'https://app.bandwith.fun';

describe('sub-withdrawn email (282, 193)', () => {
  it('writes the gig for a sub with no account, in US English, with the stop link', () => {
    const mail = subWithdrawnEmail(row(), APP);
    expect(mail?.to).toBe('sam@example.com');
    expect(mail?.vars).toMatchObject({ DeputyName: 'Sam Okafor', BandName: 'The Hudson Line', EventName: 'Rooftop Session', EventDate: 'Sat, Jan 23, 2027', Venue: 'Westlight, Brooklyn' });
    expect(mail?.vars.StopURL).toBe(`${APP}/deputy.html?stop=${TOKEN}`);
    expect(subWithdrawnDate(null)).toBe('Date to be confirmed');
  });

  it('L6: one email for a sub taken off several gigs names each of them', () => {
    const mail = subWithdrawnEmail(row({}, [gig({ title: 'Club night', date: '2027-01-15', venue: 'Mercury Lounge, New York' }), gig()]), APP);
    expect(mail?.vars).toMatchObject({
      EventName: 'Club night and 1 other gig',
      GigList: 'Fri, Jan 15, 2027 · Club night · Mercury Lounge, New York\nSat, Jan 23, 2027 · Rooftop Session · Westlight, Brooklyn',
    });
    const many = subWithdrawnEmail(row({}, [gig(), ...[1, 2, 3].map((n) => gig({ title: `Gig ${n}`, date: null, venue: null }))]), APP);
    expect(many?.vars.EventName).toBe('Rooftop Session and 3 other gigs');
    expect(many?.vars.GigList.split('\n')).toHaveLength(4);
    expect(many?.vars.GigList.split('\n')[1]).toBe('Date to be confirmed · Gig 1');
  });

  it('GATE 10: at most 5 gigs are listed, then "and N more"', () => {
    const gigs = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => gig({ title: `Night ${n}`, date: `2027-07-0${n}`, venue: null }));
    const mail = subWithdrawnEmail(row({}, gigs), APP)!;
    const lines = mail.vars.GigList.split('\n');
    expect(lines).toHaveLength(6);
    expect(lines[4]).toContain('Night 5');
    expect(lines[5]).toBe('and 3 more');
    expect(mail.vars.EventName).toBe('Night 1 and 7 other gigs');
  });

  it('N1/N5: the subject is fixed text; many gigs get one row each in the body', () => {
    const one = subWithdrawnEmail(row({}, [gig({ title: 'Click here' })]), APP)!;
    expect(renderEmail('sub-withdrawn', one.vars).subject).toBe('A gig you were asked for is off');
    const gigs = [1, 2, 3].map((n) => gig({ title: `Gig ${n} <b>`, date: `2027-02-0${n}`, venue: `Hall ${n}` }));
    const many = subWithdrawnEmail(row({}, [gig(), ...gigs]), APP)!;
    const mail = renderEmail('sub-withdrawn', many.vars);
    expect(mail.subject).toBe('Gigs you were asked for are off');
    expect(mail.html).toContain('Mon, Feb 1, 2027 · Gig 1 &lt;b&gt; · Hall 1<br>');
    expect(mail.html).toContain('Rooftop Session and 3 other gigs');
    expect(mail.html).not.toMatch(/\{\{\w+\}\}/);
  });

  it('sends nothing without a valid address, a stop token, a gig or for another kind', () => {
    for (const bad of ['not an email', 'a<b@example.com', 'a,b@example.com', 'a"b@example.com']) expect(subWithdrawnEmail(row({ email: bad }), APP)).toBeNull();
    expect(subWithdrawnEmail(row({ kind: 'changed' }), APP)).toBeNull();
    expect(subWithdrawnEmail(row({ stop_token: null }), APP)).toBeNull();
    expect(subWithdrawnEmail(row({}, []), APP)).toBeNull();
    expect(subWithdrawnEmail(null, APP)).toBeNull();
  });

  it('the template says they are no longer needed, escaped, with "Stop these emails" and no button to an app they lack', () => {
    expect(EMAIL_TEMPLATES['sub-withdrawn']).toBeDefined();
    const mail = subWithdrawnEmail(row({ payload: { deputy_name: 'Sam', band_name: 'R&B <Crew>', gigs: [gig()] } }), APP)!;
    const { subject, html } = renderEmail('sub-withdrawn', mail.vars);
    expect(subject).not.toContain('Crew');
    expect(html).toContain('R&amp;B &lt;Crew&gt;');
    expect(html).toContain('Sat, Jan 23, 2027');
    expect(html).toContain('Stop these emails');
    expect(html).toContain(`${APP}/deputy.html?stop=${TOKEN}`);
    expect(html).not.toMatch(/\{\{\w+\}\}/);
    expect(html).not.toContain('Open BandWith');
  });

  it('send-email: server only, claimed, sent or released, with the headers and one idempotency key per row', () => {
    const start = sendEmail.indexOf('async function sendSubWithdrawn');
    const fn = sendEmail.slice(start, sendEmail.indexOf('\nserve(', start));
    expect(sendEmail).toMatch(/type as string\) === "sub_withdrawn"\) \{\s*if \(!dispatchSecret\)/);
    for (const rpc of ['bw_sub_email_claim', 'bw_sub_email_sent', 'bw_sub_email_release']) expect(fn).toContain(`rpc("${rpc}"`);
    expect(fn.indexOf('bw_sub_email_claim')).toBeLessThan(fn.indexOf('resend("/emails"'));
    expect(fn).toContain('subUnsubscribeHeaders(');
    expect(fn).toContain('subEmailIdempotencyKey(id)');
  });
});

describe('the one message says the rehearsals are off too, when there were some (#743 R2-7)', () => {
  it('the email: a sentence for one gig, a note per line for several', () => {
    const one = subWithdrawnEmail(row({}, [{ ...gig(), rehearsals: true }]), APP)!;
    expect(renderEmail('sub-withdrawn', one.vars).html).toContain('there is nothing to do. Its rehearsals are off for you too.');
    expect(renderEmail('sub-withdrawn', subWithdrawnEmail(row(), APP)!.vars).html).not.toContain('rehearsals');
    const two = subWithdrawnEmail(row({}, [{ ...gig(), rehearsals: true }, gig({ title: 'Club night', date: '2027-02-01' })]), APP)!;
    expect(two.vars.GigList.split('\n').map((l) => l.endsWith('rehearsals off too'))).toEqual([true, false]);
    expect(two.vars.RehearsalsLine).toBe('');
  });

  it('the message the admin sends', () => {
    const text = (rehearsals: boolean) => deputyWithdrawnText({ deputyName: 'Sam Okafor', bandName: 'The Hudson Line', gigs: [{ title: 'Rooftop Session', dateLabel: 'Jan 23', rehearsals }] });
    expect(text(true)).toContain('Its rehearsals are off for you too.');
    expect(text(false)).not.toContain('rehearsals');
  });
});

// Walk 2-I: in the language of who asked them.
describe('a sub’s withdrawn email in the band’s language', () => {
  it.each([
    ['it', 'sab 23 gen 2027', 'Un gig per cui ti avevano chiesto è saltato'],
    ['es', 'sáb, 23 ene 2027', 'Se ha caído un concierto para el que te pidieron'],
    ['fr', 'sam. 23 janv 2027', 'Un concert pour lequel on t’a sollicité tombe à l’eau'],
    ['de', 'Sa., 23. Jan 2027', 'Ein Gig, für den du angefragt warst, fällt weg'],
    ['pt', 'sáb., 23 de jan 2027', 'Caiu um show para o qual chamaram você'],
  ])('%s', (lang, date, subject) => {
    const mail = subWithdrawnEmail(row({ payload: { deputy_name: 'Sam', band_name: 'The Hudson Line', lang, gigs: [{ ...gig(), rehearsals: true }] } }), APP)!;
    expect(mail.vars.EventDate).toBe(date);
    const out = renderBandEmail('sub-withdrawn', mail.vars, mail.lang);
    expect(out.subject).toBe(subject);
    expect(out.html).toContain(`<html lang="${lang}"`);
    expect(out.html).not.toMatch(/No longer needed|Not needed|this time\.|no longer needs|reply link|You&rsquo;re getting this|Stop these emails|your music, your schedule|>Terms<|is withdrawn/);
    expect(out.html).not.toMatch(/\{\{\w+\}\}/);
  });
});
