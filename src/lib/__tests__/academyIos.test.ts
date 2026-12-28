/**
 * The guide inside the iPhone and iPad app says nothing about other mobile
 * platforms (App Review Guideline 2.3.10), nor about buying or managing a plan
 * outside the App Store (3.1.1), in the six languages, with every docs switch
 * on. The website's guide stays whole.
 */
import { describe, expect, it } from 'vitest';
import { ALL_AREAS, SOURCE, SWITCHED } from '../../../academy/content/source';
import { applySwitches, DOCS_SWITCHES, type DocsSwitches } from '../../../academy/content/switches';
import { localize } from '../../../academy/content/localize';
import { DROP_ARTICLES, DROP_ITEMS, EDITS, OTHER_PLATFORMS, PLAN_EDITS, PLAY_EDITS, WEB_BILLING, forIos, forPlay } from '../../../academy/content/ios';
import { plansArticles } from '../../../academy/content/plans';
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

/** A place to pay that isn't the App Store: the web, a browser, our site, a computer, another store. */
const ELSEWHERE = /\bweb\b|web ?sites?\b|\bwebs(e|ei)ite\b|\bsito\b|\bsitio web\b|nuestro sitio|\b(our|this) site\b|\bpelo site\b|\b(le|notre|no|nosso) site\b|\bonline\b|en ligne|en línea|\binternet\b|computer|ordenador|ordinateur|computador|browser|navegador|navigateur|bandwith\.fun|paddle|(another|other|altro|otra|autre|anderen|outra) (app )?(store|tienda|boutique|loja)/i;
/** Paying for BandWith: a plan, a subscription, a price, and what one does with them. */
const PLAN = new RegExp(
  [
    String.raw`Bandleader|\b(an?|the|your|this|any|paid) plan\b|\bplans\b|\bpian[oi]\b|\bplanes\b|\bplanos?\b|\bformules?\b|\btarife?s?\b`,
    String.raw`checkout|pricing|\bprices?\b|\bprezz[oi]\b|\bprecios?\b|\bprix\b|\bpreise?\b|\bpreços?\b|subscription|abbonament|suscripci|abonnement|\babo\b|assinatura|payment|pagament|\bpagos?\b|paiement|zahlung`,
    String.raw`\b(pay|pays|paying|paid|buy|buys|purchase|subscribe|upgrade|cheaper|discount)\b`,
    String.raw`\bpag(a|hi|are|hiamo|ar|as|ues|ue|uem)\b|\bcompr(a|i|are|ar|as|e)\b|\babbon(a|i|are|arsi|ati)\b|\bacquist(a|i|are)\b|suscrí?b|\bpay(er|e|es|ez)\b|\bpaie[sz]?\b|\bachet|\bachèt|\babonne|\b(be)?zahl(e|en|t|st)\b|\bkauf(e|en|t|st)?\b|abonnier|\bassin(e|ar|a|es)\b`,
  ].join('|'),
  'i',
);
/** The plan's name, not German "pro Datei" nor iReal Pro. */
const PRO = /(?<!iReal )\bPro\b/;
/** What a band's client pays the band, by its place in the guide. */
const NOT_OUR_PLANS = ['business.faq.12'];
/** One sentence that says both, or the name of the button for a plan paid on the web. */
const paysElsewhere = (text: string) => WEB_BILLING.test(text) || text.split(/(?<=[.!?])\s+/).some((x) => ELSEWHERE.test(x) && (PLAN.test(x) || PRO.test(x)));
/** The articles about our plans: there no such place is named at all, whatever the sentence says ("Cancel it on the web"). */
const PLAN_ARTICLES = [...plansArticles.map((a) => a.id), 'delete-your-account'];
const aboutPlans = (at: string) => PLAN_ARTICLES.includes(at.split('.')[0]);
const outsideTheAppStore = (ms: AreaModule[]) =>
  ms.flatMap(readable).filter(([at, s]) => (aboutPlans(at) ? ELSEWHERE.test(s) || WEB_BILLING.test(s) : !NOT_OUR_PLANS.some((id) => at.startsWith(`${id}.`)) && paysElsewhere(s)));

const sentence = (a: Article | undefined, path: string): string | undefined => {
  if (path.endsWith('/summary')) return a?.summary;
  const [block, index] = path.split('/')[1].split('.').map(Number);
  const b = a?.body[block];
  if (!b) return undefined;
  if (b.type === 'devices' || b.type === 'roles') return b.rows[index]?.text;
  if (b.type === 'steps' || b.type === 'list') return index === undefined ? b.title : b.items[index];
  if (b.type === 'table') return b.rows[index]?.join(' ');
  return 'text' in b ? b.text : undefined;
};

it.each([
  'Upgrade on our website and save.',
  'Subscribe at bandwith.fun.',
  'You can also pay on the web.',
  'Pro costs less online.',
  'Pro: buy it on the web.',
  'Buy a plan from your computer.',
  'Abbonati sul sito.',
  'Paga dal computer.',
  'Suscríbete en la web.',
  'Paga en línea.',
  'Abonne-toi sur le site.',
  'Tu peux payer en ligne.',
  'Du kannst auch im Web bezahlen.',
  'Kaufe Pro auf unserer Website.',
  'Assine no site.',
  'Pague pelo computador.',
  'Manage billing',
])('catches "%s"', (text) => expect(paysElsewhere(text)).toBe(true));

it.each(['Plan the rehearsal in the browser.', 'The iReal Pro forum is not on the web.', 'No hay sitio para otro admin en el plan.', 'Pay in the App Store, or cancel there.', 'The site of the gig: buy ice.'])('lets "%s" through', (text) =>
  expect(paysElsewhere(text)).toBe(false),
);

