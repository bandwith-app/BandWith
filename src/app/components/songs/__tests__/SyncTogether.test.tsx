/**
 * Lyrics timing, Together: one switch between two neighboring lines of different voices, in the
 * lists of Tap along and Bars per line. On: the first stays lit until the line after the second.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { SyncLinesSheet } from '../SyncLinesSheet';
import { meterOf } from '@/lib/meter';
import { lyricsHash, type LineTiming } from '@/lib/lineTiming';

const LYRICS = '# Verse\n{v2}Wait for me by the river{/v2}\nI am on the late train home\n{v2}Leave the porch light on{/v2}\nTwo more stops to go\nNearly there';
const stored: LineTiming = { v: 1, hash: lyricsHash(LYRICS), at: [0, 5, 7, 14, 18], mode: 'tap' };
const inBars: LineTiming = { ...stored, at: [0, 7, 15, 22, 29], mode: 'bars', bars: [1.75, 2, 1.75, 1.75, 2] };
/** On: 8 bars of 4/4, more than any line lasts (the line after the second turns the first off). */
const ON = 32;

const sheet = (over: Partial<React.ComponentProps<typeof SyncLinesSheet>> = {}) => {
  const onSave = vi.fn(async (_t: LineTiming | null) => null as unknown);
  const onClose = vi.fn();
  const r = render(
    <SyncLinesSheet songId="song-1" songTitle="Late Train" lyrics={LYRICS} meter={meterOf('4/4')} bpm={120} durationSeconds={null} trackUrl={async () => 'https://files.test/late.m4a'} firstDownbeatMs={1000} tempo={null} stored={stored} onSave={onSave} onClose={onClose} {...over} />,
  );
  return { ...r, onSave, onClose };
};
const open = () => screen.findByRole('dialog', { name: /Lyrics timing/ });
const switches = (dialog: HTMLElement) => within(dialog).queryAllByRole('switch');
const turn = (dialog: HTMLElement, i = 0) => fireEvent.click(switches(dialog)[i]);
const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
const tab = (dialog: HTMLElement, name: string) => fireEvent.click(within(dialog).getByRole('tab', { name }));
const tapOnce = async (dialog: HTMLElement) => {
  await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
  fireEvent.click(within(dialog).getByRole('button', { name: /^Tap/ }));
};
const closing = async (dialog: HTMLElement, title: RegExp) => {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  return screen.findByRole('dialog', { name: title });
};
const key = `bw:sync-lines-draft:song-1:${lyricsHash(LYRICS)}`;
const draft = () => JSON.parse(localStorage.getItem(key) ?? 'null');

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) { this.dispatchEvent(new Event('play')); });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { this.dispatchEvent(new Event('pause')); });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Lyrics timing, Together', () => {
  it('a song with no such pair: no switch, no help, the same two tabs', async () => {
    sheet({ lyrics: 'One\nTwo', stored: null });
    const dialog = await open();
    for (const name of ['Bars per line', 'Tap along']) {
      tab(dialog, name);
      expect(switches(dialog)).toHaveLength(0);
      expect(dialog).not.toHaveTextContent(/together/i);
      expect(dialog.querySelector('[data-together], .border-l-\\[3px\\]')).toBeNull();
    }
  });

  it.each(['Tap along', 'Bars per line'])('%s: a switch between the two lines, off, named after both; one line of help', async (name) => {
    sheet();
    const dialog = await open();
    tab(dialog, name);
    expect(within(dialog).getAllByRole('tab')).toHaveLength(2);
    expect(switches(dialog)).toHaveLength(3);
    for (const s of switches(dialog)) expect(s).not.toBeChecked();
    expect(switches(dialog)[0]).toHaveAccessibleName('Together: “Wait for me by the river” and “I am on the late train home”');
    for (const x of switches(dialog)) expect(x).toHaveAccessibleDescription('Both lines stay lit while they sing together.');
    expect(within(dialog).getAllByText('Both lines stay lit while they sing together.')).toHaveLength(1);
    const items = within(dialog).getAllByRole('listitem').map((x) => x.textContent);
    expect(items[0]).toContain('Wait for me by the river');
    expect(items[1]).toContain('Together');
    expect(items[2]).toContain('I am on the late train home');
  });

  it('on: the first line stays as long as it can, and the two lines are joined in the list', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    const joined = () => within(dialog).getAllByRole('listitem').map((x) => x.className.includes('border-l-foreground'));
    expect(joined()).not.toContain(true);
    turn(dialog, 0);
    expect(switches(dialog)[0]).toBeChecked();
    expect(joined().slice(0, 5)).toEqual([true, true, true, false, false]);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, over: [[0, ON]] }));
  });

  it('6/8: as many bars', async () => {
    const at = [0, 12, 24, 36, 48];
    const { onSave } = sheet({ meter: meterOf('6/8'), stored: { ...stored, at } });
    turn(await open());
    save(await open());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, 48]] }));
  });

  it('saved in beats before: reads as on, and stays as it is when another pair changes', async () => {
    const { onSave } = sheet({ stored: { ...stored, over: [[0, 2]] } });
    const dialog = await open();
    expect(switches(dialog).map((s) => s.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    turn(dialog, 1);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, over: [[0, 2], [1, ON]] }));
  });

  it('turned off: the song is as it was, with nothing left over', async () => {
    const { onSave } = sheet({ stored: { ...stored, over: [[0, 2]] } });
    const dialog = await open();
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(stored));
  });

  it('lines not timed yet: in Tap along no switch until every line is tapped; in Bars per line it is there', async () => {
    const { onSave } = sheet({ stored: null });
    const dialog = await open();
    expect(switches(dialog)).toHaveLength(0);
    tab(dialog, 'Bars per line');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'bars', over: [[0, ON]] });
  });

  it('bars per line saved to the tick, also with parts of a bar, when only Together changes', async () => {
    const { onSave } = sheet({ stored: inBars });
    const dialog = await open();
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...inBars, over: [[0, ON]] }));
  });

  it('starts put by hand off the bars stay as they are too', async () => {
    const hand: LineTiming = { ...stored, at: [4, 11, 19, 26, 33], mode: 'bars', bars: [2, 2, 2, 2, 2] };
    const { onSave } = sheet({ stored: hand });
    const dialog = await open();
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...hand, over: [[0, ON]] }));
  });

  it('tapped lines are never replaced by the bars estimate, turned on in Bars per line', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    tab(dialog, 'Bars per line');
    turn(dialog);
    const ask = await closing(dialog, /Save your changes/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, over: [[0, ON]] }));
  });

  it.each([['with it on already', [[0, ON]] as [number, number][], 0], ['turned on and off again', undefined, 2]])('tapped lines, Save in Bars per line with no bars changed, %s: still the taps', async (_n, over, clicks) => {
    const was = { ...stored, ...(over ? { over } : {}) };
    const { onSave } = sheet({ stored: was });
    const dialog = await open();
    tab(dialog, 'Bars per line');
    for (let i = 0; i < clicks; i++) turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(was));
  });

  it('tapped lines, then the bars changed: the bars are saved, as before', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    tab(dialog, 'Bars per line');
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'More bars' })[0]);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'bars' });
  });

  it('two short lines, a new time signature: laid again too', async () => {
    const lyrics = 'One\nTwo';
    const { onSave } = sheet({ lyrics, meter: meterOf('3/4'), stored: { v: 1, hash: lyricsHash(lyrics), at: [0, 4], mode: 'bars', bars: [1, 1] } });
    save(await open());
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ at: [0, 3] });
  });

  it('a new timing keeps it on', async () => {
    const { onSave } = sheet({ stored: { ...stored, mode: 'bars', bars: [1, 1, 2, 1, 2], over: [[0, ON]] } });
    const dialog = await open();
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'More bars' })[0]);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'bars', bars: [2, 1, 2, 1, 2], over: [[0, ON]] });
  });

  it('bars changed, then turned on from Tap along: both are saved', async () => {
    const { onSave } = sheet({ stored: { ...stored, at: [0, 4, 8, 16, 20], mode: 'bars', bars: [1, 1, 2, 1, 2] } });
    const dialog = await open();
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'More bars' })[0]);
    tab(dialog, 'Tap along');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'bars', bars: [2, 1, 2, 1, 2], at: [0, 8, 12, 20, 24], over: [[0, ON]] });
  });

  it('every line tapped again, then turned on in Bars per line: the taps are what is saved', async () => {
    const { onSave } = sheet({ stored: { ...stored, at: [0, 4, 8, 16, 20], mode: 'bars', bars: [1, 1, 2, 1, 2] } });
    const dialog = await open();
    tab(dialog, 'Tap along');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    const el = document.querySelector('audio')!;
    let now = 0;
    Object.defineProperty(el, 'currentTime', { configurable: true, get: () => now, set: (v: number) => (now = v) });
    for (const x of [1, 4, 5, 9, 11]) { now = x; await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: /^Tap/ })); }); }
    tab(dialog, 'Bars per line');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'tap', at: [0, 6, 8, 16, 20], over: [[0, ON]] });
  });

  it('a new time signature, Together untouched: Save on Bars per line lays the lines again', async () => {
    const { onSave } = sheet({ meter: meterOf('3/4'), stored: { ...stored, at: [0, 8, 16, 24, 32], mode: 'bars', bars: [2, 2, 2, 2, 2] } });
    save(await open());
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ at: [0, 6, 12, 18, 24], bars: [2, 2, 2, 2, 2] });
  });
});

