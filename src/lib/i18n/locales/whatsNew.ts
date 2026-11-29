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

  // Release 2026-12-live-v2
  'To practise, tidier': {
    it: 'Da studiare, più in ordine',
    es: 'Para practicar, más ordenado',
    fr: 'À travailler, plus clair',
    de: 'Zum Üben, aufgeräumter',
    pt: 'Para praticar, mais organizado',
  },
  'Home shows one line per song. Hide a song from Home and find all its notes again on the To practise page, also from Repertoire.': {
    it: 'La Home mostra una riga per brano. Nascondi un brano dalla Home e ritrova tutte le sue note nella pagina Da studiare, anche dal Repertorio.',
    es: 'Inicio muestra una línea por canción. Oculta una canción de Inicio y vuelve a encontrar todas sus notas en la página Para practicar, también desde Repertorio.',
    fr: 'L’accueil affiche une ligne par morceau. Masque un morceau de l’accueil et retrouve toutes ses notes sur la page À travailler, aussi depuis le Répertoire.',
    de: 'Start zeigt eine Zeile pro Song. Blende einen Song auf Start aus und finde alle seine Notizen auf der Seite Zum Üben wieder, auch über das Repertoire.',
    pt: 'O Início mostra uma linha por música. Oculte uma música do Início e encontre todas as notas dela na página Para praticar, também pelo Repertório.',
  },
  'Add songs faster': {
    it: 'Aggiungi brani più in fretta',
    es: 'Añade canciones más rápido',
    fr: 'Ajoute des morceaux plus vite',
    de: 'Songs schneller hinzufügen',
    pt: 'Adicione músicas mais rápido',
  },
  'Start typing a title: BandWith suggests well-known songs and fills in the artist, genre and length. Nothing is added until you save.': {
    it: 'Inizia a scrivere un titolo: BandWith suggerisce brani noti e compila artista, genere e durata. Non viene aggiunto niente finché non salvi.',
    es: 'Empieza a escribir un título: BandWith sugiere canciones conocidas y completa artista, género y duración. No se añade nada hasta que guardes.',
    fr: 'Commence à taper un titre : BandWith propose des morceaux connus et remplit l’artiste, le genre et la durée. Rien n’est ajouté tant que tu n’enregistres pas.',
    de: 'Tippe einen Titel: BandWith schlägt bekannte Songs vor und füllt Künstler, Genre und Länge aus. Nichts wird hinzugefügt, bis du speicherst.',
    pt: 'Comece a digitar um título: o BandWith sugere músicas conhecidas e preenche artista, gênero e duração. Nada é adicionado até você salvar.',
  },
  'Event chats in their colours': {
    it: 'Le chat degli eventi nei loro colori',
    es: 'Los chats de eventos con sus colores',
    fr: 'Les discussions d’événements dans leurs couleurs',
    de: 'Event-Chats in ihren Farben',
    pt: 'Os chats de eventos com suas cores',
  },
  'A rehearsal chat has the rehearsal colour, a gig chat the gig colour. Chats of past events are greyed, today’s never.': {
    it: 'La chat di una prova ha il colore delle prove, quella di un gig il colore dei gig. Le chat di eventi passati sono in grigio, quelle di oggi mai.',
    es: 'El chat de un ensayo tiene el color de los ensayos; el de un concierto, el de los conciertos. Los chats de eventos pasados aparecen en gris, los de hoy nunca.',
    fr: 'La discussion d’une répétition a la couleur des répétitions, celle d’un concert la couleur des concerts. Celles des événements passés sont grisées, jamais celles du jour.',
    de: 'Ein Proben-Chat hat die Probenfarbe, ein Gig-Chat die Gig-Farbe. Chats vergangener Events sind ausgegraut, die von heute nie.',
    pt: 'O chat de um ensaio tem a cor dos ensaios; o de um show, a cor dos shows. Chats de eventos passados ficam em cinza, os de hoje nunca.',
  },
  'Yes and No always in reach': {
    it: 'Sì e No sempre a portata',
    es: 'Sí y No siempre a mano',
    fr: 'Oui et Non toujours à portée',
    de: 'Ja und Nein immer griffbereit',
    pt: 'Sim e Não sempre à mão',
  },
  'Yes and No stay at the bottom of a gig or rehearsal until you answer, on every phone size.': {
    it: 'Sì e No restano in fondo a un gig o a una prova finché non rispondi, su ogni telefono.',
    es: 'Sí y No se quedan abajo en un concierto o ensayo hasta que respondas, en cualquier teléfono.',
    fr: 'Oui et Non restent en bas d’un concert ou d’une répétition jusqu’à ta réponse, sur tous les téléphones.',
    de: 'Ja und Nein bleiben unten an einem Gig oder einer Probe, bis du antwortest, auf jedem Handy.',
    pt: 'Sim e Não ficam na parte de baixo de um show ou ensaio até você responder, em qualquer celular.',
  },
  'A short tour of the app': {
    it: 'Un breve tour dell’app',
    es: 'Un recorrido breve por la app',
    fr: 'Une courte visite de l’app',
    de: 'Eine kurze Tour durch die App',
    pt: 'Um tour rápido pelo app',
  },
  'Settings › Help & support › Show the tour again: a few steps that point at the main controls.': {
    it: 'Impostazioni › Aiuto e assistenza › Rivedi il tour: pochi passi che indicano i comandi principali.',
    es: 'Ajustes › Ayuda y soporte › Ver el tour otra vez: unos pocos pasos que señalan los controles principales.',
    fr: 'Réglages › Aide et assistance › Revoir la visite : quelques étapes qui montrent les commandes principales.',
    de: 'Einstellungen › Hilfe & Support › Tour erneut ansehen: ein paar Schritte, die auf die wichtigsten Bedienelemente zeigen.',
    pt: 'Ajustes › Ajuda e suporte › Ver o tour outra vez: alguns passos que mostram os controles principais.',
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
