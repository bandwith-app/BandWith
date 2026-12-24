// @vitest-environment jsdom
/**
 * The setlist that goes along to the app (SETLIST_HANDOFF_LIVE on; it is off: tool-invite.test.ts). The app reads
 * https://app.bandwith.fun/?start=signup&src=tool-setlist#setlist=<code>: the code of a shared link, of the list as it
 * is at the click. It is never in the link's own address, which analytics reads.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ASKS, HANDOFF, door } from '../src/ui/maker/invite';
import { initPlotMaker } from '../src/ui/plotMaker';
import * as P from '../src/ui/plotMaker/model';
import { makerHtml as plotHtml } from '../src/ui/plotMaker/view';
import { initSetlistMaker } from '../src/ui/setlistMaker';
import * as L from '../src/ui/setlistMaker/model';
import { makerHtml as listHtml } from '../src/ui/setlistMaker/view';

vi.mock('../src/content/site', async (real) => ({ ...(await real<object>()), SETLIST_HANDOFF_LIVE: true }));
vi.mock('../src/ui/maker/files', async (real) => ({ ...(await real<object>()), pdfOf: () => Promise.resolve(new Blob(['x'])), give: () => {} }));

const en = (s: string) => s, win = window as unknown as { __bwSetlist?: string; __bwPlot?: string; gtag?: unknown };
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const list = (band: string) => ({ ...L.fromTemplate('original', en), band });
const start = () => {
  document.body.innerHTML = listHtml(list(''), en);
  const root = document.body.firstElementChild as HTMLElement;
  initSetlistMaker(root);
  return { root, $: <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)! };
};
const type = (f: HTMLInputElement, v: string) => { f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
let open: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear(); sessionStorage.clear();
  globalThis.CSS ??= {} as typeof CSS; CSS.escape ??= (x: string) => x;
  delete win.__bwSetlist; delete win.__bwPlot;
  open = vi.spyOn(door, 'open').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-consent'); delete win.gtag; });

const START = 'https://app.bandwith.fun/?start=signup&src=';

it('the card brings the list as it is at the click, in the format the app reads', async () => {
  const gtag = vi.fn(); win.gtag = gtag; document.documentElement.setAttribute('data-consent', 'granted');
  const p = start();
  p.$('[data-pdf]').click(); await vi.advanceTimersByTimeAsync(50);
  expect([text(p.$('[data-next] h3')), text(p.$('[data-next] p')), text(p.$('[data-next-go]'))]).toEqual([HANDOFF.title, HANDOFF.text, 'Bring it to BandWith']);
  // Changed after the card came: the new words go along, not the old ones.
  type(p.$<HTMLInputElement>('[data-f=band]'), 'Velvet Static');
  const a = p.$<HTMLAnchorElement>('[data-next-go]');
  expect(a.href).toBe(`${START}tool-setlist`);
  const e = new MouseEvent('click', { bubbles: true, cancelable: true });
  a.dispatchEvent(e);
  const [url, tab] = open.mock.calls[0] as [string, boolean];
  expect([e.defaultPrevented, tab, url.startsWith(`${START}tool-setlist#setlist=`)]).toEqual([true, false, true]);
  const code = url.split('#setlist=')[1], sent = L.decode(code)!;
  expect(url).toBe(`${START}tool-setlist${L.linkOf('', { ...list('Velvet Static'), ...sent })}`);
  expect([sent.band, sent.sets.flatMap((x) => x.rows).filter(L.isSong).map((r) => [r.title, r.key, r.bpm, r.len])]).toEqual(['Velvet Static', list('').sets.flatMap((x) => x.rows).filter(L.isSong).map((r) => [r.title, r.key, r.bpm, r.len])]);
  // The address analytics can read stays the plain one, before and after.
  expect(a.href).toBe(`${START}tool-setlist`);
  expect(JSON.stringify(gtag.mock.calls)).not.toContain(code.slice(0, 24));
});
it('in a new tab too: the middle button and ⌘ or Ctrl', async () => {
  const p = start();
  p.$('[data-pdf]').click(); await vi.advanceTimersByTimeAsync(50);
  const a = p.$('[data-next-go]');
  a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));
  a.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
  a.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 }));
  expect(open.mock.calls.map((c) => [String(c[0]).startsWith(`${START}tool-setlist#setlist=`), c[1]])).toEqual([[true, true], [true, true]]);
});
it('the strip brings the one that came from the link', () => {
  win.__bwSetlist = L.HASH + L.encode(list('Theirs'));
  const p = start(), a = p.$<HTMLAnchorElement>('[data-next-go=link]');
  expect(text(p.$('[data-shared] p'))).toBe(`${HANDOFF.title} ${HANDOFF.text}`);
  a.click();
  expect(open.mock.calls[0]).toEqual([`${START}tool-setlist-link#setlist=${L.encode(list('Theirs'))}`, false]);
});
it('the stage plot stays as it is: only the setlist goes along', () => {
  win.__bwPlot = P.HASH + P.encode({ ...P.fromTemplate('rock4', en, false), band: 'Theirs' });
  document.body.innerHTML = plotHtml(P.fromTemplate('rock4', en, false), en);
  const root = document.body.firstElementChild as HTMLElement;
  initPlotMaker(root);
  expect(text(root.querySelector('[data-shared] p'))).toBe(`${ASKS['stage-plot:link'].title} ${ASKS['stage-plot:link'].text}`);
  root.addEventListener('click', (e) => e.preventDefault());
  root.querySelector<HTMLElement>('[data-next-go]')!.click();
  expect(open).not.toHaveBeenCalled();
});
