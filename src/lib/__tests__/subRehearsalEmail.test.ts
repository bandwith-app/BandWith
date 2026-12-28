import { describe, it, expect } from 'vitest';
import { rehearsalOff, subRehearsalEmail, shortDay, clock, type RehearsalEmailRow } from '../../../supabase/functions/_shared/sub-rehearsal';
import { renderEmail } from '../../../supabase/functions/_shared/email-templates';
import { renderBandEmail } from '../../../supabase/functions/_shared/band-email-words';

/** 191: the one email 291 sends a sub with no account: asked to a rehearsal (292's outbox, kind 'rehearsal'). */
const row: RehearsalEmailRow = {
  id: 'o1', kind: 'rehearsal', email: 'Sam@Example.com ', stop_token: 'st-1',
  payload: {
    name: 'Sam Okafor', band: 'The Hudson Line', for_title: 'Rooftop Session', venue: 'Blackbox Studios', city: 'Queens',
    day: '2027-01-12', start: '19:00', end: '21:00', rehearsal_request_id: 'r1',
  },
};
const APP = 'https://app.bandwith.fun';

describe('sub rehearsal email', () => {
  it('reads the day and time the US way', () => {
    expect(shortDay('2027-01-12')).toBe('Tue, Jan 12');
    expect(clock('19:00:00')).toBe('7 PM');
    expect(clock('00:30')).toBe('12:30 AM');
  });

  it('asks to the rehearsal for the gig, with the reply link', () => {
    const e = subRehearsalEmail(row, APP, 'abc')!;
    expect(e.to).toBe('sam@example.com');
    expect(e.vars.Intro).toMatch(/^Hi Sam, The Hudson Line asked you to rehearse for Rooftop Session/);
    expect(e.vars.When).toBe('Tue, Jan 12 · 7 PM–9 PM');
    expect(e.vars.Where).toBe('Blackbox Studios, Queens');
    const { html } = renderEmail('sub-rehearsal', e.vars);
    expect(html).toContain('https://app.bandwith.fun/deputy.html?t=abc');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
    // GATE: every sub email has the "Stop these emails" page.
    expect(html).toContain('https://app.bandwith.fun/deputy.html?stop=st-1');
    expect(html).toContain('Stop these emails');
  });

  it('has one fixed subject: no band, gig or other typed text in it', () => {
    const odd = { ...row, payload: { ...row.payload, band: 'WIN A PRIZE', for_title: 'Click here' } };
    for (const r of [row, odd]) {
      const e = subRehearsalEmail(r, APP, 'abc')!;
      expect(renderEmail('sub-rehearsal', e.vars).subject).toBe('A rehearsal for a gig you cover');
    }
  });

  it('285: a poll asks which dates they can make', () => {
    const poll = { ...row, payload: { name: 'Sam Okafor', band: 'The Hudson Line', for_title: 'Rooftop Session', what: 'poll', poll_id: 'p1' } };
    const e = subRehearsalEmail(poll, APP, 'abc', ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-20'])!;
    expect(e.vars.Intro).toBe('Hi Sam, The Hudson Line is picking a rehearsal date for Rooftop Session. Tap every date you can make.');
    expect(e.vars.When).toBe('Tue, Jan 12 · Wed, Jan 13 · Thu, Jan 14 and 1 more');
    const { subject, html } = renderEmail('sub-rehearsal', e.vars);
    expect(subject).toBe('When can you rehearse?');
    expect(html).toContain('https://app.bandwith.fun/deputy.html?t=abc');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
    // No dates in it (all taken out meanwhile): nothing to ask.
    expect(subRehearsalEmail(poll, APP, 'abc', [])).toBeNull();
  });

  it('is nothing for another kind, a bad address or a row with no link', () => {
    expect(subRehearsalEmail({ ...row, kind: 'withdrawn' }, APP, 'abc')).toBeNull();
    expect(subRehearsalEmail({ ...row, email: 'nope' }, APP, 'abc')).toBeNull();
    expect(subRehearsalEmail(row, APP, '')).toBeNull();
  });

  it('never mentions beta, waitlist or a device brand', () => {
    const e = subRehearsalEmail(row, APP, 'abc')!;
    expect(Object.values(e.vars).join(' ')).not.toMatch(/beta|waitlist|iphone|android/i);
  });
});

describe('a rehearsal email that waited (#743, low 10)', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  it('is not sent once the rehearsal is cancelled, over or gone', () => {
    expect(rehearsalOff(null, now)).toBe(true);
    expect(rehearsalOff({ status: 'cancelled', event_date: '2027-02-01' }, now)).toBe(true);
    expect(rehearsalOff({ event_date: '2027-01-08' }, now)).toBe(true);
    expect(rehearsalOff({ event_date: '2026-10-01', is_recurring: true, recurrence_rule: { until: '2027-01-01' } }, now)).toBe(true);
  });
  it('is sent for a date still to come, today, or a series going on', () => {
    expect(rehearsalOff({ status: 'rehearsal', event_date: '2027-01-12' }, now)).toBe(false);
    expect(rehearsalOff({ event_date: '2027-01-10' }, now)).toBe(false);
    expect(rehearsalOff({ event_date: '2026-10-01', is_recurring: true, recurrence_rule: {} }, now)).toBe(false);
  });
});

