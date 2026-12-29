/**
 * Plan R3: the rider PDF's first page is a tech pack a venue can work from:
 * the plot with risers, power and channel numbers, the input list, monitors
 * and power, the version it replaces, who to call on the day and the times.
 * Terms and hospitality go to an optional page 2.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }));

import { buildContractPdfBytes, type Contract } from '../contracts';
import { asStageData } from '../../stagePlot';

const ascii = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
/** Each page's content stream, in order. */
const pageStreams = (s: string) => [...s.matchAll(/<< \/Length \d+ >>\nstream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]);

const rider = (over: Partial<Contract> = {}): Contract =>
  ({
    id: 'r1',
    band_id: 'b1',
    title: 'Technical rider · Hudson Valley Wedding',
    type: 'rider',
    status: 'sent',
    client_name: 'Rhinecliff Barn',
    event_name: 'Hudson Valley Wedding',
    event_date: '2026-12-12',
    version: 4,
    content: '',
    created_at: '2026-11-01T10:00:00Z',
    ...over,
  }) as Contract;

const SOURCES = ['Kick', 'Snare', 'OH L', 'OH R', 'Bass', 'Gtr amp', 'Keys L', 'Keys R', 'Lead vox', 'Gtr 2', 'Keys vox', 'Bvx', 'Playback'];
const stageWith = (extraPlots: unknown[] = []) => asStageData({
  plots: [
    {
      id: 'full', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [
        { id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.2 },
        { id: 'bs', kind: 'player', code: 'BS', label: 'Bass amp', x: 0.21, y: 0.32 },
        { id: 'vx', kind: 'player', code: 'VX', label: 'Lead vox', x: 0.5, y: 0.68, lead: true },
        { id: 'w1', kind: 'wedge', x: 0.2, y: 0.9 },
        { id: 'w2', kind: 'wedge', x: 0.5, y: 0.92 },
      ],
    },
    ...extraPlots,
  ],
  plot_extras: {
    full: [
      { id: 'r', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 },
      { id: 'p', kind: 'power', x: 0.12, y: 0.05, count: 2, amps: 20, label: 'Back wall' },
      { id: 'i', kind: 'iem', x: 0.36, y: 0.84, label: 'Leo' },
      { id: 's', kind: 'stand', x: 0.6, y: 0.7 },
    ],
  },
  show_info: { contact_name: 'Leo M.', contact_role: 'Band leader', contact_phone: '+1 (914) 555-0142', doors: '17:30', curfew: '00:30' },
  inputs: SOURCES.map((source, i) => ({ id: `c${i}`, source, mic: i === 4 ? 'DI' : 'SM58', kind: i === 4 ? 'di' : 'mic', who: '', itemId: i < 4 ? 'dr' : i === 4 ? 'bs' : i === 8 ? 'vx' : undefined })),
  band_brings: ['Backline', 'IEM rack', 'Drum riser'],
  venue_provides: ['FOH engineer', 'Power at the back wall'],
} as any);
const stage = stageWith();
const TRIO = { id: 'trio', name: 'Trio', width_m: 4.9, depth_m: 3.7, items: [{ id: 'k', kind: 'player', code: 'KY', x: 0.3, y: 0.5 }] };
const times = { loadIn: '15:00:00', soundcheck: '16:30:00', show: '19:00:00', end: '23:00:00' };
const now = new Date(2026, 11, 1);

