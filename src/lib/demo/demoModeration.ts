/**
 * Report, block and the word filter in the demo (migration 314), with the
 * database's rules: reports are written and never read back, a blocked
 * person's messages and chat notices don't reach the one who blocked them.
 *
 * Dev builds only: window.__bwDemoWrites = { content_reports: 'fail' } makes
 * the report fail as a server error would (e2e).
 */
import { hasBlockedWord } from '@/lib/chatWords';
import type { Row } from './seed';

type Table = (name: string) => Row[];
type Out = { handled: boolean; data?: unknown; error?: { message: string; code: string } | null };

const SOURCES: Record<string, { table: string; by: string; text: (r: Row) => string | null }> = {
  message: { table: 'messages', by: 'sender_id', text: (r) => r.content ?? null },
  band_file: { table: 'band_files', by: 'uploaded_by', text: (r) => r.name ?? null },
  rehearsal_note: { table: 'rehearsal_notes', by: 'created_by', text: (r) => r.body ?? null },
  song_suggestion: { table: 'song_suggestions', by: 'created_by', text: (r) => r.message ?? null },
  person: { table: 'profiles', by: 'id', text: (r) => r.full_name ?? null },
};

export const isDemoBlocked = (table: Table, uid: string, person: unknown): boolean =>
  !!person && table('user_blocks').some((b) => b.blocker_id === uid && b.blocked_id === person);

export const demoWordsRefusal = (rows: Row[]) =>
  rows.some((r) => hasBlockedWord(r.content) || hasBlockedWord(r.file_name))
    ? { code: '23514', message: 'message_words', details: null, hint: 'bw_message_words' }
    : null;

export function demoModerationRpc(fn: string, args: Row, ctx: { table: Table; persist: () => void; uid: string }): Out {
  const { table, persist, uid } = ctx;
  const block = (person: string) => {
    if (isDemoBlocked(table, uid, person)) return;
    table('user_blocks').push({ blocker_id: uid, blocked_id: person, created_at: new Date().toISOString() });
    // Their chat notices go too.
    const direct = new Set(
      table('chats').filter((c) => c.type === 'direct' && table('chat_participants').some((p) => p.chat_id === c.id && p.user_id === person)).map((c) => c.id),
    );
    const name = table('profiles').find((p) => p.id === person)?.full_name;
    const notices = table('notifications');
    for (let i = notices.length - 1; i >= 0; i--) {
      const n = notices[i];
      if (n.type === 'chat_message' && (direct.has(n.data?.chat_id) || (!!name && n.title === name))) notices.splice(i, 1);
    }
  };
  switch (fn) {
    case 'bw_my_blocks':
      return {
        handled: true,
        data: table('user_blocks')
          .filter((b) => b.blocker_id === uid)
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
          .map((b) => {
            const p = table('profiles').find((x) => x.id === b.blocked_id);
            return { user_id: b.blocked_id, full_name: p?.full_name ?? null, avatar_url: p?.avatar_url ?? null, blocked_at: b.created_at };
          }),
      };
    case 'bw_block_user':
      block(String(args.p_user));
      // We are told, once a day for the same person.
      if (!table('content_reports').some((r) => r.reporter_id === uid && r.reported_user_id === args.p_user && r.reason === 'block' && Date.now() - Date.parse(r.created_at) < 86_400_000)) {
        table('content_reports').push({
          id: `block-${Date.now()}`, reporter_id: uid, kind: 'person', content_id: args.p_user, reported_user_id: args.p_user,
          content_text: null, reason: 'block', came_from: args.p_from ?? null, note: null, created_at: new Date().toISOString(),
        });
      }
      persist();
      return { handled: true };
    case 'bw_unblock_user': {
      const rows = table('user_blocks');
      const at = rows.findIndex((b) => b.blocker_id === uid && b.blocked_id === args.p_user);
      if (at >= 0) rows.splice(at, 1);
      persist();
      return { handled: true };
    }
    case 'bw_report_content': {
      if (import.meta.env.DEV && (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites?.content_reports === 'fail') {
        return { handled: true, error: { message: 'internal error', code: 'XX000' } };
      }
      const source = SOURCES[String(args.p_kind)];
      const row = source && table(source.table).find((r) => r.id === args.p_content_id);
      if (!source || !row) return { handled: true, error: { message: 'report_not_found', code: 'P0002' } };
      const person = row[source.by] ? String(row[source.by]) : null;
      if (person === uid) return { handled: true, error: { message: 'report_own', code: '42501' } };
      if (!table('content_reports').some((r) => r.id === args.p_id)) {
        table('content_reports').push({
          id: args.p_id, reporter_id: uid, kind: args.p_kind, content_id: args.p_content_id, reported_user_id: person,
          content_text: source.text(row), reason: args.p_reason, note: args.p_note ?? null, created_at: new Date().toISOString(),
        });
      }
      const blocked = !!args.p_block && !!person;
      if (blocked) block(person);
      persist();
      return { handled: true, data: { id: args.p_id, blocked } };
    }
    default:
      return { handled: false };
  }
}
