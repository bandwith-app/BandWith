-- ============================================================================
-- 298 · Every change reaches who must know, once (block 8 of the 12-20 plan,
-- cases 278, 279, 280, 281, 284, 299, 300).
--
-- 278  A gig's date / time / place moves: the subs who have not answered yet
--      (with an account) are told too, and the subs without an account get an
--      email (their band_deputies.email). Before: only the subs who said yes
--      or maybe, and only with an account.
-- 279  Two changes within two minutes (the time, then the place): one notice
--      with both, for everyone. Before: bw_notify's two-minute throttle DROPPED
--      the second "Gig updated" for whoever had one already (members who had
--      not answered, the subs), and a member asked again ("New date… are you
--      still in?") got a second push for the place. Now:
--        · a second "Gig updated" (or a sub's "has changed") within two
--          minutes REPLACES the first: one row, both changes (data.changes),
--          data.replaces = the row it replaced (the app drops it at once);
--        · a member asked again gets the question with what else changed
--          ("Also new: venue."), never a second "Gig updated" for that save;
--          a later change within two minutes re-sends the question with it.
--      Emails to subs without an account wait two minutes and carry every
--      change of that time (292's outbox: it decides who may be written to,
--      counts every sub email of every kind together, sends and retries).
-- 280  The title or the notes change (nothing else): a light notice in the
--      inbox (no push) to the lineup, the band's admins and the subs who said
--      yes or maybe; a sub without an account reads them on their link
--      (253's bw_deputy_request_extras gives the notes to a sub who said yes
--      or maybe).
-- 281  A gig cancelled or deleted: subs without an account get an email (a
--      cancel after two minutes: undone by then, none; put back later, "back on").
--      (iPhone off when the push fires: send-push now gives Apple time to
--      deliver it later, apns-expiration; edge function, not here.)
-- 284  One date of a repeating rehearsal skipped, moved or put back: subs
--      without an account get an email too (291 pushes the others).
-- 299  Only the start time moves, same day: "New time: Rooftop Session ·
--      Was 8 PM · now 9 PM" (and the question asked again says "the old
--      time", not "the old date").
-- 300  The band's admins who are not in the lineup are told when a gig moves,
--      is cancelled or confirmed (bw_event_recipient_ids, not for a quote,
--      which already goes to the admins only).
--
-- Texts in the reader's language (en, it, es, fr, de, pt): bw_b8_text.
-- Additive: no table, new functions, four new triggers; redefines
-- bw_event_recipient_ids (175), bw_notify (046),
-- bw_trg_deputy_gig_changed (086, with 290's "back on" branch) and bw_deputy_request_extras (253) with
-- their old behaviour kept. Nothing past is touched. Safe to run more than once.
-- Needs 046, 086, 175, 178, 250 (bw_series_lang, bw_series_date),
-- 182 (bw_calendar_next_occurrence), 216 (bw_band_time_zone), 253,
-- 258 (bw.reask mark, bw_reask_text), 292 (the subs' email outbox:
-- bw_sub_email_reserve / _update / _drop / _text; 292's two emails for a gig
-- cancelled or deleted become this migration's).
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_series_lang(uuid)') IS NULL OR to_regprocedure('public.bw_series_date(date, text)') IS NULL THEN
    RAISE EXCEPTION '298 needs 250 (bw_series_lang, bw_series_date)';
  END IF;
  IF to_regprocedure('public.bw_sub_email_reserve(uuid, text, text, date, timestamp with time zone, jsonb)') IS NULL
     OR to_regprocedure('public.bw_sub_email_update(uuid, jsonb)') IS NULL OR to_regprocedure('public.bw_sub_email_drop(uuid)') IS NULL
     OR to_regprocedure('public.bw_sub_email_reserve_gig(uuid, text, jsonb, jsonb, timestamp with time zone, text)') IS NULL
     OR to_regprocedure('public.bw_sub_email_gate(uuid, text, text, date, timestamp with time zone, jsonb, jsonb)') IS NULL
     OR to_regprocedure('public.bw_sub_email_waiting(uuid, text)') IS NULL OR to_regprocedure('public.bw_sub_email_drop_gig(uuid, text)') IS NULL
     OR to_regprocedure('public.bw_sub_email_text(text, integer)') IS NULL OR to_regclass('public.sub_email_outbox') IS NULL THEN
    RAISE EXCEPTION '298 needs 292 (the subs'' email outbox)';
  END IF;
  IF to_regprocedure('public.bw_deputy_notify(uuid, text, text[])') IS NULL THEN
    RAISE EXCEPTION '298 needs 086 (bw_deputy_notify)';
  END IF;
  IF to_regprocedure('public.bw_deputy_request_extras(text)') IS NULL THEN
    RAISE EXCEPTION '298 needs 253 (bw_deputy_request_extras)';
  END IF;
  IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL THEN
    RAISE EXCEPTION '298 needs 216 (bw_band_time_zone)';
  END IF;
  IF to_regprocedure('public.bw_calendar_next_occurrence(jsonb, date, date)') IS NULL THEN
    RAISE EXCEPTION '298 needs 182 (bw_calendar_next_occurrence)';
  END IF;
  IF to_regprocedure('public.bw_reask_text(text, text, jsonb)') IS NULL THEN
    RAISE EXCEPTION '298 needs 258 (bw_reask_text)';
  END IF;
END
$g$;

-- ── 1. Texts ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_b8_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "remind.gig.title": "Tomorrow: {title}", "remind.rehearsal.title": "Rehearsal tomorrow: {title}",
    "remind.loadin": "Load-in {t}", "remind.start": "Start {t}",
    "poll.cancelled.title": "Poll cancelled: {title}", "poll.cancelled.body": "{name} cancelled this poll. Nothing to vote on.",
    "proposal.gone.title": "Proposal removed: {title}", "proposal.gone.body": "{name} removed this rehearsal proposal.",
    "files.one.title": "New band file", "files.many.title": "{n} new band files",
    "changed.new": "{title} · {when} — new {changes}.", "changed.new.sub": "{title} · {when} — new {changes}. Still OK?",
    "c.date": "date", "c.time": "time", "c.load-in / soundcheck": "load-in / soundcheck", "c.venue": "venue",
    "c.address": "address", "c.title": "name", "c.notes": "notes",
    "also": "Also new: {changes}.",
    "time.title": "New time: {title}",
    "time.body": "Was {was} · now {now} · {when}",
    "reask.time.body": "{creator} moved “{title}” from {was} to {now} on {when}. Your answer was for the old time: are you still in?",
    "back.title": "Back as planned: {title}", "back.body": "{when}, as before.",
    "back.kept": "Your answer still counts.",
    "someone": "A bandmate",
    "details.notes.title": "New notes: {title}",
    "details.name.title": "New name: {title}",
    "details.both.title": "New name and notes: {title}",
    "details.name.body": "Was “{old}”.",
    "mail.changed.subject": "A gig you were asked to play has changed",
    "mail.changed.kicker": "Gig changed",
    "mail.changed.headline": "New {changes}.",
    "mail.changed.intro": "{band} changed {title} on {when}: new {changes}. Open your page to see it and tell them if it still works for you.",
    "mail.cancelled.subject": "A gig you were asked to play is cancelled",
    "mail.cancelled.kicker": "Gig cancelled",
    "mail.cancelled.headline": "Cancelled.",
    "mail.cancelled.intro": "{band} cancelled {title} on {when}. You don’t need to keep the date free.",
    "mail.back.subject": "A gig you were asked to play is back on",
    "mail.back.kicker": "Gig back on",
    "mail.back.headline": "Back on.",
    "mail.back.intro": "{title} on {when} is back on: {band} had cancelled it. Open your page to see it and tell them if it still works for you.",
    "mail.rehearsal.back.subject": "A rehearsal you were asked to play is back on",
    "mail.rehearsal.back.kicker": "Rehearsal back on",
    "mail.many.back": "back on",
    "mail.reminder.subject": "Reminder for tomorrow",
    "mail.reminder.kicker": "Tomorrow",
    "mail.reminder.headline": "{title}",
    "mail.reminder.intro": "{details}",
    "mail.button": "Open your page",
    "mail.when": "When", "mail.where": "Where",
    "mail.why": "You’re getting this because {band} asked you to play {title}.",
    "mail.stop": "Stop these emails",
    "mail.rehearsal.changed.subject": "A rehearsal you were asked to play has changed",
    "mail.rehearsal.changed.kicker": "Rehearsal changed",
    "mail.rehearsal.cancelled.subject": "A rehearsal you were asked to play is cancelled",
    "mail.rehearsal.cancelled.kicker": "Rehearsal cancelled",
    "mail.dates.headline": "Dates changed.",
    "mail.dates.intro": "{band} changed {title}: {dates}.",
    "mail.dates.rest": "The other dates stay.",
    "mail.date.off": "nothing on {day}",
    "mail.date.moved": "{day} is now {to}",
    "mail.date.back": "{day} is back on",
    "mail.many.changed.subject": "Gigs you were asked to play have changed",
    "mail.many.changed.headline": "Gigs changed.",
    "mail.many.changed.intro": "{band} changed these gigs. The button opens the first one; your own links for the others still work.",
    "mail.many.cancelled.subject": "Gigs you were asked to play are cancelled",
    "mail.many.cancelled.headline": "Cancelled.",
    "mail.many.cancelled.intro": "{band} cancelled these gigs. You don’t need to keep the dates free.",
    "mail.many.why": "You’re getting this because {band} asked you to play these gigs.",
    "mail.many.label": "Gigs",
    "mail.many.more": "and {n} more",
    "mail.many.note": "new {changes}"
  },
  "it": {
    "remind.gig.title": "Domani: {title}", "remind.rehearsal.title": "Prova domani: {title}",
    "remind.loadin": "Carico {t}", "remind.start": "Inizio {t}",
    "poll.cancelled.title": "Sondaggio annullato: {title}", "poll.cancelled.body": "{name} ha annullato questo sondaggio. Non c’è più niente da votare.",
    "proposal.gone.title": "Proposta eliminata: {title}", "proposal.gone.body": "{name} ha eliminato questa proposta di prova.",
    "files.one.title": "Nuovo file della band", "files.many.title": "{n} nuovi file della band",
    "c.date": "data", "c.time": "orario", "c.load-in / soundcheck": "carico / soundcheck", "c.venue": "locale",
    "c.address": "indirizzo", "c.title": "nome", "c.notes": "note",
    "also": "Cambia anche: {changes}.",
    "time.title": "Nuovo orario: {title}",
    "time.body": "Era alle {was} · ora alle {now} · {when}",
    "reask.time.body": "{creator} ha spostato “{title}” dalle {was} alle {now} di {when}. La tua risposta era per l’orario precedente: ci sei ancora?",
    "back.title": "Come previsto: {title}", "back.body": "{when}, come prima.",
    "back.kept": "La tua risposta vale ancora.",
    "someone": "Un compagno di band",
    "details.notes.title": "Nuove note: {title}",
    "details.name.title": "Nuovo nome: {title}",
    "details.both.title": "Nuovo nome e note: {title}",
    "details.name.body": "Prima era “{old}”.",
    "mail.changed.subject": "Un gig per cui ti hanno chiesto di suonare è cambiato",
    "mail.changed.kicker": "Gig cambiato",
    "mail.changed.headline": "Cambia: {changes}.",
    "mail.changed.intro": "{band} ha cambiato {title} di {when}: cambia {changes}. Apri la tua pagina per vederlo e dire se ti va ancora bene.",
    "mail.cancelled.subject": "Un gig per cui ti hanno chiesto di suonare è annullato",
    "mail.cancelled.kicker": "Gig annullato",
    "mail.cancelled.headline": "Annullato.",
    "mail.cancelled.intro": "{band} ha annullato {title} di {when}. Non serve più tenere libera la data.",
    "mail.back.subject": "Un gig per cui ti hanno chiesto di suonare è di nuovo in programma",
    "mail.back.kicker": "Gig di nuovo in calendario",
    "mail.back.headline": "Di nuovo in programma.",
    "mail.back.intro": "{title} di {when} è di nuovo in programma: {band} lo aveva annullato. Apri la tua pagina per vederlo e dire se ti va ancora bene.",
    "mail.rehearsal.back.subject": "Una prova per cui ti hanno chiesto di suonare è di nuovo in programma",
    "mail.rehearsal.back.kicker": "Prova di nuovo in calendario",
    "mail.many.back": "di nuovo in programma",
    "mail.reminder.subject": "Promemoria per domani",
    "mail.reminder.kicker": "Domani",
    "mail.reminder.headline": "{title}",
    "mail.reminder.intro": "{details}",
    "mail.button": "Apri la tua pagina",
    "mail.when": "Quando", "mail.where": "Dove",
    "mail.why": "Ricevi questa email perché {band} ti ha chiesto di suonare a {title}.",
    "mail.stop": "Non ricevere più queste email",
    "mail.rehearsal.changed.subject": "Una prova per cui ti hanno chiesto di suonare è cambiata",
    "mail.rehearsal.changed.kicker": "Prova cambiata",
    "mail.rehearsal.cancelled.subject": "Una prova per cui ti hanno chiesto di suonare è annullata",
    "mail.rehearsal.cancelled.kicker": "Prova annullata",
    "mail.dates.headline": "Date cambiate.",
    "mail.dates.intro": "{band} ha cambiato {title}: {dates}.",
    "mail.dates.rest": "Le altre date restano.",
    "mail.date.off": "{day} non si suona",
    "mail.date.moved": "{day} diventa {to}",
    "mail.date.back": "{day} si suona di nuovo",
    "mail.many.changed.subject": "Alcuni gig per cui ti hanno chiesto di suonare sono cambiati",
    "mail.many.changed.headline": "Gig cambiati.",
    "mail.many.changed.intro": "{band} ha cambiato questi gig. Il pulsante apre il primo; i tuoi link per gli altri funzionano ancora.",
    "mail.many.cancelled.subject": "Alcuni gig per cui ti hanno chiesto di suonare sono annullati",
    "mail.many.cancelled.headline": "Annullati.",
    "mail.many.cancelled.intro": "{band} ha annullato questi gig. Non serve più tenere libere le date.",
    "mail.many.why": "Ricevi questa email perché {band} ti ha chiesto di suonare in questi gig.",
    "mail.many.label": "Gig",
    "mail.many.more": "e altri {n}",
    "mail.many.note": "cambia {changes}"
  },
  "es": {
    "remind.gig.title": "Mañana: {title}", "remind.rehearsal.title": "Ensayo mañana: {title}",
    "remind.loadin": "Carga {t}", "remind.start": "Inicio {t}",
    "poll.cancelled.title": "Encuesta cancelada: {title}", "poll.cancelled.body": "{name} canceló esta encuesta. Ya no hay nada que votar.",
    "proposal.gone.title": "Propuesta eliminada: {title}", "proposal.gone.body": "{name} eliminó esta propuesta de ensayo.",
    "files.one.title": "Nuevo archivo de la banda", "files.many.title": "{n} archivos nuevos de la banda",
    "c.date": "fecha", "c.time": "hora", "c.load-in / soundcheck": "carga / prueba de sonido", "c.venue": "lugar",
    "c.address": "dirección", "c.title": "nombre", "c.notes": "notas",
    "also": "También cambia: {changes}.",
    "time.title": "Nueva hora: {title}",
    "time.body": "Era a las {was} · ahora a las {now} · {when}",
    "reask.time.body": "{creator} movió “{title}” de las {was} a las {now} el {when}. Tu respuesta era para la hora anterior: ¿sigues disponible?",
    "back.title": "Como estaba previsto: {title}", "back.body": "{when}, como antes.",
    "back.kept": "Tu respuesta sigue valiendo.",
    "someone": "Un compañero de banda",
    "details.notes.title": "Nuevas notas: {title}",
    "details.name.title": "Nuevo nombre: {title}",
    "details.both.title": "Nuevo nombre y notas: {title}",
    "details.name.body": "Antes era “{old}”.",
    "mail.changed.subject": "Un gig en el que te pidieron tocar ha cambiado",
    "mail.changed.kicker": "Gig cambiado",
    "mail.changed.headline": "Cambia: {changes}.",
    "mail.changed.intro": "{band} cambió {title} del {when}: cambia {changes}. Abre tu página para verlo y decirles si te sigue yendo bien.",
    "mail.cancelled.subject": "Un gig en el que te pidieron tocar se ha cancelado",
    "mail.cancelled.kicker": "Gig cancelado",
    "mail.cancelled.headline": "Cancelado.",
    "mail.cancelled.intro": "{band} canceló {title} del {when}. Ya no hace falta reservar la fecha.",
    "mail.back.subject": "Un gig en el que te pidieron tocar vuelve a estar en pie",
    "mail.back.kicker": "Gig de nuevo en pie",
    "mail.back.headline": "De nuevo en pie.",
    "mail.back.intro": "{title} del {when} vuelve a estar en pie: {band} lo había cancelado. Abre tu página para verlo y decirles si te sigue yendo bien.",
    "mail.rehearsal.back.subject": "Un ensayo en el que te pidieron tocar vuelve a estar en pie",
    "mail.rehearsal.back.kicker": "Ensayo de nuevo en pie",
    "mail.many.back": "de nuevo en pie",
    "mail.reminder.subject": "Recordatorio para mañana",
    "mail.reminder.kicker": "Mañana",
    "mail.reminder.headline": "{title}",
    "mail.reminder.intro": "{details}",
    "mail.button": "Abrir tu página",
    "mail.when": "Cuándo", "mail.where": "Dónde",
    "mail.why": "Recibes este email porque {band} te pidió tocar en {title}.",
    "mail.stop": "No recibir más estos emails",
    "mail.rehearsal.changed.subject": "Un ensayo en el que te pidieron tocar ha cambiado",
    "mail.rehearsal.changed.kicker": "Ensayo cambiado",
    "mail.rehearsal.cancelled.subject": "Un ensayo en el que te pidieron tocar se ha cancelado",
    "mail.rehearsal.cancelled.kicker": "Ensayo cancelado",
    "mail.dates.headline": "Fechas cambiadas.",
    "mail.dates.intro": "{band} cambió {title}: {dates}.",
    "mail.dates.rest": "Las demás fechas siguen.",
    "mail.date.off": "{day} no se toca",
    "mail.date.moved": "{day} pasa a {to}",
    "mail.date.back": "{day} vuelve a estar en pie",
    "mail.many.changed.subject": "Varios gigs en los que te pidieron tocar han cambiado",
    "mail.many.changed.headline": "Gigs cambiados.",
    "mail.many.changed.intro": "{band} cambió estos gigs. El botón abre el primero; tus enlaces para los demás siguen funcionando.",
    "mail.many.cancelled.subject": "Varios gigs en los que te pidieron tocar se han cancelado",
    "mail.many.cancelled.headline": "Cancelados.",
    "mail.many.cancelled.intro": "{band} canceló estos gigs. Ya no hace falta reservar las fechas.",
    "mail.many.why": "Recibes este email porque {band} te pidió tocar en estos gigs.",
    "mail.many.label": "Gigs",
    "mail.many.more": "y {n} más",
    "mail.many.note": "cambia {changes}"
  },
  "fr": {
    "remind.gig.title": "Demain : {title}", "remind.rehearsal.title": "Répétition demain : {title}",
    "remind.loadin": "Installation {t}", "remind.start": "Début {t}",
    "poll.cancelled.title": "Sondage annulé : {title}", "poll.cancelled.body": "{name} a annulé ce sondage. Plus rien à voter.",
    "proposal.gone.title": "Proposition supprimée : {title}", "proposal.gone.body": "{name} a supprimé cette proposition de répétition.",
    "files.one.title": "Nouveau fichier du groupe", "files.many.title": "{n} nouveaux fichiers du groupe",
    "c.date": "date", "c.time": "horaire", "c.load-in / soundcheck": "installation / balances", "c.venue": "lieu",
    "c.address": "adresse", "c.title": "nom", "c.notes": "notes",
    "also": "Change aussi : {changes}.",
    "time.title": "Nouvel horaire : {title}",
    "time.body": "C’était à {was} · maintenant à {now} · {when}",
    "reask.time.body": "{creator} a déplacé « {title} » de {was} à {now} le {when}. Ta réponse valait pour l’ancien horaire : tu es toujours disponible ?",
    "back.title": "Comme prévu : {title}", "back.body": "{when}, comme avant.",
    "back.kept": "Ta réponse compte toujours.",
    "someone": "Un membre du groupe",
    "details.notes.title": "Nouvelles notes : {title}",
    "details.name.title": "Nouveau nom : {title}",
    "details.both.title": "Nouveau nom et notes : {title}",
    "details.name.body": "Avant : « {old} ».",
    "mail.changed.subject": "Un gig où on t’a demandé de jouer a changé",
    "mail.changed.kicker": "Gig modifié",
    "mail.changed.headline": "Changement : {changes}.",
    "mail.changed.intro": "{band} a modifié {title} du {when} : changement de {changes}. Ouvre ta page pour le voir et leur dire si c’est toujours bon pour toi.",
    "mail.cancelled.subject": "Un gig où on t’a demandé de jouer est annulé",
    "mail.cancelled.kicker": "Gig annulé",
    "mail.cancelled.headline": "Annulé.",
    "mail.cancelled.intro": "{band} a annulé {title} du {when}. Tu n’as plus besoin de garder la date libre.",
    "mail.back.subject": "Un gig où on t’a demandé de jouer est finalement maintenu",
    "mail.back.kicker": "Gig maintenu",
    "mail.back.headline": "Finalement maintenu.",
    "mail.back.intro": "{title} du {when} est finalement maintenu : {band} l’avait annulé. Ouvre ta page pour le voir et leur dire si c’est toujours bon pour toi.",
    "mail.rehearsal.back.subject": "Une répétition où on t’a demandé de jouer est finalement maintenue",
    "mail.rehearsal.back.kicker": "Répétition maintenue",
    "mail.many.back": "finalement maintenu",
    "mail.reminder.subject": "Rappel pour demain",
    "mail.reminder.kicker": "Demain",
    "mail.reminder.headline": "{title}",
    "mail.reminder.intro": "{details}",
    "mail.button": "Ouvrir ta page",
    "mail.when": "Quand", "mail.where": "Où",
    "mail.why": "Tu reçois cet email parce que {band} t’a demandé de jouer à {title}.",
    "mail.stop": "Ne plus recevoir ces emails",
    "mail.rehearsal.changed.subject": "Une répétition où on t’a demandé de jouer a changé",
    "mail.rehearsal.changed.kicker": "Répétition modifiée",
    "mail.rehearsal.cancelled.subject": "Une répétition où on t’a demandé de jouer est annulée",
    "mail.rehearsal.cancelled.kicker": "Répétition annulée",
    "mail.dates.headline": "Dates modifiées.",
    "mail.dates.intro": "{band} a modifié {title} : {dates}.",
    "mail.dates.rest": "Les autres dates restent.",
    "mail.date.off": "rien le {day}",
    "mail.date.moved": "{day} devient {to}",
    "mail.date.back": "{day} est maintenu, finalement",
    "mail.many.changed.subject": "Des gigs où on t’a demandé de jouer ont changé",
    "mail.many.changed.headline": "Gigs modifiés.",
    "mail.many.changed.intro": "{band} a modifié ces gigs. Le bouton ouvre le premier ; tes liens pour les autres marchent toujours.",
    "mail.many.cancelled.subject": "Des gigs où on t’a demandé de jouer sont annulés",
    "mail.many.cancelled.headline": "Annulés.",
    "mail.many.cancelled.intro": "{band} a annulé ces gigs. Tu n’as plus besoin de garder les dates libres.",
    "mail.many.why": "Tu reçois cet email parce que {band} t’a demandé de jouer à ces gigs.",
    "mail.many.label": "Gigs",
    "mail.many.more": "et {n} de plus",
    "mail.many.note": "changement : {changes}"
  },
  "de": {
    "remind.gig.title": "Morgen: {title}", "remind.rehearsal.title": "Probe morgen: {title}",
    "remind.loadin": "Aufbau {t}", "remind.start": "Beginn {t}",
    "poll.cancelled.title": "Umfrage abgesagt: {title}", "poll.cancelled.body": "{name} hat diese Umfrage abgesagt. Es gibt nichts mehr abzustimmen.",
    "proposal.gone.title": "Vorschlag entfernt: {title}", "proposal.gone.body": "{name} hat diesen Probenvorschlag entfernt.",
    "files.one.title": "Neue Banddatei", "files.many.title": "{n} neue Banddateien",
    "c.date": "Datum", "c.time": "Uhrzeit", "c.load-in / soundcheck": "Aufbau / Soundcheck", "c.venue": "Location",
    "c.address": "Adresse", "c.title": "Name", "c.notes": "Notizen",
    "also": "Auch neu: {changes}.",
    "time.title": "Neue Uhrzeit: {title}",
    "time.body": "War {was} · jetzt {now} · {when}",
    "reask.time.body": "{creator} hat „{title}“ am {when} von {was} auf {now} verschoben. Deine Antwort galt für die alte Uhrzeit: Bist du noch dabei?",
    "back.title": "Wie geplant: {title}", "back.body": "{when}, wie vorher.",
    "back.kept": "Deine Antwort gilt weiter.",
    "someone": "Ein Bandmitglied",
    "details.notes.title": "Neue Notizen: {title}",
    "details.name.title": "Neuer Name: {title}",
    "details.both.title": "Neuer Name und Notizen: {title}",
    "details.name.body": "Vorher: „{old}“.",
    "mail.changed.subject": "Ein Gig, für den du angefragt wurdest, hat sich geändert",
    "mail.changed.kicker": "Gig geändert",
    "mail.changed.headline": "Neu: {changes}.",
    "mail.changed.intro": "{band} hat {title} am {when} geändert, neu: {changes}. Öffne deine Seite, um es zu sehen und zu sagen, ob es noch passt.",
    "mail.cancelled.subject": "Ein Gig, für den du angefragt wurdest, ist abgesagt",
    "mail.cancelled.kicker": "Gig abgesagt",
    "mail.cancelled.headline": "Abgesagt.",
    "mail.cancelled.intro": "{band} hat {title} am {when} abgesagt. Du musst dir den Termin nicht mehr freihalten.",
    "mail.back.subject": "Ein Gig, für den du angefragt wurdest, findet doch statt",
    "mail.back.kicker": "Gig findet doch statt",
    "mail.back.headline": "Findet doch statt.",
    "mail.back.intro": "{title} am {when} findet doch statt: {band} hatte abgesagt. Öffne deine Seite, um es zu sehen und zu sagen, ob es noch passt.",
    "mail.rehearsal.back.subject": "Eine Probe, für die du angefragt wurdest, findet doch statt",
    "mail.rehearsal.back.kicker": "Probe findet doch statt",
    "mail.many.back": "findet doch statt",
    "mail.reminder.subject": "Erinnerung für morgen",
    "mail.reminder.kicker": "Morgen",
    "mail.reminder.headline": "{title}",
    "mail.reminder.intro": "{details}",
    "mail.button": "Deine Seite öffnen",
    "mail.when": "Wann", "mail.where": "Wo",
    "mail.why": "Du bekommst diese E-Mail, weil {band} dich gefragt hat, bei {title} zu spielen.",
    "mail.stop": "Diese E-Mails abbestellen",
    "mail.rehearsal.changed.subject": "Eine Probe, für die du angefragt wurdest, hat sich geändert",
    "mail.rehearsal.changed.kicker": "Probe geändert",
    "mail.rehearsal.cancelled.subject": "Eine Probe, für die du angefragt wurdest, ist abgesagt",
    "mail.rehearsal.cancelled.kicker": "Probe abgesagt",
    "mail.dates.headline": "Termine geändert.",
    "mail.dates.intro": "{band} hat {title} geändert: {dates}.",
    "mail.dates.rest": "Die anderen Termine bleiben.",
    "mail.date.off": "{day} fällt aus",
    "mail.date.moved": "{day} wird zu {to}",
    "mail.date.back": "{day} findet doch statt",
    "mail.many.changed.subject": "Gigs, für die du angefragt wurdest, haben sich geändert",
    "mail.many.changed.headline": "Gigs geändert.",
    "mail.many.changed.intro": "{band} hat diese Gigs geändert. Der Button öffnet den ersten; deine Links für die anderen funktionieren weiter.",
    "mail.many.cancelled.subject": "Gigs, für die du angefragt wurdest, sind abgesagt",
    "mail.many.cancelled.headline": "Abgesagt.",
    "mail.many.cancelled.intro": "{band} hat diese Gigs abgesagt. Du musst dir die Termine nicht mehr freihalten.",
    "mail.many.why": "Du bekommst diese E-Mail, weil {band} dich gefragt hat, bei diesen Gigs zu spielen.",
    "mail.many.label": "Gigs",
    "mail.many.more": "und {n} weitere",
    "mail.many.note": "neu: {changes}"
  },
  "pt": {
    "remind.gig.title": "Amanhã: {title}", "remind.rehearsal.title": "Ensaio amanhã: {title}",
    "remind.loadin": "Montagem {t}", "remind.start": "Início {t}",
    "poll.cancelled.title": "Enquete cancelada: {title}", "poll.cancelled.body": "{name} cancelou esta enquete. Não há mais nada para votar.",
    "proposal.gone.title": "Proposta removida: {title}", "proposal.gone.body": "{name} removeu esta proposta de ensaio.",
    "files.one.title": "Novo arquivo da banda", "files.many.title": "{n} novos arquivos da banda",
    "c.date": "data", "c.time": "horário", "c.load-in / soundcheck": "montagem / passagem de som", "c.venue": "local",
    "c.address": "endereço", "c.title": "nome", "c.notes": "notas",
    "also": "Também mudou: {changes}.",
    "time.title": "Novo horário: {title}",
    "time.body": "Era às {was} · agora às {now} · {when}",
    "reask.time.body": "{creator} mudou “{title}” das {was} para as {now} em {when}. Sua resposta era para o horário anterior: você ainda está disponível?",
    "back.title": "Como planejado: {title}", "back.body": "{when}, como antes.",
    "back.kept": "Sua resposta continua valendo.",
    "someone": "Um colega de banda",
    "details.notes.title": "Novas notas: {title}",
    "details.name.title": "Novo nome: {title}",
    "details.both.title": "Novo nome e notas: {title}",
    "details.name.body": "Antes era “{old}”.",
    "mail.changed.subject": "Um gig em que pediram para você tocar mudou",
    "mail.changed.kicker": "Gig alterado",
    "mail.changed.headline": "Mudou: {changes}.",
    "mail.changed.intro": "{band} alterou {title} de {when}: mudou {changes}. Abra sua página para ver e dizer se ainda dá para você.",
    "mail.cancelled.subject": "Um gig em que pediram para você tocar foi cancelado",
    "mail.cancelled.kicker": "Gig cancelado",
    "mail.cancelled.headline": "Cancelado.",
    "mail.cancelled.intro": "{band} cancelou {title} de {when}. Você não precisa mais reservar a data.",
    "mail.back.subject": "Um gig em que pediram para você tocar está de pé de novo",
    "mail.back.kicker": "Gig de pé de novo",
    "mail.back.headline": "De pé de novo.",
    "mail.back.intro": "{title} de {when} está de pé de novo: {band} tinha cancelado. Abra sua página para ver e dizer se ainda dá para você.",
    "mail.rehearsal.back.subject": "Um ensaio em que pediram para você tocar está de pé de novo",
    "mail.rehearsal.back.kicker": "Ensaio de pé de novo",
    "mail.many.back": "de pé de novo",
    "mail.reminder.subject": "Lembrete para amanhã",
    "mail.reminder.kicker": "Amanhã",
    "mail.reminder.headline": "{title}",
    "mail.reminder.intro": "{details}",
    "mail.button": "Abrir sua página",
    "mail.when": "Quando", "mail.where": "Onde",
    "mail.why": "Você recebeu este email porque {band} pediu para você tocar em {title}.",
    "mail.stop": "Não receber mais estes emails",
    "mail.rehearsal.changed.subject": "Um ensaio em que pediram para você tocar mudou",
    "mail.rehearsal.changed.kicker": "Ensaio alterado",
    "mail.rehearsal.cancelled.subject": "Um ensaio em que pediram para você tocar foi cancelado",
    "mail.rehearsal.cancelled.kicker": "Ensaio cancelado",
    "mail.dates.headline": "Datas alteradas.",
    "mail.dates.intro": "{band} alterou {title}: {dates}.",
    "mail.dates.rest": "As outras datas continuam.",
    "mail.date.off": "nada em {day}",
    "mail.date.moved": "{day} passa para {to}",
    "mail.date.back": "{day} está de pé de novo",
    "mail.many.changed.subject": "Gigs em que pediram para você tocar mudaram",
    "mail.many.changed.headline": "Gigs alterados.",
    "mail.many.changed.intro": "{band} alterou estes gigs. O botão abre o primeiro; seus links para os outros continuam funcionando.",
    "mail.many.cancelled.subject": "Gigs em que pediram para você tocar foram cancelados",
    "mail.many.cancelled.headline": "Cancelados.",
    "mail.many.cancelled.intro": "{band} cancelou estes gigs. Você não precisa mais reservar as datas.",
    "mail.many.why": "Você recebeu este email porque {band} pediu para você tocar nestes gigs.",
    "mail.many.label": "Gigs",
    "mail.many.more": "e mais {n}",
    "mail.many.note": "mudou {changes}"
  }
}$j$;
  v text;
  v_out text := '';
  m text[];
BEGIN
  v := coalesce(d -> coalesce(nullif(p_lang, ''), 'en') ->> p_key, d -> 'en' ->> p_key, p_key);
  -- One pass over our own words: a value is never read again, so "{title}"
  -- typed in a band's name stays as typed (it could rebuild a link that
  -- bw_sub_email_text had taken apart).
  LOOP
    m := regexp_match(v, '^(.*?)\{([a-z_]+)\}(.*)$');
    EXIT WHEN m IS NULL;
    v_out := v_out || m[1] || CASE WHEN p_args ? m[2] THEN coalesce(p_args ->> m[2], '') ELSE '{' || m[2] || '}' END;
    v := m[3];
  END LOOP;
  RETURN v_out || v;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- A time as people say it: "8 PM", "8:30 PM" in English, "20:00" elsewhere.
CREATE OR REPLACE FUNCTION public.bw_b8_time(p_t time, p_lang text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $f$
  SELECT CASE WHEN p_t IS NULL THEN NULL
              WHEN coalesce(nullif(p_lang, ''), 'en') = 'en' THEN replace(to_char(p_t, 'FMHH12:MI AM'), ':00 ', ' ')
              ELSE to_char(p_t, 'HH24:MI') END
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_time(time, text) FROM PUBLIC, anon, authenticated;

-- The order changes are named in, whatever order they came in. Only the ones
-- the server writes: an app can insert a notice of its own with any words.
CREATE OR REPLACE FUNCTION public.bw_b8_change_union(p_a jsonb, p_b jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $f$
  SELECT coalesce(jsonb_agg(c ORDER BY array_position(k.known, c)), '[]'::jsonb)
    FROM (SELECT DISTINCT x AS c
            FROM jsonb_array_elements_text(
                   CASE WHEN jsonb_typeof(p_a) = 'array' THEN p_a ELSE '[]'::jsonb END
                || CASE WHEN jsonb_typeof(p_b) = 'array' THEN p_b ELSE '[]'::jsonb END) AS x) s,
         (SELECT ARRAY['back_on', 'date', 'time', 'load-in / soundcheck', 'venue', 'address', 'title', 'notes'] AS known) k
   WHERE c = ANY (k.known)
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_change_union(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_b8_change_words(p_changes jsonb, p_lang text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $f$
  SELECT string_agg(public.bw_b8_text('c.' || c, p_lang), ', ' ORDER BY o)
    FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_changes) = 'array' THEN p_changes ELSE '[]'::jsonb END)
         WITH ORDINALITY AS x(c, o)
   WHERE c <> 'back_on' -- the gig is on again (290): not a thing that changed; the email has its own words
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_change_words(jsonb, text) FROM PUBLIC, anon, authenticated;

-- ── 2. 300: the band's admins are told too ──────────────────────────────────
-- 175's body, plus the band's active admins who are not on the lineup, for
-- anything that is not a quote (a quote already goes to its admins only),
-- and only while the event itself changes: moved, cancelled, confirmed,
-- deleted, renamed (bw.b8_admins, set by the event triggers below). A
-- setlist saved or a poll published still goes to who plays. An admin who
-- declined or dropped out has a lineup row: 258 tells them of a new date,
-- nothing more. The editor is left out by bw_notify.
CREATE OR REPLACE FUNCTION public.bw_event_recipient_ids(p_event_id uuid, p_band_id uuid, p_private boolean)
RETURNS uuid[]
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  -- b8 12-20 #300: the band's admins are told too.
DECLARE
  v_ids uuid[];
BEGIN
  SELECT coalesce(array_agg(DISTINCT user_id), '{}'::uuid[]) INTO v_ids
  FROM public.event_members
  WHERE event_id = p_event_id
    AND lower(btrim(coalesce(status::text, 'invited'))) NOT IN ('declined', 'dropped_out', 'removed')
    AND (p_band_id IS NULL OR public.bw_is_band_member(p_band_id, user_id));

  IF p_band_id IS NOT NULL AND coalesce(array_length(v_ids, 1), 0) = 0 THEN
    IF NOT EXISTS (SELECT 1 FROM public.event_members WHERE event_id = p_event_id) THEN
      -- No lineup at all: the whole band (its admins for a quote).
      v_ids := public.bw_active_band_member_ids(p_band_id, coalesce(p_private, false));
    ELSE
      -- A lineup with nobody left on it is still a lineup: its band's admins
      -- and its creator.
      SELECT coalesce(array_agg(DISTINCT u), '{}'::uuid[]) INTO v_ids
        FROM unnest(public.bw_active_band_member_ids(p_band_id, true)
                    || ARRAY(SELECT e.created_by FROM public.events e
                              WHERE e.id = p_event_id AND e.created_by IS NOT NULL
                                AND public.bw_is_band_member(p_band_id, e.created_by))) AS u
       WHERE u IS NOT NULL;
    END IF;
  END IF;
  -- 298 (case 300): an admin who doesn't play that night still runs the band.
  IF p_band_id IS NOT NULL AND p_event_id IS NOT NULL AND NOT coalesce(p_private, false)
     AND position(',' || p_event_id::text || ',' IN coalesce(current_setting('bw.b8_admins', true), '')) > 0 THEN
    SELECT coalesce(array_agg(DISTINCT u), '{}'::uuid[]) INTO v_ids
      FROM unnest(v_ids || ARRAY(
             SELECT a FROM unnest(public.bw_active_band_member_ids(p_band_id, true)) AS a
              WHERE NOT EXISTS (SELECT 1 FROM public.event_members m
                                 WHERE m.event_id = p_event_id AND m.user_id = a))) AS u
     WHERE u IS NOT NULL;
  END IF;
  RETURN v_ids;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_event_recipient_ids(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
-- 111's two-argument form, unchanged but for its tag: redefined_functions.sql
-- reads every overload of the name.
CREATE OR REPLACE FUNCTION public.bw_event_recipient_ids(p_event_id uuid, p_band_id uuid)
RETURNS uuid[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  -- b8 12-20 #300: the band's admins are told too.
  SELECT public.bw_event_recipient_ids(
    p_event_id,
    p_band_id,
    coalesce((SELECT public.bw_event_is_quote(e.status, e.event_type, e.quote_id) FROM events e WHERE e.id = p_event_id), false)
  );
$$;
REVOKE ALL ON FUNCTION public.bw_event_recipient_ids(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. 279: a change notice is merged, not dropped ──────────────────────────
-- 046's body; the throttle no longer drops "Gig updated" / a sub's "has
-- changed" (they carry data.changes): the merge trigger below folds them.
CREATE OR REPLACE FUNCTION public.bw_notify(
  p_user_ids uuid[],
  p_band_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_data jsonb DEFAULT '{}'::jsonb,
  p_reference_id uuid DEFAULT NULL,
  p_reference_type text DEFAULT NULL,
  p_throttle interval DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
  -- b8 12-20 #279: a change notice is merged, never dropped by the throttle.
DECLARE
  v_actor uuid := auth.uid();
  v_count integer;
  -- Merged instead of dropped only where the merge trigger runs: a notice a
  -- trigger writes while an event changes. Called from an RPC (a sub pinged
  -- twice), the throttle still holds.
  v_merges boolean := p_type IN ('event_update', 'deputy_gig_changed') AND jsonb_typeof(p_data -> 'changes') = 'array'
                      AND pg_trigger_depth() >= 1;
BEGIN
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  SELECT DISTINCT u, p_band_id, p_type, left(p_title, 255), p_body,
         coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', true),
         false, p_reference_id, p_reference_type
  FROM unnest(coalesce(p_user_ids, '{}'::uuid[])) AS u
  WHERE u IS NOT NULL
    AND (v_actor IS NULL OR u <> v_actor)
    AND (
      p_throttle IS NULL OR p_reference_id IS NULL OR v_merges OR NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = u
          AND n.type = p_type
          AND n.reference_id = p_reference_id
          AND n.created_at > now() - p_throttle
      )
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_notify(uuid[], uuid, text, text, text, jsonb, uuid, text, interval) FROM PUBLIC, anon, authenticated;

-- Is this day over where the band is? (A repeating event never is.) 290 calls it
-- by this name: keep it.
CREATE OR REPLACE FUNCTION public.bw_b8_event_past(p_band uuid, p_day date, p_recurring boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT p_day IS NOT NULL AND NOT coalesce(p_recurring, false)
     AND p_day < (now() AT TIME ZONE public.bw_band_time_zone(p_band))::date
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_event_past(uuid, date, boolean) FROM PUBLIC, anon, authenticated;

-- Is this event over where the band is? (A repeating one never is.) One that
-- ends after midnight is on until its end, on the next morning.
CREATE OR REPLACE FUNCTION public.bw_b8_event_over(e public.events)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(NOT coalesce(e.is_recurring, false)
     AND coalesce(e.event_date, e.date) < t.n::date
     AND NOT (coalesce(e.event_date, e.date) = t.n::date - 1
              AND coalesce(e.end_time < coalesce(e.start_time, e."time") AND t.n::time < e.end_time, false)), false)
    FROM (SELECT now() AT TIME ZONE public.bw_band_time_zone(e.band_id) AS n) t
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_event_over(public.events) FROM PUBLIC, anon, authenticated;

-- 300: the events whose own notices, in this transaction, also go to the
-- band's admins who don't play (read by bw_event_recipient_ids).
CREATE OR REPLACE FUNCTION public.bw_b8_admins_mark(p_event uuid)
RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $f$
DECLARE
  v text := coalesce(nullif(current_setting('bw.b8_admins', true), ''), ',');
BEGIN
  IF p_event IS NULL OR position(',' || p_event::text || ',' IN v) > 0 THEN RETURN; END IF;
  PERFORM set_config('bw.b8_admins', v || p_event::text || ',', true);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_admins_mark(uuid) FROM PUBLIC, anon, authenticated;

-- What changed on an event in this transaction (set before 258's question and
-- the "updated" notice, read by the notice triggers): changes, old and new
-- day and start, per event.
CREATE OR REPLACE FUNCTION public.bw_trg_event_b8_mark()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  c text[] := '{}';
  v_map jsonb;
  v_next date;
  v_over boolean;
  v_answers jsonb;
BEGIN
  IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date) THEN c := c || 'date'::text; END IF;
  IF coalesce(NEW.start_time, NEW."time") IS DISTINCT FROM coalesce(OLD.start_time, OLD."time")
     OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN c := c || 'time'::text; END IF;
  IF NEW.load_in_time IS DISTINCT FROM OLD.load_in_time OR NEW.soundcheck_time IS DISTINCT FROM OLD.soundcheck_time THEN
    c := c || 'load-in / soundcheck'::text;
  END IF;
  IF NEW.venue_name IS DISTINCT FROM OLD.venue_name OR NEW.venue_address IS DISTINCT FROM OLD.venue_address
     OR NEW.venue_city IS DISTINCT FROM OLD.venue_city THEN c := c || 'venue'::text; END IF;
  -- 300: this event's own notices (moved, cancelled, confirmed, renamed) also
  -- go to the admins who don't play.
  -- Not for a gig that is over (played, or its date gone where the band is).
  IF (cardinality(c) > 0 OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.title IS DISTINCT FROM OLD.title OR NEW.notes IS DISTINCT FROM OLD.notes)
     AND coalesce(OLD.status::text, '') <> 'completed'
     AND NOT (public.bw_b8_event_over(NEW)
              AND public.bw_b8_event_over(OLD)) THEN
    PERFORM public.bw_b8_admins_mark(NEW.id);
  END IF;
  IF cardinality(c) = 0 THEN RETURN NULL; END IF;
  -- Over before and after (played, or its date gone): only the archive is put right.
  v_over := (coalesce(OLD.status::text, '') = 'completed' AND coalesce(NEW.status::text, '') = 'completed')
            OR (public.bw_b8_event_over(NEW)
                AND public.bw_b8_event_over(OLD));
  -- The answers 258 is about to clear (this trigger runs before it): given
  -- back if the date or time is put back a moment later.
  IF 'date' = ANY (c) OR 'time' = ANY (c) THEN
    SELECT jsonb_object_agg(m.user_id::text, jsonb_build_object('s', m.status::text, 'at', m.responded_at)) INTO v_answers
      FROM public.event_members m
     WHERE m.event_id = NEW.id AND m.user_id IS NOT NULL
       AND lower(btrim(coalesce(m.status::text, ''))) IN ('confirmed', 'accepted', 'available', 'maybe', 'tentative');
  END IF;
  -- A repeating event: the notices name its next date, not its first one.
  v_next := coalesce(NEW.event_date, NEW.date);
  IF coalesce(NEW.is_recurring, false) AND NEW.recurrence_rule IS NOT NULL AND v_next IS NOT NULL THEN
    BEGIN
      v_next := coalesce(public.bw_calendar_next_occurrence(NEW.recurrence_rule, v_next,
                           (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date), v_next);
    EXCEPTION WHEN others THEN NULL;
    END;
  END IF;
  BEGIN
    v_map := nullif(current_setting('bw.b8_changes', true), '')::jsonb;
  EXCEPTION WHEN others THEN v_map := NULL;
  END;
  v_map := coalesce(v_map, '{}'::jsonb) || jsonb_build_object(NEW.id::text, jsonb_build_object(
    'changes', to_jsonb(c),
    'old_day', coalesce(OLD.event_date, OLD.date), 'new_day', coalesce(NEW.event_date, NEW.date), 'next_day', v_next,
    'old_start', to_char(coalesce(OLD.start_time, OLD."time"), 'HH24:MI'),
    'new_start', to_char(coalesce(NEW.start_time, NEW."time"), 'HH24:MI'),
    'old_end', to_char(OLD.end_time, 'HH24:MI'), 'new_end', to_char(NEW.end_time, 'HH24:MI'),
    'over', v_over, 'answers', v_answers));
  PERFORM set_config('bw.b8_changes', v_map::text, true);
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_event_b8_mark: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_b8_mark() FROM PUBLIC, anon, authenticated;

-- "000a": AFTER triggers fire in name order, so before 258's question
-- ("00_reask") and before every notice ("changed_notify", "deputy_notify").
DROP TRIGGER IF EXISTS bw_event_000a_b8_mark ON public.events;
CREATE TRIGGER bw_event_000a_b8_mark
  AFTER UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_b8_mark();

-- 300 on a delete: 178's "Gig cancelled" is a BEFORE DELETE trigger
-- ("deleted_notify"); "000a" runs before it.
CREATE OR REPLACE FUNCTION public.bw_trg_event_b8_admins_deleted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  -- A gig that is over, deleted from the calendar: nothing to tell its admins.
  IF coalesce(OLD.status::text, '') <> 'completed'
     AND NOT public.bw_b8_event_over(OLD) THEN
    PERFORM public.bw_b8_admins_mark(OLD.id);
  END IF;
  RETURN OLD;
EXCEPTION WHEN others THEN
  RETURN OLD;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_b8_admins_deleted() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_event_000a_b8_admins_deleted ON public.events;
CREATE TRIGGER bw_event_000a_b8_admins_deleted
  BEFORE DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_b8_admins_deleted();

CREATE OR REPLACE FUNCTION public.bw_b8_event_mark(p_event text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $f$
BEGIN
  RETURN nullif(current_setting('bw.b8_changes', true), '')::jsonb -> p_event;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_event_mark(text) FROM PUBLIC, anon, authenticated;

-- "Back as planned": the text of a notice whose date and time are as they were.
CREATE OR REPLACE FUNCTION public.bw_b8_back_text(d jsonb, p_lang text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object(
    'b8_title', left(public.bw_b8_text('back.title', p_lang, jsonb_build_object('title', coalesce(d ->> 'event_title', d ->> 'subtitle', ''))), 250),
    'b8_body', concat_ws(' ',
      public.bw_b8_text('back.body', p_lang, jsonb_build_object('when', concat_ws(' · ',
        public.bw_series_date(coalesce(nullif(d ->> 'day_next', ''), nullif(d ->> 'day_now', ''))::date, p_lang),
        public.bw_b8_time(nullif(d ->> 'time_now', '')::time, p_lang)))),
      CASE WHEN d ? 'was_question' THEN public.bw_b8_text('back.kept', p_lang) END,
      CASE WHEN jsonb_array_length(d -> 'changes') > 0
           THEN public.bw_b8_text('also', p_lang, jsonb_build_object('changes', public.bw_b8_change_words(d -> 'changes', p_lang))) END));
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_back_text(jsonb, text) FROM PUBLIC, anon, authenticated;

-- Put back within two minutes: when the event last left the day and the start
-- time it has now, and its end then. NULL: it didn't.
CREATE OR REPLACE FUNCTION public.bw_b8_burst_from(p_event uuid, p_mark jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('at', b.at, 'end_was', b.end_was) FROM (
    SELECT coalesce((x.data ->> 'burst_at')::timestamptz, x.created_at) AS at,
           CASE WHEN x.data ? 'reask_day_was' THEN x.data -> 'reask_end_was' ELSE x.data -> 'end_was' END AS end_was
      FROM public.notifications x
     WHERE x.reference_id = p_event AND x.created_at > now() - interval '2 minutes' AND x.created_at < now()
       AND ((x.type = 'event_invite' AND x.data ? 'reask_day_was'
             AND (x.data ->> 'reask_day_was') IS NOT DISTINCT FROM (p_mark ->> 'new_day')
             AND (x.data ->> 'reask_time_was') IS NOT DISTINCT FROM (p_mark ->> 'new_start'))
         OR (x.type = 'event_update' AND x.data ? 'day_was'
             AND (x.data ->> 'day_was') IS NOT DISTINCT FROM (p_mark ->> 'new_day')
             AND (x.data ->> 'time_was') IS NOT DISTINCT FROM (p_mark ->> 'new_start')))
     ORDER BY 1 DESC LIMIT 1) b
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_burst_from(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- The answer a member had given for the day and time the event is back to:
-- from the question that cleared it, or (who moved it was never asked) the one
-- they still had when it moved again. Not one given after it left this day and
-- time: that one was for the other.
CREATE OR REPLACE FUNCTION public.bw_b8_answer_back(p_event uuid, p_user uuid, p_mark jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT coalesce(
    (SELECT x.data -> 'answer_was' FROM public.notifications x
      WHERE x.user_id = p_user AND x.reference_id = p_event AND x.type = 'event_invite' AND x.data ? 'answer_was'
        AND x.created_at > now() - interval '2 minutes' AND x.created_at < now()
        AND (x.data ->> 'reask_day_was') IS NOT DISTINCT FROM (p_mark ->> 'new_day')
        AND (x.data ->> 'reask_time_was') IS NOT DISTINCT FROM (p_mark ->> 'new_start')
        -- An older question left behind (answered no, then answered again) is not this one.
        AND (x.data ->> 'burst_at')::timestamptz >= (public.bw_b8_burst_from(p_event, p_mark) ->> 'at')::timestamptz
      ORDER BY x.created_at DESC LIMIT 1),
    (SELECT a.v FROM (SELECT p_mark -> 'answers' -> p_user::text AS v) a, public.bw_b8_burst_from(p_event, p_mark) b
      WHERE a.v IS NOT NULL AND b IS NOT NULL
        AND coalesce((a.v ->> 'at')::timestamptz < (b ->> 'at')::timestamptz, true)),
    -- Asked only about a later move (8 to 9 was theirs, 9 to 10 somebody else's).
    (SELECT x.data -> 'answer_was' FROM public.notifications x, public.bw_b8_burst_from(p_event, p_mark) b
      WHERE x.user_id = p_user AND x.reference_id = p_event AND x.type = 'event_invite' AND x.data ? 'answer_was' AND b IS NOT NULL
        AND x.created_at > now() - interval '2 minutes' AND x.created_at < now()
        AND coalesce((x.data -> 'answer_was' ->> 'at')::timestamptz < (b ->> 'at')::timestamptz, true)
        AND (x.data ->> 'burst_at')::timestamptz > (b ->> 'at')::timestamptz
      ORDER BY x.created_at LIMIT 1))
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_answer_back(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- The date or time put back: every answer 258 cleared stands again, whoever puts
-- it back and whatever else is saved with it. The question goes; who didn't do it
-- themselves reads "Back as planned", with what else changed.
CREATE OR REPLACE FUNCTION public.bw_trg_event_b8_put_back()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  m jsonb := public.bw_b8_event_mark(NEW.id::text);
  b jsonb;
  v_quiet boolean;
  v_answers jsonb;
  v_answer jsonb;
  v_extra jsonb;
  v_ids jsonb;
  v_key text;
  v_n int;
  v_end jsonb;
  d jsonb;
  r record;
BEGIN
  IF m IS NULL OR NOT (m -> 'changes') ?| ARRAY['date', 'time'] THEN RETURN NULL; END IF;
  b := public.bw_b8_burst_from(NEW.id, m);
  IF b IS NULL THEN RETURN NULL; END IF;
  -- A cancel says itself; a whole residency's change has its own summary (250).
  v_quiet := lower(coalesce(NEW.status::text, '')) IN ('draft', 'cancelled', 'canceled', 'completed')
             OR (NEW.series_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.gig_series_bulk_marks g
                                                        WHERE g.txid = txid_current() AND g.series_id = NEW.series_id));
  -- Every answer first: the notices they are read from go below.
  SELECT jsonb_object_agg(em.user_id::text, public.bw_b8_answer_back(NEW.id, em.user_id, m)) INTO v_answers
    FROM public.event_members em
   WHERE em.event_id = NEW.id AND em.user_id IS NOT NULL AND lower(btrim(coalesce(em.status::text, ''))) = 'pending';
  FOR r IN SELECT k::uuid AS user_id FROM jsonb_object_keys(coalesce(v_answers, '{}'::jsonb)) k ORDER BY 1 LOOP
    v_answer := nullif(v_answers -> r.user_id::text, 'null'::jsonb);
    CONTINUE WHEN v_answer IS NULL;
    -- One that fails leaves the others theirs.
    BEGIN
      -- status is an enum or text, as the database has it. No trigger tells anyone.
      EXECUTE format('UPDATE public.event_members SET status = %L, responded_at = $1
                       WHERE event_id = $2 AND user_id = $3 AND lower(btrim(coalesce(status::text, ''''))) = ''pending''', v_answer ->> 's')
        USING (v_answer ->> 'at')::timestamptz, NEW.id, r.user_id;
      -- They answered at this very moment: that answer stands.
      GET DIAGNOSTICS v_n = ROW_COUNT;
      CONTINUE WHEN v_n = 0;
      WITH gone AS (
        DELETE FROM public.notifications x
         WHERE x.user_id = r.user_id AND x.reference_id = NEW.id AND x.created_at > now() - interval '2 minutes'
           AND ((x.type = 'event_invite' AND x.data ->> 'reask' = 'true')
                OR (x.type = 'event_update' AND jsonb_typeof(x.data -> 'changes') = 'array' AND coalesce(x.data ->> 'kind', '') <> 'details'))
        RETURNING x.id, x.created_at, x.data)
      SELECT jsonb_agg(g.id ORDER BY g.created_at), (array_agg(coalesce(g.data ->> 'push_key', g.id::text) ORDER BY g.created_at))[1],
             (SELECT jsonb_agg(DISTINCT c) FROM gone h, jsonb_array_elements_text(coalesce(h.data -> 'also_changed', h.data -> 'changes', '[]'::jsonb)) c),
             (SELECT CASE WHEN h.data ? 'reask_day_was' THEN h.data -> 'reask_end_was' ELSE h.data -> 'end_was' END FROM gone h
               WHERE h.data ? 'reask_day_was' OR h.data ? 'end_was' ORDER BY h.created_at LIMIT 1)
        INTO v_ids, v_key, v_extra, v_end FROM gone g;
      -- The end as they last knew it: it may have moved before the start did.
      v_end := coalesce(v_end, b -> 'end_was');
      CONTINUE WHEN v_quiet OR r.user_id IS NOT DISTINCT FROM auth.uid();
      v_extra := public.bw_b8_change_union(v_extra, m -> 'changes') - 'date' - 'time';
      -- An end that did move is a change of its own.
      IF (v_end #>> '{}') IS DISTINCT FROM (m ->> 'new_end') THEN
        v_extra := public.bw_b8_change_union(v_extra, '["time"]'::jsonb);
      END IF;
      -- 258 asked (and we dropped it) who moved it: its quiet rule must not drop this too.
      PERFORM set_config('bw.reask', regexp_replace(coalesce(current_setting('bw.reask', true), ''),
                                                    '(' || NEW.id::text || ':[^ ]*)' || r.user_id::text, '\1', 'g'), true);
      d := jsonb_build_object('event_id', NEW.id, 'event_title', NEW.title, 'event_type', NEW.event_type::text,
             'event_date', coalesce(NEW.event_date, NEW.date), 'subtitle', NEW.title, 'tag', 'event-' || NEW.id, 'server', true,
             'changes', v_extra, 'put_back', true, 'was_question', true, 'burst_at', b -> 'at',
             'day_was', m -> 'new_day', 'day_now', m -> 'new_day', 'day_next', coalesce(m ->> 'next_day', m ->> 'new_day'),
             'time_was', m -> 'new_start', 'time_now', m -> 'new_start', 'end_was', v_end, 'end_now', m -> 'new_end')
           || CASE WHEN v_ids IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('replaces', v_ids, 'push_key', v_key) END;
      d := d || public.bw_b8_back_text(d, public.bw_series_lang(r.user_id));
      INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
      VALUES (r.user_id, NEW.band_id, 'event_update', d ->> 'b8_title', d ->> 'b8_body', d, false, NEW.id, 'event');
    EXCEPTION WHEN others THEN
      IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
      RAISE WARNING 'bw_trg_event_b8_put_back: %', SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_event_b8_put_back: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_b8_put_back() FROM PUBLIC, anon, authenticated;

-- "01": after 258's question ("00_reask"), before every notice.
DROP TRIGGER IF EXISTS bw_event_01_b8_put_back ON public.events;
CREATE TRIGGER bw_event_01_b8_put_back
  AFTER UPDATE OF event_date, date, start_time, "time" ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_b8_put_back();

-- The notice triggers. BEFORE INSERT on notifications fire in name order:
-- 00_quote_guard, 0_gig_series_bulk, 0_merge (this one), 0_reask_quiet,
-- app_text, …, deputy_text, …, server_text, zz_b8_text (the last word).
CREATE OR REPLACE FUNCTION public.bw_trg_notification_merge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #279: one notice per gig within two minutes, with every change.
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_event text := coalesce(NEW.data ->> 'event_id', '');
  v_mark jsonb;
  v_reask text := btrim(coalesce(current_setting('bw.reask', true), ''));
  n record;
  v_lang text;
  v_all jsonb;
  v_extra jsonb;
  v_also text;
  v_base text;
  v_day date;
  v_start time;
  v_back boolean := false;
  v_ids jsonb;
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  -- Only notices the server writes while an event changes (a trigger on
  -- events inserts them): a row an app inserts is never merged into, nor
  -- does it replace, a bandmate's notice.
  IF pg_trigger_depth() < 2 THEN RETURN NEW; END IF;

  -- (a) 258's question asked again: what else changed in the same save goes in it.
  IF NEW.type = 'event_invite' AND d ->> 'reask' = 'true' THEN
    v_mark := public.bw_b8_event_mark(v_event);
    IF v_mark IS NULL THEN RETURN NEW; END IF;
    -- Put back where it was when they answered: nothing to ask (bw_trg_event_b8_put_back gives the answer back).
    IF public.bw_b8_answer_back(v_event::uuid, NEW.user_id, v_mark) IS NOT NULL THEN RETURN NULL; END IF;
    v_lang := public.bw_series_lang(NEW.user_id);
    -- 299: only the start time moved, same day.
    IF (v_mark ->> 'old_day') IS NOT DISTINCT FROM (v_mark ->> 'new_day')
       AND v_mark ->> 'old_start' IS NOT NULL AND v_mark ->> 'new_start' IS NOT NULL THEN
      NEW.title := left(public.bw_b8_text('time.title', v_lang, jsonb_build_object('title', d ->> 'event_title')), 250);
      NEW.body := public.bw_b8_text('reask.time.body', v_lang, jsonb_build_object(
        'creator', coalesce(nullif(d ->> 'creator_name', ''), public.bw_b8_text('someone', v_lang)),
        'title', d ->> 'event_title',
        'was', public.bw_b8_time((v_mark ->> 'old_start')::time, v_lang),
        'now', public.bw_b8_time((v_mark ->> 'new_start')::time, v_lang),
        'when', public.bw_series_date(coalesce(nullif(d ->> 'event_date', ''), v_mark ->> 'next_day', v_mark ->> 'new_day')::date, v_lang)));
      d := d || jsonb_build_object('time_only', true);
    END IF;
    -- Where this question started (a later move within two minutes is told from here).
    d := d || jsonb_build_object('reask_day_was', v_mark -> 'old_day', 'reask_time_was', v_mark -> 'old_start', 'reask_end_was', v_mark -> 'old_end', 'burst_at', now())
           || CASE WHEN v_mark -> 'answers' ? NEW.user_id::text THEN jsonb_build_object('answer_was', v_mark -> 'answers' -> NEW.user_id::text) ELSE '{}'::jsonb END;
    v_extra := (SELECT coalesce(jsonb_agg(c), '[]'::jsonb) FROM jsonb_array_elements_text(v_mark -> 'changes') c
                 WHERE c NOT IN ('date', 'time'));
    -- "Back as planned" a moment ago, and now it does move: this question replaces it.
    WITH gone AS (
      DELETE FROM public.notifications x
       WHERE x.user_id = NEW.user_id AND x.reference_id = NEW.reference_id AND x.type = 'event_update'
         AND x.data ? 'put_back' AND x.created_at > now() - interval '2 minutes'
      RETURNING x.id, x.data -> 'changes' AS changes)
    SELECT jsonb_agg(g.id), jsonb_agg(g.changes) -> 0 INTO v_ids, v_all FROM gone g;
    IF v_ids IS NOT NULL THEN
      d := d || jsonb_build_object('replaces', v_ids);
      v_extra := (SELECT coalesce(jsonb_agg(c), '[]'::jsonb) FROM jsonb_array_elements_text(public.bw_b8_change_union(v_all, v_extra)) c
                   WHERE c NOT IN ('date', 'time'));
    END IF;
    IF jsonb_array_length(v_extra) > 0 THEN
      v_also := public.bw_b8_text('also', v_lang, jsonb_build_object('changes', public.bw_b8_change_words(v_extra, v_lang)));
      NEW.body := NEW.body || ' ' || v_also;
      d := d || jsonb_build_object('also_changed', v_extra, 'also_text', v_also);
    END IF;
    NEW.data := d;
    RETURN NEW;
  END IF;

  IF NEW.reference_id IS NULL OR jsonb_typeof(d -> 'changes') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  IF NEW.type = 'deputy_gig_changed' AND coalesce(d ->> 'kind', '') <> 'changed' THEN RETURN NEW; END IF;
  IF NEW.type NOT IN ('event_update', 'deputy_gig_changed') THEN RETURN NEW; END IF;
  IF coalesce(d ->> 'kind', '') = 'details' THEN RETURN NEW; END IF;

  -- A sub's notice (086) is keyed on their request, not on the gig.
  v_mark := public.bw_b8_event_mark(CASE WHEN NEW.type = 'event_update' THEN v_event
              ELSE coalesce((SELECT q.event_id::text FROM public.deputy_requests q WHERE q.id = NEW.reference_id), '') END);
  -- A gig that is over is only put right in the archive: nobody is told (its subs neither, below).
  IF (v_mark ->> 'over')::boolean THEN RETURN NULL; END IF;

  -- (b) Asked again in this same save: the question says it all.
  IF NEW.type = 'event_update' AND v_reask <> '' AND v_event <> '' AND public.bw_b8_event_mark(v_event) IS NOT NULL AND EXISTS (
       SELECT 1 FROM regexp_split_to_table(v_reask, '\s+') e
        WHERE split_part(e, ':', 1) = v_event
          AND NEW.user_id::text = ANY (string_to_array(split_part(e, ':', 2), ','))) THEN
    RETURN NULL;
  END IF;

  -- "Back as planned" (b8_put_back, in this same save) has said it already.
  IF NEW.type = 'event_update' AND (d ? 'put_back' OR EXISTS (
       SELECT 1 FROM public.notifications x
        WHERE x.user_id = NEW.user_id AND x.reference_id = NEW.reference_id AND x.type = 'event_update'
          AND x.data ? 'put_back' AND x.created_at = now()
          AND ((d -> 'changes') - 'date' - 'time') <@ (x.data -> 'changes'))) THEN
    RETURN CASE WHEN d ? 'put_back' THEN NEW END;
  END IF;

  -- 299: the start time, as it was and is (a later merge keeps the first "was").
  IF v_mark IS NOT NULL THEN
    d := d || jsonb_build_object('time_was', v_mark ->> 'old_start', 'time_now', v_mark ->> 'new_start',
                                 'day_was', v_mark ->> 'old_day', 'day_now', v_mark ->> 'new_day',
                                 'day_next', coalesce(v_mark ->> 'next_day', v_mark ->> 'new_day'),
                                 'end_was', v_mark ->> 'old_end', 'end_now', v_mark ->> 'new_end');
  END IF;

  -- (c) The same notice within two minutes: one, with both changes.
  SELECT x.id, x.type, x.title, x.body, x.data, x.priority, x.primary_action, x.secondary_action,
         x.reference_type, x.band_id, x.created_at
    INTO n
    FROM public.notifications x
   WHERE x.user_id = NEW.user_id AND x.reference_id = NEW.reference_id
     AND x.created_at > now() - interval '2 minutes'
     AND ((x.type = NEW.type AND jsonb_typeof(x.data -> 'changes') = 'array'
           AND coalesce(x.data ->> 'kind', '') = coalesce(d ->> 'kind', ''))
          OR (NEW.type = 'event_update' AND x.type = 'event_invite' AND x.data ->> 'reask' = 'true'
              AND NOT coalesce(x.read, false)
              -- Not the question this same save asked (195's "only this
              -- date" move): 258's quiet trigger drops that update, as before.
              AND x.created_at < now()
              AND EXISTS (SELECT 1 FROM public.event_members m
                           WHERE m.event_id = NEW.reference_id AND m.user_id = NEW.user_id
                             AND lower(coalesce(m.status::text, '')) = 'pending')))
   ORDER BY x.created_at DESC, x.id
   LIMIT 1;
  IF NOT FOUND THEN
    NEW.data := d;
    RETURN NEW;
  END IF;

  IF n.type = 'event_invite' THEN
    -- The question asked again a moment ago: send it again with this change too.
    v_lang := public.bw_series_lang(NEW.user_id);
    v_all := public.bw_b8_change_union(n.data -> 'also_changed', d -> 'changes');
    v_extra := (SELECT coalesce(jsonb_agg(c), '[]'::jsonb) FROM jsonb_array_elements_text(v_all) c WHERE c NOT IN ('date', 'time'));
    v_base := n.body;
    IF n.data ->> 'also_text' IS NOT NULL AND right(v_base, length(n.data ->> 'also_text') + 1) = ' ' || (n.data ->> 'also_text') THEN
      v_base := left(v_base, length(v_base) - length(n.data ->> 'also_text') - 1);
    END IF;
    v_also := CASE WHEN jsonb_array_length(v_extra) > 0
                   THEN public.bw_b8_text('also', v_lang, jsonb_build_object('changes', public.bw_b8_change_words(v_extra, v_lang))) END;
    NEW.type := 'event_invite';
    NEW.title := n.title;
    -- The date or the time moved again: the question says where it is now,
    -- from where it was when first asked.
    IF (d -> 'changes') ?| ARRAY['date', 'time'] AND v_mark IS NOT NULL THEN
      v_day := coalesce(nullif(v_mark ->> 'next_day', ''), nullif(v_mark ->> 'new_day', ''))::date;
      v_start := nullif(v_mark ->> 'new_start', '')::time;
      IF (n.data ->> 'reask_day_was') IS NOT DISTINCT FROM (v_mark ->> 'new_day') AND v_start IS NOT NULL
         AND nullif(n.data ->> 'reask_time_was', '') IS NOT NULL THEN
        NEW.title := left(public.bw_b8_text('time.title', v_lang, jsonb_build_object('title', n.data ->> 'event_title')), 250);
        v_base := public.bw_b8_text('reask.time.body', v_lang, jsonb_build_object(
          'creator', coalesce(nullif(n.data ->> 'creator_name', ''), public.bw_b8_text('someone', v_lang)),
          'title', n.data ->> 'event_title',
          'was', public.bw_b8_time((n.data ->> 'reask_time_was')::time, v_lang),
          'now', public.bw_b8_time(v_start, v_lang),
          'when', public.bw_series_date(v_day, v_lang)));
        n.data := n.data || jsonb_build_object('time_only', true);
      ELSE
        NEW.title := left(public.bw_reask_text(CASE WHEN n.data ->> 'event_type' = 'rehearsal' THEN 'rehearsal.title' ELSE 'gig.title' END,
                                               v_lang, jsonb_build_object('title', n.data ->> 'event_title')), 250);
        v_base := public.bw_reask_text(CASE WHEN v_start IS NULL THEN 'body.day' ELSE 'body' END, v_lang, jsonb_build_object(
          'creator', coalesce(nullif(n.data ->> 'creator_name', ''), public.bw_reask_text('someone', v_lang)),
          'title', n.data ->> 'event_title',
          'when', public.bw_series_date(v_day, v_lang),
          'time', CASE WHEN v_lang = 'en' THEN to_char(v_start, 'FMHH12:MI AM') ELSE to_char(v_start, 'HH24:MI') END));
        n.data := n.data - 'time_only';
      END IF;
      n.data := n.data || jsonb_build_object('event_date', v_day, 'event_time', to_char(v_start, 'HH24:MI'));
    END IF;
    NEW.body := v_base || coalesce(' ' || v_also, '');
    NEW.data := (n.data - 'replaces' - 'also_text') || jsonb_build_object('also_changed', v_extra, 'replaces', jsonb_build_array(n.id))
                || CASE WHEN v_also IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('also_text', v_also) END
                || jsonb_build_object('push_key', coalesce(n.data ->> 'push_key', n.id::text));
    NEW.priority := n.priority;
    NEW.primary_action := n.primary_action;
    NEW.secondary_action := n.secondary_action;
    NEW.reference_type := n.reference_type;
    NEW.band_id := n.band_id;
    NEW.read := false;
  ELSE
    NEW.data := d || jsonb_build_object('changes', public.bw_b8_change_union(n.data -> 'changes', d -> 'changes'),
                                        'replaces', jsonb_build_array(n.id))
                  -- As it was before the burst, "no time" included.
                  || CASE WHEN n.data ? 'time_was' THEN jsonb_build_object('time_was', n.data -> 'time_was') ELSE '{}'::jsonb END
                  || CASE WHEN n.data ? 'day_was' THEN jsonb_build_object('day_was', n.data -> 'day_was') ELSE '{}'::jsonb END
                  || CASE WHEN n.data ? 'end_was' THEN jsonb_build_object('end_was', n.data -> 'end_was') ELSE '{}'::jsonb END
                  -- When the first day or time was left: not when, say, the place changed before or after.
                  || jsonb_build_object('burst_at', CASE WHEN (d -> 'changes') ?| ARRAY['date', 'time'] AND NOT (n.data -> 'changes') ?| ARRAY['date', 'time']
                                                              AND (n.data ->> 'day_was') IS NOT DISTINCT FROM (d ->> 'day_was')
                                                              AND (n.data ->> 'time_was') IS NOT DISTINCT FROM (d ->> 'time_was')
                                                         THEN to_jsonb(now()) ELSE coalesce(n.data -> 'burst_at', to_jsonb(n.created_at)) END)
                  -- The phone replaces the first notice of the burst with this one (send-push).
                  || jsonb_build_object('push_key', coalesce(n.data ->> 'push_key', n.id::text));
    -- The day or the time put back within the burst: no longer a change.
    IF v_mark IS NOT NULL AND n.data ? 'end_was' THEN
      v_all := NEW.data -> 'changes';
      IF (NEW.data ->> 'day_was') IS NOT DISTINCT FROM (NEW.data ->> 'day_now') THEN v_all := v_all - 'date'; END IF;
      IF (NEW.data ->> 'time_was') IS NOT DISTINCT FROM (NEW.data ->> 'time_now')
         AND (NEW.data ->> 'end_was') IS NOT DISTINCT FROM (NEW.data ->> 'end_now') THEN v_all := v_all - 'time'; END IF;
      -- Also said with the next change of the burst: this one replaces it.
      v_back := ((NEW.data -> 'changes') ?| ARRAY['date', 'time'] OR n.data ? 'put_back') AND NOT v_all ?| ARRAY['date', 'time'];
      NEW.data := NEW.data || jsonb_build_object('changes', v_all);
      IF v_back THEN
        v_lang := public.bw_series_lang(NEW.user_id);
        NEW.data := NEW.data || jsonb_build_object('put_back', true)
                    || CASE WHEN n.data ? 'was_question' THEN '{"was_question":true}'::jsonb ELSE '{}'::jsonb END;
        NEW.data := NEW.data || public.bw_b8_back_text(NEW.data, v_lang);
      END IF;
    END IF;
  END IF;
  DELETE FROM public.notifications WHERE id = n.id;
  RETURN NEW;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_notification_merge: %', SQLERRM;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_notification_merge() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_0_merge ON public.notifications;
CREATE TRIGGER bw_notifications_0_merge
  BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type IN ('event_update', 'deputy_gig_changed', 'event_invite'))
  EXECUTE FUNCTION public.bw_trg_notification_merge();

-- The last word on the text: after every text trigger (server_text renders
-- "updated" from data.changes in the reader's language; this one only says
-- "New time · Was 8 PM · now 9 PM" when the start time is all that moved,
-- and puts back a text this migration wrote, data.b8_title / b8_body).
CREATE OR REPLACE FUNCTION public.bw_trg_notification_b8_text()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #299: "New time" and merged changes in the reader's language.
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_lang text;
BEGIN
  IF d ? 'b8_title' THEN
    NEW.title := left(d ->> 'b8_title', 255);
    NEW.body := d ->> 'b8_body';
    RETURN NEW;
  END IF;
  v_lang := public.bw_series_lang(NEW.user_id);
  IF NEW.type = 'event_update' AND d -> 'changes' = '["time"]'::jsonb
     AND d ->> 'time_was' IS NOT NULL AND d ->> 'time_now' IS NOT NULL
     AND (d ->> 'day_was') IS NOT DISTINCT FROM (d ->> 'day_now')
     AND (d ->> 'time_was') <> (d ->> 'time_now') THEN
    NEW.title := left(public.bw_b8_text('time.title', v_lang, jsonb_build_object('title', coalesce(d ->> 'event_title', d ->> 'subtitle', ''))), 255);
    NEW.body := public.bw_b8_text('time.body', v_lang, jsonb_build_object(
      'was', public.bw_b8_time((d ->> 'time_was')::time, v_lang),
      'now', public.bw_b8_time((d ->> 'time_now')::time, v_lang),
      'when', public.bw_series_date(coalesce(nullif(d ->> 'day_next', ''), d ->> 'day_now')::date, v_lang)));
    RETURN NEW;
  END IF;
  -- A merged notice in English: the other languages are written from
  -- data.changes by server_text / deputy_text; English kept the first text.
  IF d ? 'replaces' AND coalesce(nullif(v_lang, ''), 'en') = 'en' AND jsonb_typeof(d -> 'changes') = 'array'
     AND NEW.type IN ('event_update', 'deputy_gig_changed') THEN
    NEW.body := public.bw_b8_text(CASE WHEN NEW.type = 'deputy_gig_changed' THEN 'changed.new.sub' ELSE 'changed.new' END, 'en',
      jsonb_build_object('title', coalesce(d ->> 'event_title', d ->> 'subtitle', ''),
                         'when', public.bw_series_date(coalesce(nullif(d ->> 'day_next', ''), nullif(d ->> 'day_now', ''), nullif(d ->> 'event_date', ''))::date, 'en'),
                         'changes', public.bw_b8_change_words(d -> 'changes', 'en')));
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_notification_b8_text: %', SQLERRM;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_notification_b8_text() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_zz_b8_text ON public.notifications;
CREATE TRIGGER bw_notifications_zz_b8_text
  BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type IN ('event_update', 'deputy_gig_changed', 'event_reminder', 'rehearsal_reminder',
                                  'rehearsal_poll_cancelled', 'band_files_added'))
  EXECUTE FUNCTION public.bw_trg_notification_b8_text();

-- ── 4. Emails to subs without an account (278, 279, 281, and 301's reminder) ─
-- 292's outbox queues, limits, sends and retries them; here are only the
-- words, in the language of the admin who asked the sub. A change waits two
-- minutes, so a second one goes in the same email. The subject is fixed; the
-- only typed text is the band's name, the gig's title and its place, each
-- through bw_sub_email_text. No notes. The link to their page is not here:
-- send-email reads it when it sends, and there is none once the request is gone.

-- 292 sent "you are off this gig" for a gig cancelled or deleted until this
-- was in: from here on it is the cancel below, once.
DROP TRIGGER IF EXISTS bw_event_deleted_sub_email ON public.events;
DROP TRIGGER IF EXISTS bw_event_called_off_sub_email ON public.events;

-- The emails of a kind about this gig that have not gone are not sent, tried
-- already or not (a failed one would come later, after what is true now).
-- Another gig in the same email stays. Answers what they were to say:
-- {"changes": [...], "dates": {...}, "stopped": true | false}. One being sent
-- at this moment may still arrive: this try is its last, and a
-- failure is no news for the admins (told_at); it stays counted by the limits,
-- and its dates are marked "s": maybe read, so never undone in silence.
CREATE OR REPLACE FUNCTION public.bw_sub_email_stop_gig(p_request uuid, p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  o public.sub_email_outbox;
  v_gig jsonb;
  v_changes jsonb := '[]'::jsonb;
  v_dates jsonb := '{}'::jsonb;
  v_stopped boolean := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bw_sub_email_outbox'));
  FOR o IN SELECT x.* FROM public.sub_email_outbox x
            WHERE x.kind = p_kind AND x.sent_at IS NULL AND x.reason IS NULL AND x.replaced_at IS NULL AND x.told_at IS NULL
              AND (x.request_id = p_request OR x.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request)))
            ORDER BY x.created_at DESC, x.id FOR UPDATE LOOP
    v_gig := (SELECT g FROM jsonb_array_elements(coalesce(o.payload -> 'gigs', '[]'::jsonb)) g WHERE g ->> 'request_id' = p_request::text LIMIT 1);
    v_changes := public.bw_b8_change_union(v_gig -> 'changes', v_changes);
    v_stopped := true;
    -- The newest email's word for each date.
    SELECT coalesce(jsonb_object_agg(coalesce(n.key, b.key), coalesce(n.value, b.value)
                      || CASE WHEN b.value ? 's' OR (b.key IS NOT NULL AND o.claimed_at IS NOT NULL) THEN '{"s":true}'::jsonb ELSE '{}'::jsonb END), '{}'::jsonb)
      INTO v_dates
      FROM jsonb_each(coalesce(v_gig -> 'dates', '{}'::jsonb)) b
      FULL JOIN jsonb_each(v_dates) n ON n.key = b.key;
    IF o.claimed_at IS NOT NULL AND jsonb_array_length(coalesce(o.payload -> 'gigs', '[]'::jsonb)) <= 1 THEN
      UPDATE public.sub_email_outbox SET attempts = 5, told_at = now() WHERE id = o.id;
    ELSE
      -- 292 drops only a row never tried: it reads as one for this step.
      UPDATE public.sub_email_outbox SET attempts = 0 WHERE id = o.id;
      PERFORM public.bw_sub_email_drop_gig(p_request, p_kind);
      UPDATE public.sub_email_outbox SET attempts = o.attempts WHERE id = o.id;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('changes', v_changes, 'dates', v_dates, 'stopped', v_stopped);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_sub_email_stop_gig(uuid, text) FROM PUBLIC, anon, authenticated;

-- What a gig called off has still to tell, kept with its last "cancelled"
-- email until it is back on (or for ever). p_undo: as bw_sub_email_stop_gig answers.
CREATE OR REPLACE FUNCTION public.bw_sub_email_undo_add(p_request uuid, p_undo jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF coalesce(p_undo -> 'changes', '[]'::jsonb) = '[]'::jsonb AND coalesce(p_undo -> 'dates', '{}'::jsonb) = '{}'::jsonb THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('bw_sub_email_outbox'));
  UPDATE public.sub_email_outbox o
     SET payload = jsonb_set(o.payload, '{gigs}', (
           SELECT jsonb_agg(CASE WHEN g ->> 'request_id' = p_request::text THEN g || jsonb_build_object('undo', jsonb_build_object(
                                   'changes', public.bw_b8_change_union(g -> 'undo' -> 'changes', p_undo -> 'changes'),
                                   -- The new word for a date; "s" (maybe read) stays.
                                   'dates', (SELECT coalesce(jsonb_object_agg(coalesce(n2.key, b.key), coalesce(n2.value, b.value)
                                                      || CASE WHEN b.value ? 's' THEN '{"s":true}'::jsonb ELSE '{}'::jsonb END), '{}'::jsonb)
                                               FROM jsonb_each(coalesce(g -> 'undo' -> 'dates', '{}'::jsonb)) b
                                               FULL JOIN jsonb_each(coalesce(p_undo -> 'dates', '{}'::jsonb)) n2 ON n2.key = b.key)))
                                 ELSE g END ORDER BY n)
             FROM jsonb_array_elements(o.payload -> 'gigs') WITH ORDINALITY AS x(g, n)))
   WHERE o.id = (SELECT x.id FROM public.sub_email_outbox x
                  WHERE x.kind = 'cancelled' AND x.replaced_at IS NULL
                    AND x.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request))
                  ORDER BY x.created_at DESC, x.id LIMIT 1);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_sub_email_undo_add(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- 292 said no to the email just asked for (no address, stopped, a limit): the
-- admins are told, once, to write themselves. Not for a gig that is over or
-- hidden from its subs.
CREATE OR REPLACE FUNCTION public.bw_sub_email_tell_refused(p_request uuid, p_kind text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.bw_sub_email_unsent(x.id) FROM (
    SELECT y.id FROM public.sub_email_outbox y
     WHERE y.request_id = p_request AND y.kind = p_kind AND y.reason IS NOT NULL AND y.reason NOT IN ('obsolete', 'past', 'hidden')
       AND y.created_at > now() - interval '10 minutes'
     ORDER BY y.created_at DESC, y.id LIMIT 1) x
$f$;
REVOKE ALL ON FUNCTION public.bw_sub_email_tell_refused(uuid, text) FROM PUBLIC, anon, authenticated;

-- An email of this gig that has not gone is not sent (a cancel says it all, or
-- the gig turned into a private quote).
CREATE OR REPLACE FUNCTION public.bw_sub_email_drop_waiting(p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.bw_sub_email_stop_gig(p_request, 'changed');
  PERFORM public.bw_sub_email_stop_gig(p_request, 'reminder');
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_sub_email_drop_waiting(uuid) FROM PUBLIC, anon, authenticated;

-- 284: the single dates of a repeating event that changed, in words. p_dates:
-- {"2026-12-28": {"k": "off" | "moved" | "back", "to": "Tue, Dec 29 · 8 PM"}}.
CREATE OR REPLACE FUNCTION public.bw_b8_date_words(p_dates jsonb, p_lang text)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT string_agg(public.bw_b8_text('mail.date.' || (v ->> 'k'), p_lang,
                      jsonb_build_object('day', public.bw_series_date(d::date, p_lang), 'to', v ->> 'to')), '; ' ORDER BY d)
         FILTER (WHERE n <= 5)
      || CASE WHEN count(*) > 5 THEN '; ' || public.bw_b8_text('mail.many.more', p_lang, jsonb_build_object('n', count(*) - 5)) ELSE '' END
    FROM (SELECT key AS d, value AS v, row_number() OVER (ORDER BY key) AS n
            FROM jsonb_each(CASE WHEN jsonb_typeof(p_dates) = 'object' THEN p_dates ELSE '{}'::jsonb END)) x
$f$;
REVOKE ALL ON FUNCTION public.bw_b8_date_words(jsonb, text) FROM PUBLIC, anon, authenticated;

-- One email for a sub without an account (nothing when they have one, or the
-- request is closed). 292 may still say no (limits, no address, stopped); the
-- refusal stays in its outbox. The admins are told only of a "Cancel gig" or
-- a "back on" refused; for a gig deleted the app asks them on the spot.
DROP FUNCTION IF EXISTS public.bw_sub_email_enqueue(uuid, text, text[], date);
CREATE OR REPLACE FUNCTION public.bw_sub_email_enqueue(p_request uuid, p_kind text, p_changes text[] DEFAULT NULL,
                                                        p_day date DEFAULT NULL, p_dates jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #278: a sub without an account gets an email, through 292's outbox.
DECLARE
  r record;
  v_waiting uuid;
  v_waits jsonb;
  v_before jsonb;
  v_lang text;
  v_when text;
  v_place text;
  v_title text;
  v_band text;
  v_vars jsonb;
  v_changes jsonb;
  v_dates jsonb;
  v_dates_before jsonb;
  v_dates_text text;
  v_dates_line text;
  v_only_dates boolean;
  v_words text;
  v_new text;
  v_back boolean := p_kind = 'changed' AND 'back_on' = ANY (coalesce(p_changes, '{}'::text[]));
  v_undo jsonb;
  v_stopped boolean := false;
  v_res jsonb;
  v_send_after timestamptz := now();
  v_gig jsonb;
  v_payload jsonb;
BEGIN
  SELECT q.status, q.event_id, q.band_id, q.created_by, e.status::text AS event_status, lower(coalesce(e.event_type::text, '')) = 'rehearsal' AS rehearsal, d.user_id AS deputy_user, b.name AS band_name, e.title,
         -- A repeating event: its next date, not the series' first.
         coalesce(p_day,
                  CASE WHEN coalesce(e.is_recurring, false) AND e.recurrence_rule IS NOT NULL AND coalesce(e.event_date, e.date) IS NOT NULL
                       THEN public.bw_calendar_next_occurrence(e.recurrence_rule, coalesce(e.event_date, e.date),
                              (now() AT TIME ZONE public.bw_band_time_zone(e.band_id))::date) END,
                  e.event_date, e.date) AS day,
         -- 284: a series with no date left.
         coalesce(e.is_recurring, false) AND e.recurrence_rule IS NOT NULL AND coalesce(e.event_date, e.date) IS NOT NULL
           AND public.bw_calendar_next_occurrence(e.recurrence_rule, coalesce(e.event_date, e.date),
                 (now() AT TIME ZONE public.bw_band_time_zone(e.band_id))::date) IS NULL AS over,
         coalesce(e.start_time, e."time") AS start, e.load_in_time,
         concat_ws(', ', nullif(btrim(coalesce(e.venue_name, e.venue)), ''), nullif(btrim(e.venue_city), '')) AS place
    INTO r
    FROM public.deputy_requests q
    JOIN public.band_deputies d ON d.id = q.deputy_id
    JOIN public.bands b ON b.id = q.band_id
    JOIN public.events e ON e.id = q.event_id
   WHERE q.id = p_request;
  IF NOT FOUND OR r.deputy_user IS NOT NULL THEN RETURN; END IF;
  -- A private quote is hidden from its subs (178).
  IF public.bw_event_deputy_hidden(r.event_id) THEN RETURN; END IF;
  IF p_kind IN ('changed', 'cancelled') AND r.status NOT IN ('pending', 'available', 'maybe') THEN RETURN; END IF;
  IF p_kind = 'reminder' AND r.status <> 'available' THEN RETURN; END IF;
  -- A change waits for the next one; "Cancel gig" (290) for its Undo. A gig
  -- deleted (its status is not 'cancelled' yet) has none: at once.
  IF p_kind = 'changed' OR (p_kind = 'cancelled' AND lower(coalesce(r.event_status, '')) = 'cancelled') THEN
    v_send_after := now() + interval '2 minutes';
  END IF;

  v_lang := CASE WHEN r.created_by IS NULL THEN 'en' ELSE coalesce(nullif(public.bw_series_lang(r.created_by), ''), 'en') END;
  v_title := coalesce(nullif(public.bw_sub_email_text(r.title, 80), ''), 'Gig');
  v_band := public.bw_sub_email_text(r.band_name, 80);
  v_place := nullif(public.bw_sub_email_text(r.place, 120), '');
  v_when := public.bw_series_date(r.day, v_lang)
            || coalesce(' · ' || public.bw_b8_time(r.start, v_lang), '');

  -- What every gig of the email shares; "many": gigs changed or cancelled
  -- together (a residency) are one email with a list.
  v_vars := jsonb_build_object('band', v_band);
  v_payload := jsonb_build_object(
    'lang', v_lang, 'band', v_band,
    'button', public.bw_b8_text('mail.button', v_lang),
    'when_label', public.bw_b8_text('mail.when', v_lang), 'where_label', public.bw_b8_text('mail.where', v_lang),
    'stop', public.bw_b8_text('mail.stop', v_lang));
  IF p_kind <> 'reminder' THEN
    v_payload := v_payload || jsonb_build_object(
      'many_subject', public.bw_b8_text('mail.many.' || p_kind || '.subject', v_lang),
      'many_headline', public.bw_b8_text('mail.many.' || p_kind || '.headline', v_lang),
      'many_intro', public.bw_b8_text('mail.many.' || p_kind || '.intro', v_lang, v_vars),
      'many_why', public.bw_b8_text('mail.many.why', v_lang, v_vars),
      'many_label', public.bw_b8_text('mail.many.label', v_lang),
      'many_more', public.bw_b8_text('mail.many.more', v_lang));
  END IF;

  -- Still waiting: this change joins it (one email for a burst of edits).
  IF p_kind = 'changed' THEN
    SELECT w.id, w.payload INTO v_waiting, v_waits FROM public.bw_sub_email_waiting(p_request, 'changed') w LIMIT 1;
    IF v_waiting IS NOT NULL THEN
      SELECT g -> 'changes', g -> 'dates' INTO v_before, v_dates_before FROM jsonb_array_elements(v_waits -> 'gigs') g WHERE g ->> 'request_id' = p_request::text LIMIT 1;
    END IF;
  END IF;

  FOR pass IN 1 .. 2 LOOP
    CONTINUE WHEN pass = 1 AND v_waiting IS NULL;
    -- An email that failed, or is being sent now, is not tried again: this one
    -- says it all, so an old time never comes after the new one.
    IF pass = 2 AND p_kind = 'changed' THEN
      v_undo := public.bw_sub_email_stop_gig(p_request, 'changed');
      v_before := v_undo -> 'changes';
      v_dates_before := v_undo -> 'dates';
      v_stopped := (v_undo ->> 'stopped')::boolean;
    END IF;
    v_changes := public.bw_b8_change_union(v_before, to_jsonb(coalesce(p_changes, '{}'::text[])));
    -- 284: single dates of a series. One undone before its email went is not named.
    SELECT coalesce(jsonb_object_agg(x.d, x.v), '{}'::jsonb) INTO v_dates
      FROM (SELECT coalesce(n.key, b.key) AS d,
                   coalesce(n.value, b.value) || CASE WHEN b.value ? 's' THEN '{"s":true}'::jsonb ELSE '{}'::jsonb END AS v
              FROM jsonb_each(CASE WHEN jsonb_typeof(v_dates_before) = 'object' THEN v_dates_before ELSE '{}'::jsonb END) b
              FULL JOIN jsonb_each(coalesce(p_dates, '{}'::jsonb)) n ON n.key = b.key
             -- Named by an email that may have arrived: always said as it is now.
             WHERE coalesce(b.value ? 's', false)
                OR (NOT (coalesce(b.value ->> 'k', '') IN ('off', 'moved') AND coalesce(n.value ->> 'k', '') = 'back')
                    AND NOT (coalesce(b.value ->> 'k', '') = 'back' AND coalesce(n.value ->> 'k', '') = 'off'))) x;
    IF p_dates IS NOT NULL AND v_dates = '{}'::jsonb AND jsonb_array_length(v_changes) = 0 THEN
      IF pass = 2 THEN RETURN; END IF;
      IF public.bw_sub_email_drop_gig(p_request, 'changed') THEN RETURN; END IF;
      CONTINUE;
    END IF;
    -- No date left: a new time says nothing any more, the dates do.
    v_back := p_kind = 'changed' AND v_changes ? 'back_on';
    v_new := public.bw_b8_change_words(v_changes, v_lang);
    v_only_dates := v_dates <> '{}'::jsonb AND (jsonb_array_length(v_changes) = 0 OR r.over) AND NOT v_back;
    v_dates_text := public.bw_b8_date_words(v_dates, v_lang);
    v_dates_line := upper(left(v_dates_text, 1)) || substr(v_dates_text, 2) || '.';
    IF v_dates <> '{}'::jsonb THEN
      -- The email holds until the last day it names, also when the series has none left.
      SELECT greatest(r.day, max(key)::date) INTO r.day FROM jsonb_each(v_dates);
    END IF;
    IF v_only_dates THEN
      -- When and Where: the day it is about, where it moved to, or what
      -- happened to each; never the series' next one.
      SELECT CASE WHEN count(*) > 1 THEN rtrim(v_dates_line, '.')
                  WHEN max(value ->> 'k') = 'moved' THEN max(value ->> 'to')
                  ELSE max(public.bw_series_date(key::date, v_lang)) || coalesce(' · ' || public.bw_b8_time(r.start, v_lang), '') END,
             CASE WHEN count(*) > 1 OR max(value ->> 'k') = 'moved' THEN NULL ELSE v_place END
        INTO v_when, v_place
        FROM jsonb_each(v_dates);
    END IF;
    v_vars := jsonb_build_object('band', v_band, 'title', v_title, 'when', v_when, 'dates', v_dates_text,
      'changes', v_new,
      'details', concat_ws(' · ',
        CASE WHEN r.load_in_time IS NOT NULL THEN public.bw_b8_text('remind.loadin', v_lang, jsonb_build_object('t', public.bw_b8_time(r.load_in_time, v_lang))) END,
        CASE WHEN r.start IS NOT NULL THEN public.bw_b8_text('remind.start', v_lang, jsonb_build_object('t', public.bw_b8_time(r.start, v_lang))) END,
        v_place));
    v_gig := jsonb_build_object('request_id', p_request, 'title', v_title, 'date', r.day, 'venue', v_place, 'when', v_when,
      'headline', CASE WHEN NOT v_only_dates THEN public.bw_b8_text('mail.' || CASE WHEN v_back THEN 'back' ELSE p_kind END || '.headline', v_lang, v_vars)
                       WHEN length(v_dates_line) <= 60 THEN v_dates_line
                       ELSE public.bw_b8_text('mail.dates.headline', v_lang) END,
      'intro', CASE WHEN v_only_dates THEN concat_ws(' ', public.bw_b8_text('mail.dates.intro', v_lang, v_vars),
                                                       CASE WHEN NOT r.over THEN public.bw_b8_text('mail.dates.rest', v_lang) END)
                    WHEN v_back THEN concat_ws(' ', public.bw_b8_text('mail.back.intro', v_lang, v_vars),
                                               CASE WHEN v_new IS NOT NULL THEN public.bw_b8_text('also', v_lang, v_vars) END, v_dates_line)
                    ELSE concat_ws(' ', public.bw_b8_text('mail.' || p_kind || '.intro', v_lang, v_vars), v_dates_line) END,
      'why', public.bw_b8_text('mail.why', v_lang, v_vars),
      'changes', v_changes, 'note', nullif(concat_ws(' · ',
        CASE WHEN v_back THEN public.bw_b8_text('mail.many.back', v_lang) END,
        CASE WHEN v_new IS NOT NULL AND NOT v_only_dates THEN public.bw_b8_text('mail.many.note', v_lang, v_vars) END,
        -- Several dates: the line's day says it already.
        CASE WHEN NOT v_only_dates OR (SELECT count(*) FROM jsonb_object_keys(v_dates)) = 1 THEN v_dates_text END), ''))
      || CASE WHEN v_dates = '{}'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('dates', v_dates) END;
    IF pass = 1 THEN
      -- False: it went out a moment ago, so this change gets its own.
      IF public.bw_sub_email_update(v_waiting, jsonb_set(v_waits, '{gigs}', (
           SELECT jsonb_agg(CASE WHEN g ->> 'request_id' = p_request::text THEN v_gig ELSE g END ORDER BY o)
             FROM jsonb_array_elements(v_waits -> 'gigs') WITH ORDINALITY AS x(g, o)))) THEN RETURN; END IF;
    END IF;
  END LOOP;

  -- Now that all it says is known ("back on" may come from an email that failed).
  v_words := CASE WHEN r.rehearsal AND p_kind IN ('changed', 'cancelled') THEN 'mail.rehearsal.' ELSE 'mail.' END || CASE WHEN v_back THEN 'back' ELSE p_kind END;
  v_payload := v_payload || jsonb_build_object('subject', public.bw_b8_text(v_words || '.subject', v_lang), 'kicker', public.bw_b8_text(v_words || '.kicker', v_lang));

  IF p_kind = 'cancelled' THEN
    v_undo := public.bw_sub_email_stop_gig(p_request, 'changed');
    PERFORM public.bw_sub_email_drop_waiting(p_request);
    -- A cancel stopped by an Undo while it was being sent may never have
    -- arrived: it does not make this one a duplicate (292). At worst they read
    -- "cancelled" twice.
    UPDATE public.sub_email_outbox SET replaced_at = now()
     WHERE request_id = p_request AND kind = 'cancelled' AND told_at IS NOT NULL
       AND sent_at IS NULL AND reason IS NULL AND replaced_at IS NULL;
  END IF;
  IF p_kind = 'reminder' THEN
    -- Once for each day.
    PERFORM public.bw_sub_email_reserve(p_request, p_kind, r.day::text, r.day, now(),
      v_payload || jsonb_build_object('gigs', jsonb_build_array(v_gig)));
  ELSIF v_dates <> '{}'::jsonb THEN
    -- The date it is about says if it is past: with the last date of a series
    -- off, the series has no next one, and they must hear of it all the same.
    v_res := public.bw_sub_email_gate(p_request, p_kind, NULL,
      greatest(r.day, (now() AT TIME ZONE public.bw_band_time_zone(r.band_id))::date), v_send_after, v_payload, v_gig);
  ELSE
    -- Gigs of the same save, for the same sub: one email.
    v_res := public.bw_sub_email_reserve_gig(p_request, p_kind, v_gig, v_payload, v_send_after);
  END IF;
  -- Refused, and they may go on believing it is off, or miss what the email
  -- it replaces was still to say: the admins write.
  IF p_kind = 'changed' AND v_res ->> 'reason' IS NOT NULL AND (v_back OR v_stopped) THEN
    PERFORM public.bw_sub_email_tell_refused(p_request, 'changed');
  END IF;
  -- Called off: what was still to be told is kept, for the day it is back on.
  IF p_kind = 'cancelled' THEN
    PERFORM public.bw_sub_email_undo_add(p_request, v_undo);
    IF v_res ->> 'reason' IS NOT NULL AND lower(coalesce(r.event_status, '')) = 'cancelled' THEN
      PERFORM public.bw_sub_email_tell_refused(p_request, 'cancelled');
    END IF;
  END IF;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_sub_email_enqueue: %', SQLERRM;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_sub_email_enqueue(uuid, text, text[], date, jsonb) FROM PUBLIC, anon, authenticated;

-- A cancelled gig is on again (290: Undo, "Put the gig back"). Its cancel not
-- sent yet does not go, and what changed meanwhile is told after all. A cancel
-- they read (or being sent now, or refused: the admin wrote by hand; or gone
-- from the outbox after 30 days) gets a "back on" email, with the limits of
-- any other; refused, the admins are told to write themselves, or the sub
-- would go on believing it is off. p_changes: moved in the same save.
CREATE OR REPLACE FUNCTION public.bw_sub_email_back_on(p_request uuid, p_changes text[] DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  o public.sub_email_outbox;
  v_undo jsonb;
  v_told boolean;
  v_changes text[] := coalesce(p_changes, '{}'::text[]);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bw_sub_email_outbox'));
  SELECT x.* INTO o FROM public.sub_email_outbox x
   WHERE x.kind = 'cancelled' AND x.replaced_at IS NULL
     AND (x.request_id = p_request OR x.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request)))
   ORDER BY x.created_at DESC, x.id LIMIT 1 FOR UPDATE;
  -- A failed send gives claimed_at back (bw_sub_email_release): nobody read it.
  v_told := o.id IS NULL OR o.sent_at IS NOT NULL OR o.reason IS NOT NULL OR o.told_at IS NOT NULL OR o.claimed_at IS NOT NULL;
  IF o.id IS NOT NULL THEN
    SELECT g -> 'undo' INTO v_undo FROM jsonb_array_elements(coalesce(o.payload -> 'gigs', '[]'::jsonb)) g
     WHERE g ->> 'request_id' = p_request::text LIMIT 1;
    IF v_undo IS NOT NULL THEN
      v_changes := v_changes || ARRAY(SELECT jsonb_array_elements_text(coalesce(v_undo -> 'changes', '[]'::jsonb)));
      -- Told now: not again the next time.
      UPDATE public.sub_email_outbox
         SET payload = jsonb_set(payload, '{gigs}', (SELECT jsonb_agg(CASE WHEN g ->> 'request_id' = p_request::text THEN g - 'undo' ELSE g END ORDER BY n)
                                                       FROM jsonb_array_elements(payload -> 'gigs') WITH ORDINALITY AS x(g, n)))
       WHERE id = o.id;
    END IF;
    PERFORM public.bw_sub_email_stop_gig(p_request, 'cancelled');
  END IF;
  IF v_told THEN v_changes := 'back_on'::text || v_changes; END IF;
  IF cardinality(v_changes) > 0 OR coalesce(v_undo -> 'dates', '{}'::jsonb) <> '{}'::jsonb THEN
    PERFORM public.bw_sub_email_enqueue(p_request, 'changed', v_changes, NULL, nullif(v_undo -> 'dates', '{}'::jsonb));
  END IF;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_sub_email_back_on: %', SQLERRM;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_sub_email_back_on(uuid, text[]) FROM PUBLIC, anon, authenticated;

-- 284: one date of a repeating event skipped, moved ("only this date") or put
-- back (195): the subs with no account, by email. The others have a push (291,
-- for a rehearsal). A date put back only counts from 195's own step, and a
-- series moved to another day has its own notice. The new single date of a move
-- is an event of its own with no sub asked (195): later changes to it are not
-- told here.
CREATE OR REPLACE FUNCTION public.bw_trg_event_dates_sub_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #284: a date skipped, moved or put back reaches the subs with no account.
DECLARE
  v_old jsonb := CASE WHEN jsonb_typeof(OLD.recurrence_rule -> 'skip_dates') = 'array' THEN OLD.recurrence_rule -> 'skip_dates' ELSE '[]'::jsonb END;
  v_new jsonb := CASE WHEN jsonb_typeof(NEW.recurrence_rule -> 'skip_dates') = 'array' THEN NEW.recurrence_rule -> 'skip_dates' ELSE '[]'::jsonb END;
  v_moved text := coalesce(current_setting('bw.skip_moved_to', true), '');
  v_restoring boolean := coalesce(current_setting('bw.restore_skip', true), '') = 'on';
  v_today date;
  v_days text[];
  v_dates jsonb;
  -- Where a moved date went.
  v_to_day date;
  v_to_start time;
  v_to_place text;
  v_usual text;
  v_lang text;
  r record;
BEGIN
  IF NEW.band_id IS NULL OR coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date)
     OR coalesce(NEW.status, '') IN ('draft', 'completed')
     OR public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN
    RETURN NULL;
  END IF;
  v_today := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;
  SELECT array_agg(x ORDER BY x) INTO v_days
    FROM jsonb_array_elements_text(CASE WHEN v_restoring THEN v_old ELSE v_new END) AS x
   WHERE x ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND NOT (CASE WHEN v_restoring THEN v_new ELSE v_old END ? x)
     AND x >= to_char(v_today, 'YYYY-MM-DD');
  IF v_days IS NULL THEN RETURN NULL; END IF;
  IF NOT v_restoring AND v_moved ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT coalesce(e.event_date, e.date) AS day, coalesce(e.start_time, e."time") AS start,
           concat_ws(', ', nullif(btrim(coalesce(e.venue_name, e.venue)), ''), nullif(btrim(e.venue_city), '')) AS place,
           concat_ws(', ', nullif(btrim(coalesce(NEW.venue_name, NEW.venue)), ''), nullif(btrim(NEW.venue_city), '')) AS usual
      INTO v_to_day, v_to_start, v_to_place, v_usual FROM public.events e WHERE e.id = v_moved::uuid AND e.band_id = NEW.band_id;
  END IF;

  FOR r IN SELECT q.id, q.created_by FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
            WHERE q.event_id = NEW.id AND d.user_id IS NULL AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
    -- The email's language, as in bw_sub_email_enqueue.
    v_lang := CASE WHEN r.created_by IS NULL THEN 'en' ELSE coalesce(nullif(public.bw_series_lang(r.created_by), ''), 'en') END;
    SELECT jsonb_object_agg(x, CASE
             WHEN v_restoring THEN '{"k":"back"}'::jsonb
             WHEN v_to_day IS NULL THEN '{"k":"off"}'::jsonb
             ELSE jsonb_build_object('k', 'moved', 'to', concat_ws(' · ', public.bw_series_date(v_to_day, v_lang), public.bw_b8_time(v_to_start, v_lang),
                    CASE WHEN v_to_place IS DISTINCT FROM v_usual THEN nullif(public.bw_sub_email_text(v_to_place, 60), '') END)) END)
      INTO v_dates FROM unnest(v_days) AS x;
    IF coalesce(NEW.status, '') = 'cancelled' THEN
      -- All of it is off: told if it is back on.
      PERFORM public.bw_sub_email_undo_add(r.id, jsonb_build_object('dates', v_dates));
    ELSE
      PERFORM public.bw_sub_email_enqueue(r.id, 'changed', NULL, NULL, v_dates);
    END IF;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_event_dates_sub_email: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_dates_sub_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_dates_sub_email ON public.events;
CREATE TRIGGER bw_event_dates_sub_email
  AFTER UPDATE OF recurrence_rule ON public.events
  FOR EACH ROW WHEN (NEW.recurrence_rule IS DISTINCT FROM OLD.recurrence_rule)
  EXECUTE FUNCTION public.bw_trg_event_dates_sub_email();

-- ── 5. Subs: who is told (278, 280, 281) ────────────────────────────────────
-- 086's trigger with 290's "back on", plus: a sub with an account who has not answered yet hears of
-- a change too; a sub without an account gets an email (changes, cancel,
-- delete); a new title or notes are a quiet inbox line to the subs who said
-- yes or maybe.
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_gig_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
  -- b8 12-20 #278 #281: every sub asked is told, by email without an account.
DECLARE
  v_changes text[] := '{}';
  v_address boolean := false;
  v_details text[] := '{}';
  v_old jsonb;
  v_lang text;
  v_key text;
  r record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- A private quote's subs were never shown it (178): nothing to tell.
    -- Nor one that is over (played, or its date gone): a delete is a clean-up then.
    IF coalesce(OLD.status, '') NOT IN ('draft', 'cancelled', 'completed')
       AND NOT public.bw_b8_event_over(OLD)
       AND NOT public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
      -- The band's open requests first, then 292's queue lock: the order a
      -- request cancelled at the same moment takes them in. The whole band's,
      -- so a series or a band deleted in one go holds them all from its first gig.
      PERFORM 1 FROM public.deputy_requests q
        WHERE q.event_id = OLD.id OR (q.band_id = OLD.band_id AND q.status IN ('pending', 'maybe', 'available'))
        ORDER BY q.id FOR UPDATE;
      FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
                WHERE q.event_id = OLD.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
        IF r.user_id IS NOT NULL THEN
          PERFORM public.bw_deputy_notify(r.id, 'cancelled');
        ELSE
          PERFORM public.bw_sub_email_enqueue(r.id, 'cancelled');
        END IF;
      END LOOP;
    END IF;
    RETURN OLD;
  END IF;

  IF coalesce(NEW.status, '') = 'draft' THEN RETURN NEW; END IF;
  -- 178 hides a private quote from its subs (bw_event_deputy_hidden): no
  -- name, notes, change or cancel reaches them, by push or by email.
  IF public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id)
     OR (coalesce(NEW.status, '') = 'cancelled'
         AND public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id)) THEN
    -- An email still waiting (a change a moment ago) is not sent either.
    PERFORM public.bw_sub_email_drop_waiting(q.id) FROM public.deputy_requests q WHERE q.event_id = NEW.id;
    RETURN NEW;
  END IF;

  IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date) THEN
    v_changes := array_append(v_changes, 'date'::text);
  END IF;
  IF coalesce(NEW.start_time, NEW.time) IS DISTINCT FROM coalesce(OLD.start_time, OLD.time)
     OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
    v_changes := array_append(v_changes, 'time'::text);
  END IF;
  IF NEW.load_in_time IS DISTINCT FROM OLD.load_in_time OR NEW.soundcheck_time IS DISTINCT FROM OLD.soundcheck_time THEN
    v_changes := array_append(v_changes, 'load-in / soundcheck'::text);
  END IF;
  IF coalesce(NEW.venue_name, NEW.venue) IS DISTINCT FROM coalesce(OLD.venue_name, OLD.venue)
     OR NEW.venue_city IS DISTINCT FROM OLD.venue_city THEN
    v_changes := array_append(v_changes, 'venue'::text);
  END IF;
  v_address := NEW.venue_address IS DISTINCT FROM OLD.venue_address;

  IF coalesce(NEW.status, '') = 'cancelled' THEN
    IF coalesce(OLD.status, '') NOT IN ('cancelled', 'completed')
       AND NOT public.bw_b8_event_over(OLD) THEN
      FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
                WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') LOOP
        IF r.user_id IS NOT NULL THEN
          PERFORM public.bw_deputy_notify(r.id, 'cancelled');
        ELSE
          PERFORM public.bw_sub_email_enqueue(r.id, 'cancelled');
        END IF;
      END LOOP;
    END IF;
    -- Moved while it is off (or in the save that calls it off): told if it is back on.
    IF cardinality(v_changes) > 0 OR v_address THEN
      PERFORM public.bw_sub_email_undo_add(q.id, jsonb_build_object('changes',
                CASE WHEN v_address AND q.status = 'available' AND NOT ('venue' = ANY (v_changes))
                     THEN array_append(v_changes, 'address'::text) ELSE v_changes END))
         FROM public.deputy_requests q WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe');
    END IF;
    RETURN NEW;
  END IF;

  -- Over (where the band is) or done: no change to tell.
  IF coalesce(NEW.status, '') = 'completed'
     OR (public.bw_b8_event_over(NEW)
         AND public.bw_b8_event_over(OLD)) THEN
    -- Called off by mistake a moment ago, then marked as played: no "cancelled".
    IF coalesce(OLD.status, '') = 'cancelled' THEN
      PERFORM public.bw_sub_email_stop_gig(q.id, 'cancelled') FROM public.deputy_requests q WHERE q.event_id = NEW.id;
    END IF;
    RETURN NEW;
  END IF;

  -- 290 (Dec 20 feedback #75): the gig is back on after "Cancel gig": a sub
  -- who said yes is confirmed again, one still asked is asked again. By email
  -- without an account; the waiting "cancelled" of one who joined since stops too.
  IF coalesce(OLD.status, '') = 'cancelled' AND coalesce(NEW.status, '') <> 'cancelled' THEN
    FOR r IN SELECT q.id, q.status, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
              WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
      PERFORM public.bw_sub_email_back_on(r.id, CASE WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes))
                                                     THEN array_append(v_changes, 'address'::text) ELSE v_changes END);
      IF r.user_id IS NOT NULL THEN
        PERFORM public.bw_deputy_notify(r.id, CASE WHEN r.status = 'available' THEN 'recap' ELSE 'request' END);
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  IF NEW.title IS DISTINCT FROM OLD.title THEN v_details := array_append(v_details, 'title'::text); END IF;
  IF NEW.notes IS DISTINCT FROM OLD.notes AND nullif(btrim(coalesce(NEW.notes, '')), '') IS NOT NULL THEN
    v_details := array_append(v_details, 'notes'::text);
  END IF;

  IF cardinality(v_changes) = 0 AND NOT v_address THEN
    -- 280: only the name or the notes: a quiet line in the inbox of the subs
    -- with an account who play (yes or maybe); the others read it on their link.
    IF cardinality(v_details) > 0 AND NOT EXISTS (SELECT 1 FROM public.gig_series_bulk_marks m
                                                   WHERE m.txid = txid_current() AND m.series_id = NEW.series_id)
       AND lower(coalesce(NEW.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed')
       AND NOT public.bw_b8_event_over(NEW)
       -- Its old name or notes were never theirs to see (a draft, a private quote).
       AND coalesce(OLD.status::text, '') <> 'draft'
       AND NOT public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
      v_key := CASE WHEN cardinality(v_details) = 2 THEN 'details.both.title'
                    WHEN v_details[1] = 'title' THEN 'details.name.title' ELSE 'details.notes.title' END;
      FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
                WHERE q.event_id = NEW.id AND d.user_id IS NOT NULL AND q.status IN ('available', 'maybe') LOOP
        v_lang := public.bw_series_lang(r.user_id);
        WITH gone AS (
          DELETE FROM public.notifications x
           WHERE x.user_id = r.user_id AND x.reference_id = r.id AND x.type = 'deputy_gig_changed'
             AND x.data ->> 'kind' = 'details' AND NOT coalesce(x.read, false)
          RETURNING x.id)
        SELECT jsonb_agg(id) INTO v_old FROM gone;
        INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
        VALUES (r.user_id, NULL, 'deputy_gig_changed',
          left(public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, 'Gig'))), 250),
          NULL,
          CASE WHEN v_old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('replaces', v_old) END ||
          jsonb_build_object('kind', 'details', 'deputy_request_id', r.id, 'event_title', NEW.title,
                             'event_date', coalesce(NEW.event_date, NEW.date), 'details', to_jsonb(v_details),
                             'skip_push', 'true',
                             'b8_title', left(public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, 'Gig'))), 250),
                             'b8_body', CASE WHEN 'notes' = ANY (v_details) THEN left(coalesce(NEW.notes, ''), 300)
                                             ELSE public.bw_b8_text('details.name.body', v_lang, jsonb_build_object('old', OLD.title)) END),
          false, r.id, 'deputy_request');
      END LOOP;
    END IF;
    RETURN NEW;
  END IF;

  -- With an account: who said yes or maybe (as 086), and now who hasn't
  -- answered yet (278: the address only counts for a yes).
  FOR r IN SELECT q.id, q.status, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
            WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') LOOP
    IF r.user_id IS NULL THEN
      -- 278, 279: by email, every change of the next two minutes in one.
      IF cardinality(v_changes) > 0 OR r.status = 'available' THEN
        -- The address counts for a booked sub, as with an account.
        PERFORM public.bw_sub_email_enqueue(r.id, 'changed',
          CASE WHEN cardinality(v_changes) = 0 THEN ARRAY['address']::text[]
               WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes)) THEN array_append(v_changes, 'address'::text)
               ELSE v_changes END);
      END IF;
    ELSIF cardinality(v_changes) > 0 THEN
      PERFORM public.bw_deputy_notify(r.id, 'changed',
        CASE WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes))
             THEN array_append(v_changes, 'address'::text) ELSE v_changes END);
    ELSIF r.status = 'available' THEN
      PERFORM public.bw_deputy_notify(r.id, 'changed', ARRAY['address']::text[]);
    END IF;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never block the calendar because of a notification.
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_deputy_gig_changed: %', SQLERRM;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_gig_changed() FROM PUBLIC, anon, authenticated;

-- ── 6. 280: a new name or notes, to the band (inbox only) ───────────────────
-- Not when a date, time, load-in or place moved in the same save (that
-- notice goes out), nor for drafts, quotes, personal gigs, cancelled or past
-- events, or a residency's "all upcoming nights".
CREATE OR REPLACE FUNCTION public.bw_trg_event_details_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #280: a title or notes change is a quiet inbox line.
DECLARE
  v_details text[] := '{}';
  v_key text;
  v_lang text;
  v_kind text;
  u uuid;
  v_actor uuid := auth.uid();
  v_old jsonb;
BEGIN
  IF NEW.band_id IS NULL THEN RETURN NULL; END IF;
  IF NEW.title IS DISTINCT FROM OLD.title THEN v_details := array_append(v_details, 'title'::text); END IF;
  -- Notes taken away: nothing to read, nothing to tell.
  IF NEW.notes IS DISTINCT FROM OLD.notes AND nullif(btrim(coalesce(NEW.notes, '')), '') IS NOT NULL THEN
    v_details := array_append(v_details, 'notes'::text);
  END IF;
  IF cardinality(v_details) = 0 THEN RETURN NULL; END IF;
  IF public.bw_b8_event_mark(NEW.id::text) IS NOT NULL THEN RETURN NULL; END IF;
  -- A quote's name and notes are its admins' (178): not while it is one, nor
  -- in the save that confirms it ("Was 'Smith Wedding (quote)'").
  IF lower(coalesce(NEW.status::text, '')) IN ('draft', 'cancelled', 'canceled', 'completed')
     OR lower(coalesce(OLD.status::text, '')) IN ('draft')
     OR public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id)
     OR public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
    RETURN NULL;
  END IF;
  -- Past where the band is (at 9 PM in New York tonight is still to come).
  IF public.bw_b8_event_over(NEW) THEN
    RETURN NULL;
  END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.gig_series_bulk_marks m
                                            WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN
    RETURN NULL;
  END IF;
  v_key := CASE WHEN cardinality(v_details) = 2 THEN 'details.both.title'
                WHEN v_details[1] = 'title' THEN 'details.name.title' ELSE 'details.notes.title' END;
  v_kind := CASE WHEN lower(coalesce(NEW.event_type::text, '')) = 'rehearsal' THEN 'rehearsal' ELSE 'gig' END;
  FOREACH u IN ARRAY public.bw_event_recipient_ids(NEW.id, NEW.band_id, false) LOOP
    CONTINUE WHEN u IS NULL OR u IS NOT DISTINCT FROM v_actor;
    v_lang := public.bw_series_lang(u);
    -- One line per gig: a newer edit replaces an unread older one (the app
    -- drops data.replaces from an open inbox).
    WITH gone AS (
      DELETE FROM public.notifications x
       WHERE x.user_id = u AND x.reference_id = NEW.id AND x.type = 'event_update'
         AND x.data ->> 'kind' = 'details' AND NOT coalesce(x.read, false)
      RETURNING x.id)
    SELECT jsonb_agg(id) INTO v_old FROM gone;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
    VALUES (u, NEW.band_id, 'event_update', left(public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, ''))), 250), NULL,
      CASE WHEN v_old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('replaces', v_old) END ||
      jsonb_build_object('kind', 'details', 'event_id', NEW.id, 'event_title', NEW.title, 'event_type', v_kind,
                         'event_date', coalesce(NEW.event_date, NEW.date), 'details', to_jsonb(v_details),
                         'skip_push', 'true',
                         'b8_title', left(public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, ''))), 250),
                         'b8_body', CASE WHEN 'notes' = ANY (v_details) THEN left(coalesce(NEW.notes, ''), 300)
                                         ELSE public.bw_b8_text('details.name.body', v_lang, jsonb_build_object('old', OLD.title)) END),
      false, NEW.id, 'event');
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_event_details_notice: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_details_notice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_details_notice ON public.events;
CREATE TRIGGER bw_event_details_notice
  AFTER UPDATE OF title, notes ON public.events
  FOR EACH ROW WHEN (NEW.title IS DISTINCT FROM OLD.title OR NEW.notes IS DISTINCT FROM OLD.notes)
  EXECUTE FUNCTION public.bw_trg_event_details_notice();

