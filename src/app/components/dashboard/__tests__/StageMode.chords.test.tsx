import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { BROKEN_CHARTS } from '@/lib/__fixtures__/brokenCharts';
import { songFromRow } from '@/lib/livePack';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { CHORD_ANTICIPATION_KEY, FOLLOW_TEMPO_KEY, SIMPLE_CHORDS_KEY } from '../StageFollow';

// Live v2 opens on the song; without v2 the Setlist tabs do.
const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => {
  // Fake timers, performance.now() included: the playhead's clock (nowMs) moves only when a test
  // says so, so "0.3 beats to go" is still 0.3 beats when it checks, however slow the machine is.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'chords');
  localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
});

// Live v2, plan L3 (O3): the chord to play now lights, not the whole row.
// 4/4 at 120: a bar is 2 s, a beat 0.5 s.
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F', 'G'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] },
  ],
};
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on tight';
const songs: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics, chart }];

const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

const live = (state: PlayheadState, v2: boolean): StageLiveControls => ({
  v2,
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: false,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: false, offset: 0, set: vi.fn(), clientId: 'member-phone' },
});

const stage = (state: PlayheadState, v2 = true) => {
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live(state, v2)} onClose={vi.fn()} />);
  openSong();
};
const chordState = (sel: string) => document.querySelector(sel)?.getAttribute('data-follow-chord') ?? null;

describe.each(['off', 'on'])('Stage mode, a chart saved with holes (the new song page %s)', (page) => {
  it.each(BROKEN_CHARTS.flatMap(([name, c]) => (['lyrics', 'chords', 'structure'] as const).map((v) => [name, v, c] as const)))('%s, on %s: drawn, the lyrics followed', (_n, v, c) => {
    localStorage.setItem('bw-song-page-v2', page);
    localStorage.setItem('bw-song-view', v);
    const song = songFromRow({ id: 'r1', song_id: 's1', song: { title: 'Canal Street', key: 'C', bpm: 120, lyrics, chord_chart: c } }, '') as StageSong;
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={[song]} live={live(playing(2_600), true)} onClose={vi.fn()} />);
    openSong();
    if (v === 'structure') expect(document.querySelector('[data-chart-section], [data-cell]')).not.toBeNull();
    else expect(document.querySelector('[data-line="0:0"]')?.hasAttribute('data-follow-now')).toBe(true);
  });
});

