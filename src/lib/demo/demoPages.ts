/** The demo's scores on paper and their pages (336): the files for this page only, the rows in the demo's own database. */
type Row = Record<string, any>;
type Answer = { data: unknown; error: { code: string; message: string } | null };

const files = new Map<string, Blob>();
const OURS = ['song-files', 'song-pages'];

export const demoPageFiles = {
  /** A score's PDF or photo: a recording isn't kept. */
  keep: (bucket: string, path: string, body: unknown) => {
    if (OURS.includes(bucket) && typeof Blob !== 'undefined' && body instanceof Blob && !/^audio\//.test(body.type)) files.set(`${bucket}/${path}`, body);
  },
  drop: (bucket: string, paths: string[]) => paths.forEach((p) => files.delete(`${bucket}/${p}`)),
  copy: (bucket: string, from: string, to: string) => {
    const f = files.get(`${bucket}/${from}`);
    if (f) files.set(`${bucket}/${to}`, f);
  },
  read: (bucket: string, path: string): Blob | null => files.get(`${bucket}/${path}`) ?? null,
};

/** bw_save_song_pages, bw_song_pages_unused. Null: another function. */
export function demoPagesRpc(fn: string, args: Row, table: (name: string) => Row[], isAdmin: (bandId: string) => boolean, uid: string): Answer | null {
  if (fn === 'bw_song_pages_unused') return { data: [], error: null };
  if (fn !== 'bw_save_song_pages') return null;
  const song = table('songs').find((s) => s.id === args.p_song_id);
  if (!song || !isAdmin(song.band_id)) return { data: null, error: { code: '42501', message: 'Only band admins can change the pages' } };
  const rows = table('song_pages');
  const at = rows.findIndex((r) => r.song_id === song.id);
  // Another first file: its pages went with the old one (the trigger of 336).
  const was = at >= 0 && rows[at].chart_ref === song.chart_url ? rows[at] : null;
  if (song.chart_url !== args.p_chart_ref || !args.p_chart_ref || (was?.updated_at ?? null) !== (args.p_seen ?? null)) return { data: { status: 'conflict' }, error: null };
  if (at >= 0) rows.splice(at, 1);
  const now = new Date().toISOString();
  const kept = !!args.p_pages || (args.p_starts ?? []).length > 0;
  if (kept) rows.push({ song_id: song.id, band_id: song.band_id, chart_ref: song.chart_url, files: args.p_files ?? [], pages: args.p_pages ?? null, starts: args.p_starts ?? [], updated_by: uid, updated_at: now });
  const used = new Set(((args.p_files ?? []) as Row[]).map((f) => f.path));
  return { data: { status: 'saved', updated_at: kept ? now : null, unused: ((was?.files ?? []) as Row[]).map((f) => f.path).filter((p) => !used.has(p)) }, error: null };
}
