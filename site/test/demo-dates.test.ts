import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { slotsFor, SLOTS } from '../src/ui/demos/rehearsals-polls';
import { HERO_UI, pollHeroScreen } from '../src/content/heroUi';
import { demoScene, monthOf, pollDays, dayLabel, longDay, monthDay, nyToday } from '../src/content/demoDates';
import { calendarOf } from '../src/ui/demos/calendar-gigs';
import { eventsOf, freeWeekends } from '../src/ui/demos/devices';
import { buildSeed } from '../../src/lib/demo/seed';
import { fromTemplate, isExample } from '../src/ui/setlistMaker/model';
import { refreshPollDays } from '../src/ui/pollDays';
import { makeTranslator, translateTree } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';

/**
 * Dates on the site (11-30: the live rehearsal poll showed Tue, Nov 17 when
 * that day had passed). The rehearsal poll is an open poll, so its days are
 * relative: next week's Tuesday, Wednesday and Thursday in New York, vote by
 * the Monday before. They are worked out when the site is built (the HTML, the
 * og card) and again in the browser, so a page built weeks ago still shows
 * days to come. Italian and Spanish format them (Intl), no fixed date keys.
 * Any fixed "Tue, Nov 17" left in site/src or the dictionaries names the right weekday.
 *
 * 12-27: the feature pages' demos were all in November 2026. Their gig is now a few months after the day the site is
 * built (demoScene), every other day is counted from it, and the year is written only where a paper needs it.
 */
const SRC = path.resolve(__dirname, '../src');
const at = (iso: string) => new Date(iso);
const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

describe('the rehearsal poll’s days are next week’s, in New York', () => {
  // Every weekday, a DST change, the turn of the year, and late evening in New York (already the next day in UTC).
  const CLOCKS = [
    '2026-11-30T17:00:00Z', '2026-12-01T17:00:00Z', '2026-12-02T17:00:00Z', '2026-12-03T17:00:00Z',
    '2026-12-04T17:00:00Z', '2026-12-05T17:00:00Z', '2026-12-06T17:00:00Z', '2026-12-31T15:00:00Z',
    '2027-03-14T07:30:00Z', '2027-11-07T05:30:00Z', '2026-12-07T03:00:00Z',
  ];
  for (const c of CLOCKS) {
    it(`on ${c}: vote by next Monday, then Tuesday to Thursday, all ahead`, () => {
      const today = nyToday(at(c));
      const p = pollDays(at(c));
      expect(weekdayOf(p.voteBy)).toBe(1);
      expect(p.days.map(weekdayOf)).toEqual([2, 3, 4]);
      expect(p.days).toEqual([1, 2, 3].map((n) => plusDays(p.voteBy, n)));
      expect(p.voteBy > today, `${p.voteBy} after ${today}`).toBe(true);
      expect(p.voteBy <= plusDays(today, 7)).toBe(true);
    });
  }

  it('uses the New York date, not UTC: Sunday 10 PM in New York is still Sunday', () => {
    expect(nyToday(at('2026-12-07T03:00:00Z'))).toBe('2026-12-06');
    expect(pollDays(at('2026-12-07T03:00:00Z'))).toEqual({ voteBy: '2026-12-07', days: ['2026-12-08', '2026-12-09', '2026-12-10'] });
    expect(pollDays(at('2026-12-31T15:00:00Z'))).toEqual({ voteBy: '2027-01-04', days: ['2027-01-05', '2027-01-06', '2027-01-07'] });
  });

  it('reads the right weekday in English, Italian and Spanish', () => {
    const { voteBy, days } = pollDays(at('2026-11-30T17:00:00Z'));
    expect([voteBy, ...days].map((d) => dayLabel(d))).toEqual(['Mon, Dec 7', 'Tue, Dec 8', 'Wed, Dec 9', 'Thu, Dec 10']);
    expect([voteBy, ...days].map((d) => dayLabel(d, 'it'))).toEqual(['lun 7 dic', 'mar 8 dic', 'mer 9 dic', 'gio 10 dic']);
    expect([voteBy, ...days].map((d) => dayLabel(d, 'es'))).toEqual(['lun 7 dic', 'mar 8 dic', 'mié 9 dic', 'jue 10 dic']);
    expect(pollDays(at('2026-12-31T15:00:00Z')).days.map((d) => dayLabel(d, 'it'))).toEqual(['mar 5 gen', 'mer 6 gen', 'gio 7 gen']);
  });
});

