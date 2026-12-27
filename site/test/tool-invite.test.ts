// @vitest-environment jsdom
/**
 * From the free tools to the app (ui/maker/invite.ts): the card that comes once you have your file or your copy, the
 * strip over a sheet that came from somebody else's link, what each promises, what sends them away and for how long,
 * and the two events, which hold no word anybody typed. The setlist stays behind here (SETLIST_HANDOFF_LIVE off):
 * with it on, as it is since 2.0, tool-handoff.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { SAME } from '../src/i18n/same';
import { makeTranslator } from '../src/i18n/translate';
import { LIMITS } from '../src/content/limits';
import { SIGNUP_SPOTS, signupUrl, type Tool } from '../src/content/site';
import { showConsent } from '../src/ui/consent';
import { ASKS, HANDOFF, door, quietKey } from '../src/ui/maker/invite';
import { initPaper } from '../src/ui/paper';
import { paperHtml } from '../src/ui/paper/view';
import { initPlotMaker } from '../src/ui/plotMaker';
import * as P from '../src/ui/plotMaker/model';
import { makerHtml as plotHtml } from '../src/ui/plotMaker/view';
import { initSetlistMaker } from '../src/ui/setlistMaker';
import * as L from '../src/ui/setlistMaker/model';
import { makerHtml as listHtml } from '../src/ui/setlistMaker/view';

vi.mock('../src/ui/maker/files', async (real) => ({ ...(await real<object>()), pdfOf: () => Promise.resolve(new Blob(['x'])), give: () => {} }));
vi.mock('../src/content/site', async (real) => ({ ...(await real<object>()), SETLIST_HANDOFF_LIVE: false }));
vi.mock('../src/ui/maker/paint', () => ({ paint: () => ({}), blobOf: () => Promise.resolve(new Blob(['x'])) }));

type Win = { __bwSetlist?: string; __bwPlot?: string; gtag?: unknown };
const win = window as unknown as Win;
const en = (s: string) => s, text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const list = (band = '') => ({ ...L.fromTemplate('original', en), band }), plot = (band = '') => ({ ...P.fromTemplate('rock4', en, false), band });
const TOOLS: Tool[] = ['setlist', 'stage-plot', 'rider', 'contract', 'invoice'];

const start = (tool: Tool) => {
  document.body.innerHTML = tool === 'setlist' ? listHtml(list(), en) : tool === 'stage-plot' ? plotHtml(plot(), en) : `<div data-paper="${tool}">${paperHtml(tool, en, 'en')}</div>`;
  const root = document.body.firstElementChild as HTMLElement;
  if (tool === 'setlist') initSetlistMaker(root); else if (tool === 'stage-plot') initPlotMaker(root); else initPaper(root);
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const press = async (q: string) => { const b = $(q); b.focus(); b.click(); await vi.advanceTimersByTimeAsync(50); };
  const type = (q: string, v: string) => { const f = $<HTMLInputElement>(q); f.focus(); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
  return { root, $, press, type, card: () => $('[data-next]'), strip: () => $('[data-shared]'), heard: () => $('[data-next-said]').textContent, said: () => $('[data-say]').textContent };
};
let gtag: ReturnType<typeof vi.fn>;
const events = (name: RegExp = /^tool_/) => gtag.mock.calls.filter((c) => c[0] === 'event' && name.test(c[1] as string)).map((c) => [c[1], (c[2] as { tool: string }).tool, (c[2] as { spot: string }).spot]);

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear(); sessionStorage.clear();
  globalThis.CSS ??= {} as typeof CSS;
  CSS.escape ??= (x: string) => x;
  delete win.__bwSetlist; delete win.__bwPlot;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(() => Promise.resolve()), write: vi.fn(() => Promise.resolve()) }, configurable: true });
  vi.stubGlobal('ClipboardItem', class { constructor(public x: unknown) {} });
  gtag = vi.fn(); win.gtag = gtag;
  // An event counts once a page: each test is a page of its own.
  const { newPageView } = await import('../src/core/track'); newPageView();
});
afterEach(() => { vi.useRealTimers(); delete win.gtag; document.documentElement.removeAttribute('data-consent'); vi.restoreAllMocks(); });

const WAYS: Record<Tool, string[]> = {
  setlist: ['[data-pdf]', '[data-band]', '[data-link]', '[data-text]', '[data-table]'],
  'stage-plot': ['[data-pdf]', '[data-png]', '[data-link]'],
  rider: ['[data-pdf]', '[data-copy]'], contract: ['[data-pdf]', '[data-copy]'], invoice: ['[data-pdf]', '[data-copy]'],
};

describe('the card once you have it', () => {
  for (const tool of TOOLS) {
    it(`${tool}: after every file and every copy, not before; its own words, its own source`, async () => {
      for (const way of WAYS[tool]) {
        const p = start(tool);
        expect([p.card().hidden, text(p.card())], way).toEqual([true, '']);
        await p.press(way);
        const a = ASKS[`${tool}:done`];
        expect([p.card().hidden, text(p.$('[data-next] h3')), text(p.$('[data-next] p'))], way).toEqual([false, a.title, a.text]);
        const go = p.card().querySelectorAll('a:not(.viaweb)');
        expect([go.length, go[0].getAttribute('href'), text(go[0]), go[0].hasAttribute('data-web-cta')]).toEqual([1, signupUrl(`tool-${tool}`), 'Start free', true]);
        expect(text(p.$('[data-next-no=done]'))).toBe('No thanks');
        expect(text(p.$('[data-next] small'))).toBe(a.plan ?? '');
        expect(p.said(), way).not.toBe('');
      }
    });
  }
  it('sits in the page right after the sheet, never in the bottom bar', () => {
    expect(start('setlist').card().previousElementSibling!.matches('.sl-sheet')).toBe(true);
    expect(start('stage-plot').card().previousElementSibling!.matches('.pm-au')).toBe(true);
    for (const id of ['rider', 'contract', 'invoice'] as const) expect(start(id).card().previousElementSibling!.matches('[data-note]')).toBe(true);
    for (const tool of TOOLS) expect(start(tool).card().closest('.pm-dock')).toBeNull();
  });
  it('not for a blank PDF, nor a copy the browser refused, nor a list with no songs', async () => {
    const p = start('setlist');
    await p.press('[data-blank]');
    expect([p.card().hidden, p.said()]).toEqual([true, 'PDF ready, on one page.']);
    await p.press('[data-t=blank]'); await p.press('[data-pdf]');
    expect(p.card().hidden).toBe(true);
    for (const id of ['rider', 'contract', 'invoice'] as const) { const q = start(id); await q.press('[data-blank]'); expect([id, q.card().hidden]).toEqual([id, true]); }
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const r = start('stage-plot');
    await r.press('[data-link]');
    expect([r.card().hidden, r.said()]).toEqual([true, 'Copy the link from here:']);
  });
  it('not when there is nothing in it: an empty form, an empty stage; one word is enough', async () => {
    for (const id of ['rider', 'contract', 'invoice'] as const) {
      const q = start(id);
      await q.press('[data-pdf]'); await q.press('[data-empty]'); await q.press('[data-pdf]');
      expect([id, q.card().hidden, q.said()]).toEqual([id, true, expect.stringMatching(/^PDF ready/)]);
      await q.press('[data-copy]'); expect([id, q.card().hidden]).toEqual([id, true]);
      q.type('[data-k]', 'Late Trains'); await q.press('[data-pdf]');
      expect([id, q.card().hidden]).toEqual([id, false]);
    }
    const p = start('stage-plot');
    await p.press('[data-t=blank]'); await p.press('[data-pdf]'); expect(p.card().hidden).toBe(true);
    await p.press('[data-add]'); await p.press('[data-pdf]'); expect(p.card().hidden).toBe(false);
  });
  it('nor after a copy the browser refused in the templates; one that was there goes when a copy has blank totals', async () => {
    const p = start('invoice');
    await p.press('[data-pdf]'); expect(p.card().hidden).toBe(false);
    p.type('[data-k="items.0.price"]', 'lots'); await p.press('[data-copy]');
    expect([p.card().hidden, p.said()]).toEqual([true, expect.stringMatching(/^Copied, but/)]);
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    for (const id of ['rider', 'contract', 'invoice'] as const) { const q = start(id); await q.press('[data-copy]'); expect([id, q.card().hidden, q.said()]).toEqual([id, true, expect.stringMatching(/doesn’t let the page copy/)]); }
  });
  it('not while the totals are blank and a field needs fixing: one that was there goes, and comes back once it is right', async () => {
    const p = start('invoice');
    p.type('[data-k="items.0.price"]', 'lots');
    for (const way of ['[data-pdf]', '[data-copy]']) { await p.press(way); expect([p.card().hidden, p.said()]).toEqual([true, expect.stringMatching(/blank\. To fix/)]); }
    p.type('[data-k="items.0.price"]', '2,400'); await p.press('[data-pdf]');
    expect(p.card().hidden).toBe(false);
    p.type('[data-k="items.0.price"]', 'lots'); await p.press('[data-pdf]');
    expect(p.card().hidden).toBe(true);
  });
  it('the word about the file first, then the card is read out, once; the keyboard stays on the button', async () => {
    const p = start('setlist'), a = ASKS['setlist:done'];
    await p.press('[data-pdf]');
    expect([p.said(), p.heard(), document.activeElement]).toEqual([expect.stringMatching(/^PDF ready/), '', p.$('[data-pdf]')]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(p.heard()).toBe(`${a.title} ${a.text}`);
    expect(p.$('[data-next-said]').getAttribute('role')).toBe('status');
    await vi.advanceTimersByTimeAsync(20000);
    await p.press('[data-pdf]'); await vi.advanceTimersByTimeAsync(3000);
    expect([p.heard(), p.root.querySelectorAll('[data-next] a:not(.viaweb)')]).toEqual(['', expect.objectContaining({ length: 1 })]);
  });
  it('No thanks: gone for 30 days on that tool only, and the keyboard goes back to the button pressed', async () => {
    const p = start('setlist');
    await p.press('[data-text]'); await p.press('[data-next-no=done]');
    expect([p.card().hidden, document.activeElement]).toEqual([true, p.$('[data-text]')]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(p.heard()).toBe('');
    await p.press('[data-pdf]');
    expect(p.card().hidden).toBe(true);
    const again = async (tool: Tool) => { const q = start(tool); await q.press('[data-pdf]'); return !q.card().hidden; };
    expect([await again('setlist'), await again('stage-plot')]).toEqual([false, true]);
    vi.setSystemTime(Date.now() + 29 * 864e5); expect(await again('setlist')).toBe(false);
    vi.setSystemTime(Date.now() + 2 * 864e5); expect(await again('setlist')).toBe(true);
  });
  it('No thanks in a browser that keeps nothing: gone for this visit, and nothing breaks', async () => {
    const real = localStorage;
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); }, clear: () => {} });
    try {
      for (const tool of TOOLS) {
        const p = start(tool);
        await p.press('[data-pdf]'); expect([tool, p.card().hidden]).toEqual([tool, false]);
        await p.press('[data-next-no=done]'); await p.press('[data-pdf]'); expect([tool, p.card().hidden]).toEqual([tool, true]);
      }
    } finally { vi.stubGlobal('localStorage', real); }
  });
  it('coming in over what is on the screen, it leaves the page where it was; lower down, it moves nothing', async () => {
    const p = start('stage-plot'), field = p.$('[data-f=notes]'), by = vi.fn();
    vi.stubGlobal('scrollBy', by);
    /** The card is 200 px tall; the field was at 300, and the tool goes on under the screen. */
    p.root.getBoundingClientRect = () => ({ bottom: 5000 }) as DOMRect;
    const at = (cardTop: number) => {
      p.card().getBoundingClientRect = () => ({ top: cardTop, bottom: cardTop + 200 }) as DOMRect;
      field.getBoundingClientRect = () => { const top = 300 + (!p.card().hidden && cardTop < 300 ? 200 : 0); return { top, bottom: top + 40 } as DOMRect; };
    };
    document.elementFromPoint = () => field;
    at(-900); await p.press('[data-pdf]');
    expect(by).toHaveBeenCalledWith({ top: 200, behavior: 'instant' });
    // On the screen, above the middle: it is there to be seen, so nothing jumps.
    by.mockClear(); p.card().hidden = true; at(120); await p.press('[data-png]');
    expect([p.card().hidden, by.mock.calls]).toEqual([false, []]);
    // At the end of the tool the bar rests in the page: it doesn't go down from under the finger, and the card is right over it.
    by.mockClear(); p.card().hidden = true;
    const end = () => ({ bottom: p.card().hidden ? 700 : 900 }) as DOMRect;
    p.root.getBoundingClientRect = end; p.$('.pm-dock').getBoundingClientRect = end;
    at(650); await p.press('[data-pdf]');
    expect(by).toHaveBeenCalledWith({ top: 200, behavior: 'instant' });
    // A button in the page, under the finger: that one stays where it is.
    const q = start('setlist'), b = q.$('[data-text]');
    b.getBoundingClientRect = () => { const top = q.card().hidden ? 400 : 600; return { top, bottom: top + 44 } as DOMRect; };
    await q.press('[data-text]');
    expect(by).toHaveBeenCalledWith({ top: 200, behavior: 'instant' });
    document.elementFromPoint = undefined as never;
  });
});

