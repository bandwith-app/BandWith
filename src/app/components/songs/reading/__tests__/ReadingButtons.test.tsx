import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ReadingButtons } from '../ReadingButtons';

afterEach(cleanup);
const play = { is: 'playing', label: 'Pause', short: 'Pause', icon: <svg />, onPress: vi.fn() };

describe('the two buttons under the song', () => {
  it('48 px, solid: Play or Pause is the lime one, the arrow has a border', () => {
    render(<ReadingButtons words={false} onMenu={vi.fn()} play={play} />);
    const arrow = screen.getByRole('button', { name: 'Show the menu' });
    const pause = screen.getByRole('button', { name: 'Pause' });
    for (const b of [arrow, pause]) expect(b.className).toMatch(/\bw-12 h-12\b/);
    expect(arrow.className).toMatch(/\bbg-background\b/);
    expect(arrow.className).toMatch(/\bborder-foreground\b/);
    expect(pause.className).toMatch(/\bbg-accent\b/);
    expect(`${arrow.className} ${pause.className}`).not.toMatch(/bg-[a-z-]+\/\d|backdrop|shadow/);
  });
  it('nothing to play: only the arrow', () => {
    render(<ReadingButtons words onMenu={vi.fn()} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Show the menu']);
  });
  it('a menu out: the room stays, with nothing in it', () => {
    const { container } = render(<ReadingButtons idle words onMenu={vi.fn()} play={play} />);
    expect(container.querySelector('[data-reading-strip]')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });
});
