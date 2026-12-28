import { describe, expect, it } from 'vitest';
import { asStageData, LIMITS, toStageRow } from './stagePlot';

// The editor stops adding at 40. The 40th thing added may be a musician, whose wedge comes by itself: it was cut on saving.
describe('a full stage plot keeps the wedge that came with its last musician', () => {
  it('39 things, a musician and the wedge: all 41 are there after saving and reading', () => {
    const items = Array.from({ length: 39 }, (_, i) => ({ id: `s${i}`, kind: 'stand', x: 0.5, y: 0.5 }));
    const more = [{ id: 'p', kind: 'player', code: 'GT', instrument: 'guitar', x: 0.4, y: 0.6 }, { id: 'w', kind: 'wedge', of: 'p', x: 0.4, y: 0.9 }];
    const stage = asStageData({ plots: [{ id: 'a', name: 'Full band', width_m: 7, depth_m: 5, items: [...items, ...more] }] } as never);
    expect(stage.plots[0].items.map((i) => i.id)).toContain('w');
    const again = asStageData(toStageRow(stage, true) as never);
    expect(again.plots[0].items).toHaveLength(LIMITS.items + 1);
    expect(again.plots[0].items.map((i) => i.id)).toContain('w');
  });
});
