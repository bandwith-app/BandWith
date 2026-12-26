import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongLink } from '@/lib/services/mySongs';
import type { BandAsk } from '@/lib/mySongs/bandAsk';
import { asksOf, UpdateBandsSheet, VersionsSheet } from '../SongVersions';

const calls = vi.hoisted(() => ({ propose: vi.fn(), bring: vi.fn(), links: vi.fn(), song: vi.fn(), toast: vi.fn() }));
vi.mock('@/lib/appToast', () => ({ showAppToast: calls.toast }));
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => null }));
vi.mock('@/lib/services/songs', async (o) => ({ ...(await o<object>()), getSong: calls.song }));
vi.mock('@/lib/services/mySongs', async (o) => ({ ...(await o<object>()), proposeSong: calls.propose, bringSongs: calls.bring, getSongLinks: calls.links }));

const BANDS = [{ id: 'vs', name: 'Velvet Static', user_role: 'admin' }, { id: 'no', name: 'Night Owls', user_role: 'member' }] as never[];
const words = { title: 'Porch Song', artist: 'Theo Castellan', key: 'G', bpm: 96, lyrics: '[G]One\n[D]Two', notes: null };
const song = (id: string, band_id: string, over: object = {}) => ({ id, band_id, status: 'ready', ...words, ...over }) as never as import('@/lib/services/songs').Song;
const MINE = song('m', 'me', { bpm: 104 });
const VS = song('v', 'vs');
const NO = song('n', 'no', { key: 'A', lyrics: '[A]One\n[E]Six' });
const link = (band_id: string, over: Partial<SongLink> = {}) => ({ id: band_id, song_id: 'm', band_id, band_name: '', source_song_id: '', base: words, member: true, song: words, files: null, proposal: null, ...over }) as SongLink;

beforeEach(() => {
  Object.values(calls).forEach((f) => f.mockReset());
  calls.song.mockImplementation(async (id: string) => ({ data: { m: MINE, v: VS, n: NO }[id] ?? null, error: null }));
});

describe('the versions of a song', () => {
  const show = (over: Partial<React.ComponentProps<typeof VersionsSheet>> = {}) => {
    const on = { onClose: vi.fn(), onPick: vi.fn(), onUpdate: vi.fn() };
    render(<VersionsSheet open versions={[MINE, NO, VS]} mine={MINE} shown={MINE} bands={BANDS} links={[link('vs')]} {...on} {...over} />);
    return on;
  };
  const rows = () => within(screen.getByTestId('versions-sheet')).getAllByRole('listitem').map((l) => l.textContent);

  it('says whose each is, who plays it and what differs from mine', async () => {
    const on = show();
    await waitFor(() => expect(rows()).toEqual([
      'My versionOnly you play this one',
      'Night OwlsEveryone in Night Owls plays this one1 line different · Key: A instead of G · Tempo: 96 instead of 104 BPM',
      'Velvet StaticEveryone in Velvet Static plays this oneTempo: 96 instead of 104 BPM',
    ]));
    expect(screen.getByRole('button', { name: /^My version/ }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Night Owls/ }));
    expect(on.onPick).toHaveBeenCalledWith(NO);
  });

  it('one thing to do: the band named; two bands, it asks which', async () => {
    const one = show({ versions: [MINE, VS] });
    fireEvent.click(await screen.findByRole('button', { name: 'Update Velvet Static' }));
    expect(one.onUpdate.mock.calls[0][0]).toMatchObject([{ bandId: 'vs', admin: true, parts: ['tempo'] }]);
  });

  it('several bands: it asks which', async () => {
    show();
    expect(await screen.findByRole('button', { name: 'Update the bands' })).toBeTruthy();
  });

  it('nothing to do when mine is theirs, or waits for their answer', async () => {
    show({ versions: [MINE, VS], links: [link('vs', { proposal: { id: 'p', status: 'pending' } as never })] });
    await waitFor(() => expect(rows()[1]).toContain('Waiting for an answer'));
    expect(screen.queryByRole('button', { name: /Update|Suggest/ })).toBeNull();
  });

  it('none of mine yet: mine is made from the one on screen, and opened', async () => {
    calls.bring.mockResolvedValue({ data: { added: 1 }, error: null });
    calls.links.mockResolvedValue({ data: [link('vs', { source_song_id: 'v' })], error: null });
    const on = show({ versions: [NO, VS], mine: null, shown: VS, links: [] });
    await waitFor(() => expect(rows()[0]).toContain('Key: A instead of G'));
    fireEvent.click(screen.getByRole('button', { name: 'Make my version' }));
    await waitFor(() => expect(on.onPick).toHaveBeenCalledWith(MINE));
    expect(calls.bring).toHaveBeenCalledWith('vs', { songIds: ['v'] });
    expect(calls.propose).not.toHaveBeenCalled();
  });
});

describe('after my version is saved', () => {
  const ASKS = asksOf(MINE, [{ song: NO, whole: null }, { song: VS, whole: null }], [link('vs'), link('no')], BANDS);
  const show = (asks: BandAsk[] = ASKS, first?: string) => {
    const onClose = vi.fn();
    render(<UpdateBandsSheet mine={MINE} asks={asks} first={first} saved onClose={onClose} />);
    return onClose;
  };
  const on = (name: string) => fireEvent.click(screen.getByRole('switch', { name }));

  it('no band is on, and closing sends nothing', () => {
    const onClose = show();
    screen.getAllByRole('switch').forEach((s) => expect(s.getAttribute('aria-checked')).toBe('false'));
    expect((screen.getByRole('button', { name: 'Choose a band' }) as HTMLButtonElement).disabled).toBe(true);
    // The same in both: said once.
    expect(screen.getAllByText('In yours: Tempo: 104 instead of 96 BPM')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Only my version' }));
    expect(onClose).toHaveBeenCalled();
    expect(calls.propose).not.toHaveBeenCalled();
  });

  it('only the band I turned on gets it', async () => {
    calls.propose.mockResolvedValue({ data: { status: 'added' }, error: null });
    const onClose = show();
    on('Velvet Static');
    fireEvent.click(screen.getByRole('button', { name: 'Update Velvet Static' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.propose.mock.calls).toEqual([['m', 'vs', '', words]]);
  });

  it('where I am a member it is a suggestion, and the button says send', () => {
    show();
    expect(screen.getByText('Suggest it to the admins')).toBeTruthy();
    on('Night Owls');
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  });

  it('one that fails says so; the one already sent isn’t sent twice', async () => {
    calls.propose.mockImplementation(async (_s: string, b: string) => (b === 'no' ? { data: { status: 'pending' }, error: null } : { data: { status: 'conflict' }, error: null }));
    const onClose = show();
    on('Night Owls');
    on('Velvet Static');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/^Velvet Static: The song changed/)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('switch', { name: 'Night Owls' })).toBeNull();
  });
});
