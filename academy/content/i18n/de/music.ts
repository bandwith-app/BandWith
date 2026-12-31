import type { AreaText } from '../../types';

const music: AreaText = {
  area: {
    id: "music",
    title: "Repertoire, Setlists & Bühne",
    intro:
      "Halte die Songs der Band in einer Bibliothek, stell Setlists für Gigs zusammen und lies Songtexte und Akkorde auf der Bühne, alle beim selben Song.",
    icon: "music",
  },

  articles: [
    // ───────────────────────────── Repertoire ─────────────────────────────
    {
      id: "repertoire-overview",
      title: "Der Bildschirm Repertoire",
      summary: "Wo die Songs und Setlists der Band liegen und was jeder Teil des Bildschirms macht.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Songs", "Bibliothek", "Katalog", "Repertoire", "Songliste", "Bereitschaft"],
      related: ["add-a-song", "song-menu-actions", "build-a-setlist", "music-what-members-can-do"],
      body: [
        {
          type: "p",
          text: "Das Repertoire ist die Song-Bibliothek der Band. Jeder Song darin gehört der Band, und jedes aktive Mitglied kann jeden Song lesen. Setlists werden aus diesen Songs zusammengestellt.",
        },
        {
          type: "steps",
          title: "Repertoire öffnen",
          items: [
            "Tippe auf der Seite **Band** auf **Repertoire**.",
            "Oben wählst du, wessen Songs du siehst: die einer Band, **Meine Songs**, nur deine (siehe [[my-songs]]), oder **Alle**, wo ein Song, den du in zwei Bands spielst, eine einzige Zeile ist.",
          ],
        },
        {
          type: "list",
          title: "Was du auf dem Bildschirm siehst",
          items: [
            "**Songs** und **Setlists** oben wechseln zwischen den beiden Listen. Jede zeigt, wie viele es gibt.",
            "Die Suche schaut in die Songs der Band und in deine und sagt, wo jeder liegt. Unter **Setlists** sucht sie nach den Namen.",
            "Die große Karte zeigt einen Song, den die Band gerade lernt, zum direkten Weitermachen.",
            "Jeder Song hat drei Zeilen: den Titel, den Interpreten, dann Tonart und BPM. **Vorschlag** oder **Wird geübt** steht dahinter, wenn der Song noch nicht bereit ist. Die Länge steht rechts. Unter **Alle** nennt die dritte Zeile jede Band, die ihn spielt, mit ihrer Tonart.",
            "Auf dem Handy spielt **Abspielen** links in der Zeile die Aufnahme des Songs ab oder öffnet seinen Link.",
            "Tippe an eine andere Stelle einer Songzeile, um die Seite des Songs zu öffnen (siehe [[song-menu-actions]]).",
            "Über den Songs sehen Admins **Vorschläge der Mitglieder**, wenn etwas auf Prüfung wartet; Mitglieder sehen immer **Meine Vorschläge** (siehe [[review-song-suggestions]] und [[suggest-a-change-to-a-song]]). Dort erscheint auch eine Zeile **Zum Üben**, wenn Songs offene Probennotizen für dich oder die Band haben: Sie öffnet die Seite **Zum Üben**.",
          ],
        },
        {
          type: "table",
          head: ["Status", "Bedeutung"],
          rows: [
            ["**Bereit**", "Die Band spielt ihn."],
            ["**Wird geübt**", "Die Band arbeitet daran. Neue Songs, angenommene Vorschläge und eine importierte Liste beginnen hier, außer man wählt **Bereit**."],
            ["**Vorschlag**", "Ein Mitglied hat ihn vorgeschlagen. Er wartet darauf, dass ein Admin ihn annimmt oder ablehnt."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Sieht unten in der Songliste **Song hinzufügen** und unten in der Setlist-Liste **Neue Setlist**. **Optionen** (•••) oben enthält **Songliste importieren**. Kann jeden Song bearbeiten, seinen Status ändern und ihn löschen." },
            { role: "member", text: "Liest jeden Song und jede Setlist. Der Button unten in der Songliste ist **Vorschlagen**; in der Setlist-Liste gibt es keinen Button." },
            { role: "deputy", text: "Eine Vertretung ist kein Bandmitglied und hat kein Repertoire. Vertretungen sehen nur die Gigs, für die sie angefragt wurden, und sobald sie gebucht sind, deren Proben (siehe [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Im Querformat stehen links in einer Spalte die Suche, **Songs** und **Setlists**, die Statusfilter und **Song hinzufügen**; neben der Liste ist immer ein Song oder eine Setlist offen, zuerst der Song, den du gerade lernst. Im Hochformat sind die Songs eine Tabelle mit **Tonart**, **Tempo**, **Status** und **Dauer**, und der offene Song schiebt sich darüber." },
            { devices: ["duoBook", "duoLand"], text: "Das Repertoire ist die linke Seite: die Kopfzeile, die Suche mit **Song hinzufügen** daneben, die Tabs, die Filter und die Liste. Rechts ist von Anfang an ein Song oder eine Setlist offen, zuerst der Song, den du gerade lernst; tippe auf eine Zeile, um zu wechseln." },
            { devices: ["duoLaptop"], text: "Die Karte **Band-Repertoire** wandert in die obere Hälfte (das Display), die Listen bleiben in der unteren Hälfte." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "Das Repertoire in der Songliste." },
      ],
    },
    {
      id: "add-a-song",
      title: "Einen Song zum Repertoire hinzufügen",
      summary: "Füge einen Song auf der Editor-Seite hinzu: Nur der Titel ist nötig. Der Rest kann warten, der Song hat seine eigene Seite.",
      roles: ["admin"],
      kind: "task",
      keywords: ["neuer Song", "Song anlegen", "Titel hinzufügen", "Songformular"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire unter **Songs** auf **Song hinzufügen**. Eine leere Seite öffnet sich, oben steht **Neu, für die Band**. Von jeder anderen Seite: **+** und dann **Neuer Song**, oder **Neuer Song** unter **Band-Werkzeuge** auf Home. Dieselbe Seite öffnet sich darüber, und nach Speichern oder Schließen bist du wieder dort.",
            "Schreib den Titel in **Titel**. Beim Tippen erscheinen unter dem Feld Songs aus unserer Liste: Tippe auf einen, um Künstler, Genre und Länge einzutragen.",
            "Füge hinzu, was du schon hast: Tonart, BPM, Länge, Text, Akkorde, Dateien. [[song-fields]] erklärt sie einzeln.",
            "Tippe oben auf **Speichern**. Der Song kommt als **Wird geübt** ins Repertoire, außer du hast unter **Status & Genre** **Bereit** gewählt, und seine Seite öffnet sich. Hat er Text und kein Playback, steht dann auf der Seite **Damit der Text mitläuft, füge ein Playback hinzu.**",
          ],
        },
        {
          type: "steps",
          title: "Songs aus iReal Pro hinzufügen",
          items: [
            "Tippe auf derselben Seite auf **Mehrere Songs aus iReal Pro** und schreib den Titel in **Im Forum suchen**.",
            "Tippe auf **Im iReal-Pro-Forum suchen**: Das Forum öffnet sich mit dieser Suche. Tippe auf einen Song oder eine Playlist, oder füge einen irealb://-Link in **iReal-Pro-Link** ein (siehe [[import-from-ireal-pro]]).",
            "Die ganze Liste erscheint, und Songs, die wie deine Suche heißen, sind schon abgehakt. Hak weitere an, die du willst, und tippe unten auf den Button, der sie zählt.",
            "Sie kommen zusammen als **Wird geübt** hinein, mit Akkorden, Tonart und Tempo. Ein Song, den es schon gibt, bleibt draußen, und die App sagt, wie viele es sind.",
          ],
        },
        { type: "note", tone: "tip", text: "Hat die Band den Song schon, sagt es die Seite unter den Feldern, mit **Öffnen**. Willst du wirklich zwei Kopien, speichere ihn trotzdem." },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Schließt du vor dem Speichern, geht nichts Getipptes verloren: Es bleibt auf diesem Gerät, und **Song hinzufügen** holt es zurück, mit **Von vorn** zum Leeren der Seite. Eine gewählte Datei bleibt nicht erhalten, deshalb fragt die App vorher.",
            "Ohne Empfang wird der Song auf diesem Gerät hinzugefügt und später gesendet. Dateien brauchen eine Verbindung: Füge sie hinzu, wenn der Empfang wieder da ist. Ein Playback, das du vor dem Empfangsverlust gewählt hast, fällt nicht stillschweigend weg: **Speichern** fragt, **Warten** oder **Ohne Playback speichern**.",
            "Alle anderen in der Band bekommen eine einzige Push. Songs, die zusammen dazukommen, sind eine Nachricht, nicht eine pro Song.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Fügt Songs direkt ins Repertoire der Band ein." },
            { role: "member", text: "Sieht für die Band **Song vorschlagen**: Der Song wartet auf einen Admin (siehe [[suggest-a-song]]). In **Meine Songs** hat ein Mitglied dieselbe Seite, nur für sich (siehe [[my-songs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "Die Seite öffnet sich neben der Liste des Repertoires, und **Status & Genre** ist ohne **Weitere Werkzeuge** zu sehen." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Alle Felder eines Songs",
      summary: "Was jedes Feld eines Songs macht und wo es im Editor steht.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Songdetails", "BPM", "Tonart", "Dauer", "Genre", "Aufnahme", "Chart", "YouTube", "Notizen", "Songtext"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        { type: "p", text: "Tippe auf der Seite des Songs auf **Optionen** (•••) und dort auf **Song ändern**. Der Editor hat drei Tabs: **Details**, **Text & Akkorde** und **Chart**. Ein einziges **Speichern** speichert alles. Auf dem Handy liegen die selteneren Werkzeuge unter **Weitere Werkzeuge**, am Ende von **Details**. **Song ändern** öffnet den Tab, den du zuletzt auf diesem Gerät benutzt hast, beim ersten Mal **Details**. Eine Taste für eine bestimmte Sache, etwa **Songtext hinzufügen**, öffnet die Stelle, wo diese Sache steht." },
        {
          type: "table",
          head: ["Feld", "Wo", "Was es macht"],
          rows: [
            ["**Titel**", "**Details**", "Der Name des Songs. Pflicht."],
            ["**Künstler**", "**Details**", "Steht überall unter dem Titel und hilft, Doppelte zu erkennen."],
            ["**Tonart**", "**Details**", "Wird aus den Dur- und Molltonarten gewählt. Um die Akkorde mitzunehmen, nimm **Transponieren**: siehe [[transpose-and-tempo]]."],
            ["**BPM**", "**Details**", "Das Tempo. Tippe auf **Tap** im Takt des Songs, um es zu finden; die beiden Buttons daneben halbieren oder verdoppeln es."],
            ["**Dauer**", "**Details**", "Minuten und Sekunden, als 3:30 oder 330 getippt. Zählt für die Gesamtdauer der Setlists. Bleibt sie leer, übernimmt sie die Dauer der Aufnahme, die du hinzufügst."],
            ["Der Text", "**Details**, **Text & Akkorde**", "**Songtext suchen** öffnet eine Websuche, **Songtext einfügen** holt das Kopierte herein. Geschrieben und korrigiert wird in **Text & Akkorde**: siehe [[lyrics-and-chords-format]]."],
            ["Die Akkorde", "**Details**, **Text & Akkorde**, **Chart**", "**Akkorde importieren** liest eine Datei oder das Kopierte (siehe [[import-chords-and-lyrics]]). Von Hand kommen sie auf die Wörter oder in die Takte: siehe [[chord-editor]]."],
            ["**Aufnahme**", "**Details** › **Dateien**", "Die Datei, die **Abspielen** nutzt: siehe [[play-a-song-recording]]. Auf dem Handy liegt ein Link statt einer Datei unter **Weitere Werkzeuge**."],
            ["**YouTube-Video**, **Spotify**", "**Details** › **Dateien**", "Links, die die Band über die **Optionen** des Songs öffnet."],
            ["**Noten**", "**Details** › **Dateien**", "PDFs oder Fotos, je bis 20 MB. Ihre Seiten können dem Song folgen: siehe [[score-pages]]."],
            ["**Band-Notiz**", "**Details**", "Ideen zum Arrangement, Tonartwechsel. Die ganze Band liest sie über der Musik. In **Meine Songs** heißt sie **Song-Notiz**, und nur du liest sie."],
            ["**Track**", "**Details**", "Die Datei zum Dazuspielen, ihr Tempo, Teile, Songtext und das Einzählen: siehe [[song-live-settings]]."],
            ["**Status & Genre**", "**Details** › **Weitere Werkzeuge**", "**Wird geübt** oder **Bereit**, und die Genres, nach denen sich die Bibliothek beim Bauen einer Setlist filtern lässt."],
          ],
        },
        { type: "note", tone: "privacy", text: "Hochgeladene Aufnahmen und Noten liegen privat bei deiner Band: Nur ihre Mitglieder öffnen sie. Dateien in **Meine Songs** gehören nur dir." },
      ],
    },
    {
      id: "song-menu-actions",
      title: "Die Song-Seite: alle Aktionen",
      summary: "Was die Seite eines Songs zeigt, wo Play und das Menü sind und was in Options steht.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Song-Seite", "Song-Aktionen", "Song-Optionen", "Optionen", "üben", "Ultimate Guitar", "als bereit markieren"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording", "chord-editor"],
      body: [
        { type: "p", text: "Tippe im Repertoire auf einen Song: Seine Seite öffnet sich mit der Musik. Oben stehen Titel, Tonart und BPM, dann Text, Chart oder Noten. Der Bildschirm bleibt an, solange die Seite offen ist." },
        {
          type: "steps",
          title: "Das Menü öffnen",
          items: [
            "Tippe auf die Seite oder auf den Pfeil unten rechts (**Menü anzeigen**). Das Menü erscheint oben und unten über dem Text. Tippe noch einmal auf die Seite, um es auszublenden.",
            "Oben: **Zurück**, **Mein Stift**, **Meine Ansicht** und **Optionen** (•••).",
            "Unten: **Tonart** (deine), **Größe** und **Einzählen**, dann **Songtext**, **Chart** und **Noten** (nur was der Song hat), **Akkorde** zum Ein- und Ausblenden der Akkorde über dem Text und **Spielen**.",
            "Tippe auf **Spielen**: Erst wird eingezählt, dann läuft der Song mit seiner Aufnahme oder seinem BPM-Wert (siehe [[play-a-song-recording]]). Währenddessen verschwindet das Menü; die Taste unten rechts ist **Pause**.",
          ],
        },
        {
          type: "list",
          title: "Auf der Seite",
          items: [
            "Die Bandnotiz steht vollständig über der Musik, ebenso deine Notizen zum ganzen Song. Auch was bei Proben notiert wurde, steht dort.",
            "**Wer singt was** steht unter der letzten Zeile (siehe [[who-sings-what]]).",
            "Halte eine Zeile oder einen Takt, um von dort zu spielen; halte eine Zeile, um eine Notiz dazu zu schreiben.",
            "Noch nichts zu lesen? Die Seite sagt **Noch kein Songtext und kein Chart**. Der Button unten ist der nächste Schritt: **Songtext hinzufügen** für Admins, **Text vorschlagen** für Mitglieder. Gibt es im Song etwas abzuspielen, steht unten **Spielen** und dieser Button auf der Seite. Admins haben auch **Datei hinzufügen**.",
          ],
        },
        {
          type: "table",
          head: ["In Options", "Was es macht", "Wer"],
          rows: [
            ["Der Status, mit **Ändern**", "Wähle **Wird geübt** oder **Bereit**. Bei einem vorgeschlagenen Song nimmt die Wahl ihn für die Band an.", "Admins"],
            ["**Mein Stift**", "Schreibt auf den Song, wie der Stift oben: siehe [[my-pencil]].", "Alle"],
            ["**Song ändern**", "Öffnet den Editor, für die ganze Band: siehe [[edit-or-delete-a-song]].", "Admins"],
            ["**Änderung vorschlagen**", "Schickt den Admins eine Korrektur, eine neue Tonart, ein neues Tempo oder eine neue Länge oder eine Notiz: siehe [[suggest-a-change-to-a-song]].", "Mitglieder"],
            ["**Meine Version erstellen**", "Deine eigene Version, nur du siehst sie. Hast du sie schon, steht dort **Meine Version öffnen** (siehe [[my-songs]]).", "Alle"],
            ["**Notizen**", "Die Bandnotiz (**Die ganze Band**) und deine (**Nur du**), jede mit eigenem Button zum Schreiben. Die Bandnotiz ändern nur Admins.", "Alle"],
            ["**Dateien**", "Die Aufnahme, die Noten, das YouTube-Video, Spotify und der Akkord-Link, jeweils mit Button. **Auf dem Gerät speichern** behält die Aufnahme für den Fall ohne Internet. Admins haben auch **Datei hinzufügen**.", "Alle, wenn es Dateien gibt, Admins immer"],
            ["**Mehr**", "**Ab einer Stelle spielen**, **Spielbereit**, **In Ultimate Guitar öffnen** und für Admins **Zu einer Setlist hinzufügen**, **In meine Bands kopieren** und **Löschen** (10 Sekunden zum Rückgängigmachen). Fehlt etwas für die Bühne, steht **Spielbereit** in den ersten Zeilen.", "Alle"],
          ],
        },
        { type: "p", text: "**In meine Bands kopieren** zeigt die anderen Bands, in denen du Admin bist. Kopiert werden Text, Akkorde, Struktur, Dateien, Bandnotizen und wer was singt; deine eigenen Notizen bleiben beim Original. Eine Band, die den Song schon hat, sagt das und lässt sich nicht wählen." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "Die Seite füllt den Bildschirm, das Menü kommt mit einem Tippen." },
            { devices: ["tablet", "web"], text: "Auf einem breiten Bildschirm im Querformat öffnet sich die Seite neben der Liste, das Menü ist immer da und die Zeile des Songs hat ein Häkchen. **Spielen** oder ein Tippen auf den Song gibt ihm das ganze Fenster; **Zurück zur Liste** holt die Liste zurück. Im Hochformat schiebt sie sich von rechts über die Liste." },
            { devices: ["duoBook", "duoLand"], text: "Die Seite öffnet sich rechts neben der Liste, das Menü ist immer da. **Zurück** ist der Pfeil in der Seitenleiste." },
          ],
        },
      ],
    },
    {
      id: "edit-or-delete-a-song",
      title: "Einen Song bearbeiten, annehmen oder löschen",
      summary: "Ändere die Details oder den Status eines Songs oder entferne ihn aus der Bibliothek.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Song ändern", "Song aktualisieren", "Song entfernen", "Songstatus", "Song annehmen"],
      related: ["song-fields", "song-menu-actions", "music-notifications"],
      body: [
        {
          type: "steps",
          title: "Einen Song bearbeiten",
          items: [
            "Öffne auf der Seite des Songs das Menü und tippe auf **Optionen** (•••) und dort auf **Song ändern**. Oben steht **Bearbeitung für die Band**, oder **Nur du** in **Meine Songs**.",
            "Wähle einen Tab: **Details** hat Titel, Tonart, BPM und Dateien; **Text & Akkorde** hat den Text mit seinen Akkorden; **Chart** hat den Song nach Takten. [[song-fields]] listet alle Felder auf.",
            "Ändere, was nötig ist. Beim Wechsel zwischen den Tabs geht nichts verloren, und in **Text & Akkorde** und **Chart** macht der Pfeil oben den letzten Schritt rückgängig.",
            "Tippe auf **Speichern**, immer oben. Du bist wieder beim Song, mit „Für die Band gespeichert“.",
          ],
        },
        {
          type: "p",
          text: "Gespeichert werden nur die Felder, die du geändert hast; ändert jemand aus der Band gleichzeitig ein anderes Feld, bleibt das erhalten. Der Rest der Band bekommt eine Push-Mitteilung, zum Beispiel „Song aktualisiert · Paper Boats“ mit „Leo M. hat geändert: Tonart, Tempo.“",
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Schließt du den Editor, ohne zu speichern, geht nichts verloren: Deine Änderungen bleiben auf diesem Gerät und sind beim nächsten Öffnen wieder da, mit **Verwerfen** zum Verwerfen. Hast du eine Datei gewählt, die noch nicht hochgeladen ist, fragt die App vorher.",
            "Ohne Empfang geht **Speichern** trotzdem: Die Änderungen werden später gesendet. Eine Datei braucht eine Verbindung. Wird das Speichern abgelehnt, bleibt der Editor mit deinen Änderungen offen und sagt „Nicht gespeichert. Nichts ist verloren.“ Ist eine Datei gewählt und kein Empfang da, fragt **Speichern**, ob du warten oder ohne sie speichern willst.",
            "Hat ein anderer Admin denselben Song gespeichert, während du ihn bearbeitet hast, bleiben seine Änderungen erhalten. Habt ihr beide dasselbe geändert, fragt der Editor, zum Beispiel „Marta hat diese Notizen geändert“: Er zeigt **Deine** und **Von Marta**, dann **Beide behalten** (bei Band-Notizen: erst ihre, dann deine), **Meine nehmen** oder **Die von Marta nehmen**. Nichts geht verloren.",
            "Was die Bildschirme brauchen, steht unter **Details**: die **Taktart** und bei **Track** die Datei, ihr Tempo und das Einzählen: siehe [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Den Status eines Songs ändern",
          items: [
            "Tippe auf den Song und dann auf **Optionen** (•••).",
            "Tippe oben in der Liste neben dem Status des Songs auf **Ändern** und wähle **Wird geübt** oder **Bereit**. Bei einem vorgeschlagenen Song nimmst du ihn damit für die Band an.",
          ],
        },
        {
          type: "steps",
          title: "Einen Song löschen",
          items: [
            "Tippe auf den Song, dann auf **Optionen** (•••) und **Löschen**.",
            "Der Song verschwindet aus der Liste, unten erscheint **„…“ gelöscht** mit **Rückgängig** und einem 10-Sekunden-Countdown.",
            "Tippe auf **Rückgängig**, um ihn zurückzuholen. Nach den 10 Sekunden, oder wenn du den Bildschirm verlässt, wird er gelöscht.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Wenn du einen Song löschst, verschwindet er aus jeder Setlist, in der er steht, und seine hochgeladene Aufnahme und sein Chart werden nach den 10 Sekunden endgültig gelöscht. Klappt das Löschen nicht (kein Netz), kommt der Song zurück und die App sagt es. Ein Song, den ein kommender Gig spielt, fragt stattdessen zuerst und nennt die betroffenen Setlists und Gigs; dieses Löschen lässt sich nicht rückgängig machen.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Bearbeitet jeden Song der Band, ändert seinen Status und löscht ihn." },
            { role: "member", text: "Kann Songs der Band nicht bearbeiten oder löschen: **Änderung vorschlagen** schickt die Korrektur an die Admins (siehe [[suggest-a-change-to-a-song]]). Eine Kopie in **Meine Songs** lässt sich frei bearbeiten (siehe [[my-songs]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "Meine Songs: dein eigenes Repertoire",
      summary: "Songs und Setlists, die nur du siehst, die dir in jede Band folgen, und wie du einen einer Band vorschlägst.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["meine songs", "private songs", "eigenes repertoire", "songs mitnehmen", "song vorschlagen"],
      related: ["repertoire-overview", "edit-or-delete-a-song", "suggest-a-change-to-a-song", "build-a-setlist"],
      body: [
        { type: "p", text: "**Meine Songs** gehört dir, nicht einer Band. Niemand sonst sieht es, auch keine Admins, und es bleibt gleich, wenn du die Band wechselst. Dort machst du alles, was ein Admin macht: hinzufügen, bearbeiten, spielen, Notizen schreiben, Dateien anhängen und Setlists bauen." },
        {
          type: "steps",
          title: "Öffnen und füllen",
          items: [
            "Tippe im Repertoire oben neben dem Bandnamen auf **Meine Songs**. Auf einem Tablet im Querformat und am Computer tippst du zuerst oben auf den Namen, dann auf **Meine Songs**. Es steht auch unter **Du & Einstellungen** auf der Seite **Band**.",
            "Tippe auf **Song hinzufügen**, um einen neuen zu schreiben: siehe [[add-a-song]].",
            "Um Songs aus einer Band zu holen, tippe auf **Von einer Band übernehmen** (später in **Optionen**). Wähle die Band, hake die Songs an oder nimm eine ganze Setlist, dann hol sie. Ein Song, den du schon hast, sagt es und bleibt, wie er ist.",
            "Tippe bei einem Song einer Band auf **Optionen**, dann auf **Meine Version erstellen**.",
          ],
        },
        {
          type: "steps",
          title: "Einen Song an eine Band geben",
          items: [
            "Öffne deinen Song. Die Zeile unter dem Titel sagt, wie es steht, zum Beispiel **Nur du siehst diesen Song**. Tippe darauf.",
            "Wähle die Band, füge bei Bedarf eine Nachricht hinzu und schlage ihn vor. Die Admins finden ihn unter **Vorschläge der Mitglieder**. In einer Band, in der du Admin bist, musst du niemanden fragen: Du fügst ihn selbst hinzu.",
            "Du kannst deinen weiter ändern, während sie entscheiden, oder auf **Vorschlag zurückziehen** tippen.",
          ],
        },
        {
          type: "table",
          head: ["Was die Zeile sagt", "Bedeutung"],
          rows: [
            ["**Nur du siehst diesen Song**", "Keine Band hat ihn von dir."],
            ["„Von dir geändert“, mit dem Namen der Band", "Deiner weicht von dem der Band ab. Schlage deine Änderungen vor oder behalte sie für dich."],
            ["„Wartet auf“, mit dem Namen der Band", "Du hast ihn vorgeschlagen; die Admins haben noch nicht geantwortet."],
            ["„Hat deine Version“, mit dem Namen der Band", "Ein Admin hat ihn angenommen: Die ganze Band spielt ihn jetzt so wie du."],
            ["„Hat ihn geändert“, mit dem Namen der Band", "Der Song der Band hat sich geändert, seit du ihn geholt hast. Tippe auf die Zeile, um zu sehen, was, und nimm dann ihre Änderungen oder behalte deine, Teil für Teil, wo beide etwas geändert haben."],
          ],
        },
        {
          type: "list",
          title: "Ein Song, seine Versionen",
          items: [
            "**Alle** zeigt jeden Song einmal, deine und die der Bands zusammen: Titel, Künstler, dann wo er ist mit seiner Tonart. Von dort öffnet sich deine Version, wenn du eine hast. Über den Namen einer Band, eine Setlist oder einen Gig ist es immer die der Band.",
            "Ein Song mit mehreren Versionen sagt unter dem Titel, welche du gerade liest. Tippe darauf, um die anderen und die Unterschiede zu sehen.",
            "Deine Version steht in einer anderen Tonart? Die Zahl dahinter sagt, wie viele Halbtöne sie von der der Band entfernt ist: **D +2**.",
            "Deine Version zu speichern ändert nie den Song einer Band. Ist deine anders, wirst du gefragt, ob die Band sie auch bekommen soll: Ein Admin aktualisiert sie, ein Mitglied schlägt sie den Admins vor. **Nur meine Version** beendet die Frage für diesen Song; unter **Versionen** bleibt der Button.",
            "Die Frage kommt auch ohne Netz. Deine Antwort bleibt auf dem Gerät und geht raus, sobald du wieder online bist. Wurde der Song der Band inzwischen geändert, wird nichts gesendet, und du erfährst es.",
            "Habt ihr beide, du und die Band, denselben Teil geändert, sagt **Versionen** es. Tippe auf diese Zeile, um eine der beiden zu wählen.",
          ],
        },
        {
          type: "list",
          title: "Was dir bleibt",
          items: [
            "Aufnahmen und Noten einer Band werden nicht kopiert: Unter **Meine Songs** laufen und öffnen sie sich, solange du in dieser Band bist.",
            "Verlässt du eine Band, bleiben dir die übernommenen Songs mit Text, Akkorden und Notizen. Nur die Aufnahmen und Noten der Band fallen weg, und du kannst eigene hinzufügen.",
            "**Meine Songs** ist für alle da, mit so vielen Songs, wie du willst. Dateien, die du dort hinzufügst, zählen zu deinem Speicher, nicht zu dem einer Band.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Die Suche schaut in den Songs der Band und in deinen und zeigt sie in zwei Gruppen, damit du immer weißt, wem ein Song gehört. Unter **Alle** ist jeder Song eine einzige Zeile.",
            "In mehreren Bands? Tippe oben auf den Namen einer Band für ihre Songs oder auf **Alle** für jeden Song einmal, deine und ihre. Der Rest der App bleibt bei der aktuellen Band.",
            "Übernimmst du die Änderungen der Band, kommen ihre Zeichen mit ihrem Text; schlägst du deine Version vor, bleiben deine Zeichen in deinem Song.",
          ],
        },
        { type: "note", tone: "privacy", text: "Eine Band sieht nie, was in **Meine Songs** steht. Sie sieht einen Song erst, wenn du ihn vorschlägst oder hinzufügst." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Hat dasselbe **Meine Songs** wie alle. Fügt der eigenen Band einen Song hinzu, ohne zu fragen." },
            { role: "member", text: "Bearbeitet in **Meine Songs** frei und schlägt den Admins der Band einen Song vor." },
          ],
        },
      ],
    },
    {
      id: "lyrics-and-chords-format",
      title: "So werden Songtexte und Akkorde geschrieben",
      summary: "Das Songformat der Band: Teile, Akkorde in der Zeile und was die App beim Speichern aufräumt.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["ChordPro", "Markdown", "Teile", "Strophe", "Refrain", "Akkorde im Text", "Format", "JSON"],
      related: ["read-a-song", "chord-editor", "import-chords-and-lyrics", "voice-parts"],
      body: [
        { type: "p", text: "Songtexte sind einfacher Text mit ein paar simplen Zeichen. Derselbe Text enthält Wörter und Akkorde, so dient ein Song dem Gesang und den Instrumenten." },
        {
          type: "list",
          title: "Die Zeichen",
          items: [
            "Ein Teil beginnt mit einer Überschriftszeile: `# Verse 1` oder `[Chorus]`. Kommt der Refrain wieder? `[Chorus]` allein, ohne Zeilen darunter, reicht: Die Seite des Songs zeigt „Noch einmal:“ und die ersten Worte.",
            "Eine Leerzeile trennt Strophen.",
            "Ein Akkord steht in Klammern direkt vor dem Wort, auf das er fällt: `[Am]word`. Auf der Seite des Songs erscheint er über diesem Wort.",
            "Eine Zeile nur mit Akkorden (ein Intro, ein Solo) erscheint als eine kompakte Akkordreihe: `[A] [D] | [E]  x2`. Ein `|` zeichnet einen dünnen Taktstrich, zwei Leerzeichen lassen mehr Abstand zwischen den Takten, und `x2` bleibt als kleiner Hinweis.",
            "`**bold**` und `*italic*` funktionieren innerhalb einer Zeile.",
            "Gesangsstimmen sind Zeichen um die Wörter: `{v2}…{/v2}` zweite Stimme, `{bv}…{/bv}` Chor, `{all}…{/all}` alle, `{sp}…{/sp}` gesprochen. Siehe [[voice-parts]].",
            "Auch JSON geht, zum Beispiel eine Liste von Zeilen oder eine Liste von Teilen mit Namen und Zeilen.",
          ],
        },
        {
          type: "list",
          title: "Was die App beim Speichern des Songs aufräumt",
          items: [
            "Teilnamen werden vereinheitlicht: „Rit.“ wird zu Chorus, „[Strofa 2]“ zu Verse 2. Namen auf Italienisch, Spanisch, Französisch, Deutsch und Portugiesisch werden erkannt.",
            "Strophen ohne Nummer werden nummeriert, wenn es mehrere gibt.",
            "Eine Akkordzeile über einer Textzeile (Akkorde-über-Text-Blätter) wird zu Akkorden in der Zeile zusammengeführt.",
            "Ein Akkord vor einem Leerzeichen wird an das nächste Wort gehängt.",
          ],
        },
        {
          type: "p",
          text: "Die Teilnamen stehen im Text auf Englisch, aber jede Person sieht sie in ihrer eigenen App-Sprache.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Lässt sich der Songtext nicht darstellen, sagt die Seite „Dieser Songtext kann nicht angezeigt werden. Prüf sein Format unter „Song ändern“.“",
        },
      ],
    },
    {
      id: "read-a-song",
      title: "Songtexte und Akkorde lesen",
      summary: "Auf der Songseite lesen: Text, Chart oder Noten, die Größe und deine eigene Tonart.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Songtext", "Akkorde", "Struktur", "Reader", "Schriftgröße", "Songansicht", "Chart", "Text & Akkorde", "Akkordchart"],
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-pencil", "score-pages", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire auf den Song: Seine Seite öffnet sich mit Text, Chart oder Noten.",
            "Tippe für das Menü auf die Seite, dann auf **Songtext**, **Chart** oder **Noten** für eine andere Ansicht und auf **Akkorde**, um die Akkorde über dem Text ein- oder auszublenden.",
            "**Größe** ändert die Textgröße. **Ganz** macht einen kurzen Song so groß, wie der Bildschirm es erlaubt; ein langer scrollt in deiner Größe. Tippe auf einen Akkord, über dem Text oder im Chart, um seinen Griff auf der Gitarre zu sehen.",
            "**Meine Tonart** verschiebt die Akkorde nur für dich, auf diesem Gerät. Der Song der Band bleibt in seiner Tonart.",
          ],
        },
        {
          type: "table",
          head: ["Ansicht", "Was sie zeigt"],
          rows: [
            ["**Songtext**", "Der Text, mit den Akkorden darüber, wenn **Akkorde** an ist."],
            ["**Chart**", "Die Akkorde Takt für Takt oder die Akkorde jedes Abschnitts in Kästen."],
            ["**Noten**", "Das hochgeladene Foto oder PDF. Zeigt dein Gerät ein PDF nicht auf der Seite an, tippe auf **Noten öffnen**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "Tippe im Menü auf **Meine Ansicht**: wie du liest und hörst, nur für dich. Dort sind **An den Bildschirm anpassen**, **Textgröße**, **Meine Tonart**, **Akkorde**, **Gitarrengriffe**, **Zeichen der Band**, **Phrasen und Rhythmus**, **Wiederholungszeichen** in einem Chart und **Songs öffnen mit**. Noten als PDF oder Fotos haben **Seitengröße** und **Dunkle Seiten**, weiß auf schwarz für die Bühne. Du siehst nur, was der Song hat.",
            "**Songs öffnen mit** richtet sich nach deinem Instrument: der Text, wenn du singst, das Chart für Schlagzeug und Percussion, sonst der Text. Wählst du bei einigen Songs dieselbe andere Ansicht, startet die Seite dort und sagt es dir, mit **Rückgängig**.",
            "Darunter, was du beim Abspielen hörst und siehst: **Mitlaufende Markierung**, **Einzählen**, **Ton beim Einzählen** und **Vibration beim Einzählen**. Dann deine Notizen: **Notiz hinzufügen** und **Datei hinzufügen** (siehe [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "Aus **Zum Üben** öffnet sich die Songseite sofort. Ohne Internet zeigt sie die Kopie auf diesem Gerät; ist der Song nicht da, sagt sie es, mit **Erneut versuchen**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "Der Song füllt die obere Hälfte (das Display), das Menü bleibt auf der unteren (dem Deck)." },
            { devices: ["tablet", "web"], text: "Auf einem breiten Bildschirm im Querformat öffnet sich die Seite neben dem Repertoire. **Spielen** oder ein Tippen auf den Song gibt ihm das ganze Fenster; **Zurück zur Liste** holt die Liste zurück." },
            { devices: ["duoBook", "duoLand"], text: "Die Seite öffnet sich im zweiten Bereich neben dem Repertoire." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "Die Seite eines Songs mit dem Text und den Akkorden darüber." },
      ],
    },
    {
      id: "chart-symbols",
      title: "Symbole im Chart",
      summary: "Was jedes Zeichen im Chart von dir will, mit der Reihenfolge der Takte: Wiederholungen, Schlüsse, Segno, Coda und der Rest.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["symbole", "zeichen", "legende", "wiederholung", "ritornello", "segno", "coda", "d.c.", "d.s.", "da capo", "dal segno", "fine", "schluss", "klammer", "volta", "fermate", "n.c.", "schrägstrich", "taktart"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Jedes Chart nutzt dieselben Zeichen: auf der Seite des Songs, im Editor und auf dem Song-Bildschirm. Unter einem Zeichen, das die Reihenfolge ändert, zeigen nummerierte Takte, was du spielst. Aus einem Song kommst du so hierher: sein Chart öffnen, dann **Optionen**, **Mehr**, **Symbole im Chart**.",
        },
        {
          type: "symbols",
          title: "Wiederholungen",
          rows: [
            { symbol: "repeat-start", what: "Wiederholung Anfang", text: "Hier beginnt der Teil, der wiederholt wird." },
            { symbol: "repeat-end", what: "Wiederholung Ende", text: "Zurück zum Anfang der Wiederholung und noch einmal spielen; ohne Anfangszeichen ganz an den Anfang." },
            { symbol: "repeat-times", n: 3, what: "3-mal", text: "Den wiederholten Teil insgesamt 3-mal spielen." },
            { symbol: "ending", n: 1, what: "1. Schluss", text: "Nur beim ersten Mal spielen." },
            { symbol: "ending", n: 2, what: "2. Schluss", text: "Beim zweiten Mal den 1. Schluss auslassen und diesen spielen." },
            { symbol: "repeat-bar", what: "Vorigen Takt wiederholen", text: "Den Takt davor noch einmal spielen." },
            { symbol: "repeat-two-bars", what: "Die zwei vorigen Takte wiederholen", text: "Die zwei Takte davor noch einmal spielen." },
          ],
        },
        {
          type: "symbols",
          title: "Sprünge in der Form",
          rows: [
            { symbol: "segno", what: "Segno", text: "D.S. schickt dich zu diesem Takt zurück." },
            { symbol: "coda", what: "Coda", text: "Nach D.C. oder D.S. al Coda vom ersten Coda-Zeichen zum zweiten springen." },
            { symbol: "to-coda", what: "Zur Coda", text: "Nach dem D.C. oder D.S. von hier zur Coda springen." },
            { symbol: "dc", what: "Da capo", text: "Zurück zum Anfang und bis zum Ende spielen." },
            { symbol: "dc-al-coda", what: "Da capo al coda", text: "Zurück zum Anfang, dann beim Coda-Zeichen springen." },
            { symbol: "dc-al-fine", what: "Da capo al fine", text: "Zurück zum Anfang und bei Fine aufhören." },
            { symbol: "dc-al-ending", n: 2, what: "Da capo zum 2. Schluss", text: "Zurück zum Anfang und mit dem 2. Schluss enden." },
            { symbol: "ds", what: "Dal segno", text: "Zurück zum Segno und bis zum Ende spielen." },
            { symbol: "ds-al-coda", what: "Dal segno al coda", text: "Zurück zum Segno, dann beim Coda-Zeichen springen." },
            { symbol: "ds-al-fine", what: "Dal segno al fine", text: "Zurück zum Segno und bei Fine aufhören." },
            { symbol: "ds-al-ending", n: 2, what: "Dal segno zum 2. Schluss", text: "Zurück zum Segno und mit dem 2. Schluss enden." },
            { symbol: "fine", what: "Fine", text: "Nach D.C. oder D.S. al Fine endet das Stück hier." },
          ],
        },
        {
          type: "symbols",
          title: "Im Takt",
          rows: [
            { symbol: "fermata", what: "Fermate", text: "Den Akkord länger halten als notiert, dann mit der Band weiter." },
            { symbol: "no-chord", what: "Kein Akkord", text: "Hier keinen Akkord spielen." },
            { symbol: "slash", what: "Gleicher Akkord, nächster Schlag", text: "Denselben Akkord auf dem nächsten Schlag noch einmal spielen." },
            { symbol: "break", what: "Break", text: "Hier setzt die Band kurz aus." },
            { symbol: "on-cue", what: "Auf Zeichen", text: "Auf das Zeichen von jemandem aus der Band warten, dann weiter." },
          ],
        },
        {
          type: "symbols",
          title: "Teile und Taktstriche",
          rows: [
            { symbol: "section", name: "A", what: "Teil", text: "Hier beginnt ein neuer Teil; Intro und Strophe stehen als Wort da." },
            { symbol: "time-signature", name: "3/4", what: "Taktart", text: "Ab diesem Takt so viele Schläge zählen: hier drei Viertel." },
            { symbol: "double-bar", what: "Doppelstrich", text: "Hier endet ein Teil." },
            { symbol: "final-bar", what: "Schlussstrich", text: "Hier endet das Chart." },
            { symbol: "end", what: "End", text: "Hier hört das Stück auf." },
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Screenreader sagen den Namen jedes Zeichens in deiner Sprache (zum Beispiel „Vorigen Takt wiederholen“).",
            "Wörter auf einem Takt, die kein Zeichen sind („Solo on AABA“), bleiben wie geschrieben.",
            "Auch Charts, die vor diesem Update importiert wurden, zeigen die Zeichen. Eine Fermate, ein Schrägstrich oder eine Zwei-Takt-Wiederholung, die fehlte, kommt zurück, wenn du das Chart neu importierst.",
          ],
        },
      ],
    },
    {
      id: "transpose-and-tempo",
      title: "Einen Song transponieren und sein Tempo finden",
      summary: "Ändere die Tonart für die ganze Band oder nur auf deinem Bildschirm und finde das Tempo durch Tippen.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["transponieren", "Tonartwechsel", "Halbton", "BPM", "Tap Tempo", "Tempoerkennung"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Wo", "Was es ändert", "Wer"],
          rows: [
            ["**Transponieren**, im Editor des Songs", "Tonart, Chart und Akkorde über dem Text, für alle, sobald du speicherst.", "Admins"],
            ["**Meine Tonart**, auf der Seite des Songs", "Nur was dein Bildschirm zeigt, gespeichert auf diesem Gerät. Für die Band bleibt der Song in seiner Tonart.", "Alle"],
            ["**Tonart in dieser Setlist**", "Die Tonart, in der die Band ihn nur in dieser Setlist spielt: siehe [[setlist-key]].", "Admins"],
          ],
        },
        {
          type: "steps",
          title: "Für die ganze Band transponieren",
          items: [
            "Tippe auf der Seite des Songs auf **Optionen** (•••) und dort auf **Song ändern**. Auf dem Handy öffnest du **Weitere Werkzeuge** am Ende von **Details**.",
            "Unter **Transponieren** gehst du je einen Halbton tiefer oder höher. Tonart und Akkorde wandern zusammen.",
            "Tippe auf **Speichern**. Die Band erfährt, dass sich Tonart und Akkorde geändert haben.",
          ],
        },
        {
          type: "steps",
          title: "Die BPM finden",
          items: [
            "Tippe im Editor unter **Details** auf **Tap**, im Takt des Songs. Nach zweimal Tippen steht das Tempo da.",
            "Ist die Zahl halb oder doppelt so hoch wie das echte Tempo, tippe auf **Halb** oder **Doppelt**.",
          ],
        },
        { type: "p", text: "Eine Aufnahme, aber kein BPM? **Tempo finden** unter **Details** holt es aus der Aufnahme. Für Takte und jedes Anziehen oder Bremsen öffne **Text mitlaufen lassen**: siehe [[song-live-settings]]." },
      ],
    },
    {
      id: "chord-editor",
      title: "Die Akkorde eines Songs bearbeiten",
      summary: "Setze Akkorde mit einem Tippen auf die Wörter, kopiere sie zwischen Abschnitten und bearbeite das Chart Takt für Takt.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Akkord-Editor", "Akkorde bearbeiten", "Akkord hinzufügen", "Akkord verschieben", "Akkorde kopieren", "iReal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          title: "Über dem Text",
          items: [
            "Tippe auf der Seite des Songs auf **Optionen** (•••) und dort auf **Song ändern**, dann auf **Text & Akkorde**.",
            "Tippe auf ein Wort, dann auf **Akkord**. Wähle einen Akkord des Songs oder schreib einen neuen. Tippe auf ein weiteres Wort, um weiterzumachen, und auf **Fertig**, um zum Text zurückzukehren.",
            "Um einen Akkord zu ändern oder zu entfernen, tippe ihn an. Zum Verschieben ziehst du ihn auf ein anderes Wort.",
            "Dieselben Akkorde in der nächsten Strophe? Hat ein Abschnitt noch keine, holt **Akkorde kopieren** sie aus einem anderen.",
          ],
        },
        {
          type: "steps",
          title: "Zeichen für die Band",
          items: [
            "Tippe in **Text & Akkorde** auf ein Wort oder den Namen eines Teils, dann auf **Zeichen**, neben **Akkord**.",
            "Wähle auf einem Wort **Stopp**, **Halten**, **Steigern** oder **Leise**; auf einem Teil **Ohne Drums**, **Nur Bass**, **Steigern** oder **Leise**. Oder schreib eigene Worte, zum Beispiel „nur Schlagzeug“.",
            "Ein Song mit Chart hat seine Zeichen auf den Takten: Tippe auf einen Takt, dann auf **Zeichen**. Kommt ein Teil wieder, wähle, ob das Zeichen jedes Mal gilt oder nur beim 1., beim 2. Mal und so weiter.",
            "Die Band liest sie über dem Text, im Chart und auf den Akkordfeldern, nicht auf Noten. Jeder kann sie in **Meine Ansicht** mit **Zeichen der Band** ausschalten.",
          ],
        },
        {
          type: "steps",
          title: "Griffe für Gitarre",
          items: [
            "Tippe über dem Text auf **Griffe**. Auf dem Handy kannst du auch auf einen Akkord unter **Text & Akkorde** oder auf seinen Takt im **Chart** tippen und dann auf **Griff zeichnen**. Es gibt eine Karte für jeden Akkord des Songs. Die Pfeile gehen durch die Griffe, die die App kennt; mit **Zeichnen** zeichnest du einen eigenen.",
            "Schalte **Im Song zeigen** ein, und die ganze Band sieht sie bei den Akkorden. Ist es aus, kann trotzdem jeder auf einen Akkord tippen, über dem Text oder im Chart, um den Griff zu sehen.",
            "**Zeichnen** steht auf jeder Karte: Tippe dorthin, wo die Finger liegen, und über eine Saite für leer oder nicht gespielt. **Ab Bund** geht den Hals hinauf. **Diesen nehmen** behält deinen Griff.",
          ],
        },
        {
          type: "steps",
          title: "Takt für Takt",
          items: [
            "Tippe auf **Chart**. Gibt es noch kein Chart, beginne mit **Aus den Akkorden im Text**, **Von Hand schreiben** oder **Chart importieren**.",
            "Tippe auf einen Takt, um seine Akkorde, Wiederholungen und das, was danach kommt, zu ändern, ein Zeichen zu setzen oder einen Rhythmus oder eine kurze Phrase darüber zu schreiben. Tippe auf den Namen eines Teils, um ihn umzubenennen, zu verschieben, zu kopieren oder zu löschen.",
            "**Mit Wiederholungen** zeigt das Chart kurz, mit seinen Zeichen; **Jeder Takt** zeigt es in der Reihenfolge, in der gespielt wird.",
          ],
        },
        {
          type: "steps",
          title: "Ein Rhythmus oder eine Phrase",
          items: [
            "Tippe in **Chart** auf einen Takt, dann auf **Rhythmus**: Wähle einen unter **Häufige Rhythmen** oder bau einen aus den Notenwerten.",
            "Für ein Riff oder ein paar Töne tippe auf **Phrase**: Sag, wer sie spielt und wie viele Takte sie dauert, und schreib die Noten. Auf dem Handy gibt es ein kleines Klavier; auf einem größeren Bildschirm schreibst du auf das Notensystem.",
            "Die Band liest sie über den Takten. Jeder kann sie unter **Meine Ansicht** mit **Phrasen und Rhythmus** ausschalten.",
          ],
        },
        {
          type: "list",
          title: "Was der Editor prüft",
          items: [
            "**Format aufräumen** erscheint, wenn Abschnittsnamen oder Akkorde aufgeräumt werden können; Speichern macht es auch.",
            "Der Editor sagt, wenn die Akkorde in einer anderen Tonart klingen als der Song, mit einem Button zum Transponieren, und welche Akkorde über dem Text stehen, aber nicht im Chart. Hat der Song keine Tonart und sind die Akkorde eindeutig, fragt er zum Beispiel „Klingt nach G. Als Tonart nehmen?“: **Nehmen** setzt sie, **Nicht jetzt** lässt sie leer.",
          ],
        },
        { type: "p", text: "**Vorschau** zeigt beim Schreiben, wie sich der Song liest: anstelle des Editors oder, auf einem breiten Bildschirm, daneben. Tippe auf **Speichern**, wenn du fertig bist: Die Band bekommt eine Push-Nachricht, dass sich die Akkorde geändert haben. Der Pfeil oben macht den letzten Schritt rückgängig." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Bearbeitet die Akkorde der Band für alle." },
            { role: "member", text: "Schlägt eine Akkordkorrektur mit **Änderung vorschlagen** vor (siehe [[suggest-a-change-to-a-song]]) oder bearbeitet eine Kopie in **Meine Songs** (siehe [[my-songs]])." },
          ],
        },
      ],
    },
    // ───────────────────────────── Voice parts ─────────────────────────────
    {
      id: "voice-parts",
      title: "Gesangsstimmen im Songtext",
      summary: "Hauptstimme, zweite Stimme, Chor, alle zusammen und gesprochene Zeilen sehen jeweils anders aus, damit jede Stimme ihren Part findet.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Stimmen", "Gesangsstimmen", "Harmonie", "Backing Vocals", "Chor", "zweite Stimme", "gesprochen", "Hauptstimme", "Lead Vocals", "Parts", "bv", "v2"],
      related: ["mark-voice-parts", "who-sings-what", "highlight-my-part", "lyrics-and-chords-format", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Hat ein Song mehr als eine Stimme, kann sein Songtext zeigen, wer welche Wörter singt. Jede Stimme hat ihr eigenes Aussehen, aus Form und Farbe, damit sie auf einer dunklen Bühne, in der Sonne und auch für Farbenblinde lesbar ist.",
        },
        {
          type: "table",
          head: ["Stimme", "Wie sie aussieht"],
          rows: [
            ["**Hauptstimme**", "Normaler Text. Zeilen ohne Stimme sind die Hauptstimme."],
            ["**Zweite Stimme**", "Eine durchgezogene farbige Linie unter den Wörtern."],
            ["**Chor**", "Eine gestrichelte farbige Linie unter den Wörtern."],
            ["**Alle**", "Fett, mit einer farbigen Linie: Alle singen."],
            ["**Gesprochen**", "Eine gepunktete farbige Linie unter den Wörtern."],
          ],
        },
        {
          type: "list",
          title: "Wo du sie siehst",
          items: [
            "Auf der Seite des Songs, auf dem Song-Bildschirm und auf dem Bodenmonitor eines Geräts mit zwei Bildschirmen.",
            "Die Stimmen des Songs stehen da, mit den Namen, wer sie singt, zum Beispiel „Chor · Sam, Alex“: auf der Seite des Songs unter der letzten Zeile, auf dem Song-Bildschirm oben. Sie erscheinen nur, wenn der Song Stimmen hat.",
            "Auch ohne Empfang: Die Stimmen kommen mit der Setlist auf dein Handy ([[live-mode-offline]]).",
            "Eine Probennotiz zu einer Zeile nennt die Stimme, zum Beispiel „Chor · Zeile 3“.",
          ],
        },
        {
          type: "list",
          title: "Wie sie geschrieben werden",
          items: [
            "Du musst nichts tippen: Admins markieren die Stimmen im Akkord-Editor ([[mark-voice-parts]]).",
            "Im Songtext ist eine Stimme ein kurzes Zeichen um die Wörter: `{v2}…{/v2}` zweite Stimme, `{bv}…{/bv}` Chor, `{all}…{/all}` alle, `{sp}…{/sp}` gesprochen. Die Hauptstimme hat kein Zeichen.",
            "Zum Beispiel ist `{bv}(ooh, [Am]yeah){/bv}` eine Chorzeile mit einem Akkord auf „yeah“.",
            "Eine Stimme umfasst eine ganze Zeile oder ein paar Wörter davon, nie mehr als eine Zeile. Die App räumt die Zeichen beim Speichern des Songs auf.",
            "Deine Notizen und die Probennotizen bleiben bei ihrer Zeile, wenn Stimmen hinzukommen.",
          ],
        },
        { type: "shot", id: "voice-parts-stage", caption: "Ein Song mit Gesangsstimmen beim Spielen: oben die Legende, die zweite Stimme auf einer durchgezogenen Linie, der Chor auf einer gestrichelten." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Markieren, wer welche Zeile singt",
      summary: "Markiere im Editor des Songs eine Zeile oder ein paar Wörter und wähle Hauptstimme, Zweite Stimme, Chor, Alle oder Gesprochen.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Stimmenauswahl", "Chor markieren", "Backing Vocals markieren", "Harmonie", "zweite Stimme", "Stimmen bearbeiten", "Stimme"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe auf der Seite des Songs auf **Optionen** (•••) und dort auf **Song ändern**, dann auf **Text & Akkorde**.",
            "Markiere die Wörter einer Stimme. Für eine ganze Zeile auf dem Handy tippst du in die Zeile und dann auf **Markieren** über der Tastatur; beim Namen eines Abschnitts nimmt **Markieren** den ganzen Abschnitt.",
            "Tippe auf die Stimme. Die Wörter sehen sofort so aus. **Lead** nimmt eine Markierung weg.",
            "Tippe auf **Speichern**.",
          ],
        },
        { type: "p", text: "Im Text sieht eine Zeile ganz in Klammern, etwa „(ooh, yeah)“, nach Chor aus, und eine, die mit „Alle:“ beginnt, nach allen zusammen. Der Editor sagt, wie viele er gefunden hat: **Gesangsstimmen markieren** markiert sie, **Nicht jetzt** lässt den Text, wie er ist." },
        {
          type: "list",
          title: "Namen und Farben",
          items: [
            "**Stile benennen** gibt **Zweite Stimme**, **Chor**, **Alle** und **Gesprochen** für diesen Song die Namen, die du willst, zum Beispiel „Theo und Sam“. Alle sehen sie.",
            "Gib den ausgewählten Wörtern, einem Akkord oder allen Akkorden eine Farbe und unter **Stile benennen** jedem Stil.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Markiert die Stimmen für die ganze Band." },
            { role: "member", text: "Sieht die Stimmen. Für eine Änderung nutzt es **Änderung vorschlagen** (siehe [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Markieren, wer singt: die ausgewählten Wörter, dann die fünf Stimmen." },
      ],
    },
    {
      id: "who-sings-what",
      title: "Festlegen, wer was singt",
      summary: "Gib jeder Person, die singt, eine Farbe, ihre Stimme und ihre Zeilen, für jeden Gig oder nur für eine Setlist.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Sänger zuweisen", "Gesangsstimmen", "Chorsänger", "Harmoniestimmen", "Vertretung singt", "wer singt", "Sänger", "Sängerin", "Farben der Sänger", "Stimme hinzufügen", "Harmonie darüber"],
      related: ["voice-parts", "highlight-my-part", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne die Seite des Songs und tippe auf **Wer singt was**, unter der letzten Zeile des Textes. Auf dem Song-Bildschirm steht es oben, sobald im Song Stimmen markiert oder verteilt sind.",
            "Jede Person, die singt, hat eine Zeile in ihrer Farbe, zum Beispiel „Lena P. · Lead“ oder „Sam O. · Chor“.",
            "Um jemanden hinzuzufügen, tippe auf **Stimme hinzufügen**, tippe auf ein Mitglied, schreibe die Stimme in **Ihre Stimme**, zum Beispiel „Harmonie darüber“, und tippe auf **Hinzufügen**. Ein Song kann so viele Stimmen haben, wie er braucht.",
            "Tippe auf einen Namen, dann darunter auf die Stimmen, die die Person singt, und auf die Textzeilen, die sie singt: Jede angetippte Zeile bekommt ihre Farbe. Tippe noch einmal auf eine Zeile, um sie wieder wegzunehmen.",
            "In einem Song, den du aus der Setlist eines Gigs geöffnet hast, oder in Live ist **Nur dieser Gig** schon gewählt: **Speichern** ändert nur diesen Gig, zum Beispiel wenn eine Vertretung singt. Wähle **Jeder Gig**, um zu ändern, wer den Song sonst singt.",
            "Tippe auf **Speichern**.",
          ],
        },
        {
          type: "list",
          items: [
            "Beim ersten Mal werden die Personen nach dem Instrument jedes Mitglieds vorausgefüllt: „Backing Vocals“ kommt zu Chor, „Lead Vocals“ zu Lead. Ändere, was nötig ist, und speichere.",
            "Eine Zeile, die du niemandem gibst, gehört denen, die ihre Stimme singen. Zeilen, die alle singen, zeigen Alle.",
            "Um jemanden zu entfernen, tippe auf das Kreuz neben dem Namen.",
            "Um bei einem Gig zu den Stimmen des Songs zurückzukehren, öffne **Nur dieser Gig** und tippe auf **Stimmen des Songs verwenden**.",
            "Hat ein Song für diesen Gig eigene Sänger, steht das über dem Text, wenn du ihn aus der Setlist des Gigs öffnest: **Sänger bei diesem Gig**.",
            "Im Songtext zeigt jede Zeile den Namen der Person, die sie singt, in ihrer Farbe, und jede Person kann nur ihre eigenen Zeilen hell lassen ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Legt fest, wer was singt, für den Song oder für einen Gig." },
            { role: "member", text: "Sieht die Namen auf der Seite des Songs und neben jeder Zeile. Kann sie nicht ändern." },
          ],
        },
        { type: "shot", id: "who-sings-what", caption: "Wer singt was bei einem Gig: Jeder Gig oder Nur dieser Gig, jede Person in ihrer Farbe, und Stimme hinzufügen." },
      ],
    },
    {
      id: "highlight-my-part",
      title: "Nur deine Stimme sehen",
      summary: "Wähle Alle, um jede Zeile gleich zu sehen, oder Meine Stimme, um deine Zeilen hell zu halten und die anderen etwas abzublenden, auf deinem eigenen Gerät.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["meine Stimme", "alle", "abblenden", "hervorheben", "Sänger", "Chorsänger", "abgeblendete Zeilen", "mein Part"],
      related: ["voice-parts", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne einen Song mit Stimmen, auf seiner Seite oder beim Spielen.",
            "**Meine Stimme**, über dem Text, ist an: Deine Zeilen bleiben hell, die anderen werden etwas abgeblendet.",
            "Beim ersten Mal sagt ein Hinweis „Zeilen, die du nicht singst, sind abgedunkelt. Tippe auf Alle, um alle zu sehen.“ Tippe auf **Schließen**.",
            "Um alle Zeilen gleich zu sehen, tippe auf **Alle**. Tippe auf **Meine Stimme**, um die anderen wieder abzublenden.",
          ],
        },
        {
          type: "list",
          items: [
            "Deine Stimme kommt aus **Wer singt was**. Ist dort nichts festgelegt, kommt sie von deinem Instrument in der Band: Mit „Backing Vocals“ siehst du Chor hervorgehoben.",
            "Sobald der Song sagt, wer was singt, beginnt jede Zeile mit dem Namen der Person, die sie singt, in ihrer Farbe, mit **Alle** wie mit **Meine Stimme**.",
            "Zeilen, die alle singen (**Alle**), bleiben immer hell.",
            "**Alle** und **Meine Stimme** erscheinen nur, wenn du im Song singst. Deine Wahl wird auf diesem Gerät gemerkt und gilt für jeden Song.",
          ],
        },
      ],
    },
    {
      id: "import-chords-and-lyrics",
      title: "Akkorde und Songtext in einen Song importieren",
      summary: "Füge den Text ein oder importiere eine Datei oder einen iReal-Pro-Link: Der Editor zeigt, was drin ist, und du nimmst, was du willst.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Songtext importieren", "Songtext einfügen", "ChordPro", "MusicXML", "Akkordchart", "Datei importieren"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          title: "Text suchen und einfügen",
          items: [
            "Tippe im Editor unter **Details** auf **Songtext suchen**: Eine Websuche öffnet sich, Titel und Künstler stehen schon drin. Dafür brauchst du Empfang.",
            "Kopiere den Text, komm zurück und tippe auf **Songtext einfügen**. Die App liest die Zwischenablage nur bei diesem Tippen.",
            "Prüfe die Vorschau und tippe auf **Diesen Songtext verwenden**. Hat der Song schon einen Text, sagt die Vorschau, dass dieser ihn ersetzt.",
          ],
        },
        { type: "p", text: "**Text & Akkorde** hat dieselben zwei Buttons, **Suchen** und **Einfügen**, für den Text mit seinen Akkorden." },
        {
          type: "steps",
          title: "Eine Datei oder einen Link importieren",
          items: [
            "Tippe in **Text & Akkorde** auf **Importieren**. In **Details** heißt der Button **Akkorde importieren** und in **Chart**, solange es kein Chart gibt, **Chart importieren**.",
            "**Datei auswählen**: MusicXML, ChordPro, Text, ein PDF oder ein Foto. Oder füge Akkorde über dem Text oder einen iReal-Pro-Link ein und tippe auf **Lesen**.",
            "**Was drin ist** zeigt, was gefunden wurde, jedes mit seinem Schalter: Text und Akkorde, Chart, Noten, Aufnahme. Bei jedem steht, ob es ersetzt, was der Song hat, oder es behält.",
            "Tippe auf **Hinzufügen**, dann auf **Speichern**.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Beim Einfügen trennen Leerzeilen die Abschnitte; Akkorde über dem Text oder in [Klammern] bleiben bei ihm. Text ohne Abschnittsnamen wird in Strophen, Pre-Choruses und Refrains geteilt.",
            "Was die Seite um den Text herum hinterlassen hat (Credits, Links, Buttons), wird entfernt, und die Vorschau sagt, was.",
            "Eine .lrc-Datei hat auch eine Zeit für jede Zeile, passend zu einer Aufnahme: Importiere sie aus **Text & Akkorde**. Dann leuchtet jede Zeile von selbst auf. Die Zeiten brauchen die BPM des Songs: Fehlen sie, fragt die App danach.",
            "Aus iReal Pro auf deinem Gerät: Teilen › Exportieren › MusicXML, in Dateien sichern, dann **Datei auswählen**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Nur deine Band sieht importierte Texte und Charts. Importiere nur, was du nutzen darfst." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Importiert in jeden Song der Band." },
            { role: "member", text: "Importiert in die Songs von **Meine Songs**. Für einen Song der Band nutzt es **Änderung vorschlagen** (siehe [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "import-from-ireal-pro",
      title: "Ein Akkordchart aus iReal Pro importieren",
      summary: "Such deinen Song im iReal Pro Forum und hol Akkorde, Form, Tonart und Tempo eines Songs oder einer Playlist in BandWith.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["iReal", "iReal Pro", "irealb", "Akkordchart", "Playlist", "Forum"],
      related: ["import-chords-and-lyrics", "read-a-song", "chord-editor"],
      body: [
        {
          type: "steps",
          title: "In einen Song",
          items: [
            "Öffne im Editor des Songs **Akkorde importieren** in **Details**, dann **Im iReal-Pro-Forum suchen**.",
            "Prüfe den Titel und tippe auf **Im iReal-Pro-Forum suchen**. Das Forum öffnet sich mit dieser Suche: Tippe auf einen Song, und seine Akkorde kommen direkt zurück.",
            "Prüfe **Was drin ist**, tippe auf **Hinzufügen**, dann auf **Speichern**.",
          ],
        },
        {
          type: "steps",
          title: "Mehrere Songs auf einmal",
          items: [
            "Tippe in **Song hinzufügen** auf **Mehrere Songs aus iReal Pro** und suche im Forum.",
            "Eine Playlist öffnet sich mit der ganzen Liste. Songs mit dem gesuchten Namen sind schon angehakt: Hake weitere an oder schreib in **Song suchen**, um eine lange Liste zu kürzen.",
            "Tippe auf den Button unten: Er sagt, wie viele Songs hereinkommen.",
          ],
        },
        { type: "p", text: "An beiden Stellen kannst du auch einen irealb://-Link in **iReal-Pro-Link** einfügen." },
        { type: "p", text: "Was hereinkommt: die Akkorde und die Form (Abschnitte, Takte, Wiederholungen), mit Tonart, Stil, Tempo und Taktart. Keine Melodie, kein Text." },
        { type: "note", tone: "tip", text: "Blockiert dein Browser das Forumsfenster, erlaube Pop-ups für BandWith und versuche es noch einmal." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Das Forum öffnet sich in einem Fenster neben der App. Ziehe den Link eines Songs auf das Feld oder kopiere ihn und tippe auf **Link einfügen**." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Ein MusicXML-Chart aus einer anderen App öffnen",
      summary: "Schick eine MusicXML-Datei an BandWith und ordne ihr Akkordchart einem Song zu.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["öffnen in", "Teilen-Menü", "MusicXML", "empfangene Datei", "Chart zuordnen"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Teile oder öffne in einer anderen App (zum Beispiel iReal Pro oder Dateien) eine MusicXML-Datei mit BandWith.",
            "BandWith öffnet das Fenster **Empfangene Datei**. Admins sehen **Akkordchart zuordnen**, Mitglieder **Akkordchart vorschlagen**.",
            "Wähle den Song, zu dem sie gehört. Nutze **Song suchen** zum Suchen. Bei einem Song, der schon ein Chart hat, steht, dass es ersetzt wird.",
            "Tippe auf **Akkorde öffnen**, um es zu prüfen, oder auf **Fertig**.",
          ],
        },
        {
          type: "list",
          items: [
            "Für einen neuen Song legst du zuerst den Song an. Tippe dann in seinem Editor unter **Details** auf **Akkorde importieren**: Die Datei steht dort, mit ihrem Namen und **Mit BandWith geöffnet**. Tippe sie an, sieh nach, **Was drin ist**, tippe auf **Hinzufügen** und dann auf **Speichern**.",
            "Tippe auf **Datei verwerfen**, wenn du sie nicht willst.",
            "Noten mit Text, aber ohne Akkordsymbole ergeben kein Chart; um den Text zu nutzen, importiere die Datei in **Text & Akkorde** (siehe [[import-chords-and-lyrics]]).",
            "Wenn deine Songs nicht laden, zeigt das Fenster „Deine Songs konnten nicht geladen werden“ mit **Erneut versuchen**. Es sagt nie, dass das Repertoire leer ist, wenn es nur nicht gelesen werden konnte.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Das Chart wird sofort dem Song der Band zugeordnet." },
            { role: "member", text: "Das Chart geht als Vorschlag an den Admin. Der Song der Band bleibt gleich, bis er ihn annimmt." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Nicht verfügbar: Dateien aus anderen Apps empfangen geht in den Apps für Handy und Tablet." },
          ],
        },
      ],
    },
    {
      id: "import-a-song-list",
      title: "Eine Songliste importieren",
      summary: "Füge viele Songs auf einmal aus einer CSV- oder Textdatei hinzu oder wähle beim Tippen Songs aus unserer Liste.",
      roles: ["admin"],
      kind: "task",
      keywords: ["CSV", "Excel", "Tabelle", "Massenimport", "TXT", "Numbers", "Google Sheets", "Vorschläge", "Songs löschen", "Mehrfachlöschung", "Import rückgängig"],
      related: ["add-a-song", "repertoire-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire bei **Songs** oben auf **Optionen** (•••) und dann auf **Songliste importieren**. Ist die Bibliothek leer, kannst du auch auf **Liste importieren (CSV/TXT)** tippen.",
            "Wähle eine .csv-, .tsv- oder .txt-Datei bis 2 MB.",
            "Eine Vorschau zeigt die gefundenen Songs, alle angehakt. Darüber steht, wie viele Zeilen weggelassen wurden (einzelne Buchstaben, Überschriften wie „Set 1“; Leerzeilen werden nicht gezählt) und wie viele Songs schon in deiner Bibliothek sind. Entferne den Haken bei Songs, die du nicht willst, und tippe dann auf **Hinzufügen** (mit der Zahl der angehakten Songs). **Abbrechen** fügt nichts hinzu. Schlägt das Hinzufügen fehl, bleibt die Vorschau mit deinen Haken, sagt, dass der Import nicht geklappt hat, und bietet **Erneut versuchen** an. **Erneut versuchen** fügt nie dieselben Songs zweimal hinzu.",
            "Doch anders entschieden? Tippe in der Zeile, die den Import bestätigt, auf **Rückgängig**: Die eben hinzugefügten Songs werden entfernt.",
          ],
        },
        {
          type: "list",
          title: "Wie die Datei aussehen kann",
          items: [
            "Eine als CSV gespeicherte Tabelle (Excel, Numbers, Google Sheets) mit Kopfzeile. Gelesen werden die Spalten title (oder song, name, track), artist (oder band, performer), key, bpm (oder tempo), duration (oder length, time; m:ss oder Sekunden) und genre.",
            "Eine einfache Liste aus Notizen: ein Song pro Zeile, als „Titel - Künstler“, „Titel – Künstler“, „Titel, Künstler“ oder nur „Titel“. Nummerierte Zeilen, Aufzählungszeichen und Leerzeilen sind kein Problem. Eine Zeile wird nie in Wörter zerlegt.",
            "Bis zu 2000 Songs pro Datei.",
          ],
        },
        {
          type: "p",
          text: "Ein Song, der schon in der Bibliothek ist, wird weggelassen: gleicher Titel und Künstler, oder gleicher Titel, wenn die Zeile keinen Künstler hat. Besteht fast jede Zeile aus nur einem Wort, warnt die Vorschau, dass der Text vielleicht über mehrere Zeilen umbrochen ist. Importierte Songs werden als **Wird geübt** hinzugefügt, damit die Band sie prüfen kann; schalte in der Vorschau **Spielbereit** ein, um sie als **Bereit** hinzuzufügen.",
        },
        {
          type: "steps",
          title: "Aus unserer Songliste wählen",
          items: [
            "Tippe in **Song hinzufügen** ein paar Buchstaben des Titels oder des Künstlers: Unter dem Feld erscheinen Songs aus unserer Liste.",
            "Tippe auf einen, um Titel, Künstler, Genre und Dauer auszufüllen. In deine Bibliothek kommt nichts, bis du den Song hinzufügst.",
          ],
        },
        {
          type: "steps",
          title: "Viele Songs auf einmal löschen",
          items: [
            "Tippe im Repertoire bei **Songs** auf **Optionen** (•••) und dann auf **Songs löschen**.",
            "Hake die Songs an oder tippe auf **Alle wählen**. Tippe dann auf **Löschen** (mit der Zahl der angehakten Songs) und bestätige. Aufnahmen und Dateien werden mitgelöscht, und das lässt sich nicht rückgängig machen.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Eine Songliste importieren dürfen nur Admins: Sie landet direkt in der Bibliothek der Band. Mitglieder schlagen Songs einzeln vor, und ein Admin prüft jeden.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Sieht **Songliste importieren** und **Songs löschen**." },
            { role: "member", text: "Sieht sie nur in **Meine Songs**, für eine eigene Liste." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Eine Aufnahme abspielen, Noten oder einen Link öffnen",
      summary: "Einen Song auf seiner Seite abspielen, mit Einzähler und mitlaufender Markierung, und seine Dateien öffnen.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["abspielen", "Audio", "Mini-Player", "Aufnahme", "Spotify", "YouTube", "PDF-Chart"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne den Song und tippe auf die Seite: **Spielen** ist unten. Auf dem Telefon startet der runde Button in der Songzeile ihn aus der Liste.",
            "Der Einzähler zeigt, wie gezählt wird, dann startet der Song: Zeile und Akkord leuchten auf und die Seite läuft mit. **Mitlaufende Markierung** in **Meine Ansicht** schaltet das aus.",
            "Um woanders zu starten, halte eine Zeile oder einen Takt oder tippe auf **Optionen**, **Mehr**, **Ab einer Stelle spielen**.",
            "**Pause** ist unten rechts beim Text. Ein Tippen auf die Seite zeigt oder verbirgt nur das Menü: Dort ist **Stopp**, das geht zurück zum Anfang.",
          ],
        },
        {
          type: "list",
          title: "Was du hörst",
          items: [
            "Bei mehreren Quellen wechselt **Hören** im Menü zwischen ihnen: **Aufnahme**, **Playback**, **YouTube**, **Spotify** oder **Ohne Ton**.",
            "**Ohne Ton** folgt dem BPM-Wert, mit Einzähler. Das YouTube-Video und Spotify laufen in ihrem eigenen Player; die Markierung folgt ihnen nicht.",
            "Ein Dropbox-Freigabelink läuft wie eine hochgeladene Datei, ein Google-Drive-Link in den Apps für Handy und Tablet ebenso, im Browser nicht. Ein OneDrive-Link läuft vielleicht nicht, und die App sagt, wie du ihn freigibst.",
            "Um die Aufnahme ohne Internet zu hören, tippe unter **Optionen**, **Dateien** auf **Auf dem Gerät speichern** oder bei einer Setlist auf **Audio laden** für alle ihre Songs.",
          ],
        },
        { type: "p", text: "Unter **Optionen**, **Dateien** öffnet sich ein YouTube-, Spotify- oder Akkord-Link auf Telefon oder Tablet in der App, am Computer in einem neuen Tab. Die Musik bleibt bei ihrer Seite: Gehst du in der App woanders hin, stoppt sie und bietet ein paar Sekunden **Fortsetzen** an. Bei gesperrtem Telefon oder mit einer anderen App im Vordergrund läuft sie weiter." },
        { type: "note", tone: "tip", text: "Öffnet sich nichts, sagt die App, dass sie den Song nicht öffnen konnte und du Aufnahme oder Links prüfen sollst. Klappt ein Link im Player nicht, öffnet ihn **Link öffnen** woanders." },
      ],
    },
    {
      id: "my-notes-and-files",
      title: "Meine Notizen und Dateien zu einem Song",
      summary: "Füge private Notizen zu einem Song, einer Zeile, einem Wort oder einem Akkord hinzu und behalte eigene Dateien, die sonst niemand sieht.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["persönliche Notizen", "private Notizen", "meine Notizen", "Anmerkungen", "meine Dateien", "eigene Aufnahme"],
      related: ["read-a-song", "stage-mode", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "note",
          tone: "privacy",
          text: "Deine Notizen und Dateien gehören nur dir: Niemand sonst in der Band sieht sie, auch keine Admins. Der Song der Band ändert sich für die anderen nicht.",
        },
        {
          type: "steps",
          title: "Eine Notiz hinzufügen",
          items: [
            "Öffne die Seite oder den Bildschirm des Songs. Halte eine Zeile oder einen Takt im Chart eine halbe Sekunde gedrückt und tippe auf **Notiz für mich**.",
            "Oder tippe auf **Notiz hinzufügen**: Es steht in **Meine Ansicht**, im Menü des Songs (beim Spielen heißt der Button **Notiz**). **Meine Notizen** gehen von selbst an; beim ersten Mal erklärt ein Blatt, was sie sind: Tippe auf **Weiter**.",
            "Eine Leiste unten am Bildschirm sagt **Tippe auf die Zeile für deine Notiz**: Tippe auf die gewünschte Zeile oder auf **Ganzer Song** für eine Notiz zum ganzen Song. **Abbrechen** beendet das.",
            "Wenn du einen Song leitest, fragt das Halten einer Zeile stattdessen, ob die Band dorthin springt: Tippe auf **Optionen**, dann auf **Notiz**.",
            "Dasselbe Menü kopiert den Text: **Zeile kopieren** oder **Ganzen Text kopieren** (mit eingeschalteten Meine Notizen öffnet das Halten einer Zeile dieses Menü, statt den Text zu markieren).",
            "Wähle bei einer Zeile, worauf sich die Notiz bezieht: **Ganze Zeile**, eines ihrer Wörter oder einen ihrer Akkorde.",
            "Schreib in **Meine Notiz** und tippe auf **Notiz speichern**.",
            "**Notiz gespeichert bei „…“** zeigt dir, wo sie gelandet ist.",
          ],
        },
        {
          type: "list",
          items: [
            "Deine Notizen erscheinen hervorgehoben unter ihrer Zeile. Notizen zum ganzen Song stehen über dem Songtext.",
            "Tippe auf eine Notiz, um sie zu ändern, oder tippe auf **Notiz löschen**: Sie verschwindet sofort, mit **Notiz gelöscht** und **Rückgängig** für 10 Sekunden. Schließt du eine Notiz mit geänderten Worten, fragt die App zuerst „Änderungen speichern?“.",
            "Während du die Zeile für eine neue Notiz wählst, beendet Zurück (oder Esc) nur die Auswahl: Der Text bleibt offen.",
            "Eine Notiz bleibt bei ihrer Zeile, auch wenn ein Admin die Akkorde bearbeitet oder Teile verschiebt. Gibt es die Zeile im Song nicht mehr, wandert die Notiz nach oben, damit sie nicht verloren geht.",
            "Schalte **Meine Notizen** aus, um sie auszublenden, zum Beispiel auf der Bühne. Die Einstellung bleibt auf diesem Gerät gespeichert.",
          ],
        },
        {
          type: "steps",
          title: "Eine eigene Datei hinzufügen",
          items: [
            "Tippe bei eingeschalteten **Meine Notizen** auf **Datei hinzufügen** und wähle eine Aufnahme oder Noten.",
            "Sie erscheint als Chip unter der Leiste. Tippe darauf, um sie zu öffnen; tippe auf ihr X und bestätige, um sie zu entfernen.",
          ],
        },
        {
          type: "p",
          text: "Um eine Notiz mit der Band zu teilen, tippe im Notizfenster auf **Der Band vorschlagen**. Sie geht als Vorschlag an den Admin, mit der Zeile, zu der sie gehört.",
        },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "Auf dem Song-Bildschirm zeigt die Leiste **Notiz** und ein Symbol für **Datei hinzufügen**, damit sie in eine Zeile über dem Songtext passt." }],
        },
      ],
    },
    {
      id: "my-pencil",
      title: "Mit meinem Stift auf einen Song schreiben",
      summary: "Markiere einen Atem, einen gehaltenen Ton, ein wichtiges Wort oder zeichne von Hand auf den Text oder den Chart: für dich oder, als Admin, für die ganze Band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Stift", "auf den Song schreiben", "markieren", "Marker", "Atemzeichen", "zeichnen", "Anmerkungen", "meine Markierungen", "Radierer", "zeichen der band", "für die band"],
      related: ["read-a-song", "my-notes-and-files", "chord-editor"],
      body: [
        { type: "note", tone: "privacy", text: "Was du für dich schreibst, bleibt deins: Niemand sonst in der Band sieht es, auch Admins nicht. Ein Admin kann auch **Für die Band** schreiben: Diese Markierungen sehen alle in Blau, und nur Admins ändern sie." },
        {
          type: "steps",
          items: [
            "Tippe auf der Songseite oben auf **Mein Stift**. Läuft der Song gerade, hält er an.",
            "Wähle unten auf dem Bildschirm ein Werkzeug und tippe auf ein Wort oder einen Takt. Mit **Marker**, **Kreis**, **Lauter** und **Leiser** kannst du auch über mehrere ziehen.",
            "**Text** schreibt ein, zwei Wörter dorthin, wo du tippst; zieh sie, um sie zu verschieben. **Zeichnen** zeichnet mit einem Finger, zwei Finger bewegen die Seite.",
            "**Radierer** radiert: Tippe auf eine Markierung oder zieh über mehrere. **Rückgängig** nimmt den letzten Schritt zurück.",
            "Admins: Wähle unter der Hilfezeile **Für die Band** (blau) oder **Nur ich** (pink). Er öffnet mit **Für die Band**. **Radierer** und **Rückgängig** treffen nur die gewählten.",
            "Tippe auf **Fertig**, um den Stift wegzulegen.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Der Marker ist **Gelb**, **Blau** oder **Violett**. **Atem** gibt es, wenn du singst; alle anderen haben dort **Stopp**.",
            "Korrigiert ein Admin den Text, bleiben deine Markierungen an ihren Wörtern. Ist ein Wort oder ein Takt weg, sagt der Stift, wie viele Markierungen dort waren, mit **Wegradieren**.",
            "Deine Markierungen sind in deinem Konto: Du findest sie auf deinen anderen Geräten, auch ohne Empfang. Beim Spielen liest du sie; schaltest du **Meine Notizen** aus, sind sie verborgen.",
            "Was die Band geschrieben hat, erscheint blau, mit einer blauen Linie unter dem Marker. Du schreibst deines darüber und kannst ihres weder verschieben noch radieren. **Zeichen der Band** in **Meine Ansicht** blendet es aus.",
            "Mehr zu sagen? Ein längerer Text geht in einer Notiz weiter: siehe [[my-notes-and-files]].",
            "Der Stift schreibt auch auf die Seiten eines PDFs oder von Fotos: Tippe zuerst auf **Noten**. Eine Markierung bleibt auf ihrer Seite, auch wenn ein Admin die Reihenfolge ändert. Wird die Seite entfernt, sagt der Stift, wie viele Markierungen darauf waren.",
          ],
        },
      ],
    },
    {
      id: "score-pages",
      title: "Die Seiten von Noten, und Seiten, die dem Song folgen",
      summary: "Füge ein PDF oder Fotos hinzu und ordne die Seiten. Hat der Song auch seinen Text oder sein Chart in BandWith, können sich die Seiten mit ihm bewegen.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["PDF", "Noten", "Seiten", "Fotos", "Reihenfolge der Seiten", "der Musik folgen", "umblättern", "drehen"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording"],
      body: [
        {
          type: "steps",
          title: "Seiten hinzufügen",
          items: [
            "Tippe auf der Songseite auf **Optionen** (•••) und dort auf **Song ändern**, dann auf **Details**. Tippe unter **Dateien** auf **Noten** und wähle ein PDF oder Fotos, je bis 20 MB.",
            "**Seiten hinzufügen** am Ende der Reihe fügt weitere hinzu: bis zu 40 pro Song.",
            "Tippe auf eine Seite für **Nach rechts drehen**, **Nach vorne schieben**, **Nach hinten schieben** oder **Seite entfernen**. Ein Foto hat außerdem **Weißeres Papier**, das die Schatten wegnimmt; **Foto wie aufgenommen** macht es rückgängig.",
            "Um die Reihenfolge zu ändern, halte eine Seite gedrückt und zieh sie an ihren neuen Platz.",
            "Tippe auf **Speichern**.",
          ],
        },
        {
          type: "steps",
          title: "Dem Song folgen lassen",
          items: [
            "Der Song braucht seinen Text oder sein Chart in BandWith, mit seinen Abschnitten: Sie bewegen die Seiten. Mit nur einem PDF oder Fotos gibt es **Der Musik folgen** nicht: Die Seiten bleiben stehen, und du scrollst sie selbst. Mit **Text und Akkorde hinzufügen**, unter den Seiten, fügst du sie hinzu.",
            "Tippe unter den Seiten auf **Der Musik folgen**: **Wo jeder Teil beginnt** öffnet sich.",
            "Tippe auf der Seite dorthin, wo der genannte Teil beginnt. Danach wird nach dem nächsten gefragt.",
            "Ein Teil, der wiederkommt, wird an derselben Stelle gelesen. Tippe nur auf die Seite, wenn er noch einmal geschrieben ist.",
            "Tippe auf **Fertig**, dann auf **Speichern**.",
          ],
        },
        {
          type: "list",
          title: "Beim Lesen",
          items: [
            "Tippst du auf der Songseite auf **Spielen**, leuchtet der gespielte Teil und die Seite bewegt sich dorthin.",
            "Mit zwei Fingern vergrößerst du die Seiten.",
            "„Diese Seiten bewegen sich beim Abspielen nicht.“ heißt: Niemand hat gezeigt, wo die Teile beginnen. Admins haben daneben **Zeigen, wo jeder Teil beginnt**.",
            "Seiten, die stehen bleiben, scrollst du mit dem Finger. Auch ein Pedal oder eine Tastatur (Pfeiltasten, Bild auf, Bild ab) blättert sie um; nach der letzten geht der Bildschirm zum nächsten Song. Während der Song läuft, hält die Person, die führt, das Pedal gedrückt, um den Song zu wechseln.",
            "Bei einem PDF öffnet **PDF öffnen** die Datei außerhalb der Seite.",
          ],
        },
        { type: "p", text: "Admins machen das für die Band. Bei einem eigenen Song unter [[my-songs]] machst du es für dich." },
      ],
    },

    // ───────────────────────────── Suggestions ─────────────────────────────
    {
      id: "suggest-a-song",
      title: "Einen neuen Song vorschlagen",
      summary: "Schlag einen Song fürs Repertoire vor; ein Admin nimmt ihn an oder lehnt ihn ab.",
      roles: ["member"],
      kind: "task",
      keywords: ["Song vorschlagen", "Songwunsch", "Songidee", "neuer Song"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire bei **Songs** auf **Vorschlagen**.",
            "Gib den **Songtitel \\*** (das einzige Pflichtfeld) und den **Originalinterpret** ein. Damit die Band ihn hören kann, füge einen Link in **Link (YouTube, Spotify oder eine Aufnahme)** ein.",
            "Tippe auf **Vorschlagen**. Das Fenster schließt sich und die Seite des Songs öffnet sich.",
          ],
        },
        {
          type: "list",
          title: "Wie es weitergeht",
          items: [
            "Der Song erscheint für alle in der Band im Repertoire mit dem Etikett **Vorschlag**.",
            "Die Admins der Band bekommen eine Push-Mitteilung: „Song vorgeschlagen · …“. Mehrere Songs, die innerhalb einer Minute vorgeschlagen werden, ergeben eine Push-Mitteilung.",
            "Nimmt ein Admin ihn an, wechselt er auf **Wird geübt** und du bekommst eine Push-Mitteilung. Wird er abgelehnt, werden der Song und seine Dateien gelöscht, und du bekommst eine Push-Mitteilung mit der Begründung des Admins, falls er eine angegeben hat.",
          ],
        },
        {
          type: "p",
          text: "Das Fenster sagt es: „Die Admins sehen deinen Vorschlag und nehmen ihn in die Songs der Band auf.“ Für einen Song, der schon in der Bibliothek ist, schickst du Songtext, Akkorde oder eine neue Tonart mit [[suggest-a-change-to-a-song]].",
        },
      ],
    },
    {
      id: "suggest-a-change-to-a-song",
      title: "Eine Änderung an einem Song vorschlagen",
      summary: "Schick dem Admin eine Korrektur an Songtext oder Akkorden, eine neue Tonart, ein neues Tempo oder eine neue Länge, oder eine Notiz für die ganze Band.",
      roles: ["member"],
      kind: "task",
      keywords: ["Korrektur", "Songtext korrigieren", "Akkorde korrigieren", "Notiz für die Band", "Änderung vorschlagen"],
      related: ["my-song-suggestions", "review-song-suggestions", "my-notes-and-files"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire auf den Song, öffne das Menü, dann **Optionen** und **Änderung vorschlagen**. Der Song öffnet sich im Editor, so wie er jetzt ist, mit **Dein Vorschlag** unter dem Titel.",
            "Tippe in **Text & Akkorde** auf ein Wort, dann auf **Akkord**, und wähle den Akkord. Auch den Text und die Abschnitte änderst du dort, wie in [[chord-editor]].",
            "In **Chart** änderst du die Takte. Ein Vorschlag kann das Chart der Band ändern, aber nicht entfernen.",
            "In **Details** stellst du **Tonart**, **BPM** oder **Dauer** neu ein. Dazu gibt es eine **Notiz für die ganze Band** und, wenn es hilft, eine **Nachricht an die Admins (optional)**.",
            "Tippe auf **An die Admins senden** (auf dem Handy **Senden**). Die App sagt „Gesendet. Der Song der Band ändert sich, wenn die Admins zustimmen.“",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Der Song der Band bleibt für alle gleich, bis der Admin deinen Vorschlag annimmt.",
        },
        {
          type: "p",
          text: "Wer welche Zeile singt, steht hier nur zum Lesen: „Um zu ändern, wer eine Zeile singt, schreib es in die Nachricht an die Admins.“ Auch Aufnahmen, Notenseiten und Farben können nicht Teil eines Vorschlags sein.",
        },
        {
          type: "p",
          text: "Gehst du raus, ohne zu senden, behält die App einen Entwurf auf diesem Gerät: „Entwurf behalten. Noch nicht gesendet.“ Er ist wieder da, wenn du das nächste Mal eine Änderung an diesem Song vorschlägst, mit **Verwerfen**, um ihn wegzuwerfen. Aus Versehen verworfen? **Zurückholen** bleibt da, bis du den Editor verlässt. Hat die Band den Song inzwischen geändert, sagt die App es: So gesendet, nimmt deine Version den Platz der neuen ein.",
        },
        {
          type: "p",
          text: "Du kannst auch von einer deiner Notizen aus starten: Öffne sie und tippe auf **Der Band vorschlagen**. Die Notiz wird mit ihrer Zeile gesendet.",
        },
        {
          type: "p",
          text: "Text und Chart kommen als ein Vorschlag an; Tonart, Tempo und Länge als ein weiterer; die Notiz für sich. Die Admins bekommen eine Push-Mitteilung, die nach der Art benannt ist: „Korrektur am Songtext · …“, „Korrektur an den Akkorden · …“ oder „Notiz für die Band · …“.",
        },
      ],
    },
    {
      id: "my-song-suggestions",
      title: "Deine Vorschläge verfolgen oder zurückziehen",
      summary: "Sieh, welche deiner Vorschläge noch warten, welche angenommen wurden, und zieh einen zurück.",
      roles: ["member"],
      kind: "task",
      keywords: ["meine Vorschläge", "zurückziehen", "Vorschlagsstatus", "offen"],
      related: ["suggest-a-song", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire bei **Songs** auf **Meine Vorschläge**. Die Zeile sagt, wie viele auf den Admin warten. Auch die Seite des Songs zeigt es, mit **Dein Vorschlag wartet**: Tippe darauf, um den Vorschlag zu öffnen.",
            "**Offen** listet die noch offenen; **Geprüft** listet die übrigen mit ihrem Ergebnis.",
            "Tippe auf einen, um ihn zu sehen. **Änderungen**, **Vorher** und **Nachher** zeigen den Unterschied; ein geprüfter zeigt die Begründung des Admins, falls er eine angegeben hat.",
            "Um einen offenen Vorschlag zurückzunehmen, tippe auf **Vorschlag zurückziehen** und zum Bestätigen noch einmal auf **Vorschlag zurückziehen** oder auf **Behalten**. Du bist wieder dort, wo du warst, und er steht unter **Geprüft** als **Zurückgezogen**.",
          ],
        },
        {
          type: "table",
          head: ["Etikett", "Bedeutung"],
          rows: [
            ["**Offen**", "Noch nicht geprüft."],
            ["**Angenommen**", "So übernommen, wie du ihn gesendet hast."],
            ["**Mit Änderungen angenommen**", "Der Admin hat ihn mit eigenen Änderungen übernommen."],
            ["**Nicht angenommen**", "Abgelehnt."],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Ziehst du einen vorgeschlagenen neuen Song zurück, werden der Song und die angehängten Dateien gelöscht. Die Admins sehen ihn nicht mehr.",
        },
      ],
    },
    {
      id: "review-song-suggestions",
      title: "Vorschläge der Mitglieder prüfen",
      summary: "Nimm an, nimm mit Änderungen an oder lehn ab, was Mitglieder vorschlagen, auf Wunsch mit Begründung.",
      roles: ["admin"],
      kind: "task",
      keywords: ["prüfen", "annehmen", "ablehnen", "Vorschläge der Mitglieder", "moderieren"],
      related: ["suggest-a-change-to-a-song", "suggest-a-song", "edit-or-delete-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire bei **Songs** auf **Vorschläge der Mitglieder** (dort steht „… zu prüfen“). Du kannst auch auf die Push-Mitteilung tippen, die du bekommen hast.",
            "Tippe bei **Offen** auf einen Vorschlag. Er zeigt, wer ihn wann gemacht hat, mit der Nachricht.",
            "Sieh dir **Änderungen** an: den Song, wie er sich liest, das Neue markiert und das, was wegfällt, durchgestrichen, dazu die geänderten Takte im Chart. **Vorher** und **Nachher** zeigen jede Version ganz. Bei einem neuen Song zeigt eine Liste, was er hat, zum Prüfen, bevor du entscheidest: **Songtext**, **Akkordchart** und **Noten** öffnen sich mit **Öffnen**, und **Aufnahme** spielt mit **Abspielen 2:58** (ihre Länge).",
            "Schreib, wenn du magst, einen **Grund (optional, … sieht ihn)**.",
            "Tippe auf **Annehmen**, **Mit Änderungen annehmen** oder **Ablehnen**. Die App sagt, was passiert ist („Angenommen. Jetzt hat es die ganze Band.“), und bringt dich dorthin zurück, wo du warst.",
          ],
        },
        {
          type: "table",
          head: ["Button", "Was passiert"],
          rows: [
            ["**Annehmen**", "Die Änderung wird auf den Song der Band angewendet. Ein neuer Song wechselt auf Wird geübt."],
            ["**Mit Änderungen annehmen**", "Der Vorschlag öffnet sich im Editor des Songs: Korrigiere Text, Akkorde oder Chart und tippe dann auf **Mit diesen Änderungen annehmen** (auf dem Handy **Annehmen**); tippst du mit Änderungen auf **Zurück**, fragt es **Deine Änderungen behalten?**, mit **Behalten** und **Verwerfen**. Eine Notiz öffnet sich als Text. Bei einem neuen Song öffnet sich das Fenster **Song-Infos**: Ändere, was du brauchst, und tippe auf **Speichern**, dann wird der Song so angenommen, wie du ihn bearbeitet hast."],
            ["**Ablehnen**", "Es ändert sich nichts. Ein vorgeschlagener neuer Song wird mit seinen Dateien gelöscht."],
          ],
        },
        {
          type: "list",
          items: [
            "Das Mitglied bekommt eine Push-Mitteilung mit dem Ergebnis und deiner Begründung.",
            "Hat sich der Song nach dem Vorschlag geändert, warnt der Bildschirm, dass du mit der aktuellen Version vergleichst. Hat jemand den Song gespeichert, nachdem du den Vorschlag geöffnet hast, wird beim Annehmen einer Änderung an Text oder Akkorden nichts übernommen: **Der Song wurde inzwischen geändert** zeigt beide Versionen. Tippe auf **Behalten** (der Vorschlag wartet weiter) oder auf **Den Vorschlag nutzen** (**Deine Version nutzen**, wenn du mit Änderungen annehmen wolltest). Hat die Band das Chart geändert, nachdem der Vorschlag gesendet wurde, öffnet **Annehmen** zuerst **Das Chart der Band hat sich geändert**, mit derselben Wahl: Nutzt du den Vorschlag, ersetzt er das ganze Chart.",
            "Eine Notiz für die Band wird zu den Notizen des Songs hinzugefügt. Eine neue Tonart, ein neues Tempo oder eine neue Länge zeigt die Werte, und **Annehmen** setzt sie im Song. Bei einem neuen Tempo für einen Song mit Tempo-Map oder Aufnahme heißt der Button **In Song-Infos übernehmen**, und die Zeile darüber sagt, warum: Er öffnet **Song-Infos** mit den neuen Werten zum Prüfen, und Speichern dort nimmt den Vorschlag an.",
            "Zeilen mit Zeiten behalten sie, wenn du neue Worte annimmst; müssen welche neu getippt werden, nennt die App sie, zu erledigen in **Track**. Wer welche Zeile singt, bleibt wie bei der Band. Bei der Version eines Mitglieds kann eine geänderte Zeile ihre Stimme verlieren: der Bildschirm sagt es, bevor du annimmst.",
            "Ein Vorschlag mit Akkordchart ersetzt auch das Chart des Songs.",
            "Geprüfte Vorschläge bleiben unter **Geprüft**. Eine lange Liste zeigt die neuesten zuerst: Tippe unten auf **Ältere Vorschläge laden**, um die übrigen zu sehen.",
            "Während die Liste lädt, steht das da. Lädt sie nicht, zeigt sie „Die Vorschläge konnten nicht geladen werden“ mit **Erneut versuchen**, nie, dass es nichts zu prüfen gibt.",
            "Ein Song, den ein Mitglied zum Üben vorschlägt, öffnet **Zum Üben schicken**, schon ausgefüllt: **Senden** oder **Nicht jetzt**. Siehe [[stage-mode]].",
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "Vorschläge öffnen sich im zweiten Bereich, neben dem Repertoire." },
          ],
        },
        { type: "shot", id: "music-suggestions", caption: "Eine Korrektur am Songtext mit Änderungen, Vorher und Nachher und den Prüf-Buttons." },
      ],
    },

    // ───────────────────────────── Setlists ─────────────────────────────
    {
      id: "build-a-setlist",
      title: "Eine Setlist zusammenstellen",
      summary: "Leg im Repertoire eine Setlist an, füge jedem Set Songs hinzu, bring sie in Reihenfolge und speichere.",
      roles: ["admin"],
      kind: "task",
      keywords: ["neue Setlist", "Setlist erstellen", "Setliste", "Reihenfolge", "Playlist"],
      related: ["setlists-and-sets", "setlist-key", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist", "music-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire auf **Setlists** und dann auf **Neue Setlist**.",
            "Gib einen **Name der Setlist \\*** ein, zum Beispiel Jazzabend 1. Set, und tippe auf **Setlist erstellen**.",
            "Die neue Setlist öffnet sich, mit der Songauswahl darüber.",
            "Such oder tippe auf einen Genre-Chip zum Filtern, hake die Songs an und tippe dann auf **Hinzufügen**. Für weitere Songs später öffne die Setlist, tippe auf **Ändern** und dann auf **Songs hinzufügen**. Für einen einzelnen Song geht es kürzer auf seiner Seite: **Optionen**, **Mehr**, **Zu einer Setlist hinzufügen**. Er kommt ans Ende des letzten Sets.",
            "Für ein zweites Set tippst du auf **Neues Set**: Set 2 entsteht, und **Songs hinzufügen** öffnet sich dafür. Danach hat jedes Set unter seinen Songs sein eigenes **Songs zu Set … hinzufügen**.",
            "Um einen Song zu verschieben, drück lange darauf und zieh ihn innerhalb seines Sets. Um ihn in ein anderes Set zu verschieben, tippe in seiner Zeile auf :move: und wähle das Set. Tippe in einer Zeile auf X, um sie zu entfernen.",
            "Ändere oben den **Name der Setlist**, wenn du willst.",
            "Tippe auf **Speichern**: Die Taste ist aus, bis sich etwas ändert. Danach öffnet sich die Setlist auf ihrer eigenen Seite, mit **Spielen**.",
          ],
        },
        {
          type: "list",
          title: "Was der Editor zeigt",
          items: [
            "**Reihenfolge (… Songs)** mit der **Gesamt**-Spielzeit.",
            "Bei mehr als einem Set ist jedes Set ein Block: **Set 1**, **Set 2**… mit seinen Songs und seiner Zeit und einem eigenen **Songs zu Set … hinzufügen**.",
            "Der Button ••• eines Sets (**Optionen für Set …**) bietet **Set nach oben**, **Set nach unten** und **Set entfernen**. Entfernst du ein Set, nimmt das seine Songs aus der Setlist; in der Bibliothek bleiben sie.",
            "Wie viele Songs keine Dauer haben: Ergänze sie über Ändern für eine genaue Summe.",
          ],
        },
        {
          type: "p",
          text: "Nach dem Speichern bekommen die aktiven Mitglieder der Band eine Push-Mitteilung mit den Änderungen, zum Beispiel „Setlist aktualisiert · Rooftop set“ und „Leo M.: 2 Songs verschoben, 1 hinzugefügt.“ Eine Umbenennung wird nur erwähnt, wenn sich kein Song geändert hat.",
        },
        { type: "p", text: "Um sie durchzuspielen, öffne die Setlist und tippe auf **Setlist spielen**: Die Seite jedes Songs öffnet sich der Reihe nach, und der nächste startet von selbst. In den **Optionen** der Setlist schaltet **Nächster Song startet von selbst** das aus, nur für diese Setlist. Ein Song mit Playback hat außerdem seine eigene Wahl: Der Pfeil neben der Tonart heißt, dass der nächste Song von selbst startet, die Pause, dass er auf dich wartet. Oder tippe auf einen Song: Seine Seite öffnet sich mit dem vorigen und dem nächsten Song unten, und ein Wischen wechselt den Song. Das kann jeder in der Band (siehe [[read-a-song]])." },
        { type: "p", text: "Du kannst auch auf bandwith.fun beginnen, mit dem kostenlosen Setlist-Tool: Tippe dort auf **Bring it to BandWith**. Mit neuem Konto sind die Songs in deinem Repertoire, und die Setlist ist fertig, sobald die Band angelegt ist. Mit vorhandenem Konto zeigt die App **Deine Setlist ist da**: Füge sie dort zu deiner Band hinzu (du musst Admin sein), oder tippe auf **Nicht jetzt** und finde sie später unter Songs & Setlists." },
        {
          type: "note",
          tone: "tip",
          text: "Verlässt du den Editor mit ungespeicherten Änderungen, fragt er „Änderungen an der Setlist speichern?“ mit **Speichern**, **Verwerfen** und **Weiter bearbeiten**.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Erstellt, bearbeitet, benennt um und löscht Setlists." },
            { role: "member", text: "Öffnet Setlists nur zum Lesen: Reihenfolge, Sets, Tonarten und Spielzeit, **Setlist spielen** und unter **Optionen** **Setlist als PDF exportieren**. Kein Bearbeiten, kein Speichern." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "Die Setlist öffnet sich im zweiten Bereich, neben der Liste der Setlists." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "Der Setlist-Editor, Set für Set, jedes mit eigenem Songs hinzufügen." },
      ],
    },
    {
      id: "setlist-key",
      title: "Einen Song in einer Setlist in anderer Tonart spielen",
      summary: "Eine Setlist kann für einen Song eine eigene Tonart haben. Der Song und die anderen Setlists bleiben, wie sie sind.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["tonart der setlist", "andere tonart", "tonart nur hier"],
      related: ["build-a-setlist", "transpose-and-tempo", "setlists-and-sets"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne die Setlist, im Repertoire oder von ihrem Gig aus. Die Tonart jedes Songs steht am Ende seiner Zeile.",
            "Tippe auf die Tonart. **Tonart in dieser Setlist** öffnet sich: − und + verschieben sie jeweils um einen Halbton.",
            "Tippe auf **Fertig**. Die neue Tonart ist für die ganze Band gespeichert, nur in dieser Setlist. Änderst du sie von einem Gig aus, sagt das Fenster, wie viele andere anstehende Gigs oder Proben diese Setlist nutzen: Sie bekommen die Tonart auch.",
          ],
        },
        {
          type: "list",
          items: [
            "Die Zeile zeigt die neue Tonart und gleich dahinter, wie viele Halbtöne sie von der des Songs entfernt ist: **D +2**. Ebenso die Seite des Songs, der Song-Bildschirm und das PDF der Setlist. Aus dieser Setlist geöffnet und beim Spielen zeigt der Song seine Akkorde in dieser Tonart.",
            "Zurück zur eigenen Tonart des Songs: Öffne das Fenster noch einmal, ein Button unter der Tonart macht es mit einem Tippen.",
            "Deine eigene Tonart (**Meine Tonart**) zählt ab der Tonart der Setlist und bleibt nur deine.",
            "Eine Aufnahme und Noten als PDF oder Fotos wechseln die Tonart nicht. Ein Backing-Track bis 7 Minuten wechselt sie mit dem Song, sobald du gesagt hast, in welcher Tonart die Datei steht (**Track**, **Ton**, **Diese Datei steht in**); bis dahin bleibt auch er, wie er ist. Das Fenster sagt, was bleibt.",
          ],
        },
        { type: "note", tone: "warning", text: "**Mitglieder brauchen BandWith 2.0 oder neuer, um diese Tonart zu sehen.** Eine ältere App zeigt weiter die eigene Tonart des Songs." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ändert die Tonart jedes Songs in den Setlists der Band." },
            { role: "member", text: "Sieht, in welcher Tonart jeder Song gespielt wird. Kann sie nicht ändern." },
          ],
        },
      ],
    },
    {
      id: "setlists-and-sets",
      title: "Setlists, Sets und gespeicherte Setlists",
      summary: "Wie Setlists, die Sets darin und gespeicherte Setlists mit Gigs zusammenhängen.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Sets", "Set 1", "Set 2", "Vorlage", "gespeicherte Setlist", "Gig-Setlist", "reserve", "name des sets", "zugabe"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "Eine Setlist ist eine geordnete Liste von Songs der Band, aufgeteilt in Sets (Set 1, Set 2…), zum Beispiel vor und nach einer Pause. Ein Song steht einmal in einer Setlist." },
        {
          type: "list",
          items: [
            "Sets funktionieren im Repertoire, im Gig-Formular und in der Gig-Übersicht gleich: Jedes Set ist ein Block mit eigenem **Songs zu Set … hinzufügen**, und **Neues Set** unter dem letzten legt das nächste Set an.",
            "Um einen Song in ein anderes Set zu verschieben, tippe in seiner Zeile auf :move: und wähle das Set, oder **Neues Set**, um ihm am Ende ein eigenes Set zu geben. Auch über **Songs zu Set … hinzufügen** eines anderen Sets wechselt er: Songs aus einem anderen Set zeigen **In Set …**, angehakt dann **Wechselt aus Set …**.",
            "Der Button ••• eines Sets schiebt es nach oben oder unten oder entfernt es. Sets werden der Reihe nach nummeriert; ein Set ohne Songs wird nicht gespeichert.",
            "Derselbe Button ••• hat **Set benennen**: Den Namen liest die ganze Band.",
            "**Reserve hinzufügen**, neben **Neues Set**, legt die **Reserve** an: Songs für wenn Zeit bleibt. Sie sind mit **+** markiert, zählen weder bei den Songs noch bei der Dauer, und das Abspielen der Setlist und Live halten davor an. Tippe auf einen, um ihn zu spielen; **Nächster** bringt dich zurück dorthin, wo die Setlist war.",
            "Jede Setlist im Repertoire ist eine gespeicherte Setlist. Ein Gig bietet sie unter **Mit einer gespeicherten Setlist starten** an (**Durch eine gespeicherte Setlist ersetzen**, sobald der Gig Songs hat): zuerst die im Repertoire erstellten, dann **Aus anderen Gigs**.",
            "Lädst du eine gespeicherte Setlist in einen Gig, bekommt der Gig eine eigene Kopie, benannt nach dem Gig (zum Beispiel „Setlist Rooftop Session“). Spätere Änderungen an der Setlist des Gigs ändern die Setlist nicht, aus der du geladen hast.",
            "Jede Gig-Setlist erscheint auch im Repertoire unter **Setlists**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Bearbeitet Setlists überall: im Repertoire, im Gig-Formular, in der Gig-Übersicht und beim Spielen." },
            { role: "member", text: "Liest jede Setlist der Band. Bearbeiten dürfen Setlists nur Admins." },
          ],
        },
      ],
    },
    {
      id: "attach-a-setlist-to-a-gig",
      title: "Einem Gig eine Setlist zuordnen",
      summary: "Füge beim Anlegen oder Bearbeiten eines Gigs Songs oder eine gespeicherte Setlist hinzu.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Setlist zuordnen", "Gig-Songs", "gespeicherte Setlist", "neues Set", "Event-Setlist", "Vorlage"],
      related: ["edit-a-gig-setlist", "setlists-and-sets", "create-a-gig"],
      body: [
        {
          type: "steps",
          items: [
            "Leg einen Gig an (siehe [[create-a-gig]]). Bei einem bestehenden Gig öffnest du ihn und nutzt stattdessen seinen Bereich **SETLIST**, der genauso funktioniert.",
            "Tippe bei einem neuen Gig auf **Setlist** unter **Nur wenn du es brauchst**.",
            "Um mit einer gespeicherten Setlist zu starten, tippe auf **Mit einer gespeicherten Setlist starten** und wähle eine aus. Sobald Songs drin sind, heißt derselbe Button **Durch eine gespeicherte Setlist ersetzen**.",
            "Um Songs hinzuzufügen, tippe auf **Songs hinzufügen**, hake sie an und tippe dann auf **Hinzufügen**. Ein Song, der noch nicht in der Bibliothek ist: Gib seinen Titel ein und tippe auf **„…“ als neuen Song hinzufügen**.",
            "Für ein weiteres Set tippst du auf **Neues Set**: **Songs hinzufügen** öffnet sich dafür. Jedes Set hat sein eigenes **Songs zu Set … hinzufügen**; sein Button ••• verschiebt oder entfernt es.",
            "Speichere den Gig.",
          ],
        },
        {
          type: "p",
          text: "Der Gig bekommt seine eigene Setlist, benannt nach dem Gig. Bearbeitest du einen Gig, wird seine Setlist aktualisiert, und die Besetzung bekommt eine Push-Mitteilung mit den Änderungen. **Setlist entfernen**, unter **Ändern**, nimmt sie vom Gig; sie bleibt mit ihren Songs in **Setlists**. Dafür brauchst du eine Verbindung.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Hat der Gig keine Setlist, steht in seiner Übersicht **KEINE SETLIST**; Admins können dort direkt Songs hinzufügen (siehe [[edit-a-gig-setlist]]).",
        },
      ],
    },
    {
      id: "edit-a-gig-setlist",
      title: "Die Setlist eines Gigs bearbeiten",
      summary: "Sortiere, ergänze und entferne Songs aus der Übersicht des Gigs, ohne das Bearbeitungsformular zu öffnen.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Songs sortieren", "Gig-Übersicht", "neues Set", "Song in anderes Set verschieben", "Songs ziehen"],
      related: ["attach-a-setlist-to-a-gig", "music-notifications", "gig-workspace"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne einen kommenden Gig. Der Bereich **SETLIST** der Übersicht zeigt eine Vorschau: die Songanzahl neben dem Titel und die ersten Songs (mit Sets den Namen jedes Sets, seine Anzahl und seine ersten Songs).",
            "Tippe auf **ÄNDERN** neben **SETLIST**. Die Setlist öffnet sich in einem Fenster.",
            "Um einen Song innerhalb seines Sets zu verschieben, drück lange darauf und zieh ihn. Mit einer Tastatur setzt du den Fokus auf seinen Griff und nutzt die Pfeiltasten nach oben und unten. Um ihn in ein anderes Set zu verschieben, tippe in seiner Zeile auf :move: und wähle das Set.",
            "Um einen Song zu entfernen, tippe auf sein X (**Song entfernen**).",
            "Um Songs hinzuzufügen, tippe unter dem Set auf **Songs hinzufügen** (**Songs zu Set … hinzufügen**, wenn es mehrere gibt). Hake die Songs an und tippe dann auf **Hinzufügen**. Songs, die schon in diesem Set sind, zeigen **Im Set**; Songs aus einem anderen Set zeigen **In Set …** und wechseln hierher, wenn du sie anhakst.",
            "Für ein weiteres Set tippst du unter dem letzten auf **Neues Set**. Der Button ••• eines Sets bietet **Set nach oben**, **Set nach unten** und **Set entfernen**.",
            "Tippe in der Leiste **Ungespeicherte Änderungen** auf **Speichern** oder auf **Abbrechen**, um die Änderungen zu verwerfen.",
          ],
        },
        {
          type: "list",
          items: [
            "Gespeichert wird erst, wenn du auf **Speichern** tippst. Dann bekommt die Besetzung des Gigs (alle, die nicht abgesagt haben) eine Push-Mitteilung, zum Beispiel „Setlist aktualisiert · Rooftop Session“ und „Leo M.: 1 Song verschoben, 1 hinzugefügt.“",
            "Ein Gig ohne Setlist bekommt beim Speichern eine, benannt nach dem Gig.",
            "Verlässt du den Gig mit ungespeicherten Änderungen, fragt die App „Änderungen an der Setlist speichern?“.",
            "**+ … weitere Songs** unter der Vorschau, oder **Songs ansehen**, wenn schon alle da sind, öffnet die ganze Setlist zum Lesen, wie in **Setlists**, mit **Setlist spielen** und **Ändern** unten. **Optionen** (•••) oben hat **Neue Probe**, mit denselben Songs, und **Setlist als PDF exportieren**. Ohne Änderungen führt **Fertig** von **Ändern** zurück zum Lesen.",
            "Die Übersicht bearbeitet die Setlist nie selbst: dort gibt es keine Griffe und kein X. Die Seite eines Angebots hat keinen Bereich für die Setlist; die Songs einer Probe öffnest du mit **ÄNDERN** neben ihrem Titel, wie **SONGS FÜR MORGEN**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Bearbeitet die Setlist von Band-Gigs mit **ÄNDERN** neben **SETLIST**." },
            { role: "member", text: "Sieht die ersten Songs in der Übersicht und die ganze Setlist mit **+ … weitere Songs** oder **Songs ansehen**. Dort gibt es **Setlist spielen** und unter **Optionen** **Setlist als PDF exportieren**, aber kein Ändern. Ohne Setlist sagt das Fenster „Der Band-Admin hat noch keine Setlist angehängt.“" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "web"], text: "Auf einem breiten Bildschirm hat die Gig-Seite einen eigenen Tab **SETLIST** neben **ÜBERSICHT**, **RIDER & BÜHNE** und **GELD**. Er öffnet sich zum Lesen, mit **Setlist spielen** und, für Admins, **Ändern** neben dem Titel. **Ändern** öffnet den Editor gleich dort: Zieh, entferne und ergänze Songs und tippe dann auf **Speichern**. Ohne Änderungen führt **Fertig** zurück." }],
        },
      ],
    },
    {
      id: "export-a-setlist-pdf",
      title: "Eine Setlist als PDF exportieren",
      summary: "Mach aus einer Setlist ein PDF zum Drucken oder Verschicken.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["PDF", "Setlist drucken", "Setlist teilen", "herunterladen"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire auf **Setlists** und öffne eine Setlist. Oder öffne sie von einem Gig aus: **+ … weitere Songs** oder **Songs ansehen** unter der Vorschau oder, auf einem breiten Bildschirm, der Tab **SETLIST**.",
            "Tippe oben rechts auf **Optionen** (•••) und dann auf **Setlist als PDF exportieren**.",
            "Auf dem Handy wählst du im Teilen-Menü, wohin du es schickst. Im Web wird das PDF heruntergeladen.",
          ],
        },
        { type: "p", text: "Das PDF enthält den Bandnamen, den Namen der Setlist und jeden Song mit Künstler, Tonart, BPM, Dauer und Set. Von einem Gig aus stehen unter dem Namen der Setlist der Gig und sein Datum." },
        { type: "p", text: "Im Repertoire ist **Setlist als PDF exportieren** ausgegraut, solange die Setlist leer ist." },
      ],
    },
    {
      id: "delete-a-setlist",
      title: "Eine Setlist löschen",
      summary: "Entferne eine Setlist; die Songs bleiben in der Bibliothek.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Setlist entfernen", "Setlist löschen"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe im Repertoire auf **Setlists** und öffne die Setlist.",
            "Tippe oben rechts auf **Optionen** (•••), dann auf **Setlist löschen**.",
            "Die Setlist verschwindet aus der Liste, unten erscheint 10 Sekunden lang **Rückgängig**.",
            "Tippe auf **Rückgängig**, um sie zurückzuholen; danach wird sie gelöscht.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Gigs, die die Setlist nutzen, verlieren sie, sobald sie gelöscht ist. Die Songs bleiben in deiner Bibliothek. Eine Setlist, die an einem kommenden Gig hängt, fragt stattdessen zuerst und nennt die Gigs; dieses Löschen lässt sich nicht rückgängig machen.",
        },
      ],
    },
    {
      id: "music-notifications",
      title: "Mitteilungen zu Songs und Setlists",
      summary: "Wer was erfährt, wenn sich Songs, Setlists und Vorschläge ändern.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Push", "Mitteilung", "Setlist aktualisiert", "Song aktualisiert", "Benachrichtigung"],
      related: ["build-a-setlist", "edit-a-gig-setlist", "review-song-suggestions", "notifications-inbox"],
      body: [
        {
          type: "table",
          head: ["Änderung", "Wer es erfährt", "Wie"],
          rows: [
            ["Setlist eines Gigs gespeichert (Übersicht oder Gig-Formular)", "Die Besetzung des Gigs, außer wer gespeichert hat", "Eine Push-Mitteilung: „Setlist aktualisiert · <Gig>“ mit „2 Songs verschoben, 1 hinzugefügt“"],
            ["Eine Setlist im Repertoire gespeichert", "Die aktiven Mitglieder der Band, außer wer gespeichert hat", "Eine Push-Mitteilung: „Setlist aktualisiert · <Setlist>“ oder dass sie umbenannt wurde"],
            ["Ein Song bearbeitet (Formular oder Akkord-Editor)", "Die aktiven Mitglieder der Band, außer wer gespeichert hat", "Eine Push-Mitteilung: „Song aktualisiert · <Song>“ mit den geänderten Feldern"],
            ["Neue Songs in der Band: hinzugefügt, importiert oder vorgeschlagen und angenommen", "Die aktiven Mitglieder der Band, außer wer sie hinzugefügt oder vorgeschlagen hat", "Eine Push für alle, die zusammen dazukommen, ein paar Minuten nach dem letzten"],
            ["Ein Song oder eine Änderung vorgeschlagen", "Die aktiven Admins der Band", "Push"],
            ["Ein Vorschlag geprüft", "Das Mitglied, das ihn gemacht hat", "Push, mit der Begründung"],
            ["Setlist in Live umsortiert", "Die Besetzung des Gigs, außer wer die Songs verschoben hat", "Eine Push-Mitteilung: „Setlist aktualisiert · <Gig>“, wie beim Speichern in der Übersicht"],
          ],
        },
        { type: "p", text: "Die Texte erscheinen in der App-Sprache der jeweiligen Person." },
        {
          type: "p",
          text: "Ein geöffneter Gig lädt seine Setlist neu, sobald ein Admin sie ändert, sodass Mitglieder die neue Reihenfolge ohne Aktualisieren sehen.",
        },
      ],
    },
    {
      id: "music-what-members-can-do",
      title: "Was Admins, Mitglieder und Vertretungen mit Songs und Setlists dürfen",
      summary: "Eine Tabelle dazu, wer Repertoire, Setlists und den Song-Bildschirm lesen und wer sie ändern darf.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["Berechtigungen", "Rechte der Mitglieder", "nur Admins", "nur lesen", "Datenschutz"],
      related: ["repertoire-overview", "suggest-a-change-to-a-song", "stage-mode", "who-sees-what"],
      body: [
        {
          type: "table",
          head: ["Aktion", "Admin", "Mitglied"],
          rows: [
            ["Jeden Song, Songtext, Akkorde und Dateien lesen", "Ja", "Ja"],
            ["Einen Song zur Bibliothek hinzufügen", "Ja, als „wird gelernt“ oder bereit", "Schlägt ihn vor, als Vorschlag"],
            ["Einen Song bearbeiten, für die Band transponieren, Akkorde bearbeiten, löschen", "Ja", "Nein: schlägt eine Änderung vor"],
            ["Eine Songliste importieren", "Ja", "Nein"],
            ["Vorschläge prüfen", "Ja, alle der Band", "Sieht nur die eigenen"],
            ["Meine Notizen und meine Dateien", "Nur eigene", "Nur eigene"],
            ["Setlists lesen und als PDF exportieren", "Ja", "Ja"],
            ["Setlists erstellen, bearbeiten, umsortieren, löschen", "Ja", "Nein"],
            ["Live bei einem Gig öffnen, oder Proben bei einer Probe", "Ja, als Leader", "Ja, als Follower"],
            ["Den aktuellen Song der Band wechseln, auf der Bühne umsortieren, das Taktlicht der Band starten", "Ja", "Nein: blättert und startet das Taktlicht nur auf dem eigenen Handy"],
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Admins sehen die Notizen und Dateien der Mitglieder nicht. Mitglieder sehen nur ihre eigenen Vorschläge; Admins sehen alle.",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Eine Vertretung ist kein Bandmitglied: kein Repertoire und kein Song-Bildschirm. Ihre Vertretungs-Gigs zeigen Datum, Zeiten, Location, Rolle und die angebotene Gage und, sobald sie gebucht ist, die Setlist des Gigs und die Songs seiner Proben. Neben jeder Tonart steht, wie viele Halbtöne sie von der des Songs entfernt ist, wenn die Band ihn in einer anderen spielt." },
          ],
        },
      ],
    },

    // ───────────────────────────── Stage ─────────────────────────────
    {
      id: "stage-mode",
      title: "Der Song-Bildschirm",
      summary: "Ein schwarzer Bildschirm zum Spielen, auf einen Blick lesbar: Songtext oder Akkorde des aktuellen Songs, die Setlist und am Gig-Tag der Ablauf. Er funktioniert bei Gigs und bei Proben.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Bühne", "Gig-Tag", "live", "Ablauf", "Go live", "Auftrittsmodus", "Probe", "Live", "Probe live", "große Akkorde", "nur Songtext", "Vollbild", "Optionen", "zum üben schicken", "üben"],
      related: ["live-lock", "lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Den Song-Bildschirm öffnen",
          items: [
            "Öffne den Gig am Gig-Tag und tippe unten auf den großen Button **Live**, oder oben rechts auf **Live**, wenn unten etwas anderes steht. Vor diesem Tag heißt der Button oben **Üben**: Tippe auf **Optionen** (•••), dann auf **Live**.",
            "Oder tippe am Tag des Gigs auf Start auf der Karte **Als Nächstes** auf **Live**.",
            "Bei einer Probe heißt der Button **Proben**, ab einer halben Stunde vorher oder sobald jemand sie startet, und er öffnet denselben Bildschirm. Davor heißt er **Üben**: Für **Proben** tippe auf **Optionen** (•••).",
            "Zum Beenden tippe oben rechts auf das X (**Live beenden**) oder in **Optionen** auf **Live beenden** (bei einer Probe **Probe verlassen**).",
          ],
        },
        {
          type: "list",
          title: "Was du auf dem Bildschirm siehst",
          items: [
            "Der Bildschirm öffnet sich beim aktuellen Song. Ein Streifen oben zeigt, wer leitet, den Platz des Songs in der Setlist und seinen Titel, Tonart und BPM, dann **Weiter** mit dem Titel des nächsten Songs oder **Letzter Song**.",
            "Der Song füllt die Mitte, in der Ansicht, die du gewählt hast. Er folgt der Band, wenn der Song wechselt.",
            "Unten sitzen **Zurück**, **Weiter** und dazwischen eine Taste, die sich mit deiner Rolle ändert. Der Admin, der leitet, sieht **Play** (in der Probe danach **Pause**) oder **Du leitest** bei einem Song ohne BPM, immer mit **Stopp** daneben. Ein Mitglied sieht **Du folgst**, **Jetzt zurück** oder **Folgen**.",
            "In der Leiste sind zwei runde Tasten: **Optionen**, mit allem, was du nicht bei jedem Schlag brauchst, und X (**Live beenden** oder **Probe verlassen**).",
            "Auch seitliches Wischen über den Song geht zum nächsten oder vorigen Song; Pfeiltasten und Bild auf/ab ebenso, für Fußpedale zum Umblättern. Während der Song läuft oder pausiert, springt das Pedal des Leaders stattdessen mit der ganzen Band von Teil zu Teil. Um während eines laufenden Songs mit dem Pedal zu einem anderen zu gehen, halte es gedrückt: Ein einzelner Tritt tut das nie.",
          ],
        },
        {
          type: "list",
          title: "Die Setlist und der Ablauf",
          items: [
            "Tippe auf die Leiste, um die Setlist zu öffnen. Sie zeigt **Live · …** (bei einer Probe **Probe · …**) mit dem Datum, den Titel des Gigs, Location und Stadt.",
            "Der Ablauf: Load-in, Soundcheck, Show und Ende mit ihren Zeiten, im Format deiner Sprache („21:00“). Der nächste Punkt ist als **Als Nächstes · …** hervorgehoben; vergangene verblassen.",
            "Die **Setlist**: Jeder Song hat Nummer und Titel, darunter Artist und Tonart mit den Halbtönen, und rechts die Dauer. Der aktuelle Song ist hervorgehoben, beim nächsten steht **Als Nächstes**. Heute ausgelassene Songs sind durchgestrichen. Nur das Gerät der Regie hat **Play** in jeder Zeile (siehe [[stage-manager]]).",
            "Die Tasten unten sind dieselben wie beim Song, am selben Platz. **Taktlicht** und **Einzählen** sind in **Optionen**.",
            "Um zum Song zurückzugehen, tippe auf den Tab **Song** neben **Setlist**.",
            "Auf einem mindestens 1000 px breiten Bildschirm im Querformat und auf einem Dual-Screen-Gerät, aufgeklappt wie ein Buch, bleibt die Setlist stattdessen in einer Spalte neben dem Song. Tippe dort auf einen Song, um zu ihm zu gehen. Ein Handy im Querformat hat nur den Streifen.",
          ],
        },
        {
          type: "list",
          title: "In den Optionen",
          items: [
            "Die Ansicht des Songs: **Songtext**, **Text & Akkorde**, **Akkordchart**, **Noten** oder **Große Akkorde**. Es gibt nur die Ansichten, die der Song hat. Seine Seite hat dagegen **Songtext**, **Chart** und **Noten**, dazu **Akkorde**, um sie über den Worten zu sehen. **Große Akkorde** zeigt nur den Akkord für jetzt und den nächsten, sehr groß, bei einem Song mit Akkorden und BPM.",
            "**Textgröße**: − und + machen den Text des Songs kleiner oder größer.",
            "**Meine Tonart**: − und + verschieben die Akkorde um einen Halbton, nur für dich.",
            "**Mitlaufende Markierung**: Während die Band spielt, leuchten der Akkord für jetzt und die Zeile, die gerade gesungen wird. Am Anfang ist sie an; schalte sie aus, um sie auf diesem Gerät auszublenden (siehe [[follow-the-tempo]]).",
            "**Taktlicht** und **Einzählen**, unter **Für Proben** (siehe [[stage-click]] und [[count-in]]).",
            "**Song für alle stoppen**, sichtbar, solange ein Song oder das Einzählen läuft, für den, der leitet: stoppt mit einem Tipp, falls dir das Halten von **Stopp** schwerfällt.",
            "**Meine Notizen** zeigt deine privaten Notizen über der Version der Band.",
            "**Vollbild** nutzt den ganzen Bildschirm: Die Statusleiste des Handys verschwindet und, im Browser, dessen eigene Leisten, wo er es erlaubt. Die Leiste und die Tasten bleiben.",
            "**Live beenden** (bei einer Probe **Probe verlassen**) schließt den Song-Bildschirm.",
          ],
        },
        {
          type: "list",
          title: "Bei einer Probe",
          items: [
            "Derselbe Bildschirm, mit Titel und Datum der Probe in der Setlist.",
            "Die Setlist sind die Songs der Probe, in ihrer Reihenfolge. Ist keiner gewählt, steht dort „Für diese Probe sind noch keine Songs ausgewählt.“",
            "Texte, Akkorde, **Meine Tonart**, Textgröße, Taktlicht und **Meine Notizen** funktionieren wie beim Gig.",
            "Der Admin leitet, die Mitglieder folgen, über das Internet und über Bluetooth, wie bei einem Gig. Alle, die bei der Probe dabei sind, können ihn öffnen.",
            "Kein Ablaufplan (kein Load-in, Soundcheck, Show oder Ende) und kein **Song auslassen**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "Der Song-Bildschirm: die Leiste oben, der Song mit seinen Akkorden und unten Zurück, die mittlere Taste und Weiter." },
        { type: "shot", id: "music-rehearsal-live", caption: "Bei einer Probe: die Songs der Probe und die Akkorde des aktuellen Songs, ohne Ablauf." },
        {
          type: "list",
          title: "Der Probentimer",
          items: [
            "Der Admin tippt auf dem Song-Bildschirm auf **Probe starten**. Die Zeit läuft für die ganze Band: Mitglieder sehen sie, steuern sie aber nicht.",
            "**Timer pausieren** hält die Zeit an (eine Pause zählt nicht) und **Timer fortsetzen** macht weiter; der Song hat seine eigene **Pause**. **Beenden** fragt zuerst: **Weitermachen** oder **Jetzt beenden**.",
            "Am Ende sehen alle die **Probenübersicht**: die geprobte Zeit ohne Pausen und die gespielten Songs (jeder Song, der lief, während die Zeit lief, zählt einmal). Der Admin kann noch **Probe fortsetzen**.",
            "Die Session wird gespeichert: den Bildschirm schließen oder die App neu starten behält sie, und die Seite der Probe zeigt sie unter **PROBENSESSION**. Eine wiederkehrende Probe hat eine Session pro Datum.",
            "Ohne Internet läuft die Zeit des Admins weiter und wird gespeichert, sobald er wieder online ist. Auf einem Dual-Screen-Handy, wie ein Laptop gefaltet, zeigt der Bodenbildschirm die Zeit und für den Admin **Timer pausieren** / **Timer fortsetzen** und **Probe beenden** (mit Rückfrage: **Probe beenden?**, **Weitermachen** oder **Jetzt beenden**). Eine Karte über den Buttons nennt den nächsten Song. Nach der Probe öffnet **Übersicht** die Zusammenfassung wieder, die immer über dem Song-Bildschirm erscheint.",
          ],
        },
        {
          type: "list",
          title: "Probennotizen",
          items: [
            "Tippe bei der Probe auf **Markieren**, wenn etwas Arbeit braucht: Der laufende Song und die Minute werden gemerkt, und ihr spielt weiter.",
            "In der Pause (oder in der Übersicht) tippe auf **Zu schreiben** und bei jeder Markierung auf **Schreiben**: Wähle, woran ihr arbeitet (**Tempo**, **Tonart**, **Schluss**, **Solo**, **Durchgehen**, **Sitzt**, oder **Einen Teil wiederholen**, wenn der Song eine Akkordchart hat), schreib ein paar Worte dazu und wähle **Für wen**.",
            "Jede Notiz zu einem Song kann **Wo im Song** angeben: einen Teil und, wenn du willst, eine seiner Zeilen (**Zeile (optional)**).",
            "Auf dem Song-Bildschirm kannst du auch eine Zeile des Songtexts gedrückt halten und auf **Notiz für die Band** tippen: Die Notiz öffnet sich direkt mit diesem Song, Teil und dieser Zeile. Während du einen Song leitest, fragt das Halten einer Zeile stattdessen, ob die Band dorthin springen soll: Tippe auf **Notizen**, dann auf **Neue Notiz**.",
            "Admins schreiben für die ganze Band oder für jedes Mitglied; Mitglieder für die Band oder für sich selbst. Die ganze Band liest alle Notizen.",
            "Wer eine Notiz bekommt, tippt nach dem Üben auf **Als geübt markieren**; ein Admin tippt auf **Erledigt**, wenn die Band es kann (bei einer Notiz an Mitglieder auch die Person, die sie geschrieben hat).",
            "**Ändern** öffnet die Notiz; **Löschen** entfernt sie für die Band, mit **Notiz gelöscht** und **Rückgängig** für 10 Sekunden. Schließt du sie mit Änderungen, fragt die App zuerst „Änderungen speichern?“.",
            "Die Seite der Probe zeigt die Notizen unter **PROBENNOTIZEN**, nach Song. Notizen erscheinen sofort auf den anderen Handys in der Probe; ohne Internet warten sie auf dem Handy und gehen raus, sobald es wieder online ist. Auf einem Dual-Screen-Handy, wie ein Laptop gefaltet, hat der Bildschirm am Boden einen Notizblock: **Markieren**, ein Preset mit einem Tipp, oder **Schreiben…**.",
          ],
        },
        {
          type: "list",
          title: "Einen Song zum Üben schicken",
          items: [
            "Auf der Seite eines Songs öffnet ein Admin **Optionen** und tippt auf **Zum Üben schicken**: **Die ganze Band** oder nur einige, auf Wunsch mit ein paar Worten. Tippe auf **Senden**, und alle Ausgewählten bekommen eine Mitteilung, die den Song öffnet.",
            "Auch ein Mitglied findet dort **Zum Üben schicken** und wählt, für wen es ist. **Nur ich** legt den Song unter das eigene **Zum Üben**, und niemand sonst sieht es. **Die Band** schickt die Idee an die Admins.",
            "Admins finden die Idee im Repertoire unter **Vorschläge der Mitglieder**; dafür klingelt kein Telefon. Ein Tipp öffnet die fertig ausgefüllte Anfrage, mit der ganzen Band und den Worten des Mitglieds: **Senden** oder **Nicht jetzt**. In der Anfrage steht dann, von wem die Idee kam.",
            "Der Song bleibt bei ihnen unter **Zum Üben**, auf Start und im Repertoire. Auf seiner Seite sagt eine Zeile im Menü, wer darum bittet und worum es geht: Ein Tipp auf den Song blendet sie mit dem Rest des Menüs aus, ein weiterer holt sie zurück.",
            "**Als geübt markieren** nimmt ihn von der Liste. Öffne **Zum Üben schicken** noch einmal, um zu sehen, wer ihn geübt hat und wer **Noch nicht**; schickst du ihn erneut, beginnt es für die Ausgewählten von vorn.",
            "Es braucht weder Probe noch Setlist. Ohne Internet wartet es auf deinem Gerät und geht raus, sobald du wieder online bist.",
          ],
        },
        {
          type: "list",
          title: "Zum Üben, und die nächste Probe",
          items: [
            "Auf Start hat die Liste Du bist dran jeden Song mit offenen Notizen für dich oder die Band (**Zum Üben**), neueste Probe zuerst; sein Button öffnet die Seite des Songs. **Zum Üben** · **Alle ansehen** unter der Liste öffnet die Seite **Zum Üben** (auch aus dem Repertoire und der Seite des Songs), wo du bei einer Notiz für dich **Als geübt markieren** tippst. Auf einem Dual-Screen-Handy, wie ein Laptop gefaltet, stehen die Songs unter **Du bist dran** auf dem Schreibtisch.",
            "Tippe auf der Seite **Zum Üben** bei einem Song auf das durchgestrichene Auge (**Auf der Startseite ausblenden**). Er wartet unter **Ausgeblendet**; **Auf der Startseite zeigen** holt ihn zurück. Nur du siehst das, auf all deinen Geräten, und eine neue Notiz zum Song zeigt ihn wieder auf der Startseite.",
            "Die Seite des Songs zeigt **Aus den Proben** über dem Song, unter der Notiz der Band. Eine **Tempo**- oder **Tonart**-Notiz mit dem Wert (zum Beispiel „Tempo: 96“ oder „Tonart: Bb“) bekommt einen Button: Admins **Im Song setzen: …** (dann steht dort **Gespeichert: …** und der Song zeigt den neuen Wert sofort), Mitglieder **Der Band vorschlagen**.",
            "Auf der Seite der nächsten Probe stehen die offenen Notizen aus früheren Proben direkt unter ihrem Song. Admins tippen **Erledigt**, wenn die Band es kann, und die Notiz ist für alle geschlossen. In der Probe öffnet ein Abzeichen am Song dieselben Notizen, unter **Vom letzten Mal**.",
            "Wenn ein Admin eine Probe anlegt, bietet **Aus offenen Probennotizen** die Songs mit offenen Notizen an: ein Tipp pro Song fügt ihn hinzu. Eine neue Probenumfrage wählt sie schon vor; entferne die, die du nicht brauchst.",
            "Wenn eine Probe endet, bekommt jeder mit Songs zum Üben eine einzige Push-Mitteilung mit ihnen („Zum Üben: …“), in seiner Sprache; wer sie beendet hat, sieht stattdessen die Zusammenfassung. **Push-Mitteilungen** unter **Band** › **Du & Einstellungen** › **Mitteilungen** schaltet das aus.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Den Song-Bildschirm gibt es für kommende Gigs der Band (**Live**) und kommende Proben (**Proben**); nicht für Angebote, vergangene Termine oder persönliche Gigs.",
            "Der Bildschirm bleibt an, solange er offen ist.",
            "Eine Setlist ohne Songtexte und ohne Akkordcharts hat keinen Song, auf dem sich der Bildschirm öffnen könnte: Er zeigt den Ablauf und die Setlist, mit **Vollbild** und X (**Live beenden** oder **Probe verlassen**) oben rechts. **Vollbild beenden** oder Zurück verlässt das Vollbild.",
            "Ohne Setlist steht dort „Diesem Gig ist keine Setlist zugeordnet.“",
            "In den Apps für Handy und Tablet bleiben die Setlists deiner nächsten 7 Tage auf dem Gerät, sodass du ohne Empfang spielen kannst. Siehe [[live-mode-offline]].",
            "Im Web wird nichts von selbst heruntergeladen, aber ein Gig, den du online geöffnet hast, bleibt gespeichert: der Song-Bildschirm öffnet sich ohne Empfang aus dieser Kopie. Noten über 5 MB warten, bis du auf der Seite des Gigs auf **Für offline laden** tippst.",
            "Ohne Internet und ohne Kopie auf dem Gerät steht dort „Offline: Die Setlist konnte nicht geladen werden.“ mit **Erneut versuchen**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Leitet: startet jeden Song mit **Abspielen**, wechselt den aktuellen Song der Band, ordnet die Setlist durch Halten und Ziehen neu, lässt einen Song für heute aus und startet das Taktlicht der Band. Siehe [[lead-stage-mode]]." },
            { role: "member", text: "Folgt dem Leader, schaut kurz auf einen anderen Song oder bleibt auf eigene Faust. Siehe [[follow-in-stage-mode]]." },
            { role: "deputy", text: "Kein Song-Bildschirm für Vertretungen: Sobald sie gebucht sind, lesen sie nur die Setlist dieses Gigs und die Songs seiner Proben." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "Die Setlist in Live am Gig-Tag, mit der Tonart der Songs und Zurück / Weiter." },
      ],
    },
    {
      "id": "live-lock",
      "title": "Die Sperre in Live",
      "summary": "Nach einer Minute ohne Berührung sperrt Live: Die Musik bleibt offen; Geld, Chats und der Rest der App verlangen das Entsperren des Geräts.",
      "roles": [
        "admin",
        "member"
      ],
      "kind": "reference",
      "keywords": [
        "Sperre",
        "gesperrt",
        "entsperren",
        "BandWith ist gesperrt",
        "Geführter Zugriff",
        "Notenständer",
        "Datenschutz",
        "Alle Songs"
      ],
      "related": [
        "stage-mode",
        "live-mode-offline"
      ],
      "body": [
        {
          "type": "p",
          "text": "Live hält den Bildschirm an, deshalb bleibt ein Handy oder Tablet auf dem Notenständer offen. Darum sperrt BandWith selbst alles, was über Live hinausgeht."
        },
        {
          "type": "list",
          "title": "Was gesperrt wird, und wann",
          "items": [
            "Ist Live oder eine Probe auf dem Bildschirm, sperrt eine Minute ohne Berührung. **Gesperrt** erscheint. Die Musik stoppt nie, Song und Stelle bleiben.",
            "Geld, Chats, Gigs, Einstellungen und alle anderen Seiten verlangen das Entsperren. Ebenso Mitteilungen, Links, Dateien hinzufügen oder entfernen und **Der Band vorschlagen**.",
            "Auf Handys und Tablets mit Code, Fingerabdruck oder Gesicht. Ein Gerät ohne etwas zum Entsperren, ein Computer und die Webversion sperren nicht."
          ]
        },
        {
          "type": "list",
          "title": "Was offen bleibt",
          "items": [
            "Live: Play und Stop, voriger und nächster Song, die Setlist, Überspringen und Umstellen, die Textgröße. Deine Notizen zum Song kannst du lesen; eine zu schreiben oder zu ändern verlangt das Entsperren. Zählt die Band ein, spielt sie oder geht zum nächsten Song, kommt Live von selbst zurück.",
            "**Alle Songs**, unten in der Setlist: das Repertoire der Band, zum Lesen und Spielen. Dort wird nichts bearbeitet, und deine Notizen, Dateien und **Meine Songs** sind nicht zu sehen.",
            "Was die Leitung an alle schickt, kommt weiter an."
          ]
        },
        {
          "type": "steps",
          "title": "Entsperren",
          "items": [
            "Verlange etwas außerhalb von Live, tippe zum Beispiel auf **Live beenden**. **BandWith ist gesperrt** erscheint.",
            "Tippe auf **Entsperren** und nimm Face ID, Touch ID, deinen Fingerabdruck oder den Gerätecode. Was du verlangt hast, öffnet sich.",
            "Oder tippe auf **Zurück zu Live**. Ohne Berührung geht es nach 30 Sekunden von selbst zurück."
          ]
        },
        {
          "type": "p",
          "text": "Die App zu schließen oder das Gerät neu zu starten hebt die Sperre nicht auf. Live kommt von selbst zurück, solange dieser Abend noch läuft. Ist der Gig oder die Probe vorbei, gelöscht oder abgesagt, oder hat sechs Stunden niemand das Gerät berührt, bietet **BandWith ist gesperrt** nur **Entsperren** an, und dann die Startseite."
        },
        {
          "type": "list",
          "title": "Den Rest des Geräts gesperrt halten",
          "items": [
            "iPhone und iPad, Geführter Zugriff: Öffne Einstellungen, dann Bedienungshilfen, dann Geführter Zugriff. Schalte ihn ein. Tippe auf Codeeinstellungen und lege einen Code fest. Du kannst Face ID hinzufügen. Öffne BandWith, drücke dreimal die Seitentaste und tippe auf Starten. Mit Home-Taste nimmst du diese, auf einem Tablet die obere Taste. Zum Verlassen drücke sie wieder dreimal und gib diesen Code ein.",
            "Android, App-Fixierung: Öffne die Einstellungen, suche „App-Fixierung“ und schalte sie ein. Wenn vor dem Lösen die PIN verlangt werden kann, schalte das auch ein. Öffne BandWith, dann die letzten Apps. Tippe auf das BandWith-Symbol, dann auf Fixieren. Zum Verlassen nach oben wischen und halten oder Zurück und Übersicht zusammen gedrückt halten. Dann deinen Code eingeben. Die Namen sind je nach Gerät etwas anders."
          ]
        },
        {
          "type": "note",
          "tone": "warning",
          "text": "BandWith kann nur seine eigenen Seiten sperren. Es kann weder die Home-Geste noch andere Apps oder die Mitteilungsleiste sperren, und es kann die App-Sperre des Geräts weder einschalten noch erkennen. Ohne diese Sperre kann, wer das Gerät in der Hand hat, BandWith verlassen."
        }
      ]
    },
    {
      id: "lead-stage-mode",
      title: "Die Band leiten",
      summary: "Als Admin startest du jeden Song mit Play, führst die Band zu einem anderen Song, änderst die Reihenfolge und lässt heute einen Song aus.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Leader", "Play", "nächster Song", "live umsortieren", "ziehen", "streichen", "Song überspringen", "Song heute weglassen", "Band folgt", "Live-Sync", "hierher synchronisieren", "rückgängig"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne **Live** beim Gig (bei einer Probe **Proben**). Der Bildschirm öffnet sich auf dem ersten Song, oder auf dem Song, bei dem du warst, wenn du ihn heute Abend geschlossen hast: **Von vorn beginnen** bringt die Band zum ersten zurück. Deine mittlere Taste unten zeigt **Play**.",
            "Tippe auf **Weiter** oder **Zurück** oder wisch seitlich über den Song, um die Band zum nächsten oder vorigen Song zu bringen. Nach einem Wischen erscheint 3 Sekunden lang **Band zu … bewegt · Rückgängig**. Während ein Song läuft, bewegt ein Wischen die Band nicht. Während ein Song läuft, halte die Taste eine halbe Sekunde gedrückt, um zu wechseln: Ein kurzes Tippen zeigt nur **Zum Songwechsel gedrückt halten**.",
            "Tippe auf **Play**, um den Song zu starten: Jedes Handy zählt ein und folgt dann dem Song ab Takt 1. Um ihn für alle zu stoppen, hältst du **Stopp** neben der mittleren Taste gedrückt; beim Einzählen genügt ein Tipp (siehe [[count-in]] und [[follow-the-tempo]]).",
            "In der Probe wird die mittlere Taste zu **Pause**, während der Song läuft. Sie hält den Song für alle an, auch das Audio der Regie, und lässt die Zeile leuchten: Mitglieder lesen **Pausiert**. **Fortsetzen** zählt die Band ein und macht am Anfang dieses Takts weiter, der unter der Taste steht („Refrain · Takt 2“); **Von vorn** beginnt wieder bei Takt 1. Um an einer anderen Stelle weiterzumachen, halte diese Zeile gedrückt und tippe auf **Ja, von hier**. Ein Teil auf **Wiederholen** wiederholt sich nach **Fortsetzen** weiter. Ein anderer Song oder das Schließen des Bildschirms vergisst die Pause. Beim Gig gibt es nur **Stopp**.",
            "Um zu einem beliebigen Song zu springen, tippe auf die Leiste oben, um die Setlist zu öffnen, und tippe auf den Song (**Zu … wechseln**).",
            "Um die Reihenfolge zu ändern, halte einen Song in der Setlist, bis er sich anhebt, zieh ihn an seinen neuen Platz und lass los. Ein schnelles Wischen scrollt weiterhin die Liste, und ein Tippen macht den Song weiterhin zum aktuellen.",
            "Um heute einen Song auszulassen, tippe über der Setlist auf **Song auslassen** und dann neben dem Song auf **Überspringen**. Der Titel wird durchgestrichen, und **Zurück** / **Weiter** überspringen ihn. **Zurückholen** daneben holt ihn zurück. Nach beidem bleibt **Rückgängig** 8 Sekunden auf dem Bildschirm.",
          ],
        },
        {
          type: "table",
          head: ["Status in der Setlist", "Bedeutung"],
          rows: [
            ["**Live**", "Du leitest: über das Internet oder, ohne Internet, per Bluetooth (Apps für Handy und Tablet)."],
            ["**Offline**", "Kein Internet und kein Bluetooth: Gerade erreicht nichts die Band."],
            ["**Speichern…**, **Gespeichert**, **Nicht gespeichert**", "Nach dem Ziehen: Die neue Reihenfolge wird kurz nach deiner letzten Bewegung gespeichert. **Gespeichert** erscheint kurz, dann kehrt der Status zurück."],
          ],
        },
        {
          type: "list",
          items: [
            "Ein Song ohne BPM kann nicht eingezählt werden: Die Taste zeigt **Du leitest**, und die Band folgt dir trotzdem von Song zu Song.",
            "Ohne Internet sagt eine Zeile auf dem Bildschirm, wer per Bluetooth mit dir verbunden ist: **1 Handy mit dir verbunden**, **3 Handys mit dir verbunden** oder **Noch kein Handy verbunden: Bitte die Band dazuzukommen**. Solange das Internet läuft, erscheint diese Zeile nicht.",
            "Mitglieder, die später dazukommen, springen auf den aktuellen Song.",
            "Eine neue Reihenfolge gilt für alle, auch für Mitglieder, die auf eigene Faust unterwegs sind, und wird in der Setlist des Gigs gespeichert. Der Gig hinter dem Bildschirm zeigt sie sofort.",
            "Beim Schließen des Song-Bildschirms wird eine Verschiebung gespeichert, die noch auf das Speichern wartet.",
            "Das Schließen des Bildschirms beendet auch ein Einzählen, das Taktlicht und einen Song, den du mit **Play** gestartet hast, auf jedem Handy, über das Internet und per Bluetooth.",
            "Leiten mehrere Admins gleichzeitig, gewinnt die neueste Bewegung.",
            "Ein Song wird nur für heute ausgelassen: Die Setlist des Gigs behält ihn. Mitglieder, die dir folgen, sehen ihn durchgestrichen und überspringen ihn auch, über Internet oder Bluetooth. Dein Telefon merkt es sich für diesen Gig, wenn du Live schließt und wieder öffnest.",
          ],
        },
        { type: "note", tone: "tip", text: "Lass dein Handy entsperrt: BandWith hält den Bildschirm an, und ein gesperrtes Handy des Leaders stoppt die Synchronisierung der Band." },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Dem Leader folgen",
      summary: "Lass als Mitglied das Handy des Admins deine Songs weiterschalten, schau kurz auf einen anderen Song oder bleib auf eigene Faust.",
      roles: ["member"],
      kind: "task",
      keywords: ["folgen", "du folgst", "jetzt zurück", "hier bleiben", "Vorschau", "auf eigene Faust", "Sync", "gleicher Song"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne **Live** beim Gig (bei einer Probe **Proben**). Du folgst dem Leader: Der Button unten in der Mitte sagt **Du folgst**. Solange der Leader nicht da ist, steht dort **Warte auf den Leader**.",
            "Dein aktueller Song, Songtext und Akkorde wechseln, wenn der Admin weitergeht. Während die Band spielt, läuft die Markierung mit der Musik mit.",
            "Um auf einen anderen Song zu schauen, tippe auf **Zurück** oder **Weiter**, wisch seitlich über den Song oder tippe auf die Leiste und wähle einen Song. Die Leiste zeigt **Vorschau** und die Taste **Jetzt zurück**, darunter die verbleibenden Sekunden.",
            "Nach 8 Sekunden geht dein Bildschirm von selbst zum Song des Leaders zurück. Jede Berührung startet die 8 Sekunden neu. Tippe auf **Jetzt zurück**, um sofort zurückzugehen.",
            "Um auf eigene Faust zu bleiben, tippe während der Vorschau in der Leiste auf **Hier bleiben** oder jederzeit auf **Du folgst**. Die Leiste zeigt **Auf eigene Faust**, und nichts bewegt deinen Bildschirm. Tippe auf **Folgen**, um zur Band zurückzukehren.",
          ],
        },
        {
          type: "list",
          items: [
            "Auf einen anderen Song zu schauen ändert nur deinen Bildschirm. Mitglieder können den Song anderer nicht wechseln und die Reihenfolge nicht ändern.",
            "In der Setlist (tippe auf die Leiste) zeigt der Button neben **Setlist** **Warte auf den Leader**, bis das Handy des Admins gefunden ist, dann **Mit dem Leader**. Auf eigene Faust zeigt er **Leader folgen**: Tippe darauf, um wieder zu folgen.",
            "Ohne Internet sagt eine Zeile auf dem Bildschirm, wie du mit dem Leader verbunden bist: **Mit dem Handy des Leaders verbunden** heißt, du folgst ihm per Bluetooth, **Nicht verbunden: Bitte den Leader dazuzukommen** heißt, dein Handy hat ihn noch nicht gefunden. Solange das Internet läuft, erscheint diese Zeile nicht.",
            "**Offline** heißt, dass gerade nichts dein Handy erreichen kann.",
            "Steht dort **Die App des Leaders ist veraltet: bitte um ein Update**, folgst du trotzdem: Der Leader braucht nur die neueste Version von BandWith.",
            "Steht dort **Die Band hat geändert, wer leiten darf: geh einmal online, um dem Leader zu folgen.**, geh einmal online (WLAN oder mobile Daten), während der Song-Bildschirm offen ist: Dein Handy holt sich die Änderung und folgt dem Leader wieder.",
            "Steht dort **Leader noch nicht bestätigt: geh einmal online, um ihn zu prüfen.**, folgst du, aber dein Handy kann noch nicht prüfen, ob der Leader Admin der Band ist: geh einmal online (WLAN oder mobile Daten), während der Song-Bildschirm offen ist. Bis dahin erreicht dich das Einzählen ohne Internet nicht.",
            "Steht dort **Leader noch nicht bestätigt: bitte den Leader, einmal online zu gehen.**, folgst du, aber das Handy des Leaders war seit dem neuen Schutz nicht online: der Leader geht einmal online, während der Song-Bildschirm offen ist. Bis dahin erreicht dich das Einzählen ohne Internet nicht.",
            "Leitest du und dort steht **Handys mit der neuesten App können dich noch nicht bestätigen: Geh einmal online, während dieser Bildschirm offen ist.**, können dir ohne Internet nur Handys mit älteren BandWith-Versionen folgen: geh einmal online (WLAN oder mobile Daten), während dieser Bildschirm offen ist, dann können die Handys der Band prüfen, dass du es bist.",
            "Leitest du und dort steht **Du bist kein Admin dieser Band mehr: Ein anderer Admin muss leiten.**, hat sich deine Rolle in der Band geändert: Handys mit der neuesten BandWith-Version folgen dir nicht. Bitte einen Admin, den Song-Bildschirm zu öffnen und zu leiten.",
            "Ältere App-Versionen: Ändert sich die Rolle eines Admins (wird Mitglied oder verlässt die Band), wartet ein Gig, dessen Leader schon geprüft wurden, bis ein Admin mit der neuesten Version ihn einmal online öffnet. Bis dahin zeigen Handys mit der neuesten Version für diesen Gig **Die Band hat geändert, wer leiten darf: geh einmal online, um dem Leader zu folgen.** und folgen ohne Internet niemandem. Gigs, die noch niemand mit der neuesten Version geleitet hat, ändern sich nicht.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Das Taktlicht nutzen",
      summary: "Ein visuelles Metronom am Bildschirmrand, im Takt auf allen Handys der Band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Metronom", "Taktlicht", "Klick", "Einzählen", "Tempo", "BPM", "Beat"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Tippe auf dem Song-Bildschirm auf **Optionen**. Tippe unter **Für Proben** auf **Taktlicht** (**Taktlicht starten**). Das Mitglied hat es auch in der Leiste unten, bei einem Song mit Tempo: die Taste mit dem Tempo.",
            "Bei jedem Schlag leuchtet der Bildschirmrand auf, beim ersten Schlag des Takts heller.",
            "Tippe noch einmal auf **Taktlicht** (**Taktlicht stoppen**), um es anzuhalten. In der Setlist (tippe auf die Leiste) steht es ebenfalls in **Optionen**, mit dem BPM des Songs.",
          ],
        },
        {
          type: "table",
          head: ["Wer ihn startet", "Was passiert"],
          rows: [
            ["Admin", "Das Taktlicht läuft auf jedem Handy der Band, im Takt mit dem Handy des Leaders."],
            ["Mitglied", "Das Taktlicht läuft nur auf deinem Handy."],
            ["Mitglied, während das Taktlicht des Leaders läuft", "Der Button blendet es auf deinem Handy aus oder ein (**Taktlicht auf diesem Gerät ausblenden**, **Taktlicht zeigen**)."],
          ],
        },
        {
          type: "list",
          items: [
            "Das Taktlicht ist nur visuell: Es gibt keinen Ton. Es blockiert keine Taps auf dem Bildschirm.",
            "Die Schläge pro Takt kommen aus der **Taktart** des Songs, sonst aus seinem Akkordchart, sonst 4/4. In 6/8 und 12/8 leuchtet er auf den punktierten Schlägen. Zum Einzählen der Band siehe [[count-in]].",
            "Ein Song ohne BPM kann das Beat-Licht nicht starten (**Kein BPM für diesen Song**). Trage das BPM im Editor des Songs ein, in **Details**.",
            "Wechselst du zu einem anderen Song, wird das Taktlicht des vorigen ausgeblendet.",
            "Schließt der Leader den Bildschirm, stoppt das Taktlicht der Band auf jedem Handy, über das Internet und per Bluetooth.",
            "Die Handys bleiben auf etwa 20–40 ms genau im Takt: richtig zum Einzählen und als Tempo-Referenz, nicht als In-Ear-Klick.",
            "Ohne Internet erreicht das Taktlicht des Leaders trotzdem die Handys, die per Bluetooth mit seinem verbunden sind, in den Apps für Handy und Tablet. Auf dem Bildschirm steht dann in einer Zeile **Mit dem Handy des Leaders verbunden**. Bleibt der Leader länger als 10 Sekunden außer Reichweite, stoppt das Taktlicht auf deinem Handy. Es läuft im Takt weiter, sobald der Leader wieder in Reichweite ist. Im Web braucht das Taktlicht der Band Internet. Siehe [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Einen Song fürs Einzählen einrichten",
      summary: "Gib dem Song Taktart und Tempo, die Datei, zu der die Band spielt, die Länge des Einzählens und die Schläge vor Takt 1.",
      roles: ["admin"],
      kind: "task",
      keywords: ["Taktart", "Metrum", "6/8", "7/8", "Einzählen", "Auftakt", "Upbeat", "Playback", "Backing Track", "Sequenz", "Count-in"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Auf der Seite des Songs tippe auf **Optionen** (•••) und dort auf **Song ändern**. Unter **Details** stell **BPM** ein (**Tap** nimmt es von dir) und die **Taktart**: 4/4, 3/4, 6/8 oder eine der anderen: 2/4, 5/4, 9/8, 12/8, 5/8 und 7/8.",
            "Spielt ihr auf der Bühne zu einer Datei? Bei **Track** tippe auf **Playback hinzufügen**: es liegt neben der Aufnahme, die zum Üben bleibt. Mit **Dazu spielen** an startet **Abspielen** das Playback. Oder tippe auf **Zur Aufnahme spielen**.",
            "Tippe auf **Text mitlaufen lassen**: **Track** öffnet sich, dort prüfst du Tempo und Takt 1, die Teile und wo jede Zeile einsetzt. Ein Song ohne Datei hat seine Takte in seinem Tempo.",
            "Unter **Einzählen** wähle **1 Takt** oder **2 Takte**, oder **Schon im Playback**, wenn das Playback selbst einzählt. Zwei Takte passen zu langsamen Songs: der erste zählt halbe Zeit.",
            "Tippe oben auf **Speichern**: alles hier wird mit dem Song gespeichert.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Ist keine Taktart gewählt, nutzt der Song die seines Akkordcharts (der Editor zeigt **Aus dem Akkordchart.**), sonst 4/4.",
            "Taktlicht und Einzählen folgen der Taktart: 6/8, 9/8 und 12/8 werden in punktierten Schlägen gezählt, so wie Musiker sie zählen.",
            "Das **BPM** ist der Schlag, den du zählst: Viertel in 4/4, 3/4, 5/8 oder 7/8, die punktierten Schläge in 6/8, 9/8 und 12/8. Bei Achtel-Taktarten sagt der Editor das unter der Taktart. Ein Song, der den 6/8 aus seinem Akkordchart nimmt, ohne hier gewählte Taktart, behält sein BPM auf jeder Achtel.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Legt für die Band Track, Taktart und Einzählen fest." },
            { role: "member", text: "Sieht das Ergebnis auf dem Bildschirm. Kann es nicht ändern." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "Der Editor des Songs, Details: Track mit Playback, Text mitlaufen lassen und dem Einzählen." },
      ],
    },
    {
      id: "count-in",
      title: "Die Band einzählen",
      summary: "Der Leader tippt Play und jedes Handy zählt 1 2 3 4 im Songtempo. Die Band setzt nach der 4 ein.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Einzählen", "Countdown", "Anzählen", "1 2 3 4", "zusammen anfangen", "Eins", "Vibration", "Metronom", "Count-in"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Das Einzählen leiten",
          items: [
            "Geh auf dem Song-Bildschirm zum Song.",
            "Tippe auf **Play**, die mittlere Taste unten. Unter dem Songtitel liest du das Tempo des Einzählens, zum Beispiel „Einzählen · 100 BPM“.",
            "Nach 1,5 Sekunden zählt jedes Handy auf dem Song-Bildschirm im Songtempo, in der Leiste unten: die Zahl nimmt den Platz des mittleren Buttons ein. Nichts verdeckt den Song, und seine erste Zeile leuchtet schon.",
            "Die Band setzt nach der letzten Zahl ein: auf der Eins gibt es nichts mehr zu lesen. Auf dem letzten Schlag zeigt der Bildschirm **Erster Akkord** mit dem Akkord zum Beginnen. Danach folgt jeder Bildschirm dem Song ab Takt 1.",
            "Um ihn vor dem Ende zu stoppen, tippe auf **Stopp** neben der mittleren Taste: Beim Einzählen genügt ein Tipp. Er stoppt auf jedem Handy.",
          ],
        },
        {
          type: "table",
          head: ["Taktart", "Was du siehst"],
          rows: [
            ["4/4", "1 2 3 4"],
            ["3/4", "1 2 3"],
            ["2/4", "1 2"],
            ["5/4", "1 2 3 4 5"],
            ["6/8, 12/8", "Die punktierten Schläge: 1 2 im 6/8, 1 2 3 4 im 12/8."],
            ["5/8, 7/8", "Die Schläge gruppiert wie im Akkordchart. Im 7/8 als 2+2+3: 1 2 3, die letzte länger."],
          ],
        },
        {
          type: "list",
          title: "Wie gezählt wird",
          items: [
            "Mit **2 Takte** im Song zählt der erste Takt im halben Tempo und der zweite im Tempo.",
            "Zählt jemand aus der Band laut, öffnet der Leader die Optionen zum Einzählen und wählt unter **Wer einzählt** **Jemand aus der Band**. Dann drückt er **Play** auf der Eins: der Song startet sofort auf jedem Handy, ohne Zahlen. **Die App** bringt 1 2 3 4 zurück. Über der Leiste steht **Auf die Eins drücken**.",
            "Wenn das Einzählen endet, startet der Song auf jedem Handy ab Takt 1 (nach **Fortsetzen** ab dem Takt, in dem er pausiert wurde), und die Markierung läuft mit der Band mit (siehe [[follow-the-tempo]]). Läuft das Taktlicht, läuft es im Takt weiter. Das Einzählen startet das Taktlicht nie von selbst.",
          ],
        },
        {
          type: "list",
          title: "Auf deinem eigenen Handy (optional)",
          items: [
            "Tippe auf dem Song-Bildschirm auf **Optionen** und dann unter **Für Proben** auf **Einzählen**, um die Optionen zu öffnen. In der Setlist (tippe auf die Leiste) ist **Einzählen** ebenfalls in **Optionen**. Die Optionen werden auf diesem Gerät gemerkt.",
            "**Einzähler anzeigen**: ausschalten, um dem Einzählen zuzuhören oder dem Drummer zuzusehen.",
            "**Bei jedem Schlag vibrieren**: stärker auf dem ersten Schlag des Takts, für alle, die nicht auf den Bildschirm schauen können.",
            "**Ton im Kopfhörer**: **Aus** oder **Klick**. Der Klick kommt nur im Kopfhörer oder In-Ear. Um ihn laut zu hören, schalte **Auch über den Lautsprecher des Telefons** ein; im Browser braucht es diesen Schalter, um ihn zu hören.",
          ],
        },
        {
          type: "list",
          title: "Playbacks und Songs ohne BPM",
          items: [
            "Ein Song über einem Playback wird wie jeder andere eingezählt: **Play** ist da, und das Playback startet passend zu Takt 1 der Band. Bei **Schon im Playback** fügt die App keine eigenen Klicks hinzu.",
            "Während die Regie das Audio der Songs abspielt, ist **Play** weiterhin da: Die Datei der Regie startet mit der Band, nach dem Einzählen.",
            "Ein Song ohne BPM lässt sich nicht einzählen: Der Button der Leitung sagt **Du leitest**. Trage das BPM im Editor des Songs ein, in **Details**.",
          ],
        },
        {
          type: "list",
          title: "Ohne Internet",
          items: [
            "In den Apps für Handy und Tablet läuft das Einzählen auch über Bluetooth: jedes mit dem des Leaders verbundene Handy zeigt dieselbe Zahl auf demselben Schlag. **Stopp** beendet es überall.",
            "Jedes Handy braucht eingeschaltetes Bluetooth und muss den Gig vorher einmal mit Internet geöffnet haben: siehe [[stage-bluetooth-sync]]. Im Browser braucht das Einzählen Internet.",
            "Ein Handy, das sich mitten im Einzählen verbindet, steigt auf dem richtigen Schlag ein, nie von vorn. Verbindet es sich zu spät, zeigt es nichts.",
            "Gerät der Leader beim Einzählen außer Reichweite, läuft es allein zu Ende und der Song beginnt. Ein Einzählen, das nach 10 Sekunden außer Reichweite noch da ist, verschwindet.",
            "Jedes Handy braucht die neueste Version von BandWith. Ein Handy mit älterer Version folgt über Bluetooth weiter den Songs und dem Taktlicht, zeigt ohne Internet aber kein Einzählen; hat der Leader die ältere Version, zeigt es keines.",
            "Verliert der Leader mitten im Einzählen das Internet, erreicht **Stopp** ein Mitglied, das noch online ist, nicht: dieses Handy zählt zu Ende.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Ein Handy, das die Nachricht spät bekommt, steigt auf dem richtigen Schlag ins Einzählen ein.",
            "Ein Wechsel zu einem anderen Song oder das Schließen des Bildschirms beendet ein noch laufendes Einzählen auf jedem Handy.",
            "Die Handys bleiben auf etwa 20–40 ms genau im Takt.",
            "Wer die Zahlen nicht will, schaltet **Einzähler anzeigen** in den Optionen zum Einzählen aus.",
            "Ein Handy, das beim Start des Einzählens die Setlist zeigt, wechselt von selbst zum Song, wenn es Text oder ein Akkordschema zu lesen gibt. Wer für sich unterwegs ist, bleibt, wo er ist, und die Regie behält die Setlist.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Startet und stoppt das Einzählen für die ganze Band und legt fest, wer einzählt: die App oder jemand aus der Band." },
            { role: "member", text: "Sieht es auf dem Handy, kann dort die Zahlen ausschalten und wählt Vibration oder Klick im Kopfhörer für das eigene Gerät." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "Das Einzählen auf jedem Handy: der Song mit leuchtender erster Zeile, die Zahl in der Leiste unten und daneben **Stopp** des Leaders." },
      ],
    },
    {
      id: "follow-the-tempo",
      title: "Dem Tempo folgen",
      summary: "Während die Band spielt, bewegen sich Akkordchart oder Songtext auf jedem Handy mit dem Song, im Takt mit dem Handy des Leaders.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Tempo folgen", "mitlaufende Markierung", "hierher synchronisieren", "automatisch scrollen", "Abspielposition", "aktueller Takt", "nächster Teil", "Songtext scrollen", "wiederholen", "Vamp", "Fermate", "Autoscroll"],
      related: ["count-in", "song-live-settings", "stage-click", "stage-mode"],
      body: [
        {
          type: "steps",
          title: "Wie es startet",
          items: [
            "Der Leader tippt auf **Play**. Die Band wird eingezählt, und der Song startet auf jedem Handy ab Takt 1 (siehe [[count-in]]).",
            "Dein Bildschirm bewegt sich von selbst mit der Band: **Mitlaufende Markierung** ist am Anfang an.",
            "Um sie auf diesem Gerät auszublenden, tippe auf **Optionen** und schalte **Mitlaufende Markierung** aus. Die Wahl wird auf diesem Gerät gemerkt.",
          ],
        },
        {
          type: "table",
          head: ["Ansicht", "Was sich bewegt"],
          rows: [
            ["**Akkordchart**", "Der Akkord für jetzt leuchtet auf seinem Schlag auf, und sein Takt bleibt leicht hervorgehoben; das Chart scrollt, damit er sichtbar bleibt. Bei einem Song ohne Chart Takt für Takt leuchtet der aktuelle Teil."],
            ["**Text & Akkorde**, **Songtext**", "Die Zeile, die gerade gesungen wird, ist eingefärbt, und der Text scrollt, damit sie sichtbar bleibt. Bis ein Admin die Zeilen synchronisiert, sind sie auf die Länge des Songs verteilt, eine Zeile kann also etwas früh oder spät aufleuchten."],
            ["**Große Akkorde**", "Nur der Akkord für jetzt und der nächste, sehr groß."],
            ["Breite Bildschirme", "Neben oder über dem Song: der Akkord für jetzt und der nächste in groß, und wo die Band ist, zum Beispiel „Strophe 1 · Takt 7“."],
          ],
        },
        {
          type: "steps",
          title: "Leiten",
          items: [
            "Tippe auf **Play**: Nach dem Einzählen beginnt Takt 1 auf jedem Handy im selben Moment.",
            "Spielt die Band einen Teil länger oder kürzer, halte den Takt, die Zeile oder den Teil gedrückt, wo ihr seid, und tippe dann auf **Band hierher synchronisieren**: Alle springen dorthin, auf den nächstgelegenen Schlag. Ein einfaches Tippen bewegt niemanden, eine versehentliche Berührung kann die Band also nicht verschieben.",
            "Um den aktuellen Teil zu wiederholen (ein Vamp, ein Solo), tippe auf **Optionen** und dann unter **Während der Song läuft** auf **Wiederholen**. Tippe auf **Loslassen**, um weiterzugehen.",
            "An einer Fermate wartet der Song, und die Zeile sagt **Warte auf den Leader**: Tippe auf **Weiter**.",
            "Halte **Stopp** gedrückt, um den Song zu beenden: Ein versehentlicher Tipp bricht ihn nicht ab. In der Probe hält **Pause** den Song an und merkt sich die Stelle. Ein Wechsel zu einem anderen Song stoppt es auch, ebenso das Schließen des Bildschirms.",
          ],
        },
        {
          type: "list",
          title: "Gut zu wissen",
          items: [
            "Nur der Leader bewegt die Position der Band. Mitglieder blenden die Markierung auf ihrem eigenen Handy ein oder aus.",
            "Um einem Song zu folgen, braucht er ein BPM und ein Akkordchart oder einen Songtext. Ohne BPM gibt es kein **Play**: Die Taste des Leaders zeigt **Du leitest**.",
            "Der dünne Balken in der Leiste hat ein Stück pro Teil des Songs; der Teil, der gerade gespielt wird, leuchtet. Kurz vor Ende des Songs zeigt eine Karte **Als Nächstes** mit Tonart und BPM des nächsten Songs.",
            "Wiederholungen, Endings, D.C., D.S., Segno und Coda im Chart werden der Reihe nach gespielt.",
            "Nachdem du von Hand gescrollt hast, bleibt der Song ein paar Sekunden dort, wo du ihn hingeschoben hast, und folgt dann wieder.",
            "Ohne Internet erreicht die Position des Leaders trotzdem die per Bluetooth verbundenen Handys, in den Apps für Handy und Tablet.",
          ],
        },
        { type: "shot", id: "stage-follow-tempo", caption: "Die mitlaufende Markierung im Akkordchart: Der aktuelle Takt leuchtet, während die Band spielt." },
      ],
    },
    {
      id: "stage-manager",
      title: "Das Audio der Songs von der Regie abspielen",
      summary: "Der Laptop oder das Tablet eines Admins, per Kabel am Mischpult, spielt die Aufnahme jedes Songs ab, und die Bildschirme der Band springen zum laufenden Song.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["regie", "playback", "backing track", "audio", "mischpult", "wiedergabe", "kabel", "usb-c", "kopfhörerbuchse", "adapter", "pa", "offline", "ohne internet", "herunterladen"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "play-a-song-recording"],
      body: [
        { type: "p", text: "Der Laptop oder das Tablet eines Admins, am Mischpult angeschlossen, ist die Regie: das einzige Gerät, das das Audio der Songs abspielt. Spielt es einen Song, springen alle Bildschirme der Band zu diesem Song, auch außerhalb der Reihenfolge der Setlist. Die Handys der Mitglieder spielen nie Ton ab." },
        { type: "p", text: "Ein Admin kann die Regie für einen einzelnen Gig oder eine einzelne Probe einem Mitglied geben: Öffne das Event, tippe unter der Setlist auf **Regie** (auf dem Tablet steht sie auch im ersten Tab), dann auf den Namen des Mitglieds: Es bekommt eine Mitteilung aufs Handy. Dieses Mitglied schaltet die Regie auf dem Song-Bildschirm ein wie ein Admin, nur für dieses Event, und verlässt ihren Bildschirm mit **Zurück zu Live** (bei einer Probe **Zurück zur Probe**). Es spielt das Audio ab und bewegt alle Bildschirme; einen Song außerhalb der Setlist abspielen und eine neue Reihenfolge speichern bleiben bei den Admins. **Nur die Admins** nimmt sie zurück; sie geht auch an die Admins zurück, wenn dieses Mitglied die Band verlässt. Zum Ändern braucht es Internet." },
        {
          type: "steps",
          title: "Vor dem Gig",
          items: [
            "Gib jedem Song eine **Aufnahme** (eine Audiodatei) in seinem Editor, in **Details** › **Dateien**. Songs ohne Datei bewegen die Band trotzdem, aber es klingt nichts.",
            "Schließe das Gerät ans Mischpult an (siehe die Kabeltipps unten) und stelle es stumm: Tippe auf **Erlauben** oder **So geht’s** in der Zeile über dem Player, oder schalte auf einem Computer Nicht stören ein. Ein Wecker klingelt trotzdem: Schalte deine für den Abend aus. Lass das Gerät dann zweimal anrufen, bevor die Band anfängt.",
            "In den Tagen davor, mit Internet, öffne den Gig oder die Probe: Unter der Setlist zählt **Audio auf diesem Gerät** die Songs, die schon da sind (zum Beispiel 3/11). Tippe auf **Audio laden**, um den Rest zu holen. In der App auf dem Handy startet es von selbst, wenn du die App in den 3 Tagen vor einem bestätigten Gig oder einer Probe mit Internet öffnest. Ist **Nur über WLAN** an, wartet er auf WLAN. Die Dateien bleiben auf dem Gerät und landen nicht im Backup des Handys.",
            "Öffne den Gig online, öffne den Song-Bildschirm und tippe auf **Optionen** › **Regie: Audio von hier** (die erste Zeile). Das Gerät lädt das Audio des Abends herunter: Eine Zeile zeigt den Stand, und jeder Song, der noch fehlt, sagt es in der Setlist; der Ring um sein **Play** füllt sich dabei.",
            "Warte, bis **Audio bereit** alle Songs zählt (zum Beispiel 11/11): ab dann spielt es ohne Internet. Lässt sich ein Song nicht laden, sagt dir die Regie das (siehe unten).",
          ],
        },
        {
          type: "steps",
          title: "Auf der Bühne",
          items: [
            "Jeder Song der Setlist mit Audio hat sein eigenes **Play**, die runde Taste am Ende seiner Zeile: Tippe darauf, und dieser Song startet für alle. Leitet jemand anders die Band, kommt zuerst die Frage **Leitung übernehmen?**. Unten, wo sonst **Play** ist, macht **Synchron abspielen** dasselbe mit dem Song auf deinem Bildschirm. Alle Bildschirme springen zum Song und zeigen **Läuft gerade** mit der Zeit.",
            "Der Bildschirm der Regie ist der Song-Bildschirm, mit derselben Setlist, derselben Leiste und denselben **Optionen**: Der laufende Song ist limettengrün gefüllt, beim nächsten steht **Als Nächstes**. Auf einem Tablet oder Computer bleibt die Setlist neben dem Text, und **Songtext**, **Text & Akkorde**, **Akkordchart** und **Große Akkorde** sind Tabs darüber. Am Handy tippst du für die Setlist auf den Namen des Songs; die Ansichten sind in **Optionen**. **Zurück zu Live** (bei einer Probe **Zurück zur Probe**) lässt das Audio weiterlaufen und fragt nur vorher, wenn gerade etwas läuft. Auf dem Song-Bildschirm hat die Setlist dasselbe **Play** in jeder Zeile, und **Regie im Vollbild** auf der Karte holt den Bildschirm zurück.",
            "Um einen Song vorzubereiten, ohne ihn zu starten, tippe in der Setlist auf seinen Namen, wische über den Song oder nutze **Zurück** und **Weiter**: Nur dein Bildschirm wechselt. In seiner Zeile steht **Vorgemerkt**, und über der Leiste liest du, welchen Song die Band spielt oder noch sieht. Dann bringt **Synchron abspielen** alle zu deinem. Am Ende eines Songs ist der nächste schon vorgemerkt.",
            "In **Optionen** findest du auch **Meine Notizen** und **Arrangement**, wie auf dem Song-Bildschirm. Leitet jemand anderes die Band, steht dort derselbe Schalter: **Du folgst**, oder **Folgen**, um zur Band zurückzukehren.",
            "**Synchron abspielen** funktioniert wie **Play**: Die Band wird eingezählt, dann starten das Audio und alle Bildschirme zusammen auf Takt 1, Akkorde und gesungene Zeile leuchten im Schlag. Das **Play** in einer Zeile startet genauso. Ein Song ohne BPM kann nicht eingezählt werden: Sein Audio läuft allein. Um eine Aufnahme sofort zu starten, tippe auf **Optionen** › **Ohne Einzählen starten**.",
            "**Stopp** steht immer neben der großen Taste und ist aus, wenn nichts läuft. Während ein Song läuft, hältst du **Stopp** gedrückt: Ein versehentlicher Tipp bricht die Musik nicht ab. Beim Einzählen genügt ein Tipp. Fällt das Halten schwer, gibt es in **Optionen** den Punkt **Song für alle stoppen**, mit einem Tipp. Leitet jemand anders die Band, stoppt dein **Stopp** nur die Aufnahme. Beim Gig heißt die große Taste so lange **Läuft**; in der Probe heißt sie **Pause**, dann **Fortsetzen** und **Von vorn**.",
            "Ein Song mit dem Hinweis **Kein Audio** hat kein **Play** in seiner Zeile: Die Band spielt ihn live, und **Synchron abspielen** zählt trotzdem alle ein. Ein Song, der hier nicht abspielbar ist, hat dort eine Warnung: Tippe darauf, um den Grund zu lesen.",
            "Für einen Song, der nicht in der Setlist ist, tippe auf **Song außerhalb der Setlist spielen** (unter der Setlist und in **Optionen**) und wähle ihn im Repertoire. Er kommt direkt nach dem aktuellen Song in die Setlist, für alle.",
            "Zum Übergeben tippt der andere Admin auf seinem Gerät auf **Regie: Audio von hier** und dann auf **Übernehmen**: dein Audio stoppt. **Deaktivieren** beendet die Regie auf deinem Gerät. Während ein Song läuft, muss **Deaktivieren** gehalten werden (**Zum Deaktivieren halten**), wie **Stopp**. Wer den Bildschirm verlässt, während der Sound läuft (**Live beenden** oder **Probe verlassen**, Zurück oder ein anderer Tab), wird zuerst gefragt: **Den Sound der Band stoppen?** **Bleiben** lässt ihn laufen, **Stoppen und beenden** stoppt ihn.",
            "**Klick rechts**, neben **Play**, wenn der Klick auf einer Seite liegt, schaltet mit einem Tipp auf Stereo zurück. Ein laufender Song wird nie abgeschnitten: Das gilt, wie eine neue Tonart in der Setlist, ab seinem nächsten **Play**.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "Der Bildschirm der Regie: links die Setlist mit einem Play bei jedem Song, rechts Paper Boats vorgemerkt, und Synchron abspielen." },
        {
          type: "table",
          head: ["Wer", "Was angezeigt wird"],
          rows: [
            ["Die Regie (ein Admin oder das für das Event gewählte Mitglied)", "Die Setlist mit einem **Play** bei jedem Song, den Song und **Synchron abspielen**, wohin der Ton geht und wie viele Songs bereit sind."],
            ["Die anderen Admins und die Mitglieder", "Den laufenden Song, mit **Läuft gerade** oder **Pausiert** und der Zeit. Bist du bei einem anderen Song, bringt dich **Los** dorthin."],
            ["Alle, wenn die Regie geht", "Der Streifen verschwindet. Der Song-Bildschirm funktioniert wie vorher."],
          ],
        },
        {
          type: "p",
          text: "Lässt sich ein Song nicht laden, tippe unter **Audio bereit** auf **1 nicht geladen**: Eine Seite zeigt die Songs und den Grund. Behebe es und tippe dann auf **Erneut versuchen**.",
        },
        {
          type: "table",
          head: ["Was dort steht", "Was tun"],
          rows: [
            ["Der Link führt zu keiner Audiodatei", "Die Aufnahme des Songs ist ein Link, der eine Seite öffnet, nicht die Datei. Teile die Datei in Google Drive mit „Jeder, der den Link hat“ oder lade sie beim Song hoch."],
            ["Kein Internet", "Verbinde dich: Der Song lädt von selbst, sobald du wieder online bist."],
            ["Dieses Gerät kann die Datei nicht abspielen", "Nimm eine MP3-, M4A- oder WAV-Datei."],
            ["Der Download wurde abgebrochen", "Tippe auf **Erneut versuchen**."],
          ],
        },
        {
          type: "list",
          title: "Das Kabel zum Mischpult",
          items: [
            "Laptops, Tablets und Handys mit Kopfhörerbuchse: ein Miniklinkenkabel (3,5 mm) in den Eingang des Mischpults, zum Beispiel 3,5 mm auf zwei 6,3-mm-Klinken oder auf zwei Cinch.",
            "Tablets und Handys ohne Buchse (USB-C oder Lightning): ein Adapter von USB-C (oder Lightning) auf 3,5 mm, dann dasselbe Kabel. Zum gleichzeitigen Laden nimm einen Adapter mit USB-C-Ladeanschluss (PD).",
            "Mischpulte mit USB-Eingang (viele digitale Pulte): ein USB-C-Kabel bringt den Ton direkt hinein. Dasselbe gilt für ein class-compliant USB-Audiointerface.",
            "Nie Bluetooth: der Ton kommt verspätet und kann abbrechen. Die App warnt dich, wenn der Ton über Bluetooth oder aus dem Lautsprecher des Geräts kommt.",
            "Stelle die Lautstärke des Geräts fast auf das Maximum und regle den Pegel am Mischpult.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Löst sich das Kabel, kann der Ton stoppen oder auf den Lautsprecher des Geräts wechseln. Die App zeigt sofort eine Warnung: steck das Kabel wieder ein. Nach einem Anruf, bei losem Kabel oder schwachem Signal läuft der Song für die Band weiter: Kommt der Track nicht von selbst zurück, tippe auf **Zurück in den Takt**, und er spielt ab der Stelle, an der die Band ist.",
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Auf einem Laptop im Browser speichert der Browser das Audio: nutze immer denselben Browser und lösche seine Daten nicht vor dem Gig. Auch Google-Drive-Links werden geladen, wenn die Datei mit „Jeder, der den Link hat“ geteilt ist." },
          ],
        },
      ],
    },
    {
      id: "stage-bluetooth-sync",
      title: "Ohne Internet spielen (Bluetooth)",
      summary: "Wie die Band per Bluetooth beim selben Song bleibt, wenn die Location keinen Empfang hat.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Bluetooth", "offline", "kein Empfang", "kein WLAN", "BLE", "Bühnenschlüssel"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "live-mode-offline"],
      body: [
        { type: "p", text: "In den Apps für Handy und Tablet sendet das Handy des Admins den aktuellen Song, die Reihenfolge, das Taktlicht, das Einzählen und die Stelle im Song auch per Bluetooth. Handys von Mitgliedern in der Nähe empfangen das ohne Kopplung und ohne Internet." },
        {
          type: "steps",
          title: "Vor dem Gig vorbereiten",
          items: [
            "Alle holen sich die Setlist aufs Handy: Sag Ja zum Download (siehe [[live-mode-offline]]) oder öffne den Gig einmal, während du online bist. Der Bluetooth-Schlüssel des Gigs kommt mit.",
            "Für das Einzählen öffnet außerdem jedes Handy den Gig einmal mit Internet, das des Leaders zuerst: So kann ein Handy prüfen, dass ein Einzählen von einem Admin der Band kommt.",
            "Schalte Bluetooth ein und erlaube BandWith, es zu nutzen.",
            "Auf der Bühne öffnen alle Live. Ohne Internet sagt eine Zeile in Live, wie die Verbindung steht: Der Leader sieht zum Beispiel **3 Handys mit dir verbunden**, Mitglieder sehen **Mit dem Handy des Leaders verbunden**. Solange das Internet läuft, erscheint die Zeile nicht.",
          ],
        },
        {
          type: "list",
          title: "Wenn keine Verbindung zustande kommt",
          items: [
            "**Erlaube Bluetooth, um bei der Band zu bleiben, wenn das Internet ausfällt.** (der Leader sieht **Erlaube Bluetooth, damit die Band dir folgt, wenn das Internet ausfällt.**): BandWith darf Bluetooth nicht nutzen. Tippe auf den Button daneben: **Einstellungen öffnen** auf iPhone und iPad, **Erlauben** auf Android. Diese Zeile erscheint auch, wenn das Internet läuft.",
            "**Bluetooth ist aus: schalte es im Kontrollzentrum ein, um ohne Internet synchron zu bleiben.** auf iPhone und iPad. Auf Android steht dort **Bluetooth ist aus: schalte es ein, um ohne Internet synchron zu bleiben.**, mit dem Button **Einschalten**.",
            "**Nicht verbunden: Bitte den Leader dazuzukommen**: Dein Handy hat das des Leaders noch nicht gefunden. Der Leader sieht **Noch kein Handy verbunden: Bitte die Band dazuzukommen**.",
            "**Dieses Gerät und der Leader haben verschiedene Setlists: geh einmal online, um dem Leader zu folgen.** Das erscheint, wenn Songs hinzugefügt oder entfernt wurden, nachdem das Handy die Setlist zuletzt geladen hat. Eine neue Reihenfolge allein ist kein Problem. Bis dahin folgt dieses Handy den Songs des Leaders nicht. Taktlicht, Einzählen und die Stelle im Song des Leaders erreichen es trotzdem per Bluetooth, solange das Handy des Leaders in Reichweite ist. Geh von Hand zum Song des Leaders: Taktlicht und mitlaufende Markierung erscheinen bei diesem Song.",
            "**Die Uhrzeit dieses Geräts und die des Leaders liegen weit auseinander: stell bei beiden Datum und Uhrzeit auf automatisch.** Die Nachrichten des Leaders tragen seine Uhrzeit; liegt sie weit vor der dieses Geräts, wird ihnen nicht gefolgt, weil ein Handy sie fälschen könnte.",
            "**Dieses Gerät kann dem Leader nicht ohne Internet folgen.** (der Leader sieht **Dieses Gerät kann die Band nicht ohne Internet leiten.**): Das Bluetooth dieses Geräts kann das nicht.",
            "Wenn jemand die Band verlässt, bekommt jeder kommende Gig einen neuen Bluetooth-Schlüssel. Handys mit einer älteren Version von BandWith behalten den alten Schlüssel und finden die anderen ohne Internet nicht: Öffne den Gig nach dem Update von BandWith einmal, während du online bist.",
            "Sagt eine Zeile, dass der Leader noch nicht bestätigt ist oder dass die Band geändert hat, wer leiten darf, siehe [[follow-in-stage-mode]].",
          ],
        },
        { type: "p", text: "Das Einzählen läuft nur zwischen Handys mit der neuesten Version von BandWith über Bluetooth: ein Handy mit älterer Version folgt weiter den Songs und dem Taktlicht und zeigt ohne Internet kein Einzählen. Siehe [[count-in]]." },
        { type: "note", tone: "privacy", text: "Jeder Gig hat seinen eigenen geheimen Schlüssel, den nur die aktiven Mitglieder der Band bekommen. Nur Handys mit dem Schlüssel finden den Leader und akzeptieren seine Nachrichten." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Keine Bluetooth-Synchronisierung, und Admins sehen einen Browser nicht als bereit. Nichts wird von selbst heruntergeladen, aber ein Gig, den du online geöffnet hast, bleibt gespeichert: Live öffnet sich ohne Empfang aus dieser Kopie. Noten über 5 MB warten, bis du auf der Seite des Gigs auf **Für offline laden** tippst." },
          ],
        },
      ],
    },
    // ─────────────────────────── Without signal ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Ohne Empfang spielen",
      summary: "Dein Handy behält die Setlists deiner nächsten 7 Tage, mit Songtexten, Akkorden und deinen Notizen, damit du ohne Empfang spielen kannst.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["offline", "kein Empfang", "kein Netz", "kein Internet", "herunterladen", "Download", "Setlist offline", "Flugmodus", "Keller", "7 Tage", "automatisch lassen"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        { type: "p", text: "Viele Locations haben keinen Empfang. In den Apps für Handy und Tablet behält BandWith die Setlists deiner nächsten 7 Tage auf deinem Gerät, sodass der Song-Bildschirm auch ohne Internet öffnet und funktioniert." },
        {
          type: "list",
          title: "Was auf deinem Gerät bleibt",
          items: [
            "Jeder Gig und jede Probe der nächsten 7 Tage, bei denen du dabei bist und die eine Setlist haben. Gigs, die du abgesagt hast, fehlen.",
            "Zu jedem Song: Titel, Interpret, Tonart, BPM, der Songtext mit Akkorden und Gesangsstimmen, das Akkordchart und wer was singt.",
            "Deine eigenen Notizen und Dateien zu diesen Songs. Keine Notizen anderer.",
            "Das Noten-PDF, das die Band zu jedem Song hochgeladen hat, damit **Noten öffnen** ohne Netz funktioniert.",
            "Dieser Download enthält nie Gagen, Verträge oder Angebote.",
          ],
        },
        {
          type: "steps",
          title: "Beim ersten Mal einmal Ja sagen",
          items: [
            "Etwa eine Woche vor dem Gig bekommst du eine Push-Mitteilung, zum Beispiel „Die Setlist für Samstag, auch ohne Netz bereit · Lade Texte, Akkorde und Abläufe für The Loft, Brooklyn herunter (11 Songs). Tippe, um zu sehen, was dabei ist.“",
            "Tippe darauf. Der Gig öffnet sich mit einem Fenster: **Die Setlist dabei, auch ohne Empfang.** Es sagt, was gespeichert wird, wo und wie viel Platz es ungefähr braucht.",
            "Tippe auf **Herunterladen**, unter **Ab jetzt lädt sie von selbst**. Diese Setlist und die nächsten kommen von selbst, ohne weitere Fragen.",
            "Oder tippe auf **Nur diesen Gig** (bei einer Probe **Nur diese Probe**), um nur diese zu behalten.",
            "Oder tippe auf **Nicht jetzt**. Du wirst am Tag davor noch einmal gefragt.",
          ],
        },
        {
          type: "list",
          title: "Auf der Seite des Gigs",
          items: [
            "Unter der Setlist heißt **Offline bereit · aktualisiert …**, dass die Setlist auf diesem Gerät und aktuell ist.",
            "**Noch nicht auf diesem Gerät** heißt, dass sie noch nicht gespeichert ist. Tippe auf **Für offline laden**, solange du Empfang hast. Beim ersten Mal fragt dasselbe Fenster, wie du es willst.",
            "Schlägt der Download fehl, steht dort „Download fehlgeschlagen. Versuch es mit Internet noch einmal.“",
          ],
        },
        {
          type: "list",
          title: "Auf der Bühne ohne Empfang",
          items: [
            "Öffne den Gig oder die Probe wie immer und tippe auf seiner Seite auf **Live** (bei einer Probe **Proben**), am Tag selbst auch auf Start. Er öffnet sich aus der Kopie auf deinem Gerät.",
            "Ein Hinweis oben zeigt **Offline · …** mit der Uhrzeit, zu der die Kopie gespeichert wurde.",
            "In den Apps für Handy und Tablet klappt auch ein Gig, den du nie geöffnet hast: Live stellt ihn aus den auf deinem Gerät gespeicherten Songs der Band zusammen, mit Text und Akkorden. Deine eigenen Notizen und Dateien sind in dieser Kopie nicht dabei.",
            "Die Songwechsel des Leaders erreichen dich weiter per Bluetooth: siehe [[stage-bluetooth-sync]].",
            "Notizen und Änderungen, die du machst, warten auf deinem Gerät und gehen raus, sobald der Empfang zurück ist: siehe [[changes-without-signal]].",
          ],
        },
        {
          type: "list",
          title: "Sie bleibt von selbst aktuell",
          items: [
            "Ändert ein Admin die Setlist oder einen ihrer Songs, wird deine Kopie aktualisiert, wenn du die App öffnest, wenn du zu ihr zurückkehrst und im Hintergrund, wenn das Handy es erlaubt.",
            "Die Kopie wird am Tag nach dem Gig entfernt, wenn du die Band verlässt oder sich deine Rolle ändert und wenn du dich abmeldest, samt ihren Dateien.",
          ],
        },
        { type: "note", tone: "privacy", text: "Die Kopie ist nur auf deinem Gerät und nur für dich. Admins sehen, ob dein Handy bereit ist, nie, was darauf ist." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Bekommt beim ersten Mal dieselbe Frage und sieht außerdem, wer in der Band bereit ist: siehe [[offline-members-ready]]." },
            { role: "member", text: "Sagt einmal Ja; danach kommen die Setlists von selbst." },
            { role: "deputy", text: "Für Vertretungen wird nichts im Voraus heruntergeladen: Eine gebuchte Vertretung liest die Setlist des Gigs mit Verbindung und kann einen schon geöffneten Vertretungs-Gig ohne Empfang wieder lesen." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Im Web öffnet sich die App auch ohne Empfang, auf einem Computer, auf dem du sie schon benutzt hast. Nichts wird von selbst heruntergeladen, aber ein Gig, den du online geöffnet hast, bleibt gespeichert, und Live öffnet sich aus dieser Kopie. Noten über 5 MB warten, bis du auf der Seite des Gigs auf **Für offline laden** tippst. Deine Dateien, Bluetooth-Sync und den automatischen Download gibt es nur in den Apps für Handy und Tablet: Nimm auf der Bühne diese." },
          ],
        },
        { type: "shot", id: "live-pack-consent", caption: "Die Frage beim ersten Mal: Herunterladen, Nur diesen Gig oder Nicht jetzt." },
        { type: "shot", id: "live-offline-ready", caption: "Unter der Setlist: Offline bereit und, für Admins, wie viele Mitglieder bereit sind." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Deine Offline-Wahl ändern",
      summary: "Schalte automatische Downloads ein oder aus, warte auf WLAN, sieh den belegten Speicher und lösche, was gespeichert ist.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["Einstellungen", "offline", "nur WLAN", "Offline löschen", "Speicher", "Platz", "automatischer Download", "mobile Daten", "WLAN", "Hotspot", "getaktet"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne **Band** › **Du & Einstellungen**, tippe auf **Einstellungen** und dann auf **Offline & Sync**.",
            "Schalte **Automatischer Download** ein, um jede Setlist deiner nächsten 7 Tage mit ihren Dateien von selbst zu bekommen. Schalte es aus, um bei jedem Gig gefragt zu werden.",
            "Schalte **Nur über WLAN** ein, wenn alles, was von selbst lädt, auf WLAN warten soll: Setlists samt Dateien, Aufnahmen, Songs sowie die Dateien und Aufnahmen, die beim Öffnen eines Gigs geladen werden. Mobile Daten, ein persönlicher Hotspot und ein WLAN, das das Gerät als getaktet markiert, zählen nicht als WLAN. Öffnest du einen Gig über mobile Daten, werden Text, Akkorde und Notizen trotzdem gespeichert (wenige KB). Was du selbst anforderst, kommt immer. Im Browser wird keine Datei im Voraus geladen; kann er nicht erkennen, ob du im WLAN bist, fragt **Fehlendes laden** vorher.",
            "Um Platz zu schaffen, tippe auf **Alle löschen** und zur Bestätigung noch einmal auf **Alle löschen**. Die Setlists kommen zurück, wenn du den Gig mit Empfang öffnest. **Aufnahmen** zeigt das auf diesem Gerät gespeicherte Audio der Songs; **Aufnahmen löschen** entfernt es nur von hier.",
            "**Deine nächsten 7 Tage** listet die anstehenden Gigs und Proben, jeweils mit dem, was auf diesem Gerät ist: zum Beispiel **Ohne Netz bereit**, **Songs noch nicht geladen** oder **Noch keine Setlist**. Tippe auf **Fehlendes laden**, um den Rest zu holen: Wie viel es ungefähr ist, steht unter der Schaltfläche. Ist **Nur über WLAN** an und WLAN nicht sicher, fragt die App vorher: **Jetzt herunterladen** oder **Warten**.",
          ],
        },
        {
          type: "list",
          items: [
            "**Automatischer Download** folgt deinem Konto auf jedem Gerät. **Nur über WLAN** und was gespeichert ist, gelten nur für dieses Gerät.",
            "Der Text einer Setlist ist klein. Deine eigenen Dateien zu den Songs brauchen den meisten Platz.",
            "Auch das Repertoire öffnet ohne Empfang. Die Apps für Handy und Tablet halten Songs, Texte und Setlists deiner Bands von selbst aktuell, auch wenn **Automatischer Download** aus ist; im Web siehst du, was zuletzt auf diesem Gerät geladen wurde.",
            "Admins können einen Song oder eine Setlist ohne Empfang ändern: Die Änderung bleibt auf dem Gerät und geht an die Band, sobald der Empfang zurück ist.",
          ],
        },
        { type: "shot", id: "settings-offline-live", caption: "Band › Du & Einstellungen › Einstellungen › Offline & Sync: Automatischer Download, Nur über WLAN und Belegter Speicher." },
      ],
    },
    {
      id: "offline-members-ready",
      title: "Sehen, wer die Setlist für Orte ohne Empfang hat",
      summary: "Sieh bei einem Gig oder einer Probe, wie viele Mitglieder die Setlist auf dem Handy haben, und erinnere die anderen.",
      roles: ["admin"],
      kind: "task",
      keywords: ["bereit", "offline bereit", "erinnern", "Mitglieder bereit", "herunterladen", "Download", "4 von 5"],
      related: ["live-mode-offline", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Öffne den Gig oder die Probe. Such unter der Setlist **Offline: … von … Mitgliedern bereit**.",
            "Sind alle bereit, steht dort „Alle haben die Setlist auf dem Handy.“ Sonst ist nichts zu tun.",
            "Andernfalls tippe auf die Zeile. Sie listet, wer noch nicht bereit ist.",
            "Tippe neben einem Namen auf **Erinnern**. Die Person bekommt eine Push-Mitteilung mit der Bitte, sie zu laden, und die Zeile zeigt wann, zum Beispiel **Erinnert um 15:10**.",
          ],
        },
        {
          type: "list",
          items: [
            "Ein Mitglied ist bereit, wenn seine App auf Handy oder Tablet die neueste Version dieser Setlist hat. Nach einer Änderung an der Setlist zählt es wieder, sobald sein Handy aktualisiert hat.",
            "Jedes Mitglied bekommt für denselben Gig höchstens eine Erinnerung alle 6 Stunden. Erinnerungen gehen ab 7 Tagen vor dem Gig: Davor zeigt die Zeile, ab welchem Tag, zum Beispiel **Erinnern ab 8. Jan.**",
            "Mitglieder, die nur die Web-App nutzen, können nicht bereit sein: Die Kopie für Orte ohne Empfang gibt es in den Apps für Handy und Tablet.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Du siehst nur, ob ein Handy bereit ist, nie, was darauf ist, und keine Notizen.",
        },
      ],
    },
    {
      id: "changes-without-signal",
      title: "Änderungen ohne Empfang",
      summary: "Was du ohne Empfang änderst, wartet auf deinem Gerät und wird von selbst gesendet, sobald der Empfang zurück ist.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Offline-Änderungen", "wartet auf Empfang", "jetzt senden", "Sync", "Warteschlange", "ausstehend", "Postausgang", "synchronisieren"],
      related: ["live-mode-offline", "my-notes-and-files", "lead-stage-mode", "stage-mode"],
      body: [
        { type: "p", text: "Ohne Empfang kannst du weiterarbeiten, beim Spielen und im Rest der App. Was du schreibst, wird sofort auf deinem Gerät gespeichert und gesendet, sobald der Empfang zurück ist." },
        {
          type: "list",
          title: "Was auf deinem Gerät wartet",
          items: [
            "Deine eigenen Notizen zu einem Song ([[my-notes-and-files]]).",
            "Eine **Notiz für die Band** und vorgeschlagene Änderungen an einem Song.",
            "Probennotizen und Markierungen.",
            "Die neue Setlist-Reihenfolge des Leaders beim Spielen.",
            "Neue Songs und Setlists aus dem Repertoire und Setlist-Änderungen: Jeder Eintrag zeigt **Wartet auf Senden** in der Liste, bis er bei der Band ankommt. Dateien brauchen eine Verbindung: **Song hinzufügen**, unter **Ohne die Datei**, fügt den Song jetzt hinzu und die Datei später. Ohne Empfang kann die App nicht prüfen, ob ein Song schon in deiner Bibliothek ist, und sagt das auch.",
            "Änderungen an einem Song (Editor, Akkorde) und Setlist-Änderungen auf der Seite eines Gigs.",
            "Stimmen zu Probenterminen, eine neue Gig-Ausgabe, das Absagen oder Löschen eines Gigs und Änderungen an Bühnenplan und Kanälen: siehe [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "Was du siehst",
          items: [
            "Eine Leiste oben zählt alles, was auf diesem Gerät wartet, zum Beispiel **Offline · wartet auf Empfang: 2 Änderungen** (bei einer einzigen **Offline · wartet auf Empfang: 1 Änderung**). Wartet nichts, sagt sie, wann die App zuletzt aktualisiert wurde, zum Beispiel „Offline · aktualisiert 7:05 PM“, oder **Offline · letzter geladener Stand**, wenn sie es nicht weiß. Auf dem Song-Bildschirm kommt und geht sie nicht, damit sich nichts bewegt, während du spielst: Über diesem Bildschirm steht sie nur, wenn sie schon beim Öffnen da war. Fällt das Netz mitten im Gig aus, sagt Live es mit seinem eigenen Hinweis.",
            "Die Leiste zählt diese Änderungen zusammen mit Gigs und Proben, die ohne Empfang erstellt oder geändert wurden (siehe [[offline-mode]]). Chat-Nachrichten zählen nicht mit: Jede Nachricht zeigt in ihrem Chat **Warte auf Verbindung** oder **Nicht gesendet**.",
            "Ein Hinweis zählt nur den Teil von Bühne und Proben, zum Beispiel **2 Änderungen warten auf Empfang**: Wartet auch eine Gig-Änderung, ist die Zahl der Leiste höher. Auf dem Song-Bildschirm steht der Hinweis in der Setlist (tippe auf die Leiste), unter dem Titel; die Leiste selbst zeigt „Offline · …“ mit der Zeit, zu der die Songs auf dem Gerät gespeichert wurden. Auf der Seite des Gigs oder der Probe steht er unter der Setlist, in der Offline-Zeile.",
            "Zieht der Leader ohne Empfang einen Song, zeigt der Status **Auf diesem Gerät gespeichert** und dann **Gespeichert**, sobald es die Setlist der Band erreicht.",
            "Ist der Empfang zurück, zeigt die Leiste **Wieder online · wird gesendet: 2 Änderungen**, ohne dass du etwas tippen musst, dann **Wieder online · alles aktuell**, und der Hinweis verschwindet. Solange der Server noch nicht geantwortet hat, zeigt der Hinweis **2 Änderungen warten auf das Senden**.",
            "Geht etwas nicht raus, zeigt die Leiste **Noch nicht gesendet: 1 Änderung**. Tippe auf **Jetzt senden**, um es sofort noch einmal zu versuchen (das sendet beide Arten), oder auf den Text, um die Liste zu sehen. Warst du schon online, kommt die Leiste nach einer halben Minute. Hat inzwischen jemand anders dasselbe geändert, entscheidest du: **Trotzdem löschen** oder **Trotzdem absagen** bei einem Gig, **Meine nehmen** oder **Ihre behalten** bei einer Ausgabe.",
            "Eine Notiz, ein Vorschlag oder eine neue Reihenfolge, die der Server ablehnt, bleibt auf dem Handy: Der Hinweis zeigt **1 Änderung nicht gespeichert**. Tippe darauf, um sie zu sehen, mit **Kopieren** (dann steht dort **Kopiert**), **Erneut versuchen** und **Entfernen** (dann **Entfernt** mit **Rückgängig**).",
            "Eine neue Songreihenfolge, während jemand anderes die Setlist geändert hat (auch wenn du direkt nach dem Verschieben auf Beenden tippst), zeigt „Deine neue Songreihenfolge wurde nicht gespeichert. Jemand hat die Setlist geändert.“: **Meine Reihenfolge nehmen** speichert deine und behält hinzugefügte Songs nach deinen; **Ihre behalten** verwirft deine.",
            "Ein neuer Song oder eine neue Setlist, die der Server ablehnt, zeigt **Nicht gespeichert** im Repertoire: Tippe darauf, um zu sehen, was es war, mit **Kopieren**, **Erneut versuchen** und **Entfernen**. Bei schwachem Signal bleibt ein Song oder eine Setlist ohne Antwort innerhalb von 4 Sekunden auf dem Handy, und das Blatt zum Hinzufügen eines Songs lässt sich immer schließen.",
          ],
        },
        {
          type: "list",
          title: "Wann gesendet wird",
          items: [
            "Sobald der Empfang zurück ist, wenn du die App wieder öffnest und alle 30 Sekunden, solange etwas wartet.",
            "Schließen der App behält, was wartet. Es geht raus, wenn du die App das nächste Mal mit Empfang öffnest.",
            "Meldest du dich ab, während noch etwas wartet, fragt die App vorher: **Jetzt senden** sendet es. Siehe [[sign-out]].",
            "Eine Probennotiz, die der Server ablehnt, wird nicht weggeworfen. Der Bildschirm meldet **Eine Notiz wurde nicht gespeichert**, und der Text der Notiz steht in den Notizen der Probe und unter Band › Du & Einstellungen › Einstellungen › Offline & Sync, mit **Kopieren** und **Entfernen**.",
          ],
        },
        { type: "note", tone: "tip", text: "Mitglieder in der Nähe sehen die neue Reihenfolge des Leaders sofort per Bluetooth, noch bevor sie gespeichert ist." },
        { type: "shot", id: "stage-offline-banner", caption: "Der Song-Bildschirm ohne Empfang: oben die Änderungen, die auf Empfang warten, und der Hinweis, von wann der Inhalt ist." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "Der Song-Bildschirm auf Handys, Tablets und Dual-Screen-Geräten",
      summary: "Wie sich der Song-Bildschirm auf jedem Gerät und in jeder Haltung aufteilt.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["Querformat", "iPad", "Surface Duo", "Bodenmonitor", "Laptop-Haltung", "Vollbild", "Seitenleiste", "Pageturner", "Deck", "Leiste"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "Eine Spalte: die Leiste oben, der Song und unten **Zurück**, die mittlere Taste und **Weiter**. Auf einem schmalen Bildschirm sind **Zurück** und **Weiter** nur Pfeile. Tippe auf die Leiste für die Setlist und den Ablauf." },
            { devices: ["tablet", "web", "duoBook"], text: "Auf einem breiten Bildschirm im Querformat und auf einem Dual-Screen-Gerät, aufgeklappt wie ein Buch, nimmt der Song den ganzen Bildschirm ein. Eine Spalte neben dem Song zeigt den Ort, **Setlist** mit allen Songs (der aktuelle hervorgehoben, der nächste mit **Als Nächstes**), den Akkord für jetzt und den nächsten in groß, wo die Band ist und eine Karte der Teile des Songs. Tippe in der Spalte auf einen Song, um dorthin zu gehen. **Optionen** rückt ans Ende der unteren Reihe." },
            { devices: ["tablet"], text: "Im Hochformat zeigt ein Deck über dem Song einen Punkt pro Song der Setlist, den Akkord für jetzt und den nächsten in groß, wo die Band ist, die Teile mit Namen und den Einstieg des nächsten Songs. Der Songtext läuft in zwei Spalten, wenn der Bildschirm breit genug ist." },
            { devices: ["duoClosed"], text: "**Live öffnen** sitzt in der Leiste; am Gig-Tag ist es **Live**, der große Button unten. Live selbst blendet die Leiste aus." },
            { devices: ["duoLaptop"], text: "Bodenmonitor: Stell das Gerät wie einen Monitor auf den Bühnenboden. Der Song steht auf der aufrechten Hälfte. Die flache Hälfte zeigt den Akkord für jetzt und den nächsten, wo die Band ist, die Karte der Teile, den Einstieg des nächsten Songs und die Tasten. Pfeiltasten und Bild auf/ab blättern ebenfalls, sodass Bluetooth-Pageturner-Pedale funktionieren." },
            { devices: ["web"], text: "Live-Sync über das Internet und das Taktlicht funktionieren. Keine Bluetooth-Synchronisierung, und nichts wird von selbst heruntergeladen: Ein Gig, den du online geöffnet hast, öffnet sich in Live trotzdem aus seiner Kopie. Noten über 5 MB warten, bis du auf der Seite des Gigs auf **Für offline laden** tippst. **Vollbild** blendet auch die Leisten des Browsers aus, wo der Browser es erlaubt." },
          ],
        },
        { type: "p", text: "Eine Setlist ohne Songtexte und ohne Akkordcharts behält auf jedem Gerät ein einfacheres Layout: den Ablauf und die Setlist, mit **Vollbild** und **Vollbild beenden**. Zurück auf Android und Escape verlassen zuerst den Song-Bildschirm, nicht die Seite darunter." },
      ],
    },
  ],

  faq: [
    {
      q: "Können Mitglieder Songs oder Setlists bearbeiten?",
      a: "Nein. Mitglieder lesen jeden Song und jede Setlist. Sie schlagen neue Songs und Änderungen an Songtext, Akkorden oder Notizen vor, und ein Admin prüft sie. Setlists dürfen nur Admins bearbeiten.",
      roles: ["member"],
    },
    {
      q: "Wer sieht meine Notizen zu einem Song?",
      a: "Nur du. Nicht die Band, nicht die Admins. Um eine zu teilen, öffne sie und tippe auf „Der Band vorschlagen“.",
    },
    {
      q: "Ich habe einen Song auf meinem Bildschirm transponiert. Hat er sich für alle geändert?",
      a: "Nein. Meine Tonart, auf der Seite des Songs oder beim Spielen, ändert nur deinen Bildschirm. Um die Tonart für die Band zu ändern, nutzt ein Admin Tonart und Akkorde im Editor des Songs.",
    },
    {
      q: "Warum kann ich keine Songliste importieren?",
      a: "Eine importierte Liste landet direkt in der Bibliothek der Band, deshalb dürfen das nur Admins. Mitglieder schlagen Songs einzeln vor.",
      roles: ["member"],
    },
    {
      q: "Ändert eine Änderung an der Setlist eines Gigs die gespeicherte Setlist, aus der ich sie geladen habe?",
      a: "Nein. Ein Gig bekommt seine eigene Kopie, benannt nach dem Gig. Die Setlist, aus der du geladen hast, bleibt, wie sie war.",
      roles: ["admin"],
    },
    {
      q: "Bekommt die Band für jeden Song, den ich verschiebe, eine Mitteilung?",
      a: "Nein. Gesendet wird erst, wenn du speicherst. Dann bekommt jede Person eine Push-Mitteilung, die die Änderungen zusammenfasst.",
      roles: ["admin"],
    },
    {
      q: "Kann man ohne Internet spielen?",
      a: "Ja. Die Apps für Handy und Tablet behalten die Songs und Setlists deiner Band, sodass du sie auch ohne Empfang hast; sag einmal Ja zum Download, damit auch deine Notizen und Dateien der nächsten 7 Tage da sind. Das Handy des Leaders hält die Band per Bluetooth beim selben Song, mit Taktlicht und Einzählen. Im Web wird nichts von selbst heruntergeladen und es gibt keine Bluetooth-Synchronisierung, aber was du online geöffnet hast, öffnet sich auf dem Song-Bildschirm trotzdem. Noten über 5 MB warten, bis du auf der Seite des Gigs auf **Für offline laden** tippst.",
    },
    {
      q: "Lädt mein Handy die Setlists, ohne zu fragen?",
      a: "Nein. Beim ersten Mal fragt ein Fenster. Wähle „Herunterladen“, und die nächsten Setlists kommen von selbst. Du kannst das jederzeit unter Band › Du & Einstellungen › Einstellungen › Offline & Sync ändern.",
    },
    {
      q: "Enthalten die Setlists auf meinem Handy Gagen oder Verträge?",
      a: "Nein. Nur Songtexte, Akkorde, Abläufe, Gesangsstimmen, die Chart-PDFs der Band und deine eigenen Notizen und Dateien. Gagen, Verträge, Angebote und Notizen anderer Mitglieder kommen nie auf dein Handy.",
    },
    {
      q: "Warum sind manche Zeilen im Songtext abgeblendet?",
      a: "„Meine Stimme“ ist an: Die Zeilen, die du nicht singst, sind etwas abgeblendet. Tippe über dem Text auf „Alle“, um alle zu sehen.",
    },
    {
      q: "Kann ich das Taktlicht hören?",
      a: "Nein. Das Taktlicht ist nur visuell: Bei jedem Schlag leuchtet der Bildschirmrand auf.",
    },
    {
      q: "Warum folgt mein Handy dem Leader nicht mehr?",
      a: "Ein Blick auf einen anderen Song (Zurück, Weiter, ein Wischen oder die Setlist) dauert 8 Sekunden: Dann geht dein Bildschirm von selbst zum Song des Leaders zurück, oder du tippst auf „Jetzt zurück“. Hast du auf „Hier bleiben“ oder „Du folgst“ getippt, bist du auf eigene Faust unterwegs, bis du auf „Folgen“ tippst.",
      roles: ["member"],
    },
    {
      q: "Was passiert mit einem vorgeschlagenen Song, den der Admin ablehnt?",
      a: "Er wird mit den angehängten Dateien gelöscht, und du bekommst eine Push-Mitteilung mit der Begründung des Admins, falls er eine angegeben hat.",
      roles: ["member"],
    },
    {
      q: "Warum sehe ich das iReal Pro Forum im Web nicht in der App?",
      a: "Das Forum lässt sich nicht in einer Webseite anzeigen, daher öffnet es sich in einem eigenen Fenster. Kopier dort einen Link und tippe auf „Link einfügen“ oder zieh den Link auf das Feld.",
    },
    {
      q: "Warum hat der Song-Bildschirm keinen Button Play?",
      a: "Play ist die Taste des Leaders: Mitglieder sehen stattdessen „Du folgst“. Für den Leader kann ein Song ohne BPM nicht eingezählt werden, deshalb zeigt die Taste „Du leitest“: Trag das BPM im Editor des Songs ein, in Details. Songs, die mit Playback gespielt werden, werden wie die anderen eingezählt.",
    },
  ],

  glossary: [
    { term: "Repertoire", definition: "Die Song-Bibliothek der Band. Jedes aktive Mitglied liest jeden Song.", see: "repertoire-overview" },
    { term: "Bereit / Wird geübt / Vorschlag", definition: "Der Status eines Songs: von der Band gespielt, wird gerade geübt oder von einem Mitglied vorgeschlagen und wartet auf einen Admin.", see: "song-menu-actions" },
    { term: "Setlist", definition: "Eine geordnete Liste von Songs der Band für einen Gig oder einen Anlass, von Admins geschrieben.", see: "build-a-setlist" },
    { term: "Set", definition: "Ein Teil einer Setlist, zum Beispiel vor und nach einer Pause (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Gespeicherte Setlist", definition: "Eine Setlist im Repertoire, mit der du einen Gig startest; der Gig bekommt eine eigene Kopie.", see: "setlists-and-sets" },
    { term: "Akkorde im Text", definition: "Akkorde in Klammern direkt vor dem Wort, auf das sie fallen, etwa [Am]Wort.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "Ein Textformat für Songtexte mit Akkorden in Klammern. BandWith importiert .cho-, .chordpro- und .pro-Dateien.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "Eine Songtextdatei mit einer Zeit für jede Zeile. BandWith importiert .lrc-Dateien, damit die Zeilen von selbst leuchten, ohne dass du sie von Hand eintippst.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "Ein Dateiformat für Partituren. BandWith liest daraus Akkordsymbole und Songtext.", see: "import-chords-and-lyrics" },
    { term: "iReal-Pro-Chart", definition: "Ein Akkordchart Takt für Takt mit Form, Tonart, Stil und Tempo, importiert über einen iReal-Pro-Link.", see: "import-from-ireal-pro" },
    { term: "Songansicht", definition: "Wie ein Song angezeigt wird. Auf seiner Seite: Songtext, Chart oder Noten, mit Akkorden an oder aus. Beim Spielen: Songtext, Text & Akkorde, Akkordchart, Noten oder Große Akkorde. Wird pro Gerät gemerkt.", see: "read-a-song" },
    { term: "Akkordchart", definition: "Nur die Akkorde: die Teile des Songs mit ihren Akkorden in Kästchen oder das iReal-Chart Takt für Takt.", see: "read-a-song" },
    { term: "Große Akkorde", definition: "Eine Ansicht des Songs beim Spielen: nur der Akkord für jetzt und der nächste, sehr groß.", see: "stage-mode" },
    { term: "Für die Band transponieren", definition: "Tonart, Chart und Akkorde eines Songs für alle verschieben, im Editor des Songs, unter Tonart und Akkorde.", see: "transpose-and-tempo" },
    { term: "Meine Notizen", definition: "Private Notizen und Dateien zu einem Song der Band, nur für dich sichtbar.", see: "my-notes-and-files" },
    { term: "Vorschlag", definition: "Der Vorschlag eines Mitglieds: ein neuer Song, eine Korrektur an Songtext oder Akkorden oder eine Notiz für die Band.", see: "review-song-suggestions" },
    { term: "Live", definition: "Beim Gig der schwarze Bildschirm zum Spielen: der aktuelle Song, die Setlist und am Tag selbst der Ablauf. Bei einer Probe öffnet sich derselbe Bildschirm mit **Proben**.", see: "stage-mode" },
    { term: "Leader", definition: "Beim Spielen der Band-Admin, dessen Songwechsel und Reihenfolge jedes Mitglied erreichen.", see: "lead-stage-mode" },
    { term: "Du folgst", definition: "Der Zustand eines Mitglieds beim Spielen: Der Bildschirm bleibt beim Song und an der Stelle des Leaders. Nach einem Blick auf einen anderen Song bringt „Jetzt zurück“ oder „Folgen“ ihn zurück.", see: "follow-in-stage-mode" },
    { term: "Taktlicht", definition: "Das visuelle Metronom: ein Aufleuchten bei jedem Schlag, im Takt auf allen Handys.", see: "stage-click" },
    { term: "Ablauf", definition: "Die Zeiten für Load-in, Soundcheck, Show und Ende, über der Setlist in Live.", see: "stage-mode" },
    { term: "Bodenmonitor", definition: "Der Song-Bildschirm auf einem Dual-Screen-Gerät, wie ein Laptop gefaltet: der Song auf der aufrechten Hälfte; Akkorde, Teile und Tasten auf der flachen Hälfte.", see: "stage-mode-on-devices" },
    { term: "Offline-Setlist", definition: "Die Kopie der Setlist eines Gigs oder einer Probe, die für Orte ohne Empfang auf deinem Handy bleibt: Songtexte, Akkorde, Gesangsstimmen und deine eigenen Notizen.", see: "live-mode-offline" },
    { term: "Gesangsstimme", definition: "Wer eine Zeile oder ein paar Wörter singt: Hauptstimme, Zweite Stimme, Chor, Alle oder Gesprochen, jede mit eigenem Aussehen.", see: "voice-parts" },
    { term: "Meine Stimme", definition: "Die Wahl über dem Text eines Songs, die die Zeilen, die du singst, hell hält und die anderen etwas abblendet. Alle zeigt jede Zeile gleich. Wird auf jedem Gerät gemerkt.", see: "highlight-my-part" },
    { term: "Einzählen", definition: "Die Zahlen auf jedem Handy, im Tempo und in der Taktart des Songs, bevor die Band einsetzt: 1 2 3 4 im 4/4.", see: "count-in" },
    { term: "Mitlaufende Markierung", definition: "Beim Spielen leuchten der Akkord für jetzt und die Zeile, die gerade gesungen wird, im Takt mit dem Leader. Am Anfang an; jedes Gerät kann sie in den Optionen ausblenden.", see: "follow-the-tempo" },
  ],
};

export default music;
