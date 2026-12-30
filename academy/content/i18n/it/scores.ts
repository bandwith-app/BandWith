import type { AreaText } from '../../types';

export const scoresTexts: AreaText['articles'] = [
  {
    id: "read-a-digital-score",
    title: "Leggere la tua parte di uno spartito digitale",
    summary: "Apri un brano con uno spartito digitale e vedi la tua parte; mentre suoni si illumina la battuta in corso.",
    roles: ["admin","member","deputy"],
    kind: "task",
    keywords: ["spartito","partitura","note","parti","MusicXML","la mia parte","leggere la musica"],
    related: ["read-a-song","follow-the-tempo","offline-mode"],
    body: [
      { type: "steps", items: [
        "Apri un brano che ha uno spartito digitale. Se hai una parte, la leggi sotto **Spartito**.",
        "Se l’app chiede **Che parte suoni?**, scegli la tua.",
        "Tocca il nome della parte per aprirne un’altra o, se ce n’è più di una, la **Partitura completa**.",
      ] },
      { type: "list", title: "Seguire la band", items: [
        "Anche nella pagina del brano la tua parte si muove con il brano, quando tocchi **Riproduci**.",
        "Sulla tua parte, **La mia matita** scrive su una nota o su tutta la battuta. Un segno su una nota resta su quella parte; uno su una battuta si vede sulla griglia e su ogni parte. Vedi [[my-pencil]].",
        "Anche una tablatura in un’altra tonalità si sposta: i tasti vengono scelti di nuovo per una mano, e una nota che le corde non possono suonare mostra “?”.",
        "Mentre suoni, quando il brano viene seguito (vedi [[follow-the-tempo]]), la battuta che si sta suonando si illumina sulla tua parte. In una lunga pausa vedi il conto delle battute.",
        "Se le battute dello spartito non sono quelle seguite dal brano, lo spartito resta fermo.",
        "Senza segnale: con **Download automatico** attivo, le app per telefono e tablet conservano gli spartiti delle scalette della band. Prepara il gig mentre hai internet e la tua parte si apre nel locale. Con **Solo con Wi-Fi** attivo aspettano il Wi-Fi. Sul web apri lo spartito una volta con la connessione.",
        "**Band** › **Tu e impostazioni** › **Impostazioni** › **Offline e sincronia** mostra lo spazio che gli spartiti occupano su questo dispositivo.",
      ] },
    ],
  },
  {
    id: "add-a-digital-score",
    title: "Aggiungere uno spartito digitale a un brano",
    summary: "Scegli un file MusicXML, controlla chi suona cosa e distribuisci le parti.",
    roles: ["admin"],
    kind: "task",
    keywords: ["aggiungere spartito","importare partitura","MusicXML","mxl","MuseScore","Sibelius","Finale","Dorico","parti","arrangiatore"],
    related: ["read-a-digital-score","song-menu-actions","edit-or-delete-a-song"],
    body: [
      { type: "steps", items: [
        "Apri il brano e, sotto **File**, tocca **Aggiungi uno spartito digitale**.",
        "Tocca **Scegli un file** e prendi un file MusicXML (.musicxml o .mxl). MuseScore, Sibelius, Finale e Dorico possono esportarlo. I loro file propri (.mscz, .sib) non funzionano.",
        "Controlla chi suona cosa. L’app lo compila dallo strumento di ognuno, e puoi cambiarlo. Più persone possono avere la stessa parte.",
        "Tocca **Distribuisci le parti**. Chi riceve una parte riceve una notifica.",
      ] },
      { type: "list", title: "In seguito", items: [
        "Sotto **File**, **Parti** cambia chi suona cosa.",
        "**Sostituisci il file** mette una versione corretta. Ognuno tiene la parte che c’è ancora.",
        "**Togli lo spartito** lo toglie a tutta la band. Il brano resta.",
        "Hai solo un PDF? Aggiungilo con **Aggiungi un file**. Non è diviso in parti, ma le sue pagine possono seguire il brano, se il brano ha anche il testo o la griglia: vedi [[score-pages]].",
        "Un file può pesare fino a 20 MB. Per aggiungerlo serve la connessione.",
      ] },
    ],
  },
  {
    id: "lead-with-a-digital-score",
    title: "Portare tutti a una battuta dello spartito",
    summary: "Chi guida la band può spostare tutte le parti a una lettera o a un numero di battuta.",
    roles: ["admin","member"],
    kind: "task",
    keywords: ["salto","numero di battuta","lettera","portare tutti","guidare","spartito"],
    related: ["read-a-digital-score","follow-the-tempo"],
    body: [
      { type: "steps", items: [
        "Nella schermata del brano, apri la tua parte dello spartito.",
        "Tocca **Porta tutti a…**.",
        "Scegli una lettera, oppure scrivi un **Numero di battuta**, poi tocca il pulsante per andare: le parti di tutti vanno lì.",
      ] },
      { type: "list", title: "Da sapere", items: [
        "Solo chi guida la band vede **Porta tutti a…**.",
        "Funziona quando lo spartito segue il brano.",
      ] },
    ],
  },
];