describe('the card came where nobody is looking: the bubble over the bar leads to it', () => {
  /** Where things are on a phone: the header down to 74, the bar from 712, the card at `y`. */
  let y = 0, field: [number, number] | null = null, bubble: [number, number] = [610, 94];
  const on = (reduced: boolean) => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && /reduce/.test(q) }));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const r = (top: number, h: number) => ({ top, bottom: top + h, height: h, left: 0, right: 300, width: 300 }) as DOMRect;
      if (this.matches('.nav')) return r(8, 66);
      if (this.matches('.pm-dock')) return r(712, 58);
      if (this.matches('[data-say]')) return r(bubble[0] + Number(/-?[\d.]+(?=px$)/.exec((this as HTMLElement).style.translate)?.[0] ?? 0), bubble[1]);
      if (this.matches('[data-next]')) return r(y, 200);
      if (this.matches('[data-next] h3')) return r(y + 18, 26);
      if (this.matches('[data-next]>div,[data-next]>div *')) return r(y + 130, 44);
      if (this.matches('input,textarea') && field) return r(...field);
      return r(5000, 40);
    });
  };
  const open = (tool: Tool, at: number, reduced = false) => { vi.mocked(Element.prototype.getBoundingClientRect).mockRestore?.(); y = at; field = null; bubble = [610, 94]; on(reduced); const p = start(tool); document.body.insertAdjacentHTML('afterbegin', '<header class="nav"></header>'); return p; };
  const see = (p: { root: HTMLElement }) => p.root.querySelector<HTMLElement>('[data-say] [data-next-see]');
  const frame = () => vi.advanceTimersByTimeAsync(50);

  for (const tool of TOOLS) {
    it(`${tool}: the message first, then one button to the card; nothing moves until it is pressed`, async () => {
      const scroll = vi.fn(), by = vi.fn(); vi.stubGlobal('scrollBy', by); Element.prototype.scrollIntoView = scroll;
      for (const [at, reduced] of [[-900, false], [1400, true]] as const) {
        const p = open(tool, at, reduced), words = ASKS[`${tool}:done`].see;
        await p.press('[data-pdf]');
        expect([p.card().hidden, text(see(p)), document.activeElement]).toEqual([false, words, p.$('[data-pdf]')]);
        expect([p.said()!.startsWith('PDF ready'), p.$('[data-say]').lastElementChild]).toEqual([true, see(p)]);
        expect([scroll.mock.calls, by.mock.calls]).toEqual([[], []]);
        see(p)!.focus(); see(p)!.click();
        expect(scroll.mock.contexts[0]).toBe(p.card());
        expect(scroll.mock.calls).toEqual([[{ block: 'center', behavior: reduced ? 'instant' : 'smooth' }]]);
        expect([document.activeElement, p.said()]).toEqual([p.$('[data-next] h3'), '']);
        scroll.mockClear();
      }
    });
  }
  it('less room than the card needs (a phone on its side): the page goes to its title, not to its middle', async () => {
    const scroll = vi.fn(); Element.prototype.scrollIntoView = scroll;
    const p = open('setlist', -900); await p.press('[data-pdf]');
    p.$('.pm-dock').getBoundingClientRect = () => ({ top: 174, bottom: 232, height: 58, left: 0, right: 300, width: 300 }) as DOMRect;
    see(p)!.click();
    expect(scroll.mock.calls).toEqual([[{ block: 'start', behavior: 'smooth' }]]);
  });
  it('no button when the card is on the screen; there is one when the bar or the header hides it', async () => {
    for (const [at, hidden] of [[300, false], [74, false], [500, false], [560, true], [40, true]] as const) {
      const p = open('setlist', at); await p.press('[data-pdf]');
      expect([at, !!see(p)]).toEqual([at, hidden]);
    }
  });
  it('after a copy too, and not after No thanks, a blank PDF or totals to fix', async () => {
    for (const way of ['[data-link]', '[data-text]', '[data-table]', '[data-band]']) { const p = open('setlist', -900); await p.press(way); expect([way, !!see(p)]).toEqual([way, true]); }
    const p = open('invoice', -900);
    await p.press('[data-blank]'); expect(see(p)).toBeNull();
    p.type('[data-k="items.0.price"]', 'lots'); await p.press('[data-pdf]'); expect(see(p)).toBeNull();
    p.type('[data-k="items.0.price"]', '9'); await p.press('[data-copy]'); expect(see(p)).not.toBeNull();
    await p.press('[data-next-no=done]'); await p.press('[data-pdf]');
    expect([see(p), p.said()]).toEqual([null, expect.stringMatching(/^PDF ready/)]);
  });
  it('stays 12 seconds, 8 without the button; longer while the keyboard or the mouse is on it', async () => {
    for (const tool of ['setlist', 'invoice'] as const) {
      const q = open(tool, 300); await q.press('[data-pdf]');
      await vi.advanceTimersByTimeAsync(7800); expect(q.said()).not.toBe('');
      await vi.advanceTimersByTimeAsync(400); expect(q.said()).toBe('');
      let p = open(tool, -900); await p.press('[data-pdf]');
      await vi.advanceTimersByTimeAsync(11800); expect(see(p)).not.toBeNull();
      await vi.advanceTimersByTimeAsync(400); expect(p.said()).toBe('');
      p = open(tool, -900); await p.press('[data-pdf]'); see(p)!.focus();
      await vi.advanceTimersByTimeAsync(40000); expect(see(p)).not.toBeNull();
      see(p)!.blur(); await vi.advanceTimersByTimeAsync(3000); expect(p.said()).toBe('');
      p = open(tool, -900); await p.press('[data-pdf]');
      const mouse = (type: string) => p.$('[data-say]').dispatchEvent(Object.assign(new Event(type), { pointerType: 'mouse' }));
      mouse('pointerenter'); await vi.advanceTimersByTimeAsync(40000); expect(see(p)).not.toBeNull();
      mouse('pointerleave'); await vi.advanceTimersByTimeAsync(3000); expect(p.said()).toBe('');
    }
  });
  it('goes with the next thing you do: another button takes all of it, a field only the way to the card', async () => {
    const buttons: [Tool, string][] = [['setlist', '[data-flag=notes]'], ['stage-plot', '[data-add]'], ['rider', '[data-add]']];
    for (const [tool, q] of buttons) { const p = open(tool, -900); await p.press('[data-pdf]'); expect(see(p)).not.toBeNull(); await p.press(q); expect(see(p)).toBeNull(); expect(p.said()).not.toMatch(/PDF/); }
    const fields: [Tool, (p: ReturnType<typeof start>) => unknown][] = [
      ['setlist', (p) => p.$('[data-f=band]').focus()], ['rider', (p) => p.$('[data-k]').focus()], ['setlist', (p) => p.$('[data-f=event]').dispatchEvent(new Event('input', { bubbles: true }))],
    ];
    for (const [tool, act] of fields) {
      const p = open(tool, -900); await p.press('[data-pdf]'); const all = p.said()!, words = ASKS[`${tool}:done`].see!;
      expect(all.endsWith(` ${words}`)).toBe(true);
      await vi.advanceTimersByTimeAsync(5000); act(p);
      // What was said about the file keeps the time it has without the button.
      expect([see(p), p.said()]).toEqual([null, all.slice(0, -words.length - 1)]);
      await vi.advanceTimersByTimeAsync(2800); expect(p.said()).toMatch(/^PDF ready/);
      await vi.advanceTimersByTimeAsync(400); expect(p.said()).toBe('');
      const q = open(tool, -900); await q.press('[data-pdf]'); await vi.advanceTimersByTimeAsync(9000); act(q); expect(q.said()).toBe('');
    }
    // What is still empty, said while you go and fill it in.
    const p = open('contract', -900); p.type('[data-k=client]', ''); await p.press('[data-pdf]');
    expect([!!see(p), p.said()]).toEqual([true, expect.stringMatching(/^PDF ready\. Still empty: /)]);
    p.$('[data-k=client]').focus(); expect([see(p), p.said()]).toEqual([null, expect.stringMatching(/^PDF ready\. Still empty: /)]);
  });
  it('comes right after Download with Tab, and is said once with the message', async () => {
    for (const tool of TOOLS) {
      const p = open(tool, -900); await p.press('[data-pdf]');
      const keys = [...p.root.querySelectorAll<HTMLElement>('button:not([disabled]),a,input,textarea,select,[tabindex="0"]')];
      expect([tool, keys[keys.indexOf(p.$('[data-pdf]')) + 1]]).toEqual([tool, see(p)]);
      await vi.advanceTimersByTimeAsync(3000);
      const live = [...p.root.querySelectorAll('[role=status]')].map((x) => x.textContent).join(' ');
      expect([tool, live.split(ASKS[`${tool}:done`].see!).length - 1, p.heard()]).toEqual([tool, 1, '']);
    }
  });
  it('never on the card’s title or buttons: beside them, over the card, or heard and not seen', async () => {
    const hits = (p: ReturnType<typeof start>) => { const b = p.$('[data-say]').getBoundingClientRect(); return ['[data-next] h3', '[data-next]>div'].some((q) => { const x = p.$(q).getBoundingClientRect(); return x.top < b.bottom && x.bottom > b.top; }); };
    // The card on the screen with its buttons where the message goes; then the message with its own button, over a card whose buttons are under the bar.
    for (const [at, way] of [[500, false], [560, true], [600, true]] as const) {
      const p = open('stage-plot', at); await p.press('[data-pdf]');
      expect([at, !!see(p), hits(p), p.$('[data-say]').classList.contains('vh'), p.$('[data-say]').getBoundingClientRect().bottom]).toEqual([at, way, false, false, at - 8]);
      // The page goes on under it.
      y = bubble[0] - 130 - 100; dispatchEvent(new Event('scroll')); await frame(); expect(hits(p)).toBe(false);
    }
    const p = open('rider', 150); bubble = [240, 94]; await p.press('[data-pdf]');
    expect([p.$('[data-say]').classList.contains('vh'), p.said()]).toEqual([true, expect.stringMatching(/^PDF ready/)]);
    y = -900; dispatchEvent(new Event('scroll')); await frame();
    expect(p.$('[data-say]').classList.contains('vh')).toBe(false);
  });
  it('the cookie question first: with it open nothing counts as seen and the way there waits for the answer', async () => {
    const answer = async (x: 'accept' | 'reject') => { document.querySelector<HTMLElement>(`[data-consent-banner] [data-consent=${x}]`)!.click(); await vi.advanceTimersByTimeAsync(1000); };
    let p = open('setlist', -900); showConsent();
    await p.press('[data-pdf]');
    expect([p.card().hidden, see(p), p.said()]).toEqual([false, null, 'PDF ready, on one page.']);
    await vi.advanceTimersByTimeAsync(9000); expect(p.said()).toBe('');
    await answer('accept');
    expect([text(see(p)), p.said()]).toEqual([ASKS['setlist:done'].see, `PDF ready, on one page. ${ASKS['setlist:done'].see}`]);
    expect(events()).toEqual([['tool_cta_show', 'setlist', 'bubble']]);
    // It came up over the button: that waits too.
    p = open('setlist', -900); await p.press('[data-pdf]'); showConsent(); expect(see(p)).toBeNull(); await answer('reject'); expect(see(p)).not.toBeNull();
    // However late it came up, with the words about the file.
    p = open('setlist', -900); await p.press('[data-pdf]'); await vi.advanceTimersByTimeAsync(10000); showConsent(); await answer('reject');
    expect(p.said()).toBe(`PDF ready, on one page. ${ASKS['setlist:done'].see}`);
    // Something else was done meanwhile: nobody asked for it any more.
    p = open('setlist', -900); showConsent(); await p.press('[data-pdf]'); await p.press('[data-flag=notes]'); await answer('reject'); expect(see(p)).toBeNull();
    // The card on the screen, seen once the answer is in.
    const { newPageView } = await import('../src/core/track'); newPageView(); gtag.mockClear();
    p = open('setlist', 300); showConsent(); await p.press('[data-pdf]'); dispatchEvent(new Event('scroll')); await frame();
    expect(events()).toEqual([]);
    await answer('accept');
    expect([see(p), events()]).toEqual([null, [['tool_cta_show', 'setlist', 'done']]]);
    await vi.advanceTimersByTimeAsync(2000); expect(p.heard()).toBe(`${ASKS['setlist:done'].title} ${ASKS['setlist:done'].text}`);
  });
  it('beside the buttons when there is room: a wide card has its buttons on one side only', async () => {
    const p = open('rider', 500); await p.press('[data-pdf]');
    const all = Element.prototype.getBoundingClientRect, box = p.$('[data-say]');
    // 800 px wide: the row of buttons is as wide as the card, the buttons themselves end at 250.
    vi.mocked(all).mockImplementation(function (this: Element) {
      const r = (top: number, h: number, left: number, width: number) => ({ top, bottom: top + h, height: h, left, right: left + width, width }) as DOMRect;
      if (this === box) return r(610, 94, box.style.left === 'auto' ? 600 : 0, 200);
      if (this.matches('[data-next]>div')) return r(630, 44, 0, 800);
      if (this.matches('[data-next]>div *')) return r(630, 44, this.matches('a') ? 0 : 130, 120);
      return r(this.matches('[data-next] h3') ? 518 : this.matches('.pm-dock') ? 712 : this.matches('.nav') ? 8 : 500, 26, 0, 300);
    });
    dispatchEvent(new Event('resize')); await frame();
    expect([box.style.right, box.style.translate, box.classList.contains('vh')]).toEqual(['0px', '', false]);
  });
  it('a field to copy from, in the message, never goes out of sight', async () => {
    const p = open('setlist', 150); bubble = [240, 94]; await p.press('[data-pdf]');
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await p.press('[data-link]');
    expect([document.activeElement, p.$('[data-say]').classList.contains('vh')]).toEqual([p.$('[data-say] input'), false]);
    dispatchEvent(new Event('scroll')); await frame(); expect(p.$('[data-say]').classList.contains('vh')).toBe(false);
  });
  it('a card with something over it has not been seen', async () => {
    document.documentElement.setAttribute('data-consent', 'granted');
    const p = open('setlist', 300), over = document.body.appendChild(document.createElement('aside'));
    document.elementFromPoint = () => over;
    try {
      await p.press('[data-pdf]'); expect(events()).toEqual([['tool_cta_show', 'setlist', 'bubble']]);
      document.elementFromPoint = (_x: number, at: number) => (at < y + 100 ? p.$('[data-next] h3') : p.$('[data-next] a'));
      dispatchEvent(new Event('scroll')); await frame(); expect(events()).toHaveLength(1); // a button is still under it
      document.elementFromPoint = undefined as never;
      dispatchEvent(new Event('scroll')); await frame(); expect(events()).toHaveLength(2);
    } finally { document.elementFromPoint = undefined as never; }
  });
  /** The column beside the form: `height` is all that is in it, the screen has 768 px, the header line is at 84 and the bar takes 88: 590 are left for it. */
  const beside = (tool: Tool, height: () => number) => {
    const p = open(tool, -900), side = p.$(tool === 'setlist' ? '.sl-r' : '.pp-side'), dock = p.$('.pm-dock');
    side.style.cssText = 'position:sticky;top:84px'; dock.style.bottom = '10px';
    Object.defineProperty(side, 'scrollHeight', { get: height }); Object.defineProperty(dock, 'offsetHeight', { value: 78 });
    side.scrollTo = vi.fn(((o: ScrollToOptions) => { side.scrollTop = o.top!; }) as typeof side.scrollTo);
    // Lenis takes the wheel for the page everywhere but in what says so: the column that scrolls has to say it, always and only then.
    return { ...p, side, tall: () => { const yes = side.classList.contains('tall'); expect(side.hasAttribute('data-lenis-prevent')).toBe(yes); return yes; } };
  };
  it('beside the form, a column taller than the room between header and bar stays there and scrolls in itself while the card is in it', async () => {
    for (const tool of ['setlist', 'rider', 'contract', 'invoice'] as const) for (const [height, yes] of [[700, true], [400, false]] as const) {
      localStorage.clear(); let h: number = height; const p = beside(tool, () => h), by = vi.fn(); vi.stubGlobal('scrollBy', by);
      expect(p.tall()).toBe(false);
      // What is at the middle of the screen is in that column: the page doesn't move for it.
      const sheet = p.side.firstElementChild!; document.elementFromPoint = () => sheet;
      await p.press('[data-pdf]'); document.elementFromPoint = undefined as never;
      expect([tool, height, p.tall(), p.side.style.getPropertyValue('--room'), by.mock.calls]).toEqual([tool, height, yes, '590px', []]);
      expect(getComputedStyle(p.side).position).toBe('sticky');
      p.side.scrollTop = 40;
      h = yes ? 400 : 700; dispatchEvent(new Event('resize')); await frame(); expect(p.tall()).toBe(!yes);
      h = 700; dispatchEvent(new Event('resize')); await frame(); expect([p.tall(), p.side.scrollTop]).toEqual([true, 40]);
      await p.press('[data-next-no=done]'); expect(p.tall()).toBe(false);
    }
  });
  it('the way there goes inside that column, and back in the form the sheet is where it was', async () => {
    const p = beside('contract', () => 700), by = vi.fn(), into = vi.fn(); vi.stubGlobal('scrollBy', by); p.card().scrollIntoView = into;
    p.side.getBoundingClientRect = () => ({ top: 84, bottom: 674 }) as DOMRect;
    p.$('.pm-dock').getBoundingClientRect = () => ({ top: 680, bottom: 758 }) as DOMRect;
    p.card().getBoundingClientRect = () => ({ top: 500 - p.side.scrollTop, bottom: 700 - p.side.scrollTop, height: 200 }) as DOMRect;
    p.side.scrollTop = 12;
    await p.press('[data-pdf]'); await p.press('[data-next-see]');
    expect(p.side.scrollTop).toBe(416); expect(document.activeElement).toBe(p.card().querySelector('h3'));
    // The form is where it was: only the column moved.
    expect([by.mock.calls, into.mock.calls]).toEqual([[], []]);
    p.$('.pp-form input').focus(); expect(p.side.scrollTop).toBe(12);
    p.side.scrollTop = 300; p.$('.pp-form textarea').focus(); expect(p.side.scrollTop).toBe(300); // where they put it themselves
  });
  it('the card scrolled to inside that column has been seen, and there it doesn’t push the message away while it is out of sight', async () => {
    document.documentElement.setAttribute('data-consent', 'granted');
    const p = beside('rider', () => 700), box = p.$('[data-say]'); let top = 720;
    p.side.getBoundingClientRect = () => ({ top: 84, bottom: 674, left: 500, right: 900 }) as DOMRect;
    p.$('.pm-dock').getBoundingClientRect = () => ({ top: 680, bottom: 758, left: 0, right: 900 }) as DOMRect;
    const all = vi.mocked(Element.prototype.getBoundingClientRect), rect = all.getMockImplementation()!;
    all.mockImplementation(function (this: Element) { return p.card().contains(this) ? ({ top, bottom: top + 40, left: 500, right: 700, width: 200, height: 40 }) as DOMRect : this === box ? ({ top: 600, bottom: 780, left: 0, right: 900, width: 900, height: 80 }) as DOMRect : rect.call(this); });
    await p.press('[data-pdf]');
    expect(p.$('[data-next-see]')).toBeTruthy(); expect(box.classList.contains('vh')).toBe(false); expect(events()).toContainEqual(['tool_cta_show', 'rider', 'bubble']); expect(events()).not.toContainEqual(['tool_cta_show', 'rider', 'done']);
    top = 300; p.side.dispatchEvent(new Event('scroll')); await frame(); // it doesn't bubble
    expect(events()).toContainEqual(['tool_cta_show', 'rider', 'done']);
  });
  it('never over the field you are in: the message alone, as before', async () => {
    const p = open('setlist', -900), f = p.$('[data-f=band]');
    const pdf = async () => { p.$('[data-pdf]').click(); await frame(); };
    f.focus(); field = [640, 46]; await pdf();
    expect([see(p), p.said(), document.activeElement]).toEqual([null, 'PDF ready, on one page.', f]);
    field = [300, 46]; await pdf();
    expect(see(p)).not.toBeNull();
  });
  it('the way there is offered until the card has been seen, not after; and it is not read out twice', async () => {
    const p = open('setlist', -900); await p.press('[data-pdf]');
    await vi.advanceTimersByTimeAsync(3000); expect(p.heard()).toBe('');
    await vi.advanceTimersByTimeAsync(20000); await p.press('[data-pdf]'); expect(see(p)).not.toBeNull();
    y = 300; dispatchEvent(new Event('scroll')); await frame();
    expect(p.said()).toBe('');
    y = -900; await p.press('[data-pdf]');
    expect([see(p), p.said()]).toEqual([null, 'PDF ready, on one page.']);
  });
  it('counted when somebody can see it: the button as "bubble", the card as "done" once it is on the screen', async () => {
    document.documentElement.setAttribute('data-consent', 'granted');
    const p = open('setlist', -900); await p.press('[data-pdf]'); await p.press('[data-link]');
    expect(events()).toEqual([['tool_cta_show', 'setlist', 'bubble']]);
    dispatchEvent(new Event('scroll')); await frame();
    expect(events()).toHaveLength(1);
    y = 300; dispatchEvent(new Event('scroll')); dispatchEvent(new Event('scroll')); await frame();
    expect(events()).toEqual([['tool_cta_show', 'setlist', 'bubble'], ['tool_cta_show', 'setlist', 'done']]);
  });
});

