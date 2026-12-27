import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongLink } from '@/lib/services/mySongs';
import { isOnlyMine, keepOnlyMine } from '@/lib/mySongs/onlyMine';
import { asksOf, UpdateBandsSheet, VersionsSheet, type VersionAsk } from '../SongVersions';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';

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
  localStorage.clear();
  Object.values(calls).forEach((f) => f.mockReset());
  calls.song.mockImplementation(async (id: string) => ({ data: { m: MINE, v: VS, n: NO }[id] ?? null, error: null }));
});

describe('the versions of a song', () => {
  const show = (over: Partial<React.ComponentProps<typeof VersionsSheet>> = {}) => {
    const on = { onClose: vi.fn(), onPick: vi.fn(), onUpdate: vi.fn(), onClash: vi.fn() };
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
    let made = (_: unknown) => {};
    calls.bring.mockReturnValue(new Promise((go) => (made = go)));
    const on = show({ versions: [NO, VS], mine: null, shown: VS, links: [] });
    await waitFor(() => expect(rows()[0]).toContain('Key: A instead of G'));
    const make = screen.getByRole('button', { name: 'Make mine' }) as HTMLButtonElement;
    React.act(() => {
      make.click();
      make.click();
    });
    expect(make.disabled).toBe(true);
    expect(calls.bring).toHaveBeenCalledTimes(1);
    made({ data: { added: 1 }, error: null, links: [link('vs', { source_song_id: 'v' })] });
    await waitFor(() => expect(on.onPick).toHaveBeenCalledWith(MINE));
    expect(calls.bring).toHaveBeenCalledWith('vs', { songIds: ['v'] });
    expect(calls.propose).not.toHaveBeenCalled();
    expect(calls.toast).toHaveBeenCalledWith('Your version is in My songs', 'success');
  });

  it('we both changed the same thing: it says why there is no button, and leads to where one is picked', async () => {
    const theirs = { ...words, bpm: 90 };
    const on = show({ versions: [MINE, VS], links: [link('vs', { song: theirs })] });
    const why = await screen.findByRole('button', { name: 'You both changed “Tempo”: see what changed' });
    expect(screen.queryByRole('button', { name: /^(Update|Suggest)/ })).toBeNull();
    fireEvent.click(why);
    expect(on.onClash).toHaveBeenCalledWith('vs');
  });

  it('the words, said as the words', async () => {
    const mine = song('m', 'me', { lyrics: '[G]One\n[D]Three' });
    show({ versions: [mine, VS], mine, shown: mine, links: [link('vs', { song: { ...words, lyrics: '[G]One\n[D]Four' } })] });
    expect(await screen.findByRole('button', { name: 'You both changed the words: see what changed' })).toBeTruthy();
  });
});