describe('the demo, the hero and the translations use them', () => {
  const clock = at('2026-11-30T17:00:00Z');

  it('the demo’s days: weekday in the page’s language on the pads, the app’s label in the lists', () => {
    expect(slotsFor(clock, 'en').map((s) => [s.day, s.n, s.app])).toEqual([['TUE', 8, 'Tue, Dec 8'], ['WED', 9, 'Wed, Dec 9'], ['THU', 10, 'Thu, Dec 10']]);
    expect(slotsFor(clock, 'it').map((s) => s.day)).toEqual(['MAR', 'MER', 'GIO']);
    expect(SLOTS.map((s) => s.long)).toEqual(pollDays().days.map((d) => dayLabel(d)));
  });

  it('the hero draws the same days and the title fits any week', () => {
    const screen = pollHeroScreen(clock);
    expect(screen).toContain('Extra rehearsal next week');
    expect(screen).toContain('data-poll-iso="2026-12-08">Tue, Dec 8</b>');
    expect(screen).not.toMatch(/wedding/i);
    expect(HERO_UI['rehearsals-polls'].screen).toBe(pollHeroScreen());
    // The alt text names no day: it is read when the days have moved on.
    expect(HERO_UI['rehearsals-polls'].alt).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /);
  });

  it('a page built weeks ago shows days to come once it runs', () => {
    const doc = new JSDOM(`<main>${pollHeroScreen(at('2026-11-02T17:00:00Z'))}</main>`).window.document;
    expect(doc.querySelector('[data-poll-part="label"]')!.textContent).toBe('Tue, Nov 10');
    refreshPollDays(doc, clock);
    expect(doc.querySelector('[data-poll-part="label"]')!.textContent).toBe('Tue, Dec 8');
    expect([...doc.querySelectorAll('[data-poll-part="wd"]')].map((e) => e.textContent)).toEqual(['Tue', 'Wed', 'Thu']);
    expect([...doc.querySelectorAll('[data-poll-part="n"]')].map((e) => e.textContent)).toEqual(['8', '9', '10']);
  });

  it('Italian and Spanish format any day inside the poll’s sentences', () => {
    const it_ = makeTranslator('it', IT, SAME);
    const es_ = makeTranslator('es', ES, SAME);
    expect(it_.text('Wed, Dec 9')).toBe('mer 9 dic');
    expect(it_.text('Sara is done · Tue, Dec 8 and Thu, Dec 10')).toBe('Sara ha finito · mar 8 dic e gio 10 dic');
    expect(es_.text('Lock in Wed, Jan 6')).toBe('Fijar mié 6 ene');
    expect(es_.html('<em class="rtag rtag--lime">Active</em>Vote by Mon, Dec 7, 6:00 PM · 2 of 5 voted')).toBe('<em class="rtag rtag--lime">Activa</em>Vota antes del lun 7 dic, 18:00 · 2 de 5 han votado');
  });

  // CI 11-30 (#403): the build wrote "mar 8 dic" into the page and the demo writes "MIÉ" on its pads; the browser's
  // translator met them without having produced them and counted them as missing.
  it('a day already in the page’s language is not a miss', () => {
    const it_ = makeTranslator('it', IT, SAME);
    const es_ = makeTranslator('es', ES, SAME);
    for (const s of ['mar 8 dic', 'gio 10 dic', 'mer', 'MER', 'GIO']) expect(it_.skip(s), s).toBe(true);
    for (const s of ['mar 8 dic', 'mié 9 dic', 'jue 10 dic', 'MIÉ', 'JUE', 'mié']) expect(es_.skip(s), s).toBe(true);
    // Still English: translated, not skipped.
    expect(es_.skip('Tue, Dec 8')).toBe(false);
    expect(it_.skip('mar 8 diciembre')).toBe(false);
  });

  it('the dictionaries hold no fixed poll day', () => {
    const fixed = /^(Lock in|Sara (is done|can make)|Top pick so far|Now you hold Leo’s phone|Tom voted|Lena P\. voted|<em class="rtag rtag--lime">(Active|Voted)<\/em>Vote by)\b.*\b(Nov|Dec) \d|^(Tue|Wed|Thu), Nov 1[789](<em|, 7:00)|^(Mon|Tue|Wed|Thu), Nov 1[6-9]$/;
    expect(Object.keys(IT).filter((k) => fixed.test(k))).toEqual([]);
    expect(Object.keys(ES).filter((k) => fixed.test(k))).toEqual([]);
  });
});