describe('the strip over somebody else’s sheet', () => {
  const link = { setlist: (b = 'Theirs') => { win.__bwSetlist = L.HASH + L.encode(list(b)); }, 'stage-plot': (b = 'Theirs') => { win.__bwPlot = P.HASH + P.encode(plot(b)); } };
  for (const tool of ['setlist', 'stage-plot'] as const) {
    it(`${tool}: says who it is for, one button, the way back, and it closes`, async () => {
      expect(start(tool).strip().hidden).toBe(true);
      link[tool]();
      const p = start(tool), a = ASKS[`${tool}:link`], go = p.strip().querySelectorAll('a:not(.viaweb)');
      expect([p.strip().hidden, text(p.$('[data-shared] p'))]).toEqual([false, `${a.title} ${a.text}`]);
      expect([go.length, go[0].getAttribute('href'), text(go[0])]).toEqual([1, signupUrl(`tool-${tool}-link`), 'Start free']);
      expect(p.strip().compareDocumentPosition(p.$('.pm-top')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(text(p.$('[data-back]'))).toBe('Start my own');
      expect(p.$('[data-next-no=link]').getAttribute('aria-label')).toBe('Close');
      await p.press('[data-next-no=link]');
      expect([p.strip().hidden, p.$<HTMLInputElement>('[data-f=band]').value, p.root.contains(document.activeElement)]).toEqual([true, 'Theirs', true]);
      expect(p.$('[data-next-no=link]')).toBe(p.root.querySelector('[data-shared] [data-next-no]'));
      // The next link, that month: where it comes from, and nothing else.
      link[tool]('Others');
      const q = start(tool);
      expect([q.strip().hidden, q.strip().querySelectorAll('a:not(.viaweb)').length, text(q.strip())]).toEqual([false, 0, expect.stringMatching(/came from a link/)]);
    });
    it(`${tool}: not over one that is on your own shelf`, async () => {
      const mine = start(tool);
      mine.type('[data-f=band]', 'Mine'); await vi.advanceTimersByTimeAsync(1000);
      link[tool]('Mine');
      const p = start(tool);
      expect([p.strip().hidden, p.strip().querySelectorAll('a:not(.viaweb)').length]).toEqual([false, 0]);
      link[tool]('Theirs');
      expect(start(tool).strip().querySelectorAll('a:not(.viaweb)')).toHaveLength(1);
    });
    it(`${tool}: goes with the first change, and is there again after Undo unless it was closed`, async () => {
      link[tool]();
      const p = start(tool);
      p.type('[data-f=band]', 'Mine now'); expect(p.strip().hidden).toBe(true);
      await p.press('[data-undo]'); expect(p.strip().hidden).toBe(false);
      await p.press('[data-next-no=link]'); p.type('[data-f=band]', 'Mine now'); await p.press('[data-undo]');
      expect(p.strip().hidden).toBe(true);
    });
  }
});

describe('the strip comes and goes without moving what you are looking at', () => {
  /** The strip is 131 px tall, over everything else in the tool, which starts at `top`. */
  const at = (p: ReturnType<typeof start>, top: number) => {
    const by = vi.fn(); vi.stubGlobal('scrollBy', by); Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
    const strip = () => (p.strip().hidden ? 0 : 131);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const y = this === p.strip() ? top : this.closest('.pm-dock') ? 690 : top + strip() + (this === p.strip().nextElementSibling ? 0 : 400);
      return { top: y, bottom: y + 40, height: 40, left: 0, right: 300, width: 300 } as DOMRect;
    });
    return by;
  };
  for (const tool of ['setlist', 'stage-plot'] as const) it(`${tool}: from the bar, from a field, and at the top of the tool`, async () => {
    if (tool === 'setlist') win.__bwSetlist = L.HASH + L.encode(list('Theirs')); else win.__bwPlot = P.HASH + P.encode(plot('Theirs'));
    const p = start(tool), by = at(p, -500);
    p.type('[data-f=band]', 'Mine now');
    expect([p.strip().hidden, by.mock.calls]).toEqual([true, [[{ top: -131, behavior: 'instant' }]]]);
    by.mockClear(); await p.press('[data-undo]');
    expect([p.strip().hidden, by.mock.calls]).toEqual([false, [[{ top: 131, behavior: 'instant' }]]]);
    // The tool starts under the middle of the screen: what you read is over it, and stays.
    const q = start(tool), none = at(q, 600);
    await q.press('[data-next-no=link]');
    expect([q.strip().hidden, none.mock.calls]).toEqual([true, []]);
  });
});

