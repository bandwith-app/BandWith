import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ChatItem } from '@/app/data/chats';

const laptop = vi.hoisted(() => ({ on: true }));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => laptop.on }));

import { FirstChat } from '../FirstChat';

afterEach(() => {
  cleanup();
  laptop.on = true;
});

const chat = (over: Partial<ChatItem>): ChatItem => ({
  id: 1, uuid: 'c1', type: 'band', name: 'Velvet Static', initials: 'VS', lastMessage: 'Can we try it in G?', time: '12 min', unread: 0, status: 'read', ...over,
});

describe('Chat on the iPhone Duo as a laptop', () => {
  it('the first chat with something new is large on the Display, only to read', () => {
    render(<FirstChat chats={[chat({}), chat({ id: 2, uuid: 'c2', name: 'Rooftop Session', lastMessage: 'Load-in is at 5', unread: 2 })]} />);
    const first = screen.getByTestId('first-chat');
    expect(first).toHaveTextContent('2 unread');
    expect(first).toHaveTextContent('Rooftop Session');
    expect(first).toHaveTextContent('Load-in is at 5');
    expect(first.getAttribute('aria-hidden')).toBe('true');
    expect(first.querySelector('button, a')).toBeNull();
  });

  it('nothing new: the latest one; no chats or another posture: nothing', () => {
    const { rerender } = render(<FirstChat chats={[chat({}), chat({ id: 2, name: 'Marta C.' })]} />);
    expect(screen.getByTestId('first-chat')).toHaveTextContent('Velvet Static');
    rerender(<FirstChat chats={[]} />);
    expect(screen.queryByTestId('first-chat')).toBeNull();
    laptop.on = false;
    rerender(<FirstChat chats={[chat({})]} />);
    expect(screen.queryByTestId('first-chat')).toBeNull();
  });
});
