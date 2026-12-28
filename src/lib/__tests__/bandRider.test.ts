import { describe, it, expect } from 'vitest';
import { asStageData, type StageData } from '../stagePlot';
import { asBandRider, bandRiderFromGig, changeDetail, gigFromBandRider, riderChanges, riderNewVersion, toBandStageRow, withStageSize } from '../bandRider';

/** Velvet Static's usual stage: drums and a vocal, a riser, three channels. */
const band = (): StageData =>
  asStageData({
    plots: [
      {
        id: 'full',
        name: 'Full band',
        width_m: 7.3,
        depth_m: 4.9,
        items: [
          { id: 'dr', kind: 'player', code: 'DR', x: 0.5, y: 0.2, instrument: 'drums' },
          { id: 'vx', kind: 'player', code: 'VX', x: 0.5, y: 0.66, lead: true, instrument: 'vocals' },
          { id: 'w1', kind: 'wedge', x: 0.5, y: 0.9 },
        ],
      },
    ],
    plot_extras: { full: [{ id: 'riser', kind: 'riser', x: 0.5, y: 0.24, width_m: 2.44, depth_m: 2.44, height_m: 0.3 }] },
    inputs: [
      { id: 'ch-0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' },
      { id: 'ch-1', source: 'Snare', mic: 'SM57', kind: 'mic', who: 'Marta', itemId: 'dr' },
      { id: 'ch-2', source: 'Lead vox', mic: 'Beta 58', kind: 'mic', who: 'Leo', itemId: 'vx' },
    ],
    input_details: { 'ch-0': { notes: 'Inside the kick' } },
    mixer: 'XR18',
    band_brings: ['Backline', 'In-ear rack'],
    venue_provides: ['PA', '2 × 20 A circuits'],
  });

describe('band rider → a new gig (copy on create)', () => {
  it('copies plots, extras, inputs, details, mixer and who brings what', () => {
    const gig = gigFromBandRider(band());
    expect(gig.plots[0].items.map((i) => i.id)).toEqual(['dr', 'vx', 'w1', 'riser']);
    expect(gig.inputs.map((c) => c.source)).toEqual(['Kick', 'Snare', 'Lead vox']);
    expect(gig.inputDetails?.['ch-0']?.notes).toBe('Inside the kick');
    expect(gig.mixer).toBe('XR18');
    expect(gig.bandBrings).toEqual(['Backline', 'In-ear rack']);
    expect(gig.venueProvides).toEqual(['PA', '2 × 20 A circuits']);
    expect(riderChanges(band(), gig)).toEqual([]);
  });

  it("leaves out what belongs to one gig, and keeps the gig's own day of show", () => {
    const gig = gigFromBandRider(band(), { ...band(), venueAgreed: true, showInfo: { contactName: 'Leo Marino', doors: '19:30' } });
    expect(gig.venueAgreed).toBe(false);
    expect(gig.showInfo).toEqual({ contactName: 'Leo Marino', doors: '19:30' });
  });

  it('always writes details and extras, so a gig that had more loses them on update', () => {
    const bare: StageData = { ...band(), inputDetails: undefined, plots: band().plots.map((p) => ({ ...p, items: p.items.filter((i) => i.kind !== 'riser') })) };
    const gig = gigFromBandRider(bare);
    expect(gig.inputDetails).toEqual({});
    expect(gig.extrasLoaded).toBe(true);
  });

  it('is a copy: editing the gig does not touch the band rider', () => {
    const b = band();
    const gig = gigFromBandRider(b);
    gig.plots[0].items[0].x = 0.1;
    gig.inputs[0].source = 'Kick in';
    gig.bandBrings.push('Fog machine');
    expect(b.plots[0].items[0].x).toBe(0.5);
    expect(b.inputs[0].source).toBe('Kick');
    expect(b.bandBrings).toEqual(['Backline', 'In-ear rack']);
  });
});

describe('"N differences from the band rider"', () => {
  it('counts the sections that differ from the band rider', () => {
    const gig = gigFromBandRider(band());
    gig.inputs = [...gig.inputs, { id: 'ch-9', source: 'Sax', mic: 'SM57', kind: 'mic', who: 'Guest' }];
    gig.venueProvides = ['PA'];
    expect(riderChanges(band(), gig)).toEqual(['inputs', 'provides']);
  });

  it('a moved item, a riser removed or a new layout is a stage plot change', () => {
    const moved = gigFromBandRider(band());
    moved.plots[0].items[1].x = 0.3;
    expect(riderChanges(band(), moved)).toEqual(['plot']);
    const noRiser = gigFromBandRider(band());
    noRiser.plots[0].items = noRiser.plots[0].items.filter((i) => i.kind !== 'riser');
    expect(riderChanges(band(), noRiser)).toEqual(['plot']);
  });

  it('stand / 48 V / notes count with the input list; the mixer and band brings on their own', () => {
    const gig = gigFromBandRider(band());
    gig.inputDetails = { 'ch-0': { notes: 'Outside the kick' } };
    gig.mixer = 'X32';
    gig.bandBrings = ['Backline'];
    expect(riderChanges(band(), gig)).toEqual(['inputs', 'mixer', 'brings']);
  });

  it('ignores what is not part of the template: venue agreed, day of show, lineup marks', () => {
    const gig = gigFromBandRider(band());
    gig.venueAgreed = true;
    gig.showInfo = { contactName: 'Leo Marino' };
    gig.inputs = gig.inputs.map((c, i) => ({ ...c, auto: `abc:${i}/3` }));
    expect(riderChanges(band(), gig)).toEqual([]);
  });
});

