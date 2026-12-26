/**
 * Move all lines (owner, 12-22): the lines of a timed song light a touch too
 * early or too late; I move them all together while the track plays.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { SyncLinesSheet } from '../SyncLinesSheet';
import { meterOf } from '@/lib/meter';
import { lyricsHash, validLineTiming, type LineTiming } from '@/lib/lineTiming';
import { msOfTicks } from '@/lib/syncLines';

const LYRICS = '# Verse\nLanterns on the water\nCounting every train\nHold the light';
/** 120 BPM, bar 1 at 1 s: the lines start at 2, 6 and 10 s. */
const timing = (over: Partial<LineTiming> = {}): LineTiming => ({ v: 1, hash: lyricsHash(LYRICS), at: [2, 10, 18], mode: 'tap', ...over });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'));
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = async (over: Partial<React.ComponentProps<typeof SyncLinesSheet>> = {}) => {
  const onSave = vi.fn(async (_t: LineTiming | null) => null as unknown);
  const onClose = vi.fn();
  render(
    <SyncLinesSheet
      songId="song-1"
      songTitle="Paper Boats"
      lyrics={LYRICS}
      meter={meterOf('4/4')}
      bpm={120}
      durationSeconds={null}
      trackUrl={async () => 'https://files.test/boats.m4a'}
      firstDownbeatMs={1000}
      tempo={null}
      stored={timing()}
      onSave={onSave}
      onClose={onClose}
      {...over}
    />,
  );
  const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
  await waitFor(() => expect(document.querySelector('audio')).toBeTruthy());
  const el = document.querySelector('audio')!;
  let now = 0;
  Object.defineProperty(el, 'currentTime', { configurable: true, get: () => now, set: (v: number) => (now = v) });
  const at = (s: number) => {
    now = s;
    fireEvent.timeUpdate(el);
  };
  return { dialog, onSave, onClose, at, now: () => now };
};
const press = (dialog: HTMLElement, name: string | RegExp) => fireEvent.click(within(dialog).getByRole('button', { name }));
const lit = () => document.querySelector('[data-move-lit]')?.textContent;

