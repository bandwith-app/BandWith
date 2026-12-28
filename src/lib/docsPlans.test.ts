// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ALL_AREAS, SOURCE, SWITCHED } from '../../academy/content/source';
import { applySwitches, DOCS_SWITCHES, PLANS_DAY, switchesAt, withTexts } from '../../academy/content/switches';
import WRITTEN from '../../academy/content/switches.json';
import type { AreaText, Block } from '../../academy/content/types';
import { plansTexts as it_ } from '../../academy/content/i18n/it/plans';
import { plansTexts as es } from '../../academy/content/i18n/es/plans';
import { plansTexts as fr } from '../../academy/content/i18n/fr/plans';
import { plansTexts as de } from '../../academy/content/i18n/de/plans';
import { plansTexts as pt } from '../../academy/content/i18n/pt/plans';

// Paid plans L8: the plans are written ahead of their launch, behind the docs
// switch `plans` (academy/content/switches.json). Off, they are in no guide
// page and no handbook chapter; on, they are in both, in every language. The
// launch (docs/plans/paid-plans.md §0.7) flips the switch; the guide's articles come on that day by themselves.

type ExecFileSync = (file: string, args: string[], opts: { cwd: string; encoding: 'utf8' }) => string;
const NODE_CHILD_PROCESS = 'node:child_process';
const { execFileSync } = (await import(/* @vite-ignore */ NODE_CHILD_PROCESS)) as { execFileSync: ExecFileSync };
const REPO = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
const HANDBOOK = import.meta.glob<string>('/docs/handbook/*/ch-plans.html', { query: '?raw', import: 'default', eager: true });
const ALWAYS_HANDBOOK = import.meta.glob<string>(['/docs/handbook/*/ch-*.html', '!/docs/handbook/*/ch-plans.html'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const PLANS = SWITCHED.find((p) => p.switch === 'plans')!;
const PLAN_IDS = PLANS?.articles.map((a) => a.id) ?? [];
const TEXTS = { it: it_, es, fr, de, pt };
const ids = (areas: { articles: { id: string }[] }[]) => areas.flatMap((m) => m.articles.map((a) => a.id));
const links = (s: string) => [...s.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]);
const blockText = (b: Block): string => JSON.stringify(b);

/** What docs/handbook/switches.py would print with only this switch on (or every switch off). */
const handbook = (sw: 'on' | 'off'): { chapters: [string, string[]][]; articles: string[] } =>
  JSON.parse(execFileSync('python3', ['docs/handbook/switches.py', sw, 'plans'], { cwd: REPO, encoding: 'utf8' }));

describe('docs switch plans', () => {
  it('has the plans written, in the basics area', () => {
    expect(PLANS?.area).toBe('basics');
    expect(PLAN_IDS).toEqual(['plans-overview', 'plan-screen', 'plan-limits', 'pro-trial', 'choose-a-plan', 'bandleader-plan', 'founding-band']);
    expect(ids(ALL_AREAS).filter((id) => PLAN_IDS.includes(id))).toEqual([]);
  });

  // Dec 27: the app holds its own copy of the guide and no new app goes out on the launch day.
  it('comes on by itself at midnight in New York on January 1, 2027, in the copy inside the app too', () => {
    const off = { ...WRITTEN, plans: false };
    expect(new Date(PLANS_DAY).toISOString()).toBe('2027-01-01T05:00:00.000Z');
    expect(switchesAt(PLANS_DAY - 1, off).plans).toBe(false);
    expect(switchesAt(PLANS_DAY, off)).toEqual({ ...off, plans: true });
    expect(switchesAt(PLANS_DAY - 1, { ...off, plans: true }).plans).toBe(true);
  });

  it.each([['en', PLANS.articles], ...Object.entries(TEXTS)] as const)('%s: sends nobody to prices on the web (the store apps hold this guide)', (_lang, arts) => {
    expect(JSON.stringify(arts)).not.toMatch(/bandwith\.fun|pricing\b(?!")/);
  });

  it('off: the guide leaves the plans out; on: they follow the basics articles', () => {
    const off = applySwitches(ALL_AREAS, SWITCHED, { ...DOCS_SWITCHES, plans: false, scores: false });
    expect(ids(off).filter((id) => PLAN_IDS.includes(id))).toEqual([]);
    const on = applySwitches(ALL_AREAS, SWITCHED, { ...DOCS_SWITCHES, plans: true, scores: false });
    const basics = on.find((m) => m.area.id === 'basics')!;
    expect(basics.articles.slice(-PLAN_IDS.length).map((a) => a.id)).toEqual(PLAN_IDS);
  });

  it('the guide in use matches the switch', () => {
    expect(ids(SOURCE).filter((id) => PLAN_IDS.includes(id))).toEqual(DOCS_SWITCHES.plans ? PLAN_IDS : []);
  });

  it('no article that is always shown links to the plans', () => {
    const bad = ALL_AREAS.flatMap((m) =>
      m.articles.flatMap((a) =>
        [...a.body.flatMap((b) => links(blockText(b))), ...(a.related ?? [])].filter((l) => PLAN_IDS.includes(l)).map((l) => `${a.id} → ${l}`),
      ),
    );
    expect(bad).toEqual([]);
  });

  it('links only to articles that exist', () => {
    const known = new Set([...ids(ALL_AREAS), ...SWITCHED.flatMap((p) => p.articles.map((a) => a.id))]);
    const bad = PLANS.articles.flatMap((a) => [...a.body.flatMap((b) => links(blockText(b))), ...(a.related ?? [])].filter((l) => !known.has(l)));
    expect(bad).toEqual([]);
  });

  // Prices and limit values live in the database, the stores and the pricing page only (plan §0.8).
  it.each([['en', PLANS.articles], ...Object.entries(TEXTS)] as const)('%s: names no price and no limit value', (_lang, arts) => {
    const text = JSON.stringify(arts);
    expect(text).not.toMatch(/[$€£]\s?\d|\d\s?(?:€|USD|EUR)/);
    expect(text).not.toMatch(/\d+\s?(?:MB|GB)\b/);
    expect(text).not.toMatch(/\b(?:14|30|90)\s?(?:days|giorni|días|jours|Tage|dias)\b/i);
  });

  it.each(Object.entries(TEXTS))('is translated into %s, block for block', (_lang, texts) => {
    expect(texts.map((a) => a.id)).toEqual(PLAN_IDS);
    PLANS.articles.forEach((a, i) => {
      const t = texts[i];
      expect({ roles: t.roles, kind: t.kind, related: t.related ?? [] }).toEqual({ roles: a.roles, kind: a.kind, related: a.related ?? [] });
      expect(t.body.map((b) => b.type), a.id).toEqual(a.body.map((b) => b.type));
      expect(t.body.map((b) => links(blockText(b)).sort().join()), a.id).toEqual(a.body.map((b) => links(blockText(b)).sort().join()));
      expect(t.title).not.toBe(a.title);
    });
  });

  it('adds the translated texts only while the switch is on', () => {
    const basics = { area: { id: 'basics', title: '', intro: '', icon: '' }, articles: [], faq: [], glossary: [] } as AreaText;
    expect(withTexts(basics, 'plans', it_, { ...DOCS_SWITCHES, plans: false }).articles).toEqual([]);
    expect(withTexts(basics, 'plans', it_, { ...DOCS_SWITCHES, plans: true }).articles.map((a) => a.id)).toEqual(PLAN_IDS);
  });

  it('off: the handbook has no plans chapter and no plans articles to cover', () => {
    const off = handbook('off');
    expect(off.chapters.flatMap(([, c]) => c)).not.toContain('ch-plans');
    expect(off.articles).toEqual([]);
  });

  it('on: the handbook puts the plans chapter after the basics and covers every article, in both editions', () => {
    const on = handbook('on');
    const part = on.chapters.flatMap(([, c]) => c);
    expect(part[part.indexOf('ch-basics') + 1]).toBe('ch-plans');
    expect(on.articles).toEqual([...PLAN_IDS].sort());
    for (const lang of ['en', 'it']) {
      const html = HANDBOOK[`/docs/handbook/${lang}/ch-plans.html`];
      expect(html, `docs/handbook/${lang}/ch-plans.html`).toBeTruthy();
      expect(html).not.toMatch(/[$€£]\s?\d|\d+\s?(?:MB|GB)\b/);
      for (const a of PLANS.articles) {
        const h = html.match(new RegExp(`<h3 id="art-${a.id}"[^>]*>([^<]*)<`));
        expect(h, `${lang} art-${a.id}`).not.toBeNull();
        if (lang === 'en') expect(h![1].trim()).toBe(a.title);
      }
    }
  });
});

// The texts always shown describe the app as it is: the plan is the band's, not the person's.
describe('always-shown texts about plans', () => {
  const STALE = [/Requires a Pro account/i, /A \*\*Pro\*\* tag/i, /Leave \*\*Plan\*\* on/i, /Pro\*\* is coming soon/i, /<b class="ui">Pro<\/b> tag/i, /Requires a Pro account to co-manage/i];
  it('the Academy has no per-person Pro, no plan picker in Create band', () => {
    const text = JSON.stringify(ALL_AREAS);
    expect(STALE.filter((re) => re.test(text)).map(String)).toEqual([]);
  });

  it('nor do the handbook chapters', () => {
    const bad = Object.entries(ALWAYS_HANDBOOK).flatMap(([f, html]) => STALE.filter((re) => re.test(html)).map((re) => `${f}: ${re}`));
    expect(bad).toEqual([]);
  });

  it('Settings lists the band’s plan card among its sections', () => {
    const settings = ALL_AREAS.flatMap((m) => m.articles).find((a) => a.id === 'settings-overview')!;
    const table = settings.body.find((b) => b.type === 'table') as Extract<Block, { type: 'table' }>;
    expect(table.rows.map((r) => r[0])).toContain('**Your band’s plan**');
  });
});
