import { describe, it, expect } from 'vitest';
import { stageStart } from '../useEventStage';
import { starterStage, playersOf } from '@/lib/stagePlot';

// Owner, Dec 15: a 1-musician gig showed the band's "Full band · 13 ch ·
// 6 players". The band rider fits a band lineup; a solo gig starts from the
// musician's own setup.
const t = (s: string) => s;
const band = [
  { name: 'Leo M.', instrument: 'Vocals' },
  { name: 'Marta C.', instrument: 'Drums' },
  { name: 'Jonah R.', instrument: 'Bass' },
  { name: 'Lena P.', instrument: 'Guitar' },
  { name: 'Sam K.', instrument: 'Keys' },
  { name: 'Ava T.', instrument: 'Sax' },
];
const bandRider = { stage: starterStage(band, t), terms: '' };

describe('where a gig’s stage starts', () => {
  it('a band lineup starts from the band rider', () => {
    const start = stageStart(bandRider, band.slice(0, 3), t, 'imperial');
    expect(start.from).toBe('band');
    expect(playersOf(start.stage!.plots[0])).toHaveLength(6);
  });

  it('a solo gig starts from that musician’s own setup, not the full band', () => {
    const start = stageStart(bandRider, band.slice(0, 1), t, 'imperial');
    expect(start.from).toBe('lineup');
    expect(playersOf(start.stage!.plots[0])).toHaveLength(1);
  });

  it('nobody named and no band rider: nothing to show', () => {
    expect(stageStart(bandRider, [], t, 'imperial').stage).toBeNull();
    expect(stageStart(null, [], t, 'imperial').stage).toBeNull();
  });
});
