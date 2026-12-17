/**
 * Codex audit 12-17 (05 #1): the handbook still said deleting a direct chat
 * erases every message for both people. Since 252 / #634 it only takes the
 * chat off your own list; the English heading also has to be the Academy's
 * article title (docs/handbook/build.py checks it when the PDF is built).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import together from '../academy/content/together';

const section = (lang: 'en' | 'it') => {
  const html = readFileSync(`docs/handbook/${lang}/ch-together.html`, 'utf8');
  const start = html.indexOf('id="art-delete-a-chat"');
  return html.slice(start, html.indexOf('<h2', start));
};

describe('handbook: removing a chat', () => {
  it('never promises to erase the other person\'s messages', () => {
    expect(section('en')).not.toMatch(/for both people|Every message/);
    for (const lang of ['en', 'it'] as const) expect(readFileSync(`docs/handbook/${lang}/ch-together.html`, 'utf8')).not.toMatch(/erased for both people|per entrambi\./);
    expect(section('it')).not.toMatch(/per entrambe|Tutti i messaggi, per/);
    expect(section('en')).toMatch(/Everyone else keeps every message/);
    expect(section('it')).toMatch(/Tutti gli altri tengono ogni messaggio/);
  });

  it('the English heading is the Academy title', () => {
    const art = together.articles.find((a: { id: string }) => a.id === 'delete-a-chat');
    const h = section('en').match(/^id="art-delete-a-chat"[^>]*>([^<]*)</)?.[1];
    expect(h).toBe(art?.title);
  });
});
