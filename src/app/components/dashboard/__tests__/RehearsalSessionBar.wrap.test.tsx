/**
 * Duo closed, Live mode (12-11 Duo pass): "End rehearsal?" with Keep going and
 * End now ran over the timer, because the timer column shrank to nothing while
 * the buttons kept their width. The bar now wraps: the timer keeps a minimum
 * width and the confirm moves to the next line when the screen is narrow.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RehearsalDeckControls, RehearsalSessionBar } from '../RehearsalSession';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';

const live = {
  enabled: true,
  ready: true,
  alreadyEnded: false,
  state: { startedAt: Date.now() - 20_000, pausedMs: 0, pausedAt: null, endedAt: null, songs: [] },
  status: 'live',
  unsaved: false,
  justEnded: false,
  dismissSummary: vi.fn(),
  canControl: true,
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  end: vi.fn(),
} as unknown as RehearsalSessionControls;

describe('RehearsalSessionBar on a narrow screen', () => {
  it('wraps the end confirm under the timer instead of over it', () => {
    render(<RehearsalSessionBar session={live} accentColor="#D4FF3F" onShowSummary={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^End$/i }));
    expect(screen.getByText('End rehearsal?')).toBeTruthy();
    const timerColumn = screen.getByRole('timer').parentElement as HTMLElement;
    const row = timerColumn.parentElement as HTMLElement;
    expect(row.classList.contains('flex-wrap')).toBe(true);
    // A minimum width: never squeezed under the buttons.
    expect([...timerColumn.classList].some((c) => c.startsWith('min-w-[') && c !== 'min-w-0')).toBe(true);
  });
});

describe('A rehearsal not saved yet', () => {
  const ended = { ...live, status: 'ended', unsaved: true, state: { ...live.state, endedAt: Date.now() } } as unknown as RehearsalSessionControls;
  const offline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

  it('keeps its sign once ended, where the words have no room', () => {
    const online = offline();
    const { container } = render(<RehearsalSessionBar session={ended} accentColor="#D4FF3F" onShowSummary={vi.fn()} />);
    expect(screen.getByText('Ended')).toBeTruthy();
    expect(container.querySelector('[data-waits]')).toBeTruthy();
    online.mockRestore();
  });

  it('has the sign on the flat half of a folded Duo too', () => {
    const online = offline();
    const { container } = render(<RehearsalDeckControls session={ended} clock onShowSummary={vi.fn()} />);
    expect(container.querySelector('[data-waits]')).toBeTruthy();
    expect(screen.getByText('Saved when back online')).toBeTruthy();
    online.mockRestore();
  });
});
