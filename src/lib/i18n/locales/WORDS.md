# The words of the app, one per thing and per language

The English text is the key; these are the words the translations use for it.
Pick from this list before you write a new string: a thing has the same name on
every screen, in the messages the band gets and in the Academy.
`src/lib/i18n/__tests__/oneWord.test.ts` fails when a string uses another one.

| English | Italian | German | Spanish | French | Portuguese (Brazil) |
| --- | --- | --- | --- | --- | --- |
| setlist | scaletta (f.) | Setlist (die) | setlist (la) | setlist (la) | setlist (a) |
| gig | gig (il) | Gig (der) | concierto | concert | show |
| rehearsal | prova | Probe | ensayo | répétition | ensaio |
| sub (a musician) | sostituto | Vertretung | sustituto | remplaçant | substituto |
| sub gigs (the page) | Gig da sostituto | Vertretungen | Conciertos como sustituto | Remplacements | Shows como substituto |
| chart (bars and chords) | griglia | Akkordchart (das) | cuadro (de acordes) | grille | grade (de acordes) |
| score, chart as a file | spartito | Noten | partitura | partition | partitura |
| rider | rider | Rider | rider | fiche technique | rider |
| lineup | formazione | Besetzung | formación | formation | formação |
| playback (runs the tracks and moves everyone's screen) | regia | Regie | cabina | régie | cabine |
| the 1 (where bar 1 starts: what is moved, the flag on Track's timeline) | l’uno (m.) | die 1 | el 1 | le 1 | o 1 |
| pickup (how early the band comes in; never moves the 1, not on Track) | levare | Auftakt | anacrusa | levée | anacruse |
| band leader | Leader | Bandleader | Líder | Leader | Líder |
| fee | compenso | Gage | caché | cachet | cachê |
| input, channel (stage) | canale | Kanal | canal | voie | canal |
| notification | notifica | Mitteilung | notificación | notification | notificação |
| Play in sync (the button) | Play in sync | Synchron abspielen | Play en sincronía | Lire en synchro | Tocar em sincronia |

## "Live" is the real gig only

"Live" (never translated) names the night on stage and nothing else. A rehearsal says rehearsal; a screen or a sentence
that serves both says neither. `liveOnlyGig.test.ts` fails on a new "Live" that isn't in its list of gig phrases.
The iPhone Focus keeps its name, "BandWith Live": people have already made it.

| English | Italian | German | Spanish | French | Portuguese (Brazil) |
| --- | --- | --- | --- | --- | --- |
| Ask to practice (from the song: an admin asks the band; a member, for themselves or as an idea for the band) | Chiedi di studiarlo | Zum Üben schicken | Pedir que la practiquen | Demander de le travailler | Pedir para praticar |
| {name}’s idea (a member’s, in the ask) | Idea di {name} | Idee von {name} | Idea de {name} | Idée de {name} | Ideia de {name} |
| Mark practiced → Practiced | Segna provato → Provato | Als geübt markieren → Geübt | Marcar practicado → Practicado | Marquer travaillé → Travaillé | Marcar praticado → Praticado |
| Practice (alone) | Esercitati | Üben | Practicar | Travailler | Praticar |
| Rehearse | In prova | Proben | Ensayar | Répéter | Ensaiar |
| Live (the gig) | Live | Live | Live | Live | Live |
| while you play (gig or rehearsal) | mentre suoni | beim Spielen | mientras tocas | quand tu joues / pendant que tu joues | enquanto você toca |
| the band’s screens (they follow the song) | gli schermi della band | die Bildschirme der Band | las pantallas de la banda | les écrans du groupe | as telas da banda |

## How we write

- Like a musician of that country says it: short, never word for word.
- One reader, so "tu", "du", "tú", "você". The client and the venue read one form too, on every
  page, email, message and PDF: "tu", "du", "tú", "você", and "vous" in French
  (`clientOneForm.test.ts` keeps it).
- Portuguese is Brazilian: "arquivo", "salvar", "compartilhar", "você".
- For the client a gig is their event: "evento", "concerto", "Veranstaltung".
  In a residency Italian says "serata" for one night.
- A gig the band cancelled, on the pages outside the app (quote, rider, contract): "This date has been called off",
  "Questa data è stata annullata", "Dieser Termin wurde abgesagt", "Esta fecha se ha cancelado", "Cette date a été
  annulée", "Esta data foi cancelada". The same sentence on the three, and no word about giving money back.
- Italian: how many of a group is "su" ("3 su 5 ci sono"), where you are is "di" ("Pagina 1 di 3").
- "Are you in?" and its answer say the same verb: "Ci sei?" "Ci sono", "Bist du dabei?" "Bin dabei",
  "¿Te apuntas?" "Me apunto", "Tu viens ?" "Je viens". Never "Tu en es".
  What the page says afterwards keeps the verb: "Tu viens", never "Présent" or "Tu participes à".
- What somebody else answered is told about them, not in their voice: "Viene", "Dabei", "Va", "Vient",
  "Vai" (`t('Going', { context: 'member' })`; in the lineup's rows `CONFIRMED|member`, `DECLINED|member`).
- The site (`site/src/i18n/dict`) and the handbook say these words too: `site/test/app-words.test.ts`
  and `src/lib/handbookLabels.test.ts` compare them with the app.
- "sub" for a subwoofer (the PA package) is not a musician: leave it.

- On the Spanish site a chord chart is a "cifrado" ("cifrados de iReal Pro"): it is what people say and
  type. "Cuadro de acordes" is the app's screen, "Cuadro" its tab. "Bolos" stays in titles, descriptions
  and big headings, where people search for it; "conciertos" everywhere else.

## The main button

- The main button of a page or a sheet is one or two large words, the verb a person would say: "Save", "Send",
  "Reply", "Mark as paid". What it is about goes in the line above it (`BottomAction`, `about`), only when the
  screen doesn't already say it. Screen readers hear the whole sentence (`spoken`).
- What sends to somebody, takes money, deletes or can't be undone keeps who or what in sight, on the button or
  in that line. A delete is never a bare "Yes".
- The same action, the same word: "Save" for what is already there (never "Save changes", "Save chords"),
  "Add" for what goes into a list, "Create" for something new, "Send" for what leaves for a person, "Remind"
  for asking again, "Continue" to go on, "Stay" to not leave, "Create band" everywhere.
- `src/lib/i18n/__tests__/mainButtons.test.ts` reads every main button in the six languages. The few kept long are
  listed there, each with its reason.

## One name per action

The same action has the same name on every page. `oneWord.test.ts` ("one name per action") keeps the names we left
from coming back.

| What it does | English | Italian | German | Spanish | French | Portuguese |
| --- | --- | --- | --- | --- | --- | --- |
| shows the way there | Directions | Indicazioni | Route | Cómo llegar | Itinéraire | Como chegar |
| the way into a band somebody else made | Join a band | Entra in una band | Tritt einer Band bei | Únete a una banda | Rejoins un groupe | Entre em uma banda |
| the button that lets you in | Join | Entra | Beitreten | Unirme | Rejoindre | Entrar |
| closes a notice that only needs closing | Close | Chiudi | Schließen | Cerrar | Fermer | Fechar |
| empties a field, a search or a filter; nothing is lost | Clear | Cancella | Leeren | Borrar | Effacer | Limpar |
| takes something away for good | Delete | Elimina | Löschen | Eliminar | Supprimer | Excluir |

- The four entries of Create are all "New …": gig, rehearsal, quote, personal gig.
- Emptying is never said with the word of deleting, nor the other way round: a search is "geleert", a poll "gelöscht".
  Two are their own: "Clear filter" is "Togli filtro" and "Quitar filtro" in Italian and Spanish. The "Clear" beside
  the notifications deletes them, so it has its own key, `t('Clear', { context: 'notifications' })`. The eraser
  ("Rub out") is a third thing: "Cancella", "Wegradieren", "Borrar", "Effacer", "Apagar". In Portuguese "apagar" also
  deletes (a message, a recording), never empties.
- "No match for …" answers what somebody typed. A filter alone with nothing behind it is "Nothing in “Accepted”": "Niente in",
  "Nichts unter", "Nada en", "Rien dans", "Nada em", with the filter's own word.
- "Close" when nothing else happens. "Continue" when something comes after it. "Done" when it ends a piece of work.
  Never "OK" or "Got it".

## Money has a direction

English says "owed" and "due" both ways. Every other language says who pays whom:

| Way | Who reads it | Italian | German | Spanish | French | Portuguese |
| --- | --- | --- | --- | --- | --- | --- |
| the band pays its musicians | an admin (`toPay`) | da pagare | auszuzahlen | por pagar | à verser | a pagar |
| a musician waits for the fee | the musician | da ricevere | offen | pendiente | dû | a receber |
| the client pays the band | an admin (`toCollect`) | da incassare | offen | por cobrar | à encaisser | a receber |
| the client pays the band | the client | da pagare | offen | pendiente | à payer | a pagar |

A screen that both an admin and the musician open passes the context by who is reading:
`t('Owed', { ...(isAdmin && { context: 'toPay' }) })`. A new text about money still to move goes in the
table of `oneWord.test.ts` ("who pays whom").

## One English word, two meanings

When a word means two things, give each its own key with a context,
`t('Next', { context: 'song' })` reads `"Next|song"`:

| Key | Where | Italian |
| --- | --- | --- |
| Next | a button that goes on | Avanti |
| Next, song | the song after this one | Prossimo |
| COMING UP | gigs ahead | IN ARRIVO |
| COMING UP, payouts | money the band still pays out | DA PAGARE |
| None yet, kit | a gear kit | Ancora nessuno |
| Confirmed, count | several gigs | Confermati |
| Going, member | another person’s answer | Viene |
| Going, tile | the box that opens who comes | Chi c’è |
| To-dos, tile | the box that opens them | Da fare |
| Email, channel | "Sent via email", inside a sentence | email |
| My key, pill | the short label where three share a row | Tonalità |

The same goes for gender and number: "None", "Ready" or "Declined" next to
a feminine or a plural thing need their own key.

Instruments and roles are translated when they are the app's own ("Drums",
"Band leader") and stay as typed when someone wrote them. Show them with
`instrumentText` or `memberRoleLabel`, never raw.