describe('a link of your own', () => {
  /** Everything goes but the marks. */
  const marks = (tool: string) => localStorage.getItem(`bw-sent-${tool}`) ?? '';
  const forget = () => { const kept = ['setlist', 'stage-plot'].map((x) => [x, marks(x)]); localStorage.clear(); sessionStorage.clear(); for (const [x, v] of kept) if (v) localStorage.setItem(`bw-sent-${x}`, v); };
  const link = (tool: 'setlist' | 'stage-plot', b: string) => { if (tool === 'setlist') win.__bwSetlist = L.HASH + L.encode(list(b)); else win.__bwPlot = P.HASH + P.encode(plot(b)); };
  for (const tool of ['setlist', 'stage-plot'] as const) it(`${tool}: this browser knows the last 20 it copied, off the shelf too; by a mark that says nothing`, async () => {
    const p = start(tool);
    for (let i = 0; i < 21; i++) { p.type('[data-f=band]', `Mine ${i}`); await p.press('[data-link]'); }
    forget();
    const kept = marks(tool);
    expect([(JSON.parse(kept) as string[]).length, kept.length < 400]).toEqual([20, true]);
    const asks = (b: string) => { link(tool, b); const n = start(tool).strip().querySelectorAll('a:not(.viaweb)').length; forget(); return n; };
    expect([asks('Mine 20'), asks('Mine 1'), asks('Mine 0'), asks('Theirs')]).toEqual([0, 0, 1, 1]);
  });
  it('somebody else’s, passed on, does not become yours', async () => {
    link('setlist', 'Theirs'); const p = start('setlist'); await p.press('[data-link]'); forget();
    link('setlist', 'Theirs'); expect(start('setlist').strip().querySelectorAll('a:not(.viaweb)')).toHaveLength(1);
  });
});

