import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { raiseAboveOpenPanes, raiseAsPanesArrive } from '../raiseLayer';
import bandFiles from '@/app/components/band/BandFilesPage.tsx?raw';
import toPractise from '@/app/components/dashboard/ToPractisePage.tsx?raw';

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

// CI, Dec 22: Resume brought a setlist back over its own lyrics: neither they nor the player could be seen.
it('a page that comes back with its lyrics stays under them, and over any other pane', () => {
  const lyrics = pane(150);
  lyrics.el.dataset.overPage = '';
  const page = pane(80);
  raiseAboveOpenPanes(page.probe);
  expect(z(page.el)).toBe(80);
  pane(100);
  raiseAboveOpenPanes(page.probe);
  expect(z(page.el)).toBe(101);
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

  it('Band files and To practice both do', () => {
    for (const src of [bandFiles, toPractise]) expect(src).toMatch(/useEffect\(\(\) => raiseAsPanesArrive\(probe\.current\), \[\]\);/);
  });
});
