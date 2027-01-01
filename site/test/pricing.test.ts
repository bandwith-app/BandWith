/**
 * /pricing/ (content/pricing.ts): the owner's plans of 2026-12-05 as the site
 * shows them. Every amount comes from FIGURES only; the answers carry no price;
 * Bandleader is for people who run two or more bands; members never pay.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { FIGURES, PLANS, PLAN_ANSWERS, COMPARE, NEVER_PAID, perMonth, yearlySaving } from '../src/content/pricing';
import { pricingPage } from '../src/content/pricingRender';
import { PLANS_HOME } from '../src/content/homeData';
import { faqPage } from '../src/content/answersRender';
import { PAGES, englishPage } from '../tools/pages';
import { oldCss } from '../tools/oldCss';

const SRC = readFileSync(path.resolve(__dirname, '../src/content/pricing.ts'), 'utf8');
const doc = new JSDOM(`<main>${pricingPage()}</main>`).window.document;

describe('pricing page', () => {
  it('shows Free, Pro and Bandleader in that order, each with its card', () => {
    expect(PLANS.map((p) => p.id)).toEqual(['free', 'pro', 'bandleader']);
    expect([...doc.querySelectorAll('.plan')].map((e) => e.id)).toEqual(['free', 'pro', 'bandleader']);
  });

  it('every amount on the page comes from FIGURES (one place to change them)', () => {
    const body = SRC.slice(SRC.indexOf('export type Plan'));
    expect(body.match(/\$\d/g), 'a dollar amount outside FIGURES').toBeNull();
    const amounts = new Set([...doc.querySelectorAll('.plan__amt')].map((e) => e.textContent));
    for (const a of [FIGURES.pro.month, FIGURES.pro.year, FIGURES.bandleader.month, FIGURES.bandleader.year, FIGURES.founding.pro.month, FIGURES.founding.pro.year]) expect(amounts).toContain(a);
  });

  it('Bandleader is for people who run two or more bands', () => {
    const b = PLANS.find((p) => p.id === 'bandleader')!;
    expect(b.who).toMatch(/two or more bands/);
    expect(b.note).toMatch(/at least two bands/);
  });

  it('the principle and the members: free music, stage, people and money; members never pay', () => {
    expect(doc.querySelector('.prhead__title')?.textContent).toBe('Free to play. Pay when you work with clients.');
    expect(doc.querySelector('.prhead__lead')?.textContent).toMatch(/or want the click apart from the backing track\.$/);
    const names = [...doc.querySelectorAll('.prnever__list b')].map((e) => e.textContent);
    expect(names).toEqual(expect.arrayContaining(['Music', 'The stage', 'People', 'Money']));
    expect(PLAN_ANSWERS.find((q) => /Who pays/.test(q.q))?.a).toMatch(/Members and subs never pay/);
  });

  it('the answers carry no price, and /faq/ has them under Plans', () => {
    for (const { a } of PLAN_ANSWERS) expect(a).not.toMatch(/\$\s?\d/);
    const faq = new JSDOM(faqPage()).window.document;
    const plans = faq.querySelector('#plans');
    expect(plans).not.toBeNull();
    expect([...plans!.querySelectorAll('summary')].map((s) => s.textContent)).toEqual(PLAN_ANSWERS.map((x) => x.q));
  });

  it('the table has a row per line and four columns', () => {
    const rows = [...doc.querySelectorAll('.prcompare__t tbody tr')];
    expect(rows).toHaveLength(COMPARE.length);
    for (const r of rows) expect(r.children).toHaveLength(4);
  });

  it('every card has its button, and each one works: into the app, where the plan is chosen', () => {
    expect(doc.querySelector('#free .plan__act a')?.getAttribute('href')).toContain('src=site-pricing');
    for (const id of ['pro', 'bandleader']) {
      const btn = doc.querySelector(`#${id} .plan__act a.plan__btn`);
      expect(btn?.getAttribute('href')).toContain('src=site-pricing');
      const help = doc.querySelector(`#${id} .plan__how`);
      expect(help?.id && btn?.getAttribute('aria-describedby')).toBe(help?.id);
      expect(help?.textContent).toMatch(/in the app/);
    }
    expect(doc.querySelector('#pro .plan__btn')?.textContent?.trim()).toBe(`Try Pro free for ${FIGURES.trialDays} days`);
    expect(doc.querySelector('#pro .plan__how')?.textContent).toMatch(/No card for the trial/);
    expect(doc.querySelector('#bandleader .plan__how')?.textContent).toMatch(/admin of two bands/);
    expect(doc.querySelectorAll('.plan__act [aria-disabled], .plan__act button')).toHaveLength(0);
    expect(doc.body.textContent).not.toMatch(/Chosen in the app/);
  });

  it('is in the header (the same list is the menu on phones) and the footer of every page', () => {
    for (const rel of Object.values(PAGES)) {
      const page = new JSDOM(englishPage(rel)).window.document;
      expect(page.querySelector('.nav #menu a[href="/pricing/"]'), rel).not.toBeNull();
      expect(page.querySelector('footer.ft a[href="/pricing/"]'), rel).not.toBeNull();
    }
  });

  it('says how paying works and links the refund policy', () => {
    expect(doc.querySelector('.prbill__more a[href$="terms.html#refunds"]')).not.toBeNull();
    expect(doc.querySelector('.prbill__list')?.textContent).toMatch(/Paddle/);
  });
});

const PAGE_CSS = readFileSync(path.resolve(__dirname, '../src/styles/pricing.css'), 'utf8');
const usd = (s: string) => Number(s.replace(/[$,]/g, ''));

describe('pricing page: monthly or yearly', () => {
  it('a Monthly / Yearly switch above the cards: native radios, Yearly chosen without any script', () => {
    const sw = doc.querySelector('.prswitch');
    expect(sw?.tagName).toBe('FIELDSET');
    expect(sw?.querySelector('legend')?.textContent).toBe('Billing period');
    const radios = [...sw!.querySelectorAll('input[type="radio"][name="period"]')] as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual(['month', 'year']);
    expect(radios.find((r) => r.value === 'year')?.hasAttribute('checked')).toBe(true);
    expect(radios.find((r) => r.value === 'month')?.hasAttribute('checked')).toBe(false);
    for (const r of radios) expect(sw!.querySelector(`label[for="${r.id}"]`)).not.toBeNull();
    const all = [...doc.querySelectorAll('main > section')];
    expect(all.indexOf(sw!.closest('section')!)).toBeLessThan(all.indexOf(doc.querySelector('.prplans')!) + 1);
  });

  it('the yearly saving is worked out from the prices, never typed', () => {
    const saving = Math.min(
      ...[FIGURES.pro, FIGURES.bandleader].map((p) => Math.round((1 - usd(p.year) / (usd(p.month) * 12)) * 100)),
    );
    expect(yearlySaving()).toBe(saving);
    expect(doc.querySelector('.prswitch__save')?.textContent).toBe(`Save ${saving}%`);
    expect(SRC).not.toMatch(/Save \d+%/);
  });

  it('each paid card shows one price per period; yearly also says what it is a month', () => {
    for (const id of ['pro', 'bandleader'] as const) {
      const f = FIGURES[id];
      const year = doc.querySelector(`#${id} .plan__price--year`);
      const month = doc.querySelector(`#${id} .plan__price--month`);
      expect(year?.querySelector('.plan__amt')?.textContent).toBe(f.year);
      expect(year?.querySelector('.plan__per')?.textContent).toBe('a year');
      expect(month?.querySelector('.plan__amt')?.textContent).toBe(f.month);
      expect(month?.querySelector('.plan__per')?.textContent).toBe('a month');
      expect(year?.querySelector('.plan__permo')?.textContent).toBe(`${perMonth(f.year)} a month, billed yearly`);
      expect(doc.querySelectorAll(`#${id} .plan__or`)).toHaveLength(0);
    }
    expect(perMonth('$149')).toBe('$12.42');
    expect(perMonth('$249')).toBe('$20.75');
  });

  // 12-11: the old styles are nested whole inside `.old{…}`, and the page's <main> IS that element: as written,
  // `.old main:has(#period-month:checked) .p-year` matched nothing and the switch changed no price on the live page.
  it('in the built stylesheet the switch rules hang on the nest itself, not on a <main> inside it', () => {
    const css = oldCss();
    expect(css).toMatch(/&:has\(#period-month:checked\)[^{]*\.p-year\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/&:has\(#period-month:checked\)[^{]*\.p-month\s*\{[^}]*display:/);
    expect(css).not.toMatch(/(^|[\s,{}])main(?![\w-])[^{}]*\{/);
  });

  it('the switch shows one period at a time with CSS alone, and moves nothing for reduced motion', () => {
    expect(PAGE_CSS).toMatch(/:has\(#period-month:checked\)[^{]*\.p-year\s*\{[^}]*display:\s*none/);
    expect(PAGE_CSS).toMatch(/\.p-month\s*\{[^}]*display:\s*none/);
    expect(PAGE_CSS).toMatch(/:has\(#period-month:checked\)[^{]*\.p-month\s*\{[^}]*display:/);
    expect(PAGE_CSS).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*animation:\s*none/);
    expect(PAGE_CSS).toMatch(/\.prswitch input:focus-visible/);
  });
});

describe('pricing page: founding bands', () => {
  const found = doc.querySelector('#founding');

  it('comes right after the plan cards', () => {
    expect(doc.querySelector('.prplans')?.nextElementSibling).toBe(found);
  });

  it('shows the regular price struck through beside the founding price, for each plan and period', () => {
    for (const id of ['pro', 'bandleader'] as const) {
      for (const per of ['month', 'year'] as const) {
        const row = found?.querySelector(`[data-plan="${id}"] .p-${per}`);
        expect(row?.querySelector('s')?.textContent, `${id} ${per} regular`).toBe(FIGURES[id][per]);
        expect(row?.querySelector('.plan__amt')?.textContent, `${id} ${per} founding`).toBe(FIGURES.founding[id][per]);
      }
    }
  });

  it('switches with the same radios, from inside the panel', () => {
    const labels = [...(found?.querySelectorAll('.prfound__seg label') ?? [])].map((l) => l.getAttribute('for'));
    expect(labels).toEqual(['period-month', 'period-year']);
    expect(found?.querySelectorAll('input')).toHaveLength(0);
  });

  it('the head note: the free months for the bands created by whoever signed up before, as in the Terms (owner, 12-23)', () => {
    expect(doc.querySelector('.prhead__note')?.textContent).toBe(
      `Start free, no card. With an account made before January 1, 2027, every band you create has Pro free until March 31, 2027.`,
    );
  });

  it('says who qualifies and the three steps', () => {
    expect(found?.textContent).toMatch(/at least one rehearsal or gig before January 1, 2027/);
    expect(found?.textContent).toMatch(/No minimum number of members/);
    const steps = [...(found?.querySelectorAll('.prfound__steps > li') ?? [])].map((li) => li.textContent);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toMatch(new RegExp(`${FIGURES.founding.months} months of Pro, free, until March 31, 2027`));
    expect(steps[1]).toMatch(/within those/);
    expect(steps[2]).toMatch(/stays as long as/);
  });
});

const BASE_CSS = readFileSync(path.resolve(__dirname, '../src/styles/base.css'), 'utf8');
const alphaOf = (rule: RegExp) => {
  const body = BASE_CSS.match(rule)?.[1] ?? '';
  const m = body.match(/(?:^|;|\s)background:\s*rgba\([^)]*,\s*([\d.]+)\)/);
  return m ? Number(m[1]) : NaN;
};

describe('nothing reads through the nav or around the stuck switch', () => {
  it('the nav strip is opaque on dark and on light sections', () => {
    expect(alphaOf(/\n\.nav \{([^}]*)\}/)).toBeGreaterThanOrEqual(0.95);
    expect(alphaOf(/\n\.nav\.is-light \{([^}]*)\}/)).toBeGreaterThanOrEqual(0.95);
  });

  it('a full-width strip fills the gap above the floating nav, down to the bottom of the pill, on every page', () => {
    const strip = BASE_CSS.match(/\nbody::before \{([^}]*)\}/)?.[1] ?? '';
    expect(strip).toMatch(/position:\s*fixed/);
    expect(strip).toMatch(/top:\s*0/);
    expect(strip).toMatch(/left:\s*0/);
    expect(strip).toMatch(/right:\s*0/);
    expect(strip).toMatch(/height:\s*var\(--nav-h\)/); // 12px gap + 60px pill
    expect(strip).toMatch(/background:\s*var\(--ink\)/);
    expect(strip).toMatch(/pointer-events:\s*none/);
    // Below the nav (50) and the menu layers (47–49), above the page.
    expect(Number(strip.match(/z-index:\s*(\d+)/)?.[1])).toBeLessThan(47);
    // It follows the nav: the tight pill is 56px high, and the light nav sits on a bone strip.
    expect(BASE_CSS).toMatch(/body:has\(\.nav\.is-tight\)::before \{[^}]*height:\s*68px/);
    expect(BASE_CSS).toMatch(/body:has\(\.nav\.is-light\)::before \{[^}]*background:\s*rgba\(242, 240, 237, 1\)/);
  });

  it('stuck under the nav, the switch is one full-width Ink band from the top of the screen, with no shadow strip', () => {
    const narrow = PAGE_CSS.slice(PAGE_CSS.indexOf('/* Stacked cards'));
    expect(narrow).toMatch(/\.prswitch \{[^}]*position:\s*sticky[^}]*top:\s*var\(--nav-h\)/);
    expect(narrow).toMatch(/\.prswitch\.is-stuck::before \{[^}]*top:\s*calc\(-1 \* var\(--nav-h\)\)[^}]*background:\s*var\(--ink\)/);
    expect(narrow).toMatch(/\.prswitch\.is-stuck::before \{[^}]*width:\s*100vw/);
    const seg = narrow.match(/\.prswitch__seg \{([^}]*)\}/)?.[1] ?? '';
    expect(seg).not.toMatch(/box-shadow:[^;]*-12px/);
  });
});

describe('what the page promises is what the app does (walk 12-28)', () => {
  it('logo, signature and colors are on every plan; Pro takes “Made with BandWith” off (G8)', () => {
    expect(PLANS.find((p) => p.id === 'pro')!.facts.filter((f) => /logo|signature|colors/i.test(f))).toEqual([]);
    expect(COMPARE.find(([row]) => /logo, signature/i.test(row))!.slice(1).every((v) => v.startsWith('Included'))).toBe(true);
    expect(COMPARE.find(([row]) => /Made with BandWith/.test(row))!.slice(1)).toEqual(['Yes', 'No', 'No']);
    expect(PLANS_HOME.map((p) => p[5]).join(' ')).not.toMatch(/logo/i);
  });
  it('the click beside a backing track comes with the paid plans; the track as it is stays free (360, click_track)', () => {
    expect(COMPARE.find(([row]) => /click on the right/.test(row))!.slice(1)).toEqual(['No', 'Yes', 'Yes']);
    expect(NEVER_PAID.find((n) => n.name === 'The stage')!.line).toMatch(/backing track as it is stays free/);
    expect(PLANS.find((p) => p.id === 'pro')!.facts).toContain('Backing track on the left, click on the right');
    expect(PLANS.find((p) => p.id === 'free')!.unit).toBe('Everything you need to play');
    expect(PLANS.find((p) => p.id === 'free')!.facts.find((f) => /Playback/.test(f))).toBe('Live, Playback and offline packs, with your backing tracks as they are');
  });
  it('no reminder before a renewal is promised: nothing of ours sends one (G9)', () => {
    expect(SRC).not.toMatch(/reminder 7 days|reminder comes/i);
  });
});

describe('stuck switch', () => {
  it('marks the switch stuck once it reaches the nav, and not before', async () => {
    const { markStuck } = await import('../src/ui/stuck');
    const page = new JSDOM('<fieldset class="prswitch"></fieldset>').window;
    const el = page.document.querySelector('fieldset') as HTMLElement;
    let top = 300;
    el.getBoundingClientRect = () => ({ top }) as DOMRect;
    markStuck(el, () => 72);
    expect(el.classList.contains('is-stuck')).toBe(false);
    top = 72;
    markStuck(el, () => 72);
    expect(el.classList.contains('is-stuck')).toBe(true);
    top = 140;
    markStuck(el, () => 72);
    expect(el.classList.contains('is-stuck')).toBe(false);
  });

  it('the pricing page watches its switch', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/pages/pricing.ts'), 'utf8');
    expect(src).toMatch(/watchStuck\(/);
  });
});
