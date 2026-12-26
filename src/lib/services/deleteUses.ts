/**
 * What has a song, a setlist, a kit or an item, and what is in it: as it is deleted, and again when the
 * delete is sent, maybe a day later. None of it moves the row's own `updated_at` (a song put in a setlist, a
 * kit put on a gig, an item added to it), and it would go with the row without a word.
 */
import { supabase } from '../supabase';
import { gigLabel } from '../deleteImpact';
import { isGone } from '../heldDeletes';
import { t } from '../i18n';
import { todayLocal } from '../dates';
import type { DeletedUses, DeletedWhat, UsedSince } from '../liveOutbox';
import type { EventGearKit, GearKit, GearKitItemLink } from '../gearKits';

/** `names`: each of `by`, in words. */
export interface UsesNow extends DeletedUses {
  names: Record<string, string>;
}

/** Short enough to wait on the device: only whether it is the same matters. */
const sum = (lines: unknown[][]): string => {
  const all = lines.map((l) => JSON.stringify(l.map((v) => v ?? null))).sort().join('\n');
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < all.length; i++) {
    const c = all.charCodeAt(i);
    a = (Math.imul(a, 33) ^ c) >>> 0;
    b = (Math.imul(b, 31) + c) >>> 0;
  }
  return `${lines.length}.${a.toString(36)}.${b.toString(36)}`;
};

type Row = Record<string, unknown>;
async function rows(ask: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await ask;
  if (error) throw error;
  return (data ?? []) as Row[];
}
/** A table this server doesn't have yet: nothing in it. */
const ifThere = (e: unknown): Row[] => {
  if (['42P01', 'PGRST205'].includes(str((e as { code?: unknown } | null)?.code))) return [];
  throw e;
};
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The coming gigs and rehearsals among them, series still on included. */
async function coming(column: 'id' | 'setlist_id', ids: string[]): Promise<UsesNow> {
  const out: UsesNow = { by: [], names: {} };
  const unique = [...new Set(ids)];
  const today = todayLocal();
  for (let i = 0; i < unique.length; i += 100) {
    const found = await rows(
      supabase
        .from('events')
        .select('id, title, event_date, status, is_recurring, recurrence_rule')
        .in(column, unique.slice(i, i + 100))
        .or(`event_date.gte.${today},event_date.is.null,is_recurring.eq.true`),
    );
    for (const e of found) {
      const day = str(e.event_date).slice(0, 10);
      const until = e.is_recurring ? str((e.recurrence_rule as { until?: unknown } | null)?.until).slice(0, 10) || today : day || today;
      if (/^cancell?ed$/i.test(str(e.status)) || (day < today && until < today)) continue;
      const key = `gig:${str(e.id)}`;
      out.by.push(key);
      out.names[key] = gigLabel({ title: str(e.title) || t('Untitled'), date: e.is_recurring ? '' : day });
    }
  }
  return out;
}

const join = (a: UsesNow, by: [string, string][], inside?: string): UsesNow => ({
  by: [...a.by, ...by.map(([k]) => k)],
  names: { ...a.names, ...Object.fromEntries(by) },
  ...(inside !== undefined ? { inside } : {}),
});

const kitLines = (kit: { name?: unknown; notes?: unknown }, items: unknown[]): string => sum([['kit', kit.name, kit.notes || null], ...items.map((id) => ['item', id])]);