describe('one-page tech pack (R3)', () => {
  it('puts the plot, the inputs, monitors, power, the version and the day of show on page 1', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage, times, stageUnits: 'imperial', now }));
    const [page1, page2, ...more] = pageStreams(s);
    // Who brings what is logistics, not the tech pack: page 2.
    expect(more).toHaveLength(0);
    expect(page1).not.toContain('(WHO BRINGS WHAT)');
    expect(page2).toContain('(WHO BRINGS WHAT)');
    for (const text of [
      '(v4 \xB7 replaces v3)',
      '(DAY OF SHOW)',
      'Leo M. \xB7 Band leader', '555-0142)',
      '(LOAD-IN)', '(3 PM)',
      '(SOUNDCHECK)', '(4:30 PM)',
      '(DOORS)', '(5:30 PM)',
      '(SHOW)', '(7 PM\x9611 PM)',
      '(CURFEW)', '(12:30 AM)',
      '(RISER 8 \xD7 8 ft \xB7 1 ft)',
      '(2 \xD7 20 A)',
      '(1\x964)',
      '(SR)', '(SL)',
      '(Riser)', '(Power drop)', '(IEM pack)', '(Mic stand)',
      '(MONITORS)', '(2 wedges \xB7 1 IEM pack)',
      '(POWER)', '(1 drop \xB7 2 outlets, 20 A \\(Back wall: 2 \xD7 20 A\\))',
      '(INPUT LIST)', '(Playback)', '(13)',
    ]) expect(page1, text).toContain(text);
  });

  it('moves terms and hospitality to page 2', () => {
    const s = ascii(
      buildContractPdfBytes(rider({ content: 'Hospitality: dinner for 5 at 6 PM.' }), { bandName: 'Velvet Static', stage, times, stageUnits: 'imperial', now }),
    );
    const pages = pageStreams(s);
    expect(pages).toHaveLength(2);
    expect(pages[0]).not.toContain('Hospitality: dinner');
    expect(pages[1]).toContain('(Hospitality: dinner for 5 at 6 PM.)');
  });

  it('other layouts come after the lists, the main one stays on page 1', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: stageWith([TRIO]), times, stageUnits: 'imperial', now }));
    const pages = pageStreams(s);
    expect(pages[0]).toContain('(STAGE PLOT \xB7 FULL BAND)');
    expect(pages[0]).toContain('(INPUT LIST)');
    expect(pages[0]).not.toContain('TRIO');
    expect(pages.slice(1).join('')).toContain('TRIO');
  });

  it('a rider without a contact or times leaves the day-of-show block out', () => {
    const bare = asStageData({ plots: [], inputs: [], band_brings: [], venue_provides: [] });
    const s = ascii(buildContractPdfBytes(rider({ version: 1 }), { bandName: 'Velvet Static', stage: bare, now }));
    expect(s).not.toContain('(DAY OF SHOW)');
    expect(s).toContain('(v1)');
    expect(s).not.toContain('replaces');
  });

  it('speaks the venue’s language and clock', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage, times, lang: 'it', stageUnits: 'metric', now }));
    expect(s).toContain('(17:30)');
    expect(s).toContain('(00:30)');
    expect(s).not.toContain('(DAY OF SHOW)');
  });
});

describe('paper follows the band (D1): US Letter for US bands, A4 elsewhere', () => {
  const mediaBoxes = (s: string) => [...s.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => `${m[1]}x${m[2]}`);

  it('a US band (imperial units) gets US Letter, with the whole tech pack still on page 1', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage, times, stageUnits: 'imperial', now }));
    expect(new Set(mediaBoxes(s))).toEqual(new Set(['612x792']));
    const [page1] = pageStreams(s);
    for (const text of ['(DAY OF SHOW)', '(MONITORS)', '(POWER)', '(INPUT LIST)', '(Playback)', '(CURFEW)']) expect(page1, text).toContain(text);
    expect(page1).not.toContain('(WHO BRINGS WHAT)');
  });

  it('a band elsewhere (metric) keeps A4', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage, times, stageUnits: 'metric', now }));
    expect(new Set(mediaBoxes(s))).toEqual(new Set(['595.28x841.89']));
  });

  it('nothing drawn falls off a Letter page (every x within the width, every y above the bottom margin)', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: stageWith([TRIO]), times, stageUnits: 'imperial', now }));
    for (const page of pageStreams(s)) {
      for (const m of page.matchAll(/([\d.-]+) ([\d.-]+) Td/g)) {
        const [x, y] = [Number(m[1]), Number(m[2])];
        expect(x).toBeLessThan(612);
        expect(y).toBeGreaterThan(20);
        expect(y).toBeLessThan(792);
      }
    }
  });
});

