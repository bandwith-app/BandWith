import { describe, it, expect } from 'vitest';
import { subRehearsalEmail, shortDay, clock, type RehearsalEmailRow } from '../../../supabase/functions/_shared/sub-rehearsal';
import { renderEmail } from '../../../supabase/functions/_shared/email-templates';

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
    expect(clock('19:00:00')).toBe('7:00 PM');
    expect(clock('00:30')).toBe('12:30 AM');
  });

  it('asks to the rehearsal for the gig, with the reply link', () => {
    const e = subRehearsalEmail(row, APP, 'abc')!;
    expect(e.to).toBe('sam@example.com');
    expect(e.vars.Intro).toMatch(/^Hi Sam, The Hudson Line asked you to rehearse for Rooftop Session/);
    expect(e.vars.When).toBe('Tue, Jan 12 · 7:00 PM–9:00 PM');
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
