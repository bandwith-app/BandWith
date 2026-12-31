import type { AreaText } from '../../types';

const together: AreaText = {
  area: {
    id: "together",
    title: "Prove, sondaggi e chat",
    intro: "Fissa le prove, trova una data che vada bene a tutta la band e parlatevi nelle chat della band, degli eventi e private.",
    icon: "chat",
  },

  articles: [
    // ───────────────────────────── Rehearsals ─────────────────────────────
    {
      id: "create-a-rehearsal",
      title: "Crea una prova",
      summary: "Una pagina sola: il giorno, gli orari, il luogo e chi viene. Il resto solo se serve.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nuova prova", "fissare una prova", "provare", "prove della band", "sessione", "sala prove"],
      related: ["rehearsal-songs-and-prep-tasks", "create-a-rehearsal-poll", "propose-a-rehearsal", "recurring-rehearsals", "rehearsal-drafts"],
      body: [
        { type: "p", text: "Gli admin creano una prova quando il giorno è già deciso. Non sei sicuro del giorno? Chiedi alla band: vedi [[create-a-rehearsal-poll]]." },
        {
          type: "steps",
          title: "Su un telefono",
          items: [
            "Tocca **Crea** (il + nella barra in basso) e scegli **Nuova prova**. Oppure tocca un giorno libero nel **Calendario**.",
            "La pagina propone il primo giorno senza impegni e dice quanti membri sono liberi. Tocca **Data**, **Inizia** o **Termina** per cambiarli.",
            "Scrivi il **Luogo**, o tocca uno dei posti usati di recente. Ancora nessuna sala? Tocca **Non ancora prenotato**: la pagina della prova lo chiede più avanti.",
            "**Chi viene** parte con tutta la band. Toccalo per una parte sola: **Voci**, **Ritmica**, **Acustica**, o persone una per una.",
            "Tocca **Crea prova**. La riga sopra dice quante persone ricevono una notifica.",
          ],
        },
        { type: "shot", id: "shot-rehearsal-wizard", caption: "Una nuova prova: giorno, orari, luogo e chi viene, in una pagina sola." },
        {
          type: "list",
          title: "Aggiungi solo se serve",
          items: [
            "**Si ripete**: **Una volta**, **Ogni sett.**, **Ogni 15 gg** o **Mensile** ([[recurring-rehearsals]]).",
            "**Cosa provare** e **Cose da fare e note** ([[rehearsal-songs-and-prep-tasks]]).",
            "**Per un gig**: il gig che si prepara. Si possono invitare anche i suoi sostituti.",
            "**Costo sala**: **Gratis** o **Pagato**. Per una sala a pagamento, la pagina mostra quanto viene a testa.",
          ],
        },
        { type: "p", text: "Chi viene riceve una notifica, e la prova compare nel suo calendario con **Ci sei?** ([[answer-a-rehearsal-invite]]). Tu risulti presente, a meno che ti tolga dall’elenco: la prova la gestisci comunque. **Nome** può restare vuoto: la prova lo prende da chi viene." },
        { type: "note", tone: "tip", text: "Senza connessione la prova resta su questo dispositivo e parte quando torni online." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Una schermata: le stesse righe del telefono, in colonne, con accanto l’**Anteprima**." },
            { devices: ["duoClosed", "duoBook", "duoLaptop", "duoLand"], text: "Un telefono a doppio schermo usa la pagina del telefono. Chiudi e Indietro passano nella barra laterale quando c’è." },
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Crea, modifica ed elimina le prove." },
            { role: "member", text: "Non può crearne: **Crea** mostra invece **Proponi prova** ([[propose-a-rehearsal]])." },
            { role: "deputy", text: "Non vede mai questa pagina. I sostituti di un gig si invitano da una prova fatta per quel gig." },
          ],
        },
      ],
    },
    {
      id: "rehearsal-songs-and-prep-tasks",
      title: "Aggiungi brani e cose da preparare a una prova",
      summary: "Scegli i brani su cui lavorare e le cose da preparare prima della prova.",
      roles: ["admin"],
      kind: "task",
      keywords: ["brani da provare", "scaletta della prova", "cose da fare", "compiti", "preparare", "portare"],
      related: ["create-a-rehearsal", "edit-a-rehearsal", "the-rehearsal-page", "todo-and-task-templates"],
      body: [
        {
          type: "p",
          text: "Aggiungi brani e cose da fare mentre crei la prova, in **Aggiungi solo se ti serve**, o più tardi sulla sua pagina ([[edit-a-rehearsal]]). I membri vedono i brani sulla pagina della prova.",
        },
        {
          type: "steps",
          title: "Brani",
          items: [
            "Apri **Cosa provare**, tocca **Aggiungi brani** e sceglili dal tuo repertorio.",
            "Oppure tocca **Modello di scaletta** per partire da una delle scalette salvate della band. Nell’editor della scaletta puoi cercare nella libreria, aggiungere un brano a mano (**Nuovo brano** apre lo stesso foglio di **Aggiungi brano**: **Titolo del brano \\***, **Artista originale**, tonalità, BPM e durata), poi tocca **Fatto**. In una scaletta nuova il **Nome scaletta** parte vuoto, con “Nuova scaletta” in grigio: tocca :check: a destra del campo per usarlo, oppure scrivi il tuo.",
            "Per togliere un brano, tocca la X accanto a lui sotto **Brani selezionati**.",
          ],
        },
        {
          type: "steps",
          title: "Cose da preparare",
          items: [
            "Apri **Cose da fare e note**, scrivi in **Aggiungi una cosa da fare** e tocca **+**, o usa una delle tue liste.",
            "Sotto quella appena aggiunta, scegli **Chi** la fa e **Quando**. Puoi anche lasciarli vuoti.",
            "Tocca la freccia su una cosa da fare per cambiarla o toglierla.",
          ],
        },
        {
          type: "p",
          text: "In una prova già fissata, le cose da fare si scrivono direttamente nella sua pagina, sotto **COSE DA FARE**: vengono salvate mentre le aggiungi. Vedi [[event-tasks]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Solo gli admin scelgono e cambiano i brani della prova. I membri aprono l’elenco con **SCALETTA** ma non possono modificarlo.",
        },
      ],
    },
    {
      id: "edit-a-rehearsal",
      title: "Modifica una prova",
      summary: "Cambia giorno, orari, luogo, persone, costo, brani, note o cose da fare direttamente sulla pagina della prova.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cambiare prova", "spostare prova", "riprogrammare", "aggiornare prova"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Apri la prova dal **Calendario** o dalla Home.",
            "Tocca quello che vuoi cambiare: giorno e orari, la matita accanto al luogo, **Chi c’è**, o **MODIFICA** accanto ai brani, a **NOTE PER LA BAND** o a **COSTO SALA**. Le cose da fare si scrivono sulla pagina, in **COSE DA FARE**.",
            "Si apre un foglio con solo quella parte. **Titolo, data e orari** ha anche **Si ripete**; **Organico** ha **Seleziona tutti**.",
            "Tocca **Salva**. Resta disattivato finché non cambi qualcosa.",
          ],
        },
        {
          type: "p",
          text: "Se chiudi il foglio con :x:, Indietro o trascinando in basso, la prova resta com’era. Se hai cambiato qualcosa, **Salvare le modifiche?** chiede prima: **Salva**, **Scarta** o **Continua a modificare**. Vale anche se apri un’altra parte della prova. I brani hanno il loro **Salva** nel foglio della scaletta.",
        },
        {
          type: "list",
          title: "Chi viene avvisato",
          items: [
            "Una nuova data o un nuovo orario di inizio chiedono di nuovo: chi aveva detto sì torna a «nessuna risposta» e riceve “Prova spostata” con la domanda. Chi aveva rifiutato riceve solo la nuova data.",
            "Una prova che si ripete ha una sola risposta per membro per tutta la serie: spostare la serie (un altro giorno o orario di inizio) chiede di nuovo a tutti; spostare **Solo questa data** chiede di nuovo solo per quella data, e la serie mantiene le sue risposte. Un membro può anche dire di no a una sola data ([[answer-a-rehearsal-invite]]).",
            "Un nuovo orario di fine o un nuovo luogo mandano a chi partecipa alla prova una notifica e una push “Prova aggiornata”.",
            "I membri che aggiungi all’organico ricevono l’invito “Nuova prova”.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Le prove passate si modificano allo stesso modo, anche su un tablet. I membri vedono la pagina senza matite e senza **MODIFICA**.",
        },
      ],
    },
    {
      id: "delete-a-rehearsal",
      title: "Elimina (annulla) una prova",
      summary: "Togli una prova dal calendario; tutti i partecipanti vengono avvisati.",
      roles: ["admin"],
      kind: "task",
      keywords: ["annullare prova", "eliminare prova", "cancellare prova"],
      related: ["edit-a-rehearsal", "recurring-rehearsals"],
      body: [
        {
          type: "steps",
          items: [
            "Apri la prova.",
            "Tocca **Opzioni** (il pulsante … in alto), poi **Elimina questa prova**.",
            "Tocca **Sì, elimina**, oppure **Annulla** per tenerla. Una prova che si ripete chiede invece quali date: **Annulla questa data** toglie solo la data che hai aperto e dice chi viene avvisato, **Elimina tutta la serie** dice quante sono le date e chi viene avvisato, poi le toglie tutte con le loro note. I sostituti senza account invitati a quella data che non ricevono un’email in merito compaiono subito in un elenco, con il messaggio pronto da inviare.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "L’eliminazione di una prova o di tutta una serie non si può annullare. Una singola data annullata può tornare: un admin apre la serie e tocca **RIPRISTINA** accanto alla data, sotto **Date annullate**. I sostituti che sapevano che era saltata vengono poi avvisati che si fa di nuovo, oppure compaiono in elenco con il messaggio pronto.",
        },
        {
          type: "p",
          text: "I membri della prova ricevono una notifica e una push “Prova annullata”. Se la aprono da una vecchia notifica, vedono **Prova annullata** e un avviso che un admin l’ha eliminata.",
        },
      ],
    },
    {
      id: "rehearsal-drafts",
      title: "Salva una prova come bozza",
      summary: "Lascia a metà una nuova prova e finiscila più tardi.",
      roles: ["admin"],
      kind: "task",
      keywords: ["bozza", "non finita", "salvare per dopo"],
      related: ["create-a-rehearsal"],
      body: [
        {
          type: "steps",
          items: [
            "In una nuova prova, chiudi la pagina (:x: o Indietro) dopo aver scritto qualcosa.",
            "In **Salvare questa prova come bozza?**, tocca **Salva bozza**. **Scarta** la butta via, :x: (**Continua a modificare**) torna indietro.",
            "Per completarla, apri la bozza da Bozze nella schermata Home, oppure dal suo giorno nel calendario.",
            "Per buttare via una bozza che hai riaperto, chiudila e tocca **Elimina bozza**.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Le tue bozze le vedi solo tu. I membri non ricevono nulla finché non crei la prova.",
        },
        {
          type: "p",
          text: "Se il salvataggio non riesce, la pagina resta aperta e la prova resta anche come bozza: non perdi niente di quello che hai scritto.",
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet"], text: "Su un tablet il composer a schermata unica ha il suo pulsante per salvare la bozza nell’intestazione." }],
        },
      ],
    },
    {
      id: "recurring-rehearsals",
      title: "Prove ricorrenti",
      summary: "Come compaiono e come funzionano le prove settimanali, quindicinali e mensili.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["prova settimanale", "ripetere", "ogni settimana", "serie", "ogni due settimane", "mensile"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "p",
          text: "Quando **Si ripete** non è **Una volta**, BandWith salva un’unica prova con una regola di ripetizione. L’elenco **Prossimi** mostra la serie una volta sola: una scheda con :refresh: e ogni quanto si ripete, la data **PROSSIMA** in grande e le due dopo. Una data spostata da sola (**SPOSTATA A …**) o annullata (**DATA ANNULLATA**) ha la sua scheda. La Home mostra solo la prossima data. La griglia del mese mostra tutte le date, fino a due anni avanti: la prossima nel colore delle prove, le successive contornate con :refresh: (**ripetizione** nella legenda). Nella pagina della prova, **PROSSIME DATE** elenca le prossime 8 (**MOSTRA ALTRE** per le altre); tocca una data per aprirla. Gli admin toccano ⋯ su una data per **Sposta questa data** o **Annulla questa data** da sola, oppure toccano **MODIFICA TUTTA LA SERIE**. Sotto **Si ripete**, **Termina** dice quando la serie si ferma: **Mai**, **In una data** o **Dopo…** un certo numero di volte. Una serie nuova termina dopo 3 mesi, e la riga sotto dice cosa ne viene, per esempio 13 prove · OGNI MARTEDÌ · 22 dic – 16 mar. Due settimane prima della fine, gli admin vedono «Questa serie finisce il …» nella Home: **Prolunga** aggiunge 3 mesi.",
        },
        {
          type: "table",
          head: ["Si ripete", "Cosa mostra la prova"],
          rows: [
            ["Una volta", "nessuna etichetta di cadenza: solo PROVA"],
            ["Ogni settimana", "OGNI {day}, per esempio OGNI MARTEDÌ"],
            ["Ogni due settimane", "{day} A SETTIMANE ALTERNE"],
            ["Mensile", "MENSILE"],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Tutte le date di una serie condividono la stessa prova: un organico, una risposta per membro, una scaletta. Due cose si possono fare su una sola data: annullarla (**Annulla questa data**, vedi [[delete-a-rehearsal]]) e cambiarla: quando cambi il titolo, la data, un orario, il luogo, le note o il costo, **Quali date cambiare?** propone **Questa data** o **Tutte le date**. Una data cambiata da sola diventa una prova a sé. Formazione e brani valgono per tutte le date. Ogni membro può comunque dire di no a una sola data ([[answer-a-rehearsal-invite]]).",
        },
      ],
    },
    {
      id: "the-rehearsal-page",
      title: "La pagina della prova",
      summary: "Cosa mostra una prova agli admin e ai membri.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["dettaglio prova", "presenze", "costo sala", "brani da provare", "Live"],
      related: ["answer-a-rehearsal-invite", "edit-a-rehearsal", "event-and-rehearsal-chats", "rehearsal-songs-and-prep-tasks", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Apri una prova dal **Calendario** o dalla Home. Dall’alto, la sua pagina ha:",
        },
        {
          type: "list",
          items: [
            "**Ci sei?** nella barra in basso, finché non rispondi; poi **La tua risposta**, con **Cambia** ([[answer-a-rehearsal-invite]]).",
            "**Esercitati**, il pulsante grande in basso: i brani, da ripassare per conto tuo (in alto a destra finché in basso c’è **Ci sei?**). Da mezz’ora prima della prova, o da quando qualcuno l’avvia, il pulsante è **In prova**: testi, accordi e luce del tempo, con l’admin che guida ([[stage-mode]]). Prima, **In prova** è in **Opzioni**. Se il giorno della prova non ci sono ancora brani, l’admin vede **Scegli i brani**.",
            "Il giorno, gli orari e quanto dura, insieme. Gli admin li toccano per cambiarli. Il luogo è sotto il titolo, con **Indicazioni**.",
            "**Regia**, sotto i brani (admin): un membro può far partire l’audio e muovere lo schermo di tutti solo per questa prova ([[stage-manager]]).",
            "**Chi c’è**, **Note** e **Da fare**: a un tocco chi viene e cosa ha risposto, le note prese sui brani e le cose da preparare.",
            "I brani del giorno. Toccane uno per aprirlo e provarlo; **MODIFICA** (admin) o **SCALETTA** apre l’elenco intero.",
            "**NOTE PER LA BAND**: l’obiettivo o la nota della prova, quando c’è (le note per brano sono in **NOTE DELLA PROVA**).",
            "**COSE DA FARE**: che cosa preparare, chi lo fa e quante sono fatte. Toccane una per spuntarla.",
            "**COSTO SALA**: la sala, le ore, il totale e **Diviso tra {count} presenti**, con l’importo **A TESTA**.",
            "In fondo: **CHAT PROVA** per gli admin e per i membri che hanno detto di venire. **Opzioni** (…) ha **Aggiungi al calendario di questo dispositivo** e **Aggiungi a Google Calendar**; gli admin trovano anche **Modifica titolo, data e orari** e **Elimina questa prova**, i membri **Ritirati da questa prova**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vede tutto quello che c’è sopra, compreso il **COSTO SALA**, e può modificare o eliminare la prova." },
            { role: "member", text: "Vede la prova solo se l’admin l’ha inserito: orari, luogo, chi viene, brani, note e cose da fare. Il costo dello studio non si mostra ai membri. Per ritirarsi c’è **Opzioni**." },
            { role: "deputy", text: "Un sostituto prenotato per il gig vede le prove fatte per quel gig: invito, nuova data, ora o luogo e annullamento, nell’app o per email. Se la prova si ripete, vede ogni quanto e fino a quando, e tutte le date finiscono nel suo calendario. I brani sono sulla sua pagina; i brani nuovi arrivano ai sostituti su BandWith come notifica, senza email. Risponde **Ci sono** o **Non posso**. Se ha detto di no e la data cambia, la band può chiederglielo di nuovo. Se il gig viene annullato, anche le sue prove sono annullate per lui; quando il gig viene rimesso, riceve di nuovo la richiesta per le prove ancora da fare prima del gig. Le altre prove della band restano nascoste." },
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Il costo totale della sala riguarda i soldi della band e resta agli admin. Durante un sondaggio, i membri vedono solo la propria quota (“$12 a testa”).",
        },
      ],
    },
    {
      id: "answer-a-rehearsal-invite",
      title: "Rispondi all’invito a una prova o ritirati",
      summary: "Di’ all’admin se ci sarai, cambia la tua risposta o ritirati più tardi.",
      roles: ["member"],
      kind: "task",
      keywords: ["rsvp", "risposta", "ci sono", "non posso", "rifiutare prova", "ritirarsi"],
      related: ["the-rehearsal-page", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          title: "Rispondere",
          items: [
            "Nella Home, in **Tocca a te**, o nella posta in arrivo (la campanella), tocca **Ci sono** o **Non posso** sulla riga della prova. Oppure apri la prova dal **Calendario**.",
            "Sulla sua pagina, **Ci sei?** è nella barra in basso, con **Ci sono** e **Non posso**. Dice entro quando rispondere, così l’admin può confermare la sala.",
            "Per cambiarla, tocca **Cambia** accanto a **La tua risposta** e scegli di nuovo. Se l’app dice che gli admin non sono ancora avvisati, la risposta è salvata: tocca **Riprova** per mandare l’avviso.",
          ],
        },
        {
          type: "steps",
          title: "Ritirarsi",
          items: [
            "Apri la prova e tocca **Opzioni** (il pulsante … in alto).",
            "Tocca **Ritirati da questa prova**.",
            "In **Ti ritiri?**, tocca **Conferma**. Gli admin della band vengono avvisati.",
          ],
        },
        { type: "p", text: "Se la prova si ripete, **Non posso** e **Ritirati da questa prova** chiedono **A quali date non puoi?** Tocca **Solo …** per quella data soltanto: per le altre ci sei, la band vede **Non può …** accanto al tuo nome, e **Posso esserci** su quella data annulla il no. **Tutte le date** ti toglie da tutte." },
        { type: "note", tone: "tip", text: "Dopo **Non posso** o un ritiro, la data resta nel tuo Calendario, in grigio, con **Non ci sei**. Se alla fine puoi venire, tocca lì **Posso esserci**: gli admin della band vengono avvisati." },
        {
          type: "devices",
          rows: [{ devices: ["duoClosed", "duoBook", "duoLand"], text: "Su un telefono a doppio schermo, **Opzioni** si trova nella barra laterale con le altre azioni dell’intestazione." }],
        },
      ],
    },
    {
      id: "propose-a-rehearsal",
      title: "Proponi una prova (membri)",
      summary: "Chiedi all’admin una prova su un argomento, con i giorni che ti vanno bene.",
      roles: ["member"],
      kind: "task",
      keywords: ["richiedere prova", "suggerire prova", "proposta del membro", "chiedere una prova"],
      related: ["handle-a-rehearsal-proposal", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          items: [
            "Tocca **Crea** (il + nella barra in basso) e scegli **Proponi prova**. Con il **Calendario** vuoto puoi anche toccare **Proponi prova**.",
            "Se fai parte di più band, scegli la band in **Scegli la band**.",
            "Scrivi un **Argomento**, per esempio “Provare i passaggi della nuova scaletta”. È obbligatorio.",
            "Se vuoi, tocca i **Giorni preferiti (facoltativo)** che ti vanno bene.",
            "Se vuoi, aggiungi **Note o brani (facoltativo)**.",
            "Tocca **Invia**, sotto **Agli admin**.",
          ],
        },
        {
          type: "p",
          text: "Gli admin della band ricevono una notifica. Nel **Calendario**, vicino alla tua prossima data, la proposta compare come **La tua proposta di prova**, con **Attesa admin**. Resta finché un admin la trasforma in sondaggio o la rifiuta, o fino all’ultimo dei tuoi giorni preferiti (7 giorni se non ne hai scelti): poi esce da ogni elenco. Se l’avviso non è partito, l’app lo dice: tocca **Invia di nuovo**. Non crea mai una seconda proposta.",
        },
        {
          type: "note",
          tone: "warning",
          text: "Puoi inviare una proposta ogni 7 giorni per band. Quando l’hai usata, la schermata mostra **Limite settimanale raggiunto** e la data della **Prossima proposta disponibile**. Il limite viene controllato anche dal server.",
        },
        {
          type: "list",
          title: "Casi particolari",
          items: [
            "Non sei ancora in una band: vedi **Serve una band**, con **Crea band**.",
            "Se un admin rifiuta la tua proposta, ricevi “Proposta di prova rifiutata” (notifica e push), con il motivo se l’ha indicato, e la proposta esce dal tuo elenco.",
            "Hai cambiato idea? Tocca **Ritira** sulla tua proposta, poi di nuovo **Ritira** in “Ritirare la tua proposta?”. Gli admin non la vedono più.",
          ],
        },
        { type: "roles", rows: [{ role: "admin", text: "Gli admin non propongono: creano direttamente la prova o un sondaggio. Vedi [[create-a-rehearsal]]." }] },
      ],
    },
    {
      id: "handle-a-rehearsal-proposal",
      title: "Gestisci la proposta di prova di un membro",
      summary: "Trasforma la proposta di un membro in un sondaggio sulle disponibilità, oppure rifiutala.",
      roles: ["admin"],
      kind: "task",
      keywords: ["proposta", "creare sondaggio", "rifiutare proposta", "ignorare proposta", "richiesta del membro"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll"],
      body: [
        {
          type: "steps",
          items: [
            "Trova la proposta nella Home, in **Tocca a te**, nel **Calendario** vicino alla tua prossima data (**Proposta di prova**, con chi l’ha chiesta) o nella sua notifica.",
            "Tocca **Crea sondaggio**. **Chiedi alla band** si apre con l’argomento come nome, la nota e i giorni preferiti già scelti.",
            "Controlla i giorni e pubblica come in [[create-a-rehearsal-poll]].",
            "Oppure apri la proposta e tocca **Rifiuta**. In **Rifiutare questa proposta?**, aggiungi un motivo se vuoi, poi tocca **Rifiuta**. Chi l’ha proposta viene avvisato, con il tuo motivo.",
            "Se non fai nulla, la proposta esce dall’elenco dopo il giorno indicato in **Aperta fino a**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "La proposta di un membro non contiene brani, luogo né costo. Aggiungili nel sondaggio prima di pubblicarlo.",
        },
      ],
    },

    // ───────────────────────────── Polls ─────────────────────────────
    {
      id: "create-a-rehearsal-poll",
      title: "Chiedere alla band che giorno",
      summary: "Proponi alcuni giorni e lascia che la band voti quelli che vanno bene.",
      roles: ["admin"],
      kind: "task",
      keywords: ["sondaggio", "votare", "disponibilità", "trovare una data", "doodle", "sondaggio date"],
      related: ["poll-who-votes-and-deadline", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Su un telefono",
          items: [
            "Tocca **Crea**, scegli **Nuova prova**, poi tocca **Non sai ancora il giorno?**",
            "In **Quali giorni?**, tocca i giorni da proporre. Ognuno mostra quanti membri sono liberi. Imposta **Inizia** e **Termina**.",
            "**La band vota su** elenca quello che proponi. Tocca **Rimuovi orario** per toglierne uno. **Un altro giorno o altri orari** aggiunge un giorno con i suoi orari.",
            "Se vuoi, imposta **Luogo**, **Chi vota** e **Vota entro** ([[poll-who-votes-and-deadline]]). Il resto è in **Aggiungi solo se ti serve**.",
            "Tocca **Pubblica sondaggio**. La riga sopra dice quanti membri ricevono una notifica per votare.",
          ],
        },
        { type: "shot", id: "shot-poll-builder", caption: "Chiedi alla band: i giorni da proporre, con quanti membri sono liberi." },
        { type: "p", text: "Chi deve votare riceve una notifica. Il sondaggio resta nella Home, in **Tocca a te**, e nel **Calendario** vicino alla tua prossima data finché non si fissa una data." },
        { type: "p", text: "Quello che avevi già messo nella nuova prova viene con te: giorno, orari, luogo, persone, brani e costo della sala. **Indietro** ci torna con tutto ancora lì. Se esci dopo aver cambiato qualcosa, **Scartare questo sondaggio?** chiede prima: i sondaggi non hanno bozze." },
        { type: "p", text: "Se l’avviso non è partito, l’app lo dice: tocca **Invia di nuovo**. Non crea mai un secondo sondaggio." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Una schermata con quattro schede: **Sessione e organico**, **Giorni da votare**, **Luogo, costo e brani** e **Scadenza del voto e nota**. **Anteprima** mostra i giorni come li votano i membri. **Già impostato** elenca ciò che viene dalla nuova prova." },
          ],
        },
        { type: "note", tone: "privacy", text: "I conteggi di chi è libero vengono dai calendari di tutti, ma si vede solo il numero, mai chi è occupato o perché." },
      ],
    },
    {
      id: "poll-who-votes-and-deadline",
      title: "Chi vota e la scadenza del voto",
      summary: "Limita un sondaggio ad alcuni membri e di’ loro entro quando rispondere.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["elenco invitati", "invitati", "scadenza", "vota entro", "chi vota"],
      related: ["create-a-rehearsal-poll", "vote-in-a-rehearsal-poll"],
      body: [
        {
          type: "p",
          text: "Di default viene chiesto di votare a tutti i membri attivi. Quando escludi qualcuno in **Chi vota**, il sondaggio ha un elenco di invitati.",
        },
        {
          type: "list",
          items: [
            "Solo i membri invitati ricevono il sondaggio e possono votare. I membri che lasci fuori non lo ricevono e non possono aprirlo: il server non glielo mostra.",
            "Gli admin della band vedono sempre il sondaggio. Un admin che non è nell’elenco lo apre in sola lettura, con l’etichetta **Non invitato**. L’admin che lo pubblica è sempre nell’elenco.",
            "Quando confermi una data, nella prova vengono messi solo i membri invitati: anche tu se eri invitato o hai votato. In ogni caso la gestisci tu.",
            "La quota del costo della sala si divide per il numero di persone chiamate a votare.",
          ],
        },
        {
          type: "p",
          text: "**Vota entro** è un giorno tra oggi e il primo orario proposto, più un orario (le 18:00, se non lo cambi). I membri vedono nel sondaggio “Vota entro ven 11 dic, 18:00”.",
        },
        {
          type: "note",
          tone: "warning",
          text: "All’orario di scadenza la votazione si chiude: il sondaggio mostra **Votazione chiusa** e “Il sondaggio è chiusa. Un admin confermerà una data.” Il server rifiuta i voti successivi. Gli admin possono comunque confermare una data.",
        },
      ],
    },
    {
      id: "vote-in-a-rehearsal-poll",
      title: "Vota in un sondaggio sulle disponibilità",
      summary: "Tocca i giorni che ti vanno bene, già dalla Home, o di’ che nessuno va.",
      roles: ["member", "admin"],
      kind: "task",
      keywords: ["votare", "disponibilità", "scegliere le date", "nessuna va bene", "sondaggio"],
      related: ["poll-who-votes-and-deadline", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Nella Home o nella posta in arrivo",
          items: [
            "Trova il sondaggio in **Tocca a te** nella Home, o nella posta in arrivo (la campanella). I giorni sono già lì.",
            "Tocca ogni data che ti va bene. Toccala di nuovo per togliere il voto.",
            "Nessuna ti va bene? Tocca **Nessuna di queste date**.",
          ],
        },
        {
          type: "steps",
          title: "Dal sondaggio",
          items: [
            "Tocca il nome del sondaggio, o **Vota** accanto, nel **Calendario** vicino alla tua prossima data.",
            "In **Scegli le date in cui ci sei**, tocca le date in cui puoi. **Risposte** mostra chi ha votato cosa, con la **Preferita**.",
            "Tocca **Fatto**, o **Nessuna di queste date**. Per cambiare, tocca **Cambia** accanto al sondaggio nel **Calendario**.",
          ],
        },
        {
          type: "p",
          text: "**Nessuna di queste date** toglie i tuoi voti per le date non ancora passate e dice all’admin che nessuna data ti va bene. Un voto dato dopo sostituisce quella risposta. Se non parte, i tuoi voti restano com’erano, con **Riprova**.",
        },
        {
          type: "list",
          title: "Cosa vedi mentre voti",
          items: [
            "Se la prova si ripete, come: per esempio “Si ripete ogni settimana fino al 16 mar”. Il tuo voto vale solo per la prima data.",
            "Il luogo e la tua quota della sala (“Blackbox Studios · $12 a testa”) e i brani della prova.",
            "“{answered} di {total} hanno risposto”, e la scadenza del voto quando c’è.",
            "Sotto **Risposte**, chi ha votato quale data, appena qualcuno ha votato.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "I voti si aggiornano in tempo reale per tutti. Senza segnale il voto resta sul dispositivo (**Salvato su questo dispositivo, viene inviato quando torni online.**) e parte quando torna la connessione. Se intanto la votazione si è chiusa, non conta e l’app te lo dice.",
        },
        { type: "shot", id: "shot-poll-card", caption: "Un sondaggio attivo con i tasti delle date e i dettagli." },
        {
          type: "devices",
          rows: [
            {
              devices: ["duoLaptop"],
              text: "In posizione laptop il foglio del voto mette membri e giorni sullo schermo in alto, e i tuoi tasti dei giorni con **Conferma {day}** / **Conferma una data** e **Fatto** sullo schermo in basso.",
            },
          ],
        },
      ],
    },
    {
      id: "lock-in-a-poll-date",
      title: "Conferma una data e crea la prova",
      summary: "Scegli la data vincente di un sondaggio; BandWith crea la prova e avvisa la band.",
      roles: ["admin"],
      kind: "task",
      keywords: ["chiudere sondaggio", "confermare data", "concludere sondaggio", "conferma", "data vincente"],
      related: ["vote-in-a-rehearsal-poll", "the-rehearsal-page", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "steps",
          items: [
            "Apri il sondaggio: **Conferma** accanto, nel **Calendario** vicino alla tua prossima data, o il suo nome nella Home. Guarda in **Risposte · Conferma una data**.",
            "Accanto alla data che vuoi (spesso la **Preferita**), tocca **Conferma**.",
            "Controlla il **Luogo della prova**. Parte dal luogo indicato nel sondaggio, oppure vuoto: lasciato vuoto, il luogo della prova è da definire e la sua pagina te lo chiede più tardi.",
            "Tocca **Conferma la prova**. La riga sotto dice quanti membri invitati ricevono la prova nel loro calendario.",
          ],
        },
        {
          type: "list",
          title: "Cosa succede",
          items: [
            "Viene creata una prova confermata in quella data e a quell’ora, con titolo, luogo e nota del sondaggio.",
            "Il costo della sala diventa il costo sala della prova, e i brani diventano la sua scaletta. Se i brani non si sono salvati, la pagina della prova dice quanti ne mancano, con **Riprova**.",
            "I membri invitati vengono messi nella prova. Chi ha votato per la data scelta risulta già presente e non riceve di nuovo la domanda; gli altri rispondono come al solito ([[answer-a-rehearsal-invite]]). Tu risulti presente. Se il sondaggio era per un gig, la prova è per quel gig e i suoi sostituti prenotati vengono invitati.",
            "Se la prova si ripete, un voto non è un sì per tutta la serie: a tutti tranne te viene chiesto una volta per tutte le date, e la notifica dice ogni quanto si ripete e fino a quando.",
            "Il sondaggio viene chiuso ed esce dalla Home e dal Calendario. Tutti quelli nella prova ricevono una notifica “Prova confermata!” e una push.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Se un altro admin ha confermato il sondaggio un attimo prima di te, vedi “Questo sondaggio è già stato confermato o chiuso.” e non viene creata una seconda prova.",
        },
      ],
    },
    {
      id: "delete-a-rehearsal-poll",
      title: "Elimina un sondaggio",
      summary: "Togli un sondaggio con tutte le sue date e i suoi voti.",
      roles: ["admin"],
      kind: "task",
      keywords: ["eliminare sondaggio", "annullare sondaggio", "sondaggio annullato"],
      related: ["create-a-rehearsal-poll", "handle-a-rehearsal-proposal"],
      body: [
        {
          type: "steps",
          items: [
            "Apri il sondaggio dalla Home, dal **Calendario** o dalla sua notifica.",
            "Tocca **Elimina sondaggio**.",
            "In **Eliminare il sondaggio prova?**, tocca di nuovo **Elimina sondaggio**, oppure **Annulla**.",
            "Se non si riesce a eliminarlo (niente connessione), non si perde nulla: “Non eliminato. I voti sono al sicuro.” Le date e i voti restano; riprova.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Tutte le date proposte e i voti dei membri vengono eliminati per sempre. Non si può annullare.",
        },
        {
          type: "p",
          text: "Se il sondaggio era ancora aperto, chi ha votato o doveva votare viene avvisato che è annullato, e la domanda esce dalla sua posta in arrivo.",
        },
        {
          type: "p",
          text: "Per chiudere la proposta di un membro che non ha ancora un sondaggio, usa invece **Rifiuta** (vedi [[handle-a-rehearsal-proposal]]).",
        },
      ],
    },
    {
      id: "rehearsal-polls-explained",
      title: "Come funzionano proposte e sondaggi",
      summary: "La vita di una richiesta di prova, dall’idea di un membro a una data in calendario.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["stato del sondaggio", "stato della proposta", "organizzazione prove", "tocca a te"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date"],
      body: [
        {
          type: "table",
          head: ["Fase", "Cosa significa", "Chi la vede"],
          rows: [
            ["Proposta (**Attesa admin**)", "Un membro ha chiesto una prova.", "Il membro che l’ha proposta e gli admin."],
            ["Sondaggio (**Sondaggio prova · Attivo**)", "Un admin ha pubblicato delle date da votare.", "I membri invitati e gli admin."],
            ["Confermata (**Prova · Confermata**)", "È stata confermata una data; la prova è in calendario.", "Tutti quelli della prova."],
            ["Rifiutata, scaduta o eliminata", "Chiusa senza una prova (una proposta scade dopo il giorno in **Aperta fino a**).", "Nessuno: esce dagli elenchi."],
          ],
        },
        {
          type: "p",
          text: "I sondaggi a cui devi rispondere sono nella Home, in **Tocca a te**; gli admin vedono lì anche le proposte dei membri. La tua proposta non è nella Home: è nel **Calendario** vicino alla tua prossima data, dove stanno tutte le proposte e i sondaggi aperti. Seguono il filtro delle band.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Pubblica sondaggi, trasforma le proposte in sondaggi, conferma le date, rifiuta ed elimina. Lo può fare qualsiasi admin della band, non solo chi ha pubblicato." },
            { role: "member", text: "Propone (una volta a settimana), vota, risponde **Nessuna di queste date** e vede chi ha votato cosa." },
            { role: "deputy", text: "Non partecipa al voto della band. Quando un sondaggio è per un gig, le date vengono chieste anche ai sostituti prenotati per quel gig." },
          ],
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["duoLaptop"],
              text: "In posizione laptop, la “Scrivania della band” nella Home elenca i sondaggi che non hai ancora votato e le proposte in attesa di un sondaggio; toccane uno per aprirlo.",
            },
          ],
        },
      ],
    },

    // ───────────────────────────── Chat ─────────────────────────────
    {
      id: "the-chat-inbox",
      title: "L’elenco delle chat",
      summary: "Tutte le tue chat della band, degli eventi e private in un unico elenco.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["messaggi", "chat", "elenco chat", "non letti", "cercare messaggi"],
      related: ["start-a-chat", "send-and-reply-to-messages", "delete-a-chat", "who-can-message-whom"],
      body: [
        {
          type: "p",
          text: "Tocca **Chat** nella barra in basso. Il badge sulla scheda conta i messaggi non letti.",
        },
        {
          type: "list",
          items: [
            "Filtra con **TUTTO**, **DIRETTE**, **BAND** o **EVENTI**. Ogni filtro mostra il proprio numero di non letti.",
            "Le chat con messaggi non letti vengono prima. Una riga mostra il nome, l’orario, l’ultimo messaggio e il numero di non letti oppure le spunte del tuo ultimo messaggio. Sotto c’è di cosa parla la chat: **Band**, oppure il tipo e il giorno dell’evento.",
            "Ogni band di cui fai parte ha la sua chat della band nell’elenco fin dall’inizio, anche prima che qualcuno scriva (“Saluta la band”): toccala per aprirla.",
            "Se fai parte di due o più band, una riga mostra anche a quale band appartiene.",
            "Un pallino verde su una chat diretta significa che quella persona è online.",
            "Scrivi almeno due lettere in **Cerca chat…** per trovare chat, persone e parole nei messaggi: i risultati sono raggruppati in **CHAT**, **PERSONE** e **MESSAGGI**. Tocca un messaggio per aprire la sua chat a quel messaggio, evidenziato, anche se è molto indietro. Tocca **Cancella ricerca** per tornare indietro. Se non c’è nessun risultato la pagina te lo dice, e **Cancella** svuota la ricerca.",
            "Scorri una chat verso sinistra e tocca **Rimuovi** per toglierla dal tuo elenco. Gli altri tengono la conversazione ([[delete-a-chat]]).",
            "Inizia una nuova chat con **Nuova chat** in alto ([[start-a-chat]]). Se non ci sono ancora chat, la pagina stessa è **Inizia una conversazione**.",
          ],
        },
        { type: "shot", id: "shot-chat-inbox", caption: "L’elenco delle chat con i filtri per tipo." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "web", "duoBook", "duoLand"], text: "L’elenco resta a sinistra e la chat che tocchi si apre a destra, con la sua riga evidenziata. Finché non ne tocchi una, a destra c’è **Inizia una conversazione**: **Un compagno di band**, **Tutta la band**, **Chi suona in un gig** e **Nuova chat**." },
            { devices: ["duoClosed", "duoBook", "duoLand"], text: "Su un telefono a doppio schermo il campo di ricerca si trova nella barra laterale." },
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "In modalità solista (senza band) non c’è la chat della band: la scheda **Chat** compare solo se hai ancora una chat, per esempio una chat diretta rimasta dopo aver lasciato una band.",
        },
      ],
    },
    {
      id: "start-a-chat",
      title: "Inizia una chat",
      summary: "Apri la chat della band, la chat di un evento o un messaggio diretto.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["nuova chat", "scrivere a qualcuno", "messaggio privato", "messaggio diretto", "chat della band"],
      related: ["who-can-message-whom", "event-and-rehearsal-chats", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "In **Chat**, tocca **Nuova chat** in alto. Su un tablet in orizzontale, un computer o un telefono a doppio schermo aperto, senza chat aperte, è il pulsante grande a destra.",
            "Scegli il **Tipo di chat**: **DIRETTE**, **BAND** o **EVENTO**. Il foglio si apre su **BAND**.",
            "Cerca una persona (**Cerca admin…** o **Cerca membri…**), una band (**Cerca band…**) o un evento (**Cerca eventi…**).",
            "Tocca la riga: la chat si apre.",
          ],
        },
        {
          type: "p",
          text: "Se la chat esiste già, BandWith apre quella invece di crearne una seconda. Una band ha una sola chat con tutti i membri attivi; un evento ha una sola chat con la sua formazione.",
        },
        {
          type: "p",
          text: "Puoi scrivere a qualcuno anche dall’elenco dei membri della band: apri il membro e tocca il pulsante del messaggio. Compare solo se uno dei due è admin.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "**DIRETTE** elenca tutti i membri delle tue band. **EVENTO** elenca gli eventi delle band che gestisci: prima quelli in arrivo (il più vicino in cima), poi un pulsante che mostra quelli passati." },
            { role: "member", text: "**DIRETTE** elenca gli **Admin** della band: per raggiungere un altro membro, scrivi nella chat della band (**Apri la chat della band**). **EVENTO** elenca solo gli eventi a cui partecipi e che non hai rifiutato." },
          ],
        },
      ],
    },
    {
      id: "send-and-reply-to-messages",
      title: "Scrivi, rispondi e menziona",
      summary: "Scrivi messaggi, rispondi a un messaggio preciso, menziona qualcuno e leggi i messaggi più vecchi.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["inviare messaggio", "rispondere", "citare", "menzione", "@", "messaggi precedenti", "offline", "file", "allegato", "pdf", "link"],
      related: ["message-receipts-and-online-status", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          title: "Inviare",
          items: [
            "Apri una chat e tocca **Scrivi un messaggio…** in basso.",
            "Scrivi il messaggio e tocca **Invia messaggio**. Il campo cresce mentre scrivi e mantiene gli a capo, così un indirizzo o una scaletta incollati restano come sono. Su una tastiera Invio invia e Maiusc+Invio va a capo; su un telefono o un tablet vale lo stesso con una tastiera esterna, mentre quella sullo schermo va a capo.",
          ],
        },
        {
          type: "steps",
          title: "Inviare un file o un link",
          items: [
            "Tocca **Allega un file** (la graffetta accanto al campo del messaggio) e scegli un file PDF, Word, Excel, PowerPoint o di testo, un’immagine, una registrazione o un video. I documenti possono arrivare a 5 MB, audio e video a 25 MB.",
            "Il messaggio mostra il file con nome, dimensione e **Apri** (**Riproduci** per audio e video). Toccalo: il file si apre nell’app, sopra la chat, e **Chiudi** ti riporta allo stesso messaggio. Un PDF mostra le sue pagine lì dentro; su molti telefoni e tablet, **Ingrandisci** e **Riduci** ne cambiano la grandezza. Dove invece vedi il pulsante **Apri**, si apre in un’anteprima. I file Word, Excel e PowerPoint si aprono in un’anteprima o nell’app che li legge; nel browser, tocca **Scarica**.",
            "Un file troppo grande lo dice prima che parta qualcosa, per esempio “Stage plan.pptx pesa 8 MB. Il limite è 5 MB.” Tocca **Invia un link** e incolla un link al file (Dropbox, Google Drive…).",
            "Un link che inizia con https:// in un messaggio si può toccare: su telefono o tablet si apre nell’app, e chiudendolo torni qui; su un computer, in una nuova scheda. I link di mappe, WhatsApp e pagamenti si aprono nella loro app.",
          ],
        },
        {
          type: "steps",
          title: "Rispondere a un messaggio",
          items: [
            "Su un telefono o un tablet, scorri il messaggio verso destra, oppure tieni premuto il suo fumetto e tocca **Rispondi**. Con il mouse, passaci sopra e fai clic su **Rispondi al messaggio**.",
            "Il campo di scrittura mostra **Rispondi a {name}**. Scrivi e invia. Tocca **Annulla risposta** per lasciar perdere.",
          ],
        },
        {
          type: "steps",
          title: "Menzionare qualcuno",
          items: [
            "Scrivi @ e l’inizio di un nome.",
            "Tocca la persona tra i suggerimenti (Invio sceglie la prima). Il nome compare in grassetto.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Nelle chat della band e degli eventi ogni messaggio mostra il nome di chi scrive, con “ · Admin” per gli admin.",
            "La chat carica gli ultimi 50 messaggi. Scorri verso l’alto e tocca **Carica messaggi precedenti** per vederne altri.",
            "Per ora niente reazioni o modifiche. Per eliminare un tuo messaggio per tutti, tienilo premuto (con il mouse, passaci sopra e fai clic sul pulsante …), tocca **Elimina per tutti** e conferma. Tutti vedranno al suo posto **Messaggio eliminato**.",
            "Per segnalarci un messaggio o un file di un’altra persona, tienilo premuto (con il mouse, clic destro) e tocca **Segnala**: nessuno nella band sa chi ha segnalato. Per non ricevere più i messaggi di una persona, apri la sua scheda in **Membri** e tocca **Blocca**. Per annullare: Band › Tu e impostazioni › **Privacy e account** › **Persone bloccate**.",
            "Senza connessione, messaggi, foto e file restano nella chat con la scritta **In attesa di connessione** e partono da soli quando torni online, anche se chiudi la chat o l’app. Ciò che non è stato possibile inviare dice **Non inviato**: tocca **Riprova** o **Elimina**. Gli ultimi messaggi di una chat che hai aperto si possono rileggere senza segnale. Un messaggio che apri dalla ricerca o da una notifica può non essere salvato su questo dispositivo: allora la chat dice **Impossibile aprire quel messaggio**, e si apre quando torna il segnale.",
            "La persona che menzioni riceve una notifica “{name} ti ha menzionato”.",
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["duoLaptop"], text: "In posizione laptop i messaggi riempiono lo schermo in alto e il campo di scrittura si apre sullo schermo in basso." }],
        },
      ],
    },
    {
      id: "event-and-rehearsal-chats",
      title: "Chat di eventi e prove",
      summary: "Una chat per chi partecipa a un gig o a una prova, con gli orari fissati in alto.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chat evento", "chat del gig", "chat prova", "chat della formazione", "striscia evento"],
      related: ["start-a-chat", "gig-workspace", "the-rehearsal-page"],
      body: [
        {
          type: "steps",
          title: "Aprirla",
          items: [
            "Apri il gig o la prova.",
            "Tocca **CHAT EVENTO** (su un gig) o **CHAT PROVA** (su una prova).",
          ],
        },
        {
          type: "p",
          text: "La chat comprende la formazione dell’evento (tutti quelli che non hanno rifiutato) e gli admin della band. Chi viene aggiunto alla formazione più tardi entra nella chat al messaggio successivo.",
        },
        {
          type: "p",
          text: "Una striscia in alto mostra l’evento: titolo, **Oggi** / **Domani** o la data, **Carico {time}** (o **Inizio {time}**) e il luogo, più **Annullato** o **Evento passato** quando serve. Toccala per aprire l’evento.",
        },
        {
          type: "note",
          tone: "privacy",
          text: "La striscia e il pannello laterale mostrano solo la logistica: orari, luogo e stato. Mai il compenso né il cliente.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Può aprire la chat di qualsiasi evento della band." },
            { role: "member", text: "Vede il pulsante della chat solo dopo aver risposto che ci sarà. Chi rifiuta perde l’accesso: “Puoi scrivere solo negli eventi a cui partecipi.”" },
          ],
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet", "web", "duoBook", "duoLand"],
              text: "Su uno schermo grande (largo almeno 1400 px) o su un telefono a doppio schermo aperto, un pannello accanto alla conversazione mostra gli orari (**Carico**, **Soundcheck**, **Show**, **Fine**), il luogo, lo stato, **In questa chat · Formazione {count}/{total}** e chi è online, con **Apri il gig**.",
            },
          ],
        },
        { type: "shot", id: "shot-event-chat", caption: "La chat di un evento con la striscia dell’evento. Su uno schermo largo, accanto c’è il pannello laterale." },
        {
          type: "note",
          tone: "tip",
          text: "I gig personali non hanno una chat: “Le chat evento sono disponibili per gli eventi della band.”",
        },
      ],
    },
    {
      id: "who-can-message-whom",
      title: "Chi può scrivere a chi",
      summary: "Le regole della chat per admin, membri e sostituti.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["regole chat", "permessi", "messaggi limitati", "non posso scrivere"],
      related: ["start-a-chat", "event-and-rehearsal-chats"],
      body: [
        {
          type: "table",
          head: ["Chat", "Admin", "Membro"],
          rows: [
            ["Chat della band", "Sì, nelle band in cui sei attivo", "Sì, nelle band in cui sei attivo"],
            ["Chat evento", "Qualsiasi evento della tua band", "Solo gli eventi a cui partecipi e che non hai rifiutato"],
            ["Messaggio diretto", "Chiunque nelle tue band", "Solo gli admin di una band in comune"],
          ],
        },
        {
          type: "p",
          text: "Due membri non possono scriversi direttamente: si parlano nella chat della band o dell’evento. Le regole vengono controllate quando inizi una chat e a ogni invio.",
        },
        {
          type: "p",
          text: "Quando una regola ti blocca, il campo di scrittura viene sostituito da un lucchetto con il motivo, per esempio “I messaggi diretti sono disponibili solo con gli admin della band.” o “Non hai più accesso a questa chat.” (dopo che hai lasciato la band o sei stato tolto dal gig).",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "I sostituti non sono membri della band, quindi non sono in nessuna chat della band, di evento o diretta. La band li raggiunge con le richieste al sostituto (“Chiedi nell’app”) e loro rispondono in Gig da sostituto. Vedi [[deputy-in-the-app]]." },
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Una chat diretta resta tra le sue due persone. BandWith non la riusa mai per parlare con qualcun altro, quindi nessun altro può leggerne la cronologia.",
        },
      ],
    },
    {
      id: "message-receipts-and-online-status",
      title: "Spunte, conferme di lettura e stato online",
      summary: "Cosa significano l’orologio, la spunta singola e le doppie spunte.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["spunte", "conferma di lettura", "consegnato", "visualizzato", "online"],
      related: ["send-and-reply-to-messages", "the-chat-inbox"],
      body: [
        {
          type: "table",
          head: ["Segno", "Significato"],
          rows: [
            ["Orologio (**Invio**)", "Il messaggio sta partendo."],
            ["Una spunta (**Inviato**)", "Salvato sul server."],
            ["Due spunte grigie (**Consegnato**)", "È arrivato sui telefoni degli altri."],
            ["Due spunte colorate (**Letto**)", "Hanno aperto la chat dopo il tuo messaggio."],
          ],
        },
        {
          type: "p",
          text: "Nelle chat della band e degli eventi le spunte cambiano solo quando tutti hanno ricevuto o letto il messaggio. Chi è entrato dopo l’invio non conta.",
        },
        {
          type: "steps",
          title: "Vedere chi ha letto il tuo messaggio",
          items: [
            "In una chat di band o di evento, tieni premuto un tuo messaggio (con il mouse, passaci sopra e fai clic sul pulsante …).",
            "Il menu mostra **Info messaggio** con “Letto da {count} su {total}”. Toccalo.",
            "Il foglio elenca le persone sotto **Letto da**, **Consegnato a** e **Non ancora consegnato**.",
          ],
        },
        {
          type: "p",
          text: "L’intestazione di una chat diretta mostra **Online** o **Offline**. Le chat di gruppo mostrano “{count} membri · {count} online”: toccala (oppure **Opzioni**, poi **Persone in questa chat**) per vedere tutti nella chat, chi è admin e chi è online. In una chat di evento ogni persona mostra anche la sua risposta al gig.",
        },
      ],
    },
    {
      id: "delete-a-chat",
      title: "Togli una chat dal tuo elenco",
      summary: "Riordina l’elenco delle chat senza toccare i messaggi degli altri.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["eliminare conversazione", "svuotare chat", "rimuovere chat", "nascondere chat", "eliminare messaggio", "cancellare messaggi"],
      related: ["the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "Nell’elenco delle chat, scorri la chat verso sinistra e tocca **Rimuovi**. Oppure apri la chat, tocca **Opzioni** (…) in alto a destra, poi **Togli dalla mia lista**.",
            "Conferma con **Rimuovi**, oppure tocca **Annulla**.",
          ],
        },
        {
          type: "table",
          head: ["Cosa fai", "Cosa succede"],
          rows: [
            ["Togli una chat dal tuo elenco", "Cambia solo il tuo elenco. Tutti gli altri tengono ogni messaggio, compresi i tuoi."],
            ["Elimina un tuo messaggio per tutti", "Tutti nella chat vedono “Messaggio eliminato” al suo posto. Si possono eliminare solo i propri messaggi ([[send-and-reply-to-messages]])."],
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Una chat rimossa torna quando qualcuno scrive, solo con i messaggi nuovi. Eliminare un messaggio per tutti non si può annullare.",
        },
      ],
    },
    {
      id: "rehearsal-and-chat-notifications",
      title: "Notifiche per prove, sondaggi e chat",
      summary: "Quali azioni avvisano chi, e quali mandano anche una push.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notifica", "avvisi", "campanella", "badge", "promemoria", "giorno prima", "sondaggio annullato"],
      related: ["answer-a-rehearsal-invite", "vote-in-a-rehearsal-poll", "send-and-reply-to-messages"],
      body: [
        {
          type: "table",
          head: ["Quando", "Chi viene avvisato", "Push"],
          rows: [
            ["Un membro propone una prova", "Gli admin della band", "Sì"],
            ["Un admin pubblica un sondaggio", "I membri chiamati a votare", "Sì"],
            ["Viene confermata una data", "Chi viene messo nella prova", "Sì"],
            ["Viene eliminato un sondaggio aperto", "Chi ha votato o era chiamato a votare", "Sì"],
            ["Viene creata una prova, o vieni aggiunto a una", "I membri invitati", "Sì"],
            ["Cambiano data, ora o luogo", "Chi è nella prova, e gli admin della band", "Sì"],
            ["Cambiano solo il nome o le note", "Chi è nella prova, e gli admin della band", "No, solo nella posta in arrivo"],
            ["Una prova viene eliminata", "Chi è nella prova, e gli admin della band", "Sì"],
            ["Il giorno prima, dalle 10:00 nel fuso orario della band: “Prova domani: {title}” con orario di inizio e luogo", "Chi non ha detto no (senza organico, tutta la band); per una prova che si ripete, per ogni data", "Sì"],
            ["Un membro si ritira o risponde", "Gli admin della band", "Sì, per il ritiro"],
            ["Un nuovo messaggio in chat", "Tutti gli altri nella chat", "Sì"],
          ],
        },
        {
          type: "list",
          items: [
            "Toccando la notifica di un sondaggio si apre il foglio del voto; quella di una prova apre la prova; quella di una chat apre la chat.",
            "Quando apri l’app con un sondaggio o una proposta a cui non hai risposto, BandWith te li mostra una volta in un piccolo pop-up.",
            "Non arriva nessuna push per una chat che hai aperta sullo schermo. Aprire una chat segna come lette le sue notifiche.",
            "Per silenziare una chat troppo attiva, aprila, tocca **Opzioni** e **Silenzia questa chat**: i suoi messaggi arrivano comunque nella campanella, ma il telefono non suona, tranne quando qualcuno ti menziona. **Riattiva l’audio di questa chat** lo riattiva.",
            "Se la notifica riguarda un’altra delle tue band, l’app ti chiede prima se vuoi cambiare band.",
            "Disattiva tutte le push in **Band › Tu e impostazioni › Notifiche** con **Notifiche push** (“Inviti ai gig, sondaggi, messaggi in chat”). Solo le chat? Spegni lì **Messaggi in chat**. La campanella conserva tutte le notifiche: aprirne una la segna come letta, solo **Elimina** su una, o **Elimina** accanto all’elenco, la rimuove.",
          ],
        },
      ],
    },
  ],

  faq: [
    {
      q: "Un membro può creare una prova?",
      a: "No. I membri toccano **Proponi prova** e decidono gli admin, che la programmano direttamente o fanno un sondaggio.",
      roles: ["member"],
    },
    {
      q: "Perché posso inviare una sola proposta di prova a settimana?",
      a: "Per tenere ordinata l’organizzazione della band, ogni membro può proporre una volta ogni 7 giorni per band. La schermata mostra la prossima data in cui puoi proporre.",
      roles: ["member"],
    },
    {
      q: "Perché un sondaggio dice Non invitato?",
      a: "Sei un admin della band, e l’admin che ha pubblicato il sondaggio ti ha escluso in **Chi vota**. Puoi leggere il sondaggio, ma votano solo i membri invitati. I membri esclusi non vedono affatto il sondaggio.",
      roles: ["admin"],
    },
    {
      q: "Il sondaggio si chiude alla scadenza del voto?",
      a: "Sì, per il voto: dopo la scadenza il sondaggio mostra **Votazione chiusa** e nessuno può più votare. Poi un admin conferma una data o elimina il sondaggio.",
    },
    {
      q: "I membri vedono quanto costa la sala prove?",
      a: "Durante un sondaggio vedono solo la loro quota (“$12 a testa”). Il costo totale della sala nella pagina della prova lo vedono solo gli admin.",
    },
    {
      q: "Posso scrivere direttamente a un altro membro?",
      a: "Solo se uno dei due è admin di una band in comune. Altrimenti usa la chat della band o quella dell’evento.",
      roles: ["member"],
    },
    {
      q: "Perché non riesco ad aprire la chat della prova?",
      a: "I membri vedono **CHAT PROVA** dopo aver detto di venire. Se hai detto di non potere, non hai più accesso.",
      roles: ["member"],
    },
    {
      q: "Posso modificare o eliminare un singolo messaggio, o mandare una foto?",
      a: "Puoi eliminare i tuoi messaggi per tutti: tieni premuto il messaggio, poi tocca Elimina per tutti. Per mandare una foto o un altro file, tocca **Allega un file** (la graffetta accanto al campo del messaggio). Modificare un messaggio non è possibile.",
    },
    {
      q: "Se tolgo una chat dal mio elenco, gli altri perdono la conversazione?",
      a: "No. Togliere una chat la rimuove solo dal tuo elenco. Tutti gli altri tengono ogni messaggio, compresi i tuoi.",
    },
    {
      q: "Cosa succede ai messaggi che invio senza connessione?",
      a: "Aspettano nella chat, con la scritta In attesa di connessione, e partono da soli quando torna la connessione. Un messaggio che il server rifiuta dice Non inviato, con un modo per riprovare.",
    },
    {
      q: "I sostituti possono usare la chat?",
      a: "No. I sostituti non sono membri della band. La band li contatta con le richieste al sostituto nell’app.",
      roles: ["deputy"],
    },
  ],

  glossary: [
    { term: "Proposta di prova", definition: "La richiesta di una prova da parte di un membro, con un argomento e i giorni preferiti. Resta in attesa di un admin fino al suo ultimo giorno preferito.", see: "propose-a-rehearsal" },
    { term: "Sondaggio per una prova", definition: "I giorni che la band vota prima che un admin ne scelga uno.", see: "create-a-rehearsal-poll" },
    { term: "Chi vota", definition: "I membri chiamati a votare un sondaggio. Escludere qualcuno crea un elenco di invitati.", see: "poll-who-votes-and-deadline" },
    { term: "Vota entro", definition: "Il giorno e l’ora in cui un sondaggio smette di accettare voti. Dopo, il sondaggio mostra Votazione chiusa.", see: "poll-who-votes-and-deadline" },
    { term: "Preferita", definition: "La data del sondaggio, tra quelle non ancora passate, che finora ha più voti.", see: "vote-in-a-rehearsal-poll" },
    { term: "Nessuna di queste date", definition: "Una risposta a un sondaggio: nessun giorno proposto va bene. Toglie i tuoi voti per le date non ancora passate e avvisa l’admin.", see: "vote-in-a-rehearsal-poll" },
    { term: "Conferma", definition: "La scelta della data vincente di un sondaggio, che crea la prova.", see: "lock-in-a-poll-date" },
    { term: "Conteggio dei liberi", definition: "Quanti membri non hanno altri impegni in calendario a una certa ora, per esempio “4 su 5 liberi”. Si vede solo il numero.", see: "create-a-rehearsal-poll" },
    { term: "Brani di una prova", definition: "I brani su cui lavorare quel giorno. Nella pagina della prova il titolo dice il giorno, come **BRANI DI DOMANI**.", see: "rehearsal-songs-and-prep-tasks" },
    { term: "Tipo di sessione", definition: "Band al completo, Voci, Ritmica, Acustica o Altro: dà il nome alla prova e preseleziona l’organico.", see: "create-a-rehearsal" },
    { term: "Chat della band", definition: "L’unica chat in cui ci sono tutti i membri attivi di una band.", see: "start-a-chat" },
    { term: "Chat evento", definition: "La chat di un gig o di una prova, per la sua formazione e gli admin.", see: "event-and-rehearsal-chats" },
    { term: "Striscia evento", definition: "La barra in cima alla chat di un evento con la data, l’orario di carico o di inizio e il luogo.", see: "event-and-rehearsal-chats" },
    { term: "Spunte di consegna", definition: "I segni accanto ai tuoi messaggi: in invio, inviato, consegnato, letto.", see: "message-receipts-and-online-status" },
  ],
};

export default together;
