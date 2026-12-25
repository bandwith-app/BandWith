-- Is 324 live? Read only, changes nothing. Both rows must be ok = true after it is applied.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/324_chat_roster.sql
-- The third row is information: active members with no row in their band's chat. They are not
-- missed any more: the row is made with the next message.
SELECT 'trigger on messages' AS what,
       EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.messages'::regclass
                AND t.tgname = 'bw_messages_chat_roster' AND t.tgenabled <> 'D') AS ok,
       NULL::bigint AS n
UNION ALL
SELECT 'not callable from the app',
       coalesce((SELECT NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_trg_message_chat_roster()')), false),
       NULL
UNION ALL
SELECT 'members with no band chat row', true,
       (SELECT count(*) FROM public.chats c
          JOIN public.band_members m ON m.band_id = c.band_id AND coalesce(m.is_active, true)
         WHERE c.type::text = 'band'
           AND NOT EXISTS (SELECT 1 FROM public.chat_participants cp WHERE cp.chat_id = c.id AND cp.user_id = m.user_id));