describe('Together, not saved yet', () => {
  it('closing asks first; Save keeps the times', async () => {
    const { onSave, onClose } = sheet();
    const dialog = await open();
    turn(dialog);
    const ask = await closing(dialog, /Save your changes/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, over: [[0, ON]] }));
    expect(onClose).toHaveBeenCalled();
  });

  it('on and off again: nothing to ask', async () => {
    const { onClose } = sheet();
    const dialog = await open();
    turn(dialog);
    turn(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    expect(draft()).toBeNull();
  });

  it('Discard: gone from this device', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    turn(dialog);
    expect(draft()).toEqual({ v: 1, mode: 'tap', taps: [], over: [[0, ON]] });
    const ask = await closing(dialog, /Save your changes/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard' }));
    expect(draft()).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('left half way and opened again, also with no track: still on', async () => {
    localStorage.setItem(key, JSON.stringify({ v: 1, mode: 'tap', taps: [], over: [[0, ON]] }));
    const { onSave } = sheet({ trackUrl: null });
    const dialog = await open();
    expect(switches(dialog)[0]).toBeChecked();
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, over: [[0, ON]] }));
  });

  it('Save and finish later keeps both the taps and Together', async () => {
    sheet();
    const dialog = await open();
    await tapOnce(dialog);
    turn(dialog);
    const ask = await closing(dialog, /Save 1 line/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Save and finish later' }));
    expect(draft()).toEqual({ v: 1, mode: 'tap', taps: [0], over: [[0, ON]] });
  });

  it('taps started, then turned on and saved in Bars per line: the taps stay here to finish later', async () => {
    const { onSave, onClose } = sheet();
    const dialog = await open();
    await tapOnce(dialog);
    tab(dialog, 'Bars per line');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith({ ...stored, over: [[0, ON]] });
    expect(draft()).toEqual({ v: 1, mode: 'tap', taps: [0] });
  });

  it('never timed, taps started, then turned on in Bars per line: the taps stay here too', async () => {
    const { onSave, onClose } = sheet({ stored: null });
    const dialog = await open();
    await tapOnce(dialog);
    tab(dialog, 'Bars per line');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'bars', over: [[0, ON]] });
    expect(draft()).toEqual({ v: 1, mode: 'tap', taps: [0] });
  });

  it('taps started, then only a look at Bars per line: closing asks about the taps, not the bars', async () => {
    sheet();
    const dialog = await open();
    await tapOnce(dialog);
    tab(dialog, 'Bars per line');
    const ask = await closing(dialog, /Save 1 line/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Save and finish later' }));
    // Opened again on the taps, not on the bars.
    expect(draft()).toEqual({ v: 1, mode: 'tap', taps: [0] });
  });

  it('back on Tap along the button says Play: the track was stopped', async () => {
    sheet();
    const dialog = await open();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Play' })).not.toBeDisabled());
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Play' })); });
    expect(within(dialog).getByRole('button', { name: 'Pause' })).toBeTruthy();
    tab(dialog, 'Bars per line');
    tab(dialog, 'Tap along');
    expect(within(dialog).getByRole('button', { name: 'Play' })).toBeTruthy();
  });
});

