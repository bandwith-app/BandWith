# -*- coding: utf-8 -*-
"""The four sign-in emails in the person's language (walk 2-I).

Supabase Auth renders them, so the choice is made in the template itself, from
.Data.language (the app keeps it in the account: signUp and
src/lib/i18n/serverLocale.ts), English when it is missing or another one. Each
sentence of a template, as build.py writes it, is the key of its translations,
in the order of LANGS. A sentence with no row here stops the build.
"""
import re

LANGS = ("it", "es", "fr", "de", "pt")
# Two letters of whatever is there ("it-IT" too); a missing value matches none.
PICK = '{{$l := printf "%.2s" (print .Data.language)}}'

WORDS = {
    "Your BandWith code is {{ .Token }}": (
        "Il tuo codice BandWith è {{ .Token }}", "Tu código de BandWith es {{ .Token }}", "Ton code BandWith est {{ .Token }}",
        "Dein BandWith-Code ist {{ .Token }}", "Seu código do BandWith é {{ .Token }}"),
    "Your BandWith code is {{ .Token }}. Copy it and paste it in the app.": (
        "Il tuo codice BandWith è {{ .Token }}. Copialo e incollalo nell’app.", "Tu código de BandWith es {{ .Token }}. Cópialo y pégalo en la app.",
        "Ton code BandWith est {{ .Token }}. Copie-le et colle-le dans l’app.", "Dein BandWith-Code ist {{ .Token }}. Kopiere ihn und füge ihn in der App ein.",
        "Seu código do BandWith é {{ .Token }}. Copie e cole no app."),
    "Confirm your email": ("Conferma la tua email", "Confirma tu correo", "Confirme ton e-mail", "E-Mail bestätigen", "Confirme seu e-mail"),
    "One code": ("Un codice", "Un código", "Un code", "Ein Code", "Um código"),
    "and you&rsquo;re in.": ("e sei dentro.", "y ya estás.", "et c’est parti.", "und du bist drin.", "e você entra."),
    "Copy this code and paste it in BandWith to finish creating your account.": (
        "Copia questo codice e incollalo in BandWith per finire di creare il tuo account.",
        "Copia este código y pégalo en BandWith para terminar de crear tu cuenta.",
        "Copie ce code et colle-le dans BandWith pour finir de créer ton compte.",
        "Kopiere diesen Code und füge ihn in BandWith ein, um dein Konto fertig anzulegen.",
        "Copie este código e cole no BandWith para terminar de criar sua conta."),
    "Your BandWith code is": ("Il tuo codice BandWith è", "Tu código de BandWith es", "Ton code BandWith est", "Dein BandWith-Code ist", "Seu código do BandWith é"),
    "Confirm with this link": ("Conferma con questo link", "Confirmar con este enlace", "Confirmer avec ce lien", "Mit diesem Link bestätigen", "Confirmar com este link"),
    "Get the app": ("Scarica l’app", "Descarga la app", "Télécharge l’app", "Hol dir die App", "Baixe o app"),
    "iPhone and iPad": ("iPhone e iPad", "iPhone y iPad", "iPhone et iPad", "iPhone und iPad", "iPhone e iPad"),
    "Android": ("Android",) * 5,
    "Or stay on the web: it&rsquo;s the same account.": (
        "Oppure resta sul web: è lo stesso account.", "O sigue en la web: es la misma cuenta.", "Ou reste sur le web : c’est le même compte.",
        "Oder bleib im Web: Es ist dasselbe Konto.", "Ou continue na web: é a mesma conta."),
    "Button not working?": ("Il pulsante non funziona?", "¿No funciona el botón?", "Le bouton ne marche pas ?", "Der Button geht nicht?", "O botão não funciona?"),
    "Paste this link into your browser:": (
        "Incolla questo link nel browser:", "Pega este enlace en tu navegador:", "Colle ce lien dans ton navigateur :",
        "Füge diesen Link in deinen Browser ein:", "Cole este link no navegador:"),
    "Not you?": ("Non sei stato tu?", "¿No has sido tú?", "Ce n’est pas toi ?", "Warst du das nicht?", "Não foi você?"),
    "If you didn&rsquo;t sign up for BandWith, ignore this email. No account is created until the address is confirmed.": (
        "Se non ti sei registrato a BandWith, ignora questa email. Nessun account viene creato finché l’indirizzo non è confermato.",
        "Si no te registraste en BandWith, ignora este correo. No se crea ninguna cuenta hasta que se confirme la dirección.",
        "Si tu ne t’es pas inscrit à BandWith, ignore cet e-mail. Aucun compte n’est créé tant que l’adresse n’est pas confirmée.",
        "Wenn du dich nicht bei BandWith registriert hast, ignoriere diese E-Mail. Es wird kein Konto angelegt, bevor die Adresse bestätigt ist.",
        "Se você não se cadastrou no BandWith, ignore este e-mail. Nenhuma conta é criada até o endereço ser confirmado."),
    "BandWith &mdash; your music, your schedule, your way": (
        "BandWith &mdash; la tua musica, la tua agenda, a modo tuo", "BandWith &mdash; tu música, tu agenda, a tu manera",
        "BandWith &mdash; ta musique, ton agenda, à ta façon", "BandWith &mdash; deine Musik, dein Kalender, dein Weg",
        "BandWith &mdash; sua música, sua agenda, do seu jeito"),
    "You&rsquo;re getting this because someone signed up for BandWith with {{ .Email }}.": (
        "Ricevi questa email perché qualcuno si è registrato a BandWith con {{ .Email }}.",
        "Recibes este correo porque alguien se registró en BandWith con {{ .Email }}.",
        "Tu reçois cet e-mail parce que quelqu’un s’est inscrit à BandWith avec {{ .Email }}.",
        "Du bekommst diese E-Mail, weil sich jemand mit {{ .Email }} bei BandWith registriert hat.",
        "Você está recebendo este e-mail porque alguém se cadastrou no BandWith com {{ .Email }}."),
    "Privacy": ("Privacy", "Privacidad", "Confidentialité", "Datenschutz", "Privacidade"),
    "Terms": ("Termini", "Términos", "Conditions", "Nutzungsbedingungen", "Termos"),

    "Reset your BandWith password": (
        "Reimposta la tua password BandWith", "Restablece tu contraseña de BandWith", "Réinitialise ton mot de passe BandWith",
        "Setz dein BandWith-Passwort zurück", "Redefina sua senha do BandWith"),
    "Choose a new password for your BandWith account.": (
        "Scegli una nuova password per il tuo account BandWith.", "Elige una nueva contraseña para tu cuenta de BandWith.",
        "Choisis un nouveau mot de passe pour ton compte BandWith.", "Wähl ein neues Passwort für dein BandWith-Konto.",
        "Escolha uma nova senha para sua conta do BandWith."),
    "Password reset": ("Nuova password", "Nueva contraseña", "Nouveau mot de passe", "Passwort zurücksetzen", "Redefinir senha"),
    "New password,": ("Nuova password,", "Nueva contraseña,", "Nouveau mot de passe,", "Neues Passwort,", "Senha nova,"),
    "same band.": ("stessa band.", "misma banda.", "même groupe.", "selbe Band.", "mesma banda."),
    "We got a request to reset the password for {{ .Email }}. Choose a new one and you&rsquo;re back on stage.": (
        "Ci è stato chiesto di reimpostare la password di {{ .Email }}. Scegline una nuova e torni sul palco.",
        "Nos han pedido restablecer la contraseña de {{ .Email }}. Elige una nueva y vuelves al escenario.",
        "On nous a demandé de réinitialiser le mot de passe de {{ .Email }}. Choisis-en un nouveau et remonte sur scène.",
        "Für {{ .Email }} wurde ein neues Passwort angefordert. Wähl eins, und du stehst wieder auf der Bühne.",
        "Recebemos um pedido para redefinir a senha de {{ .Email }}. Escolha uma nova e volte ao palco."),
    "Set new password": ("Imposta la password", "Crear contraseña", "Choisir le mot de passe", "Neues Passwort wählen", "Criar nova senha"),
    "Didn&rsquo;t ask for this?": ("Non l’hai chiesto tu?", "¿No lo pediste tú?", "Tu n’as rien demandé ?", "Warst du das nicht?", "Não foi você que pediu?"),
    "Ignore this email &mdash; your password stays the same. Nothing changes unless someone opens this link, and it works only once.": (
        "Ignora questa email: la password resta la stessa. Non cambia nulla se nessuno apre questo link, e funziona una volta sola.",
        "Ignora este correo: tu contraseña sigue igual. Nada cambia si nadie abre este enlace, y solo funciona una vez.",
        "Ignore cet e-mail : ton mot de passe reste le même. Rien ne change tant que personne n’ouvre ce lien, et il ne sert qu’une fois.",
        "Ignoriere diese E-Mail: Dein Passwort bleibt gleich. Solange niemand diesen Link öffnet, ändert sich nichts, und er gilt nur einmal.",
        "Ignore este e-mail: sua senha continua a mesma. Nada muda se ninguém abrir este link, e ele só funciona uma vez."),
    "You&rsquo;re getting this because a password reset was requested for {{ .Email }}.": (
        "Ricevi questa email perché è stata chiesta una nuova password per {{ .Email }}.",
        "Recibes este correo porque se pidió restablecer la contraseña de {{ .Email }}.",
        "Tu reçois cet e-mail parce qu’une réinitialisation du mot de passe a été demandée pour {{ .Email }}.",
        "Du bekommst diese E-Mail, weil für {{ .Email }} ein neues Passwort angefordert wurde.",
        "Você está recebendo este e-mail porque pediram para redefinir a senha de {{ .Email }}."),

    "Your BandWith sign-in link": (
        "Il tuo link di accesso a BandWith", "Tu enlace de acceso a BandWith", "Ton lien de connexion BandWith",
        "Dein Anmeldelink für BandWith", "Seu link de acesso ao BandWith"),
    "Tap to sign in to BandWith. No password needed.": (
        "Tocca per entrare in BandWith. Senza password.", "Toca para entrar en BandWith. Sin contraseña.",
        "Touche pour te connecter à BandWith. Sans mot de passe.", "Tippe, um dich bei BandWith anzumelden. Ohne Passwort.",
        "Toque para entrar no BandWith. Sem senha."),
    "Sign-in link": ("Link di accesso", "Enlace de acceso", "Lien de connexion", "Anmeldelink", "Link de acesso"),
    "Your way": ("La strada", "Tu vuelta,", "Ton retour,", "Dein Weg", "Seu caminho"),
    "back in.": ("per rientrare.", "en un toque.", "en un geste.", "zurück.", "de volta."),
    "Tap below to sign in to BandWith as {{ .Email }}. No password needed.": (
        "Tocca qui sotto per entrare in BandWith come {{ .Email }}. Senza password.",
        "Toca abajo para entrar en BandWith como {{ .Email }}. Sin contraseña.",
        "Touche ci-dessous pour te connecter à BandWith avec {{ .Email }}. Sans mot de passe.",
        "Tippe unten, um dich bei BandWith als {{ .Email }} anzumelden. Ohne Passwort.",
        "Toque abaixo para entrar no BandWith como {{ .Email }}. Sem senha."),
    "Sign in": ("Accedi", "Entrar", "Se connecter", "Anmelden", "Entrar"),
    "Ignore this email &mdash; nobody can sign in without this link, and it works only once.": (
        "Ignora questa email: senza questo link nessuno può entrare, e funziona una volta sola.",
        "Ignora este correo: nadie puede entrar sin este enlace, y solo funciona una vez.",
        "Ignore cet e-mail : personne ne peut se connecter sans ce lien, et il ne sert qu’une fois.",
        "Ignoriere diese E-Mail: Ohne diesen Link kann sich niemand anmelden, und er gilt nur einmal.",
        "Ignore este e-mail: ninguém entra sem este link, e ele só funciona uma vez."),
    "You&rsquo;re getting this because a sign-in link was requested for {{ .Email }}.": (
        "Ricevi questa email perché è stato chiesto un link di accesso per {{ .Email }}.",
        "Recibes este correo porque se pidió un enlace de acceso para {{ .Email }}.",
        "Tu reçois cet e-mail parce qu’un lien de connexion a été demandé pour {{ .Email }}.",
        "Du bekommst diese E-Mail, weil für {{ .Email }} ein Anmeldelink angefordert wurde.",
        "Você está recebendo este e-mail porque pediram um link de acesso para {{ .Email }}."),

    "Confirm your new email": (
        "Conferma la nuova email", "Confirma tu nuevo correo", "Confirme ton nouvel e-mail", "Bestätige deine neue E-Mail", "Confirme seu novo e-mail"),
    "Confirm the new address for your BandWith account.": (
        "Conferma il nuovo indirizzo del tuo account BandWith.", "Confirma la nueva dirección de tu cuenta de BandWith.",
        "Confirme la nouvelle adresse de ton compte BandWith.", "Bestätige die neue Adresse deines BandWith-Kontos.",
        "Confirme o novo endereço da sua conta do BandWith."),
    "Change email": ("Cambio email", "Cambio de correo", "Changement d’e-mail", "E-Mail ändern", "Troca de e-mail"),
    "New address,": ("Nuovo indirizzo,", "Nueva dirección,", "Nouvelle adresse,", "Neue Adresse,", "Endereço novo,"),
    "same account.": ("stesso account.", "misma cuenta.", "même compte.", "selbes Konto.", "mesma conta."),
    "Confirm that you want to move your BandWith account from {{ .Email }} to {{ .NewEmail }}. Your band, gigs and calendar come with you.": (
        "Conferma di voler spostare il tuo account BandWith da {{ .Email }} a {{ .NewEmail }}. Band, gig e calendario vengono con te.",
        "Confirma que quieres pasar tu cuenta de BandWith de {{ .Email }} a {{ .NewEmail }}. Tu banda, tus conciertos y tu calendario van contigo.",
        "Confirme que tu veux passer ton compte BandWith de {{ .Email }} à {{ .NewEmail }}. Ton groupe, tes concerts et ton calendrier te suivent.",
        "Bestätige, dass du dein BandWith-Konto von {{ .Email }} auf {{ .NewEmail }} umstellen willst. Band, Gigs und Kalender kommen mit.",
        "Confirme que você quer passar sua conta do BandWith de {{ .Email }} para {{ .NewEmail }}. Sua banda, seus shows e sua agenda vão com você."),
    "Confirm new email": ("Conferma la nuova email", "Confirmar nuevo correo", "Confirmer le nouvel e-mail", "Neue E-Mail bestätigen", "Confirmar novo e-mail"),
    "Ignore this email and your address stays {{ .Email }}. If you didn&rsquo;t request the change, set a new password from the app.": (
        "Ignora questa email e l’indirizzo resta {{ .Email }}. Se non hai chiesto tu il cambio, imposta una nuova password dall’app.",
        "Ignora este correo y tu dirección seguirá siendo {{ .Email }}. Si no pediste el cambio, pon una contraseña nueva desde la app.",
        "Ignore cet e-mail et ton adresse reste {{ .Email }}. Si tu n’as pas demandé ce changement, choisis un nouveau mot de passe dans l’app.",
        "Ignoriere diese E-Mail, und deine Adresse bleibt {{ .Email }}. Wenn du die Änderung nicht angefordert hast, leg in der App ein neues Passwort fest.",
        "Ignore este e-mail e seu endereço continua {{ .Email }}. Se você não pediu a troca, defina uma nova senha no app."),
    "You&rsquo;re getting this because an email change was requested for your BandWith account.": (
        "Ricevi questa email perché è stato chiesto di cambiare l’email del tuo account BandWith.",
        "Recibes este correo porque se pidió cambiar el correo de tu cuenta de BandWith.",
        "Tu reçois cet e-mail parce qu’un changement d’adresse a été demandé pour ton compte BandWith.",
        "Du bekommst diese E-Mail, weil für dein BandWith-Konto eine neue E-Mail-Adresse angefordert wurde.",
        "Você está recebendo este e-mail porque pediram para trocar o e-mail da sua conta do BandWith."),
}

