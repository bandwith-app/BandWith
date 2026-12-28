import { describe, expect, it } from 'vitest';
import type { Article } from '../../academy/content/types';
import { plansArticles } from '../../academy/content/plans';
import * as it_ from '../../academy/content/i18n/it/plans';
import * as es from '../../academy/content/i18n/es/plans';
import * as fr from '../../academy/content/i18n/fr/plans';
import * as de from '../../academy/content/i18n/de/plans';
import * as pt from '../../academy/content/i18n/pt/plans';

const BOOK = import.meta.glob<string>('/docs/handbook/*/ch-plans.html', { query: '?raw', import: 'default', eager: true });

// Payments walk 12-28, G6: the guide and the handbook said that Pro to Bandleader starts at once. Only the App Store
// does that; on the web and in Google Play the app has Pro canceled first. And a refused card was said by "the plan line" only.
const guides: Record<string, unknown> = { en: { plansArticles }, it: it_, es, fr, de, pt };
const choose = (mod: unknown) =>
  JSON.stringify(Object.values(mod as Record<string, unknown>).flat().map((a) => (Array.isArray(a) ? a : a && typeof a === 'object' && !('id' in a) ? Object.values(a) : [a])).flat().filter((a) => (a as Article)?.id === 'choose-a-plan'));
const lines = (text: string) => text.split(/","|<li>/);

describe('what the guides say about moving from Pro to Bandleader, and about two who pay', () => {
  it.each(Object.keys(guides))('Academy, %s', (lang) => {
    const text = choose(guides[lang]);
    const move = lines(text).filter((l) => /\bPro\b.*Bandleader.*(App Store|Google Play)/.test(l) && l.includes('App Store') && l.includes('Google Play'));
    expect(move, text.slice(0, 200)).toHaveLength(1);
    expect(lines(text).filter((l) => /Bandleader/.test(l) && /at once|subito|al momento|aussitôt|sofort|na hora/.test(l) && !l.includes('App Store'))).toEqual([]);
  });

  it.each(['en', 'it'])('handbook, %s', (lang) => {
    const page = BOOK[`/docs/handbook/${lang}/ch-plans.html`];
    const move = lines(page).filter((l) => /at once|subito/.test(l) && /Pro (to|a) Bandleader/.test(l));
    expect(move).toHaveLength(1);
    expect(move[0]).toContain('App Store');
    expect(move[0]).toContain('Google Play');
  });
});
