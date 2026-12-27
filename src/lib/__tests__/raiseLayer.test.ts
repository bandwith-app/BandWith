import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { raiseAboveOpenPanes, raiseAsPanesArrive } from '../raiseLayer';

// CI on #763, the open Duo: Back from Members to Band files. Settings' profile editor is hidden while
// the hub closes, so Band files did not see it, stayed under it, and could not be reached.
const pane = (z: number, hidden = false) => {
  const el = document.createElement('div');
  el.className = 'bw-pane-detail';
  el.style.zIndex = String(z);
  if (hidden) el.style.display = 'none';
  const probe = el.appendChild(document.createElement('span'));
  document.body.appendChild(el);
  return { el, probe };
};
const z = (el: HTMLElement) => Number(el.style.zIndex);
const drawn = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  // jsdom draws nothing: a pane has a box unless it is hidden.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.style.display === 'none' ? [] : [{}]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

// CI, Dec 22: a setlist back with Resume lifted itself over the new gig's form as that closed, and stayed
// there: over the small player (z 96) too, so a song played with no player to be seen.
describe('a page lifted over a pane that then goes', () => {
  it('is back at its own level, under the small player', async () => {
    const form = pane(100);
    const page = pane(80);
    raiseAboveOpenPanes(page.probe);
    expect(z(page.el)).toBe(101);
    document.body.appendChild(document.createElement('div'));
    await drawn();
    expect(z(page.el)).toBe(101);
    form.el.remove();
    await drawn();
    expect(z(page.el)).toBe(80);
  });

  // Run 52115187769: a suggestion opened from its notice was under the song Repertoire shows by itself.
  it('one shown by itself beside its list is not lifted over what somebody opened', () => {
    const suggestion = pane(74);
    const song = pane(72);
    song.el.setAttribute('data-bw-beside', 'resting');
    raiseAboveOpenPanes(song.probe);
    expect(z(song.el)).toBeLessThan(z(suggestion.el));
    song.el.setAttribute('data-bw-beside', '');
    raiseAboveOpenPanes(song.probe);
    expect(z(song.el)).toBeGreaterThan(z(suggestion.el));
  });

  it('stays over the one still there', async () => {
    const [form, chat] = [pane(100), pane(90)];
    const page = pane(80);
    raiseAboveOpenPanes(page.probe);
    form.el.remove();
    await drawn();
    expect(z(page.el)).toBe(91);
    // Hidden for a moment (Settings' profile editor while a hub is up): it comes back under the page.
    chat.el.style.display = 'none';
    document.body.appendChild(document.createElement('div'));
    await drawn();
    expect(z(page.el)).toBe(91);
    chat.el.remove();
    await drawn();
    expect(z(page.el)).toBe(80);
  });
});

// A song's Suggestions over a setlist Resume brought back, that one still over the form as it closes.
describe('two lifted pages, one over the other', () => {
  it('both come down as the form closes, the newer one still over the older', async () => {
    const form = pane(100);
    const older = pane(80);
    raiseAboveOpenPanes(older.probe);
    const newer = pane(74);
    raiseAboveOpenPanes(newer.probe);
    expect([z(older.el), z(newer.el)]).toEqual([101, 102]);
    form.el.remove();
    await drawn();
    expect([z(older.el), z(newer.el)]).toEqual([80, 81]);
    older.el.remove();
    await drawn();
    expect(z(newer.el)).toBe(74);
  });
});

describe('a page opened while another pane is on its way', () => {
  it('is above the profile editor that shows once the closing hub is gone', async () => {
    const hub = document.body.appendChild(document.createElement('div'));
    const editor = pane(100, true);
    const files = pane(74);
    const stop = raiseAsPanesArrive(files.probe);
    expect(z(files.el)).toBe(74);
    editor.el.style.display = '';
    hub.remove();
    await drawn();
    expect(z(files.el)).toBeGreaterThan(z(editor.el));
    stop();
  });

  it('the lyrics opened over it in that moment stay over it (Resume to To practice)', async () => {
    const page = pane(74);
    const stop = raiseAsPanesArrive(page.probe);
    const lyrics = pane(150);
    lyrics.el.classList.add('bw-fold-reader');
    await drawn();
    expect(z(page.el)).toBe(74);
    // Any other pane still on its way: above it, as before.
    pane(100);
    await drawn();
    expect(z(page.el)).toBe(101);
    stop();
  });

  it('later, a pane the person opens stays on top', async () => {
    vi.useFakeTimers();
    const files = pane(74);
    raiseAsPanesArrive(files.probe);
    vi.advanceTimersByTime(1600);
    vi.useRealTimers();
    pane(100);
    await drawn();
    expect(z(files.el)).toBe(74);
  });

  it('a pane opened with a tap in those first moments stays on top too', async () => {
    const files = pane(74);
    const stop = raiseAsPanesArrive(files.probe);
    document.body.click();
    pane(100);
    await drawn();
    expect(z(files.el)).toBe(74);
    stop();
  });
});
