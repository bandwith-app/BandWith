/**
 * Chat @mentions. The composer inserts "@{name} " with the participant's
 * display name (personName); this finds whom a message mentions, so they can
 * be told ("Ana mentioned you").
 */

interface Participant {
  id: string;
  name: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Participants mentioned in `content`: "@Name" followed by the end, a space
 * or punctuation (case-insensitive). Longer names win, so "@Ana Maria" goes to
 * Ana Maria, not to Ana.
 */
export function mentionedUserIds(content: string, participants: Participant[], excludeId?: string | null): string[] {
  if (!content || !content.includes('@')) return [];
  let rest = content;
  const found: string[] = [];
  const byLength = participants
    .filter((p) => p.id && p.id !== excludeId && p.name.trim())
    .sort((a, b) => b.name.trim().length - a.name.trim().length);
  // Two people with one name ("Member" twice, with no name given): both are told.
  const read = new Set<string>();
  for (const p of byLength) {
    const key = p.name.trim().toLowerCase();
    if (read.has(key)) {
      if (!found.includes(p.id)) found.push(p.id);
      continue;
    }
    const re = new RegExp(`@${escape(p.name.trim())}(?=$|[\\s.,;:!?)\\]}'"’])`, 'giu');
    if (re.test(rest)) {
      if (!found.includes(p.id)) found.push(p.id);
      read.add(key);
      rest = rest.replace(re, ' ');
    }
  }
  return found;
}

/**
 * UX audit B-8: the message split into plain text and @mentions, matched on
 * the chat's own names with the same rule as mentionedUserIds ("@Mike can"
 * bolds "@Mike"; "@José" bolds "@José"). Longer names win.
 */
export function splitMentions(content: string, names: string[]): Array<{ text: string; mention: boolean }> {
  const list = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean))).sort((a, b) => b.length - a.length);
  if (!content || !content.includes('@') || list.length === 0) return [{ text: content, mention: false }];
  const re = new RegExp(`@(?:${list.map(escape).join('|')})(?=$|[\\s.,;:!?)\\]}'"’])`, 'giu');
  const out: Array<{ text: string; mention: boolean }> = [];
  let last = 0;
  for (const m of content.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: content.slice(last, at), mention: false });
    out.push({ text: m[0], mention: true });
    last = at + m[0].length;
  }
  if (last < content.length) out.push({ text: content.slice(last), mention: false });
  return out.length > 0 ? out : [{ text: content, mention: false }];
}
