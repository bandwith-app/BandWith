import type { AreaText } from '../../types';

/** The new Live (docs switch live-v2): the texts of ../../liveV2.ts, same ids and block order. */
export const liveV2Texts: AreaText['articles'] = [
  {
    id: "live-v2-screen",
    title: "La schermata del brano: striscia, brano e pulsanti",
    summary: "Cosa c’è nella schermata del brano: la striscia in alto, il brano, i pulsanti in basso, e come cambia sugli schermi larghi.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["schermata live", "striscia", "trasporto", "indietro", "avanti", "colonna", "deck", "fine della scaletta", "offline"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "Tocca **Live** su un gig (in prova il pulsante è **In prova**) e la schermata si apre sul brano. Una striscia in alto dice a che punto della scaletta è la band, il brano occupa il centro e i pulsanti grandi stanno in basso. Tutto il resto è in **Opzioni** (vedi [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "Prima del primo brano: il brano con le sue righe di accordi, il tempo del conteggio accanto alla tonalità, e Play." },
      {
        type: "list",
        title: "La striscia in alto",
        items: [
          "In alto, in piccolo, chi guida: **Guidi tu** per l’admin, **Stai seguendo** e il nome del leader per un membro. Sotto, il posto del brano in scaletta e il titolo, per esempio 04/12 Superstition. Un brano saltato stasera è barrato.",
          "Sotto il titolo, la tonalità e i BPM, poi **Avanti** e il titolo del brano dopo, o **Ultimo brano**. Per l’admin che guida, i BPM sono quelli del conteggio, per esempio “Conteggio · 100 BPM”. I brani saltati stasera vengono scavalcati, e ogni brano tiene il suo numero.",
          "Una barra sottile con un pezzo per ogni sezione del brano. Mentre la band suona, la sezione in corso è accesa.",
          "Tocca la striscia per aprire la scaletta. Mentre la leggi continui a seguire il leader.",
          "A destra ci sono due pulsanti rotondi: **Opzioni** e X (**Esci da Live**; in prova, **Esci dalla prova**). Su uno schermo molto stretto c’è solo **Opzioni**, con l’uscita al suo interno.",
          "Senza internet, un’etichetta dice **Offline**, **Offline · band via Bluetooth**, oppure “Offline · contenuti di …” con l’ora in cui i brani sono stati salvati sul dispositivo.",
        ],
      },
      {
        type: "list",
        title: "I pulsanti in basso",
        items: [
          "**Indietro** e **Avanti** portano al brano precedente e al successivo. Su uno schermo stretto sono solo frecce.",
          "Il pulsante al centro cambia secondo il momento. Per l’admin che guida è **Play**. Mentre il brano suona dice **In riproduzione**; in prova è **Pausa**, poi **Riprendi**. Su un brano senza BPM dice **Guidi tu** (vedi [[live-v2-lead-a-song]]).",
          "**Stop** ha il suo posto lì accanto, per l’admin che guida, ed è spento quando non suona niente. Tienilo premuto per fermare il brano per tutti; durante il conteggio basta un tocco.",
          "Per un membro è **Stai seguendo**, **Torna ora** oppure **Segui** (vedi [[live-v2-follow-the-leader]]).",
        ],
      },
      {
        type: "list",
        title: "Sopra il brano",
        items: [
          "**Dopo**, verso la fine del brano (vedi [[live-v2-up-next]]).",
          "Le tue note sul brano, quando sono attive (vedi [[my-notes-and-files]]).",
          "Quando l’ultimo brano della scaletta è finito, **Fine della scaletta** e **Esci da Live** (in prova, **Esci dalla prova**).",
        ],
      },
      {
        type: "list",
        title: "Silenzio mentre suoni",
        items: [
          "Mentre suoni, le notifiche di BandWith non compaiono e non suonano: aspettano in In arrivo con il numero rosso, e una riga dice quante ne sono arrivate quando chiudi la schermata del brano. Lo stesso vale fuori da quella schermata mentre suona un brano, un click o un conteggio.",
          "Su Android tocca **Consenti** accanto a **Silenzia chiamate e notifiche mentre suoni**, una volta sola, e attiva l’accesso per BandWith. Da lì in poi Non disturbare si attiva quando suoni e si disattiva dopo: chiamate e altre app restano mute. Su Android da 10 a 14, un’app che fai passare in Non disturbare suona comunque. Su un telefono meno recente una chiamata può comunque comparire sullo schermo e, se il tuo Non disturbare è già attivo, decide lui chi può suonare. Le sveglie suonano comunque. Dopo tre ore senza un tocco, senza un nuovo brano e senza niente che suona, le chiamate suonano di nuovo fino al prossimo tocco o brano.",
          "Su iPhone e iPad un’app non può silenziare le chiamate. Tocca **Come** accanto a **Silenzia le chiamate mentre suoni**: con quei passaggi crei una volta una full immersion solo per BandWith, che si attiva da sola mentre BandWith è aperto. Lascia disattivate le Notifiche urgenti (Notifiche tempestive su iOS 27): se sono attive, promemoria e consegne suonano comunque. Il tuo Non disturbare resta com’è.",
          "Su un computer attiva tu Non disturbare: una pagina web non può zittire gli altri programmi.",
          "La riga compare prima del primo brano, mai sopra uno già iniziato. Se la chiudi, la ritrovi in **Band** › **Notifiche**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Guida. Il pulsante al centro è **Play** (in prova, poi **Pausa**), con **Stop** accanto, e passare a un altro brano sposta tutta la band." },
          { role: "member", text: "Segue. Il pulsante al centro è **Stai seguendo**, e passare a un altro brano è un’occhiata che torna da sola al brano del leader." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "La striscia, il brano e i pulsanti, come descritto sopra." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "Su uno schermo largo in orizzontale e su un telefono a doppio schermo aperto a libro, una colonna accanto al brano contiene il locale, **Scaletta** con tutti i brani (quello in corso evidenziato, il successivo con un contorno, **Dopo** e il suo attacco), l’accordo da suonare ora e il successivo in grande, il punto in cui è la band (“Strofa 1 · Battuta 7”) e una mappa delle sezioni. Tocca un brano nella colonna per andarci. Una riga del titolo sopra il brano dice **Guidi tu**, **Stai seguendo**, **Stai guardando** oppure **Per conto tuo**. **Opzioni** si sposta in fondo alla riga in basso.",
          },
          {
            devices: ["tablet"],
            text: "Su un tablet in verticale, un deck sopra il brano contiene un punto per ogni brano della scaletta, la riga del titolo, l’accordo di ora e il successivo in grande, il punto in cui è la band, le sezioni con il loro nome e l’attacco del brano successivo. Il testo va su due colonne quando lo schermo è abbastanza largo.",
          },
          {
            devices: ["duoLaptop"],
            text: "Il brano è sulla metà verticale. La metà piana contiene l’accordo di ora e il successivo, il punto in cui è la band, la mappa delle sezioni, l’attacco del brano successivo e i pulsanti.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-options",
    title: "Opzioni nella schermata del brano: viste, dimensione del testo e strumenti",
    summary: "Tutto quello che c’è nel foglio Opzioni della schermata del brano, riga per riga.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["opzioni", "accordi grandi", "dimensione testo", "trasponi", "evidenziazione mobile", "accordo successivo", "connessione", "schermo intero", "esci dal live"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-arrangement"],
    body: [
      {
        type: "p",
        text: "Tocca **Opzioni** sulla striscia, oppure in fondo alla riga in basso su uno schermo largo. Il foglio contiene tutto quello che non ti serve a ogni battuta. Una riga compare solo quando riguarda il brano e te.",
      },
      {
        type: "table",
        head: ["Riga", "Cosa fa"],
        rows: [
          ["**Ferma il brano per tutti**", "C’è mentre suona un brano o c’è il conteggio, per chi guida: lo ferma con un tocco, se tenere premuto **Stop** è scomodo."],
          [
            "**Testo**, **Testo e accordi**, **Griglia accordi**, **Accordi grandi**",
            "La vista del brano. Vengono proposte solo le viste che questo brano ha. **Accordi grandi** mostra l’accordo da suonare ora e il successivo in caratteri molto grandi al posto del brano. È proposta per un brano con accordi e BPM, e la scelta resta su questo dispositivo.",
          ],
          ["**Dimensione testo**", "− e + rimpiccioliscono o ingrandiscono il testo del brano."],
          ["**La mia tonalità**", "− e + abbassano o alzano gli accordi di un semitono, solo per te. C’è quando il brano ha accordi."],
          ["**Arrangiamento**", "Solo admin: l’ordine in cui si suonano le sezioni del brano (vedi [[live-v2-arrangement]])."],
          ["**Evidenziazione mobile**", "Attiva, l’accordo da suonare ora si accende mentre la band suona. Disattivata, lo nasconde su questo dispositivo (vedi [[live-v2-chords-on-the-beat]])."],
          ["**Mostra l’accordo successivo**", "**No**, **½ movimento** o **1 movimento**: con quanto anticipo viene contornato l’accordo successivo, su questo dispositivo."],
          ["**Accordi semplificati**", "Attiva, gli accordi di passaggio (un movimento o meno) spariscono dalla griglia accordi e dal testo su questo dispositivo; l’accordo prima continua. All’inizio è disattivata."],
          ["**Connessione**", "**Internet** e **Bluetooth**: un punto acceso vuol dire che quel collegamento con la band funziona adesso."],
          ["**Per le prove**", "**Luce del tempo** avvia o ferma la luce del tempo. **Conteggio** apre le opzioni del conteggio (vedi [[stage-click]] e [[count-in]])."],
          ["**Mentre suona il brano**", "**Ripeti** e **Tap tempo** del leader, mostrati mentre la band suona il brano (vedi [[live-v2-lead-a-song]])."],
          ["Le tue note", "L’interruttore e i pulsanti delle tue note su questo brano (vedi [[my-notes-and-files]])."],
          ["**Regia: audio da qui**", "Gli admin, e il membro scelto come regia per l’evento: fa di questo dispositivo quello che riproduce l’audio dei brani (vedi [[stage-manager]]). Quando riproduce, i suoi comandi tornano sullo schermo."],
          ["**Schermo intero**", "Dà al brano tutto lo schermo. La striscia e i pulsanti restano."],
          ["**Esci da Live**", "Chiude la schermata del brano. In prova la riga dice **Esci dalla prova**."],
        ],
      },
    ],
  },
  {
    id: "live-v2-lead-a-song",
    title: "Guidare un brano: Play, sincronizza qui e tap tempo",
    summary: "Da admin che guida, dai il conteggio alla band con un solo pulsante, porta tutti a un punto del brano e imposta il tempo con i tocchi.",
    roles: ["admin"],
    kind: "task",
    keywords: ["play", "conteggio", "stop", "primo accordo", "sincronizza qui", "pressione lunga", "tap tempo", "ripeti", "lascia", "prosegui", "base", "traccia + band"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-step-songs", "count-in", "song-live-settings"],
    body: [
      {
        type: "p",
        text: "Da admin che guida, fai partire ogni brano con un solo pulsante. La band riceve il conteggio, poi ogni telefono segue il brano dalla battuta 1.",
      },
      {
        type: "steps",
        title: "Far partire un brano",
        items: [
          "Vai al brano con **Avanti**, **Indietro** o dalla scaletta.",
          "Tocca **Play**. Sotto il titolo del brano leggi il tempo del conteggio, per esempio “Conteggio · 100 BPM”.",
          "Guarda il conteggio: scorre su ogni telefono. Sull’ultimo movimento lo schermo mostra **Primo accordo** con l’accordo su cui partire.",
          "Suona: il brano parte dalla battuta 1 per tutti. Per fermarlo per tutta la band, tieni premuto **Stop**, accanto al pulsante al centro: un tocco per sbaglio non ferma il brano. Durante il conteggio basta un tocco. In prova il pulsante al centro è **Pausa**, poi **Riprendi** da quella battuta o **Dall’inizio** (vedi [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** c’è su ogni brano con un BPM, anche con una base o mentre la regia riproduce l’audio. Il file della regia parte allineato alla battuta 1 della band, e al centro leggi **Traccia + band** mentre quella traccia suona.",
          "Un brano senza BPM non può avere il conteggio: il pulsante dice **Guidi tu** e la band ti segue comunque da un brano all’altro. Per aggiungere il BPM vedi [[song-live-settings]].",
          "Come conta la band si imposta nelle opzioni del conteggio (vedi [[count-in]]).",
        ],
      },
      {
        type: "steps",
        title: "Portare la band a un punto del brano",
        items: [
          "Mentre la band suona il brano, tieni premuta una battuta, una riga o una sezione.",
          "Controlla il punto: viene segnato, e una scheda chiede **Sincronizzare la band qui?**",
          "Tocca **Sincronizza la band qui**. Tutti saltano a quel punto, sul movimento più vicino. **Annulla** lascia la band dov’è.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un tocco semplice sul brano non sposta nessuno, così un tocco per sbaglio non può spostare la band. La scheda sparisce da sola dopo 8 secondi senza risposta.",
      },
      {
        type: "steps",
        title: "Impostare il tempo con i tocchi",
        items: [
          "Mentre la band suona il brano, apri **Opzioni**.",
          "Sotto **Mentre suona il brano**, tocca **Tap tempo** quattro volte, regolare sul tempo. Dopo il primo tocco il pulsante conta alla rovescia: **Ancora 3 tocchi**.",
          "Leggi il nuovo BPM sul pulsante dopo il quarto tocco. Gli schermi della band lo seguono e nessuno perde il punto nel brano.",
        ],
      },
      {
        type: "list",
        title: "Ripetere una sezione o aspettare",
        items: [
          "**Ripeti**, accanto a **Tap tempo**, ripete la sezione in corso (un vamp, un assolo) finché non tocchi **Lascia**. Mentre si ripete, **Lascia** è anche sopra il brano.",
          "Su una corona il brano ti aspetta: tocca **Prosegui** sopra il brano.",
          "Con un pedale, mentre la band suona il brano, una pressione porta tutti alla sezione successiva o precedente, a tempo.",
        ],
      },
    ],
  },
  {
    id: "live-v2-follow-the-leader",
    title: "Seguire il leader, guardare avanti e tornare",
    summary: "Da membro, segui il brano e la posizione del leader, guarda un altro brano per un momento, oppure resta per conto tuo.",
    roles: ["member"],
    kind: "task",
    keywords: ["segui", "stai seguendo", "occhiata", "stai guardando", "torna ora", "resto qui", "per conto tuo", "torna al live"],
    related: ["live-v2-screen", "live-v2-step-songs", "live-v2-chords-on-the-beat", "stage-bluetooth-sync"],
    body: [
      {
        type: "p",
        text: "Quando apri la schermata del brano segui il leader. Non c’è ancora nessuno? Al centro leggi **In attesa del leader** e muovi il tuo schermo da solo. Quando il leader è dentro, il brano sul tuo schermo cambia con il suo, e mentre la band suona l’evidenziazione segue la musica. Un interruttore vale per tutti e due: il pulsante al centro, **Stai seguendo**. Se il tuo dispositivo resta senza rete dice **Senza segnale**, e riprende a seguire da solo quando il segnale torna.",
      },
      {
        type: "steps",
        title: "Guardare un altro brano",
        items: [
          "Tocca **Avanti** o **Indietro**, scorri il brano di lato, oppure tocca la striscia e scegli un brano dalla scaletta.",
          "Controlla la striscia: dice **Stai guardando** e un anello fa il conto alla rovescia. Il pulsante al centro dice **Torna ora**, con i secondi rimasti sotto.",
          "Aspetta: dopo 8 secondi il tuo schermo torna al brano del leader, nel punto in cui è la band. Ogni tocco fa ripartire gli 8 secondi.",
          "Tocca **Torna ora** per tornare subito.",
        ],
      },
      {
        type: "steps",
        title: "Restare per conto tuo",
        items: [
          "Tocca **Resto qui** sulla striscia mentre guardi un altro brano. La striscia dice **Per conto tuo** e niente sposta il tuo schermo.",
          "Tocca **Segui** per tornare con la band.",
        ],
      },
      {
        type: "list",
        items: [
          "Anche toccare **Stai seguendo** ti mette per conto tuo, in qualsiasi momento.",
          "Guardare un altro brano cambia solo il tuo schermo. Il leader e il resto della band non lo vedono.",
          "Sotto **Stai seguendo** leggi **Traccia + band** mentre suona la base del brano.",
          "Senza internet continui a seguire via Bluetooth quando il telefono del leader è vicino (vedi [[stage-bluetooth-sync]]).",
        ],
      },
    ],
  },
  {
    id: "live-v2-chords-on-the-beat",
    title: "L’accordo da suonare ora, acceso sul suo movimento",
    summary: "Mentre la band suona, l’accordo da suonare ora si accende sul suo movimento e il successivo viene contornato un po’ prima.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["sincronizzazione accordi", "evidenziazione", "evidenziazione mobile", "accordo successivo", "mezzo movimento", "accordi grandi", "ora", "dopo"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader"],
    body: [
      {
        type: "p",
        text: "Mentre la band suona un brano, l’accordo da suonare ora si accende sul suo movimento, nella griglia accordi e negli accordi sopra il testo. La battuta in cui si trova resta leggermente evidenziata. La riga che si sta cantando è colorata, con una barra sottile lungo il bordo sinistro, così ritrovi il punto con un’occhiata. Sullo schermo niente si sposta o cambia dimensione.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "Il G acceso sul suo movimento nella riga di accordi della strofa, la riga di accordi leggermente accesa e la riga cantata colorata, con la barra sul bordo." },
      {
        type: "list",
        items: [
          "Gli accordi scritti come riga in cima a una sezione, per esempio ♪ [Am] [F] [C] [G], sono la progressione di quella sezione: si ripetono battuta per battuta sotto le righe cantate e la riga resta accesa piano mentre suona. Le stanghette (|) o uno spazio più largo segnano le battute; senza, ogni accordo è una battuta.",
          "Una riga senza nulla da cantare dopo, come un intro o un assolo, suona le sue battute tante volte quante dice il suo “x2”, “(x3)” o “repeat”. Parole come “to top” o “D.C.” si vedono ma non si suonano.",
          "Una sezione scritta senza accordi propri, come una seconda strofa, suona la riga dell’ultima sezione dello stesso tipo. L’accordo compare in **Accordi grandi** e accanto al brano sugli schermi larghi; nell’altra sezione non si accende nulla.",
          "L’accordo successivo viene contornato un po’ prima, così vedi arrivare il cambio. La ripetizione dell’accordo in corso non viene contornata.",
          "Scegli l’anticipo in **Opzioni**, sotto **Mostra l’accordo successivo**: **No**, **½ movimento** o **1 movimento**. All’inizio è **½ movimento**.",
          "**Accordi semplificati** in **Opzioni** nasconde gli accordi di passaggio, da un movimento o meno, nella griglia accordi e nel testo su questo dispositivo. L’accordo prima resta quello da suonare. All’inizio è disattivata.",
          "**Evidenziazione mobile** in **Opzioni** nasconde l’evidenziazione su questo dispositivo. All’inizio è attiva.",
          "Entrambe le scelte restano sul dispositivo, non sul tuo account.",
          "**Accordi grandi** in **Opzioni** mostra solo l’accordo di ora e il successivo, molto grandi.",
          "Serve un brano con accordi e BPM che il leader ha fatto partire con **Play** (vedi [[live-v2-lead-a-song]]).",
        ],
      },
      {
        type: "devices",
        rows: [
          {
            devices: ["tablet", "web", "duoBook", "duoLaptop"],
            text: "L’accordo di ora e il successivo compaiono anche in grande accanto, sopra o sotto il brano, con i movimenti che mancano al cambio.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-step-songs",
    title: "Passare a un altro brano: pulsanti, scorrimento, pedali e Annulla",
    summary: "Quattro modi per andare al brano successivo o precedente mentre suoni, e come il leader annulla uno scorrimento.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["scorrimento", "pedale", "voltapagine", "brano successivo", "brano precedente", "annulla", "frecce", "pagina giù"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Mentre suoni ci sono quattro modi per passare a un altro brano. I brani saltati stasera vengono scavalcati.",
      },
      {
        type: "list",
        items: [
          "Tocca **Avanti** o **Indietro** in basso.",
          "Scorri il brano di lato: verso sinistra per il brano successivo, verso destra per il precedente.",
          "Premi un pedale voltapagine o un tasto: → e Pag giù vanno al brano successivo, ← e Pag su al precedente, in ogni vista. Su uno spartito con le pagine ferme voltano prima le sue pagine.",
          "Tocca la striscia e scegli un brano dalla scaletta.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Ogni passo sposta tutta la band. Dopo uno scorrimento, **Band spostata su … · Annulla** resta per 3 secondi: toccalo per riportare la band al brano di prima. Mentre un brano suona, il tuo scorrimento non cambia brano: usa **Indietro**, **Avanti** o la scaletta. Se non suona niente, o in pausa, lo cambia. Mentre la band suona un brano, o il brano è in pausa, il pedale passa invece da una sezione all’altra (vedi [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "Un passo è un’occhiata a un altro brano: il tuo schermo torna da solo al brano del leader (vedi [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Uno scorrimento conta solo se è chiaramente laterale e non parte dal bordo dello schermo, così scorrere il testo non cambia brano. Su una griglia più larga dello schermo, o su pagine ingrandite, il dito di lato sposta quelle e il brano resta.",
      },
    ],
  },
  {
    id: "live-v2-up-next",
    title: "Dopo: il brano successivo e chi lo fa partire",
    summary: "Verso la fine di un brano, una scheda mostra tonalità, BPM e attacco del brano successivo, e ti dice quando sei tu a partire.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["dopo", "attacco", "chi parte", "parti tu", "primo accordo", "brano successivo", "tonalità", "segue"],
    related: ["live-v2-screen", "live-v2-lead-a-song", "live-v2-step-songs"],
    body: [
      {
        type: "p",
        text: "Mentre la band suona un brano, nella sua ultima sezione o nelle ultime 8 battute, una scheda sopra il brano dice **Dopo**. La striscia nomina già il brano successivo; la scheda aggiunge quello che ti serve per farlo partire.",
      },
      {
        type: "list",
        items: [
          "La tonalità e il BPM del brano successivo.",
          "Il suo attacco, quando il brano ne ha uno: chi parte, come (conteggio, fill di batteria, un accordo, nota singola, pad, la traccia o partenza libera), su quale accordo, per quante battute e movimenti, e una breve nota. Per esempio “Parte Sam: fill di batteria · su Em7 · 1 battuta”.",
          "Quando l’attacco nomina te, per account o per lo strumento che suoni, la scheda è piena del colore di evidenziazione e dice **Parti tu**.",
          "La scaletta di un gig può avere un attacco suo per un brano. Vince su quello del brano, dettaglio per dettaglio.",
          "Sull’ultimo movimento del conteggio, **Primo accordo** mostra l’accordo dell’attacco, oppure il primo accordo del brano.",
          "I brani saltati stasera non contano: la scheda parla del prossimo brano che la band suonerà.",
          "L’ultimo brano non ha scheda. Quando è finito, lo schermo dice **Fine della scaletta**.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["tablet", "web", "duoBook"], text: "In orizzontale, l’attacco sta anche sotto il brano successivo nella colonna della scaletta." },
          { devices: ["tablet", "duoLaptop"], text: "Su un tablet in verticale e sulla metà piana di un telefono a doppio schermo piegato come un portatile, l’attacco del brano successivo è sul deck per tutto il brano: una scheda piena **Parti tu** quando tocca a te, una riga negli altri casi." },
        ],
      },
    ],
  },
  {
    id: "live-v2-arrangement",
    title: "Cambiare l’ordine in cui si suonano le sezioni di un brano",
    summary: "Da admin, imposta l’ordine delle sezioni di un brano solo per stasera o per sempre, da Opzioni nella schermata del brano.",
    roles: ["admin"],
    kind: "task",
    keywords: ["arrangiamento", "ordine delle sezioni", "versione corta", "solo stasera", "sempre", "ripetere il ritornello", "saltare una strofa", "come scritto"],
    related: ["live-v2-options", "live-v2-lead-a-song", "lyrics-and-chords-format"],
    body: [
      {
        type: "p",
        text: "L’arrangiamento di un brano è l’ordine in cui la band suona le sue sezioni: ripetere il ritornello, togliere una strofa, fare una versione corta stasera. L’evidenziazione, le battute, le righe e gli accordi seguono quell’ordine su ogni telefono.",
      },
      {
        type: "steps",
        items: [
          "Nella schermata del brano, vai al brano e tocca **Opzioni**.",
          "Tocca **Arrangiamento**. La riga mostra l’ordine suonato adesso.",
          "Sotto **Ordine**, sposta una sezione in su o in giù con le frecce, oppure toglila con ×.",
          "Sotto **Aggiungi una sezione**, tocca il nome di una sezione per aggiungerla in fondo all’ordine. Toccalo di nuovo per suonarla un’altra volta.",
          "Sotto **Salva per**, scegli **Solo stasera** (la scaletta di questo gig) o **Sempre** (il brano stesso).",
          "Tocca **Salva**.",
        ],
      },
      {
        type: "list",
        items: [
          "**Come scritto** riporta l’ordine al brano così com’è scritto. Tocca **Salva** per lasciarlo così.",
          "L’ordine di stasera vince su quello del brano, per intero. Il foglio dice quale è in uso: “Stasera ha un ordine suo.” oppure “Il brano ha un ordine suo.”",
          "La riga c’è per un brano con almeno due sezioni.",
          "Un brano suonato con una base tiene l’ordine della registrazione: la riga dice **Come la registrazione** e il foglio non ha niente da cambiare.",
          "A una prova non c’è **Solo stasera**: l’ordine si salva sul brano.",
          "Il dispositivo della regia non riproduce nessun file audio per un brano con un ordine suo.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Se la registrazione del brano è tagliata e le sue sezioni sono segnate (vedi [[live-v2-track-sections]]), gli schermi seguono quelle sezioni e il dispositivo del regista fa comunque partire il file. Un ordine vostro, o **Come scritto**, vince su di esse: allora non parte nessun file.",
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Imposta l’ordine da **Opzioni**." },
          { role: "member", text: "Segue l’ordine sullo schermo. In **Opzioni** non c’è la riga **Arrangiamento**." },
        ],
      },
    ],
  },
  {
    id: "live-v2-tempo-map",
    title: "Trovare il tempo di una registrazione, la battuta 1 e i cambi",
    summary: "Da admin, fai ascoltare all’app la registrazione del brano: trova il BPM, dov’è la battuta 1 e dove il tempo cambia, così ogni schermo la segue battuta per battuta.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mappa del tempo", "cambio di tempo", "base", "sequenza", "traccia del click", "click", "midi", "daw", "battuta 1", "primo battere", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Se il brano ha una registrazione, l’app può ascoltarla e trovare il BPM, la battuta 1 e ogni accelerazione o rallentamento. L’evidenziazione, gli accordi, la luce del tempo e il conteggio seguono poi la registrazione battuta per battuta su ogni telefono.",
      },
      {
        type: "steps",
        title: "Trovare il tempo",
        items: [
          "Apri la pagina del brano e tocca **Modifica**. In **Dettagli**, apri **Tempo e base**.",
          "Tocca **Trova il tempo**. L’app ascolta sul tuo dispositivo, anche un file appena scelto: ci mette pochi secondi, di più per un brano lungo.",
          "Tocca **Ascolta**: la registrazione suona con un click. I click non cadono sul tempo? Tocca **Metà** o **Doppio**, oppure batti il tempo su **Tap**.",
          "Quando una registrazione si può contare in più modi, o il brano ha già un tempo, l’app mostra tra cosa scegliere, al massimo tre, ognuno con il suo pulsante per sentirlo. **Usa** ne prende uno, **Tieni** lascia quello che il brano ha: prima di allora non cambia nulla.",
          "Tocca **Salva** in alto: tutto si salva con il brano.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un link di YouTube, Spotify o altro non si può ascoltare. Aggiungi la registrazione come file in **Dettagli**, oppure usa **Tap**.",
      },
      {
        type: "steps",
        title: "Impostare la battuta 1",
        items: [
          "Sotto **Dove parte il brano** vedi la registrazione con sopra un 1. È la battuta 1: dove finisce il conteggio e da cui si conta la musica.",
          "Trascina l’1, o spostalo di un movimento alla volta con − e +.",
          "Tocca **Ascolta la battuta 1** per sentirla con il click. Mentre suona puoi anche toccare **Questo è l’1** proprio lì.",
        ],
      },
      {
        type: "list",
        title: "Cambi di tempo",
        items: [
          "Sotto **Cambi di tempo** ogni riga dice da quando e a che velocità. **Ascolta il cambio** fa sentire il primo con il click.",
          "La matita corregge una riga, il cestino la toglie, **Aggiungi un cambio** ne aggiunge una. L’app segue il brano, ma può non sentire un rallentamento fatto solo negli ultimi movimenti: aggiungi quel cambio a mano.",
          "La registrazione è fatta con il click? **Traccia del click** legge il click da solo e **File MIDI** un file MIDI standard con il tempo: sono tutti e due esatti. Esportali dallo stesso inizio della registrazione.",
        ],
      },
      {
        type: "list",
        title: "Da sapere",
        items: [
          "Il tempo della registrazione, la sua battuta 1 e i suoi cambi valgono per quel file. Se cambi la registrazione del brano non si usano per quella nuova: trovali di nuovo.",
          "Il BPM del brano è diverso da quello della registrazione? L’app lo dice, e il testo segue la registrazione. Scegli tu quale dei due usare.",
          "Il conteggio usa il tempo della battuta 1. Se la registrazione conta già da sola, l’app lo dice sotto **Conteggio**: **Usa quel conteggio** non ci mette sopra altri click.",
          "Un brano senza cambi di tempo suona a un solo BPM. Una sezione che ha un tempo nel nome, per esempio “Bridge = 92”, suona a 92.",
          "I cambi di tempo non si usano per un brano con un ordine delle sezioni suo (vedi [[live-v2-arrangement]]). Con le parti del brano segnate su una registrazione tagliata, invece, sì (vedi [[live-v2-track-sections]]).",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Tempo e base con il tempo trovato nella registrazione: il BPM, la battuta 1 e dove cambia." },
      {
        type: "note",
        tone: "privacy",
        text: "La registrazione si ascolta sul tuo dispositivo. Anche la traccia del click e il file MIDI che scegli si leggono lì, e non vengono caricati.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Pronto da suonare: cosa serve a un brano prima della data",
    summary: "Su un brano e su una scaletta, vedi cosa serve agli schermi per seguire ogni brano con la band e, da admin, come sistemarlo.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["pronto per live", "battuta 1", "tempo", "righe di accordi", "durata della traccia", "cose da sistemare", "scaletta", "medley"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Prima del gig, BandWith controlla ciò che serve agli schermi per seguire ogni brano con la band. Nel menu del brano, la riga **Pronto da suonare** mostra una spunta, o quante cose ci sono da sistemare. Toccala per vedere l’elenco. Per un admin, ogni cosa da sistemare è un pulsante che apre l’editor del brano in quel punto.",
      },
      {
        type: "table",
        head: ["Controllo", "Pronto quando", "Come lo sistema un admin"],
        rows: [
          ["**Tempo**", "Il brano ha un BPM. Senza, gli schermi non possono seguirlo.", "“Imposta il tempo: battilo o prendilo dalla registrazione.” apre il **BPM** in **Dettagli**."],
          ["**Battuta 1**", "Il brano non ha traccia, oppure la battuta 1 è impostata nella sua traccia (vedi [[live-v2-tempo-map]]). Senza, traccia e schermi possono sfasare di tutto il conteggio.", "“Imposta dov’è la battuta 1, in Dove parte il brano.” apre **Dove parte il brano**. L’app può trovarla nella traccia."],
          ["**Accordi**", "Il brano ha una griglia di accordi, accordi sopra le parole o righe di accordi (vedi [[live-v2-chords-on-the-beat]]). Con il solo testo, si vede solo il testo. Senza niente di scritto è solo un’informazione: la traccia e la luce del tempo vanno comunque, e il brano non conta tra quelli non pronti.", "Niente da sistemare. Per accendere gli accordi mentre suoni, scrivili sopra le parole o in righe, oppure importa una griglia di accordi."],
          ["**Tempi del testo**", "Segnate con [[live-v2-sync-lines]], oppure stimate dalla durata del brano (solo un’informazione). Modificare il testo mantiene i tempi di ogni riga che resta (una parola corretta li tiene tutti); una riga nuova va segnata di nuovo: è una cosa da sistemare, per esempio “Riga 9 · Batti di nuovo il suo tempo”.", "“Sincronizza di nuovo il testo, in Tempi del testo.” apre **Tempi del testo**."],
          ["**Durata della traccia**", "La traccia non è molto più corta del testo, oppure le parti del brano che suona sono segnate (vedi [[live-v2-track-sections]]). Altrimenti una versione tagliata, come un medley, spalmerebbe tutto il testo su meno tempo.", "“Segna le parti del brano che suona questa traccia, in Parti del brano nella registrazione.” apre **Parti del brano nella registrazione**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Pronto da suonare su un brano la cui traccia non ha ancora la battuta 1: ogni controllo, e come lo sistema un admin." },
      {
        type: "list",
        title: "Su una scaletta",
        items: [
          "La scaletta di una data o di una prova mostra una riga come “3 brani non sono pronti da suonare”. Toccala per vedere quei brani e cosa manca a ciascuno.",
          "Quando tutti i brani sono pronti, la riga dice **Tutti i brani sono pronti da suonare**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "La scaletta di stasera: la riga sotto i brani dice che un brano non è pronto da suonare." },
      {
        type: "note",
        tone: "tip",
        text: "Gli admin vedono come sistemare ogni controllo, e ogni pulsante apre l’editor del brano in quel punto. I membri vedono solo lo stato, con **Avvisa l’admin** per mandare all’admin ciò che manca. In una scaletta leggono “I tuoi admin possono sistemarli prima del gig.”",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Tempi del testo: tocca dove inizia ogni riga",
    summary: "Da admin, tocca a tempo sulla traccia del brano, o indica quante battute dura ogni riga, così gli schermi seguono le righe dove vengono cantate.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizza righe", "tocca a tempo", "battute per riga", "tempi delle righe", "testo", "annulla", "indietro 5 s", "stimate", "testo cambiato"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "Finché non le segni, l’app colloca le righe in base alla durata del brano. Basta un ascolto: tocca quando inizia ogni riga e gli schermi seguiranno le righe dove vengono cantate. Anche le sezioni e le loro righe di accordi seguono le righe, così una strofa lunga o un ritornello corto suonano le battute che hanno davvero.",
      },
      {
        type: "steps",
        title: "Aprire Tempi del testo",
        items: [
          "Apri la pagina del brano e tocca **Modifica**. In **Dettagli**, apri **Tempo e base**: la riga è in fondo.",
          "Tocca **Tempi del testo**. La riga mostra cosa è salvato: **Stimate dalla durata del brano.**, **Sincronizzate: segnate a tempo sulla traccia**, **Sincronizzate: battute per riga** oppure **Sincronizzate: tempi da un file .lrc** (vedi [[import-chords-and-lyrics]]).",
        ],
      },
      {
        type: "steps",
        title: "Tocca a tempo sulla traccia",
        items: [
          "Tocca **Play**. Sul pulsante grande vedi la prossima riga da toccare. Su un dispositivo a doppio schermo piegato come un portatile, le righe sono nella metà in alto e i pulsanti nella metà in basso, sotto le mani.",
          "Tocca il pulsante quando inizia ogni riga. Una riga di accordi senza nulla di cantato dopo, come un intro o un assolo, si tocca quando partono i suoi accordi; una riga con righe cantate dopo parte con loro.",
          "Toccato troppo presto? **Annulla** toglie l’ultimo tocco. Hai perso il punto? **Indietro 5 s** riporta indietro la traccia e toglie le righe toccate dopo quel punto. **Ricomincia** le toglie tutte.",
          "Quando tutte le righe sono segnate, tocca **Fatto**, poi **Salva** in alto nel brano.",
          "Serve una pausa? Chiudi (X, Indietro o un tocco fuori): chiede, per esempio, “Salvare 12 righe?”. **Salva**, sotto **Finisci più tardi**, tiene i tuoi tap su questo dispositivo, e riaprendo **Tempi del testo** riprendi dalla riga successiva. **Continua** resta, **Scarta** li toglie.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Tempi del testo mentre suona la traccia: tre righe toccate, la successiva sul pulsante grande." },
      {
        type: "steps",
        title: "Spostare tutte le righe insieme",
        items: [
          "Le righe si accendono tutte un po’ troppo presto o troppo tardi? Apri **Tempi del testo** su un brano segnato sulla sua traccia: sotto i pulsanti c’è **Sposta tutte le righe**.",
          "Tocca **Riproduci**, o una riga dell’elenco per partire da poco prima. **Accesa ora** mostra la riga che si accenderebbe in quel momento.",
          "Tocca 0,1 s o 0,5 s sotto **Prima** o **Più tardi** finché è giusto, poi tocca **Fatto** e salva il brano.",
        ],
      },
      {
        type: "steps",
        title: "Senza traccia: battute per riga",
        items: [
          "Senza registrazione, con una che questo dispositivo non riesce a riprodurre, o in **Battute per riga**, ogni riga ha − e + per dire quante battute dura, dalla battuta 1. Si parte dalla stima dell’app.",
          "Tocca **Fatto** e salva il brano. **Usa la stima** toglie i tempi salvati.",
        ],
      },
      {
        type: "steps",
        title: "Due voci insieme",
        items: [
          "Quando due cantanti si sovrappongono, in **Battute per riga** attiva **Insieme** tra le loro due righe (c’è quando due righe vicine hanno voci diverse, segnate nel testo). Restano accese tutte e due finché inizia la riga dopo o un assolo, ognuna con i suoi accordi.",
          "Tocca **Fatto** e salva il brano. L’inizio delle righe non cambia.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "I tempi contano dalla battuta 1 e seguono i cambi di tempo: se la traccia ha un conteggio iniziale, imposta prima la battuta 1 in **Dove parte il brano**. Un cambio di tempo in seguito non li perde, e nemmeno modificare il testo: al salvataggio l’app dice “Salvato. Tempi mantenuti”, o nomina le righe nuove da segnare di nuovo. Il passo ha bisogno del testo: senza dice “Prima scrivi il testo.”",
      },
      {
        type: "note",
        tone: "tip",
        text: "Una registrazione tagliata ad alcune sezioni (vedi [[live-v2-track-sections]]) non si può segnare a tempo: usa **Battute per riga**. Le righe segnate prima di segnarne le parti del brano vanno segnate di nuovo.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Segna le parti del brano che suona una registrazione tagliata",
    summary: "Da admin, quando la registrazione di un brano è una versione corta o un pezzo di medley, segna le parti del brano che suona: gli schermi le seguono e la traccia parte comunque.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sezioni di questa traccia", "versione tagliata", "versione corta", "medley", "base", "traccia più corta", "come scritto"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Una registrazione che salta delle sezioni (una versione corta, un pezzo di medley) non corrisponde al brano come è scritto. **Pronto da suonare** dice allora “La traccia sembra molto più corta del testo (una versione tagliata?).” Segna le sezioni che la registrazione suona, nel suo ordine: gli schermi le seguono su ogni telefono e il dispositivo del regista fa comunque partire il file, allineato battuta per battuta.",
      },
      {
        type: "steps",
        title: "Segna le parti del brano",
        items: [
          "Apri la pagina del brano e tocca **Modifica**. In **Dettagli**, apri **Tempo e base**: la riga è in fondo.",
          "Tocca **Parti del brano nella registrazione** (**Parti del brano sulla base** se suonate con una base). La riga mostra **Come scritto** o le sezioni segnate.",
          "In **Ordine**, togli con × le sezioni che la registrazione salta e sposta le altre con le frecce nell’ordine della registrazione.",
          "In **Aggiungi una sezione**, tocca il nome di una sezione per aggiungerla in fondo, per esempio un ritornello che la registrazione ripete.",
          "Tocca **Fatto**, poi **Salva** in alto nel brano.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Parti del brano nella registrazione: l’ordine in cui le suona la registrazione, Aggiungi una sezione, Come scritto e Fatto." },
      {
        type: "list",
        title: "Buono a sapersi",
        items: [
          "La riga c’è per un brano con una registrazione caricata e almeno due sezioni.",
          "Le sezioni valgono per una registrazione. Se cambi la registrazione del brano non si usano finché non le segni di nuovo.",
          "**Come scritto** le toglie: la registrazione suona il brano come è scritto.",
          "I cambi di tempo e la battuta 1 appartengono alla registrazione, quindi restano validi.",
          "Un ordine che la band imposta nella schermata del brano, o **Come scritto** lì, vince sulle sezioni della registrazione. Allora il dispositivo del regista non fa partire nessun file (vedi [[live-v2-arrangement]]).",
          "Una registrazione tagliata ad alcune sezioni non si può segnare a tempo in **Tempi del testo**: usa **Battute per riga**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Segna le parti del brano nell’editor del brano, in **Tempo e base**." },
          { role: "member", text: "Le segue mentre suona. Vede se il passo è fatto, con **Avvisa l’admin**." },
        ],
      },
    ],
  },
];
