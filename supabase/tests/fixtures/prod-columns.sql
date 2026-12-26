-- The columns as production has them (read 2026-12-26) where the migrations' replay gives others: type,
-- not null, default, and the columns only production has. full-schema.mjs runs it once, after 322.
-- (Ids are uuid_generate_v4() there and gen_random_uuid() here: the same thing, left as it is.)
-- A column can't change type under a policy, view or trigger: they are kept, dropped and made again.
CREATE TEMP TABLE _kept (ord serial, undo text, redo text);
INSERT INTO _kept (undo, redo)
  SELECT format('DROP TRIGGER %I ON %s', t.tgname, t.tgrelid::regclass),
         pg_get_triggerdef(t.oid) || CASE WHEN t.tgenabled = 'D' THEN format('; ALTER TABLE %s DISABLE TRIGGER %I', t.tgrelid::regclass, t.tgname) ELSE '' END
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
   WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace;
INSERT INTO _kept (undo, redo)
  SELECT format('DROP POLICY %I ON %I.%I', policyname, schemaname, tablename),
         format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s', policyname, schemaname, tablename, permissive, cmd,
                (SELECT string_agg(CASE WHEN r = 'public' THEN 'public' ELSE quote_ident(r::text) END, ', ') FROM unnest(roles) r))
         || coalesce(' USING (' || qual || ')', '') || coalesce(' WITH CHECK (' || with_check || ')', '')
    FROM pg_policies;
INSERT INTO _kept (undo, redo)
  SELECT format('DROP VIEW %s CASCADE', c.oid::regclass),
         format('CREATE VIEW %s %s AS %s', c.oid::regclass, CASE WHEN c.reloptions IS NULL THEN '' ELSE 'WITH (' || array_to_string(c.reloptions, ', ') || ')' END, pg_get_viewdef(c.oid))
         || coalesce((SELECT string_agg(format('; GRANT %s ON %s TO %s', x.privilege_type, c.oid::regclass, CASE WHEN x.grantee = 0 THEN 'public' ELSE x.grantee::regrole::text END), '') FROM aclexplode(c.relacl) x), '')
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v' ORDER BY c.oid;
DO $d$ DECLARE r record; BEGIN FOR r IN SELECT undo FROM _kept ORDER BY ord LOOP EXECUTE r.undo; END LOOP; END $d$;