describe('Move all lines', () => {
  it('0.1 and 0.5 s, earlier and later: the line lit follows at once, Save writes them all', async () => {
    const { dialog, onSave, at } = await open();
    at(5.75); // 6 s minus the 0.3 s Live lights before
    expect(lit()).toBe('Counting every train');
    press(dialog, 'All lines 0.5 s later');
    expect(lit()).toBe('Lanterns on the water');
    press(dialog, 'All lines 0.1 s earlier');
    expect(within(dialog).getByText('0.4 s later than before. Save to keep it.')).toBeTruthy();
    press(dialog, 'Save');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toEqual(timing({ at: [2.8, 10.8, 18.8] }));
  });

  it('lines just tapped, saved and read back from the song move all together, on a track that slows down', async () => {
    const tempo = { segments: [{ at: 1000, bpm: 120 }, { at: 8000, bpm: 92 }] } as never;
    const first = await open({ stored: null, tempo });
    const tap = () => within(first.dialog).getByRole('button', { name: /^Tap/ });
    await waitFor(() => expect(tap()).not.toBeDisabled());
    for (const s of [2, 6, 10]) {
      first.at(s);
      fireEvent.click(tap());
    }
    press(first.dialog, 'Save');
    await waitFor(() => expect(first.onSave).toHaveBeenCalled());
    // As the database gives it back.
    const saved = validLineTiming(JSON.parse(JSON.stringify(first.onSave.mock.calls[0][0])), LYRICS);
    expect(saved).toEqual({ ...first.onSave.mock.calls[0][0], mode: 'tap' });
    cleanup();

    const again = await open({ stored: saved, tempo });
    expect(within(again.dialog).getByText('Not moved.')).toBeTruthy();
    again.at(5.75);
    expect(lit()).toBe('Counting every train');
    press(again.dialog, 'All lines 0.5 s later');
    press(again.dialog, 'All lines 0.1 s earlier');
    press(again.dialog, 'Save');
    await waitFor(() => expect(again.onSave).toHaveBeenCalled());
    const moved = again.onSave.mock.calls[0][0]!;
    const clock = { bpm: 120, meter: meterOf('4/4'), firstDownbeatMs: 1000, tempo };
    // 0.4 s of the track for each, whatever the tempo there.
    expect(moved.at.map((x) => Math.round(msOfTicks(x, clock) / 10) / 100)).toEqual([2.4, 6.4, 10.4]);
    expect({ ...moved, at: null }).toEqual({ ...saved, at: null });
  });

  it('the controls stay pinned only while tapping: over Move all lines they’d leave it no room with large text', async () => {
    const { dialog } = await open();
    expect(dialog.querySelector('[data-sync-controls]')!.className).not.toContain('sticky');
    press(dialog, /^Tap/);
    expect(dialog.querySelector('[data-sync-controls]')!.className).toContain('sticky');
  });

  it('back where they were: nothing to save, nothing asked', async () => {
    const { dialog, onClose } = await open();
    press(dialog, 'All lines 0.5 s later');
    press(dialog, 'All lines 0.5 s earlier');
    expect(within(dialog).getByText('Not moved.')).toBeTruthy();
    expect((within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    press(dialog, 'Close');
    expect(onClose).toHaveBeenCalled();
  });

  it('never before the track starts', async () => {
    const { dialog } = await open({ stored: timing({ at: [-1, 10, 18] }) }); // the first at 0.5 s
    press(dialog, 'All lines 0.5 s earlier');
    expect((within(dialog).getByRole('button', { name: 'All lines 0.1 s earlier' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog).getByRole('button', { name: 'All lines 0.5 s earlier' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a .lrc’s own moments move too, and what else is known of the lines stays', async () => {
    const { dialog, onSave } = await open({ stored: timing({ from: 'lrc', ms: [2000, 6000, 10000], retap: [1] }) });
    press(dialog, 'All lines 0.5 s earlier');
    press(dialog, 'Save');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toEqual(timing({ at: [1, 9, 17], from: 'lrc', ms: [1500, 5500, 9500], retap: [1] }));
  });

  it('over a tempo map: every line moves by the same time, not by the same beats', async () => {
    // 120 BPM from 1 s; 60 BPM from 5 s (beat 8).
    const tempo = { segments: [{ at: 1000, bpm: 120 }, { at: 5000, bpm: 60 }] } as never;
    const { dialog, onSave } = await open({ tempo, stored: timing({ at: [2, 10, 18] }) });
    press(dialog, 'All lines 0.5 s later');
    press(dialog, 'Save');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]!.at).toEqual([3, 10.5, 18.5]);
  });

  it('a line of the list plays from just before it', async () => {
    const { dialog, now } = await open();
    press(dialog, 'Play from “Hold the light”');
    expect(now()).toBe(8);
    expect(within(dialog).getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('closed before saving: it asks, and a phone that closed the app finds it again', async () => {
    const { dialog, onClose } = await open();
    press(dialog, 'All lines 0.5 s later');
    press(dialog, 'Close');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: /Save your changes\?/ })).toBeTruthy();
    cleanup();
    const again = await open();
    expect(within(again.dialog).getByText('0.5 s later than before. Save to keep it.')).toBeTruthy();
  });

  it('moved, then another tab: it still asks, says it, and Save moves them (review 12-22)', async () => {
    const { dialog, onSave, onClose } = await open();
    press(dialog, 'All lines 0.5 s later');
    fireEvent.click(within(dialog).getByText('Bars per line'));
    press(dialog, 'Close');
    expect(onClose).not.toHaveBeenCalled();
    const ask = screen.getByRole('dialog', { name: /Save your changes\?/ });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toEqual(timing({ at: [3, 11, 19] }));
  });

  it('timed anew since the move was kept: the move isn’t put on top of the new times', async () => {
    const { dialog } = await open();
    press(dialog, 'All lines 0.5 s later');
    cleanup();
    const again = await open({ stored: timing({ at: [4, 12, 20] }) });
    expect(within(again.dialog).getByText('Not moved.')).toBeTruthy();
  });

  it('a row of chords has its name in the list and in what is lit', async () => {
    const words = '# Intro\n[Am] [G]\n\n# Verse\nLanterns on the water';
    const { dialog, at } = await open({ lyrics: words, stored: { v: 1, hash: lyricsHash(words), at: [2, 10], mode: 'tap' } });
    expect(within(dialog).getByRole('button', { name: 'Play from “Chords only”' })).toBeTruthy();
    at(3);
    expect(lit()).toBe('Chords only');
  });

  it('tapping the lines anew takes over; a song not timed on the track has nothing to move', async () => {
    const { dialog } = await open();
    press(dialog, 'All lines 0.5 s later');
    press(dialog, /^Tap/);
    expect(document.querySelector('[data-move-lines]')).toBeNull();
    cleanup();
    localStorage.clear();
    await open({ stored: null });
    expect(document.querySelector('[data-move-lines]')).toBeNull();
  });
});
