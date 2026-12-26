/**
 * An inbox row has the same shape as Home's rows: what happened, small, and
 * what it is about, big ("Lyrics correction" / "Paper Boats"). The server
 * writes one line in the reader's language ("Lyrics correction · Paper Boats",
 * "Setlist updated · Friday set", "Lineup changed: Rooftop Session"), or says
 * only what happened ("Your fee changed") with the gig in its data.
 *
 * null: the line is a sentence with the name inside ("Marta C. joined Velvet
 * Static"), or it has no name at all. It stays whole: cutting it would leave
 * words that say nothing, in some languages more than others.
 */
export interface NoticeName {
  kind: string;
  name: string;
}

interface Notice {
  type: string;
  title: string;
  data?: Record<string, unknown> | null;
}

/** Written "what happened · name" (107, 108, 133/214, 320, 337), also by databases that don't send the name apart. */
const KIND_FIRST = new Set(['song_suggestion', 'song_suggestion_reviewed', 'song_added', 'song_updated', 'setlist_updated', 'rehearsal_notes_added']);
/** Their title is a person, or words about the band or the account: a gig in the data is only where they come from. */
const OWN_TITLE = (type: string) => type.startsWith('chat') || type === 'direct_message' || type === 'system' || type === 'band_files_added' || type === 'member_joined' || type === 'member_left';

const SEPARATOR = /[·:]$/;
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export function noticeName(n: Notice, names: { event?: string | null; poll?: string | null } = {}): NoticeName | null {
  const title = n.title.trim();
  const d = n.data ?? {};
  if (!title || OWN_TITLE(n.type)) return null;
  const about = [
    str(d.song_title),
    str(d.setlist_name),
    str(names.poll) || str(d.poll_title),
    Number(d.count ?? 1) > 1 ? '' : str(d.task_title),
    str(names.event),
    str(d.event_title),
    str(d.eventTitle),
  ].filter(Boolean);

  // The name is at one end, set apart: "Kind · Name", "Kind: Name".
  for (const name of about) {
    if (title.endsWith(name)) {
      const before = title.slice(0, -name.length).trim();
      if (SEPARATOR.test(before)) return { kind: before.replace(/\s*[·:]$/, ''), name };
    }
  }
  if (KIND_FIRST.has(n.type)) {
    const at = title.indexOf(' · ');
    if (at > 0) return { kind: title.slice(0, at), name: title.slice(at + 3) };
  }
  // 'Vote on "Extra rehearsal"'.
  if (n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal') {
    const quoted = /["“«„](.+)["”»“]$/.exec(title);
    if (quoted) return { kind: '', name: quoted[1].trim() };
  }
  // Only what happened is written: the name comes from its data.
  if (about.length > 0 && !about.some((name) => title.toLowerCase().includes(name.toLowerCase()))) return { kind: title, name: about[0] };
  return null;
}

/** The text under a name doesn't open with it again ("Rooftop Session · Sat, Dec 5 …"). */
export function bodyAfterName(body: string, name: string): string {
  if (!body.startsWith(name)) return body;
  const rest = body.slice(name.length);
  const cut = /^\s*[·:]\s*/.exec(rest);
  if (!cut) return rest.trim() === '' ? '' : body;
  const text = rest.slice(cut[0].length);
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}
