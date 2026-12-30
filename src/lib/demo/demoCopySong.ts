/**
 * bw_copy_song_to_band (284, Dec 20 feedback case 55) in the demo, on the demo
 * tables, with the server's rules: an admin of both bands; the files the app
 * copied must be in the target band's folder; a new row with everything the
 * band shares (never My notes), added by me, never played; a suggested or
 * archived song arrives as learning; voice parts keep only singers who are
 * active members of the target band (with their labels, order and lines
 * given by name), and so does who starts the song; the tempo map and the
 * track's sections follow the copied recording. Sent again with the same
 * p_new_id: the copy already made.
 */
import type { Row } from './seed';

export interface DemoCopyCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  uid: string;
  isAdmin: (bandId: string) => boolean;
}

type Out = { data: unknown; error: { message: string; code: string } | null };
const refused = (message: string, code: string): Out => ({ data: null, error: { message, code } });

export function demoCopySong(args: Row, ctx: DemoCopyCtx): Out {
  const band = String(args.p_band_id ?? '');
  const src = ctx.table('songs').find((s) => s.id === args.p_song_id);
  if (!src || !ctx.isAdmin(String(src.band_id)) || !ctx.isAdmin(band)) return refused('Only an admin of both bands can copy a song', '42501');
  if (src.band_id === band) return refused('The song is already in this band', '22023');
  const again = args.p_new_id ? ctx.table('songs').find((s) => s.id === args.p_new_id) : undefined;
  if (again)
    return again.band_id === band && again.added_by === ctx.uid ? { data: again.id, error: null } : refused('duplicate key value violates unique constraint', '23505');
  const folder = `sb://song-files/${band}/`;
  for (const ref of [args.p_audio_url, args.p_chart_url]) {
    if (ref == null) continue;
    const r = String(ref);
    if (!r.startsWith(folder) || r.slice(folder.length).split('/')[0] === 'suggestions' || r.includes('..'))
      return refused('A copied file must be in the band\u2019s own folder', '22023');
  }
  const members = new Set(
    ctx.table('band_members').filter((m) => m.band_id === band && m.is_active !== false).map((m) => String(m.user_id)),
  );
  let parts: Row | null = null;
  if (src.vocal_parts && typeof src.vocal_parts === 'object' && !Array.isArray(src.vocal_parts)) {
    for (const [part, v] of Object.entries(src.vocal_parts as Row)) {
      if (part === 'lines') {
        const kept = Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {}).filter(([, who]) => who === 'all' || members.has(String(who)));
        if (kept.length) (parts ??= {}).lines = Object.fromEntries(kept);
        continue;
      }
      const kept = Array.isArray(v) ? v.filter((x) => members.has(String(part === 'singers' ? (x as Row | null)?.id : x))) : [];
      if (kept.length) (parts ??= {})[part] = kept;
    }
  }
  const rekey = (v: unknown) =>
    args.p_audio_url && args.p_audio_key_from && args.p_audio_key_to && v && typeof v === 'object' && !Array.isArray(v) && (v as Row).audio === args.p_audio_key_from
      ? { ...(v as Row), audio: args.p_audio_key_to }
      : v;
  let cue = src.start_cue as Row | null | undefined;
  const who = cue && typeof cue === 'object' ? (cue.who as Row | undefined) : undefined;
  if (who && typeof who === 'object' && 'userId' in who && !members.has(String(who.userId))) {
    const { userId: _gone, ...rest } = who;
    void _gone;
    cue = { ...cue, who: rest };
  }
  const stored = (v: unknown) => typeof v === 'string' && (v.startsWith('sb://') || v.includes('/storage/v1/object/'));
  const audioUrl = args.p_audio_url ?? (stored(src.audio_url) ? null : src.audio_url ?? null);
  const now = new Date().toISOString();
  const id = args.p_new_id ? String(args.p_new_id) : ctx.uuid();
  ctx.table('songs').push({
    ...src,
    id,
    band_id: band,
    added_by: ctx.uid,
    created_at: now,
    updated_at: now,
    times_played: 0,
    last_played_at: null,
    status: src.status === 'suggested' || src.status === 'archived' ? 'learning' : src.status,
    audio_url: audioUrl,
    // Its second file comes after, copied by the app (335).
    other_audio_url: null,
    other_audio_timing: null,
    ...(src.audio_url != null && audioUrl == null ? { backing_track: false } : {}),
    chart_url: args.p_chart_url ?? (stored(src.chart_url) ? null : src.chart_url ?? null),
    ...(src.vocal_parts !== undefined ? { vocal_parts: parts } : {}),
    ...(src.tempo_map !== undefined ? { tempo_map: rekey(src.tempo_map) } : {}),
    ...(src.track_arrangement !== undefined ? { track_arrangement: rekey(src.track_arrangement) } : {}),
    ...(src.start_cue !== undefined ? { start_cue: cue } : {}),
  });
  // The band's pencil marks go with the copy (365).
  for (const m of (ctx.table('song_band_pencil_marks') ?? []).filter((x) => x.song_id === args.p_song_id)) ctx.table('song_band_pencil_marks').push({ ...m, id: ctx.uuid(), song_id: id });
  ctx.persist();
  return { data: id, error: null };
}