describe('Move all lines, with two voices at once', () => {
  const move = async (dialog: HTMLElement) => {
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'All lines 0.5 s later' })).not.toBeDisabled());
    fireEvent.click(within(dialog).getByRole('button', { name: 'All lines 0.5 s later' }));
  };
  const at = [1, 6, 8, 15, 19];

  it('both voices move, and stay together for as long as before', async () => {
    const { onSave } = sheet({ stored: { ...stored, over: [[0, 2], [1, ON]] } });
    const dialog = await open();
    await move(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, 2], [1, ON]] }));
  });

  it('moved, and a pair turned on: one Save, both', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    await move(dialog);
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, ON]] }));
  });

  it('a pair turned on, then moved: one Save, both', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    turn(dialog);
    await move(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, ON]] }));
  });

  it('lines from a .lrc file: they stay the file’s, moved, with the pair', async () => {
    const lrc: LineTiming = { ...stored, from: 'lrc', ms: [1000, 3500, 4500, 8000, 10000] };
    const { onSave } = sheet({ stored: lrc });
    const dialog = await open();
    turn(dialog);
    await move(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...lrc, at, ms: [1500, 4000, 5000, 8500, 10500], over: [[0, ON]] }));
  });

  it('moved, a pair on, then lines tapped again and left for later: the taps and the pair stay here', async () => {
    const first = sheet();
    const dialog = await open();
    await move(dialog);
    turn(dialog);
    await tapOnce(dialog);
    const ask = await closing(dialog, /Save 1 line\?/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Save and finish later' }));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    expect(first.onSave).not.toHaveBeenCalled();
    expect(draft()).toMatchObject({ taps: [expect.any(Number)], over: [[0, ON]], shift: 500, from: stored.at });
    // Opened again, the tap undone: the lines are where I had moved them.
    first.unmount();
    const { onSave } = sheet();
    const again = await open();
    await waitFor(() => expect(within(again).getByRole('button', { name: 'Undo' })).not.toBeDisabled());
    fireEvent.click(within(again).getByRole('button', { name: 'Undo' }));
    save(again);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, ON]] }));
  });

  it('moved, then a pair turned on in Bars per line: the move is saved, never the bars estimate', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    await move(dialog);
    tab(dialog, 'Bars per line');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, ON]] }));
  });

  it('left half way and opened again: the move and the pair are both still there', async () => {
    const first = sheet();
    const dialog = await open();
    await move(dialog);
    turn(dialog);
    first.unmount();
    const { onSave } = sheet();
    const again = await open();
    await waitFor(() => expect(within(again).getByRole('button', { name: 'All lines 0.5 s later' })).not.toBeDisabled());
    save(again);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, ON]] }));
  });

  it('moved, nothing else: closing asks about the changes, not about bars per line', async () => {
    sheet();
    const dialog = await open();
    await move(dialog);
    await closing(dialog, /Save your changes\?/);
  });

  it('bars changed in the other tab are never saved over the lines Tap along shows', async () => {
    const { onSave } = sheet({ stored: { ...stored, from: 'lrc', ms: [1000, 3500, 4500, 8000, 10000] } });
    const dialog = await open();
    tab(dialog, 'Bars per line');
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'More bars' })[0]);
    tab(dialog, 'Tap along');
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, from: 'lrc', ms: [1000, 3500, 4500, 8000, 10000], over: [[0, ON]] }));
  });

  it('bars changed, then closed from Tap along: the question names the bars, and saves them', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    tab(dialog, 'Bars per line');
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'More bars' })[0]);
    tab(dialog, 'Tap along');
    const ask = await closing(dialog, /Save the bars per line\?/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ mode: 'bars' });
  });

  it('a tap by mistake after moving: Together in Bars per line saves the lines where I moved them', async () => {
    const { onSave } = sheet();
    const dialog = await open();
    await move(dialog);
    await tapOnce(dialog);
    tab(dialog, 'Bars per line');
    turn(dialog);
    save(dialog);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ ...stored, at, over: [[0, ON]] }));
  });

  // 120 BPM, bar 1 at 1 s: the lines start at 1, 3.5, 4.5, 8 and 10 s.
  const trackAt = (s: number) => {
    const el = document.querySelector('audio')!;
    let now = s;
    Object.defineProperty(el, 'currentTime', { configurable: true, get: () => now, set: (v: number) => (now = v) });
    fireEvent.timeUpdate(el);
    return el;
  };
  const lit = (dialog: HTMLElement) => Array.from(dialog.querySelectorAll('[data-move-lit] > span')).map((x) => x.textContent);

  it('Lit in Live now: both lines of a pair, until the next one', async () => {
    sheet({ stored: { ...stored, over: [[0, ON], [2, 2]] } });
    const dialog = await open();
    await waitFor(() => expect(document.querySelector('audio')).toBeTruthy());
    trackAt(3.6);
    await waitFor(() => expect(lit(dialog)).toEqual(['Wait for me by the river', 'I am on the late train home']));
    trackAt(5);
    await waitFor(() => expect(lit(dialog)).toEqual(['Leave the porch light on']));
    trackAt(8.5);
    await waitFor(() => expect(lit(dialog)).toEqual(['Leave the porch light on', 'Two more stops to go']));
    trackAt(9.1);
    await waitFor(() => expect(lit(dialog)).toEqual(['Two more stops to go']));
  });

  it('after a look at Bars per line: the line lit is still there, and a line plays from its own start', async () => {
    sheet();
    const dialog = await open();
    await waitFor(() => expect(document.querySelector('audio')).toBeTruthy());
    trackAt(9);
    tab(dialog, 'Bars per line');
    tab(dialog, 'Tap along');
    expect(lit(dialog)).toEqual(['Two more stops to go']);
    const el = trackAt(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Play from “I am on the late train home”' }));
    fireEvent.loadedMetadata(el);
    expect(el.currentTime).toBe(1.5);
  });
});
