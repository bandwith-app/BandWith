/**
 * Identical inbox rows (a re-sent invite, "gig updated" twice for one gig)
 * show once. The item shown carries the ids of the copies it hides, so
 * deleting, clearing or marking it read reaches every copy: before, the
 * hidden copies stayed and the next open showed one of them again.
 */
import { foldSeen } from './inboxClear';
import { inviteKey } from './inviteIds';
import { isChatNotificationType } from './services/notifications';

export interface InboxRow {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  data?: Record<string, unknown> | null;
  read: boolean;
  read_at?: string | null;
  /** The copies this row stands for (the service folds re-sent invites too). */
  duplicate_ids?: string[];
}

/** Rows with the same key are the same notification to the reader. */
export const inboxKey = (n: InboxRow): string => {
  const d = n.data ?? {};
  const ref = (d.poll_id as string) || (d.event_id as string) || n.id;
  return `${n.type}-${n.title}-${n.body}-${ref}`;
};

/**
 * What the inbox shows: no chat rows, identical rows once (the newest, as
 * the list comes newest first). The one shown is new while any copy is.
 */
export function collapseInbox<T extends InboxRow>(rows: readonly T[]): T[] {
  const kept = new Map<string, T>();
  const out: T[] = [];
  for (const n of rows) {
    if (n.type.includes('chat') || isChatNotificationType(n.type)) continue;
    const key = inboxKey(n);
    const k = kept.get(key);
    if (k) {
      k.duplicate_ids = [...(k.duplicate_ids ?? []), n.id, ...(n.duplicate_ids ?? [])];
      Object.assign(k, foldSeen(k, n));
      continue;
    }
    const own = { ...n };
    kept.set(key, own);
    out.push(own);
  }
  return out;
}

/** Every row these ids stand for: an item and the copies it hides (any id of the group finds it). */
export function rowIds(shown: readonly InboxRow[], ids: readonly string[]): string[] {
  const groups = new Map<string, Set<string>>();
  for (const n of shown) {
    const all = [n.id, ...(n.duplicate_ids ?? [])];
    const group = new Set(all.flatMap((id) => [...(groups.get(id) ?? [id])]));
    group.forEach((id) => groups.set(id, group));
  }
  return [...new Set(ids.flatMap((id) => [...(groups.get(id) ?? [id])]))];
}

/** The list without these rows, also as hidden copies. */
export function withoutRows<T extends InboxRow>(list: readonly T[], ids: readonly string[]): T[] {
  const gone = new Set(ids);
  return list
    .filter((n) => !gone.has(n.id))
    .map((n) => (n.duplicate_ids?.some((d) => gone.has(d)) ? { ...n, duplicate_ids: n.duplicate_ids.filter((d) => !gone.has(d)) } : n));
}

/** The rows a notice replaces on the server (b8 12-20 #279, migrations 298 and 301: data.replaces). */
export const replacedIds = (n: InboxRow): string[] => {
  const r = n.data?.replaces;
  return Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string') : [];
};

/**
 * A row that arrived live. A re-sent invite for a gig already in the list
 * becomes a copy of it (it used to be dropped, so deleting the invite left it).
 * A row that replaces older ones (a second change to a gig within two minutes,
 * a poll cancelled, more band files) takes their place: the server deleted
 * them, so they leave the list too.
 */
export function withInserted<T extends InboxRow>(list: T[], n: T): T[] {
  if (list.some((m) => m.id === n.id || m.duplicate_ids?.includes(n.id))) return list;
  const replaced = replacedIds(n);
  if (replaced.length) list = withoutRows(list, replaced);
  const invite = inviteKey(n);
  if (invite) {
    const i = list.findIndex((m) => inviteKey(m) === invite);
    if (i >= 0) {
      const k = list[i];
      const next = list.slice();
      next[i] = { ...k, duplicate_ids: [...(k.duplicate_ids ?? []), n.id], ...foldSeen(k, n) };
      return next;
    }
  }
  return [n, ...list];
}

/** A row changed on the server (read on another device): it keeps the copies it stands for. */
export const withUpdated = <T extends InboxRow>(list: T[], n: T): T[] =>
  list.map((m) => (m.id === n.id ? { ...n, ...(m.duplicate_ids ? { duplicate_ids: m.duplicate_ids } : {}) } : m));
