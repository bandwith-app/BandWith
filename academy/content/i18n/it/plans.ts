import type { AreaText } from '../../types';

/** Paid plans (docs switch plans): the texts of ../../plans.ts, same ids and block order. */
export const plansTexts: AreaText['articles'] = [
  {
    id: "plans-overview",
    title: "I piani: Free, Pro e Bandleader",
    summary: "Cosa dà ogni piano a una band, cosa non ha mai limiti e chi paga.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["piano", "piani", "prezzi", "prezzo", "abbonamento", "gratis", "free", "pro", "bandleader", "limiti", "passare a pro", "a pagamento"],
    related: ["plan-screen", "plan-limits", "pro-trial", "choose-a-plan", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "p",
        text: "Il piano è della band, non di una persona. Ogni band parte su **Free**: musica, palco, persone e soldi sono gratis in ogni piano. **Pro** è per una band che lavora con i clienti, o che vuole il click separato dalla base. **Bandleader** dà Pro a più band gestite dalla stessa persona, con un solo pagamento. Quando si può scegliere un piano, un admin vede i prezzi e i numeri esatti in **Piano**.",
      },
      {
        type: "table",
        head: ["Piano", "Per chi"],
        rows: [
          ["**Free**", "Ogni band: tutto quello che serve per suonare, con un limite sulla quantità di poche cose"],
          ["**Pro**", "Una band che lavora spesso con i clienti, o che vuole il click separato dalla base: più eventi con clienti, admin, spazio e storico dei grafici, e nessun marchio BandWith sui documenti"],
          ["**Bandleader**", "Una persona che gestisce due o più band: Pro su ognuna, fino a un certo numero di band"],
        ],
      },
      {
        type: "list",
        title: "Cosa conta un piano",
        items: [
          "**Eventi con clienti questo mese**: un gig conta una volta sola, la prima volta che un preventivo o un contratto arriva al cliente. Il mese segue il fuso orario della band.",
          "**Admin**: quante persone gestiscono la band.",
          "**Spazio**: i file della band. Le note e i file personali dei membri non contano mai.",
          "Lo storico nei grafici di **Statistiche**.",
          "Il click separato dalla base, su un lato: con Pro.",
          "Il marchio “Fatto con BandWith” sui PDF dei preventivi e delle scalette.",
          "Quante band Free una persona gestisce come admin.",
        ],
      },
      {
        type: "list",
        title: "Mai limitati, su ogni piano",
        items: [
          "Brani, scalette, la schermata del brano e la regia, con la base così com’è.",
          "Le scalette salvate sul dispositivo per quando non c’è segnale.",
          "Membri e sostituti.",
          "Prove, sondaggi, chat, checklist e attrezzatura.",
          "Compensi, pagamenti ai musicisti, la panoramica dei soldi, le esportazioni e i documenti di fine anno.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Vede il piano e quello che la band usa, e sceglie o cambia il piano. Paga un solo admin; gli altri admin non pagano mai." },
          { role: "member", text: "Vede su quale piano è la band. I membri non pagano mai e non vedono mai i prezzi: un avviso sul piano dice loro di chiedere a un admin della band." },
        ],
      },
      { type: "note", tone: "tip", text: "Tornare a Free non elimina mai nulla. Quello che supera un limite di Free resta, leggibile e utilizzabile; solo le cose nuove oltre il limite aspettano che ci sia spazio." },
    ],
  },
  {
    id: "plan-screen",
    title: "Vedere il piano della tua band",
    summary: "La scheda del piano nella pagina Band mostra agli admin il piano della band; toccala per vedere cosa usa la band e cosa puoi fare dopo. I membri la vedono come una riga.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["piano", "impostazioni", "utilizzo", "indicatore", "spazio usato", "eventi con clienti", "admin", "abbonamento"],
    related: ["plans-overview", "plan-limits", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Apri **Band** (l’ultima scheda). Gli admin vedono la scheda scura **Il piano della tua band** dopo le loro cose, con il piano della band in cui sono. I membri vedono invece una riga dopo le loro cose: il piano della band e che lo gestisce l’admin.",
          "Tocca la scheda. Per un admin di una band Free mostra **Passa a Pro**.",
        ],
      },
      { type: "shot", id: "plans-screen", caption: "Il piano per un admin su Free: la prova, il pagamento e quello che la band usa." },
      {
        type: "list",
        title: "Cosa mostra la schermata",
        items: [
          "Il nome della band, il piano (**Free**, **Pro** o **Bandleader**) e una riga che lo descrive: i giorni che mancano alla fine di una prova, fino a quando dura un piano offerto da BandWith, oppure chi paga.",
          "Per gli admin, **Cosa usa la tua band**: **Eventi con clienti questo mese**, **Admin** e **Spazio**, ognuno con un indicatore. Un indicatore diventa rosso quando la band supera il numero.",
          "Quando la band può provare Pro: **Prova Pro gratis per … giorni** ([[pro-trial]]).",
          "Quando un piano si può scegliere da qui: **Scegli Pro per questa band** e, per un admin di due o più band, **Scegli Bandleader** ([[choose-a-plan]]).",
          "Per un admin di due o più band: il riquadro **Bandleader** ([[bandleader-plan]]).",
          "Per una band fondatrice: il riquadro **Band fondatrice** ([[founding-band]]).",
          "Per chi paga, admin o no: **Gestisci pagamento** o **Gestisci abbonamento**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Tutto quello che c’è qui sopra." },
          { role: "member", text: "Il nome del piano e “La tua band è su … Il piano lo gestisce l’admin: tu non paghi mai per la band.” Nessun indicatore, prezzo o pulsante. Un membro che paga per la band legge “Pagato da te.” e ha **Gestisci pagamento** o **Gestisci abbonamento**." },
        ],
      },
      { type: "p", text: "La stessa scheda è nella pagina **Band**. Prima che i piani partano, gli admin vedono anche nella Home un riquadro con il giorno in cui partono. Toccalo per aprire il piano, oppure tocca la X per nasconderlo." },
    ],
  },
  {
    id: "plan-limits",
    title: "Quando la band arriva a un limite",
    summary: "Cosa succede quando una band su Free non ha spazio per un nuovo evento con un cliente, un admin, un file o una band.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["limite", "niente spazio", "spazio pieno", "evento con cliente", "rendi admin", "passare a pro", "avviso sul piano", "storico statistiche"],
    related: ["plans-overview", "plan-screen", "pro-trial", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Quando un’azione ha bisogno di più spazio di quello che il piano ha, un foglio intitolato **Il tuo piano** dice che cosa è pieno. Quello che c’è già non viene toccato, e quello che stavi scrivendo resta salvato.",
      },
      { type: "shot", id: "plans-limit", caption: "Il foglio del limite per un admin, quando l’evento con clienti del mese è già usato." },
      {
        type: "table",
        head: ["Cosa è pieno", "Cosa succede"],
        rows: [
          ["Eventi con clienti questo mese", "**Niente spazio per un nuovo evento con un cliente questo mese**. Il preventivo o il contratto resta in bozza. Le revisioni, i nuovi invii e i documenti successivi dello stesso gig non contano mai un’altra volta."],
          ["Spazio", "**Lo spazio della band è pieno**. I file già caricati restano leggibili, riproducibili e scaricabili; un nuovo caricamento aspetta che ci sia spazio."],
          ["Admin", "**Nessuno spazio per un altro admin**. In **Membri**, **Rendi admin** è disattivato, con il numero di admin che il piano prevede."],
          ["Band Free che gestisci", "Un account gestisce come admin un numero limitato di band Free. Per gestirne un’altra, passa una delle tue a Pro, oppure lascia che la crei qualcun altro e ti inviti."],
          ["Storico dei grafici", "**Statistiche** mostra gli ultimi giorni compresi nel piano, con una riga che lo dice. Le esportazioni e la panoramica dei soldi non vengono mai tagliate."],
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Il foglio ha **Vedi il tuo piano** e **Non ora**, e **Prova Pro** quando la band può provare Pro." },
          { role: "member", text: "Il foglio indica l’admin, per esempio “Del piano si occupa Alex Kim, l’admin.”, con un pulsante per scrivergli, e **Chiudi**." },
        ],
      },
      { type: "note", tone: "tip", text: "Il foglio non si apre mai sopra la schermata del brano o la regia. Un conteggio che si rinnova ogni mese riparte il primo giorno del mese della band." },
    ],
  },
  {
    id: "pro-trial",
    title: "Provare Pro gratis",
    summary: "Avvia una prova di Pro per la tua band: senza carta, una volta per account.",
    roles: ["admin"],
    kind: "task",
    keywords: ["prova", "prova gratuita", "provare pro", "senza carta", "fine della prova di pro"],
    related: ["plans-overview", "plan-screen", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Apri **Band** (l’ultima scheda) e tocca la scheda **Il piano della tua band**.",
          "Sotto **Prova Pro gratis per … giorni**, tocca **Prova Pro**. La band è subito su Pro.",
        ],
      },
      { type: "p", text: "Anche il foglio di un limite offre la prova: lì tocca **Prova Pro**." },
      {
        type: "list",
        items: [
          "Non serve una carta, e alla fine della prova non viene addebitato nulla.",
          "Ogni account può avviare una sola prova. Una band che ha già avuto un piano non ha la prova.",
          "Nell’ultima settimana un riquadro nella Home dice quando finisce la prova (un tocco sul riquadro apre il piano), e una notifica arriva 7 giorni e 1 giorno prima.",
          "Quando finisce, la band torna su Free: non si elimina nulla. Per tenere Pro, sceglilo prima della fine ([[choose-a-plan]]).",
        ],
      },
    ],
  },
  {
    id: "choose-a-plan",
    title: "Scegliere Pro o Bandleader",
    summary: "Paga un piano sul web o nelle app per telefono e tablet, cambialo o disdicilo.",
    roles: ["admin"],
    kind: "task",
    keywords: ["comprare", "pagare", "abbonarsi", "passare a pro", "mensile", "annuale", "ogni anno", "annullare", "gestisci pagamento", "gestisci abbonamento", "ripristina acquisti", "fattura", "ricevuta"],
    related: ["plans-overview", "plan-screen", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "steps",
        items: [
          "Nella band che ha bisogno del piano, apri **Band** (l’ultima scheda) e tocca la scheda **Il piano della tua band** (**Passa a Pro** su Free).",
          "Sotto **Scegli Pro per questa band** (o **Scegli Bandleader**), tocca il pulsante mensile o quello annuale. Ognuno mostra il suo prezzo; sul web quello annuale dice anche quanto risparmi. Le eventuali tasse compaiono prima di pagare. Mentre il prezzo si carica i pulsanti dicono **Mensile** e **Annuale**.",
          "Paga nella finestra che si apre. Il prezzo ed eventuali tasse compaiono lì prima di pagare.",
          "Tornato nell’app, **Pagamento ricevuto, stiamo attivando il piano** resta finché il piano arriva, di solito in pochi istanti. Intanto non c’è nulla da comprare, e puoi lasciare la pagina.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["web"], text: "Il pagamento è un checkout sicuro nel browser. Le ricevute arrivano per email." },
          { devices: ["phone", "tablet"], text: "Il pagamento passa dal tuo account App Store o Google Play. Sotto i pulsanti: quando si rinnova il piano, **Termini di servizio**, **Informativa sulla privacy** e **Ripristina acquisti** (per un piano comprato su un altro dispositivo con lo stesso account dello store)." },
        ],
      },
      {
        type: "list",
        title: "Cambiare o annullare",
        items: [
          "Chi paga vede **Gestisci pagamento** (piani pagati sul web) o **Gestisci abbonamento** (piani pagati in uno store). Da lì cambi la carta, passi da mensile ad annuale o viceversa, oppure annulli.",
          "Da Pro a Bandleader: nell’App Store parte subito. Sul web e su Google Play disdici prima Pro, poi scegli Bandleader: copre la band quando Pro finisce.",
          "In uno store, un passaggio verso il basso o un cambio tra mensile e annuale parte al rinnovo successivo; lo store dice quando.",
          "Un piano annullato dura fino alla fine del periodo già pagato. Poi la band passa a Free: non si cancella nulla.",
          "Quando un pagamento non va a buon fine, chi paga lo vede in cima alla Home e in **Piano**, con l’ultimo giorno per aggiornare la carta. La band tiene il piano fino a quel giorno. Scegli **Aggiorna la carta**: non c’è nulla da comprare di nuovo.",
          "Quando due admin pagano tutti e due per la stessa band, ognuno legge in **Piano** e nelle notifiche quale piano è in uso. Alla band ne basta uno: va disdetto l’altro.",
        ],
      },
      { type: "note", tone: "privacy", text: "Per la band paga un solo admin. Gli altri admin e i membri non pagano mai, e i membri non vedono mai i prezzi." },
    ],
  },
  {
    id: "bandleader-plan",
    title: "Bandleader: Pro su ogni band che gestisci",
    summary: "Un piano per chi gestisce due o più band, e come le copre.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["bandleader", "più band", "tante band", "due band", "un solo pagamento", "band che gestisci"],
    related: ["plans-overview", "choose-a-plan", "several-bands"],
    body: [
      {
        type: "p",
        text: "**Bandleader** viene offerto solo a un admin di due o più band. Dà Pro alle band che gestisci come admin, fino a un certo numero di band, con un solo pagamento. Ogni band resta separata: il suo nome, i suoi brani, documenti, admin e spazio.",
      },
      { type: "shot", id: "plans-bandleader", caption: "Il riquadro Bandleader per un admin di due band." },
      {
        type: "list",
        title: "Il riquadro Bandleader in Piano",
        items: [
          "Una riga che confronta il piano con quello che ti serve: quando una sola band ha bisogno di Pro, dice che Pro su quella band costa meno.",
          "**Band che gestisci**: ogni band con una riga, per esempio **Coperta dal tuo piano Bandleader.**, **Su Free, a un limite di Free.**, oppure **Su Pro, pagato da un altro admin.** con il giorno da cui può entrare.",
        ],
      },
      {
        type: "list",
        title: "Come le band entrano ed escono",
        items: [
          "Una band su Pro che paghi nell’App Store entra subito, con il tempo non usato accreditato da Apple. Un Pro pagato sul web o su Google Play va annullato prima, e la sua band entra quando finisce. Una band su Pro pagata da un altro admin entra solo quando quel piano finisce: nessuno paga due volte e non si annulla nulla al posto di qualcun altro.",
          "Una band con il Pro offerto da BandWith lo tiene e non occupa un posto.",
          "Quando smetti di essere admin di una band coperta, resta coperta fino alla fine del periodo pagato, poi torna su Free.",
          "Quando torni a Pro, una delle band che gestisci tiene Pro e le altre tornano su Free quando parte il cambio. Non si cancella nulla.",
          "Gli altri admin delle band non pagano mai.",
        ],
      },
    ],
  },
  {
    id: "founding-band",
    title: "Le band fondatrici",
    summary: "Le band che hanno messo in calendario una prova o un gig prima dell’inizio dei piani hanno Pro per un periodo e mantengono un prezzo più basso.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["fondatrice", "fondatori", "primi iscritti", "sconto", "prezzo fondatori"],
    related: ["plans-overview", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Una band che ha creato almeno una prova o un gig prima dell’inizio dei piani è una band fondatrice. Dall’inizio dei piani è su Pro gratis per qualche mese, e i suoi admin vedono il riquadro **Band fondatrice** in **Piano** con la data di fine.",
      },
      {
        type: "list",
        items: [
          "Scegli Pro o Bandleader prima di quella data e il prezzo fondatori resta finché il piano resta attivo.",
          "Puoi abbonarti in qualsiasi momento di quei mesi gratuiti. Il primo pagamento è il giorno in cui ti abboni, e i mesi gratuiti finiscono lì. Se il piano finisce prima di loro, la band torna ai mesi gratuiti fino alla loro data.",
          "Passare da mensile ad annuale, o viceversa, lo mantiene. Anche un pagamento recuperato in tempo lo mantiene.",
          "Tornare a Free lo fa finire.",
          "Un admin di una band fondatrice ha il prezzo fondatori anche su Bandleader.",
        ],
      },
    ],
  },
];
