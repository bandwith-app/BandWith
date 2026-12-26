import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const flags = vi.hoisted(() => ({ v2: true }));
vi.mock('@/lib/liveV2', () => ({ useLiveV2: () => flags.v2 }));
const svc = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(async () => ({ error: null as unknown })),
}));
vi.mock('@/lib/services/lineTimings', () => ({ loadLineSync: svc.load, saveLineTiming: svc.save }));
// Laptop pose on demand (iPhone Duo half folded, horizontal fold).
const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/lib/posture', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/posture')>();
  const laptop = { posture: 'tabletop', fold: { orientation: 'horizontal', x: 0, y: 455, width: 669, height: 40 } };
  return {
    ...real,
    usePosture: () => (pose.laptop ? { ...real.getPosture(), ...laptop } : real.usePosture()),
  };
});
vi.mock('@/lib/services/songFiles', () => ({
  isStoredSongFile: (v?: string | null) => !!v && v.startsWith('song-files/'),
  resolveSongFileUrl: async (v: string) => `https://files.test/${v}`,
}));

import { SyncLinesField } from '../SyncLinesField';
import { SyncLinesSheet } from '../SyncLinesSheet';
import { meterOf } from '@/lib/meter';
import { timingFromBars } from '@/lib/lineTiming';
import { barsPerLineEstimate, timingFromTaps } from '@/lib/syncLines';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';
import { audioKey } from '@/lib/tempoMap';

// Live-ready songs, part 3 (docs/plans/live-ready-songs.md §5): Sync lines.
const AUDIO = 'song-files/band-1/ferry-lights.m4a';
const LYRICS = rowThenLines.lyrics;
const fourFour = meterOf('4/4');
const stored = (over: Record<string, unknown> = {}) => ({
  lyrics: LYRICS,
  bpm: 120,
  timeSignature: '4/4',
  durationSeconds: 30,
  lineTiming: null,
  tempoMap: null,
  firstDownbeatMs: 1000,
  chart: null,
  ...over,
});

