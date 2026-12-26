import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const m = vi.hoisted(() => ({ kept: new Set<string>(), fail: null as null | 'offline' }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'member-1' }));
vi.mock('@/lib/regiaAudio', () => ({
  audioSession: () => () => true,
  cachedAudio: async (refs: string[]) => new Set(refs.filter((r) => m.kept.has(r))),
  downloadAudio: async (ref: string) => {
    if (m.fail) return { ok: false, reason: m.fail };
    m.kept.add(ref);
    window.dispatchEvent(new Event('bw:saved-audio'));
    return { ok: true };
  },
  removeSavedAudio: async (ref: string) => {
    m.kept.delete(ref);
    window.dispatchEvent(new Event('bw:saved-audio'));
    return true;
  },
}));
import { SavedAudioRow } from '../SavedAudioRow';

beforeEach(() => {
  m.kept.clear();
  m.fail = null;
});
afterEach(cleanup);

describe('a song saved on this device', () => {
  it('any member saves it, sees it saved, and takes it off', async () => {
    render(<SavedAudioRow audioUrl="sb://song-files/a.mp3" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save on this device' }));
    expect(await screen.findByText('Saved on this device')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByRole('button', { name: 'Save on this device' })).toBeTruthy();
  });

  it('a recording and its backing track: one row, both saved and both taken off', async () => {
    m.kept.add('sb://song-files/a.mp3');
    render(<SavedAudioRow audioUrl="sb://song-files/a.mp3" andUrl="sb://song-files/b.mp3" />);
    expect(await screen.findByText('Audio on this device 1/2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save on this device' }));
    expect(await screen.findByText('Saved on this device')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(m.kept.size).toBe(0));
  });

  it('no internet: says why and offers to try again', async () => {
    m.fail = 'offline';
    render(<SavedAudioRow audioUrl="sb://song-files/a.mp3" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save on this device' }));
    expect(await screen.findByText(/it isn’t on this device yet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('not offered on the web for a Google Drive link (it can’t be fetched there)', async () => {
    const { container } = render(<SavedAudioRow audioUrl="https://drive.google.com/file/d/1uTwikmaGFomAQeIqU3HxPYYmIdU-o-9j/view" />);
    await waitFor(() => expect(container.textContent).toBe(''));
  });
});
