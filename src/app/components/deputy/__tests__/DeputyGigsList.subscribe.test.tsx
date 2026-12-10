/** "Subscribe to my gigs" opens something on every platform. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';

vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co'));
const openExternal = vi.hoisted(() => vi.fn());
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal }));

import { DeputyGigCard } from '../DeputyGigsList';
import type { DeputyGig } from '@/lib/services/deputies';

const KEY = 'a'.repeat(64);
const gig = {
  id: 'g1',
  token: 't1',
  status: 'available',
  deputy_name: 'Sam Rivera',
  band_name: 'The Hudson Line',
  event_title: 'Wedding in Hoboken',
  event_type: 'gig',
  event_date: '2026-12-12',
  start_time: '19:00',
  end_time: '23:00',
  calendar_token: KEY,
  changes: [],
  before: {},
  closed: false,
} as unknown as DeputyGig;

const FEED = `test.supabase.co/functions/v1/deputy-calendar?t=${KEY}&l=en`;

describe('Subscribe to my gigs', () => {
  beforeEach(() => openExternal.mockReset());
  afterEach(() => vi.restoreAllMocks());

  it.each([
    // An Android phone has no app of its own for webcal: links, so it goes to Google Calendar.
    ['android', `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(`webcal://${FEED}`)}`],
    ['ios', `webcal://${FEED}`],
    ['web', `webcal://${FEED}`],
  ])('%s', (platform, url) => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platform);
    render(<DeputyGigCard gig={gig} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe to my gigs' }));
    expect(openExternal).toHaveBeenCalledWith(url);
  });
});