/** Every day of two years, one of them a leap year, and the turns of the years around them. */
const BUILDS = Array.from({ length: 3 * 366 }, (_, i) => plusDays('2026-12-27', i));

/** One build for each month the gig can be in, on first, last and middle days. */
const DAYS_OF_BUILDS = ['2027-01-01', '2027-01-31', '2027-02-28', '2027-03-15', '2027-04-30', '2027-05-01', '2027-06-10', '2027-07-31', '2027-08-15', '2027-09-30', '2027-10-31', '2027-11-30', '2027-12-31'];

describe('the demo gig is a few months after the day the site is built', () => {
  const between = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;

  it('whatever the day: a Saturday, 68 to 105 days ahead, with everything around it in order', () => {
    for (const b of BUILDS) {
      const s = demoScene(b), ahead = between(b, s.gig);
      expect(ahead >= 68 && ahead <= 105, `${b}: ${s.gig}, ${ahead} days`).toBe(true);
      expect([s.quoteSent, s.roof, s.rehearsal, s.riderSent, s.teaching, s.gig, s.paidOut, s.invoiced, s.northwind].map(weekdayOf), b).toEqual([1, 0, 2, 2, 3, 6, 0, 1, 4]);
      // The quote went out after the build, runs out before the gig, and the invoice follows it.
      const order = [b, s.quoteSent, s.quoteUntil, s.roof, s.rehearsal, s.teaching, s.gig, s.paidOut, s.invoiced, s.northwind, s.invoiceDue];
      expect([...new Set(order)].sort(), b).toEqual(order);
      expect([s.quoteRef, s.invoiceNumber]).toEqual([`Q-${s.quoteSent.slice(0, 4)}-0014`, `${s.invoiced.slice(0, 4)}-001`]);
    }
  });

  it('a page nobody builds again for two months still shows a gig to come', () => {
    for (const b of BUILDS) expect(demoScene(b).gig > plusDays(b, 62), b).toBe(true);
  });

  it('the calendars draw that month: its first weekday, its length, six weeks, and nothing outside it', () => {
    const lengths = new Set<number>();
    for (const b of BUILDS.filter((x) => x.endsWith('-15'))) {
      const s = demoScene(b), m = monthOf(s.gig), cal = calendarOf(s), days = Object.keys(cal.events).concat(Object.keys(cal.busy)).map(Number);
      lengths.add(m.length);
      expect(m.day(1).slice(0, 7), b).toBe(s.gig.slice(0, 7));
      expect([m.day(1).slice(8), m.day(m.length).slice(8), m.day(m.length + 1).slice(8)], b).toEqual(['01', String(m.length), '01']);
      expect((weekdayOf(m.day(1)) + 6) % 7, b).toBe(m.before);
      expect(m.before + m.length + m.after, b).toBe(42);
      expect(plusDays(m.day(1), -1).slice(8), b).toBe(String(m.last));
      expect(days.every((d) => d >= 1 && d <= m.length), `${b}: ${days}`).toBe(true);
      expect(eventsOf(s).every((e) => m.day(e.day).slice(0, 7) === s.gig.slice(0, 7)), b).toBe(true);
      // The two calendars have the same gig, the same Rooftop session, and the wedding's day is open where it is being made.
      expect(eventsOf(s).find((e) => e.id === 'wed')!.when, b).toBe(`${dayLabel(s.gig)} · 8:30 PM`);
      expect(cal.events[eventsOf(s).find((e) => e.id === 'roof')!.day], b).toEqual(['gig', 'Rooftop Session']);
      expect(cal.events[Number(s.gig.slice(8))], b).toBeUndefined();
      expect(cal.today, b).toBe(Number(s.rehearsal.slice(8)));
      expect(freeWeekends(s), b).toBe(Array.from({ length: m.length }, (_, i) => m.day(i + 1)).filter((d) => weekdayOf(d) === 6).length - 2);
    }
    expect([...lengths].sort()).toEqual([28, 29, 30, 31]);
  });

  it('the app’s pictures taken on the day it gives show the same Saturday', () => {
    for (const b of DAYS_OF_BUILDS) {
      const s = demoScene(b);
      vi.useFakeTimers({ now: at(`${s.picturesOn}T16:00:00Z`) });
      try {
        const wedding = buildSeed().events.find((e) => e.title === 'Hudson Valley Wedding')!;
        expect(wedding.event_date, b).toBe(s.gig);
      } finally { vi.useRealTimers(); }
    }
  });

  it('a rehearsal on the month’s last day: the next free day is in the next month, with its name', () => {
    const b = BUILDS.find((x) => { const s = demoScene(x), m = monthOf(s.gig); return !!calendarOf(s).events[m.length]; })!, s = demoScene(b), m = monthOf(s.gig);
    expect(calendarOf(s).conflict(m.length)).toEqual({ text: `${monthDay(m.day(m.length))} has a rehearsal`, next: null, nextLabel: monthDay(m.day(m.length + 1)) });
    expect(monthDay(m.day(m.length + 1))).toMatch(/^[A-Z][a-z]{2} 1$/);
  });
});

