/**
 * Strings of What's new (src/lib/whatsNew.ts: the release's items, the cards
 * and the "New" badge). Kept apart like locales/tour.ts; index.ts merges them
 * in. Same register as the app: tu / du / tú, você. A test checks that every
 * item of src/lib/whatsNew.ts has its title and text here in every language.
 */
import type { Dictionary } from '../index';

type Locale = 'it' | 'es' | 'fr' | 'de' | 'pt';

const rows: Record<string, Record<Locale, string>> = {
  // Cards and badge
  New: { it: 'Novità', es: 'Nuevo', fr: 'Nouveau', de: 'Neu', pt: 'Novo' },
  'New · {step} of {total}': {
    it: 'Novità · {step} di {total}',
    es: 'Nuevo · {step} de {total}',
    fr: 'Nouveau · {step} sur {total}',
    de: 'Neu · {step} von {total}',
    pt: 'Novo · {step} de {total}',
  },
  'Close What’s new': {
    it: 'Chiudi le novità',
    es: 'Cerrar las novedades',
    fr: 'Fermer les nouveautés',
    de: 'Neuigkeiten schließen',
    pt: 'Fechar as novidades',
  },
  'What’s new in BandWith': {
    it: 'Novità in BandWith',
    es: 'Novedades en BandWith',
    fr: 'Nouveautés dans BandWith',
    de: 'Neu in BandWith',
    pt: 'Novidades no BandWith',
  },

  // Release 2026-12-live-v2 (copy approved 29 Nov)
  "See all in the Academy": {
    it: "Vedi tutto nell’Academy",
    es: "Ver todo en la Academy",
    fr: "Tout voir dans l’Academy",
    de: "Alles in der Academy",
    pt: "Ver tudo na Academy",
  },
  "The new Live": {
    it: "Il nuovo Live",
    es: "El nuevo En directo",
    fr: "Le nouveau Live",
    de: "Das neue Live",
    pt: "O novo Ao vivo",
  },
  "One Play starts the song for the whole band, with a count-in. Follow keeps up even without signal (over Bluetooth), chords change right on the beat, and on iPad and Duo the full screen keeps the setlist next to the song.": {
    it: "Un solo Play fa partire il brano per tutta la band, con il conteggio. Segui il leader resta al passo anche senza campo (via Bluetooth), gli accordi cambiano esattamente sul tempo e su iPad e Duo lo schermo intero tiene la scaletta accanto al brano.",
    es: "Un solo Play arranca la canción para toda la banda, con cuenta. Seguir al líder sigue el ritmo incluso sin señal (por Bluetooth), los acordes cambian justo a tiempo y en iPad y Duo la pantalla completa deja el setlist junto a la canción.",
    fr: "Un seul Play lance le morceau pour tout le groupe, avec un décompte. Suivre le leader suit même sans réseau (en Bluetooth), les accords changent pile sur le temps, et sur iPad et Duo le plein écran garde la setlist à côté du morceau.",
    de: "Ein Play startet den Song für die ganze Band, mit Einzählen. Leader folgen bleibt auch ohne Netz dran (über Bluetooth), Akkorde wechseln genau auf dem Schlag, und auf iPad und Duo zeigt der Vollbildmodus die Setlist neben dem Song.",
    pt: "Um só Play começa a música para a banda toda, com contagem. Seguir o líder acompanha mesmo sem sinal (por Bluetooth), os acordes mudam bem no tempo e no iPad e no Duo a tela cheia mantém o setlist ao lado da música.",
  },
  "Your turn, at the top of Home": {
    it: "Tocca a te, in cima alla Home",
    es: "Te toca, arriba en Inicio",
    fr: "À toi, en haut de l’accueil",
    de: "Du bist dran, oben auf Start",
    pt: "Sua vez, no topo do Início",
  },
  "Home opens with one list of what needs you: gigs to confirm, payouts, polls, songs to practise, invites. Each line has its own button. When it’s empty, you’re all caught up.": {
    it: "La Home si apre con un’unica lista di ciò che aspetta te: gig da confermare, pagamenti, sondaggi, brani da studiare, inviti. Ogni riga ha il suo pulsante. Quando è vuota, sei in pari.",
    es: "Inicio se abre con una sola lista de lo que te necesita: conciertos por confirmar, pagos, encuestas, canciones para practicar, invitaciones. Cada línea tiene su botón. Cuando está vacía, lo tienes todo al día.",
    fr: "L’accueil s’ouvre sur une seule liste de ce qui t’attend : concerts à confirmer, paiements, sondages, morceaux à travailler, invitations. Chaque ligne a son bouton. Quand elle est vide, tu es à jour.",
    de: "Start öffnet mit einer Liste von allem, was auf dich wartet: Gigs zum Bestätigen, Auszahlungen, Umfragen, Songs zum Üben, Einladungen. Jede Zeile hat ihren eigenen Button. Ist sie leer, bist du auf dem neuesten Stand.",
    pt: "O Início abre com uma lista só do que precisa de você: shows para confirmar, pagamentos, enquetes, músicas para praticar, convites. Cada linha tem seu botão. Quando está vazia, está tudo em dia.",
  },
  "Practise at home": {
    it: "Studia a casa",
    es: "Practica en casa",
    fr: "Travaille chez toi",
    de: "Zu Hause üben",
    pt: "Pratique em casa",
  },
  "Run a song or a whole set on your own, with the same chords, lyrics and click as on stage. Your tempo and notes stay private. You don’t need a band for it.": {
    it: "Suona un brano o un intero set da solo, con gli stessi accordi, testi e click del palco. Il tuo tempo e le tue note restano privati. Non serve una band.",
    es: "Toca una canción o un set entero tú solo, con los mismos acordes, letras y clic que en el escenario. Tu tempo y tus notas son privados. No necesitas una banda.",
    fr: "Joue un morceau ou un set entier seul, avec les mêmes accords, paroles et clic que sur scène. Ton tempo et tes notes restent privés. Pas besoin de groupe.",
    de: "Spiel einen Song oder ein ganzes Set allein, mit denselben Akkorden, Texten und Klick wie auf der Bühne. Dein Tempo und deine Notizen bleiben privat. Du brauchst keine Band dafür.",
    pt: "Toque uma música ou um set inteiro sozinho, com os mesmos acordes, letras e clique do palco. Seu tempo e suas notas ficam privados. Não precisa de banda.",
  },
  "Every song has its page": {
    it: "Ogni brano ha la sua pagina",
    es: "Cada canción tiene su página",
    fr: "Chaque morceau a sa page",
    de: "Jeder Song hat seine Seite",
    pt: "Cada música tem sua página",
  },
  "Tap a song to open it: lyrics and chords, chart, audio, band notes, your notes and Practise. Edit and Delete are under Options.": {
    it: "Tocca un brano per aprirlo: testo e accordi, spartito, audio, note della band, le tue note e Studia. Modifica ed Elimina sono in Opzioni.",
    es: "Toca una canción para abrirla: letra y acordes, partitura, audio, notas de la banda, tus notas y Practicar. Editar y Eliminar están en Opciones.",
    fr: "Touche un morceau pour l’ouvrir : paroles et accords, partition, audio, notes du groupe, tes notes et Travailler. Modifier et Supprimer sont dans Options.",
    de: "Tippe auf einen Song, um ihn zu öffnen: Text und Akkorde, Noten, Audio, Band-Notizen, deine Notizen und Üben. Ändern und Löschen findest du unter Optionen.",
    pt: "Toque numa música para abri-la: letra e acordes, partitura, áudio, notas da banda, suas notas e Praticar. Editar e Excluir ficam em Opções.",
  },
  "Undo instead of “Are you sure?”": {
    it: "Annulla invece di “Sei sicuro?”",
    es: "Deshacer en lugar de “¿Seguro?”",
    fr: "Annuler au lieu de « Tu es sûr ? »",
    de: "Rückgängig statt „Bist du sicher?“",
    pt: "Desfazer em vez de “Tem certeza?”",
  },
  "Delete a song, a piece of gear, a message or a setlist and Undo stays on screen for 10 seconds. The band, your account and events with a contract still ask first.": {
    it: "Elimina un brano, un’attrezzatura, un messaggio o una scaletta e Annulla resta sullo schermo per 10 secondi. La band, il tuo account e gli eventi con un contratto chiedono ancora prima.",
    es: "Elimina una canción, un equipo, un mensaje o un setlist y Deshacer se queda en pantalla 10 segundos. La banda, tu cuenta y los eventos con contrato siguen preguntando antes.",
    fr: "Supprime un morceau, du matériel, un message ou une setlist et Annuler reste à l’écran 10 secondes. Le groupe, ton compte et les événements avec un contrat demandent toujours d’abord.",
    de: "Lösch einen Song, ein Equipment, eine Nachricht oder eine Setlist, und Rückgängig bleibt 10 Sekunden auf dem Bildschirm. Die Band, dein Konto und Events mit Vertrag fragen weiterhin vorher.",
    pt: "Exclua uma música, um equipamento, uma mensagem ou um setlist e Desfazer fica na tela por 10 segundos. A banda, sua conta e eventos com contrato ainda perguntam antes.",
  },
  "Smaller things": {
    it: "Cose più piccole",
    es: "Cosas más pequeñas",
    fr: "Petites choses",
    de: "Kleinere Dinge",
    pt: "Coisas menores",
  },
  "Also in this version:": {
    it: "Anche in questa versione:",
    es: "También en esta versión:",
    fr: "Aussi dans cette version :",
    de: "Außerdem in dieser Version:",
    pt: "Também nesta versão:",
  },
  "To practise, tidier": {
    it: "Da studiare, più in ordine",
    es: "Para practicar, más ordenado",
    fr: "À travailler, plus clair",
    de: "Zum Üben, aufgeräumter",
    pt: "Para praticar, mais organizado",
  },
  "One line per song on Home; a hidden song keeps its notes on the To practise page.": {
    it: "Una riga per brano nella Home; un brano nascosto conserva le sue note nella pagina Da studiare.",
    es: "Una línea por canción en Inicio; una canción oculta conserva sus notas en la página Para practicar.",
    fr: "Une ligne par morceau sur l’accueil ; un morceau masqué garde ses notes sur la page À travailler.",
    de: "Eine Zeile pro Song auf Start; ein ausgeblendeter Song behält seine Notizen auf der Seite Zum Üben.",
    pt: "Uma linha por música no Início; uma música oculta guarda suas notas na página Para praticar.",
  },
  "Add songs faster": {
    it: "Aggiungi brani più in fretta",
    es: "Añade canciones más rápido",
    fr: "Ajoute des morceaux plus vite",
    de: "Songs schneller hinzufügen",
    pt: "Adicione músicas mais rápido",
  },
  "Start typing a title and BandWith fills in the artist, genre and length.": {
    it: "Inizia a scrivere un titolo e BandWith compila artista, genere e durata.",
    es: "Empieza a escribir un título y BandWith completa artista, género y duración.",
    fr: "Commence à taper un titre et BandWith remplit l’artiste, le genre et la durée.",
    de: "Tippe einen Titel, und BandWith füllt Künstler, Genre und Länge aus.",
    pt: "Comece a digitar um título e o BandWith preenche artista, gênero e duração.",
  },
  "Event chats in their colours": {
    it: "Le chat degli eventi nei loro colori",
    es: "Los chats de eventos con sus colores",
    fr: "Les discussions d’événements dans leurs couleurs",
    de: "Event-Chats in ihren Farben",
    pt: "Os chats de eventos com suas cores",
  },
  "Each chat has its event’s colour; past ones are greyed.": {
    it: "Ogni chat ha il colore del suo evento; quelle passate sono in grigio.",
    es: "Cada chat tiene el color de su evento; los pasados aparecen en gris.",
    fr: "Chaque discussion a la couleur de son événement ; les passées sont grisées.",
    de: "Jeder Chat hat die Farbe seines Events; vergangene sind ausgegraut.",
    pt: "Cada chat tem a cor do seu evento; os passados ficam em cinza.",
  },
  "Yes and No always in reach": {
    it: "Sì e No sempre a portata",
    es: "Sí y No siempre a mano",
    fr: "Oui et Non toujours à portée",
    de: "Ja und Nein immer griffbereit",
    pt: "Sim e Não sempre à mão",
  },
  "On a gig or rehearsal you haven’t answered, on every phone.": {
    it: "Su un gig o una prova a cui non hai risposto, su ogni telefono.",
    es: "En un concierto o ensayo que no has respondido, en cualquier teléfono.",
    fr: "Sur un concert ou une répétition sans réponse de ta part, sur tous les téléphones.",
    de: "Bei einem Gig oder einer Probe ohne deine Antwort, auf jedem Handy.",
    pt: "Num show ou ensaio que você não respondeu, em qualquer celular.",
  },
  "The event button follows the day": {
    it: "Il pulsante dell’evento segue il giorno",
    es: "El botón del evento sigue el día",
    fr: "Le bouton de l’événement suit le jour",
    de: "Der Event-Button folgt dem Tag",
    pt: "O botão do evento acompanha o dia",
  },
  "Before the date it shows what’s missing, on the day it says Live, after it says Mark paid.": {
    it: "Prima della data mostra cosa manca, il giorno stesso dice Live, dopo dice Segna come pagato.",
    es: "Antes de la fecha muestra lo que falta, el mismo día dice En directo y después, Marcar como pagado.",
    fr: "Avant la date il montre ce qui manque, le jour même il dit Live, après il dit Marquer comme payé.",
    de: "Vor dem Termin zeigt er, was fehlt, am Tag selbst sagt er Live, danach Als bezahlt markieren.",
    pt: "Antes da data mostra o que falta, no dia diz Ao vivo, depois diz Marcar como pago.",
  },
  "Answer from the notification": {
    it: "Rispondi dalla notifica",
    es: "Responde desde la notificación",
    fr: "Réponds depuis la notification",
    de: "Direkt aus der Mitteilung antworten",
    pt: "Responda pela notificação",
  },
  "I’m in / I’m out and poll votes right from the push.": {
    it: "Ci sono / Non ci sono e i voti ai sondaggi direttamente dalla notifica.",
    es: "Voy / No voy y los votos de encuestas directamente desde la notificación.",
    fr: "J’y suis / Je n’y suis pas et les votes aux sondages directement depuis la notification.",
    de: "Bin dabei / Bin nicht dabei und Umfrage-Stimmen direkt aus der Mitteilung.",
    pt: "Vou / Não vou e votos em enquetes direto da notificação.",
  },
  "iPad and Duo side by side": {
    it: "iPad e Duo affiancati",
    es: "iPad y Duo lado a lado",
    fr: "iPad et Duo côte à côte",
    de: "iPad und Duo nebeneinander",
    pt: "iPad e Duo lado a lado",
  },
  "Repertoire, Members, Contracts and Gear show the list and the detail together.": {
    it: "Repertorio, Membri, Contratti e Attrezzatura mostrano insieme l’elenco e il dettaglio.",
    es: "Repertorio, Miembros, Contratos y Equipo muestran la lista y el detalle juntos.",
    fr: "Répertoire, Membres, Contrats et Matériel montrent la liste et le détail ensemble.",
    de: "Repertoire, Mitglieder, Verträge und Equipment zeigen Liste und Details zusammen.",
    pt: "Repertório, Membros, Contratos e Equipamento mostram a lista e o detalhe juntos.",
  },
  "Backing tracks with tempo changes": {
    it: "Basi con cambi di tempo",
    es: "Pistas con cambios de tempo",
    fr: "Pistes avec changements de tempo",
    de: "Backing Tracks mit Tempowechseln",
    pt: "Playbacks com mudanças de andamento",
  },
  "Ritardandos and tempo changes stay in time with lyrics and chords.": {
    it: "Rallentando e cambi di tempo restano a tempo con testi e accordi.",
    es: "Los ritardandos y cambios de tempo van a tiempo con letras y acordes.",
    fr: "Les ritardandos et changements de tempo restent calés sur les paroles et les accords.",
    de: "Ritardandos und Tempowechsel bleiben im Takt mit Text und Akkorden.",
    pt: "Ritardandos e mudanças de andamento ficam no tempo com letras e acordes.",
  },
  "Import ChordPro": {
    it: "Importa ChordPro",
    es: "Importa ChordPro",
    fr: "Importe du ChordPro",
    de: "ChordPro importieren",
    pt: "Importe ChordPro",
  },
  "Bring your songs from SongSheet or OnSong in minutes.": {
    it: "Porta i tuoi brani da SongSheet o OnSong in pochi minuti.",
    es: "Trae tus canciones de SongSheet u OnSong en minutos.",
    fr: "Récupère tes morceaux de SongSheet ou OnSong en quelques minutes.",
    de: "Hol deine Songs aus SongSheet oder OnSong in wenigen Minuten.",
    pt: "Traga suas músicas do SongSheet ou OnSong em minutos.",
  },
  "A short tour of the app": {
    it: "Un breve tour dell’app",
    es: "Un recorrido breve por la app",
    fr: "Une courte visite de l’app",
    de: "Eine kurze Tour durch die App",
    pt: "Um tour rápido pelo app",
  },
  "Settings › Help & support › Show the tour again: a few steps that point at the main controls.": {
    it: "Impostazioni › Aiuto e assistenza › Rivedi il tour: pochi passi che indicano i comandi principali.",
    es: "Ajustes › Ayuda y soporte › Ver el tour otra vez: unos pocos pasos que señalan los controles principales.",
    fr: "Réglages › Aide et assistance › Revoir la visite : quelques étapes qui montrent les commandes principales.",
    de: "Einstellungen › Hilfe & Support › Tour erneut ansehen: ein paar Schritte, die auf die wichtigsten Bedienelemente zeigen.",
    pt: "Ajustes › Ajuda e suporte › Ver o tour outra vez: alguns passos que mostram os controles principais.",
  },
};

export const WHATS_NEW_STRINGS: Record<Locale, Dictionary> = {
  it: {},
  es: {},
  fr: {},
  de: {},
  pt: {},
};
for (const [en, tr] of Object.entries(rows)) {
  for (const l of Object.keys(WHATS_NEW_STRINGS) as Locale[]) WHATS_NEW_STRINGS[l][en] = tr[l];
}