describe('audit of #743: a repeating rehearsal, and a new date', () => {
  it('says it repeats until when', () => {
    const e = subRehearsalEmail({ ...row, payload: { ...row.payload, repeats: { freq: 'weekly', every: 1, until: '2027-03-12' } } }, APP, 'abc')!;
    expect(e.vars.When).toBe('Tue, Jan 12 · 7 PM–9 PM · every week until Mar 12');
  });

  it('every two weeks, every month, and no end', () => {
    const when = (repeats: unknown) => subRehearsalEmail({ ...row, payload: { ...row.payload, repeats } }, APP, 'abc')!.vars.When;
    expect(when({ freq: 'weekly', every: 2, until: '2027-03-09' })).toMatch(/every 2 weeks until Mar 9$/);
    expect(when({ freq: 'monthly', every: 1, until: null })).toMatch(/9 PM · every month$/);
  });

  it('says it is a new date to a sub who said no to the old one', () => {
    const e = subRehearsalEmail({ ...row, payload: { ...row.payload, new_date: true } }, APP, 'abc')!;
    expect(e.vars.Subject).toBe('A new date for a rehearsal');
    expect(e.vars.Kicker).toBe('New date');
    expect(e.vars.Intro).toMatch(/^Hi Sam, The Hudson Line has a new date for the rehearsal for Rooftop Session/);
  });
});

describe('review of the #743 fixes: the gig is back on', () => {
  it('says the rehearsal is back on, not that it is new', () => {
    const e = subRehearsalEmail({ ...row, payload: { ...row.payload, back: true } }, APP, 'abc')!;
    expect(e.vars.Subject).toBe('Rehearsal back on');
    expect(e.vars.Kicker).toBe('Back on');
    expect(e.vars.Intro).toMatch(/^Hi Sam, The Hudson Line’s rehearsal for Rooftop Session is on again\. Say if you can make it/);
  });
});

// Walk 2-I: in the language of who asked them, the hour as the gig emails write it.
describe('a sub’s rehearsal email in the band’s language', () => {
  const ask = (lang: string, more: Record<string, unknown> = {}, dates: string[] = []) =>
    subRehearsalEmail({ ...row, payload: { ...row.payload, lang, ...more } }, APP, 'abc', dates)!;

  it.each([
    ['it', 'mar 12 gen · 19:00–21:00', 'Una prova per un gig in cui fai il sostituto', 'Ciao Sam, The Hudson Line ti chiede di provare per Rooftop Session.', ''],
    ['es', 'mar, 12 ene · 19:00–21:00', 'Un ensayo para un concierto que cubres', 'Hola Sam: The Hudson Line te pide que ensayes', ''],
    ['fr', 'mar. 12 janv · 19:00–21:00', 'Une répétition pour un concert où tu remplaces', 'Salut Sam, The Hudson Line te demande de répéter', ''],
    ['de', 'Di., 12. Jan · 19:00–21:00', 'Eine Probe für einen Gig, bei dem du vertrittst', 'Hallo Sam, The Hudson Line bittet dich zur Probe', ''],
    ['pt', 'ter., 12 de jan · 19:00–21:00', 'Um ensaio para um show em que você substitui', 'Oi Sam, The Hudson Line chamou você para ensaiar', ''],
  ])('%s', (lang, when, subject, intro) => {
    const e = ask(lang);
    expect(e.vars.When).toBe(when);
    const mail = renderBandEmail('sub-rehearsal', e.vars, e.lang);
    expect(mail.subject).toBe(subject);
    expect(mail.html).toContain(intro);
    expect(mail.html).toContain(`<html lang="${lang}"`);
    // None of the template's own English is left.
    expect(mail.html).not.toMatch(/Button not working|Paste this link|Stop these emails|your music, your schedule|>Terms</);
  });

  it('a poll and a repeating rehearsal too', () => {
    const poll = ask('de', { what: 'poll', poll_id: 'p1', day: undefined }, ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-20']);
    expect(poll.vars.When).toBe('Di., 12. Jan · Mi., 13. Jan · Do., 14. Jan und 1 weitere');
    expect(poll.vars.Subject).toBe('Wann kannst du proben?');
    expect(ask('it', { repeats: { freq: 'weekly', every: 2, until: '2027-03-12' } }).vars.When).toBe('mar 12 gen · 19:00–21:00 · ogni 2 settimane fino a 12 mar');
  });
});
