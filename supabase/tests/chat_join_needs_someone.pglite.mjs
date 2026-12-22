// Migration 303 (audit of block 8, 12-21): a direct or group chat whose creator is
// gone (chats.created_by empty) could be joined by any signed-in person with its id:
// `NOT (NULL OR false)` is NULL, so the refusal was skipped.
//
// The real 104 (the live definition), its insert policy and row level security, then 303.
//
//   cd <dir with @electric-sql/pglite> && node chat_join_needs_someone.pglite.mjs <repo> [303-file]
//   node chat_join_needs_someone.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/303_chat_join_needs_someone.sql`;
const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [ANA, BEN, OUT, NEW, DM, GROUP, MINE, EMPTY] = [1, 2, 3, 4, 11, 12, 13, 14].map(id);

await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE TABLE chats (id uuid PRIMARY KEY, type text, band_id uuid, event_id uuid, created_by uuid);
CREATE TABLE chat_participants (chat_id uuid REFERENCES chats(id), user_id uuid, PRIMARY KEY (chat_id, user_id));
CREATE TABLE messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chat_id uuid, sender_id uuid, content text);
CREATE FUNCTION bw_is_band_member(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION bw_is_event_participant(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION bw_shares_band_with_admin(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION bw_shares_band(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/104_direct_chat_two_people.sql`, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(`GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT, INSERT ON chats, chat_participants, messages TO authenticated;
ALTER TABLE chat_participants ENABLE ROW LEVEL SECURITY;
CREATE POLICY i ON chat_participants FOR INSERT TO authenticated WITH CHECK (bw_can_add_chat_participant(chat_id, user_id));
INSERT INTO chats VALUES ('${DM}', 'direct', NULL, NULL, NULL), ('${GROUP}', 'group', NULL, NULL, NULL),
  ('${MINE}', 'direct', NULL, NULL, '${ANA}'), ('${EMPTY}', 'direct', NULL, NULL, NULL);
INSERT INTO chat_participants VALUES ('${DM}', '${BEN}'), ('${GROUP}', '${BEN}');`);

/** Adds somebody to a chat as a signed-in person; true when the database let them. */
const add = async (who, chat, whom) => {
  try {
    await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL test.uid = '${who}';`);
    await db.query('INSERT INTO chat_participants VALUES ($1, $2)', [chat, whom]);
    await db.exec('COMMIT');
    return true;
  } catch (e) {
    await db.exec('ROLLBACK');
    if (!/row-level security/.test(e.message)) throw e;
    return false;
  }
};
ok(!(await add(OUT, DM, OUT)), 'an outsider does not join a direct chat whose creator is gone');
ok(!(await add(OUT, GROUP, OUT)), 'nor a group chat whose creator is gone');
ok(!(await add(OUT, EMPTY, OUT)), 'nor one with nobody left');
ok(!(await add(OUT, MINE, OUT)), 'nor one whose creator is there (as before)');
ok(await add(ANA, MINE, ANA), 'who opened a chat still joins it');
ok(await add(ANA, MINE, BEN), 'and adds the other person');
ok(await add(BEN, GROUP, NEW), 'who is in a group chat still adds a bandmate, its creator gone');
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
