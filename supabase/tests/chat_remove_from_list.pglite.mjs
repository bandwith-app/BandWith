// Local check of migration 252 (UX audit 12-15 B-2: "Delete chat" from an old
// build takes the chat off the caller's list and erases nobody's messages),
// without Docker: PGlite with stand-ins for Supabase's auth schema and the
// chat tables. The live body (175's bw_delete_chat_history, read from the
// checkout) is installed first with 175's grants, then the migration.
//
// Failing first: pass /dev/null as the migration and the old-build call
// erases the other person's DM messages and the caller's band messages (FAIL).
//
//   mkdir -p /tmp/pg252 && cd /tmp/pg252 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/chat_remove_from_list.pglite.mjs . && node chat_remove_from_list.pglite.mjs <repo>
//   node chat_remove_from_list.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/252_chat_remove_from_my_list.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = id(1);       // calls "Delete chat" from an old build
const OTHER = id(2);    // the other person of the DM
const BANDMATE = id(3); // in the band chat
const LEFT = id(4);     // a kept row the chat rule refuses (left the band)
const STRANGER = id(5); // not in the chat
const DM = id(101);
const BANDCHAT = id(102);

await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO authenticated, anon;
  CREATE TABLE public.chats (id uuid PRIMARY KEY, type text NOT NULL, band_id uuid, created_by uuid);
  CREATE TABLE public.chat_participants (
    chat_id uuid NOT NULL REFERENCES public.chats(id), user_id uuid NOT NULL,
    cleared_at timestamptz, UNIQUE (chat_id, user_id));
  CREATE TABLE public.messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chat_id uuid NOT NULL REFERENCES public.chats(id),
    sender_id uuid, content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  GRANT SELECT, INSERT, UPDATE ON public.chat_participants TO authenticated;
  -- Stand-in for 175's chat rule: everyone but LEFT may use the chat.
  CREATE FUNCTION public.bw_chat_scope_ok_for(p_chat_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE AS $$ SELECT p_user_id <> '${LEFT}'::uuid $$;
`);

// The live body: 175's definition, with 175's grants.
const m175 = readFileSync(`${REPO}/supabase/migrations/175_security_audit_access.sql`, 'utf8');
const head = m175.indexOf('CREATE OR REPLACE FUNCTION public.bw_delete_chat_history(');
const tail = m175.indexOf('$function$;', m175.indexOf('$function$', head) + 10) + '$function$;'.length;
ok(head >= 0 && tail > head, 'the live (175) body is on the checkout');
await db.exec(m175.slice(head, tail));
await db.exec(`
  REVOKE ALL ON FUNCTION public.bw_delete_chat_history(uuid) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.bw_delete_chat_history(uuid) TO authenticated, service_role;
`);

await db.exec(`
  INSERT INTO chats VALUES ('${DM}', 'direct', NULL, '${OTHER}'), ('${BANDCHAT}', 'band', ${`'${id(900)}'`}, '${BANDMATE}');
  INSERT INTO chat_participants (chat_id, user_id) VALUES
    ('${DM}', '${ME}'), ('${DM}', '${OTHER}'),
    ('${BANDCHAT}', '${ME}'), ('${BANDCHAT}', '${BANDMATE}'), ('${BANDCHAT}', '${OTHER}'), ('${BANDCHAT}', '${LEFT}');
  INSERT INTO messages (chat_id, sender_id, content, created_at) VALUES
    ('${DM}', '${OTHER}', 'Load-in moved to 5 PM, Brooklyn Bowl', now() - interval '3 hours'),
    ('${DM}', '${ME}', 'Got it, see you there', now() - interval '2 hours'),
    ('${BANDCHAT}', '${BANDMATE}', 'Setlist is in the gig', now() - interval '90 minutes'),
    ('${BANDCHAT}', '${ME}', 'Bringing the spare stand', now() - interval '80 minutes'),
    ('${BANDCHAT}', '${OTHER}', 'Parking on Wythe Ave', now() - interval '70 minutes');
`);

const sql = MIG === '/dev/null' ? '' : readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'the migration runs (twice)');

/** As the app: authenticated, with a user id (null = signed out). */
async function as(uid, q) {
  try {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid ?? ''}', false); SET ROLE authenticated;`);
    return { rows: (await db.query(q)).rows };
  } catch (e) {
    return { error: e.message };
  } finally {
    await db.exec('RESET ROLE;');
  }
}
const count = async (q) => (await db.query(q)).rows[0].n;
/** What every store build up to 1.0.33 does on "Delete chat" (chats.ts deleteChat). */
const oldBuildDeleteChat = async (uid, chat) => {
  const r = await as(uid, `SELECT public.bw_delete_chat_history('${chat}') AS n`);
  if (r.error) return r;
  await as(uid, `INSERT INTO chat_participants (chat_id, user_id, cleared_at) VALUES ('${chat}', '${uid}', now())
                 ON CONFLICT (chat_id, user_id) DO UPDATE SET cleared_at = excluded.cleared_at`);
  return r;
};

