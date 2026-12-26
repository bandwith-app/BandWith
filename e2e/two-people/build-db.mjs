// Writes the whole database as one SQL file for a real Supabase (supabase start), in the order
// prod got it: the bridge and the release list of supabase/tests/integration-chain.pglite.mjs.
//   node e2e/two-people/build-db.mjs <out.sql>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (p) => readFileSync(`${root}/${p}`, 'utf8');
const bridgeText = read('supabase/tests/fixtures/replay-bridge.sql');
const order = (bridgeText.match(/^-- @order (.+)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
const skip = new Set([...bridgeText.matchAll(/^-- @skip (\S+)/gm)].map((m) => m[1]));
const subs = [...bridgeText.matchAll(/^-- @sub (\S+) (.+?) => (.+)$/gm)].map((m) => ({ file: m[1], from: m[2], to: m[3] }));
const before = new Map();
for (const m of bridgeText.matchAll(/^-- @before (\S+)\n([\s\S]*?)(?=^-- @|(?![\s\S]))/gm)) before.set(m[1], (before.get(m[1]) ?? '') + m[2]);

// Supabase's own Postgres refuses DROP POLICY IF EXISTS on a missing table (PGlite skips it).
const early = 'CREATE TABLE IF NOT EXISTS public.subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid);\n';
before.set('071_member_permissions.sql', early + (before.get('071_member_permissions.sql') ?? ''));

// Columns prod has with another type than the first migrations gave them (made by hand before 018):
// a function that returns them answers 400 with the old one.
// quotes.status: varchar, read in production Dec 26 (text behaves the same). On the enum of 002,
// lower(coalesce(status, '')) in 168 and 183 can't run.
const PROD_TYPES = `ALTER TABLE public.events ALTER COLUMN venue_name TYPE text;
ALTER TABLE public.quotes ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.quotes ALTER COLUMN status TYPE text USING status::text;
ALTER TABLE public.quotes ALTER COLUMN status SET DEFAULT 'draft';
`;
before.set('071_member_permissions.sql', PROD_TYPES + before.get('071_member_permissions.sql'));

// Text where prod has an enum this database never had (tasks).
const HAND = {
  beta_requests: ["band_name text DEFAULT ''::text", "instrument text DEFAULT ''::text", "locale text DEFAULT ''::text", "role text DEFAULT ''::text", "source text DEFAULT 'landing'::text"],
  messages: ["event_id uuid", "thread_type text DEFAULT 'general'::text"],
  playlist_songs: ["break_duration_minutes integer", "created_at timestamp with time zone DEFAULT now()", "is_break boolean DEFAULT false", "position integer", "song_id uuid"],
  playlists: ["created_at timestamp with time zone DEFAULT now()", "created_by uuid", "description text", "name text", "updated_at timestamp with time zone DEFAULT now()"],
  profiles: ["role user_role DEFAULT 'member'::user_role"],
  proposal_votes: ["vote character varying(10)"],
  proposals: ["created_at timestamp with time zone DEFAULT now()", "created_event_id uuid", "data jsonb DEFAULT '{}'::jsonb", "required_acceptance character varying(20) DEFAULT 'majority'::character varying", "required_member_ids uuid[] DEFAULT '{}'::uuid[]", "resolved_at timestamp with time zone", "status character varying(20) DEFAULT 'pending'::character varying", "title character varying(255)", "total_eligible_voters integer DEFAULT 0", "type character varying(20)"],
  push_subscriptions: ["auth text", "created_at timestamp with time zone DEFAULT now()", "device_token text", "endpoint text", "p256dh text", "platform text DEFAULT 'web'::text", "updated_at timestamp with time zone DEFAULT now()"],
  quote_items: ["category text DEFAULT 'service'::text", "created_at timestamp with time zone DEFAULT now()", "description text", "name text", "quantity integer DEFAULT 1", "total_price numeric(10,2)", "unit_price numeric(10,2)"],
  quotes: ["accepted_at timestamp with time zone", "deposit_amount numeric(10,2) DEFAULT 0", "deposit_paid boolean DEFAULT false", "iva_amount numeric(10,2) DEFAULT 0", "iva_percentage numeric(5,2) DEFAULT 0", "pdf_url text"],
  song_proposals: ["notes text", "song_id uuid", "votes_down integer DEFAULT 0", "votes_up integer DEFAULT 0"],
  subscriptions: ["cancel_at_period_end boolean DEFAULT false", "created_at timestamp with time zone DEFAULT now()", "current_period_end timestamp with time zone", "current_period_start timestamp with time zone", "plan character varying(20) DEFAULT 'free'::character varying", "status character varying(20) DEFAULT 'inactive'::character varying", "stripe_customer_id character varying(255)", "stripe_subscription_id character varying(255)", "updated_at timestamp with time zone DEFAULT now()"],
  tasks: ["created_at timestamp with time zone DEFAULT now()", "created_by uuid", "description text", "due_date date", "event_id uuid", "priority text DEFAULT 'medium'", "status text DEFAULT 'pending'", "title text", "updated_at timestamp with time zone DEFAULT now()"],
};
const HAND_COLUMNS = Object.entries(HAND)
  .map(([table, cols]) => `ALTER TABLE public.${table} ${cols.map((c) => `ADD COLUMN IF NOT EXISTS ${c}`).join(', ')};`)
  .concat('GRANT SELECT (role) ON public.profiles TO authenticated;', "NOTIFY pgrst, 'reload schema';")
  .join('\n');

const release = read('supabase/checks/release-sources.txt').split('\n').filter((l) => /^\d{3}\s/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
const files = readdirSync(`${root}/supabase/migrations`).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
const inRelease = new Set(release);
const body = (f) => {
  let s = read(`supabase/migrations/${f}`);
  for (const x of subs.filter((y) => y.file === f)) s = s.replace(x.from, x.to);
  return `\n\\echo ${f}\n${before.get(f) ?? ''}\n${s}\n`;
};
const first = [...order, ...files.filter((f) => !order.includes(f))].filter((f) => !skip.has(f) && f.slice(0, 3) !== '177' && !inRelease.has(f.slice(0, 3)));
// 320 and later are newer than the release list: after it.
const late = first.filter((f) => Number(f.slice(0, 3)) > 315);
const file = (n) => files.find((f) => f.startsWith(`${n}_`));
const plain = (s) => s.replace(/^BEGIN;$/gm, '').replace(/^COMMIT;$/gm, '');
const out = ["SET client_min_messages = 'error';"];
for (const f of first.filter((x) => !late.includes(x))) out.push(body(f));
for (const n of release) {
  if (n === '198' || n === '177') continue;
  if (n === '170') out.push(`BEGIN;\n${plain(body(file('170')))}\n${plain(body(file('198')))}\nCOMMIT;`);
  else out.push(body(file(n)));
}
for (const f of late) out.push(body(f));
// Columns prod has that no migration adds (made by hand): without them the app gets 400s here
// that nobody gets there (bw_my_quote_reminders reads quotes.accepted_at).
out.push(`\\echo by hand\n${HAND_COLUMNS}`);
writeFileSync(process.argv[2], out.join('\n'));
console.log(`${first.length} + ${release.length} migrations`);