-- ── 7. 280: a sub reads the gig's notes on their link ───────────────────────
-- 253's extras reader, plus the gig's notes for a sub who said yes or "not
-- sure yet" while the request is open: a sub without an account sees new
-- notes on their page (/deputy.html), a sub with one in their Sub gigs
-- (bw_my_deputy_gigs reads it). Same signature and grants.
CREATE OR REPLACE FUNCTION public.bw_deputy_request_extras(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- b8 12-20 #280: the gig's notes for a sub who said yes or maybe.
DECLARE
  v jsonb;
  v_row public.deputy_requests;
  v_list uuid;
  v_out jsonb;
BEGIN
  v := public.bw_deputy_request_view(p_token);
  IF v IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM public.deputy_requests WHERE token = p_token;
  -- Closed because another sub took the spot.
  v_out := jsonb_build_object('covered', v_row.status = 'cancelled' AND v_row.closed_reason = 'covered');
  -- D-16: the booked sub sees that gig's setlist while the gig is on (182's
  -- view closes a past, cancelled, hidden or orphaned request).
  IF v_row.status = 'available' AND NOT coalesce((v->>'closed')::boolean, false) AND (v->>'status') = 'available' THEN
    SELECT e.setlist_id INTO v_list FROM public.events e WHERE e.id = v_row.event_id;
    v_out := v_out || jsonb_build_object('setlist', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'title', s.title,
               'artist', nullif(btrim(coalesce(s.artist, '')), ''),
               'key', nullif(btrim(coalesce(s.key, '')), ''),
               'bpm', s.bpm,
               'set', ss.set_number
             ) ORDER BY ss.set_number NULLS FIRST, ss.position)
        FROM public.setlist_songs ss
        -- Audit of the release, S2: the band's own songs only, whatever set list the gig names.
        JOIN public.songs s ON s.id = ss.song_id AND s.band_id = v_row.band_id
       WHERE v_list IS NOT NULL AND ss.setlist_id = v_list
    ), '[]'::jsonb));
  END IF;
  -- 280: the band's notes for the gig (what to wear, where to park), to a sub
  -- who said yes or "not sure yet", while the request is open.
  IF v_row.status IN ('available', 'maybe') AND NOT coalesce((v->>'closed')::boolean, false) THEN
    v_out := v_out || jsonb_build_object('notes', (
      SELECT left(nullif(btrim(e.notes), ''), 2000) FROM public.events e WHERE e.id = v_row.event_id));
  END IF;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_extras(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_extras(text) TO anon, authenticated;

COMMIT;