describe('every demo names that gig, whenever the site is built', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); document.body.innerHTML = ''; });
  /** The site as built on a day: every module that shows a day of the demo gig, loaded again. */
  const built = async (day: string) => {
    vi.stubEnv('BW_BUILD_DAY', day);
    vi.resetModules();
    const [dates, quotes, money, devices, roles, papers, sets, plot, cal, calScript, quotesScript, moneyScript] = await Promise.all([
      import('../src/content/demoDates'), import('../src/content/demos/quotes-contracts'), import('../src/content/demos/money'), import('../src/content/demos/devices'),
      import('../src/content/roles'), import('../src/ui/paper/view'), import('../src/ui/setlistMaker/model'), import('../src/content/guides/stagePlotMaker'),
      import('../src/content/demos/calendar-gigs'), import('../src/ui/demos/calendar-gigs'), import('../src/ui/demos/quotes-contracts'), import('../src/ui/demos/money'),
    ]);
    return { dates, quotes, money, devices, roles, papers, sets, plot, cal, calScript, quotesScript, moneyScript };
  };
  const DAYS = DAYS_OF_BUILDS;
  it.each(DAYS)('built on %s', async (day) => {
    const m = await built(day), s = demoScene(day), when = dayLabel(s.gig), month = monthOf(s.gig);
    expect(m.dates.BUILD_DAY).toBe(day);
    const text = (html: string) => { const el = document.createElement('div'); el.innerHTML = html; return el.textContent!.replace(/\s+/g, ' '); };
    const q = text(m.quotes.markup()), d = text(m.devices.markup());
    expect(q).toContain(`Date${longDay(s.gig)}`);
    expect(q).toContain(`Valid until${dayLabel(s.quoteUntil)}`);
    expect(q).toContain(`Quote ${s.quoteRef}`);
    expect(m.quotesScript.initialQuote().history[0].at).toBe(`${monthDay(s.quoteSent)}, 6:32 PM`);
    expect(text(m.money.markup())).toContain(`Show over · ${when}`);
    expect(m.moneyScript.turnMeta(m.moneyScript.initialMoney())).toContain(`Hudson Valley Wedding · ${monthDay(s.gig)}`);
    expect(m.roles.GIG.when).toBe(`${when} · 8:30 PM`);
    expect(d).toContain(`${when} · 8:30 PM`);
    expect(d).toContain(month.name);
    expect(m.sets.EVENT).toBe(`${when} · Glenwood Manor`);
    const same = (x: string) => x;
    expect([m.papers.PAPERS.contract.example(same, 'en').date, m.papers.PAPERS.rider.example(same, 'en').date, m.papers.PAPERS.invoice.example(same, 'en').gigDate]).toEqual([s.gig, s.gig, s.gig]);
    // No year on a demo, but in the quote's number.
    for (const x of [q, d, text(m.money.markup())]) expect(x.replace(/Q-\d{4}-0014/g, '')).not.toMatch(/\b20\d\d\b/);

    // The New gig demo: every day of the month, as a visitor taps through it, in the three languages.
    document.body.innerHTML = `<main>${m.cal.markup()}${m.devices.markup()}${m.quotes.markup()}${m.money.markup()}</main>`;
    m.calScript.initCalendarGigsDemo(document.querySelector('[data-cg-demo]'), true);
    const click = (sel: string) => document.querySelector<HTMLButtonElement>(sel)!.click();
    const trs = ([['it', IT], ['es', ES]] as const).map(([lang, dict]) => makeTranslator(lang, dict, SAME));
    const check = () => trs.forEach((tr) => {
      const copy = document.querySelector('main')!.cloneNode(true) as HTMLElement;
      translateTree(copy, tr);
      expect([...tr.misses], tr.lang).toEqual([]);
      const said = copy.outerHTML;
      // Its day and its month in the page's language, and none of them left in English.
      expect(said).toContain(dayLabel(s.gig, tr.lang));
      expect(said).not.toMatch(/\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|January|February|March|April|June|July|August|September|October|November|December)\b|\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat), [A-Z]/);
    });
    expect(document.querySelectorAll('button.cgd')).toHaveLength(month.length);
    check();
    for (let n = 1; n <= month.length; n += 1) {
      click(`button.cgd[data-day="${n}"]`);
      expect(document.querySelector('[data-k="date"]')!.textContent).toBe(dayLabel(month.day(n)));
      if (n % 5 === 0 || n === month.length) check();
      click('[data-act="date"]');
    }
    click(`button.cgd[data-day="${Number(s.gig.slice(8))}"]`);
    click('[data-act="create"]');
    expect(text(document.querySelector('[data-cg-phone]')!.innerHTML)).toContain(`${when} · 8:30 PM · Venue TBD`);
    check();
  }, 30000);

  it('a day that isn’t one stops the build', async () => {
    await expect(built('2027-02-30')).rejects.toThrow('BW_BUILD_DAY is not a day');
  });

  it('a month as a heading is whole, even May, which a date tile writes short', () => {
    for (const [lang, dict, may, sept] of [['it', IT, 'Maggio', 'Settembre'], ['es', ES, 'Mayo', 'Septiembre']] as const) {
      const el = document.createElement('div');
      el.innerHTML = '<p data-month>May</p><p data-month>September</p><p>May</p>';
      const tr = makeTranslator(lang, dict, SAME);
      translateTree(el, tr); translateTree(el, tr);
      expect([...el.children].map((x) => x.textContent)).toEqual([may, sept, dict.May]);
    }
  });

  it('a setlist kept here since an older build: its example event is still the example’s, in any language', () => {
    const same = (x: string) => x, now = fromTemplate('original', same);
    for (const event of ['Sat, Jan 16 · Glenwood Manor', 'Sab 16 gen · Glenwood Manor', 'Sáb 16 ene · Glenwood Manor']) {
      const old = { ...now, event };
      expect(isExample({ ...now, event: now.event }, same)).toBe(true);
      expect([fromTemplate('bar', same, old).event, fromTemplate('blank', same, old).event]).toEqual([now.event, '']);
    }
    const mine = { ...now, event: 'Sat, Jan 16 · The Paper Kings’ night' };
    expect(fromTemplate('bar', same, mine).event).toBe(mine.event);
  });
});

