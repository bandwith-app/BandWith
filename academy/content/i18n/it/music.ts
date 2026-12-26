import type { AreaText } from '../../types';

const music: AreaText = {
  area: {
    id: "music",
    title: "Repertorio, scalette e Live",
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
            "Nella Home, tocca **Repertorio** sotto **Strumenti della band**.",
            "Oppure tocca il tuo avatar in alto (**Apri profilo e account**) e tocca **Repertorio** sotto **Strumenti della band**.",
          ],
        },
        {
          type: "list",
          title: "Cosa c’è sulla schermata",
          items: [
            "**Brani** e **Scalette** in alto passano da un elenco all’altro. Ognuno mostra quanti elementi contiene.",
            "Il campo di ricerca filtra l’elenco in cui sei: **Cerca brani, artisti…** cerca nei titoli e negli artisti, **Cerca scalette…** nei nomi delle scalette.",
            "La riga sotto il titolo riporta i numeri: quanti brani e quante scalette ci sono, quanti brani sono pronti e la durata totale di tutti i brani.",
            "Ogni riga mostra il titolo, l’artista e la tonalità, la durata e il BPM. Un’etichetta **Proposto** o **In studio** compare quando il brano non è ancora pronto.",
            "Il pulsante rotondo **Riproduci** a sinistra della riga fa partire la registrazione del brano o ne apre il link. È grigio quando il brano non ha né l’una né l’altro.",
            "Tocca un altro punto della riga per aprire la pagina del brano (vedi [[song-menu-actions]]).",
            "Sopra i brani, gli admin vedono **Suggerimenti dei membri** quando c’è qualcosa da rivedere; i membri vedono sempre **I miei suggerimenti** (vedi [[review-song-suggestions]] e [[suggest-a-change-to-a-song]]). Lì compare anche una riga **Da studiare** quando ci sono brani con note di prova aperte per te o per la band: apre la pagina **Da studiare**.",
          ],
        },
        {
          type: "table",
          head: ["Stato", "Significato"],
          rows: [
            ["**Pronto**", "La band lo suona. I brani aggiunti da un admin partono da qui."],
            ["**In studio**", "La band ci sta lavorando. Un suggerimento approvato e una lista di brani importata partono da qui."],
            ["**Proposto**", "L’ha proposto un membro. Aspetta che un admin lo approvi o lo rifiuti."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vede **Aggiungi brano** in fondo all’elenco dei brani e **Nuova scaletta** in fondo a quello delle scalette. **Opzioni** (•••) in alto contiene **Importa lista brani**. Può modificare, cambiare stato ed eliminare ogni brano." },
            { role: "member", text: "Legge tutti i brani e le scalette. Il pulsante in fondo all’elenco dei brani è **Suggerisci un brano**; nell’elenco delle scalette non c’è nessun pulsante." },
            { role: "deputy", text: "Un sostituto non è membro della band e non ha un Repertorio. I sostituti vedono solo i gig per cui sono stati chiamati e, una volta ingaggiati, le relative prove (vedi [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "In orizzontale, una colonna a sinistra contiene il titolo, la riga dei numeri, la ricerca, le schede **Brani** e **Scalette** con i loro conteggi, i filtri per stato (**Tutto**, **Pronto**, **In studio**, e **Proposto** quando ci sono brani proposti), la riga dei suggerimenti, i numeri **Pronto**, **In studio** e **Durata totale**, e in fondo **Aggiungi brano**. I brani sono righe semplici con artista · tonalità · BPM e un pallino di stato. Il brano o la scaletta aperti stanno accanto all’elenco, e la loro riga è segnata con una spunta. In verticale, le schede stanno in alto, i brani sono una tabella con le colonne **Tonalità**, **Tempo** e **Stato**, e il brano o la scaletta aperti scorrono sopra l’elenco da destra." },
            { devices: ["duoBook", "duoLand"], text: "Il Repertorio è la pagina di sinistra: l’intestazione, la ricerca con **Aggiungi brano** accanto, le schede, i filtri e l’elenco. Le righe dei brani mostrano artista · tonalità · BPM su una riga. La pagina di destra mostra il brano o la scaletta aperti; finché non ne apri uno dice “Tocca un brano per ascoltarlo, aprire il testo o modificarlo.”" },
            { devices: ["duoLaptop"], text: "La scheda **Repertorio della band** passa nella metà superiore (il Display) e gli elenchi restano nella metà inferiore." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "Il Repertorio sull’elenco dei brani." },
      ],
    },
    {
      id: "add-a-song",
      title: "Aggiungi un brano al repertorio",
      summary: "Scrivi un brano, portalo da iReal Pro o parti da un file; serve solo il titolo. Lo prepari dopo, con calma, nella sua pagina.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nuovo brano", "creare brano", "aggiungere pezzo", "modulo brano"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Aggiungi brano**. Con la libreria vuota puoi anche toccare **Aggiungi il primo brano**. Il foglio chiede come iniziare: **Scrivilo**, **Da iReal Pro** o **Da un file**.",
            "Tocca **Scrivilo** e scrivi il **Titolo del brano \\***. Mentre scrivi, sotto il campo compaiono brani dal nostro elenco: toccane uno per inserire artista, genere e durata. Aggiungi l’**Artista originale** se lo conosci.",
            "Se hai le parole, scrivile o incollale in **Testo**. Per trovarle, tocca **Cerca il testo**, copia le parole dalla pagina che si apre, torna qui e tocca **Incolla il testo**. È facoltativo, e gli accordi tra [parentesi] restano con le loro parole (vedi [[lyrics-and-chords-format]]).",
            "Tocca **Altre opzioni** per **Tonalità**, **BPM** e **Durata** (tocca **Tap** a tempo con il brano per trovare il BPM; scrivi la durata come 3:30 o 330), **Aggiungi testo e accordi** (iReal Pro, un file o un testo incollato: vedi [[import-chords-and-lyrics]]) e **Aggiungi una registrazione** (**Scegli un file**, oppure un link in **Oppure incolla un link**).",
            "**Stato** è **Pronto**, a meno che tu non scelga **In studio**. Tocca **Aggiungi brano**. Si apre la pagina del brano: preparalo lì quando vuoi (vedi [[song-menu-actions]]).",
          ],
        },
        {
          type: "steps",
          title: "Aggiungi brani da iReal Pro",
          items: [
            "Tocca **Da iReal Pro** e scrivi il titolo in **Cerca nel forum**.",
            "Tocca **Cerca nel forum di iReal Pro**: il forum si apre su quella ricerca. Tocca un brano o una playlist, oppure incolla un link irealb:// in **Link di iReal Pro** (vedi [[import-from-ireal-pro]]).",
            "Compare tutto il suo elenco, e i brani con il nome che hai cercato sono già spuntati. Spunta gli altri che vuoi, poi tocca **Importa 2 brani** (il numero segue le spunte).",
            "Vengono aggiunti tutti insieme, con accordi, tonalità e tempo, e l’elenco lo dice, per esempio “Aggiunti 2 brani.” Un brano già nella tua libreria viene escluso e contato: “1 era già nella tua libreria.” Entrano come **In studio**, da controllare nella loro pagina prima di suonarli.",
          ],
        },
        {
          type: "list",
          title: "Gli altri modi per iniziare",
          items: [
            "**Da un file**: scegli un file. Una registrazione o uno spartito PDF viene allegato e, se non hai scritto un titolo, dà il nome al brano. Un file di testo o di accordi (ChordPro, MusicXML, testo, .lrc) compila testo e accordi. Poi si apre il modulo con il file.",
            "**Altre opzioni**, sotto le tre scelte, apre subito tutto il modulo.",
            "**Altri modi per iniziare**, in alto in **Scrivilo** e **Da iReal Pro**, torna alle tre scelte.",
          ],
        },
        {
          type: "p",
          text: "Serve solo il titolo. Tutto il resto può aspettare: nella pagina del brano, tocca **Editor** per aggiungere testo, file e ciò che serve a Live (vedi [[edit-or-delete-a-song]]).",
        },
        {
          type: "note",
          tone: "tip",
          text: "Se nella libreria c’è già un brano con lo stesso titolo e artista, il foglio dice ““…” è già nella tua libreria. Salva di nuovo per aggiungerne una seconda copia.” e il pulsante diventa **Aggiungi una seconda copia**. Toccalo solo se vuoi davvero due copie.",
        },
        {
          type: "list",
          title: "Cosa succede dopo il salvataggio",
          items: [
            "Il brano viene aggiunto con lo stato che hai scelto, **Pronto** o **In studio**, e si apre la sua pagina.",
            "Tutti gli altri della band ricevono un avviso tra le notifiche (senza push).",
            "I file che hai scelto vengono caricati al salvataggio, nello spazio privato della band. Se il salvataggio non va a buon fine, vengono tolti di nuovo. Un file scelto prima di scrivere il titolo dà il nome al brano.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Aggiunge i brani direttamente in libreria, come **Pronto** o **In studio**." },
            { role: "member", text: "Vede invece **Suggerisci un brano**: titolo, artista e un link. Il brano viene aggiunto come **Proposto** e aspetta un admin. Vedi [[suggest-a-song]]." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["duoClosed"], text: "**Chiudi** si trova nella barra laterale, sotto l’orologio, invece che in alto a destra nel foglio." },
            { devices: ["tablet", "duoBook", "duoLand"], text: "Il foglio si apre sopra il Repertorio. Dopo il salvataggio, la pagina del nuovo brano si apre accanto all’elenco." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Tutti i campi di un brano",
      summary: "A cosa serve ogni campo di un brano, dove lo cambi e con quali limiti.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["dettagli brano", "bpm", "tonalità", "durata", "genere", "registrazione", "spartito", "youtube", "note", "testo"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        {
          type: "p",
          text: "Per aggiungere un brano serve solo il titolo. Tutto il resto è nell’**Editor** del brano: tocca **Editor** in fondo alla sua pagina. **Facile** ha titolo, artista, testo e accordi e la registrazione; **Esperto** ha tutti i campi, nelle schede **Parole**, **Accordi**, **Struttura**, **Voci** e **Tempi**. Un solo **Salva** li salva tutti.",
        },
        {
          type: "table",
          head: ["Campo", "Dove", "A cosa serve"],
          rows: [
            ["**Titolo del brano \\***", "**Aggiungi brano**, **Facile**, **Esperto** › **Parole** (**Titolo**)", "Il nome del brano. Obbligatorio."],
            ["**Artista originale**", "**Aggiungi brano**, **Facile**, **Esperto** › **Parole** (**Artista**)", "Compare sotto il titolo ovunque e serve a trovare i doppioni."],
            ["**Tonalità**", "**Aggiungi brano**, **Esperto** › **Accordi**", "Si sceglie dall’elenco: le 12 tonalità maggiori e le 12 minori, con bemolle e diesis (Bb, F#m…). Compare nell’elenco, sul palco e nel controllo di trasposizione del lettore."],
            ["**BPM**", "**Aggiungi brano**, **Esperto** › **Tempi**", "Il tempo, fino a 3 cifre. Lo usa la luce del tempo di Live. Tocca **Tap** a tempo con il brano per trovarlo, oppure prendilo dalla registrazione: vedi [[transpose-and-tempo]]."],
            ["**Durata**", "**Aggiungi brano**, **Esperto** › **Tempi** (**Durata**)", "Minuti e secondi, scritti come 3:30 o 330. Serve per i totali delle scalette."],
            ["**Genere**", "**Esperto** › **Parole**", "Etichette da scegliere tra i generi della band, oppure nuove, scritte nel campo sotto, come “Funk, Soul”. I generi filtrano la libreria quando prepari una scaletta."],
            ["**Stato**", "**Aggiungi brano**, **Esperto** › **Parole**", "**Pronto** o **In studio**. Il brano di un membro parte come **Proposto**. Lo cambiano anche le **Opzioni** nella pagina del brano."],
            ["**Testo**", "**Aggiungi brano**, **Facile** (**Testo e accordi**), **Esperto** › **Parole**", "Le parole del brano, con gli accordi in linea se vuoi: gli accordi vanno tra parentesi quadre subito prima della parola, come [Am]Ciao. Vedi [[lyrics-and-chords-format]]. Un testo oltre i 20.000 caratteri non si può salvare: l’editor lo dice e tiene il tuo testo finché non lo accorci."],
            ["**Importa accordi e testi**", "**Aggiungi brano** (**Aggiungi testo e accordi**), **Esperto** › **Struttura**", "Porta dentro una griglia accordi e il testo dal forum di iReal Pro, da un file o dagli appunti. Una volta collegata la griglia, una scheda **Griglia accordi** ne mostra tonalità, stile, tempo, battute e sezioni, con **Anteprima accordi**, **Sostituisci** e una X per toglierla."],
            ["**Trasponi per la band**", "**Esperto** › **Accordi**", "Sposta la tonalità, la griglia accordi e gli accordi del testo per tutti, quando salvi. Compare solo quando c’è qualcosa da trasporre."],
            ["**Registrazione**", "**Aggiungi brano** (**Aggiungi una registrazione**), **Facile**, **Esperto** › **Parole** › **File**", "Un file audio (MP3, M4A, WAV, massimo 50 MB) o un link a uno. Se non c’è ancora, l’editor mostra una lista con i quattro modi: **Carica un file**, **Link Dropbox o Drive**, **YouTube** e **Spotify**."],
            ["**Partitura**", "**Esperto** › **Parole** › **File**", "Un PDF o una foto (massimo 20 MB), oppure un link a uno spartito online. Nella pagina del brano è la vista **Partitura**."],
            ["**Video YouTube**", "**Facile** (**Aggiungi una registrazione**), **Esperto** › **Parole** › **File**", "Un link al brano su YouTube. Deve iniziare con https://."],
            ["**Spotify**", "**Facile** (**Aggiungi una registrazione**), **Esperto** › **Parole** › **File**", "Un link alla traccia del brano su Spotify, come https://open.spotify.com/track/…."],
            ["**Link agli accordi**", "**Esperto** › **Accordi**", "Un link a una pagina di accordi (Ultimate Guitar, ecc.). Viene salvato nelle note del brano come “Chords: <link>”. Deve iniziare con https://."],
            ["**Note per la band**", "**Esperto** › **Parole**", "Note che legge tutta la band: idee di arrangiamento, cambi di tonalità. Compaiono in un riquadro sopra il brano, nella sua pagina."],
            ["**Tempo (metro)**", "**Esperto** › **Tempi**", "4/4, 3/4, 2/4, 5/4, 6/8, 9/8, 12/8, 5/8 o 7/8. Lo usano la luce del tempo e il conteggio. Se non ne scegli uno, vale quello della griglia accordi, altrimenti 4/4. Vedi [[song-live-settings]]."],
            ["**Conteggio: i click prima di partire**", "**Esperto** › **Tempi**", "**1 battuta** o **2 battute**, e il movimento su cui entra la band: **Prima nota sul tempo 1**, a meno che tu non lo sposti con − e +."],
            ["**Suonato con una base**", "**Esperto** › **Tempi**", "La band segue l’ordine della registrazione, e la base parte allineata alla battuta 1 dopo il conteggio."],
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Le registrazioni e gli spartiti caricati sono conservati in privato per la tua band: possono aprirli solo i membri della band.",
        },
        {
          type: "note",
          tone: "tip",
          text: "In **Aggiungi brano**, un file scelto prima di scrivere il titolo dà il nome al brano. Per i file su iCloud Drive, Google Drive o Dropbox: tocca **Scegli un file**, poi **Sfoglia**, e scegli l’app sotto Posizioni.",
        },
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
            "Tocca la pagina, oppure **Tocca: play e modifica** in alto a destra (i membri leggono **Tocca: play e altro**). Il menu compare in alto e in basso, sopra le parole. Tocca di nuovo la pagina per nasconderlo.",
            "In alto: **Indietro**, **Modifica** (admin), **Le mie impostazioni** e **Opzioni** (•••).",
            "In basso: **La mia tonalità**, **Dimensione** e **Conteggio**, poi **Testo**, **Spartito** e **Partitura** (solo quelli che il brano ha), **Accordi** per mostrare o nascondere gli accordi sopra le parole, e **Riproduci**.",
            "Tocca **Riproduci**: un conteggio, poi il brano segue la sua registrazione o i suoi BPM (vedi [[play-a-song-recording]]). Mentre suona il menu se ne va; tocca la pagina per **Pausa**.",
          ],
        },
        {
          type: "list",
          title: "Sulla pagina",
          items: [
            "La nota della band sta sopra la musica, intera, e così le tue note su tutto il brano. C’è anche quello che è stato annotato alle prove.",
            "**Chi canta cosa** sta sotto l’ultima riga (vedi [[who-sings-what]]).",
            "Tieni premuta una riga o una battuta per suonare da lì; tieni premuta una riga per scriverci una nota.",
            "Ancora niente da leggere? La pagina dice **Ancora nessun testo né griglia**, con **Aggiungi il testo** e **Aggiungi un file** per gli admin e **Suggerisci il testo** per i membri.",
          ],
        },
        {
          type: "table",
          head: ["In Options", "Cosa fa", "Chi"],
          rows: [
            ["Lo stato, con **Cambia**", "Scegli **In studio** o **Pronto**. Su un brano suggerito, sceglierne uno lo approva per la band.", "Admin"],
            ["**Modifica**", "Apre l’editor, per tutta la band: vedi [[edit-or-delete-a-song]].", "Admin"],
            ["**Suggerisci una modifica**", "Manda agli admin una correzione, una nuova tonalità, tempo o durata, o una nota: vedi [[suggest-a-change-to-a-song]].", "Membri"],
            ["**Aggiungi ai miei brani**", "La tua versione, la vedi solo tu. Quando c’è già, la riga dice **Apri nei miei brani** (vedi [[my-songs]]).", "Tutti"],
            ["**Note**", "La nota della band (**Tutta la band**) e la tua (**Solo tu**), ognuna con il suo pulsante per scriverla. La nota della band la cambiano solo gli admin.", "Tutti"],
            ["**File**", "La registrazione, lo spartito, il video YouTube, Spotify e il link agli accordi, ognuno con il suo pulsante. **Salva sul dispositivo** tiene la registrazione per quando non c’è internet. Gli admin hanno anche **Aggiungi un file**.", "Tutti, quando ci sono file"],
            ["**Altro**", "**Suona da un punto**, **Pronto per Live**, **Apri in Ultimate Guitar** e, per gli admin, **Copia nelle mie band** e **Elimina** (hai 10 secondi per annullare). Quando manca qualcosa per il palco, **Pronto per Live** è tra le prime righe.", "Tutti"],
          ],
        },
        { type: "p", text: "**Copia nelle mie band** elenca le altre band dove sei admin. Si copiano testo, accordi, struttura, file, note della band e chi canta cosa; le tue note restano sul brano originale. Una band che ha già il brano lo dice e non si può scegliere." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "La pagina riempie lo schermo e il menu arriva con un tocco." },
            { devices: ["tablet"], text: "In orizzontale la pagina si apre accanto alla lista, il menu c’è sempre e la riga del brano ha una spunta. In verticale scorre sopra la lista da destra." },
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
          title: "Modificare un brano",
          items: [
            "Nel Repertorio, tocca il brano, poi **Editor** in basso. L’editor si apre dentro la pagina del brano, al posto del brano: l’intestazione dice **Editor** con il titolo del brano.",
            "Scegli **Facile** o **Esperto** in alto; questo dispositivo ricorda la scelta. **Facile** ha **Titolo**, **Artista**, **Testo e accordi** (tocca una parola per darle un accordo; **Modifica il testo** per scriverlo, **Posiziona gli accordi** per tornare) e **Registrazione**. **Esperto** ha tutti i campi, nelle schede **Parole**, **Accordi**, **Struttura**, **Voci** e **Tempi**: vedi [[song-fields]].",
            "Cambia quello che ti serve. Facile ed Esperto sono la stessa bozza: cambiando modalità o scheda non perdi niente, anche prima di salvare.",
            "Tocca **Salva** in basso. È sempre lì, anche mentre scegli un accordo, e salva tutto insieme. Torni al brano con “Salvato”, oppure “Accordi salvati” se hai spostato solo gli accordi.",
            "Per uscire senza salvare, tocca **Torna al brano**. Con modifiche non salvate chiede “Salvare le modifiche?”: **Salva**, **Continua a modificare** o **Scarta**.",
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
            "Senza segnale le modifiche restano sul dispositivo e partono dopo; per un file scelto serve la connessione. Se il server rifiuta il salvataggio, subito sopra **Salva** compare “Non salvato. Non si è perso nulla.” con **Riprova**. L’editor resta aperto con le tue modifiche.",
            "Se un altro admin ha salvato lo stesso brano mentre lo modificavi, le sue modifiche restano. Se avete cambiato tutti e due la stessa cosa, l’editor chiede, per esempio “Marta ha cambiato queste note”: mostra **La tua** e **Di Marta**, poi **Tieni entrambe** (per le note della band: prima le sue, poi le tue), **Usa la mia** o **Usa quella di Marta**. Non si perde niente.",
            "Ciò che serve a Live (il tempo, il metro, il conteggio) è in **Esperto** › **Tempi**: vedi [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Cambiare lo stato di un brano",
          items: [
            "Tocca il brano, poi **Opzioni** (•••).",
            "Tocca **Segna come pronto**, **Approva · in studio** o **Rimetti in studio**. L’etichetta sulla riga cambia subito.",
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
          text: "Eliminando un brano lo togli da tutte le scalette che lo contengono, e la registrazione e lo spartito caricati vengono cancellati per sempre passati i 10 secondi. Se l’eliminazione non va a buon fine (niente rete), il brano torna e l’app lo dice. Un brano suonato in un gig in arrivo chiede invece prima, indicando scalette e gig che lo perdono, e quell’eliminazione non si può annullare.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica, cambia stato ed elimina ogni brano della band." },
            { role: "member", text: "Non può modificare né eliminare i brani della band e non ha l’**Editor**. Usa invece **Suggerisci una modifica** nella pagina del brano (vedi [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "I miei brani: il tuo repertorio",
      summary: "Brani e scalette che vedi solo tu, che ti seguono in ogni band, e come proporne uno a una band.",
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
            "Nel Repertoire, tocca **I miei brani** accanto al nome della band, in alto. C’è anche sotto **Solo tu** nella pagina **Band**.",
            "Tocca **Aggiungi brano** (**Aggiungi ai miei brani** quando la lista ha già dei brani) per scriverne uno nuovo: vedi [[add-a-song]].",
            "Per prendere brani da una band, tocca **Porta da una band** (poi è in **Opzioni**). Scegli la band, spunta i brani o scegli una scaletta intera, poi portali. Un brano che hai già lo dice e resta com’è.",
            "Da un brano di una band, tocca **Opzioni**, poi **Aggiungi ai miei brani**.",
          ],
        },
        {
          type: "steps",
          title: "Dare un brano a una band",
          items: [
            "Apri il tuo brano. La riga sotto il titolo dice a che punto è, per esempio **Questo brano lo vedi solo tu**. Toccala.",
            "Scegli la band, aggiungi un messaggio se serve, e proponilo. Gli admin della band lo trovano in **Suggerimenti dei membri**. In una band dove sei admin non c’è nessuno a cui chiedere: lo aggiungi direttamente.",
            "Puoi continuare a cambiare il tuo mentre decidono, oppure toccare **Ritira il suggerimento**.",
          ],
        },
        {
          type: "table",
          head: ["Cosa dice la riga", "Significato"],
          rows: [
            ["**Questo brano lo vedi solo tu**", "Nessuna band l’ha da te."],
            ["“Cambiato da te”, con il nome della band", "Il tuo è diverso da quello della band. Proponi le modifiche, o tienile per te."],
            ["“In attesa di”, con il nome della band", "L’hai proposto; gli admin non hanno ancora risposto."],
            ["“Ha la tua versione”, con il nome della band", "Un admin l’ha accettato: ora tutta la band lo suona a modo tuo."],
            ["“L’ha cambiato”, con il nome della band", "Il brano della band è cambiato dopo che l’hai preso. Tocca la riga per vedere cosa, poi prendi le loro modifiche o tieni le tue, parte per parte dove l’avete cambiata tutti e due."],
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "La ricerca guarda nei brani della band e nei tuoi, e li mostra in due gruppi, così sai sempre di chi è un brano.",
            "Suoni in più band? Tocca il nome della band per scegliere di chi vedere i brani, o **Tutte le mie band** per vederli tutti insieme. Il resto dell’app resta sulla band attuale.",
            "Una registrazione o uno spartito della band si apre dalla copia della band. Se lasci la band non c’è più; le tue parole, gli accordi e le note restano.",
          ],
        },
        { type: "note", tone: "privacy", text: "Una band non vede mai cosa c’è in **I miei brani**. Vede un brano solo quando lo proponi o lo aggiungi." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ha lo stesso **I miei brani** di tutti. Aggiunge un brano alla sua band senza chiedere." },
            { role: "member", text: "Modifica liberamente in **I miei brani**, e propone un brano agli admin della band." },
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
            "Una sezione inizia con una riga di titolo: `# Verse 1` o `[Chorus]`.",
            "Una riga vuota separa le strofe.",
            "Un accordo va tra parentesi quadre subito prima della parola su cui cade: `[Am]word`. Nel lettore compare sopra quella parola.",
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
          text: "Se il testo non si può visualizzare, il lettore dice “Questo testo non può essere mostrato. Controllane il formato in Modifica testo e accordi.”",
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
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertoire, tocca il brano: la sua pagina si apre sulle parole, sulla griglia o sullo spartito.",
            "Tocca la pagina per il menu, poi **Testo**, **Spartito** o **Partitura** per cambiare vista, e **Accordi** per mostrare o nascondere gli accordi sopra le parole.",
            "**Dimensione** cambia la dimensione del testo. **Intero** ingrandisce un brano corto quanto lo schermo permette; uno lungo scorre alla tua dimensione.",
            "**La mia tonalità** sposta gli accordi solo per te, su questo dispositivo. Il brano della band resta nella sua tonalità.",
          ],
        },
        {
          type: "table",
          head: ["Vista", "Cosa mostra"],
          rows: [
            ["**Testo**", "Le parole, con i loro accordi sopra quando **Accordi** è acceso."],
            ["**Spartito**", "Gli accordi battuta per battuta, o gli accordi di ogni sezione in riquadri."],
            ["**Partitura**", "La foto o il PDF caricato. Se il tuo dispositivo non mostra un PDF nella pagina, tocca **Apri la partitura**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "Nel menu, tocca **Le mie impostazioni**: come leggi e ascolti, solo per te. Ci sono **Adatta allo schermo**, **Dimensione testo**, **La mia tonalità**, **Accordi**, **Segni di ripetizione** su una griglia, e **I brani si aprono su**.",
            "**I brani si aprono su** parte da quello che suoni: il testo se canti, la griglia per batteria e percussioni, altrimenti il testo. Se scegli la stessa altra vista su qualche brano, la pagina parte da lì: “I brani ora si aprono su Griglia”, con **Annulla**.",
            "Sotto, quello che senti e vedi mentre il brano suona: **Evidenziazione mobile**, **Conteggio**, **Suono del conteggio** e **Vibrazione del conteggio**. Poi le tue note: **Aggiungi nota** e **Aggiungi file** (vedi [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "Da **Da studiare** la pagina del brano si apre subito. Senza internet mostra la copia tenuta su questo dispositivo; se il brano non c’è, lo dice, con **Riprova**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "Il brano riempie la metà alta (il Display) e il menu resta sulla metà bassa (il Deck)." },
            { devices: ["tablet", "duoBook", "duoLand"], text: "La pagina si apre nel secondo pannello, accanto al Repertoire." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "La pagina di un brano sulle parole, con gli accordi sopra." },
      ],
    },
    {
      id: "chart-symbols",
      title: "I simboli di una sigla accordi",
      summary: "Cosa vuol dire ogni segno di una sigla iReal Pro o MusicXML: ritornelli, finali, segno, coda e il resto.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["simboli", "legenda", "segni", "ritornello", "segno", "coda", "d.c.", "d.s.", "fine", "finale", "volta", "corona", "n.c.", "barra", "tempo"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Le sigle importate da iReal Pro o da un file MusicXML mostrano la forma con gli stessi segni ovunque: lettore del brano, editor accordi, Live. Sotto ogni sigla, **Cosa vogliono dire i simboli** apre questo elenco.",
        },
        {
          type: "symbols",
          title: "I simboli",
          rows: [
            { symbol: "section", name: "A", text: "Sezione: la lettera di una parte (A, B…). Intro e Strofa appaiono come parole." },
            { symbol: "time-signature", name: "3/4", text: "Tempo: da questa battuta in poi (qui 3 movimenti da un quarto)." },
            { symbol: "repeat-start", text: "Inizio ritornello: qui comincia la parte da ripetere." },
            { symbol: "repeat-end", text: "Fine ritornello: torna all’inizio del ritornello e suona di nuovo." },
            { symbol: "ending", n: 1, text: "Primo finale: suonalo la prima volta; la seconda salta al secondo finale." },
            { symbol: "repeat-bar", text: "Ripeti la battuta precedente." },
            { symbol: "repeat-two-bars", text: "Ripeti le due battute precedenti." },
            { symbol: "repeat-times", n: 3, text: "Suona questa parte 3 volte." },
            { symbol: "segno", text: "Segno: dove ti rimanda il D.S." },
            { symbol: "coda", text: "Coda: al primo segno di coda salta al secondo, la parte finale." },
            { symbol: "to-coda", text: "Al Coda: salta subito alla coda." },
            { symbol: "dc-al-coda", text: "D.C. al Coda: torna all’inizio, poi salta alla coda." },
            { symbol: "ds-al-coda", text: "D.S. al Coda: torna al segno, poi salta alla coda." },
            { symbol: "dc-al-fine", text: "D.C. al Fine: torna all’inizio e fermati a Fine." },
            { symbol: "fine", text: "Fine: il brano finisce qui, dopo un D.C. o un D.S." },
            { symbol: "fermata", text: "Corona: tieni l’accordo." },
            { symbol: "no-chord", text: "N.C.: nessun accordo, la band si ferma." },
            { symbol: "slash", text: "Stesso accordo sul tempo successivo." },
            { symbol: "double-bar", text: "Doppia stanghetta: finisce una parte." },
            { symbol: "final-bar", text: "Stanghetta finale: finisce il brano." },
            { symbol: "end", text: "End: dove il brano si ferma." },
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
      summary: "Cambia la tonalità per tutta la band o solo sul tuo schermo, e imposta il BPM battendo il tempo o dalla registrazione.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["trasporre", "trasposizione", "cambio di tonalità", "semitono", "bpm", "tap tempo", "rilevamento del tempo"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Dove", "Cosa cambia", "Chi"],
          rows: [
            ["L’**Editor** del brano › **Esperto** › **Accordi**, **Trasponi per la band**", "La tonalità del brano, la sua griglia accordi e gli accordi del testo, per tutti, quando salvi.", "Admin"],
            ["La pagina del brano (**Accordi**, **Spartito**), il lettore e Live, − tonalità +", "Solo quello che mostra il tuo schermo. Per la band il brano resta nella sua tonalità. Viene ricordato per ogni brano su questo dispositivo.", "Tutti"],
          ],
        },
        {
          type: "steps",
          title: "Trasporre per tutta la band",
          items: [
            "Apri la pagina del brano, tocca **Editor**, poi **Esperto** e la scheda **Accordi**.",
            "Sotto **Trasponi per la band**, tocca **Abbassa di un semitono** (−) o **Alza di un semitono** (+). Il numero in mezzo mostra di quanto ti sei spostato.",
            "Tocca **Salva**. La band viene avvisata che tonalità e accordi sono cambiati.",
          ],
        },
        {
          type: "steps",
          title: "Trovare il BPM",
          items: [
            "In **Aggiungi brano**, oppure nell’**Editor** del brano › **Esperto** › **Tempi**, tocca **Tap** a tempo con il brano. Dopo due tocchi il BPM si compila; accanto al pulsante vedi quante volte hai toccato.",
            "Oppure tocca **BPM dalla registrazione**, se il brano ha una registrazione caricata. Il tempo viene calcolato sul tuo dispositivo. Nell’editor, tocca **Salva** per tenerlo.",
            "Se il risultato è la metà o il doppio del tempo reale, tocca ÷2 o ×2.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Hai scelto una registrazione per un brano senza BPM, in **Aggiungi brano** o in **Facile** nell’editor? L’app ne propone uno, per esempio “Dalla registrazione: circa 96 BPM (stimati).” Tocca **Usalo** per inserirlo, poi controllalo battendo il tempo.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Il tempo ricavato dalla registrazione è una stima: l’app dice “Stimato dalla registrazione: verificalo battendo il tempo.”",
        },
      ],
    },
    {
      id: "chord-editor",
      title: "Modifica gli accordi di un brano",
      summary: "Metti gli accordi sulle parole con un tocco, spostali trascinandoli e copiali da una sezione all’altra.",
      roles: ["admin"],
      kind: "task",
      keywords: ["editor accordi", "modificare accordi", "aggiungere accordo", "spostare accordo", "copiare accordi", "ireal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, tocca il brano, poi **Editor**, **Esperto** e la scheda **Accordi**. In **Facile** funziona allo stesso modo sotto **Testo e accordi** (“Tocca una parola per aggiungere un accordo”). Puoi toccare anche **Modifica accordi** nell’intestazione del lettore: si apre l’editor degli accordi da solo.",
            "Tocca una parola. La barra in basso mostra **Accordo su “…”** e gli accordi che il brano usa già.",
            "Tocca un accordo per metterlo sulla parola, oppure scrivine uno nuovo in **Nuovo accordo, es. F#m7** e tocca **Aggiungi**. Tocca **Nessun accordo** per toglierlo. Tocca **Fatto** per chiudere la barra.",
            "Per spostare un accordo, trascinalo su un’altra parola.",
            "Per segnare chi canta una riga, usa **Voce** nella stessa barra: vedi [[mark-voice-parts]].",
            "Per riusare gli accordi di una strofa, tocca **Copia accordi da…** sopra una sezione e scegli la sezione da cui copiarli.",
            "Se il brano ha una chart iReal, tocca **Da iReal (…)** sopra una sezione per mettere sulle sue righe gli accordi della sezione corrispondente.",
            "Tocca **Annulla** per tornare indietro di un passo (accanto a **Salva** nell’editor del brano, in alto a destra nell’editor degli accordi da solo). Quando hai finito, tocca **Salva**, oppure **Salva accordi** nell’editor degli accordi da solo.",
          ],
        },
        {
          type: "list",
          title: "I controlli dell’editor",
          items: [
            "**Sistema il formato** compare quando i nomi delle sezioni o gli accordi non sono nel formato della band; basta un tocco per correggerli.",
            "“Non presenti nella chart iReal: …” elenca gli accordi del testo che la chart non suona mai.",
            "“Gli accordi suonano in …, il brano è in ….” compare quando gli accordi non corrispondono alla tonalità del brano, con un pulsante per trasporli.",
          ],
        },
        {
          type: "p",
          text: "Gli accordi hanno bisogno di un testo. Se non c’è, l’editor del brano ti chiede di aggiungere prima le parole in **Parole**; l’editor degli accordi da solo offre **Aggiungi il testo**, che apre l’**Editor** della pagina del brano sul testo (oppure dice “Aggiungilo nella pagina del brano, nel suo Editor, poi torna per gli accordi.”). Dopo il salvataggio la band riceve una push che gli accordi sono cambiati.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Nell’editor degli accordi da solo, **Salva accordi** è sempre visibile. Dopo il salvataggio dice “Accordi salvati” e resta aperto; se il salvataggio non va a buon fine, l’errore compare subito sopra **Salva accordi** con **Riprova**. Se esci con modifiche non salvate, l’app chiede “Salvare le modifiche?” con **Salva**, **Scarta** e **Continua a modificare**. Se qualcun altro ha salvato lo stesso testo mentre lo modificavi, l’editor lo dice e tiene le tue modifiche: tocca **Carica l’ultima versione** per vedere le sue (le tue vanno perse) o **Salva la mia** per salvare le tue sopra le sue.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica gli accordi della band per tutti." },
            { role: "member", text: "Non ha l’editor degli accordi. Propone una correzione con **Suggerisci una modifica** (vedi [[suggest-a-change-to-a-song]])." },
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
            ["**Seconda voce**", "Una linea colorata sotto le parole."],
            ["**Cori**", "Corsivo e più tenue, con una barra colorata a sinistra."],
            ["**Tutti**", "Grassetto: cantano tutti."],
            ["**Parlato**", "Maiuscoletto, in grigio."],
          ],
        },
        {
          type: "list",
          title: "Dove le vedi",
          items: [
            "Nel lettore del brano, in Live e sulla spia da palco di un dispositivo a doppio schermo.",
            "Una legenda in cima al brano nomina le parti che usa e chi canta ciascuna, per esempio “Cori · Sam, Alex”. Compare solo se il brano ha delle parti.",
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
        { type: "shot", id: "voice-parts-stage", caption: "Un brano con le parti vocali in Live: la legenda in alto, le righe dei cori in corsivo con una barra, la seconda voce sottolineata." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Segna chi canta ogni riga",
      summary: "Nell’editor del brano o nell’editor degli accordi, tocca una riga o alcune parole e scegli Voce principale, Seconda voce, Cori, Tutti o Parlato.",
      roles: ["admin"],
      kind: "task",
      keywords: ["scelta voce", "segnare i cori", "armonia", "seconda voce", "modificare le parti", "voce", "parti vocali"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, tocca il brano, poi **Editor**, **Esperto** e la scheda **Voci** (funziona anche su **Accordi**). Ce l’ha anche l’editor degli accordi che si apre da **Modifica accordi** nel lettore.",
            "Tocca una parola della riga che vuoi segnare. La barra in basso mostra **Voce** sopra gli accordi.",
            "Lascia **Tutta la riga** per segnare la riga intera. Per segnare solo alcune parole, tocca **Solo queste parole**, poi tocca le altre parole della stessa riga.",
            "Tocca una parte: **Voce principale**, **Seconda voce**, **Cori**, **Tutti** o **Parlato**. Le parole prendono subito il suo aspetto.",
            "Per togliere una parte, tocca una delle sue parole e scegli **Voce principale**.",
            "Tocca **Salva** (nell’editor degli accordi da solo, **Salva accordi**).",
          ],
        },
        {
          type: "list",
          title: "Lascia che te le suggerisca l’app",
          items: [
            "Nei testi incollati o importati, una riga tutta tra parentesi, come “(ooh, yeah)”, sembra un coro. Una riga che inizia con “All:” sembra cantata da tutti insieme.",
            "L’editor degli accordi e la scheda **Parole** dell’editor dicono allora, per esempio, “2 righe sembrano cori o parti di tutti.”",
            "Tocca **Segna le parti vocali** per segnarle. Non cambia niente finché non tocchi.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Segna le parti per tutta la band." },
            { role: "member", text: "Vede le parti. Per chiedere una modifica, usa **Suggerisci una modifica** (vedi [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Una parte vocale segnata nell’editor: Tutta la riga o Solo queste parole, poi le cinque parti." },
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
            "Apri un brano che ha le parti vocali: nel lettore del brano, oppure in Live. Per un brano che non ha ancora parti vocali, aprilo dalla sua pagina: **Chi canta cosa** è sotto l’ultima riga.",
            "Nella legenda in cima al testo, tocca **Chi canta cosa**. Ogni cantante ha una riga con il suo colore, per esempio “Lena P. · Lead” o “Sam O. · Cori”.",
            "Per aggiungere un cantante, tocca **Aggiungi una voce**, tocca un membro, scrivi la sua parte in **La sua parte**, per esempio “Armonia sopra”, e tocca **Aggiungi**. Un brano può avere tutte le voci che servono.",
            "Tocca un nome, poi tocca sotto il nome le parti che canta e le righe del testo che canta: ogni riga che tocchi prende il colore di quel cantante. Tocca di nuovo una riga per toglierla.",
            "In un gig, scegli **Ogni gig** per salvarlo sul brano, oppure **Solo questo gig** per questa scaletta, per esempio quando canta un sostituto.",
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
            "Nel testo, ogni riga mostra il nome di chi la canta nel suo colore, e ogni cantante può tenere accese solo le proprie righe ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Indica chi canta cosa, per il brano o per un solo gig." },
            { role: "member", text: "Vede i nomi nella legenda e accanto a ogni riga. Non può cambiarli." },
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
            "Apri un brano con le parti vocali nel lettore del brano, oppure in Live.",
            "**La mia parte** nella legenda è attivo: le tue righe restano accese e le altre sono un po’ attenuate.",
            "La prima volta, un suggerimento dice “Le righe che non canti sono attenuate. Tocca Tutti per vederle tutte.” Tocca **Ho capito**.",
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
      summary: "Porta dentro una griglia accordi e il testo dal forum di iReal Pro, da un file o dagli appunti.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["importare testo", "incollare testo", "chordpro", "musicxml", "griglia accordi", "importare file"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          items: [
            "In **Aggiungi brano**, tocca **Altre opzioni**, poi **Aggiungi testo e accordi**. Nella pagina di un brano, tocca **Editor**, poi **Esperto**, la scheda **Struttura** e **Importa accordi e testi**.",
            "Scegli una scheda: **Dal forum**, **Da file** o **Testo**.",
            "**Da file**: tocca **Scegli un file** e scegli un file MusicXML (.musicxml, .mxl), ChordPro (.cho, .chordpro, .pro), di testo (.txt) o con i tempi delle righe (.lrc). **Da un file**, subito sopra le parole, apre lo stesso posto.",
            "**Testo**: tocca **Cerca il testo** per una ricerca sul web con titolo e artista già scritti. Copia le parole, torna qui e tocca **Incolla dagli appunti**, oppure incollale nella casella e tocca **Anteprima**. **Cerca il testo** e **Incolla il testo** sono anche subito sopra le parole in **Aggiungi brano** e nell’**Editor** del brano.",
            "Controlla l’anteprima e tocca **Usa questo testo**, oppure **Indietro**. In **Aggiungi brano** il pulsante diventa allora **Testo e accordi aggiunti**; nell’editor una scheda **Testo** mostra la prima riga e quante righe sono, con **Anteprima testo** e una X per rimuoverlo.",
            "Tocca **Aggiungi brano**, oppure **Salva** nell’editor.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Il testo compare sempre prima in anteprima. Se il brano ha già un testo, l’anteprima avvisa che verrà sostituito. Se chiudi il foglio con un testo che non hai ancora usato, prima te lo chiede.",
            "Una griglia accordi da sola viene collegata subito, senza anteprima.",
            "Quello che arriva dall’importazione compila solo i campi vuoti: titolo, artista, tonalità e tempo che hai già scritto restano.",
            "Quando incolli, le righe vuote separano le sezioni; gli accordi sopra le parole o tra [parentesi quadre] restano con loro.",
            "Quello che la pagina lascia attorno alle parole (come crediti, link e pulsanti) viene tolto, e l’anteprima dice cosa. Un testo senza nomi delle sezioni viene diviso in strofe, pre-ritornelli e ritornelli. Tocca **Modifica il testo** nell’anteprima per correggere.",
            "**Annulla** rimette il testo di prima, finché non cambi di nuovo le parole.",
            "BandWith legge gli appunti solo quando tocchi incolla. Quello che stavi scrivendo resta su questo dispositivo mentre cerchi, anche se il telefono chiude l’app; un file scelto va scelto di nuovo.",
            "Un file **.lrc** ha le parole con un tempo per ogni riga. L’anteprima propone **Usa testo e tempi**, **Usa solo il testo** e, quando il brano ha già queste parole, **Aggiungi solo i tempi**: le tue parole e i tuoi accordi restano. Dopo il salvataggio, Live accende ogni riga al suo momento senza che nessuno tocchi.",
            "Live conta in battiti, quindi ai tempi servono i BPM del brano: se mancano, l’app li chiede, o li stima dalla registrazione del brano e tu li controlli. I tempi valgono per una registrazione: se la tua ha un’altra durata, o se le righe hanno già i loro tempi, l’anteprima lo dice prima.",
            "**Cerca il testo** ha bisogno di segnale. Incollare funziona anche senza, come aggiungere un brano nuovo. Una modifica a un brano fatta senza segnale resta sul dispositivo e parte quando il segnale torna.",
            "Da iReal Pro sul tuo dispositivo: Condividi › Esporta › MusicXML, salvalo in File, poi usa **Da file**.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "I testi e le griglie che importi li vede solo la tua band. Importa solo materiale che hai il diritto di usare.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Importa in qualsiasi brano mentre lo aggiunge o dal suo **Editor**." },
            { role: "member", text: "Non ha l’importazione. Manda testo o accordi all’admin con **Suggerisci una modifica** (vedi [[suggest-a-change-to-a-song]])." },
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
          title: "Nelle app per telefono e tablet",
          items: [
            "In **Aggiungi brano**, tocca **Altre opzioni**, poi **Aggiungi testo e accordi** (nella pagina di un brano, **Editor** › **Esperto** › **Struttura** › **Importa accordi e testi**) e resta su **Dal forum**. Per aggiungere brani nuovi direttamente dal forum, tocca invece **Da iReal Pro** in **Aggiungi brano**.",
            "Controlla il titolo in **Cerca nel forum** e tocca **Cerca nel forum di iReal Pro** (senza titolo il pulsante dice **Sfoglia il forum di iReal Pro**). Il forum si apre dentro l’app, già sulla sua ricerca del brano.",
            "Tocca il link di un brano o di una playlist. Gli accordi tornano subito.",
            "Oppure incolla un link irealb:// in **Link di iReal Pro**.",
          ],
        },
        {
          type: "steps",
          title: "Sul web",
          items: [
            "In **Aggiungi brano**, tocca **Altre opzioni**, poi **Aggiungi testo e accordi** (nella pagina di un brano, **Editor** › **Esperto** › **Struttura** › **Importa accordi e testi**) e resta su **Dal forum**. Per aggiungere brani nuovi direttamente dal forum, tocca invece **Da iReal Pro** in **Aggiungi brano**.",
            "Controlla il titolo in **Cerca nel forum** e tocca **Cerca nel forum di iReal Pro** (senza titolo il pulsante dice **Apri il forum di iReal Pro**). Il forum si apre in una finestra accanto all’app, già sulla sua ricerca del brano.",
            "Trascina il link di un brano o di una playlist dalla finestra del forum sulla casella (che dice **Rilascia qui il link**).",
            "Oppure copia il link e tocca **Incolla link**, o incollalo in **Link di iReal Pro**. La finestra del forum si chiude appena il link è dentro.",
          ],
        },
        {
          type: "p",
          text: "Il link di una playlist si apre con tutto l’elenco (“… · 12 brani”), mai ristretto al tuo titolo; scrivi in **Cerca un brano** per restringere un elenco lungo. Nell’importazione per un singolo brano, tocca il brano da usare. In **Aggiungi brano** › **Da iReal Pro**, i brani con il nome che hai cercato sono già spuntati: spuntane altri, e **Importa 2 brani** porta dentro insieme quelli spuntati. **Cambia** torna al link.",
        },
        {
          type: "list",
          title: "Cosa viene importato",
          items: [
            "Gli accordi e la forma (sezioni, battute, ritornelli), più tonalità, stile, tempo e tempo in chiave. Niente melodia e niente testo.",
            "Titolo, compositore (come artista), tonalità e BPM compilano i campi vuoti del brano.",
            "La chart compare nelle viste **Testo e accordi** e **Griglia accordi** del lettore, e l’editor degli accordi può usarla per posizionare gli accordi.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Se il browser blocca la finestra del forum, consenti i pop-up per BandWith e riprova.",
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Il forum non si può aprire dentro la pagina, quindi si apre in una finestra accanto all’app, sulla sua ricerca. Riporti il link trascinandolo sulla casella, con **Incolla link** o incollandolo." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Apri una chart MusicXML da un’altra app",
      summary: "Manda un file MusicXML a BandWith e collega la sua griglia accordi a un brano.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["apri in", "condividi", "musicxml", "file ricevuto", "collegare chart"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "In un’altra app (per esempio iReal Pro o File), condividi o apri un file MusicXML con BandWith.",
            "BandWith apre il foglio **File ricevuto**. Gli admin vedono **Collega la griglia accordi**; i membri vedono **Suggerisci la griglia accordi**.",
            "Scegli il brano a cui appartiene. Usa **Cerca un brano** per cercarlo. Se il brano ha già una chart, l’app avvisa che verrà sostituita.",
            "Tocca **Apri gli accordi** per controllarla, oppure **Fatto**.",
          ],
        },
        {
          type: "list",
          items: [
            "Per un brano nuovo, aggiungi prima il brano: il file ti aspetta in **Importa accordi e testi** › **Da file** › **File ricevuto**, dove **Usalo** lo collega.",
            "Tocca **Scarta il file** se non ti serve.",
            "Una partitura con il testo ma senza sigle degli accordi non dà nessuna chart; per usarne il testo, apri l’**Editor** del brano › **Esperto** › **Struttura** › **Importa accordi e testi** › **Da file**.",
            "Se i tuoi brani non si caricano, il foglio dice “Impossibile caricare i tuoi brani” con **Riprova**. Non ti dice mai che il repertorio è vuoto quando semplicemente non è riuscito a leggerlo.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "La chart viene collegata subito al brano della band." },
            { role: "member", text: "La chart arriva all’admin come suggerimento. Il brano della band non cambia finché non lo accetta." },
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
            "In **Aggiungi brano**, tocca **Scrivilo**, poi scrivi qualche lettera del titolo o dell’artista: sotto il campo compaiono i brani della nostra lista.",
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
            { role: "member", text: "Non vede questi pulsanti." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Ascolta una registrazione, apri una partitura o un link",
      summary: "Suonare un brano sulla sua pagina, con il conteggio e l’evidenziazione che si muove, e aprire i suoi file.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["riprodurre", "audio", "mini player", "registrazione", "spotify", "youtube", "spartito pdf"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Apri il brano e tocca la pagina: **Riproduci** è in basso. Sul telefono, il pulsante rotondo sulla riga di un brano lo fa partire dalla lista.",
            "Il conteggio mostra come si conta, poi il brano parte: la riga e l’accordo che si suonano si accendono e la pagina scorre con loro. **Evidenziazione mobile** in **Le mie impostazioni** lo spegne.",
            "Per partire da un altro punto, tieni premuta una riga o una battuta, oppure tocca **Opzioni**, **Altro**, **Suona da un punto**.",
            "Tocca la pagina per **Pausa**; **Stop** torna all’inizio.",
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
            "Apri il brano nel lettore (**Testo** o **Griglia accordi**) o in Live.",
            "Tocca **Aggiungi nota** (in Live, **Nota**). **Le mie note** si attivano da sole; la prima volta un foglio spiega cosa sono: tocca **Ho capito**.",
            "Una barra in fondo allo schermo dice **Tocca la riga dove vuoi la nota**: tocca la riga che vuoi, oppure **Tutto il brano** per una nota su tutto il brano. **Annulla** per uscire.",
            "Più veloce: tieni premuta una riga per mezzo secondo. Si apre **Nota su questa riga**: tocca **Nota per me**. Mentre guidi un brano in Live, tenere premuta una riga chiede invece di spostare la band: tocca **Opzioni**, poi **Nota**.",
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
            "Con **Le mie note** attivo, tocca **Aggiungi file** e scegli una registrazione o una partitura.",
            "Compare come chip sotto la barra. Toccalo per aprirlo; tocca la sua X e conferma per toglierlo.",
          ],
        },
        {
          type: "p",
          text: "Per condividere una nota con la band, tocca **Suggerisci alla band** nel foglio della nota. Arriva all’admin come suggerimento, insieme alla riga su cui era.",
        },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "In Live la barra mostra **Nota** e un’icona per **Aggiungi file**, così sta su una riga sopra il testo." }],
        },
      ],
    },

    // ───────────────────────────── Suggestions ─────────────────────────────
    {
      id: "suggest-a-song",
      title: "Suggerisci un nuovo brano",
      summary: "Proponi un brano per il repertorio; un admin lo approva o lo rifiuta.",
      roles: ["member"],
      kind: "task",
      keywords: ["proporre brano", "suggerire brano", "richiesta brano", "idea per un nuovo brano"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "Nel Repertorio, su **Brani**, tocca **Suggerisci un brano**.",
            "Scrivi il **Titolo del brano \\*** (l’unico campo obbligatorio) e l’**Artista originale**. Per farlo ascoltare alla band, incolla un link in **Link (YouTube, Spotify o una registrazione)**.",
            "Tocca **Suggerisci un brano**. Il foglio si chiude e si apre la pagina del brano.",
          ],
        },
        {
          type: "list",
          title: "Cosa succede dopo",
          items: [
            "Il brano compare nel Repertorio con l’etichetta **Proposto**, per tutti nella band.",
            "Gli admin della band ricevono una push: “Brano suggerito · …”. Più brani suggeriti nello stesso minuto mandano una sola push.",
            "Quando un admin lo approva, passa a **In studio** e ricevi una push. Se viene rifiutato, il brano e i suoi file vengono eliminati e ricevi una push con il motivo dell’admin, se l’ha scritto.",
          ],
        },
        {
          type: "p",
          text: "Il foglio lo dice: “Un admin vede il tuo suggerimento e lo aggiunge ai brani della band.” Per un brano già in libreria, manda testo, accordi o una nuova tonalità con [[suggest-a-change-to-a-song]].",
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
            "Nel Repertorio, tocca il brano, poi **Suggerisci una modifica** in fondo alla sua pagina. Su uno schermo stretto è in **Opzioni** (•••).",
            "Scegli **Testo o accordi**, **Tonalità, tempo o durata** oppure **Nota per la band**. Puoi compilarne più di uno: ogni scheda compilata mostra un numero sul suo pulsante, come **Nota per la band · 1**.",
            "Per una nuova tonalità, un nuovo tempo o una nuova durata, imposta **Tonalità**, **BPM** o **Durata**: la riga sotto dice cosa cambia, per esempio “BPM: da 96 a 104”. L’admin vede i nuovi valori e li applica con **Applica in Info sul brano**.",
            "Per testo o accordi, cambia il testo in **Testo con accordi**. Gli accordi vanno tra parentesi quadre prima della parola: [Am]parola. La riga sotto la casella dice cosa hai cambiato, per esempio “Accordi cambiati su 2 righe”.",
            "Aggiungi un **Messaggio per l’admin (facoltativo)** se può aiutare.",
            "Per una nota, scrivila in **Nota per tutta la band**.",
            "Tocca **Invia suggerimento**. Con più di una scheda compilata, il pulsante dice **Invia 2 modifiche** e le invia insieme; ognuna arriva come suggerimento a sé. Il foglio dice **Inviato all’admin** e si chiude.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Il brano della band resta uguale per tutti finché l’admin non accetta il tuo suggerimento.",
        },
        {
          type: "p",
          text: "Se chiudi il foglio con qualcosa di scritto, ti chiede **Inviare il tuo suggerimento?**: **Invia 2 modifiche** (o **Invia suggerimento**), **Tieni come bozza** o **Scarta**. La bozza resta su questo dispositivo e la ritrovi la prossima volta che suggerisci una modifica a quel brano. Se intanto il brano è cambiato, il foglio lo dice e mostra la bozza, con **Usa la mia bozza** o **Elimina la bozza**.",
        },
        {
          type: "p",
          text: "Puoi partire anche da una delle tue note: aprila e tocca **Suggerisci alla band**. La nota viene inviata insieme alla riga su cui era.",
        },
        {
          type: "p",
          text: "Gli admin ricevono una push che prende il nome dal tipo: “Correzione al testo · …”, “Correzione agli accordi · …” o “Nota per la band · …”.",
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
            "Nel Repertorio, su **Brani**, tocca **I miei suggerimenti**. La sua riga dice quanti aspettano l’admin.",
            "**In attesa** elenca quelli ancora aperti; **Rivisti** elenca gli altri con il loro esito.",
            "Toccane uno per vederlo. **Modifiche**, **Prima** e **Dopo** mostrano la differenza; uno già rivisto mostra il motivo dell’admin, se l’ha scritto.",
            "Per ritirare un suggerimento in attesa, tocca **Ritira il suggerimento**, poi di nuovo **Ritira il suggerimento** per confermare, oppure **Tienilo**.",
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
      summary: "Accetta, accetta con modifiche o rifiuta quello che propongono i membri, con un motivo se vuoi.",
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
            "Guarda **Modifiche** (righe aggiunte e tolte), **Prima** e **Dopo**. Per un nuovo brano, un elenco mostra cosa contiene, da controllare prima di decidere: **Testo**, **Griglia accordi** e **Spartito** si aprono con **Apri**, e **Registrazione** si ascolta con **Riproduci 2:58** (la sua durata).",
            "Se vuoi, scrivi un **Motivo (facoltativo, lo vedrà …)**.",
            "Tocca **Accetta**, **Accetta con modifiche** o **Rifiuta**.",
          ],
        },
        {
          type: "table",
          head: ["Pulsante", "Cosa succede"],
          rows: [
            ["**Accetta**", "La modifica viene applicata al brano della band. Un nuovo brano passa a In studio."],
            ["**Accetta con modifiche**", "Prima modifichi il testo, poi tocchi **Accetta con queste modifiche**; se tocchi **Indietro** con delle modifiche, ti chiede **Tenere le tue modifiche?**, con **Tieni** e **Scarta**. Per un nuovo brano si apre il foglio **Info sul brano**: cambia quello che ti serve e tocca **Salva**, e il brano viene accettato come l’hai modificato."],
            ["**Rifiuta**", "Non cambia nulla. Un nuovo brano suggerito viene eliminato, con i suoi file."],
          ],
        },
        {
          type: "list",
          items: [
            "Il membro riceve una push con l’esito e il tuo motivo.",
            "Se il brano è cambiato dopo il suggerimento, la schermata avvisa che stai confrontando con la sua versione attuale. Se qualcuno ha salvato il brano dopo che hai aperto il suggerimento, accettando una modifica al testo o agli accordi non si accetta niente: **Il brano è cambiato nel frattempo** mostra le due versioni. Tocca **Tieni il brano com’è adesso** (il suggerimento resta in attesa) o **Usa il suggerimento** (**Usa la tua versione** se stavi accettando con modifiche).",
            "Una nota per la band viene aggiunta alle note del brano. Una nuova tonalità, un nuovo tempo o una nuova durata mostrano i valori, con **Applica in Info sul brano** e **Rifiuta**: **Applica in Info sul brano** apre **Info sul brano** con i nuovi valori, e salvando lì il suggerimento è accettato. Non viene aggiunto alle note.",
            "Un suggerimento che contiene una griglia accordi sostituisce anche la chart del brano.",
            "I suggerimenti rivisti restano in **Rivisti**. Un elenco lungo mostra prima i più recenti: tocca **Carica suggerimenti precedenti** in fondo per vedere gli altri.",
            "Mentre l’elenco si carica, lo dice. Se non si carica, dice “Impossibile caricare i suggerimenti” con **Riprova**, mai che non c’è nulla da rivedere.",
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
            "Nel Repertorio, tocca **Scalette**, poi **Nuova scaletta**. Se non hai ancora scalette, puoi anche toccare **Crea la prima scaletta**.",
            "Scrivi un **Nome scaletta \\***, per esempio Serata jazz primo set, e tocca **Crea scaletta**.",
            "La nuova scaletta si apre, con la scelta dei brani in primo piano.",
            "Cerca, o tocca il chip di un genere per filtrare, spunta i brani, poi tocca **Aggiungi … brani**. Per aggiungerne altri dopo, apri la scaletta, tocca **Modifica**, poi **Aggiungi brani**.",
            "Per un secondo set, tocca **Nuovo set**: viene creato il Set 2 e si apre **Aggiungi brani** per quel set. Da lì ogni set ha il suo **Aggiungi brani al Set …** sotto i suoi brani.",
            "Per spostare un brano, tienilo premuto e trascinalo all’interno del suo set. Per spostarlo in un altro set, tocca :move: sulla sua riga e scegli il set. Tocca la X su una riga per toglierlo.",
            "Se vuoi, cambia il **Nome scaletta** in alto.",
            "Tocca **Salva scaletta**.",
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
        { type: "p", text: "Per provarla tutta, apri la scaletta e tocca **Suona la setlist**: si apre la pagina di ogni brano, uno dopo l’altro, e il brano dopo parte da solo. **Le mie impostazioni** lo spegne, con **Il prossimo brano parte da solo**. Oppure tocca un brano: la sua pagina si apre con il brano prima e quello dopo in basso, e uno scorrimento cambia brano. Può farlo chiunque nella band (vedi [[read-a-song]])." },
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
            { role: "member", text: "Apre le scalette in sola lettura: ordine, set, tonalità e durata, **Suona la setlist** e, in **Opzioni**, **Esporta scaletta in PDF**. Niente Modifica, niente Salva." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "La scaletta si apre nel secondo pannello, accanto all’elenco delle scalette." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "L’editor della scaletta con due set, ciascuno con il suo Aggiungi brani." },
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
            "Nel Repertoire, apri la scaletta. La tonalità di ogni brano è in fondo alla sua riga.",
            "Tocca la tonalità. Si apre **Tonalità in questa setlist**: − e + la spostano di un semitono alla volta.",
            "Tocca **Fatto**. La nuova tonalità è salvata per tutta la band, solo in questa scaletta.",
          ],
        },
        {
          type: "list",
          items: [
            "La riga mostra la nuova tonalità e di quanto si è spostata. Aperto da questa scaletta e in Live, il brano mostra gli accordi in quella tonalità.",
            "Per tornare alla tonalità del brano, riapri il foglio: un pulsante sotto la tonalità lo fa con un tocco.",
            "La tua tonalità (**La mia tonalità**) parte da quella in cui la scaletta suona il brano, e resta solo tua.",
            "Una registrazione, una base e uno spartito caricato non possono cambiare tonalità: restano come sono, e il foglio lo dice.",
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
      keywords: ["set", "set 1", "set 2", "modello", "scaletta salvata", "scaletta del gig"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "Una scaletta è un elenco ordinato di brani della band, diviso in set (Set 1, Set 2…), per esempio prima e dopo una pausa. Un brano sta in una scaletta una volta sola." },
        {
          type: "list",
          items: [
            "I set funzionano allo stesso modo nel Repertorio, nel modulo del gig e nella panoramica del gig: ogni set è un blocco con il suo **Aggiungi brani al Set …**, e **Nuovo set** sotto l’ultimo crea il set successivo.",
            "Per spostare un brano in un altro set, tocca :move: sulla sua riga e scegli il set, oppure **Nuovo set** per dargli un set tutto suo in fondo. Anche aggiungerlo da **Aggiungi brani al Set …** di un altro set lo sposta: i brani di un altro set mostrano **Nel Set …** e, una volta spuntati, **Si sposta dal Set …**.",
            "Il pulsante ••• di un set lo sposta su o giù o lo rimuove. I set sono numerati in ordine; un set senza brani non viene salvato.",
            "Ogni scaletta del Repertorio è una scaletta salvata. Un gig le propone sotto **Parti da una scaletta salvata** (**Sostituisci con una scaletta salvata** quando il gig ha già dei brani): prima quelle create nel Repertorio, poi **Da altri concerti**.",
            "Quando carichi una scaletta salvata in un gig, il gig riceve una sua copia, con il nome del gig (per esempio “Scaletta Rooftop Session”). Se poi cambi la scaletta del gig, quella da cui l’hai caricata non cambia.",
            "Ogni scaletta di un gig compare anche nel Repertorio sotto **Scalette**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica le scalette ovunque: nel Repertorio, nel modulo del gig, nella panoramica del gig e in Live." },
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
            "Apri la sezione **Scaletta e brani**.",
            "Per partire da una scaletta salvata, tocca **Parti da una scaletta salvata** e scegline una. Quando ci sono già dei brani, lo stesso pulsante diventa **Sostituisci con una scaletta salvata**.",
            "Per aggiungere brani, tocca **Aggiungi brani**, spuntali, poi tocca **Aggiungi … brani**. Per un brano che non è ancora nella libreria, scrivi il titolo e tocca **+ Aggiungi … come nuovo brano**.",
            "Per un altro set, tocca **Nuovo set**: si apre **Aggiungi brani** per quel set. Ogni set ha il suo **Aggiungi brani al Set …**; il suo pulsante ••• lo sposta o lo rimuove.",
            "Salva il gig.",
          ],
        },
        {
          type: "p",
          text: "Il gig riceve una sua scaletta, con il nome del gig. Quando modifichi un gig, la sua scaletta viene aggiornata e la formazione riceve una sola push con cosa è cambiato.",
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
            "Per aggiungere brani, tocca **Aggiungi brani** sotto il set (**Aggiungi brani al Set …** quando ce n’è più di uno). Spunta i brani, poi tocca **Aggiungi … brani**. I brani già in quel set mostrano **Nel set**; quelli di un altro set mostrano **Nel Set …** e, se li spunti, si spostano qui.",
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
            "**+ altri … brani** sotto l’anteprima apre la scaletta completa in sola lettura; **Modifica scaletta** in fondo al foglio passa alla modifica.",
            "La panoramica non modifica mai la scaletta: lì non ci sono maniglie né X. La pagina di un preventivo non ha la sezione della scaletta; i brani di una prova si aprono con **MODIFICA** accanto a **BRANI DA PROVARE**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifica la scaletta dei gig della band con **MODIFICA** accanto a **SCALETTA**." },
            { role: "member", text: "Vede i primi brani nella panoramica e la scaletta completa con **+ altri … brani**, in sola lettura. Senza scaletta, il foglio dice “L’admin della band non ha ancora collegato una scaletta.”" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet"], text: "La pagina del gig ha una sua scheda **SCALETTA** accanto a **PANORAMICA**, **RIDER & PALCO** e **SOLDI**. Per un admin quella scheda è l’editor stesso: trascina, togli e aggiungi brani direttamente lì, poi **Salva**." }],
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
            "Nel Repertorio, tocca **Scalette** e apri una scaletta.",
            "Tocca **Opzioni** (•••) in alto a destra, poi **Esporta scaletta in PDF**.",
            "Su un telefono, scegli dove mandarlo nel foglio di condivisione. Sul web, il PDF viene scaricato.",
          ],
        },
        { type: "p", text: "Il PDF riporta il nome della band, il nome della scaletta e ogni brano con artista, tonalità, BPM, durata e set." },
        { type: "p", text: "**Esporta scaletta in PDF** è in grigio finché la scaletta è vuota." },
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
            ["Brano aggiunto da un admin", "Il resto della band", "Avviso tra le notifiche, senza push"],
            ["Brano suggerito o modifica suggerita", "Gli admin attivi della band", "Push"],
            ["Suggerimento rivisto", "Il membro che l’ha proposto", "Push, con il motivo"],
            ["Scaletta riordinata in Live", "La formazione del gig, tranne chi ha spostato i brani", "Una push: “Scaletta aggiornata · <gig>”, come per un salvataggio dalla panoramica"],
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
      summary: "Una tabella di chi può leggere e chi può cambiare repertorio, scalette e Live.",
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
            ["Aggiungere un brano alla libreria", "Sì, come Pronto", "Lo suggerisce, come Proposto"],
            ["Modificare, trasporre per la band, modificare gli accordi, eliminare un brano", "Sì", "No: suggerisce una modifica"],
            ["Importare una lista di brani", "Sì", "No"],
            ["Rivedere i suggerimenti", "Sì, tutti quelli della band", "Vede solo i propri"],
            ["Le mie note e i miei file", "Solo i propri", "Solo i propri"],
            ["Leggere le scalette ed esportarle in PDF", "Sì", "Sì"],
            ["Creare, modificare, riordinare, eliminare scalette", "Sì", "No"],
            ["Aprire Live su un gig in programma, o Live su una prova in programma", "Sì, come leader", "Sì, come chi segue"],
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
            { role: "deputy", text: "Un sostituto non è membro della band: niente Repertorio e niente Live. Le sue date da sostituto mostrano data, orari, locale, ruolo e compenso offerto e, una volta ingaggiato, la scaletta del gig e i brani delle sue prove." },
          ],
        },
      ],
    },

    // ───────────────────────────── Stage ─────────────────────────────
    {
      id: "stage-mode",
      title: "Live",
      summary: "Una schermata nera, leggibile a colpo d’occhio, per suonare: il testo o gli accordi del brano corrente, la scaletta e, il giorno del gig, il programma della serata. Funziona ai gig e alle prove.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["palco", "giorno del gig", "live", "programma della serata", "go live", "modalità concerto", "prova", "Live", "prova live", "accordi grandi", "solo testo", "schermo intero", "opzioni"],
      related: ["lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Aprire Live",
          items: [
            "Apri un gig di band in arrivo e tocca **Live** in alto a destra. Il giorno del gig è il pulsante grande in basso, **Apri Live**.",
            "Oppure, il giorno del gig, tocca **Live** nella scheda **A seguire** della Home.",
            "Una prova di band in arrivo si apre in Live allo stesso modo.",
            "Per uscire, tocca la X (**Esci da Live**) in alto a destra, o **Esci da Live** in **Opzioni**.",
          ],
        },
        {
          type: "list",
          title: "Cosa c’è sulla schermata",
          items: [
            "Live si apre sul brano corrente. Una striscia in alto mostra chi guida, il posto del brano in scaletta e il titolo, la tonalità e i BPM, poi **Avanti** con il titolo del brano dopo, o **Ultimo brano**.",
            "Il brano occupa il centro, nella vista che hai scelto. Segue la band quando il brano cambia.",
            "In basso ci sono tre pulsanti: **Indietro**, **Avanti** e, in mezzo, uno che cambia secondo il tuo ruolo. L’admin che guida vede **Play**, **Stop** (in prova, **Pausa**), oppure **Guidi tu** su un brano senza BPM. Un membro vede **Stai seguendo**, **Torna ora** oppure **Segui**.",
            "Il pulsante rotondo sulla striscia è **Opzioni**. Lì c’è tutto quello che non ti serve a ogni battuta.",
            "Anche scorrendo il brano di lato vai al brano successivo o al precedente; lo fanno anche le frecce e Pagina su/giù, per le pedaliere voltapagina.",
          ],
        },
        {
          type: "list",
          title: "La scaletta e il programma della serata",
          items: [
            "Tocca la striscia per aprire la scaletta. Mostra **Live · …** con la data, il titolo del gig, il locale e la città.",
            "Il programma della serata: Carico, Soundcheck, Show e Fine con i loro orari, nel formato della tua lingua (“21:00”). Il prossimo è evidenziato come **A seguire · …**; quelli passati sbiadiscono.",
            "La **Scaletta** con numeri, titoli, tonalità e durata. Il brano corrente è evidenziato. I brani saltati stasera sono barrati.",
            "**Indietro** e **Avanti** sono in basso, con il pulsante **Luce del tempo** in mezzo e, per l’admin che guida, **Play**.",
            "Per tornare al brano, tocca la scheda con il nome della tua vista del brano (**Testo**, **Testo e accordi** o **Griglia accordi**), accanto a **Scaletta**.",
            "Dove c’è spazio (un telefono in orizzontale, un tablet in orizzontale, un dispositivo a doppio schermo aperto a libro), la scaletta resta invece in una colonna accanto al brano. Tocca lì un brano per andarci.",
          ],
        },
        {
          type: "list",
          title: "In Opzioni",
          items: [
            "La vista del brano: **Testo**, **Testo e accordi**, **Griglia accordi** o **Accordi grandi**. Vengono proposte solo le viste che il brano ha. Le prime tre sono le stesse del lettore del brano; **Accordi grandi** mostra solo l’accordo da suonare ora e il successivo, molto grandi, su un brano con accordi e BPM.",
            "**Dimensione testo**: − e + rimpiccioliscono o ingrandiscono il testo del brano.",
            "**La mia tonalità**: − e + spostano gli accordi di un semitono, solo per te.",
            "**Evidenziazione mobile**: mentre la band suona, l’accordo da suonare ora e la riga cantata si accendono. All’inizio è attiva; disattivala per nasconderla su questo dispositivo (vedi [[follow-the-tempo]]).",
            "**Luce del tempo** e **Conteggio**, sotto **Per le prove** (vedi [[stage-click]] e [[count-in]]).",
            "**Le mie note** mostra le tue note private sopra la versione della band.",
            "**Schermo intero** dà a Live tutto lo schermo: sparisce la barra di stato del telefono e, in un browser, le barre del browser dove lo permette. La striscia e i pulsanti restano.",
            "**Esci da Live** chiude Live.",
          ],
        },
        {
          type: "list",
          title: "A una prova",
          items: [
            "La stessa schermata, con il titolo e la data della prova nella scaletta.",
            "La scaletta sono i brani da provare della prova, nel loro ordine. Se non ne è stato scelto nessuno dice “Ancora nessun brano scelto per questa prova.”",
            "Testi, accordi, **La mia tonalità**, dimensione del testo, luce del tempo e **Le mie note** funzionano come a un gig.",
            "L’admin guida e i membri seguono, via internet e via Bluetooth, come in un gig. Chiunque sia nella prova può aprirla.",
            "Niente programma della serata (niente orari di carico, soundcheck, show o fine) e niente **Salta un brano**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "Live su un brano: la striscia in alto, il brano con i suoi accordi, e Indietro, il pulsante centrale e Avanti in basso." },
        { type: "shot", id: "music-rehearsal-live", caption: "Live a una prova: i brani da provare e gli accordi del brano corrente, senza programma della serata." },
        {
          type: "list",
          title: "Il timer della prova",
          items: [
            "L’admin tocca **Inizia la prova** in Live. Il tempo scorre per tutta la band: i membri lo vedono ma non lo comandano.",
            "**Pausa il timer** ferma il tempo (una pausa non conta) e **Riavvia il timer** lo fa ripartire; il brano ha la sua **Pausa**. **Termina** chiede prima: **Continua** o **Termina ora**.",
            "Alla fine tutti vedono il **Riepilogo della prova**: il tempo provato senza pause e i brani suonati (ogni brano a schermo mentre il tempo scorreva conta una volta). L’admin può ancora **Riprendi la prova**.",
            "La sessione viene salvata: chiudere Live o riavviare l’app la mantiene, e la pagina della prova la mostra sotto **SESSIONE DI PROVA**. Una prova ricorrente ha una sessione per data.",
            "Senza internet il tempo dell’admin continua e si salva quando torna online. Su un telefono a doppio schermo piegato come un laptop, lo schermo a terra mostra il tempo e, per l’admin, **Pausa il timer** / **Riavvia il timer** e **Termina la prova** (chiede: **Terminare la prova?**, **Continua** o **Termina ora**). Con il testo sullo schermo, dice il brano successivo. Finita la prova, **Riepilogo** riapre il riepilogo, che compare sempre sopra Live.",
          ],
        },
        {
          type: "list",
          title: "Note della prova",
          items: [
            "In Live tocca **Segna** quando qualcosa va sistemato: tiene il brano in corso e il minuto, e continuate a suonare.",
            "In pausa (o nel riepilogo) tocca **Da scrivere** e **Scrivi** su ogni segno: scegli su cosa lavorare (**Tempo**, **Tonalità**, **Finale**, **Solo**, **Da rivedere**, **Perfetto**, o **Ripetere una sezione** se il brano ha una struttura), aggiungi due parole e indica **Per chi è**.",
            "Ogni nota su un brano può dire **Dove nel brano**: una sezione e, se vuoi, una delle sue righe (**Riga (facoltativa)**).",
            "In Live puoi anche tenere premuta una riga del testo e toccare **Nota per la band**: la nota si apre già su quel brano, sezione e riga. Mentre guidi un brano, tenere premuta una riga chiede invece di spostare la band: tocca **Note**, poi **Nuova nota**.",
            "Gli admin scrivono per tutta la band o per qualsiasi membro; i membri per la band o per sé. Tutta la band legge tutte le note.",
            "Chi riceve una nota tocca **Provato** dopo averci lavorato; un admin tocca **OK** quando la band ce l’ha (anche l’autore, per una nota ai membri).",
            "**Modifica** apre la nota; **Elimina** la toglie per la band con **Nota eliminata** e **Annulla** per 10 secondi. Chiuderla con modifiche chiede prima “Salvare le modifiche?”.",
            "La pagina della prova elenca le note sotto **NOTE DELLA PROVA**, per brano. Le note arrivano subito agli altri telefoni in Live; senza internet restano sul telefono e partono quando torna online. Su un telefono a doppio schermo piegato come un laptop, lo schermo a terra ha un blocco note: **Segna**, un preset con un tocco, o **Scrivi…**.",
          ],
        },
        {
          type: "list",
          title: "Da studiare, e la prova dopo",
          items: [
            "Nella Home, l’elenco Tocca a te ha ogni brano con note aperte per te o per la band (**Da studiare: …**), dalla prova più recente; il suo pulsante apre la pagina del brano. **Da studiare** · **Vedi tutto** sotto l’elenco apre la pagina **Da studiare** (anche dal Repertorio e dalla pagina del brano), dove tocchi **Provato** su una nota per te. Su un telefono a doppio schermo piegato come un laptop, i brani sono in **Da fare** sulla scrivania.",
            "Nella pagina **Da studiare**, tocca l’occhio barrato su un brano per **Nascondi dalla Home**. Lo ritrovi sotto **Nascosto**; **Mostra nella Home** lo riporta. Lo vedi solo tu, su tutti i tuoi dispositivi, e una nuova nota sul brano lo rimette nella Home.",
            "La pagina del brano mostra **Dalle prove** sopra il brano, sotto la nota della band. Una nota **Tempo** o **Tonalità** che indica il valore (per esempio “Tempo: 96” o “Tonalità: Bb”) ha un pulsante: gli admin **Imposta sul brano: …** (dice **Salvata: …** e il brano mostra subito il nuovo valore), i membri **Suggerisci alla band**.",
            "La pagina della prova successiva mostra **DALL’ULTIMA VOLTA**: le note aperte delle prove precedenti sui suoi brani. Gli admin toccano **OK** quando la band ci è arrivata. In Live un badge su ogni brano apre le sue note dall’ultima volta.",
            "Quando un admin crea una prova, **Dalle note di prova aperte** propone i brani con note aperte come brani su cui concentrarsi, un tocco ciascuno. Un nuovo sondaggio di prova li sceglie già; togli quelli che non servono.",
            "Quando finisce una prova, chi ha brani da studiare riceve una sola push con quei brani (“Da studiare: …”), nella sua lingua; chi l’ha chiusa vede invece il riepilogo. **Notifiche push** nelle Impostazioni la spegne.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Live è disponibile per i gig della band in programma e per le prove della band in programma; non per preventivi, eventi passati o gig personali.",
            "Lo schermo resta acceso finché Live è aperto.",
            "Una scaletta senza testi e senza griglie di accordi non ha un brano su cui aprirsi: Live mostra il programma della serata e la scaletta, con **Schermo intero** e la X (**Esci da Live**) in alto a destra. **Esci da schermo intero** o Indietro lascia lo schermo intero.",
            "Senza scaletta, dice “Nessuna scaletta collegata a questo gig.”",
            "Nelle app per telefono e tablet, le scalette dei tuoi prossimi 7 giorni restano sul dispositivo, così Live funziona senza campo. Vedi [[live-mode-offline]].",
            "Sul web non si scarica nulla da solo, ma un gig che hai aperto mentre eri online resta salvato: Live si apre da quella copia senza campo.",
            "Senza internet e senza una copia sul dispositivo, dice “Offline: non è stato possibile caricare la scaletta.” con **Riprova**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Guida: avvia ogni brano con **Riproduci**, sposta il brano corrente della band, riordina la scaletta tenendo premuto e trascinando un brano, salta un brano per stasera e avvia la luce del tempo della band. Vedi [[lead-stage-mode]]." },
            { role: "member", text: "Segue il leader, guarda un altro brano per un momento, oppure resta per conto suo. Vedi [[follow-in-stage-mode]]." },
            { role: "deputy", text: "Niente Live per i sostituti: una volta ingaggiati, leggono solo la scaletta di quel gig e i brani delle sue prove." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "La scaletta in Live il giorno del gig, con la tonalità dei brani e Indietro / Avanti." },
      ],
    },
    {
      id: "lead-stage-mode",
      title: "Guida la band in Live",
      summary: "Da admin, avvia ogni brano con Play, sposta la band su un altro brano, cambia l’ordine e salta un brano per stasera.",
      roles: ["admin"],
      kind: "task",
      keywords: ["leader", "play", "brano successivo", "riordinare dal vivo", "trascinare", "togliere", "saltare un brano", "togliere un brano stasera", "la band ti segue", "sincronizzazione live", "sincronizza qui", "annulla"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Apri Live sul gig. Si apre sul primo brano, o su quello dov’eri se stasera hai chiuso Live: **Ricomincia dall’inizio** riporta la band al primo. Il tuo pulsante centrale in basso dice **Play**.",
            "Tocca **Avanti** o **Indietro**, oppure scorri il brano di lato, per portare la band al brano successivo o precedente. Dopo uno scorrimento, **Annulla: torna a …** resta visibile per 3 secondi.",
            "Tocca **Play** per avviare il brano: ogni telefono fa il conteggio, poi segue il brano dalla battuta 1. Il pulsante diventa **Stop** (vedi [[count-in]] e [[follow-the-tempo]]).",
            "In prova il pulsante diventa invece **Pausa**. Ferma il brano per tutti, anche l’audio della regia, e lascia accesa la riga: i membri leggono **In pausa**. **Riprendi** dà il conteggio alla band e riparte dall’inizio di quella battuta, scritta sotto il pulsante (“Ritornello · Battuta 2”); **Dall’inizio** ricomincia dalla battuta 1. Per riprendere da un altro punto, tieni premuta quella riga e tocca **Sì, da qui**. Una sezione in **Ripeti** continua a ripetersi dopo **Riprendi**. Un altro brano, o chiudere Live, dimentica la pausa. In concerto c’è solo **Stop**.",
            "Per saltare a un brano qualsiasi, tocca la striscia in alto per aprire la scaletta e tocca il brano (**Vai a …**).",
            "Per cambiare l’ordine, tieni premuto un brano nella scaletta finché si solleva, trascinalo nel nuovo posto e lascialo. Uno scorrimento veloce fa comunque scorrere l’elenco, e un tocco rende comunque corrente il brano.",
            "Per saltare un brano stasera, tocca **Salta un brano** sopra la scaletta, poi **Salta** accanto al brano. Il titolo viene barrato e **Indietro** / **Avanti** lo scavalcano. **Rimetti** lì accanto lo rimette.",
          ],
        },
        {
          type: "table",
          head: ["Stato nella scaletta", "Significato"],
          rows: [
            ["**Live**", "Stai guidando (**La band ti segue**): via internet oppure, senza internet, via Bluetooth (app per telefono e tablet)."],
            ["**Offline**", "Niente internet e niente Bluetooth: in questo momento non arriva niente alla band."],
            ["**Salvataggio…**, **Salvato**, **Non salvato**", "Dopo un trascinamento: il nuovo ordine viene salvato poco dopo l’ultima mossa. **Salvato** compare per un attimo, poi torna lo stato."],
          ],
        },
        {
          type: "list",
          items: [
            "Un brano senza BPM non può avere il conteggio: il pulsante dice **Guidi tu** e la band ti segue comunque da un brano all’altro.",
            "Senza internet, una riga in Live dice chi è collegato a te via Bluetooth: **1 telefono collegato a te**, **3 telefoni collegati a te**, oppure **Nessun telefono collegato: chiedi alla band di aprire Live**. Finché internet funziona questa riga non compare.",
            "I membri che aprono Live più tardi si allineano sul brano corrente.",
            "Un nuovo ordine vale per tutti, anche per i membri che sono per conto loro, e viene salvato nella scaletta del gig. Il gig dietro Live lo mostra subito.",
            "Chiudendo Live viene salvato uno spostamento ancora in attesa di salvataggio.",
            "Chiudendo Live si fermano anche il conteggio, la luce del tempo e un brano che avevi avviato con **Play**, su tutti i telefoni, via internet e via Bluetooth.",
            "Se più admin guidano insieme, vince l’ultima mossa.",
            "Saltare un brano vale solo per stasera: la scaletta del gig lo conserva. I membri che ti seguono lo vedono barrato e lo saltano anche loro, via internet o Bluetooth. Il telefono se lo ricorda per quel gig se chiudi Live e lo riapri.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Tieni il telefono sbloccato: Live tiene lo schermo acceso, e se il telefono del leader si blocca la sincronizzazione della band si ferma.",
        },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Segui il leader in Live",
      summary: "Da membro, lascia che il telefono dell’admin cambi i brani per te, guarda un altro brano per un momento, oppure resta per conto tuo.",
      roles: ["member"],
      kind: "task",
      keywords: ["seguire", "stai seguendo", "torna ora", "resto qui", "stai guardando", "per conto tuo", "sincronizzazione", "stesso brano"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Apri Live sul gig. Segui il leader: il pulsante al centro in basso dice **Stai seguendo**. Finché il leader non c’è, dice **In attesa del leader**.",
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
            "Senza internet, una riga in Live dice come sei collegato al leader: **Collegato al telefono del leader** vuol dire che lo segui via Bluetooth, **Non collegato: chiedi al leader di aprire Live** vuol dire che il tuo telefono non l’ha ancora trovato. Finché internet funziona questa riga non compare.",
            "**Offline** vuol dire che in questo momento non arriva niente al tuo telefono.",
            "Se compare **L’app del leader non è aggiornata: chiedi di aggiornarla**, stai comunque seguendo: al leader basta installare l’ultima versione di BandWith.",
            "Se compare **La band ha cambiato chi può guidare: collegati a internet una volta per seguire il leader.**, collegati una volta (Wi-Fi o dati) con Live aperto: il telefono riceve la modifica e torna a seguire il leader.",
            "Se compare **Leader non ancora verificato: collegati a internet una volta per controllarlo.**, stai seguendo, ma il tuo telefono non può ancora controllare che il leader sia un admin della band: collegati una volta (Wi-Fi o dati) con Live aperto. Fino ad allora il conteggio non ti arriva senza internet.",
            "Se compare **Leader non ancora verificato: chiedi al leader di collegarsi a internet una volta.**, stai seguendo, ma il telefono del leader non è più stato online da quando Live ha la nuova protezione: il leader si collega una volta con Live aperto. Fino ad allora il conteggio non ti arriva senza internet.",
            "Se guidi tu e compare **I telefoni con l'app aggiornata non possono ancora verificarti: collegati a internet una volta con Live aperto.**, senza internet ti possono seguire solo i telefoni con versioni precedenti di BandWith: collegati una volta (Wi-Fi o dati) con Live aperto e i telefoni della band potranno verificare che sei tu.",
            "Se guidi tu e compare **Non sei più admin di questa band: deve guidare un altro admin.**, il tuo ruolo nella band è cambiato: i telefoni con l'ultima versione di BandWith non ti seguono. Chiedi a un admin di aprire Live e guidare.",
            "Versioni precedenti dell'app: quando cambia il ruolo di un admin (diventa membro o lascia la band), un concerto i cui leader erano già verificati aspetta che un admin con l'ultima versione lo apra online una volta. Fino ad allora, i telefoni con l'ultima versione mostrano **La band ha cambiato chi può guidare: collegati a internet una volta per seguire il leader.** per quel concerto e senza internet non seguono nessuno. I concerti che nessuno ha ancora guidato con l'ultima versione non cambiano.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Usa la luce del tempo in Live",
      summary: "Un metronomo visivo lungo il bordo dello schermo, a tempo su tutti i telefoni della band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["metronomo", "luce del tempo", "click", "conteggio", "tempo", "bpm", "battito"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "In Live, tocca **Opzioni**. Sotto **Per le prove**, tocca **Luce del tempo** (**Avvia la luce del tempo**).",
            "Un bagliore lampeggia lungo il bordo dello schermo a ogni battito, più forte sul primo della battuta.",
            "Tocca di nuovo **Luce del tempo** (**Ferma la luce del tempo**) per fermarla. Nella scaletta (tocca la striscia), lo stesso pulsante sta tra **Indietro** e **Avanti** e mostra il BPM del brano.",
          ],
        },
        {
          type: "table",
          head: ["Chi lo avvia", "Cosa succede"],
          rows: [
            ["Admin", "La luce del tempo parte su tutti i telefoni in Live, a tempo con quella del leader."],
            ["Membro", "La luce del tempo parte solo sul tuo telefono."],
            ["Membro, mentre va la luce del tempo del leader", "Il pulsante la nasconde o la mostra sul tuo telefono (**Nascondi la luce del tempo su questo dispositivo**, **Mostra la luce del tempo**)."],
          ],
        },
        {
          type: "list",
          items: [
            "La luce del tempo è solo visiva: non c’è suono. Non blocca i tocchi sullo schermo.",
            "I battiti per battuta vengono dal **Tempo (metro)** del brano, altrimenti dalla sua griglia accordi, altrimenti 4/4. In 6/8 e 12/8 lampeggia sui movimenti puntati. Per dare il conteggio alla band, vedi [[count-in]].",
            "Un brano senza BPM non può avviare la luce del tempo (**Nessun BPM per questo brano**). Aggiungi il BPM nell’**Editor** del brano › **Esperto** › **Tempi**.",
            "Passando a un altro brano, la luce del tempo del brano precedente si nasconde.",
            "Quando il leader chiude Live, la luce del tempo della band si ferma su tutti i telefoni, via internet e via Bluetooth.",
            "I telefoni restano a tempo entro circa 20–40 ms: va bene per un conteggio iniziale e come riferimento di tempo, non come click in cuffia.",
            "Senza internet, la luce del tempo del leader arriva comunque ai telefoni collegati al suo via Bluetooth, nelle app per telefono e tablet. In Live una riga dice allora **Collegato al telefono del leader**. Se il leader resta fuori portata per più di 10 secondi, la luce del tempo si ferma sul tuo telefono. Riparte a tempo quando torna a portata. Sul web la luce del tempo della band ha bisogno di internet. Vedi [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Prepara un brano per il conteggio",
      summary: "Dai a un brano il suo tempo (metro), la durata del conteggio, il movimento su cui entra la band, e se lo fa partire una base.",
      roles: ["admin"],
      kind: "task",
      keywords: ["tempo in chiave", "metro", "6/8", "7/8", "conteggio", "anacrusi", "levare", "base", "sequenza", "battute"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Apri la pagina del brano, tocca **Editor**, poi **Esperto** e la scheda **Tempi**. Se il brano non ha ancora un BPM, impostalo in **BPM**.",
            "Scegli il **Tempo (metro)**: 4/4, 3/4, 2/4, 5/4, 6/8, 9/8, 12/8, 5/8 o 7/8.",
            "Sotto **Conteggio: i click prima di partire**, scegli **1 battuta** o **2 battute**. Due battute vanno bene per i brani lenti: la prima battuta conta a metà tempo.",
            "La riga sotto dice dove entra la band. **Prima nota sul tempo 1** è il primo movimento della battuta. Se il brano parte prima, tocca − (**Un movimento prima**): in 4/4, **Prima nota sul tempo 4** è un movimento prima della battuta. Tocca + (**Un movimento dopo**) per tornare indietro.",
            "Se il brano si suona con una base, attiva **Suonato con una base**: la band segue l’ordine della registrazione, e la base parte allineata alla battuta 1 dopo il conteggio.",
            "Tocca **Salva** in basso: BPM, tempo (metro) e conteggio si salvano insieme.",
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
            { role: "admin", text: "Imposta il tempo, il conteggio e la base per la band." },
            { role: "member", text: "Vede il risultato in Live. Non può cambiarlo." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "La scheda Tempi dell’editor: il BPM, il tempo (metro), il conteggio, il movimento su cui parte il brano e Suonato con una base." },
      ],
    },
    {
      id: "count-in",
      title: "Dai il conteggio alla band",
      summary: "Il leader tocca Play e ogni telefono mostra lo stesso conto alla rovescia nel tempo del brano, poi VIA dove entra la band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["conteggio", "conto alla rovescia", "contare", "dare il quattro", "1 2 3 4", "partire insieme", "primo movimento", "vibrazione", "metronomo", "count-in"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Guida il conteggio",
          items: [
            "In Live, vai al brano.",
            "Tocca **Play**, il pulsante centrale in basso. Sotto leggi il tempo del conteggio, per esempio “Conteggio · 100 BPM”.",
            "Dopo 1,5 secondi, ogni telefono in Live conta nel tempo del brano, in una striscia in alto: un numero grande a ogni movimento e una linea che si riempie battuta dopo battuta. Sotto, il brano resta leggibile, con la prima riga già accesa. Se non c’è testo né griglia da leggere, il numero è ancora più grande.",
            "La band entra sul **VIA**. Sull’ultimo movimento lo schermo mostra **Primo accordo** con l’accordo da cui partire. Il conto alla rovescia sparisce da solo e ogni schermo segue il brano dalla battuta 1.",
            "Per fermarlo prima della fine, tocca **Stop**. Si ferma su tutti i telefoni.",
          ],
        },
        {
          type: "table",
          head: ["Tempo (metro)", "Cosa mostra il conto alla rovescia"],
          rows: [
            ["4/4", "4 3 2 1 VIA"],
            ["3/4", "3 2 1 VIA"],
            ["2/4", "2 1 VIA"],
            ["5/4", "5 4 3 2 1 VIA"],
            ["6/8, 12/8", "I movimenti puntati come numeri grandi (2 o 4), le crome come puntini piccoli."],
            ["5/8, 7/8", "I movimenti raggruppati come nella griglia, per esempio 2+2+3: corto, corto, lungo."],
          ],
        },
        {
          type: "list",
          title: "Come conta",
          items: [
            "Con **2 battute** impostate sul brano, la prima battuta conta a metà tempo e la seconda a tempo.",
            "Un brano che parte prima del movimento 1 (per esempio **Prima nota sul tempo 4**) ha il **VIA** sulla sua prima nota, non sull’1.",
            "La band conta alla rovescia (4 3 2 1, il modo predefinito) o in avanti (1 2 3 4). Lo sceglie il leader sotto **Per tutta la band** nelle opzioni del conteggio, e ogni telefono della band conta così.",
            "Quando finisce il conteggio, il brano parte dalla battuta 1 su ogni telefono (dopo **Riprendi**, dalla battuta in cui era in pausa) e l’evidenziazione si muove con la band (vedi [[follow-the-tempo]]). Se la luce del tempo è in corso, continua a tempo. Il conteggio non avvia mai la luce del tempo da solo.",
          ],
        },
        {
          type: "list",
          title: "Sul tuo telefono (facoltativo)",
          items: [
            "In Live, tocca **Opzioni**, poi **Conteggio** sotto **Per le prove**, per aprire le opzioni. Nella scaletta (tocca la striscia), **Conteggio** è sulla stessa riga di **Scaletta**. Le opzioni restano salvate su questo dispositivo.",
            "**Vibra a ogni tempo**: più forte sul primo movimento della battuta, per chi non può guardare lo schermo.",
            "**Suono in cuffia**: **Disattivata** o **Click**. Il click suona solo in cuffia o negli in-ear. Per sentirlo ad alta voce, attiva **Anche dall’altoparlante del telefono**; in un browser serve questo interruttore per sentirlo.",
          ],
        },
        {
          type: "list",
          title: "Basi e brani senza BPM",
          items: [
            "Un brano impostato come **Suonato con una base** ha il conteggio come tutti gli altri: **Play** c’è, e la base parte allineata alla battuta 1 della band.",
            "Mentre la regia suona l’audio dei brani, **Play** c’è comunque: il file della regia parte con la band, dopo il conteggio.",
            "Un brano senza BPM non può avere il conteggio: il pulsante del leader dice **Guidi tu**. Aggiungi il BPM nell’**Editor** del brano › **Esperto** › **Tempi**.",
          ],
        },
        {
          type: "list",
          title: "Senza internet",
          items: [
            "Nelle app per telefono e tablet il conteggio passa anche via Bluetooth: ogni telefono collegato a quello del leader mostra lo stesso conto alla rovescia sullo stesso movimento. **Stop** lo ferma su tutti i telefoni.",
            "Su ogni telefono servono il Bluetooth acceso e il gig aperto una volta con internet prima della serata: vedi [[stage-bluetooth-sync]]. In un browser il conteggio ha bisogno di internet.",
            "Un telefono che si collega a metà conteggio entra sul movimento giusto, mai dall’inizio. Se si collega troppo tardi, non mostra niente.",
            "Se il leader esce dalla portata durante il conteggio, il conto alla rovescia arriva da solo fino al **VIA**. Un conteggio ancora sullo schermo dopo 10 secondi fuori portata sparisce.",
            "Su ogni telefono serve l’ultima versione di BandWith. Un telefono con una versione precedente continua a seguire i brani e la luce del tempo via Bluetooth, ma senza internet non mostra il conto alla rovescia; se la versione precedente è quella del leader, non lo mostra nessuno.",
            "Se il leader perde internet a metà conteggio, **Stop** non arriva a un membro che è ancora online: quel telefono conta fino al **VIA**.",
          ],
        },
        {
          type: "list",
          title: "Buono a sapersi",
          items: [
            "Un telefono che riceve il messaggio in ritardo si unisce al conto alla rovescia sul movimento giusto.",
            "Passare a un altro brano, o chiudere Live, ferma su tutti i telefoni un conteggio ancora in corso.",
            "I telefoni restano a tempo entro circa 20–40 ms.",
            "Un membro può chiudere il conto alla rovescia sul proprio schermo con **Nascondi**.",
            "Un telefono che mostra la scaletta quando parte il conto passa da solo al brano, se c’è un testo o una griglia da leggere. Chi è per conto suo resta dov’è, e la regia tiene la scaletta.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Avvia e ferma il conteggio per tutta la band, e sceglie se la band conta alla rovescia o in avanti." },
            { role: "member", text: "Lo vede sul telefono, può nasconderlo lì, e sceglie la vibrazione o un click in cuffia per il proprio dispositivo." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "Il conteggio su ogni telefono: in alto il numero del movimento, sotto il brano con la prima riga accesa, in basso il pulsante del leader che lo ferma." },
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
            "Il leader tocca **Play** in Live. La band riceve il conteggio e il brano parte dalla battuta 1 su ogni telefono (vedi [[count-in]]).",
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
            "Tocca **Stop** per finire; in prova, **Pausa** lo ferma e tiene il punto. Anche passare a un altro brano lo ferma, e così chiudere Live.",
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
          text: "Il portatile o il tablet di un admin, collegato al mixer, fa da regia: è l’unico dispositivo che suona l’audio dei brani. Quando suona un brano, tutti gli schermi in Live passano a quel brano, anche fuori dall’ordine della scaletta. I telefoni dei membri non suonano mai.",
        },
        {
          type: "p",
          text: "Un admin può affidare la regia a un membro per un solo gig o una sola prova: apri l’evento, tocca **Regia** sotto la scaletta (sul tablet è anche nella prima scheda), poi il nome del membro: riceve una notifica sul telefono. Quel membro accende la regia in Live come un admin, solo per quell’evento, e dal suo schermo esce con **Torna a Live**. Suona l’audio e muove gli schermi di tutti; suonare un brano fuori scaletta e salvare un nuovo ordine restano agli admin. **Solo gli admin** la riprende; torna agli admin anche se quel membro lascia la band. Per cambiarla serve internet.",
        },
        {
          type: "steps",
          title: "Prima del gig",
          items: [
            "Dai a ogni brano una **Registrazione** (un file audio) nel suo **Editor**: in **Facile**, oppure in **Esperto** › **Parole** › **File**. I brani senza muovono comunque la band, ma non suona niente.",
            "Collega il dispositivo al mixer (vedi i consigli sul cavo più sotto) e attiva Non disturbare, così le notifiche non escono dall’impianto.",
            "Nei giorni prima, con internet, apri il gig o le prove: sotto la scaletta, **Audio su questo dispositivo** conta i brani già qui (per esempio 3/11). Tocca **Scarica l’audio** per scaricare gli altri. Nell’app sul telefono parte da solo quando apri l’app con internet nei 3 giorni prima di un gig confermato o delle prove. Con **Solo con Wi-Fi** attivo aspetta il Wi-Fi. I file restano sul dispositivo e non finiscono nel backup del telefono.",
            "Apri il gig mentre sei online, apri Live e tocca **Opzioni** › **Regia: audio da qui** (con una scaletta senza testi né griglie, lo stesso pulsante è una barra nella schermata Live). Il dispositivo scarica l’audio della serata: una barra mostra a che punto è, e l’anello attorno al :play: di ogni brano si riempie mentre scarica.",
            "Aspetta che **Audio pronto** conti tutti i brani (per esempio 11/11): da lì suona anche senza internet. Se un brano non si scarica, la regia te lo dice (vedi sotto).",
          ],
        },
        {
          type: "steps",
          title: "Sul palco",
          items: [
            "Tocca :play: su un brano per suonarlo. Lo schermo di tutti passa a quel brano e mostra **In riproduzione** con il tempo.",
            "La regia ha uno schermo tutto suo: la scaletta a sinistra, il brano a destra nella vista che scegli (**Testo**, **Testo e accordi**, **Griglia accordi**, **Accordi grandi**; sul telefono **Scaletta** apre la lista). Tocca un brano nella lista, scorri il brano o usa le frecce per prepararlo: si muove solo il tuo schermo, la band e l’audio restano dove sono finché **Play in sync** porta tutti lì. A fine brano il successivo è già pronto. **Pausa** mette in pausa; **Stop** va tenuto premuto, così un tocco per sbaglio non ferma la musica. **Torna ad admin** chiede conferma e lascia suonare l’audio; il pulsante a tutto schermo nella barra della regia riapre lo schermo. Mentre un brano è in attesa, sopra compare **In attesa · non inviato** e il pulsante grande dice su quale brano salteranno tutti.",
            "**Play in sync** funziona come **Play** in Live: la band riceve il conteggio, poi l’audio e tutti gli schermi partono insieme sulla battuta 1, con gli accordi e la riga cantata accesi sul movimento. Il pulsante grande diventa **Stop** e ferma il brano per tutta la band; in prova dice **Pausa**, poi **Riprendi** e **Dall’inizio**, come in Live. Un brano senza BPM non può avere il conteggio: il suo audio suona da solo.",
            "Un brano senza audio, o che qui non si può suonare, lo dice sul player, e **Riproduci** diventa **Riproduci il prossimo** con il primo brano che si può suonare. Intanto la band lo suona dal vivo.",
            "Per un brano che non è in scaletta, tocca + (**Suona un brano fuori scaletta**) e sceglilo dal repertorio. Entra in scaletta subito dopo il brano attuale, per tutti.",
            "Per passare la regia, l’altro admin tocca **Regia: audio da qui** sul suo dispositivo e poi **Prendila**: il tuo audio si ferma. **Disattiva** chiude la regia sul tuo dispositivo. Mentre un brano suona, **Disattiva** va tenuto premuto (**Tieni premuto per disattivare**), come **Stop**. Se lasci Live mentre l’audio suona (**Esci da Live**, Indietro o un’altra scheda), prima ti chiede **Fermare l’audio della band?**: **Resta in Live** lo lascia suonare, **Ferma ed esci** lo ferma.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "Lo schermo della regia: la scaletta a sinistra, Paper Boats in attesa a destra, e Play in sync." },
        {
          type: "table",
          head: ["Chi", "Cosa vede"],
          rows: [
            ["La regia (un admin, o il membro scelto per l’evento)", "Il player, :play: su ogni brano con l’audio, dove esce il suono (**Uscita**) e quanti brani sono pronti."],
            ["Gli altri admin e i membri", "Il brano in play, con **In riproduzione** o **In pausa** e il tempo. Se sei su un altro brano, **Vai** ti porta lì."],
            ["Tutti, quando la regia esce", "La striscia sparisce. Live funziona come prima."],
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
          text: "Se il cavo si stacca, il suono può fermarsi o passare all’altoparlante del dispositivo. L’app mostra subito un avviso: ricollega il cavo.",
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
      title: "Live senza internet (Bluetooth)",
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
            "Sul palco, tutti aprono Live. Senza internet, una riga in Live dice com’è il collegamento: il leader vede per esempio **3 telefoni collegati a te**, i membri vedono **Collegato al telefono del leader**. Finché internet funziona la riga non compare.",
          ],
        },
        {
          type: "list",
          title: "Quando non si collega",
          items: [
            "**Consenti il Bluetooth per restare con la band quando cade internet.** (il leader vede **Consenti il Bluetooth così la band ti segue anche quando cade internet.**): BandWith non ha il permesso di usare il Bluetooth. Tocca il pulsante accanto: **Apri Impostazioni** su iPhone e iPad, **Consenti** su Android. Questa riga compare anche quando internet funziona.",
            "**Bluetooth spento: attivalo dal Centro di Controllo per restare sincronizzato senza internet.** su iPhone e iPad. Su Android dice **Bluetooth spento: attivalo per restare sincronizzato senza internet.**, con il pulsante **Attiva**.",
            "**Non collegato: chiedi al leader di aprire Live**: il tuo telefono non ha ancora trovato quello del leader. Il leader vede **Nessun telefono collegato: chiedi alla band di aprire Live**.",
            "**Questo dispositivo ha una scaletta vecchia: collegati a internet una volta per seguire il leader.** Compare quando sono stati aggiunti o tolti brani dopo l’ultima volta che il telefono ha caricato la scaletta. Un nuovo ordine da solo va bene. Fino ad allora questo dispositivo non segue i brani del leader. La luce del tempo, il conteggio e il punto del brano del leader gli arrivano comunque via Bluetooth finché il telefono del leader è a portata. Vai a mano al brano del leader: la luce del tempo e l’evidenziazione mobile compaiono su quel brano.",
            "**L'ora di questo dispositivo e quella del leader sono molto diverse: imposta data e ora automatiche su entrambi.** I messaggi del leader portano la sua ora; se è molto avanti rispetto a questo dispositivo non vengono seguiti, perché un telefono potrebbe falsificarla.",
            "**Questo dispositivo non può seguire il leader senza internet.** (il leader vede **Questo dispositivo non può guidare la band senza internet.**): il Bluetooth di questo dispositivo non è in grado di farlo.",
            "Quando qualcuno lascia la band, ogni gig in arrivo riceve una nuova chiave Bluetooth. I telefoni con una versione vecchia di BandWith tengono la chiave vecchia e senza internet non trovano gli altri: dopo aver aggiornato BandWith, apri il gig una volta mentre sei online.",
            "Per una riga che dice che il leader non è ancora verificato, o che la band ha cambiato chi può guidare, vedi [[follow-in-stage-mode]].",
          ],
        },
        {
          type: "p",
          text: "Il conteggio passa via Bluetooth solo tra telefoni con l’ultima versione di BandWith: un telefono con una versione precedente continua a seguire i brani e la luce del tempo, e senza internet non mostra il conto alla rovescia. Vedi [[count-in]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Ogni gig ha una sua chiave segreta, data solo ai membri attivi della band. Solo i telefoni con la chiave trovano il leader e accettano i suoi messaggi.",
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Niente sincronizzazione Bluetooth, e gli admin non vedono un browser come pronto. Non si scarica nulla da solo, ma un gig che hai aperto mentre eri online resta salvato: Live si apre da quella copia senza campo." }],
        },
      ],
    },
    // ─────────────────────────── Without signal ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Usa Live senza campo",
      summary: "Il tuo telefono tiene le scalette dei tuoi prossimi 7 giorni, con testi, accordi e le tue note, così Live funziona senza campo.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["offline", "senza campo", "senza segnale", "senza internet", "download", "scaletta offline", "modalità aereo", "seminterrato", "cantina", "7 giorni", "automatico"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "p",
          text: "In molti locali non c’è campo. Nelle app per telefono e tablet, BandWith tiene sul tuo dispositivo le scalette dei tuoi prossimi 7 giorni, così Live si apre e funziona senza internet.",
        },
        {
          type: "list",
          title: "Cosa resta sul tuo dispositivo",
          items: [
            "Ogni gig e prova dei prossimi 7 giorni a cui partecipi e che ha una scaletta. I gig che hai rifiutato restano fuori.",
            "Per ogni brano: titolo, artista, tonalità, BPM, il testo con accordi e parti vocali, la griglia accordi e chi canta cosa.",
            "Le tue note e i tuoi file su quei brani. Non le note degli altri.",
            "La partitura PDF caricata dalla band su ogni brano, così **Apri la partitura** funziona senza segnale.",
            "In questo download non entrano mai compensi, contratti o preventivi.",
          ],
        },
        {
          type: "steps",
          title: "La prima volta, di’ sì una volta sola",
          items: [
            "Circa una settimana prima del gig ricevi una push, per esempio “La scaletta di sabato, pronta anche senza segnale · Scarica testi, accordi e strutture per The Loft, Brooklyn (11 brani). Tocca per vedere cosa include.”",
            "Toccala. Il gig si apre con un foglio: **La scaletta con te, anche senza campo.** Dice cosa viene salvato, dove, e quanto spazio occupa più o meno.",
            "Tocca **Scarica e lascia automatico**. Questa scaletta e le prossime si scaricano da sole, senza altre domande.",
            "Oppure tocca **Solo questa serata** (a una prova, **Solo questa prova**) per tenere solo questa.",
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
            "Apri il gig o la prova come sempre e tocca **Apri Live**, oppure **Live** nella Home il giorno dell’evento. Si apre dalla copia sul tuo dispositivo.",
            "Un’etichetta in alto dice **Offline · contenuti di …**, con l’ora in cui la copia è stata salvata.",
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
            "La copia viene cancellata il giorno dopo il gig, quando lasci la band o cambia il tuo ruolo, e quando esci dall’account, con i suoi file.",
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
          rows: [{ devices: ["web"], text: "Sul web l’app si apre anche senza campo, su un computer dove l’hai già usata. Non si scarica nulla da solo, ma un gig che hai aperto mentre eri online resta salvato, e Live si apre da quella copia. I tuoi file, la sincronizzazione Bluetooth e il download automatico ci sono solo nelle app per telefono e tablet: sul palco usa quelle." }],
        },
        { type: "shot", id: "live-pack-consent", caption: "La domanda della prima volta: Scarica e lascia automatico, Solo questa serata o Non ora." },
        { type: "shot", id: "live-offline-ready", caption: "Sotto la scaletta: Pronto offline e, per gli admin, quanti membri sono pronti." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Cambia la tua scelta offline nelle Impostazioni",
      summary: "Attiva o spegni i download automatici, aspetta il Wi-Fi, guarda lo spazio occupato e cancella ciò che è salvato.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["impostazioni", "offline", "solo wifi", "cancellare offline", "memoria", "spazio", "download automatico", "dati mobili", "giga", "hotspot", "a consumo"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Apri il menu, tocca **Impostazioni e account**, poi **Offline e live**.",
            "Attiva **Download automatico** per ricevere da sola ogni scaletta dei tuoi prossimi 7 giorni, con i suoi file. Spegnilo perché te lo chieda per ogni gig.",
            "Attiva **Solo con Wi-Fi** se quello che si scarica da solo deve aspettare il Wi-Fi: le scalette con i loro file, le registrazioni, i brani e i file e le registrazioni che si scaricano aprendo un gig. La rete mobile, un hotspot personale e un Wi-Fi che il dispositivo segna come a consumo non contano come Wi-Fi. Aprendo un gig con la rete mobile si salvano comunque testi, accordi e note (pochi KB). Quello che chiedi tu arriva sempre. Nel browser nessun file viene scaricato in anticipo; quando non sa dire se sei in Wi-Fi, **Scarica quello che manca** chiede prima.",
            "Per liberare lo spazio, tocca **Elimina tutto**, poi di nuovo **Elimina tutto** per confermare. Le scalette tornano quando apri il gig con il campo. **Registrazioni** mostra gli audio dei brani salvati su questo dispositivo; **Elimina registrazioni** li toglie solo da qui.",
            "**I tuoi prossimi 7 giorni** elenca i gig e le prove in arrivo, ognuno con ciò che c’è su questo dispositivo: per esempio **Pronto anche senza rete**, **Brani non ancora scaricati** o **Ancora nessuna scaletta**. Tocca **Scarica quello che manca** per avere il resto. Con **Solo con Wi-Fi** attivo e un Wi-Fi non certo, mostra quanto pesa e chiede: **Scarica ora** o **Aspetta il Wi-Fi**.",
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
        { type: "shot", id: "settings-offline-live", caption: "Impostazioni › Offline e live: Download automatico, Solo con Wi-Fi e Spazio occupato." },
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
            "Apri il gig o la prova. Sotto la scaletta, trova **Offline: … membri pronti su …**.",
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
          text: "Senza segnale puoi continuare a lavorare, in Live e nel resto dell’app. Ciò che scrivi viene salvato subito sul dispositivo e inviato appena torna il segnale.",
        },
        {
          type: "list",
          title: "Cosa aspetta sul dispositivo",
          items: [
            "Le tue note su un brano ([[my-notes-and-files]]).",
            "Una **Nota per la band** e le modifiche suggerite a un brano.",
            "Le note e i segni della prova.",
            "Il nuovo ordine della scaletta del leader in Live.",
            "Brani e scalette nuovi creati in Repertorio, e le modifiche alle scalette: ognuno mostra **In attesa di invio** nell’elenco finché non arriva alla band. I file richiedono una connessione: **Aggiungi senza il file** aggiunge ora il brano e il file più tardi. Senza segnale l’app non può controllare se un brano è già nella tua libreria, e te lo dice.",
            "Le modifiche a un brano (l’editor, gli accordi) e quelle alla scaletta fatte dalla pagina di un gig.",
            "I voti sulle date di prova, una nuova spesa di un gig, l’annullamento o l’eliminazione di un gig e le modifiche a stage plot e canali: vedi [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "Cosa vedi",
          items: [
            "Una barra in alto conta tutto ciò che aspetta su questo dispositivo, per esempio **Sei offline · 2 modifiche in attesa di segnale** (con una sola, **Sei offline · 1 modifica in attesa di segnale**). Se non c’è niente in attesa dice quando l’app si è aggiornata l’ultima volta, per esempio “Offline · aggiornato 19:05”, oppure **Sei offline · dati salvati** quando non lo sa. Compare anche sopra Live.",
            "La barra conta queste modifiche insieme a gig e prove creati o modificati senza campo (vedi [[offline-mode]]). I messaggi di chat non sono nel numero: ogni messaggio dice **In attesa di connessione** o **Non inviato** nella sua chat.",
            "Un’etichetta conta solo la parte di Live e prove, per esempio **2 modifiche in attesa di segnale**: se aspetta anche una modifica a un gig, il numero della barra è più alto. In Live l’etichetta è nella scaletta (tocca la striscia), sotto il titolo; la striscia stessa dice “Offline · contenuti di …” con l’ora in cui i brani sono stati salvati sul dispositivo. Nella pagina del gig o della prova sta sotto la scaletta, nella riga dell’offline.",
            "Dopo che il leader trascina un brano senza campo, lo stato dice **Salvato su questo dispositivo**, poi **Salvato** quando arriva alla scaletta della band.",
            "Se sei online e dopo mezzo minuto qualcosa non è partito, la barra dice **Non ancora inviato: 1 modifica**, con **Invia ora**. Se intanto qualcun altro ha cambiato la stessa cosa, scegli tu: **Elimina comunque** o **Annulla comunque** per un gig, **Usa il mio** o **Tieni il loro** per una spesa.",
            "Quando torna il campo, la barra dice **Di nuovo online · invio di 2 modifiche**, poi **Di nuovo online · tutto aggiornato**, e l’etichetta sparisce. Per inviare subito, tocca **Invia ora** nella barra: invia entrambi i tipi. Se una modifica a un gig o a una prova aspetta un nuovo tentativo, la barra dice **Di nuovo online · a breve l’invio di 1 modifica**. Finché il server non ha risposto, l’etichetta dice **2 modifiche in attesa di invio**.",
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
            "Una nota di prova che il server rifiuta non viene buttata via. Live dice **Una nota non è stata salvata**, e le parole della nota sono elencate nelle note della prova e in Impostazioni › Offline e live, con **Copia** e **Rimuovi**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "I membri vicini vedono subito il nuovo ordine del leader via Bluetooth, prima che venga salvato.",
        },
        { type: "shot", id: "stage-offline-banner", caption: "Live senza campo: in alto le modifiche in attesa di segnale, e l’etichetta che dice a quando risalgono i contenuti." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "Live su telefoni, tablet e dispositivi a doppio schermo",
      summary: "Come si dispone Live su ogni dispositivo e posizione.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["orizzontale", "ipad", "surface duo", "spia da palco", "posizione laptop", "schermo intero", "barra laterale", "voltapagine", "deck", "barra"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "Una colonna: la striscia in alto, il brano, e **Indietro**, il pulsante centrale e **Avanti** in basso. Su uno schermo stretto **Indietro** e **Avanti** sono solo frecce. Tocca la striscia per la scaletta e il programma della serata." },
            { devices: ["tablet", "web", "duoBook"], text: "Su uno schermo largo in orizzontale e su un dispositivo a doppio schermo aperto a libro, Live prende tutto lo schermo. Una colonna accanto al brano contiene il locale, **Scaletta** con tutti i brani (quello in corso evidenziato), l’accordo da suonare ora e il successivo in grande, il punto in cui è la band e una mappa delle sezioni del brano. Tocca un brano nella colonna per andarci. **Opzioni** si sposta in fondo alla riga in basso." },
            { devices: ["tablet"], text: "In verticale, un deck sopra il brano contiene un punto per ogni brano della scaletta, l’accordo di adesso e il successivo in grande, il punto in cui è la band, le sezioni per nome e l’attacco del brano successivo. Il testo va su due colonne quando lo schermo è abbastanza largo." },
            { devices: ["duoClosed"], text: "**Apri Live** si trova nella barra laterale; il giorno del gig è la sua azione principale. Live stesso nasconde la barra." },
            { devices: ["duoLaptop"], text: "Spia da palco: appoggia il dispositivo sul pavimento del palco come un monitor. Il brano è sulla metà verticale. La metà piana contiene l’accordo di adesso e il successivo, il punto in cui è la band, la mappa delle sezioni, l’attacco del brano successivo e i pulsanti. Anche le frecce e Pagina su/giù fanno avanzare, quindi funzionano i pedali voltapagine Bluetooth." },
            { devices: ["web"], text: "Funzionano la sincronizzazione live via internet e la luce del tempo. Niente sincronizzazione Bluetooth, e non si scarica nulla da solo: un gig che hai aperto mentre eri online si apre comunque in Live dalla sua copia. **Schermo intero** nasconde anche le barre del browser, dove il browser lo permette." },
          ],
        },
        { type: "p", text: "Una scaletta senza testi e senza griglie di accordi mantiene un layout più semplice su ogni dispositivo: il programma della serata e la scaletta, con **Schermo intero** ed **Esci da schermo intero**. Il tasto Indietro di Android ed Esc chiudono prima Live, non il gig sottostante." },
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
      q: "Ho trasposto un brano nel lettore. È cambiato per tutti?",
      a: "No. Trasporre nel lettore o in Live cambia solo il tuo schermo. Per cambiare la tonalità per la band, un admin usa Trasponi per la band nell’Editor del brano, in Esperto › Accordi.",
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
      a: "Sì. Le app per telefono e tablet conservano brani e scalette della band, così Live li ha anche senza campo; di’ sì una volta al download per tenere anche le tue note e i tuoi file dei prossimi 7 giorni. Il telefono del leader tiene la band sullo stesso brano via Bluetooth, con la luce del tempo e il conteggio. Sul web non si scarica nulla da solo e non c’è la sincronizzazione Bluetooth, ma ciò che hai aperto mentre eri online si apre comunque in Live.",
    },
    {
      q: "Il mio telefono scarica le scalette senza chiedere?",
      a: "No. La prima volta te lo chiede un foglio. Scegli Scarica e lascia automatico e le scalette successive si scaricano da sole. Puoi cambiarlo quando vuoi in Impostazioni › Offline e live.",
    },
    {
      q: "Le scalette sul mio telefono contengono compensi o contratti?",
      a: "No. Solo testi, accordi, strutture, parti vocali, gli spartiti PDF della band e le tue note e i tuoi file. Compensi, contratti, preventivi e le note degli altri membri non finiscono mai sul tuo telefono.",
    },
    {
      q: "Perché alcune righe del testo sono attenuate?",
      a: "È attivo La mia parte: le righe che non canti sono un po’ attenuate. Tocca Tutti in cima al brano per vederle tutte.",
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
      q: "Perché su un brano in Live non c’è il pulsante Play?",
      a: "Play è il pulsante del leader: i membri vedono invece Stai seguendo. Per il leader, un brano senza BPM non può avere il conteggio, quindi il pulsante dice Guidi tu: aggiungi il BPM nell’Editor del brano, in Esperto › Tempi. I brani suonati con una base hanno il conteggio come gli altri.",
    },
  ],

  glossary: [
    { term: "Repertorio", definition: "La libreria dei brani della band. Ogni membro attivo legge tutti i brani.", see: "repertoire-overview" },
    { term: "Pronto / In studio / Proposto", definition: "Lo stato di un brano: suonato dalla band, in fase di studio, oppure proposto da un membro e in attesa di un admin.", see: "song-menu-actions" },
    { term: "Scaletta", definition: "Un elenco ordinato di brani della band per un gig o un’occasione, scritto dagli admin.", see: "build-a-setlist" },
    { term: "Set", definition: "Una parte di una scaletta, per esempio prima e dopo una pausa (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Scaletta salvata", definition: "Una scaletta del Repertorio da cui fai partire un gig; il gig riceve una sua copia.", see: "setlists-and-sets" },
    { term: "Accordi in linea", definition: "Accordi scritti tra parentesi quadre subito prima della parola su cui cadono, come [Am]parola.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "Un formato di testo per i testi con gli accordi tra parentesi. BandWith importa i file .cho, .chordpro e .pro.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "Un file di testo del brano con un tempo per ogni riga. BandWith importa i file .lrc, così Live accende le righe senza segnarle a mano.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "Un formato di file per le partiture. BandWith ne legge le sigle degli accordi e il testo.", see: "import-chords-and-lyrics" },
    { term: "Chart di iReal Pro", definition: "Una griglia accordi battuta per battuta con forma, tonalità, stile e tempo, importata da un link di iReal Pro.", see: "import-from-ireal-pro" },
    { term: "Vista del brano", definition: "Come viene mostrato un brano: Testo, Testo e accordi o Griglia accordi. Viene ricordata per dispositivo.", see: "read-a-song" },
    { term: "Griglia accordi", definition: "Solo gli accordi: le sezioni del brano con i loro accordi in caselle, oppure la chart iReal battuta per battuta.", see: "read-a-song" },
    { term: "Accordi grandi", definition: "Una vista del brano in Live: solo l’accordo da suonare ora e il successivo, molto grandi.", see: "stage-mode" },
    { term: "Trasponi per la band", definition: "Spostare tonalità, chart e accordi di un brano per tutti, dall’Editor del brano (Esperto › Accordi).", see: "transpose-and-tempo" },
    { term: "Le mie note", definition: "Note e file privati su un brano della band, visibili solo a te.", see: "my-notes-and-files" },
    { term: "Suggerimento", definition: "La proposta di un membro: un nuovo brano, una correzione al testo o agli accordi, oppure una nota per la band.", see: "review-song-suggestions" },
    { term: "Live", definition: "La schermata nera per suonare, a un gig o a una prova: il brano corrente, la scaletta e, il giorno del gig, il programma della serata.", see: "stage-mode" },
    { term: "Leader", definition: "In Live, l’admin della band i cui cambi di brano e di ordine arrivano a tutti i membri.", see: "lead-stage-mode" },
    { term: "Stai seguendo", definition: "Lo stato di un membro in Live: lo schermo resta sul brano e sul punto del leader. Dopo un’occhiata a un altro brano, Torna ora o Segui lo riporta lì.", see: "follow-in-stage-mode" },
    { term: "Luce del tempo", definition: "Il metronomo visivo di Live: un bagliore a ogni battito, a tempo su tutti i telefoni.", see: "stage-click" },
    { term: "Programma della serata", definition: "Gli orari di Carico, Soundcheck, Show e Fine, sopra la scaletta in Live.", see: "stage-mode" },
    { term: "Spia da palco", definition: "Live su un dispositivo a doppio schermo piegato come un laptop: il brano sulla metà verticale; gli accordi, le sezioni e i pulsanti sulla metà piana.", see: "stage-mode-on-devices" },
    { term: "Scaletta offline", definition: "La copia della scaletta di un gig o di una prova salvata sul tuo telefono per quando non c’è campo: testi, accordi, parti vocali e le tue note.", see: "live-mode-offline" },
    { term: "Parte vocale", definition: "Chi canta una riga o alcune parole: Voce principale, Seconda voce, Cori, Tutti o Parlato, ognuna con il suo aspetto.", see: "voice-parts" },
    { term: "La mia parte", definition: "La scelta nella legenda di un brano che tiene accese le righe che canti e attenua un po’ le altre. Tutti mostra ogni riga uguale. Resta salvata su ogni dispositivo.", see: "highlight-my-part" },
    { term: "Conteggio", definition: "Il conto alla rovescia su ogni telefono, nel tempo e nel metro del brano, che finisce con VIA dove entra la band.", see: "count-in" },
    { term: "Evidenziazione mobile", definition: "In Live, l’accordo da suonare ora e la riga cantata si accendono a tempo con il leader. All’inizio è attiva; ogni dispositivo può nasconderla in Opzioni.", see: "follow-the-tempo" },
  ],
};

export default music;
