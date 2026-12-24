/** Review of "Your setlist is here": long names, the same link again, closing, what Undo kept, the other account. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, putOffSiteSetlist, rememberAddedSiteSetlist, waitingSiteSetlist } from '@/lib/siteSetlist';

const svc = vi.hoisted(() => ({
  previewSiteSetlist: vi.fn(),
  applySiteSetlist: vi.fn(),
  undoSiteSetlist: vi.fn(),
  findAddedSiteSetlist: vi.fn(),
  siteUndoAlone: vi.fn(),
}));
vi.mock('@/lib/services/siteSetlistApply', () => ({ ...svc, siteSetlistName: () => 'Spring Fair · Montclair' }));

import { SiteSetlistCard, SiteSetlistSheet } from '../SiteSetlistSheet';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const LONG = 'The Extraordinarily Long Named Hudson Valley Wedding Orchestra';
const bands = [{ id: 'b1', name: 'The Late Trains', user_role: 'admin' }, { id: 'b3', name: 'Hudson Street Band', user_role: 'admin' }];
const props = { userId: 'me', bands, currentBandId: 'b1', hidden: false, onCreateBand: vi.fn(), onOpenSetlist: vi.fn() };
const counts = { total: 4, added: 3, known: 1, archived: 0, suggested: 0 };
const done = { ok: true, bandId: 'b1', setlistId: 's1', name: 'Spring Fair · Montclair', createdIds: ['a'], restoredIds: [] };

const open = () => {
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
};
const button = (name: string) => screen.findByRole('button', { name });

beforeEach(() => {
  localStorage.clear();
  clearSiteSetlist();
  vi.clearAllMocks();
  open();
  svc.previewSiteSetlist.mockResolvedValue(counts);
  svc.findAddedSiteSetlist.mockResolvedValue({ found: null, added: [] });
  svc.siteUndoAlone.mockResolvedValue(true);
});
afterEach(cleanup);

describe('M1: a long band name', () => {
  it('is named above, and the button stays short', async () => {
    render(<SiteSetlistSheet {...props} bands={[{ id: 'b1', name: LONG, user_role: 'admin' }]} />);
    expect(await button('Add to this band')).toBeTruthy();
    expect(screen.getByText(LONG)).toBeTruthy();
  });
});

describe('L8, M3: what the sheet says', () => {
  it('all there already', async () => {
    svc.previewSiteSetlist.mockResolvedValue({ ...counts, added: 0, known: 4 });
    render(<SiteSetlistSheet {...props} />);
    expect(await screen.findByText('All 4 songs are already in your repertoire')).toBeTruthy();
    expect(screen.queryByText(/new song/)).toBeNull();
  });

  it('says which set the encore becomes, and nothing about numbering', async () => {
    render(<SiteSetlistSheet {...props} />);
    expect(await screen.findByText('The encore becomes Set 2.')).toBeTruthy();
    expect(screen.queryByText(/sets are numbered/)).toBeNull();
  });
});

describe('M4: archived and suggested', () => {
  it('asks once before restoring, and says a suggestion stays one', async () => {
    svc.previewSiteSetlist.mockResolvedValue({ ...counts, added: 2, known: 0, archived: 1, suggested: 1 });
    svc.applySiteSetlist.mockResolvedValue(done);
    render(<SiteSetlistSheet {...props} />);
    const box = await screen.findByRole('checkbox', { name: 'Restore 1 archived song to the repertoire' });
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('1 song is still a suggestion, to approve in Songs.')).toBeTruthy();
    fireEvent.click(box);
    fireEvent.click(await button('Add to The Late Trains'));
    await waitFor(() => expect(svc.applySiteSetlist).toHaveBeenCalledWith('b1', { restore: true }));
  });
});

describe('M6: the same link after adding', () => {
  it('offers Open setlist instead of a second one', async () => {
    svc.findAddedSiteSetlist.mockResolvedValue({ found: { bandId: 'b3', setlistId: 's9', name: 'Spring Fair · Montclair' }, added: ['b3'] });
    const { rememberAddedSiteSetlist } = await import('@/lib/siteSetlist');
    rememberAddedSiteSetlist(waitingSiteSetlist()!.hash, 'b3', 's9');
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Open setlist'));
    expect(props.onOpenSetlist).toHaveBeenCalledWith('b3', 's9');
    expect(screen.queryByRole('button', { name: 'Add to The Late Trains' })).toBeNull();
    // N1: the list stays, for another band.
    expect(waitingSiteSetlist()).not.toBeNull();
  });
});

describe('L7, M5: closing and the other account', () => {
  it('closing is for now: offered at the next start once more, then left in Songs & setlists', async () => {
    const first = render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Close'));
    await waitFor(() => expect(screen.queryByText('Your setlist is here')).toBeNull());
    expect(waitingSiteSetlist()!.later).toEqual([]);
    expect(waitingSiteSetlist()!.closed).toEqual({ me: 1 });
    first.unmount();
  });

  it('another account is not offered a list someone answered', () => {
    putOffSiteSetlist('someone-else');
    render(<><SiteSetlistSheet {...props} /><SiteSetlistCard userId="me" bandId="b1" /></>);
    expect(screen.queryByText('Your setlist is here')).toBeNull();
    expect(screen.queryByTestId('site-setlist-card')).toBeNull();
  });

  it('the card can remove it, after a yes', async () => {
    putOffSiteSetlist('me');
    render(<SiteSetlistCard userId="me" bandId="b1" />);
    fireEvent.click(await button('Remove'));
    expect(waitingSiteSetlist()).not.toBeNull();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remove' })).slice(-1)[0]);
    expect(waitingSiteSetlist()).toBeNull();
  });
});

describe('H1, M2: what stayed behind is said', () => {
  const add = async () => fireEvent.click(await button('Add to The Late Trains'));

  it('Undo says what it kept', async () => {
    svc.applySiteSetlist.mockResolvedValue(done);
    svc.undoSiteSetlist.mockResolvedValue({ error: null, keptSongs: 2, keptSetlist: true });
    render(<SiteSetlistSheet {...props} />);
    await add();
    fireEvent.click(await button('Undo'));
    expect(await screen.findByText('2 songs kept: they’re already in use.')).toBeTruthy();
    expect(screen.getByText('The setlist stays: it was changed, or a gig or rehearsal uses it.')).toBeTruthy();
  });

  it('Undo that could not check says nothing was removed', async () => {
    svc.applySiteSetlist.mockResolvedValue(done);
    svc.undoSiteSetlist.mockResolvedValue({ error: new Error('x'), untouched: true });
    render(<SiteSetlistSheet {...props} />);
    await add();
    fireEvent.click(await button('Undo'));
    expect(await screen.findByText('We couldn’t check what’s in use, so nothing was removed. Try again.')).toBeTruthy();
  });

  it('an empty setlist left behind is named', async () => {
    svc.applySiteSetlist.mockResolvedValue({ ok: false, offline: false, songsAdded: true, emptyLeft: 'Spring Fair', error: new Error('x') });
    render(<SiteSetlistSheet {...props} />);
    await add();
    expect(await screen.findByText('Your songs were added and an empty setlist “Spring Fair” was left. Try again to fill it.')).toBeTruthy();
  });
});

describe('M7: busy', () => {
  it('a second tap adds nothing more, and the sheet does not close half way', async () => {
    let finish!: (v: unknown) => void;
    svc.applySiteSetlist.mockReturnValue(new Promise((r) => (finish = r)));
    render(<SiteSetlistSheet {...props} />);
    const add = await button('Add to The Late Trains');
    fireEvent.click(add);
    fireEvent.click(add);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(svc.applySiteSetlist).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(waitingSiteSetlist()!.closed).toEqual({});
    finish(done);
  });
});

describe('M7: two taps before the screen is drawn again', () => {
  it('start one save', async () => {
    svc.applySiteSetlist.mockReturnValue(new Promise(() => {}));
    render(<SiteSetlistSheet {...props} />);
    const add = await button('Add to The Late Trains');
    act(() => {
      add.click();
      add.click();
    });
    expect(svc.applySiteSetlist).toHaveBeenCalledTimes(1);
  });
});

describe('L5, L6: keyboard and screen reader', () => {
  it('the arrows move between bands', async () => {
    render(<SiteSetlistSheet {...props} />);
    const first = await screen.findByRole('radio', { name: 'The Late Trains' });
    const second = screen.getByRole('radio', { name: 'Hudson Street Band' });
    expect([first.getAttribute('tabindex'), second.getAttribute('tabindex')]).toEqual(['0', '-1']);
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(second.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(second);
  });

  it('success is announced, and Try again is not inside the live text', async () => {
    svc.previewSiteSetlist.mockResolvedValueOnce({ ...counts, error: new Error('x') });
    render(<SiteSetlistSheet {...props} />);
    const retry = await button('Try again');
    expect(retry.closest('[role="status"],[aria-live]')).toBeNull();
    svc.applySiteSetlist.mockResolvedValue(done);
    fireEvent.click(retry);
    await screen.findByText('3 new songs');
    fireEvent.click(await button('Add to The Late Trains'));
    await button('Undo');
    expect(screen.getAllByRole('status').some((x) => x.textContent?.includes('Added to The Late Trains'))).toBe(true);
  });
});

describe('L4: one way of counting', () => {
  it('a song twice in the list counts once on the card too', () => {
    const b64 = btoa(JSON.stringify([1, '', 'Twice', 15, 1, [['', 0, 0, ['Valerie', 'Valerie', 'September']]]])).replace(/=+$/, '');
    clearSiteSetlist();
    window.history.replaceState(null, '', `/#setlist=${b64}`);
    captureSiteSetlist();
    render(<SiteSetlistCard userId="me" bandId="b1" />);
    expect(screen.getByText(/2 songs/)).toBeTruthy();
  });
});

describe('N1: the same link for a second band', () => {
  const there = { found: { bandId: 'b1', setlistId: 's1', name: 'Spring Fair · Montclair' }, added: ['b1'] };
  beforeEach(() => {
    rememberAddedSiteSetlist(waitingSiteSetlist()!.hash, 'b1', 's1');
    svc.findAddedSiteSetlist.mockResolvedValue(there);
  });

  it('offers the band that has not got it', async () => {
    svc.applySiteSetlist.mockResolvedValue({ ...done, bandId: 'b3' });
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Add to another band'));
    expect(screen.queryByRole('radio', { name: 'The Late Trains' })).toBeNull();
    fireEvent.click(await button('Add to Hudson Street Band'));
    await waitFor(() => expect(svc.applySiteSetlist).toHaveBeenCalledWith('b3', {}));
  });

  it('closing keeps the list', async () => {
    render(<SiteSetlistSheet {...props} />);
    await button('Add to another band');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(waitingSiteSetlist()).not.toBeNull();
  });

  it('nothing to offer when every band has it', async () => {
    svc.findAddedSiteSetlist.mockResolvedValue({ ...there, added: ['b1', 'b3'] });
    render(<SiteSetlistSheet {...props} />);
    await button('Open setlist');
    expect(screen.queryByRole('button', { name: 'Add to another band' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open setlist' }));
    expect(waitingSiteSetlist()).not.toBeNull();
  });
});

describe('N2: what Undo will do is said before', () => {
  const add = async () => {
    svc.applySiteSetlist.mockResolvedValue(done);
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Add to The Late Trains'));
  };

  it('alone in the band', async () => {
    svc.undoSiteSetlist.mockResolvedValue({ error: null, keptSongs: 0, keptSetlist: false });
    await add();
    expect(await screen.findByText('Undo removes the setlist and the new songs you haven’t used since.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(svc.undoSiteSetlist).toHaveBeenCalledWith(done, 'me', { keepSongs: false }));
  });

  it('with others: the setlist only, and afterwards it says the songs stay', async () => {
    svc.siteUndoAlone.mockResolvedValue(false);
    svc.undoSiteSetlist.mockResolvedValue({ error: null, keptSongs: 0, keptSetlist: false, songsStay: true });
    await add();
    expect(await screen.findByText('Undo removes only the setlist. The new songs stay in the repertoire.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(svc.undoSiteSetlist).toHaveBeenCalledWith(done, 'me', { keepSongs: true }));
    expect(await screen.findByText('The new songs stay in the repertoire.')).toBeTruthy();
  });
});

describe('N4, N5', () => {
  it('a failed save says the archived songs are back', async () => {
    svc.applySiteSetlist.mockResolvedValue({ ok: false, offline: false, songsAdded: false, restored: 2, error: new Error('x') });
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Add to The Late Trains'));
    expect(await screen.findByText('We couldn’t add your setlist. Try again. 2 archived songs are back in the repertoire.')).toBeTruthy();
  });

  it('the restore tick goes when the band changes', async () => {
    svc.previewSiteSetlist.mockResolvedValue({ ...counts, archived: 1 });
    render(<SiteSetlistSheet {...props} />);
    const box = () => screen.findByRole('checkbox');
    fireEvent.click(await box());
    fireEvent.click(screen.getByRole('radio', { name: 'Hudson Street Band' }));
    fireEvent.click(screen.getByRole('radio', { name: 'The Late Trains' }));
    expect((await box()).getAttribute('aria-checked')).toBe('false');
  });
});

describe('N2: restored songs and a band of more than one', () => {
  it('says they go back to the archive', async () => {
    svc.siteUndoAlone.mockResolvedValue(false);
    svc.applySiteSetlist.mockResolvedValue({ ...done, restoredIds: ['r1'] });
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Add to The Late Trains'));
    expect(await screen.findByText('Undo removes only the setlist. The new songs stay in the repertoire. Restored songs go back to the archive.')).toBeTruthy();
  });
});

describe('N2: the restored line goes with every variant', () => {
  it.each([
    ['no new songs', [] as string[], true, 'Undo removes the setlist. Restored songs go back to the archive.'],
    ['alone in the band', ['a'], true, 'Undo removes the setlist and the new songs you haven’t used since. Restored songs go back to the archive.'],
  ])('%s', async (_, createdIds, yes, text) => {
    svc.siteUndoAlone.mockResolvedValue(yes);
    svc.applySiteSetlist.mockResolvedValue({ ...done, createdIds, restoredIds: ['r1'] });
    render(<SiteSetlistSheet {...props} />);
    fireEvent.click(await button('Add to The Late Trains'));
    expect(await screen.findByText(text)).toBeTruthy();
  });
});
