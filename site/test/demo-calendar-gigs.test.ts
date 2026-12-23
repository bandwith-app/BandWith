/**
 * The site's "try it" gig wizard has the app's steps, in the app's order (1.0.37:
 * four of them, #760). The names are read from CreateEventModal, so a step
 * renamed or moved in the app turns this red until the demo follows.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { markup } from '../src/content/demos/calendar-gigs';
import { esc, initCalendarGigsDemo } from '../src/ui/demos/calendar-gigs';
import { PAGES } from '../src/content/pages';
import { bySlug } from '../src/content/features';

const app = readFileSync(path.resolve(__dirname, '../../src/app/components/dashboard/CreateEventModal.tsx'), 'utf8');
const APP_STEPS = [...app.match(/title: \[(t\('[^']+'\)(?:, )?)+\]\[i\]/)![0].matchAll(/t\('([^']+)'\)/g)].map((m) => m[1]);

const phone = () => document.querySelector<HTMLElement>('[data-cg-phone]')!;
const text = () => phone().textContent!.replace(/\s+/g, ' ');
const click = (sel: string) => phone().querySelector<HTMLButtonElement>(sel)!.click();
const next = () => phone().querySelector<HTMLButtonElement>('[data-act="next"]')!;

describe('the site’s gig wizard demo', () => {
  beforeEach(() => {
    document.body.innerHTML = markup();
    initCalendarGigsDemo(document.querySelector('[data-cg-demo]'), true);
  });

  it('names the app’s steps, in the app’s order', () => {
    expect(APP_STEPS).toHaveLength(4);
    const names = [...phone().querySelectorAll('[data-act="seg"][aria-label]')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(APP_STEPS.map((s, i) => `Step ${i + 1}: ${s}`));
    expect(text()).toContain(`Step 1 of ${APP_STEPS.length}`);
  });

  it('walks what, when and where, who and fees, then creates the gig', () => {
    expect(text()).toContain('What does this gig need?');
    click('[data-act="need"][data-i="1"]');
    expect([...phone().querySelectorAll('[data-act="need"]')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    next().click();
    expect(text()).toContain('Venue / location');
    expect(next().disabled).toBe(true);
    click('button.cgd[data-day="28"]');
    expect(next().disabled).toBe(false);
    next().click();
    // The lineup's own words, as the app's step 3 has them.
    for (const label of ['Who’s playing', 'Musicians · {count} of {total}', 'Not needed: {items}']) expect(app).toContain(label);
    expect(text()).toContain('Who’s playing');
    expect(text()).toContain('Musicians · 5 of 5');
    click('[data-act="preset"][data-i="3"]');
    expect(text()).toContain('Musicians · 3 of 5');
    next().click();
    expect(text()).toContain('Step 4 of 4');
    expect(text()).toContain('Not needed: Contract');
    click('[data-act="create"]');
    expect(document.querySelectorAll('.cgm.is-in')).toHaveLength(2);
  });

  it('writes its words as text: every &, <, > and quote is escaped, not only the first', () => {
    expect(esc('Rider & stage & lights')).toBe('Rider &amp; stage &amp; lights');
    expect(esc('<b title="x">1 < 2 & 3 > 2</b>')).toBe('&lt;b title=&quot;x&quot;&gt;1 &lt; 2 &amp; 3 &gt; 2&lt;/b&gt;');
    const need = () => phone().querySelector<HTMLElement>('[data-act="need"][data-i="0"]')!;
    expect(need().textContent).toBe('Rider & stage');
    expect(need().innerHTML).toBe('Rider &amp; stage');
    need().click();
    next().click();
    click('button.cgd[data-day="28"]');
    next().click();
    next().click();
    expect(text()).toContain('Not needed: Rider & stage');
  });

  it('the page says as many steps as there are', () => {
    const page = JSON.stringify([PAGES['calendar-gigs'], bySlug('calendar-gigs')]);
    expect(page).toContain('Four steps.');
    expect(page.match(/three[- ]steps?/gi)).toBeNull();
    expect(PAGES['calendar-gigs'].flow.steps.map((s) => s.title)).toEqual(['See the month', 'Set the date and venue', 'Pick who plays', 'Create it, then run it']);
  });
});
