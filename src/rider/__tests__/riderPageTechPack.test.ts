/**
 * Plan R5 on the venue's page (/rider.html): the same blocks as the tech pack
 * PDF. Version and the one it replaces, who to call on the day, the times
 * (doors and curfew included), risers, power drops, stands and IEM packs on
 * the plot with each musician's channels, SR / SL, monitors and power, and
 * the PDF and CSV downloads. No network: fetch is stubbed.
 */
import { describe, it, expect, vi } from 'vitest';

describe('venue rider page, tech pack blocks', () => {
  it('shows what the tech pack PDF says, in the venue’s language', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    window.history.replaceState({}, '', `/rider.html?t=${'b'.repeat(64)}&l=en`);
    document.body.innerHTML = '<main id="app"></main>';
    const view = {
      title: 'Rider',
      version: 4,
      notes: null,
      band_name: 'Velvet Static',
      event_title: 'Hudson Valley Wedding',
      event_date: '2026-12-12',
      start_time: '19:00:00',
      end_time: '23:00:00',
      load_in_time: '15:00:00',
      soundcheck_time: '16:30:00',
      venue_name: 'Rhinecliff Barn',
      venue_city: 'Rhinecliff',
      stage: {
        plots: [{ id: 'full', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [
          { id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.2 },
          { id: 'w1', kind: 'wedge', x: 0.5, y: 0.9 },
        ] }],
        plot_extras: { full: [
          { id: 'r', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 },
          { id: 'p', kind: 'power', x: 0.12, y: 0.05, count: 2, amps: 20, label: 'Back wall' },
          { id: 'i', kind: 'iem', x: 0.36, y: 0.84, label: 'Leo' },
          { id: 's', kind: 'stand', x: 0.6, y: 0.7 },
        ] },
        show_info: { contact_name: 'Leo M.', contact_role: 'Band leader', contact_phone: '+1 (914) 555-0142', doors: '17:30', curfew: '00:30' },
        inputs: [
          { id: 'c0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' },
          { id: 'c1', source: 'Snare', mic: 'SM57', kind: 'mic', who: 'Marta', itemId: 'dr' },
        ],
        band_brings: [],
        venue_provides: [],
      },
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(view), { status: 200 })));
    await import('../../rider');
    await vi.waitFor(() => expect(document.querySelector('tbody')).toBeTruthy());
    const text = document.body.textContent ?? '';

    // Version, who to call, the times (venue in the US: 12-hour clock).
    expect(text).toContain('v4 · replaces v3');
    const call = document.querySelector('a[href^="tel:"]') as HTMLAnchorElement;
    expect(call.getAttribute('href')).toBe('tel:+19145550142');
    for (const s of ['Leo M.', 'Band leader', 'Doors', '5:30 PM', 'Curfew', '12:30 AM', 'Load-in', '3 PM', '7 PM–11 PM']) expect(text).toContain(s);

    // The plot: riser with its size, power with outlets and amps, channels on the drums, SR / SL.
    const stage = document.querySelector('.stage')!;
    expect(stage.querySelector('.riser')?.textContent).toBe('Riser 8 × 8 ft · 1 ft');
    expect(stage.querySelector('.pw')?.textContent).toContain('2 × 20 A');
    expect(stage.querySelector('.iem')?.textContent).toContain('IEM');
    expect(stage.querySelector('.stand')).toBeTruthy();
    expect(stage.querySelector('.chs')?.textContent).toBe('1, 2');
    expect(text).toContain('SR');
    expect(text).toContain('SL');
    expect(text).toContain('1 wedge · 1 IEM pack');
    expect(text).toContain('1 drop · 2 outlets, 20 A (Back wall: 2 × 20 A)');

    // Downloads next to print.
    const buttons = [...document.querySelectorAll('button')].map((b) => b.textContent);
    expect(buttons.some((b) => b?.startsWith('Download PDF'))).toBe(true);
    expect(buttons.some((b) => b?.startsWith('Download CSV'))).toBe(true);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});

describe('venue rider page, header tiles', () => {
  it('wraps tile values between words, never inside one ("REPLACES", "GLENWOOD")', async () => {
    const html = (await import('../../../rider.html?raw')).default as string;
    const rule = html.match(/\.tile b \{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('overflow-wrap: break-word');
    expect(rule).not.toContain('anywhere');
  });
});