describe('this gig → the band rider', () => {
  it('takes the stage without the gig-only parts and keeps the terms', () => {
    const gig: StageData = { ...gigFromBandRider(band()), venueAgreed: true, showInfo: { doors: '19:30' } };
    gig.inputs = gig.inputs.map((c, i) => ({ ...c, auto: `abc:${i}/3` }));
    const rider = bandRiderFromGig(gig, 'Hot meal for 5');
    expect(rider.terms).toBe('Hot meal for 5');
    expect(rider.stage.venueAgreed).toBe(false);
    expect(rider.stage.showInfo).toBeUndefined();
    expect(rider.stage.inputs.every((c) => c.auto === undefined)).toBe(true);
    expect(riderChanges(rider.stage, gig)).toEqual([]);
  });

  it('round-trips through the band_stage row', () => {
    const row = toBandStageRow({ stage: band(), terms: '  Hot meal for 5  ' });
    expect(row).not.toHaveProperty('venue_agreed');
    expect(row).not.toHaveProperty('show_info');
    // Hospitality & notes are admin-only (like a contract's text): they live in band_stage_terms, never in this row.
    expect(row).not.toHaveProperty('terms');
    expect((row.plot_extras as Record<string, unknown[]>).full).toHaveLength(1);
    const back = asBandRider(row, '  Hot meal for 5  ');
    expect(back.terms).toBe('Hot meal for 5');
    expect(asBandRider({ ...row, terms: 'from an old row' } as any).terms).toBe('');
    expect(riderChanges(band(), back.stage)).toEqual([]);
    // An empty rider still writes every column (so emptying a section sticks).
    const empty = toBandStageRow({ stage: asStageData(null), terms: '' });
    expect(empty.input_details).toEqual({});
    expect(empty.plot_extras).toEqual({});
  });
});

describe('a rider already sent gets a new version', () => {
  it('sent or seen: next version, back to draft, sent and seen cleared', () => {
    expect(riderNewVersion({ version: 2, status: 'sent', sentAt: '2026-12-01T15:00:00Z' })).toEqual({ version: 3, status: 'draft', sent_at: null, viewed_at: null });
    expect(riderNewVersion({ version: 1, status: 'viewed', sentAt: null })?.version).toBe(2);
    expect(riderNewVersion({ version: 999, status: 'sent', sentAt: '2026-12-01T15:00:00Z' })?.version).toBe(999);
  });

  it('a draft never sent is edited as it is', () => {
    expect(riderNewVersion({ version: 1, status: 'draft', sentAt: null })).toBeNull();
    expect(riderNewVersion(null)).toBeNull();
  });
});

describe('one stage size', () => {
  const says = (line: string) => ({ ...band(), venueProvides: ['PA', line] });
  it('the line the venue reads takes the plot’s', () => {
    expect(withStageSize(says('Stage 20 × 13 ft, covered'), 'imperial').venueProvides).toEqual(['PA', 'Stage 24 × 16 ft, covered']);
    expect(withStageSize(says('Palco 6x4 m'), 'metric').venueProvides).toEqual(['PA', 'Palco 7.3 × 4.9 m']);
  });
  it('nothing else is touched', () => {
    for (const line of ['Dinner × 6', 'Power 2× 20A', 'Stage left power', 'Backdrop 10 × 8 ft']) expect(withStageSize(says(line), 'imperial').venueProvides[1]).toBe(line);
  });
  it('a gig that still says the old size there isn’t one more change', () => {
    expect(riderChanges(says('Stage 24 × 16 ft'), says('Stage 20 × 13 ft'))).toEqual([]);
    expect(riderChanges(says('Stage 24 × 16 ft'), says('Dinner × 6'))).toEqual(['provides']);
  });
});

describe('what a gig has instead', () => {
  const t = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k]));
  it('is said in a few words', () => {
    const b = band();
    expect(changeDetail('brings', b, { ...b, bandBrings: ['Backline', 'Lights'] }, 'imperial', t)).toBe('Also Lights · Without In-ear rack');
    expect(changeDetail('inputs', b, { ...b, inputs: b.inputs.slice(1) }, 'imperial', t)).toBe('2 here, 3 in the band rider');
    expect(changeDetail('plot', b, { ...b, plots: [{ ...b.plots[0], widthM: 6, depthM: 4 }] }, 'metric', t)).toBe('6 × 4 m here, 7.3 × 4.9 m in the band rider');
    expect(changeDetail('plot', b, { ...b, plots: [...b.plots, { ...b.plots[0], id: 'trio', name: 'Trio' }] }, 'metric', t)).toBe('Also Trio');
  });
});
