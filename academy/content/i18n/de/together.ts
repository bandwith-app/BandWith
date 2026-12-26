import type { AreaText } from '../../types';

const together: AreaText = {
  area: {
    id: "together",
    title: "Proben, Umfragen & Chat",
    intro: "Plane Proben, finde einen Termin, an dem die ganze Band kann, und redet miteinander in Band-, Event- und Direktchats.",
    icon: "chat",
  },

  articles: [
    // ───────────────────────────── Rehearsals ─────────────────────────────
    {
      id: "create-a-rehearsal",
      title: "Eine Probe erstellen",
      summary: "Plane eine Probe direkt: wer kommt, wann, wo, was sie kostet und woran ihr arbeitet.",
      roles: ["admin"],
      kind: "task",
      keywords: ["neue Probe", "Probe planen", "proben", "Bandprobe", "Session", "Probentermin"],
      related: ["rehearsal-songs-and-prep-tasks", "create-a-rehearsal-poll", "propose-a-rehearsal", "recurring-rehearsals", "rehearsal-drafts"],
      body: [
        {
          type: "p",
          text: "Admins planen eine Probe direkt, wenn sie den Termin schon kennen. Willst du erst herausfinden, wann alle Zeit haben, starte stattdessen eine Verfügbarkeitsumfrage: siehe [[create-a-rehearsal-poll]].",
        },
        {
          type: "steps",
          title: "Auf dem Handy",
          items: [
            "Tippe auf **Erstellen** (den +-Button in der unteren Leiste) und wähle **Neue Probe**. Du kannst auch den **Kalender** öffnen, auf einen leeren Tag tippen und **Probe** wählen.",
            "Der Assistent fragt in derselben Reihenfolge wie bei einem neuen Gig: **Was**, **Wann und wo**, **Wer und Gagen**, dann **Prüfen und erstellen**.",
            "Lass bei **Was** den **Planungsmodus** auf **Direkt planen**.",
            "Gib, wenn du magst, einen **Probentitel (optional)** ein. Ohne Titel wird die Probe nach ihrem Session-Typ benannt, zum Beispiel „Probe · Ganze Band“.",
            "Wähle einen **Session-Typ**: **Ganze Band**, **Gesang**, **Rhythmus**, **Akustik** oder **Sonstiges**. Gesang, Rhythmus und Akustik wählen die Mitglieder mit passendem Instrument vor; Sonstiges öffnet die ganze Besetzung. Tippe auf **Weiter**.",
            "Tippe bei **Wann und wo** unter **Location oder Studio suchen…** den Ort ein oder tippe auf einen der Orte, an denen deine Band zuletzt geprobt hat. Tippe auf **Noch nicht gebucht**, wenn du noch keinen Raum gebucht hast.",
            "Lege **Probendatum**, **Beginn** und **Ende** fest.",
            "Wähle eine **Wiederholung**: **Einmalig**, **Je Woche**, **14-tägig** oder **Monatlich**. Tippe auf **Weiter**.",
            "Prüfe bei **Wer und Gagen** die **Besetzung**. Tippe auf ein Mitglied, um es hinzuzufügen oder zu entfernen, oder tippe auf **Alle wählen**. Passt niemand zur Session (für Gesang singt niemand, zum Beispiel), wird niemand gewählt und die Besetzung sagt es: Wähle die Leute einzeln aus.",
            "Wähle unter **Location-Kosten** **Kostenlos** oder **Bezahlt**. Gib bei einem bezahlten Raum die **Studiokosten gesamt** ein: Die Karte zeigt den Betrag **Pro Person**. Tippe auf **Weiter**.",
            "Füge bei **Prüfen und erstellen**, wenn du magst, Songs und Vorbereitungsaufgaben hinzu (siehe [[rehearsal-songs-and-prep-tasks]]).",
            "Zuletzt kommt die Übersicht. Tippe auf **Besetzung** oder **Datum & Studio**, um zurückzugehen und etwas zu ändern.",
            "Über dem Button sagt eine Zeile, wie viele Mitglieder eine Benachrichtigung bekommen. Tippe auf **Probe erstellen**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "**Weiter** bleibt im zweiten Schritt deaktiviert, bis die Probe einen Ort und ein Datum hat, und eine Zeile unter dem Ort sagt das. Wähle **Noch nicht gebucht**, wenn du noch keinen Raum gebucht hast: Die Seite der Probe fragt später nach dem Ort.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Ohne Verbindung bleibt die Probe auf deinem Gerät („Offline gespeichert · Wird bei Verbindung synchronisiert“) und wird gesendet, sobald du wieder online bist.",
        },
        {
          type: "p",
          text: "Jedes Mitglied in der Besetzung bekommt die Mitteilung „Neue Probe“ und eine Push-Mitteilung, und die Probe erscheint in seinem Kalender mit einer Karte **Kommst du?** (siehe [[answer-a-rehearsal-invite]]). Du selbst bist als dabei markiert, außer du hast dich aus der Besetzung genommen: Die Probe verwaltest du trotzdem.",
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet"],
              text: "Auf einem Tablet ist der Assistent ein Bildschirm mit vier Karten: **Session**, **Datum & Uhrzeit**, **Ort & Kosten** und **Schwerpunkt, Notiz & Aufgaben**, dazu eine **Live-Vorschau** „So sieht es die Band“. Die Datumsleiste zeigt **Nächste 7 Tage** und wie viele Mitglieder an jedem Tag frei sind, **Aus den Band-Kalendern**. Du kannst der Band außerdem ein **Ziel / Notizen (optional)** schreiben. Tippe auf **Probe planen**, wenn der Kartenzähler vollständig ist.",
            },
            {
              devices: ["duoClosed", "duoBook", "duoLaptop", "duoLand"],
              text: "Auf einem Dual-Screen-Handy wird der Handy-Assistent genutzt. Schließen und Zurück wandern in die seitliche Leiste, wenn sie angezeigt wird.",
            },
          ],
        },
        { type: "shot", id: "shot-rehearsal-wizard", caption: "Schritt 1 des Proben-Assistenten: der Session-Typ." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Erstellt, bearbeitet und löscht Proben." },
            { role: "member", text: "Kann keine Probe erstellen. Dasselbe Menü **Erstellen** zeigt stattdessen **Probe vorschlagen**: siehe [[propose-a-rehearsal]]." },
            { role: "deputy", text: "Vertretungen sind keine Bandmitglieder und sehen den Proben-Assistenten nie. Für einen Gig gebuchte Vertretungen werden von dort eingeladen: **Für einen Gig (optional)** und **Vertretungen**." },
          ],
        },
      ],
    },
    {
      id: "rehearsal-songs-and-prep-tasks",
      title: "Songs und Vorbereitungsaufgaben zu einer Probe hinzufügen",
      summary: "Wähle die Songs, an denen ihr arbeitet, und was alle vor der Probe vorbereiten sollen.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Fokus-Songs", "Proben-Setlist", "Aufgaben", "To-do", "vorbereiten", "mitbringen"],
      related: ["create-a-rehearsal", "edit-a-rehearsal", "the-rehearsal-page", "todo-and-task-templates"],
      body: [
        {
          type: "p",
          text: "Songs und Aufgaben fügst du im letzten Schritt des Assistenten hinzu (**Prüfen und erstellen**) oder später über [[edit-a-rehearsal]]. Die Songs werden zur Setlist der Probe, die Mitglieder auf der Probenseite als **FOKUS-SONGS** sehen.",
        },
        {
          type: "steps",
          title: "Songs",
          items: [
            "Tippe in der Karte **Setlist** auf **Songs hinzufügen** und wähle Songs aus deinem Repertoire.",
            "Oder tippe auf **Setlist-Vorlage**, um mit einer der gespeicherten Setlists der Band zu beginnen. Im Setlist-Editor kannst du die Bibliothek durchsuchen, einen Song von Hand hinzufügen (**Neuer Song** öffnet dasselbe Fenster wie **Song hinzufügen**: **Songtitel \\***, **Originalinterpret**, Tonart, BPM und Länge) und dann auf **Fertig** tippen. Bei einer neuen Setlist ist **Name der Setlist** zunächst leer, mit „Neue Setlist“ in Grau: Tippe auf :check: rechts im Feld, um ihn zu übernehmen, oder gib deinen eigenen ein.",
            "Um einen Song zu entfernen, tippe unter **Ausgewählte Songs** auf das X daneben.",
          ],
        },
        {
          type: "steps",
          title: "Vorbereitungsaufgaben",
          items: [
            "Schreib in der Karte **Vorbereitung** in **Aufgabe hinzufügen** und tippe auf **+**, oder tippe unter **Oder eine Liste verwenden** auf eine Liste. Auf dem Telefon gibt es auch Vorschläge unter **Schnell hinzufügen**, etwa **Akkorde mitbringen** oder **Audio aufnehmen**.",
            "Wähle unter der eben hinzugefügten Aufgabe, **Wer** sie macht und **Wann**. Beides kann leer bleiben.",
            "Tippe auf den Pfeil einer Aufgabe, um sie zu ändern oder zu entfernen.",
          ],
        },
        {
          type: "p",
          text: "Bei einer geplanten Probe schreibst du Aufgaben direkt auf ihrer Seite, unter **AUFGABEN**: Sie werden beim Hinzufügen gespeichert. Siehe [[event-tasks]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Nur Admins wählen und ändern die Setlist der Probe. Mitglieder können sie über **FOKUS-SONGS** öffnen, aber nicht bearbeiten.",
        },
      ],
    },
    {
      id: "edit-a-rehearsal",
      title: "Eine Probe bearbeiten",
      summary: "Ändere Datum, Zeiten, Raum, Besetzung, Kosten, Fokus-Songs, Notizen oder Aufgaben einer geplanten Probe, direkt auf ihrer Seite.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Probe ändern", "Probe verschieben", "neu planen", "Probe aktualisieren"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne die Probe im **Kalender** oder auf Start.",
            "Tippe auf das, was du ändern willst: **Optionen** (…) → **Titel, Datum und Zeiten bearbeiten** die Kacheln **START**, **ENDE** und **DAUER**, den Stift neben dem Ort, oder **ÄNDERN** neben **ANWESENHEIT**, **FOKUS-SONGS**, **NOTIZEN FÜR DIE BAND** oder **STUDIOKOSTEN**. Aufgaben schreibst du direkt auf der Seite, unter **AUFGABEN**.",
            "Ein Fenster öffnet sich nur mit diesem Teil. **Titel, Datum & Zeiten** hat auch **Wiederholung**; **Besetzung** hat **Alle wählen**.",
            "Tippe auf **Speichern**. Der Button bleibt aus, bis sich etwas geändert hat.",
          ],
        },
        {
          type: "p",
          text: "Schließt du das Fenster mit **Abbrechen**, :x:, Zurück oder nach unten wischen, bleibt die Probe, wie sie war. Hast du etwas geändert, fragt zuerst **Änderungen speichern?** (bei der Besetzung **Besetzung speichern?**): **Speichern**, **Verwerfen** oder **Weiter bearbeiten**. Dasselbe fragt es, wenn du einen anderen Teil der Probe öffnest. Fokus-Songs speicherst du mit **Speichern** im Setlist-Fenster.",
        },
        {
          type: "list",
          title: "Wer es erfährt",
          items: [
            "Ein neues Datum oder ein neuer Beginn fragt erneut: Wer zugesagt hat, steht wieder auf „keine Antwort“ und bekommt „Probe verschoben“ mit der Frage. Wer abgesagt hat, erfährt nur den neuen Termin.",
            "Eine wiederkehrende Probe hat eine Antwort pro Mitglied für die ganze Serie: Die Serie verschieben (anderer Tag oder Beginn) fragt alle erneut; **Nur diesen Termin** verschieben fragt nur für diesen Termin erneut, und die Serie behält ihre Antworten.",
            "Ein neues Ende oder ein neuer Ort schickt den Personen in der Probe die Mitteilung „Probe aktualisiert“ und eine Push-Mitteilung.",
            "Mitglieder, die du zur Besetzung hinzufügst, bekommen die Einladung „Neue Probe“.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Vergangene Proben bearbeitest du genauso, auch auf einem Tablet. Mitglieder sehen die Seite ohne Stifte und ohne **ÄNDERN**.",
        },
      ],
    },
    {
      id: "delete-a-rehearsal",
      title: "Eine Probe löschen (absagen)",
      summary: "Entferne eine Probe aus dem Kalender; alle Beteiligten werden informiert.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Probe absagen", "Probe entfernen", "Probe löschen"],
      related: ["edit-a-rehearsal", "recurring-rehearsals"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne die Probe.",
            "Tippe auf **Optionen** (den …-Button oben) und dann auf **Diese Probe löschen**.",
            "Tippe auf **Ja, löschen** oder auf **Abbrechen**, um sie zu behalten. Eine Probe, die sich wiederholt, fragt stattdessen, welche Termine: **Diesen Termin löschen** entfernt nur den Termin, den du geöffnet hast, **Ganze Serie löschen** entfernt alle Termine samt ihren Notizen. Subs ohne Konto, die für diesen Termin gefragt waren und dazu keine E-Mail bekommen, stehen sofort in einer Liste, mit der fertigen Nachricht.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Das Löschen einer Probe oder einer ganzen Serie lässt sich nicht rückgängig machen. Ein einzelner gelöschter Termin kann zurückkommen: Ein Admin öffnet die Serie und tippt unter **Gelöschte Termine** neben dem Termin auf **WIEDERHERSTELLEN**. Subs, die wussten, dass er ausfällt, erfahren dann, dass er doch stattfindet, oder stehen mit der fertigen Nachricht in der Liste.",
        },
        {
          type: "p",
          text: "Die Mitglieder der Probe bekommen die Mitteilung „Probe abgesagt“ und eine Push-Mitteilung. Öffnen sie sie über eine alte Mitteilung, sehen sie **Probe abgesagt** und den Hinweis, dass ein Admin sie entfernt hat.",
        },
      ],
    },
    {
      id: "rehearsal-drafts",
      title: "Eine Probe als Entwurf speichern",
      summary: "Verlass den Assistenten mittendrin und stell die Probe später fertig.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Entwurf", "unfertig", "für später speichern"],
      related: ["create-a-rehearsal"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Assistenten auf **Abbrechen** oder den Schließen-Button, nachdem du etwas eingegeben hast.",
            "Tippe bei **Diese Probe als Entwurf speichern?** auf **Entwurf speichern**. **Verwerfen** wirft sie weg, :x: (**Weiter bearbeiten**) führt zurück.",
            "Zum Fertigstellen öffne den Entwurf über Entwürfe auf dem Startbildschirm oder über seinen Tag im Kalender.",
            "Um einen wieder geöffneten Entwurf wegzuwerfen, schließ den Assistenten und tippe auf **Entwurf löschen**.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Deine Entwürfe siehst nur du. Mitglieder bekommen nichts, bis du die Probe erstellst.",
        },
        {
          type: "p",
          text: "Schlägt das Speichern fehl, bleibt der Assistent offen und die Probe wird zusätzlich als Entwurf gesichert, damit nichts von deinen Eingaben verloren geht.",
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet"], text: "Auf einem Tablet hat der Editor auf einem Bildschirm in der Kopfzeile einen eigenen Button zum Speichern als Entwurf." }],
        },
      ],
    },
    {
      id: "recurring-rehearsals",
      title: "Wiederkehrende Proben",
      summary: "Wie wöchentliche, 14-tägige und monatliche Proben angezeigt werden und sich verhalten.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["wöchentliche Probe", "wiederholen", "jede Woche", "Serie", "14-tägig", "monatlich"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "p",
          text: "Wählst du bei **Wiederholung** etwas anderes als **Einmalig**, speichert BandWith eine Probe mit einer Wiederholungsregel. Die Liste **Demnächst** zeigt die Serie nur einmal: eine Karte mit :refresh: und wie oft sie sich wiederholt, den **NÄCHSTE**-Termin groß und die zwei danach. Ein einzeln verschobener (**VERSCHOBEN AUF …**) oder abgesagter Termin (**TERMIN ABGESAGT**) hat eine eigene Karte. Die Startseite zeigt nur den nächsten Termin. Das Monatsraster zeigt alle Termine, bis zu zwei Jahre im Voraus: den nächsten in der Probenfarbe, die späteren umrandet mit :refresh: (**Wiederholung** in der Legende). Auf der Probenseite listet **NÄCHSTE TERMINE** die nächsten 8 (**MEHR ANZEIGEN** für den Rest); tippe auf einen Termin, um ihn zu öffnen. Admins tippen bei einem Termin auf ⋯, um **Diesen Termin verschieben** oder **Diesen Termin absagen** einzeln, oder tippen auf **GANZE SERIE BEARBEITEN**. Unter **Wiederholung** legt **Endet** fest, wann die Serie aufhört: **Nie**, **An einem Datum** oder **Nach…** einer Anzahl von Malen. Eine neue Serie endet nach 3 Monaten, und die Zeile darunter sagt, was das ergibt, zum Beispiel 13 Proben · JEDEN DIENSTAG · 22. Dez. – 16. März. Zwei Wochen vor dem Ende sehen Admins „Diese Serie endet am …“ auf der Startseite: **Verlängern** fügt 3 Monate hinzu.",
        },
        {
          type: "table",
          head: ["Wiederholung", "Anzeige in der Probe"],
          rows: [
            ["Einmalig", "kein Rhythmus-Label: nur PROBE"],
            ["Je Woche", "JEDEN {day}, zum Beispiel JEDEN DIENSTAG"],
            ["14-tägig", "JEDEN ZWEITEN {day}"],
            ["Monatlich", "MONATLICH"],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Alle Termine einer Serie gehören zur selben Probe: eine Besetzung, eine Antwort pro Mitglied, eine Setlist. Bearbeiten ändert also jeden Termin. Zwei Dinge gehen für einen einzelnen Termin: ihn löschen (**Diesen Termin löschen**, siehe [[delete-a-rehearsal]]) und ihn verschieben: Änderst du das Datum, bietet **Welche Termine verschieben?** **Nur diesen Termin** oder **Die ganze Serie** an.",
        },
      ],
    },
    {
      id: "the-rehearsal-page",
      title: "Die Probenseite",
      summary: "Was eine Probe Admins und Mitgliedern zeigt.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Probendetails", "Anwesenheit", "Studiokosten", "Fokus-Songs", "Live"],
      related: ["answer-a-rehearsal-invite", "edit-a-rehearsal", "event-and-rehearsal-chats", "rehearsal-songs-and-prep-tasks", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Öffne eine Probe im **Kalender** oder auf Start. Ihre Seite ist blau, in der Farbe der Proben, und hat diese Teile:",
        },
        {
          type: "list",
          items: [
            "**Kommst du?**: die Antwortkarte für eingeladene Mitglieder (siehe [[answer-a-rehearsal-invite]]).",
            "**Live öffnen**, der Play-Button oben rechts (in der Seitenleiste auf einem Gerät mit zwei Bildschirmen), bei kommenden Proben (am Probentag ist es stattdessen der große Button unten): die Fokus-Songs mit Songtext, Akkorden und Taktlicht, der Admin leitet. Siehe [[stage-mode]].",
            "Zeitkacheln: **START**, **ENDE** und **DAUER** (wie viele Stunden). Der Ort steht unter dem Titel, mit **KARTE**.",
            "**Regie**, unter den Fokus-Songs (Admins): Lass ein Mitglied nur für diese Probe das Audio der Songs abspielen und die Bildschirme aller bewegen. Siehe [[stage-manager]].",
            "**ANWESENHEIT**: wer eingeladen ist und was geantwortet wurde.",
            "**FOKUS-SONGS**: bis zu acht Songs, mit **+ … WEITERE** und **SETLIST** für die ganze Liste.",
            "**NOTIZEN FÜR DIE BAND**: das Ziel oder die Notiz zur Probe, falls es eine gibt (die Notizen pro Song stehen unter **PROBENNOTIZEN**).",
            "**AUFGABEN**: was vorzubereiten ist, wer es macht und wie viele erledigt sind. Tippe auf eine Aufgabe, um sie abzuhaken.",
            "**STUDIOKOSTEN**: der Raum, die Stunden, die Summe und **Geteilt durch … Zusagen**, mit dem Betrag **PRO PERSON**.",
            "Unten: **PROBEN-CHAT** für Admins und für Mitglieder, die mit dabei geantwortet haben. In **Optionen** (…): **Zum Kalender hinzufügen**, dazu **Diese Probe löschen** für Admins (die alles andere mit **ÄNDERN** im jeweiligen Teil ändern) oder **Aus dieser Probe aussteigen** für Mitglieder.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Sieht alles oben, auch **STUDIOKOSTEN**, und kann die Probe bearbeiten oder löschen." },
            { role: "member", text: "Sieht die Probe nur, wenn der Admin ihn in die Besetzung aufgenommen hat. Sieht Zeiten, Raum, Anwesenheit, Fokus-Songs, Notizen und Aufgaben. Den Bereich Studiokosten sehen Mitglieder nicht. Aussteigen geht über **Optionen**." },
            { role: "deputy", text: "Eine für den Gig gebuchte Vertretung sieht die Proben, die für ihn gemacht wurden: Einladung, neues Datum, neue Uhrzeit oder neuen Ort und Absage, in der App oder per E-Mail. Wiederholt sich die Probe, sieht sie, wie oft und bis wann, und jeder Termin landet in ihrem Kalender. Die Songs stehen auf ihrer Seite; neue Songs erreichen Vertretungen mit BandWith als Mitteilung, ohne E-Mail. Sie antwortet **Ich bin dabei** oder **Ich kann nicht**. Hat sie abgesagt und das Datum ändert sich, kann die Band sie erneut fragen. Wird der Gig abgesagt, fallen die Proben dafür auch für sie weg; wird er wieder angesetzt, wird sie erneut für die Proben gefragt, die davor noch anstehen. Andere Bandproben bleiben verborgen." },
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Die Gesamtkosten des Raums sind Geld der Band und bleiben bei den Admins. Während einer Umfrage sehen Mitglieder nur ihren Anteil („je 12 $“).",
        },
      ],
    },
    {
      id: "answer-a-rehearsal-invite",
      title: "Auf eine Probeneinladung antworten oder aussteigen",
      summary: "Sag dem Admin, ob du kommst, ändere deine Antwort oder steig später aus.",
      roles: ["member"],
      kind: "task",
      keywords: ["Zusage", "dabei", "kann nicht", "Probe absagen", "aussteigen"],
      related: ["the-rehearsal-page", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          title: "Antworten",
          items: [
            "Öffne die Probe über die Mitteilung „Neue Probe“ oder im **Kalender**.",
            "Tippe auf der Karte **Kommst du?** auf **DABEI** oder **KANN NICHT**. Die Karte sagt, bis wann du antworten sollst („Antworte bis …, damit der Admin den Raum bestätigen kann.“).",
            "Um die Antwort später zu ändern, tippe auf der Karte **Deine Antwort** auf **Ändern** und wähle neu. Sagt die App, dass die Admins noch nichts wissen, ist deine Antwort gespeichert: Tippe auf **Erneut versuchen**, um die Benachrichtigung zu senden.",
            "Hattest du vorher vielleicht geantwortet, steht auf der Karte „Deine Antwort war Vielleicht. Wähle DABEI oder KANN NICHT.“: wähle eins davon.",
          ],
        },
        {
          type: "steps",
          title: "Aussteigen",
          items: [
            "Öffne die Probe und tippe auf **Optionen** (den …-Button oben).",
            "Tippe auf **Aus dieser Probe aussteigen**.",
            "Tippe bei **Aussteigen?** auf **Bestätigen**. Die Admins der Band werden informiert.",
          ],
        },
        { type: "note", tone: "tip", text: "Nach **KANN NICHT** oder einem Ausstieg bleibt der Termin grau in deinem Kalender, mit **Du kannst nicht**. Kannst du doch kommen, tippe dort auf **Ich kann doch**: Die Admins der Band werden informiert." },
        {
          type: "devices",
          rows: [{ devices: ["duoClosed", "duoBook", "duoLand"], text: "Auf einem Dual-Screen-Handy sitzt **Optionen** zusammen mit den anderen Aktionen der Kopfzeile in der seitlichen Leiste." }],
        },
      ],
    },
    {
      id: "propose-a-rehearsal",
      title: "Eine Probe vorschlagen (Mitglieder)",
      summary: "Bitte den Admin um eine Probe zu einem Thema, mit den Tagen, die dir passen.",
      roles: ["member"],
      kind: "task",
      keywords: ["Probe anfragen", "Probe vorschlagen", "Vorschlag Mitglied", "um Probe bitten"],
      related: ["handle-a-rehearsal-proposal", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe auf **Erstellen** (das + in der unteren Leiste) und wähle **Probe vorschlagen**. In einem leeren **Kalender** kannst du auch auf **Probe vorschlagen** tippen.",
            "Bist du in mehreren Bands, wähle die Band unter **Band wählen**.",
            "Gib ein **Thema** ein, zum Beispiel „Übergänge der neuen Setlist üben“. Das Feld ist Pflicht.",
            "Tippe, wenn du magst, auf die **Bevorzugte Tage (optional)**, die dir passen.",
            "Füge, wenn du magst, **Notizen oder Songs (optional)** hinzu.",
            "Tippe auf **An Admin senden**.",
          ],
        },
        {
          type: "p",
          text: "Die Admins der Band bekommen die Mitteilung „Neuer Probenvorschlag“ und eine Push-Mitteilung. Im **Kalender** erscheint der Vorschlag als **Dein Probenvorschlag** mit **Admin prüft** und **Offen bis** zu seinem letzten Tag: dem letzten deiner bevorzugten Tage in der kommenden Woche, ohne gewählten Tag nach 7 Tagen. Er bleibt, bis ein Admin daraus eine Umfrage macht oder ihn ablehnt oder dieser Tag vorbei ist: dann verschwindet er aus allen Listen. Konnte die Benachrichtigung nicht raus, sagt die App es: **Erneut senden** schickt sie noch einmal, ohne einen zweiten Vorschlag anzulegen.",
        },
        {
          type: "note",
          tone: "warning",
          text: "Du kannst pro Band alle 7 Tage einen Vorschlag senden. Hast du ihn verbraucht, zeigt der Bildschirm **Wochenlimit erreicht** und das Datum **Nächster möglicher Vorschlag**. Das Limit prüft auch der Server.",
        },
        {
          type: "list",
          title: "Sonderfälle",
          items: [
            "Noch in keiner Band: Du siehst **Band erforderlich** mit **Band erstellen**.",
            "Lehnt ein Admin deinen Vorschlag ab, bekommst du „Probenvorschlag abgelehnt“ (Mitteilung und Push), mit dem Grund, falls er einen angegeben hat, und er verschwindet aus deiner Liste.",
            "Doch anders entschieden? Tippe bei deinem Vorschlag auf **Zurückziehen** und dann bei „Deinen Vorschlag zurückziehen?“ noch einmal auf **Zurückziehen**. Die Admins sehen ihn nicht mehr.",
          ],
        },
        { type: "roles", rows: [{ role: "admin", text: "Admins schlagen nichts vor: Sie erstellen die Probe oder eine Umfrage direkt. Siehe [[create-a-rehearsal]]." }] },
      ],
    },
    {
      id: "handle-a-rehearsal-proposal",
      title: "Auf den Probenvorschlag eines Mitglieds reagieren",
      summary: "Mach aus dem Vorschlag eines Mitglieds eine Verfügbarkeitsumfrage oder lehne ihn ab.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Vorschlag", "Umfrage erstellen", "Vorschlag ablehnen", "Anfrage Mitglied"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll"],
      body: [
        {
          type: "steps",
          items: [
            "Du findest den Vorschlag auf Start unter **Du bist dran** (**Probenvorschlag**) oder im **Kalender** unter **Probenplanung**. Seine Karte im Kalender zeigt **Probenvorschlag eines Mitglieds**, **Vorgeschlagen von**, die **Bevorzugte Tage** und die Notiz. Du kannst ihn auch über die Mitteilung „Neuer Probenvorschlag“ öffnen.",
            "Tippe auf die Karte des Vorschlags oder auf ihren Button **Zur Umfrage** (im Mitteilungsfenster: **Umfrage aus Vorschlag erstellen**). Der Umfrage-Editor öffnet sich mit dem Thema als Titel, der Notiz und den bevorzugten Tagen schon ausgewählt.",
            "Füge Termine hinzu und starte die Umfrage wie in [[create-a-rehearsal-poll]].",
            "Oder tippe auf **Ablehnen**, um den Vorschlag ohne Umfrage zu schließen. Gib in **Diesen Vorschlag ablehnen?** optional einen **Grund (optional, … sieht ihn)** ein und tippe auf **Ablehnen**. Das Mitglied, das ihn gemacht hat, bekommt „Probenvorschlag abgelehnt“ (Mitteilung und Push) mit deinem Grund.",
            "Tust du nichts, verschwindet der Vorschlag nach dem Tag unter **Offen bis** aus der Liste.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Ein Vorschlag von Mitgliedern enthält keine Songs, keinen Ort und keine Kosten. Ergänze sie im Editor, bevor du die Umfrage startest.",
        },
      ],
    },

    // ───────────────────────────── Polls ─────────────────────────────
    {
      id: "create-a-rehearsal-poll",
      title: "Eine Verfügbarkeitsumfrage erstellen",
      summary: "Biete der Band ein paar Termine an und lass die Mitglieder über die passenden abstimmen.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Umfrage", "abstimmen", "Verfügbarkeit", "Termin finden", "Doodle", "Terminumfrage"],
      related: ["poll-who-votes-and-deadline", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Auf dem Handy",
          items: [
            "Tippe auf **Erstellen**, wähle **Neue Probe** und stell dann **Planungsmodus** auf **Umfrage**. Der Editor **Verfügbarkeitsumfrage** öffnet sich.",
            "Gib einen **Titel der Umfrage** ein: Das Feld ist zunächst leer und zeigt einen vorgeschlagenen Titel in Grau, das :check: rechts daneben übernimmt ihn. Bleibt es leer, bekommt die Umfrage den vorgeschlagenen Titel. Wenn du magst, ergänze **Ziel / Notizen (optional)**.",
            "Tippe unter **Wer abstimmt** auf ein Mitglied, um es auszuschließen. Du stimmst immer mit ab. Ist die Probe für einen Gig, wähle ihn unter **Für einen Gig (optional)**: Auch die gebuchten Subs werden nach Terminen gefragt.",
            "Fülle unter **Ort, Kosten & Songs** **Ort / Studio** (tipp ein paar Buchstaben und wähl einen Vorschlag, oder behalte, was du getippt hast), die **Raumkosten** (die **Aufteilung** zeigt den Anteil jeder Person) und die **Fokus-Songs** aus (tippe auf **Hinzufügen**).",
            "Füge Termine hinzu. Mit **Tage einer Woche** wählst du **Diese Woche** oder **Nächste Woche**: Montag bis Donnerstag, soweit noch nicht vorbei, sind schon gewählt (sind es weniger als zwei, öffnet sich die nächste Woche). Du änderst die **Tage**, legst **Start** und **Ende** fest und tippst auf **Gewählte Tage zur Umfrage hinzufügen**. Jeder Tag zeigt, wie viele Mitglieder frei sind. Mit **Ein Termin** wählst du **Terminvorschlag**, **Start** und **Ende** und tippst auf **Termin zur Umfrage hinzufügen**.",
            "Prüfe die **Terminvorschläge**. Entferne einen mit **Termin entfernen** oder tippe auf **Alle löschen**.",
            "Lege, wenn du magst, **Abstimmen bis** fest: einen Tag und eine Uhrzeit (siehe [[poll-who-votes-and-deadline]]). Das :x: neben dem Tag entfernt sie.",
            "Über **Umfrage starten** sagt eine Zeile, wie viele Mitglieder eine Benachrichtigung zum Abstimmen bekommen. Tippe auf **Umfrage starten**. Wurde noch kein Termin hinzugefügt, werden die gewählten Tage angeboten: Die leere Liste sagt, welche.",
          ],
        },
        {
          type: "p",
          text: "Jedes Mitglied, das abstimmen soll, bekommt die Mitteilung „Stimm über die Probenzeiten ab“ und eine Push-Mitteilung. Die Umfrage erscheint auf Start unter **Du bist dran** als **Wähle einen Probentermin** und im **Kalender** unter **Probenplanung** als **Umfrage · Aktiv**.",
        },
        {
          type: "p",
          text: "Von **Neue Probe** aus gestartet? Die Umfrage behält, was du dort festgelegt hast: Titel, Ort, Notizen, Tag und Uhrzeiten (als ersten Termin), die gewählten Leute, die Songs und die Raumkosten. **Schon festgelegt** oben listet sie auf. Doch anders entschieden? **Zurück** (oben oder unten, oder die Zurück-Taste des Telefons) führt mit all dem zum Probenformular zurück, dazu mit den Aufgaben, der Wiederholung und dem Session-Typ, die du festgelegt hattest. **Schließen** verlässt die Umfrage. Hast du etwas geändert, wirst du vorher gefragt (auch Zurück fragt, wenn mehr Termine als der erste verloren gingen): **Diese Umfrage verwerfen?** Tippe auf **Weiter bearbeiten** oder **Verwerfen**. Ohne Änderungen schließt sie sich einfach. Umfragen haben keine Entwürfe.",
        },
        {
          type: "list",
          title: "Was das Starten verhindert",
          items: [
            "Kein Termin: „Füg mindestens einen Termin hinzu, über den die Mitglieder abstimmen.“",
            "Ein Abstimmungstag nach dem ersten Termin: „Wähle einen Tag vor dem ersten Termin“.",
            "Denselben Tag mit derselben Startzeit zweimal hinzufügen: „Dieser Termin ist bereits hinzugefügt.“",
          ],
        },
        { type: "p", text: "Konnte die Benachrichtigung nicht raus, sagt die App es: **Erneut senden** schickt sie noch einmal, ohne eine zweite Umfrage anzulegen." },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet"],
              text: "Auf einem Tablet ist die Umfrage ein Editor auf einem Bildschirm, **Neue Probe** mit „Umfrage · Mitglieder stimmen über Termine ab“. Karten: **Session & Besetzung**, **Terminvorschläge** (eine Wochenleiste, gefärbt danach, wie viele Mitglieder frei sind; tippe auf einen Tag, um ihn mit den gewählten Zeiten hinzuzufügen), **Ort, Kosten & Songs** und **Abstimmungsfrist & Notiz**. Eine **Live-Vorschau** zeigt die Termine „So stimmen die Mitglieder ab“, mit dem **Favorit**.",
            },
          ],
        },
        { type: "shot", id: "shot-poll-builder", caption: "Der Editor für Verfügbarkeitsumfragen." },
        {
          type: "note",
          tone: "privacy",
          text: "Die Zahl der Freien kommt aus den Kalendern aller, aber angezeigt wird nur die Zahl („4 von 5 frei“), nie wer verhindert ist oder warum. **Wer Zeit hat** im Kalender zeigt zusätzlich nur die Tage, die Mitglieder selbst als belegt markiert haben, und die Termine der Band.",
        },
      ],
    },
    {
      id: "poll-who-votes-and-deadline",
      title: "Wer abstimmt und bis wann",
      summary: "Beschränke eine Umfrage auf einige Mitglieder und sag ihnen, bis wann sie antworten sollen.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Einladungsliste", "Eingeladene", "Frist", "abstimmen bis", "wer abstimmt"],
      related: ["create-a-rehearsal-poll", "vote-in-a-rehearsal-poll"],
      body: [
        {
          type: "p",
          text: "Standardmäßig soll jedes aktive Mitglied abstimmen. Wenn du unter **Wer abstimmt** jemanden ausschließt, hat die Umfrage eine Einladungsliste.",
        },
        {
          type: "list",
          items: [
            "Nur eingeladene Mitglieder bekommen die Umfrage und können abstimmen. Mitglieder, die du auslässt, bekommen sie nicht und können sie nicht öffnen: Der Server hält sie von ihnen fern.",
            "Die Admins der Band sehen die Umfrage immer. Ein Admin, der nicht auf der Liste steht, kann sie nur ansehen, markiert mit **Nicht eingeladen**. Der Admin, der sie startet, steht immer auf der Liste.",
            "Wenn du einen Termin festlegst, kommen nur die eingeladenen Mitglieder in die Probe: du auch, wenn du eingeladen warst oder abgestimmt hast. Verwalten kannst du sie so oder so.",
            "Der Anteil an den Raumkosten wird durch die Zahl der Personen geteilt, die abstimmen sollen.",
          ],
        },
        {
          type: "p",
          text: "**Abstimmen bis** ist ein Tag zwischen heute und dem ersten Terminvorschlag, dazu eine Uhrzeit (18:00, wenn du nichts änderst). Mitglieder sehen in der Umfrage „Abstimmen bis Fr., 11. Dez., 18:00“.",
        },
        {
          type: "note",
          tone: "warning",
          text: "Zur Abstimmungsfrist endet die Abstimmung: Die Umfrage zeigt **Abstimmung beendet** und „Die Abstimmung ist beendet. Ein Admin legt einen Termin fest.“ Spätere Stimmen lehnt der Server ab. Admins können trotzdem noch einen Termin festlegen.",
        },
      ],
    },
    {
      id: "vote-in-a-rehearsal-poll",
      title: "In einer Verfügbarkeitsumfrage abstimmen",
      summary: "Tippe auf die Termine, die dir passen, oder sag, dass keiner passt.",
      roles: ["member", "admin"],
      kind: "task",
      keywords: ["abstimmen", "Verfügbarkeit", "Termine wählen", "keiner passt", "Umfrage"],
      related: ["poll-who-votes-and-deadline", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Über die Umfragekarte",
          items: [
            "Tippe auf Start unter **Du bist dran** auf **Wähle einen Probentermin** (oder auf den Button **Abstimmen**); oder such im **Kalender** die Karte **Umfrage · Aktiv** und tippe auf **Abstimmen**: Die Abstimmung öffnet sich. Hast du geantwortet, zeigt ein Abzeichen **Erledigt** oder **Keine passt**.",
            "Tippe auf jeden Termin, der dir passt. Tippst du noch einmal, nimmst du die Stimme zurück. Du kannst mehrere Termine wählen.",
            "Tippe auf **Details**, um jeden Termin mit „{count}/{total} verfügbar“, den **Favorit** und wer abgestimmt hat zu sehen. Nach deiner Stimme schließen sich die Details von selbst („Schließt in …s“); tippe auf **Offen lassen**, um das zu verhindern.",
            "Hast du abgestimmt und passt doch kein Termin, tippe in den Details auf **Keine passt**.",
          ],
        },
        {
          type: "steps",
          title: "Über die Mitteilung",
          items: [
            "Tippe auf die Push-Mitteilung „Stimm über die Probenzeiten ab“ oder auf die Mitteilung unter der Glocke und dann auf **Abstimmen**.",
            "Tippe in **Verfügbarkeit für die Probe** unter **Wähl die Termine, die dir passen** auf die Termine, an denen du kannst.",
            "Tippe auf **Fertig**. Passt keiner der Termine, tippe stattdessen auf **Keine passt**.",
          ],
        },
        {
          type: "p",
          text: "**Keine passt** löscht deine Stimmen und sagt dem Admin, dass dir kein Termin passt: Admins sehen „Kein Termin passt für …“. Stimmst du später für einen Termin, ersetzt das diese Antwort. Kann sie nicht gesendet werden, bleiben deine Stimmen, wie sie waren: „Nicht gesendet. Deine Stimmen sind noch da.“ mit **Erneut versuchen**.",
        },
        {
          type: "list",
          title: "Was du beim Abstimmen siehst",
          items: [
            "Wenn sich die Probe wiederholt, wie: zum Beispiel „Wiederholt sich jede Woche bis 16. März“. Deine Stimme gilt nur für den ersten Termin.",
            "Den Ort und deinen Anteil am Raum („Blackbox Studios · je 12 $“) und die Fokus-Songs.",
            "„{answered} von {total} haben geantwortet“ und, falls es eine gibt, die Abstimmungsfrist.",
            "Unter **Antworten**, wer für welchen Termin gestimmt hat, sobald jemand abgestimmt hat.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Die Stimmen aktualisieren sich für alle live. Ohne Empfang bleibt deine Stimme auf dem Gerät (**Auf diesem Gerät gespeichert, wird gesendet, sobald du wieder online bist.**) und wird gesendet, sobald die Verbindung zurück ist. Wurde die Abstimmung inzwischen geschlossen, zählt sie nicht, und die App sagt es dir.",
        },
        { type: "shot", id: "shot-poll-card", caption: "Eine aktive Umfrage mit ihren Terminfeldern und Details." },
        {
          type: "devices",
          rows: [
            {
              devices: ["duoLaptop"],
              text: "In der Laptop-Haltung zeigt das Abstimmungsfenster Mitglieder und Tage auf dem oberen Bildschirm und deine Terminfelder mit **{day} festlegen** / **Termin festlegen** und **Fertig** auf dem unteren.",
            },
          ],
        },
      ],
    },
    {
      id: "lock-in-a-poll-date",
      title: "Einen Termin festlegen und die Probe erstellen",
      summary: "Wähle den Gewinnertermin einer Umfrage; BandWith erstellt die Probe und informiert die Band.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Umfrage abschließen", "Termin bestätigen", "Umfrage schließen", "festlegen", "Gewinner"],
      related: ["vote-in-a-rehearsal-poll", "the-rehearsal-page", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe auf der Umfragekarte auf **Details · Festlegen**. Im Mitteilungsfenster schau unter **Antworten · Termin festlegen**.",
            "Tippe neben dem gewünschten Termin (oft dem **Favorit**) auf **Festlegen**.",
            "Prüfe den **Probenort**. Vorausgefüllt ist der Ort aus der Umfrage, sonst bleibt das Feld leer: Leer gelassen ist der Ort der Probe offen, und ihre Seite fragt später danach.",
            "Tippe auf **Probe bestätigen**. Die Zeile darunter sagt, wie viele eingeladene Mitglieder die Probe in ihren Kalender bekommen.",
          ],
        },
        {
          type: "list",
          title: "Was passiert",
          items: [
            "Eine bestätigte Probe wird an diesem Datum und zu dieser Uhrzeit erstellt, mit Titel, Ort und Notiz der Umfrage.",
            "Die Raumkosten werden zu den Studiokosten der Probe, die Fokus-Songs zu ihrer Setlist. Konnten die Songs nicht gespeichert werden, sagt die Seite der Probe, wie viele fehlen, mit **Erneut versuchen**.",
            "Die eingeladenen Mitglieder kommen in die Probe. Wer für den gewählten Termin gestimmt hat, ist schon als dabei markiert und wird nicht noch einmal gefragt; die anderen antworten wie gewohnt ([[answer-a-rehearsal-invite]]). Du bist als dabei markiert. War die Umfrage für einen Gig, gehört die Probe zu diesem Gig und seine gebuchten Subs werden eingeladen.",
            "Wiederholt sich die Probe, ist eine Stimme kein Ja für die ganze Serie: Alle außer dir werden einmal für alle Termine gefragt, und die Benachrichtigung sagt, wie oft und bis wann sie sich wiederholt.",
            "Die Umfrage wird geschlossen und verschwindet von Start und aus dem Kalender. Alle in der Probe bekommen die Mitteilung „Probe bestätigt!“ und einen Push.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Hat ein anderer Admin die Umfrage einen Moment vor dir festgelegt, siehst du „Diese Umfrage wurde schon festgelegt oder geschlossen.“ und es entsteht keine zweite Probe.",
        },
      ],
    },
    {
      id: "delete-a-rehearsal-poll",
      title: "Eine Umfrage löschen",
      summary: "Entferne eine Umfrage mit allen Terminen und Stimmen.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Umfrage entfernen", "Umfrage abbrechen", "Umfrage abgesagt"],
      related: ["create-a-rehearsal-poll", "handle-a-rehearsal-proposal"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne **Details · Festlegen** der Umfrage oder öffne sie über ihre Mitteilung.",
            "Tippe auf **Umfrage löschen**.",
            "Tippe bei **Probenumfrage löschen?** noch einmal auf **Umfrage löschen** oder auf **Abbrechen**.",
            "Kann sie nicht gelöscht werden (keine Verbindung), geht nichts verloren: „Nicht gelöscht. Die Stimmen sind sicher.“ Termine und Stimmen bleiben; versuch es noch einmal.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Alle vorgeschlagenen Termine und Stimmen der Mitglieder werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.",
        },
        {
          type: "p",
          text: "War die Umfrage noch offen, bekommen alle, die abgestimmt haben oder abstimmen sollten, den Push „Umfrage abgesagt: {title}“, und die alte Mitteilung „Stimm über die Probenzeiten ab“ verschwindet aus ihrem Posteingang.",
        },
        {
          type: "p",
          text: "Um den Vorschlag eines Mitglieds zu schließen, zu dem es noch keine Umfrage gibt, nutze stattdessen **Ablehnen** (siehe [[handle-a-rehearsal-proposal]]).",
        },
      ],
    },
    {
      id: "rehearsal-polls-explained",
      title: "So funktionieren Vorschläge und Umfragen",
      summary: "Der Weg einer Probenanfrage, von der Idee eines Mitglieds bis zum Termin im Kalender.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Umfragestatus", "Vorschlagsstatus", "Probenplanung", "Du bist dran"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date"],
      body: [
        {
          type: "table",
          head: ["Phase", "Was das bedeutet", "Wer es sieht"],
          rows: [
            ["Vorschlag (**Admin prüft**)", "Ein Mitglied hat um eine Probe gebeten.", "Das Mitglied, das ihn gemacht hat, und die Admins."],
            ["Umfrage (**Umfrage · Aktiv**)", "Ein Admin hat Termine zur Abstimmung gestellt.", "Eingeladene Mitglieder und die Admins."],
            ["Bestätigt (**Probe · Bestätigt**)", "Ein Termin wurde festgelegt; die Probe steht im Kalender.", "Alle in der Probe."],
            ["Abgelehnt, abgelaufen oder gelöscht", "Ohne Probe geschlossen (ein Vorschlag läuft nach dem Tag unter **Offen bis** ab).", "Niemand: Sie verschwindet aus den Listen."],
          ],
        },
        {
          type: "p",
          text: "Umfragen, in denen du noch abstimmen musst, erscheinen auf Start unter **Du bist dran**; Admins sehen dort auch die Vorschläge, die Mitglieder geschickt haben. Dein eigener Vorschlag steht nicht auf Start: Du findest ihn im **Kalender**. Alle offenen Vorschläge und Umfragen stehen oben im **Kalender** unter **Probenplanung (…)**. Im **Kalender** folgen sie dem Bandfilter.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Startet Umfragen, macht aus Vorschlägen Umfragen, legt Termine fest, lehnt ab und löscht. Das kann jeder Admin der Band, nicht nur der, der die Umfrage gestartet hat." },
            { role: "member", text: "Schlägt vor (einmal pro Woche), stimmt ab, antwortet **Keine passt** und sieht, wer wofür gestimmt hat." },
            { role: "deputy", text: "Stimmt nicht mit der Band ab. Ist eine Umfrage für einen Gig, werden auch die dafür gebuchten Vertretungen nach Terminen gefragt." },
          ],
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["duoLaptop"],
              text: "In der Laptop-Haltung listet der „Band-Schreibtisch“ auf Start die Umfragen, bei denen du noch nicht abgestimmt hast, und Vorschläge, die auf eine Umfrage warten; tippe auf einen Eintrag, um ihn zu öffnen.",
            },
          ],
        },
      ],
    },

    // ───────────────────────────── Chat ─────────────────────────────
    {
      id: "the-chat-inbox",
      title: "Der Chat-Posteingang",
      summary: "Alle deine Band-, Event- und Direktchats in einer Liste.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Nachrichten", "Posteingang", "Chatliste", "ungelesen", "Nachrichten durchsuchen"],
      related: ["start-a-chat", "send-and-reply-to-messages", "delete-a-chat", "who-can-message-whom"],
      body: [
        {
          type: "p",
          text: "Tippe in der unteren Leiste auf **Chat**. Das Abzeichen am Tab zählt die ungelesenen Nachrichten.",
        },
        {
          type: "list",
          items: [
            "Filtere mit **ALLE**, **DIREKT**, **BANDS** oder **EVENTS**. Jeder Filter zeigt seine eigene Zahl ungelesener Nachrichten.",
            "Chats mit ungelesenen Nachrichten stehen oben. Eine Zeile zeigt den Namen („ · Band“ beim Bandchat), die Uhrzeit, die letzte Nachricht und entweder die Zahl der ungelesenen oder die Häkchen deiner eigenen letzten Nachricht.",
            "Jede Band, in der du bist, hat ihren Bandchat von Anfang an in der Liste, auch bevor jemand schreibt („Sag der Band hallo“): Tippe darauf, um ihn zu öffnen.",
            "Bist du in zwei oder mehr Bands, zeigt eine Zeile auch, zu welcher Band sie gehört.",
            "Ein grüner Punkt bei einem Direktchat heißt, dass die Person online ist.",
            "Gib mindestens zwei Buchstaben in **Chats durchsuchen…** ein, um Chats, Personen und Wörter in Nachrichten zu finden: Die Ergebnisse sind nach **CHATS**, **PERSONEN** und **NACHRICHTEN** gruppiert. Tippe auf eine Nachricht, um ihren Chat bei dieser Nachricht zu öffnen, hervorgehoben, auch wenn sie weit zurückliegt. Tippe auf **Suche löschen**, um zurückzugehen.",
            "Wisch einen Chat nach links und tippe auf **Entfernen**, um ihn aus deiner Liste zu nehmen. Alle anderen behalten die Unterhaltung ([[delete-a-chat]]).",
            "Starte einen neuen Chat mit dem Stift-Button (**Neuer Chat**) oben ([[start-a-chat]]).",
          ],
        },
        { type: "shot", id: "shot-chat-inbox", caption: "Der Chat-Posteingang mit den Filtern nach Chat-Typ." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "Die Liste und die geöffnete Unterhaltung stehen nebeneinander; der geöffnete Chat ist in der Liste hervorgehoben." },
            { devices: ["duoClosed", "duoBook", "duoLand"], text: "Auf einem Dual-Screen-Handy sitzt das Suchfeld in der seitlichen Leiste." },
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Im Solo-Modus (ohne Band) gibt es keinen Bandchat: Der Tab **Chat** erscheint nur, solange du noch einen Chat hast, etwa einen Direktchat nach dem Verlassen einer Band.",
        },
      ],
    },
    {
      id: "start-a-chat",
      title: "Einen Chat starten",
      summary: "Öffne den Bandchat, einen Event-Chat oder eine Direktnachricht.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["neuer Chat", "jemandem schreiben", "DM", "Direktnachricht", "Bandchat"],
      related: ["who-can-message-whom", "event-and-rehearsal-chats", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe in **Chat** oben auf den Stift-Button (**Neuer Chat**).",
            "Wähle den **Chat-Typ**: **DIREKT**, **BAND** oder **EVENT**. Das Blatt öffnet sich auf **BAND**.",
            "Such und wähle eine Person (**Admins suchen…** oder **Mitglieder suchen…**), eine Band (**Bands suchen…**) oder ein Event (**Events suchen…**).",
            "Tippe unten auf den Button: **… schreiben** oder **Chat … öffnen**.",
          ],
        },
        {
          type: "p",
          text: "Gibt es den Chat schon, öffnet BandWith ihn, statt einen zweiten anzulegen. Eine Band hat einen Bandchat mit allen aktiven Mitgliedern; ein Event hat einen Chat mit seiner Besetzung.",
        },
        {
          type: "p",
          text: "Du kannst jemandem auch aus der Mitgliederliste der Band schreiben: Öffne das Mitglied und tippe auf den Nachrichten-Button. Er erscheint nur, wenn einer von euch Admin ist.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "**DIREKT** listet alle Mitglieder deiner Bands. **EVENT** listet die Events der Bands, die du leitest: zuerst die kommenden (das nächste oben), dann ein Button, der die vergangenen zeigt." },
            { role: "member", text: "**DIREKT** listet die **Admins** der Band: Um ein anderes Mitglied zu erreichen, schreib im Bandchat (**Band-Chat öffnen**). **EVENT** listet nur die Events, bei denen du dabei bist und nicht abgesagt hast." },
          ],
        },
      ],
    },
    {
      id: "send-and-reply-to-messages",
      title: "Schreiben, antworten und erwähnen",
      summary: "Schreib Nachrichten, antworte auf eine bestimmte Nachricht, erwähne jemanden und lies ältere Nachrichten.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Nachricht senden", "antworten", "zitieren", "erwähnen", "@", "ältere Nachrichten", "offline", "Datei", "Anhang", "PDF", "Link"],
      related: ["message-receipts-and-online-status", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          title: "Senden",
          items: [
            "Öffne einen Chat und tippe unten auf **Nachricht schreiben…**.",
            "Schreib deine Nachricht und tippe auf **Nachricht senden**. Das Feld wächst beim Schreiben mit und behält Zeilenumbrüche, sodass eine eingefügte Adresse oder Setlist so bleibt, wie sie ist. Auf einer Tastatur sendet die Eingabetaste und Umschalt+Eingabetaste beginnt eine neue Zeile; auf einem Touchscreen beginnt die Eingabetaste eine neue Zeile.",
          ],
        },
        {
          type: "steps",
          title: "Eine Datei oder einen Link senden",
          items: [
            "Tippe auf **Datei anhängen** (die Büroklammer neben dem Nachrichtenfeld) und wähle eine PDF-, Word-, Excel-, PowerPoint- oder Textdatei, ein Bild, eine Aufnahme oder ein Video. Dokumente dürfen bis zu 5 MB groß sein, Audio und Video bis zu 25 MB.",
            "Die Nachricht zeigt die Datei mit Namen, Größe und **Öffnen** (**Abspielen** bei Audio und Video). Tippe darauf: Die Datei öffnet sich in der App, über dem Chat, und **Schließen** bringt dich zur selben Nachricht zurück. Ein PDF zeigt seine Seiten direkt dort; auf vielen Telefonen und Tablets ändern **Vergrößern** und **Verkleinern** die Größe. Wo du stattdessen **Öffnen** siehst, öffnet es sich in einer Vorschau. Word-, Excel- und PowerPoint-Dateien öffnen sich in einer Vorschau oder in der App, die sie liest; im Browser tippst du auf **Herunterladen**.",
            "Eine zu große Datei sagt es, bevor etwas gesendet wird, zum Beispiel „Stage plan.pptx ist 8 MB groß. Die Grenze liegt bei 5 MB.“ Tippe auf **Stattdessen einen Link senden** und füge einen Link zur Datei ein (Dropbox, Google Drive…).",
            "Ein Link in einer Nachricht, der mit https:// beginnt, lässt sich antippen: Auf einem Telefon oder Tablet öffnet er sich in der App, und schließt du die Seite, bist du wieder hier; auf einem Computer in einem neuen Tab. Karten-, WhatsApp- und Zahlungslinks öffnen sich in ihrer eigenen App.",
          ],
        },
        {
          type: "steps",
          title: "Auf eine Nachricht antworten",
          items: [
            "Wisch auf Handy oder Tablet die Nachricht nach rechts oder halte ihre Blase gedrückt und tippe auf **Antworten**. Mit der Maus fährst du darüber und klickst auf **Auf Nachricht antworten**.",
            "Das Eingabefeld zeigt **Antwort an …**. Schreib und sende. Tippe auf **Antwort abbrechen**, um aufzuhören.",
          ],
        },
        {
          type: "steps",
          title: "Jemanden erwähnen",
          items: [
            "Tippe @ und den Anfang eines Namens.",
            "Tippe in den Vorschlägen auf die Person (die Eingabetaste wählt die erste). Der Name wird fett angezeigt.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "In Band- und Event-Chats zeigt jede Nachricht den Namen des Absenders, bei Admins mit „ · Admin“.",
            "Der Chat lädt die letzten 50 Nachrichten. Scroll nach oben und tippe auf **Frühere Nachrichten laden**, um mehr zu sehen.",
            "Reaktionen und Bearbeiten gibt es noch nicht. Um eine eigene Nachricht für alle zu löschen, halte sie gedrückt (mit der Maus fährst du darüber und klickst auf den …-Button), tippe auf **Für alle löschen** und bestätige. Danach sehen alle an ihrer Stelle **Nachricht gelöscht**.",
            "Um uns eine Nachricht oder Datei einer anderen Person zu melden, halte sie gedrückt (mit der Maus: Rechtsklick) und tippe auf **Melden**: Niemand in der Band erfährt, wer gemeldet hat. Willst du von jemandem keine Nachrichten mehr bekommen, öffne die Karte der Person unter **Mitglieder** und tippe auf **Blockieren**. Rückgängig machen: Einstellungen › **Datenschutz & Konto** › **Blockierte Personen**.",
            "Ohne Verbindung bleiben Nachrichten, Fotos und Dateien im Chat mit dem Hinweis **Warte auf Verbindung** und werden von selbst gesendet, sobald du wieder online bist, auch wenn du den Chat oder die App schließt. Was nicht gesendet werden konnte, zeigt **Nicht gesendet**: Tippe auf **Erneut versuchen** oder **Löschen**. Die neuesten Nachrichten eines geöffneten Chats kannst du ohne Empfang wieder lesen.",
            "Die erwähnte Person bekommt eine Mitteilung „{name} hat dich erwähnt“.",
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["duoLaptop"], text: "In der Laptop-Haltung füllen die Nachrichten den oberen Bildschirm, und das Eingabefeld öffnet sich auf dem unteren." }],
        },
      ],
    },
    {
      id: "event-and-rehearsal-chats",
      title: "Event- und Proben-Chats",
      summary: "Ein Chat für die Leute eines Gigs oder einer Probe, mit den Zeiten oben angeheftet.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Event-Chat", "Gig-Chat", "Proben-Chat", "Besetzungs-Chat", "Event-Leiste"],
      related: ["start-a-chat", "gig-workspace", "the-rehearsal-page"],
      body: [
        {
          type: "steps",
          title: "Öffnen",
          items: [
            "Öffne den Gig oder die Probe.",
            "Tippe auf **EVENT-CHAT** (bei einem Gig) oder **PROBEN-CHAT** (bei einer Probe).",
          ],
        },
        {
          type: "p",
          text: "Im Chat sind die Besetzung des Events (alle, die nicht abgesagt haben) und die Admins der Band. Wer später zur Besetzung kommt, ist ab der nächsten Nachricht dabei.",
        },
        {
          type: "p",
          text: "Eine Leiste oben zeigt das Event: Titel, **Heute** / **Morgen** oder das Datum, **Load-in …** (oder **Start …**) und den Ort, dazu **Abgesagt** oder **Vergangener Termin**, wenn das zutrifft. Tippe darauf, um das Event zu öffnen.",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Die Leiste und der Seitenbereich zeigen nur die Logistik: Zeiten, Ort und Status. Nie die Gage oder den Kunden.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Kann den Chat jedes Events der Band öffnen." },
            { role: "member", text: "Sieht den Chat-Button erst nach einer Zusage. Wer absagt, verliert den Zugriff: „Du kannst nur in Events schreiben, an denen du teilnimmst.“" },
          ],
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet", "duoBook", "duoLand"],
              text: "Mit zwei Bereichen (Tablet im Querformat oder aufgeklapptes Dual-Screen-Handy) zeigt ein Kontextbereich neben dem Verlauf die Zeiten (**Load-in**, **Soundcheck**, **Show**, **Ende**), den Ort, den Status, **In diesem Chat · Besetzung …/…** und wer online ist, mit **Gig öffnen**.",
            },
          ],
        },
        { type: "shot", id: "shot-event-chat", caption: "Ein Event-Chat mit Event-Leiste. Auf einem Tablet steht der Kontextbereich daneben." },
        {
          type: "note",
          tone: "tip",
          text: "Persönliche Gigs haben keinen Chat: „Event-Chats gibt es für Events der Band.“",
        },
      ],
    },
    {
      id: "who-can-message-whom",
      title: "Wer wem schreiben kann",
      summary: "Die Chat-Regeln für Admins, Mitglieder und Vertretungen.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["Chat-Regeln", "Berechtigungen", "Nachrichten eingeschränkt", "kann nicht schreiben"],
      related: ["start-a-chat", "event-and-rehearsal-chats"],
      body: [
        {
          type: "table",
          head: ["Chat", "Admin", "Mitglied"],
          rows: [
            ["Band-Chat", "Ja, in Bands, in denen du aktiv bist", "Ja, in Bands, in denen du aktiv bist"],
            ["Event-Chat", "Jedes Event deiner Band", "Nur Events, bei denen du dabei bist und nicht abgesagt hast"],
            ["Direktnachricht", "Alle in deinen Bands", "Nur Admins einer gemeinsamen Band"],
          ],
        },
        {
          type: "p",
          text: "Zwei Mitglieder können sich nicht direkt schreiben; sie reden im Band- oder Event-Chat. Die Regeln werden geprüft, wenn du einen Chat startest, und bei jedem Senden.",
        },
        {
          type: "p",
          text: "Greift eine Regel, wird das Eingabefeld durch ein Schloss mit dem Grund ersetzt, zum Beispiel „Direktnachrichten sind nur mit Admins der Band möglich.“ oder „Du hast keinen Zugriff mehr auf diesen Chat.“ (nachdem du die Band verlassen hast oder aus dem Gig genommen wurdest).",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Vertretungen sind keine Bandmitglieder und daher in keinem Band-, Event- oder Direktchat. Die Band erreicht sie über Vertretungsanfragen („In der App anfragen“), und sie antworten in Vertretungs-Gigs. Siehe [[deputy-in-the-app]]." },
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Ein Direktchat bleibt zwischen seinen beiden Personen. BandWith nutzt ihn nie für eine Unterhaltung mit jemand anderem, also kann niemand sonst diesen Verlauf lesen.",
        },
      ],
    },
    {
      id: "message-receipts-and-online-status",
      title: "Häkchen, Lesebestätigungen und Online-Status",
      summary: "Was die Uhr, ein Häkchen und zwei Häkchen bedeuten.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Häkchen", "Lesebestätigung", "zugestellt", "gelesen", "online"],
      related: ["send-and-reply-to-messages", "the-chat-inbox"],
      body: [
        {
          type: "table",
          head: ["Zeichen", "Bedeutung"],
          rows: [
            ["Uhr (**Wird gesendet**)", "Deine Nachricht ist unterwegs."],
            ["Ein Häkchen (**Gesendet**)", "Auf dem Server gespeichert."],
            ["Zwei graue Häkchen (**Zugestellt**)", "Sie ist auf den Handys der anderen angekommen."],
            ["Zwei farbige Häkchen (**Gelesen**)", "Sie haben den Chat nach deiner Nachricht geöffnet."],
          ],
        },
        {
          type: "p",
          text: "In Band- und Event-Chats ändern sich die Häkchen erst, wenn alle die Nachricht bekommen oder gelesen haben. Wer nach dem Senden dazukam, zählt nicht mit.",
        },
        {
          type: "steps",
          title: "Sehen, wer deine Nachricht gelesen hat",
          items: [
            "Halte in einem Band- oder Event-Chat eine eigene Nachricht gedrückt (mit der Maus fährst du darüber und klickst auf den …-Button).",
            "Das Menü zeigt **Nachrichteninfo** mit „Von {count} von {total} gelesen“. Tippe darauf.",
            "Das Blatt listet die Personen unter **Gelesen von**, **Zugestellt an** und **Noch nicht zugestellt** auf.",
          ],
        },
        {
          type: "p",
          text: "Die Kopfzeile eines Direktchats zeigt **Online** oder **Offline**. Gruppenchats zeigen „{count} Mitglieder · {count} online“: Tippe darauf (oder auf **Optionen**, dann **Leute in diesem Chat**), um alle im Chat zu sehen, wer Admin ist und wer online ist. In einem Event-Chat zeigt jede Person auch ihre Antwort auf den Gig.",
        },
      ],
    },
    {
      id: "delete-a-chat",
      title: "Einen Chat aus deiner Liste entfernen",
      summary: "Räum deine Chatliste auf, ohne die Nachrichten anderer anzutasten.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Unterhaltung löschen", "Chat leeren", "Chat entfernen", "Chat ausblenden", "Nachricht löschen", "Nachrichten löschen"],
      related: ["the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "Wisch den Chat in der Chatliste nach links und tippe auf **Entfernen**. Oder öffne den Chat, tippe oben rechts auf **Optionen** (…) und dann auf **Aus meiner Liste entfernen**.",
            "Bestätige mit **Entfernen** oder tippe auf **Abbrechen**.",
          ],
        },
        {
          type: "table",
          head: ["Was du tust", "Was passiert"],
          rows: [
            ["Einen Chat aus deiner Liste entfernen", "Nur deine Liste ändert sich. Alle anderen behalten jede Nachricht, auch deine."],
            ["Eine eigene Nachricht für alle löschen", "Alle im Chat sehen an ihrer Stelle „Nachricht gelöscht“. Nur deine eigenen Nachrichten lassen sich löschen ([[send-and-reply-to-messages]])."],
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Ein entfernter Chat kommt zurück, sobald jemand schreibt, nur mit den neuen Nachrichten. Eine Nachricht für alle zu löschen lässt sich nicht rückgängig machen.",
        },
      ],
    },
    {
      id: "rehearsal-and-chat-notifications",
      title: "Mitteilungen zu Proben, Umfragen und Chat",
      summary: "Welche Aktionen wen informieren und welche zusätzlich eine Push-Mitteilung senden.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Push", "Mitteilung", "Benachrichtigung", "Glocke", "Abzeichen", "Erinnerung", "Vortag", "Umfrage abgesagt"],
      related: ["answer-a-rehearsal-invite", "vote-in-a-rehearsal-poll", "send-and-reply-to-messages"],
      body: [
        {
          type: "table",
          head: ["Wann", "Wer informiert wird", "Push"],
          rows: [
            ["Ein Mitglied schlägt eine Probe vor", "Die Admins der Band", "Ja"],
            ["Ein Admin startet eine Umfrage", "Die Mitglieder, die abstimmen sollen", "Ja"],
            ["Ein Termin wird festgelegt", "Die Personen, die in die Probe kommen", "Ja"],
            ["Eine offene Umfrage wird gelöscht", "Wer abgestimmt hat oder abstimmen sollte", "Ja"],
            ["Eine Probe wird erstellt oder du wirst hinzugefügt", "Die eingeladenen Mitglieder", "Ja"],
            ["Datum, Uhrzeit oder Ort ändern sich", "Alle, die bei der Probe dabei sind, und die Admins der Band", "Ja"],
            ["Nur der Name oder die Notizen ändern sich", "Alle, die bei der Probe dabei sind, und die Admins der Band", "Nein, nur im Posteingang"],
            ["Eine Probe wird gelöscht", "Alle, die bei der Probe dabei sind, und die Admins der Band", "Ja"],
            ["Am Vortag, ab 10:00 in der Zeitzone der Band: „Probe morgen: {title}“ mit Beginn und Ort", "Wer nicht abgesagt hat (ohne Besetzung die ganze Band); bei einer wiederkehrenden Probe für jeden Termin", "Ja"],
            ["Ein Mitglied steigt aus oder antwortet", "Die Admins der Band", "Ja beim Aussteigen"],
            ["Eine neue Chatnachricht", "Alle anderen im Chat", "Ja"],
          ],
        },
        {
          type: "list",
          items: [
            "Eine Mitteilung zu einer Umfrage öffnet das Abstimmungsfenster, eine zu einer Probe öffnet die Probe, eine Chat-Mitteilung öffnet den Chat.",
            "Öffnest du die App mit einer Umfrage oder einem Vorschlag ohne deine Antwort, zeigt BandWith das einmal in einem kleinen Pop-up.",
            "Für einen Chat, den du gerade offen hast, kommt keine Push-Mitteilung. Öffnest du einen Chat, werden seine Mitteilungen als gelesen markiert.",
            "Um einen sehr aktiven Chat ruhigzustellen, öffne ihn, tippe auf **Optionen** und **Diesen Chat stummschalten**: Seine Nachrichten landen weiter in der Glocke, aber dein Telefon klingelt nicht, außer wenn dich jemand erwähnt. **Stummschaltung aufheben** schaltet den Ton wieder ein.",
            "Gehört die Mitteilung zu einer anderen deiner Bands, fragt die App zuerst, ob du die Band wechseln willst.",
            "Schalte alle Push-Mitteilungen in **Einstellungen** mit **Push-Mitteilungen** aus („Gig-Einladungen, Umfragen, Chatnachrichten“). Unter der Glocke bleibt jede Mitteilung erhalten: Wer eine öffnet, markiert sie als gelesen; nur **Löschen** bei einem Eintrag oder **Löschen** für die ganze Liste entfernt ihn.",
          ],
        },
      ],
    },
  ],

  faq: [
    {
      q: "Kann ein Mitglied eine Probe erstellen?",
      a: "Nein. Mitglieder tippen auf **Probe vorschlagen**, und die Admins entscheiden. Admins planen die Probe direkt oder starten eine Umfrage.",
      roles: ["member"],
    },
    {
      q: "Warum kann ich nur einen Probenvorschlag pro Woche senden?",
      a: "Damit die Planung übersichtlich bleibt, kann jedes Mitglied pro Band alle 7 Tage einen Vorschlag machen. Der Bildschirm zeigt, ab wann du wieder vorschlagen kannst.",
      roles: ["member"],
    },
    {
      q: "Warum steht bei einer Umfrage „Nicht eingeladen“?",
      a: "Du bist Admin der Band, und der Admin, der die Umfrage gestartet hat, hat dich unter **Wer abstimmt** ausgelassen. Du kannst die Umfrage lesen, aber abstimmen dürfen nur eingeladene Mitglieder. Mitglieder, die ausgelassen wurden, sehen die Umfrage gar nicht.",
      roles: ["admin"],
    },
    {
      q: "Wird die Umfrage zur Abstimmungsfrist geschlossen?",
      a: "Für die Abstimmung ja: Nach der Frist zeigt die Umfrage **Abstimmung beendet**, und niemand kann mehr abstimmen. Ein Admin legt dann einen Termin fest oder löscht die Umfrage.",
    },
    {
      q: "Sehen Mitglieder, was der Proberaum kostet?",
      a: "Während einer Umfrage sehen sie nur ihren Anteil („je 12 $“). Die gesamten Studiokosten auf der Probenseite sehen nur Admins.",
    },
    {
      q: "Kann ich einem anderen Mitglied direkt schreiben?",
      a: "Nur wenn einer von euch Admin einer gemeinsamen Band ist. Sonst nutzt ihr den Band- oder den Event-Chat.",
      roles: ["member"],
    },
    {
      q: "Warum kann ich den Proben-Chat nicht öffnen?",
      a: "Mitglieder sehen **PROBEN-CHAT**, nachdem sie **DABEI** geantwortet haben. Hast du abgesagt, hast du keinen Zugriff mehr.",
      roles: ["member"],
    },
    {
      q: "Kann ich eine einzelne Nachricht bearbeiten oder löschen oder ein Foto schicken?",
      a: "Du kannst deine eigenen Nachrichten für alle löschen: Halte die Nachricht gedrückt und tippe auf Für alle löschen. Um ein Foto oder eine andere Datei zu schicken, tippe auf **Datei anhängen** (die Büroklammer neben dem Nachrichtenfeld). Nachrichten bearbeiten geht nicht.",
    },
    {
      q: "Wenn ich einen Chat aus meiner Liste entferne, verlieren die anderen dann die Unterhaltung?",
      a: "Nein. Wenn du einen Chat entfernst, verschwindet er nur aus deiner Liste. Alle anderen behalten jede Nachricht, auch deine.",
    },
    {
      q: "Was passiert mit Nachrichten, die ich ohne Verbindung sende?",
      a: "Sie warten im Chat, markiert mit „Warte auf Verbindung“, und werden von selbst gesendet, sobald die Verbindung wieder da ist. Bei einer Nachricht, die der Server ablehnt, steht „Nicht gesendet“, mit der Möglichkeit, es erneut zu versuchen.",
    },
    {
      q: "Können Vertretungen den Chat nutzen?",
      a: "Nein. Vertretungen sind keine Bandmitglieder. Die Band erreicht sie über Vertretungsanfragen in der App.",
      roles: ["deputy"],
    },
  ],

  glossary: [
    { term: "Probenvorschlag", definition: "Die Bitte eines Mitglieds um eine Probe, mit Thema und bevorzugten Tagen. Sie wartet bis zu ihrem letzten bevorzugten Tag auf einen Admin.", see: "propose-a-rehearsal" },
    { term: "Verfügbarkeitsumfrage", definition: "Eine Liste von Terminvorschlägen, über die die Band abstimmt, bevor ein Admin einen auswählt.", see: "create-a-rehearsal-poll" },
    { term: "Terminvorschlag", definition: "Ein Datum mit Start- und Endzeit, das in einer Umfrage angeboten wird.", see: "create-a-rehearsal-poll" },
    { term: "Planungsmodus", definition: "Der Schalter zwischen **Direkt planen** und **Umfrage**, wenn ein Admin eine neue Probe beginnt.", see: "create-a-rehearsal" },
    { term: "Wer abstimmt", definition: "Die Mitglieder, die über eine Umfrage abstimmen sollen. Schließt du jemanden aus, entsteht eine Einladungsliste.", see: "poll-who-votes-and-deadline" },
    { term: "Abstimmen bis", definition: "Der Tag und die Uhrzeit, ab denen eine Umfrage keine Stimmen mehr annimmt. Danach zeigt sie „Abstimmung beendet“.", see: "poll-who-votes-and-deadline" },
    { term: "Favorit", definition: "Der Termin der Umfrage mit den bisher meisten Stimmen.", see: "vote-in-a-rehearsal-poll" },
    { term: "Keine passt", definition: "Eine Antwort in der Umfrage, die heißt, dass dir kein angebotener Termin passt. Sie löscht deine Stimmen und informiert den Admin.", see: "vote-in-a-rehearsal-poll" },
    { term: "Festlegen", definition: "Den Gewinnertermin einer Umfrage wählen; dabei entsteht die Probe.", see: "lock-in-a-poll-date" },
    { term: "Freie Mitglieder", definition: "Wie viele Mitglieder zu einer Zeit nichts anderes im Kalender haben, zum Beispiel „4 von 5 frei“. Angezeigt wird nur die Zahl.", see: "create-a-rehearsal-poll" },
    { term: "Fokus-Songs", definition: "Die Songs, an denen ihr in einer Probe arbeitet. Sie werden zur Setlist der Probe.", see: "rehearsal-songs-and-prep-tasks" },
    { term: "Session-Typ", definition: "Ganze Band, Gesang, Rhythmus, Akustik oder Sonstiges: Er gibt der Probe ihren Namen und wählt die Besetzung vor.", see: "create-a-rehearsal" },
    { term: "Band-Chat", definition: "Der eine Chat, in dem alle aktiven Mitglieder einer Band sind.", see: "start-a-chat" },
    { term: "Event-Chat", definition: "Der Chat eines Gigs oder einer Probe, für seine Besetzung und die Admins.", see: "event-and-rehearsal-chats" },
    { term: "Event-Leiste", definition: "Die Leiste oben in einem Event-Chat mit Datum, Load-in- oder Startzeit und Ort.", see: "event-and-rehearsal-chats" },
    { term: "Häkchen", definition: "Die Zeichen neben deinen Nachrichten: wird gesendet, gesendet, zugestellt, gelesen.", see: "message-receipts-and-online-status" },
  ],
};

export default together;
