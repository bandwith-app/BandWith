/**
 * The guide inside the iPhone and iPad app says nothing about other mobile
 * platforms (App Review Guideline 2.3.10), in the six languages, with every
 * docs switch on. The website's guide stays whole.
 */
import { describe, expect, it } from 'vitest';
import { ALL_AREAS, SOURCE, SWITCHED } from '../../../academy/content/source';
import { applySwitches, DOCS_SWITCHES, type DocsSwitches } from '../../../academy/content/switches';
import { localize } from '../../../academy/content/localize';
import { DROP_ARTICLES, DROP_ITEMS, EDITS, OTHER_PLATFORMS, forIos } from '../../../academy/content/ios';
import type { AreaModule, AreaText, Article } from '../../../academy/content/types';
import { plansTexts as itPlans } from '../../../academy/content/i18n/it/plans';
import { plansTexts as esPlans } from '../../../academy/content/i18n/es/plans';
import { plansTexts as frPlans } from '../../../academy/content/i18n/fr/plans';
import { plansTexts as dePlans } from '../../../academy/content/i18n/de/plans';
import { plansTexts as ptPlans } from '../../../academy/content/i18n/pt/plans';
import itTexts from '../../../academy/content/i18n/it';
import esTexts from '../../../academy/content/i18n/es';
import frTexts from '../../../academy/content/i18n/fr';
import deTexts from '../../../academy/content/i18n/de';
import ptTexts from '../../../academy/content/i18n/pt';

const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
type Lang = (typeof LANGS)[number];
const TEXTS: Record<Exclude<Lang, 'en'>, [AreaText[], AreaText['articles']]> = {
  it: [itTexts, itPlans],
  es: [esTexts, esPlans],
  fr: [frTexts, frPlans],
  de: [deTexts, dePlans],
  pt: [ptTexts, ptPlans],
};

/** Every area with every switched part, whatever the switches say today. */
const ALL_ON = Object.fromEntries(Object.keys(DOCS_SWITCHES).map((k) => [k, true])) as DocsSwitches;
const whole = applySwitches(ALL_AREAS, SWITCHED, ALL_ON);
const inLang = (l: Lang): AreaModule[] =>
  whole.map((m) => {
    if (l === 'en') return m;
    const [texts, plans] = TEXTS[l];
    const t = texts.find((x) => x.area.id === m.area.id);
    if (!t) return m;
    const have = new Set(t.articles.map((a) => a.id));
    return localize(m, { ...t, articles: [...t.articles, ...(m.area.id === 'basics' ? plans.filter((a) => !have.has(a.id)) : [])] });
  });

/** Every string of a value, with where it is. */
const strings = (v: unknown, at: string): [string, string][] =>
  typeof v === 'string' ? [[at, v]] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => strings(x, `${at}.${k}`)) : [];
/** What a reader can see or search: everything but the ids and the capture recipes. */
const readable = (m: AreaModule) =>
  [
    ...strings({ title: m.area.title, intro: m.area.intro }, m.area.id),
    ...m.articles.flatMap((a) => strings({ title: a.title, summary: a.summary, keywords: a.keywords, body: a.body }, a.id)),
    ...strings(m.faq, `${m.area.id}.faq`),
    ...strings(m.glossary, `${m.area.id}.glossary`),
  ].map(([at, s]) => [at, s.replace(/\[\[[^\]|]+/g, '[[')] as [string, string]);

const sentence = (a: Article | undefined, path: string): string | undefined => {
  const [block, index] = path.split('/')[1].split('.').map(Number);
  const b = a?.body[block];
  if (!b) return undefined;
  if (b.type === 'devices') return b.rows[index]?.text;
  if (b.type === 'steps' || b.type === 'list') return index === undefined ? b.title : b.items[index];
  if (b.type === 'table') return b.rows[index]?.join(' ');
  return 'text' in b ? b.text : undefined;
};

describe.each(LANGS)('the guide in the iOS app (%s)', (l) => {
  const full = inLang(l);
  const ios = full.map((m) => forIos(m, l));
  const articles = new Map(full.flatMap((m) => m.articles).map((a) => [a.id, a]));

  it('names no other mobile platform', () => {
    expect(ios.flatMap(readable).filter(([, s]) => OTHER_PLATFORMS.test(s))).toEqual([]);
  });

  it('has no note for an Android device', () => {
    const rows = ios.flatMap((m) => m.articles).flatMap((a) => a.body).flatMap((b) => (b.type === 'devices' ? b.rows : []));
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((r) => !r.devices.length || r.devices.includes('android'))).toEqual([]);
  });

  it('links only to articles it has', () => {
    const ids = new Set(ios.flatMap((m) => m.articles).map((a) => a.id));
    const links = ios.flatMap((m) => m.articles).flatMap((a) => strings(a.body, '').flatMap(([, s]) => [...s.matchAll(/\[\[([^\]|]+)/g)].map((x) => x[1])).concat(a.related ?? []));
    expect(links.filter((id) => !ids.has(id))).toEqual([]);
  });

  it('every edit still finds its own sentence', () => {
    const stale = Object.entries(EDITS).filter(([path, e]) => !sentence(articles.get(path.split('/')[0]), path)?.includes(e[l][0]));
    expect(stale.map(([p]) => p)).toEqual([]);
  });

  it('every dropped item is about another platform', () => {
    for (const path of DROP_ITEMS) expect(sentence(articles.get(path.split('/')[0]), path), path).toMatch(/android/i);
  });

  it('leaves out only what is about another platform', () => {
    const before = full.flatMap((m) => m.articles).map((a) => a.id);
    const after = ios.flatMap((m) => m.articles).map((a) => a.id);
    expect(before.filter((id) => !after.includes(id))).toEqual(DROP_ARTICLES);
    // A paragraph or a note that names no other platform stays word for word.
    const paragraphs = (ms: AreaModule[]) =>
      ms.flatMap((m) => m.articles).filter((a) => !DROP_ARTICLES.includes(a.id)).flatMap((a) => a.body).flatMap((b) => (b.type === 'p' || b.type === 'note' ? [b.text] : []));
    const said = new Set(paragraphs(ios));
    expect(paragraphs(full).filter((x) => !OTHER_PLATFORMS.test(x) && !x.includes('[[android-app') && !said.has(x))).toEqual([]);
  });
});

it('the website keeps the full guide', () => {
  const web = SOURCE.flatMap((m) => m.articles);
  expect(web.some((a) => a.id === 'android-app')).toBe(true);
  expect(JSON.stringify(web)).toMatch(/Google Play/);
});