describe('what it says is true', () => {
  it('the strip is true for whoever opens the link, its author on another phone too', () => {
    expect([ASKS['setlist:link'].title, ASKS['stage-plot:link'].title]).toEqual(['This setlist came with a link.', 'This stage plot came with a link.']);
  });
  const app = (rel: string) => text(new DOMParser().parseFromString(englishPage(rel), 'text/html').querySelector('#app'));
  it('each promise is on the page already, in its own section about the app', () => {
    expect(app('setlist-maker/index.html')).toMatch(/sits on the gig.*every phone on the same song/);
    expect(app('stage-plot-maker/index.html')).toMatch(/one link: they open it without an account.*share the new version and the same page shows it/);
    expect(app('templates/tech-rider/index.html')).toMatch(/one link\. They open it without an account.*share the new version and the same link shows it/);
    expect(app('templates/band-contract/index.html')).toMatch(/the client accepts from a link, and Prepare contract fills in the gig, the client and the date/);
    expect(app('templates/band-invoice/index.html')).toMatch(/the fee, the deposit and what’s left are already on the gig/);
  });
  it('what the Free plan limits is said under the button, with the plan’s own number; what it doesn’t isn’t', () => {
    for (const [k, a] of Object.entries(ASKS)) {
      if (/^(contract|invoice)/.test(k)) expect(a.plan, k).toContain(`${LIMITS.free.clientEvents} new client event a month. No limit with Pro.`); else expect(a.plan, k).toBeUndefined();
    }
  });
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    it(`${lang}: every word has its translation; the balance is never an invoice`, () => {
      const t = makeTranslator(lang, dict, SAME), all = [...Object.values(ASKS), HANDOFF].flatMap((a) => [a.title, a.text, a.button ?? 'Start free', a.plan ?? 'No thanks', a.see ?? 'No thanks']);
      expect(all.filter((s) => t.text(s) == null)).toEqual([]);
      const mine = [ASKS['invoice:done'].title, ASKS['invoice:done'].text, ASKS['invoice:done'].plan!].map((s) => t.text(s)).join(' ');
      expect(mine).toMatch(lang === 'it' ? /[Rr]ichieste di saldo/ : /[Ss]olicitudes de saldo/);
      expect(mine).not.toMatch(/fattur|factur/i);
      expect(all.map((s) => t.text(s)).join(' ')).not.toMatch(/—|migliore|mejor/);
    });
  }
  it('taking the list along is on; were it off, no page would promise it', async () => {
    expect((await vi.importActual<typeof import('../src/content/site')>('../src/content/site')).SETLIST_HANDOFF_LIVE).toBe(true);
    for (const lang of ['en', 'it', 'es'] as const) for (const rel of Object.values(PAGES).filter((f) => lang === 'en' || /setlist|songs|^index/.test(f))) {
      const html = lang === 'en' ? englishPage(rel) : finalizePage(englishPage(rel), rel, lang);
      expect(html, `${lang} ${rel}`).not.toMatch(/Bring this setlist|Bring it to BandWith|Porta con te questa|Portala in BandWith|Llévate este|Llévalo a BandWith/);
    }
  }, 60_000);
  it('off, the button is the plain sign-up and the browser follows it itself', async () => {
    const out = vi.spyOn(door, 'open').mockImplementation(() => {}), p = start('setlist');
    await p.press('[data-pdf]');
    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.addEventListener('click', (x) => { expect(x.defaultPrevented).toBe(false); x.preventDefault(); }, { once: true });
    p.$('[data-next-go]').dispatchEvent(e);
    expect(out).not.toHaveBeenCalled();
  });
});

