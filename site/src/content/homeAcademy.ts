/**
 * "Stuck? Ask the Academy." on Home: how many articles the Academy has, four
 * popular ones, and the small search index the box loads when it gets focus
 * (written next to the pages by vite.config.ts: /academy-index-<lang>.js, the
 * titles, areas, key words and summaries in that language, no article text).
 * Build time only (node): it reads the Academy's own content.
 */
import { SOURCE } from '../../../academy/content/source';
import { localize } from '../../../academy/content/localize';
import itTexts from '../../../academy/content/i18n/it/index';
import esTexts from '../../../academy/content/i18n/es/index';
import type { AreaModule, AreaText } from '../../../academy/content/types';
import { academyArticle } from './site';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const articles = (mods: AreaModule[]) => mods.flatMap((m) => m.articles.map((a) => ({ ...a, area: m.area.title })));
export const ACADEMY_COUNT = articles(SOURCE).length;

/** Popular questions: inviting members, a quote, finding a sub, playing without signal. */
const POPULAR = [/invite/i, /quote/i, /find a (sub|deputy)/i, /offline|signal/i];
export function popularArticles() {
  const all = articles(SOURCE);
  return POPULAR.map((re) => all.find((a) => re.test(a.title))).filter((a): a is NonNullable<typeof a> => !!a);
}

export function homeAcademy() {
  return `<p class="lead">${ACADEMY_COUNT} short articles with the real screens, for admins, members and subs.</p>` +
    `<ul class="pop">${popularArticles().map((a) => `<li><a href="${academyArticle(a.id)}">${esc(a.title)}</a></li>`).join('')}</ul>`;
}

const TEXTS: Record<'it' | 'es', AreaText[]> = { it: itTexts, es: esTexts };

/** window.ACAD for the search box: [id, title, area, key words, summary] per article. */
export function academyIndex(lang: 'en' | 'it' | 'es') {
  const mods = lang === 'en' ? SOURCE : SOURCE.map((m) => localize(m, TEXTS[lang].find((t) => t.area.id === m.area.id)));
  const rows = articles(mods).map((a) => [a.id, a.title, a.area, (a.keywords ?? []).join(' '), a.summary]);
  return 'window.ACAD=' + JSON.stringify(rows).replace(/</g, '\\u003c') + ';\n';
}