_FILLER = re.compile(r"(?:&#8199;|&#847;)+\s*$")


def _choose(english, others):
    out = "".join(("{{else if" if i else "{{if") + f' eq $l "{lang}"}}}}{words}' for i, (lang, words) in enumerate(zip(LANGS, others)))
    return f"{out}{{{{else}}}}{english}{{{{end}}}}"


def sentence(text):
    """One sentence as the template writes it; a value alone, or signs, stay as they are."""
    core = text.strip()
    if not re.search(r"[A-Za-z]{2}", re.sub(r"&[a-zA-Z]+;|&#\w+;|\{\{.*?\}\}", "", core)):
        return text
    if core not in WORDS:
        raise SystemExit(f"auth_words.py has no translation for: {core!r}")
    return text.replace(core, _choose(core, WORDS[core]), 1)


def subject(english):
    """The subject to paste in the dashboard: the same choice, on one line."""
    return PICK + sentence(english)


def localized(html):
    """A sign-in email, each sentence in the account's language."""
    def node(m):
        text = m.group(1)
        filler = _FILLER.search(text)
        bare = text[: filler.start()] if filler else text
        return f">{sentence(bare)}{filler.group(0) if filler else ''}<"

    head, style, body = re.split(r"(<style>.*?</style>)", html, maxsplit=1, flags=re.S)
    head, body = (re.sub(r">([^<]+)<", node, part) for part in (head, body))
    lang = "".join(("{{else if" if i else "{{if") + f' eq $l "{l}"}}}}{l}' for i, l in enumerate(LANGS)) + "{{else}}en{{end}}"
    head = head.replace('<html lang="en"', f'<html lang="{lang}"')
    return PICK[:-2] + " -}}\n" + head + style + body
