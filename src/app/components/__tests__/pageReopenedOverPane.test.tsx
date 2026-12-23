/**
 * CI, Dec 22, iPad and open Duo: with Band files in front of Settings, a second Band files notification,
 * then Back. The page came back while the one before it was still sliding away: the same page, so it did
 * not lift itself again, and Settings' profile editor opened over it. Back had led nowhere to be seen.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/BandContext', () => {
  const band = { id: 'b1', name: 'Velvet Static', user_role: 'member' };
  return { useOptionalBand: () => ({ selectedBand: band, bands: [band] }) };
});
vi.mock('@/lib/services/bandFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandFiles')>()),
  listBandFiles: async () => ({ files: [], cached: false, error: null }),
}));
vi.mock('@/app/components/event/useBandNotes', () => ({
  useBandNotes: () => ({ notes: [], hidden: new Set(), practised: () => {}, hide: () => {}, loaded: true }),
}));

import { BandFilesPage } from '../band/BandFilesPage';
import { ToPractisePage } from '../dashboard/ToPractisePage';
import { closeBandFiles, openBandFiles } from '@/lib/bandFilesPage';
import { closeToPractise, openToPractise } from '@/lib/toPractisePage';

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));
const editorArrives = () => {
  const el = document.createElement('div');
  el.className = 'bw-pane-detail';
  el.style.zIndex = '100';
  document.body.appendChild(el);
  return el;
};

let panes: HTMLElement[] = [];
beforeEach(() => {
  panes = [];
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
});
afterEach(() => {
  act(() => {
    closeBandFiles();
    closeToPractise();
  });
  panes.forEach((p) => p.remove());
  vi.restoreAllMocks();
});

describe.each([
  { name: 'Band files', Page: BandFilesPage, open: () => openBandFiles('b1'), close: closeBandFiles },
  { name: 'To practice', Page: ToPractisePage, open: () => openToPractise('home', 'b1'), close: closeToPractise },
])('$name', ({ name, Page, open, close }) => {
  it('reopened while it slides away is over the pane that arrives with it', async () => {
    render(<Page />);
    act(open);
    const page = await screen.findByRole('dialog', { name });
    // The first moments are over: a pane opened with a tap stays on top.
    document.body.click();
    act(close);
    act(open);
    expect(screen.getByRole('dialog', { name })).toBe(page);
    panes.push(editorArrives());
    await settle();
    expect(Number(page.style.zIndex)).toBe(101);
  });

  it('on its way out it does not lift itself', async () => {
    render(<Page />);
    act(open);
    const page = await screen.findByRole('dialog', { name });
    act(close);
    panes.push(editorArrives());
    await settle();
    expect(page.style.zIndex).not.toBe('101');
  });
});