beforeEach(() => {
  flags.v2 = true;
  pose.laptop = false;
  svc.load.mockReset();
  svc.load.mockResolvedValue({ source: stored(), error: null });
  svc.save.mockClear();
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

const field = (over: Partial<React.ComponentProps<typeof SyncLinesField>> = {}) =>
  render(
    <SyncLinesField
      bandId="band-1"
      isAdmin
      songId="song-1"
      songTitle="Ferry Lights"
      lyrics={LYRICS}
      audio={AUDIO}
      pendingAudio={false}
      bpm={120}
      timeSignature="4/4"
      meter={fourFour}
      {...over}
    />,
  );

const row = () => screen.findByRole('button', { name: /Lyrics timing/ });

describe('Song form › Sync lines: the row', () => {
  it('an admin, live v2, a saved song with lyrics: estimated until synced', async () => {
    field();
    await waitFor(async () => expect(await row()).toHaveTextContent('Estimated from the song’s length.'));
    expect(await row()).not.toBeDisabled();
  });

  it('live v2 off, a member, a new song, or no lines: no row', () => {
    flags.v2 = false;
    const r = field();
    expect(screen.queryByRole('button', { name: /Lyrics timing/ })).toBeNull();
    r.unmount();
    flags.v2 = true;
    for (const over of [{ isAdmin: false }, { songId: undefined }, { lyrics: '' }]) {
      const x = field(over);
      expect(screen.queryByRole('button', { name: /Lyrics timing/ })).toBeNull();
      x.unmount();
    }
  });

  it('synced (tapped, or bars per line), or made for other words: says so', async () => {
    svc.load.mockResolvedValue({ source: stored({ lineTiming: timingFromBars(LYRICS, barsPerLineEstimate({ lyrics: LYRICS, bpm: 120 }), 4) }), error: null });
    const a = field();
    await waitFor(async () => expect(await row()).toHaveTextContent('Synced: bars per line'));
    a.unmount();
    svc.load.mockResolvedValue({ source: stored({ lineTiming: { v: 1, hash: 'deadbeef', at: [0], mode: 'tap' } }), error: null });
    field();
    await waitFor(async () => expect(await row()).toHaveTextContent('Lines need a new sync: the words changed.'));
  });

  it('words or tempo changed in this edit: save the song first', async () => {
    const a = field({ lyrics: `${LYRICS}\nOne more line` });
    await waitFor(async () => expect(await row()).toHaveTextContent('Save the song with its new words first.'));
    expect(await row()).toBeDisabled();
    a.unmount();
    field({ bpm: 96 });
    await waitFor(async () => expect(await row()).toHaveTextContent('Save the song with its new tempo first.'));
    expect(await row()).toBeDisabled();
  });

  it('no tempo: set it first', async () => {
    svc.load.mockResolvedValue({ source: stored({ bpm: null }), error: null });
    field({ bpm: null });
    await waitFor(async () => expect(await row()).toHaveTextContent('Set the tempo first.'));
    expect(await row()).toBeDisabled();
  });

  it('opens the screen; Save writes line_timing on the song and the row follows', async () => {
    svc.load.mockResolvedValue({ source: stored(), error: null });
    field({ audio: undefined });
    fireEvent.click(await row());
    const sheet = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    const bars = barsPerLineEstimate({ lyrics: LYRICS, bpm: 120, durationSeconds: 30 });
    await waitFor(() => expect(svc.save).toHaveBeenCalledWith({ songId: 'song-1', lineTiming: timingFromBars(LYRICS, bars, 4) }));
    await waitFor(async () => expect(await row()).toHaveTextContent('Synced: bars per line'));
  });
});

const sheet = (over: Partial<React.ComponentProps<typeof SyncLinesSheet>> = {}) => {
  const onSave = vi.fn(async () => null as unknown);
  const onClose = vi.fn();
  const r = render(
    <SyncLinesSheet
      songTitle="Ferry Lights"
      lyrics={LYRICS}
      meter={fourFour}
      bpm={120}
      durationSeconds={null}
      trackUrl={async () => 'https://files.test/ferry.m4a'}
      firstDownbeatMs={1000}
      tempo={null}
      stored={null}
      onSave={onSave}
      onClose={onClose}
      {...over}
    />,
  );
  return { ...r, onSave, onClose };
};

/** The <audio> the screen plays, with a clock the test moves. */
const track = (container: HTMLElement) => {
  const el = container.ownerDocument.querySelector('audio')!;
  let now = 0;
  Object.defineProperty(el, 'currentTime', {
    configurable: true,
    get: () => now,
    set: (v: number) => {
      now = v;
    },
  });
  Object.defineProperty(el, 'duration', { configurable: true, get: () => 60 });
  return { el, at: (s: number) => (now = s), now: () => now };
};

describe('Sync lines: tap along with the track', () => {
  it('each tap marks the next line; when every line is tapped, Save stores the ticks from bar 1', async () => {
    const { container, onSave } = sheet();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    const t = track(container);
    const save = within(dialog).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    // The first line to tap is the verse's first sung line (its row starts with it).
    expect(within(dialog).getByRole('button', { name: /^Tap/ }).textContent).toContain('Ferry lights across the water');
    const taps = [1, 5, 9, 13, 17, 21];
    for (const s of taps) {
      t.at(s);
      fireEvent.click(within(dialog).getByRole('button', { name: /^Tap/ }));
    }
    expect(within(dialog).getByText('6 of 6 lines')).toBeTruthy();
    expect(save).not.toBeDisabled();
    fireEvent.click(save);
    const clock = { bpm: 120, meter: fourFour, firstDownbeatMs: 1000, tempo: null };
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(timingFromTaps(LYRICS, taps.map((s) => s * 1000), clock)));
  });

  it('Undo takes the last tap back; Back 5 s moves the track back and drops the taps after it', async () => {
    const { container } = sheet();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    const t = track(container);
    for (const s of [1, 5, 9]) {
      t.at(s);
      fireEvent.click(within(dialog).getByRole('button', { name: /^Tap/ }));
    }
    expect(within(dialog).getByText('3 of 6 lines')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo' }));
    expect(within(dialog).getByText('2 of 6 lines')).toBeTruthy();
    t.at(7);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back 5 s' }));
    expect(t.now()).toBe(2);
    expect(within(dialog).getByText('1 of 6 lines')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start over' }));
    expect(within(dialog).getByText('0 of 6 lines')).toBeTruthy();
    expect(t.now()).toBe(0);
  });

  it('Play and Pause drive the track', async () => {
    const { container } = sheet();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Play' })).not.toBeDisabled());
    track(container);
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Play' })));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Pause' })));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });
});