describe('Stage mode, live v2: chord-level follow', () => {
  it('lyrics: the inline chord being played lights, inside the softly lit line', () => {
    // Beat 2 of bar 2: F (it sits 16/28 into line 1 → beat 6).
    stage(playing(2_600));
    expect(document.querySelector('[data-follow-chords]')).not.toBeNull();
    expect(chordState('[data-line="0:0"] [data-chord="1"]')).toBe('now');
    expect(chordState('[data-line="0:0"] [data-chord="0"]')).toBeNull();
    expect(document.querySelector('[data-line="0:0"]')?.hasAttribute('data-follow-now')).toBe(true);
  });

  it('the next chord is outlined half a beat early (default), not earlier', () => {
    stage(playing(3_850));
    // G opens line 2 at bar 3; 0.3 beats to go.
    expect(chordState('[data-line="0:1"] [data-chord="0"]')).toBe('next');
    cleanup();
    stage(playing(3_500));
    expect(document.querySelector('[data-follow-chord="next"]')).toBeNull();
  });

  it('anticipation off on this device: only the chord now', () => {
    localStorage.setItem(CHORD_ANTICIPATION_KEY, 'off');
    stage(playing(3_850));
    expect(document.querySelector('[data-follow-chord="next"]')).toBeNull();
    expect(chordState('[data-line="0:0"] [data-chord="1"]')).toBe('now');
  });

  it('chart: the chord in the bar, on its beat (F on 1, G on 3)', () => {
    localStorage.setItem('bw-song-view', 'structure');
    stage(playing(2_400));
    expect(chordState('[data-cell="0:1"] [data-chord="0"]')).toBe('now');
    cleanup();
    stage(playing(3_100));
    expect(chordState('[data-cell="0:1"] [data-chord="1"]')).toBe('now');
    expect(chordState('[data-cell="0:1"] [data-chord="0"]')).toBeNull();
  });

  it('without live v2: the whole bar / line as before, no chord lit', () => {
    stage(playing(2_600), false);
    expect(document.querySelector('[data-follow-chords]')).toBeNull();
    expect(document.querySelector('[data-follow-chord]')).toBeNull();
    expect(document.querySelector('[data-line="0:0"]')?.hasAttribute('data-follow-now')).toBe(true);
  });

  it('a chord row at the top of the verse: the row stays softly lit, its chord lights while the line is sung', () => {
    // Live-ready songs (§3): the row takes no time; its chords loop under the sung lines, one a bar.
    const rowSong = '# Verse\n♪ [Am] [F] [C] [G]\nFerry lights across the water\nStaten Island fading slow';
    render(
      <StageMode
        title="Friday at the Bowery"
        dateLabel="Fri 27 Nov"
        date="2026-11-27"
        steps={[]}
        songs={[{ id: 'r1', songId: 's1', title: 'Ferry Lights', key: 'Am', bpm: 120, lyrics: rowSong }]}
        live={live(playing(2_600), true)}
        onClose={vi.fn()}
      />,
    );
    openSong();
    // 2.6 s = bar 2: the second chord (F) of the row, while line 1 is sung.
    expect(document.querySelector('[data-line="0:1"]')?.hasAttribute('data-follow-now')).toBe(true);
    expect(document.querySelector('[data-line="0:0"]')?.hasAttribute('data-follow-row')).toBe(true);
    expect(chordState('[data-line="0:0"] [data-chord="1"]')).toBe('now');
  });

  it('Verse 2 plays Verse 1’s row: nothing lights up there, and the page keeps the sung line in view (hub, #448)', () => {
    // Verse 2 has no row of its own: it borrows Verse 1's, which lights higher up the page.
    const borrowed = '# Verse\n♪ [Am] [F] [C] [G]\nFerry lights across the water\nStaten Island fading slow\n\n# Verse\nHarbor bells at half past seven\nLanterns on the evening tide';
    // Every element: a scrolling box 600 px tall; lines from 500 px, 100 px apart, sections 1000 px apart.
    const topOf = (el: Element) => {
      const at = el.getAttribute('data-line');
      if (!at) return 0;
      const [sec, line] = at.split(':').map(Number);
      return 500 + sec * 1000 + line * 100;
    };
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = topOf(this);
      return { top, bottom: top + 40, left: 0, right: 300, width: 300, height: 40, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    const sh = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(4000);
    const ch = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    const real = window.getComputedStyle;
    const cs = vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => ({ ...real(el), overflowY: 'auto' }) as CSSStyleDeclaration);
    const scrolled: number[] = [];
    const to = vi.fn(function (this: HTMLElement, o: ScrollToOptions) {
      scrolled.push(o.top ?? 0);
    });
    (HTMLElement.prototype as unknown as { scrollTo: unknown }).scrollTo = to;
    try {
      render(
        <StageMode
          title="Friday at the Bowery"
          dateLabel="Fri 27 Nov"
          date="2026-11-27"
          steps={[]}
          songs={[{ id: 'r1', songId: 's1', title: 'Ferry Lights', key: 'Am', bpm: 120, lyrics: borrowed }]}
          live={live(playing(9_000), true)}
          onClose={vi.fn()}
        />,
      );
      openSong();
      act(() => vi.advanceTimersByTime(300));
      const sung = document.querySelector("[data-follow-now]");
      expect(sung?.getAttribute('data-line')?.startsWith('1:')).toBe(true);
      // The borrowed row stays dark in Verse 1 (its chord shows in Big chords and beside the song)…
      expect(document.querySelector('[data-line="0:0"]')?.hasAttribute('data-follow-row')).toBe(false);
      expect(document.querySelector('[data-line="0:0"] [data-follow-chord]')).toBeNull();
      // …but the page scrolls to the sung line (a third of the way down), never up to the row.
      expect(scrolled.length).toBeGreaterThan(0);
      expect(scrolled[scrolled.length - 1]).toBe(topOf(sung!) - 200);
      // (The 0s are the song opening at its top.) Never to Verse 1's row.
      expect(scrolled).not.toContain(topOf(document.querySelector('[data-line="0:0"]')!) - 200);
    } finally {
      rect.mockRestore();
      sh.mockRestore();
      ch.mockRestore();
      cs.mockRestore();
      delete (HTMLElement.prototype as unknown as { scrollTo?: unknown }).scrollTo;
    }
  });
});


