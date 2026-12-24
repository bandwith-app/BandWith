# Reading a score from photos: privacy text (draft)

**Draft. Not published, waiting for the owner's approval.** It goes into `public/legal/privacy.html`, `privacy-it.html` and `privacy-es.html` before the first band is allowed (`score_photo`, docs/flags.md), never while it is off for every band (the policy describes the app people have). PR 799 changes the same three files: add this after it has merged.

What the text says comes from the code: photos stay on the device (`src/lib/scorePhoto/draft.ts`, 48 hours), pass through the `score-photo` function without being stored, and the readings and the page count are in migration 322 (48 hours, 400 days; who asked, until the hourly job after the month ends). "Within 30 days" is Anthropic's default for its commercial API, checked on Dec 24, 2026: https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data. Check it again before publishing, along with the data processing agreement of the account that will hold the key.

## English

**Section 2, "Data collected while you use the app"**

> **Photos of a score, only if you choose to read one.** When you turn a paper score into notes, the photos of its pages stay on your device while you work on them. When you tap "Read the page", they are sent through our server to Claude, an AI service made by Anthropic, which reads the notes, chords and words on the page. We don't store the photos on our server. Crop out anything on the page that you don't want to send, such as names or handwritten notes. We also keep the time when you confirmed that you may use that music.

**Section 3, table**

| Purpose | Legal basis (GDPR) |
| --- | --- |
| Reading a score from the photos you choose to send | Performance of the contract with you (Art. 6(1)(b)) |

**Section 5, table**

| Provider | What for | Location |
| --- | --- | --- |
| Anthropic, PBC (Claude) | Reading the score in the photos you choose to send | United States / global |

**Section 6**

> **Photos of a score:** on your device until you accept or discard the score or sign out, and at most two days; if the app is closed then, they go the next time you open it. The notes read from them stay on our server for about two days. We keep a count of the pages each band has read, without photos or music, for up to 400 days; who asked for them is kept only until the month is over, for the monthly limit. Anthropic normally deletes what it receives within 30 days, and keeps it longer only where the law or the enforcement of its usage policy requires it. The score you accept is kept like the rest of your band's data.

## Italiano

**Sezione 2, "Dati raccolti mentre usi l'app"**

> **Foto di uno spartito, solo se scegli di farlo leggere.** Quando trasformi uno spartito di carta in note, le foto delle pagine restano sul tuo dispositivo mentre ci lavori. Quando tocchi "Leggi la pagina", passano dal nostro server e arrivano a Claude, un servizio di intelligenza artificiale di Anthropic, che legge le note, gli accordi e le parole della pagina. Non conserviamo le foto sul nostro server. Ritaglia ciò che non vuoi inviare, per esempio nomi o appunti a mano. Conserviamo anche il momento in cui hai confermato di poter usare quella musica.

**Sezione 3, tabella**: Leggere uno spartito dalle foto che scegli di inviare | Esecuzione del contratto con te (art. 6(1)(b))

**Sezione 5, tabella**: Anthropic, PBC (Claude) | Lettura dello spartito nelle foto che scegli di inviare | Stati Uniti / globale

**Sezione 6**

> **Foto di uno spartito:** sul tuo dispositivo finché accetti o scarti lo spartito o esci dall'account, e al massimo due giorni; se in quel momento l'app è chiusa, vengono eliminate alla prossima apertura. Le note lette restano sul nostro server per circa due giorni. Conserviamo il numero di pagine lette da ogni band, senza foto né musica, fino a 400 giorni; chi le ha chieste resta segnato solo fino alla fine del mese, per il limite mensile. Di norma Anthropic elimina ciò che riceve entro 30 giorni, e lo conserva più a lungo solo se lo richiedono la legge o l'applicazione delle sue regole d'uso. Lo spartito che accetti viene conservato come gli altri dati della band.

## Español

**Sección 2, "Datos recogidos mientras usas la app"**

> **Fotos de una partitura, solo si eliges leerla.** Cuando conviertes una partitura en papel en notas, las fotos de sus páginas se quedan en tu dispositivo mientras trabajas con ellas. Cuando tocas "Leer la página", pasan por nuestro servidor y llegan a Claude, un servicio de inteligencia artificial de Anthropic, que lee las notas, los acordes y la letra de la página. No guardamos las fotos en nuestro servidor. Recorta lo que no quieras enviar, por ejemplo nombres o apuntes a mano. También guardamos el momento en que confirmaste que puedes usar esa música.

**Sección 3, tabla**: Leer una partitura a partir de las fotos que eliges enviar | Ejecución del contrato contigo (art. 6(1)(b))

**Sección 5, tabla**: Anthropic, PBC (Claude) | Lectura de la partitura en las fotos que eliges enviar | Estados Unidos / global

**Sección 6**

> **Fotos de una partitura:** en tu dispositivo hasta que aceptes o descartes la partitura o cierres sesión, y como máximo dos días; si en ese momento la app está cerrada, se eliminan la próxima vez que la abras. Las notas leídas permanecen en nuestro servidor unos dos días. Guardamos el número de páginas leídas por cada banda, sin fotos ni música, hasta 400 días; quién las pidió se guarda solo hasta que termina el mes, para el límite mensual. Anthropic normalmente elimina lo que recibe en un plazo de 30 días, y lo conserva más tiempo solo cuando lo exigen la ley o la aplicación de sus normas de uso. La partitura que aceptas se guarda como el resto de los datos de tu banda.

## Also to update before turning it on

- App Store Connect: Photos or Videos and Other User Content are already declared for app functionality, so no answer changes. Google Play: check that Photos and other user content are "collected", optional, not "shared" (a provider on our behalf), not "ephemeral".
- The date at the top of the three pages.
