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
        text: "Il giorno del gig, tocca **Live** (in prova il pulsante è **In prova**) e la schermata si apre sul brano. Una striscia in alto dice a che punto della scaletta è la band, il brano occupa il centro e i pulsanti grandi stanno in basso. Tutto il resto è in **Opzioni** (vedi [[live-v2-options]]).",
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
          "Senza internet, un’etichetta dice **Offline**, **Offline · Bluetooth**, oppure “Offline · …” con l’ora in cui i brani sono stati salvati sul dispositivo.",
        ],
      },
      {
        type: "list",
        title: "I pulsanti in basso",
        items: [
          "**Indietro** e **Avanti** portano al brano precedente e al successivo. Su uno schermo stretto sono solo frecce. Mentre un brano suona, tieni premuto il pulsante per mezzo secondo per cambiare brano: un tocco dice solo **Tieni premuto per cambiare brano**.",
          "Il pulsante al centro cambia secondo il momento. Per l’admin che guida è **Play**. Mentre il brano suona dice **In riproduzione**; in prova è **Pausa**, poi **Riprendi**. Su un brano senza BPM dice **Guidi tu** (vedi [[live-v2-lead-a-song]]).",
          "**Stop** ha il suo posto lì accanto, per l’admin che guida, ed è spento quando non suona niente. Tienilo premuto per fermare il brano per tutti; durante il conteggio basta un tocco.",
          "Quando un brano è finito, lo schermo dice **Fine del brano** e resta lì. Il pulsante al centro di chi guida diventa **Dall’inizio**, per risuonarlo; con **Avanti** basta un tocco per proseguire.",
          "Per un membro è **Stai seguendo**, **Torna ora** oppure **Segui** (vedi [[live-v2-follow-the-leader]]). Sui brani con un tempo, il membro ha lì accanto anche la luce del tempo: il tempo con scritto **Luce** (**Luce del tempo** sugli schermi larghi), un tocco per avviarla o fermarla (vedi [[stage-click]]).",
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
          "Mentre suoni, le notifiche di BandWith non compaiono e non suonano: aspettano in In arrivo con il numero rosso, e una riga dice quante ne sono arrivate quando chiudi la schermata del brano. Lo stesso vale fuori da quella schermata mentre suona un brano, un click o un conteggio. Anche l’avviso di partire del telefono resta fermo: se la sua ora passa mentre suoni, dopo non compare.",
          "Su Android tocca **Consenti** accanto a **Silenzia chiamate e notifiche mentre suoni**, una volta sola, e attiva l’accesso per BandWith. Da lì in poi Non disturbare si attiva quando suoni e si disattiva dopo: chiamate e altre app restano mute. Su Android da 10 a 14, un’app che fai passare in Non disturbare suona comunque. Su un telefono meno recente una chiamata può comunque comparire sullo schermo e, se il tuo Non disturbare è già attivo, decide lui chi può suonare. Le sveglie suonano comunque. Dopo tre ore senza un tocco, senza un nuovo brano e senza niente che suona, le chiamate suonano di nuovo fino al prossimo tocco o brano.",
          "Su iPhone e iPad un’app non può silenziare le chiamate. Tocca **Come** accanto a **Silenzia le chiamate mentre suoni**: con quei passaggi crei una volta una full immersion solo per BandWith, che si attiva da sola mentre BandWith è aperto. Lascia disattivate le Notifiche urgenti (Notifiche tempestive su iOS 27): se sono attive, promemoria e consegne suonano comunque. Il tuo Non disturbare resta com’è.",
          "Su un computer attiva tu Non disturbare: una pagina web non può zittire gli altri programmi.",
          "La riga compare prima del primo brano, mai sopra uno già iniziato. Se la chiudi, la ritrovi in **Band** › **Tu e impostazioni** › **Notifiche**.",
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
          "Chi dà l’attacco, l’app o qualcuno della band, si imposta nelle opzioni del conteggio (vedi [[count-in]]).",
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
          "Con un pedale, mentre la band suona il brano, una pressione porta tutti alla sezione successiva o precedente, a tempo. Nella prima e nell’ultima sezione, tienilo premuto per andare al brano prima o dopo.",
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
          "Tocca **Avanti** o **Indietro** in basso. Mentre un brano suona, tieni premuto per mezzo secondo.",
          "Scorri il brano di lato: verso sinistra per il brano successivo, verso destra per il precedente.",
          "Premi un pedale voltapagine o un tasto: → e Pag giù vanno al brano successivo, ← e Pag su al precedente, in ogni vista. Su uno spartito con le pagine ferme voltano prima le sue pagine. Mentre un brano suona, chi guida lo tiene premuto: una sola pressione non cambia mai brano.",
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
    summary: "Da admin, fai ascoltare all’app il file del brano: in Traccia trova il BPM, la battuta 1 e i cambi di tempo, così ogni schermo lo segue battuta per battuta.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mappa del tempo", "cambio di tempo", "base", "sequenza", "traccia del click", "click", "midi", "daw", "battuta 1", "primo battere", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Con un file sul brano (la registrazione o una base), l’app può ascoltarlo e trovare il BPM, dov’è la battuta 1 e ogni accelerazione o rallentamento. Evidenziazione, accordi, luce del tempo e conteggio lo seguono poi battuta per battuta su ogni telefono.",
      },
      {
        type: "steps",
        title: "Trovare il tempo",
        items: [
          "Nella pagina del brano apri **Opzioni** (•••) e tocca **Modifica**. In **Dettagli**, sotto **Traccia**, tocca **Fai seguire il testo**. La prima volta l’app ascolta il file sul tuo dispositivo: bastano pochi secondi, di più per un brano lungo.",
          "**Traccia** si apre su **Tempo**, con il brano disegnato sulle sue battute. Tocca **Riproduci** con **Click** attivo. L’app può sbagliare: il click acuto cade sul primo movimento di ogni battuta? Allora tocca **È a tempo**. Se no, **Non è a tempo** ti porta all’uno.",
          "È sbagliato proprio il tempo, troppo veloce o troppo lento? Apri la riga del tempo e tocca **Metà** o **Doppio**, oppure batti il tempo su **Tap**. **Cercalo di nuovo** riascolta il file.",
          "Quando il file si può contare in più modi, scegli tu: **Usa** ne prende uno, **Tieni** lascia quello che c’è, e ognuno ha il suo pulsante per ascoltarlo. Quando il brano dice un BPM diverso dal file, l’app chiede qual è quello giusto: **Tempo base** o **Tempo brano**.",
          "Con un file in stereo l’app può poi proporre il click su un lato: **Aggiungi click** o **Resta in stereo**. Tocca **Salva** in cima al brano: tutto si salva con lui.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un link di YouTube, Spotify o di altri non si può ascoltare. Aggiungi il file in **Dettagli** con **Aggiungi una base**, oppure tocca **Suona sopra la registrazione** quando il brano ne ha una. Senza file, **Traccia** si apre lo stesso, con **Conta il brano in battute**: le battute vanno al tempo del brano.",
      },
      {
        type: "steps",
        title: "Impostare la battuta 1",
        items: [
          "In **Tempo**, l’1 sul disegno del brano è la battuta 1: dove finisce il conteggio e da dove si conta la musica. Trascinalo sul primo movimento.",
          "Sotto la risposta, **Sposta l’uno** lo muove di un movimento alla volta con − e +, **Di un filo** di poco, e la riga dice dove comincia la battuta 1. **Ascolta la battuta 1** la fa sentire con il click.",
        ],
      },
      {
        type: "list",
        title: "Cambi di tempo",
        items: [
          "Per aggiungerne uno, riproduci o tocca il disegno del brano in quel punto, poi tocca il pulsante che aggiunge un cambio di tempo a quella battuta. Ogni cambio ha la sua riga, con la battuta da cui parte e la velocità. **Ascolta il cambio** lo fa sentire con il click, **Rimuovi** lo toglie.",
          "L’app segue il file, ma può non sentire un rallentamento solo negli ultimi movimenti: quel cambio aggiungilo a mano.",
          "Il file è stato fatto con un click? In **Tempo esatto dalla tua DAW**, **Traccia del click** legge il click da solo e **File MIDI** un file MIDI standard con il tempo: entrambi sono esatti. Esportali dallo stesso progetto del file.",
        ],
      },
      {
        type: "list",
        title: "Da sapere",
        items: [
          "Le battute, la battuta 1 e i cambi di tempo appartengono a quel file. Metti un altro file sul brano e la riga **Fai seguire il testo** ti chiede di ricontrollare il tempo.",
          "Il conteggio usa il tempo della battuta 1. Se la base conta già da sola, l’app lo dice sotto **Conteggio**: **Usa quel conteggio** non ci mette sopra altri click. Se prima della battuta 1 si sente la batteria della registrazione, accendi lì **Batteria prima della battuta 1**: il conteggio mostra i numeri e il nostro click resta muto da quando si sente la registrazione, se il telefono che la suona l’ha pronta. Aggiorna l’app su tutti i telefoni.",
          "Un brano senza cambi di tempo suona a un solo BPM.",
          "I cambi di tempo non si usano mentre la band suona un proprio ordine delle sezioni (vedi [[live-v2-arrangement]]).",
          "Con Pro, l’app può anche suonare il click a parte, su un lato, a tempo con la base. La base così com’è resta gratuita.",
          "La base cambia tonalità con il brano una volta detta la sua: in **Audio**, **Questo file è in**. Una base più lunga di 7 minuti non può cambiare tonalità.",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Traccia, su Tempo: il tempo trovato nel file, la battuta 1 e i pulsanti per ascoltarla." },
      {
        type: "note",
        tone: "privacy",
        text: "Il file viene ascoltato sul tuo dispositivo. Anche la traccia del click e il file MIDI che scegli si leggono lì e non vengono caricati.",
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
          ["**Battuta 1**", "Il brano non ha un file su cui suonare, oppure la battuta 1 è impostata in **Traccia** (vedi [[live-v2-tempo-map]]). Senza, la base e gli schermi possono essere sfasati di tutto il conteggio.", "“Imposta il tempo e la battuta 1, in Traccia.” porta a **Dettagli**, sotto **Traccia**: tocca **Fai seguire il testo**."],
          ["**Accordi**", "Il brano ha una griglia di accordi, accordi sopra le parole o righe di accordi (vedi [[live-v2-chords-on-the-beat]]). Con il solo testo, si vede solo il testo. Senza niente di scritto è solo un’informazione: la traccia e la luce del tempo vanno comunque, e il brano non conta tra quelli non pronti.", "Niente da sistemare. Per accendere gli accordi mentre suoni, scrivili sopra le parole o in righe, oppure importa una griglia di accordi."],
          ["**Tempi del testo**", "Controllato in **Traccia** (vedi [[live-v2-sync-lines]]), oppure stimato dalla durata del brano (solo informazione). Una riga nuova o cambiata può richiedere di ricontrollare il suo punto: è una cosa da sistemare, per esempio “Riga 9 · Tocca di nuovo il suo tempo”.", "“Controlla dove entra il testo, in Traccia.” porta a **Fai seguire il testo**, poi **Testo**."],
          ["**Durata della traccia**", "La traccia non è molto più corta del testo, oppure le sue sezioni in **Traccia** dicono che cosa suona (vedi [[live-v2-track-sections]]). Altrimenti una versione tagliata, come un medley, spalmerebbe tutto il testo su meno tempo.", "“Controlla le sezioni, in Traccia.” porta a **Fai seguire il testo**, poi **Sezioni**."],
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
    title: "Tempi del testo: controlla dove entra ogni riga",
    summary: "Da admin, guarda dove cade ogni riga del testo sulle battute del brano e correggila a mano o a orecchio, così gli schermi seguono le parole dove vengono cantate.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizza righe", "tocca a tempo", "battute per riga", "tempi delle righe", "testo", "annulla", "indietro 5 s", "stimate", "testo cambiato"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "**Traccia** mette ogni riga sulle battute, a partire dagli accordi e dalle sezioni. Ascolta una volta e correggi ciò che entra presto o tardi: poi gli schermi seguono le righe dove vengono cantate.",
      },
      {
        type: "steps",
        title: "Aprire il testo",
        items: [
          "Nella pagina del brano apri **Opzioni** (•••) e tocca **Modifica**. In **Dettagli**, sotto **Traccia**, tocca **Fai seguire il testo**.",
          "Tocca **Testo**. Il titolo chiede **Il testo segue?** Un puntino su una scheda vuol dire che lì c’è ancora qualcosa da controllare.",
        ],
      },
      {
        type: "steps",
        title: "Ascoltare e spostare una riga",
        items: [
          "Tocca **Riproduci**: ogni riga si accende sulla sua battuta.",
          "Una riga entra presto o tardi? Toccala, poi spostala con − e +, di un movimento o di una battuta alla volta. **Ascolta** riparte da poco prima.",
          "Quando le righe entrano dove vengono cantate, tocca **Segue**, poi **Salva** in cima al brano.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Traccia, su Testo: le righe sulle loro battute, con i pulsanti per spostarne una e ascoltarla." },
      {
        type: "steps",
        title: "Rifare una sezione a orecchio",
        items: [
          "Tocca **A orecchio** su una sezione: parte, e vedi la prossima riga da toccare.",
          "Tocca il grande pulsante **Tap** quando inizia ogni riga. **Una indietro** annulla l’ultimo tocco.",
          "Dopo l’ultima riga della sezione la marcatura finisce e la sezione riparte, così puoi ascoltare.",
        ],
      },
      {
        type: "steps",
        title: "Tutte presto o tardi",
        items: [
          "Tutte le righe entrano un filo presto o tardi? Allora è la battuta 1 a essere fuori posto: in **Tempo**, trascina l’1, oppure spostalo con **Di un filo** sotto **Sposta l’uno** (vedi [[live-v2-tempo-map]]).",
          "Le righe si spostano con le battute.",
        ],
      },
      {
        type: "steps",
        title: "Due voci insieme",
        items: [
          "Quando due cantanti si sovrappongono, attiva **Insieme** tra le loro due righe (c’è quando righe vicine hanno voci diverse, segnate nel testo). Restano accese entrambe fino alla riga successiva.",
          "Tocca **Salva** in cima al brano.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Cambia le parole più avanti e la riga **Fai seguire il testo** dice **Il testo è cambiato: controllalo**. Un brano senza parole mostra **Aggiungi il testo al brano e qui si mette sulle battute.**",
      },
      {
        type: "note",
        tone: "tip",
        text: "Il file salta una parte del brano? Togli quella sezione in **Sezioni** (vedi [[live-v2-track-sections]]): le sue righe restano fuori, e **Rimetti** le riporta.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Sezioni: farle tornare con il file, anche se è tagliato",
    summary: "Da admin, controlla che le sezioni tornino battuta per battuta con il file del brano, e togli ciò che una versione corta o un pezzo di medley salta.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sezioni di questa traccia", "versione tagliata", "versione corta", "medley", "base", "traccia più corta", "come scritto"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Un file che salta delle sezioni (una versione corta, un pezzo di medley) non corrisponde al brano come è scritto. **Pronti da suonare** dice allora “La traccia sembra molto più corta del testo (una versione tagliata?).” In **Traccia**, su **Sezioni**, di’ che cosa suona il file: gli schermi lo seguono su ogni telefono, battuta per battuta.",
      },
      {
        type: "steps",
        title: "Far tornare le sezioni",
        items: [
          "Nella pagina del brano apri **Opzioni** (•••) e tocca **Modifica**. In **Dettagli**, sotto **Traccia**, tocca **Fai seguire il testo**, poi **Sezioni**.",
          "Ogni sezione ha le sue battute: − e + la accorciano o la allungano. Tocca una sezione per rinominarla, o per toglierla con il cestino quando il file la salta.",
          "Per dividerne una in due, riproduci o tocca il disegno del brano a quella battuta, poi tocca il pulsante che fa iniziare lì una sezione.",
          "Oppure tocca **Toccale mentre suona**: il file suona e tu tocchi **Tap** quando inizia ogni sezione. **Una indietro** annulla un tocco, **Fatto** tiene quello che hai segnato.",
          "Tocca **Tornano**, poi **Salva** in cima al brano.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Traccia, su Sezioni: le sezioni una dopo l’altra, ognuna in battute." },
      {
        type: "list",
        title: "Buono a sapersi",
        items: [
          "Sotto il titolo l’app dice se le battute tornano con il file.",
          "Le righe di una sezione che togli restano fuori: **Testo** dice quante, con **Rimetti**.",
          "**Annulla**, in cima a **Traccia**, annulla l’ultima modifica.",
          "Le sezioni appartengono a un file. Metti un altro file sul brano e ricontrollale.",
          "Un ordine che la band imposta nella schermata del brano, o **Come scritto** lì, vince sulle sezioni del file. In quel caso il dispositivo di riproduzione non suona alcun file (vedi [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Sistema le sezioni nell’editor del brano, in **Traccia**." },
          { role: "member", text: "Le segue mentre suona. Vede se il passo è fatto, con **Avvisa l’admin**." },
        ],
      },
    ],
  },
];