describe('Sync lines: the controls in view (hub review of #453 on the Duo)', () => {
  it('opening the screen scrolls nothing: the sheet is still sliding in, a scroll then hid Play and the tabs', async () => {
    const scroll = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scroll });
    try {
      sheet();
      const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
      await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
      expect(scroll).not.toHaveBeenCalled();
      for (const el of dialog.querySelectorAll<HTMLElement>('*')) expect(el.scrollTop).toBe(0);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('Play, the TAP card, Back 5 s and Undo stay pinned while the lines scroll beneath them', async () => {
    sheet();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    const pinned = dialog.querySelector('[data-sync-controls]')!;
    expect(pinned).toBeTruthy();
    expect(pinned.className).toMatch(/\bsticky\b/);
    for (const name of ['Play', 'Back 5 s', 'Undo']) expect(pinned.contains(within(dialog).getByRole('button', { name }))).toBe(true);
    expect(pinned.contains(within(dialog).getByRole('button', { name: /^Tap/ }))).toBe(true);
    expect(pinned.contains(within(dialog).getByRole('region', { name: 'Lyric lines' }))).toBe(false);
    // Right under the tabs: the how-to comes after the controls, so the closed Duo shows Back 5 s and Undo as it opens.
    const howTo = within(dialog).getByText(/Play the track and tap when each line starts/);
    expect(pinned.compareDocumentPosition(howTo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The pinned band has the sheet's own colour (read from the sheet itself).
    expect(pinned.className).not.toMatch(/\bbg-sheet\b/);
  });

  it('a short screen (a phone or the closed Duo in landscape): Play, Back 5 s and Undo in one row, the TAP card under it, both before the tabs; Save beside Use the estimate', async () => {
    const mm = vi.fn((q: string) => ({ matches: q.includes('max-height'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal('matchMedia', mm);
    try {
      sheet({ stored: timingFromTaps(LYRICS, [1000, 5000, 9000, 13000, 17000, 21000], { bpm: 120, meter: fourFour, firstDownbeatMs: 1000, tempo: null }) });
      const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
      await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
      const play = within(dialog).getByRole('button', { name: 'Play' });
      const row = play.parentElement!;
      expect(row.contains(within(dialog).getByRole('button', { name: 'Back 5 s' }))).toBe(true);
      expect(row.contains(within(dialog).getByRole('button', { name: 'Undo' }))).toBe(true);
      const tapCard = within(dialog).getByRole('button', { name: /^Tap/ });
      expect(row.compareDocumentPosition(tapCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(tapCard.compareDocumentPosition(within(dialog).getByRole('tab', { name: 'Tap along' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Not pinned here (hub, 2nd review): under a pinned band a 466 pt screen kept ~30 pt, so Start over and the
      // tabs could never be scrolled into view. They come right after the controls, before the how-to and the lines.
      const band = dialog.querySelector('[data-sync-controls]')!;
      expect(band.className).not.toMatch(/\bsticky\b/);
      const startOver = within(dialog).getByRole('button', { name: 'Start over' });
      const tabs = within(dialog).getByRole('tab', { name: 'Tap along' });
      const howTo = within(dialog).getByText(/Play the track and tap when each line starts/);
      for (const el of [startOver, tabs]) {
        expect(band.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(el.compareDocumentPosition(howTo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
      const save = screen.getByRole('button', { name: 'Save' });
      const estimate = screen.getByRole('button', { name: 'Use the estimate' });
      expect(save.parentElement).toBe(estimate.parentElement);
      expect(save.parentElement!.className).toMatch(/\bflex-row\b/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Laptop pose: every control on the Deck (the lower half), Play first; the lines to read on the Display', async () => {
    pose.laptop = true;
    sheet({ stored: timingFromTaps(LYRICS, [1000, 5000, 9000, 13000, 17000, 21000], { bpm: 120, meter: fourFour, firstDownbeatMs: 1000, tempo: null }) });
    const deck = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(deck).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    expect(deck.closest('.bw-fold-deck')).toBeTruthy();
    const play = within(deck).getByRole('button', { name: 'Play' });
    for (const name of [/^Tap/, 'Back 5 s', 'Undo', 'Save']) {
      const el = within(deck).getByRole('button', { name });
      expect(play.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The way in (Tap along / Bars per line) comes after the controls.
    const tabs = within(deck).getByRole('tab', { name: 'Tap along' });
    expect(within(deck).getByRole('button', { name: 'Undo' }).compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const display = document.querySelector('.bw-fold-display')!;
    expect(within(display as HTMLElement).getByRole('region', { name: 'Lyric lines' })).toBeTruthy();
    expect(within(display as HTMLElement).getByText('Ferry Lights')).toBeTruthy();
    // Save beside Use the estimate: one row, so Back 5 s and Undo keep their room above it.
    const save = within(deck).getByRole('button', { name: 'Save' });
    expect(save.parentElement).toBe(within(deck).getByRole('button', { name: 'Use the estimate' }).parentElement);
    expect(save.parentElement!.className).toMatch(/\bflex-row\b/);
    // A track that can't be played is said on the Display, not in the Deck's room; the Deck turns to bars per line.
    fireEvent.error(document.querySelector('audio')!);
    expect(within(display as HTMLElement).getByText(/can’t be played here/)).toBeTruthy();
    expect(within(deck).queryByText(/can’t be played here/)).toBeNull();
    await waitFor(() => expect(within(deck).getByRole('tab', { name: 'Bars per line' })).toHaveAttribute('aria-selected', 'true'));
    expect(within(deck).queryByRole('button', { name: /^Tap/ })).toBeNull();
    expect(within(deck).getAllByRole('button', { name: 'More bars' }).length).toBeGreaterThan(0);
    // Close still closes.
    expect(within(deck).getByRole('button', { name: 'Close' })).toBeTruthy();
  });
});

describe('Sync lines: a track that can’t be played (hub, 2nd review of #453)', () => {
  // An unsupported file, or offline without the setlist's pack: a real phone gets here too.
  const noTapControls = (dialog: HTMLElement) => {
    for (const name of [/^Tap$/, 'Play', 'Back 5 s', 'Undo', 'Start over']) expect(within(dialog).queryByRole('button', { name })).toBeNull();
    expect(dialog.querySelector('[data-sync-tap]')).toBeNull();
  };

  it('opens on bars per line: the tabs and the message first, no Play, TAP card, Back 5 s, Undo or Start over', async () => {
    sheet({ trackUrl: async () => null });
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('tab', { name: 'Bars per line' })).toHaveAttribute('aria-selected', 'true'));
    noTapControls(dialog);
    const message = within(dialog).getByText(/can’t be played here/);
    const tabs = within(dialog).getByRole('tab', { name: 'Tap along' });
    expect(tabs.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const more = within(dialog).getAllByRole('button', { name: 'More bars' });
    expect(message.compareDocumentPosition(more[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Tap along picked anyway: the message, still no controls that can't work.
    fireEvent.click(tabs);
    expect(within(dialog).getByText(/can’t be played here/)).toBeTruthy();
    noTapControls(dialog);
  });

  it('the track fails while the screen is open: it turns to bars per line', async () => {
    sheet();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    fireEvent.error(document.querySelector('audio')!);
    await waitFor(() => expect(within(dialog).getByRole('tab', { name: 'Bars per line' })).toHaveAttribute('aria-selected', 'true'));
    noTapControls(dialog);
    expect(within(dialog).getByText(/can’t be played here/)).toBeTruthy();
  });

  it('each line’s bars: the number big, the unit small under it, instead of “2” and “bars” wrapping in a 64 px box (Duo shot)', async () => {
    sheet({ trackUrl: async () => null });
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    const outputs = await waitFor(() => {
      const o = [...dialog.querySelectorAll('output')].filter((e) => /bars?$/.test(e.textContent ?? ''));
      expect(o.length).toBeGreaterThan(0);
      return o;
    });
    for (const o of outputs) {
      expect(o.textContent).toMatch(/^\d+ bars?$/);
      expect(o.className).not.toMatch(/\bbw-num\b/);
      const n = o.querySelector('.bw-num')!;
      expect(n.textContent).toMatch(/^\d+$/);
      expect(o.querySelector('[data-bars-unit]')!.textContent).toMatch(/^bars?$/);
    }
  });

  it('a short screen: the same, the tabs and the message before the bars', async () => {
    vi.stubGlobal('matchMedia', vi.fn((q: string) => ({ matches: q.includes('max-height'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    try {
      sheet({ trackUrl: async () => null });
      const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
      await waitFor(() => expect(within(dialog).getByRole('tab', { name: 'Bars per line' })).toHaveAttribute('aria-selected', 'true'));
      noTapControls(dialog);
      const message = within(dialog).getByText(/can’t be played here/);
      expect(within(dialog).getByRole('tab', { name: 'Tap along' }).compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Sync lines: bars per line, without a track', () => {
  it('no track: bars per line only, pre-filled from the estimate; a line’s bars change with − and +', async () => {
    const { onSave } = sheet({ trackUrl: null });
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(dialog).queryByRole('button', { name: /^Tap/ })).toBeNull();
    // One stepper a line to tap: the rows with sung lines after them take no bars of their own.
    const more = within(dialog).getAllByRole('button', { name: 'More bars' });
    expect(more).toHaveLength(6);
    fireEvent.click(more[5]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    const bars = barsPerLineEstimate({ lyrics: LYRICS, bpm: 120 });
    bars[7] += 1;
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(timingFromBars(LYRICS, bars, 4)));
  });

  it('saved bars per line come back to edit; a line never goes under 1 bar', async () => {
    const saved = timingFromBars(LYRICS, [0, 1, 2, 3, 4, 0, 2, 2], 4);
    const { onSave } = sheet({ trackUrl: null, stored: saved });
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    const fewer = within(dialog).getAllByRole('button', { name: 'Fewer bars' });
    expect(fewer[0]).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(saved));
  });

  it('with a track, bars per line is the other way in', async () => {
    sheet();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Bars per line' }));
    expect(within(dialog).getAllByRole('button', { name: 'More bars' })).toHaveLength(6);
  });

  it('a saved sync: "Use the estimate" removes it', async () => {
    const { onSave } = sheet({ stored: timingFromBars(LYRICS, [0, 1, 2, 3, 4, 0, 2, 2], 4) });
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    const estimate = within(dialog).getByRole('button', { name: 'Use the estimate' });
    // The window is as light or dark as the app: nothing in it is white by itself (it was a black window in a light editor).
    expect(dialog.className).toContain('bg-background');
    expect(dialog.outerHTML).not.toMatch(/text-white|bg-white|border-white|\bdark\b/);
    fireEvent.click(estimate);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): a cut track with its sections marked.
describe('Sync lines on a cut track (D4)', () => {
  const cut = { v: 1, audio: audioKey(AUDIO), order: [{ at: 0, label: null }] };

  it('sections marked on the track: bars per line only (a cut can’t be tapped along)', async () => {
    svc.load.mockResolvedValue({ source: stored({ trackArrangement: cut }), error: null });
    field();
    const r = await row();
    await waitFor(() => expect(r).toBeEnabled());
    fireEvent.click(r);
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(dialog).queryByRole('tab', { name: 'Tap along' })).toBeNull();
    expect(dialog.querySelector('[data-sync-tap]')).toBeNull();
    expect(within(dialog).getAllByRole('button', { name: 'More bars' }).length).toBeGreaterThan(0);
  });

  it('lines tapped along the whole track, then its sections marked: they need a new sync', async () => {
    const { bars: _bars, ...tapped } = timingFromBars(LYRICS, barsPerLineEstimate({ lyrics: LYRICS, bpm: 120 }), 4);
    svc.load.mockResolvedValue({ source: stored({ trackArrangement: cut, lineTiming: { ...tapped, mode: 'tap' } }), error: null });
    field();
    await waitFor(async () => expect(await row()).toHaveTextContent('Tapped along the whole track: it now plays only some sections.'));
  });

  it('the sections are marked in this same form: the row reads the song again and says so at once', async () => {
    const { bars: _bars, ...tapped } = timingFromBars(LYRICS, barsPerLineEstimate({ lyrics: LYRICS, bpm: 120 }), 4);
    const lineTiming = { ...tapped, mode: 'tap' };
    svc.load.mockResolvedValue({ source: stored({ lineTiming }), error: null });
    const r = field({ trackSectionsRev: 0 });
    await waitFor(async () => expect(await row()).toHaveTextContent('Synced: tapped along with the track'));
    svc.load.mockResolvedValue({ source: stored({ trackArrangement: cut, lineTiming }), error: null });
    r.rerender(
      <SyncLinesField bandId="band-1" isAdmin songId="song-1" songTitle="Ferry Lights" lyrics={LYRICS} audio={AUDIO} pendingAudio={false} bpm={120} timeSignature="4/4" meter={fourFour} trackSectionsRev={1} />,
    );
    await waitFor(async () => expect(await row()).toHaveTextContent('Tapped along the whole track: it now plays only some sections.'));
  });
});

it('Lyrics timing: Play looks like a button, and bar 1 is looked for under the name its window has', async () => {
  svc.load.mockResolvedValue({ source: stored({ firstDownbeatMs: null }), error: null });
  field();
  await waitFor(async () => expect(await row()).not.toBeDisabled());
  fireEvent.click(await row());
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Play' }).className).toContain('border-');
  expect(dialog).toHaveTextContent('set bar 1 under Where the song starts first');
});
