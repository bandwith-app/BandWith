/**
 * Plan R2 on the venue's page (/rider.html): the input list shows the stand,
 * 48 V and the engineer's notes from bw_rider_view (205), in the venue's
 * language. No network: fetch is stubbed.
 */
import { describe, it, expect, vi } from 'vitest';

describe('venue rider page input list', () => {
  it('shows stand, 48 V and notes per channel', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    window.history.replaceState({}, '', `/rider.html?t=${'a'.repeat(64)}&l=it`);
    document.body.innerHTML = '<main id="app"></main>';
    const view = {
      title: 'Rider',
      version: 1,
      notes: null,
      band_name: 'Velvet Static',
      event_title: 'Hudson Valley Wedding',
      event_date: '2026-12-06',
      start_time: null,
      end_time: null,
      load_in_time: null,
      soundcheck_time: null,
      venue_name: 'Glenwood Manor',
      venue_city: 'Rhinebeck',
      stage: {
        plots: [],
        inputs: [
          { id: 'ch-0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta' },
          { id: 'ch-1', source: 'OH L', mic: 'C414', kind: 'mic', who: 'Marta' },
          { id: 'ch-2', source: 'Bass', mic: 'DI', kind: 'di', who: 'Jonah' },
        ],
        input_details: { 'ch-0': { notes: 'Inside the kick, port side' } },
        band_brings: [],
        venue_provides: [],
      },
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(view), { status: 200 })));
    await import('../../rider');
    await vi.waitFor(() => expect(document.querySelector('tbody')).toBeTruthy());

    const head = [...document.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(head).toContain('Asta');
    const rows = [...document.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(rows[0][1]).toBe('KickInside the kick, port side');
    expect(rows[0][3]).toBe('Bassa');
    expect(rows[1][3]).toBe('Alta48V');
    expect(rows[2][3]).toBe('');
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});
