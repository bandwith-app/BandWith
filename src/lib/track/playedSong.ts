/* No imports: lib/lyrics names this type, and lyrics is read by the e2e specs (no JSX there). */
/** A song as any screen holds it (its row), to say in which key its file is played. */
export interface PlayedSong {
  audio_url?: string | null;
  backing_track?: boolean | null;
  track_plan?: unknown;
  key?: string | null;
  chord_chart?: unknown;
  time_signature?: string | null;
  tempo_map?: unknown;
  first_downbeat_ms?: unknown;
  line_timing?: unknown;
}
