import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { computePosture, updatePosture, LAPTOP_POSE_PREF, SETTLE_MS } from '@/lib/posture';
import { setStageSongOnly } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { FloorWedgeMode } from '../modes/FloorWedgeMode';
import { FOLLOW_TEMPO_KEY } from '@/app/components/dashboard/StageFollow';
import { keepRefused } from '@/lib/liveOutbox';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const tabletop = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => {
    updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' }));
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS);
  });
  vi.useRealTimers();
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
});
afterEach(() => {
  cleanup();
  act(() => setStageSongOnly(false));
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
  localStorage.removeItem(LAPTOP_POSE_PREF);
});

// 4/4 at 120: 2 s a bar. Verse 4 bars, Chorus 2.
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] },
  ],
};
const songs = [
  { id: 'r1', title: 'Canal Street', key: 'C', bpm: 120, chart, lyrics: '# Verse\n[C]Walking down to Canal Street\n# Chorus\n[F]Hold on' },
  { id: 'r2', title: 'Harbor Lights', key: 'G', lyrics: '[G]Harbor lights are [D]calling' },
];
const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: nowMs() - ms });
const follow = (isLeader: boolean) => ({ isLeader, following: true, leaderSeen: true, connected: true, onToggle: vi.fn() });

describe('Laptop pose: Follow the tempo on the floor wedge', () => {
  it('shows a big “Chorus in 3” instead of the lyrics', () => {
    localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
    tabletop();
    render(
      <FloorWedgeMode
        songs={songs}
        lyricsOn
        follow={follow(false)}
        playhead={{ state: playing(2_500), mine: false, offset: 0, set: vi.fn(), clientId: 'me' }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Chorus in 3')).toBeInTheDocument();
    expect(screen.getByText('Now: Verse')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Walking down to');
    // A member: no buttons to move it.
    expect(screen.queryByRole('button', { name: 'Hold' })).toBeNull();
  });

  it('in Song only too', () => {
    localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
    tabletop();
    act(() => setStageSongOnly(true));
    render(
      <FloorWedgeMode songs={songs} lyricsOn follow={follow(false)} playhead={{ state: playing(2_500), mine: false, offset: 0, set: vi.fn(), clientId: 'me' }} onClose={vi.fn()} />,
    );
    expect(screen.getByText('Chorus in 3')).toBeInTheDocument();
  });

  it('switched off: the lyrics as today', () => {
    tabletop();
    render(
      <FloorWedgeMode songs={songs} lyricsOn follow={follow(false)} playhead={{ state: playing(2_500), mine: false, offset: 0, set: vi.fn(), clientId: 'me' }} onClose={vi.fn()} />,
    );
    expect(screen.queryByText('Chorus in 3')).toBeNull();
    expect(document.body.textContent).toContain('Walking down to');
    // The switch is on the Deck, off.
    fireEvent.click(screen.getByRole('switch', { name: 'Moving highlight' }));
    expect(screen.getByText('Chorus in 3')).toBeInTheDocument();
  });

  it('the leader gets Hold and Stop on the Deck', () => {
    localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
    tabletop();
    const set = vi.fn();
    render(<FloorWedgeMode songs={songs} lyricsOn follow={follow(true)} playhead={{ state: playing(2_500), mine: true, offset: 0, set, clientId: 'me' }} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ hold: [0, 3] }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ on: false }));
  });

  it('with the lyrics on, the leader’s Start shares the transpose row: no row of its own, so the Deck fits above the rail', () => {
    localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
    tabletop();
    render(<FloorWedgeMode songs={songs} lyricsOn follow={follow(true)} playhead={{ state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' }} onClose={vi.fn()} />);
    const deck = screen.getByRole('region', { name: 'Song controls' });
    const start = within(deck).getByRole('button', { name: 'Start' });
    const row = start.closest('[data-deck-row="song-tools"]');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByRole('button', { name: 'Transpose up a semitone' })).toBeInTheDocument();
    expect(within(deck).getAllByRole('button', { name: 'Start' })).toHaveLength(1);
    // On a narrow Laptop pose (320 px) the two don't fit side by side: the row wraps, Stop is never cut.
    expect((row as HTMLElement).className).toContain('flex-wrap');
  });

  it('with the lyrics off, the leader’s buttons keep a row of their own', () => {
    localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
    tabletop();
    render(<FloorWedgeMode songs={songs} follow={follow(true)} playhead={{ state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' }} onClose={vi.fn()} />);
    const start = screen.getByRole('button', { name: 'Start' });
    expect(start.closest('[data-deck-row="song-tools"]')).toBeNull();
  });
});

describe('Laptop pose: changes kept on this phone', () => {
  it('“1 change wasn’t saved” shows on the wedge (Stage mode’s own tag is under it) and opens the list', () => {
    keepRefused('u-1', { kind: 'note', id: 'n1', songId: 's1', anchor: { type: 'song' }, body: 'Watch the drummer before the bridge' } as never);
    tabletop();
    render(<FloorWedgeMode songs={songs} userId="u-1" onClose={vi.fn()} />);
    const display = screen.getByRole('region', { name: 'Now playing' });
    fireEvent.click(within(display).getByRole('button', { name: /1 change wasn’t saved/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Watch the drummer before the bridge');
  });

  it('keys pressed in a sheet on top are the sheet’s own: Space on Copy never moves the band’s setlist', () => {
    keepRefused('u-1', { kind: 'note', id: 'n1', songId: 's1', anchor: { type: 'song' }, body: 'Watch the drummer before the bridge' } as never);
    tabletop();
    const onIndexChange = vi.fn();
    render(<FloorWedgeMode songs={songs} userId="u-1" onIndexChange={onIndexChange} onClose={vi.fn()} />);
    fireEvent.click(within(screen.getByRole('region', { name: 'Now playing' })).getByRole('button', { name: /1 change wasn’t saved/ }));
    const copy = within(screen.getByRole('dialog')).getByRole('button', { name: 'Copy' });
    // Not cancelled (the button gets its Space), and the song stays.
    expect(fireEvent.keyDown(copy, { key: ' ' })).toBe(true);
    fireEvent.keyDown(copy, { key: 'ArrowRight' });
    expect(onIndexChange).not.toHaveBeenCalled();

    // Stage mode's own dialog lies under the wedge: focus resting there still turns the page (a pedal).
    const stage = document.createElement('div');
    stage.setAttribute('role', 'dialog');
    stage.setAttribute('data-bw-stage', '');
    const inside = document.createElement('button');
    stage.appendChild(inside);
    document.body.appendChild(stage);
    expect(fireEvent.keyDown(inside, { key: ' ' })).toBe(false);
    expect(onIndexChange).toHaveBeenCalledWith(1);
    stage.remove();
  });
});

// Codex audit 12-17 (03 #6): in the laptop pose the floor wedge covers Stage mode's Take the lead.
// An admin on standby had only the follow switch there: to lead they had to leave the pose.
describe('Laptop pose: an admin on standby can take the lead from the wedge', () => {
  const standby = (over: object = {}) => ({ ...follow(false), leaderHere: true, leaderName: 'Maya', canTakeLead: true, takeLead: vi.fn(), ...over });

  it('someone leads: Take the lead asks first, then takes it', () => {
    tabletop();
    const f = standby();
    render(<FloorWedgeMode songs={songs} lyricsOn follow={f} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Take the lead' }));
    expect(f.takeLead).not.toHaveBeenCalled();
    const sheet = screen.getByText('Maya leads now. They will be told, and the band follows you from this song.').closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Take the lead' }));
    expect(f.takeLead).toHaveBeenCalledTimes(1);
  });

  it('nobody leads: one tap, no question', () => {
    tabletop();
    const f = standby({ leaderHere: false, leaderSeen: false, leaderName: null });
    render(<FloorWedgeMode songs={songs} lyricsOn follow={f} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Nobody is leading · Take the lead' }));
    expect(f.takeLead).toHaveBeenCalledTimes(1);
  });

  it('a member has no Take the lead', () => {
    tabletop();
    render(<FloorWedgeMode songs={songs} lyricsOn follow={follow(false)} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Take the lead/ })).toBeNull();
  });
});

describe('Laptop pose: Live opened where it was', () => {
  it('Start from the top is on the deck only then', () => {
    const startOver = vi.fn();
    tabletop();
    const wedge = (over: object) => <FloorWedgeMode songs={songs} index={1} onIndexChange={vi.fn()} follow={{ ...follow(true), ...over }} />;
    const { rerender } = render(wedge({ startOver }));
    fireEvent.click(screen.getByRole('button', { name: 'Start from the top' }));
    expect(startOver).toHaveBeenCalledTimes(1);
    rerender(wedge({}));
    expect(screen.queryByRole('button', { name: 'Start from the top' })).toBeNull();
    rerender(wedge({ startOver, leaderElsewhere: true }));
    expect(screen.queryByRole('button', { name: 'Start from the top' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Follow leader' })).toBeTruthy();
  });
});
