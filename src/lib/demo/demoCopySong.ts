/**
 * bw_copy_song_to_band (284, Dec 20 feedback case 55) in the demo, on the demo
 * tables, with the server's rules: an admin of both bands; the files the app
 * copied must be in the target band's folder; a new row with everything the
 * band shares (never My notes), added by me, never played; a suggested or
 * archived song arrives as learning; voice parts keep only singers who are
 * active members of the target band.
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
    for (const [part, ids] of Object.entries(src.vocal_parts as Row)) {
      const kept = Array.isArray(ids) ? ids.filter((x) => members.has(String(x))) : [];
      if (kept.length) (parts ??= {})[part] = kept;
    }
  }
  const stored = (v: unknown) => typeof v === 'string' && v.startsWith('sb://');
  const now = new Date().toISOString();
  const id = ctx.uuid();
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
    audio_url: args.p_audio_url ?? (stored(src.audio_url) ? null : src.audio_url ?? null),
    chart_url: args.p_chart_url ?? (stored(src.chart_url) ? null : src.chart_url ?? null),
    ...(src.vocal_parts !== undefined ? { vocal_parts: parts } : {}),
  });
  ctx.persist();
  return { data: id, error: null };
}
