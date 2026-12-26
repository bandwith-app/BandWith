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
      summary: "Fissa direttamente una prova: chi viene, quando, dove, quanto costa e su cosa lavorare.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nuova prova", "fissare una prova", "provare", "prove della band", "sessione", "sala prove"],
      related: ["rehearsal-songs-and-prep-tasks", "create-a-rehearsal-poll", "propose-a-rehearsal", "recurring-rehearsals", "rehearsal-drafts"],
      body: [
        {
          type: "p",
          text: "Gli admin fissano direttamente una prova quando sanno già la data. Se prima vuoi scoprire quando sono liberi tutti, fai invece un sondaggio sulle disponibilità: vedi [[create-a-rehearsal-poll]].",
        },
        {
          type: "steps",
          title: "Su un telefono",
          items: [
            "Tocca **Crea** (il pulsante + nella barra in basso) e scegli **Nuova prova**. Puoi anche aprire il **Calendario**, toccare un giorno vuoto e scegliere **Prova**.",
            "La procedura chiede nello stesso ordine di un nuovo gig: **Cosa**, **Quando e dove**, **Chi e compensi**, poi **Controlla e crea**.",
            "In **Cosa**, lascia **Modalità di programmazione** su **Programma ora**.",
            "Se vuoi, scrivi un **Titolo della prova (facoltativo)**. Senza titolo, la prova prende il nome dal tipo di sessione, per esempio “Prova · Band al completo”.",
            "Scegli un **Tipo di sessione**: **Band al completo**, **Voci**, **Ritmica**, **Acustica** o **Altro**. Voci, Ritmica e Acustica preselezionano i membri con lo strumento corrispondente; Altro apre l’organico completo. Tocca **Avanti**.",
            "In **Quando e dove**, in **Cerca locale o sala…** scrivi il luogo, oppure tocca uno dei luoghi dove la band ha provato di recente. Tocca **Non ancora prenotato** se non hai ancora prenotato una sala.",
            "Imposta **Data della prova**, **Inizio** e **Fine**.",
            "Scegli una **Ricorrenza**: **Una volta**, **Ogni sett.**, **Ogni 15 gg** o **Mensile**. Tocca **Avanti**.",
            "In **Chi e compensi**, controlla l’**Organico**. Tocca un membro per aggiungerlo o toglierlo, oppure tocca **Seleziona tutti**. Se nessuno è adatto alla sessione (nessuno canta per Voci, per esempio), non viene scelto nessuno e l’organico lo dice: scegli le persone una per una.",
            "In **Costo del locale** scegli **Gratis** o **Pagato**. Per una sala a pagamento, inserisci il **Costo totale sala**: la scheda mostra l’importo **A persona**. Tocca **Avanti**.",
            "In **Controlla e crea**, se vuoi, aggiungi brani e cose da preparare (vedi [[rehearsal-songs-and-prep-tasks]]).",
            "Per ultimo viene il riepilogo. Tocca **Organico** o **Data e sala** per tornare indietro e cambiare qualcosa.",
            "Sopra il pulsante, una riga dice quanti membri ricevono una notifica. Tocca **Crea prova**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "**Avanti** al secondo passaggio resta disattivato finché la prova non ha un luogo e una data, e una riga sotto il luogo lo dice. Scegli **Non ancora prenotato** se non hai ancora prenotato una sala: la pagina della prova ti chiede il luogo più tardi.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Senza connessione la prova resta sul tuo dispositivo (“Salvato offline · Si sincronizza appena connesso”) e viene inviata quando torni online.",
        },
        {
          type: "p",
          text: "Ogni membro dell’organico riceve una notifica “Nuova prova” e una push, e la prova compare nel suo calendario con una scheda **Ci sarai?** (vedi [[answer-a-rehearsal-invite]]). Tu risulti presente, a meno che non ti sia tolto dall’organico: la prova la gestisci comunque.",
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet"],
              text: "Su un tablet la procedura è un’unica schermata con quattro schede: **Sessione**, **Data e ora**, **Luogo e costo** e **Obiettivo, nota e cose da fare**, più un’**Anteprima live** “Come la vede la band”. La striscia delle date mostra i **Prossimi 7 giorni** con quanti membri sono liberi ogni giorno **Dai calendari della band**. Puoi anche scrivere un **Obiettivo / note (facoltativo)** per la band. Tocca **Pianifica prova** quando il contatore delle schede è completo.",
            },
            {
              devices: ["duoClosed", "duoBook", "duoLaptop", "duoLand"],
              text: "Su un telefono a doppio schermo si usa la procedura del telefono. I comandi per chiudere e tornare indietro passano nella barra laterale quando è visibile.",
            },
          ],
        },
        { type: "shot", id: "shot-rehearsal-wizard", caption: "Il passo 1 della procedura della prova: il tipo di sessione." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Crea, modifica ed elimina le prove." },
            { role: "member", text: "Non può creare una prova. Lo stesso menu **Crea** mostra invece **Proponi prova**: vedi [[propose-a-rehearsal]]." },
            { role: "deputy", text: "I sostituti non sono membri della band e non vedono mai la procedura delle prove. Quelli prenotati per un gig vengono invitati da lì: **Per un gig (facoltativo)** e **Sostituti**." },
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
          text: "Brani e cose da fare si aggiungono all’ultimo passaggio della procedura (**Controlla e crea**) o più tardi da [[edit-a-rehearsal]]. I brani diventano la scaletta della prova, che i membri vedono come **BRANI DA PROVARE** nella pagina della prova.",
        },
        {
          type: "steps",
          title: "Brani",
          items: [
            "Nella scheda **Scaletta**, tocca **Aggiungi brani** e scegli i brani dal tuo repertorio.",
            "Oppure tocca **Modello di scaletta** per partire da una delle scalette salvate della band. Nell’editor della scaletta puoi cercare nella libreria, aggiungere un brano a mano (**Nuovo brano** apre lo stesso foglio di **Aggiungi brano**: **Titolo del brano \\***, **Artista originale**, tonalità, BPM e durata), poi tocca **Fatto**. In una scaletta nuova il **Nome scaletta** parte vuoto, con “Nuova scaletta” in grigio: tocca :check: a destra del campo per usarlo, oppure scrivi il tuo.",
            "Per togliere un brano, tocca la X accanto a lui sotto **Brani selezionati**.",
          ],
        },
        {
          type: "steps",
          title: "Cose da preparare",
          items: [
            "Nella scheda **Cose da preparare**, scrivi in **Aggiungi una cosa da fare** e tocca **+**, oppure tocca una checklist sotto **Oppure usa una checklist**. Sul telefono ci sono anche i suggerimenti di **Aggiunta rapida**, come **Porta gli accordi** o **Registra l’audio**.",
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
          text: "Solo gli admin scelgono e cambiano la scaletta della prova. I membri possono aprirla da **BRANI DA PROVARE** ma non modificarla.",
        },
      ],
    },
    {
      id: "edit-a-rehearsal",
      title: "Modifica una prova",
      summary: "Cambia data, orari, sala, organico, costo, brani da provare, note o cose da fare di una prova già fissata, direttamente nella sua pagina.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cambiare prova", "spostare prova", "riprogrammare", "aggiornare prova"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Apri la prova dal **Calendario** o dalla Home.",
            "Tocca quello che vuoi cambiare: **Opzioni** (…) → **Modifica titolo, data e orari** i riquadri **INIZIO**, **FINE** e **DURATA**, la matita accanto al luogo, o **MODIFICA** accanto a **PRESENZE**, **BRANI DA PROVARE**, **NOTE PER LA BAND** o **COSTO SALA**. Le cose da fare si scrivono direttamente nella pagina, sotto **COSE DA FARE**.",
            "Si apre un foglio con solo quella parte. **Titolo, data e orari** ha anche **Ricorrenza**; **Organico** ha **Seleziona tutti**.",
            "Tocca **Salva**. Resta disattivato finché non cambi qualcosa.",
          ],
        },
        {
          type: "p",
          text: "Chiudere il foglio con **Annulla**, :x:, Indietro o uno swipe verso il basso lascia la prova com’era. Se hai cambiato qualcosa, prima chiede **Salvare le modifiche?** (per la formazione, **Salvare la formazione?**): **Salva**, **Scarta** o **Continua a modificare**. Aprire un’altra parte della prova chiede lo stesso. I brani da provare si salvano con **Salva** nel foglio della scaletta.",
        },
        {
          type: "list",
          title: "Chi viene avvisato",
          items: [
            "Una nuova data o un nuovo orario di inizio chiedono di nuovo: chi aveva detto sì torna a «nessuna risposta» e riceve “Prova spostata” con la domanda. Chi aveva rifiutato riceve solo la nuova data.",
            "Una prova che si ripete ha una sola risposta per membro per tutta la serie: spostare la serie (un altro giorno o orario di inizio) chiede di nuovo a tutti; spostare **Solo questa data** chiede di nuovo solo per quella data, e la serie mantiene le sue risposte.",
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
            "Tocca **Sì, elimina**, oppure **Annulla** per tenerla. Una prova che si ripete chiede invece quali date: **Elimina questa data** toglie solo la data che hai aperto, **Elimina tutta la serie** toglie tutte le date con le loro note. I sostituti senza account invitati a quella data che non ricevono un’email in merito compaiono subito in un elenco, con il messaggio pronto da inviare.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "L’eliminazione di una prova o di tutta una serie non si può annullare. Una singola data eliminata può tornare: un admin apre la serie e tocca **RIPRISTINA** accanto alla data, sotto **Date eliminate**. I sostituti che sapevano che era saltata vengono poi avvisati che si fa di nuovo, oppure compaiono in elenco con il messaggio pronto.",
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
      summary: "Lascia la procedura a metà e completa la prova più tardi.",
      roles: ["admin"],
      kind: "task",
      keywords: ["bozza", "non finita", "salvare per dopo"],
      related: ["create-a-rehearsal"],
      body: [
        {
          type: "steps",
          items: [
            "Nella procedura, dopo aver scritto qualcosa, tocca **Annulla** o il pulsante di chiusura.",
            "In **Salvare questa prova come bozza?**, tocca **Salva bozza**. **Scarta** la butta via, :x: (**Continua a modificare**) torna indietro.",
            "Per completarla, apri la bozza da Bozze nella schermata Home, oppure dal suo giorno nel calendario.",
            "Per buttare via una bozza che hai riaperto, chiudi la procedura e tocca **Elimina bozza**.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Le tue bozze le vedi solo tu. I membri non ricevono nulla finché non crei la prova.",
        },
        {
          type: "p",
          text: "Se il salvataggio non riesce, la procedura resta aperta e la prova viene conservata anche come bozza, così non perdi nulla di quello che hai scritto.",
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
          text: "Quando imposti una **Ricorrenza** diversa da **Una volta**, BandWith salva un’unica prova con una regola di ripetizione. L’elenco **In arrivo** mostra la serie una volta sola: una scheda con :refresh: e ogni quanto si ripete, la data **PROSSIMA** in grande e le due dopo. Una data spostata da sola (**SPOSTATA A …**) o annullata (**DATA ANNULLATA**) ha la sua scheda. La Home mostra solo la prossima data. La griglia del mese mostra tutte le date, fino a due anni avanti: la prossima nel colore delle prove, le successive contornate con :refresh: (**ripetizione** nella legenda). Nella pagina della prova, **PROSSIME DATE** elenca le prossime 8 (**MOSTRA ALTRE** per le altre); tocca una data per aprirla. Gli admin toccano ⋯ su una data per **Sposta questa data** o **Annulla questa data** da sola, oppure toccano **MODIFICA TUTTA LA SERIE**. Sotto **Ricorrenza**, **Termina** dice quando la serie si ferma: **Mai**, **In una data** o **Dopo…** un certo numero di volte. Una serie nuova termina dopo 3 mesi, e la riga sotto dice cosa ne viene, per esempio 13 prove · OGNI MARTEDÌ · 22 dic – 16 mar. Due settimane prima della fine, gli admin vedono «Questa serie finisce il …» nella Home: **Prolunga** aggiunge 3 mesi.",
        },
        {
          type: "table",
          head: ["Ricorrenza", "Cosa mostra la prova"],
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
          text: "Tutte le date di una serie condividono la stessa prova: un organico, una risposta per membro, una scaletta. Modificandola cambiano tutte le date. Due cose si possono fare su una sola data: eliminarla (**Elimina questa data**, vedi [[delete-a-rehearsal]]) e spostarla: quando cambi la data, **Quali date spostare?** propone **Solo questa data** o **Tutta la serie**.",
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
          text: "Apri una prova dal **Calendario** o dalla Home. La sua pagina è blu, il colore delle prove, e ha queste parti:",
        },
        {
          type: "list",
          items: [
            "**Ci sarai?**: la scheda per rispondere, per i membri invitati (vedi [[answer-a-rehearsal-invite]]).",
            "**Apri Live**, il pulsante play in alto a destra (nella barra laterale su un dispositivo a doppio schermo), sulle prove in programma (il giorno della prova è invece il grande pulsante in basso): i brani da provare con testo, accordi e la luce del tempo, con l’admin che guida. Vedi [[stage-mode]].",
            "Riquadri degli orari: **INIZIO**, **FINE** e **DURATA** (quante ore). Il luogo è sotto il titolo, con **MAPPA**.",
            "**Regia**, sotto i brani da provare (admin): fai riprodurre a un membro l’audio dei brani e spostare lo schermo di tutti solo per questa prova. Vedi [[stage-manager]].",
            "**PRESENZE**: chi è invitato e cosa ha risposto.",
            "**BRANI DA PROVARE**: fino a otto brani, con **+ ALTRI {count}** e **SCALETTA** per vedere l’elenco completo.",
            "**NOTE PER LA BAND**: l’obiettivo o la nota della prova, quando c’è (le note per brano sono in **NOTE DELLA PROVA**).",
            "**COSE DA FARE**: che cosa preparare, chi lo fa e quante sono fatte. Toccane una per spuntarla.",
            "**COSTO SALA**: la sala, le ore, il totale e **Diviso tra {count} presenti**, con l’importo **A TESTA**.",
            "In fondo: **CHAT PROVA** per gli admin e per i membri che hanno risposto ci sono. In **Opzioni** (…): **Aggiungi al calendario**, più **Elimina questa prova** per gli admin (che cambiano tutto il resto con **MODIFICA** su ogni parte) o **Ritirati da questa prova** per i membri.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vede tutto quello che c’è sopra, compreso il **COSTO SALA**, e può modificare o eliminare la prova." },
            { role: "member", text: "Vede la prova solo se l’admin l’ha messo nell’organico. Vede orari, sala, presenze, brani da provare, note e cose da fare. La sezione del costo della sala non viene mostrata ai membri. Per ritirarsi c’è **Opzioni**." },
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
            "Apri la prova dalla notifica “Nuova prova” o dal **Calendario**.",
            "Nella scheda **Ci sarai?**, tocca **CI SONO** o **NON POSSO**. La scheda dice entro quando rispondere (“Rispondi entro … così l’admin può confermare la sala.”).",
            "Per cambiarla più tardi, tocca **Cambia** sulla scheda **La tua risposta** e scegli di nuovo. Se l’app dice che gli admin non sono ancora stati avvisati, la tua risposta è salvata: tocca **Riprova** per mandare l’avviso.",
            "Se prima avevi risposto forse, la scheda dice “La tua risposta era Forse. Scegli CI SONO o NON POSSO.”: scegline una.",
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
        { type: "note", tone: "tip", text: "Dopo aver risposto **NON POSSO** o esserti ritirato, la data resta nel tuo Calendario, in grigio, con **Non ci sei**. Se alla fine puoi venire, tocca lì **Posso esserci**: gli admin della band vengono avvisati." },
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
            "Tocca **Invia all’admin**.",
          ],
        },
        {
          type: "p",
          text: "Gli admin della band ricevono una notifica e una push “Nuova proposta di prova”. Nel **Calendario** la proposta compare come **La tua proposta di prova** con **Attesa admin** e **Aperta fino a** il suo ultimo giorno: l’ultimo dei tuoi giorni preferiti nella settimana successiva, oppure 7 giorni se non ne hai scelti. Resta lì finché un admin non la trasforma in un sondaggio o la rifiuta, o finché quel giorno non passa: poi esce da tutti gli elenchi. Se l’avviso non è partito, l’app lo dice: **Invia di nuovo** lo rimanda, senza creare una seconda proposta.",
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
            "Non sei ancora in una band: vedi **Serve una band**, con **Crea una band**.",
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
            "Trova la proposta nella Home in **Tocca a te** (**Proposta di prova**) o nel **Calendario** sotto **Organizzazione prove**. La sua scheda nel Calendario mostra **Proposta di prova di un membro**, **Proposta da**, i **Giorni preferiti** e la nota. Puoi aprirla anche dalla notifica “Nuova proposta di prova”.",
            "Tocca la scheda della proposta, o il suo **Crea sondaggio** (nel foglio della notifica: **Crea sondaggio dalla proposta**). Si apre il sondaggio con l’argomento come titolo, la nota e i giorni preferiti già selezionati.",
            "Aggiungi gli orari e pubblica come in [[create-a-rehearsal-poll]].",
            "Oppure tocca **Rifiuta** per chiudere la proposta senza sondaggio. In **Rifiutare questa proposta?** scrivi, se vuoi, un **Motivo (facoltativo, lo vedrà …)**, poi tocca **Rifiuta**. Il membro che l’ha proposta riceve “Proposta di prova rifiutata” (notifica e push) con il tuo motivo.",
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
      title: "Crea un sondaggio sulle disponibilità",
      summary: "Proponi alla band alcune date e lascia che i membri votino quelle in cui ci sono.",
      roles: ["admin"],
      kind: "task",
      keywords: ["sondaggio", "votare", "disponibilità", "trovare una data", "doodle", "sondaggio date"],
      related: ["poll-who-votes-and-deadline", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Su un telefono",
          items: [
            "Tocca **Crea** e scegli **Nuova prova**, poi passa **Modalità di programmazione** su **Sondaggio**. Si apre il **Sondaggio disponibilità**.",
            "Scrivi un **Titolo del sondaggio**: il campo parte vuoto e mostra in grigio un titolo suggerito, e il :check: alla sua destra lo usa. Lasciato vuoto, il sondaggio prende il titolo suggerito. Se vuoi, aggiungi un **Obiettivo / note (facoltativo)**.",
            "Sotto **Chi vota**, tocca un membro per escluderlo. Tu voti sempre. Se la prova è per un gig, sceglilo in **Per un gig (facoltativo)**: anche i sostituti prenotati ricevono la richiesta delle date.",
            "Sotto **Luogo, costo e brani**, compila **Luogo / sala** (scrivi qualche lettera e scegli un suggerimento, oppure tieni quello che hai scritto), il **Costo sala** (la **Divisione** mostra la quota di ciascuno) e i **Brani su cui lavorare** (tocca **Aggiungi**).",
            "Aggiungi le date. Con **Giorni di una settimana**, scegli **Questa settimana** o **Prossima settimana**: partono scelti i giorni da lunedì a giovedì ancora da venire (se ne restano meno di due, si apre sulla prossima settimana). Cambia i **Giorni inclusi**, imposta **Inizio** e **Fine** e tocca **Aggiungi i giorni scelti al sondaggio**. Ogni giorno mostra quanti membri sono liberi. Con **Una data**, scegli una **Data proposta**, **Inizio** e **Fine**, e tocca **Aggiungi orario al sondaggio**.",
            "Controlla gli **Orari proposti**. Toglierne uno con **Rimuovi orario**, oppure tocca **Svuota**.",
            "Se vuoi, imposta **Vota entro**: un giorno e un orario (vedi [[poll-who-votes-and-deadline]]). La :x: accanto al giorno la toglie.",
            "Sopra **Pubblica sondaggio**, una riga dice quanti membri ricevono una notifica per votare. Tocca **Pubblica sondaggio**. Se non hai ancora aggiunto orari, vengono proposti i giorni scelti: la lista vuota dice quali.",
          ],
        },
        {
          type: "p",
          text: "Ogni membro chiamato a votare riceve una notifica e una push “Vota gli orari della prova”. Il sondaggio compare nella Home in **Tocca a te** come **Scegli la data della prova**, e nel **Calendario** sotto **Organizzazione prove** come **Sondaggio · Attivo**.",
        },
        {
          type: "p",
          text: "Sei partito da **Nuova prova**? Il sondaggio tiene quello che hai impostato lì: il titolo, il posto, le note, il giorno e gli orari (come prima data), le persone scelte, i brani e il costo della sala. **Già impostato** in alto li elenca. Hai cambiato idea? **Indietro** (in alto o in basso, o il tasto Indietro del telefono) torna al modulo della prova con tutto questo, e con le cose da fare, la ricorrenza e il tipo di sessione che avevi impostato. **Chiudi** esce dal sondaggio. Se hai cambiato qualcosa, ti viene chiesto prima (anche Indietro chiede, se andrebbero perse altre date oltre la prima): **Scartare questo sondaggio?** Tocca **Continua a modificare** o **Scarta**. Senza modifiche si chiude e basta. I sondaggi non hanno bozze.",
        },
        {
          type: "list",
          title: "Cosa impedisce la pubblicazione",
          items: [
            "Nessun orario: “Aggiungi almeno un orario da far votare ai membri.”",
            "Un giorno per votare dopo il primo orario: “Scegli un giorno prima del primo orario”.",
            "Lo stesso giorno e orario di inizio aggiunti due volte: “Questo orario è già stato aggiunto.”",
          ],
        },
        { type: "p", text: "Se l’avviso non è partito, l’app lo dice: **Invia di nuovo** lo rimanda, senza creare un secondo sondaggio." },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet"],
              text: "Su un tablet il sondaggio è un composer a schermata unica, **Nuova prova** con “Sondaggio · i membri votano le date”. Schede: **Sessione e organico**, **Orari proposti** (una striscia della settimana colorata in base a quanti membri sono liberi; tocca un giorno per aggiungerlo con gli orari scelti), **Luogo, costo e brani** e **Scadenza del voto e nota**. Un’**Anteprima live** mostra gli orari “Come votano i membri”, con la **Preferita**.",
            },
          ],
        },
        { type: "shot", id: "shot-poll-builder", caption: "La creazione del sondaggio sulle disponibilità." },
        {
          type: "note",
          tone: "privacy",
          text: "I conteggi dei liberi arrivano dai calendari di tutti, ma si vede solo il numero (“4 su 5 liberi”), mai chi è occupato né perché. **Chi è libero** nel Calendario aggiunge solo i giorni che i membri hanno segnato occupati e le date della band.",
        },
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
          text: "All’orario di scadenza la votazione si chiude: il sondaggio mostra **Votazione chiusa** e “La votazione è chiusa. Un admin confermerà una data.” Il server rifiuta i voti successivi. Gli admin possono comunque confermare una data.",
        },
      ],
    },
    {
      id: "vote-in-a-rehearsal-poll",
      title: "Vota in un sondaggio sulle disponibilità",
      summary: "Tocca le date in cui ci sei, oppure di’ che non ne va bene nessuna.",
      roles: ["member", "admin"],
      kind: "task",
      keywords: ["votare", "disponibilità", "scegliere le date", "nessuna va bene", "sondaggio"],
      related: ["poll-who-votes-and-deadline", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Dalla scheda del sondaggio",
          items: [
            "Nella Home, in **Tocca a te**, tocca **Scegli la data della prova** (o il suo pulsante **Vota**); oppure trova la scheda **Sondaggio · Attivo** nel **Calendario** e tocca **Vota ora**: si apre il voto. Dopo che hai risposto, un badge dice **Votato** o **Nessuna va**.",
            "Tocca ogni tasto della data che ti va bene. Toccalo di nuovo per togliere il voto. Puoi scegliere più date.",
            "Tocca **Dettagli** per vedere ogni data con “{count}/{total} disponibili”, la **Preferita** e chi ha votato. Dopo il voto i dettagli si chiudono da soli (“Chiusura tra …s”); tocca **Tieni aperto** per evitarlo.",
            "Se hai votato e alla fine nessuna data va bene, tocca **Nessuna va** nei dettagli.",
          ],
        },
        {
          type: "steps",
          title: "Dalla notifica",
          items: [
            "Tocca la push “Vota gli orari della prova”, o la notifica nella campanella, e tocca **Vota ora**.",
            "In **Disponibilità per la prova**, sotto **Scegli le date in cui ci sei**, tocca le date in cui puoi esserci.",
            "Tocca **Fatto**. Se nessuna data va bene, tocca invece **Nessuna va**.",
          ],
        },
        {
          type: "p",
          text: "**Nessuna va** cancella i tuoi voti e dice all’admin che nessuna data ti va bene: gli admin vedono “Nessuna data va bene per …”. Se poi voti una data, questa risposta viene sostituita. Se non si riesce a inviarla, i tuoi voti restano com’erano: “Non inviato. I tuoi voti sono ancora qui.” con **Riprova**.",
        },
        {
          type: "list",
          title: "Cosa vedi mentre voti",
          items: [
            "Se la prova si ripete, come: per esempio “Si ripete ogni settimana fino al 16 mar”. Il tuo voto vale solo per la prima data.",
            "Il luogo e la tua quota della sala (“Blackbox Studios · $12 a testa”) e i brani da provare.",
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
            "Sulla scheda del sondaggio, tocca **Dettagli · Conferma**. Nel foglio della notifica, guarda sotto **Risposte · Conferma una data**.",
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
            "Il costo della sala diventa il costo sala della prova, e i brani su cui lavorare diventano la sua scaletta. Se i brani non si sono salvati, la pagina della prova dice quanti ne mancano, con **Riprova**.",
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
            "Apri **Dettagli · Conferma** del sondaggio, oppure aprilo dalla sua notifica.",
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
          text: "Se il sondaggio era ancora aperto, chi ha votato o era chiamato a votare riceve una push “Sondaggio annullato: {title}”, e la vecchia notifica “Vota gli orari della prova” sparisce dalle sue notifiche.",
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
            ["Sondaggio (**Sondaggio · Attivo**)", "Un admin ha pubblicato delle date da votare.", "I membri invitati e gli admin."],
            ["Confermata (**Prova · Confermata**)", "È stata confermata una data; la prova è in calendario.", "Tutti quelli della prova."],
            ["Rifiutata, scaduta o eliminata", "Chiusa senza una prova (una proposta scade dopo il giorno in **Aperta fino a**).", "Nessuno: esce dagli elenchi."],
          ],
        },
        {
          type: "p",
          text: "I sondaggi in cui devi ancora votare compaiono nella Home in **Tocca a te**; lì gli admin vedono anche le proposte mandate dai membri. La tua proposta non è nella Home: la trovi nel **Calendario**. Tutte le proposte e i sondaggi aperti sono in cima al **Calendario** sotto **Organizzazione prove ({count})**. Nel **Calendario** seguono il filtro per band.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Pubblica sondaggi, trasforma le proposte in sondaggi, conferma le date, rifiuta ed elimina. Lo può fare qualsiasi admin della band, non solo chi ha pubblicato." },
            { role: "member", text: "Propone (una a settimana), vota, risponde **Nessuna va** e vede chi ha votato cosa." },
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
            "Le chat con messaggi non letti vengono prima. Una riga mostra il nome (“ · Band” per la chat della band), l’orario, l’ultimo messaggio e il numero di non letti oppure le spunte del tuo ultimo messaggio.",
            "Ogni band di cui fai parte ha la sua chat della band nell’elenco fin dall’inizio, anche prima che qualcuno scriva (“Saluta la band”): toccala per aprirla.",
            "Se fai parte di due o più band, una riga mostra anche a quale band appartiene.",
            "Un pallino verde su una chat diretta significa che quella persona è online.",
            "Scrivi almeno due lettere in **Cerca chat…** per trovare chat, persone e parole nei messaggi: i risultati sono raggruppati in **CHAT**, **PERSONE** e **MESSAGGI**. Tocca un messaggio per aprire la sua chat a quel messaggio, evidenziato, anche se è molto indietro. Tocca **Cancella ricerca** per tornare indietro.",
            "Scorri una chat verso sinistra e tocca **Rimuovi** per toglierla dal tuo elenco. Gli altri tengono la conversazione ([[delete-a-chat]]).",
            "Inizia una nuova chat con il pulsante a matita (**Nuova chat**) in alto ([[start-a-chat]]).",
          ],
        },
        { type: "shot", id: "shot-chat-inbox", caption: "L’elenco delle chat con i filtri per tipo." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "L’elenco e la conversazione aperta stanno affiancati; la chat aperta è evidenziata nell’elenco." },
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
            "In **Chat**, tocca il pulsante a matita (**Nuova chat**) in alto.",
            "Scegli il **Tipo di chat**: **DIRETTE**, **BAND** o **EVENTO**. Il foglio si apre su **BAND**.",
            "Cerca e seleziona una persona (**Cerca admin…** o **Cerca membri…**), una band (**Cerca band…**) o un evento (**Cerca eventi…**).",
            "Tocca il pulsante in basso: **Scrivi a …** o **Apri la chat …**.",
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
            "Scrivi il messaggio e tocca **Invia messaggio**. Il campo cresce mentre scrivi e mantiene gli a capo, così un indirizzo o una scaletta incollati restano come sono. Su una tastiera Invio invia e Maiusc+Invio va a capo; su un touch screen Invio va a capo.",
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
            "Il campo di scrittura mostra **Rispondi a …**. Scrivi e invia. Tocca **Annulla risposta** per lasciar perdere.",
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
            "Per segnalarci un messaggio o un file di un’altra persona, tienilo premuto (con il mouse, clic destro) e tocca **Segnala**: nessuno nella band sa chi ha segnalato. Per non ricevere più i messaggi di una persona, apri la sua scheda in **Membri** e tocca **Blocca**. Per annullare: Impostazioni › **Privacy e account** › **Persone bloccate**.",
            "Senza connessione, messaggi, foto e file restano nella chat con la scritta **In attesa di connessione** e partono da soli quando torni online, anche se chiudi la chat o l’app. Ciò che non è stato possibile inviare dice **Non inviato**: tocca **Riprova** o **Elimina**. Gli ultimi messaggi di una chat che hai aperto si possono rileggere senza segnale.",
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
          text: "Una striscia in alto mostra l’evento: titolo, **Oggi** / **Domani** o la data, **Carico …** (o **Inizio …**) e il luogo, più **Annullato** o **Evento passato** quando serve. Toccala per aprire l’evento.",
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
              devices: ["tablet", "duoBook", "duoLand"],
              text: "Con due pannelli (un tablet in orizzontale o un telefono a doppio schermo aperto), un pannello accanto alla conversazione mostra gli orari (**Carico**, **Soundcheck**, **Show**, **Fine**), il luogo, lo stato, **In questa chat · Formazione …/…** e chi è online, con **Apri il gig**.",
            },
          ],
        },
        { type: "shot", id: "shot-event-chat", caption: "La chat di un evento con la striscia dell’evento. Su un tablet, accanto c’è il pannello laterale." },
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
            { role: "deputy", text: "I sostituti non sono membri della band, quindi non sono in nessuna chat della band, di evento o diretta. La band li raggiunge con le richieste al sostituto (“Chiedi nell’app”) e loro rispondono in Date da sostituto. Vedi [[deputy-in-the-app]]." },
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
            "Disattiva tutte le push in **Impostazioni** con **Notifiche push** (“Inviti ai gig, sondaggi, messaggi in chat”). La campanella conserva tutte le notifiche: aprirne una la segna come letta, solo **Elimina** o **Cancella** la rimuovono.",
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
      a: "I membri vedono **CHAT PROVA** dopo aver risposto **CI SONO**. Se hai rifiutato, non hai più accesso.",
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
    { term: "Sondaggio sulle disponibilità", definition: "Un elenco di date proposte che la band vota prima che un admin ne scelga una.", see: "create-a-rehearsal-poll" },
    { term: "Orario proposto", definition: "Una data con orario di inizio e fine offerta in un sondaggio.", see: "create-a-rehearsal-poll" },
    { term: "Modalità di programmazione", definition: "La scelta tra **Programma ora** e **Sondaggio** quando un admin crea una nuova prova.", see: "create-a-rehearsal" },
    { term: "Chi vota", definition: "I membri chiamati a votare un sondaggio. Escludere qualcuno crea un elenco di invitati.", see: "poll-who-votes-and-deadline" },
    { term: "Vota entro", definition: "Il giorno e l’ora in cui un sondaggio smette di accettare voti. Dopo, il sondaggio mostra Votazione chiusa.", see: "poll-who-votes-and-deadline" },
    { term: "Preferita", definition: "La data del sondaggio che finora ha più voti.", see: "vote-in-a-rehearsal-poll" },
    { term: "Nessuna va", definition: "Una risposta al sondaggio che significa che nessuna data proposta ti va bene. Cancella i tuoi voti e avvisa l’admin.", see: "vote-in-a-rehearsal-poll" },
    { term: "Conferma", definition: "La scelta della data vincente di un sondaggio, che crea la prova.", see: "lock-in-a-poll-date" },
    { term: "Conteggio dei liberi", definition: "Quanti membri non hanno altri impegni in calendario a una certa ora, per esempio “4 su 5 liberi”. Si vede solo il numero.", see: "create-a-rehearsal-poll" },
    { term: "Brani su cui lavorare", definition: "I brani da provare in una prova. Diventano la scaletta della prova.", see: "rehearsal-songs-and-prep-tasks" },
    { term: "Tipo di sessione", definition: "Band al completo, Voci, Ritmica, Acustica o Altro: dà il nome alla prova e preseleziona l’organico.", see: "create-a-rehearsal" },
    { term: "Chat della band", definition: "L’unica chat in cui ci sono tutti i membri attivi di una band.", see: "start-a-chat" },
    { term: "Chat evento", definition: "La chat di un gig o di una prova, per la sua formazione e gli admin.", see: "event-and-rehearsal-chats" },
    { term: "Striscia evento", definition: "La barra in cima alla chat di un evento con la data, l’orario di carico o di inizio e il luogo.", see: "event-and-rehearsal-chats" },
    { term: "Spunte di consegna", definition: "I segni accanto ai tuoi messaggi: in invio, inviato, consegnato, letto.", see: "message-receipts-and-online-status" },
  ],
};

export default together;
