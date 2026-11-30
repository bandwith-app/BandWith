/**
 * Strings of the first-run guided tour (GuidedTour, src/lib/guidedTour.ts).
 * Kept apart from the main dictionaries like locales/academy.ts; index.ts
 * merges them in. Same register as the app: tu / du / tú, você.
 */
import type { Dictionary } from '../index';

type Locale = 'it' | 'es' | 'fr' | 'de' | 'pt';

const rows: Record<string, Record<Locale, string>> = {
  // Card and Settings
  Skip: { it: 'Salta', es: 'Omitir', fr: 'Passer', de: 'Überspringen', pt: 'Pular' },
  'A short tour of the main controls': {
    it: 'Un breve tour dei comandi principali',
    es: 'Un recorrido breve por los controles principales',
    fr: 'Une courte visite des commandes principales',
    de: 'Eine kurze Tour durch die wichtigsten Bedienelemente',
    pt: 'Um tour rápido pelos controles principais',
  },

  // Admin
  'Home shows what needs you': {
    it: 'La Home ti mostra cosa serve',
    es: 'Inicio te muestra lo pendiente',
    fr: 'L’accueil montre ce qui t’attend',
    de: 'Start zeigt, was ansteht',
    pt: 'O Início mostra o que espera por você',
  },
  'Missing answers, payouts due and your next gig, at a glance.': {
    it: 'Risposte mancanti, pagamenti da fare e il prossimo gig, a colpo d’occhio.',
    es: 'Respuestas que faltan, pagos pendientes y tu próximo concierto, de un vistazo.',
    fr: 'Réponses manquantes, paiements à faire et ton prochain concert, en un coup d’œil.',
    de: 'Fehlende Antworten, offene Auszahlungen und dein nächster Gig auf einen Blick.',
    pt: 'Respostas que faltam, pagamentos pendentes e seu próximo show, num relance.',
  },
  'Every date, every answer': {
    it: 'Ogni data, ogni risposta',
    es: 'Cada fecha, cada respuesta',
    fr: 'Chaque date, chaque réponse',
    de: 'Jeder Termin, jede Antwort',
    pt: 'Cada data, cada resposta',
  },
  'Gigs and rehearsals in one calendar. Open one to see who said yes.': {
    it: 'Gig e prove in un solo calendario. Aprine uno per vedere chi ha detto sì.',
    es: 'Conciertos y ensayos en un solo calendario. Abre uno para ver quién dijo que sí.',
    fr: 'Concerts et répétitions dans un seul calendrier. Ouvres-en un pour voir qui a dit oui.',
    de: 'Gigs und Proben in einem Kalender. Öffne einen, um zu sehen, wer zugesagt hat.',
    pt: 'Shows e ensaios num só calendário. Abra um para ver quem disse sim.',
  },
  'Talk to the band': {
    it: 'Parla con la band',
    es: 'Habla con la banda',
    fr: 'Parle avec le groupe',
    de: 'Sprich mit der Band',
    pt: 'Fale com a banda',
  },
  'One chat for the whole band, and one for each gig.': {
    it: 'Una chat per tutta la band e una per ogni gig.',
    es: 'Un chat para toda la banda y otro para cada concierto.',
    fr: 'Une discussion pour tout le groupe, et une pour chaque concert.',
    de: 'Ein Chat für die ganze Band und einer für jeden Gig.',
    pt: 'Um chat para a banda inteira e um para cada show.',
  },
  'Your band and your rates': {
    it: 'La tua band e le tue tariffe',
    es: 'Tu banda y tus tarifas',
    fr: 'Ton groupe et tes tarifs',
    de: 'Deine Band und deine Preise',
    pt: 'Sua banda e suas tarifas',
  },
  'Invite your bandmates and set your fees once: every quote uses them.': {
    it: 'Invita i compagni di band e imposta i compensi una volta: ogni preventivo li usa.',
    es: 'Invita a tus compañeros y fija tus cachés una vez: todos los presupuestos los usan.',
    fr: 'Invite tes musiciens et fixe tes cachets une fois : chaque devis les reprend.',
    de: 'Lade deine Bandkollegen ein und leg deine Gagen einmal fest: jedes Angebot nutzt sie.',
    pt: 'Convide seus colegas de banda e defina os cachês uma vez: todo orçamento usa esses valores.',
  },
  'Start with your first gig': {
    it: 'Inizia dal tuo primo gig',
    es: 'Empieza con tu primer concierto',
    fr: 'Commence par ton premier concert',
    de: 'Starte mit deinem ersten Gig',
    pt: 'Comece pelo seu primeiro show',
  },
  'Tap + for gigs, rehearsals, polls and quotes. A first gig takes about ten minutes.': {
    it: 'Tocca + per gig, prove, sondaggi e preventivi. Un primo gig richiede circa dieci minuti.',
    es: 'Toca + para conciertos, ensayos, encuestas y presupuestos. Un primer concierto lleva unos diez minutos.',
    fr: 'Touche + pour les concerts, répétitions, sondages et devis. Un premier concert prend une dizaine de minutes.',
    de: 'Tippe auf + für Gigs, Proben, Umfragen und Angebote. Ein erster Gig dauert etwa zehn Minuten.',
    pt: 'Toque em + para shows, ensaios, enquetes e orçamentos. Um primeiro show leva uns dez minutos.',
  },
  'Create your first gig': {
    it: 'Crea il tuo primo gig',
    es: 'Crea tu primer concierto',
    fr: 'Crée ton premier concert',
    de: 'Ersten Gig anlegen',
    pt: 'Crie seu primeiro show',
  },

  // Member
  'Your next gig, first': {
    it: 'Prima di tutto, il prossimo gig',
    es: 'Primero, tu próximo concierto',
    fr: 'D’abord, ton prochain concert',
    de: 'Zuerst dein nächster Gig',
    pt: 'Primeiro, seu próximo show',
  },
  'Suggest, don’t wait': {
    it: 'Proponi, non aspettare',
    es: 'Propón, no esperes',
    fr: 'Propose, n’attends pas',
    de: 'Schlag vor, statt zu warten',
    pt: 'Sugira, não espere',
  },
  'Tap + to propose a rehearsal or log a gig of your own.': {
    it: 'Tocca + per proporre una prova o segnare un tuo gig personale.',
    es: 'Toca + para proponer un ensayo o anotar un concierto tuyo.',
    fr: 'Touche + pour proposer une répétition ou noter un concert perso.',
    de: 'Tippe auf +, um eine Probe vorzuschlagen oder einen eigenen Gig einzutragen.',
    pt: 'Toque em + para propor um ensaio ou registrar um show seu.',
  },
  'Each invitation has the date, the venue and your fee. Say yes or no from the gig.': {
    it: 'Ogni invito ha la data, il locale e il tuo compenso. Rispondi sì o no dal gig.',
    es: 'Cada invitación trae la fecha, el local y tu caché. Di sí o no desde el concierto.',
    fr: 'Chaque invitation indique la date, le lieu et ton cachet. Réponds oui ou non depuis le concert.',
    de: 'Jede Einladung zeigt Datum, Location und deine Gage. Sag im Gig zu oder ab.',
    pt: 'Cada convite traz a data, o local e seu cachê. Diga sim ou não pelo show.',
  },
  'See my gigs': {
    it: 'Vedi i miei gig',
    es: 'Ver mis conciertos',
    fr: 'Voir mes concerts',
    de: 'Meine Gigs ansehen',
    pt: 'Ver meus shows',
  },

  // Deputy
  'Welcome, deputy': {
    it: 'Benvenuto, sostituto',
    es: 'Bienvenido, sustituto',
    fr: 'Bienvenue, remplaçant',
    de: 'Willkommen als Vertretung',
    pt: 'Boas-vindas, substituto',
  },
  'Bands that call you send their requests here. The ? on any screen opens its guide.': {
    it: 'Le band che ti chiamano ti mandano qui le richieste. Il ? su ogni schermata apre la sua guida.',
    es: 'Las bandas que te llaman envían aquí sus solicitudes. El ? de cada pantalla abre su guía.',
    fr: 'Les groupes qui t’appellent envoient leurs demandes ici. Le ? de chaque écran ouvre son guide.',
    de: 'Bands, die dich anfragen, schicken ihre Anfragen hierher. Das ? auf jedem Bildschirm öffnet die Anleitung dazu.',
    pt: 'As bandas que chamam você enviam os pedidos aqui. O ? em cada tela abre o guia dela.',
  },
  'Set up your band or join one with an invite. Your deputy gigs stay in the menu.': {
    it: 'Crea la tua band o entra in una con un invito. Le date da sostituto restano nel menu.',
    es: 'Crea tu banda o únete a una con una invitación. Tus bolos como sustituto siguen en el menú.',
    fr: 'Crée ton groupe ou rejoins-en un avec une invitation. Tes dates de remplaçant restent dans le menu.',
    de: 'Richte deine Band ein oder tritt einer per Einladung bei. Deine Vertretungs-Gigs bleiben im Menü.',
    pt: 'Crie sua banda ou entre numa com um convite. Seus shows como substituto ficam no menu.',
  },
  'Answer your first request': {
    it: 'Rispondi alla prima richiesta',
    es: 'Responde a tu primera solicitud',
    fr: 'Réponds à ta première demande',
    de: 'Beantworte deine erste Anfrage',
    pt: 'Responda ao seu primeiro pedido',
  },
  'Each request shows the band, the date and your fee. The address appears after you say yes.': {
    it: 'Ogni richiesta mostra la band, la data e il tuo compenso. L’indirizzo compare dopo il tuo sì.',
    es: 'Cada solicitud muestra la banda, la fecha y tu caché. La dirección aparece cuando dices que sí.',
    fr: 'Chaque demande indique le groupe, la date et ton cachet. L’adresse apparaît après ton oui.',
    de: 'Jede Anfrage zeigt Band, Datum und deine Gage. Die Adresse erscheint nach deiner Zusage.',
    pt: 'Cada pedido mostra a banda, a data e seu cachê. O endereço aparece depois que você diz sim.',
  },
  'Go to my requests': {
    it: 'Vai alle mie richieste',
    es: 'Ir a mis solicitudes',
    fr: 'Aller à mes demandes',
    de: 'Zu meinen Anfragen',
    pt: 'Ir para meus pedidos',
  },

  // No band (solo)
  'Your music, your numbers': {
    it: 'La tua musica, i tuoi numeri',
    es: 'Tu música, tus números',
    fr: 'Ta musique, tes chiffres',
    de: 'Deine Musik, deine Zahlen',
    pt: 'Sua música, seus números',
  },
  'Home tracks your own gigs and what you earn from them.': {
    it: 'La Home segue i tuoi gig e quanto ci guadagni.',
    es: 'Inicio sigue tus conciertos y lo que ganas con ellos.',
    fr: 'L’accueil suit tes concerts et ce qu’ils te rapportent.',
    de: 'Start verfolgt deine Gigs und was du damit verdienst.',
    pt: 'O Início acompanha seus shows e quanto você ganha com eles.',
  },
  'All your dates': {
    it: 'Tutte le tue date',
    es: 'Todas tus fechas',
    fr: 'Toutes tes dates',
    de: 'Alle deine Termine',
    pt: 'Todas as suas datas',
  },
  'Your gigs in one calendar, with times and places.': {
    it: 'I tuoi gig in un solo calendario, con orari e luoghi.',
    es: 'Tus conciertos en un solo calendario, con horas y lugares.',
    fr: 'Tes concerts dans un seul calendrier, avec horaires et lieux.',
    de: 'Deine Gigs in einem Kalender, mit Zeiten und Orten.',
    pt: 'Seus shows num só calendário, com horários e locais.',
  },
  'Join or start a band': {
    it: 'Entra in una band o creane una',
    es: 'Únete a una banda o crea la tuya',
    fr: 'Rejoins un groupe ou crée le tien',
    de: 'Tritt einer Band bei oder gründe eine',
    pt: 'Entre numa banda ou crie a sua',
  },
  'Got an invite? Open its link. Or set up your own band from Settings.': {
    it: 'Hai un invito? Apri il suo link. Oppure crea la tua band dalle Impostazioni.',
    es: '¿Tienes una invitación? Abre su enlace. O crea tu banda desde Ajustes.',
    fr: 'Tu as une invitation ? Ouvre son lien. Ou crée ton groupe depuis Réglages.',
    de: 'Du hast eine Einladung? Öffne ihren Link. Oder richte deine Band in den Einstellungen ein.',
    pt: 'Recebeu um convite? Abra o link. Ou crie sua banda em Ajustes.',
  },
  'Log your first gig': {
    it: 'Segna il tuo primo gig',
    es: 'Anota tu primer concierto',
    fr: 'Note ton premier concert',
    de: 'Trag deinen ersten Gig ein',
    pt: 'Registre seu primeiro show',
  },
  'Tap + to add a gig with the venue, the date and your fee.': {
    it: 'Tocca + per aggiungere un gig con locale, data e compenso.',
    es: 'Toca + para añadir un concierto con el local, la fecha y tu caché.',
    fr: 'Touche + pour ajouter un concert avec le lieu, la date et ton cachet.',
    de: 'Tippe auf +, um einen Gig mit Location, Datum und Gage hinzuzufügen.',
    pt: 'Toque em + para adicionar um show com o local, a data e seu cachê.',
  },
  'Add your first gig': {
    it: 'Aggiungi il primo gig',
    es: 'Añade tu primer concierto',
    fr: 'Ajoute ton premier concert',
    de: 'Ersten Gig hinzufügen',
    pt: 'Adicione seu primeiro show',
  },
};

const pick = (lang: Locale): Dictionary =>
  Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v[lang]]));

export const TOUR_STRINGS: Record<Locale, Dictionary> = {
  it: pick('it'),
  es: pick('es'),
  fr: pick('fr'),
  de: pick('de'),
  pt: pick('pt'),
};
