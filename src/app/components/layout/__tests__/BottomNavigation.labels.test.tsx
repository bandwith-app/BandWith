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

import { BAND_TAB_NAME } from '@/lib/bandTab';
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
      // The last tab is the band's page (2.0, lib/bandTab.ts); with no band it stays Settings.
      ['Settings', BAND_TAB_NAME],
    ]) {
      const tab = document.querySelector(`[data-tab-key="${key}"]`) as HTMLElement;
      const label = tab.querySelector('[data-nav-label]');
      expect(label?.textContent, `${key} label`).toBe(name);
      // The visible name is part of the accessible one.
      expect(tab.getAttribute('aria-label')).toContain(name);
    }
    expect(screen.getByRole('button', { name: 'Chat, 2 unread' })).toBeTruthy();
    // The visible text reads as the name does: "Chat 2", not "2Chat" or "Chat2"
    // (axe label-content-name-mismatch, WCAG 2.5.3).
    const chat = document.querySelector('[data-tab-key="Chat"]') as HTMLElement;
    expect(chat.textContent?.replace(/\s+/g, ' ').trim()).toBe('Chat 2');
    expect(document.querySelector('[data-tab-key="Home"]')?.getAttribute('aria-current')).toBe('page');
    // Solid: with 86% white the page's words read through the names (six rules, Dec 26).
    const bar = document.querySelector('[data-tour-bar]') as HTMLElement;
    expect(bar.className).toMatch(/(^| )bg-white /);
    expect(bar.className).not.toMatch(/bg-\S+\/\[?0?\.?\d/);
  });

  it('a long press on a tab never selects its name (Android showed Copy / Share / Select all)', () => {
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
      />,
    );
    const bar = document.querySelector('.bw-nav-bar') as HTMLElement;
    expect(bar.className).toMatch(/\bselect-none\b/);
    expect(bar.className).toContain('[-webkit-touch-callout:none]');
  });
});
