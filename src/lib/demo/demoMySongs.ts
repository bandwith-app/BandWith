/**
 * My songs in the demo: the same calls as the server's (325 and after), on the
 * demo tables, with its rules. The space belongs to one person and has no
 * members; a link is only its owner's; a proposal is a picture of my song; a
 * review writes nothing when what the admin saw changed meanwhile.
 */
import { changesFor, pickParts, PART_FIELDS, samePart, SONG_PARTS, type SongFields, type SongPart } from '@/lib/mySongs/versions';
import { keepVoiceParts, stripVoiceMarkers } from '@/lib/voiceParts';
import { asSongChart } from '@/lib/ireal';
import { asBandMarks, keepBars, sameMarks, takeMarks, tidy } from '@/lib/songPage/bandMarks';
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

/** 333: what the band wrote on it goes with them, no part of its own. */
const fieldsOf = (s: Row): SongFields => ({ ...pickParts(s as SongFields, SONG_PARTS), band_marks: s.band_marks ?? null });
/** The band's signs with its words (333 bw_take_band_marks), before the parts are written. Gives back the base to keep. */
function takeSigns(mine: Row, base: Row, song: Row, parts: SongPart[]): Row {
  const now = fieldsOf(song) as Row;
  const kept = { ...now, band_marks: base.band_marks ?? null };
  if (!parts.length) return kept;
  const [b, m, t] = [base.band_marks, mine.band_marks, song.band_marks].map(asBandMarks);
  const same = (x: Row, y: Row, part: SongPart) => samePart(x as SongFields, y as SongFields, part);
  const words = parts.includes('words') || same(mine, now, 'words');
  const bars = parts.includes('chart') || same(mine, now, 'chart') ? t?.bars : m?.bars;
  mine.band_marks = tidy({ ...(words ? takeMarks(b, m, t, same(base, mine, 'words')) : m), bars });
  return words ? now : kept;
}
/** The copy of the signs on a chart just accepted (333 bw_keep_bar_marks). `all`: from the 2.0 app, no sign on it is none. */
export const keepBarSigns = (song: Row, all: boolean) => Object.assign(song, { band_marks: keepBars(asBandMarks(song.band_marks), asSongChart(song.chord_chart), all) });
/** The base of a link (333 bw_link_base): the band's signs are in it only if my song has them. */
const linkBase = (song: Row, mine: Row): SongFields => ({ ...fieldsOf(song), ...(sameMarks(asBandMarks(mine.band_marks), asBandMarks(song.band_marks)) ? {} : { band_marks: null }) });
/** Who sings what stays the band's (327 bw_keep_voice_parts). */
const voicesKept = (band: unknown, words: unknown) => keepVoiceParts(String(band ?? ''), stripVoiceMarkers(String(words)));
const nameKey = (s: Row) => `${String(s.title ?? '').trim().toLowerCase()}|${String(s.artist ?? '').trim().toLowerCase()}`;

