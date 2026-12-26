import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongLink } from '@/lib/services/mySongs';
import { SongBandsSheet, SongStateRow } from '../SongBandsSheet';
import { SongStateLine } from '../state';

const calls = vi.hoisted(() => ({ propose: vi.fn(), take: vi.fn(), withdraw: vi.fn() }));
const BANDS = [{ id: 'a', name: 'Velvet Static', user_role: 'member' }, { id: 'b', name: 'Night Owls', user_role: 'admin' }];
const band = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: band.list }) }));
vi.mock('@/lib/appToast', () => ({ showAppToast: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', () => ({ withdrawSongSuggestion: calls.withdraw }));
vi.mock('@/lib/services/mySongs', async (o) => ({ ...(await o<object>()), proposeSong: calls.propose, takeBandSong: calls.take }));

const base = { title: 'Porch Song', artist: 'Theo Castellan', key: 'E', bpm: 76, lyrics: 'One', notes: null };
const song = { id: 's', ...base } as never;
const link = (band_id: string, over: Partial<SongLink> = {}): SongLink => ({ id: band_id, song_id: 's', band_id, band_name: band_id === 'a' ? 'Velvet Static' : 'Night Owls', source_song_id: `${band_id}-song`, base, member: true, song: base, files: null, proposal: null, ...over });
const show = (links: SongLink[], over: object = {}) => {
  const on = { onClose: vi.fn(), onSaved: vi.fn(), onOpenInBand: vi.fn() };
  render(<SongBandsSheet open song={{ ...(song as object), ...over } as never} links={links} {...on} />);
  return on;
};

describe('the line at the top of my song', () => {
  beforeEach(() => void (band.list = BANDS));
  it.each([
    ['only mine', [], {}, 'Only you see this songSuggest'],
    ['changed by me, I am a member there', [link('a')], { bpm: 92 }, 'Changed by you · Velvet StaticSuggest'],
    ['changed by me, I am an admin there', [link('b')], { bpm: 92 }, 'Changed by you · Night OwlsUpdate'],
    ['changed by the band', [link('a', { song: { ...base, bpm: 80 } })], {}, 'Velvet Static changed itSee'],
    ['nothing to do', [link('a')], {}, 'Same as Velvet Static'],
  ])('says what a tap leads to: %s', (_n, links, over, text) => {
    render(<SongStateRow song={{ ...(song as object), ...over } as never} links={links} canPropose onOpen={vi.fn()} />);
    expect(screen.getByTestId('my-song-state').textContent).toBe(text);
  });
});

describe('the same in the list', () => {
  it('says the band in full, and is readable in the row open now (its color is turned over)', () => {
    const { container, rerender } = render(<SongStateLine links={[link('b', { proposal: { id: 'p', status: 'pending' } as never }), link('a')]} song={song} />);
    expect(container.textContent).toBe('Waiting for Night Owls · 2 bands');
    expect(container.querySelector('.truncate')).toBeNull();
    expect(container.querySelector('.text-muted-foreground')).not.toBeNull();
    rerender(<SongStateLine on links={[link('a')]} song={song} />);
    expect(container.querySelector('.text-muted-foreground')).toBeNull();
  });
});

describe('the bands of a song', () => {
  beforeEach(() => {
    band.list = BANDS;
    Object.values(calls).forEach((f) => f.mockReset());
  });

  it('with several, a line each with its state and its one action, none selected', async () => {
    const on = show([link('a', { song: { ...base, bpm: 80 } }), link('b')]);
    expect(screen.queryByRole('radio')).toBeNull();
    const lines = within(screen.getByRole('list', { name: 'Your bands' })).getAllByRole('listitem');
    expect(lines.map((l) => l.textContent)).toEqual(['Velvet StaticChanged its songSee', 'Night OwlsSame as yoursOpen the song']);
    fireEvent.click(screen.getByRole('button', { name: 'Open the song · Night Owls' }));
    expect(on.onOpenInBand).toHaveBeenCalledWith('b', 'b-song');
    // The other one opens its own page, and there is a way back.
    fireEvent.click(screen.getByRole('button', { name: 'See · Velvet Static' }));
    expect(screen.getByText('What they changed')).toBeTruthy();
    calls.take.mockResolvedValue({ data: { status: 'taken', song: { id: 's', bpm: 80 } }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'All my bands' }));
    fireEvent.click(screen.getByRole('button', { name: 'See · Velvet Static' }));
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Take their change' }));
    await waitFor(() => expect(on.onSaved).toHaveBeenCalledWith({ id: 's', bpm: 80 }));
    // What I was looking at goes with it: the server writes nothing if it changed.
    expect(calls.take).toHaveBeenCalledWith('s', 'a', ['tempo'], { ...base, bpm: 80 });
  });

  it('says that my signs stay in my song, only where the band has a song without them', () => {
    const band_marks = { signs: [{ a: 'one|0|0', w: 'One', l: 0, t: 'Stop' }] };
    const said = () => screen.queryByText('Your signs stay in your song');
    const see = (l: SongLink[], over: object) => { show(l, over); return within(screen.getByTestId('song-bands-sheet')); };
    band.list = [BANDS[0]];
    see([link('a')], { bpm: 92, band_marks });
    expect(said()?.closest('ul')).toBe(screen.getByText('Tempo').closest('ul'));
    cleanup();
    see([link('a', { song: { ...base, band_marks } })], { bpm: 92, band_marks });
    expect(said()).toBeNull();
    cleanup();
    see([link('a')], { bpm: 92 });
    expect(said()).toBeNull();
    cleanup();
    // The band's news: nothing of mine is sent.
    see([link('a', { song: { ...base, bpm: 80 } })], { band_marks });
    expect(said()).toBeNull();
    // Taking theirs leaves what I wrote: said there, and only if I wrote something.
    expect(screen.getByText('Your own signs stay').closest('ul')).toBe(screen.getByText('Tempo').closest('ul'));
    cleanup();
    see([link('a', { base: { ...base, band_marks }, song: { ...base, band_marks, bpm: 80 } } as never)], { band_marks });
    expect(screen.queryByText('Your own signs stay')).toBeNull();
  });

  it('never sent: each band says what it needs, a member suggests and an admin adds', () => {
    show([]);
    expect(screen.getByRole('button', { name: 'Suggest · Velvet Static' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add · Night Owls' }));
    expect(screen.getByRole('button', { name: 'Add to Night Owls' })).toBeTruthy();
    expect(screen.queryByText('Message (optional)')).toBeNull();
  });

  it('in one band only: straight to what differs there', () => {
    show([link('a')], { bpm: 92 });
    expect(screen.getByText('What you changed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Suggest to Velvet Static' })).toBeTruthy();
  });

  it('opened about one band of several: its page, not the list', () => {
    render(<SongBandsSheet open about="a" song={song} links={[link('a', { song: { ...base, bpm: 80 } }), link('b')]} onClose={vi.fn()} onSaved={vi.fn()} onOpenInBand={vi.fn()} />);
    expect(screen.getByText('What they changed')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Your bands' })).toBeNull();
  });

  it('waiting: it can be taken back', async () => {
    calls.withdraw.mockResolvedValue({ error: null });
    const on = show([link('a', { song: null, proposal: { id: 'g', kind: 'new_song', status: 'pending', reason: null, created_at: '2026-12-24T12:00:00Z', reviewed_at: null, reviewer: null } })]);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw suggestion' }));
    await waitFor(() => expect(on.onClose).toHaveBeenCalled());
    expect(calls.withdraw).toHaveBeenCalledWith('g');
  });

  it('the band already has one by that name: nothing is sent, and it says so', async () => {
    calls.propose.mockResolvedValue({ data: { status: 'linked' }, error: null });
    band.list = [BANDS[0]];
    const on = show([]);
    fireEvent.click(screen.getByRole('button', { name: 'Suggest to Velvet Static' }));
    await screen.findByText(/already has a song with this title/);
    expect(on.onClose).not.toHaveBeenCalled();
  });
});
