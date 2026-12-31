import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import type { RehearsalNotesControls } from '@/app/components/event/useRehearsalNotes';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';
import { startSession } from '@/lib/rehearsalSession';
import { __resetCountsIn } from '../StageCountIn';
import { setCountBeat } from '../countBeat';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { computePosture, updatePosture, LAPTOP_POSE_PREF, SETTLE_MS } from '@/lib/posture';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** The iPhone Duo folded like a laptop (as StageMode.voicesOffline.test). */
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
  __resetCountsIn();
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
  localStorage.removeItem(LAPTOP_POSE_PREF);
});

// 4/4 at 120: a bar is 2 s.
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
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, chart, lyrics: '# Verse\n[C]Walking down\n# Chorus\n[F]Hold on' },
  { id: 'r2', songId: 's2', title: 'Valerie', key: 'Eb', bpm: 112, lyrics: 'Rain on the rooftop', setlistStartCue: { who: { instrument: 'Drums' }, how: 'drum_fill', bars: 1 } },
];
const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

const controls = (head: PlayheadState | null, v2 = true): StageLiveControls => ({
  v2,
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  followMode: 'following',
  setFollowing: vi.fn(),
  stayHere: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: false,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
  playhead: { state: head, mine: false, offset: 0, set: vi.fn(), clientId: 'member-phone' },
});

const deck = () => document.querySelector('.bw-fold-deck') as HTMLElement | null;
const display = () => document.querySelector('.bw-fold-display') as HTMLElement | null;

