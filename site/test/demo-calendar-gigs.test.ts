/**
 * The site's "try it" New gig is the app's (2.0: one page, no steps). Its labels are looked
 * up in CreateEventModal, so one renamed in the app turns this red until the demo follows.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { markup } from '../src/content/demos/calendar-gigs';
import { dayLabel, dayOfMonth, DEMO, monthDay } from '../src/content/demoDates';
import { esc, initCalendarGigsDemo, lineupWords } from '../src/ui/demos/calendar-gigs';
import { PAGES } from '../src/content/pages';
import { bySlug } from '../src/content/features';
import { ANSWERS } from '../src/content/answers';
import { makeTranslator, translateTree } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { lineupWords as appLineupWords } from '../../src/lib/lineupWords';

const app = readFileSync(path.resolve(__dirname, '../../src/app/components/dashboard/CreateEventModal.tsx'), 'utf8');

const demo = () => document.querySelector<HTMLElement>('[data-cg-demo]')!;
const phone = () => document.querySelector<HTMLElement>('[data-cg-phone]')!;
const text = () => phone().textContent!.replace(/\s+/g, ' ');
const click = (sel: string) => phone().querySelector<HTMLButtonElement>(sel)!.click();
const labels = () => [...phone().querySelectorAll('.cgf__l')].map((l) => l.textContent!.trim());

describe('the site’s New gig demo', () => {
  beforeEach(() => {
    document.body.innerHTML = markup();
    initCalendarGigsDemo(demo(), true);
  });

  it('is one page with the app’s rows, in the app’s order, and no steps', () => {
    expect(phone().querySelector('[data-act="next"], [data-act="back"], [data-act="seg"]')).toBeNull();
    expect(text()).not.toMatch(/Step \d/);
    const rows = labels();
    expect(rows).toEqual(['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who plays', 'Client', 'Kind of gig', 'Load-in and soundcheck', 'What this gig needs']);
    // The app's page, from its first row to its last: each label is there, one after the other.
    // The rows and, under them, the extras: phone, tablet and computer share both.
    const page = app.slice(app.indexOf('const renderRows ='), app.indexOf('const renderPhonePage ='));
    expect(app.slice(app.indexOf('const renderPhonePage ='), app.indexOf('const renderCreate ='))).toMatch(/renderRows\(\)[\s\S]*renderExtras\(\)/);
    const at = rows.map((r) => page.search(new RegExp(`(label|title)=\\{t\\('${r}'`)));
    expect(at.every((i) => i >= 0), JSON.stringify(rows.map((r, i) => [r, at[i]]))).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const label of ['Add only if you need it', 'What does this gig need?', 'Who’s playing', 'Fee to be discussed (TBD)', 'Create gig', 'Recent venues', 'No rider, no contract', 'The rider tells the venue what you need on stage. Your next gig of this kind starts the same way.']) {
      expect(app, label).toContain(`t('${label}')`.replace("t('Who’s playing')", 't("Who’s playing")'));
    }
  });

  it('a day and one tap make the gig: the rest is said, never in the way', () => {
    expect(text()).toContain('Pick the day to create the gig. The rest can wait.');
    // Without a day the button asks for it instead of sitting there dead.
    click('[data-act="create"]');
    expect(phone().querySelector('[role="alert"]')?.textContent).toBe('Pick the day to create the gig. The rest can wait.');
    expect(phone().querySelector('button.cgd')).not.toBeNull();
    click(`button.cgd[data-day="${dayOfMonth(DEMO.gig)}"]`);
    expect(text()).toContain(dayLabel(DEMO.gig));
    expect(text()).toContain('4 of 5 free');
    expect(text()).toContain('Still missing: the place. You can add it later.');
    for (const said of ['Pick the day to create the gig. The rest can wait.', 'Still missing: the place. You can add it later.', 'Still missing: who plays. You can add them later.', 'Still missing: the place and who plays. You can add them later.']) expect(app).toContain(said);
    click('[data-act="create"]');
    expect(document.querySelectorAll('.cgm.is-in')).toHaveLength(4);
    expect(document.querySelector('.cgm.is-in')!.textContent).toContain('Venue TBD');
  });

  it('who plays opens with its presets and fees, and says the lineup as the app does', () => {
    click(`button.cgd[data-day="${dayOfMonth(DEMO.on(7))}"]`);
    expect(text()).toContain(`${monthDay(DEMO.on(7))} has a gig`);
    click('[data-act="place"]');
    expect(text()).toContain('14 Orchard Rd, Rhinebeck, NY');
    expect(text()).not.toContain('Still missing');
    expect(text()).toContain('Full band · 5 musicians');
    expect(text()).toContain('$2,400');
    click('[data-act="fold"][data-f="who"]');
    click('[data-act="preset"][data-i="3"]');
    expect(text()).toContain('Trio · 3 musicians');
    expect(phone().querySelectorAll('[data-fee]')).toHaveLength(3);
    click('[data-act="tbd"]');
    expect(text()).toContain('Fee TBD');
    expect(phone().querySelectorAll('[data-fee]')).toHaveLength(0);
    click('[data-act="create"]');
    expect(document.querySelectorAll('.cgm.is-in')).toHaveLength(2);
    expect(document.querySelector('.cgm.is-in')!.textContent).toContain('to be discussed');
    const en = ((s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k]))) as never;
    for (const n of [1, 2, 3, 4, 5]) expect(lineupWords(n)).toBe(appLineupWords(en, n, 5));
  });

  // The member's phone writes "Fee · to be discussed": it stayed in English on the Italian and Spanish pages.
  it('what a musician’s phone says about a fee not agreed is translated', () => {
    for (const dict of [IT, ES]) expect((dict as Record<string, string>)['to be discussed']).toBeTruthy();
  });

  it('writes its words as text: every &, <, > and quote is escaped, not only the first', () => {
    expect(esc('Rider & stage & lights')).toBe('Rider &amp; stage &amp; lights');
    expect(esc('<b title="x">1 < 2 & 3 > 2</b>')).toBe('&lt;b title=&quot;x&quot;&gt;1 &lt; 2 &amp; 3 &gt; 2&lt;/b&gt;');
    click('[data-act="fold"][data-f="needs"]');
    const need = () => phone().querySelector<HTMLElement>('[data-act="need"][data-i="0"]')!;
    expect(need().textContent).toBe('Rider & stage');
    expect(need().innerHTML).toBe('Rider &amp; stage');
    need().click();
    expect(need().getAttribute('aria-pressed')).toBe('false');
    phone().querySelector<HTMLElement>('[data-act="need"][data-i="1"]')!.click();
    expect(text()).toContain('No rider, no contract');
  });

  it.each([['it', IT], ['es', ES]] as const)('%s: every text it writes has its translation, in every state', (lang, dict) => {
    const missed = new Set<string>();
    const check = () => {
      const copy = demo().cloneNode(true) as HTMLElement;
      // What the demo translates by itself (data-i18n-skip) is checked as its own text here.
      copy.querySelectorAll('[data-i18n-skip]').forEach((el) => { if (el.closest('.cgf__b')) { el.removeAttribute('data-i18n-skip'); const p = document.createElement('p'); p.append(...Array.from(el.childNodes)); el.replaceWith(p); } });
      const tr = makeTranslator(lang, dict, SAME);
      translateTree(copy, tr);
      tr.misses.forEach((m) => missed.add(m));
    };
    check();
    click('[data-act="create"]'); check();
    click(`button.cgd[data-day="${dayOfMonth(DEMO.on(7))}"]`); check();
    click('[data-act="fold"][data-f="who"]'); check();
    for (const n of [1, 2, 3, 5]) { click(`[data-act="preset"][data-i="${n}"]`); check(); }
    for (const m of ['lena', 'tom', 'nico', 'sara', 'leo']) { click(`[data-act="tick"][data-m="${m}"]`); check(); }
    click('[data-act="place"]'); check();
    click('[data-act="tbd"]'); check(); click('[data-act="tbd"]'); check();
    click('[data-act="fold"][data-f="needs"]'); check();
    click('[data-act="need"][data-i="0"]'); check(); click('[data-act="need"][data-i="1"]'); check();
    click('[data-act="place"]');
    click('[data-act="fold"][data-f="who"]'); click('[data-act="preset"][data-i="5"]');
    click('[data-act="create"]'); check();
    demo().querySelector<HTMLButtonElement>('[data-act="accept"]')!.click(); check();
    expect([...missed]).toEqual([]);
  });

  it('the pages speak of one page, never of steps', () => {
    const page = JSON.stringify([PAGES['calendar-gigs'], PAGES['quotes-contracts'], bySlug('calendar-gigs'), bySlug('quotes-contracts'), ANSWERS], (k, v) => (k === 'shot' ? undefined : v));
    expect(page).toContain('One page.');
    expect(page.match(/(three|four)[- ]steps?|Step \d|wizard/gi)).toBeNull();
    expect(PAGES['calendar-gigs'].flow.steps.map((s) => s.title)).toEqual(['See every date', 'Set the date and venue', 'Pick who plays', 'Create it, then run it']);
  });
});
