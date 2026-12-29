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
    ['en', /quick actions|band assets &amp; workflows/i],
    ['it', /quick actions|azioni rapide|band assets &amp; workflows/i],
  ])('%s edition: no "Quick Actions" or "Band assets & workflows" left', (lang, old) => {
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

// Audit 12-17 (05 #3, #10): app lock is opt-in now. 2.0: a new gig is one page, with no steps.
describe('Handbook: app lock and the gig wizard', () => {
  const APP_LOCK = import.meta.glob<string>('/src/lib/appLock.ts', { query: '?raw', import: 'default', eager: true });
  const WIZARD = import.meta.glob<string>('/src/app/components/dashboard/CreateEventModal.tsx', { query: '?raw', import: 'default', eager: true });

  it.each(['en', 'it'])('%s edition: app lock is not described as on by default', (lang) => {
    const basics = HANDBOOK[`/docs/handbook/${lang}/ch-basics.html`];
    const at = basics.indexOf('id="art-app-lock"');
    const para = basics.slice(at, basics.indexOf('</p>', at));
    expect(para).not.toMatch(/on by default|attivo per impostazione predefinita/i);
    expect(para).toContain('Lock BandWith with Face ID?');
    expect(Object.values(APP_LOCK)[0]).toBeTruthy();
  });

  it.each(['en', 'it'])('%s edition: a new gig is one page, its rows named as in the app', (lang) => {
    const app = Object.values(WIZARD)[0];
    expect(app).toContain('data-testid="gig-one-page"');
    const gigs = HANDBOOK[`/docs/handbook/${lang}/ch-gigs.html`];
    const at = gigs.indexOf('id="art-create-a-gig"');
    const section = gigs.slice(at, gigs.indexOf('<h3', at + 10));
    expect(section).not.toMatch(/Step \d|Passo \d|four steps|quattro passi/);
    for (const row of ['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who plays', 'For the band', 'Client', 'Kind of gig', 'Load-in and soundcheck', 'Setlist', 'To-dos', 'What this gig needs', 'Create gig']) {
      expect(app, row).toContain(`'${row}'`);
      expect(section, row).toContain(`<b class="ui">${row.replace(/&/g, '&amp;')}</b>`);
    }
    expect(section).toContain('<b class="ui">Repeats every week</b>');
  });
});