/** On the server, now. Throws what goes wrong: nothing is deleted without knowing. */
export async function usesNow(what: DeletedWhat, id: string): Promise<UsesNow> {
  switch (what) {
    case 'song': {
      const [used, scores, pages] = await Promise.all([
        rows(supabase.from('setlist_songs').select('setlist_id, setlist:setlists(name)').eq('song_id', id)),
        rows(supabase.from('song_scores').select('path, updated_at').eq('song_id', id)).catch(ifThere),
        rows(supabase.from('song_pages').select('updated_at').eq('song_id', id)).catch(ifThere),
      ]);
      const lists = new Map(used.map((r) => [str(r.setlist_id), str((r.setlist as { name?: unknown } | null)?.name) || t('Setlist')]));
      return join(
        await coming('setlist_id', [...lists.keys()]),
        [...lists].map(([list, name]) => [`setlist:${list}`, name]),
        sum([...scores.map((r) => ['score', r.path, r.updated_at]), ...pages.map((r) => ['pages', r.updated_at])]),
      );
    }
    case 'setlist': {
      const [songs, gigs] = await Promise.all([rows(supabase.from('setlist_songs').select('*').eq('setlist_id', id)), coming('setlist_id', [id])]);
      // A song deleted here just before goes first: its row will not be there.
      return join(gigs, [], sum(songs.filter((r) => !isGone('song', str(r.song_id))).map((r) => [r.id, r.song_id, r.set_number, r.position, r.key, r.notes || null])));
    }
    case 'kit': {
      const [kits, items, used] = await Promise.all([
        rows(supabase.from('gear_kits').select('name, notes').eq('id', id)),
        rows(supabase.from('gear_kit_items').select('inventory_id').eq('kit_id', id)),
        rows(supabase.from('event_gear_kits').select('event_id').eq('kit_id', id)),
      ]);
      return join(await coming('id', used.map((r) => str(r.event_id))), [], kitLines(kits[0] ?? {}, items.map((r) => r.inventory_id)));
    }
    case 'gear': {
      const inKits = await rows(supabase.from('gear_kit_items').select('kit_id, kit:gear_kits(name)').eq('inventory_id', id));
      const kits = new Map(inKits.map((r) => [str(r.kit_id), str((r.kit as { name?: unknown } | null)?.name) || t('Kit')]));
      const used = kits.size ? await rows(supabase.from('event_gear_kits').select('event_id').in('kit_id', [...kits.keys()])) : [];
      return join(await coming('id', used.map((r) => str(r.event_id))), [...kits].map(([kit, name]) => [`kit:${kit}`, name]));
    }
    // A to-do list is all in its row; a to-do is told by what it says (eventTasks); a notice is only mine.
    default:
      return { by: [], names: {} };
  }
}

/** As it is deleted, to be kept with the delete; null when it can't be read (no signal). */
export async function usesSeen(what: DeletedWhat, id: string): Promise<DeletedUses | null> {
  try {
    const { by, inside } = await usesNow(what, id);
    return { by, ...(inside !== undefined ? { inside } : {}) };
  } catch {
    return null;
  }
}

/** The same for a kit and for an item, from the page that has them on screen. */
export const kitSeen = (kit: GearKit, links: GearKitItemLink[], uses: Pick<EventGearKit, 'event_id' | 'kit_id'>[]): DeletedUses => ({
  by: uses.filter((u) => u.kit_id === kit.id).map((u) => `gig:${u.event_id}`),
  // An item deleted here just before goes first.
  inside: kitLines(kit, links.filter((l) => l.kit_id === kit.id && !isGone('gear', l.inventory_id)).map((l) => l.inventory_id)),
});
export const gearSeen = (itemId: string, links: GearKitItemLink[], uses: Pick<EventGearKit, 'event_id' | 'kit_id'>[]): DeletedUses => {
  const kits = new Set(links.filter((l) => l.inventory_id === itemId).map((l) => l.kit_id));
  return { by: [...[...kits].map((k) => `kit:${k}`), ...uses.filter((u) => kits.has(u.kit_id)).map((u) => `gig:${u.event_id}`)] };
};

/** What came meanwhile; null: nothing. Not known what had it as it was deleted: a coming gig that has it now counts. */
export function usedSince(seen: DeletedUses | undefined, now: UsesNow): UsedSince | null {
  const by = now.by.filter((k) => (seen ? !seen.by.includes(k) : k.startsWith('gig:')));
  const inside = seen?.inside !== undefined && now.inside !== undefined && seen.inside !== now.inside;
  if (!by.length && !inside) return null;
  return { ...(by.length ? { by: [...new Set(by.map((k) => now.names[k]))] } : {}), ...(inside ? { inside: true as const } : {}) };
}
