import { describe, it, expect } from 'vitest';
import { subRehearsalVars, shortDay, clock, type SubRehearsalFacts } from '../../../supabase/functions/_shared/sub-rehearsal';
import { renderEmail } from '../../../supabase/functions/_shared/email-templates';

/** 191 / 284 / 285: the email a sub with no account gets about a rehearsal (migration 291). */
const base: SubRehearsalFacts = {
  kind: 'rehearsal', name: 'Sam Okafor', band: 'The Hudson Line', title: 'Rehearsal', forGig: 'Rooftop Session',
  date: '2027-01-12', start: '19:00:00', end: '21:00', venue: 'Blackbox Studios', city: 'Queens', changes: [], skippedDate: '',
  replyUrl: 'https://app.bandwith.fun/deputy.html?t=abc', appUrl: 'https://app.bandwith.fun',
};

describe('sub rehearsal email', () => {
  it('reads the day and time the US way', () => {
    expect(shortDay('2027-01-12')).toBe('Tue, Jan 12');
    expect(clock('19:00:00')).toBe('7:00 PM');
    expect(clock('00:30')).toBe('12:30 AM');
  });

  it('asks to the rehearsal for the gig, with the reply link', () => {
    const v = subRehearsalVars(base);
    expect(v.Subject).toBe('The Hudson Line: rehearsal for Rooftop Session');
    expect(v.Intro).toMatch(/^Hi Sam, The Hudson Line asked you to rehearse for Rooftop Session/);
    expect(v.When).toBe('Tue, Jan 12 · 7:00 PM–9:00 PM');
    expect(v.Where).toBe('Blackbox Studios, Queens');
    const { subject, html } = renderEmail('sub-rehearsal', v);
    expect(subject).toBe(v.Subject);
    expect(html).toContain('https://app.bandwith.fun/deputy.html?t=abc');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
  });

  it('says what changed: moved, place, a date skipped, songs, cancelled, the poll', () => {
    expect(subRehearsalVars({ ...base, kind: 'changed', changes: ['time'] }).Subject).toBe('The Hudson Line: rehearsal moved');
    expect(subRehearsalVars({ ...base, kind: 'changed', changes: ['venue'] }).Headline).toBe('Now at Blackbox Studios, Queens');
    expect(subRehearsalVars({ ...base, kind: 'skipped', skippedDate: '2027-01-19' }).Subject).toBe('The Hudson Line: no rehearsal on Tue, Jan 19');
    expect(subRehearsalVars({ ...base, kind: 'setlist' }).Kicker).toBe('New songs');
    expect(subRehearsalVars({ ...base, kind: 'cancelled' }).Note).toBe('You still cover Rooftop Session: that doesn’t change.');
    expect(subRehearsalVars({ ...base, kind: 'poll', date: '', start: '', end: '' }).CtaLabel).toBe('Pick the dates');
  });

  it('never mentions beta, waitlist or a device brand', () => {
    for (const kind of ['rehearsal', 'changed', 'cancelled', 'skipped', 'setlist', 'poll'] as const) {
      const text = Object.values(subRehearsalVars({ ...base, kind })).join(' ');
      expect(text).not.toMatch(/beta|waitlist|iphone|android/i);
    }
  });
});
