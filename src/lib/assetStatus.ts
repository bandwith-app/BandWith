/**
 * Status lines for the asset tiles in the identity hub ("Repertoire · 92 ready",
 * "Gear · 1 in repair", "Contracts · 3 to sign", "To-do · 2 due this week").
 * Pure: counts in, lines out. Contracts are admin-only, so their counts are
 * only loaded for admins.
 */
import { nextNight, type NightRow } from './nextNight';
import { parseLocalDate, toLocalDateString } from '@/lib/dates';
import { t } from '@/lib/i18n';

/** YYYY-MM-DD plus n calendar days (local). */
export const addDaysLocal = (day: string, n: number): string => {
  const d = parseLocalDate(day);
  d.setDate(d.getDate() + n);
  return toLocalDateString(d);
};

export interface AssetStatusCounts {
  songsReady: number;
  songsLearning: number;
  gearRepair: number;
  gearMissing: number;
  contractsToSign: number;
  contractsDraft: number;
  tasksDue: number;
  tasksOverdue: number;
}

export const EMPTY_ASSET_STATUS: AssetStatusCounts = {
  songsReady: 0,
  songsLearning: 0,
  gearRepair: 0,
  gearMissing: 0,
  contractsToSign: 0,
  contractsDraft: 0,
  tasksDue: 0,
  tasksOverdue: 0,
};

export type AssetId = 'REPERTOIRE' | 'INVENTORY' | 'DOCUMENTS' | 'TEMPLATES';
/** One part of a status line: a message key, its count, and whether it needs attention. */
export interface StatusPart {
  key: 'ready' | 'allReady' | 'learning' | 'repair' | 'missing' | 'toSign' | 'drafts' | 'overdue' | 'due' | 'allGood' | 'nothingToSign' | 'nothingDue';
  count?: number;
  attention?: boolean;
}

/** A band's library counts. */
export interface AssetCounts {
  repertoire: number;
  inventory: number;
  documents: number;
  templates: number;
  status: AssetStatusCounts;
  /** The band they were counted for. */
  bandId?: string;
  /** Tools whose count could not be read: unknown, not zero. */
  unread?: AssetId[];
  /** Tools whose numbers are from an earlier read, not this one: shown, never taken for "all in order". */
  stale?: AssetId[];
}

/** One tool as just read: its total and its part of the status; null when a read failed. `kept`: from the phone's copy. */
export type AssetReads = Record<AssetId, { total: number; status: Partial<AssetStatusCounts>; kept?: boolean } | null>;

const TOTAL_OF = { REPERTOIRE: 'repertoire', INVENTORY: 'inventory', DOCUMENTS: 'documents', TEMPLATES: 'templates' } as const;
const STATUS_OF: Record<AssetId, (keyof AssetStatusCounts)[]> = {
  REPERTOIRE: ['songsReady', 'songsLearning'],
  INVENTORY: ['gearRepair', 'gearMissing'],
  DOCUMENTS: ['contractsToSign', 'contractsDraft'],
  TEMPLATES: ['tasksDue', 'tasksOverdue'],
};

/**
 * The counts after a recount. A tool that could not be read (offline, an
 * error) keeps what was read before for the same band; with nothing read
 * before it is `unread`, so it never shows as empty or "All in order".
 */
export function mergeAssetCounts(prev: AssetCounts, bandId: string, reads: AssetReads): AssetCounts {
  const next: AssetCounts = { bandId, repertoire: 0, inventory: 0, documents: 0, templates: 0, status: { ...EMPTY_ASSET_STATUS }, unread: [], stale: [] };
  for (const id of Object.keys(TOTAL_OF) as AssetId[]) {
    const read = reads[id];
    if (read) {
      next[TOTAL_OF[id]] = read.total;
      Object.assign(next.status, read.status);
      if (read.kept) next.stale!.push(id);
    } else if (prev.bandId === bandId && !prev.unread?.includes(id)) {
      next[TOTAL_OF[id]] = prev[TOTAL_OF[id]];
      for (const k of STATUS_OF[id]) next.status[k] = prev.status[k];
      next.stale!.push(id);
    } else {
      next.unread!.push(id);
    }
  }
  return next;
}

