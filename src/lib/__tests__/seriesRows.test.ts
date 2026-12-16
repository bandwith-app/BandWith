/**
 * collapseSeriesRows (250): a residency is made of real gig rows sharing a
 * series id; the lists show it once, on its next night, with its next dates.
 */
import { describe, it, expect } from 'vitest';
import { collapseSeriesRows } from '../series';

type Row = { id: string; date: string; seriesId?: string };
const rows: Row[] = [
  { id: 'past', date: '2026-12-10', seriesId: 's1' },
  { id: 'n2', date: '2026-12-19', seriesId: 's1' },
  { id: 'gig', date: '2026-12-18' },
  { id: 'n1', date: '2026-12-18', seriesId: 's1' },
  { id: 'n3', date: '2026-12-25', seriesId: 's1' },
  { id: 'n4', date: '2026-12-26', seriesId: 's1' },
  { id: 'o1', date: '2027-01-02', seriesId: 's2' },
];
const opts = { keyOf: (r: Row) => r.seriesId, dateOf: (r: Row) => r.date };

describe('collapseSeriesRows', () => {
  it('one entry per series, on its next row, with its next three dates', () => {
    const out = collapseSeriesRows(rows, '2026-12-15', opts);
    expect(out.map((r) => r.id)).toEqual(['past', 'gig', 'n1', 'o1']);
    expect(out.find((r) => r.id === 'n1')?.seriesNext).toEqual(['2026-12-18', '2026-12-19', '2026-12-25']);
    expect(out.find((r) => r.id === 'o1')?.seriesNext).toEqual(['2027-01-02']);
    expect(out.find((r) => r.id === 'gig')?.seriesNext).toBeUndefined();
    expect(out.find((r) => r.id === 'past')?.seriesNext).toBeUndefined();
  });

  it('a night that needs attention stays on its own', () => {
    const out = collapseSeriesRows(rows, '2026-12-15', { ...opts, keep: (r) => r.id === 'n3' });
    expect(out.map((r) => r.id)).toEqual(['past', 'gig', 'n1', 'n3', 'o1']);
    expect(out.find((r) => r.id === 'n3')?.seriesNext).toBeUndefined();
  });

  it('leaves the rows it is given untouched', () => {
    const copy = JSON.parse(JSON.stringify(rows));
    collapseSeriesRows(rows, '2026-12-15', opts);
    expect(rows).toEqual(copy);
  });
});
