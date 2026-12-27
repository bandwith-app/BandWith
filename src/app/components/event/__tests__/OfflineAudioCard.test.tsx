import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const store = new Set<string>();
const fail = new Map<string, 'link' | 'offline'>();
vi.mock('@/lib/regiaAudio', () => ({
  audioSession: () => () => true,
  cachedAudio: vi.fn(async (refs: string[]) => new Set(refs.filter((r) => store.has(r)))),
  downloadAudio: vi.fn(async (ref: string, onProgress?: (p: number | null) => void) => {
    onProgress?.(0.5);
    await new Promise((r) => setTimeout(r, 5));
    const reason = fail.get(ref);
    if (reason) return { ok: false, reason };
    store.add(ref);
    return { ok: true };
  }),
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'admin-1' }));

const net = vi.hoisted(() => ({ mobile: false, change: [] as (() => void)[] }));
vi.mock('@/lib/connection', () => ({ notOnWifi: () => net.mobile, onConnectionChange: (fn: () => void) => (net.change.push(fn), () => undefined) }));
vi.mock('@/lib/livePackStatus', () => ({ saveProfileChoice: async () => undefined }));

import { OfflineAudioCard } from '../OfflineAudioCard';
import { downloadAudio } from '@/lib/regiaAudio';

const songs = [
  { title: 'Volare', audio: 'a1' },
  { title: 'Azzurro', audio: 'a2' },
  { title: 'Senza audio' },
];

beforeEach(() => {
  store.clear();
  fail.clear();
  vi.mocked(downloadAudio).mockClear();
  net.mobile = false;
  net.change = [];
  localStorage.clear();
});
afterEach(cleanup);

describe('Audio on this device (gig setlist)', () => {
  it('says how many song files are on the device and downloads the rest on Download', async () => {
    store.add('a1');
    render(<OfflineAudioCard songs={songs} />);
    expect(await screen.findByText('Audio on this device 1/2')).toBeTruthy();
    expect(downloadAudio).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Download audio' }));
    expect(await screen.findByText('Audio on this device 2/2')).toBeTruthy();
    expect(screen.getByText('Ready: the stage manager plays it without internet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download audio' })).toBeNull();
    expect(downloadAudio).toHaveBeenCalledTimes(1);
  });

  it('a setlist to read: one row, what is missing and Download; what it is for still read out; gone when done', async () => {
    store.add('a1');
    render(<OfflineAudioCard personal line songs={songs} />);
    const line = await screen.findByRole('group', { name: 'Audio on this device' });
    expect(line.className).not.toContain('bg-card');
    expect(screen.getByText('1 recording not on this device')).toBeTruthy();
    expect(screen.getByText('Download it now: the songs play with no internet.').className).toContain('sr-only');
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(screen.queryByRole('group')).toBeNull());
    expect(downloadAudio).toHaveBeenCalledTimes(1);
  });

  it('a setlist to read with nothing on the device: how many; one that fails stays, with why and Try again', async () => {
    fail.set('a2', 'link');
    render(<OfflineAudioCard personal line songs={songs} />);
    expect(await screen.findByText('2 recordings not on this device')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByText('Azzurro')).toBeTruthy();
    expect(screen.getByText('1 recording not on this device')).toBeTruthy();
  });

  it('shows the progress while downloading', async () => {
    render(<OfflineAudioCard songs={songs} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download audio' }));
    expect(await screen.findByText(/Downloading 0\/2 · \d+%/)).toBeTruthy();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(await screen.findByText('Audio on this device 2/2')).toBeTruthy();
  });

  it('a song that can’t be downloaded: which one, why, and Try again', async () => {
    fail.set('a2', 'link');
    render(<OfflineAudioCard songs={songs} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download audio' }));
    expect(await screen.findByText('Azzurro')).toBeTruthy();
    expect(screen.getByText(/The link doesn’t give an audio file/)).toBeTruthy();
    expect(screen.getByText('Audio on this device 1/2')).toBeTruthy();
    fail.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Audio on this device 2/2')).toBeTruthy();
  });

  it('auto: downloads by itself (the days before the gig)', async () => {
    render(<OfflineAudioCard songs={songs} auto />);
    await waitFor(() => expect(downloadAudio).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Audio on this device 2/2')).toBeTruthy();
  });

  describe('"Wi-Fi only" on', () => {
    const tick = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));
    beforeEach(() => localStorage.setItem('bw-live-pack:admin-1', JSON.stringify({ auto: true, events: [], wifiOnly: true })));

    it('auto waits on mobile data, and comes down when the Wi-Fi is back', async () => {
      net.mobile = true;
      render(<OfflineAudioCard songs={songs} auto userId="admin-1" />);
      await tick();
      expect(downloadAudio).not.toHaveBeenCalled();
      net.mobile = false;
      act(() => net.change.forEach((fn) => fn()));
      expect(await screen.findByText('Audio on this device 2/2')).toBeTruthy();
    });

    it('auto: the Wi-Fi goes in the middle, the next song doesn’t start', async () => {
      // Gone while the first song comes down, whatever the machine's speed.
      vi.mocked(downloadAudio).mockImplementationOnce(async (ref) => {
        net.mobile = true;
        store.add(ref);
        return { ok: true };
      });
      render(<OfflineAudioCard songs={songs} auto userId="admin-1" />);
      await waitFor(() => expect(downloadAudio).toHaveBeenCalledTimes(1));
      await tick();
      expect(downloadAudio).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Download audio' })).toBeTruthy();
    });

    it('Download, asked for by hand, brings them on mobile data too', async () => {
      net.mobile = true;
      render(<OfflineAudioCard songs={songs} auto userId="admin-1" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Download audio' }));
      expect(await screen.findByText('Audio on this device 2/2')).toBeTruthy();
    });
  });

  it('says "gig" on a gig and "rehearsal" on a rehearsal', async () => {
    render(<OfflineAudioCard songs={songs} />);
    expect(await screen.findByText('Download it now: at the gig the stage manager plays it without internet.')).toBeTruthy();
    cleanup();
    render(<OfflineAudioCard songs={songs} rehearsal />);
    expect(await screen.findByText('Download it now: at the rehearsal the stage manager plays it without internet.')).toBeTruthy();
    expect(screen.queryByText(/at the gig/)).toBeNull();
  });

  it('no song with audio: nothing shown', () => {
    const { container } = render(<OfflineAudioCard songs={[{ title: 'Senza audio' }]} />);
    expect(container.textContent).toBe('');
  });
});