describe('Live v2 in Laptop pose (the Duo folded like a laptop): the song up, the deck down', () => {
  it('the upright half is the song; the flat half has NOW / NEXT, the section map, the next song and the transport', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    expect(display()).not.toBeNull();
    // Its own z-index: over Stage mode, and not hidden while a hub pane is open (index.css).
    expect((document.querySelector('.bw-fold-split') as HTMLElement).style.zIndex).toBe('125');
    expect(display()!.querySelector('[data-v2-laptop-song] [data-line]')).not.toBeNull();
    expect(display()!.querySelector('[data-v2-title-row]')).not.toBeNull();
    const d = within(deck()!);
    expect(deck()!.querySelector('[data-v2-now-next]')).not.toBeNull();
    expect(deck()!.querySelector('[data-v2-section-map]')).not.toBeNull();
    expect(d.getByText('02 Valerie')).toBeTruthy();
    expect(d.getByText('Drums starts: drum fill · 1 bar')).toBeTruthy();
    expect(deck()!.querySelector('[data-v2-transport]')).not.toBeNull();
    // One transport only: the deck's (none left under the fold split).
    expect(document.querySelectorAll('[data-v2-transport]')).toHaveLength(1);
    expect(d.getByRole('button', { name: 'Options' })).toBeTruthy();
    // NOW in the deck is the chord lit in the song above.
    const lit = display()!.querySelector('[data-follow-chord="now"] .bw-chord')?.textContent?.trim();
    expect(lit).toBeTruthy();
    expect(deck()!.querySelector('[data-v2-now-next] [aria-label^="Now:"]')).toHaveAttribute('aria-label', `Now: ${lit}`);
  });

  it('the count is read on the upright half, in the title’s row: the bar with it lies flat', () => {
    tabletop();
    setCountBeat({ label: '3', note: '', first: null, at: 0 });
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} onClose={vi.fn()} />);
    const number = () => display()!.querySelector('[data-v2-title-row] [data-count-title]');
    expect(number()).toHaveTextContent('3');
    act(() => setCountBeat(null));
    expect(number()).toBeNull();
  });

  it('the next song opens at its top, not where the one before was left', () => {
    tabletop();
    const ui = (index: number) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={{ ...controls(null), index }} onClose={vi.fn()} />;
    const { rerender } = render(ui(0));
    const up = display()!;
    up.scrollTo = (({ top }: { top: number }) => { up.scrollTop = top; }) as typeof up.scrollTo;
    up.scrollTop = 1467;
    // The same song drawn again stays where it is read.
    rerender(ui(0));
    expect(display()!.scrollTop).toBe(1467);
    rerender(ui(1));
    expect(display()).toBe(up);
    expect(display()!.scrollTop).toBe(0);
  });

  it('a finger sideways on the upright half is the next song, as on every other screen', () => {
    tabletop();
    const live = controls(null);
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live} onClose={vi.fn()} />);
    const words = display()!.querySelector('[data-v2-laptop-song]')!;
    const touch = (type: string, x: number) => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 200 });
      Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
      act(() => void words.dispatchEvent(e));
    };
    touch('pointerdown', 400);
    touch('pointerup', 200);
    expect(vi.mocked(live.select).mock.calls.length + vi.mocked(live.go).mock.calls.length).toBe(1);
  });

  it('the big chords are in the key of the words above, when the setlist moves the key', () => {
    tabletop();
    const inD = [{ ...songs[0], key: 'D', ownKey: 'C' }, songs[1]];
    const ui = (head: PlayheadState | null) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={inD} bandId="band-1" live={controls(head)} onClose={vi.fn()} />;
    const { rerender } = render(ui(null));
    expect(deck()!.querySelector('[data-v2-now-next]')).toHaveTextContent('First chordD');
    rerender(ui(playing(2_500)));
    expect(display()!.querySelector('[data-follow-chord="now"] .bw-chord')).toHaveTextContent('D');
    expect(deck()!.querySelector('[data-v2-now-next] [aria-label^="Now:"]')).toHaveAttribute('aria-label', 'Now: D');
  });

  it('the next song is read from the floor: large, whole, always just over the transport', () => {
    tabletop();
    const { rerender } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} onClose={vi.fn()} />);
    const next = () => within(deck()!).getByText('02 Valerie');
    const stopped = next();
    expect(stopped.className).toMatch(/bw-h2/);
    expect(stopped.className).not.toMatch(/truncate/);
    // Last of what scrolls, and the transport right after, outside it: at 200% text "Now" pushed Stop off the screen (Dec 27).
    const bottom = () => deck()!.querySelector('[data-v2-deck-bottom]') as HTMLElement;
    expect(bottom()).toContainElement(stopped);
    const transport = deck()!.querySelector('[data-v2-transport]') as HTMLElement;
    expect(bottom().parentElement!.className).toMatch(/overflow-y-auto/);
    expect(bottom().parentElement).not.toContainElement(transport);
    // Between them only the rehearsal's rows: at a gig nothing.
    const between = bottom().parentElement!.nextElementSibling as HTMLElement;
    expect(between).toBeEmptyDOMElement();
    expect(between.nextElementSibling).toContainElement(transport);
    // Before Play the first chord is there already: the map under it does not jump.
    expect(deck()!.querySelector('[data-v2-now-next] [data-v2-next-chord]')).toHaveTextContent('C');
    // It stands where NOW will light up: Play lights the place, it doesn't push it aside.
    const first = deck()!.querySelector('[data-v2-now-next]')!.firstElementChild as HTMLElement;
    expect(first).toHaveTextContent('First chordC');
    expect(first).toBeVisible();
    // Who leads is read right after the tempo, as on a phone.
    const meta = display()!.querySelector('[data-v2-title-meta]') as HTMLElement;
    expect(meta.children[0]).toHaveTextContent('120 BPM');
    expect(meta.children[1].className).not.toMatch(/ml-auto/);
    rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    expect(bottom()).toContainElement(next());
  });

  it('a song that ran to its end: no place in it any more (2-E E5)', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(30_000))} onClose={vi.fn()} />);
    expect(deck()!).not.toHaveTextContent(/Bar \d|Song ends in/);
  });

  it('the last song over: "End of the setlist" with Exit Live on the flat half, whole over the transport, once', () => {
    tabletop();
    const onClose = vi.fn();
    const ui = (ms: number, over: Partial<StageLiveControls> = {}) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={{ ...controls(playing(ms)), skipped: new Set([songs[1].id!]), ...over }} onClose={onClose} />;
    const { rerender } = render(ui(2_500));
    expect(document.querySelector('[data-v2-set-end]')).toBeNull();
    rerender(ui(30_000));
    // Not one more on the page under the two halves.
    expect(document.querySelectorAll('[data-v2-set-end]')).toHaveLength(1);
    const end = deck()!.querySelector('[data-v2-set-end]') as HTMLElement;
    expect(end).toHaveTextContent('End of the setlist');
    // Beside the transport, outside what scrolls.
    expect(end.closest('[class*="overflow-y-auto"]')).toBeNull();
    expect(end.compareDocumentPosition(deck()!.querySelector('[data-v2-transport]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(end).getByRole('button', { name: 'Exit Live' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // Another song still to come: no card.
    rerender(ui(30_000, { skipped: new Set() }));
    expect(document.querySelector('[data-v2-set-end]')).toBeNull();
  });

  it('Options opens from the deck', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    fireEvent.click(within(deck()!).getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('switch', { name: /^Full screen/ })).toBeTruthy();
  });

  it('the song\'s name on the upright half opens the setlist, and Back is the song in two halves again', () => {
    tabletop();
    const onClose = vi.fn();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={{ ...controls(playing(2_500)), isLeader: true, canReorder: true, canStrike: true, toggleSkip: vi.fn() }} onClose={onClose} />);
    // One way in: none left on the page under the two halves.
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }));
    expect(display()).toBeNull();
    expect(screen.getByRole('button', { name: 'Skip a song' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(display()).not.toBeNull();
  });

  // Run 7 (Dec 26): with the setlist open, "Go to Uptown Funk" lay across the fold (y 435 to 503).
  it('the setlist: the gig and its times on the upright half, every song and Play on the flat one', () => {
    tabletop();
    render(
      <StageMode
        title="Rooftop Session"
        dateLabel="Today"
        venue="The Lantern Room"
        steps={[{ label: 'Load in', time: '17:00' }, { label: 'Show', time: '21:00' }] as never}
        songs={songs.map((s) => ({ ...s, lyrics: undefined, chart: undefined }))}
        accentColor="#D8FB3C"
        onClose={vi.fn()}
        live={controls(null)}
      />,
    );
    const top = document.querySelector<HTMLElement>('[data-stage-display]')!;
    expect(top.style.height).toContain('--bw-display-h');
    expect(top.style.marginBottom).toBe('calc(var(--bw-deck-top) - var(--bw-display-h))');
    expect(within(top).getByRole('heading', { name: 'Rooftop Session' })).toBeInTheDocument();
    expect(within(top).getByRole('list', { name: 'Run of show' })).toBeInTheDocument();
    for (const name of ['Now playing: Canal Street', 'Go to Valerie']) {
      const row = screen.getAllByRole('button', { name }).slice(-1)[0];
      expect(top).not.toContainElement(row);
      expect(top.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  // R7 (the walk of Dec 28): the stage manager's card took the flat half, one song and a half under it, the upright half empty.
  it('the setlist with the stage manager on: its card and who leads on the upright half, the list and the bar on the flat one', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    tabletop();
    const regia = {
      available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(), readiness: { withAudio: 0, ready: 0, missing: 0, noAudio: 2 }, downloading: null, cached: new Set(), audio: {}, failed: [],
      retry: vi.fn(), nextPlayable: null, checking: false, error: null, output: null, outputWarning: null, status: 'ready', positionMs: 0, durationMs: null, loadedId: null, nextIndex: 1, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null,
    } as unknown as StageRegia;
    render(
      <StageMode title="Rooftop Session" dateLabel="Today" steps={[{ label: 'Load in', time: '17:00' }, { label: 'Show', time: '21:00' }] as never}
        songs={songs.map((s) => ({ ...s, lyrics: undefined, chart: undefined }))} onClose={vi.fn()} regia={regia} live={{ ...controls(null), isLeader: true, canReorder: true, canStrike: true, toggleSkip: vi.fn() }} />,
    );
    const top = document.querySelector<HTMLElement>('[data-stage-display]')!;
    expect(document.querySelectorAll('[data-regia-card]')).toHaveLength(1);
    expect(top).toContainElement(document.querySelector<HTMLElement>('[data-regia-card]'));
    expect(within(top).getByText('Leading · the band follows you')).toBeInTheDocument();
    expect(within(top).getByRole('list', { name: 'Run of show' })).toBeInTheDocument();
    // What is pressed on the flat half stays there.
    expect(top).not.toContainElement(screen.getByRole('button', { name: 'Skip a song' }));
    expect(top.querySelector('[data-v2-transport]')).toBeNull();
    expect(document.querySelector('[data-v2-transport]')).not.toBeNull();
  });

  it('a rehearsal: the clock for everyone, Pause for the admin, and Mark in one tap on the flat half', () => {
    tabletop();
    const mark = vi.fn(() => undefined);
    const state = startSession(Date.now() - 47 * 60_000);
    const session = { enabled: true, ready: true, alreadyEnded: false, state, status: 'live', unsaved: false, justEnded: false, dismissSummary: vi.fn(), canControl: false, start: vi.fn(), pause: vi.fn(), resume: vi.fn(), end: vi.fn() } as RehearsalSessionControls;
    const notes = { controls: { enabled: true, notes: [], loaded: true, waiting: 0, userId: 'me', isAdmin: false, mark, save: vi.fn(), remove: vi.fn(), practised: vi.fn(), ok: vi.fn(), draft: () => null } as unknown as RehearsalNotesControls, songs: [], members: [], elapsed: () => 2_820 };
    const ui = (canControl: boolean) => <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} session={{ ...session, canControl }} notes={notes} onClose={vi.fn()} />;
    const { rerender } = render(ui(false));
    const d = within(deck()!);
    expect(d.getByRole('timer')).toHaveTextContent(/^47:0\d$/);
    expect(d.queryByRole('button', { name: 'Pause timer' })).toBeNull();
    fireEvent.click(d.getByRole('button', { name: 'Mark' }));
    expect(mark).toHaveBeenCalledWith({ songId: 's1', songTitle: 'Canal Street', markedAtS: 2_820 });
    expect(d.getByRole('button', { name: 'Notes · 0' })).toBeTruthy();
    rerender(ui(true));
    expect(d.getByRole('button', { name: 'Pause timer' })).toBeTruthy();
  });

  // Seen in the pictures of Dec 26: Start lay under the two halves, out of reach until the phone was unfolded.
  it('a rehearsal not started: the admin starts it from the flat half, a member sees nothing to start', () => {
    tabletop();
    const start = vi.fn();
    const session = { enabled: true, ready: true, alreadyEnded: false, state: null, status: 'idle', unsaved: false, justEnded: false, dismissSummary: vi.fn(), start, pause: vi.fn(), resume: vi.fn(), end: vi.fn() } as unknown as RehearsalSessionControls;
    const ui = (canControl: boolean) => <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} session={{ ...session, canControl }} onClose={vi.fn()} />;
    const { rerender } = render(ui(false));
    expect(within(deck()!).queryByRole('button', { name: 'Start rehearsal' })).toBeNull();
    rerender(ui(true));
    fireEvent.click(within(deck()!).getByRole('button', { name: 'Start rehearsal' }));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('live v2 off: no deck from Stage mode (the floor wedge handles Laptop pose)', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null, false)} onClose={vi.fn()} />);
    expect(deck()).toBeNull();
  });
});

describe('Live v2 owns the screen: no app or event chrome over it', () => {
  it('marks <html> while live v2 is open (CSS hides the Duo rail and nav), in Laptop pose and flat', () => {
    tabletop();
    const { unmount } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(true);
    unmount();
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(false);
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(true);
  });

  it('live v2 always takes the full-screen layout (both panes), without the Full screen choice; closing gives it back', () => {
    const { unmount } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-stage-full')).toBe(true);
    expect(document.querySelector('[data-bw-stage]')).toHaveClass('bw-stage-full');
    // The Full screen choice (system bars) is untouched.
    expect(localStorage.getItem('bw-stage-bar-hidden-v1')).toBeNull();
    unmount();
    expect(document.documentElement.hasAttribute('data-bw-stage-full')).toBe(false);
  });

  it('live v2 off: the app chrome and the pane layout stay as they were', () => {
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null, false)} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(false);
    expect(document.documentElement.hasAttribute('data-bw-stage-full')).toBe(false);
    expect(document.querySelector('[data-bw-stage]')).not.toHaveClass('bw-stage-full');
  });
});