describe('after my version is saved', () => {
  const ASKS = asksOf(MINE, [{ song: NO, whole: null }, { song: VS, whole: null }], [link('vs'), link('no')], BANDS);
  const [NIGHT, VELVET] = ASKS;
  const show = (asks: VersionAsk[] = ASKS) => {
    const onClose = vi.fn();
    render(<UpdateBandsSheet mine={MINE} asks={asks} saved onClose={onClose} />);
    return onClose;
  };
  const on = (name: string) => fireEvent.click(screen.getByRole('switch', { name }));
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

  it('one band where I decide: no switch, one tap', async () => {
    calls.propose.mockResolvedValue({ data: { status: 'added' }, error: null });
    const onClose = show([VELVET]);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('In yours: Tempo: 104 instead of 96 BPM')).toBeTruthy();
    expect(screen.getByText('Everyone in Velvet Static will play it this way.')).toBeTruthy();
    fireEvent.click(button('Update Velvet Static'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.propose.mock.calls).toEqual([['m', 'vs', '', words]]);
  });

  it('no signal: it says so before the tap, keeps the answer here, and "Only my version" takes it back', async () => {
    setOfflineQueueUser('me');
    reportNetworkStatus(false);
    try {
      const onClose = show([VELVET]);
      expect(screen.getByText('No connection. It’s sent when you’re back online.')).toBeTruthy();
      fireEvent.click(button('Update Velvet Static'));
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(calls.propose).not.toHaveBeenCalled();
      expect(calls.toast).toHaveBeenCalledWith('Saved on this device, sent when you’re back online.', 'success');
      expect((await getPendingMutations()).map((m) => [m.type, m.payload.songId, m.payload.theirId, m.payload.band, m.payload.seen.bpm, m.payload.mine.bpm])).toEqual([['share_version', 'm', 'v', 'Velvet Static', 96, 104]]);
      cleanup();
      show([VELVET]);
      fireEvent.click(button('Only my version'));
      await waitFor(async () => expect(await getPendingMutations()).toEqual([]));
    } finally {
      reportNetworkStatus(true);
    }
  });

  it('one band where I am a member: suggested, and its admin decides', () => {
    show([NIGHT]);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Suggest it to the band too?' })).toBeTruthy();
    expect(screen.getByText('The admin decides')).toBeTruthy();
    expect(button('Suggest to Night Owls').disabled).toBe(false);
  });

  it('two bands: none is on, and closing sends nothing', () => {
    const onClose = show();
    screen.getAllByRole('switch').forEach((s) => expect(s.getAttribute('aria-checked')).toBe('false'));
    expect(screen.getByText('Choose a band')).toBeTruthy();
    expect(button('Update').disabled).toBe(true);
    // The same in both: said once.
    expect(screen.getAllByText('In yours: Tempo: 104 instead of 96 BPM')).toHaveLength(1);
    fireEvent.click(button('Only my version'));
    expect(onClose).toHaveBeenCalled();
    expect(calls.propose).not.toHaveBeenCalled();
  });

  it('only the band I turned on gets it', async () => {
    calls.propose.mockResolvedValue({ data: { status: 'added' }, error: null });
    const onClose = show();
    on('Velvet Static');
    fireEvent.click(button('Update Velvet Static'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.propose.mock.calls).toEqual([['m', 'vs', '', words]]);
  });

  it('the button says what it does: suggest, update, or both', () => {
    show();
    on('Night Owls');
    expect(button('Suggest')).toBeTruthy();
    on('Velvet Static');
    expect(button('Send: Update and suggest')).toBeTruthy();
    on('Night Owls');
    expect(button('Update Velvet Static')).toBeTruthy();
    cleanup();
    show([VELVET, { ...NIGHT, admin: true }]);
    on('Night Owls');
    on('Velvet Static');
    expect(button('Update 2 bands')).toBeTruthy();
  });

  it('"Only my version" is kept for this song; closing isn’t an answer', () => {
    const onClose = show([VELVET]);
    fireEvent.click(button('Close'));
    expect(onClose).toHaveBeenCalled();
    expect(isOnlyMine('m')).toBe(false);
    fireEvent.click(button('Only my version'));
    expect(isOnlyMine('m')).toBe(true);
    expect(isOnlyMine('another')).toBe(false);
  });

  it('sent later from Versions: it may ask again', async () => {
    keepOnlyMine('m');
    calls.propose.mockResolvedValue({ data: { status: 'added' }, error: null });
    const onClose = show([VELVET]);
    fireEvent.click(button('Update Velvet Static'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(isOnlyMine('m')).toBe(false);
  });

  it('one that fails says so; the one already sent isn’t sent twice', async () => {
    calls.propose.mockImplementation(async (_s: string, b: string) => (b === 'no' ? { data: { status: 'pending' }, error: null } : { data: { status: 'conflict' }, error: null }));
    const onClose = show();
    on('Night Owls');
    on('Velvet Static');
    fireEvent.click(button('Send: Update and suggest'));
    expect(await screen.findByText(/^Velvet Static: The song changed/)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('switch', { name: 'Night Owls' })).toBeNull();
    expect(screen.getByRole('switch', { name: 'Velvet Static' }).getAttribute('aria-checked')).toBe('true');
  });
});
