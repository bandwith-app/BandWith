/**
 * The live-ready release (Dec 6): every feature it ships is in the Academy
 * and in both handbooks, with a screenshot of the real screen. The release
 * gate of 12-03 found these articles written but never shown (no capture,
 * no figure) and the lit-line bar of #451 described nowhere.
 *
 * - each feature's article shows its screenshot, captured on phone, tablet and web;
 * - the handbook (it and en) shows the same screenshot in that article's section;
 * - the texts say what the screen does: the bar beside the sung line, Play in sync's count-in.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOURCE } from '../content/source';
import { SHOT_FILES } from '../content/shotFiles';
import type { Article, Block } from '../content/types';

const HANDBOOK = path.resolve(__dirname, '../../docs/handbook');

/** Article → the screenshot that shows its feature. */
const FEATURES: Record<string, string[]> = {
  'live-v2-screen': ['live-v2-screen'],
  'live-v2-chords-on-the-beat': ['live-v2-chords-lit'],
  'live-v2-ready-for-live': ['live-v2-ready-song', 'live-v2-ready-setlist'],
  'live-v2-sync-lines': ['live-v2-sync-lines'],
  'live-v2-track-sections': ['live-v2-track-sections'],
  'live-v2-tempo-map': ['live-v2-bar1-found'],
  'stage-manager': ['stage-manager'],
};

const ARTICLES = new Map<string, Article>(SOURCE.flatMap((m) => m.articles.map((a) => [a.id, a] as const)));
const shotsOf = (a: Article) => a.body.filter((b): b is Extract<Block, { type: 'shot' }> => b.type === 'shot').map((b) => b.id);
const textOf = (a: Article) => JSON.stringify(a.body);

/** The handbook section of an article: from its heading to the next heading of the same or a higher level. */
function section(lang: string, id: string): string {
  for (const f of ['ch-live-v2.html', 'ch-music.html']) {
    const html = readFileSync(path.join(HANDBOOK, lang, f), 'utf8');
    const at = html.indexOf(`id="art-${id}"`);
    if (at < 0) continue;
    const rest = html.slice(at);
    const end = rest.slice(1).search(/<h[23]\b/);
    return end < 0 ? rest : rest.slice(0, end + 1);
  }
  return '';
}

describe('Live-ready release: features shown in the Academy and the handbook', () => {
  it('every feature article shows its screenshot', () => {
    const missing = Object.entries(FEATURES).flatMap(([id, shots]) => {
      const a = ARTICLES.get(id);
      if (!a) return [`${id}: no article`];
      return shots.filter((s) => !shotsOf(a).includes(s)).map((s) => `${id}: no ${s}`);
    });
    expect(missing).toEqual([]);
  });

  it('every one of those screenshots is captured on phone, tablet and web', () => {
    const missing = Object.values(FEATURES)
      .flat()
      .flatMap((s) => ['phone', 'tablet', 'web'].filter((d) => !(SHOT_FILES[s] ?? []).includes(d as never)).map((d) => `${s}@${d}`));
    expect(missing).toEqual([]);
  });

  it.each(['it', 'en'])('the %s handbook shows the same screenshots in each article section', (lang) => {
    const missing = Object.entries(FEATURES).flatMap(([id, shots]) => {
      const html = section(lang, id);
      if (!html) return [`${id}: no section`];
      return shots.filter((s) => !html.includes(`data-shot="${s}"`)).map((s) => `${id}: no ${s}`);
    });
    expect(missing).toEqual([]);
  });

  it('says how the line being sung is lit (#451)', () => {
    const a = ARTICLES.get('live-v2-chords-on-the-beat')!;
    expect(textOf(a)).toMatch(/line being sung is tinted, with a thin bar along its left edge/);
    for (const lang of ['it', 'en']) expect(section(lang, 'live-v2-chords-on-the-beat'), lang).toMatch(lang === 'it' ? /barra sottile/ : /thin bar/);
  });

  it("says that Play in sync counts the band in and starts everyone's screen (#460)", () => {
    const a = ARTICLES.get('stage-manager')!;
    expect(textOf(a)).toMatch(/\*\*Play in sync\*\* works like \*\*Play\*\* on the song screen: the band is counted in/);
    for (const lang of ['it', 'en']) expect(section(lang, 'stage-manager'), lang).toMatch(lang === 'it' ? /count-in/ : /counted in/);
  });
});