ALTER TABLE public.band_members ALTER COLUMN "instrument" DROP DEFAULT;
ALTER TABLE public.band_members ALTER COLUMN "instrument" TYPE text USING "instrument"::text::text;
ALTER TABLE public.band_members ALTER COLUMN "fee_percentage" DROP DEFAULT;
ALTER TABLE public.band_members ALTER COLUMN "fee_percentage" TYPE numeric(5,2) USING "fee_percentage"::text::numeric(5,2);
ALTER TABLE public.band_members ALTER COLUMN "fee_percentage" SET DEFAULT 0;
ALTER TABLE public.band_members ALTER COLUMN "stage_name" DROP DEFAULT;
ALTER TABLE public.band_members ALTER COLUMN "stage_name" TYPE text USING "stage_name"::text::text;
ALTER TABLE public.band_members ALTER COLUMN "default_fee" DROP DEFAULT;
ALTER TABLE public.bands ALTER COLUMN "name" DROP DEFAULT;
ALTER TABLE public.bands ALTER COLUMN "name" TYPE text USING "name"::text::text;
ALTER TABLE public.bands ALTER COLUMN "genre" DROP DEFAULT;
ALTER TABLE public.bands ALTER COLUMN "genre" TYPE text USING "genre"::text::text;
ALTER TABLE public.beta_requests ALTER COLUMN "platform" SET NOT NULL;
ALTER TABLE public.beta_requests ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE public.beta_requests ALTER COLUMN "email" SET NOT NULL;
ALTER TABLE public.beta_requests ADD COLUMN IF NOT EXISTS "band_name" text DEFAULT ''::text NOT NULL;
ALTER TABLE public.beta_requests ADD COLUMN IF NOT EXISTS "role" text DEFAULT ''::text NOT NULL;
ALTER TABLE public.beta_requests ADD COLUMN IF NOT EXISTS "instrument" text DEFAULT ''::text NOT NULL;
ALTER TABLE public.beta_requests ADD COLUMN IF NOT EXISTS "locale" text DEFAULT ''::text NOT NULL;
ALTER TABLE public.beta_requests ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'landing'::text NOT NULL;
ALTER TABLE public.chats ALTER COLUMN "type" DROP DEFAULT;
DROP INDEX public.chats_one_per_event, public.chats_one_per_band; -- their WHERE names the enum
ALTER TABLE public.chats ALTER COLUMN "type" TYPE character varying(20) USING "type"::text::character varying(20);
ALTER TABLE public.event_members ALTER COLUMN "status" SET DEFAULT 'confirmed'::character varying;
ALTER TABLE public.events ALTER COLUMN "title" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "title" TYPE text USING "title"::text::text;
ALTER TABLE public.events ALTER COLUMN "event_type" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "event_type" TYPE character varying(50) USING "event_type"::text::character varying(50);
ALTER TABLE public.events ALTER COLUMN "event_type" DROP NOT NULL;
ALTER TABLE public.events ALTER COLUMN "event_type" SET DEFAULT 'gig'::text;
ALTER TABLE public.events ALTER COLUMN "duration_hours" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "duration_hours" TYPE numeric(4,2) USING "duration_hours"::text::numeric(4,2);
ALTER TABLE public.events ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "status" TYPE character varying(50) USING "status"::text::character varying(50);
ALTER TABLE public.events ALTER COLUMN "status" SET DEFAULT 'tentative';
ALTER TABLE public.events ALTER COLUMN "pay" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "pay" TYPE numeric(10,2) USING "pay"::text::numeric(10,2);
ALTER TABLE public.events ALTER COLUMN "pay" SET DEFAULT 0;
ALTER TABLE public.events ALTER COLUMN "client_name" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "client_name" TYPE text USING "client_name"::text::text;
ALTER TABLE public.events ALTER COLUMN "client_email" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "client_email" TYPE text USING "client_email"::text::text;
ALTER TABLE public.events ALTER COLUMN "client_phone" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "client_phone" TYPE text USING "client_phone"::text::text;
ALTER TABLE public.events ALTER COLUMN "event_date" DROP NOT NULL;
ALTER TABLE public.events ALTER COLUMN "venue_name" DROP DEFAULT;
ALTER TABLE public.events ALTER COLUMN "venue_name" TYPE text USING "venue_name"::text::text;
ALTER TABLE public.kv_store_c689d939 ALTER COLUMN "value" SET NOT NULL;
ALTER TABLE public.messages ALTER COLUMN "band_id" SET NOT NULL;
ALTER TABLE public.messages ALTER COLUMN "chat_id" DROP NOT NULL;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS "thread_type" text DEFAULT 'general'::text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS "event_id" uuid;
ALTER TABLE public.notifications ALTER COLUMN "primary_action" DROP DEFAULT;
ALTER TABLE public.notifications ALTER COLUMN "primary_action" TYPE character varying(50) USING "primary_action"::text::character varying(50);
ALTER TABLE public.notifications ALTER COLUMN "secondary_action" DROP DEFAULT;
ALTER TABLE public.notifications ALTER COLUMN "secondary_action" TYPE character varying(50) USING "secondary_action"::text::character varying(50);
ALTER TABLE public.notifications ALTER COLUMN "priority" DROP DEFAULT;
ALTER TABLE public.notifications ALTER COLUMN "priority" TYPE character varying(20) USING "priority"::text::character varying(20);
ALTER TABLE public.notifications ALTER COLUMN "priority" SET DEFAULT 'normal'::character varying;
ALTER TABLE public.playlist_songs ALTER COLUMN "playlist_id" SET NOT NULL;
ALTER TABLE public.playlist_songs ADD COLUMN IF NOT EXISTS "song_id" uuid;
ALTER TABLE public.playlist_songs ADD COLUMN IF NOT EXISTS "position" integer NOT NULL;
ALTER TABLE public.playlist_songs ADD COLUMN IF NOT EXISTS "is_break" boolean DEFAULT false;
ALTER TABLE public.playlist_songs ADD COLUMN IF NOT EXISTS "break_duration_minutes" integer;
ALTER TABLE public.playlist_songs ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.playlists ALTER COLUMN "band_id" SET NOT NULL;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS "name" text NOT NULL;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS "description" text;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS "created_by" uuid;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.profiles ALTER COLUMN "email" DROP DEFAULT;
ALTER TABLE public.profiles ALTER COLUMN "email" TYPE text USING "email"::text::text;
ALTER TABLE public.profiles ALTER COLUMN "full_name" DROP DEFAULT;
ALTER TABLE public.profiles ALTER COLUMN "full_name" TYPE text USING "full_name"::text::text;
ALTER TABLE public.profiles ALTER COLUMN "instrument" DROP DEFAULT;
ALTER TABLE public.profiles ALTER COLUMN "instrument" TYPE text USING "instrument"::text::text;
ALTER TABLE public.profiles ALTER COLUMN "phone" DROP DEFAULT;
ALTER TABLE public.profiles ALTER COLUMN "phone" TYPE text USING "phone"::text::text;
ALTER TABLE public.profiles ALTER COLUMN "notification_preferences" SET DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS "role" user_role DEFAULT 'member'::user_role;
ALTER TABLE public.proposal_votes ALTER COLUMN "vote_type" DROP NOT NULL;
ALTER TABLE public.proposal_votes ADD COLUMN IF NOT EXISTS "vote" character varying(10) NOT NULL;
ALTER TABLE public.proposals ALTER COLUMN "band_id" SET NOT NULL;
ALTER TABLE public.proposals ALTER COLUMN "proposed_by" SET NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "type" character varying(20) NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "title" character varying(255) NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "data" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "required_acceptance" character varying(20) DEFAULT 'majority'::character varying NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "required_member_ids" uuid[] DEFAULT '{}'::uuid[];
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "total_eligible_voters" integer DEFAULT 0 NOT NULL;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "resolved_at" timestamp with time zone;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS "created_event_id" uuid;
ALTER TABLE public.push_subscriptions ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "endpoint" text NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "p256dh" text;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "auth" text;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "platform" text DEFAULT 'web'::text;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS "device_token" text;
ALTER TABLE public.quote_items ALTER COLUMN "quote_id" SET NOT NULL;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "name" text NOT NULL;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "description" text;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "category" text DEFAULT 'service'::text;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "quantity" integer DEFAULT 1;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "unit_price" numeric(10,2) NOT NULL;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "total_price" numeric(10,2) NOT NULL;
ALTER TABLE public.quote_items ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.quotes ALTER COLUMN "subtotal" SET NOT NULL;
ALTER TABLE public.quotes ALTER COLUMN "subtotal" DROP DEFAULT;
ALTER TABLE public.quotes ALTER COLUMN "total" SET NOT NULL;
ALTER TABLE public.quotes ALTER COLUMN "total" DROP DEFAULT;
ALTER TABLE public.quotes ALTER COLUMN "deposit_percentage" SET DEFAULT 20.00;
ALTER TABLE public.quotes ALTER COLUMN "band_id" DROP NOT NULL;
ALTER TABLE public.quotes ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE public.quotes ALTER COLUMN "status" TYPE character varying(20) USING "status"::text::character varying(20);
ALTER TABLE public.quotes ALTER COLUMN "status" SET DEFAULT 'draft'::character varying;
ALTER TABLE public.quotes ALTER COLUMN "quote_number" DROP NOT NULL;
ALTER TABLE public.quotes ALTER COLUMN "client_name" DROP NOT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS "iva_percentage" numeric(5,2) DEFAULT 0;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS "iva_amount" numeric(10,2) DEFAULT 0;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS "deposit_amount" numeric(10,2) DEFAULT 0;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS "deposit_paid" boolean DEFAULT false;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS "pdf_url" text;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS "accepted_at" timestamp with time zone;
ALTER TABLE public.rehearsal_tasks ALTER COLUMN "title" DROP DEFAULT;
ALTER TABLE public.rehearsal_tasks ALTER COLUMN "title" TYPE text USING "title"::text::text;
ALTER TABLE public.rehearsal_tasks ALTER COLUMN "due_date" DROP DEFAULT;
ALTER TABLE public.rehearsal_tasks ALTER COLUMN "due_date" TYPE date USING "due_date"::text::date;
ALTER TABLE public.song_proposals ADD COLUMN IF NOT EXISTS "song_id" uuid;
ALTER TABLE public.song_proposals ADD COLUMN IF NOT EXISTS "votes_up" integer DEFAULT 0;
ALTER TABLE public.song_proposals ADD COLUMN IF NOT EXISTS "votes_down" integer DEFAULT 0;
ALTER TABLE public.song_proposals ADD COLUMN IF NOT EXISTS "notes" text;
ALTER TABLE public.songs ALTER COLUMN "title" DROP DEFAULT;
ALTER TABLE public.songs ALTER COLUMN "title" TYPE text USING "title"::text::text;
ALTER TABLE public.songs ALTER COLUMN "artist" DROP DEFAULT;
ALTER TABLE public.songs ALTER COLUMN "artist" TYPE text USING "artist"::text::text;
ALTER TABLE public.songs ALTER COLUMN "key" DROP DEFAULT;
ALTER TABLE public.songs ALTER COLUMN "key" TYPE text USING "key"::text::text;
ALTER TABLE public.songs ALTER COLUMN "status" SET DEFAULT 'ready'::character varying;
ALTER TABLE public.subscriptions ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "stripe_customer_id" character varying(255);
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "stripe_subscription_id" character varying(255);
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "plan" character varying(20) DEFAULT 'free'::character varying NOT NULL;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "status" character varying(20) DEFAULT 'inactive'::character varying NOT NULL;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "current_period_start" timestamp with time zone;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "current_period_end" timestamp with time zone;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "cancel_at_period_end" boolean DEFAULT false;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.task_templates ALTER COLUMN "name" DROP DEFAULT;
ALTER TABLE public.task_templates ALTER COLUMN "name" TYPE text USING "name"::text::text;
ALTER TABLE public.task_templates ALTER COLUMN "category" DROP DEFAULT;
ALTER TABLE public.task_templates ALTER COLUMN "category" TYPE text USING "category"::text::text;
ALTER TABLE public.task_templates ALTER COLUMN "category" DROP NOT NULL;
ALTER TABLE public.task_templates ALTER COLUMN "tasks" DROP NOT NULL;
ALTER TABLE public.task_templates ALTER COLUMN "category" SET DEFAULT 'other'::text;
ALTER TABLE public.tasks ALTER COLUMN "band_id" SET NOT NULL;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "event_id" uuid;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "title" text NOT NULL;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "description" text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "due_date" date;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'pending'::text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "priority" text DEFAULT 'medium'::text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "created_by" uuid;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now();
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now();
CREATE UNIQUE INDEX chats_one_per_event ON public.chats (event_id) WHERE type = 'event' AND event_id IS NOT NULL;
CREATE UNIQUE INDEX chats_one_per_band ON public.chats (band_id) WHERE type = 'band' AND band_id IS NOT NULL;

DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT redo FROM _kept WHERE redo LIKE 'CREATE VIEW%' ORDER BY ord LOOP EXECUTE r.redo; END LOOP;
  FOR r IN SELECT redo FROM _kept WHERE redo NOT LIKE 'CREATE VIEW%' ORDER BY ord LOOP EXECUTE r.redo; END LOOP;
END $d$;
DROP TABLE _kept;
