-- ============================================================================
-- 214 · American "practice" in the rehearsal summary push
-- ============================================================================
-- 133's push to each person after a rehearsal said "To practise: …" in
-- English. The app copy is American English since #443, so the push now says
-- "To practice: Paper Boats, Harbor Lights +1." Same function as 133 in
-- every other way (the other five languages, the keys, the fallback to
-- English); no later migration redefines it. Rows already written keep
-- their text.
--
-- Nothing here is callable by the app. Safe to run more than once.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bw_rehearsal_summary_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  j jsonb;
  v text;
  k text;
BEGIN
  j := (CASE p_key
    WHEN 'title' THEN '{"en":"Rehearsal done · {event}","it":"Prova finita · {event}","es":"Ensayo terminado · {event}","fr":"Répétition terminée · {event}","de":"Probe beendet · {event}","pt":"Ensaio terminado · {event}"}'
    WHEN 'rehearsal' THEN '{"en":"Rehearsal","it":"Prova","es":"Ensayo","fr":"Répétition","de":"Probe","pt":"Ensaio"}'
    WHEN 'body.songs' THEN '{"en":"To practice: {songs}.","it":"Da studiare: {songs}.","es":"Para practicar: {songs}.","fr":"À travailler : {songs}.","de":"Zum Üben: {songs}.","pt":"Para praticar: {songs}."}'
    WHEN 'body.notes' THEN '{"en":"Rehearsal notes to read: {n}.","it":"Note della prova da leggere: {n}.","es":"Notas del ensayo para leer: {n}.","fr":"Notes de répétition à lire : {n}.","de":"Probennotizen zum Lesen: {n}.","pt":"Notas do ensaio para ler: {n}."}'
  END)::jsonb;
  IF j IS NULL THEN RETURN NULL; END IF;
  v := coalesce(j ->> p_lang, j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rehearsal_summary_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;