export function demoMySongsRpc(fn: string, args: Row, ctx: DemoMySongsCtx): Out | null {
  const { table, uid } = ctx;
  const now = new Date().toISOString();
  let space = table('bands').find((b) => b.is_personal && b.personal_owner === uid);
  const member = (band: unknown) => table('band_members').some((m) => m.band_id === band && m.user_id === uid && m.is_active !== false);
  const makeSpace = (): Row => {
    const made: Row = { id: ctx.uuid(), name: 'My songs', is_personal: true, personal_owner: uid, created_by: null, created_at: now, updated_at: now };
    table('bands').push(made);
    return made;
  };
  const songById = (id: unknown) => table('songs').find((s) => s.id === id);
  const mineSong = (id: unknown) => {
    const s = songById(id);
    return s && space && s.band_id === space.id ? s : undefined;
  };
  /** The band's song of a link, unless the band put it away. */
  const bandSong = (l: Row | undefined) => {
    const s = l && songById(l.source_song_id);
    return s && s.status !== 'archived' ? s : undefined;
  };
  const asSeen = (seen: unknown, now: Row, fields: string[]) =>
    !!seen && typeof seen === 'object' && fields.every((f) => f in (seen as Row) && JSON.stringify((seen as Row)[f] || null) === JSON.stringify(now[f] || null));
  const ALL = SONG_PARTS.flatMap((p) => PART_FIELDS[p]) as string[];
  switch (fn) {
    case 'bw_my_space': {
      if (space || !args.p_create) return ok(space?.id ?? null);
      space = makeSpace();
      ctx.persist();
      return ok(space.id);
    }
    case 'bw_my_song_links':
      return ok(
        table('song_links')
          .filter((l) => l.owner_id === uid && (!args.p_song_id || l.song_id === args.p_song_id))
          .map((l) => {
            const here = member(l.band_id);
            const song = here ? bandSong(l) : undefined;
            const g = table('song_suggestions').find((x) => x.id === l.suggestion_id && x.created_by === uid);
            const by = g?.reviewed_by ? table('profiles').find((p) => p.id === g.reviewed_by) : null;
            if (!song && g?.kind === 'new_song' && g.status === 'withdrawn') return null;
            return {
              ...l,
              member: here,
              band_name: table('bands').find((b) => b.id === l.band_id)?.name ?? l.band_name,
              song: song ? fieldsOf(song) : null,
              files: song ? { audio_url: song.audio_url ?? null, other_audio_url: song.other_audio_url ?? null, backing_track: !!song.backing_track, chart_url: song.chart_url ?? null, score: false } : null,
              proposal: g ? { id: g.id, kind: g.kind, status: g.status, reason: g.reason, created_at: g.created_at, reviewed_at: g.reviewed_at, reviewer: by?.full_name ?? null } : null,
            };
          })
          .filter(Boolean),
      );
    case 'bw_bring_songs': {
      if (!member(args.p_band_id)) return refused('Not your band');
      const place = (space ??= makeSpace());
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
          mine = table('songs').find((s) => s.band_id === place.id && nameKey(s) === nameKey(src));
          if (!mine) {
            mine = { ...fieldsOf(src), id: ctx.uuid(), band_id: place.id, genre: src.genre ?? null, category: src.category ?? null, count_in_bars: src.count_in_bars, pickup_beats: src.pickup_beats, status: src.status === 'ready' ? 'ready' : 'learning', priority: src.priority ?? 'medium', times_played: 0, score_shift: src.score_shift ?? 0, youtube_url: src.youtube_url ?? null, spotify_id: src.spotify_id ?? null, added_by: uid, created_at: now, updated_at: now };
            table('songs').push(mine);
            // What I wrote on it for me goes with it (326, 334).
            for (const own of ['song_personal_notes', 'song_personal_files', 'song_personal_marks'])
              for (const r of table(own).filter((x) => x.song_id === id && x.user_id === uid)) table(own).push({ ...r, id: ctx.uuid(), song_id: mine.id });
            added++;
          }
          table('song_links').push({ id: ctx.uuid(), song_id: mine.id, owner_id: uid, band_id: band.id, band_name: band.name, source_song_id: id, base: linkBase(src, mine), recording: !!src.audio_url, created_at: now });
        }
        mineOf.set(id, String(mine.id));
      }
      let setlistId: string | null = null;
      if (setlist) {
        setlistId = ctx.uuid();
        const kept = rows.filter((r) => mineOf.has(r.song_id));
        table('setlists').push({ ...setlist, id: setlistId, band_id: place.id, is_template: false, song_count: kept.length, created_by: uid, created_at: now, updated_at: now });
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
      const relink = (to: Row) => {
        if (link) Object.assign(link, to);
        else table('song_links').push({ id: ctx.uuid(), song_id: mine.id, owner_id: uid, band_id: band.id, band_name: band.name, created_at: now, ...to });
      };
      const admin = ctx.isAdmin(band.id);
      // The one still waiting makes room for this one.
      for (const g of table('song_suggestions')) {
        if (g.created_by !== uid || g.status !== 'pending' || !link || g.id !== link.suggestion_id) continue;
        g.status = 'withdrawn';
        const songs = table('songs');
        const at = g.kind === 'new_song' ? songs.findIndex((s) => s.id === g.song_id && s.status === 'suggested') : -1;
        if (at >= 0) songs.splice(at, 1);
      }
      const send = (row: Row) => {
        const g: Row = { id: ctx.uuid(), band_id: band.id, proposed: {}, original: {}, message: args.p_message || null, status: 'pending', reason: null, applied: null, from_my_songs: true, created_by: uid, created_at: now, reviewed_by: null, reviewed_at: null, ...row };
        table('song_suggestions').push(g);
        return g.id;
      };
      const there = bandSong(link);
      if (!there) {
        const named = table('songs').find((s) => s.band_id === band.id && !['suggested', 'archived'].includes(s.status) && nameKey(s) === nameKey(mine) && !table('song_links').some((l) => l.owner_id === uid && l.source_song_id === s.id));
        if (named) {
          relink({ source_song_id: named.id, base: linkBase(named, mine), suggestion_id: null });
          ctx.persist();
          return ok({ status: 'linked' });
        }
        const made: Row = { ...mine, id: ctx.uuid(), band_id: band.id, audio_url: null, other_audio_url: null, other_audio_timing: null, chart_url: null, score_shift: 0, status: admin ? 'learning' : 'suggested', added_by: uid, created_at: now, updated_at: now };
        table('songs').push(made);
        relink({ source_song_id: made.id, base: fieldsOf(made), suggestion_id: admin ? null : send({ song_id: made.id, song_title: mine.title, kind: 'new_song' }) });
        ctx.persist();
        return ok({ status: admin ? 'added' : 'pending' });
      }
      const base = link!.base as SongFields;
      const parts = changesFor(base, mine as SongFields, there as SongFields).map((c) => c.part);
      if (!parts.length) return refused('Nothing to propose', '22023');
      // An admin's own goes straight in, unless the band's song isn't the one they were looking at.
      if (admin) {
        if (!asSeen(args.p_seen, there, ALL)) return ok({ status: 'conflict' });
        const mineNow: Row = pickParts(mine as SongFields, parts);
        Object.assign(there, mineNow, mineNow.lyrics ? { lyrics: voicesKept(there.lyrics, mineNow.lyrics) } : {}, parts.includes('key') ? { score_shift: mine.score_shift ?? 0 } : {}, { updated_at: now });
        if ('chord_chart' in mineNow) keepBarSigns(there, true);
        relink({ base: { ...base, ...pickParts(mine as SongFields, parts) }, suggestion_id: null });
        ctx.persist();
        return ok({ status: 'added' });
      }
      const id = send({ song_id: there.id, song_title: there.title, kind: 'version', proposed: { ...pickParts(mine as SongFields, parts), ...(parts.includes('key') ? { score_shift: mine.score_shift ?? 0 } : {}) }, original: pickParts(base, parts) });
      relink({ suggestion_id: id });
      ctx.persist();
      return ok({ status: 'pending', suggestion_id: id });
    }
    case 'bw_take_band_song': {
      // The band's parts I picked, over mine; the rest of mine stays, and nothing is news any more.
      const mine = mineSong(args.p_song_id);
      const link = table('song_links').find((l) => l.owner_id === uid && l.song_id === args.p_song_id && l.band_id === args.p_band_id);
      const song = link && member(link.band_id) ? bandSong(link) : undefined;
      if (!mine || !link || !song) return refused('Not your song or not your band');
      if (!asSeen(args.p_seen, song, ALL)) return ok({ status: 'conflict' });
      const parts = (args.p_parts ?? []) as SongPart[];
      link.base = takeSigns(mine, link.base as Row, song, parts);
      Object.assign(mine, pickParts(song as SongFields, parts), parts.includes('key') ? { score_shift: song.score_shift ?? 0 } : {}, { updated_at: now });
      link.recording = !!song.audio_url;
      ctx.persist();
      return ok({ status: 'taken', song: mine });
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
      if (!asSeen(args.p_seen, song, parts.flatMap((x) => PART_FIELDS[x]))) return ok({ conflict: true, current: fieldsOf(song) });
      const apply = Object.fromEntries(parts.flatMap((x) => PART_FIELDS[x]).filter((f) => f in g.proposed).map((f) => [f, g.proposed[f]]));
      Object.assign(song, apply, apply.lyrics ? { lyrics: voicesKept(song.lyrics, apply.lyrics) } : {}, { updated_at: now });
      if ('chord_chart' in apply) keepBarSigns(song, true);
      // With their key, how far their score had moved when they sent it (346).
      if ('key' in apply && 'score_shift' in g.proposed) song.score_shift = g.proposed.score_shift;
      const link = table('song_links').find((l) => l.owner_id === g.created_by && l.source_song_id === song.id);
      // Those parts are the same on both sides now; the rest keeps its story.
      if (link) link.base = { ...link.base, ...apply };
      const all = SONG_PARTS.filter((x) => PART_FIELDS[x].some((f) => f in g.proposed));
      return done(parts.length === all.length ? 'accepted' : 'accepted_edited', apply);
    }
    default:
      return null;
  }
}
