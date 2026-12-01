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
