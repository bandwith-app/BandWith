import type { AreaText } from '../../types';

const music: AreaText = {
  area: {
    id: "music",
    title: "Repertorio, scalette e palco",
    intro:
      "Tieni i brani della band in un’unica libreria, prepara le scalette per i gig e leggi testi e accordi sul palco, tutti sullo stesso brano.",
    icon: "music",
  },

  articles: [
    // ───────────────────────────── Repertoire ─────────────────────────────
    {
      id: "repertoire-overview",
      title: "La schermata Repertorio",
      summary: "Dove stanno i brani e le scalette della band, e a cosa serve ogni parte della schermata.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["brani", "libreria", "catalogo", "repertorio", "lista brani", "preparazione"],
      related: ["add-a-song", "song-menu-actions", "build-a-setlist", "music-what-members-can-do"],
      body: [
        {
          type: "p",
          text: "Il Repertorio è la libreria dei brani della band. Ogni brano appartiene alla band e tutti i membri attivi possono leggerli tutti. Le scalette si costruiscono con questi brani.",
        },
        {
          type: "steps",
          title: "Aprire il Repertorio",
          items: [
            "Nella pagina **Band**, tocca **Repertorio**.",
            "In alto scegli di chi sono i brani che vedi: di una band, **I miei brani**, solo tuoi (vedi [[my-songs]]), oppure **Tutto**, dove un brano che suoni in due band è una riga sola.",
          ],
        },
        {
          type: "list",
          title: "Cosa c’è sulla schermata",
          items: [
            "**Brani** e **Scalette** in alto passano da un elenco all’altro. Ognuno mostra quanti elementi contiene.",
            "La ricerca guarda nei brani della band e nei tuoi, e dice dove si trova ognuno. In **Scalette** cerca i nomi delle scalette.",
            "La scheda grande mostra un brano che la band sta imparando, per riprenderlo subito.",
            "Ogni riga ha tre righe di testo: il titolo, l’artista, poi la tonalità e i BPM. **Suggerito** o **In studio** viene dopo, quando il brano non è ancora pronto. La durata è a destra. In **Tutto**, la terza dice ogni band che lo suona, con la sua tonalità.",
            "Sul telefono, **Riproduci** a sinistra della riga suona la registrazione del brano o apre il suo link.",
            "Tocca un altro punto della riga per aprire la pagina del brano (vedi [[song-menu-actions]]).",
            "Sopra i brani, gli admin vedono **Suggerimenti dei membri** quando c’è qualcosa da rivedere; i membri vedono sempre **I miei suggerimenti** (vedi [[review-song-suggestions]] e [[suggest-a-change-to-a-song]]). Lì compare anche una riga **Da studiare** quando ci sono brani con note di prova aperte per te o per la band: apre la pagina **Da studiare**.",
          ],
        },
        {
          type: "table",
          head: ["Stato", "Significato"],
          rows: [
            ["**Pronto**", "La band lo suona."],
            ["**In studio**", "La band ci sta lavorando. I brani nuovi, le proposte approvate e una lista importata partono da qui, se non si sceglie **Pronto**."],
            ["**Suggerito**", "L’ha suggerito un membro. Aspetta che un admin lo approvi o lo rifiuti."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vede **Aggiungi brano** in fondo all’elenco dei brani e **Nuova scaletta** in fondo a quello delle scalette. **Opzioni** (•••) in alto contiene **Importa lista brani**. Può modificare, cambiare stato ed eliminare ogni brano." },
            { role: "member", text: "Legge tutti i brani e le scalette. Il pulsante in fondo all’elenco dei brani è **Suggerisci**; nell’elenco delle scalette non c’è nessun pulsante." },
            { role: "deputy", text: "Un sostituto non è membro della band e non ha un Repertorio. I sostituti vedono solo i gig per cui sono stati chiamati e, una volta ingaggiati, le relative prove (vedi [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "In orizzontale, una colonna a sinistra tiene la ricerca, **Brani** e **Scalette**, i filtri per stato e **Aggiungi brano**; accanto alla lista è sempre aperto un brano o una scaletta, per primo il brano che stai imparando. In verticale, i brani sono una tabella con **Tonalità**, **Tempo**, **Stato** e **Durata**, e il brano aperto ci scorre sopra." },
            { devices: ["duoBook", "duoLand"], text: "Il Repertorio è la pagina di sinistra: l’intestazione, la ricerca con **Aggiungi brano** accanto, le schede, i filtri e l’elenco. Nella pagina di destra un brano o una scaletta è aperto fin dall’inizio, per primo quello che stai imparando; tocca una riga per cambiarlo." },
            { devices: ["duoLaptop"], text: "La scheda **Repertorio della band** passa nella metà superiore (il Display) e gli elenchi restano nella metà inferiore." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "Il Repertorio sull’elenco dei brani." },
      ],
    },
    {
      id: "add-a-song",
      title: "Aggiungi un brano al repertorio",
      summary: "Aggiungi un brano nella pagina dell’editor: serve solo il titolo. Il resto può aspettare, il brano ha la sua pagina.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nuovo brano", "creare brano", "aggiungere pezzo", "modulo brano"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Aggiungi brano**. Si apre una pagina vuota, con **Nuovo, per la band** in alto. Da qualsiasi altra pagina: **+**, poi **Nuovo brano**, oppure **Nuovo brano** sotto **Strumenti della band** in Home. La stessa pagina si apre sopra dove sei, e salvando o chiudendo resti lì.",
            "Scrivi il titolo in **Titolo**. Mentre scrivi, sotto il campo compaiono brani dal nostro elenco: toccane uno per inserire artista, genere e durata.",
            "Aggiungi quello che hai già: tonalità, BPM, durata, testo, accordi, file. [[song-fields]] li spiega uno per uno.",
            "Tocca **Salva** in alto. Il brano entra nel repertorio come **In studio**, a meno che non sia stato scelto **Pronto** in **Stato e genere**, e si apre la sua pagina. Con il testo e senza base, la pagina dice poi **Per far seguire il testo, aggiungi una base.**",
          ],
        },
        {
          type: "steps",
          title: "Aggiungi brani da iReal Pro",
          items: [
            "Nella stessa pagina, tocca **Più brani da iReal Pro** e scrivi il titolo in **Cerca nel forum**.",
            "Tocca **Cerca nel forum di iReal Pro**: il forum si apre su quella ricerca. Tocca un brano o una playlist, oppure incolla un link irealb:// in **Link di iReal Pro** (vedi [[import-from-ireal-pro]]).",
            "Compare tutta la lista, con già spuntati i brani che si chiamano come la ricerca. Spunta gli altri che vuoi, poi tocca il pulsante in basso, che li conta.",
            "Entrano insieme come **In studio**, con accordi, tonalità e tempo. Un brano già presente resta fuori, e l’app dice quanti sono.",
          ],
        },
        { type: "note", tone: "tip", text: "Se la band ha già il brano, la pagina lo dice sotto i campi, con **Aprila**. Per averne davvero due copie, basta salvare lo stesso." },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Se chiudi prima di salvare, quello che hai scritto non si perde: resta su questo dispositivo e **Aggiungi brano** lo riporta, con **Ricomincia** per svuotare la pagina. Un file scelto invece non resta, quindi l’app chiede prima.",
            "Senza segnale il brano si aggiunge su questo dispositivo e parte dopo. I file hanno bisogno della connessione: si aggiungono quando torna il segnale. Una base scelta prima di perdere il segnale non si perde in silenzio: **Salva** chiede, **Aspetta** o **Salva senza la base**.",
            "Gli altri della band ricevono una sola push. I brani che arrivano insieme sono un avviso solo, non uno ciascuno.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Aggiunge brani direttamente nel repertorio della band." },
            { role: "member", text: "Per la band vede **Suggerisci un brano**: il brano aspetta un admin (vedi [[suggest-a-song]]). In **I miei brani** un membro ha questa stessa pagina, solo per sé (vedi [[my-songs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "La pagina si apre accanto alla lista del Repertorio, e **Stato e genere** si vede senza aprire **Altri strumenti**." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Tutti i campi di un brano",
      summary: "Cosa fa ogni campo di un brano e dove si trova nell’editor.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["dettagli brano", "bpm", "tonalità", "durata", "genere", "registrazione", "spartito", "youtube", "note", "testo"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        { type: "p", text: "Nella pagina del brano, apri **Opzioni** (•••) e tocca **Modifica**. L’editor ha tre schede: **Dettagli**, **Testo e accordi** e **Griglia**. Un solo **Salva** le salva tutte. Sul telefono gli strumenti meno usati stanno in **Altri strumenti**, in fondo a **Dettagli**. **Modifica** si apre sull’ultima scheda che hai usato su questo dispositivo, e su **Dettagli** la prima volta. Un pulsante per una cosa precisa, come **Aggiungi il testo**, apre il punto in cui sta quella cosa." },
        {
          type: "table",
          head: ["Campo", "Dove", "Cosa fa"],
          rows: [
            ["**Titolo**", "**Dettagli**", "Il nome del brano. Obbligatorio."],
            ["**Artista**", "**Dettagli**", "Si vede sotto il titolo ovunque e serve a riconoscere i doppioni."],
            ["**Tonalità**", "**Dettagli**", "Si sceglie tra le tonalità maggiori e minori. Per spostare anche gli accordi c’è **Trasponi**: vedi [[transpose-and-tempo]]."],
            ["**BPM**", "**Dettagli**", "Il tempo. Batti **Tap** a tempo con il brano per trovarlo; i due pulsanti accanto lo dimezzano o lo raddoppiano."],
            ["**Durata**", "**Dettagli**", "Minuti e secondi, scritti 3:30 o 330. Serve per i totali delle scalette. Se la lasci vuota, prende la durata della registrazione che aggiungi."],
            ["Il testo", "**Dettagli**, **Testo e accordi**", "**Cerca il testo** apre una ricerca sul web, **Incolla il testo** porta dentro quello che hai copiato. Si scrive e si corregge in **Testo e accordi**: vedi [[lyrics-and-chords-format]]."],
            ["Gli accordi", "**Dettagli**, **Testo e accordi**, **Griglia**", "**Importa gli accordi** legge un file o quello che hai copiato (vedi [[import-chords-and-lyrics]]). A mano si mettono sulle parole o nelle battute: vedi [[chord-editor]]."],
            ["**Registrazione**", "**Dettagli** › **File**", "Il file che usa **Riproduci**: vedi [[play-a-song-recording]]. Sul telefono, un link al posto del file è in **Altri strumenti**."],
            ["**Video YouTube**, **Spotify**", "**Dettagli** › **File**", "Link che la band apre dalle **Opzioni** del brano."],
            ["**Spartito**", "**Dettagli** › **File**", "PDF o foto, fino a 20 MB ciascuno. Le pagine possono seguire il brano: vedi [[score-pages]]."],
            ["**Nota per la band**", "**Dettagli**", "Idee di arrangiamento, cambi di tonalità. La legge tutta la band, sopra la musica. In **I miei brani** è **Nota del brano**, e la leggi solo tu."],
            ["**Traccia**", "**Dettagli**", "Il file su cui suonare, il suo tempo, le sezioni, il testo e il conteggio: vedi [[song-live-settings]]."],
            ["**Stato e genere**", "**Dettagli** › **Altri strumenti**", "**In studio** o **Pronto**, e i generi con cui filtrare la libreria quando si prepara una scaletta."],
          ],
        },
        { type: "note", tone: "privacy", text: "Registrazioni e spartiti caricati restano private per la band: le aprono solo i suoi membri. I file in **I miei brani** sono solo tuoi." },
      ],
    },
    {
      id: "song-menu-actions",
      title: "La pagina del brano: tutte le azioni",
      summary: "Cosa mostra la pagina di un brano, dove sono Play e il menu, e cosa c’è in Options.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["pagina del brano", "azioni brano", "opzioni brano", "opzioni", "esercitati", "ultimate guitar", "segna come pronto"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording", "chord-editor"],
      body: [
        { type: "p", text: "Tocca un brano nel Repertoire: la sua pagina si apre sulla musica. In alto il titolo, la tonalità e i BPM, poi le parole, la griglia o lo spartito. Lo schermo resta acceso finché la pagina è aperta." },
        {
          type: "steps",
          title: "Aprire il menu",
          items: [
            "Tocca la pagina, oppure la freccia in basso a destra (**Mostra il menu**). Il menu compare in alto e in basso, sopra le parole. Tocca di nuovo la pagina per nasconderlo.",
            "In alto: **Indietro**, **La mia matita**, **Le mie impostazioni** e **Opzioni** (•••).",
            "In basso: **Tonalità** (la tua), **Dim.** (dimensione del testo) e **Conteggio**, poi **Testo**, **Griglia** e **Spartito** (solo quelli che il brano ha), **Accordi** per mostrare o nascondere gli accordi sopra le parole, e **Suona**.",
            "Tocca **Suona**: un conteggio, poi il brano segue la sua registrazione o i suoi BPM (vedi [[play-a-song-recording]]). Mentre suona il menu se ne va; il pulsante in basso a destra è **Pausa**.",
          ],
        },
        {
          type: "list",
          title: "Sulla pagina",
          items: [
            "La nota della band sta sopra la musica, intera, e così le tue note su tutto il brano. C’è anche quello che è stato annotato alle prove.",
            "**Chi canta cosa** sta sotto l’ultima riga (vedi [[who-sings-what]]).",
            "Tieni premuta una riga o una battuta per suonare da lì; tieni premuta una riga per scriverci una nota.",
            "Ancora niente da leggere? La pagina dice **Ancora nessun testo né griglia**. Il pulsante in basso è il prossimo passo: **Aggiungi il testo** per gli admin, **Suggerisci il testo** per i membri. Se il brano ha qualcosa da suonare, in basso c’è **Suona** e quel pulsante è nella pagina. Gli admin hanno anche **Aggiungi un file**.",
          ],
        },
        {
          type: "table",
          head: ["In Options", "Cosa fa", "Chi"],
          rows: [
            ["Lo stato, con **Cambia**", "Scegli **In studio** o **Pronto**. Su un brano suggerito, sceglierne uno lo approva per la band.", "Admin"],
            ["**La mia matita**", "Scrive sul brano, come la matita in alto: vedi [[my-pencil]].", "Tutti"],
            ["**Modifica**", "Apre l’editor, per tutta la band: vedi [[edit-or-delete-a-song]].", "Admin"],
            ["**Suggerisci una modifica**", "Manda agli admin una correzione, una nuova tonalità, tempo o durata, o una nota: vedi [[suggest-a-change-to-a-song]].", "Membri"],
            ["**Crea la mia versione**", "La tua versione, la vedi solo tu. Quando c’è già, la riga dice **Apri la mia versione** (vedi [[my-songs]]).", "Tutti"],
            ["**Note**", "La nota della band (**Tutta la band**) e la tua (**Solo tu**), ognuna con il suo pulsante per scriverla. La nota della band la cambiano solo gli admin.", "Tutti"],
            ["**File**", "La registrazione, lo spartito, il video YouTube, Spotify e il link agli accordi, ognuno con il suo pulsante. **Salva sul dispositivo** tiene la registrazione per quando non c’è internet. Gli admin hanno anche **Aggiungi un file**.", "Tutti quando ci sono file, gli admin sempre"],
            ["**Altro**", "**Suona da un punto**, **Pronto da suonare**, **Apri in Ultimate Guitar** e, per gli admin, **Aggiungi a una scaletta**, **Copia nelle mie band** e **Elimina** (hai 10 secondi per annullare). Quando manca qualcosa per il palco, **Pronto da suonare** è tra le prime righe.", "Tutti"],
          ],
        },
        { type: "p", text: "**Copia nelle mie band** elenca le altre band dove sei admin. Si copiano testo, accordi, struttura, file, note della band e chi canta cosa; le tue note restano sul brano originale. Una band che ha già il brano lo dice e non si può scegliere." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "La pagina riempie lo schermo e il menu arriva con un tocco." },
            { devices: ["tablet", "web"], text: "Su uno schermo largo in orizzontale la pagina si apre accanto alla lista, con il menu sempre visibile e una spunta sulla riga del brano. **Suona**, o un tocco sul brano, gli dà tutta la finestra; **Torna all’elenco** riporta la lista. In verticale scorre sopra la lista da destra." },
            { devices: ["duoBook", "duoLand"], text: "La pagina si apre sulla metà destra, accanto alla lista, con il menu sempre visibile. **Indietro** è la freccia nella barra laterale." },
          ],
        },
      ],
    },
    {
      id: "edit-or-delete-a-song",
      title: "Modifica, approva o elimina un brano",
      summary: "Cambia i dettagli o lo stato di un brano, oppure toglilo dalla libreria.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cambiare brano", "aggiornare brano", "rimuovere brano", "stato del brano", "approvare brano"],
      related: ["song-fields", "song-menu-actions", "music-notifications"],
      body: [
        {
          type: "steps",
          title: "Modifica un brano",
          items: [
            "Nella pagina del brano, apri il menu, poi **Opzioni** (•••), e tocca **Modifica**. In alto dice **Modifichi per tutta la band**, oppure **Solo tu** in **I miei brani**.",
            "Scegli una scheda: **Dettagli** ha titolo, tonalità, BPM e file; **Testo e accordi** ha le parole con i loro accordi; **Griglia** ha il brano per battute. [[song-fields]] elenca tutti i campi.",
            "Cambia quello che serve. Passando da una scheda all’altra non si perde nulla, e in **Testo e accordi** e **Griglia** la freccia in alto annulla l’ultimo passo.",
            "Tocca **Salva**, sempre in alto. Torni sul brano, con “Salvato per la band”.",
          ],
        },
        {
          type: "p",
          text: "Vengono salvati solo i campi che hai cambiato, quindi se nello stesso momento un compagno cambia un altro campo, la sua modifica resta. Il resto della band riceve una sola push, per esempio “Brano aggiornato · Paper Boats” con “Leo M. ha modificato: tonalità, tempo.”",
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Chiudendo l’editor senza salvare non si perde nulla: le modifiche restano su questo dispositivo e alla prossima apertura sono di nuovo lì, con **Scarta** per eliminarle. Con un file scelto e non ancora caricato, l’app chiede prima.",
            "Senza segnale **Salva** funziona lo stesso: le modifiche partono dopo. Un file ha bisogno della connessione. Se il salvataggio viene rifiutato, l’editor resta aperto con le modifiche e dice “Non salvato. Non si è perso nulla.” Con un file scelto e senza segnale, **Salva** chiede se aspettare o salvare senza.",
            "Se un altro admin ha salvato lo stesso brano mentre lo modificavi, le sue modifiche restano. Se avete cambiato tutti e due la stessa cosa, l’editor chiede, per esempio “Marta ha cambiato queste note”: mostra **La tua** e **Di Marta**, poi **Tieni entrambe** (per le note della band: prima le sue, poi le tue), **Usa la mia** o **Usa quella di Marta**. Non si perde niente.",
            "Quello che serve agli schermi è in **Dettagli**: il **Metro** e, sotto **Traccia**, il file, il suo tempo e il conteggio: vedi [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Cambiare lo stato di un brano",
          items: [
            "Tocca il brano, poi **Opzioni** (•••).",
            "In cima all’elenco, accanto allo stato del brano, tocca **Cambia** e scegli **In studio** o **Pronto**. Su un brano proposto, sceglierne uno lo approva per la band.",
          ],
        },
        {
          type: "steps",
          title: "Eliminare un brano",
          items: [
            "Tocca il brano, poi **Opzioni** (•••) e **Elimina**.",
            "Il brano sparisce dalla lista e in basso compare **Eliminato “…”** con **Annulla** e un conto alla rovescia di 10 secondi.",
            "Tocca **Annulla** per riaverlo. Passati i 10 secondi, o lasciata la schermata, viene eliminato.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Eliminando un brano lo togli da tutte le scalette che lo contengono, e la registrazione e lo spartito caricati vengono eliminati per sempre passati i 10 secondi. Se l’eliminazione non va a buon fine (niente rete), il brano torna e l’app lo dice. Un brano suonato in un gig in arrivo chiede invece prima, indicando scalette e gig che lo perdono, e quell’eliminazione non si può annullare.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica, cambia stato ed elimina ogni brano della band." },
            { role: "member", text: "Non può modificare né eliminare i brani della band: **Suggerisci una modifica** manda la correzione agli admin (vedi [[suggest-a-change-to-a-song]]). Una copia in **I miei brani** si modifica liberamente (vedi [[my-songs]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "I miei brani: il tuo repertorio",
      summary: "Brani e scalette che vedi solo tu, che ti seguono in ogni band, e come suggerirne uno a una band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["le mie canzoni", "brani privati", "repertorio personale", "portare brani", "proporre un brano"],
      related: ["repertoire-overview", "edit-or-delete-a-song", "suggest-a-change-to-a-song", "build-a-setlist"],
      body: [
        { type: "p", text: "**I miei brani** è tuo, non di una band. Non lo vede nessun altro, nemmeno gli admin, e resta uguale quando cambi band. Lì fai tutto quello che fa un admin: aggiungere, modificare, suonare, scrivere note, aggiungere file e preparare scalette." },
        {
          type: "steps",
          title: "Aprirlo e riempirlo",
          items: [
            "Nel Repertoire, tocca **I miei brani** accanto al nome della band, in alto. Su un tablet in orizzontale e su un computer tocca prima il nome in alto, poi **I miei brani**. C’è anche sotto **Tu e impostazioni** nella pagina **Band**.",
            "Tocca **Aggiungi brano** per scriverne uno nuovo: vedi [[add-a-song]].",
            "Per prendere brani da una band, tocca **Porta da una band** (poi è in **Opzioni**). Scegli la band, spunta i brani o scegli una scaletta intera, poi portali. Un brano che hai già lo dice e resta com’è.",
            "Da un brano di una band, tocca **Opzioni**, poi **Crea la mia versione**.",
          ],
        },
        {
          type: "steps",
          title: "Dare un brano a una band",
          items: [
            "Apri il tuo brano. La riga sotto il titolo dice a che punto è, per esempio **Questo brano lo vedi solo tu**. Toccala.",
            "Scegli la band, aggiungi un messaggio se serve, e suggeriscilo. Gli admin della band lo trovano in **Suggerimenti dei membri**. In una band dove sei admin non c’è nessuno a cui chiedere: lo aggiungi direttamente.",
            "Puoi continuare a cambiare il tuo mentre decidono, oppure toccare **Ritira il suggerimento**.",
          ],
        },
        {
          type: "table",
          head: ["Cosa dice la riga", "Significato"],
          rows: [
            ["**Questo brano lo vedi solo tu**", "Nessuna band l’ha da te."],
            ["“Cambiato da te”, con il nome della band", "Il tuo è diverso da quello della band. Suggerisci le modifiche, o tienile per te."],
            ["“In attesa di”, con il nome della band", "L’hai suggerito; gli admin non hanno ancora risposto."],
            ["“Ha la tua versione”, con il nome della band", "Un admin l’ha accettato: ora tutta la band lo suona a modo tuo."],
            ["“L’ha cambiato”, con il nome della band", "Il brano della band è cambiato dopo che l’hai preso. Tocca la riga per vedere cosa, poi prendi le loro modifiche o tieni le tue, parte per parte dove l’avete cambiata tutti e due."],
          ],
        },
        {
          type: "list",
          title: "Un brano, le sue versioni",
          items: [
            "**Tutto** mostra ogni brano una volta sola, tuoi e delle band insieme: titolo, artista, poi dove si trova con la sua tonalità. Da lì si apre la tua versione, se ce l’hai. Dal nome di una band, da una scaletta o da un gig si apre sempre quella della band.",
            "Un brano con più versioni dice sotto il titolo quale stai leggendo. Toccala per vedere le altre e cosa cambia.",
            "La tua versione è in un’altra tonalità? Il numero accanto dice di quanti semitoni si sposta da quella della band: **D +2**.",
            "Salvare la tua versione non cambia mai il brano di una band. Quando è diversa, ti viene chiesto se la band deve averla: un admin la aggiorna, un membro la suggerisce agli admin. **Solo la mia versione** ferma la domanda per quel brano; in **Versioni** il pulsante resta.",
            "La domanda arriva anche senza segnale. La tua risposta resta sul dispositivo e parte quando torni online. Se intanto il brano della band è cambiato, non viene inviato nulla e te lo diciamo.",
            "Quando tu e la band avete cambiato la stessa parte, **Versioni** lo dice. Tocca quella riga per scegliere una delle due.",
          ],
        },
        {
          type: "list",
          title: "Cosa resta tuo",
          items: [
            "Le registrazioni e gli spartiti di una band non vengono copiati: in **I miei brani** suonano e si aprono finché sei in quella band.",
            "Se lasci una band, i brani che hai preso restano tuoi, con parole, accordi e note. Si fermano solo le registrazioni e gli spartiti della band, e puoi aggiungere i tuoi.",
            "**I miei brani** è per tutti, con tutti i brani che vuoi. I file che aggiungi lì contano nel tuo spazio, non in quello di una band.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "La ricerca guarda nei brani della band e nei tuoi, e li mostra in due gruppi, così sai sempre di chi è un brano. In **Tutto** ogni brano è una riga sola.",
            "Suoni in più band? In alto tocca il nome di una band per vedere i suoi brani, o **Tutto** per vedere ogni brano una volta sola, tuoi e loro. Il resto dell’app resta sulla band attuale.",
            "Quando prendi le modifiche della band, i suoi segni arrivano con le sue parole; quando suggerisci la tua versione, i tuoi segni restano nel tuo brano.",
          ],
        },
        { type: "note", tone: "privacy", text: "Una band non vede mai cosa c’è in **I miei brani**. Vede un brano solo quando lo suggerisci o lo aggiungi." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ha lo stesso **I miei brani** di tutti. Aggiunge un brano alla sua band senza chiedere." },
            { role: "member", text: "Modifica liberamente in **I miei brani**, e suggerisce un brano agli admin della band." },
          ],
        },
      ],
    },
    {
      id: "lyrics-and-chords-format",
      title: "Come si scrivono testo e accordi",
      summary: "Il formato dei brani della band: sezioni, accordi in linea e cosa sistema l’app quando salvi.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chordpro", "markdown", "sezioni", "strofa", "ritornello", "accordi in linea", "formato", "json"],
      related: ["read-a-song", "chord-editor", "import-chords-and-lyrics", "voice-parts"],
      body: [
        { type: "p", text: "Il testo è semplice testo con pochi segni. Lo stesso testo contiene parole e accordi, così un brano va bene sia per chi canta sia per chi suona." },
        {
          type: "list",
          title: "I segni",
          items: [
            "Una sezione inizia con una riga di titolo: `# Verse 1` o `[Chorus]`. Torna il ritornello? Basta `[Chorus]` da solo, senza righe sotto: la pagina del brano mostra “Di nuovo:” e le sue prime parole.",
            "Una riga vuota separa le strofe.",
            "Un accordo va tra parentesi quadre subito prima della parola su cui cade: `[Am]word`. Nella pagina del brano compare sopra quella parola.",
            "Una riga di soli accordi (un intro, un assolo) si vede come una sola riga compatta di accordi: `[A] [D] | [E]  x2`. Un `|` disegna una sottile stanghetta di battuta, due spazi lasciano più spazio tra le battute e `x2` resta come piccola nota.",
            "`**bold**` e `*italic*` funzionano all’interno di una riga.",
            "Le parti vocali sono segni intorno alle parole: `{v2}…{/v2}` seconda voce, `{bv}…{/bv}` cori, `{all}…{/all}` tutti, `{sp}…{/sp}` parlato. Vedi [[voice-parts]].",
            "Funziona anche il JSON, per esempio un elenco di righe o un elenco di sezioni con nome e righe.",
          ],
        },
        {
          type: "list",
          title: "Cosa sistema l’app quando salvi il brano",
          items: [
            "I nomi delle sezioni vengono uniformati: “Rit.” diventa Chorus, “[Strofa 2]” diventa Verse 2. Capisce i nomi in italiano, spagnolo, francese, tedesco e portoghese.",
            "Le strofe senza numero vengono numerate quando sono più di una.",
            "Una riga di accordi sopra una riga di parole (i classici fogli con gli accordi sopra il testo) diventa una riga con gli accordi in linea.",
            "Un accordo seguito da uno spazio viene attaccato alla parola successiva.",
          ],
        },
        {
          type: "p",
          text: "Nel testo i nomi delle sezioni sono scritti in inglese, ma ognuno li vede nella lingua della propria app (Strofa, Ritornello…).",
        },
        {
          type: "note",
          tone: "tip",
          text: "Se il testo non si può visualizzare, la pagina dice “Questo testo non può essere mostrato. Controllane il formato in «Modifica».”",
        },
      ],
    },
    {
      id: "read-a-song",
      title: "Leggi testo e accordi",
      summary: "Leggere sulla pagina del brano: parole, griglia o spartito, la dimensione e la tua tonalità.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["testo", "accordi", "struttura", "lettore", "dimensione testo", "vista brano", "spartito", "testo e accordi", "griglia accordi"],
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-pencil", "score-pages", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertoire, tocca il brano: la sua pagina si apre sulle parole, sulla griglia o sullo spartito.",
            "Tocca la pagina per il menu, poi **Testo**, **Griglia** o **Spartito** per cambiare vista, e **Accordi** per mostrare o nascondere gli accordi sopra le parole.",
            "**Spazio** cambia la dimensione del testo. **Intero** rende un brano corto grande quanto lo permette lo schermo; uno lungo scorre alla tua dimensione. Tocca un accordo, sopra le parole o nella griglia, per vederne la posizione sulla chitarra.",
            "**La mia tonalità** sposta gli accordi solo per te, su questo dispositivo. Il brano della band resta nella sua tonalità.",
          ],
        },
        {
          type: "table",
          head: ["Vista", "Cosa mostra"],
          rows: [
            ["**Testo**", "Le parole, con i loro accordi sopra quando **Accordi** è acceso."],
            ["**Griglia**", "Gli accordi battuta per battuta, o gli accordi di ogni sezione in riquadri."],
            ["**Spartito**", "La foto o il PDF caricato. Se il tuo dispositivo non mostra un PDF nella pagina, tocca **Apri lo spartito**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "Nel menu, tocca **Le mie impostazioni**: come leggi e ascolti, solo per te. Ha **Adatta allo schermo**, **Dimensione testo**, **La mia tonalità**, **Accordi**, **Accordi per chitarra**, **Segni della band**, **Frasi e ritmo**, **Segni di ripetizione** su una griglia, e **I brani si aprono su**. Uno spartito in PDF o in foto ha **Dimensione della pagina** e **Pagine scure**, bianco su nero per il palco. Vedi solo ciò che il brano ha.",
            "**I brani si aprono su** parte da quello che suoni: il testo se canti, la griglia per batteria e percussioni, altrimenti il testo. Se scegli la stessa altra vista su qualche brano, la pagina parte da lì: “I brani ora si aprono su Griglia”, con **Annulla**.",
            "Sotto, quello che senti e vedi mentre il brano suona: **Evidenziazione mobile**, **Conteggio**, **Suono del conteggio** e **Vibrazione del conteggio**. Poi le tue note: **Aggiungi nota** e **Aggiungi file** (vedi [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "Da **Da studiare** la pagina del brano si apre subito. Senza internet mostra la copia tenuta su questo dispositivo; se il brano non c’è, lo dice, con **Riprova**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "Il brano riempie la metà alta (il Display) e il menu resta sulla metà bassa (il Deck)." },
            { devices: ["tablet", "web"], text: "Su uno schermo largo in orizzontale la pagina si apre accanto al Repertorio. **Suona**, o un tocco sul brano, gli dà tutta la finestra; **Torna all’elenco** riporta la lista." },
            { devices: ["duoBook", "duoLand"], text: "La pagina si apre nel secondo pannello, accanto al Repertorio." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "La pagina di un brano sulle parole, con gli accordi sopra." },
      ],
    },
    {
      id: "chart-symbols",
      title: "Simboli della griglia",
      summary: "Cosa ti chiede di suonare ogni segno di una griglia, con l’ordine delle battute: ritornelli, finali, segno, coda e il resto.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["simboli", "segni", "legenda", "ritornello", "ripetizione", "segno", "coda", "d.c.", "d.s.", "da capo", "dal segno", "fine", "finale", "volta", "corona", "n.c.", "barra", "tempo"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Ogni griglia usa gli stessi segni: nella pagina del brano, nell’editor e nella schermata del brano. Sotto un segno che cambia l’ordine, le battute numerate mostrano cosa suoni. Per arrivare qui da un brano, apri la sua griglia, poi **Opzioni**, **Altro**, **Simboli della griglia**.",
        },
        {
          type: "symbols",
          title: "Ripetizioni",
          rows: [
            { symbol: "repeat-start", what: "Inizio ritornello", text: "La parte da ripetere comincia qui." },
            { symbol: "repeat-end", what: "Fine ritornello", text: "Torna all’inizio del ritornello e suona di nuovo; se l’inizio non è segnato, torna da capo." },
            { symbol: "repeat-times", n: 3, what: "3 volte", text: "Suona la parte ripetuta 3 volte in tutto." },
            { symbol: "ending", n: 1, what: "Primo finale", text: "Suonalo solo la prima volta." },
            { symbol: "ending", n: 2, what: "Secondo finale", text: "La seconda volta salta il primo finale e suona questo." },
            { symbol: "repeat-bar", what: "Ripeti la battuta precedente", text: "Suona ancora una volta la battuta prima." },
            { symbol: "repeat-two-bars", what: "Ripeti le due battute precedenti", text: "Suona ancora una volta le due battute prima." },
          ],
        },
        {
          type: "symbols",
          title: "Salti nella forma",
          rows: [
            { symbol: "segno", what: "Segno", text: "Il D.S. ti rimanda a questa battuta." },
            { symbol: "coda", what: "Coda", text: "Dopo un D.C. o D.S. al Coda, salta dal primo segno di coda al secondo." },
            { symbol: "to-coda", what: "Alla coda", text: "Dopo il D.C. o il D.S., salta da qui alla coda." },
            { symbol: "dc", what: "Da capo", text: "Torna all’inizio e suona fino alla fine." },
            { symbol: "dc-al-coda", what: "Da capo al coda", text: "Torna all’inizio, poi salta al segno di coda." },
            { symbol: "dc-al-fine", what: "Da capo al fine", text: "Torna all’inizio e fermati a Fine." },
            { symbol: "dc-al-ending", n: 2, what: "Da capo al secondo finale", text: "Torna all’inizio e chiudi con il secondo finale." },
            { symbol: "ds", what: "Dal segno", text: "Torna al segno e suona fino alla fine." },
            { symbol: "ds-al-coda", what: "Dal segno al coda", text: "Torna al segno, poi salta al segno di coda." },
            { symbol: "ds-al-fine", what: "Dal segno al fine", text: "Torna al segno e fermati a Fine." },
            { symbol: "ds-al-ending", n: 2, what: "Dal segno al secondo finale", text: "Torna al segno e chiudi con il secondo finale." },
            { symbol: "fine", what: "Fine", text: "Dopo un D.C. o D.S. al Fine, il brano finisce qui." },
          ],
        },
        {
          type: "symbols",
          title: "Nella battuta",
          rows: [
            { symbol: "fermata", what: "Corona", text: "Tieni l’accordo più a lungo di com’è scritto, poi riparti con la band." },
            { symbol: "no-chord", what: "Nessun accordo", text: "Qui non si suona nessun accordo." },
            { symbol: "slash", what: "Stesso accordo, tempo successivo", text: "Suona di nuovo lo stesso accordo sul tempo dopo." },
            { symbol: "break", what: "Break", text: "Qui la band si ferma per un momento." },
            { symbol: "on-cue", what: "Al segnale", text: "Aspetta il segnale di qualcuno della band, poi vai avanti." },
          ],
        },
        {
          type: "symbols",
          title: "Parti e stanghette",
          rows: [
            { symbol: "section", name: "A", what: "Sezione", text: "Qui comincia una nuova parte; Intro e Strofa sono scritte a parole." },
            { symbol: "time-signature", name: "3/4", what: "Tempo", text: "Da questa battuta in poi conta questi movimenti: qui, tre quarti." },
            { symbol: "double-bar", what: "Doppia stanghetta", text: "Qui finisce una parte." },
            { symbol: "final-bar", what: "Stanghetta finale", text: "Qui finisce la griglia." },
            { symbol: "end", what: "End", text: "Il brano si ferma qui." },
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "I lettori di schermo dicono il nome di ogni segno nella tua lingua (per esempio “Ripeti la battuta precedente”).",
            "Le parole scritte su una battuta che non sono un segno (“Solo on AABA”) restano come sono scritte.",
            "Anche le sigle importate prima di questo aggiornamento mostrano i segni. Una corona, una barra o una ripetizione di due battute che mancava torna quando importi di nuovo la sigla.",
          ],
        },
      ],
    },
    {
      id: "transpose-and-tempo",
      title: "Trasponi un brano e trovane il tempo",
      summary: "Cambia tonalità per tutta la band o solo sul tuo schermo, e trova il BPM battendo il tempo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["trasporre", "trasposizione", "cambio di tonalità", "semitono", "bpm", "tap tempo", "rilevamento del tempo"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Dove", "Cosa cambia", "Chi"],
          rows: [
            ["**Trasponi**, nell’editor del brano", "La tonalità, la griglia e gli accordi sulle parole, per tutti, dopo il salvataggio.", "Admin"],
            ["**La mia tonalità**, nella pagina del brano", "Solo quello che mostra il tuo schermo, e resta su questo dispositivo. Per la band il brano resta nella sua tonalità.", "Tutti"],
            ["**Tonalità in questa scaletta**", "La tonalità in cui la band lo suona solo in quella scaletta: vedi [[setlist-key]].", "Admin"],
          ],
        },
        {
          type: "steps",
          title: "Trasporta per tutta la band",
          items: [
            "Nella pagina del brano, apri **Opzioni** (•••) e tocca **Modifica**. Sul telefono, apri **Altri strumenti** in fondo a **Dettagli**.",
            "In **Trasponi**, scendi o sali di un semitono alla volta. Tonalità e accordi si spostano insieme.",
            "Tocca **Salva**. La band viene avvisata che tonalità e accordi sono cambiati.",
          ],
        },
        {
          type: "steps",
          title: "Trova il BPM",
          items: [
            "In **Dettagli** nell’editor, batti **Tap** a tempo con il brano. Dopo due tocchi il BPM si compila.",
            "Se il numero è la metà o il doppio del tempo vero, tocca **Metà** o **Doppio**.",
          ],
        },
        { type: "p", text: "C’è una registrazione e manca il BPM? **Trova il tempo**, in **Dettagli**, lo prende dalla registrazione. Per le battute e ogni accelerazione o rallentamento, apri **Fai seguire il testo**: vedi [[song-live-settings]]." },
      ],
    },
    {
      id: "chord-editor",
      title: "Modifica gli accordi di un brano",
      summary: "Metti gli accordi sulle parole con un tocco, copiali da una sezione all’altra e modifica la griglia battuta per battuta.",
      roles: ["admin"],
      kind: "task",
      keywords: ["editor accordi", "modificare accordi", "aggiungere accordo", "spostare accordo", "copiare accordi", "ireal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          title: "Sulle parole",
          items: [
            "Nella pagina del brano, apri **Opzioni** (•••) e tocca **Modifica**, poi **Testo e accordi**.",
            "Tocca una parola, poi **Accordo**. Scegli uno degli accordi del brano o scrivine uno nuovo. Tocca un’altra parola per continuare, e **Fatto** per tornare alle parole.",
            "Per cambiare o togliere un accordo, toccalo. Per spostarlo, trascinalo su un’altra parola.",
            "Stessi accordi nella strofa dopo? Se una sezione non ne ha ancora, **Copia accordi** li prende da un’altra.",
          ],
        },
        {
          type: "steps",
          title: "Segni per la band",
          items: [
            "In **Testo e accordi**, tocca una parola, o il nome di una sezione, poi **Segni**, accanto ad **Accordo**.",
            "Su una parola scegli **Stop**, **Tieni**, **Cresci** o **Piano**; su una sezione, **Senza batteria**, **Solo basso**, **Cresci** o **Piano**. Oppure scrivi parole tue, come “solo batteria”.",
            "Un brano con la griglia ha i segni sulle battute: tocca una battuta, poi **Segni**. Se una parte torna, scegli se il segno vale sempre o solo la 1ª, la 2ª volta e così via.",
            "La band li legge sopra le parole, sulla griglia e sui riquadri degli accordi, non su uno spartito. Ognuno può spegnerli in **Le mie impostazioni**, con **Segni della band**.",
          ],
        },
        {
          type: "steps",
          title: "Posizioni degli accordi per chitarra",
          items: [
            "Tocca **Posizioni**, sopra il testo. Sul telefono puoi anche toccare un accordo in **Testo e accordi**, o la sua battuta in **Griglia**, e poi **Disegna la posizione**. C’è una scheda per ogni accordo del brano. Le frecce scorrono le posizioni che l’app conosce; **Disegna** ne crea una tua.",
            "Accendi **Mostrale nel brano** e tutta la band le vede con gli accordi. Se è spento, chiunque può comunque toccare un accordo, sopra le parole o nella griglia, per vederne la posizione.",
            "**Disegna** è su ogni scheda: tocca dove vanno le dita, e sopra una corda per dire se è a vuoto o non suona. **Dal tasto** sale lungo il manico. **Usa questa** tiene la tua posizione.",
          ],
        },
        {
          type: "steps",
          title: "Battuta per battuta",
          items: [
            "Tocca **Griglia**. Se non c’è ancora una griglia, parti da **Dagli accordi sul testo**, **Scrivila a mano** o **Importa una griglia**.",
            "Tocca una battuta per cambiarne gli accordi, i ritornelli e ciò che viene dopo, per metterci un segno, o per scriverci sopra un ritmo o una breve frase. Tocca il nome di una sezione per rinominarla, spostarla, copiarla o eliminarla.",
            "**Con i ritornelli** mostra la griglia breve, con i suoi segni; **Ogni battuta** la mostra nell’ordine in cui si suona.",
          ],
        },
        {
          type: "steps",
          title: "Un ritmo o una frase",
          items: [
            "In **Griglia**, tocca una battuta, poi **Ritmo**: scegli uno dei **Ritmi comuni**, o costruiscine uno con le figure.",
            "Per un riff o poche note in fila, tocca **Frase**: di’ chi la suona e quante battute dura, poi scrivi le note. Sul telefono c’è un piccolo pianoforte; su uno schermo più grande si scrive sul pentagramma.",
            "La band li legge sopra le battute. Ognuno può spegnerli in **Le mie impostazioni**, con **Frasi e ritmo**.",
          ],
        },
        {
          type: "list",
          title: "I controlli dell’editor",
          items: [
            "**Sistema il formato** compare quando nomi delle sezioni o accordi si possono sistemare; lo fa anche il salvataggio.",
            "L’editor avvisa quando gli accordi suonano in una tonalità diversa da quella del brano, con un pulsante per trasportarli, e quali accordi sono sulle parole ma non nella griglia. Se il brano non ha una tonalità e gli accordi sono chiari, chiede, per esempio, “Sembra in G. La usi come tonalità?”: **Usala** la imposta, **Non ora** la lascia vuota.",
          ],
        },
        { type: "p", text: "**Anteprima** mostra come si leggerà il brano mentre scrivi: al posto dell’editor, o accanto su uno schermo largo. Tocca **Salva** quando hai finito: la band riceve una notifica push che gli accordi sono cambiati. La freccia in alto annulla l’ultimo passo." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica gli accordi della band per tutti." },
            { role: "member", text: "Propone una correzione degli accordi con **Suggerisci una modifica** (vedi [[suggest-a-change-to-a-song]]), o modifica una copia in **I miei brani** (vedi [[my-songs]])." },
          ],
        },
      ],
    },
    // ───────────────────────────── Voice parts ─────────────────────────────
    {
      id: "voice-parts",
      title: "Le parti vocali nel testo",
      summary: "Voce principale, seconda voce, cori, tutti insieme e parlato hanno ognuno il suo aspetto, così ogni cantante trova la sua parte.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["voci", "armonia", "cori", "seconda voce", "coro", "parlato", "voce principale", "parti", "bv", "v2", "controcanto", "backing vocals"],
      related: ["mark-voice-parts", "who-sings-what", "highlight-my-part", "lyrics-and-chords-format", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Quando un brano ha più di una voce, il testo può mostrare chi canta quali parole. Ogni parte ha il suo aspetto, fatto di una forma e di un colore, così si legge su un palco buio, al sole e anche per chi non distingue i colori.",
        },
        {
          type: "table",
          head: ["Parte", "Come appare"],
          rows: [
            ["**Voce principale**", "Testo normale. Le righe senza parte sono della voce principale."],
            ["**Seconda voce**", "Una linea colorata continua sotto le parole."],
            ["**Cori**", "Una linea colorata tratteggiata sotto le parole."],
            ["**Tutti**", "Grassetto, con una linea colorata: cantano tutti."],
            ["**Parlato**", "Una linea colorata a puntini sotto le parole."],
          ],
        },
        {
          type: "list",
          title: "Dove le vedi",
          items: [
            "Nella pagina del brano, nella schermata del brano e sul leggio a terra di un dispositivo a doppio schermo.",
            "Le parti che il brano usa sono scritte con chi canta ciascuna, per esempio “Cori · Sam, Alex”: sotto l’ultima riga nella pagina del brano, in cima alla schermata del brano. Compaiono solo se il brano ha delle parti.",
            "Anche senza campo: le parti viaggiano con la scaletta sul tuo telefono ([[live-mode-offline]]).",
            "Una nota della prova su una riga nomina la parte, per esempio “Cori · riga 3”.",
          ],
        },
        {
          type: "list",
          title: "Come si scrivono",
          items: [
            "Non devi scrivere niente: gli admin segnano le parti nell’editor degli accordi ([[mark-voice-parts]]).",
            "Nel testo, una parte è un breve segno intorno alle parole: `{v2}…{/v2}` seconda voce, `{bv}…{/bv}` cori, `{all}…{/all}` tutti, `{sp}…{/sp}` parlato. La voce principale non ha segno.",
            "Per esempio `{bv}(ooh, [Am]yeah){/bv}` è una riga di cori con un accordo su “yeah”.",
            "Una parte copre una riga intera o alcune sue parole, mai più di una riga. L’app sistema i segni quando il brano viene salvato.",
            "Le tue note e le note della prova restano sulla loro riga quando si aggiungono le parti.",
          ],
        },
        { type: "shot", id: "voice-parts-stage", caption: "Un brano con le parti vocali nella schermata del brano: la legenda in alto, la seconda voce su una linea continua e i cori su una tratteggiata." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Segna chi canta ogni riga",
      summary: "Nell’editor del brano, seleziona una riga o qualche parola e scegli Voce principale, Seconda voce, Cori, Tutti o Parlato.",
      roles: ["admin"],
      kind: "task",
      keywords: ["scelta voce", "segnare i cori", "armonia", "seconda voce", "modificare le parti", "voce", "parti vocali"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Nella pagina del brano, apri **Opzioni** (•••) e tocca **Modifica**, poi **Testo e accordi**.",
            "Seleziona le parole di una voce. Per una riga intera sul telefono, tocca la riga e poi **Segna**, sopra la tastiera; dal nome di una sezione, **Segna** prende tutta la sezione.",
            "Tocca la voce. Le parole prendono subito il suo aspetto. **Lead** toglie un segno.",
            "Tocca **Salva**.",
          ],
        },
        { type: "p", text: "Nel testo, una riga tutta tra parentesi, come “(ooh, yeah)”, sembra un coro, e una che inizia con “Tutti:” sembra cantata da tutti insieme. L’editor dice quante ne ha trovate: **Segna le parti vocali** le segna, **Non ora** lascia il testo com’è." },
        {
          type: "list",
          title: "Nomi e colori",
          items: [
            "**Dai un nome agli stili** dà a **Seconda voce**, **Cori**, **Tutto** e **Parlato** i nomi che vuoi per questo brano, per esempio “Theo e Sam”. Li vedono tutti.",
            "Dai un colore alle parole che selezioni, a un accordo o a tutti gli accordi e, in **Dai un nome agli stili**, a ogni stile.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Segna le parti per tutta la band." },
            { role: "member", text: "Vede le parti. Per chiedere una modifica usa **Suggerisci una modifica** (vedi [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Segnare chi canta: le parole selezionate, poi le cinque voci." },
      ],
    },
    {
      id: "who-sings-what",
      title: "Indica chi canta cosa",
      summary: "Dai a ogni cantante un colore, la sua parte e le righe che canta, per tutti i gig o solo per una scaletta.",
      roles: ["admin"],
      kind: "task",
      keywords: ["assegnare i cantanti", "parti vocali", "coristi", "cantante sostituto", "chi canta", "cantanti", "voci", "colori dei cantanti", "aggiungi una voce", "armonia sopra"],
      related: ["voice-parts", "highlight-my-part", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Apri la pagina del brano e tocca **Chi canta cosa**, sotto l’ultima riga del testo. Nella schermata del brano è in cima, quando il brano ha già delle parti vocali o dei cantanti.",
            "Ogni cantante ha una riga con il suo colore, per esempio “Lena P. · Lead” o “Sam O. · Cori”.",
            "Per aggiungere un cantante, tocca **Aggiungi una voce**, tocca un membro, scrivi la sua parte in **La sua parte**, per esempio “Armonia sopra”, e tocca **Aggiungi**. Un brano può avere tutte le voci che servono.",
            "Tocca un nome, poi tocca sotto il nome le parti che canta e le righe del testo che canta: ogni riga che tocchi prende il colore di quel cantante. Tocca di nuovo una riga per toglierla.",
            "In un brano aperto dalla scaletta di un gig, o nella schermata del brano, è già scelto **Solo questo gig**: **Salva** cambia solo questo gig, per esempio quando canta un sostituto. Scegli **Ogni gig** per cambiare chi canta di solito il brano.",
            "Tocca **Salva**.",
          ],
        },
        {
          type: "list",
          items: [
            "La prima volta, i cantanti vengono riempiti in base allo strumento di ogni membro: “Cori” va a Cori, “Voce principale” a Lead. Cambia quello che serve e salva.",
            "Una riga che non dai a nessuno va ai cantanti della sua parte. Le righe cantate da tutti mostrano Tutti.",
            "Per togliere un cantante, tocca la croce accanto al suo nome.",
            "Per tornare alle parti del brano in un gig, apri **Solo questo gig** e tocca **Usa le parti del brano**.",
            "Un brano che ha i suoi cantanti per quel gig lo dice sopra il testo, quando lo apri dalla scaletta del gig: **Cantanti di questo gig**.",
            "Nel testo, ogni riga mostra il nome di chi la canta nel suo colore, e ogni cantante può tenere accese solo le proprie righe ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Indica chi canta cosa, per il brano o per un solo gig." },
            { role: "member", text: "Vede i nomi nella pagina del brano e accanto a ogni riga. Non può cambiarli." },
          ],
        },
        { type: "shot", id: "who-sings-what", caption: "Chi canta cosa in un gig: Ogni gig o Solo questo gig, ogni cantante con il suo colore, e Aggiungi una voce." },
      ],
    },
    {
      id: "highlight-my-part",
      title: "Vedi solo la tua parte",
      summary: "Scegli Tutti per vedere ogni riga uguale, o La mia parte per tenere accese le tue righe e attenuare un po’ le altre, sul tuo dispositivo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["la mia parte", "tutti", "attenuare", "evidenziare", "cantante", "corista", "righe attenuate", "righe sbiadite"],
      related: ["voice-parts", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Apri un brano con le parti vocali, nella sua pagina o nella schermata del brano.",
            "**La mia parte**, sopra il testo, è attivo: le tue righe restano accese e le altre sono un po’ attenuate.",
            "La prima volta, un suggerimento dice “Le righe che non canti sono attenuate. Tocca Tutti per vederle tutte.” Tocca **Chiudi**.",
            "Per vedere tutte le righe uguali, tocca **Tutti**. Tocca **La mia parte** per attenuare di nuovo le altre.",
          ],
        },
        {
          type: "list",
          items: [
            "La tua parte viene da **Chi canta cosa**. Se lì non c’è niente, viene dal tuo strumento nella band: con “Cori” vedi evidenziati i Cori.",
            "Quando il brano dice chi canta cosa, ogni riga comincia con il nome di chi la canta, nel suo colore, sia con **Tutti** sia con **La mia parte**.",
            "Le righe che cantano tutti (**Tutti**) restano sempre accese.",
            "**Tutti** e **La mia parte** compaiono solo se canti nel brano. La scelta resta salvata su questo dispositivo e vale per tutti i brani.",
          ],
        },
      ],
    },
    {
      id: "import-chords-and-lyrics",
      title: "Importa accordi e testo in un brano",
      summary: "Incolla il testo, oppure importa un file o un link di iReal Pro: l’editor mostra cosa c’è dentro e prendi quello che vuoi.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["importare testo", "incollare testo", "chordpro", "musicxml", "griglia accordi", "importare file"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          title: "Trova e incolla il testo",
          items: [
            "In **Dettagli**, nell’editor, tocca **Cerca il testo**: si apre una ricerca web con titolo e artista già scritti. Serve segnale.",
            "Copia le parole, torna e tocca **Incolla il testo**. L’app legge gli appunti solo con quel tocco.",
            "Controlla l’anteprima, poi tocca **Usa questo testo**. Se il brano ha già un testo, l’anteprima dice che questo lo sostituisce.",
          ],
        },
        { type: "p", text: "**Testo e accordi** ha gli stessi due pulsanti, **Cerca** e **Incolla**, per il testo con i suoi accordi." },
        {
          type: "steps",
          title: "Importa un file o un link",
          items: [
            "In **Testo e accordi**, tocca **Importa**. In **Dettagli** il pulsante è **Importa gli accordi**, e in **Griglia**, se non c’è ancora una griglia, **Importa una griglia**.",
            "**Scegli un file**: MusicXML, ChordPro, testo, un PDF o una foto. Oppure incolla gli accordi sopra le parole, o un link di iReal Pro, e tocca **Leggi**.",
            "**Cosa c’è dentro** elenca quello che è stato trovato, ognuno con il suo interruttore: testo e accordi, griglia, spartito, registrazione. Ognuno dice se sostituisce quello che il brano ha già o se lo tiene.",
            "Tocca **Aggiungi**, poi **Salva**.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Quando incolli, le righe vuote separano le sezioni; gli accordi sopra le parole o tra [parentesi quadre] restano con loro. Le parole senza nomi di sezione vengono divise in strofe, pre-ritornelli e ritornelli.",
            "Quello che la pagina ha lasciato attorno alle parole (crediti, link, pulsanti) viene tolto, e l’anteprima dice cosa.",
            "Un file .lrc ha anche il minuto di ogni riga, per una registrazione: importalo da **Testo e accordi**. Le righe si illuminano allora da sole. I tempi hanno bisogno del BPM del brano: se manca, l’app lo chiede.",
            "Da iReal Pro sul tuo dispositivo: Condividi › Esporta › MusicXML, salvalo in File, poi **Scegli un file**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Solo la tua band vede testi e griglie importati. Importa solo ciò che hai il diritto di usare." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Importa in qualsiasi brano della band." },
            { role: "member", text: "Importa nei brani di **I miei brani**. Per un brano della band usa **Suggerisci una modifica** (vedi [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "import-from-ireal-pro",
      title: "Importa una griglia accordi da iReal Pro",
      summary: "Cerca il tuo brano sul forum di iReal Pro e porta in BandWith accordi, forma, tonalità e tempo di un brano o di una playlist.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ireal", "ireal pro", "irealb", "griglia accordi", "playlist", "forum"],
      related: ["import-chords-and-lyrics", "read-a-song", "chord-editor"],
      body: [
        {
          type: "steps",
          title: "In un brano",
          items: [
            "Nell’editor del brano, apri **Importa gli accordi** in **Dettagli**, poi **Cercalo nel forum di iReal Pro**.",
            "Controlla il titolo e tocca **Cerca nel forum di iReal Pro**. Il forum si apre su quella ricerca: tocca un brano e i suoi accordi arrivano subito.",
            "Controlla **Cosa c’è dentro**, tocca **Aggiungi**, poi **Salva**.",
          ],
        },
        {
          type: "steps",
          title: "Più brani insieme",
          items: [
            "In **Aggiungi brano**, tocca **Più brani da iReal Pro** e cerca nel forum.",
            "Una playlist si apre con tutto il suo elenco. I brani con il nome che hai cercato arrivano già spuntati: spuntane altri, o scrivi in **Cerca un brano** per accorciare un elenco lungo.",
            "Tocca il pulsante in basso: dice quanti brani entrano.",
          ],
        },
        { type: "p", text: "In tutti e due i posti puoi anche incollare un link irealb:// in **Link di iReal Pro**." },
        { type: "p", text: "Cosa arriva: gli accordi e la forma (sezioni, battute, ripetizioni), con tonalità, stile, tempo e tempo in chiave. Né melodia né testo." },
        { type: "note", tone: "tip", text: "Se il browser blocca la finestra del forum, consenti i pop-up per BandWith e riprova." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Il forum si apre in una finestra accanto all’app. Trascina il link di un brano sul riquadro, oppure copialo e tocca **Incolla link**." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Apri uno spartito MusicXML da un’altra app",
      summary: "Manda un file MusicXML a BandWith e collega la sua griglia accordi a un brano.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["apri in", "condividi", "musicxml", "file ricevuto", "collegare la griglia"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "In un’altra app (per esempio iReal Pro o File), condividi o apri un file MusicXML con BandWith.",
            "BandWith apre il foglio **File ricevuto**. Gli admin vedono **Collega la griglia accordi**; i membri vedono **Suggerisci la griglia accordi**.",
            "Scegli il brano a cui appartiene. Usa **Cerca un brano** per cercarlo. Se il brano ha già una griglia, l’app avvisa che verrà sostituita.",
            "Tocca **Apri gli accordi** per controllarla, oppure **Fatto**.",
          ],
        },
        {
          type: "list",
          items: [
            "Per un brano nuovo, aggiungi prima il brano. Poi, nel suo editor, tocca **Importa gli accordi** in **Dettagli**: il file è lì, con il suo nome e **Aperto con BandWith**. Toccalo, guarda **Cosa c’è dentro**, tocca **Aggiungi** e poi **Salva**.",
            "Tocca **Scarta il file** se non ti serve.",
            "Uno spartito con il testo ma senza sigle degli accordi non dà una griglia; per usare il testo, importa il file in **Testo e accordi** (vedi [[import-chords-and-lyrics]]).",
            "Se i tuoi brani non si caricano, il foglio dice “Impossibile caricare i tuoi brani” con **Riprova**. Non ti dice mai che il repertorio è vuoto quando semplicemente non è riuscito a leggerlo.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "La griglia viene collegata subito al brano della band." },
            { role: "member", text: "La griglia arriva all’admin come suggerimento. Il brano della band non cambia finché non lo accetta." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Non disponibile: ricevere file da altre app funziona nelle app per telefono e tablet." },
          ],
        },
      ],
    },
    {
      id: "import-a-song-list",
      title: "Importa una lista di brani",
      summary: "Aggiungi tanti brani in una volta da un file CSV o di testo, oppure scegli i brani dalla nostra lista mentre scrivi.",
      roles: ["admin"],
      kind: "task",
      keywords: ["csv", "excel", "foglio di calcolo", "importazione in blocco", "txt", "numbers", "google sheets", "suggerimenti", "elimina brani", "eliminazione multipla", "annulla importazione"],
      related: ["add-a-song", "repertoire-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Opzioni** (•••) in alto, poi **Importa lista brani**. Con la libreria vuota puoi anche toccare **Importa lista (CSV/TXT)**.",
            "Scegli un file .csv, .tsv o .txt, fino a 2 MB.",
            "Un’anteprima elenca i brani trovati, tutti spuntati. Sopra c’è quante righe sono state escluse (lettere singole, intestazioni come “Set 1”; le righe vuote non si contano) e quanti brani sono già nella tua libreria. Togli la spunta a quelli che non vuoi, poi tocca **Aggiungi** (mostra quanti brani sono spuntati). **Annulla** non aggiunge nulla. Se l’aggiunta non va a buon fine, l’anteprima resta con le tue spunte, dice che non è riuscita a importare e offre **Riprova**. **Riprova** non aggiunge mai due volte gli stessi brani.",
            "Ci hai ripensato? Tocca **Annulla** sulla riga che conferma l’importazione: toglie i brani appena aggiunti.",
          ],
        },
        {
          type: "list",
          title: "Com’è fatto il file",
          items: [
            "Un foglio di calcolo salvato come CSV (Excel, Numbers, Google Sheets) con una riga di intestazione. Colonne lette: title (o song, name, track), artist (o band, performer), key, bpm (o tempo), duration (o length, time; m:ss o secondi) e genre.",
            "Un semplice elenco scritto in Note: un brano per riga, come “Titolo - Artista”, “Titolo – Artista”, “Titolo, Artista” o solo “Titolo”. Righe numerate, elenchi puntati e righe vuote vanno bene. Una riga non viene mai divisa in parole.",
            "Fino a 2000 brani per file.",
          ],
        },
        {
          type: "p",
          text: "Un brano già in libreria viene escluso: stesso titolo e artista, oppure stesso titolo se la riga non ha l’artista. Se quasi ogni riga è una sola parola, l’anteprima avvisa che il testo potrebbe essere spezzato su più righe. I brani importati vengono aggiunti come **In studio**, così la band può controllarli; attiva **Pronti da suonare** nell’anteprima per aggiungerli come **Pronto**.",
        },
        {
          type: "steps",
          title: "Scegliere dalla nostra lista di brani",
          items: [
            "In **Aggiungi brano**, scrivi qualche lettera del titolo o dell’artista: sotto il campo compaiono i brani del nostro elenco.",
            "Toccane uno per compilare titolo, artista, genere e durata. Nella libreria non entra nulla finché non aggiungi il brano.",
          ],
        },
        {
          type: "steps",
          title: "Eliminare tanti brani insieme",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Opzioni** (•••), poi **Elimina brani**.",
            "Spunta i brani, oppure tocca **Seleziona tutti**. Poi tocca **Elimina** (mostra quanti brani sono spuntati) e conferma. Se ne vanno anche registrazioni e file, e non si può tornare indietro.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Importare una lista di brani è riservato agli admin: finisce direttamente nella libreria della band. I membri suggeriscono i brani uno alla volta e un admin li rivede uno per uno.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vede **Importa lista brani** ed **Elimina brani**." },
            { role: "member", text: "Li vede solo in **I miei brani**, per una lista propria." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Ascolta una registrazione, apri uno spartito o un link",
      summary: "Suonare un brano sulla sua pagina, con il conteggio e l’evidenziazione che si muove, e aprire i suoi file.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["riprodurre", "audio", "mini player", "registrazione", "spotify", "youtube", "spartito pdf"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Apri il brano e tocca la pagina: **Suona** è in basso. Sul telefono, il pulsante rotondo sulla riga di un brano lo fa partire dalla lista.",
            "Il conteggio mostra come si conta, poi il brano parte: la riga e l’accordo che si suonano si accendono e la pagina scorre con loro. **Evidenziazione mobile** in **Le mie impostazioni** lo spegne.",
            "Per partire da un altro punto, tieni premuta una riga o una battuta, oppure tocca **Opzioni**, **Altro**, **Suona da un punto**.",
            "**Pausa** è in basso a destra delle parole. Un tocco sulla pagina mostra o nasconde solo il menu: lì c’è **Stop**, che torna all’inizio.",
          ],
        },
        {
          type: "list",
          title: "Cosa senti",
          items: [
            "Con più di una sorgente, **Ascolto** nel menu passa dall’una all’altra: **Registrazione**, **Base**, **YouTube**, **Spotify** o **Senza audio**.",
            "**Senza audio** segue i BPM, con il conteggio. Il video YouTube e Spotify suonano nel loro lettore; l’evidenziazione non li segue.",
            "Un link di condivisione Dropbox suona come un file caricato, e così uno di Google Drive nelle app per telefono e tablet, non in un browser. Un link OneDrive potrebbe non suonare, e l’app dice come condividerlo.",
            "Per ascoltare la registrazione senza internet, tocca **Salva sul dispositivo** in **Opzioni**, **File**, o **Scarica l’audio** su una scaletta per tutti i suoi brani.",
          ],
        },
        { type: "p", text: "In **Opzioni**, **File**, un link YouTube, Spotify o agli accordi si apre dentro l’app su telefono e tablet, e in una nuova scheda sul computer. La musica resta con la sua pagina: se vai altrove nell’app si ferma, e per qualche secondo c’è **Riprendi**. Continua con il telefono bloccato o con un’altra app davanti." },
        { type: "note", tone: "tip", text: "Se non si apre niente, l’app dice che non è riuscita ad aprire il brano e di controllare la registrazione o i link. Se un link non funziona nel lettore, **Apri il link** lo apre altrove." },
      ],
    },
    {
      id: "my-notes-and-files",
      title: "Le mie note e i miei file su un brano",
      summary: "Aggiungi note private su un brano, una riga, una parola o un accordo, e tieni i tuoi file, che non vede nessun altro.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["note personali", "note private", "le mie note", "annotazioni", "i miei file", "registrazione personale"],
      related: ["read-a-song", "stage-mode", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "note",
          tone: "privacy",
          text: "Le tue note e i tuoi file sono solo tuoi: nessun altro della band li vede, admin compresi. Per gli altri il brano della band non cambia.",
        },
        {
          type: "steps",
          title: "Aggiungere una nota",
          items: [
            "Apri la pagina del brano o la schermata del brano. Tieni premuta una riga, o una battuta della griglia, per mezzo secondo, poi tocca **Nota per me**.",
            "Oppure tocca **Aggiungi nota**: è in **Le mie impostazioni**, nel menu del brano (nella schermata del brano il pulsante è **Nota**). **Le mie note** si accendono da sole; la prima volta un foglio spiega cosa sono: tocca **Continua**.",
            "Una barra in fondo allo schermo dice **Tocca la riga dove vuoi la nota**: tocca la riga che vuoi, oppure **Tutto il brano** per una nota su tutto il brano. **Annulla** per uscire.",
            "Mentre guidi un brano, tenere premuta una riga chiede invece di spostare la band: tocca **Opzioni**, poi **Nota**.",
            "Lo stesso menu copia le parole: **Copia la riga** o **Copia tutto il testo** (con Le mie note attive, tenere premuta una riga apre questo menu invece di selezionare il testo).",
            "Per una riga, scegli a cosa si riferisce la nota: **Tutta la riga**, una delle sue parole o uno dei suoi accordi.",
            "Scrivi in **La mia nota** e tocca **Salva nota**.",
            "**Nota salvata su «…»** ti dice dove è andata.",
          ],
        },
        {
          type: "list",
          items: [
            "Le tue note compaiono evidenziate sotto la loro riga. Le note su tutto il brano compaiono sopra il testo.",
            "Tocca una nota per cambiarla o tocca **Elimina nota**: sparisce subito, con **Nota eliminata** e **Annulla** per 10 secondi. Chiudere una nota con parole cambiate chiede prima “Salvare le modifiche?”.",
            "Mentre scegli la riga per una nuova nota, Indietro (o Esc) annulla solo la scelta: il testo resta aperto.",
            "Una nota resta sulla sua riga anche quando un admin modifica gli accordi o sposta le sezioni. Se la sua riga non c’è più nel brano, passa in cima, così non si perde.",
            "Disattiva **Le mie note** per nasconderle, per esempio sul palco. L’interruttore resta salvato su questo dispositivo.",
          ],
        },
        {
          type: "steps",
          title: "Aggiungere un tuo file",
          items: [
            "Con **Le mie note** attivo, tocca **Aggiungi file** e scegli una registrazione o uno spartito.",
            "Compare come chip sotto la barra. Toccalo per aprirlo; tocca la sua X e conferma per toglierlo.",
          ],
        },
        {
          type: "p",
          text: "Per condividere una nota con la band, tocca **Suggerisci alla band** nel foglio della nota. Arriva all’admin come suggerimento, insieme alla riga su cui era.",
        },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "Nella schermata del brano la barra mostra **Nota** e un’icona per **Aggiungi file**, così sta su una riga sopra il testo." }],
        },
      ],
    },
    {
      id: "my-pencil",
      title: "Scrivere su un brano con la mia matita",
      summary: "Segna un respiro, una nota tenuta, una parola da ricordare o disegna a mano sulle parole o sulla griglia: per te, oppure, se sei admin, per tutta la band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["matita", "scrivere sul brano", "evidenziare", "evidenziatore", "respiro", "disegnare", "annotazioni", "i miei segni", "gomma", "segni della band", "per la band"],
      related: ["read-a-song", "my-notes-and-files", "chord-editor"],
      body: [
        { type: "note", tone: "privacy", text: "Quello che scrivi per te resta tuo: nessun altro nella band lo vede, admin compresi. Un admin può anche scrivere **Per la band**: quei segni li vedono tutti, in blu, e li cambiano solo gli admin." },
        {
          type: "steps",
          items: [
            "Nella pagina del brano, tocca **La mia matita** in alto. Se il brano sta suonando, si ferma.",
            "Scegli uno strumento in fondo allo schermo, poi tocca una parola o una battuta. Con **Evid.**, **Cerchio**, **Cresce** e **Cala** puoi anche trascinare su più parole o battute.",
            "**Testo** scrive una o due parole dove tocchi; trascinale per spostarle. **Disegna** disegna con un dito, e due dita muovono la pagina.",
            "**Gomma** cancella: tocca un segno, o trascina su più segni. **Annulla** torna indietro di un passo.",
            "Admin: sotto la riga di aiuto scegli **Per la band** (blu) o **Solo per me** (rosa). Si apre su **Per la band**. **Gomma** e **Annulla** toccano solo i segni scelti.",
            "Tocca **Fatto** per posare la matita.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "L’evidenziatore è **Giallo**, **Blu** o **Viola**. **Respiro** c’è se canti; tutti gli altri hanno **Stop** al suo posto.",
            "Quando un admin corregge le parole, i tuoi segni restano sulle loro. Se una parola o una battuta non c’è più, la matita dice quanti segni aveva, con **Cancella**.",
            "I tuoi segni sono nel tuo account: li ritrovi sugli altri tuoi dispositivi, anche senza segnale. Mentre suoni li leggi; spegnendo **Le mie note** si nascondono.",
            "Quello che ha scritto la band è in blu, con una riga blu sotto l’evidenziatore. Ci scrivi sopra i tuoi, e non puoi spostarlo né cancellarlo. **Segni della band** in **Le mie impostazioni** lo nasconde.",
            "Hai altro da dire? Un testo più lungo continua in una nota: vedi [[my-notes-and-files]].",
            "La matita scrive anche sulle pagine di un PDF o di foto: prima tocca **Spartito**. Un segno resta sulla sua pagina, anche se un admin cambia l’ordine. Se la pagina viene tolta, la matita dice quanti segni c’erano.",
          ],
        },
      ],
    },
    {
      id: "score-pages",
      title: "Le pagine di uno spartito, e pagine che seguono il brano",
      summary: "Aggiungi un PDF o delle foto e metti in ordine le pagine. Se il brano ha anche il testo o la griglia in BandWith, le pagine possono muoversi con lui.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "spartito", "pagine", "foto", "ordine delle pagine", "segui la musica", "girare pagina", "ruotare"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording"],
      body: [
        {
          type: "steps",
          title: "Aggiungere le pagine",
          items: [
            "Nella pagina del brano, apri **Opzioni** (•••) e tocca **Modifica**, poi **Dettagli**. Sotto **File**, tocca **Spartito** e scegli un PDF o delle foto, fino a 20 MB ciascuno.",
            "**Aggiungi pagine**, in fondo alla riga, ne aggiunge altre: fino a 40 per brano.",
            "Tocca una pagina per **Ruota a destra**, **Sposta prima**, **Sposta dopo** o **Togli pagina**. Una foto ha anche **Carta più bianca**, che toglie le ombre; **Foto com’era** torna indietro.",
            "Per cambiare l’ordine, tieni premuta una pagina e trascinala al suo posto nuovo.",
            "Tocca **Salva**.",
          ],
        },
        {
          type: "steps",
          title: "Farle seguire il brano",
          items: [
            "Controlla che il brano abbia il testo o la griglia in BandWith, con le sezioni: sono loro a muovere le pagine. Con solo un PDF o delle foto **Segui la musica** non c’è: le pagine restano ferme e le scorri tu. **Aggiungi testo e accordi**, sotto le pagine, è la strada per metterli.",
            "Sotto le pagine, tocca **Segui la musica**: si apre **Dove inizia ogni parte**.",
            "Tocca la pagina nel punto in cui inizia la parte indicata. Poi ti chiede la successiva.",
            "Una parte che torna si legge nello stesso punto. Tocca la pagina solo se è scritta di nuovo.",
            "Tocca **Fatto**, poi **Salva**.",
          ],
        },
        {
          type: "list",
          title: "Mentre leggi",
          items: [
            "Quando tocchi **Suona** nella pagina del brano, la parte che suona si illumina e la pagina si sposta lì.",
            "Con due dita ingrandisci le pagine.",
            "“Queste pagine restano ferme mentre suona.” vuol dire che nessuno ha mostrato dove iniziano le parti: gli admin hanno accanto **Mostra dove inizia ogni parte**.",
            "Le pagine che restano ferme si scorrono con un dito. Anche un pedale o una tastiera (frecce, Pag su, Pag giù) le volta; dopo l’ultima, si passa al brano successivo. Mentre il brano suona, chi guida tiene premuto il pedale per cambiare brano.",
            "Per un PDF, **Apri PDF** apre il file fuori dalla pagina.",
          ],
        },
        { type: "p", text: "Gli admin lo fanno per la band. Su un brano tuo, in [[my-songs]], lo fai per te." },
      ],
    },

    // ───────────────────────────── Suggestions ─────────────────────────────
    {
      id: "suggest-a-song",
      title: "Suggerisci un nuovo brano",
      summary: "Suggerisci un brano per il repertorio; un admin lo approva o lo rifiuta.",
      roles: ["member"],
      kind: "task",
      keywords: ["proporre brano", "suggerire brano", "richiesta brano", "idea per un nuovo brano"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Suggerisci**.",
            "Scrivi il **Titolo del brano \\*** (l’unico campo obbligatorio) e l’**Artista originale**. Per farlo ascoltare alla band, incolla un link in **Link (YouTube, Spotify o una registrazione)**.",
            "Tocca **Suggerisci**. Il foglio si chiude e si apre la pagina del brano.",
          ],
        },
        {
          type: "list",
          title: "Cosa succede dopo",
          items: [
            "Il brano compare nel Repertorio con l’etichetta **Suggerito**, per tutti nella band.",
            "Gli admin della band ricevono una push: “Brano suggerito · …”. Più brani suggeriti nello stesso minuto mandano una sola push.",
            "Quando un admin lo approva, passa a **In studio** e ricevi una push. Se viene rifiutato, il brano e i suoi file vengono eliminati e ricevi una push con il motivo dell’admin, se l’ha scritto.",
          ],
        },
        {
          type: "p",
          text: "Il foglio lo dice: “Gli admin vedono il tuo suggerimento e lo aggiungono ai brani della band.” Per un brano già in libreria, manda testo, accordi o una nuova tonalità con [[suggest-a-change-to-a-song]].",
        },
      ],
    },
    {
      id: "suggest-a-change-to-a-song",
      title: "Suggerisci una modifica a un brano",
      summary: "Manda all’admin una correzione al testo o agli accordi, una nuova tonalità, un nuovo tempo o una nuova durata, oppure una nota per tutta la band.",
      roles: ["member"],
      kind: "task",
      keywords: ["correzione", "correggere testo", "correggere accordi", "nota per la band", "proporre modifica"],
      related: ["my-song-suggestions", "review-song-suggestions", "my-notes-and-files"],
      body: [
        {
          type: "steps",
          items: [
            "Nel repertorio, tocca il brano, apri il menu, poi **Opzioni** e **Suggerisci una modifica**. Il brano si apre nell’editor com’è adesso, con **Il tuo suggerimento** sotto il titolo.",
            "In **Testo e accordi**, tocca una parola, poi **Accordo**, e scegli l’accordo. Lì si cambiano anche le parole e le parti del brano, come in [[chord-editor]].",
            "In **Griglia**, cambia le battute. Un suggerimento può cambiare la griglia della band, non toglierla.",
            "In **Dettagli**, imposta **Tonalità**, **BPM** o **Durata** nuovi. Ci sono anche la **Nota per tutta la band** e, se può aiutare, un **Messaggio per gli admin (facoltativo)**.",
            "Tocca **Invia agli admin** (**Invia** sul telefono). L’app dice “Inviato. Il brano della band cambia quando gli admin lo accettano.”",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Il brano della band resta uguale per tutti finché l’admin non accetta il tuo suggerimento.",
        },
        {
          type: "p",
          text: "Chi canta ogni riga qui si legge soltanto: “Per cambiare chi canta una riga, scrivilo nel messaggio per gli admin.” Nemmeno registrazioni, pagine dello spartito e colori possono far parte di un suggerimento.",
        },
        {
          type: "p",
          text: "Se esci senza inviare, l’app tiene una bozza su questo dispositivo: “Bozza conservata. Non ancora inviata.” La ritrovi la prossima volta che suggerisci una modifica a quel brano, con **Scarta** per buttarla. Scartata per sbaglio? **Rimetti** resta lì finché non esci dall’editor. Se intanto la band ha cambiato il brano, l’app lo dice: inviata così, la tua versione prende il posto di quella nuova.",
        },
        {
          type: "p",
          text: "Puoi partire anche da una delle tue note: aprila e tocca **Suggerisci alla band**. La nota viene inviata insieme alla riga su cui era.",
        },
        {
          type: "p",
          text: "Testo e griglia arrivano come un solo suggerimento; tonalità, tempo e durata nuovi come un altro; la nota a parte. Gli admin ricevono una push che prende il nome dal tipo: “Correzione al testo · …”, “Correzione agli accordi · …” o “Nota per la band · …”.",
        },
      ],
    },
    {
      id: "my-song-suggestions",
      title: "Segui o ritira i tuoi suggerimenti",
      summary: "Vedi quali suggerimenti sono in attesa, quali sono stati accettati, e ritirane uno.",
      roles: ["member"],
      kind: "task",
      keywords: ["i miei suggerimenti", "ritirare", "stato del suggerimento", "in attesa"],
      related: ["suggest-a-song", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **I miei suggerimenti**. La sua riga dice quanti aspettano l’admin. Lo dice anche la pagina del brano, con **Il tuo suggerimento è in attesa**: toccalo per aprire il suggerimento.",
            "**In attesa** elenca quelli ancora aperti; **Rivisti** elenca gli altri con il loro esito.",
            "Toccane uno per vederlo. **Modifiche**, **Prima** e **Dopo** mostrano la differenza; uno già rivisto mostra il motivo dell’admin, se l’ha scritto.",
            "Per ritirare un suggerimento in attesa, tocca **Ritira il suggerimento**, poi di nuovo **Ritira il suggerimento** per confermare, oppure **Tienilo**. Torni dov’eri, e il suggerimento resta in **Rivisti** come **Ritirato**.",
          ],
        },
        {
          type: "table",
          head: ["Etichetta", "Significato"],
          rows: [
            ["**In attesa**", "Non ancora rivisto."],
            ["**Accettato**", "Applicato così come l’hai inviato."],
            ["**Accettato con modifiche**", "L’admin l’ha applicato con qualche ritocco suo."],
            ["**Non accettato**", "Rifiutato."],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Ritirando il suggerimento di un nuovo brano elimini il brano e i file che hai allegato. Gli admin non lo vedono più.",
        },
      ],
    },
    {
      id: "review-song-suggestions",
      title: "Rivedi i suggerimenti dei membri",
      summary: "Accetta, accetta con modifiche o rifiuta quello che suggeriscono i membri, con un motivo se vuoi.",
      roles: ["admin"],
      kind: "task",
      keywords: ["rivedere", "approvare", "rifiutare", "suggerimenti dei membri", "moderare"],
      related: ["suggest-a-change-to-a-song", "suggest-a-song", "edit-or-delete-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Suggerimenti dei membri** (mostra “… da rivedere”). Puoi anche toccare la push che hai ricevuto.",
            "In **In attesa**, tocca un suggerimento. Mostra chi l’ha proposto e quando, con il suo messaggio.",
            "Guarda **Modifiche**: il brano come si legge, con le novità evidenziate e ciò che va via barrato, e le battute che cambiano nella griglia. **Prima** e **Dopo** mostrano ogni versione intera. Per un nuovo brano, un elenco mostra cosa contiene, da controllare prima di decidere: **Testo**, **Griglia accordi** e **Spartito** si aprono con **Apri**, e **Registrazione** si ascolta con **Riproduci 2:58** (la sua durata).",
            "Se vuoi, scrivi un **Motivo (facoltativo, lo vedrà …)**.",
            "Tocca **Accetta**, **Accetta con modifiche** o **Rifiuta**. L’app dice cosa è successo (“Accettato. Ora ce l’ha tutta la band.”) e ti riporta dov’eri.",
          ],
        },
        {
          type: "table",
          head: ["Pulsante", "Cosa succede"],
          rows: [
            ["**Accetta**", "La modifica viene applicata al brano della band. Un nuovo brano passa a In studio."],
            ["**Accetta con modifiche**", "Il suggerimento si apre nell’editor del brano: correggi parole, accordi o griglia, poi tocca **Accetta con queste modifiche** (**Accetta** sul telefono); se tocchi **Indietro** con delle modifiche, ti chiede **Tenere le tue modifiche?**, con **Tieni** e **Scarta**. Una nota si apre come testo. Per un nuovo brano si apre il foglio **Info sul brano**: cambia quello che ti serve e tocca **Salva**, e il brano viene accettato come l’hai modificato."],
            ["**Rifiuta**", "Non cambia nulla. Un nuovo brano suggerito viene eliminato, con i suoi file."],
          ],
        },
        {
          type: "list",
          items: [
            "Il membro riceve una push con l’esito e il tuo motivo.",
            "Se il brano è cambiato dopo il suggerimento, la schermata avvisa che stai confrontando con la sua versione attuale. Se qualcuno ha salvato il brano dopo che hai aperto il suggerimento, accettando una modifica al testo o agli accordi non si accetta niente: **Il brano è cambiato nel frattempo** mostra le due versioni. Tocca **Tienilo** (il suggerimento resta in attesa) o **Usa il suggerimento** (**Usa la tua versione** se stavi accettando con modifiche). Se la band ha cambiato la griglia dopo l’invio del suggerimento, **Accetta** apre prima **La griglia della band è cambiata**, con la stessa scelta: usando il suggerimento si sostituisce tutta la griglia.",
            "Una nota per la band viene aggiunta alle note del brano. Una nuova tonalità, un nuovo tempo o una nuova durata mostrano i valori, e **Accetta** li imposta sul brano. Per un nuovo tempo su un brano con una mappa del tempo o una registrazione, il pulsante è **Applica in Info sul brano** e la riga sopra dice perché: apre **Info sul brano** con i nuovi valori, da controllare, e salvando lì il suggerimento è accettato.",
            "Le righe con i tempi li mantengono quando accetti le parole nuove; se qualcuna va toccata di nuovo, l’app dice quali, da fare in **Traccia**. Chi canta ogni riga resta come l’ha la band. Con la versione di un brano fatta da un membro, una riga cambiata può perdere il suo cantante: la schermata lo dice prima che tu accetti.",
            "Un suggerimento che contiene una griglia sostituisce anche quella del brano.",
            "I suggerimenti rivisti restano in **Rivisti**. Un elenco lungo mostra prima i più recenti: tocca **Carica suggerimenti precedenti** in fondo per vedere gli altri.",
            "Mentre l’elenco si carica, lo dice. Se non si carica, dice “Impossibile caricare i suggerimenti” con **Riprova**, mai che non c’è nulla da rivedere.",
            "Un brano che un membro propone di studiare apre **Chiedi di studiarlo**, già compilato: **Invia** oppure **Non ora**. Vedi [[stage-mode]].",
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "I suggerimenti si aprono nel secondo pannello, accanto al Repertorio." },
          ],
        },
        { type: "shot", id: "music-suggestions", caption: "Una correzione al testo con Modifiche, Prima e Dopo, e i pulsanti per decidere." },
      ],
    },

    // ───────────────────────────── Setlists ─────────────────────────────
    {
      id: "build-a-setlist",
      title: "Prepara una scaletta",
      summary: "Crea una scaletta nel Repertorio, aggiungi i brani a ogni set, mettili in ordine e salva.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nuova scaletta", "creare scaletta", "setlist", "ordine dei brani", "playlist"],
      related: ["setlists-and-sets", "setlist-key", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist", "music-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, tocca **Scalette**, poi **Nuova scaletta**.",
            "Scrivi un **Nome scaletta \\***, per esempio Serata jazz primo set, e tocca **Crea scaletta**.",
            "La nuova scaletta si apre, con la scelta dei brani in primo piano.",
            "Cerca, o tocca il chip di un genere per filtrare, spunta i brani, poi tocca **Aggiungi**. Per aggiungerne altri dopo, apri la scaletta, tocca **Modifica**, poi **Aggiungi brani**. Per un solo brano, la via breve è dalla sua pagina: **Opzioni**, **Altro**, **Aggiungi a una scaletta**. Va in fondo all’ultimo set.",
            "Per un secondo set, tocca **Nuovo set**: viene creato il Set 2 e si apre **Aggiungi brani** per quel set. Da lì ogni set ha il suo **Aggiungi brani al Set …** sotto i suoi brani.",
            "Per spostare un brano, tienilo premuto e trascinalo all’interno del suo set. Per spostarlo in un altro set, tocca :move: sulla sua riga e scegli il set. Tocca la X su una riga per toglierlo.",
            "Se vuoi, cambia il **Nome scaletta** in alto.",
            "Tocca **Salva**: è spento finché non cambia qualcosa. Poi la scaletta si apre nella sua pagina, con **Suona**.",
          ],
        },
        {
          type: "list",
          title: "Cosa mostra l’editor",
          items: [
            "**Ordine scaletta (… brani)** con la durata **Totale**.",
            "Con più di un set, ogni set è un blocco: **Set 1**, **Set 2**… con i suoi brani e la durata, e il suo **Aggiungi brani al Set …**.",
            "Il pulsante ••• di un set (**Opzioni Set …**) ha **Sposta il set su**, **Sposta il set giù** e **Rimuovi set**. Rimuovere un set toglie i suoi brani dalla scaletta; restano nella libreria.",
            "Quanti brani non hanno una durata: aggiungila con Modifica per avere un totale esatto.",
          ],
        },
        {
          type: "p",
          text: "Dopo il salvataggio, i membri attivi della band ricevono una sola push con cosa è cambiato, per esempio “Scaletta aggiornata · Rooftop set” e “Leo M.: 2 brani spostati, 1 aggiunto.” Un cambio di nome viene segnalato solo quando nessun brano è cambiato.",
        },
        { type: "p", text: "Per provarla tutta, apri la scaletta e tocca **Suona la scaletta**: si apre la pagina di ogni brano, uno dopo l’altro, e il brano dopo parte da solo. Nelle **Opzioni** della scaletta, **Il prossimo brano parte da solo** lo spegne, solo per quella scaletta. Un brano con la base ha anche una scelta sua: la freccia accanto alla tonalità dice che il brano dopo parte da solo, la pausa che aspetta te. Oppure tocca un brano: la sua pagina si apre con il brano prima e quello dopo in basso, e uno scorrimento cambia brano. Può farlo chiunque nella band (vedi [[read-a-song]])." },
        { type: "p", text: "Puoi anche partire da bandwith.fun, con il crea scalette gratuito: lì tocca **Portala in BandWith**. Con un account nuovo, i brani sono nel tuo repertorio e la scaletta è pronta quando la band è creata. Con un account che hai già, l’app mostra **La tua scaletta è qui**: da lì la aggiungi alla tua band (devi esserne admin), oppure **Non ora** e la ritrovi in Brani e scalette." },
        {
          type: "note",
          tone: "tip",
          text: "Se esci dall’editor con modifiche non salvate, l’app chiede “Salvare le modifiche alla scaletta?” con **Salva**, **Scarta** e **Continua a modificare**.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Crea, modifica, rinomina ed elimina le scalette." },
            { role: "member", text: "Apre le scalette in sola lettura: ordine, set, tonalità e durata, **Suona la scaletta** e, in **Opzioni**, **Esporta scaletta in PDF**. Niente Modifica, niente Salva." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "La scaletta si apre nel secondo pannello, accanto all’elenco delle scalette." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "L’editor della scaletta, set per set, ciascuno con il suo Aggiungi brani." },
      ],
    },
    {
      id: "setlist-key",
      title: "Suonare un brano in un’altra tonalità in una scaletta",
      summary: "Una scaletta può avere la sua tonalità per un brano. Il brano, e le altre scalette, restano come sono.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["tonalità della scaletta", "altra tonalità", "tonalità solo qui"],
      related: ["build-a-setlist", "transpose-and-tempo", "setlists-and-sets"],
      body: [
        {
          type: "steps",
          items: [
            "Apri la scaletta, nel Repertorio o dal suo gig. La tonalità di ogni brano è in fondo alla sua riga.",
            "Tocca la tonalità. Si apre **Tonalità in questa scaletta**: − e + la spostano di un semitono alla volta.",
            "Tocca **Fatto**. La nuova tonalità è salvata per tutta la band, solo in questa scaletta. Se la cambi da un gig, il foglio dice quanti altri gig o prove in programma usano questa scaletta: prendono anche loro la tonalità.",
          ],
        },
        {
          type: "list",
          items: [
            "La riga mostra la nuova tonalità e, subito dopo, di quanti semitoni è lontana da quella del brano: **D +2**. Lo stesso nella pagina del brano, nella schermata del brano, nelle prove e nel PDF della scaletta. Aperto da questa scaletta, a un gig o in prova, il brano mostra gli accordi in quella tonalità.",
            "Per tornare alla tonalità del brano, riapri il foglio: un pulsante sotto la tonalità lo fa con un tocco.",
            "La tua tonalità (**La mia tonalità**) parte da quella in cui la scaletta suona il brano, e resta solo tua.",
            "Una registrazione e uno spartito in PDF o in foto non cambiano tonalità. Una base fino a 7 minuti la cambia con il brano una volta detto in che tonalità è il file (**Traccia**, **Audio**, **Questo file è in**); fino ad allora resta com’è anche lei. Il foglio dice cosa resta.",
          ],
        },
        { type: "note", tone: "warning", text: "**I membri vedono questa tonalità solo con BandWith 2.0 o successivo.** Un’app più vecchia mostra ancora la tonalità del brano." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Cambia la tonalità di qualsiasi brano nelle scalette della band." },
            { role: "member", text: "Vede in che tonalità si suona ogni brano. Non può cambiarla." },
          ],
        },
      ],
    },
    {
      id: "setlists-and-sets",
      title: "Scalette, set e scalette salvate",
      summary: "Come scalette, i set al loro interno e le scalette salvate si collegano ai gig.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["set", "set 1", "set 2", "modello", "scaletta salvata", "scaletta del gig", "riserve", "nome del set", "bis"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "Una scaletta è un elenco ordinato di brani della band, diviso in set (Set 1, Set 2…), per esempio prima e dopo una pausa. Un brano sta in una scaletta una volta sola." },
        {
          type: "list",
          items: [
            "I set funzionano allo stesso modo nel Repertorio, nel modulo del gig e nella panoramica del gig: ogni set è un blocco con il suo **Aggiungi brani al Set …**, e **Nuovo set** sotto l’ultimo crea il set successivo.",
            "Per spostare un brano in un altro set, tocca :move: sulla sua riga e scegli il set, oppure **Nuovo set** per dargli un set tutto suo in fondo. Anche aggiungerlo da **Aggiungi brani al Set …** di un altro set lo sposta: i brani di un altro set mostrano **Nel Set …** e, una volta spuntati, **Si sposta dal Set …**.",
            "Il pulsante ••• di un set lo sposta su o giù o lo rimuove. I set sono numerati in ordine; un set senza brani non viene salvato.",
            "Lo stesso pulsante ••• ha **Dai un nome al set**: il nome lo legge tutta la band.",
            "**Aggiungi riserve**, accanto a **Nuovo set**, crea le **Riserve**: brani per quando c’è tempo. Sono segnati con **+**, non contano nel numero dei brani né nella durata, e Play della scaletta e Live si fermano prima. Toccane uno per suonarlo; **Prossimo** ti riporta dov’eri nella scaletta.",
            "Ogni scaletta del Repertorio è una scaletta salvata. Un gig le propone sotto **Parti da una scaletta salvata** (**Sostituisci con una scaletta salvata** quando il gig ha già dei brani): prima quelle create nel Repertorio, poi **Da altri gig**.",
            "Quando carichi una scaletta salvata in un gig, il gig riceve una sua copia, con il nome del gig (per esempio “Scaletta Rooftop Session”). Se poi cambi la scaletta del gig, quella da cui l’hai caricata non cambia.",
            "Ogni scaletta di un gig compare anche nel Repertorio sotto **Scalette**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica le scalette ovunque: nel Repertorio, nel modulo del gig, nella panoramica del gig e nella schermata del brano." },
            { role: "member", text: "Legge tutte le scalette della band. Solo gli admin possono modificarle." },
          ],
        },
      ],
    },
    {
      id: "attach-a-setlist-to-a-gig",
      title: "Collega una scaletta a un gig",
      summary: "Aggiungi brani o una scaletta salvata mentre crei o modifichi un gig.",
      roles: ["admin"],
      kind: "task",
      keywords: ["assegnare scaletta", "brani del gig", "scaletta salvata", "nuovo set", "scaletta evento", "modello"],
      related: ["edit-a-gig-setlist", "setlists-and-sets", "create-a-gig"],
      body: [
        {
          type: "steps",
          items: [
            "Crea un gig (vedi [[create-a-gig]]). Per un gig che hai già, aprilo e usa invece la sua sezione **SCALETTA**, che funziona allo stesso modo.",
            "In un nuovo gig, tocca **Scaletta** sotto **Aggiungi solo se ti serve**.",
            "Per partire da una scaletta salvata, tocca **Parti da una scaletta salvata** e scegline una. Quando ci sono già dei brani, lo stesso pulsante diventa **Sostituisci con una scaletta salvata**.",
            "Per aggiungere brani, tocca **Aggiungi brani**, spuntali, poi tocca **Aggiungi**. Per un brano che non è ancora nella libreria, scrivi il titolo e tocca **Aggiungi “…” come nuovo brano**.",
            "Per un altro set, tocca **Nuovo set**: si apre **Aggiungi brani** per quel set. Ogni set ha il suo **Aggiungi brani al Set …**; il suo pulsante ••• lo sposta o lo rimuove.",
            "Salva il gig.",
          ],
        },
        {
          type: "p",
          text: "Il gig riceve una sua scaletta, con il nome del gig. Quando modifichi un gig, la sua scaletta viene aggiornata e la formazione riceve una sola push con cosa è cambiato. **Togli scaletta**, in **Modifica**, la toglie dal gig; resta in **Scalette**, con i suoi brani. Serve la connessione.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Se il gig non ha una scaletta, la sua panoramica dice **NESSUNA SCALETTA**; gli admin possono aggiungere brani direttamente lì (vedi [[edit-a-gig-setlist]]).",
        },
      ],
    },
    {
      id: "edit-a-gig-setlist",
      title: "Modifica la scaletta di un gig",
      summary: "Riordina, aggiungi e togli brani dalla panoramica del gig, senza aprire il modulo di modifica.",
      roles: ["admin"],
      kind: "task",
      keywords: ["riordinare brani", "panoramica gig", "nuovo set", "spostare brano in un altro set", "trascinare brani"],
      related: ["attach-a-setlist-to-a-gig", "music-notifications", "gig-workspace"],
      body: [
        {
          type: "steps",
          items: [
            "Apri un gig in programma. La sezione **SCALETTA** della panoramica ne mostra un’anteprima: il numero di brani accanto al titolo e i primi brani (con più set, il nome di ogni set, quanti brani ha e i suoi primi brani).",
            "Tocca **MODIFICA** accanto a **SCALETTA**. La scaletta si apre in un foglio.",
            "Per spostare un brano all’interno del suo set, tienilo premuto e trascinalo. Con la tastiera, metti il focus sulla sua maniglia e usa le frecce su e giù. Per spostarlo in un altro set, tocca :move: sulla sua riga e scegli il set.",
            "Per togliere un brano, tocca la sua X (**Rimuovi brano**).",
            "Per aggiungere brani, tocca **Aggiungi brani** sotto il set (**Aggiungi brani al Set …** quando ce n’è più di uno). Spunta i brani, poi tocca **Aggiungi**. I brani già in quel set mostrano **Nel set**; quelli di un altro set mostrano **Nel Set …** e, se li spunti, si spostano qui.",
            "Per un altro set, tocca **Nuovo set** sotto l’ultimo. Il pulsante ••• di un set ha **Sposta il set su**, **Sposta il set giù** e **Rimuovi set**.",
            "Tocca **Salva** nella barra **Modifiche non salvate**, oppure **Annulla** per scartare le modifiche.",
          ],
        },
        {
          type: "list",
          items: [
            "Non viene scritto nulla finché non tocchi **Salva**. Poi la formazione del gig (tutti quelli che non hanno rifiutato) riceve una sola push, per esempio “Scaletta aggiornata · Rooftop Session” e “Leo M.: 1 brano spostato, 1 aggiunto.”",
            "Un gig che non ha ancora una scaletta ne riceve una quando salvi, con il nome del gig.",
            "Se esci dal gig con modifiche non salvate, l’app chiede “Salvare le modifiche alla scaletta?”.",
            "**+ altri … brani** sotto l’anteprima, o **Vedi i brani** quando ci sono già tutti, apre la scaletta completa da leggere, come in **Scalette**, con **Suona la scaletta** e **Modifica** in fondo. **Opzioni** (•••) in alto ha **Nuova prova**, con gli stessi brani, ed **Esporta scaletta in PDF**. Se non hai cambiato nulla, **Fatto** torna da **Modifica** alla lettura.",
            "La panoramica non modifica mai la scaletta: lì non ci sono maniglie né X. La pagina di un preventivo non ha la sezione della scaletta; i brani di una prova si aprono con **MODIFICA** accanto al loro titolo, come **BRANI DI DOMANI**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica la scaletta dei gig della band con **MODIFICA** accanto a **SCALETTA**." },
            { role: "member", text: "Vede i primi brani nella panoramica e la scaletta completa con **+ altri … brani** o **Vedi i brani**. Lì ha **Suona la scaletta** e, in **Opzioni**, **Esporta scaletta in PDF**, ma non Modifica. Senza scaletta, il foglio dice “L’admin della band non ha ancora collegato una scaletta.”" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "web"], text: "Su uno schermo largo la pagina del gig ha una sua scheda **SCALETTA** accanto a **PANORAMICA**, **RIDER & PALCO** e **SOLDI**. Si apre da leggere, con **Suona la scaletta** e, per gli admin, **Modifica** accanto al titolo. **Modifica** apre l’editor lì stesso: trascina, togli e aggiungi brani, poi **Salva**. Se non hai cambiato nulla, **Fatto** torna indietro." }],
        },
      ],
    },
    {
      id: "export-a-setlist-pdf",
      title: "Esporta una scaletta in PDF",
      summary: "Crea un PDF di una scaletta da stampare o inviare.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "stampare scaletta", "condividere scaletta", "scaricare"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, tocca **Scalette** e apri una scaletta. Oppure aprila da un gig: **+ altri … brani** o **Vedi i brani** sotto l’anteprima o, su uno schermo largo, la scheda **SCALETTA**.",
            "Tocca **Opzioni** (•••) in alto a destra, poi **Esporta scaletta in PDF**.",
            "Su un telefono, scegli dove mandarlo nel foglio di condivisione. Sul web, il PDF viene scaricato.",
          ],
        },
        { type: "p", text: "Il PDF riporta il nome della band, il nome della scaletta e ogni brano con artista, tonalità, BPM, durata e set. Da un gig, sotto il nome della scaletta ci sono il gig e la sua data." },
        { type: "p", text: "Nel Repertorio, **Esporta scaletta in PDF** è in grigio finché la scaletta è vuota." },
      ],
    },
    {
      id: "delete-a-setlist",
      title: "Elimina una scaletta",
      summary: "Togli una scaletta; i brani restano in libreria.",
      roles: ["admin"],
      kind: "task",
      keywords: ["rimuovere scaletta", "eliminare scaletta"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, tocca **Scalette** e apri la scaletta.",
            "Tocca **Opzioni** (•••) in alto a destra, poi **Elimina scaletta**.",
            "La scaletta sparisce dalla lista e in basso compare **Annulla** per 10 secondi.",
            "Tocca **Annulla** per riaverla; dopo viene eliminata.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "I gig che usano la scaletta la perdono quando viene eliminata. I brani restano nella tua libreria. Una scaletta collegata a un gig in arrivo chiede invece prima, indicando i gig, e quell’eliminazione non si può annullare.",
        },
      ],
    },
    {
      id: "music-notifications",
      title: "Notifiche su brani e scalette",
      summary: "Chi viene avvisato di cosa quando cambiano brani, scalette e suggerimenti.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notifica", "scaletta aggiornata", "brano aggiornato", "avviso"],
      related: ["build-a-setlist", "edit-a-gig-setlist", "review-song-suggestions", "notifications-inbox"],
      body: [
        {
          type: "table",
          head: ["Modifica", "Chi viene avvisato", "Come"],
          rows: [
            ["Scaletta di un gig salvata (panoramica o modulo del gig)", "La formazione del gig, tranne chi ha salvato", "Una push: “Scaletta aggiornata · <gig>” con “2 brani spostati, 1 aggiunto”"],
            ["Scaletta salvata nel Repertorio", "I membri attivi della band, tranne chi ha salvato", "Una push: “Scaletta aggiornata · <scaletta>”, oppure che è stata rinominata"],
            ["Brano modificato (modulo o editor degli accordi)", "I membri attivi della band, tranne chi ha salvato", "Una push: “Brano aggiornato · <brano>” con i campi cambiati"],
            ["Brani nuovi nella band: aggiunti, importati o suggeriti e accettati", "I membri attivi della band, tranne chi li ha aggiunti o suggeriti", "Una sola push per tutti quelli che arrivano insieme, un paio di minuti dopo l’ultimo"],
            ["Brano suggerito o modifica suggerita", "Gli admin attivi della band", "Push"],
            ["Suggerimento rivisto", "Il membro che l’ha proposto", "Push, con il motivo"],
            ["Scaletta riordinata mentre si suona", "La formazione del gig, tranne chi ha spostato i brani", "Una push: “Scaletta aggiornata · <gig>”, come per un salvataggio dalla panoramica"],
          ],
        },
        { type: "p", text: "I testi sono scritti nella lingua dell’app di ciascuno." },
        {
          type: "p",
          text: "Un gig aperto ricarica la scaletta appena un admin la cambia, così i membri vedono il nuovo ordine senza aggiornare.",
        },
      ],
    },
    {
      id: "music-what-members-can-do",
      title: "Cosa possono fare admin, membri e sostituti con brani e scalette",
      summary: "Una tabella di chi può leggere e chi può cambiare repertorio, scalette e schermata del brano.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["permessi", "diritti dei membri", "solo admin", "sola lettura", "privacy"],
      related: ["repertoire-overview", "suggest-a-change-to-a-song", "stage-mode", "who-sees-what"],
      body: [
        {
          type: "table",
          head: ["Azione", "Admin", "Membro"],
          rows: [
            ["Leggere tutti i brani, testi, accordi e file", "Sì", "Sì"],
            ["Aggiungere un brano alla libreria", "Sì, come In studio o Pronto", "Lo suggerisce, come Suggerito"],
            ["Modificare, trasporre per la band, modificare gli accordi, eliminare un brano", "Sì", "No: suggerisce una modifica"],
            ["Importare una lista di brani", "Sì", "No"],
            ["Rivedere i suggerimenti", "Sì, tutti quelli della band", "Vede solo i propri"],
            ["Le mie note e i miei file", "Solo i propri", "Solo i propri"],
            ["Leggere le scalette ed esportarle in PDF", "Sì", "Sì"],
            ["Creare, modificare, riordinare, eliminare scalette", "Sì", "No"],
            ["Toccare Live su un gig, o In prova su una prova", "Sì, come leader", "Sì, come chi segue"],
            ["Spostare il brano corrente della band, riordinare sul palco, avviare la luce del tempo della band", "Sì", "No: scorre i brani e usa la luce del tempo solo sul proprio telefono"],
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Gli admin non vedono le note né i file dei membri. I membri vedono solo i propri suggerimenti; gli admin li vedono tutti.",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Un sostituto non è membro della band: niente Repertorio e niente schermata del brano. I suoi gig da sostituto mostrano data, orari, locale, ruolo e compenso offerto e, una volta ingaggiato, la scaletta del gig e i brani delle sue prove. Accanto a ogni tonalità legge di quanti semitoni è lontana da quella del brano, se la band lo suona in un’altra." },
          ],
        },
      ],
    },

    // ───────────────────────────── Stage ─────────────────────────────
    {
      id: "stage-mode",
      title: "La schermata del brano",
      summary: "Una schermata nera, leggibile a colpo d’occhio, per suonare: il testo o gli accordi del brano corrente, la scaletta e, il giorno del gig, il programma della serata. Funziona ai gig e alle prove.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["palco", "giorno del gig", "live", "programma della serata", "go live", "modalità concerto", "prova", "Live", "prova live", "accordi grandi", "solo testo", "schermo intero", "opzioni", "chiedi di studiarlo", "da studiare"],
      related: ["live-lock", "lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Aprire la schermata del brano",
          items: [
            "Il giorno del gig, aprilo e tocca il pulsante grande **Live** in basso, o **Live** in alto a destra quando in basso il pulsante dice altro. Prima di quel giorno in alto c’è **Esercitati**: tocca **Opzioni** (•••), poi **Live**.",
            "Oppure, il giorno del gig, tocca **Live** nella scheda **A seguire** della Home.",
            "In prova il pulsante è **In prova**, da mezz’ora prima o da quando qualcuno l’avvia, e apre la stessa schermata. Prima dice **Esercitati**: per **In prova**, tocca **Opzioni** (•••).",
            "Per uscire, tocca la X (**Esci da Live**) in alto a destra, o **Esci da Live** in **Opzioni**. In prova dice **Esci dalla prova**.",
          ],
        },
        {
          type: "list",
          title: "Cosa c’è sulla schermata",
          items: [
            "La schermata si apre sul brano corrente. Una striscia in alto mostra chi guida, il posto del brano in scaletta e il titolo, la tonalità e i BPM, poi **Avanti** con il titolo del brano dopo, o **Ultimo brano**.",
            "Il brano occupa il centro, nella vista che hai scelto. Segue la band quando il brano cambia.",
            "In basso ci sono **Indietro**, **Avanti** e, in mezzo, un pulsante che cambia secondo il tuo ruolo. L’admin che guida vede **Play** (in prova, poi **Pausa**), oppure **Guidi tu** su un brano senza BPM, con **Stop** sempre accanto. Un membro vede **Stai seguendo**, **Torna ora** oppure **Segui**.",
            "Sulla striscia ci sono due pulsanti rotondi: **Opzioni**, con tutto quello che non ti serve a ogni battuta, e X (**Esci da Live**, o **Esci dalla prova**).",
            "Anche scorrendo il brano di lato vai al brano successivo o al precedente; lo fanno anche le frecce e Pagina su/giù, per le pedaliere voltapagina. Mentre il brano suona o è in pausa, il pedale di chi guida sposta invece tutta la band di una parte. Per passare a un altro brano con il pedale mentre questo suona, tienilo premuto: una sola pressione non lo fa mai.",
          ],
        },
        {
          type: "list",
          title: "La scaletta e il programma della serata",
          items: [
            "Tocca la striscia per aprire la scaletta. Mostra **Live · …** con la data, il titolo del gig, il locale e la città (in prova, **Prova · …**).",
            "Il programma della serata: Carico, Soundcheck, Show e Fine con i loro orari, nel formato della tua lingua (“21:00”). Il prossimo è evidenziato come **A seguire · …**; quelli passati sbiadiscono.",
            "La **Scaletta**: ogni brano ha numero e titolo, sotto l’artista e la tonalità con i semitoni, e la durata a destra. Il brano corrente è evidenziato, il successivo dice **Dopo**. I brani saltati stasera sono barrati. Solo il dispositivo della regia ha **Play** su ogni riga (vedi [[stage-manager]]).",
            "I pulsanti in basso sono quelli del brano, nello stesso posto. **Luce del tempo** e **Conteggio** sono in **Opzioni**.",
            "Per tornare al brano, tocca la scheda **Brano**, accanto a **Scaletta**.",
            "Su uno schermo in orizzontale largo almeno 1000 px, e su un dispositivo a doppio schermo aperto a libro, la scaletta resta invece in una colonna accanto al brano. Tocca lì un brano per andarci. Un telefono in orizzontale ha solo la striscia.",
          ],
        },
        {
          type: "list",
          title: "In Opzioni",
          items: [
            "La vista del brano: **Testo**, **Testo e accordi**, **Griglia accordi**, **Spartito** o **Accordi grandi**. Compaiono solo le viste che il brano ha. La pagina del brano ha invece **Testo**, **Griglia** e **Spartito**, più **Accordi** per vederli sopra le parole. **Accordi grandi** mostra solo l’accordo da suonare ora e il prossimo, molto grandi, in un brano con accordi e BPM.",
            "**Dimensione testo**: − e + rimpiccioliscono o ingrandiscono il testo del brano.",
            "**La mia tonalità**: − e + spostano gli accordi di un semitono, solo per te.",
            "**Evidenziazione mobile**: mentre la band suona, l’accordo da suonare ora e la riga cantata si accendono. All’inizio è attiva; disattivala per nasconderla su questo dispositivo (vedi [[follow-the-tempo]]).",
            "**Luce del tempo** e **Conteggio**, sotto **Per le prove** (vedi [[stage-click]] e [[count-in]]).",
            "**Ferma il brano per tutti**, che c’è mentre suona un brano o c’è il conteggio, per chi guida: lo ferma con un tocco, se tenere premuto **Stop** è scomodo.",
            "**Le mie note** mostra le tue note private sopra la versione della band.",
            "**Schermo intero** dà al brano tutto lo schermo: sparisce la barra di stato del telefono e, in un browser, le barre del browser dove lo permette. La striscia e i pulsanti restano.",
            "**Esci da Live** (in prova, **Esci dalla prova**) chiude la schermata del brano.",
          ],
        },
        {
          type: "list",
          title: "A una prova",
          items: [
            "La stessa schermata, con il titolo e la data della prova nella scaletta.",
            "La scaletta sono i brani della prova, nel loro ordine. Se non ne è stato scelto nessuno dice “Ancora nessun brano scelto per questa prova.”",
            "Testi, accordi, **La mia tonalità**, dimensione del testo, luce del tempo e **Le mie note** funzionano come a un gig.",
            "L’admin guida e i membri seguono, via internet e via Bluetooth, come in un gig. Chiunque sia nella prova può aprirla.",
            "Niente programma della serata (niente orari di carico, soundcheck, show o fine) e niente **Salta un brano**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "La schermata del brano su un brano: la striscia in alto, il brano con i suoi accordi, e Indietro, il pulsante centrale e Avanti in basso." },
        { type: "shot", id: "music-rehearsal-live", caption: "La schermata del brano a una prova: i brani della prova e gli accordi del brano corrente, senza programma della serata." },
        {
          type: "list",
          title: "Il timer della prova",
          items: [
            "L’admin tocca **Inizia la prova** nella schermata del brano. Il tempo scorre per tutta la band: i membri lo vedono ma non lo comandano.",
            "**Pausa il timer** ferma il tempo (una pausa non conta) e **Riavvia il timer** lo fa ripartire; il brano ha la sua **Pausa**. **Termina** chiede prima: **Continua** o **Termina ora**.",
            "Alla fine tutti vedono il **Riepilogo della prova**: il tempo provato senza pause e i brani suonati (ogni brano a schermo mentre il tempo scorreva conta una volta). L’admin può ancora **Riprendi la prova**.",
            "La sessione viene salvata: chiudere la schermata o riavviare l’app la mantiene, e la pagina della prova la mostra sotto **SESSIONE DI PROVA**. Una prova ricorrente ha una sessione per data.",
            "Senza internet il tempo dell’admin continua e si salva quando torna online. Su un telefono a doppio schermo piegato come un laptop, lo schermo a terra mostra il tempo e, per l’admin, **Pausa il timer** / **Riavvia il timer** e **Termina la prova** (chiede: **Terminare la prova?**, **Continua** o **Termina ora**). Una scheda sopra i pulsanti dice il brano successivo. Finita la prova, **Riepilogo** riapre il riepilogo, che compare sempre sopra la schermata del brano.",
          ],
        },
        {
          type: "list",
          title: "Note della prova",
          items: [
            "Mentre suoni, tocca **Segna** quando qualcosa va sistemato: tiene il brano in corso e il minuto, e continuate a suonare.",
            "In pausa (o nel riepilogo) tocca **Da scrivere** e **Scrivi** su ogni segno: scegli su cosa lavorare (**Tempo**, **Tonalità**, **Finale**, **Solo**, **Da rivedere**, **Perfetto**, o **Ripetere una sezione** se il brano ha una struttura), aggiungi due parole e indica **Per chi è**.",
            "Ogni nota su un brano può dire **Dove nel brano**: una sezione e, se vuoi, una delle sue righe (**Riga (facoltativa)**).",
            "Nella schermata del brano puoi anche tenere premuta una riga del testo e toccare **Nota per la band**: la nota si apre già su quel brano, sezione e riga. Mentre guidi un brano, tenere premuta una riga chiede invece di spostare la band: tocca **Note**, poi **Nuova nota**.",
            "Gli admin scrivono per tutta la band o per qualsiasi membro; i membri per la band o per sé. Tutta la band legge tutte le note.",
            "Chi riceve una nota tocca **Segna provato** dopo averci lavorato; un admin tocca **Fatto** quando la band ce l’ha (anche l’autore, per una nota ai membri).",
            "**Modifica** apre la nota; **Elimina** la toglie per la band con **Nota eliminata** e **Annulla** per 10 secondi. Chiuderla con modifiche chiede prima “Salvare le modifiche?”.",
            "La pagina della prova elenca le note sotto **NOTE DELLA PROVA**, per brano. Le note arrivano subito agli altri telefoni che stanno suonando; senza internet restano sul telefono e partono quando torna online. Su un telefono a doppio schermo piegato come un laptop, lo schermo a terra ha un blocco note: **Segna**, un preset con un tocco, o **Scrivi…**.",
          ],
        },
        {
          type: "list",
          title: "Chiedere di studiare un brano",
          items: [
            "Nella pagina di un brano, un admin apre **Opzioni** e tocca **Chiedi di studiarlo**: **Tutta la band** o solo qualcuno, con due parole se vuoi. Tocca **Invia** e ognuno riceve una notifica che apre il brano.",
            "Anche un membro trova lì **Chiedi di studiarlo** e sceglie per chi è. **Solo per me** mette il brano nel suo **Da studiare**, e non lo vede nessun altro. **La band** manda l’idea agli admin.",
            "Gli admin trovano l’idea nel Repertorio, in **Suggerimenti dei membri**; nessun telefono suona per questo. Un tocco apre la richiesta già compilata, con tutta la band e le parole del membro: **Invia** oppure **Non ora**. La richiesta poi dice di chi era l’idea.",
            "Il brano resta nel suo **Da studiare**, nella Home e nel Repertorio. Nella pagina del brano, una riga nel menu dice chi lo chiede e perché: un tocco sul brano la nasconde con il resto del menu, un altro la riporta.",
            "**Segna provato** lo toglie dall’elenco. Riapri **Chiedi di studiarlo** per vedere chi l’ha provato e chi **Non ancora**; se lo chiedi di nuovo, si riparte da capo per chi scegli.",
            "Non serve né una prova né una scaletta. Senza internet aspetta sul tuo dispositivo e parte quando torni online.",
          ],
        },
        {
          type: "list",
          title: "Da studiare, e la prova dopo",
          items: [
            "Nella Home, l’elenco Tocca a te ha ogni brano con note aperte per te o per la band (**Da studiare**), dalla prova più recente; il suo pulsante apre la pagina del brano. **Da studiare** · **Vedi tutto** sotto l’elenco apre la pagina **Da studiare** (anche dal Repertorio e dalla pagina del brano), dove tocchi **Segna provato** su una nota per te. Su un telefono a doppio schermo piegato come un laptop, i brani sono in **Tocca a te** sulla scrivania.",
            "Nella pagina **Da studiare**, tocca l’occhio barrato su un brano per **Nascondi dalla Home**. Lo ritrovi sotto **Nascosto**; **Mostra nella Home** lo riporta. Lo vedi solo tu, su tutti i tuoi dispositivi, e una nuova nota sul brano lo rimette nella Home.",
            "La pagina del brano mostra **Dalle prove** sopra il brano, sotto la nota della band. Una nota **Tempo** o **Tonalità** che indica il valore (per esempio “Tempo: 96” o “Tonalità: Bb”) ha un pulsante: gli admin **Imposta sul brano: …** (dice **Salvata: …** e il brano mostra subito il nuovo valore), i membri **Suggerisci alla band**.",
            "Nella pagina della prova successiva, le note aperte delle prove precedenti sono subito sotto il loro brano. Gli admin toccano **Fatto** quando la band ci è arrivata, e la nota si chiude per tutti. Nella schermata del brano, un badge sul brano apre le stesse note, sotto **Dall’ultima volta**.",
            "Quando un admin crea una prova, **Dalle note di prova aperte** propone i brani con note aperte: un tocco ciascuno per aggiungerli. Un nuovo sondaggio di prova li sceglie già; togli quelli che non servono.",
            "Quando finisce una prova, chi ha brani da studiare riceve una sola push con quei brani (“Da studiare: …”), nella sua lingua; chi l’ha chiusa vede invece il riepilogo. **Notifiche push**, in **Band** › **Tu e impostazioni** › **Notifiche**, la spegne.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "La schermata del brano si apre per i gig della band in programma (**Live**) e per le prove della band in programma (**In prova**); non per preventivi, eventi passati o gig personali.",
            "Lo schermo resta acceso finché la schermata del brano è aperta.",
            "Una scaletta senza testi e senza griglie di accordi non ha un brano su cui aprirsi: la schermata mostra il programma della serata e la scaletta, con **Schermo intero** e la X (**Esci da Live**, o **Esci dalla prova**) in alto a destra. **Esci da schermo intero** o Indietro lascia lo schermo intero.",
            "Senza scaletta, dice “Nessuna scaletta collegata a questo gig.”",
            "Nelle app per telefono e tablet, le scalette dei tuoi prossimi 7 giorni restano sul dispositivo, così puoi suonare senza campo. Vedi [[live-mode-offline]].",
            "Sul web non si scarica nulla da solo, ma un gig che hai aperto mentre eri online resta salvato: si apre da quella copia senza campo. Uno spartito oltre i 5 MB aspetta che tu tocchi **Scarica per l’offline** nella pagina del gig.",
            "Senza internet e senza una copia sul dispositivo, dice “Offline: non è stato possibile caricare la scaletta.” con **Riprova**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Guida: avvia ogni brano con **Riproduci**, sposta il brano corrente della band, riordina la scaletta tenendo premuto e trascinando un brano, salta un brano per stasera e avvia la luce del tempo della band. Vedi [[lead-stage-mode]]." },
            { role: "member", text: "Segue il leader, guarda un altro brano per un momento, oppure resta per conto suo. Vedi [[follow-in-stage-mode]]." },
            { role: "deputy", text: "Niente schermata del brano per i sostituti: una volta ingaggiati, leggono solo la scaletta di quel gig e i brani delle sue prove." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "La scaletta in Live il giorno del gig, con la tonalità dei brani e Indietro / Avanti." },
      ],
    },
    {
      "id": "live-lock",
      "title": "Il blocco in Live",
      "summary": "Dopo un minuto senza tocchi Live si blocca: la musica resta aperta, soldi, chat e il resto dell’app chiedono lo sblocco del dispositivo.",
      "roles": [
        "admin",
        "member"
      ],
      "kind": "reference",
      "keywords": [
        "blocco",
        "bloccato",
        "sblocca",
        "BandWith è bloccato",
        "Accesso Guidato",
        "leggio",
        "privacy",
        "Tutti i brani"
      ],
      "related": [
        "stage-mode",
        "live-mode-offline"
      ],
      "body": [
        {
          "type": "p",
          "text": "Live tiene lo schermo acceso, quindi un telefono o un tablet sul leggio resta aperto. Per questo BandWith blocca da solo tutto ciò che sta oltre Live."
        },
        {
          "type": "list",
          "title": "Cosa si blocca, e quando",
          "items": [
            "Con Live o una prova sullo schermo, dopo un minuto senza tocchi si blocca. Sullo schermo compare **Bloccato**. La musica non si ferma mai, e brano e posizione non cambiano.",
            "Soldi, chat, gig, impostazioni e tutte le altre pagine chiedono lo sblocco. Anche le notifiche, i link, aggiungere o togliere file e **Suggerisci alla band**.",
            "Sui telefoni e tablet con un codice, un’impronta o un volto impostati. Un dispositivo senza niente per sbloccare, un computer e la versione web non si bloccano."
          ]
        },
        {
          "type": "list",
          "title": "Cosa resta aperto",
          "items": [
            "Live: Play e Stop, brano precedente e successivo, la scaletta, saltare e riordinare, la dimensione del testo. Le tue note sul brano si leggono; per scriverne o cambiarne una serve lo sblocco. Quando la band conta, suona o passa a un altro brano, Live torna da solo.",
            "**Tutti i brani**, in fondo alla scaletta: il repertorio della band, da leggere e suonare. Lì non si modifica niente, e le tue note, i file e **I miei brani** non si vedono.",
            "Quello che chi guida manda a tutti continua ad arrivare."
          ]
        },
        {
          "type": "steps",
          "title": "Sbloccare",
          "items": [
            "Chiedi qualcosa oltre Live, per esempio tocca **Esci da Live**. Compare **BandWith è bloccato**.",
            "Tocca **Sblocca** e usa Face ID, Touch ID, l’impronta o il codice del dispositivo. Si apre quello che avevi chiesto.",
            "Oppure tocca **Torna a Live**. Senza tocchi per 30 secondi ci torna da solo."
          ]
        },
        {
          "type": "p",
          "text": "Chiudere l’app o riavviare il dispositivo non toglie il blocco. Live torna da solo finché quella serata è ancora in corso. Quando il gig o la prova sono finiti, cancellati o annullati, o nessuno ha toccato il dispositivo per sei ore, **BandWith è bloccato** offre solo **Sblocca**, e poi la Home."
        },
        {
          "type": "list",
          "title": "Tenere bloccato il resto del dispositivo",
          "items": [
            "iPhone e iPad, Accesso Guidato: Apri Impostazioni, poi Accessibilità, poi Accesso Guidato. Attivalo. Tocca Impostazioni codice e scegli un codice. Puoi aggiungere Face ID. Apri BandWith, premi tre volte il tasto laterale e tocca Avvia. Con il tasto Home, usa quello; su un tablet, il tasto in alto. Per uscire, premilo di nuovo tre volte e usa quel codice.",
            "Android, Blocco app su schermo: Apri Impostazioni, cerca “Blocco app su schermo” e attivalo. Se propone di chiedere il PIN prima di sbloccare, attiva anche quello. Apri BandWith, poi le app recenti. Tocca l’icona di BandWith, poi Blocca. Per uscire, scorri in su e tieni premuto, oppure tieni premuti insieme Indietro e Recenti. Poi inserisci il codice. I nomi cambiano un po’ da un dispositivo all’altro."
          ]
        },
        {
          "type": "note",
          "tone": "warning",
          "text": "BandWith può bloccare solo le sue pagine. Non può impedire il gesto Home, le altre app o il pannello delle notifiche, e non può attivare il blocco su un’app che offre il dispositivo né sapere se è attivo. Senza quel blocco, chi ha in mano il dispositivo può uscire da BandWith."
        }
      ]
    },
    {
      id: "lead-stage-mode",
      title: "Guida la band",
      summary: "Da admin, avvia ogni brano con Play, sposta la band su un altro brano, cambia l’ordine e salta un brano per stasera.",
      roles: ["admin"],
      kind: "task",
      keywords: ["leader", "play", "brano successivo", "riordinare dal vivo", "trascinare", "togliere", "saltare un brano", "togliere un brano stasera", "la band ti segue", "sincronizzazione live", "sincronizza qui", "annulla"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Apri **Live** sul gig (in prova, **In prova**). Si apre sul primo brano, o su quello dov’eri se stasera hai chiuso la schermata: **Ricomincia dall’inizio** riporta la band al primo. Il tuo pulsante centrale in basso dice **Play**.",
            "Tocca **Avanti** o **Indietro**, oppure scorri il brano di lato, per portare la band al brano successivo o precedente. Dopo uno scorrimento, **Band spostata su … · Annulla** resta visibile per 3 secondi. Mentre un brano suona, uno scorrimento non sposta la band. Mentre un brano suona, tieni premuto il pulsante per mezzo secondo per cambiare brano: un tocco dice solo **Tieni premuto per cambiare brano**.",
            "Tocca **Play** per avviare il brano: ogni telefono fa il conteggio, poi segue il brano dalla battuta 1. Per fermarlo per tutti, tieni premuto **Stop**, accanto al pulsante al centro; durante il conteggio basta un tocco (vedi [[count-in]] e [[follow-the-tempo]]).",
            "In prova il pulsante al centro diventa **Pausa** mentre il brano suona. Ferma il brano per tutti, anche l’audio della regia, e lascia accesa la riga: i membri leggono **In pausa**. **Riprendi** dà il conteggio alla band e riparte dall’inizio di quella battuta, scritta sotto il pulsante (“Ritornello · Battuta 2”); **Dall’inizio** ricomincia dalla battuta 1. Per riprendere da un altro punto, tieni premuta quella riga e tocca **Sì, da qui**. Una sezione in **Ripeti** continua a ripetersi dopo **Riprendi**. Un altro brano, o chiudere la schermata, dimentica la pausa. A un gig c’è solo **Stop**.",
            "Per saltare a un brano qualsiasi, tocca la striscia in alto per aprire la scaletta e tocca il brano (**Vai a …**).",
            "Per cambiare l’ordine, tieni premuto un brano nella scaletta finché si solleva, trascinalo nel nuovo posto e lascialo. Uno scorrimento veloce fa comunque scorrere l’elenco, e un tocco rende comunque corrente il brano.",
            "Per saltare un brano stasera, tocca **Salta un brano** sopra la scaletta, poi **Salta** accanto al brano. Il titolo viene barrato e **Indietro** / **Avanti** lo scavalcano. **Rimetti** lì accanto lo rimette. Dopo l’uno o l’altro, **Annulla** resta sullo schermo per 8 secondi.",
          ],
        },
        {
          type: "table",
          head: ["Stato nella scaletta", "Significato"],
          rows: [
            ["**Live**", "Stai guidando: via internet oppure, senza internet, via Bluetooth (app per telefono e tablet)."],
            ["**Offline**", "Niente internet e niente Bluetooth: in questo momento non arriva niente alla band."],
            ["**Salvataggio…**, **Salvato**, **Non salvato**", "Dopo un trascinamento: il nuovo ordine viene salvato poco dopo l’ultima mossa. **Salvato** compare per un attimo, poi torna lo stato."],
          ],
        },
        {
          type: "list",
          items: [
            "Un brano senza BPM non può avere il conteggio: il pulsante dice **Guidi tu** e la band ti segue comunque da un brano all’altro.",
            "Senza internet, una riga nella schermata del brano dice chi è collegato a te via Bluetooth: **1 telefono collegato a te**, **3 telefoni collegati a te**, oppure **Nessun telefono collegato: chiedi alla band di entrare**. Finché internet funziona questa riga non compare.",
            "I membri che aprono la schermata del brano più tardi si allineano sul brano corrente.",
            "Un nuovo ordine vale per tutti, anche per i membri che sono per conto loro, e viene salvato nella scaletta del gig. Il gig dietro la schermata del brano lo mostra subito.",
            "Chiudendo la schermata viene salvato uno spostamento ancora in attesa di salvataggio.",
            "Chiudendo la schermata si fermano anche il conteggio, la luce del tempo e un brano che avevi avviato con **Play**, su tutti i telefoni, via internet e via Bluetooth.",
            "Se più admin guidano insieme, vince l’ultima mossa.",
            "Saltare un brano vale solo per stasera: la scaletta del gig lo conserva. I membri che ti seguono lo vedono barrato e lo saltano anche loro, via internet o Bluetooth. Il telefono se lo ricorda per quel gig se chiudi la schermata e la riapri.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Tieni il telefono sbloccato: la schermata del brano tiene lo schermo acceso, e se il telefono del leader si blocca la sincronizzazione della band si ferma.",
        },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Segui il leader",
      summary: "Da membro, lascia che il telefono dell’admin cambi i brani per te, guarda un altro brano per un momento, oppure resta per conto tuo.",
      roles: ["member"],
      kind: "task",
      keywords: ["seguire", "stai seguendo", "torna ora", "resto qui", "stai guardando", "per conto tuo", "sincronizzazione", "stesso brano"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Apri **Live** sul gig (in prova, **In prova**). Segui il leader: il pulsante al centro in basso dice **Stai seguendo**. Finché il leader non c’è, dice **In attesa del leader**.",
            "Il brano corrente, il testo e gli accordi cambiano quando l’admin va avanti. Mentre la band suona, l’evidenziazione si muove con la musica.",
            "Per guardare un altro brano, tocca **Indietro** o **Avanti**, scorri il brano di lato, oppure tocca la striscia e scegli un brano. La striscia dice **Stai guardando** e il pulsante dice **Torna ora**, con i secondi che restano sotto.",
            "Dopo 8 secondi il tuo schermo torna da solo al brano del leader. Ogni tocco fa ripartire gli 8 secondi. Tocca **Torna ora** per tornare subito.",
            "Per restare per conto tuo, tocca **Resto qui** sulla striscia mentre guardi, oppure tocca **Stai seguendo** in qualsiasi momento. La striscia dice **Per conto tuo** e niente sposta il tuo schermo. Tocca **Segui** per tornare con la band.",
          ],
        },
        {
          type: "list",
          items: [
            "Guardare un altro brano cambia solo il tuo schermo. I membri non possono spostare il brano degli altri né cambiare l’ordine.",
            "Nella scaletta (tocca la striscia), il pulsante accanto a **Scaletta** dice **In attesa del leader** finché non trova il telefono dell’admin, poi **Col leader**. Quando sei per conto tuo dice **Segui il leader**: toccalo per seguire di nuovo.",
            "Senza internet, una riga nella schermata del brano dice come sei collegato al leader: **Collegato al telefono del leader** vuol dire che lo segui via Bluetooth, **Non collegato: chiedi al leader di entrare** vuol dire che il tuo telefono non l’ha ancora trovato. Finché internet funziona questa riga non compare.",
            "**Offline** vuol dire che in questo momento non arriva niente al tuo telefono.",
            "Se compare **L’app del leader non è aggiornata: chiedi di aggiornarla**, stai comunque seguendo: al leader basta installare l’ultima versione di BandWith.",
            "Se compare **La band ha cambiato chi può guidare: collegati a internet una volta per seguire il leader.**, collegati una volta (Wi-Fi o dati) con la schermata del brano aperta: il telefono riceve la modifica e torna a seguire il leader.",
            "Se compare **Leader non ancora verificato: collegati a internet una volta per controllarlo.**, stai seguendo, ma il tuo telefono non può ancora controllare che il leader sia un admin della band: collegati una volta (Wi-Fi o dati) con la schermata del brano aperta. Fino ad allora il conteggio non ti arriva senza internet.",
            "Se compare **Leader non ancora verificato: chiedi al leader di collegarsi a internet una volta.**, stai seguendo, ma il telefono del leader non è più stato online dall’ultimo aggiornamento di sicurezza: il leader si collega una volta con la schermata del brano aperta. Fino ad allora il conteggio non ti arriva senza internet.",
            "Se guidi tu e compare **I telefoni con l'app aggiornata non possono ancora verificarti: collegati a internet una volta con questa schermata aperta.**, senza internet ti possono seguire solo i telefoni con versioni precedenti di BandWith: collegati una volta (Wi-Fi o dati) con la schermata del brano aperta e i telefoni della band potranno verificare che sei tu.",
            "Se guidi tu e compare **Non sei più admin di questa band: deve guidare un altro admin.**, il tuo ruolo nella band è cambiato: i telefoni con l'ultima versione di BandWith non ti seguono. Chiedi a un admin di aprire la schermata del brano e guidare.",
            "Versioni precedenti dell'app: quando cambia il ruolo di un admin (diventa membro o lascia la band), un gig i cui leader erano già verificati aspetta che un admin con l'ultima versione lo apra online una volta. Fino ad allora, i telefoni con l'ultima versione mostrano **La band ha cambiato chi può guidare: collegati a internet una volta per seguire il leader.** per quel gig e senza internet non seguono nessuno. I gig che nessuno ha ancora guidato con l'ultima versione non cambiano.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Usa la luce del tempo",
      summary: "Un metronomo visivo lungo il bordo dello schermo, a tempo su tutti i telefoni della band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["metronomo", "luce del tempo", "click", "conteggio", "tempo", "bpm", "battito"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Nella schermata del brano, tocca **Opzioni**. Sotto **Per le prove**, tocca **Luce del tempo** (**Avvia la luce del tempo**). Il membro la trova anche nella barra in basso, sui brani con un tempo: è il pulsante con il tempo del brano.",
            "Un bagliore lampeggia lungo il bordo dello schermo a ogni battito, più forte sul primo della battuta.",
            "Tocca di nuovo **Luce del tempo** (**Ferma la luce del tempo**) per fermarla. Anche nella scaletta (tocca la striscia) è in **Opzioni**, con il BPM del brano.",
          ],
        },
        {
          type: "table",
          head: ["Chi lo avvia", "Cosa succede"],
          rows: [
            ["Admin", "La luce del tempo parte su tutti i telefoni nella schermata del brano, a tempo con quella del leader."],
            ["Membro", "La luce del tempo parte solo sul tuo telefono."],
            ["Membro, mentre va la luce del tempo del leader", "Il pulsante la nasconde o la mostra sul tuo telefono (**Nascondi la luce del tempo su questo dispositivo**, **Mostra la luce del tempo**)."],
          ],
        },
        {
          type: "list",
          items: [
            "La luce del tempo è solo visiva: non c’è suono. Non blocca i tocchi sullo schermo.",
            "I battiti per battuta vengono dal **Tempo (metro)** del brano, altrimenti dalla sua griglia accordi, altrimenti 4/4. In 6/8 e 12/8 lampeggia sui movimenti puntati. Per dare il conteggio alla band, vedi [[count-in]].",
            "Un brano senza BPM non può avviare la luce del tempo (**Nessun BPM per questo brano**). Aggiungi il BPM nell’editor del brano, in **Dettagli**.",
            "Passando a un altro brano, la luce del tempo del brano precedente si nasconde.",
            "Quando il leader chiude la schermata del brano, la luce del tempo della band si ferma su tutti i telefoni, via internet e via Bluetooth.",
            "I telefoni restano a tempo entro circa 20–40 ms: va bene per un conteggio iniziale e come riferimento di tempo, non come click in cuffia.",
            "Senza internet, la luce del tempo del leader arriva comunque ai telefoni collegati al suo via Bluetooth, nelle app per telefono e tablet. Nella schermata del brano una riga dice allora **Collegato al telefono del leader**. Se il leader resta fuori portata per più di 10 secondi, la luce del tempo si ferma sul tuo telefono. Riparte a tempo quando torna a portata. Sul web la luce del tempo della band ha bisogno di internet. Vedi [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Prepara un brano per il conteggio",
      summary: "Dai al brano il metro e il tempo, il file su cui la band suona, la durata del conteggio e i movimenti prima della battuta 1.",
      roles: ["admin"],
      kind: "task",
      keywords: ["tempo in chiave", "metro", "6/8", "7/8", "conteggio", "anacrusi", "levare", "base", "sequenza", "battute"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Nella pagina del brano, apri **Opzioni** (•••) e tocca **Modifica**. In **Dettagli**, imposta il **BPM** (**Tap** lo prende da te) e il **Metro**: 4/4, 3/4, 6/8 o uno degli altri: 2/4, 5/4, 9/8, 12/8, 5/8 e 7/8.",
            "Sul palco suonate sopra un file? Sotto **Traccia**, tocca **Aggiungi una base**: sta accanto alla registrazione del brano, che resta per studiare. Con **Suonaci sopra** attivo, **Riproduci** fa partire la base. Oppure tocca **Suona sopra la registrazione**.",
            "Tocca **Fai seguire il testo**: si apre **Traccia**, dove controlli il tempo e la battuta 1, le sezioni e dove entra ogni riga. Un brano senza file ha le battute al suo tempo.",
            "Sotto **Conteggio**, scegli **1 battuta** o **2 battute**, oppure **Già nella base** quando la base conta da sola. Due battute vanno bene per i brani lenti: la prima conta a metà tempo.",
            "Tocca **Salva** in alto: tutto quello che è qui si salva con il brano.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Se non scegli un tempo, il brano usa quello della sua griglia accordi (l’editor dice **Dalla griglia accordi.**), altrimenti 4/4.",
            "La luce del tempo e il conteggio seguono il tempo: 6/8, 9/8 e 12/8 si contano in movimenti puntati, come li contano i musicisti.",
            "Il **BPM** è il movimento che conti: le semiminime in 4/4, 3/4, 5/8 o 7/8, i movimenti puntati in 6/8, 9/8 e 12/8. Nei tempi in ottavi l’editor lo dice sotto il tempo. Un brano che prende il 6/8 dalla griglia accordi, senza un tempo scelto qui, tiene il BPM su ogni croma.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Imposta per la band la traccia, il metro e il conteggio." },
            { role: "member", text: "Vede il risultato mentre suona. Non può cambiarlo." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "L’editor del brano, Dettagli: Traccia con la base, Fai seguire il testo e il conteggio." },
      ],
    },
    {
      id: "count-in",
      title: "Dai il conteggio alla band",
      summary: "Il leader tocca Play e ogni telefono conta 1 2 3 4 nel tempo del brano. La band entra dopo il 4.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["conteggio", "conto alla rovescia", "contare", "dare il quattro", "1 2 3 4", "partire insieme", "primo movimento", "vibrazione", "metronomo", "count-in"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Guida il conteggio",
          items: [
            "Nella schermata del brano, vai al brano.",
            "Tocca **Play**, il pulsante centrale in basso. Sotto il titolo del brano leggi il tempo del conteggio, per esempio “Conteggio · 100 BPM”.",
            "Dopo 1,5 secondi, ogni telefono nella schermata del brano conta nel tempo del brano, nella barra in basso: il numero prende il posto del pulsante centrale. Niente copre il brano, e la prima riga è già accesa.",
            "La band entra dopo l’ultimo numero: sull’uno non c’è più niente da leggere. Sull’ultimo movimento lo schermo mostra **Primo accordo** con l’accordo da cui partire. Poi ogni schermo segue il brano dalla battuta 1.",
            "Per fermarlo prima della fine, tocca **Stop**, accanto al pulsante al centro: durante il conteggio basta un tocco. Si ferma su tutti i telefoni.",
          ],
        },
        {
          type: "table",
          head: ["Tempo (metro)", "Cosa vedi"],
          rows: [
            ["4/4", "1 2 3 4"],
            ["3/4", "1 2 3"],
            ["2/4", "1 2"],
            ["5/4", "1 2 3 4 5"],
            ["6/8, 12/8", "I movimenti puntati: 1 2 in 6/8, 1 2 3 4 in 12/8."],
            ["5/8, 7/8", "I movimenti raggruppati come nella griglia. In 7/8 come 2+2+3: 1 2 3, l’ultimo più lungo."],
          ],
        },
        {
          type: "list",
          title: "Come conta",
          items: [
            "Con **2 battute** impostate sul brano, la prima battuta conta a metà tempo e la seconda a tempo.",
            "Se qualcuno della band conta ad alta voce, il leader apre le opzioni del conteggio e sceglie **Qualcuno della band** sotto **Chi dà l’attacco**. Poi premi **Play** sull’uno: il brano parte subito su ogni telefono, senza numeri. **L’app** torna a 1 2 3 4. Sopra la barra c’è scritto **Premi sull’uno**.",
            "Quando finisce il conteggio, il brano parte dalla battuta 1 su ogni telefono (dopo **Riprendi**, dalla battuta in cui era in pausa) e l’evidenziazione si muove con la band (vedi [[follow-the-tempo]]). Se la luce del tempo è in corso, continua a tempo. Il conteggio non avvia mai la luce del tempo da solo.",
          ],
        },
        {
          type: "list",
          title: "Sul tuo telefono (facoltativo)",
          items: [
            "Nella schermata del brano, tocca **Opzioni**, poi **Conteggio** sotto **Per le prove**, per aprire le opzioni. Anche nella scaletta (tocca la striscia) **Conteggio** è in **Opzioni**. Le opzioni restano salvate su questo dispositivo.",
            "**Mostra il conteggio**: spegnilo per ascoltare il conteggio, o per guardare il batterista.",
            "**Vibra a ogni tempo**: più forte sul primo movimento della battuta, per chi non può guardare lo schermo.",
            "**Suono in cuffia**: **No** o **Click**. Il click suona solo in cuffia o negli in-ear. Per sentirlo ad alta voce, attiva **Anche dall’altoparlante del telefono**; in un browser serve questo interruttore per sentirlo.",
          ],
        },
        {
          type: "list",
          title: "Basi e brani senza BPM",
          items: [
            "Un brano suonato sopra una base si conta come gli altri: **Play** c’è, e la base parte allineata alla battuta 1 della band. Con **Già nella base**, l’app non aggiunge click suoi.",
            "Mentre la regia suona l’audio dei brani, **Play** c’è comunque: il file della regia parte con la band, dopo il conteggio.",
            "Un brano senza BPM non si può contare: il pulsante di chi guida dice **Guidi tu**. Aggiungi il BPM nell’editor del brano, in **Dettagli**.",
          ],
        },
        {
          type: "list",
          title: "Senza internet",
          items: [
            "Nelle app per telefono e tablet il conteggio passa anche via Bluetooth: ogni telefono collegato a quello del leader mostra lo stesso numero sullo stesso movimento. **Stop** lo ferma su tutti.",
            "Su ogni telefono servono il Bluetooth acceso e il gig aperto una volta con internet prima della serata: vedi [[stage-bluetooth-sync]]. In un browser il conteggio ha bisogno di internet.",
            "Un telefono che si collega a metà conteggio entra sul movimento giusto, mai dall’inizio. Se si collega troppo tardi, non mostra niente.",
            "Se il leader esce dalla portata durante il conteggio, il conteggio va avanti da solo fino alla fine e il brano parte. Un conteggio ancora sullo schermo dopo 10 secondi fuori portata sparisce.",
            "Ogni telefono deve avere l’ultima versione di BandWith. Un telefono con una versione precedente continua a seguire i brani e la luce del tempo via Bluetooth, ma senza internet non mostra il conteggio; se è il leader ad avere una versione precedente, non lo mostra nessuno.",
            "Se il leader perde internet a metà conteggio, **Stop** non arriva a un membro che è ancora online: quel telefono conta fino alla fine.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Un telefono che riceve il messaggio in ritardo entra nel conteggio sul movimento giusto.",
            "Passare a un altro brano, o chiudere la schermata, ferma su tutti i telefoni un conteggio ancora in corso.",
            "I telefoni restano a tempo entro circa 20–40 ms.",
            "Un membro che non vuole i numeri spegne **Mostra il conteggio** nelle opzioni del conteggio.",
            "Un telefono che mostra la scaletta quando parte il conto passa da solo al brano, se c’è un testo o una griglia da leggere. Chi è per conto suo resta dov’è, e la regia tiene la scaletta.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Avvia e ferma il conteggio per tutta la band, e sceglie chi dà l’attacco: l’app o qualcuno della band." },
            { role: "member", text: "Lo vede sul telefono, può spegnere i numeri lì, e sceglie la vibrazione o un click in cuffia per il proprio dispositivo." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "Il conteggio su ogni telefono: il brano con la prima riga accesa, il numero nella barra in basso e, accanto, lo **Stop** del leader." },
      ],
    },
    {
      id: "follow-the-tempo",
      title: "Segui il tempo",
      summary: "Mentre la band suona, la griglia accordi o il testo si muovono con il brano su ogni telefono, a tempo con quello del leader.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["seguire il tempo", "evidenziazione mobile", "scorrimento automatico", "battuta corrente", "sezione successiva", "scorrere il testo", "ripeti", "vamp", "corona", "auto scroll", "sincronizza qui"],
      related: ["count-in", "song-live-settings", "stage-click", "stage-mode"],
      body: [
        {
          type: "steps",
          title: "Come parte",
          items: [
            "Il leader tocca **Play** nella schermata del brano. La band riceve il conteggio e il brano parte dalla battuta 1 su ogni telefono (vedi [[count-in]]).",
            "Il tuo schermo si muove da solo con la band: **Evidenziazione mobile** all’inizio è attiva.",
            "Per nasconderla su questo dispositivo, tocca **Opzioni** e disattiva **Evidenziazione mobile**. La scelta resta salvata su questo dispositivo.",
          ],
        },
        {
          type: "table",
          head: ["Vista", "Cosa si muove"],
          rows: [
            ["**Griglia accordi**", "L’accordo da suonare ora si accende sul suo movimento e la sua battuta resta leggermente evidenziata; la griglia scorre per tenerlo in vista. In un brano senza griglia battuta per battuta si illumina la sezione corrente."],
            ["**Testo e accordi**, **Testo**", "La riga cantata è colorata e il testo scorre per tenerla in vista. Finché un admin non sincronizza le righe, sono distribuite sulla durata del brano, quindi una riga può accendersi un po’ prima o un po’ dopo."],
            ["**Accordi grandi**", "Solo l’accordo da suonare ora e il successivo, molto grandi."],
            ["Schermi larghi", "Accanto al brano o sopra: l’accordo di adesso e il successivo in grande, e il punto in cui è la band, per esempio “Strofa 1 · Battuta 7”."],
          ],
        },
        {
          type: "steps",
          title: "Guidalo",
          items: [
            "Tocca **Play**: dopo il conteggio, la battuta 1 parte su ogni telefono nello stesso momento.",
            "Se la band allunga o accorcia una parte, tieni premuta la battuta, la riga o la sezione dove siete, poi tocca **Sincronizza la band qui**: tutti saltano lì, sul movimento più vicino. Un tocco semplice non sposta nessuno, così un tocco per sbaglio non può spostare la band.",
            "Per ripetere la sezione corrente (un vamp, un assolo), tocca **Opzioni**, poi **Ripeti** sotto **Mentre suona il brano**. Tocca **Lascia** per andare avanti.",
            "Su una corona il brano aspetta e la riga dice **In attesa del leader**: tocca **Prosegui**.",
            "Tieni premuto **Stop** per finire: un tocco per sbaglio non ferma il brano. In prova, **Pausa** lo ferma e tiene il punto. Anche passare a un altro brano lo ferma, e così chiudere la schermata.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Solo il leader sposta il punto della band. I membri mostrano o nascondono l’evidenziazione sul proprio telefono.",
            "Per seguire un brano servono un BPM e una griglia accordi o un testo. Senza BPM non c’è **Play**: il pulsante del leader dice **Guidi tu**.",
            "La barra sottile sulla striscia ha un pezzo per ogni sezione del brano; la sezione che si sta suonando è accesa. Verso la fine del brano, una scheda dice **Dopo** con la tonalità e il BPM del brano successivo.",
            "Ritornelli, finali, D.C., D.S., segno e coda della griglia vengono suonati in ordine.",
            "Dopo che hai scorso a mano, il brano resta dove l’hai messo per qualche secondo, poi riprende a seguire.",
            "Senza internet, il punto del leader arriva comunque ai telefoni collegati via Bluetooth, nelle app per telefono e tablet.",
          ],
        },
        { type: "shot", id: "stage-follow-tempo", caption: "L’evidenziazione mobile sulla griglia accordi: la battuta corrente illuminata mentre la band suona." },
      ],
    },
    {
      id: "stage-manager",
      title: "Suona l’audio dei brani dalla regia",
      summary: "Il portatile o il tablet di un admin, collegato al mixer, suona la registrazione di ogni brano, e gli schermi della band passano al brano in play.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["regia", "basi", "base", "audio", "mixer", "riproduzione", "cavo", "usb-c", "jack cuffie", "adattatore", "impianto", "offline", "senza internet", "scaricare"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "play-a-song-recording"],
      body: [
        {
          type: "p",
          text: "Il portatile o il tablet di un admin, collegato al mixer, fa da regia: è l’unico dispositivo che suona l’audio dei brani. Quando suona un brano, tutti gli schermi del brano passano a quel brano, anche fuori dall’ordine della scaletta. I telefoni dei membri non suonano mai.",
        },
        {
          type: "p",
          text: "Un admin può affidare la regia a un membro per un solo gig o una sola prova: apri l’evento, tocca **Regia** sotto la scaletta (sul tablet è anche nella prima scheda), poi il nome del membro: riceve una notifica sul telefono. Quel membro accende la regia dalla schermata del brano come un admin, solo per quell’evento, e dal suo schermo esce con **Torna a Live** (in prova, **Torna alla prova**). Suona l’audio e muove gli schermi di tutti; suonare un brano fuori scaletta e salvare un nuovo ordine restano agli admin. **Solo gli admin** la riprende; torna agli admin anche se quel membro lascia la band. Per cambiarla serve internet.",
        },
        {
          type: "steps",
          title: "Prima del gig",
          items: [
            "Dai a ogni brano una **Registrazione** (un file audio) nel suo editor, in **Dettagli** › **File**. I brani senza spostano comunque la band, ma non suona nulla.",
            "Collega il dispositivo al mixer (vedi i consigli sul cavo più sotto) e silenzialo: tocca **Consenti** o **Come** nella riga sopra il player, oppure attiva Non disturbare su un computer. Una sveglia suona comunque: spegni le tue per la serata. Poi fai chiamare il dispositivo due volte, prima che la band inizi.",
            "Nei giorni prima, con internet, apri il gig o le prove: sotto la scaletta, **Audio su questo dispositivo** conta i brani già qui (per esempio 3/11). Tocca **Scarica l’audio** per scaricare gli altri. Nell’app sul telefono parte da solo quando apri l’app con internet nei 3 giorni prima di un gig confermato o delle prove. Con **Solo con Wi-Fi** attivo aspetta il Wi-Fi. I file restano sul dispositivo e non finiscono nel backup del telefono.",
            "Apri il gig mentre sei online, apri la schermata del brano e tocca **Opzioni** › **Regia: audio da qui** (la prima riga). Il dispositivo scarica l’audio della serata: una riga mostra a che punto è, e in scaletta ogni brano che manca ancora lo dice, con l’anello intorno al suo **Play** che si riempie mentre arriva.",
            "Aspetta che **Audio pronto** conti tutti i brani (per esempio 11/11): da lì suona anche senza internet. Se un brano non si scarica, la regia te lo dice (vedi sotto).",
          ],
        },
        {
          type: "steps",
          title: "Sul palco",
          items: [
            "Ogni brano in scaletta con l’audio ha il suo **Play**, il pulsante tondo in fondo alla riga: toccalo e quel brano parte per tutti. Se la band la guida un altro, prima chiede **Prendere la guida?**. In basso, dove la schermata del brano ha **Play**, **Play in sync** fa lo stesso con il brano sul tuo schermo. Tutti gli schermi passano al brano e mostrano **In riproduzione** con il tempo.",
            "Lo schermo della regia è la schermata del brano, con la stessa scaletta, la stessa barra e le stesse **Opzioni**: il brano in corso è pieno di lime, il prossimo dice **Dopo**. Su un tablet o un computer la scaletta resta accanto al testo, e **Testo**, **Testo e accordi**, **Griglia accordi** e **Accordi grandi** sono schede sopra il brano. Sul telefono tocca il nome del brano per la scaletta; le viste sono in **Opzioni**. **Torna a Live** (**Torna alla prova**) lascia suonare l’audio e chiede conferma solo mentre suona qualcosa. Nella schermata del brano la scaletta ha lo stesso **Play** su ogni riga, e **Regia a tutto schermo** sulla scheda riapre lo schermo.",
            "Per preparare un brano senza farlo partire, tocca il suo nome in scaletta, scorri il brano o usa **Indietro** e **Avanti**: si muove solo il tuo schermo. La sua riga dice **In attesa**, e sopra la barra leggi quale brano la band sta suonando, o vede ancora. Poi **Play in sync** porta tutti sul tuo. A fine brano il successivo è già pronto.",
            "In **Opzioni** ci sono anche **Le mie note** e **Arrangiamento**, come nella schermata del brano. Se la band la guida un altro, c’è lo stesso interruttore: **Stai seguendo**, o **Segui** per tornare con la band.",
            "**Play in sync** funziona come **Play** nella schermata del brano: la band riceve il conteggio, poi l’audio e tutti gli schermi partono insieme sulla battuta 1, con gli accordi e la riga cantata accesi sul movimento. Il **Play** su una riga parte allo stesso modo. Un brano senza BPM non può avere il conteggio: il suo audio suona da solo. Per far partire subito una registrazione, tocca **Opzioni** › **Avvia senza conteggio**.",
            "**Stop** è sempre accanto al pulsante grande, ed è spento quando non suona niente. Mentre un brano suona, tieni premuto **Stop**: un tocco per sbaglio non ferma la musica. Durante il conteggio basta un tocco. Se tenere premuto è scomodo, in **Opzioni** c’è **Ferma il brano per tutti**, con un tocco. Se la band la guida un altro, il tuo **Stop** ferma solo la registrazione. In un gig intanto il pulsante grande dice **In riproduzione**; in prova dice **Pausa**, poi **Riprendi** e **Dall’inizio**, come nella schermata del brano.",
            "Un brano **Senza audio** non ha **Play** sulla sua riga: la band lo suona dal vivo, e **Play in sync** dà comunque il conteggio a tutti. Un brano che qui non si può suonare ha lì un avviso: toccalo per leggere il perché.",
            "Per un brano che non è in scaletta, tocca **Suona un brano fuori scaletta** (sotto la scaletta e in **Opzioni**) e sceglilo dal repertorio. Entra in scaletta subito dopo il brano attuale, per tutti.",
            "Per passare la regia, l’altro admin tocca **Regia: audio da qui** sul suo dispositivo e poi **Prendila**: il tuo audio si ferma. **Disattiva** chiude la regia sul tuo dispositivo. Mentre un brano suona, **Disattiva** va tenuto premuto (**Tieni premuto per disattivare**), come **Stop**. Se lasci la schermata mentre l’audio suona (**Esci da Live** o **Esci dalla prova**, Indietro o un’altra scheda), prima ti chiede **Fermare l’audio della band?**: **Resta** lo lascia suonare, **Ferma ed esci** lo ferma.",
            "**Click a destra**, accanto a **Play** quando il click è su un lato, riporta in stereo con un tocco. Un brano che suona non viene mai tagliato: questo, come una nuova tonalità in scaletta, parte dal suo prossimo **Play**.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "Lo schermo della regia: la scaletta a sinistra con un Play su ogni brano, Paper Boats in attesa a destra, e Play in sync." },
        {
          type: "table",
          head: ["Chi", "Cosa vede"],
          rows: [
            ["La regia (un admin, o il membro scelto per l’evento)", "La scaletta con un **Play** su ogni brano, il brano e **Play in sync**, dove esce il suono e quanti brani sono pronti."],
            ["Gli altri admin e i membri", "Il brano in play, con **In riproduzione** o **In pausa** e il tempo. Se sei su un altro brano, **Vai** ti porta lì."],
            ["Tutti, quando la regia esce", "La striscia sparisce. La schermata del brano funziona come prima."],
          ],
        },
        {
          type: "p",
          text: "Quando un brano non si scarica, tocca **1 non scaricato** sotto **Audio pronto**: una pagina elenca i brani e il motivo. Sistema, poi tocca **Riprova**.",
        },
        {
          type: "table",
          head: ["Cosa dice", "Cosa fare"],
          rows: [
            ["Il link non porta a un file audio", "La registrazione del brano è un link che apre una pagina, non il file. Su Google Drive condividi il file come “Chiunque abbia il link”, oppure carica il file nel brano."],
            ["Niente internet", "Collegati: il brano si scarica da solo appena torni online."],
            ["Questo dispositivo non riesce a riprodurre il file", "Usa un file MP3, M4A o WAV."],
            ["Il download si è interrotto", "Tocca **Riprova**."],
          ],
        },
        {
          type: "list",
          title: "Il cavo al mixer",
          items: [
            "Portatili, tablet e telefoni con l’uscita cuffie: un cavo minijack (3,5 mm) nell’ingresso del mixer, per esempio da 3,5 mm a due jack da 6,3 mm o a due RCA.",
            "Tablet e telefoni senza jack (USB-C o Lightning): un adattatore da USB-C (o Lightning) a 3,5 mm, poi lo stesso cavo. Per caricare intanto, usa un adattatore con una porta USB-C di ricarica (PD).",
            "Mixer con ingresso USB (molti mixer digitali): un cavo USB-C porta il suono direttamente dentro. Lo stesso vale per una scheda audio USB class compliant.",
            "Mai il Bluetooth: arriva in ritardo e può saltare. L’app ti avvisa quando il suono va via Bluetooth o esce dall’altoparlante del dispositivo.",
            "Alza il volume del dispositivo quasi al massimo e regola il livello sul mixer.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Se il cavo si stacca, il suono può fermarsi o passare all’altoparlante del dispositivo. L’app mostra subito un avviso: ricollega il cavo. Dopo una chiamata, un cavo staccato o un segnale debole il brano va avanti per la band: se la base non torna da sola, tocca **Torna a tempo** e riparte da dove è la band.",
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Su un portatile nel browser, l’audio lo tiene il browser: usa sempre lo stesso browser e non cancellarne i dati prima del gig. Anche i link di Google Drive si scaricano, se il file è condiviso come “Chiunque abbia il link”." },
          ],
        },
      ],
    },
    {
      id: "stage-bluetooth-sync",
      title: "Suonare senza internet (Bluetooth)",
      summary: "Come la band resta sullo stesso brano via Bluetooth quando nel locale non c’è campo.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["bluetooth", "offline", "senza campo", "senza wifi", "ble", "chiave palco"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "live-mode-offline"],
      body: [
        {
          type: "p",
          text: "Nelle app per telefono e tablet, il telefono dell’admin invia anche via Bluetooth il brano corrente, l’ordine, la luce del tempo, il conteggio e il punto del brano. I telefoni dei membri vicini li ricevono senza abbinamento e senza internet.",
        },
        {
          type: "steps",
          title: "Preparati prima del gig",
          items: [
            "Ognuno ha la scaletta sul telefono: di’ sì al download (vedi [[live-mode-offline]]) oppure apri il gig una volta mentre sei online. Insieme arriva la chiave Bluetooth del gig.",
            "Per il conteggio, ogni telefono apre anche il gig una volta con internet, per primo quello del leader: è così che un telefono può controllare che il conteggio arrivi da un admin della band.",
            "Attiva il Bluetooth e consenti a BandWith di usarlo.",
            "Sul palco, tutti aprono Live. Senza internet, una riga nella schermata del brano dice com’è il collegamento: il leader vede per esempio **3 telefoni collegati a te**, i membri vedono **Collegato al telefono del leader**. Finché internet funziona la riga non compare.",
          ],
        },
        {
          type: "list",
          title: "Quando non si collega",
          items: [
            "**Consenti il Bluetooth per restare con la band quando cade internet.** (il leader vede **Consenti il Bluetooth così la band ti segue anche quando cade internet.**): BandWith non ha il permesso di usare il Bluetooth. Tocca il pulsante accanto: **Apri Impostazioni** su iPhone e iPad, **Consenti** su Android. Questa riga compare anche quando internet funziona.",
            "**Bluetooth spento: attivalo dal Centro di Controllo per restare sincronizzato senza internet.** su iPhone e iPad. Su Android dice **Bluetooth spento: attivalo per restare sincronizzato senza internet.**, con il pulsante **Attiva**.",
            "**Non collegato: chiedi al leader di entrare**: il tuo telefono non ha ancora trovato quello del leader. Il leader vede **Nessun telefono collegato: chiedi alla band di entrare**.",
            "**Questo dispositivo e il leader hanno scalette diverse: collegati a internet una volta per seguire il leader.** Compare quando sono stati aggiunti o tolti brani dopo l’ultima volta che il telefono ha caricato la scaletta. Un nuovo ordine da solo va bene. Fino ad allora questo dispositivo non segue i brani del leader. La luce del tempo, il conteggio e il punto del brano del leader gli arrivano comunque via Bluetooth finché il telefono del leader è a portata. Vai a mano al brano del leader: la luce del tempo e l’evidenziazione mobile compaiono su quel brano.",
            "**L'ora di questo dispositivo e quella del leader sono molto diverse: imposta data e ora automatiche su entrambi.** I messaggi del leader portano la sua ora; se è molto avanti rispetto a questo dispositivo non vengono seguiti, perché un telefono potrebbe falsificarla.",
            "**Questo dispositivo non può seguire il leader senza internet.** (il leader vede **Questo dispositivo non può guidare la band senza internet.**): il Bluetooth di questo dispositivo non è in grado di farlo.",
            "Quando qualcuno lascia la band, ogni gig in arrivo riceve una nuova chiave Bluetooth. I telefoni con una versione vecchia di BandWith tengono la chiave vecchia e senza internet non trovano gli altri: dopo aver aggiornato BandWith, apri il gig una volta mentre sei online.",
            "Per una riga che dice che il leader non è ancora verificato, o che la band ha cambiato chi può guidare, vedi [[follow-in-stage-mode]].",
          ],
        },
        {
          type: "p",
          text: "Il conteggio passa via Bluetooth solo tra telefoni con l’ultima versione di BandWith: un telefono con una versione precedente continua a seguire i brani e la luce del tempo, e senza internet non mostra il conteggio. Vedi [[count-in]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Ogni gig ha una sua chiave segreta, data solo ai membri attivi della band. Solo i telefoni con la chiave trovano il leader e accettano i suoi messaggi.",
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Niente sincronizzazione Bluetooth, e gli admin non vedono un browser come pronto. Non si scarica nulla da solo, ma un gig che hai aperto mentre eri online resta salvato: si apre da quella copia senza campo. Uno spartito oltre i 5 MB aspetta che tu tocchi **Scarica per l’offline** nella pagina del gig." }],
        },
      ],
    },
    // ─────────────────────────── Without signal ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Suona senza campo",
      summary: "Il tuo telefono tiene le scalette dei tuoi prossimi 7 giorni, con testi, accordi e le tue note, così puoi suonare senza campo.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["offline", "senza campo", "senza segnale", "senza internet", "download", "scaletta offline", "modalità aereo", "seminterrato", "cantina", "7 giorni", "automatico"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "p",
          text: "In molti locali non c’è campo. Nelle app per telefono e tablet, BandWith tiene sul tuo dispositivo le scalette dei tuoi prossimi 7 giorni, così i brani si aprono e funzionano senza internet.",
        },
        {
          type: "list",
          title: "Cosa resta sul tuo dispositivo",
          items: [
            "Ogni gig e prova dei prossimi 7 giorni a cui partecipi e che ha una scaletta. I gig che hai rifiutato restano fuori.",
            "Per ogni brano: titolo, artista, tonalità, BPM, il testo con accordi e parti vocali, la griglia accordi e chi canta cosa.",
            "Le tue note e i tuoi file su quei brani. Non le note degli altri.",
            "Lo spartito PDF caricato dalla band su ogni brano, così **Apri lo spartito** funziona senza segnale.",
            "In questo download non entrano mai compensi, contratti o preventivi.",
          ],
        },
        {
          type: "steps",
          title: "La prima volta, di’ sì una volta sola",
          items: [
            "Circa una settimana prima del gig ricevi una push, per esempio “La scaletta di sabato, pronta anche senza segnale · Scarica testi, accordi e strutture per The Loft, Brooklyn (11 brani). Tocca per vedere cosa include.”",
            "Toccala. Il gig si apre con un foglio: **La scaletta con te, anche senza campo.** Dice cosa viene salvato, dove, e quanto spazio occupa più o meno.",
            "Tocca **Scarica**, sotto **D’ora in poi si scarica da sola**. Questa scaletta e le prossime si scaricano da sole, senza altre domande.",
            "Oppure tocca **Solo questo gig** (a una prova, **Solo questa prova**) per tenere solo questa.",
            "Oppure tocca **Non ora**. Te lo chiede ancora una volta, il giorno prima.",
          ],
        },
        {
          type: "list",
          title: "Nella pagina del gig",
          items: [
            "Sotto la scaletta, **Pronto offline · aggiornato …** vuol dire che la scaletta è su questo dispositivo ed è aggiornata.",
            "**Non ancora su questo dispositivo** vuol dire che non è ancora salvata. Tocca **Scarica per l’offline** mentre hai campo. La prima volta, lo stesso foglio ti chiede come la vuoi.",
            "Se il download non riesce, dice “Download non riuscito. Riprova con internet.”",
          ],
        },
        {
          type: "list",
          title: "Sul palco senza campo",
          items: [
            "Apri il gig come sempre e tocca **Live** nella sua pagina, o nella Home il giorno dell’evento (in prova il pulsante è **In prova**). Si apre dalla copia sul tuo dispositivo.",
            "Un’etichetta in alto dice **Offline · …**, con l’ora in cui la copia è stata salvata.",
            "Nelle app per telefono e tablet funziona anche un gig che non hai mai aperto: Live lo compone dai brani della band salvati sul dispositivo, con testi e accordi. Le tue note e i tuoi file non ci sono in quella copia.",
            "I cambi di brano del leader ti arrivano comunque via Bluetooth: vedi [[stage-bluetooth-sync]].",
            "Le note e le modifiche che fai aspettano sul dispositivo e partono quando torna il campo: vedi [[changes-without-signal]].",
          ],
        },
        {
          type: "list",
          title: "Si aggiorna da sola",
          items: [
            "Quando un admin cambia la scaletta o uno dei suoi brani, la tua copia si aggiorna quando apri l’app, quando ci torni, e in background quando il telefono lo permette.",
            "La copia viene eliminata il giorno dopo il gig, quando lasci la band o cambia il tuo ruolo, e quando esci dall’account, con i suoi file.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "La copia è solo sul tuo dispositivo e solo per te. Gli admin vedono se il tuo telefono è pronto, mai cosa contiene.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Riceve la stessa domanda la prima volta, e vede anche chi nella band è pronto: vedi [[offline-members-ready]]." },
            { role: "member", text: "Dice sì una volta; dopo, le scalette si scaricano da sole." },
            { role: "deputy", text: "Per i sostituti non si scarica nulla in anticipo: un sostituto prenotato legge la scaletta del gig con la connessione, e può rileggere senza segnale una data già aperta." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Sul web l’app si apre anche senza campo, su un computer dove l’hai già usata. Non si scarica nulla da solo, ma un gig che hai aperto mentre eri online resta salvato, e si apre da quella copia. Uno spartito oltre i 5 MB aspetta che tu tocchi **Scarica per l’offline** nella pagina del gig. I tuoi file, la sincronizzazione Bluetooth e il download automatico ci sono solo nelle app per telefono e tablet: sul palco usa quelle." }],
        },
        { type: "shot", id: "live-pack-consent", caption: "La domanda della prima volta: Scarica, Solo questo gig o Non ora." },
        { type: "shot", id: "live-offline-ready", caption: "Sotto la scaletta: Pronto offline e, per gli admin, quanti membri sono pronti." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Cambia la tua scelta offline",
      summary: "Attiva o spegni i download automatici, aspetta il Wi-Fi, guarda lo spazio occupato ed elimina ciò che è salvato.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["impostazioni", "offline", "solo wifi", "cancellare offline", "memoria", "spazio", "download automatico", "dati mobili", "giga", "hotspot", "a consumo"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Apri **Band** › **Tu e impostazioni**, tocca **Impostazioni**, poi **Offline e sincronia**.",
            "Attiva **Download automatico** per ricevere da sola ogni scaletta dei tuoi prossimi 7 giorni, con i suoi file. Spegnilo perché te lo chieda per ogni gig.",
            "Attiva **Solo con Wi-Fi** se quello che si scarica da solo deve aspettare il Wi-Fi: le scalette con i loro file, le registrazioni, i brani e i file e le registrazioni che si scaricano aprendo un gig. La rete mobile, un hotspot personale e un Wi-Fi che il dispositivo segna come a consumo non contano come Wi-Fi. Aprendo un gig con la rete mobile si salvano comunque testi, accordi e note (pochi KB). Quello che chiedi tu arriva sempre. Nel browser nessun file viene scaricato in anticipo; quando non sa dire se sei in Wi-Fi, **Scarica quello che manca** chiede prima.",
            "Per liberare lo spazio, tocca **Elimina tutto**, poi di nuovo **Elimina tutto** per confermare. Le scalette tornano quando apri il gig con il campo. **Registrazioni** mostra gli audio dei brani salvati su questo dispositivo; **Elimina registrazioni** li toglie solo da qui.",
            "**I tuoi prossimi 7 giorni** elenca i gig e le prove in arrivo, ognuno con ciò che c’è su questo dispositivo: per esempio **Pronto anche senza rete**, **Brani non ancora scaricati** o **Ancora nessuna scaletta**. Tocca **Scarica quello che manca** per avere il resto: quanto pesa, circa, è scritto sotto il pulsante. Con **Solo con Wi-Fi** attivo e un Wi-Fi non certo, chiede prima: **Scarica ora** o **Aspetta**.",
          ],
        },
        {
          type: "list",
          items: [
            "**Download automatico** segue il tuo account su ogni dispositivo. **Solo con Wi-Fi** e ciò che è salvato valgono solo per questo dispositivo.",
            "Il testo di una scaletta occupa poco. Sono i tuoi file sui brani a prendere quasi tutto lo spazio.",
            "Anche il Repertorio si apre senza campo. Le app per telefono e tablet tengono aggiornati da sole i brani, i testi e le scalette delle tue band, anche con **Download automatico** spento; sul web trovi quelli caricati l’ultima volta su questo dispositivo.",
            "Gli admin possono modificare un brano o una scaletta senza segnale: resta sul dispositivo e va alla band quando torna il segnale.",
          ],
        },
        { type: "shot", id: "settings-offline-live", caption: "Band › Tu e impostazioni › Impostazioni › Offline e sincronia: Download automatico, Solo con Wi-Fi e Spazio occupato." },
      ],
    },
    {
      id: "offline-members-ready",
      title: "Guarda chi ha la scaletta per quando non c’è campo",
      summary: "In un gig o in una prova, guarda quanti membri hanno la scaletta sul telefono, e ricordalo agli altri.",
      roles: ["admin"],
      kind: "task",
      keywords: ["pronti", "pronto offline", "ricorda", "promemoria", "membri pronti", "download", "4 su 5"],
      related: ["live-mode-offline", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Apri il gig o la prova. Sotto la scaletta, trova **Offline: … su … pronti**.",
            "Se sono tutti pronti, dice “Tutti hanno la scaletta sul telefono.” Non devi fare altro.",
            "Altrimenti, tocca la riga. Elenca chi non è ancora pronto.",
            "Tocca **Ricorda** accanto a un nome. Riceve una sola push che gli chiede di scaricarla, e la riga dice quando, per esempio **Promemoria inviato: 15:10**.",
          ],
        },
        {
          type: "list",
          items: [
            "Un membro è pronto quando la sua app per telefono o tablet ha l’ultima versione di questa scaletta. Dopo che cambi la scaletta, torna a contare quando il suo telefono si è aggiornato.",
            "Ogni membro riceve al massimo un promemoria ogni 6 ore per lo stesso gig. I promemoria funzionano da 7 giorni prima del gig: prima, la riga dice da quale giorno, per esempio **Promemoria dal giorno 8 gen**.",
            "I membri che usano solo l’app web non possono essere pronti: la copia per quando non c’è campo è nelle app per telefono e tablet.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Vedi solo se un telefono è pronto, mai cosa contiene né le note di nessuno.",
        },
      ],
    },
    {
      id: "changes-without-signal",
      title: "Modifiche fatte senza campo",
      summary: "Ciò che cambi senza segnale aspetta sul dispositivo e parte da solo quando torna il segnale.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["modifiche offline", "in attesa di segnale", "invia ora", "sincronizzazione", "coda", "in sospeso", "da inviare"],
      related: ["live-mode-offline", "my-notes-and-files", "lead-stage-mode", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Senza segnale puoi continuare a lavorare, mentre suoni e nel resto dell’app. Ciò che scrivi viene salvato subito sul dispositivo e inviato appena torna il segnale.",
        },
        {
          type: "list",
          title: "Cosa aspetta sul dispositivo",
          items: [
            "Le tue note su un brano ([[my-notes-and-files]]).",
            "Una **Nota per la band** e le modifiche suggerite a un brano.",
            "Le note e i segni della prova.",
            "Il nuovo ordine della scaletta del leader mentre si suona.",
            "Brani e scalette nuovi creati in Repertorio, e le modifiche alle scalette: ognuno mostra **In attesa di invio** nell’elenco finché non arriva alla band. I file richiedono una connessione: **Aggiungi brano**, sotto **Senza il file**, aggiunge ora il brano e il file più tardi. Senza segnale l’app non può controllare se un brano è già nella tua libreria, e te lo dice.",
            "Le modifiche a un brano (l’editor, gli accordi) e quelle alla scaletta fatte dalla pagina di un gig.",
            "I voti sulle date di prova, una nuova spesa di un gig, l’annullamento o l’eliminazione di un gig e le modifiche a stage plot e canali: vedi [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "Cosa vedi",
          items: [
            "Una barra in alto conta tutto ciò che aspetta su questo dispositivo, per esempio **Sei offline · 2 modifiche in attesa di segnale** (con una sola, **Sei offline · 1 modifica in attesa di segnale**). Se non c’è niente in attesa dice quando l’app si è aggiornata l’ultima volta, per esempio “Offline · aggiornato 19:05”, oppure **Sei offline · vedi la copia salvata** quando non lo sa. Mentre suoni non compare e non sparisce, così niente si muove: è sopra la schermata del brano solo se c’era già quando l’hai aperta. Se il segnale cade a metà brano, la schermata lo dice con la sua etichetta.",
            "La barra conta queste modifiche insieme a gig e prove creati o modificati senza campo (vedi [[offline-mode]]). I messaggi di chat non sono nel numero: ogni messaggio dice **In attesa di connessione** o **Non inviato** nella sua chat.",
            "Un’etichetta conta solo quello che è stato fatto nella schermata del brano, per esempio **2 modifiche in attesa di segnale**: se aspetta anche una modifica a un gig, il numero della barra è più alto. Nella schermata del brano l’etichetta è nella scaletta (tocca la striscia), sotto il titolo; la striscia stessa dice “Offline · …” con l’ora in cui i brani sono stati salvati sul dispositivo. Nella pagina del gig o della prova sta sotto la scaletta, nella riga dell’offline.",
            "Dopo che il leader trascina un brano senza campo, lo stato dice **Salvato su questo dispositivo**, poi **Salvato** quando arriva alla scaletta della band.",
            "Quando torna il campo, la barra dice **Di nuovo online · invio di 2 modifiche**, senza niente da toccare, poi **Di nuovo online · tutto aggiornato**, e l’etichetta sparisce. Finché il server non ha risposto, l’etichetta dice **2 modifiche in attesa di invio**.",
            "Se qualcosa non parte, la barra dice **Non ancora inviato: 1 modifica**. Tocca **Invia ora** per riprovare subito (invia entrambi i tipi), o le parole per vedere l’elenco. Se eri già online, la barra compare dopo mezzo minuto. Se intanto qualcun altro ha cambiato la stessa cosa, scegli tu: **Elimina comunque** o **Annulla comunque** per un gig, **Usa il mio** o **Tieni il loro** per una spesa.",
            "Una nota, un suggerimento o un nuovo ordine che il server rifiuta resta sul telefono: l’etichetta dice **1 modifica non salvata**. Toccala per vederlo, con **Copia** (dice **Copiato**), **Riprova** e **Rimuovi** (dice **Rimossa** con **Annulla**).",
            "Un nuovo ordine dei brani fatto mentre qualcun altro cambiava la scaletta (anche se tocchi Esci subito dopo uno spostamento) dice “Il tuo nuovo ordine dei brani non è stato salvato. Qualcuno ha modificato la scaletta.”: **Usa il mio ordine** salva il tuo, tenendo dopo i tuoi i brani che hanno aggiunto; **Tieni il loro** lascia perdere il tuo.",
            "Un brano o una scaletta nuovi che il server rifiuta mostrano **Non salvato** in Repertorio: toccali per vedere cos’erano, con **Copia**, **Riprova** e **Rimuovi**. Con poco campo, un brano o una scaletta senza risposta entro 4 secondi restano sul telefono, e il foglio per aggiungere un brano si può sempre chiudere.",
          ],
        },
        {
          type: "list",
          title: "Quando parte",
          items: [
            "Appena torna il campo, quando riapri l’app, e ogni 30 secondi finché c’è qualcosa in attesa.",
            "Chiudere l’app non perde ciò che è in attesa. Parte la prossima volta che apri l’app con il campo.",
            "Se esci dall’account mentre qualcosa è ancora in attesa, l’app chiede prima: **Invia ora** lo invia. Vedi [[sign-out]].",
            "Una nota di prova che il server rifiuta non viene buttata via. La schermata del brano dice **Una nota non è stata salvata**, e le parole della nota sono elencate nelle note della prova e in Band › Tu e impostazioni › Impostazioni › Offline e sincronia, con **Copia** e **Rimuovi**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "I membri vicini vedono subito il nuovo ordine del leader via Bluetooth, prima che venga salvato.",
        },
        { type: "shot", id: "stage-offline-banner", caption: "La schermata del brano senza campo: in alto le modifiche in attesa di segnale, e l’etichetta che dice a quando risalgono i contenuti." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "La schermata del brano su telefoni, tablet e dispositivi a doppio schermo",
      summary: "Come si dispone la schermata del brano su ogni dispositivo e posizione.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["orizzontale", "ipad", "surface duo", "spia da palco", "posizione laptop", "schermo intero", "barra laterale", "voltapagine", "deck", "barra"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "Una colonna: la striscia in alto, il brano, e **Indietro**, il pulsante centrale e **Avanti** in basso. Su uno schermo stretto **Indietro** e **Avanti** sono solo frecce. Tocca la striscia per la scaletta e il programma della serata." },
            { devices: ["tablet", "web", "duoBook"], text: "Su uno schermo largo in orizzontale e su un dispositivo a doppio schermo aperto a libro, il brano prende tutto lo schermo. Una colonna accanto al brano contiene il locale, **Scaletta** con tutti i brani (quello in corso evidenziato, il successivo con **Dopo**), l’accordo da suonare ora e il successivo in grande, il punto in cui è la band e una mappa delle sezioni del brano. Tocca un brano nella colonna per andarci. **Opzioni** si sposta in fondo alla riga in basso." },
            { devices: ["tablet"], text: "In verticale, un deck sopra il brano contiene un punto per ogni brano della scaletta, l’accordo di adesso e il successivo in grande, il punto in cui è la band, le sezioni per nome e l’attacco del brano successivo. Il testo va su due colonne quando lo schermo è abbastanza largo." },
            { devices: ["duoClosed"], text: "**Apri Live** si trova nella barra laterale; il giorno del gig è **Live**, il pulsante grande in basso. La schermata del brano nasconde la barra." },
            { devices: ["duoLaptop"], text: "Spia da palco: appoggia il dispositivo sul pavimento del palco come un monitor. Il brano è sulla metà verticale. La metà piana contiene l’accordo di adesso e il successivo, il punto in cui è la band, la mappa delle sezioni, l’attacco del brano successivo e i pulsanti. Anche le frecce e Pagina su/giù fanno avanzare, quindi funzionano i pedali voltapagine Bluetooth." },
            { devices: ["web"], text: "Funzionano la sincronizzazione via internet e la luce del tempo. Niente sincronizzazione Bluetooth, e non si scarica nulla da solo: un gig che hai aperto mentre eri online si apre comunque dalla sua copia. Uno spartito oltre i 5 MB aspetta che tu tocchi **Scarica per l’offline** nella pagina del gig. **Schermo intero** nasconde anche le barre del browser, dove il browser lo permette." },
          ],
        },
        { type: "p", text: "Una scaletta senza testi e senza griglie di accordi mantiene un layout più semplice su ogni dispositivo: il programma della serata e la scaletta, con **Schermo intero** ed **Esci da schermo intero**. Il tasto Indietro di Android ed Esc chiudono prima la schermata del brano, non il gig sottostante." },
      ],
    },
  ],

  faq: [
    {
      q: "I membri possono modificare brani o scalette?",
      a: "No. I membri leggono tutti i brani e le scalette. Suggeriscono nuovi brani e modifiche a testi, accordi o note, e un admin li rivede. Solo gli admin possono modificare le scalette.",
      roles: ["member"],
    },
    {
      q: "Chi vede le mie note su un brano?",
      a: "Solo tu. Non la band, non gli admin. Per condividerne una, aprila e tocca Suggerisci alla band.",
    },
    {
      q: "Ho trasportato un brano sul mio schermo. È cambiato per tutti?",
      a: "No. La mia tonalità, nella pagina del brano o nella schermata del brano, cambia solo il tuo schermo. Per cambiare la tonalità alla band, un admin usa Tonalità e accordi nell’editor del brano.",
    },
    {
      q: "Perché non posso importare una lista di brani?",
      a: "Una lista importata finisce direttamente nella libreria della band, quindi è riservata agli admin. I membri suggeriscono i brani uno alla volta.",
      roles: ["member"],
    },
    {
      q: "Se cambio la scaletta di un gig, cambia anche la scaletta salvata da cui l’ho caricata?",
      a: "No. Il gig riceve una sua copia, con il nome del gig. La scaletta da cui l’hai caricata resta com’era.",
      roles: ["admin"],
    },
    {
      q: "La band riceve una notifica per ogni brano che sposto?",
      a: "No. Non parte niente finché non salvi. Poi ognuno riceve una sola push che riassume cosa è cambiato.",
      roles: ["admin"],
    },
    {
      q: "Live funziona senza internet?",
      a: "Sì. Le app per telefono e tablet conservano brani e scalette della band, così ci sono anche senza campo; di’ sì una volta al download per tenere anche le tue note e i tuoi file dei prossimi 7 giorni. Il telefono del leader tiene la band sullo stesso brano via Bluetooth, con la luce del tempo e il conteggio. Sul web non si scarica nulla da solo e non c’è la sincronizzazione Bluetooth, ma ciò che hai aperto mentre eri online si apre comunque. Uno spartito oltre i 5 MB aspetta che tu tocchi **Scarica per l’offline** nella pagina del gig.",
    },
    {
      q: "Il mio telefono scarica le scalette senza chiedere?",
      a: "No. La prima volta te lo chiede un foglio. Scegli Scarica e le scalette successive si scaricano da sole. Puoi cambiarlo quando vuoi in Band › Tu e impostazioni › Impostazioni › Offline e sincronia.",
    },
    {
      q: "Le scalette sul mio telefono contengono compensi o contratti?",
      a: "No. Solo testi, accordi, strutture, parti vocali, gli spartiti PDF della band e le tue note e i tuoi file. Compensi, contratti, preventivi e le note degli altri membri non finiscono mai sul tuo telefono.",
    },
    {
      q: "Perché alcune righe del testo sono attenuate?",
      a: "È attivo La mia parte: le righe che non canti sono un po’ attenuate. Tocca Tutti sopra il testo per vederle tutte.",
    },
    {
      q: "Posso sentire la luce del tempo?",
      a: "No. La luce del tempo è solo visiva: un bagliore lungo il bordo dello schermo a ogni battito.",
    },
    {
      q: "Perché il mio telefono smette di seguire il leader?",
      a: "Un’occhiata a un altro brano (Indietro, Avanti, uno scorrimento o la scaletta) dura 8 secondi: poi il tuo schermo torna da solo al brano del leader, oppure tocca Torna ora. Se hai toccato Resto qui o Stai seguendo, sei per conto tuo finché non tocchi Segui.",
      roles: ["member"],
    },
    {
      q: "Cosa succede a un brano suggerito che l’admin rifiuta?",
      a: "Viene eliminato insieme ai file che hai allegato, e ricevi una push con il motivo dell’admin, se l’ha scritto.",
      roles: ["member"],
    },
    {
      q: "Perché sul web non vedo il forum di iReal Pro dentro l’app?",
      a: "Il forum non si può mostrare dentro una pagina web, quindi si apre in una finestra a parte. Copia lì un link e tocca Incolla link, oppure trascina il link sulla casella.",
    },
    {
      q: "Perché nella schermata del brano non c’è il pulsante Play?",
      a: "Play è il pulsante del leader: i membri vedono invece Stai seguendo. Per il leader, un brano senza BPM non può avere il conteggio, quindi il pulsante dice Guidi tu: aggiungi il BPM nell’editor del brano, in Dettagli. I brani suonati con una base hanno il conteggio come gli altri.",
    },
  ],

  glossary: [
    { term: "Repertorio", definition: "La libreria dei brani della band. Ogni membro attivo legge tutti i brani.", see: "repertoire-overview" },
    { term: "Pronto / In studio / Suggerito", definition: "Lo stato di un brano: suonato dalla band, in fase di studio, oppure suggerito da un membro e in attesa di un admin.", see: "song-menu-actions" },
    { term: "Scaletta", definition: "Un elenco ordinato di brani della band per un gig o un’occasione, scritto dagli admin.", see: "build-a-setlist" },
    { term: "Set", definition: "Una parte di una scaletta, per esempio prima e dopo una pausa (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Scaletta salvata", definition: "Una scaletta del Repertorio da cui fai partire un gig; il gig riceve una sua copia.", see: "setlists-and-sets" },
    { term: "Accordi in linea", definition: "Accordi scritti tra parentesi quadre subito prima della parola su cui cadono, come [Am]parola.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "Un formato di testo per i testi con gli accordi tra parentesi. BandWith importa i file .cho, .chordpro e .pro.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "Un file di testo del brano con un tempo per ogni riga. BandWith importa i file .lrc, così le righe si accendono senza segnarle a mano.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "Un formato di file per gli spartiti. BandWith ne legge le sigle degli accordi e il testo.", see: "import-chords-and-lyrics" },
    { term: "Griglia di iReal Pro", definition: "Una griglia accordi battuta per battuta con forma, tonalità, stile e tempo, importata da un link di iReal Pro.", see: "import-from-ireal-pro" },
    { term: "Vista del brano", definition: "Come viene mostrato un brano. Nella sua pagina: Testo, Griglia o Spartito, con Accordi acceso o spento. Nella schermata del brano: Testo, Testo e accordi, Griglia accordi, Spartito o Accordi grandi. Viene ricordata per dispositivo.", see: "read-a-song" },
    { term: "Griglia accordi", definition: "Solo gli accordi: le sezioni del brano con i loro accordi in caselle, oppure la griglia di iReal battuta per battuta.", see: "read-a-song" },
    { term: "Accordi grandi", definition: "Una vista nella schermata del brano: solo l’accordo da suonare ora e il successivo, molto grandi.", see: "stage-mode" },
    { term: "Trasponi per la band", definition: "Spostare tonalità, griglia e accordi di un brano per tutti, dall’editor del brano, in Tonalità e accordi.", see: "transpose-and-tempo" },
    { term: "Le mie note", definition: "Note e file privati su un brano della band, visibili solo a te.", see: "my-notes-and-files" },
    { term: "Suggerimento", definition: "La proposta di un membro: un nuovo brano, una correzione al testo o agli accordi, oppure una nota per la band.", see: "review-song-suggestions" },
    { term: "Live", definition: "A un gig, la schermata nera per suonare: il brano corrente, la scaletta e, il giorno stesso, il programma della serata. In prova il pulsante dice **In prova** e apre la stessa schermata.", see: "stage-mode" },
    { term: "Leader", definition: "Mentre si suona, l’admin della band i cui cambi di brano e di ordine arrivano a tutti i membri.", see: "lead-stage-mode" },
    { term: "Stai seguendo", definition: "Lo stato di un membro mentre suona: lo schermo resta sul brano e sul punto del leader. Dopo un’occhiata a un altro brano, Torna ora o Segui lo riporta lì.", see: "follow-in-stage-mode" },
    { term: "Luce del tempo", definition: "Il metronomo visivo: un bagliore a ogni battito, a tempo su tutti i telefoni.", see: "stage-click" },
    { term: "Programma della serata", definition: "Gli orari di Carico, Soundcheck, Show e Fine, sopra la scaletta nella schermata del brano.", see: "stage-mode" },
    { term: "Spia da palco", definition: "La schermata del brano su un dispositivo a doppio schermo piegato come un laptop: il brano sulla metà verticale; gli accordi, le sezioni e i pulsanti sulla metà piana.", see: "stage-mode-on-devices" },
    { term: "Scaletta offline", definition: "La copia della scaletta di un gig o di una prova salvata sul tuo telefono per quando non c’è campo: testi, accordi, parti vocali e le tue note.", see: "live-mode-offline" },
    { term: "Parte vocale", definition: "Chi canta una riga o alcune parole: Voce principale, Seconda voce, Cori, Tutti o Parlato, ognuna con il suo aspetto.", see: "voice-parts" },
    { term: "La mia parte", definition: "La scelta sopra il testo di un brano che tiene accese le righe che canti e attenua un po’ le altre. Tutti mostra ogni riga uguale. Resta salvata su ogni dispositivo.", see: "highlight-my-part" },
    { term: "Conteggio", definition: "I numeri su ogni telefono, nel tempo e nel metro del brano, prima che entri la band: 1 2 3 4 in 4/4.", see: "count-in" },
    { term: "Evidenziazione mobile", definition: "Mentre suoni, l’accordo da suonare ora e la riga cantata si accendono a tempo con il leader. All’inizio è attiva; ogni dispositivo può nasconderla in Opzioni.", see: "follow-the-tempo" },
  ],
};

export default music;
