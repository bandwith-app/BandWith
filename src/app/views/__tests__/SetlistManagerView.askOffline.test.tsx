/**
 * The question after a Save of mine, in an app opened with no signal (two-person journey, N2). Only the network and the
 * signed-in person are stood in for: my place, the links and both songs come from the copies kept on this device,
 * and the list, the song's page and its editor are the real ones.
 */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const net = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => {
  const user = { id: 'me' };
  const down = async () => ({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
  const chain: any = new Proxy({}, { get: (_, k) => (k === 'then' ? (yes: any, no: any) => down().then(yes, no) : () => chain) });
  const channel: any = { on: () => channel, subscribe: () => channel, unsubscribe: () => undefined };
  return {
    isDemoMode: false,
    supabase: { from: () => chain, rpc: net.rpc, channel: () => channel, removeChannel: () => undefined, auth: { getUser: async () => ({ data: { user } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) } },
    getSafeUser: async () => ({ data: { user } }),
    getSessionOfflineSafe: async () => ({ session: { user }, offline: true }),
  };
});
const auth = vi.hoisted(() => ({ user: { id: 'me' }, profile: null }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));
vi.mock('@/lib/spotlight', async (o) => ({ ...(await o<object>()), useSpotAsk: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import BandContext from '@/lib/BandContext';
import { RepertoirePlaces } from '@/app/components/mysongs/RepertoirePlaces';
import { SongBandsSheet } from '@/app/components/mysongs/SongBandsSheet';
import { keepLinks, keepMySpace } from '@/lib/mySongs/kept';
import { isOnlyMine, keepOnlyMine } from '@/lib/mySongs/onlyMine';
import { keepRepertoire } from '@/lib/offline/repertoire';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import type { SongLink } from '@/lib/services/mySongs';
import type { Song } from '@/lib/services/songs';
import { SetlistManagerView } from '../SetlistManagerView';

const VS = { id: 'vs', name: 'Velvet Static', user_role: 'member', members: [], created_at: '', updated_at: '' };
const app = { bands: [VS], selectedBand: VS, isAdmin: false, currentMemberRole: 'member', loading: false, error: null, selectBand: vi.fn(), refreshBands: vi.fn(), refreshMembers: vi.fn() } as never;
const fields = { title: 'Ferry Lights', artist: 'Hudson Line', key: 'G', bpm: 100, duration_seconds: 200, lyrics: '# Verse 1\n[G]Lights on the [D]river', notes: null };
const theirs = { id: 's2', band_id: 'vs', status: 'ready', updated_at: 't1', ...fields } as unknown as Song;
const mine = { id: 'm2', band_id: 'my-space', status: 'ready', updated_at: 't1', ...fields } as unknown as Song;
const link = { id: 'l', song_id: 'm2', band_id: 'vs', band_name: 'Velvet Static', source_song_id: 's2', base: fields, member: true, song: fields, files: null, proposal: null } as unknown as SongLink;

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem('bw-my-songs', 'on');
  net.rpc.mockReset().mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
  setOfflineQueueUser('me');
  await keepMySpace('me', 'my-space');
  await keepLinks('me', 'my-space', [link]);
  await keepRepertoire('me', 'vs', { songs: [theirs], setlists: [], savedAt: Date.now() });
  await keepRepertoire('me', 'my-space', { songs: [mine], setlists: [], savedAt: Date.now() });
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
});

/** The app opened with no signal: My songs, the song, Edit song, another tempo, Save. */
const editMine = async () => {
  render(
    <BandContext.Provider value={app}>
      <RepertoirePlaces askedMine={1}>
        <SetlistManagerView onClose={() => undefined} />
      </RepertoirePlaces>
    </BandContext.Provider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /^Ferry Lights/ }));
  const page = await screen.findByRole('dialog', { name: 'Ferry Lights' });
  fireEvent.click(within(page).getByRole('button', { name: 'Options', hidden: true }));
  fireEvent.click(await screen.findByRole('button', { name: /^Edit song/, hidden: true }));
  await screen.findByTestId('song-editor');
  if (!screen.queryByLabelText('BPM')) fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
  fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '104' } });
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })));
};

it('asks if the band should have it too, from the copies kept here', async () => {
  await editMine();
  expect(await screen.findByTestId('update-bands-sheet')).toBeTruthy();
});

it('asks also when "Only my version" was followed by a proposal whose answer never came back', async () => {
  // Answered once; then proposed, and the app closed on the button: the server had it, this device never heard.
  keepOnlyMine('m2');
  net.rpc.mockReturnValue(new Promise(() => undefined));
  const sheet = render(
    <BandContext.Provider value={app}>
      <SongBandsSheet open song={{ ...mine, bpm: 92 } as Song} links={[link]} onClose={() => undefined} onSaved={() => undefined} onOpenInBand={() => undefined} />
    </BandContext.Provider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest to Velvet Static' }));
  await waitFor(() => expect(net.rpc).toHaveBeenCalledWith('bw_propose_song', expect.anything()));
  sheet.unmount();
  net.rpc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
  await editMine();
  expect(await screen.findByTestId('update-bands-sheet')).toBeTruthy();
});

it('stays quiet for a song I keep for me', async () => {
  keepOnlyMine('m2');
  await editMine();
  await screen.findByText(/^Saved on this device/).catch(() => undefined);
  expect(screen.queryByTestId('update-bands-sheet')).toBeNull();
  expect(isOnlyMine('m2')).toBe(true);
});
