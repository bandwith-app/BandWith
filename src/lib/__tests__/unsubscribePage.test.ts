/** /unsubscribe.html (065) in the reader's language: the link's (`l`), else the browser's. What it sends never changes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HTML from '../../../unsubscribe.html?raw';

const USER = '11111111-1111-4111-8111-111111111111';
const SIG = 'a'.repeat(64);
const locales = import.meta.glob<{ default: Record<string, string> }>('../i18n/locales/{it,es,fr,de,pt}.ts', { eager: true });

const open = async (query: string, browser: string[]) => {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(browser);
  window.history.replaceState({}, '', `/unsubscribe.html${query}`);
  document.body.innerHTML = HTML.slice(HTML.indexOf('<main'), HTML.indexOf('</main>') + 7);
  await import('../../unsubscribe');
};
const shown = () => [...document.querySelectorAll<HTMLElement>('main > section')].filter((s) => !s.hidden);

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => new Response('true', { status: 200 }))));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the unsubscribe page speaks the reader’s language', () => {
  it.each([
    ['en', 'Unsubscribe?', 'Open BandWith'],
    ['it', 'Annullare l’iscrizione?', 'Apri BandWith'],
    ['es', '¿Darte de baja?', 'Abrir BandWith'],
    ['fr', 'Te désabonner ?', 'Ouvrir BandWith'],
    ['de', 'Abbestellen?', 'BandWith öffnen'],
    ['pt', 'Quer se descadastrar?', 'Abrir o BandWith'],
  ])('%s, from the browser; every word of it', async (lang, title, openWords) => {
    await open(`?u=${USER}&s=${SIG}`, [`${lang}-XX`, 'en']);
    expect(document.documentElement.lang).toBe(lang);
    expect(shown().map((s) => s.querySelector('h1')?.textContent)).toEqual([title]);
    expect([...document.querySelectorAll('a.btn')].map((a) => a.textContent)).toEqual([openWords, openWords]);
    // The buttons keep their icon.
    expect(document.querySelectorAll('.btn > svg')).toHaveLength(3);
    // The names of the app's own places, as the app says them.
    if (lang === 'en') return;
    const app = Object.entries(locales).find(([k]) => k.endsWith(`/${lang}.ts`))![1].default;
    const text = document.querySelector('#done')!.textContent!;
    for (const place of ['Notifications', 'Settings']) expect(text).toContain(app[place]);
    expect(document.querySelector('#ask .kicker')?.textContent).toContain(app['Product news']);
    const english = HTML.replace(/<svg.*?<\/svg>/g, '');
    for (const el of document.querySelectorAll('main h1, main p')) expect(english, el.textContent!).not.toContain(el.textContent!);
  });

  it('the link’s language goes first; one the page doesn’t have is English', async () => {
    await open(`?u=${USER}&s=${SIG}&l=de`, ['it-IT']);
    expect(document.documentElement.lang).toBe('de');
    await open(`?u=${USER}&s=${SIG}`, ['ja-JP']);
    expect(document.documentElement.lang).toBe('en');
    expect(shown()[0].querySelector('h1')?.textContent).toBe('Unsubscribe?');
  });

  it('what is sent is what was sent before: the user and the signature, nothing else', async () => {
    await open(`?u=${USER}&s=${SIG}&l=it`, ['it-IT']);
    (document.getElementById('confirm') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(shown().map((s) => s.id)).toEqual(['done']));
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://example.test/rest/v1/rpc/bw_email_unsubscribe');
    expect(JSON.parse(String(init?.body))).toEqual({ p_user: USER, p_sig: SIG });
  });

  it('a link that is not one says so, in the same language', async () => {
    await open('?u=nope', ['es-ES']);
    expect(shown().map((s) => s.querySelector('h1')?.textContent)).toEqual(['Este enlace no funciona.']);
  });
});
