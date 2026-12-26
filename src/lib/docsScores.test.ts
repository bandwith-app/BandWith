// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ALL_AREAS, SOURCE, SWITCHED } from '../../academy/content/source';
import { applySwitches, DOCS_SWITCHES, withTexts } from '../../academy/content/switches';
import type { AreaText, Block } from '../../academy/content/types';
import { scoresTexts as it_ } from '../../academy/content/i18n/it/scores';
import { scoresTexts as es } from '../../academy/content/i18n/es/scores';
import { scoresTexts as fr } from '../../academy/content/i18n/fr/scores';
import { scoresTexts as de } from '../../academy/content/i18n/de/scores';
import { scoresTexts as pt } from '../../academy/content/i18n/pt/scores';
import { WHATS_NEW_STRINGS } from './i18n/locales/whatsNew';
import { CURRENT, itemsFor } from './whatsNew';

// Digital scores are written ahead of their switch-on, behind the docs switch
// `scores` (academy/content/switches.json) and, in the app, the band flag
// `digital_scores`. Off, they are in no guide page, no handbook chapter and no card.

type ExecFileSync = (file: string, args: string[], opts: { cwd: string; encoding: 'utf8' }) => string;
const NODE_CHILD_PROCESS = 'node:child_process';
const { execFileSync } = (await import(/* @vite-ignore */ NODE_CHILD_PROCESS)) as { execFileSync: ExecFileSync };
const REPO = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
const HANDBOOK = import.meta.glob<string>('/docs/handbook/*/ch-scores.html', { query: '?raw', import: 'default', eager: true });
const SCORES = SWITCHED.find((p) => p.switch === 'scores')!;
const IDS = SCORES.articles.map((a) => a.id);
const ids = (areas: { articles: { id: string }[] }[]) => areas.flatMap((m) => m.articles.map((a) => a.id));
const links = (b: unknown) => [...JSON.stringify(b).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]);
const labels = (b: Block) => (JSON.stringify(b).match(/\*\*[^*]+\*\*/g) ?? []).length;
const all = { ...DOCS_SWITCHES, 'live-v2': false, plans: false };
const handbook = (sw: 'on' | 'off'): { chapters: [string, string[]][]; articles: string[] } =>
  JSON.parse(execFileSync('python3', ['docs/handbook/switches.py', sw, 'scores'], { cwd: REPO, encoding: 'utf8' }));

describe('docs switch scores', () => {
  it('off: the guide leaves the scores out; on: they follow the music articles', () => {
    expect(ids(applySwitches(ALL_AREAS, SWITCHED, { ...all, scores: false }))).toEqual(ids(ALL_AREAS));
    const music = applySwitches(ALL_AREAS, SWITCHED, { ...all, scores: true }).find((m) => m.area.id === 'music')!;
    expect(music.articles.slice(-IDS.length).map((a) => a.id)).toEqual(IDS);
  });

  it('the guide in use matches the switch', () => {
    expect(ids(SOURCE).filter((id) => IDS.includes(id))).toEqual(DOCS_SWITCHES.scores ? IDS : []);
    const page = JSON.stringify(SOURCE.flatMap((m) => m.articles).find((a) => a.id === 'whats-new'));
    expect(page.includes('[[read-a-digital-score]]')).toBe(DOCS_SWITCHES.scores);
  });

  it('no article that is always shown links to the scores', () => {
    const bad = ALL_AREAS.flatMap((m) => m.articles.filter((a) => a.id !== 'whats-new'))
      .flatMap((a) => [...links(a.body), ...(a.related ?? [])].filter((l) => IDS.includes(l)).map((l) => `${a.id} → ${l}`));
    expect(bad).toEqual([]);
  });

  it.each(Object.entries({ it: it_, es, fr, de, pt }))('is translated into %s, block for block', (_lang, texts) => {
    expect(texts.map((a) => a.id)).toEqual(IDS);
    SCORES.articles.forEach((a, i) => {
      const t = texts[i];
      expect({ roles: t.roles, kind: t.kind, related: t.related }).toEqual({ roles: a.roles, kind: a.kind, related: a.related });
      expect(t.body.map((b) => [b.type, links(b), labels(b)]), a.id).toEqual(a.body.map((b) => [b.type, links(b), labels(b)]));
    });
    const music = { area: { id: 'music', title: '', intro: '', icon: '' }, articles: [], faq: [], glossary: [] } as AreaText;
    expect(withTexts(music, 'scores', texts, { ...all, scores: false }).articles).toEqual([]);
    expect(withTexts(music, 'scores', texts, { ...all, scores: true }).articles.map((a) => a.id)).toEqual(IDS);
  });

  it('off: no handbook chapter; on: it follows Music and covers every article, in both editions', () => {
    expect(handbook('off').chapters.flatMap(([, c]) => c)).not.toContain('ch-scores');
    const on = handbook('on');
    const part = on.chapters.flatMap(([, c]) => c);
    expect(part[part.indexOf('ch-music') + 1]).toBe('ch-scores');
    expect(on.articles).toEqual([...IDS].sort());
    for (const lang of ['en', 'it']) {
      const html = HANDBOOK[`/docs/handbook/${lang}/ch-scores.html`];
      for (const a of SCORES.articles) {
        const h = html.match(new RegExp(`<h3 id="art-${a.id}"[^>]*>([^<]*)<`));
        expect(h, `${lang} art-${a.id}`).not.toBeNull();
        if (lang === 'en') expect(h![1].trim()).toBe(a.title);
      }
    }
  });
});

describe('the What’s new card for digital scores', () => {
  const cards = (digital_scores: boolean, hasBand = true) => itemsFor(CURRENT, { hasBand, flags: { live_v2: true, digital_scores } });

  const SCORES_LINE = 'Sheet music, a part for every player';
  const lines = (on: boolean) => cards(on).slice(-1)[0].lines!.map((l) => l.title);

  it('flag off: nobody sees it, and the other lines are as they were', () => {
    expect(lines(false)).not.toContain(SCORES_LINE);
    expect(lines(true).slice(1)).toEqual(lines(false));
    expect(cards(false).some((i) => i.more)).toBe(false);
  });

  it('flag on: first of the smaller things, no card more; still none without a band', () => {
    expect(lines(true)[0]).toBe(SCORES_LINE);
    expect(cards(true).map((i) => i.id)).toEqual(cards(false).map((i) => i.id));
    expect(cards(true).some((i) => i.more)).toBe(false);
    expect(JSON.stringify(cards(true, false))).not.toContain(SCORES_LINE);
  });

  it('is translated', () => {
    const line = cards(true).slice(-1)[0].lines![0];
    for (const l of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      for (const k of [line.title, line.text]) expect(WHATS_NEW_STRINGS[l][k], `${l}: ${k}`).toBeTruthy();
    }
  });
});
