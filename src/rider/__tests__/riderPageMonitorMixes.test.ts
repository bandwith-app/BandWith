/**
 * Plan R7 on the venue's page (/rider.html): the monitor mixes (mix #, wedge
 * or IEM, who, what they want) and the mix number on its wedge / IEM pack.
 * Decision D1: the page speaks the BAND's units (bw_rider_view's
 * stage_units), not the reader's browser; the browser only decides when the
 * database does not say (before migration 209). No network: fetch is stubbed.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

const view = (over: Record<string, unknown> = {}) => ({
  title: 'Rider',
  version: 2,
  notes: null,
  band_name: 'Velvet Static',
  event_title: 'Hudson Valley Wedding',
  event_date: '2026-12-12',
  start_time: '19:00:00',
  end_time: '23:00:00',
  load_in_time: null,
  soundcheck_time: null,
  venue_name: 'Rhinecliff Barn',
  venue_city: 'Rhinecliff',
  stage: {
    plots: [{ id: 'full', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [
      { id: 'vx', kind: 'player', code: 'VX', label: 'Lead vox', x: 0.5, y: 0.6, lead: true },
      { id: 'w1', kind: 'wedge', x: 0.3, y: 0.9 },
      { id: 'w2', kind: 'wedge', x: 0.5, y: 0.9 },
    ] }],
    plot_extras: { full: [
      { id: 'r', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 },
      { id: 'i', kind: 'iem', x: 0.36, y: 0.84, label: 'Leo' },
    ] },
    inputs: [{ id: 'c0', source: 'Lead vox', mic: 'Beta 58', kind: 'mic', who: 'Leo', itemId: 'vx' }],
    monitor_mixes: [
      { id: 'm1', kind: 'wedge', who: 'Lena', wants: 'Keys, lead vox', items: ['w2'] },
      { id: 'm2', kind: 'iem', who: 'Leo', wants: 'Full mix, click', items: ['i'] },
    ],
    band_brings: [],
    venue_provides: [],
  },
  ...over,
});

const open = async (data: unknown, languages: string[], l = 'en') => {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(languages[0]);
  window.history.replaceState({}, '', `/rider.html?t=${'c'.repeat(64)}&l=${l}`);
  document.body.innerHTML = '<main id="app"></main>';
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data), { status: 200 })));
  await import('../../rider');
  await vi.waitFor(() => expect(document.querySelector('.stage')).toBeTruthy());
};

beforeEach(() => vi.restoreAllMocks());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('venue rider page: monitor mixes (R7)', () => {
  it('lists the mixes and puts each number on its wedge or IEM pack', async () => {
    await open(view({ stage_units: 'imperial' }), ['en-US']);
    const card = [...document.querySelectorAll('section.card')].find((c) => c.querySelector('h2')?.textContent === 'Monitor mixes')!;
    expect(card).toBeTruthy();
    const rows = [...card.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent));
    expect(rows).toEqual([
      ['1', 'Wedge', 'Lena', 'Keys, lead vox'],
      ['2', 'IEM', 'Leo', 'Full mix, click'],
    ]);
    const stage = document.querySelector('.stage')!;
    const wedges = [...stage.querySelectorAll('.mark.w')];
    expect(wedges.map((w) => w.querySelector('.mix')?.textContent ?? '')).toEqual(['', 'M1']);
    expect(stage.querySelector('.iem .mix')?.textContent).toBe('M2');
    // Leo's IEM pack (x 0.36) is left of the lead vocal: its badge hangs off the left, clear of "Lead vox".
    expect(stage.querySelector('.iem .mix')?.classList.contains('l')).toBe(true);
    // The centre wedge keeps it on the right.
    expect(wedges[1].querySelector('.mix')?.classList.contains('l')).toBe(false);
  });

  it('no mixes: no card, no badges', async () => {
    const v = view({ stage_units: 'imperial' });
    (v.stage as Record<string, unknown>).monitor_mixes = [];
    await open(v, ['en-US']);
    expect([...document.querySelectorAll('h2')].some((h) => h.textContent === 'Monitor mixes')).toBe(false);
    expect(document.querySelector('.mix')).toBeNull();
  });

  it('in the reader’s language', async () => {
    await open(view({ stage_units: 'metric' }), ['it-IT'], 'it');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Mix monitor');
    expect(text).toContain('Spia');
  });
});

describe('venue rider page: the band’s units, not the browser’s (D1)', () => {
  it('a US band’s rider reads in feet for a reader in Italy', async () => {
    await open(view({ stage_units: 'imperial' }), ['it-IT']);
    expect(document.querySelector('.riser')?.textContent).toBe('Riser 8 × 8 ft · 1 ft');
    expect(document.body.textContent).toContain('24 × 16 ft');
  });

  it('an Italian band’s rider reads in meters for a reader in the US', async () => {
    await open(view({ stage_units: 'metric' }), ['en-US']);
    expect(document.querySelector('.riser')?.textContent).toBe('Riser 2.4 × 2.4 m · 0.3 m');
    expect(document.body.textContent).toContain('7.3 × 4.9 m');
  });

  it('a database that does not say (before 209) falls back to the reader’s locale', async () => {
    await open(view(), ['en-US']);
    expect(document.querySelector('.riser')?.textContent).toBe('Riser 8 × 8 ft · 1 ft');
    await open(view({ stage_units: 'cubits' }), ['it-IT']);
    expect(document.querySelector('.riser')?.textContent).toBe('Riser 2.4 × 2.4 m · 0.3 m');
  });
});
