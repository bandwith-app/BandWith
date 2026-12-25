// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ALL_AREAS, SOURCE, SWITCHED } from '../../academy/content/source';
import { applySwitches, DOCS_SWITCHES, withTexts } from '../../academy/content/switches';
import type { AreaText, Block } from '../../academy/content/types';
import { liveV2Texts as it_ } from '../../academy/content/i18n/it/liveV2';
import { liveV2Texts as es } from '../../academy/content/i18n/es/liveV2';
import { liveV2Texts as fr } from '../../academy/content/i18n/fr/liveV2';
import { liveV2Texts as de } from '../../academy/content/i18n/de/liveV2';
import { liveV2Texts as pt } from '../../academy/content/i18n/pt/liveV2';
import { SHIPPED } from './whatsNew';

// The new Live is written ahead of its release, behind the docs switch
// `live-v2` (academy/content/switches.json). Off, it is in no guide page and
// no handbook chapter; on, it is in both, in every language.

// Runs the real docs/handbook/switches.py. The app's tsconfig has no Node types, hence the loose import.
type ExecFileSync = (file: string, args: string[], opts: { cwd: string; encoding: 'utf8' }) => string;
const NODE_CHILD_PROCESS = 'node:child_process';
const { execFileSync } = (await import(/* @vite-ignore */ NODE_CHILD_PROCESS)) as { execFileSync: ExecFileSync };
const REPO = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
const HANDBOOK = import.meta.glob<string>('/docs/handbook/*/ch-live-v2.html', { query: '?raw', import: 'default', eager: true });
const LIVE = SWITCHED.find((p) => p.switch === 'live-v2')!;
const LIVE_IDS = LIVE.articles.map((a) => a.id);
const ids = (areas: { articles: { id: string }[] }[]) => areas.flatMap((m) => m.articles.map((a) => a.id));
const links = (s: string) => [...s.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]);
const blockText = (b: Block): string => JSON.stringify(b);

/** What docs/handbook/build.py would print, for a switch value. */
const handbook = (sw: 'on' | 'off'): { chapters: [string, string[]][]; articles: string[] } =>
  JSON.parse(execFileSync('python3', ['docs/handbook/switches.py', sw, 'live-v2'], { cwd: REPO, encoding: 'utf8' }));

describe('docs switch live-v2', () => {
  it('has the new Live written, in the music area', () => {
    expect(LIVE.area).toBe('music');
    expect(LIVE_IDS.length).toBeGreaterThan(0);
    expect(ids(ALL_AREAS).filter((id) => LIVE_IDS.includes(id))).toEqual([]); // not also in music.ts
  });

  it('follows What’s new: on exactly when the new Live is shipped', () => {
    expect(DOCS_SWITCHES['live-v2']).toBe(SHIPPED['live-v2']);
  });

  it('off: the guide leaves the new Live out', () => {
    const off = applySwitches(ALL_AREAS, SWITCHED, { ...DOCS_SWITCHES, 'live-v2': false, plans: false, scores: false });
    expect(ids(off).filter((id) => LIVE_IDS.includes(id))).toEqual([]);
    expect(ids(off)).toEqual(ids(ALL_AREAS));
  });

  it('on: the guide has every article of the new Live, after the music articles', () => {
    const on = applySwitches(ALL_AREAS, SWITCHED, { ...DOCS_SWITCHES, 'live-v2': true, plans: false, scores: false });
    const music = on.find((m) => m.area.id === 'music')!;
    expect(music.articles.slice(-LIVE_IDS.length).map((a) => a.id)).toEqual(LIVE_IDS);
    expect(ids(on)).toHaveLength(ids(ALL_AREAS).length + LIVE_IDS.length);
  });

  it('the guide in use matches the switch', () => {
    const shown = ids(SOURCE).filter((id) => LIVE_IDS.includes(id));
    expect(shown).toEqual(DOCS_SWITCHES['live-v2'] ? LIVE_IDS : []);
  });

  it('no article that is always shown links to the new Live', () => {
    const bad = ALL_AREAS.flatMap((m) =>
      m.articles.flatMap((a) =>
        [...a.body.flatMap((b) => links(blockText(b))), ...(a.related ?? [])].filter((l) => LIVE_IDS.includes(l)).map((l) => `${a.id} → ${l}`),
      ),
    );
    expect(bad).toEqual([]);
  });

  it.each(Object.entries({ it: it_, es, fr, de, pt }))('is translated into %s, block for block', (_lang, texts) => {
    expect(texts.map((a) => a.id)).toEqual(LIVE_IDS);
    LIVE.articles.forEach((a, i) => {
      const t = texts[i];
      expect({ roles: t.roles, kind: t.kind, related: t.related ?? [] }).toEqual({ roles: a.roles, kind: a.kind, related: a.related ?? [] });
      expect(t.body.map((b) => b.type), a.id).toEqual(a.body.map((b) => b.type));
      expect(t.body.map((b) => links(blockText(b)).sort().join()), a.id).toEqual(a.body.map((b) => links(blockText(b)).sort().join()));
      expect(t.title).not.toBe(a.title);
    });
  });

  it('adds the translated texts only while the switch is on', () => {
    const music = { area: { id: 'music', title: '', intro: '', icon: '' }, articles: [], faq: [], glossary: [] } as AreaText;
    expect(withTexts(music, 'live-v2', it_, { ...DOCS_SWITCHES, 'live-v2': false }).articles).toEqual([]);
    expect(withTexts(music, 'live-v2', it_, { ...DOCS_SWITCHES, 'live-v2': true }).articles.map((a) => a.id)).toEqual(LIVE_IDS);
  });

  it('off: the handbook has no Live chapter and no Live articles to cover', () => {
    const off = handbook('off');
    expect(off.chapters.flatMap(([, c]) => c)).not.toContain('ch-live-v2');
    expect(off.articles).toEqual([]);
  });

  it('on: the handbook puts the Live chapter after Music and covers every article, in both editions', () => {
    const on = handbook('on');
    const part = on.chapters.flatMap(([, c]) => c);
    expect(part[part.indexOf('ch-music') + 1]).toBe('ch-live-v2');
    expect(on.articles).toEqual([...LIVE_IDS].sort());
    for (const lang of ['en', 'it']) {
      const html = HANDBOOK[`/docs/handbook/${lang}/ch-live-v2.html`];
      expect(html, `docs/handbook/${lang}/ch-live-v2.html`).toBeTruthy();
      for (const a of LIVE.articles) {
        const h = html.match(new RegExp(`<h3 id="art-${a.id}"[^>]*>([^<]*)<`));
        expect(h, `${lang} art-${a.id}`).not.toBeNull();
        if (lang === 'en') expect(h![1].trim()).toBe(a.title);
      }
    }
  });
});
