import { describe, expect, it } from 'vitest';

// #677 (UX audit 12-15 W-4) renamed Home's "Quick Actions" to "Band tools",
// and its tiles to the hub's names. The Academy followed in the same PR; the
// handbook PDF must say the same (release coherence).
const HANDBOOK = import.meta.glob<string>(['/docs/handbook/en/*.html', '/docs/handbook/it/*.html'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const HOME = import.meta.glob<string>('/src/app/views/HomeView.tsx', { query: '?raw', import: 'default', eager: true });
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

describe('Handbook: Home’s Band tools', () => {
  const home = Object.values(HOME)[0];

  it('the app calls the section Band tools', () => {
    expect(home).toContain("t('Band tools')");
  });

  it.each([
    ['en', /quick actions/i],
    ['it', /quick actions|azioni rapide/i],
  ])('%s edition: no "Quick Actions" left', (lang, old) => {
    const left = Object.entries(HANDBOOK)
      .filter(([file]) => file.startsWith(`/docs/handbook/${lang}/`))
      .flatMap(([file, html]) => html.split('\n').filter((l) => old.test(l)).map((l) => `${file}: ${l.trim()}`));
    expect(left).toEqual([]);
  });

  it.each(['en', 'it'])('%s edition: the Home tiles table names the tiles as Home does', (lang) => {
    const basics = HANDBOOK[`/docs/handbook/${lang}/ch-basics.html`];
    const row = basics.split('\n').find((l) => l.includes('<td><b class="ui">Band tools</b></td>'));
    expect(row, 'the Band tools row of the Home table').toBeDefined();
    const labels = [...row!.matchAll(/<b class="ui">(.*?)<\/b>/g)].map((m) => decode(m[1])).slice(1);
    const missing = [...new Set(labels)].filter((l) => !home.includes(`t('${l}')`));
    expect(missing).toEqual([]);
  });
});