/** The parts to show under each tile; an empty list shows nothing. */
export function assetStatusParts(
  c: AssetStatusCounts,
  totals: { repertoire: number; inventory: number; documents: number; templates: number },
  /** Numbers from an earlier read: nothing is called fine from them, and "due this week" is not worked out. */
  stale: readonly AssetId[] = [],
): Record<AssetId, StatusPart[]> {
  const repertoire: StatusPart[] = [];
  if (c.songsReady > 0 && c.songsReady === totals.repertoire) repertoire.push({ key: 'allReady' });
  else if (c.songsReady > 0) repertoire.push({ key: 'ready', count: c.songsReady });
  if (c.songsLearning > 0) repertoire.push({ key: 'learning', count: c.songsLearning });

  const inventory: StatusPart[] = [];
  if (c.gearRepair > 0) inventory.push({ key: 'repair', count: c.gearRepair, attention: true });
  if (c.gearMissing > 0) inventory.push({ key: 'missing', count: c.gearMissing, attention: true });
  if (inventory.length === 0 && totals.inventory > 0) inventory.push({ key: 'allGood' });

  const documents: StatusPart[] = [];
  if (c.contractsToSign > 0) documents.push({ key: 'toSign', count: c.contractsToSign, attention: true });
  if (c.contractsDraft > 0) documents.push({ key: 'drafts', count: c.contractsDraft });
  if (documents.length === 0 && totals.documents > 0) documents.push({ key: 'nothingToSign' });

  const templates: StatusPart[] = [];
  if (c.tasksOverdue > 0) templates.push({ key: 'overdue', count: c.tasksOverdue, attention: true });
  if (c.tasksDue > 0) templates.push({ key: 'due', count: c.tasksDue });
  if (templates.length === 0 && totals.templates > 0) templates.push({ key: 'nothingDue' });

  const all = { REPERTOIRE: repertoire, INVENTORY: inventory, DOCUMENTS: documents, TEMPLATES: templates };
  for (const id of stale) {
    all[id] = all[id]
      .filter((p) => !['allGood', 'nothingToSign', 'nothingDue', 'due'].includes(p.key))
      .map((p) => (p.key === 'allReady' ? { key: 'ready' as const, count: c.songsReady } : p));
  }
  return all;
}

/**
 * Splits open tasks into overdue and due within the next 7 days. Only tasks of
 * events still to come (today or later) count: a past gig's leftovers aren't a to-do.
 */
export function countDueTasks(
  tasks: (NightRow & { due_date: string | null })[],
  today: string,
): { due: number; overdue: number } {
  const weekEnd = addDaysLocal(today, 7);
  let due = 0;
  let overdue = 0;
  for (const task of tasks) {
    const d = task.due_date?.slice(0, 10);
    if (!d || !nextNight(task, today)) continue;
    if (d < today) overdue += 1;
    else if (d <= weekEnd) due += 1;
  }
  return { due, overdue };
}

/** The words of one status part, in the app's language (hub and Home tiles). */
export function statusPartText(p: StatusPart): string {
  const n = p.count ?? 0;
  switch (p.key) {
    case 'ready': return t('{count} ready', { count: n });
    case 'allReady': return t('All ready');
    case 'learning': return t('{count} learning', { count: n });
    case 'repair': return t('{count} in repair', { count: n });
    case 'missing': return n === 1 ? t('1 missing') : t('{count} missing', { count: n });
    case 'toSign': return t('{count} to sign', { count: n });
    case 'drafts': return n === 1 ? t('1 draft') : t('{count} drafts', { count: n });
    case 'overdue': return t('{count} overdue', { count: n });
    case 'due': return t('{count} due this week', { count: n });
    case 'allGood': return t('All in order');
    case 'nothingToSign': return t('Nothing to sign');
    case 'nothingDue': return t('Nothing due this week');
  }
}