describe.each(LANGS)('the guide in the iOS app (%s)', (l) => {
  const full = inLang(l);
  const ios = full.map((m) => forIos(m, l));
  const articles = new Map(full.flatMap((m) => m.articles).map((a) => [a.id, a]));

  it('names no other mobile platform', () => {
    expect(ios.flatMap(readable).filter(([, s]) => OTHER_PLATFORMS.test(s))).toEqual([]);
  });

  it('says nothing about buying or managing a plan outside the App Store', () => {
    // The check works: it finds them in the whole guide.
    expect(outsideTheAppStore(full).length).toBeGreaterThanOrEqual(8);
    expect(outsideTheAppStore(ios)).toEqual([]);
  });

  it('in the articles about plans it is enough to name the place', () => {
    const add = (text: string) => ios.map((m) => ({ ...m, articles: m.articles.map((a) => (a.id === 'choose-a-plan' ? { ...a, summary: text } : a)) }));
    for (const text of ['Cancel it on the web.', 'Change your card on our site.', 'Sul web costa meno.', 'Puedes suscribirte en la web.', 'Kündige im Web.', 'Compre pelo site.']) expect(outsideTheAppStore(add(text)), text).toHaveLength(1);
    expect(PLAN_ARTICLES.filter((id) => !articles.has(id))).toEqual([]);
  });

  it('the texts left out of that check are about the client', () => {
    for (const id of NOT_OUR_PLANS) expect(full.flatMap(readable).find(([at]) => at.startsWith(`${id}.`))?.[1]).toMatch(/client|kunden/i);
  });

  it('still says how to pay, change and cancel in the App Store', () => {
    const plan = JSON.stringify(ios.flatMap((m) => m.articles).filter((a) => ['choose-a-plan', 'plan-screen'].includes(a.id)));
    expect(plan).toMatch(/App Store/);
    expect(plan).toMatch(/Manage subscription|Gestisci abbonamento|Gestionar suscripción|Gérer l’abonnement|Abo verwalten|Gerenciar assinatura/);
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
    const stale = [...Object.entries(EDITS), ...Object.entries(PLAN_EDITS)].filter(([path, e]) => !sentence(articles.get(path.split('/')[0]), path)?.includes(e[l][0]));
    expect(stale.map(([p]) => p)).toEqual([]);
  });

  it('every dropped item is about another platform, or about paying on the web', () => {
    for (const path of DROP_ITEMS) {
      const text = sentence(articles.get(path.split('/')[0]), path) ?? '';
      expect(/android/i.test(text) || paysElsewhere(text), path).toBe(true);
    }
  });

  it('leaves out only what is about another platform, or about paying on the web', () => {
    const before = full.flatMap((m) => m.articles).map((a) => a.id);
    const after = ios.flatMap((m) => m.articles).map((a) => a.id);
    expect(before.filter((id) => !after.includes(id))).toEqual(DROP_ARTICLES);
    // A paragraph or a note about neither stays word for word.
    const paragraphs = (ms: AreaModule[]) =>
      ms.flatMap((m) => m.articles).filter((a) => !DROP_ARTICLES.includes(a.id)).flatMap((a) => a.body).flatMap((b) => (b.type === 'p' || b.type === 'note' ? [b.text] : []));
    const said = new Set(paragraphs(ios));
    expect(paragraphs(full).filter((x) => !OTHER_PLATFORMS.test(x) && !paysElsewhere(x) && !x.includes('[[android-app') && !said.has(x))).toEqual([]);
  });
});

it('the website keeps the full guide', () => {
  const web = SOURCE.flatMap((m) => m.articles);
  expect(web.some((a) => a.id === 'android-app')).toBe(true);
  expect(JSON.stringify(web)).toMatch(/Google Play/);
  expect(JSON.stringify(web)).toMatch(/a Pro paid on the web is canceled with the account/);
  expect(JSON.stringify(applySwitches(ALL_AREAS, SWITCHED, ALL_ON))).toMatch(/The payment is a secure checkout in the browser/);
});

// Dec 27: from January 1 the articles about the plans are in the Google Play app too, and there a plan is bought on Google Play.
describe.each(LANGS)('the guide in the Google Play app (%s)', (l) => {
  const full = inLang(l);
  const play = full.map((m) => forPlay(m, l));
  const articles = new Map(full.flatMap((m) => m.articles).map((a) => [a.id, a]));

  it('names no other place to buy or manage a plan', () => {
    expect(outsideTheAppStore(play)).toEqual([]);
    const plan = JSON.stringify(play.flatMap((m) => m.articles).filter((a) => ['choose-a-plan', 'plan-screen'].includes(a.id)));
    expect(plan).toMatch(/Manage subscription|Gestisci abbonamento|Gestionar suscripción|Gérer l’abonnement|Abo verwalten|Gerenciar assinatura/);
    expect(Object.values(PLAY_EDITS).map((e) => e[l][1]).filter((s) => /App Store/.test(s))).toEqual([]);
  });

  it('every edit finds its own sentence, and nothing else is left out', () => {
    expect(Object.entries(PLAY_EDITS).filter(([path, e]) => !sentence(articles.get(path.split('/')[0]), path)?.includes(e[l][0])).map(([p]) => p)).toEqual([]);
    expect(play.flatMap((m) => m.articles).map((a) => a.id)).toEqual(full.flatMap((m) => m.articles).map((a) => a.id));
    const rows = (ms: AreaModule[]) => ms.flatMap((m) => m.articles).flatMap((a) => a.body).flatMap((b) => (b.type === 'devices' ? b.rows : [])).length;
    expect(rows(play)).toBe(rows(full) - 1);
  });
});