describe('what is counted', () => {
  it('nothing without a yes', async () => {
    const p = start('setlist');
    await p.press('[data-pdf]'); p.$('[data-next-go]').addEventListener('click', (e) => e.preventDefault()); await p.press('[data-next-go]');
    expect(gtag).not.toHaveBeenCalled();
  });
  it('with one: the card and the strip shown, once a page, and the button; the tool and where, no word anybody typed', async () => {
    document.documentElement.setAttribute('data-consent', 'granted');
    win.__bwSetlist = L.HASH + L.encode(list('Secret Band'));
    const p = start('setlist');
    p.root.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) e.preventDefault(); });
    await p.press('[data-pdf]'); await p.press('[data-link]');
    await p.press('[data-next-go=link]'); await p.press('[data-next-go=done]');
    expect(events()).toEqual([['tool_cta_show', 'setlist', 'link'], ['tool_cta_show', 'setlist', 'done'], ['tool_cta_click', 'setlist', 'link'], ['tool_cta_click', 'setlist', 'done']]);
    const sent = gtag.mock.calls.filter((c) => /^tool_/.test(c[1] as string)).map((c) => c[2] as object);
    for (const s of sent) expect(Object.keys(s).sort()).toEqual(['site_language', 'site_page', 'spot', 'tool', 'transport_type']);
    expect(JSON.stringify(gtag.mock.calls)).not.toMatch(/Secret|setlist=|eyJ|W1s/);
    for (const a of p.root.querySelectorAll('a')) expect(a.href).not.toContain('#');
  });
  it('each tool has its two sources in the list the sign-up accepts, and its own key', () => {
    for (const tool of TOOLS) expect(SIGNUP_SPOTS).toContain(`tool-${tool}`);
    const keys = TOOLS.flatMap((x) => [quietKey(x, 'done'), quietKey(x, 'link')]);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^bw-next-/);
  });
});
