/**
 * My songs in the demo: the same calls as the server's (325 and after), on the
 * demo tables, with its rules. The space belongs to one person and has no
 * members; a link is only its owner's; a proposal is a picture of my song; a
 * review writes nothing when what the admin saw changed meanwhile.
 */
import { changesFor, pickParts, PART_FIELDS, SONG_PARTS, type SongFields, type SongPart } from '@/lib/mySongs/versions';
import type { Row } from './seed';

export interface DemoMySongsCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  uid: string;
  isAdmin: (bandId: string) => boolean;
}
type Out = { data: unknown; error: { message: string; code: string } | null };
const refused = (message: string, code = '42501'): Out => ({ data: null, error: { message, code } });
const ok = (data: unknown): Out => ({ data, error: null });

const fieldsOf = (s: Row): SongFields => pickParts(s as SongFields, SONG_PARTS);
const nameKey = (s: Row) => `${String(s.title ?? '').trim().toLowerCase()}|${String(s.artist ?? '').trim().toLowerCase()}`;

export function demoMySongsRpc(fn: string, args: Row, ctx: DemoMySongsCtx): Out | null {
  const { table, uid } = ctx;
  const now = new Date().toISOString();
  const space = table('bands').find((b) => b.is_personal && b.personal_owner === uid);
  const member = (band: unknown) => table('band_members').some((m) => m.band_id === band && m.user_id === uid && m.is_active !== false);
  const songById = (id: unknown) => table('songs').find((s) => s.id === id);
  const mineSong = (id: unknown) => {
    const s = songById(id);
    return s && space && s.band_id === space.id ? s : undefined;
  };
  switch (fn) {
    case 'bw_my_space': {
      if (space || !args.p_create) return ok(space?.id ?? null);
      const made: Row = { id: ctx.uuid(), name: 'My songs', is_personal: true, personal_owner: uid, created_by: null, created_at: now, updated_at: now };
      table('bands').push(made);
      ctx.persist();
      return ok(made.id);
    }
    case 'bw_my_song_links':
      return ok(
        table('song_links')
          .filter((l) => l.owner_id === uid && (!args.p_song_id || l.song_id === args.p_song_id))
          .map((l) => {
            const here = member(l.band_id);
            const song = here ? songById(l.source_song_id) : undefined;
            const g = table('song_suggestions')
              .filter((x) => x.created_by === uid && x.song_id && x.song_id === l.source_song_id && ['version', 'new_song'].includes(x.kind))
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
            const by = g?.reviewed_by ? table('profiles').find((p) => p.id === g.reviewed_by) : null;
            return {
              ...l,
              member: here,
              band_name: table('bands').find((b) => b.id === l.band_id)?.name ?? l.band_name,
              song: song ? fieldsOf(song) : null,
              proposal: g ? { id: g.id, status: g.status, reason: g.reason, created_at: g.created_at, reviewed_at: g.reviewed_at, reviewer: by?.full_name ?? null } : null,
            };
          }),
      );
    case 'bw_bring_songs': {
      if (!space || !member(args.p_band_id)) return refused('Not your band');
      const band = table('bands').find((b) => b.id === args.p_band_id)!;
      const setlist = args.p_setlist_id ? table('setlists').find((s) => s.id === args.p_setlist_id && s.band_id === band.id) : null;
      const rows = setlist ? table('setlist_songs').filter((r) => r.setlist_id === setlist.id).sort((a, b) => a.set_number - b.set_number || a.position - b.position) : [];
      const ids: string[] = setlist ? rows.map((r) => r.song_id) : (args.p_song_ids ?? []);
      const mineOf = new Map<string, string>();
      let added = 0;
      for (const id of new Set(ids)) {
        const src = songById(id);
        if (!src || src.band_id !== band.id || src.status === 'suggested') continue;
        const linked = table('song_links').find((l) => l.owner_id === uid && l.source_song_id === id);
        let mine = linked && songById(linked.song_id);
        if (!mine) {
          mine = table('songs').find((s) => s.band_id === space.id && nameKey(s) === nameKey(src));
          if (!mine) {
            mine = { ...fieldsOf(src), id: ctx.uuid(), band_id: space.id, genre: src.genre ?? null, category: 'repertoire', status: 'ready', priority: 'normal', times_played: 0, youtube_url: src.youtube_url ?? null, spotify_id: src.spotify_id ?? null, added_by: uid, created_at: now, updated_at: now };
            table('songs').push(mine);
            added++;
          }
          table('song_links').push({ id: ctx.uuid(), song_id: mine.id, owner_id: uid, band_id: band.id, band_name: band.name, source_song_id: id, base: fieldsOf(src), created_at: now });
        }
        mineOf.set(id, String(mine.id));
      }
      let setlistId: string | null = null;
      if (setlist) {
        setlistId = ctx.uuid();
        const kept = rows.filter((r) => mineOf.has(r.song_id));
        table('setlists').push({ ...setlist, id: setlistId, band_id: space.id, is_template: false, song_count: kept.length, created_by: uid, created_at: now, updated_at: now });
        kept.forEach((r) => table('setlist_songs').push({ ...r, id: ctx.uuid(), setlist_id: setlistId, song_id: mineOf.get(r.song_id), vocal_parts: null, created_at: now }));
      }
      ctx.persist();
      return ok({ added, there: mineOf.size - added, setlist_id: setlistId });
    }
    case 'bw_propose_song': {
      const mine = mineSong(args.p_song_id);
      const band = table('bands').find((b) => b.id === args.p_band_id && !b.is_personal);
      if (!mine || !band || !member(band.id)) return refused('Not your song or not your band');
      const link = table('song_links').find((l) => l.owner_id === uid && l.song_id === mine.id && l.band_id === band.id);
      const there = (link && songById(link.source_song_id)) || table('songs').find((s) => s.band_id === band.id && nameKey(s) === nameKey(mine));
      const admin = ctx.isAdmin(band.id);
      if (!there) {
        const made: Row = { ...mine, id: ctx.uuid(), band_id: band.id, status: admin ? 'learning' : 'suggested', added_by: uid, created_at: now, updated_at: now };
        table('songs').push(made);
        if (link) Object.assign(link, { source_song_id: made.id, base: fieldsOf(made) });
        else table('song_links').push({ id: ctx.uuid(), song_id: mine.id, owner_id: uid, band_id: band.id, band_name: band.name, source_song_id: made.id, base: fieldsOf(made), created_at: now });
        if (!admin) table('song_suggestions').push({ id: ctx.uuid(), band_id: band.id, song_id: made.id, song_title: mine.title, kind: 'new_song', proposed: {}, original: {}, message: args.p_message || null, status: 'pending', reason: null, applied: null, created_by: uid, created_at: now, reviewed_by: null, reviewed_at: null });
        ctx.persist();
        return ok({ status: admin ? 'added' : 'pending' });
      }
      const base = (link?.base ?? fieldsOf(there)) as SongFields;
      const parts = (link ? changesFor(base, mine as SongFields, there as SongFields) : changesFor(fieldsOf(there), mine as SongFields, there as SongFields)).map((c) => c.part);
      if (!parts.length) return refused('Nothing to propose', '22023');
      // An admin's own goes straight in, unless the band's song isn't the one they were looking at.
      if (admin) {
        const seen = (args.p_seen ?? {}) as Row;
        if (Object.keys(seen).some((f) => JSON.stringify(seen[f] ?? null) !== JSON.stringify(there[f] ?? null))) return ok({ status: 'conflict' });
        Object.assign(there, pickParts(mine as SongFields, parts), { updated_at: now });
      }
      if (!link) table('song_links').push({ id: ctx.uuid(), song_id: mine.id, owner_id: uid, band_id: band.id, band_name: band.name, source_song_id: there.id, base: fieldsOf(there), created_at: now });
      if (admin) {
        if (link) link.base = fieldsOf(there);
        ctx.persist();
        return ok({ status: 'added' });
      }
      for (const g of table('song_suggestions')) if (g.created_by === uid && g.song_id === there.id && g.kind === 'version' && g.status === 'pending') g.status = 'withdrawn';
      const row: Row = { id: ctx.uuid(), band_id: band.id, song_id: there.id, song_title: there.title, kind: 'version', proposed: pickParts(mine as SongFields, parts), original: pickParts(base, parts), message: args.p_message || null, status: 'pending', reason: null, applied: null, created_by: uid, created_at: now, reviewed_by: null, reviewed_at: null };
      table('song_suggestions').push(row);
      ctx.persist();
      return ok({ status: 'pending', suggestion_id: row.id });
    }
    case 'bw_take_band_song': {
      // The band's parts I picked, over mine; the rest of mine stays, and nothing is news any more.
      const mine = mineSong(args.p_song_id);
      const link = table('song_links').find((l) => l.owner_id === uid && l.song_id === args.p_song_id && l.band_id === args.p_band_id);
      const song = link && member(link.band_id) ? songById(link.source_song_id) : undefined;
      if (!mine || !link || !song) return refused('Not your song or not your band');
      Object.assign(mine, pickParts(song as SongFields, (args.p_parts ?? []) as SongPart[]), { updated_at: now });
      link.base = fieldsOf(song);
      ctx.persist();
      return ok(mine);
    }
    case 'bw_review_song_version': {
      const g = table('song_suggestions').find((r) => r.id === args.p_id && r.kind === 'version');
      if (!g || !ctx.isAdmin(g.band_id)) return refused('Only band admins can review suggestions');
      if (g.status !== 'pending') return refused('This suggestion was already reviewed', '55000');
      const song = songById(g.song_id);
      const done = (status: string, applied: Row | null) => {
        Object.assign(g, { status, applied, reason: String(args.p_reason ?? '').trim() || null, reviewed_by: uid, reviewed_at: now });
        ctx.persist();
        return ok({ status });
      };
      if (args.p_decision === 'reject') return done('rejected', null);
      if (!song) return refused('The song no longer exists', '55000');
      const parts = (Array.isArray(args.p_parts) ? args.p_parts : []).filter((x: SongPart) => PART_FIELDS[x]?.some((f) => f in g.proposed)) as SongPart[];
      if (!parts.length) return refused('Nothing chosen', '22023');
      const seen = (args.p_seen ?? {}) as Row;
      if (parts.some((x) => PART_FIELDS[x].some((f) => f in seen && JSON.stringify(seen[f] ?? null) !== JSON.stringify(song[f] ?? null)))) return ok({ conflict: true, current: fieldsOf(song) });
      const apply = Object.fromEntries(parts.flatMap((x) => PART_FIELDS[x]).filter((f) => f in g.proposed).map((f) => [f, g.proposed[f]]));
      Object.assign(song, apply, { updated_at: now });
      const link = table('song_links').find((l) => l.owner_id === g.created_by && l.source_song_id === song.id);
      if (link) link.base = fieldsOf(song);
      const all = SONG_PARTS.filter((x) => PART_FIELDS[x].some((f) => f in g.proposed));
      return done(parts.length === all.length ? 'accepted' : 'accepted_edited', apply);
    }
    default:
      return null;
  }
}
