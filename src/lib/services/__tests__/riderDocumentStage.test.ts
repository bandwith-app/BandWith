/**
 * Partner feedback 12-02 (#3): the technical rider in Contacts & docs
 * printed like the contract (terms only) when its gig had no saved stage or
 * it had no gig, while the Rider section printed the tech pack from the band
 * rider. The docs entry now resolves its stage the same way
 * (riderDocumentStage) and prints the same tech pack, on US Letter for a US
 * band and A4 elsewhere.
 *
 * Why it escaped: the tech pack tests built the PDF with a stage passed in
 * by hand; nothing checked what the Contacts & docs entry passes.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }));

import { buildContractPdfBytes, type Contract } from '../contracts';
import { asStageData } from '../../stagePlot';
import { asBandRider, riderDocumentStage } from '../../bandRider';

const ascii = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

const bandRider = asBandRider({
  plots: [{ id: 'full', name: 'Full band', width_m: 6, depth_m: 4, items: [{ id: 'vx', kind: 'player', code: 'VX', label: 'Lead vox', x: 0.5, y: 0.6 }] }],
  inputs: [
    { id: 'c1', source: 'Lead vox', mic: 'Beta 58', kind: 'mic', who: 'Ava', itemId: 'vx' },
    { id: 'c2', source: 'Acoustic', mic: 'DI', kind: 'di', who: 'Ava' },
  ],
  band_brings: ['IEM rack'],
  venue_provides: ['FOH engineer'],
} as any);
const gigStage = asStageData({
  plots: [{ id: 'g', name: 'Duo', width_m: 4, depth_m: 3, items: [] }],
  inputs: [{ id: 'x', source: 'Gig only', mic: 'SM57', kind: 'mic', who: '' }],
} as any);

const riderDoc = (over: Partial<Contract> = {}): Contract =>
  ({
    id: 'r1',
    band_id: 'b1',
    title: 'Technical rider',
    type: 'rider',
    status: 'sent',
    client_name: 'Rhinecliff Barn',
    content: 'Hospitality: water on stage.',
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  }) as Contract;

describe('riderDocumentStage', () => {
  it("a gig's saved stage wins", () => {
    expect(riderDocumentStage({ data: gigStage, saved: true }, bandRider)).toBe(gigStage);
  });
  it('a gig with nothing saved: the band rider, as the Rider section shows it', () => {
    const s = riderDocumentStage({ data: asStageData(null), saved: false }, bandRider)!;
    expect(s.inputs.map((c) => c.source)).toEqual(['Lead vox', 'Acoustic']);
  });
  it('a rider with no gig: the band rider', () => {
    expect(riderDocumentStage(null, bandRider)?.inputs).toHaveLength(2);
  });
  it('no band rider and nothing saved: nothing (the PDF prints the terms)', () => {
    expect(riderDocumentStage({ data: asStageData(null), saved: false }, asBandRider(null))).toBeNull();
  });
});

describe('the rider from Contacts & docs is the tech pack', () => {
  const stage = riderDocumentStage(null, bandRider)!;

  it('US band: tech pack on US Letter, input list on page 1', () => {
    const s = ascii(buildContractPdfBytes(riderDoc(), { bandName: 'Velvet Static', stage, stageUnits: 'imperial' }));
    expect(s).toContain('/MediaBox [0 0 612 792]');
    expect(s).toContain('(INPUT LIST)');
    expect(s).toContain('(Lead vox)');
  });

  it('elsewhere: A4', () => {
    const s = ascii(buildContractPdfBytes(riderDoc(), { bandName: 'Gli Sprucidi', stage, stageUnits: 'metric' }));
    expect(s).toMatch(/\/MediaBox \[0 0 595\.\d+ 841\.\d+\]|\/MediaBox \[0 0 595 842\]/);
    expect(s).toContain('(INPUT LIST)');
  });

  it('the contract-shaped rider (no stage) had no input list: what the partner saw', () => {
    const s = ascii(buildContractPdfBytes(riderDoc(), { bandName: 'Gli Sprucidi', stage: null, stageUnits: 'metric' }));
    expect(s).not.toContain('(INPUT LIST)');
  });
});