/**
 * Plan R7: the monitor mixes on the tech pack. Who hears what, next to the
 * monitors count, and the mix number on its wedge or IEM pack. Still one page.
 */
describe('monitor mixes on the tech pack (R7)', () => {
  const withMixes = (n: number) => ({
    ...stage,
    monitorMixes: [
      { id: 'm1', kind: 'wedge' as const, who: 'Lena', wants: 'Keys, lead vox', itemIds: ['w1'] },
      { id: 'm2', kind: 'wedge' as const, who: 'Leo', wants: 'More vox, kick', itemIds: ['w2'] },
      { id: 'm3', kind: 'iem' as const, who: 'Leo', wants: 'Full mix, click', itemIds: ['i'] },
      ...Array.from({ length: Math.max(0, n - 3) }, (_, k) => ({ id: `x${k}`, kind: 'iem' as const, who: `Player ${k + 4}`, wants: 'Click, bass, a little of everything', itemIds: [] })),
    ].slice(0, n),
  });

  it('lists each mix and puts its number on the wedge and the IEM pack, on page 1', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: withMixes(3), times, stageUnits: 'imperial', now }));
    const [page1, page2, ...more] = pageStreams(s);
    expect(more).toHaveLength(0);
    for (const text of [
      '(MONITOR MIXES)',
      '(1 \xB7 Wedge \xB7 Lena: Keys, lead vox)',
      '(2 \xB7 Wedge \xB7 Leo: More vox, kick)',
      '(3 \xB7 IEM \xB7 Leo: Full mix, click)',
      '(M1)', '(M2)', '(M3)',
      // The rest of the tech pack is still there.
      '(MONITORS)', '(2 wedges \xB7 1 IEM pack)', '(POWER)', '(INPUT LIST)', '(Playback)', '(13)',
    ]) expect(page1, text).toContain(text);
    expect(page2).toContain('(WHO BRINGS WHAT)');
    expect(page2).not.toContain('MONITOR MIXES');
  });

  // Leo's IEM pack sits just left of the lead vocal: a badge on its right covered "Lead vox".
  it('hangs an IEM pack’s mix off its outer side, away from the centre of the stage', () => {
    const page1 = pageStreams(ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: withMixes(3), times, stageUnits: 'imperial', now })))[0];
    const iemLeft = Number(/([\d.]+) [\d.]+ 18 10 re B/.exec(page1)![1]);
    const m3 = Number(/([\d.]+) [\d.]+ Td \(M3\) Tj/.exec(page1)![1]);
    expect(m3).toBeLessThan(iemLeft);
  });

  it('8 mixes on US Letter: nothing drawn falls off the page', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: withMixes(8), times, stageUnits: 'imperial', now }));
    expect(s).toContain('/MediaBox [0 0 612 792]');
    for (const page of pageStreams(s)) {
      for (const m of page.matchAll(/([\d.-]+) ([\d.-]+) Td/g)) {
        const [x, y] = [Number(m[1]), Number(m[2])];
        expect(x).toBeLessThan(612);
        expect(y).toBeGreaterThan(20);
        expect(y).toBeLessThan(792);
      }
    }
  });

  it('stays one page with a mix per musician (8 mixes, 13 channels)', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: withMixes(8), times, stageUnits: 'imperial', now }));
    const pages = pageStreams(s);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('(MONITOR MIXES)');
    expect(pages[0]).toContain('(8 \xB7 IEM \xB7 Player 8');
    expect(pages[0]).toContain('(Playback)');
    expect(pages[1]).toContain('(WHO BRINGS WHAT)');
  });

  it('no mixes: no block and no badges, as before', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage, times, stageUnits: 'imperial', now }));
    expect(s).not.toContain('(MONITOR MIXES)');
    expect(s).not.toContain('(M1)');
    expect(s).toContain('(MONITORS)');
  });

  it('in the venue language', () => {
    const s = ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: withMixes(2), times, lang: 'it', stageUnits: 'metric', now }));
    expect(s).toContain('(MIX MONITOR)');
    expect(s).toContain('(1 \xB7 Spia \xB7 Lena: Keys, lead vox)');
  });
});


