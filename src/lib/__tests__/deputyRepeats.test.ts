// Audit of #743: /deputy.html says a rehearsal repeats until when (H1) and
// that it is a new date for a sub who said no to the old one (M2).
import { describe, it, expect } from 'vitest';
import { DEPUTY_STRINGS, repeatsText } from '../../deputy/strings';
import page from '../../deputy.ts?raw';

const until = () => 'Mar 12';

describe("the sub's reply page: a repeating rehearsal", () => {
  it('says how often and until when', () => {
    const S = DEPUTY_STRINGS.en;
    expect(repeatsText(S, { freq: 'weekly', every: 1, until: '2027-03-12' }, until)).toBe('Every week until Mar 12');
    expect(repeatsText(S, { freq: 'weekly', every: 2, until: null }, until)).toBe('Every 2 weeks');
    expect(repeatsText(S, { freq: 'monthly', every: 1, until: '2027-03-12' }, until)).toBe('Every month until Mar 12');
    expect(repeatsText(S, { freq: 'monthly', every: 3, until: null }, until)).toBe('Every 3 months');
    for (const lang of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      for (const k of ['repeats', 'everyWeek', 'everyWeeks', 'everyMonth', 'everyMonths', 'repeatsUntil', 'rhNewDate', 'rhNewTime'] as const) {
        expect(DEPUTY_STRINGS[lang][k], `${lang} ${k}`).toBeTruthy();
        expect(DEPUTY_STRINGS[lang][k], `${lang} ${k}`).not.toBe(S[k]);
      }
    }
  });

  it('shows it with the date, says a new date, and offers no one-date Google entry for a series', () => {
    expect(page).toMatch(/rows\.push\(\[S\.repeats, repeatsText\(S, v\.repeats, longDate\), null\]\)/);
    expect(page).toMatch(/v\.new_date \? h\('p', \{\}, S\.rhNewDate\) : v\.new_time \? h\('p', \{\}, S\.rhNewTime\) : null/);
    // Walk B2: a gig's question says it as a rehearsal's does.
    expect(page.match(/askedAgain\(v\)/g)?.length).toBe(2);
    expect(page).toMatch(/v\.repeats \? null : h\('a', \{ class: 'btn light', href: googleCalendarUrl/);
  });
});
