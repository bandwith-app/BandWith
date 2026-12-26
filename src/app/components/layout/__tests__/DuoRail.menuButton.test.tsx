/**
 * 2.0 browser tests, every Duo pose: "…" on a quote opened from Quotes did nothing, so Edit, Undo and Delete were
 * out of reach. The rail pressed the page's button without saying which button it was, and a menu needs one to open by.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ profile: { full_name: 'Leo M.', email: 'demo@example.com' } }) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { DuoRail } from '../DuoRail';
import { HeaderAction } from '@/app/components/bw/Screen';

beforeEach(() => document.documentElement.setAttribute('data-bw-rail', ''));
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-bw-rail');
});

describe('a page’s action in the rail', () => {
  it.each(['outline', 'filled'] as const)('hands over the button that was tapped (%s)', async (variant) => {
    const tapped = vi.fn();
    render(
      <>
        <DuoRail tabs={[]} isPlusMenuOpen={false} onPlus={() => {}} isProfileOpen={false} onProfile={() => {}} showTabs />
        <HeaderAction label="More" icon={<svg />} variant={variant} onClick={(e) => tapped(e.currentTarget)} />
      </>,
    );
    const more = await screen.findByRole('button', { name: 'More' });
    fireEvent.click(more);
    expect(tapped).toHaveBeenCalledWith(more);
  });
});
