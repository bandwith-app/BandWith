import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

/**
 * Owner's report, 11-24: a solo account (no band) was offered "Propose
 * rehearsal · Suggest a date or topic to the band admin" in the Create menu,
 * and a Chat tab that opened something else under the name "Chat".
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ profile: { full_name: 'Leo M.', email: 'demo@example.com' } }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BottomNavigation } from '../BottomNavigation';

afterEach(cleanup);

const renderNav = (over: Partial<React.ComponentProps<typeof BottomNavigation>> = {}) => {
  const props = {
    activeTab: 'Home' as const,
    setActiveTab: vi.fn(),
    isPlusMenuOpen: true,
    setIsPlusMenuOpen: vi.fn(),
    isIdentityOpen: false,
    closeMenus: vi.fn(),
    onCreateEvent: vi.fn(),
    isHidden: false,
    isAdmin: false,
    onBandRequired: vi.fn(),
    ...over,
  };
  render(<BottomNavigation {...props} />);
  return props;
};

const createMenu = () => within(screen.getByRole('dialog'));
const chatTab = () => screen.getByRole('button', { name: /^chat$/i });

describe('Create menu and Chat tab with no band', () => {
  it('the Create menu offers the personal gig only', () => {
    const props = renderNav({ isSolo: true });
    expect(createMenu().getByRole('button', { name: /^new personal gig/i })).toBeTruthy();
    expect(createMenu().queryByRole('button', { name: /rehearsal/i })).toBeNull();
    expect(createMenu().queryByRole('button', { name: /new gig|new quote/i })).toBeNull();
    expect(screen.queryByText(/band admin/i)).toBeNull();
    fireEvent.click(createMenu().getByRole('button', { name: /^new personal gig/i }));
    expect(props.onCreateEvent).toHaveBeenCalledWith('personal');
  });

  it('even if the account is flagged admin, with no band nothing of a band is offered', () => {
    renderNav({ isSolo: true, isAdmin: true });
    expect(createMenu().queryByRole('button', { name: /rehearsal|new gig|new quote/i })).toBeNull();
    expect(createMenu().getByRole('button', { name: /^new personal gig/i })).toBeTruthy();
  });

  // Plan live-v2 A5: a tab that can only answer "you need a band" is not a
  // tab. No band, nobody to chat with: Home · Calendar · + · Settings.
  it('has no Chat tab; the other tabs still work', () => {
    const props = renderNav({ isSolo: true, isPlusMenuOpen: false });
    expect(screen.queryByRole('button', { name: /^chat$/i })).toBeNull();
    for (const name of [/^home$/i, /^calendar$/i, /^settings$/i]) expect(screen.getByRole('button', { name })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^calendar$/i }));
    expect(props.setActiveTab).toHaveBeenCalledWith('Events');
    expect(props.onBandRequired).not.toHaveBeenCalled();
  });

  // Owner via the hub, 11-29: hide Chat only with no band AND no chats. A
  // no-band account that still has a chat (a direct chat kept after leaving
  // a band, a deputy thread) reads it from the Chat tab.
  it('with a chat of its own, the Chat tab is there and opens', () => {
    const props = renderNav({ isSolo: true, hasChats: true, isPlusMenuOpen: false });
    fireEvent.click(chatTab());
    expect(props.setActiveTab).toHaveBeenCalledWith('Chat');
    expect(props.onBandRequired).not.toHaveBeenCalled();
  });

  it('keeps the + in the middle of the bar with one tab on its right', () => {
    renderNav({ isSolo: true, isPlusMenuOpen: false });
    const plus = screen.getByRole('button', { name: /^create$/i });
    const sides = plus.parentElement!.parentElement!.children;
    // [left group][+][right group], both groups the same share of the bar.
    expect(sides).toHaveLength(3);
    expect((sides[0] as HTMLElement).className).toContain('flex-1');
    expect((sides[2] as HTMLElement).className).toContain('flex-1');
    expect(within(sides[0] as HTMLElement).getAllByRole('button')).toHaveLength(2);
    expect(within(sides[2] as HTMLElement).getAllByRole('button')).toHaveLength(1);
  });
});

describe('Create menu and Chat tab in a band (unchanged)', () => {
  it('a member proposes a rehearsal and opens Chat', () => {
    const props = renderNav();
    expect(createMenu().getByRole('button', { name: /^propose rehearsal/i })).toBeTruthy();
    fireEvent.click(chatTab());
    expect(props.setActiveTab).toHaveBeenCalledWith('Chat');
    expect(props.onBandRequired).not.toHaveBeenCalled();
  });

  it('an admin schedules a rehearsal, a gig and a quote', () => {
    renderNav({ isAdmin: true });
    for (const name of [/^new rehearsal/i, /^new gig/i, /^new quote/i, /^new personal gig/i]) {
      expect(createMenu().getByRole('button', { name })).toBeTruthy();
    }
  });
});

describe('a time away (walk C7)', () => {
  it.each([[false], [true]])('is in the Create menu of who is in a band (runs it: %s)', (isAdmin) => {
    const props = renderNav({ isAdmin });
    fireEvent.click(createMenu().getByRole('button', { name: /^away/i }));
    expect(props.onCreateEvent).toHaveBeenCalledWith('away');
  });
  it('with no band there is nobody to tell', () => {
    renderNav({ isSolo: true });
    expect(createMenu().queryByRole('button', { name: /^away/i })).toBeNull();
  });
});
