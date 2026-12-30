import { describe, it, expect } from 'vitest';
import { assetStatusParts, countDueTasks, EMPTY_ASSET_STATUS, mergeAssetCounts } from '../assetStatus';

const totals = { repertoire: 40, inventory: 5, documents: 3, templates: 2 };

describe('assetStatusParts', () => {
  it('shows what needs attention first', () => {
    const parts = assetStatusParts(
      { ...EMPTY_ASSET_STATUS, songsReady: 92, songsLearning: 4, gearRepair: 1, contractsToSign: 3, contractsDraft: 1, tasksDue: 2, tasksOverdue: 1 },
      totals,
    );
    expect(parts.REPERTOIRE).toEqual([{ key: 'ready', count: 92 }, { key: 'learning', count: 4 }]);
    expect(parts.INVENTORY).toEqual([{ key: 'repair', count: 1, attention: true }]);
    expect(parts.DOCUMENTS).toEqual([{ key: 'toSign', count: 3, attention: true }, { key: 'drafts', count: 1 }]);
    expect(parts.TEMPLATES).toEqual([{ key: 'overdue', count: 1, attention: true }, { key: 'due', count: 2 }]);
  });

  it('says all is fine when there is something and nothing is pending', () => {
    const parts = assetStatusParts(EMPTY_ASSET_STATUS, totals);
    expect(parts.REPERTOIRE).toEqual([]);
    expect(assetStatusParts({ ...EMPTY_ASSET_STATUS, songsReady: 40 }, totals).REPERTOIRE).toEqual([{ key: 'allReady' }]);
    expect(parts.INVENTORY).toEqual([{ key: 'allGood' }]);
    expect(parts.DOCUMENTS).toEqual([{ key: 'nothingToSign' }]);
    expect(parts.TEMPLATES).toEqual([{ key: 'nothingDue' }]);
  });

  it('shows nothing for empty libraries', () => {
    const parts = assetStatusParts(EMPTY_ASSET_STATUS, { repertoire: 0, inventory: 0, documents: 0, templates: 0 });
    expect(Object.values(parts).every((p) => p.length === 0)).toBe(true);
  });
});

describe('countDueTasks', () => {
  it('counts overdue and due this week for upcoming events only', () => {
    const today = '2026-12-30';
    expect(
      countDueTasks(
        [
          { due_date: '2026-12-28', event_date: '2027-01-10' }, // overdue
          { due_date: '2026-12-30', event_date: '2027-01-10' }, // due today
          { due_date: '2027-01-06', event_date: '2027-01-10' }, // day 7, across the new year
          { due_date: '2027-01-07', event_date: '2027-01-10' }, // later
          { due_date: '2026-12-20', event_date: '2026-12-29' }, // past gig
          { due_date: null, event_date: '2027-01-10' },
        ],
        today,
      ),
    ).toEqual({ due: 2, overdue: 1 });
  });

  it('the to-dos of a weekly rehearsal begun in November count too', () => {
    const weekly = { event_date: '2026-11-03', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    expect(countDueTasks([{ due_date: '2026-12-28', ...weekly }, { due_date: '2026-12-31', ...weekly }, { due_date: '2026-12-31', ...weekly, recurrence_rule: { frequency: 'weekly', until: '2026-12-22' } }], '2026-12-30')).toEqual({ due: 1, overdue: 1 });
  });
});

describe('mergeAssetCounts: a count that was not read is not zero', () => {
  const none = { repertoire: 0, inventory: 0, documents: 0, templates: 0, status: EMPTY_ASSET_STATUS };
  const all = {
    REPERTOIRE: { total: 19, status: { songsReady: 17, songsLearning: 1 } },
    INVENTORY: { total: 16, status: { gearRepair: 1, gearMissing: 0 } },
    DOCUMENTS: { total: 3, status: { contractsToSign: 2, contractsDraft: 0 } },
    TEMPLATES: { total: 4, status: { tasksDue: 1, tasksOverdue: 0 } },
  };
  const nothing = { REPERTOIRE: null, INVENTORY: null, DOCUMENTS: null, TEMPLATES: null };

  it('everything read', () => {
    const c = mergeAssetCounts(none, 'b1', all);
    expect(c).toMatchObject({ bandId: 'b1', repertoire: 19, inventory: 16, documents: 3, templates: 4, unread: [] });
    expect(c.status).toMatchObject({ songsReady: 17, gearRepair: 1, contractsToSign: 2, tasksDue: 1 });
  });

  it('a recount offline keeps the numbers and the status of this band', () => {
    const before = mergeAssetCounts(none, 'b1', all);
    expect(mergeAssetCounts(before, 'b1', nothing)).toEqual({ ...before, stale: ['REPERTOIRE', 'INVENTORY', 'DOCUMENTS', 'TEMPLATES'] });
  });

  it('never the numbers of another band, nor a zero, when nothing was read', () => {
    const c = mergeAssetCounts(mergeAssetCounts(none, 'b1', all), 'b2', nothing);
    expect(c).toMatchObject({ bandId: 'b2', repertoire: 0, inventory: 0 });
    expect([...c.unread!].sort()).toEqual(['DOCUMENTS', 'INVENTORY', 'REPERTOIRE', 'TEMPLATES']);
    // Still unknown after a second failure; known once read.
    expect(mergeAssetCounts(c, 'b2', nothing).unread).toHaveLength(4);
    expect(mergeAssetCounts(c, 'b2', { ...nothing, INVENTORY: all.INVENTORY }).unread).not.toContain('INVENTORY');
  });
});

describe('assetStatusParts: numbers from an earlier read', () => {
  const status = { ...EMPTY_ASSET_STATUS, songsReady: 40, tasksDue: 2, tasksOverdue: 1 };

  it('never call anything fine, nor count what is due this week', () => {
    const parts = assetStatusParts(status, totals, ['REPERTOIRE', 'INVENTORY', 'DOCUMENTS', 'TEMPLATES']);
    expect(parts.REPERTOIRE).toEqual([{ key: 'ready', count: 40 }]);
    expect(parts.INVENTORY).toEqual([]);
    expect(parts.DOCUMENTS).toEqual([]);
    expect(parts.TEMPLATES.map((p) => p.key)).toEqual(['overdue']);
  });
});
