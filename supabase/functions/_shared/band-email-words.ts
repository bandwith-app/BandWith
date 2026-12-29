// The words of the five band emails (invite, invite reminder, "joined", "invite
// expired", welcome) in the reader's language (walk I6), and of the two emails
// to a sub without an account (rehearsal, withdrawn: walk 2-I). The layouts stay the
// generated ones (email-templates.ts): each sentence of a template, as it is
// written there, is the key of its translations. A sentence changed or added in
// a template shows in English until it has its row here, and
// src/lib/__tests__/bandEmails.test.ts fails.
//
// Kept free of other imports than the templates, so the app's tests load it.
import { EMAIL_TEMPLATES, renderEmail, type EmailTemplateName } from "./email-templates.ts";

export type EmailLang = "en" | "it" | "es" | "fr" | "de" | "pt";

/** The profile's language when we have its words, English otherwise. */
export function emailLang(lang: unknown): EmailLang {
  const base = String(lang ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return ["it", "es", "fr", "de", "pt"].includes(base) ? (base as EmailLang) : "en";
}

type Other = Exclude<EmailLang, "en">;

export const BAND_EMAIL_WORDS: Record<string, Record<Other, string>> = {
  // What a sub without an account reads: the rehearsal, poll and withdrawn emails (walk 2-I).
  "Stop these emails": {
    it: "Non ricevere più queste email",
    es: "No recibir más estos correos",
    fr: "Ne plus recevoir ces e-mails",
    de: "Diese E-Mails abbestellen",
    pt: "Parar estes e-mails",
  },
  "Your request for {{EventName}} is withdrawn. Nothing to do.": {
    it: "La richiesta per {{EventName}} è stata ritirata. Non devi fare nulla.",
    es: "La solicitud para {{EventName}} se ha retirado. No tienes que hacer nada.",
    fr: "La demande pour {{EventName}} est retirée. Rien à faire.",
    de: "Die Anfrage für {{EventName}} ist zurückgezogen. Du musst nichts tun.",
    pt: "O pedido para {{EventName}} foi retirado. Você não precisa fazer nada.",
  },
  "No longer needed &middot; {{BandName}}": {
    it: "Non serve più &middot; {{BandName}}",
    es: "Ya no hace falta &middot; {{BandName}}",
    fr: "Plus besoin &middot; {{BandName}}",
    de: "Nicht mehr nötig &middot; {{BandName}}",
    pt: "Não precisa mais &middot; {{BandName}}",
  },
  "Not needed": {
    it: "Questa volta",
    es: "Esta vez",
    fr: "Pas besoin",
    de: "Diesmal",
    pt: "Desta vez",
  },
  "this time.": {
    it: "non serve.",
    es: "no hace falta.",
    fr: "cette fois.",
    de: "nicht nötig.",
    pt: "não precisa.",
  },
  "Hi {{DeputyName}}, {{BandName}} no longer needs a sub for {{EventName}}. Your request is withdrawn: there is nothing to do.{{RehearsalsLine}}": {
    it: "Ciao {{DeputyName}}, a {{BandName}} non serve più un sostituto per {{EventName}}. La richiesta è ritirata: non devi fare nulla.{{RehearsalsLine}}",
    es: "Hola {{DeputyName}}: {{BandName}} ya no necesita un sustituto para {{EventName}}. La solicitud se ha retirado: no tienes que hacer nada.{{RehearsalsLine}}",
    fr: "Salut {{DeputyName}}, {{BandName}} n’a plus besoin d’un remplaçant pour {{EventName}}. La demande est retirée&nbsp;: rien à faire.{{RehearsalsLine}}",
    de: "Hallo {{DeputyName}}, {{BandName}} braucht für {{EventName}} keine Vertretung mehr. Die Anfrage ist zurückgezogen: Du musst nichts tun.{{RehearsalsLine}}",
    pt: "Oi {{DeputyName}}, a banda {{BandName}} não precisa mais de um substituto para {{EventName}}. O pedido foi retirado: você não precisa fazer nada.{{RehearsalsLine}}",
  },
  "Gigs": {
    it: "Gig",
    es: "Conciertos",
    fr: "Concerts",
    de: "Gigs",
    pt: "Shows",
  },
  "Gig": {
    it: "Gig",
    es: "Concierto",
    fr: "Concert",
    de: "Gig",
    pt: "Show",
  },
  "Date": {
    it: "Data",
    es: "Fecha",
    fr: "Date",
    de: "Datum",
    pt: "Data",
  },
  "Where": {
    it: "Dove",
    es: "Dónde",
    fr: "Où",
    de: "Wo",
    pt: "Onde",
  },
  "Your link": {
    it: "Il tuo link",
    es: "Tu enlace",
    fr: "Ton lien",
    de: "Dein Link",
    pt: "Seu link",
  },
  "The reply link you got for this gig now says it is closed. {{BandName}} can ask you again for another date.": {
    it: "Il link di risposta che hai ricevuto per questo gig ora dice che è chiuso. {{BandName}} può richiamarti per un’altra data.",
    es: "El enlace de respuesta que recibiste para este concierto ahora dice que está cerrado. {{BandName}} puede volver a pedirte para otra fecha.",
    fr: "Le lien de réponse reçu pour ce concert indique maintenant qu’il est fermé. {{BandName}} peut te redemander pour une autre date.",
    de: "Dein Antwortlink für diesen Gig zeigt jetzt „geschlossen“. {{BandName}} kann dich für einen anderen Termin erneut anfragen.",
    pt: "O link de resposta que você recebeu para este show agora diz que está fechado. A banda {{BandName}} pode chamar você de novo para outra data.",
  },
  "You&rsquo;re getting this because {{BandName}} asked you to play {{EventName}} through BandWith. You don&rsquo;t need an account.": {
    it: "Ricevi questa email perché {{BandName}} ti ha chiesto di suonare {{EventName}} tramite BandWith. Non ti serve un account.",
    es: "Recibes este correo porque {{BandName}} te pidió tocar {{EventName}} a través de BandWith. No necesitas una cuenta.",
    fr: "Tu reçois cet e-mail parce que {{BandName}} t’a proposé de jouer {{EventName}} via BandWith. Pas besoin de compte.",
    de: "Du bekommst diese E-Mail, weil {{BandName}} dich über BandWith für {{EventName}} angefragt hat. Du brauchst kein Konto.",
    pt: "Você está recebendo este e-mail porque a banda {{BandName}} chamou você para tocar {{EventName}} pelo BandWith. Você não precisa de conta.",
  },
  // The two stores, small, after the main button (walk A5).
  "Get the app": {
    it: "Scarica l’app",
    es: "Descarga la app",
    fr: "Télécharge l’app",
    de: "Hol dir die App",
    pt: "Baixe o app",
  },
  "iPhone and iPad": {
    it: "iPhone e iPad",
    es: "iPhone y iPad",
    fr: "iPhone et iPad",
    de: "iPhone und iPad",
    pt: "iPhone e iPad",
  },
  "Android": {
    it: "Android",
    es: "Android",
    fr: "Android",
    de: "Android",
    pt: "Android",
  },
  "Use {{To}} there and the invite is waiting.": {
    it: "Entra con {{To}} e trovi l’invito.",
    es: "Entra con {{To}} y verás la invitación.",
    fr: "Connecte-toi avec {{To}} et l’invitation t’attend.",
    de: "Melde dich dort mit {{To}} an, die Einladung wartet.",
    pt: "Entre com {{To}} e o convite estará lá.",
  },
  "Use {{To}} there: it&rsquo;s the same account.": {
    it: "Entra con {{To}}: è lo stesso account.",
    es: "Entra con {{To}}: es la misma cuenta.",
    fr: "Connecte-toi avec {{To}}&nbsp;: c’est le même compte.",
    de: "Melde dich dort mit {{To}} an: Es ist dasselbe Konto.",
    pt: "Entre com {{To}}: é a mesma conta.",
  },
  "Join {{BandName}} on BandWith": {
    it: "Entra in {{BandName}} su BandWith",
    es: "Únete a {{BandName}} en BandWith",
    fr: "Rejoins {{BandName}} sur BandWith",
    de: "Komm zu {{BandName}} auf BandWith",
    pt: "Entre na banda {{BandName}} no BandWith",
  },
  "{{InviterName}} invited you to join {{BandName}}.": {
    it: "{{InviterName}} ti ha invitato a entrare in {{BandName}}.",
    es: "{{InviterName}} te ha invitado a unirte a {{BandName}}.",
    fr: "{{InviterName}} t’a invité à rejoindre {{BandName}}.",
    de: "{{InviterName}} hat dich zu {{BandName}} eingeladen.",
    pt: "{{InviterName}} convidou você para a banda {{BandName}}.",
  },
  "Band invite": {
    it: "Invito della band",
    es: "Invitación de banda",
    fr: "Invitation de groupe",
    de: "Einladung zur Band",
    pt: "Convite da banda",
  },
  "Join": {
    it: "Entra in",
    es: "Únete a",
    fr: "Rejoins",
    de: "Komm zu",
    pt: "Entre em",
  },
  "{{InviterName}} wants you in the band. Accept to see gigs, rehearsals and setlists the moment they&rsquo;re scheduled.": {
    it: "{{InviterName}} ti vuole nella band. Accetta per vedere gig, prove e scalette appena vengono fissati.",
    es: "{{InviterName}} te quiere en la banda. Acepta para ver conciertos, ensayos y setlists en cuanto se programen.",
    fr: "{{InviterName}} te veut dans le groupe. Accepte pour voir les concerts, les répétitions et les setlists dès qu’ils sont prévus.",
    de: "{{InviterName}} will dich in der Band. Nimm an und sieh Gigs, Proben und Setlists, sobald sie geplant sind.",
    pt: "{{InviterName}} quer você na banda. Aceite para ver shows, ensaios e setlists assim que forem marcados.",
  },
  "Band": {
    it: "Band",
    es: "Banda",
    fr: "Groupe",
    de: "Band",
    pt: "Banda",
  },
  "Your role": {
    it: "Il tuo ruolo",
    es: "Tu rol",
    fr: "Ton rôle",
    de: "Deine Rolle",
    pt: "Sua função",
  },
  "Invited by": {
    it: "Invitato da",
    es: "Invitado por",
    fr: "Invité par",
    de: "Eingeladen von",
    pt: "Convidado por",
  },
  "Accept invite": {
    it: "Accetta l’invito",
    es: "Aceptar invitación",
    fr: "Accepter l’invitation",
    de: "Einladung annehmen",
    pt: "Aceitar convite",
  },
  "Button not working?": {
    it: "Il pulsante non funziona?",
    es: "¿No funciona el botón?",
    fr: "Le bouton ne marche pas ?",
    de: "Der Button geht nicht?",
    pt: "O botão não funciona?",
  },
  "Paste this link into your browser:": {
    it: "Incolla questo link nel browser:",
    es: "Pega este enlace en tu navegador:",
    fr: "Colle ce lien dans ton navigateur :",
    de: "Füge diesen Link in deinen Browser ein:",
    pt: "Cole este link no navegador:",
  },
  "Not expecting this?": {
    it: "Non te l’aspettavi?",
    es: "¿No lo esperabas?",
    fr: "Tu ne t’y attendais pas ?",
    de: "Nicht erwartet?",
    pt: "Não esperava por isso?",
  },
  "Ignore it &mdash; you won&rsquo;t join any band unless you accept. The invite expires in 7 days.": {
    it: "Ignoralo: non entri in nessuna band se non accetti. L’invito scade tra 7 giorni.",
    es: "Ignóralo: no entras en ninguna banda si no aceptas. La invitación caduca en 7 días.",
    fr: "Ignore-le : tu ne rejoins aucun groupe sans accepter. L’invitation expire dans 7 jours.",
    de: "Ignoriere es: Ohne deine Zusage trittst du keiner Band bei. Die Einladung läuft in 7 Tagen ab.",
    pt: "Ignore: você não entra em nenhuma banda sem aceitar. O convite expira em 7 dias.",
  },
  "BandWith &mdash; your music, your schedule, your way": {
    it: "BandWith &mdash; la tua musica, la tua agenda, a modo tuo",
    es: "BandWith &mdash; tu música, tu agenda, a tu manera",
    fr: "BandWith &mdash; ta musique, ton agenda, à ta façon",
    de: "BandWith &mdash; deine Musik, dein Kalender, dein Weg",
    pt: "BandWith &mdash; sua música, sua agenda, do seu jeito",
  },
  "You&rsquo;re getting this because {{InviterName}} invited {{To}} to a band on BandWith.": {
    it: "Ricevi questa email perché {{InviterName}} ha invitato {{To}} in una band su BandWith.",
    es: "Recibes este correo porque {{InviterName}} invitó a {{To}} a una banda en BandWith.",
    fr: "Tu reçois cet e-mail parce que {{InviterName}} a invité {{To}} dans un groupe sur BandWith.",
    de: "Du bekommst diese E-Mail, weil {{InviterName}} {{To}} zu einer Band auf BandWith eingeladen hat.",
    pt: "Você recebeu este e-mail porque {{InviterName}} convidou {{To}} para uma banda no BandWith.",
  },
  "Privacy": {
    it: "Privacy",
    es: "Privacidad",
    fr: "Confidentialité",
    de: "Datenschutz",
    pt: "Privacidade",
  },
  "Terms": {
    it: "Termini",
    es: "Términos",
    fr: "Conditions",
    de: "Nutzungsbedingungen",
    pt: "Termos",
  },
  "Reminder: {{BandName}} is waiting for you": {
    it: "Promemoria: {{BandName}} ti aspetta",
    es: "Recordatorio: {{BandName}} te espera",
    fr: "Rappel : {{BandName}} t’attend",
    de: "Erinnerung: {{BandName}} wartet auf dich",
    pt: "Lembrete: a banda {{BandName}} espera por você",
  },
  "Your invite to {{BandName}} expires {{ExpiresIn}}.": {
    it: "Il tuo invito in {{BandName}} scade {{ExpiresIn}}.",
    es: "Tu invitación a {{BandName}} caduca {{ExpiresIn}}.",
    fr: "Ton invitation à {{BandName}} expire {{ExpiresIn}}.",
    de: "Deine Einladung zu {{BandName}} läuft {{ExpiresIn}} ab.",
    pt: "Seu convite para {{BandName}} expira {{ExpiresIn}}.",
  },
  "Invite reminder": {
    it: "Promemoria invito",
    es: "Recordatorio de invitación",
    fr: "Rappel d’invitation",
    de: "Erinnerung an die Einladung",
    pt: "Lembrete de convite",
  },
  "The band&rsquo;s": {
    it: "La band",
    es: "La banda",
    fr: "Le groupe",
    de: "Die Band",
    pt: "A banda",
  },
  "still waiting.": {
    it: "ti aspetta ancora.",
    es: "te sigue esperando.",
    fr: "t’attend toujours.",
    de: "wartet noch.",
    pt: "ainda espera.",
  },
  "{{InviterName}} invited you to join {{BandName}}. Your invite expires {{ExpiresIn}} &mdash; accept it before it does.": {
    it: "{{InviterName}} ti ha invitato a entrare in {{BandName}}. L’invito scade {{ExpiresIn}}: accettalo prima.",
    es: "{{InviterName}} te ha invitado a unirte a {{BandName}}. La invitación caduca {{ExpiresIn}}: acéptala antes.",
    fr: "{{InviterName}} t’a invité à rejoindre {{BandName}}. L’invitation expire {{ExpiresIn}} : accepte-la avant.",
    de: "{{InviterName}} hat dich zu {{BandName}} eingeladen. Die Einladung läuft {{ExpiresIn}} ab: Nimm sie vorher an.",
    pt: "{{InviterName}} convidou você para a banda {{BandName}}. O convite expira {{ExpiresIn}}: aceite antes disso.",
  },
  "Expires": {
    it: "Scade",
    es: "Caduca",
    fr: "Expire",
    de: "Läuft ab",
    pt: "Expira",
  },
  "Not for you?": {
    it: "Non fa per te?",
    es: "¿No es para ti?",
    fr: "Ce n’est pas pour toi ?",
    de: "Nichts für dich?",
    pt: "Não é para você?",
  },
  "Ignore this email and the invite simply expires. Nothing else happens.": {
    it: "Ignora questa email e l’invito scade da solo. Non succede altro.",
    es: "Ignora este correo y la invitación caduca sola. No pasa nada más.",
    fr: "Ignore cet e-mail et l’invitation expire toute seule. Rien d’autre ne se passe.",
    de: "Ignoriere diese E-Mail, dann läuft die Einladung einfach ab. Sonst passiert nichts.",
    pt: "Ignore este e-mail e o convite simplesmente expira. Nada mais acontece.",
  },
  "{{NewMemberName}} joined {{BandName}}": {
    it: "{{NewMemberName}} è entrato in {{BandName}}",
    es: "{{NewMemberName}} se ha unido a {{BandName}}",
    fr: "{{NewMemberName}} a rejoint {{BandName}}",
    de: "{{NewMemberName}} ist jetzt bei {{BandName}}",
    pt: "{{NewMemberName}} entrou na banda {{BandName}}",
  },
  "{{NewMemberName}} just joined {{BandName}}.": {
    it: "{{NewMemberName}} è appena entrato in {{BandName}}.",
    es: "{{NewMemberName}} se acaba de unir a {{BandName}}.",
    fr: "{{NewMemberName}} vient de rejoindre {{BandName}}.",
    de: "{{NewMemberName}} ist gerade zu {{BandName}} gekommen.",
    pt: "{{NewMemberName}} acabou de entrar na banda {{BandName}}.",
  },
  "New member": {
    it: "Nuovo membro",
    es: "Nuevo miembro",
    fr: "Nouveau membre",
    de: "Neues Mitglied",
    pt: "Novo membro",
  },
  "is in.": {
    it: "è dei nostri.",
    es: "ya está dentro.",
    fr: "est des nôtres.",
    de: "ist dabei.",
    pt: "entrou.",
  },
  "{{NewMemberName}} just joined {{BandName}}. They can now see your gigs, rehearsals and setlists.": {
    it: "{{NewMemberName}} è appena entrato in {{BandName}}. Ora vede gig, prove e scalette.",
    es: "{{NewMemberName}} se acaba de unir a {{BandName}}. Ya ve vuestros conciertos, ensayos y setlists.",
    fr: "{{NewMemberName}} vient de rejoindre {{BandName}} et voit maintenant vos concerts, répétitions et setlists.",
    de: "{{NewMemberName}} ist gerade zu {{BandName}} gekommen und sieht jetzt eure Gigs, Proben und Setlists.",
    pt: "{{NewMemberName}} acabou de entrar na banda {{BandName}} e já vê os shows, ensaios e setlists.",
  },
  "Open BandWith": {
    it: "Apri BandWith",
    es: "Abrir BandWith",
    fr: "Ouvrir BandWith",
    de: "BandWith öffnen",
    pt: "Abrir o BandWith",
  },
  "Need to change something?": {
    it: "Devi cambiare qualcosa?",
    es: "¿Quieres cambiar algo?",
    fr: "Besoin de changer quelque chose ?",
    de: "Etwas ändern?",
    pt: "Precisa mudar algo?",
  },
  "You can update their role or remove them anytime from the band&rsquo;s member list in the app.": {
    it: "Puoi cambiare il suo ruolo o rimuoverlo quando vuoi dalla lista dei membri della band, nell’app.",
    es: "Puedes cambiar su rol o quitarlo cuando quieras desde la lista de miembros de la banda, en la app.",
    fr: "Tu peux changer son rôle ou retirer cette personne à tout moment dans la liste des membres du groupe, dans l’app.",
    de: "Du kannst die Rolle jederzeit ändern oder die Person entfernen, in der Mitgliederliste der Band in der App.",
    pt: "Você pode mudar a função ou remover a pessoa quando quiser, na lista de membros da banda no app.",
  },
  "You&rsquo;re getting this because you&rsquo;re an admin of {{BandName}} on BandWith.": {
    it: "Ricevi questa email perché sei admin di {{BandName}} su BandWith.",
    es: "Recibes este correo porque eres admin de {{BandName}} en BandWith.",
    fr: "Tu reçois cet e-mail parce que tu es admin de {{BandName}} sur BandWith.",
    de: "Du bekommst diese E-Mail, weil du Admin von {{BandName}} auf BandWith bist.",
    pt: "Você recebeu este e-mail porque é admin da banda {{BandName}} no BandWith.",
  },
  "{{InviteeName}}&rsquo;s invite to {{BandName}} expired": {
    it: "L’invito di {{InviteeName}} in {{BandName}} è scaduto",
    es: "La invitación de {{InviteeName}} a {{BandName}} ha caducado",
    fr: "L’invitation de {{InviteeName}} à {{BandName}} a expiré",
    de: "Die Einladung von {{InviteeName}} zu {{BandName}} ist abgelaufen",
    pt: "O convite de {{InviteeName}} para {{BandName}} expirou",
  },
  "Your invite to {{InviteeName}} for {{BandName}} expired": {
    it: "L’invito a {{InviteeName}} per {{BandName}} è scaduto",
    es: "Tu invitación a {{InviteeName}} para {{BandName}} ha caducado",
    fr: "Ton invitation à {{InviteeName}} pour {{BandName}} a expiré",
    de: "Deine Einladung an {{InviteeName}} für {{BandName}} ist abgelaufen",
    pt: "Seu convite a {{InviteeName}} para {{BandName}} expirou",
  },
  "The invite wasn&rsquo;t accepted in time. Send a new one in a tap.": {
    it: "L’invito non è stato accettato in tempo. Mandane un altro con un tocco.",
    es: "La invitación no se aceptó a tiempo. Envía otra con un toque.",
    fr: "L’invitation n’a pas été acceptée à temps. Renvoies-en une d’un geste.",
    de: "Die Einladung wurde nicht rechtzeitig angenommen. Schick mit einem Tipp eine neue.",
    pt: "O convite não foi aceito a tempo. Envie outro com um toque.",
  },
  "Invite expired": {
    it: "Invito scaduto",
    es: "Invitación caducada",
    fr: "Invitation expirée",
    de: "Einladung abgelaufen",
    pt: "Convite expirado",
  },
  "This invite": {
    it: "Questo invito",
    es: "Esta invitación",
    fr: "Cette invitation",
    de: "Diese Einladung",
    pt: "Este convite",
  },
  "ran out.": {
    it: "è scaduto.",
    es: "ha caducado.",
    fr: "a expiré.",
    de: "ist abgelaufen.",
    pt: "expirou.",
  },
  "The invite you sent to {{InviteeName}} for {{BandName}} wasn&rsquo;t accepted within 7 days, so it no longer works. Send a new one when you&rsquo;re ready.": {
    it: "L’invito che hai mandato a {{InviteeName}} per {{BandName}} non è stato accettato entro 7 giorni, quindi non funziona più. Mandane un altro quando vuoi.",
    es: "La invitación que enviaste a {{InviteeName}} para {{BandName}} no se aceptó en 7 días, así que ya no funciona. Envía otra cuando quieras.",
    fr: "L’invitation envoyée à {{InviteeName}} pour {{BandName}} n’a pas été acceptée en 7 jours : elle ne marche plus. Renvoies-en une quand tu veux.",
    de: "Deine Einladung an {{InviteeName}} für {{BandName}} wurde nicht innerhalb von 7 Tagen angenommen und gilt nicht mehr. Schick eine neue, wenn du willst.",
    pt: "O convite que você enviou a {{InviteeName}} para {{BandName}} não foi aceito em 7 dias e não funciona mais. Envie outro quando quiser.",
  },
  "Invited": {
    it: "Invitato",
    es: "Invitado",
    fr: "Personne invitée",
    de: "Eingeladen",
    pt: "Pessoa convidada",
  },
  "Role": {
    it: "Ruolo",
    es: "Rol",
    fr: "Rôle",
    de: "Rolle",
    pt: "Função",
  },
  "Send a new invite": {
    it: "Manda un nuovo invito",
    es: "Enviar otra invitación",
    fr: "Envoyer une nouvelle invitation",
    de: "Neue Einladung senden",
    pt: "Enviar novo convite",
  },
  "Why did it expire?": {
    it: "Perché è scaduto?",
    es: "¿Por qué ha caducado?",
    fr: "Pourquoi a-t-elle expiré ?",
    de: "Warum ist sie abgelaufen?",
    pt: "Por que expirou?",
  },
  "Invites last 7 days to keep your band private. Old links stop working, so nobody can join with a forgotten one.": {
    it: "Gli inviti durano 7 giorni per proteggere la tua band. I vecchi link smettono di funzionare, così nessuno entra con uno dimenticato.",
    es: "Las invitaciones duran 7 días para proteger tu banda. Los enlaces antiguos dejan de funcionar, así nadie entra con uno olvidado.",
    fr: "Les invitations durent 7 jours pour protéger ton groupe. Les anciens liens ne marchent plus : personne n’entre avec un lien oublié.",
    de: "Einladungen gelten 7 Tage, damit deine Band privat bleibt. Alte Links funktionieren nicht mehr, so kommt niemand mit einem vergessenen Link rein.",
    pt: "Os convites duram 7 dias para manter sua banda privada. Links antigos deixam de funcionar, assim ninguém entra com um esquecido.",
  },
  "Welcome to BandWith": {
    it: "Benvenuto in BandWith",
    es: "Te damos la bienvenida a BandWith",
    fr: "Bienvenue sur BandWith",
    de: "Willkommen bei BandWith",
    pt: "Boas-vindas ao BandWith",
  },
  "Your music, your schedule, your way. Here&rsquo;s how to get going.": {
    it: "La tua musica, la tua agenda, a modo tuo. Ecco come iniziare.",
    es: "Tu música, tu agenda, a tu manera. Así se empieza.",
    fr: "Ta musique, ton agenda, à ta façon. Voici comment démarrer.",
    de: "Deine Musik, dein Kalender, dein Weg. So legst du los.",
    pt: "Sua música, sua agenda, do seu jeito. Veja como começar.",
  },
  "Welcome{{NameSuffix}}": {
    it: "Ciao{{NameSuffix}}",
    es: "Hola{{NameSuffix}}",
    fr: "Bienvenue{{NameSuffix}}",
    de: "Willkommen{{NameSuffix}}",
    pt: "Olá{{NameSuffix}}",
  },
  "Your music.": {
    it: "La tua musica.",
    es: "Tu música.",
    fr: "Ta musique.",
    de: "Deine Musik.",
    pt: "Sua música.",
  },
  "Your schedule.": {
    it: "La tua agenda.",
    es: "Tu agenda.",
    fr: "Ton agenda.",
    de: "Dein Kalender.",
    pt: "Sua agenda.",
  },
  "Your way.": {
    it: "A modo tuo.",
    es: "A tu manera.",
    fr: "À ta façon.",
    de: "Dein Weg.",
    pt: "Do seu jeito.",
  },
  "Your account is ready. Gigs, rehearsals, quotes and setlists now live in one calendar your whole band can see.": {
    it: "Il tuo account è pronto. Gig, prove, preventivi e scalette ora stanno in un solo calendario che tutta la band può vedere.",
    es: "Tu cuenta está lista. Conciertos, ensayos, presupuestos y setlists viven ahora en un solo calendario que ve toda la banda.",
    fr: "Ton compte est prêt. Concerts, répétitions, devis et setlists sont réunis dans un seul calendrier que tout le groupe peut voir.",
    de: "Dein Konto ist bereit. Gigs, Proben, Angebote und Setlists stehen jetzt in einem Kalender, den die ganze Band sieht.",
    pt: "Sua conta está pronta. Shows, ensaios, orçamentos e setlists agora ficam em um só calendário que a banda toda vê.",
  },
  "Shared calendars": {
    it: "Calendari condivisi",
    es: "Calendarios compartidos",
    fr: "Calendriers partagés",
    de: "Geteilte Kalender",
    pt: "Calendários compartilhados",
  },
  "Automated quotes": {
    it: "Preventivi automatici",
    es: "Presupuestos automáticos",
    fr: "Devis automatiques",
    de: "Automatische Angebote",
    pt: "Orçamentos automáticos",
  },
  "Rehearsal costs": {
    it: "Costi delle prove",
    es: "Gastos de ensayo",
    fr: "Frais de répétition",
    de: "Probenkosten",
    pt: "Custos de ensaio",
  },
  "Setlist builder": {
    it: "Crea scalette",
    es: "Creador de setlists",
    fr: "Créateur de setlists",
    de: "Setlist-Editor",
    pt: "Montador de setlists",
  },
  "Get going in five minutes": {
    it: "Parti in cinque minuti",
    es: "Empieza en cinco minutos",
    fr: "Démarre en cinq minutes",
    de: "In fünf Minuten startklar",
    pt: "Comece em cinco minutos",
  },
  "Set up your band": {
    it: "Crea la tua band",
    es: "Monta tu banda",
    fr: "Crée ton groupe",
    de: "Richte deine Band ein",
    pt: "Monte sua banda",
  },
  "Create a band, join one with an invite code, or go solo with your own calendar.": {
    it: "Crea una band, entra in una con un codice invito o vai da solo con il tuo calendario.",
    es: "Crea una banda, únete a una con un código de invitación o ve en solitario con tu propio calendario.",
    fr: "Crée un groupe, rejoins-en un avec un code d’invitation ou joue en solo avec ton calendrier.",
    de: "Gründe eine Band, tritt mit einem Einladungscode einer bei oder starte solo mit deinem eigenen Kalender.",
    pt: "Crie uma banda, entre em uma com um código de convite ou siga solo com seu próprio calendário.",
  },
  "Add your first gig": {
    it: "Aggiungi il primo gig",
    es: "Añade tu primer concierto",
    fr: "Ajoute ton premier concert",
    de: "Trag deinen ersten Gig ein",
    pt: "Adicione seu primeiro show",
  },
  "Date, venue and fee &mdash; everyone in the band sees it the moment you save.": {
    it: "Data, locale e compenso: tutta la band lo vede appena salvi.",
    es: "Fecha, sala y caché: toda la banda lo ve en cuanto guardas.",
    fr: "Date, salle et cachet : tout le groupe le voit dès que tu enregistres.",
    de: "Datum, Location und Gage: Die ganze Band sieht es, sobald du speicherst.",
    pt: "Data, local e cachê: a banda toda vê assim que você salva.",
  },
  "Bring the band in": {
    it: "Porta dentro la band",
    es: "Suma a la banda",
    fr: "Fais entrer le groupe",
    de: "Hol die Band dazu",
    pt: "Traga a banda",
  },
  "Invite members by email or share a link. Roles keep admins and members apart.": {
    it: "Invita i membri via email o condividi un link. I ruoli distinguono admin e membri.",
    es: "Invita por correo o comparte un enlace. Los roles separan a admins y miembros.",
    fr: "Invite les membres par e-mail ou partage un lien. Les rôles distinguent admins et membres.",
    de: "Lade per E-Mail ein oder teile einen Link. Rollen trennen Admins und Mitglieder.",
    pt: "Convide por e-mail ou compartilhe um link. As funções separam admins e membros.",
  },
  "You&rsquo;re getting this because you created a BandWith account with {{To}}.": {
    it: "Ricevi questa email perché hai creato un account BandWith con {{To}}.",
    es: "Recibes este correo porque creaste una cuenta de BandWith con {{To}}.",
    fr: "Tu reçois cet e-mail parce que tu as créé un compte BandWith avec {{To}}.",
    de: "Du bekommst diese E-Mail, weil du mit {{To}} ein BandWith-Konto erstellt hast.",
    pt: "Você recebeu este e-mail porque criou uma conta BandWith com {{To}}.",
  },
};

/** The words send-email puts into a template: the role, when an invite expires, the stand-ins for a missing name. */
export const BAND_EMAIL_VALUES: Record<EmailLang, {
  musician: string;
  admin: string;
  today: string;
  tomorrow: string;
  inDays: (days: number) => string;
  yourBand: string;
  bandmate: string;
  newMember: string;
  invitee: string;
}> = {
  en: { musician: "Musician", admin: "Admin", today: "today", tomorrow: "tomorrow", inDays: (n) => `in ${n} days`, yourBand: "your band", bandmate: "Your bandmate", newMember: "A new member", invitee: "your invitee" },
  it: { musician: "Musicista", admin: "Admin", today: "oggi", tomorrow: "domani", inDays: (n) => `tra ${n} giorni`, yourBand: "la tua band", bandmate: "Un compagno di band", newMember: "Un nuovo membro", invitee: "la persona invitata" },
  es: { musician: "Músico", admin: "Admin", today: "hoy", tomorrow: "mañana", inDays: (n) => `en ${n} días`, yourBand: "tu banda", bandmate: "Alguien de tu banda", newMember: "Un nuevo miembro", invitee: "la persona invitada" },
  fr: { musician: "Musicien", admin: "Admin", today: "aujourd’hui", tomorrow: "demain", inDays: (n) => `dans ${n} jours`, yourBand: "ton groupe", bandmate: "Un membre du groupe", newMember: "Un nouveau membre", invitee: "la personne invitée" },
  de: { musician: "Musiker", admin: "Admin", today: "heute", tomorrow: "morgen", inDays: (n) => `in ${n} Tagen`, yourBand: "deine Band", bandmate: "Jemand aus deiner Band", newMember: "Ein neues Mitglied", invitee: "die eingeladene Person" },
  pt: { musician: "Músico", admin: "Admin", today: "hoje", tomorrow: "amanhã", inDays: (n) => `em ${n} dias`, yourBand: "sua banda", bandmate: "Alguém da sua banda", newMember: "Um novo membro", invitee: "a pessoa convidada" },
};

/** "Musician" / "Admin" as the reader says it; any other role as it is. */
export const roleInLang = (role: string, lang: EmailLang): string =>
  role === "Musician" ? BAND_EMAIL_VALUES[lang].musician : role === "Admin" ? BAND_EMAIL_VALUES[lang].admin : role;

// The preheader ends in blank filler the inbox list reads past: not part of the sentence.
const FILLER = /(?:&#8199;|&#847;)+\s*$/;

const translate = (text: string, lang: Other): string => {
  const filler = FILLER.exec(text)?.[0] ?? "";
  const bare = text.slice(0, text.length - filler.length);
  const core = bare.trim();
  const words = BAND_EMAIL_WORDS[core]?.[lang];
  return words ? bare.replace(core, () => words) + filler : text;
};

/** The template with its sentences in `lang`, before any value is put in. */
export function templateInLang(name: EmailTemplateName, lang: EmailLang): { subject: string; html: string } {
  const t = EMAIL_TEMPLATES[name];
  if (lang === "en") return t;
  return {
    subject: translate(t.subject, lang),
    html: t.html
      .replace('<html lang="en"', `<html lang="${lang}"`)
      .replace(/>([^<]+)</g, (_m, text: string) => `>${translate(text, lang)}<`),
  };
}

export const renderBandEmail = (name: EmailTemplateName, vars: Record<string, string>, lang: unknown): { subject: string; html: string } =>
  renderEmail(name, vars, templateInLang(name, emailLang(lang)));

/** The reader's own language; without one (no account yet), the other person's: for an invite, who sent it. */
export const readerLang = (reader: unknown, otherwise?: unknown): EmailLang => emailLang(String(reader ?? "").trim() ? reader : otherwise);