// The PDF puts the words where the screen does (placePlotText): a name under the circle of whoever stands in front
// was printed across that circle.
describe('the names on a crowded stage', () => {
  const who = ['Gus', 'Nora', 'Priya', 'Marcus', 'Lena', 'Theo', 'Iris', 'Sam', 'Dana', 'Joel'];
  const spots = [[0.5, 0.18], [0.5, 0.33], [0.3, 0.2], [0.3, 0.36], [0.7, 0.2], [0.7, 0.36], [0.15, 0.62], [0.15, 0.78], [0.85, 0.62], [0.85, 0.78]];
  const crowded = asStageData({
    plots: [{ id: 'ten', name: 'Ten piece', width_m: 7.3, depth_m: 4.9, items: who.map((label, i) => ({ id: `m${i}`, kind: 'player', code: 'VX', label, x: spots[i][0], y: spots[i][1] })) }],
  } as any);

  it('no name is over anybody’s circle, and every name is on the page', () => {
    const page = pageStreams(ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: crowded, times, stageUnits: 'imperial', now })))[0];
    // A circle's first curve ends at its top: (centre x, centre y + radius), from (centre x + radius, centre y).
    const circles = [...page.matchAll(/0 g ([\d.]+) ([\d.]+) m [\d.]+ [\d.]+ [\d.]+ [\d.]+ ([\d.]+) ([\d.]+) c/g)].map((m) => ({ x: Number(m[3]), y: Number(m[2]), r: Number(m[1]) - Number(m[3]) })).filter((c) => Math.abs(c.r - 12.5) < 0.02);
    expect(circles).toHaveLength(10);
    const over: string[] = [];
    for (const name of who) {
      const m = new RegExp(`/F1 7\\.5 Tf [\\d.]+ g ([\\d.]+) ([\\d.]+) Td \\(${name}\\)`).exec(page);
      if (!m) {
        // Read under the drawing instead, beside no circle.
        expect(page).toContain(name);
        continue;
      }
      const [left, base, w] = [Number(m[1]), Number(m[2]), name.length * 4];
      for (const c of circles) {
        const nx = Math.min(Math.max(c.x, left), left + w);
        const ny = Math.min(Math.max(c.y, base), base + 5);
        if (Math.hypot(nx - c.x, ny - c.y) < c.r - 1) over.push(`${name} at ${left},${base}`);
      }
    }
    expect(over).toEqual([]);
  });
});

// Seen in the pictures of 2.1: the outlet by the riser's corner had its words across the riser's edge, with room beside it.
describe('an outlet’s words by a riser', () => {
  it('are beside it, not on the riser', () => {
    const byRiser = asStageData({
      plots: [{ id: 'full', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [{ id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.24 }] }],
      plot_extras: { full: [{ id: 'r', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 }, { id: 'p', kind: 'power', x: 0.34, y: 0.05, count: 2, amps: 20 }] },
    } as any);
    const page = pageStreams(ascii(buildContractPdfBytes(rider(), { bandName: 'Velvet Static', stage: byRiser, times, stageUnits: 'imperial', now })))[0];
    const [rx, ry, rw, rh] = /0\.93 g 0\.45 G 1 w ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re B/.exec(page)!.slice(1).map(Number);
    const [x, y] = /([\d.]+) ([\d.]+) Td \(2 \xD7 20 A\)/.exec(page)!.slice(1).map(Number);
    const wide = 24;
    expect(x + wide > rx && x < rx + rw && y + 5 > ry && y < ry + rh, JSON.stringify({ x, y, rx, ry, rw, rh })).toBe(false);
  });
});