describe('fixed dates left on the site', () => {
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const EN_WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const LOCAL = {
    it: { wd: ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'], mo: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'] },
    es: { wd: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], mo: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'] },
  };
  const wd = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).getUTCDay();
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f);
      return statSync(p).isDirectory() ? sources(p) : /\.ts$/.test(f) ? [p] : [];
    });

  // A file whose story is set in another year says so once: "// Demo year: 2027" (the home's spring wedding).
  it('every "Tue, Nov 17" in the English copy is that weekday (2026 unless a year is written)', () => {
    const re = /\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*, (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})\b(?:, (\d{4}))?/g;
    const wrong: string[] = [];
    for (const file of sources(SRC)) {
      const src = readFileSync(file, 'utf8');
      const year = Number(/\/\/ Demo year: (\d{4})/.exec(src)?.[1] ?? 2026);
      for (const m of src.matchAll(re)) {
        const is = wd(Number(m[4] ?? year), MONTHS.indexOf(m[2].toLowerCase()), Number(m[3]));
        if (EN_WD.indexOf(m[1].toLowerCase()) !== is) wrong.push(`${path.relative(SRC, file)}: ${m[0]} is a ${EN_WD[is]}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('every "mar 17 nov" in the Italian and Spanish dictionaries is that weekday', () => {
    const wrong: string[] = [];
    for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
      const L = LOCAL[lang];
      const re = new RegExp(`(?<!\\p{L})(${L.wd.join('|')}),? (\\d{1,2}) (${L.mo.join('|')})\\p{L}*(?: (\\d{4}))?`, 'gu');
      for (const v of Object.values(dict)) {
        for (const m of v.matchAll(re)) {
          const is = wd(Number(m[4] ?? 2026), L.mo.indexOf(m[3]), Number(m[2]));
          if (L.wd.indexOf(m[1]) !== is) wrong.push(`${lang}: ${m[0]} is a ${L.wd[is]}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  // What is played on the site: every day comes from demoDates.ts. The home's wedding, the previews and the days prices were read stay as written.
  it('the demos, the makers, the templates and their dictionary entries write no day of their own', () => {
    const DAY = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December) (?:\d{1,2}\b|20\d\d)|\b20\d\d-\d\d-\d\d\b/;
    const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const files = [...sources(path.join(SRC, 'ui')), ...sources(path.join(SRC, 'content/demos')), ...sources(path.join(SRC, 'content/pages')), path.join(SRC, 'content/heroUi.ts'), path.join(SRC, 'content/roles.ts')];
    expect(files.length).toBeGreaterThan(40);
    expect(files.map((f) => [path.relative(SRC, f), DAY.exec(code(f))?.[0]]).filter(([, hit]) => hit)).toEqual([]);
    for (const lang of ['it', 'es']) {
      const keys = Object.keys(JSON.parse(readFileSync(path.join(SRC, `i18n/dict/${lang}.json`), 'utf8')) as Record<string, string>);
      expect(keys.filter((k) => DAY.test(k) && !/(January 1|March 31), 2027|May 15|May 2027/.test(k))).toEqual([]);
    }
  });
});