// Owner 12-16: "Simplified chords", per musician on this device: the passing chords (a beat or
// less) are not drawn, and NOW / NEXT skip them.
describe('Stage mode, live v2: simplified chords', () => {
  const passingChart = {
    ...chart,
    sections: [{ label: 'Verse', bars: [{ chords: ['C', '/', '/', 'G7'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] }],
  };
  const words = '# Verse\n[C]Walking down to Canal Street\n[G]The train is running late';
  const render1 = (state: PlayheadState) => {
    render(
      <StageMode
        title="Friday at the Bowery"
        dateLabel="Fri 27 Nov"
        date="2026-11-27"
        steps={[]}
        songs={[{ id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics: words, chart: passingChart }]}
        live={live(state, true)}
        onClose={vi.fn()}
      />,
    );
    openSong();
  };
  const g7 = () => document.querySelector('[data-cell="0:0"] [data-chord="3"]');

  it('off by default: every chord is drawn', () => {
    localStorage.setItem('bw-song-view', 'structure');
    render1(playing(1_000));
    expect(g7()).not.toBeNull();
    expect(g7()?.hasAttribute('data-chord-passing')).toBe(false);
  });

  it('on: the one-beat G7 goes from the chart, C rings on as NOW; remembered on this device', () => {
    localStorage.setItem('bw-song-view', 'structure');
    render1(playing(1_700));
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('switch', { name: /^Simplified chords/ }));
    expect(localStorage.getItem(SIMPLE_CHORDS_KEY)).toBe('1');
    expect(g7()?.getAttribute('data-chord-passing')).toBe('token');
    // Beat 4 of bar 1 (G7 in the full chart): C is still the chord to play.
    act(() => vi.advanceTimersByTime(100));
    expect(chordState('[data-cell="0:0"] [data-chord="0"]')).toBe('now');
    expect(document.querySelector('[data-cell="0:0"] [data-chord="3"][data-follow-chord]')).toBeNull();
  });
});

// #665 lights a line ~300 ms before its downbeat; the chord being played is still the last one
// of the section before. On a song with chord rows, the row that pins (sticky, gate 3 N5/N6) must
// be the lit line's own section's row, not the one scrolling away (stage-live N6, CI 12-16).
describe('Stage mode, live v2: the pinned chord row follows the lit line (with the line lead)', () => {
  const rows = '# Verse\n[Am] [F]\nHold the rail and sing it\nAll the way back home\n# Chorus\n[C] [G]\nRide on ride on\nAll night long';
  const stage = (state: PlayheadState) => (
    <StageMode
      title="Friday at the Bowery"
      dateLabel="Fri 27 Nov"
      date="2026-11-27"
      steps={[]}
      songs={[{ id: 'r1', songId: 's1', title: 'Hudson Line', key: 'C', bpm: 120, lyrics: rows }]}
      live={live(state, true)}
      onClose={vi.fn()}
    />
  );

  // One screen played on, as on stage: mounted once, then a new playhead every 100 ms
  // (a fresh mount per moment took over 5 s on a CI runner: merge group 49963800332).
  it('every moment: the pinned row sits in the lit line\'s section', () => {
    const wrong: string[] = [];
    const { rerender } = render(stage(playing(0)));
    openSong();
    for (let ms = 0; ms <= 12_000; ms += 100) {
      rerender(stage(playing(ms)));
      const line = document.querySelector('[data-line][data-follow-now]');
      const pin = document.querySelector('[data-follow-pin]');
      if (line && pin && line.closest('section') !== pin.closest('section')) {
        wrong.push(`${ms} ms: line ${line.getAttribute('data-line')} pinned ${pin.querySelector('[data-line]')?.getAttribute('data-line') ?? pin.getAttribute('data-line')}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('Stage mode, the setlist beside the song', () => {
  it('each row is title, artist, key, as every song row', () => {
    const two: StageSong[] = [{ ...songs[0], artist: 'The Hudson Line' }, { id: 'r2', songId: 's2', title: 'Harbor Lights', artist: 'Night Owls', key: 'Am' }];
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={two} live={live(playing(0), false)} onClose={vi.fn()} />);
    openSong();
    const row = within(screen.getByRole('navigation', { name: 'Setlist' })).getByRole('button', { name: 'Go to Harbor Lights' });
    expect(row.textContent).toMatch(/Harbor Lights.*Night Owls.*Am/);
  });
});
