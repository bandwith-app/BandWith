# Contatore BandWith sul telefono Android del socio

Il widget mostra sulla home, ogni mezz'ora, gli stessi numeri del titolare: iscritti di oggi, degli ultimi 7 giorni e in totale, band nuove, chi si è attivato, le band a rischio e se i limiti dei servizi (email, traffico) sono a posto. Ci vogliono circa 10 minuti.

Ti servono due cose, che il titolare ti manda in un messaggio a scomparsa:

- l'**indirizzo** del contatore (inizia con `https://` e finisce con `/functions/v1/owner-stats`);
- il tuo **token**: 48 lettere e numeri, solo tuoi. È la chiave del contatore. Copialo nell'app come al passo 2 e poi **cancella il messaggio**. Non va mai in chat di gruppo, email o screenshot.

Il token è solo tuo: se un giorno va rifatto, il titolare lo annulla e te ne manda uno nuovo, senza toccare il suo.

## I passi

1. **Installa HTTP Shortcuts** dal Play Store (sviluppatore: Roland Meyer / Waboodoo). È gratuita e open source.
2. **Crea le due variabili.** Apri l'app → menu **⋮** → **Variables** (Variabili) → **+**:
   - tipo **Constant/Static value**, nome **`bw_token`**, valore: incolla il token. Salva.
   - di nuovo **+**, tipo **Constant/Static value**, nome **`bw_stats`**, valore `…`. Salva.
3. **Crea il collegamento.** Torna alla schermata principale → **+** → **Regular Shortcut** (richiesta HTTP).
   - **Nome:** BandWith.
   - **Method:** GET. **URL:** incolla l'indirizzo.
   - **Request Headers** → **+**: nome **`x-owner-token`**, valore: tocca il pulsante delle variabili **{ }** e scegli **bw_token**. Deve comparire come variabile, non come testo.
   - **Response Handling** → **Display**: *Do not display anything*, così non compare un messaggio a ogni aggiornamento.
   - **Scripting** → **Run on success**: incolla tutto lo script del widget. Aprilo dal telefono a questo indirizzo, seleziona tutto e copia:
     `https://raw.githubusercontent.com/bandwith-app/BandWith/main/scripts/owner-widget/bandwith-stats-android.js`
   - **Trigger & Execution Settings** → **Repetition** (Ripeti): **ogni 30 minuti**. Attiva anche *Wait for network connection* se c'è.
   - Salva (✓).
4. **Provalo una volta.** Tocca il collegamento **BandWith**. Non vedi nulla, ma la variabile `bw_stats` ora contiene il testo del widget: lo trovi in **⋮ → Variables**. Se invece contiene ancora `…`, guarda "Se qualcosa non va".
5. **Aggiungi il widget.** Sulla home tieni premuto su uno spazio vuoto → **Widget** → **HTTP Shortcuts** → widget **Variable** (Variabile), misura 4×2 → scegli **bw_stats**.
   - **Titolo:** `BandWith`.
   - **Colore di fondo:** `#050505`, lo stesso nero dell'app.
   - **Al tocco:** il collegamento **BandWith**, così toccandolo lo aggiorni subito.
   - Se l'ultima riga resta tagliata, allunga il widget di una fila (4×3).
6. **Batteria.** Perché l'aggiornamento ogni 30 minuti funzioni anche a schermo spento: Impostazioni di Android → **App** → **HTTP Shortcuts** → **Batteria** → **Senza restrizioni**.

I nomi dei menu possono cambiare un po' tra versioni di Android e dell'app: cerca la voce con lo stesso significato.

## Cosa vuol dire ogni riga

| Riga | Significato |
| --- | --- |
| **Oggi** | Iscritti di oggi (giorno di New York) e band create oggi. Tra parentesi la differenza con ieri alla stessa ora. ★ = record: mai così tanti in un giorno. |
| **7 giorni** | Iscritti e band nuove degli ultimi 7 giorni. |
| **Totale** | Tutti gli iscritti e tutte le band da sempre. Le band e gli account di prova non contano mai. |
| **Attivati … · A rischio** | Dei nuovi iscritti degli ultimi 7 giorni, quanti entro 48 ore erano in una band con almeno un concerto o una prova in calendario. "A rischio": band con più di 14 giorni che negli ultimi 14 non hanno fatto niente (eventi, chat, scalette, prove Live). |
| **Pallino e limiti** | 🟢 limiti ok, 🟠 un limite oltre il 70%, 🔴 oltre il 90%. I limiti sono le email del mese (Resend Pro, 50.000) e gli utenti del mese per il traffico di Supabase Pro (circa 10.000). Poi l'ora dell'ultimo aggiornamento. |

## Se qualcosa non va

- **`bw_stats` resta `…` o il widget non cambia:** apri il collegamento, controlla che l'intestazione `x-owner-token` usi la variabile **bw_token** (non il testo "bw_token") e che l'indirizzo sia completo. Poi scrivi al titolare: con `check-partner` vede subito se il tuo token funziona.
- **Fermo da ore:** controlla il passo 6 (batteria).
- **Telefono perso o token finito in giro:** avvisa il titolare. Lui annulla il tuo token con un comando e te ne manda uno nuovo.
