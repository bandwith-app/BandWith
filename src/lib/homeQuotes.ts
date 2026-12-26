/**
 * 2.0: the quotes Home speaks of (drafts, a client's question, no reply). The band's whole list,
 * not its last five: a question on an older quote waits just as much. Each quote as it was read
 * last, here or by Home's own read, so one just sent is not still a draft.
 */
interface QuoteRow {
  id: string;
  created_at?: string | null;
  updated_at?: string | null;
}
const at = (v?: string | null) => (v ? Date.parse(v) || 0 : 0);

export function homeQuotes<Q extends QuoteRow>(all: readonly Q[] | null | undefined, recent: readonly Q[] | null | undefined): Q[] {
  if (!all) return [...(recent ?? [])];
  const seen = new Map((recent ?? []).map((q) => [q.id, q]));
  const newest = Math.max(0, ...all.map((q) => at(q.created_at)));
  return [
    // Made since the list was read. (One that is only missing was deleted.)
    ...(recent ?? []).filter((q) => at(q.created_at) > newest && !all.some((x) => x.id === q.id)),
    ...all.map((q) => {
      const other = seen.get(q.id);
      return other && at(other.updated_at) > at(q.updated_at) ? other : q;
    }),
  ];
}
