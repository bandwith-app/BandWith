# Contatore BandWith sulla home del telefono

Un widget privato, solo per te, nel look **Ink** (fondo nero, dettagli lime), in quattro misure:

- **piccolo**: iscritti e band di oggi, più la settimana in una riga;
- **medio**: iscritti e band di oggi, la settimana e il **totale di sempre** (iscritti e band); in fondo, in una riga, attivati e band a rischio;
- **grande** (dall'8 dicembre, "salute delle band"): in grande le **band attive** negli ultimi 7 giorni su tutte, accanto le **persone attive**; sotto l'**imbuto delle band** (create → con un evento → con 2+ persone → 2+ e attive in 7 giorni → paganti), una barra per passo; poi un riquadro arancione con le **band ferme da 14 giorni** (e quante hanno 2+ persone), verde se non ce n'è nessuna; in fondo gli **iscritti della settimana** contro la settimana prima (▲/▼) e le persone su **iOS · Android**;
- **extra large** (iOS 27, la misura 4 × 6): tutto il grande, e in più l'**imbuto delle persone** (iscritte → in una band → paganti), una barra divisa per **app** (iOS, Android, solo web, non noto; "stima" finché l'app non segnala da sé dove la si apre), i **14 giorni** di iscritti con questa settimana in lime pieno e il giorno record, e due **limiti** come barre: **posti beta** (o gli **utenti 30 giorni** appena passano il 70%) e **email del mese**.

Piccolo e medio restano come prima: accanto ai numeri di oggi il confronto con ieri alla stessa ora ("+1 vs ieri", "come ieri") e una ★ nei giorni record. In alto un pallino e due parole per i limiti dei piani (🟢 ok · 🟠 oltre 70% · 🔴 oltre 90%).

**Al tocco** si apre una pagina a tutto schermo: in cima le cose da leggere subito (band con 2+ persone ferme, con i loro nomi; errori dell'app; limiti vicini; un record), poi tre schede: **Oggi** (iscritti, attività, app e provenienza, errori, beta e limiti), **Band** (l'imbuto e ogni band con i suoi membri e lo stato: attiva, tranquilla, nuova, ferma) e **Soldi** (persone paganti e free, piani, MRR, eventi cliente, pagine gig). In fondo: **Indirizzo e token**, **Anteprime del widget**, **Cancella dal telefono** (toccane uno, poi **Fine** in alto). Solo nomi di band, mai persone o email.

