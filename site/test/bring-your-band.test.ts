/**
 * /bring-your-band/: a band sends its song list, we type it. The page takes
 * nothing in (no form, no upload), its email is written in the reader's
 * language, its address can be copied, and it names the app's buttons as the
 * app does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import appIt from '../../src/lib/i18n/locales/it';
import appEs from '../../src/lib/i18n/locales/es';
import { readFileSync } from 'fs';
import { initCopyAddress } from '../src/ui/copyAddress';
import { copyText } from '../src/ui/inAppBar';
import { localizeHref } from '../src/i18n/langs';
import { LIST_KEEP_DAYS } from '../src/content/guides/bringYourBand';

const REL = 'bring-your-band/index.html';
type L = 'en' | 'it' | 'es';
const LANGS: L[] = ['en', 'it', 'es'];
const page = (lang: L = 'en', rel = REL) => new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const mail = (doc: Document) => new URL(doc.querySelector('a[data-list-mail]')!.getAttribute('href')!);

describe('bring your band', () => {
  it('is a page of the site', () => {
    expect(Object.values(PAGES)).toContain(REL);
  });

  it('takes nothing in: no form, no field, no upload', () => {
    for (const lang of LANGS) expect(page(lang).querySelector('main form, main input, main textarea, main select'), lang).toBeNull();
  });

  it('the email: to us, with a subject and the three questions, in the language of the page', () => {
    const want: Record<L, [string, string[]]> = {
      en: ['Our song list', ['Band name:', 'What we use now:', 'Language we prefer:', 'Attach']],
      it: ['La nostra lista brani', ['Nome della band:', 'Cosa usiamo adesso:', 'Lingua che preferiamo:', 'Allega']],
      es: ['Nuestra lista de canciones', ['Nombre del grupo:', 'Qué usamos ahora:', 'Idioma que preferimos:', 'Adjunta']],
    };
    for (const lang of LANGS) {
      const url = mail(page(lang));
      expect([url.protocol, url.pathname], lang).toEqual(['mailto:', 'ciao@bandwith.fun']);
      expect(url.searchParams.get('subject'), lang).toBe(want[lang][0]);
      for (const part of want[lang][1]) expect(url.searchParams.get('body'), lang).toContain(part);
      // a mail app reads "+" as a plus, not as a space
      expect(url.search, lang).not.toContain('+');
    }
  });

  it('the address is written on the page, for people with no mail app', () => {
    for (const lang of LANGS) expect(text(page(lang).querySelector('[data-address]')), lang).toBe('ciao@bandwith.fun');
  });

  it('names the app’s buttons as the app does', () => {
    const labels = ['Repertoire', 'Songs', 'Options', 'Import song list'];
    for (const [lang, app] of [['en', null], ['it', appIt], ['es', appEs]] as const) {
      const step = text(page(lang).querySelector('#how'));
      for (const l of labels) expect(step, `${lang} ${l}`).toContain(app ? (app as Record<string, string>)[l] : l);
    }
  });

  it('four steps, what to send and what to keep, six questions, then how to start a band', () => {
    const doc = page();
    expect(doc.querySelectorAll('#how li')).toHaveLength(4);
    expect([...doc.querySelectorAll('#send h3')].map(text)).toEqual(['Send', 'Keep']);
    expect(doc.querySelectorAll('.faq__list details')).toHaveLength(6);
    expect(doc.querySelector('a.nextf')!.getAttribute('href')).toBe('/guides/how-to-start-a-band/');
  });

  it('says what runs on an iPhone: the app from the App Store', () => {
    const doc = page();
    expect(text(doc.querySelector('#questions'))).not.toContain('use the browser for now');
    expect(text(doc.querySelector('#questions [data-ios="live"]'))).toContain('App Store');
  });

  it('a Service in the structured data: free, ours; no article, no second FAQ', () => {
    for (const lang of LANGS) {
      const g = JSON.parse(page(lang).querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'] as Record<string, any>[];
      const service = g.find((n) => n['@type'] === 'Service')!;
      expect(service.offers.price, lang).toBe('0');
      expect(service.provider['@id']).toContain('#organization');
      expect(g.find((n) => n['@type'] === 'WebPage')!.mainEntity['@id']).toBe(service['@id']);
      expect(g.some((n) => ['Article', 'FAQPage'].includes(n['@type']))).toBe(false);
    }
  });

  it('is reached from the footer, the Songs page and the guide to starting a band, not from Home', () => {
    for (const lang of LANGS) {
      const to = `a[href="${lang === 'en' ? '' : `/${lang}`}/bring-your-band/"]`;
      expect(page(lang, 'pricing/index.html').querySelector(`footer ${to}`), lang).not.toBeNull();
      expect(page(lang, 'features/songs/index.html').querySelector(`main ${to}`), lang).not.toBeNull();
      expect(page(lang, 'guides/how-to-start-a-band/index.html').querySelector(`main ${to}`), lang).not.toBeNull();
      expect(page(lang, 'index.html').querySelector(`main ${to}`), lang).toBeNull();
    }
  });
});

describe('what we do with a list', () => {
  const POLICY = 'https://app.bandwith.fun/legal/privacy.html';
  const FILES: Record<L, string> = { en: 'privacy.html', it: 'privacy-it.html', es: 'privacy-es.html' };
  const policy = (lang: L) => new JSDOM(readFileSync(`public/legal/${FILES[lang]}`, 'utf8')).window.document;

  it('the page links to the privacy page’s paragraph, in its language', () => {
    for (const lang of LANGS) expect(page(lang).querySelector(`#yours a[href="${localizeHref(POLICY, lang)}#song-lists"]`), lang).not.toBeNull();
    expect(localizeHref(`${POLICY}#website`, 'it')).toBe('https://app.bandwith.fun/legal/privacy-it.html#website');
  });

  it('the privacy page says it in its three languages: who reads it, where it lands, how long it stays', () => {
    for (const lang of LANGS) {
      const h = policy(lang).getElementById('song-lists');
      expect(h, lang).not.toBeNull();
      const said = text(h!.nextElementSibling);
      for (const part of ['Claude', 'Anthropic', 'Gmail', 'Google', String(LIST_KEEP_DAYS)]) expect(said, `${lang} ${part}`).toContain(part);
    }
  });

  it('the page says the same number of days, and that an AI helps', () => {
    for (const lang of LANGS) {
      const said = text(page(lang).querySelector('#yours'));
      expect(said, lang).toContain(String(LIST_KEEP_DAYS));
      expect(said, lang).toMatch(lang === 'en' ? /AI assistant/ : lang === 'it' ? /assistente AI/ : /asistente de IA/);
    }
  });
});

describe('the footer’s two columns of BandWith’s own pages', () => {
  const columns = (lang: L) => [...page(lang, 'pricing/index.html').querySelectorAll('footer .ft1 > section')].slice(-2);

  it('free tools and guides apart, with their title in the language; nothing lost', () => {
    expect(LANGS.map((l) => text(columns(l)[0].querySelector('h2')))).toEqual(['Free tools and guides', 'Strumenti e guide gratis', 'Herramientas y guías gratis']);
    const [free, rest] = columns('en').map((c) => [...c.querySelectorAll('a')].map((a) => a.getAttribute('href')));
    expect(free).toEqual(['/stage-plot-maker/', '/setlist-maker/', '/templates/', '/guides/split-band-pay/', '/guides/how-many-songs-in-a-setlist/', '/guides/how-to-start-a-band/', '/guides/transpose-a-song/', '/sheet-music-app/', '/compare/', '/bring-your-band/']);
    expect(rest).toEqual(['/app/', '/free-tools/', '/guides/', '/band-management-app/', '/whats-new/', '/film/', '/pricing/', '/get/', '/faq/', 'https://app.bandwith.fun/academy/en/']);
  });
});

describe('copying the address', () => {
  const setup = () => {
    document.body.innerHTML = '<span data-address>ciao@bandwith.fun</span><button data-copy-address hidden></button><span role="status" data-copy-say></span>';
    initCopyAddress(document);
    return { button: document.querySelector('button')!, say: document.querySelector('[data-copy-say]')! };
  };
  beforeEach(() => vi.useRealTimers());

  it('the button shows once the script is there, copies, and says Copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { button, say } = setup();
    expect(button.hidden).toBe(false);
    button.click();
    await vi.waitFor(() => expect(say.textContent).toBe('Copied'));
    expect(writeText).toHaveBeenCalledWith('ciao@bandwith.fun');
  });

  it('the old way of copying gives the focus back to the button', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    document.execCommand = vi.fn().mockReturnValue(true);
    const { button } = setup();
    // a browser moves the focus to the field it selects in; jsdom doesn't by itself
    const select = vi.spyOn(HTMLTextAreaElement.prototype, 'select').mockImplementation(function (this: HTMLTextAreaElement) { this.focus(); });
    button.focus();
    expect(await copyText('ciao@bandwith.fun')).toBe(true);
    expect(document.activeElement).toBe(button);
    select.mockRestore();
  });

  it('a browser that refuses: says how to do it by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    document.execCommand = vi.fn().mockReturnValue(false);
    const { button, say } = setup();
    button.click();
    await vi.waitFor(() => expect(say.textContent).toBe('Select the address and copy it.'));
    expect(button.hidden).toBe(false);
  });
});
