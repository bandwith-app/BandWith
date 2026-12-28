/**
 * Second walk H1: somebody on a gig's lineup who is not on that band's roster any more has left it (a lineup
 * holds only the band's members, 231; subs are not on it). Their name, read on its own, and `left`, so Home
 * says who and why instead of "Member".
 */
type Row = { userId?: string; name: string; left?: boolean };

export function withLeftMembers<T extends Row>(
  lineups: Record<string, T[]>,
  events: ReadonlyArray<{ id?: string; band_id?: string | null }> | null | undefined,
  bands: ReadonlyArray<{ id: string; members?: ReadonlyArray<{ user_id?: string | null }> | null }> | null | undefined,
  names: ReadonlyMap<string, string>,
): Record<string, (T & { left?: boolean })[]> {
  const rosters = new Map((bands ?? []).filter((b) => b.members?.length).map((b) => [b.id, new Set(b.members!.map((m) => m.user_id))]));
  const bandOf = new Map((events ?? []).map((e) => [String(e.id), e.band_id]));
  let changed = false;
  const out: Record<string, (T & { left?: boolean })[]> = {};
  for (const [id, rows] of Object.entries(lineups)) {
    const roster = rosters.get(String(bandOf.get(id)));
    if (!roster || rows.every((m) => !m.userId || roster.has(m.userId))) {
      out[id] = rows;
      continue;
    }
    changed = true;
    out[id] = rows.map((m) => (!m.userId || roster.has(m.userId) ? m : { ...m, name: names.get(m.userId) ?? m.name, left: true }));
  }
  return changed ? out : lineups;
}