Le band e gli account di test (GB Admin Band, Velvet Static, Gli Sprucidi, le App Review Band dell'account demo di Apple e i loro membri che non suonano in una band vera) non vengono mai contati. Mirage Music conta.

Il **token** è la chiave del contatore: lo crei sul Mac e da lì passa al telefono con gli appunti (iPhone) o con un QR (Android). Non scriverlo mai in chat, in un'email o in un file del progetto.

---

## 0. Una volta sola, sul Mac (5 minuti)

Apri il Terminale nella cartella del progetto (quella con il codice aggiornato) ed esegui:

```bash
bash scripts/owner-widget/owner-stats.sh new-token
```

Lo script crea il token, lo salva nel Portachiavi del Mac (voce `bandwith-owner-stats`), lo imposta su Supabase come `OWNER_STATS_TOKEN` e lo copia negli appunti. Non lo mostra mai a schermo.

Quando la funzione è online (il deploy lo fa l'hub dopo il tuo via), controlla che risponda:

```bash
bash scripts/owner-widget/owner-stats.sh check
```

Deve dire `404` senza token e `200` con il token, poi mostra i numeri.

---

## iPhone (app Scriptable, gratis)

1. **Installa Scriptable** dall'App Store (sviluppatore: Simon B. Støvring). È gratuita.
2. **Copia lo script.** Sul Mac:
   ```bash
   bash scripts/owner-widget/owner-stats.sh copy-ios
   ```
   Con gli Appunti universali (stesso Apple ID, Bluetooth e Wi-Fi accesi) lo trovi già negli appunti dell'iPhone.
3. **Crea lo script in Scriptable.** Apri Scriptable → tocca **+** in alto a destra → tocca nel foglio vuoto → **Incolla**. Tocca il titolo in alto ("Untitled Script") e rinominalo **BandWith**. Tocca **Fine**.
4. **Inserisci indirizzo e token.** Sul Mac:
   ```bash
   bash scripts/owner-widget/owner-stats.sh copy-url
   ```
   In Scriptable tocca lo script **BandWith** per avviarlo. Si apre "Contatore BandWith": nel primo campo tieni premuto → **Incolla** (l'indirizzo). Poi sul Mac:
   ```bash
   bash scripts/owner-widget/owner-stats.sh copy-token
   ```
   e sull'iPhone incolla nel secondo campo (token). Tocca **Salva**. L'indirizzo e il token restano solo nel Portachiavi dell'iPhone.
5. **Controlla.** Si apre la pagina con tutti i numeri. In fondo tocca **Anteprime del widget**, poi **Fine** in alto: puoi vedere il piccolo, il medio e il grande.
6. **Aggiungi il widget.** Sulla home tieni premuto su uno spazio vuoto → **Modifica** → **Aggiungi widget** → cerca **Scriptable** → scegli la misura **piccola**, **media**, **grande** o **extra large** → **Aggiungi widget**. Tieni premuto sul widget → **Modifica widget** → **Script**: scegli **BandWith**. Toccando il widget si apre la pagina completa (lo script la apre da sé, qualunque cosa ci sia in **When Interacting**). Al tocco Scriptable si apre un istante e mostra la pagina: è normale, un widget di iPhone non può aprire una pagina senza la sua app.
7. Fatto. iOS lo aggiorna da solo più o meno ogni 15 minuti (decide iOS il momento preciso). Se il telefono è offline il widget mostra gli ultimi numeri con la scritta "offline".

Per cambiare indirizzo o token: apri lo script in Scriptable → **Cambia indirizzo o token**. Per cancellarli dal telefono: **Cancella dal telefono**.

---

## Android (app HTTP Shortcuts, gratis)

HTTP Shortcuts è gratuita e open source: chiama il contatore ogni mezz'ora con il token nell'intestazione (mai nell'indirizzo) e mostra il risultato in un widget di testo.

1. **Installa HTTP Shortcuts** dal Play Store (sviluppatore: Roland Meyer / Waboodoo). È gratuita.
2. **Crea le due variabili.** Apri l'app → menu **⋮** → **Variables** (Variabili) → **+**:
   - tipo **Constant/Static value**, nome **`bw_token`**. Per il valore, sul Mac:
     ```bash
     bash scripts/owner-widget/owner-stats.sh qr-token
     ```
     Inquadra il QR con la fotocamera di Android (o Google Lens) → **Copia testo** → incollalo nel valore. Salva. Chiudi il Terminale quando hai finito, così il QR sparisce.
   - di nuovo **+**, tipo **Constant/Static value**, nome **`bw_stats`**, valore `…`. Salva.
3. **Crea il collegamento.** Torna alla schermata principale → **+** → **Regular Shortcut** (richiesta HTTP).
   - **Nome:** BandWith.
   - **Method:** GET. **URL:** sul Mac `bash scripts/owner-widget/owner-stats.sh qr-url`, inquadra, copia e incolla qui.
   - **Request Headers** → **+**: nome **`x-owner-token`**, valore: tocca il pulsante delle variabili **{ }** e scegli **bw_token** (deve comparire come variabile, non come testo).
   - **Response Handling** → **Display**: *Do not display anything* (nessun messaggio a ogni aggiornamento).
   - **Scripting** → **Run on success**: incolla tutto il file `scripts/owner-widget/bandwith-stats-android.js`. Per averlo sul telefono: apri il file su GitHub (repo BandWith → `scripts/owner-widget/bandwith-stats-android.js`) → **Raw** → seleziona tutto → copia. (Sul Mac `bash scripts/owner-widget/owner-stats.sh copy-android` lo copia negli appunti del Mac, utile se lo mandi al telefono con un'app tua.)
   - **Trigger & Execution Settings** → **Repetition** (Ripeti): **ogni 30 minuti**. Attiva anche *Wait for network connection* se c'è.
   - Salva (✓).
4. **Provalo una volta.** Tocca il collegamento **BandWith**: non vedi nulla, ma la variabile `bw_stats` ora contiene il testo del widget (lo puoi vedere in **⋮ → Variables**).
5. **Aggiungi il widget.** Sulla home tieni premuto su uno spazio vuoto → **Widget** → **HTTP Shortcuts** → widget **Variable** (Variabile), misura 4×2 → scegli **bw_stats**.
   - **Titolo:** `BandWith` (il titolo fisso in alto al widget).
   - **Colore di fondo:** `#050505` (Ink, lo stesso look dell'iPhone).
   - La dimensione del testo l'app non la fa cambiare: per questo il widget ha solo 6 righe corte, con le parole (dall'8 dicembre la sesta: persone su iOS, su Android e paganti). Se l'ultima riga resta tagliata, allunga il widget di una fila (tienilo premuto e trascina il bordo in basso: 4×3).
   - **Al tocco:** il collegamento **BandWith** (toccandolo aggiorni subito).
6. **Batteria.** Perché l'aggiornamento ogni 30 minuti funzioni anche a schermo spento: Impostazioni di Android → **App** → **HTTP Shortcuts** → **Batteria** → **Senza restrizioni**.

I nomi dei menu possono cambiare un po' tra versioni di Android e dell'app: cerca la voce con lo stesso significato.

---

## Il widget del socio (token suo, 30 novembre)

Il socio ha un **token tutto suo** (`OWNER_STATS_PARTNER_TOKEN`). Vede gli stessi numeri, ma lo puoi annullare quando vuoi senza toccare i tuoi widget. Prima la funzione va aggiornata (lo fa l'hub); poi, sul Mac, nella cartella del progetto aggiornata:

1. ```bash
   bash scripts/owner-widget/owner-stats.sh new-partner-token
   ```
   Crea il token, lo mette nel Portachiavi del Mac e nei segreti di Supabase, e lo copia negli appunti. Non compare mai sullo schermo.
2. Incollalo in un **messaggio a scomparsa** al socio (WhatsApp o Signal). Poi copia l'indirizzo e mandaglielo nello stesso modo:
   ```bash
   bash scripts/owner-widget/owner-stats.sh copy-url
   ```
3. Mandagli la guida `scripts/owner-widget/GUIDA-SOCIO.md` (su GitHub: repo BandWith → `scripts/owner-widget/GUIDA-SOCIO.md`). Ci sono i passi per Android, con lo script preso da GitHub.
4. Per controllare che il suo token funzioni:
   ```bash
   bash scripts/owner-widget/owner-stats.sh check-partner
   ```
   Risposta attesa: 200.

Se il token gli serve di nuovo: `copy-partner-token` (appunti) o `qr-partner-token` (QR, se siete insieme). Per **annullarlo** (telefono perso, token finito in giro):
```bash
bash scripts/owner-widget/owner-stats.sh revoke-partner-token
```
Il suo widget si ferma entro un minuto, il tuo continua. Per dargliene uno nuovo rifai il passo 1.

---

## Aggiornare il widget (v4, 30 novembre)

La v4 aggiunge il totale di sempre (iscritti e band), gli utenti attivi, chi torna e gli errori dell'app. Indirizzo e token restano sul telefono: non serve reinserirli e non serve nessun nuovo token. Prima va aggiornata la funzione (lo fa l'hub): finché non lo è, i numeri nuovi mostrano "–".

**iPhone**
1. Sul Mac, nella cartella del progetto aggiornata: `bash scripts/owner-widget/owner-stats.sh copy-ios`.
2. In Scriptable apri lo script **BandWith** (tienilo premuto → **Modifica**), tocca nel testo → **Seleziona tutto** → **Incolla**. Tocca **Fine**.
3. I widget sulla home si aggiornano da soli entro qualche minuto. Se vuoi il **grande** o l'**extra large**: aggiungilo come al passo 6.

**Email del mese (v4.2, 30 novembre).** Da quando Resend è sul piano Pro (dal 27 novembre: 50.000 email al mese, nessun limite giornaliero) il widget conta le email del mese di Resend, dal 27 al 27, e non più quelle delle 24 ore su 100. Incolla lo script nuovo (passi 1 e 2): mostra "Email del mese: 412 su 50.000". Uno script di prima, dopo l'aggiornamento della funzione, mostra "Email 24 h: – su 100, n/d": il trattino vuol dire "non più misurato", non un numero sbagliato. Il pallino in alto, invece, conta già le email del mese anche con lo script di prima.

**Misura extra large (v4.1).** Lo script di prima non conosceva la misura 4 × 6 di iOS 27 e ci disegnava il medio, con mezzo widget vuoto: basta incollare lo script nuovo (passi 1 e 2). Se dopo l'aggiornamento un widget mostra ancora il disegno sbagliato per la sua misura, tienilo premuto → **Modifica widget** → **Parameter** e scrivi il disegno che vuoi: `alto` (extra large), `grande`, `medio` o `piccolo`.

**Android**
1. HTTP Shortcuts → collegamento **BandWith** → **Scripting** → **Run on success**: cancella il vecchio codice e incolla il nuovo `bandwith-stats-android.js` (da GitHub → **Raw**).
2. Tieni premuto il widget → impostazioni del widget → **Titolo**: `BandWith`.
3. Tocca il widget per aggiornarlo subito. Ora le righe sono 5 (c'è "Totale: …"): se l'ultima resta tagliata, allunga il widget di una fila.

---

## Cosa vuol dire ogni numero

| Nel widget | Significato |
| --- | --- |
| **Iscritti oggi** / **Band oggi** | Account e band nuovi di oggi (giorno di New York). "+1 vs ieri" / "−1 vs ieri" / "come ieri" = confronto con ieri alla stessa ora. Un'iscrizione via email mai confermata smette di contare dopo 2 giorni, come per i posti beta. |
| **Ultimi 7 giorni** / **17 in 30 giorni** | Iscritti e band nuove negli ultimi 7 giorni, oggi compreso. Nel grande, sopra le barre, gli iscritti degli ultimi 30 giorni; le band nuove dei 30 giorni sono nel dettaglio. |
| **Totale** | Tutti gli iscritti e tutte le band dall'inizio, con le stesse regole dei numeri di oggi: niente account e band di test, niente iscrizioni via email mai confermate. È la somma degli iscritti di tutti i giorni. |
| **In una band 24 su 31** (pagina, scheda Soldi) | Di tutti gli iscritti, quanti sono in almeno una band vera. Gli altri hanno creato l'account ma non hanno ancora una band. |
| **Iscritti al giorno** (extra large, pagina) | Una barra per giorno, ultimi 14 giorni; gli ultimi 7 (questa settimana) in lime pieno. Un giorno senza iscritti è solo la linea di base. |
| **★** | Record: oggi ci sono più iscritti che in qualunque giorno precedente. Nel dettaglio: il giorno migliore finora. |
| **Attivati 1 su 4** | Degli iscritti degli ultimi 7 giorni (y), quanti (x) entro 48 ore dall'iscrizione erano in una band vera che aveva già almeno un evento (concerto o prova). Chi entra in una band che ha già eventi conta subito; chi crea una band conta quando aggiunge il primo evento entro le 48 ore. |
| **Band a rischio** | Band vere con più di 14 giorni di vita e nessuna attività negli ultimi 14 giorni (eventi, prove Live, chat, scalette). Nel dettaglio trovi i **nomi** delle band (solo i nomi delle band, mai persone o email). |
| **Band attive 3 su 12** (grande, in evidenza) | Band con attività vera negli ultimi 7 giorni (eventi creati o modificati, messaggi in chat, scalette modificate, prove in modalità Live), sul totale delle band. |
| **Persone attive** (grande) | Persone vere viste negli ultimi 7 giorni: hanno fatto l'accesso, aperto l'app sul telefono, scritto in chat, creato un evento o avviato una prova Live. Chi usa solo il sito restando collegato e si limita a guardare non lascia traccia: il numero vero è un po' più alto. |
| **Tornati 2 su 5** (pagina) | Degli iscritti della settimana scorsa (da 8 a 14 giorni fa), quanti sono stati attivi negli ultimi 7 giorni. L'accesso del giorno dell'iscrizione non conta: conta chi è tornato dopo. |
| **Errori 24 h** (pagina) | Segnalazioni di errore dell'app (JavaScript) nelle ultime 24 ore; rosso se ce ne sono. Nel dettaglio: il confronto con le 24 ore prima, la schermata e la versione con più errori, le piattaforme. Mai il testo dell'errore. Le segnalazioni non hanno un autore, quindi qui contano anche le nostre prove; arrivano solo da chi ha lasciato attivo "Invia segnalazioni di errore". I crash nativi sono su Firebase Crashlytics, non qui. |
| **Posti beta x su 300** (extra large, dettaglio) | Posti beta occupati (lo stesso numero del contatore sul sito) e lista d'attesa. |
| **Live da lunedì** (pagina) | Da lunedì: prove fatte in modalità Live + concerti della settimana con il pacchetto Live scaricato sui telefoni. |
| **Imbuto delle band** (grande) | Quante band arrivano a ogni passo: create, con almeno un evento, con 2 o più persone, con 2+ persone e attive negli ultimi 7 giorni, paganti. La barra è la parte su tutte le band: dove si accorcia di colpo, lì le band si perdono. |
| **Stato di una band** (pagina, scheda Band) | **attiva**: qualcosa negli ultimi 7 giorni · **nuova**: creata da meno di 14 giorni · **tranquilla**: niente da 7 giorni ma qualcosa negli ultimi 14 · **ferma**: più vecchia di 14 giorni e niente negli ultimi 14 (come le band a rischio). |
| **Email del mese** (extra large, dettaglio) | Email di Resend nel mese di fatturazione (dal 27 del mese, mezzanotte UTC, al 27 dopo), su 50.000 del piano Pro. Colore arancione oltre il 70% e rosso oltre il 90%, come gli altri limiti. "almeno …" se il server non è riuscito a contarle tutte; "–" se la chiave Resend non può leggere l'elenco. Nel dettaglio anche le **email delle ultime 24 ore**, solo come informazione (il piano Pro non ha un limite giornaliero). |
| **Utenti 30 giorni** (extra large, dettaglio) | Come "Attivi 7 g", ma su 30 giorni, contro 10.000: circa tanti utenti al mese stanno nei 250 GB di traffico di Supabase Pro (dal 30 novembre; prima, sul piano gratuito, erano circa 85). Il limite arriva dalla funzione: non serve incollare di nuovo lo script. Il numero si colora in arancione oltre il 70% e in rosso oltre il 90%, anche la barra; il pallino in alto avvisa in ogni misura. Dall'8 dicembre non è più nel grande (al suo posto iOS · Android). |
| **iOS · Android** (grande, extra large) | Persone vere per app che usano, ognuna contata una volta: l'app aperta per ultima (dalla prossima versione dell'app), altrimenti l'ultimo telefono registrato per le notifiche, altrimenti la piattaforma dell'iscrizione. Nel dettaglio anche chi usa solo il web e chi non si sa; "(stima)" finché le app nuove non segnalano le aperture. Quando lo fanno, il dettaglio mostra anche chi ha aperto ogni app negli ultimi 30 giorni e l'ultima versione con quante persone la usano. |
| **Paganti** (extra large, dettaglio) | Persone con un abbonamento attivo pagato da loro (App Store, Google Play o Paddle; non le prove sandbox), col piano più alto che pagano (Pro o Bandleader). Free: tutti gli altri iscritti veri. Nel dettaglio anche chi è in una band con un piano senza pagarlo, le **band** paganti, in prova e in omaggio, e l'**MRR** (entrate al mese ai prezzi di listino; un annuale conta un dodicesimo; prezzi fondatore se l'abbonamento è fondatore). |
| **Band 2+** (extra large, dettaglio) | Band vere con almeno due persone, sul totale delle band vere. Nel dettaglio anche **ogni band con il numero dei suoi membri** (solo il nome della band, mai le persone), le band **fondatrici** (con almeno un evento finora; e quante hanno già il piano fondatore), gli **eventi cliente** del mese (preventivi e contratti mandati, contati come per i limiti dei piani) con le band free oltre il limite Free, e le **pagine gig** condivisibili (quante, pubbliche, nuove in 7 giorni, visite nelle ultime 24 ore). |
| **Inviti in attesa** (extra large, dettaglio) | Inviti a entrare in una band vera a cui nessuno ha ancora risposto. |
| **Giorno migliore** (extra large, dettaglio) | Il giorno con più iscritti finora, e quanti. |
| **solo nel dettaglio** | Lingue e piattaforme degli iscritti degli ultimi 7 giorni (lingua del profilo; piattaforma dall'ultimo telefono registrato per le notifiche, "unknown" se non c'è, per esempio chi usa solo il web), inviti alle band ancora in attesa, posti beta e lista d'attesa, email del mese e delle ultime 24 ore, band nuove dei 30 giorni. |
| **pallino + limiti ok** | Il peggiore dei due limiti (email e utenti): 🟢 "limiti ok" sotto il 70%, 🟠 "limiti oltre 70%", 🔴 "limiti oltre 90%", ⚪ dato non disponibile o telefono offline ("dati vecchi"). |

## Se qualcosa non va

- **"Token o indirizzo sbagliato (404)"**: ricopia token e indirizzo (passo 4 iPhone o passo 2-3 Android). Se hai rifatto `new-token`, il vecchio token non vale più su nessun telefono.
- **Widget fermo da ore**: su iPhone aprilo una volta in Scriptable; su Android controlla il passo 6 (batteria).
- **Token finito in mani sbagliate**: sul Mac `bash scripts/owner-widget/owner-stats.sh new-token` e reinseriscilo sui telefoni. Il vecchio smette subito di funzionare.
