/**
 * The Analytics tiles' labels ("Total events") wrap between words on a
 * narrow screen (the closed Duo, 466 px) instead of ending in "TOTAL EVE…",
 * and never break inside a word.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import { StatCard } from '../AnalyticsView';

describe('Analytics tile label', () => {
  it('wraps between words, never truncated or split inside a word', () => {
    render(<StatCard label="Total events" value={12} delay={0} />);
    const label = screen.getByText('Total events');
    expect(label.className).not.toMatch(/\btruncate\b/);
    expect(label.className).toMatch(/\bbreak-normal\b/);
    expect(label.className).not.toMatch(/break-all|hyphens-auto/);
  });
});