// ── The DM: the other person keeps the whole conversation.
let r = await oldBuildDeleteChat(ME, DM);
ok(!r.error, `old-build "Delete chat" on a DM still succeeds (${r.error ?? 'no error'})`);
ok(await count(`SELECT count(*)::int AS n FROM messages WHERE chat_id = '${DM}' AND sender_id = '${OTHER}'`) === 1,
  "the other person's DM message is still there");
ok(await count(`SELECT count(*)::int AS n FROM messages WHERE chat_id = '${DM}'`) === 2,
  'the whole DM is still there for the other person (my own message too)');
ok(await count(`SELECT count(*)::int AS n FROM chat_participants WHERE chat_id = '${DM}' AND user_id = '${ME}' AND cleared_at IS NOT NULL`) === 1,
  'the DM left my list (my cleared_at is set)');
ok(await count(`SELECT count(*)::int AS n FROM chat_participants WHERE chat_id = '${DM}' AND user_id = '${OTHER}' AND cleared_at IS NULL`) === 1,
  "the other person's list is untouched");

// ── The band chat: intact for everyone else.
r = await oldBuildDeleteChat(ME, BANDCHAT);
ok(!r.error && r.rows[0].n === 0, `old-build "Delete chat" on the band chat deletes nothing (${r.error ?? r.rows[0].n})`);
ok(await count(`SELECT count(*)::int AS n FROM messages WHERE chat_id = '${BANDCHAT}'`) === 3,
  'the band chat keeps all three messages, mine included');
ok(await count(`SELECT count(*)::int AS n FROM chat_participants WHERE chat_id = '${BANDCHAT}' AND user_id <> '${ME}' AND cleared_at IS NOT NULL`) === 0,
  "nobody else's band chat left their list");

// ── Same refusals as 175.
r = await as(null, `SELECT public.bw_delete_chat_history('${DM}')`);
ok(!!r.error && /Not authenticated/.test(r.error), `signed out: refused (${r.error ?? 'allowed'})`);
r = await as(STRANGER, `SELECT public.bw_delete_chat_history('${DM}')`);
ok(!!r.error && /Not a participant/.test(r.error), `not in the chat: refused (${r.error ?? 'allowed'})`);
r = await as(LEFT, `SELECT public.bw_delete_chat_history('${BANDCHAT}')`);
ok(!!r.error && /Not a participant/.test(r.error), `a kept row the chat rule refuses: refused (${r.error ?? 'allowed'})`);
ok(await count(`SELECT count(*)::int AS n FROM messages`) === 5, 'no message was deleted at all');

// ── Grants unchanged: the app may call it, anon may not.
r = await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_delete_chat_history(uuid)', 'EXECUTE') AS a,
                           has_function_privilege('anon', 'public.bw_delete_chat_history(uuid)', 'EXECUTE') AS b,
                           has_function_privilege('service_role', 'public.bw_delete_chat_history(uuid)', 'EXECUTE') AS s`);
ok(r.rows[0].a && !r.rows[0].b && r.rows[0].s, `grants kept: authenticated + service_role yes, anon no (${JSON.stringify(r.rows[0])})`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
