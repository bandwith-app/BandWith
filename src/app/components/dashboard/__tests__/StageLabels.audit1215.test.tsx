import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { FollowTempoSwitch, type FollowTempo } from '../StageFollow';
import { StageV2Strip } from '../StageV2';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
afterEach(cleanup);

const follow = (over: Partial<FollowTempo> = {}) =>
  ({ available: true, on: true, setOn: vi.fn(), canFollow: false, needsBpm: true, active: false, shown: false, leader: false, v2: false, store: { get: () => null, subscribe: () => () => {} }, ...over }) as unknown as FollowTempo;

describe('audit 12-15 C-7: one name for the moving highlight, honest BPM hint', () => {
  it('v1 says "Moving highlight", never a second "Follow" next to "Follow leader"', () => {
    render(<FollowTempoSwitch follow={follow({ canFollow: true, needsBpm: false })} accent="#d4ff3a" />);
    expect(screen.getByRole('switch', { name: /Moving highlight/ })).toBeTruthy();
    expect(screen.queryByText('Follow the tempo')).toBeNull();
  });

  it('nothing to light (no lines, no chart) and no reason to give: no dead switch', () => {
    render(<FollowTempoSwitch follow={follow({ canFollow: false, needsBpm: false })} accent="#d4ff3a" />);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('a member (who cannot edit songs) is told to ask an admin', () => {
    render(<FollowTempoSwitch follow={follow()} accent="#d4ff3a" canEditSong={false} />);
    expect(screen.getByText('No BPM yet: ask an admin to add it')).toBeTruthy();
  });

  it('an admin is told to add it', () => {
    render(<FollowTempoSwitch follow={follow()} accent="#d4ff3a" />);
    expect(screen.getByText('Add a BPM to follow this song')).toBeTruthy();
  });
});

describe('audit 12-15 C-11: Live v2 has a visible way out', () => {
  it('an X beside Options leaves Live', () => {
    const onExit = vi.fn();
    render(
      <StageV2Strip
        songs={[{ id: 'r1', title: 'Canal Street' }, { id: 'r2', title: 'Harbor Lights' }] as never}
        index={0}
        onSetlist={vi.fn()}
        onOptions={vi.fn()}
        onExit={onExit}
        follow={follow({ available: false })}
        accent="#d4ff3a"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Exit Live' }));
    expect(onExit).toHaveBeenCalled();
  });

  it('in a narrow strip (the closed Duo on its side) the X steps aside, so the title keeps its width', () => {
    render(
      <StageV2Strip
        songs={[{ id: 'r1', title: 'Superstition' }] as never}
        index={0}
        onSetlist={vi.fn()}
        onOptions={vi.fn()}
        onExit={vi.fn()}
        follow={follow({ available: false })}
        accent="#d4ff3a"
      />,
    );
    expect(screen.getByRole('button', { name: 'Exit Live' }).className).toMatch(/@max-\[320px\]:hidden/);
  });
});
