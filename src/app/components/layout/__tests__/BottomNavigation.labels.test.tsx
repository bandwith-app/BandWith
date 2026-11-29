import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

/**
 * Part U (U1.7): on the phone every tab shows its name under the icon
 * (before, icons only: "which one is the calendar?"). The visible name is
 * the button's name (WCAG 2.5.3) and the badge count stays in it.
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

describe('phone tab bar labels', () => {
  it('each tab shows its name under the icon', () => {
    render(
      <BottomNavigation
        activeTab="Home"
        setActiveTab={vi.fn()}
        isPlusMenuOpen={false}
        setIsPlusMenuOpen={vi.fn()}
        isIdentityOpen={false}
        closeMenus={vi.fn()}
        onCreateEvent={vi.fn()}
        isHidden={false}
        isAdmin
        unreadChatCount={2}
      />,
    );
    for (const [key, name] of [
      ['Home', 'Home'],
      ['Events', 'Calendar'],
      ['Chat', 'Chat'],
      ['Settings', 'Settings'],
    ]) {
      const tab = document.querySelector(`[data-tab-key="${key}"]`) as HTMLElement;
      const label = tab.querySelector('[data-nav-label]');
      expect(label?.textContent, `${key} label`).toBe(name);
      // The visible name is part of the accessible one.
      expect(tab.getAttribute('aria-label')).toContain(name);
    }
    expect(screen.getByRole('button', { name: 'Chat, 2 unread' })).toBeTruthy();
    expect(document.querySelector('[data-tab-key="Home"]')?.getAttribute('aria-current')).toBe('page');
  });
});
