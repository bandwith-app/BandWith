/** "Your setlist is here": the sheet a signed-in person gets for a list from the website. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { captureSiteSetlist, clearSiteSetlist, waitingSiteSetlist } from '@/lib/siteSetlist';

const svc = vi.hoisted(() => ({
  previewSiteSetlist: vi.fn(),
  findAddedSiteSetlist: vi.fn(),
  applySiteSetlist: vi.fn(),
  undoSiteSetlist: vi.fn(),
  siteUndoAlone: vi.fn(async () => true),
}));
vi.mock('@/lib/services/siteSetlistApply', () => ({ ...svc, siteSetlistName: () => 'Spring Fair · Montclair' }));

import { SiteSetlistCard, SiteSetlistSheet } from '../SiteSetlistSheet';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const bands = [
  { id: 'b1', name: 'The Late Trains', user_role: 'admin' },
  { id: 'b2', name: 'Canal Street', user_role: 'member' },
  { id: 'b3', name: 'Hudson Street Band', user_role: 'admin' },
];
const props = { userId: 'me', bands, currentBandId: 'b3', hidden: false, onCreateBand: vi.fn(), onOpenSetlist: vi.fn() };

beforeEach(() => {
  localStorage.clear();
  clearSiteSetlist();
  vi.clearAllMocks();
  reportNetworkStatus(true);
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
  svc.previewSiteSetlist.mockResolvedValue({ total: 4, added: 3, known: 1, archived: 0, suggested: 0 });
});
afterEach(cleanup);

describe('Your setlist is here', () => {
  it('names the list, counts new and known, and offers only bands they run, the open one picked', async () => {
    render(<SiteSetlistSheet {...props} />);
    expect(await screen.findByText('Your setlist is here')).toBeTruthy();
    expect(screen.getByText('Spring Fair · Montclair')).toBeTruthy();
    expect(await screen.findByText('3 new songs')).toBeTruthy();
    expect(screen.getByText('1 already in your repertoire')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Canal Street' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to Hudson Street Band' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'The Late Trains' }));
    expect(screen.getByRole('button', { name: 'Add to The Late Trains' })).toBeTruthy();
  });

  it('adds, then offers Open setlist and Undo', async () => {
    const result = { ok: true, bandId: 'b3', setlistId: 's1', name: 'Spring Fair · Montclair', createdIds: ['a', 'b', 'c'], restoredIds: [] };
    svc.applySiteSetlist.mockImplementation(async () => {
      clearSiteSetlist();
      return result;
    });
    svc.undoSiteSetlist.mockResolvedValue({ error: null });
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Hudson Street Band' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(svc.undoSiteSetlist).toHaveBeenCalledWith(result, 'me', { keepSongs: false }));
    expect(svc.applySiteSetlist).toHaveBeenCalledWith('b3', {});
  });

  it('with the phone’s text enlarged, what Undo removes and why it is off stay beside it', async () => {
    document.body.classList.add('bw-large-text');
    try {
      const result = { ok: true, bandId: 'b3', setlistId: 's1', name: 'Spring Fair · Montclair', createdIds: ['a', 'b', 'c'], restoredIds: [] };
      svc.applySiteSetlist.mockImplementation(async () => {
        clearSiteSetlist();
        return result;
      });
      render(<SiteSetlistSheet {...props} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Add to Hudson Street Band' }));
      const undo = await screen.findByRole('button', { name: 'Undo' });
      const beside = (line: HTMLElement) => undo.parentElement!.contains(line) && !line.closest('.overflow-y-auto');
      expect(beside(await screen.findByText(/^Undo removes/))).toBe(true);
      act(() => reportNetworkStatus(false));
      expect(beside(screen.getByText('Undo needs internet: you’re offline.'))).toBe(true);
      expect(undo).toHaveProperty('disabled', true);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('a save that stops half way is said, with the button still there', async () => {
    svc.applySiteSetlist.mockResolvedValue({ ok: false, offline: false, songsAdded: true, error: new Error('x') });
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Hudson Street Band' }));
    expect(await screen.findByText('Your new songs were added, but the setlist wasn’t saved. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add to Hudson Street Band' })).toBeTruthy();
  });

  it('Not now: not asked again, and found again from Songs & setlists', async () => {
    render(<><SiteSetlistSheet {...props} /><SiteSetlistCard userId="me" bandId="b3" /></>);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(waitingSiteSetlist()?.later).toEqual(['me']);
    await waitFor(() => expect(screen.queryByText('Your setlist is here')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Your setlist is here')).toBeTruthy();
  });

  it('with no band of their own: says why and offers to create one', async () => {
    render(<SiteSetlistSheet {...props} bands={[bands[1]]} currentBandId="b2" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create band: Create a band' }));
    expect(props.onCreateBand).toHaveBeenCalled();
    expect(svc.applySiteSetlist).not.toHaveBeenCalled();
  });

  it('no signal: it doesn’t open by itself; asked for, it says the list stays here; back online, it can be added', async () => {
    reportNetworkStatus(false);
    render(<><SiteSetlistSheet {...props} /><SiteSetlistCard userId="me" bandId="b3" /></>);
    expect(screen.queryByText('Your setlist is here')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('You’re offline. This setlist stays on this device: add it when you’re back online.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add to Hudson Street Band' })).toHaveProperty('disabled', true);
    expect(screen.queryByText('Couldn’t check your repertoire.')).toBeNull();
    expect(svc.previewSiteSetlist).not.toHaveBeenCalled();
    act(() => reportNetworkStatus(true));
    expect(await screen.findByText('3 new songs')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add to Hudson Street Band' })).toHaveProperty('disabled', false);
    expect(waitingSiteSetlist()).toBeTruthy();
  });

  it('the app was opened with no signal: the signal coming back doesn’t open it over what is on screen (Live)', async () => {
    reportNetworkStatus(false);
    render(<SiteSetlistSheet {...props} />);
    act(() => reportNetworkStatus(true));
    await act(async () => {});
    expect(screen.queryByText('Your setlist is here')).toBeNull();
  });

  it('the signal goes with it open: it stays open and says so', async () => {
    render(<SiteSetlistSheet {...props} />);
    await screen.findByText('3 new songs');
    act(() => reportNetworkStatus(false));
    expect(screen.getByText('Your setlist is here')).toBeTruthy();
    expect(screen.getByText(/^You’re offline\. This setlist stays/)).toBeTruthy();
    expect(screen.queryByText('3 new songs')).toBeNull();
  });

  it('nothing while an invite is in front', () => {
    render(<SiteSetlistSheet {...props} hidden />);
    expect(screen.queryByText('Your setlist is here')).toBeNull();
  });
});
