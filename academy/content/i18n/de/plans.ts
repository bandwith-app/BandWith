import type { AreaText } from '../../types';

/** Paid plans (docs switch plans): the texts of ../../plans.ts, same ids and block order. */
export const plansTexts: AreaText['articles'] = [
  {
    id: "plans-overview",
    title: "Tarife: Free, Pro und Bandleader",
    summary: "Was jeder Tarif einer Band bringt, was nie begrenzt ist und wer zahlt.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["tarif", "tarife", "plan", "preise", "preis", "abo", "kostenlos", "free", "pro", "bandleader", "limits", "upgrade", "bezahlt"],
    related: ["plan-screen", "plan-limits", "pro-trial", "choose-a-plan", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "p",
        text: "Der Tarif gehört der Band, nicht einer Person. Jede Band startet mit **Free**: Musik, Bühne, eure Leute und euer Geld sind in jedem Tarif kostenlos. **Pro** ist für eine Band, die mit Kunden arbeitet oder den Klick getrennt vom Playback will. **Bandleader** gibt Pro mehreren Bands, die dieselbe Person leitet, mit einer einzigen Zahlung. Wenn ein Tarif gewählt werden kann, sieht ein Admin die Preise und die genauen Zahlen unter **Tarif**.",
      },
      {
        type: "table",
        head: ["Tarif", "Für"],
        rows: [
          ["**Free**", "Jede Band: alles, was ihr zum Spielen braucht, mit einer Grenze bei der Anzahl einiger weniger Dinge"],
          ["**Pro**", "Eine Band, die oft mit Kunden arbeitet oder den Klick getrennt vom Playback will: mehr Kundenevents, Admins, Speicher und Verlauf in den Diagrammen, und kein BandWith-Zeichen auf den Dokumenten"],
          ["**Bandleader**", "Eine Person, die zwei oder mehr Bands leitet: Pro auf jeder davon, bis zu einer bestimmten Zahl von Bands"],
        ],
      },
      {
        type: "list",
        title: "Was ein Tarif zählt",
        items: [
          "**Kundenevents diesen Monat**: Ein Gig zählt einmal, und zwar dann, wenn ein Angebot oder ein Vertrag zum ersten Mal beim Kunden ankommt. Der Monat richtet sich nach der Zeitzone der Band.",
          "**Admins**: wie viele Personen die Band leiten.",
          "**Speicher**: die eigenen Dateien der Band. Persönliche Notizen und Dateien der Mitglieder zählen nie.",
          "Der Verlauf in den Diagrammen der **Statistiken**.",
          "Der Klick getrennt vom Playback, auf einer Seite: mit Pro.",
          "Das Zeichen „Erstellt mit BandWith“ auf Angebots- und Setlist-PDFs.",
          "Wie viele Free-Bands eine Person als Admin leitet.",
        ],
      },
      {
        type: "list",
        title: "Nie begrenzt, in keinem Tarif",
        items: [
          "Songs, Setlists, der Song-Bildschirm und die Regie, mit dem Playback, so wie es ist.",
          "Setlists, die für Orte ohne Netz auf dem Gerät gespeichert sind.",
          "Mitglieder und Vertretungen.",
          "Proben, Umfragen, Chat, To-do-Listen und Equipment.",
          "Gagen, Auszahlungen, die Geldübersicht, Exporte und die Unterlagen zum Jahresabschluss.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Sieht den Tarif und was die Band nutzt, und wählt oder ändert den Tarif. Ein Admin zahlt; die anderen Admins zahlen nie." },
          { role: "member", text: "Sieht, in welchem Tarif die Band ist. Mitglieder zahlen nie und sehen nie Preise: Ein Hinweis zum Tarif sagt ihnen, dass sie einen Admin der Band fragen sollen." },
        ],
      },
      { type: "note", tone: "tip", text: "Der Wechsel zurück zu Free löscht nie etwas. Was über einer Free-Grenze liegt, bleibt lesbar und nutzbar; nur Neues über der Grenze wartet, bis Platz ist." },
    ],
  },
  {
    id: "plan-screen",
    title: "Den Tarif deiner Band ansehen",
    summary: "Die Tarifkarte auf der Seite Band zeigt Admins den Tarif der Band; tippe darauf, um zu sehen, was die Band nutzt und was du als Nächstes tun kannst. Mitglieder sehen ihn als eine Zeile.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["tarif", "plan", "einstellungen", "nutzung", "anzeige", "speicher belegt", "kundenevents", "admins", "abo"],
    related: ["plans-overview", "plan-limits", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Öffne **Band** (den letzten Tab). Admins sehen die dunkle Karte **Der Tarif deiner Band** nach ihren eigenen Sachen, mit dem Tarif der Band, in der sie sind. Mitglieder sehen stattdessen eine Zeile nach ihren eigenen Sachen: den Tarif der Band und dass der Admin ihn verwaltet.",
          "Tippe auf die Karte. Für einen Admin einer Free-Band zeigt sie **Zu Pro wechseln**.",
        ],
      },
      { type: "shot", id: "plans-screen", caption: "Der Tarif für einen Admin auf Free: die Testphase, der Kauf und was die Band nutzt." },
      {
        type: "list",
        title: "Was der Bildschirm zeigt",
        items: [
          "Den Namen der Band, den Tarif (**Free**, **Pro** oder **Bandleader**) und eine Zeile dazu: die verbleibenden Tage einer Testphase, bis wann ein von BandWith angebotener Tarif läuft, oder wer zahlt.",
          "Für Admins **Was deine Band nutzt**: **Kundenevents diesen Monat**, **Admins** und **Speicher**, jeweils mit einer Anzeige. Eine Anzeige wird rot, wenn die Band über der Zahl liegt.",
          "Wenn die Band Pro testen kann: **Pro … Tage kostenlos testen** ([[pro-trial]]).",
          "Wenn hier ein Tarif gewählt werden kann: **Pro für diese Band wählen** und, für einen Admin von zwei oder mehr Bands, **Bandleader wählen** ([[choose-a-plan]]).",
          "Für einen Admin von zwei oder mehr Bands: die Karte **Bandleader** ([[bandleader-plan]]).",
          "Für eine Gründungsband: die Karte **Gründungsband** ([[founding-band]]).",
          "Für die Person, die zahlt, ob Admin oder nicht: **Zahlung verwalten** oder **Abo verwalten**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Alles oben Genannte." },
          { role: "member", text: "Den Namen des Tarifs und „Deine Band ist im Tarif … Den Tarif verwaltet der Admin: Du zahlst nie für die Band.“ Keine Anzeigen, Preise oder Buttons. Ein Mitglied, das für die Band zahlt, liest „Von dir bezahlt.“ und bekommt **Zahlung verwalten** oder **Abo verwalten**." },
        ],
      },
      { type: "p", text: "Dieselbe Karte ist auf der Seite **Band**. Bevor die Tarife starten, sehen Admins außerdem auf Start eine Karte mit dem Tag, an dem sie beginnen. Tippe darauf, um den Tarif zu öffnen, oder tippe auf das Kreuz, um sie auszublenden." },
    ],
  },
  {
    id: "plan-limits",
    title: "Wenn die Band eine Grenze erreicht",
    summary: "Was passiert, wenn eine Band mit Free keinen Platz für ein neues Kundenevent, einen Admin, eine Datei oder eine Band hat.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["limit", "grenze", "kein platz", "speicher voll", "kundenevent", "zum admin machen", "upgrade", "tarif-hinweis", "statistik-verlauf"],
    related: ["plans-overview", "plan-screen", "pro-trial", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Wenn eine Aktion mehr Platz braucht, als der Tarif hat, sagt ein Blatt mit dem Titel **Dein Tarif**, was voll ist. Was schon da ist, wird nicht angerührt, und was du gerade geschrieben hast, bleibt gespeichert.",
      },
      { type: "shot", id: "plans-limit", caption: "Das Limit-Blatt für einen Admin, wenn das Kundenevent des Monats schon genutzt ist." },
      {
        type: "table",
        head: ["Was voll ist", "Was passiert"],
        rows: [
          ["Kundenevents diesen Monat", "**Kein Platz für ein neues Kundenevent in diesem Monat**. Das Angebot oder der Vertrag bleibt als Entwurf. Überarbeitungen, erneutes Senden und die späteren Dokumente desselben Gigs zählen nie noch einmal."],
          ["Speicher", "**Der Speicher der Band ist voll**. Dateien, die schon da sind, bleiben lesbar, abspielbar und herunterladbar; ein neuer Upload wartet, bis Platz ist."],
          ["Admins", "**Kein Platz für einen weiteren Admin**. Unter **Mitglieder** ist **Zum Admin machen** ausgegraut, mit der Zahl der Admins, für die der Tarif Platz hat."],
          ["Free-Bands, die du leitest", "Ein Konto leitet als Admin eine begrenzte Zahl von Free-Bands. Um eine weitere Band zu leiten, stell eine deiner Bands auf Pro um oder lass jemand anderen sie gründen und dich einladen."],
          ["Verlauf in den Diagrammen", "**Statistiken** zeigt die letzten Tage, die der Tarif enthält, mit einer Zeile, die das sagt. Exporte und die Geldübersicht werden nie gekürzt."],
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Das Blatt hat **Deinen Tarif ansehen** und **Nicht jetzt**, und **Pro testen**, wenn die Band Pro testen kann." },
          { role: "member", text: "Das Blatt nennt den Admin, zum Beispiel „Alex Kim, der Admin, kümmert sich um den Tarif.“, mit einem Button, um ihm zu schreiben, und **Schließen**." },
        ],
      },
      { type: "note", tone: "tip", text: "Das Blatt öffnet sich nie beim Spielen oder über der Regie. Eine Zählung, die sich jeden Monat erneuert, beginnt am ersten Tag des Monats der Band von vorn." },
    ],
  },
  {
    id: "pro-trial",
    title: "Pro kostenlos testen",
    summary: "Starte eine Pro-Testphase für deine Band: ohne Karte, einmal pro Konto.",
    roles: ["admin"],
    kind: "task",
    keywords: ["testphase", "kostenlos testen", "probezeit", "pro testen", "ohne karte", "pro-testphase endet"],
    related: ["plans-overview", "plan-screen", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Öffne **Band** (den letzten Tab) und tippe auf die Karte **Der Tarif deiner Band**.",
          "Tippe unter **Pro … Tage kostenlos testen** auf **Pro testen**. Die Band ist sofort auf Pro.",
        ],
      },
      { type: "p", text: "Auch ein Blatt zu einer Grenze bietet die Testphase an: Tippe dort auf **Pro testen**." },
      {
        type: "list",
        items: [
          "Es ist keine Karte nötig, und am Ende der Testphase wird nichts abgebucht.",
          "Jedes Konto kann eine Testphase starten. Eine Band, die schon einen Tarif hatte, bekommt keine Testphase.",
          "In der letzten Woche sagt eine Karte auf Start, wann die Testphase endet (ein Tipp darauf öffnet den Tarif), und im Posteingang kommt 7 Tage und 1 Tag vorher ein Hinweis an.",
          "Wenn sie endet, ist die Band wieder auf Free: Nichts wird gelöscht. Um Pro zu behalten, wähle es vor dem Ende ([[choose-a-plan]]).",
        ],
      },
    ],
  },
  {
    id: "choose-a-plan",
    title: "Pro oder Bandleader wählen",
    summary: "Bezahle einen Tarif im Web oder in den Apps für Handy und Tablet, ändere ihn oder kündige ihn.",
    roles: ["admin"],
    kind: "task",
    keywords: ["kaufen", "bezahlen", "abonnieren", "upgrade", "monatlich", "jährlich", "jahresabo", "kündigen", "zahlung verwalten", "abo verwalten", "käufe wiederherstellen", "rechnung", "beleg"],
    related: ["plans-overview", "plan-screen", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "steps",
        items: [
          "Öffne in der Band, die den Tarif braucht, **Band** (den letzten Tab) und tippe auf die Karte **Der Tarif deiner Band** (**Zu Pro wechseln** auf Free).",
          "Tippe unter **Pro für diese Band wählen** (oder **Bandleader wählen**) auf den Monats- oder den Jahres-Button. Jeder zeigt seinen Preis; im Web sagt der Jahres-Button auch, wie viel du sparst. Eventuelle Steuern siehst du vor dem Bezahlen. Solange der Preis lädt, steht auf den Buttons **Monatlich** und **Jährlich**.",
          "Bezahle in dem Fenster, das sich öffnet. Der Preis und eventuelle Steuern stehen dort, bevor du zahlst.",
          "Zurück in der App steht dort **Zahlung erhalten, dein Tarif wird aktiviert**, bis der Tarif da ist, meist nach wenigen Augenblicken. In der Zwischenzeit gibt es nichts zu kaufen, und du kannst die Seite verlassen.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["web"], text: "Die Zahlung läuft über einen sicheren Checkout im Browser. Belege kommen per E-Mail." },
          { devices: ["phone", "tablet"], text: "Die Zahlung läuft über dein Konto im App Store oder bei Google Play. Unter den Buttons: wann sich der Tarif verlängert, **Nutzungsbedingungen**, **Datenschutzerklärung** und **Käufe wiederherstellen** (für einen Tarif, der auf einem anderen Gerät mit demselben Store-Konto gekauft wurde)." },
        ],
      },
      {
        type: "list",
        title: "Ändern oder kündigen",
        items: [
          "Wer zahlt, sieht **Zahlung verwalten** (im Web bezahlte Tarife) oder **Abo verwalten** (in einem Store bezahlte Tarife). Dort änderst du die Karte, wechselst zwischen monatlich und jährlich oder kündigst.",
          "Von Pro zu Bandleader: Im App Store gilt der Wechsel sofort. Im Web und bei Google Play kündigst du zuerst Pro und wählst dann Bandleader: Es deckt die Band ab, wenn Pro endet.",
          "In einem Store gilt ein Wechsel nach unten oder zwischen monatlich und jährlich ab der nächsten Verlängerung; der Store sagt, wann.",
          "Ein gekündigter Tarif läuft bis zum Ende des bezahlten Zeitraums. Danach ist die Band auf Free: Nichts wird gelöscht.",
          "Wenn eine Zahlung nicht durchgeht, sieht das die Person, die zahlt, oben auf Start und unter **Tarif**, mit dem letzten Tag, um die Karte zu aktualisieren. Bis dahin behält die Band ihren Tarif. Wähle **Karte aktualisieren**: Du musst nichts neu kaufen.",
          "Wenn zwei Admins für dieselbe Band zahlen, lesen beide unter **Tarif** und im Posteingang, welcher Tarif genutzt wird. Die Band braucht nur einen: Der andere wird gekündigt.",
        ],
      },
      { type: "note", tone: "privacy", text: "Ein Admin zahlt für die Band. Die anderen Admins und die Mitglieder zahlen nie, und Mitglieder sehen nie Preise." },
    ],
  },
  {
    id: "bandleader-plan",
    title: "Bandleader: Pro für jede Band, die du leitest",
    summary: "Ein Tarif für die Person, die zwei oder mehr Bands leitet, und wie er sie abdeckt.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["bandleader", "mehrere bands", "zwei bands", "eine zahlung", "bands, die du leitest"],
    related: ["plans-overview", "choose-a-plan", "several-bands"],
    body: [
      {
        type: "p",
        text: "**Bandleader** wird nur einem Admin von zwei oder mehr Bands angeboten. Der Tarif gibt Pro den Bands, die du als Admin leitest, bis zu einer bestimmten Zahl von Bands, mit einer einzigen Zahlung. Jede Band bleibt für sich: mit eigenem Namen, eigenen Songs, Dokumenten, Admins und eigenem Speicher.",
      },
      { type: "shot", id: "plans-bandleader", caption: "Die Bandleader-Karte für einen Admin von zwei Bands." },
      {
        type: "list",
        title: "Die Bandleader-Karte in Tarif",
        items: [
          "Eine Zeile, die mit dem vergleicht, was du brauchst: Wenn nur eine Band Pro braucht, sagt sie, dass Pro für diese Band weniger kostet.",
          "**Bands, die du leitest**: jede Band mit einer Zeile, zum Beispiel **Von deinem Bandleader-Tarif abgedeckt.**, **Auf Free, an einem Free-Limit.** oder **Auf Pro, bezahlt von einem anderen Admin.** mit dem Tag, an dem sie dazukommen kann.",
        ],
      },
      {
        type: "list",
        title: "Wie Bands dazukommen und ausscheiden",
        items: [
          "Eine Band auf Pro, die du im App Store bezahlst, kommt sofort dazu, und Apple schreibt die ungenutzte Zeit gut. Ein Pro, das du im Web oder bei Google Play bezahlst, kündigst du zuerst; seine Band kommt dazu, wenn es endet. Eine Band auf Pro, die ein anderer Admin bezahlt, kommt erst dazu, wenn dieser Tarif endet: Niemand zahlt doppelt, und nichts wird für jemand anderen gekündigt.",
          "Eine Band mit einem von BandWith angebotenen Pro behält es und belegt keinen Platz.",
          "Wenn du nicht mehr Admin einer abgedeckten Band bist, bleibt sie bis zum Ende des bezahlten Zeitraums abgedeckt und geht dann zurück auf Free.",
          "Wenn du zu Pro zurückwechselst, behält eine Band, die du leitest, Pro, und die anderen gehen zurück auf Free, sobald der Wechsel gilt. Nichts wird gelöscht.",
          "Die anderen Admins der Bands zahlen nie.",
        ],
      },
    ],
  },
  {
    id: "founding-band",
    title: "Gründungsbands",
    summary: "Bands, die vor dem Start der Tarife eine Probe oder einen Gig angelegt haben, bekommen Pro für eine Weile und behalten einen niedrigeren Preis.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["gründungsband", "gründer", "früh", "rabatt", "gründungspreis"],
    related: ["plans-overview", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Eine Band, die vor dem Start der Tarife mindestens eine Probe oder einen Gig angelegt hat, ist eine Gründungsband. Ab dem Start ist sie ein paar Monate lang kostenlos auf Pro, und ihre Admins sehen in **Tarif** die Karte **Gründungsband** mit dem Enddatum.",
      },
      {
        type: "list",
        items: [
          "Wähle Pro oder Bandleader vor diesem Datum, und der Gründungspreis bleibt, solange der Tarif aktiv bleibt.",
          "Du kannst jederzeit in diesen kostenlosen Monaten abonnieren. Die erste Zahlung ist am Tag des Abos, und die kostenlosen Monate enden dann. Endet der Tarif vor ihnen, ist die Band bis zu ihrem Datum wieder in den kostenlosen Monaten.",
          "Ein Wechsel zwischen monatlich und jährlich behält ihn. Eine rechtzeitig nachgeholte Zahlung behält ihn.",
          "Der Wechsel zurück zu Free beendet ihn.",
          "Ein Admin einer Gründungsband bekommt den Gründungspreis auch für Bandleader.",
        ],
      },
    ],
  },
];
