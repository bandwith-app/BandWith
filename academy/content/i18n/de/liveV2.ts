import type { AreaText } from '../../types';

/** The new Live (docs switch live-v2): the texts of ../../liveV2.ts, same ids and block order. */
export const liveV2Texts: AreaText['articles'] = [
  {
    id: "live-v2-screen",
    title: "Der Song-Bildschirm: Leiste, Song und Tasten",
    summary: "Was auf dem Song-Bildschirm ist: die Leiste oben, der Song, die Tasten unten, und was sich auf breiten Bildschirmen ändert.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["live-bildschirm", "leiste", "transport", "zurück", "weiter", "spalte", "deck", "ende der setlist", "offline"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "Tippe am Gig-Tag beim Gig auf **Live** (bei einer Probe heißt der Button **Proben**): Der Bildschirm öffnet sich auf dem Song. Eine Leiste oben sagt, wo die Band in der Setlist ist, der Song füllt die Mitte, und unten sitzen die großen Tasten. Alles andere ist in **Optionen** (siehe [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "Vor dem ersten Song: der Song mit seinen Akkordzeilen, das Tempo des Einzählens neben der Tonart, und Play." },
      {
        type: "list",
        title: "Die Leiste oben",
        items: [
          "Ganz oben klein, wer leitet: **Du leitest** für den Admin, **Du folgst** und der Name des Leaders für Mitglieder. Darunter der Platz des Songs in der Setlist und sein Titel, zum Beispiel 04/12 Superstition. Ein heute ausgelassener Song ist durchgestrichen.",
          "Unter dem Titel stehen Tonart und BPM, dann **Weiter** und der Titel des nächsten Songs oder **Letzter Song**. Beim Admin, der leitet, stehen dort die BPM des Einzählens, zum Beispiel „Einzählen · 100 BPM“. Heute ausgelassene Songs werden übergangen, und jeder Song behält seine Nummer.",
          "Ein dünner Balken mit einem Stück pro Teil des Songs. Während die Band spielt, leuchtet der Teil, der gerade läuft.",
          "Tippe auf die Leiste, um die Setlist zu öffnen. Du folgst dem Leader weiter, während du sie liest.",
          "Rechts sind zwei runde Tasten: **Optionen** und X (**Live beenden**; bei einer Probe **Probe verlassen**). Auf einem sehr schmalen Bildschirm ist nur **Optionen** da, mit dem Ausgang darin.",
          "Ohne Internet steht dort **Offline**, **Offline · Bluetooth** oder „Offline · …“ mit der Zeit, zu der die Songs auf dem Gerät gespeichert wurden.",
        ],
      },
      {
        type: "list",
        title: "Die Tasten unten",
        items: [
          "**Zurück** und **Weiter** gehen zum vorigen und zum nächsten Song. Auf einem schmalen Bildschirm sind es nur Pfeile. Während ein Song läuft, halte die Taste eine halbe Sekunde gedrückt, um zu wechseln: Ein kurzes Tippen zeigt nur **Zum Songwechsel gedrückt halten**.",
          "Die Taste in der Mitte ändert sich mit dem Moment. Für den Admin, der leitet, ist sie **Play**. Während der Song läuft, steht dort **Läuft**; in der Probe ist sie **Pause**, dann **Fortsetzen**. Bei einem Song ohne BPM steht dort **Du leitest** (siehe [[live-v2-lead-a-song]]).",
          "**Stopp** hat daneben seinen eigenen Platz, für den Admin, der leitet, und ist aus, wenn nichts läuft. Halte die Taste gedrückt, um den Song für alle zu stoppen; beim Einzählen genügt ein Tipp.",
          "Ist ein Song zu Ende, steht auf dem Bildschirm **Ende des Songs**, und die Band bleibt dort. Die mittlere Taste der Leitung wird zu **Von vorn**, um ihn noch einmal zu spielen; mit **Weiter** genügt ein Tipp zum nächsten.",
          "Für ein Mitglied ist sie **Du folgst**, **Jetzt zurück** oder **Folgen** (siehe [[live-v2-follow-the-leader]]). Bei einem Song mit Tempo hat das Mitglied daneben auch das Taktlicht: das Tempo mit **Licht** darunter (**Taktlicht** auf breiten Bildschirmen), ein Tipp startet oder stoppt es (siehe [[stage-click]]).",
        ],
      },
      {
        type: "list",
        title: "Über dem Song",
        items: [
          "**Als Nächstes**, gegen Ende des Songs (siehe [[live-v2-up-next]]).",
          "Deine eigenen Notizen zum Song, wenn sie eingeschaltet sind (siehe [[my-notes-and-files]]).",
          "Wenn der letzte Song der Setlist zu Ende gespielt ist, **Ende der Setlist** und **Live beenden** (bei einer Probe **Probe verlassen**).",
        ],
      },
      {
        type: "list",
        title: "Ruhe beim Spielen",
        items: [
          "Solange der Song-Bildschirm offen ist, erscheinen die Mitteilungen von BandWith nicht und machen keinen Ton: Sie warten im Eingang mit der roten Zahl, und nach dem Schließen sagt eine Zeile, wie viele kamen. Dasselbe gilt sonst in der App, solange ein Song, ein Klick oder ein Einzähler läuft. Auch die Losfahr-Erinnerung des Handys wird zurückgehalten: Verstreicht ihre Zeit, während du spielst, erscheint sie danach nicht.",
          "Unter Android tippst du einmal auf **Erlauben** neben **Anrufe und Mitteilungen beim Spielen stummschalten** und schaltest den Zugriff für BandWith ein. Von da an geht Nicht stören beim Spielen an und danach wieder aus: Anrufe und andere Apps bleiben stumm. Unter Android 10 bis 14 klingelt eine App, die du bei Nicht stören zulässt, trotzdem. Auf einem älteren Handy kann ein Anruf trotzdem auf dem Bildschirm erscheinen, und wenn dein eigenes Nicht stören schon an ist, entscheidet es, wer klingeln darf. Wecker klingeln trotzdem. Nach drei Stunden ohne Berührung, ohne neuen Song und ohne dass etwas spielt, klingeln Anrufe wieder, bis zur nächsten Berührung oder zum nächsten Song.",
          "Auf iPhone und iPad kann eine App keine Anrufe stummschalten. Tippe auf **So geht’s** neben **Anrufe beim Spielen stummschalten**: Mit diesen Schritten richtest du einmal einen Fokus nur für BandWith ein, der von selbst angeht, solange BandWith offen ist. Lass Dringliche Mitteilungen darin aus: Sind sie an, melden sich Erinnerungen und Lieferungen trotzdem. Dein eigenes Nicht stören bleibt, wie es ist.",
          "Auf einem Computer schaltest du Nicht stören selbst ein: Eine Webseite kann andere Programme nicht stummschalten.",
          "Die Zeile erscheint vor dem ersten Song, nie über einem, der schon läuft. Hast du sie geschlossen, findest du sie unter **Band** › **Du & Einstellungen** › **Mitteilungen**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Leitet. Die mittlere Taste ist **Play** (in der Probe danach **Pause**), daneben ist **Stopp**, und der Wechsel zu einem anderen Song bewegt die ganze Band." },
          { role: "member", text: "Folgt. Die mittlere Taste ist **Du folgst**, und der Wechsel zu einem anderen Song ist ein Blick, der von selbst zum Song des Leaders zurückgeht." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "Die Leiste, der Song und die Tasten, wie oben beschrieben." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "Auf einem breiten Bildschirm im Querformat und auf einem Dual-Screen-Handy, aufgeklappt wie ein Buch, zeigt eine Spalte neben dem Song den Ort, **Setlist** mit allen Songs (der aktuelle hervorgehoben, der nächste umrandet, mit **Als Nächstes** und seinem Einstieg), den Akkord für jetzt und den nächsten in groß, wo die Band ist („Strophe 1 · Takt 7“) und eine Karte der Teile. Tippe in der Spalte auf einen Song, um dorthin zu gehen. Eine Titelzeile über dem Song zeigt **Du leitest**, **Du folgst**, **Vorschau** oder **Auf eigene Faust**. **Optionen** rückt ans Ende der unteren Reihe.",
          },
          {
            devices: ["tablet"],
            text: "Auf einem Tablet im Hochformat zeigt ein Deck über dem Song einen Punkt pro Song der Setlist, die Titelzeile, den Akkord für jetzt und den nächsten in groß, wo die Band ist, die Teile mit Namen und den Einstieg des nächsten Songs. Der Songtext läuft in zwei Spalten, wenn der Bildschirm breit genug ist.",
          },
          {
            devices: ["duoLaptop"],
            text: "Der Song ist auf der aufrechten Hälfte. Die flache Hälfte zeigt den Akkord für jetzt und den nächsten, wo die Band ist, die Karte der Teile, den Einstieg des nächsten Songs und die Tasten.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-options",
    title: "Optionen auf dem Song-Bildschirm: Ansichten, Textgröße und Werkzeuge",
    summary: "Alles im Blatt Optionen des Song-Bildschirms, Zeile für Zeile.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["optionen", "große akkorde", "textgröße", "transponieren", "mitlaufende markierung", "nächster akkord", "verbindung", "vollbild", "live beenden"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-arrangement"],
    body: [
      {
        type: "p",
        text: "Tippe auf **Optionen** in der Leiste, oder am Ende der unteren Reihe auf einem breiten Bildschirm. Das Blatt enthält alles, was du nicht in jedem Takt brauchst. Eine Zeile erscheint nur, wenn sie zum Song und zu dir passt.",
      },
      {
        type: "table",
        head: ["Zeile", "Was sie tut"],
        rows: [
          ["**Song für alle stoppen**", "Sichtbar, solange ein Song oder das Einzählen läuft, für den, der leitet: stoppt mit einem Tipp, falls dir das Halten von **Stopp** schwerfällt."],
          [
            "**Songtext**, **Text & Akkorde**, **Akkordchart**, **Große Akkorde**",
            "Die Ansicht des Songs. Angeboten werden nur die Ansichten, die dieser Song hat. **Große Akkorde** zeigt den Akkord für jetzt und den nächsten sehr groß anstelle des Songs. Sie wird für einen Song mit Akkorden und BPM angeboten, und die Wahl bleibt auf diesem Gerät.",
          ],
          ["**Textgröße**", "− und + machen den Text des Songs kleiner oder größer."],
          ["**Meine Tonart**", "− und + verschieben die Akkorde um einen Halbton nach unten oder oben, nur für dich. Zu sehen, wenn der Song Akkorde hat."],
          ["**Arrangement**", "Nur Admins: die Reihenfolge, in der die Teile des Songs gespielt werden (siehe [[live-v2-arrangement]])."],
          ["**Mitlaufende Markierung**", "Eingeschaltet leuchtet der Akkord für jetzt auf, während die Band spielt. Ausgeschaltet ist er auf diesem Gerät verborgen (siehe [[live-v2-chords-on-the-beat]])."],
          ["**Nächsten Akkord zeigen**", "**Aus**, **½ Schlag** oder **1 Schlag**: wie früh der nächste Akkord umrandet wird, auf diesem Gerät."],
          ["**Vereinfachte Akkorde**", "An, verschwinden Durchgangsakkorde (ein Schlag oder kürzer) aus dem Akkordchart und dem Text auf diesem Gerät; der Akkord davor klingt weiter. Am Anfang aus."],
          ["**Verbindung**", "**Internet** und **Bluetooth**: Ein leuchtender Punkt heißt, dass diese Verbindung zur Band gerade funktioniert."],
          ["**Für Proben**", "**Taktlicht** startet oder stoppt das Taktlicht. **Einzählen** öffnet die Optionen zum Einzählen (siehe [[stage-click]] und [[count-in]])."],
          ["**Während der Song läuft**", "**Wiederholen** und **Tap Tempo** des Leaders, sichtbar während die Band den Song spielt (siehe [[live-v2-lead-a-song]])."],
          ["Deine Notizen", "Der Schalter und die Tasten für deine eigenen Notizen zu diesem Song (siehe [[my-notes-and-files]])."],
          ["**Regie: Audio von hier**", "Admins und das für das Event als Regie gewählte Mitglied: macht dieses Gerät zu dem, das das Audio der Songs abspielt (siehe [[stage-manager]]). Sobald es spielt, sind seine Bedienelemente wieder auf dem Bildschirm."],
          ["**Vollbild**", "Der Song nutzt den ganzen Bildschirm. Die Leiste und die Tasten bleiben."],
          ["**Live beenden**", "Schließt den Song-Bildschirm. Bei einer Probe heißt die Zeile **Probe verlassen**."],
        ],
      },
    ],
  },
  {
    id: "live-v2-lead-a-song",
    title: "Einen Song leiten: Play, hierher synchronisieren und Tap Tempo",
    summary: "Zähle als leitender Admin die Band mit einer Taste ein, bring alle an eine Stelle im Song und gib das Tempo durch Tippen vor.",
    roles: ["admin"],
    kind: "task",
    keywords: ["play", "einzählen", "stopp", "erster akkord", "hierher synchronisieren", "lange drücken", "tap tempo", "wiederholen", "loslassen", "weiter", "playback", "track + band"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-step-songs", "count-in", "song-live-settings"],
    body: [
      {
        type: "p",
        text: "Als Admin, der leitet, startest du jeden Song mit einer Taste. Die Band wird eingezählt, dann folgt jedes Handy dem Song ab Takt 1.",
      },
      {
        type: "steps",
        title: "Einen Song starten",
        items: [
          "Geh mit **Weiter**, **Zurück** oder über die Setlist zum Song.",
          "Tippe auf **Play**. Unter dem Songtitel liest du das Tempo des Einzählens, zum Beispiel „Einzählen · 100 BPM“.",
          "Achte auf das Einzählen: Es läuft auf jedem Handy. Auf dem letzten Schlag zeigt der Bildschirm **Erster Akkord** mit dem Akkord, auf dem es losgeht.",
          "Spiel: Der Song beginnt für alle in Takt 1. Um ihn für die ganze Band zu stoppen, hältst du **Stopp** neben der mittleren Taste gedrückt: Ein versehentlicher Tipp bricht den Song nicht ab. Beim Einzählen genügt ein Tipp. In der Probe ist die mittlere Taste **Pause**, dann **Fortsetzen** ab diesem Takt oder **Von vorn** (siehe [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** gibt es bei jedem Song mit BPM, auch mit Playback oder während die Regie das Audio abspielt. Die Datei der Regie startet passend zu Takt 1 der Band, und in der Mitte liest du **Track + Band**, solange dieser Track läuft.",
          "Ein Song ohne BPM kann nicht eingezählt werden: Die Taste zeigt **Du leitest**, und die Band folgt dir trotzdem von Song zu Song. Wie du die BPM einträgst, siehe [[song-live-settings]].",
          "Wer einzählt, die App oder jemand aus der Band, legst du in den Optionen zum Einzählen fest (siehe [[count-in]]).",
        ],
      },
      {
        type: "steps",
        title: "Die Band an eine Stelle im Song bringen",
        items: [
          "Halte, während die Band den Song spielt, einen Takt, eine Zeile oder einen Teil gedrückt.",
          "Prüfe die Stelle: Sie wird markiert, und eine Karte fragt **Band hierher synchronisieren?**",
          "Tippe auf **Band hierher synchronisieren**. Alle springen an diese Stelle, auf den nächsten Schlag. **Abbrechen** lässt die Band, wo sie ist.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Ein einfaches Tippen auf den Song bewegt niemanden, also kann eine versehentliche Berührung die Band nicht verschieben. Die Karte verschwindet nach 8 Sekunden ohne Antwort von selbst.",
      },
      {
        type: "steps",
        title: "Das Tempo durch Tippen vorgeben",
        items: [
          "Öffne **Optionen**, während die Band den Song spielt.",
          "Tippe unter **Während der Song läuft** viermal gleichmäßig im Takt auf **Tap Tempo**. Nach dem ersten Tippen zählt die Taste herunter: **Noch 3-mal tippen**.",
          "Lies nach dem vierten Tippen die neuen BPM auf der Taste. Die Bildschirme der Band folgen ihnen, und niemand verliert seine Stelle im Song.",
        ],
      },
      {
        type: "list",
        title: "Einen Teil wiederholen oder warten",
        items: [
          "**Wiederholen**, neben **Tap Tempo**, wiederholt den laufenden Teil (ein Vamp, ein Solo), bis du auf **Loslassen** tippst. Während er sich wiederholt, steht **Loslassen** auch über dem Song.",
          "Bei einer Fermate wartet der Song auf dich: Tippe über dem Song auf **Weiter**.",
          "Mit einem Pedal bringt ein Tritt, während die Band den Song spielt, alle zum nächsten oder vorigen Teil, auf den Schlag. Im ersten und im letzten Teil hältst du es gedrückt, um zum Song davor oder danach zu gehen.",
        ],
      },
    ],
  },
  {
    id: "live-v2-follow-the-leader",
    title: "Dem Leader folgen, vorausschauen und zurückkommen",
    summary: "Folge als Mitglied dem Song und der Position des Leaders, schau kurz auf einen anderen Song oder bleib auf eigene Faust.",
    roles: ["member"],
    kind: "task",
    keywords: ["folgen", "du folgst", "blick", "vorschau", "jetzt zurück", "hier bleiben", "auf eigene faust", "zurück zu live"],
    related: ["live-v2-screen", "live-v2-step-songs", "live-v2-chords-on-the-beat", "stage-bluetooth-sync"],
    body: [
      {
        type: "p",
        text: "Wenn du den Song-Bildschirm öffnest, folgst du dem Leader. Noch niemand da? In der Mitte steht **Warte auf den Leader**, und du blätterst selbst. Sobald der Leader da ist, wechselt der Song auf deinem Bildschirm mit ihm, und während die Band spielt, läuft die Markierung mit der Musik. Ein Schalter gilt für beides: der Button in der Mitte, **Du folgst**. Verliert dein Gerät das Netz, steht dort **Kein Netz**, und es folgt von selbst wieder, sobald das Netz zurück ist.",
      },
      {
        type: "steps",
        title: "Auf einen anderen Song schauen",
        items: [
          "Tippe auf **Weiter** oder **Zurück**, wische den Song zur Seite, oder tippe auf die Leiste und wähle einen Song aus der Setlist.",
          "Schau auf die Leiste: Sie zeigt **Vorschau**, und ein Ring zählt herunter. Die mittlere Taste zeigt **Jetzt zurück**, darunter die verbleibenden Sekunden.",
          "Warte: Nach 8 Sekunden geht dein Bildschirm zurück zum Song des Leaders, an die Stelle, an der die Band ist. Jede Berührung startet die 8 Sekunden neu.",
          "Tippe auf **Jetzt zurück**, um sofort zurückzugehen.",
        ],
      },
      {
        type: "steps",
        title: "Auf eigene Faust bleiben",
        items: [
          "Tippe in der Leiste auf **Hier bleiben**, während du auf einen anderen Song schaust. Die Leiste zeigt **Auf eigene Faust**, und nichts bewegt deinen Bildschirm.",
          "Tippe auf **Folgen**, um zur Band zurückzugehen.",
        ],
      },
      {
        type: "list",
        items: [
          "Auch ein Tippen auf **Du folgst** bringt dich auf eigene Faust, jederzeit.",
          "Der Blick auf einen anderen Song ändert nur deinen Bildschirm. Der Leader und der Rest der Band sehen ihn nicht.",
          "Unter **Du folgst** liest du **Track + Band**, solange das Playback des Songs läuft.",
          "Ohne Internet folgst du weiter über Bluetooth, wenn das Handy des Leaders in der Nähe ist (siehe [[stage-bluetooth-sync]]).",
        ],
      },
    ],
  },
  {
    id: "live-v2-chords-on-the-beat",
    title: "Der Akkord für jetzt, auf seinem Schlag beleuchtet",
    summary: "Während die Band spielt, leuchtet der Akkord für jetzt auf seinem Schlag auf, und der nächste wird etwas früher umrandet.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["akkord-sync", "markierung", "mitlaufende markierung", "nächster akkord", "halber schlag", "große akkorde", "jetzt", "weiter"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader"],
    body: [
      {
        type: "p",
        text: "Während die Band einen Song spielt, leuchtet der Akkord, der jetzt dran ist, auf seinem Schlag auf, im Akkordchart und in den Akkorden über dem Text. Der Takt, in dem er steht, bleibt leicht hervorgehoben. Die Zeile, die gerade gesungen wird, ist eingefärbt, mit einem schmalen Balken an ihrem linken Rand, damit du deine Stelle auf einen Blick findest. Auf dem Bildschirm verschiebt sich nichts und nichts ändert seine Größe.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "G leuchtet auf seinem Schlag in der Akkordzeile der Strophe, die Zeile leicht hervorgehoben und die gesungene Zeile eingefärbt, mit dem Balken am Rand." },
      {
        type: "list",
        items: [
          "Akkorde, die als Zeile oben in einem Teil stehen, zum Beispiel ♪ [Am] [F] [C] [G], sind die Akkordfolge dieses Teils: Sie wiederholen sich Takt für Takt unter den gesungenen Zeilen, und die Zeile bleibt leicht hervorgehoben, solange sie läuft. Taktstriche (|) oder eine breitere Lücke markieren die Takte; ohne sie ist jeder Akkord ein Takt.",
          "Eine Zeile, nach der nichts gesungen wird, etwa ein Intro oder ein Solo, spielt ihre Takte so oft, wie ihr „x2“, „(x3)“ oder „repeat“ sagt. Wörter wie „to top“ oder „D.C.“ werden angezeigt, nicht gespielt.",
          "Ein Teil ohne eigene Akkorde, etwa eine zweite Strophe, spielt die Zeile des letzten Teils derselben Art. Sein Akkord erscheint in **Große Akkorde** und auf breiten Bildschirmen neben dem Song; im anderen Teil leuchtet nichts.",
          "Der nächste Akkord wird etwas früher umrandet, damit du den Wechsel kommen siehst. Eine Wiederholung des laufenden Akkords wird nicht umrandet.",
          "Wähle in **Optionen** unter **Nächsten Akkord zeigen**, wie früh: **Aus**, **½ Schlag** oder **1 Schlag**. Am Anfang ist es **½ Schlag**.",
          "**Vereinfachte Akkorde** in **Optionen** blendet Durchgangsakkorde, einen Schlag oder kürzer, im Akkordchart und im Text auf diesem Gerät aus. Der Akkord davor bleibt der zu spielende. Am Anfang ist es aus.",
          "**Mitlaufende Markierung** in **Optionen** verbirgt die Markierung auf diesem Gerät. Am Anfang ist sie eingeschaltet.",
          "Beide Einstellungen bleiben auf dem Gerät, nicht in deinem Konto.",
          "**Große Akkorde** in **Optionen** zeigt nur den Akkord für jetzt und den nächsten, sehr groß.",
          "Dafür braucht es einen Song mit Akkorden und BPM, den der Leader mit **Play** gestartet hat (siehe [[live-v2-lead-a-song]]).",
        ],
      },
      {
        type: "devices",
        rows: [
          {
            devices: ["tablet", "web", "duoBook", "duoLaptop"],
            text: "Der Akkord für jetzt und der nächste stehen auch groß neben, über oder unter dem Song, mit den Schlägen bis zum Wechsel.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-step-songs",
    title: "Zu einem anderen Song gehen: Tasten, Wischen, Pedale und Rückgängig",
    summary: "Vier Wege zum nächsten oder vorigen Song beim Spielen, und wie der Leader ein Wischen zurücknimmt.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["wischen", "pedal", "seitenwender", "nächster song", "voriger song", "rückgängig", "pfeiltasten", "bild ab"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Auf diesem Bildschirm gibt es vier Wege zu einem anderen Song. Heute ausgelassene Songs werden übersprungen.",
      },
      {
        type: "list",
        items: [
          "Tippe unten auf **Weiter** oder **Zurück**. Während ein Song läuft, halte die Taste eine halbe Sekunde gedrückt.",
          "Wische den Song zur Seite: nach links für den nächsten Song, nach rechts für den vorigen.",
          "Tritt auf ein Seitenwender-Pedal oder drücke eine Taste: → und Bild ab gehen zum nächsten Song, ← und Bild auf zum vorigen, in jeder Ansicht. Bei Noten, deren Seiten stehen bleiben, blättern sie zuerst deren Seiten um. Während ein Song läuft, hält die Person, die führt, gedrückt: Ein einzelner Tritt wechselt nie den Song.",
          "Tippe auf die Leiste und wähle einen Song aus der Setlist.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Jeder Schritt bewegt die ganze Band. Nach einem Wischen erscheint 3 Sekunden lang **Band zu … bewegt · Rückgängig**: Tippe darauf, um die Band zum Song davor zurückzubringen. Während ein Song läuft, wechselt dein Wischen den Song nicht: Nimm **Zurück**, **Weiter** oder die Setlist. Wenn nichts läuft oder in der Pause wechselt es ihn. Während die Band einen Song spielt oder der Song pausiert ist, geht das Pedal stattdessen durch seine Teile (siehe [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "Ein Schritt ist ein Blick auf einen anderen Song: Dein Bildschirm geht von selbst zum Song des Leaders zurück (siehe [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Ein Wischen zählt nur, wenn es klar seitwärts geht und nicht am Bildschirmrand beginnt, also wechselt das Scrollen im Songtext nicht den Song. Auf einem Chart, das breiter als der Bildschirm ist, oder auf vergrößerten Seiten bewegt der Finger seitwärts nur sie, und der Song bleibt.",
      },
    ],
  },
  {
    id: "live-v2-up-next",
    title: "Als Nächstes: der nächste Song und wer ihn beginnt",
    summary: "Gegen Ende eines Songs zeigt eine Karte Tonart, BPM und Einstieg des nächsten Songs und sagt dir, wenn du anfängst.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["als nächstes", "einstieg", "wer fängt an", "du fängst an", "erster akkord", "nächster song", "tonart", "übergang"],
    related: ["live-v2-screen", "live-v2-lead-a-song", "live-v2-step-songs"],
    body: [
      {
        type: "p",
        text: "Während die Band einen Song spielt, zeigt in seinem letzten Teil oder in seinen letzten 8 Takten eine Karte über dem Song **Als Nächstes**. Die Leiste nennt den nächsten Song schon; die Karte ergänzt, was du brauchst, um ihn zu beginnen.",
      },
      {
        type: "list",
        items: [
          "Tonart und BPM des nächsten Songs.",
          "Sein Einstieg, wenn der Song einen hat: wer anfängt, wie (Einzählen, Drum-Fill, ein Akkord, einzelner Ton, Pad, der Track oder freier Einstieg), auf welchem Akkord, wie viele Takte und Schläge lang, und eine kurze Notiz. Zum Beispiel „Sam fängt an: Drum-Fill · auf Em7 · 1 Takt“.",
          "Wenn der Einstieg dich nennt, über dein Konto oder das Instrument, das du spielst, ist die Karte mit der Markierungsfarbe gefüllt und zeigt **Du fängst an**.",
          "Die Setlist eines Gigs kann für einen Song einen eigenen Einstieg haben. Er gilt vor dem des Songs, Angabe für Angabe.",
          "Auf dem letzten Schlag des Einzählens zeigt **Erster Akkord** den Akkord des Einstiegs, sonst den ersten Akkord des Songs.",
          "Heute ausgelassene Songs zählen nicht: Die Karte zeigt den nächsten Song, den die Band spielt.",
          "Der letzte Song hat keine Karte. Wenn er zu Ende gespielt ist, zeigt der Bildschirm **Ende der Setlist**.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["tablet", "web", "duoBook"], text: "Im Querformat steht der Einstieg auch unter dem nächsten Song in der Setlist-Spalte." },
          { devices: ["tablet", "duoLaptop"], text: "Auf einem Tablet im Hochformat und auf der flachen Hälfte eines wie ein Laptop gefalteten Dual-Screen-Handys steht der Einstieg des nächsten Songs den ganzen Song über auf dem Deck: eine gefüllte Karte **Du fängst an**, wenn du dran bist, sonst eine Zeile." },
        ],
      },
    ],
  },
  {
    id: "live-v2-arrangement",
    title: "Die Reihenfolge ändern, in der die Teile eines Songs gespielt werden",
    summary: "Lege als Admin die Reihenfolge der Teile eines Songs nur für heute Abend oder für immer fest, über Optionen auf dem Song-Bildschirm.",
    roles: ["admin"],
    kind: "task",
    keywords: ["arrangement", "reihenfolge der teile", "kurze version", "nur heute abend", "immer", "refrain wiederholen", "strophe auslassen", "wie notiert"],
    related: ["live-v2-options", "live-v2-lead-a-song", "lyrics-and-chords-format"],
    body: [
      {
        type: "p",
        text: "Das Arrangement eines Songs ist die Reihenfolge, in der die Band seine Teile spielt: den Refrain wiederholen, eine Strophe weglassen, heute Abend eine kurze Version spielen. Die Markierung, die Takte, die Zeilen und die Akkorde folgen dieser Reihenfolge auf jedem Handy.",
      },
      {
        type: "steps",
        items: [
          "Geh auf dem Song-Bildschirm zum Song und tippe auf **Optionen**.",
          "Tippe auf **Arrangement**. Die Zeile zeigt die Reihenfolge, die jetzt gespielt wird.",
          "Verschiebe unter **Reihenfolge** einen Teil mit den Pfeilen nach oben oder unten, oder nimm ihn mit × heraus.",
          "Tippe unter **Teil hinzufügen** auf den Namen eines Teils, um ihn ans Ende der Reihenfolge zu setzen. Tippe noch einmal, um ihn ein weiteres Mal zu spielen.",
          "Wähle unter **Speichern für** **Nur heute Abend** (die Setlist dieses Gigs) oder **Immer** (den Song selbst).",
          "Tippe auf **Speichern**.",
        ],
      },
      {
        type: "list",
        items: [
          "**Wie notiert** setzt die Reihenfolge auf den Song zurück, wie er notiert ist. Tippe auf **Speichern**, damit es so bleibt.",
          "Die Reihenfolge von heute Abend gilt vor der des Songs, als Ganzes. Das Blatt sagt, welche gilt: „Heute Abend gilt eine eigene Reihenfolge.“ oder „Der Song hat eine eigene Reihenfolge.“",
          "Die Zeile gibt es bei einem Song mit mindestens zwei Teilen.",
          "Ein Song, der mit Playback gespielt wird, behält die Reihenfolge der Aufnahme: Die Zeile zeigt **Wie die Aufnahme**, und im Blatt gibt es nichts zu ändern.",
          "Bei einer Probe gibt es kein **Nur heute Abend**: Die Reihenfolge wird am Song gespeichert.",
          "Das Gerät der Regie spielt für einen Song mit eigener Reihenfolge keine Audiodatei ab.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Ist die Aufnahme des Songs gekürzt und sind ihre Teile markiert (siehe [[live-v2-track-sections]]), folgen die Bildschirme diesen Teilen und das Gerät des Stage-Managers spielt die Datei trotzdem ab. Eine eigene Reihenfolge oder **Wie notiert** hat Vorrang: Dann spielt keine Datei.",
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Legt die Reihenfolge über **Optionen** fest." },
          { role: "member", text: "Folgt der Reihenfolge auf dem Bildschirm. In **Optionen** gibt es keine Zeile **Arrangement**." },
        ],
      },
    ],
  },
  {
    id: "live-v2-tempo-map",
    title: "Das Tempo einer Aufnahme, ihren Takt 1 und ihre Wechsel finden",
    summary: "Als Admin lässt du die App die Datei des Songs anhören: In Track findet sie BPM, Takt 1 und die Tempowechsel, damit jeder Bildschirm ihm Takt für Takt folgt.",
    roles: ["admin"],
    kind: "task",
    keywords: ["tempo-map", "tempowechsel", "playback", "sequenz", "klickspur", "klick", "midi", "daw", "takt 1", "erste eins", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Mit einer Datei am Song (Aufnahme oder Playback) kann die App sie anhören und BPM, Takt 1 und jedes Anziehen oder Bremsen finden. Markierung, Akkorde, Taktlicht und Einzählen folgen ihr dann auf jedem Handy Takt für Takt.",
      },
      {
        type: "steps",
        title: "Das Tempo finden",
        items: [
          "Öffne die Seite des Songs und tippe auf **Optionen** (•••) und dort auf **Song ändern**. Unter **Details**, bei **Track**, tippe auf **Text mitlaufen lassen**. Beim ersten Mal hört die App die Datei auf deinem Gerät an: ein paar Sekunden, bei langen Songs länger.",
          "**Track** öffnet sich bei **Tempo**, mit dem Song auf seinen Takten gezeichnet. Tippe auf **Abspielen** mit eingeschaltetem **Klick**. Die App kann sich irren: Fällt der hohe Klick auf den ersten Schlag jedes Takts? Dann tippe auf **Im Tempo**. Wenn nicht, bringt dich **Nicht im Takt** zur 1.",
          "Ist das Tempo selbst falsch, zu schnell oder zu langsam? Öffne die Tempozeile und tippe auf **Halb** oder **Doppelt**, oder klopfe das Tempo auf **Tap**. **Neu suchen** hört die Datei noch einmal an.",
          "Lässt sich die Datei auf mehrere Arten zählen, wählst du: **Nehmen** übernimmt eine, **Behalten** lässt, was da ist, und jede hat ihren Button zum Anhören. Nennt der Song ein anderes BPM als die Datei, fragt die App, welches stimmt: **Playback-Tempo** oder **Song-Tempo**.",
          "Bei einer Stereodatei kann die App dann einen Klick auf einer Seite anbieten: **Klick hinzufügen** oder **Stereo lassen**. Tippe oben im Song auf **Speichern**: alles wird mit ihm gespeichert.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Ein YouTube-, Spotify- oder anderer Link lässt sich nicht anhören. Füge die Datei unter **Details** mit **Playback hinzufügen** hinzu, oder tippe auf **Zur Aufnahme spielen**, wenn der Song eine hat. Ohne Datei öffnet sich **Track** trotzdem, über **Song in Takten zählen**: die Takte laufen im Songtempo.",
      },
      {
        type: "steps",
        title: "Takt 1 setzen",
        items: [
          "Bei **Tempo** ist die 1 auf der Zeichnung des Songs Takt 1: dort endet das Einzählen und ab dort wird die Musik gezählt. Zieh sie auf den ersten Schlag.",
          "Unter der Antwort verschiebt **Die 1 verschieben** sie mit − und + um je einen Schlag, **Um eine Spur** nur wenig, und die Zeile sagt, wo Takt 1 beginnt. **Takt 1 anhören** spielt ihn mit Klick.",
        ],
      },
      {
        type: "list",
        title: "Tempowechsel",
        items: [
          "Zum Hinzufügen spiele ab oder tippe an der Stelle auf die Zeichnung des Songs, dann auf den Button, der dort einen Tempowechsel setzt. Jeder Wechsel hat seine Zeile mit Starttakt und Tempo. **Wechsel anhören** spielt ihn mit Klick, **Entfernen** nimmt ihn weg.",
          "Die App folgt der Datei, hört aber vielleicht ein Bremsen nur auf den letzten Schlägen nicht: füge diesen Wechsel von Hand hinzu.",
          "Wurde die Datei mit Klick gemacht? Unter **Exaktes Tempo aus deiner DAW** liest **Klickspur** den Klick allein und **MIDI-Datei** eine Standard-MIDI-Datei mit dem Tempo: beides ist exakt. Exportiere sie aus demselben Projekt wie die Datei.",
        ],
      },
      {
        type: "list",
        title: "Gut zu wissen",
        items: [
          "Takte, Takt 1 und Tempowechsel gehören zu dieser Datei. Legst du eine andere an den Song, bittet die Zeile **Text mitlaufen lassen**, das Tempo erneut zu prüfen.",
          "Das Einzählen nutzt das Tempo von Takt 1. Zählt das Playback selbst ein, sagt die App das unter **Einzählen**: **Dieses Einzählen nehmen** legt keine Klicks darüber. Spielt vor Takt 1 das Schlagzeug der Aufnahme selbst, schalte dort **Schlagzeug vor Takt 1** ein: Das Einzählen zeigt die Zahlen, und unser Klick bleibt stumm, sobald die Aufnahme zu hören ist, wenn das abspielende Handy sie bereit hat. Aktualisiere die App auf allen Handys.",
          "Ein Song ohne Tempowechsel läuft mit einem BPM.",
          "Die Tempowechsel gelten nicht, solange die Band ihre eigene Reihenfolge der Teile spielt (siehe [[live-v2-arrangement]]).",
          "Mit Pro kann die App den Klick auch getrennt spielen, auf einer Seite, im Takt mit dem Playback. Das Playback so, wie es ist, bleibt kostenlos.",
          "Das Playback wechselt die Tonart mit dem Song, sobald du seine angibst: unter **Ton**, **Diese Datei steht in**. Ein Playback über 7 Minuten kann die Tonart nicht wechseln.",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Track, bei Tempo: das in der Datei gefundene Tempo, Takt 1 und die Buttons zum Anhören." },
      {
        type: "note",
        tone: "privacy",
        text: "Die Datei wird auf deinem Gerät angehört. Klickspur und MIDI-Datei werden ebenfalls dort gelesen und nicht hochgeladen.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Spielbereit: was ein Song vor dem Gig braucht",
    summary: "Sieh bei einem Song und in einer Setlist, was die Bildschirme der Band brauchen, um jedem Song zu folgen, und als Admin, wie du es behebst.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["bereit für live", "takt 1", "tempo", "akkordzeilen", "track-länge", "punkte zu beheben", "setlist", "medley"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Vor dem Gig prüft BandWith, was die Bildschirme der Band brauchen, um jedem Song zu folgen. Im Menü des Songs zeigt die Zeile **Spielbereit** einen Haken oder wie viele Punkte zu beheben sind. Tippe darauf, um die Liste zu sehen. Für einen Admin ist jede Lösung ein Button, der den Editor des Songs bei diesem Schritt öffnet.",
      },
      {
        type: "table",
        head: ["Prüfung", "Bereit, wenn", "Wie ein Admin es behebt"],
        rows: [
          ["**Tempo**", "Der Song hat ein BPM. Ohne können die Bildschirme ihm nicht folgen.", "„Setz das Tempo: tippe es ein oder nimm es aus der Aufnahme.“ öffnet das **BPM** in **Details**."],
          ["**Takt 1**", "Der Song hat keine Datei zum Dazuspielen, oder Takt 1 ist in **Track** gesetzt (siehe [[live-v2-tempo-map]]). Ohne ihn können Playback und Bildschirme um das Einzählen versetzt sein.", "„Leg Tempo und Takt 1 fest, unter Track.“ führt zu **Details**, bei **Track**: tippe auf **Text mitlaufen lassen**."],
          ["**Akkorde**", "Der Song hat ein Akkordchart, Akkorde über dem Text oder Akkordzeilen (siehe [[live-v2-chords-on-the-beat]]). Mit nur dem Text wird nur der Text angezeigt. Ist nichts geschrieben, ist das nur ein Hinweis: Track und Taktlicht laufen trotzdem, und der Song zählt nicht als nicht bereit.", "Nichts zu beheben. Damit Akkorde leuchten, schreib sie über den Text oder in Zeilen, oder importiere ein Akkordchart."],
          ["**Text-Timing**", "In **Track** geprüft (siehe [[live-v2-sync-lines]]) oder aus der Songlänge geschätzt (nur zur Information). Eine neue oder geänderte Zeile muss vielleicht neu geprüft werden: das ist zu beheben, etwa „Zeile 9 · Tippe ihre Zeit noch einmal“.", "„Prüf, wo der Songtext einsetzt, unter Track.“ führt zu **Text mitlaufen lassen**, dann **Songtext**."],
          ["**Track-Länge**", "Der Track ist nicht viel kürzer als der Text, oder seine Teile in **Track** sagen, was er spielt (siehe [[live-v2-track-sections]]). Sonst würde eine gekürzte Version, etwa ein Medley, den ganzen Text auf weniger Zeit verteilen.", "„Prüf die Teile, unter Track.“ führt zu **Text mitlaufen lassen**, dann auf **Teile**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Spielbereit bei einem Song, dessen Track noch keinen Takt 1 hat: jede Prüfung, und wie ein Admin sie behebt." },
      {
        type: "list",
        title: "In einer Setlist",
        items: [
          "Die Setlist eines Gigs oder einer Probe zeigt eine Zeile wie „3 Songs sind nicht spielbereit“. Tippe darauf, um diese Songs zu sehen und was jedem fehlt.",
          "Wenn alle Songs bereit sind, steht dort **Alle Songs sind spielbereit**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "Die Setlist von heute Abend: Die Zeile unter den Songs sagt, dass ein Song nicht spielbereit ist." },
      {
        type: "note",
        tone: "tip",
        text: "Admins sehen, wie sich jeder Punkt beheben lässt, und jede Lösung öffnet den Editor des Songs bei diesem Schritt. Mitglieder sehen nur den Stand, mit **Admin Bescheid sagen**, um dem Admin zu schicken, was fehlt. Bei einer Setlist lesen sie „Eure Admins können das vor dem Gig beheben.“",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Textzeiten: prüfen, wo jede Zeile einsetzt",
    summary: "Als Admin siehst du, wo jede Textzeile auf den Takten des Songs landet, und korrigierst sie von Hand oder nach Gehör, damit die Bildschirme den Worten dort folgen, wo sie gesungen werden.",
    roles: ["admin"],
    kind: "task",
    keywords: ["zeilen synchronisieren", "mittippen", "takte pro zeile", "zeilen-timing", "songtext", "rückgängig", "5 s zurück", "geschätzt", "text geändert"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "**Track** setzt jede Zeile anhand der Akkorde und Teile auf die Takte. Hör einmal hin und korrigiere, was zu früh oder zu spät kommt: dann folgen die Bildschirme den Zeilen dort, wo sie gesungen werden.",
      },
      {
        type: "steps",
        title: "Den Songtext öffnen",
        items: [
          "Öffne die Seite des Songs und tippe auf **Optionen** (•••) und dort auf **Song ändern**. Unter **Details**, bei **Track**, tippe auf **Text mitlaufen lassen**.",
          "Tippe auf **Songtext**. Die Überschrift fragt **Läuft der Songtext mit?** Ein Punkt auf einem Reiter heißt, dort ist noch etwas zu prüfen.",
        ],
      },
      {
        type: "steps",
        title: "Anhören und eine Zeile verschieben",
        items: [
          "Tippe auf **Abspielen**: jede Zeile leuchtet auf ihrem Takt.",
          "Kommt eine Zeile zu früh oder zu spät? Tippe sie an und verschiebe sie mit − und +, um einen Schlag oder Takt. **Anhören** spielt von kurz davor.",
          "Wenn die Zeilen dort einsetzen, wo sie gesungen werden, tippe auf **Läuft mit**, dann oben im Song auf **Speichern**.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Track, bei Songtext: die Zeilen auf ihren Takten, mit den Buttons zum Verschieben und Anhören." },
      {
        type: "steps",
        title: "Einen Teil nach Gehör neu setzen",
        items: [
          "Tippe bei einem Teil auf **Nach Gehör**: er spielt, und du siehst die nächste anzutippende Zeile.",
          "Tippe auf den großen Button **Tap**, wenn jede Zeile beginnt. **Eins zurück** nimmt den letzten zurück.",
          "Nach der letzten Zeile des Teils endet das Markieren, und der Teil spielt noch einmal zum Anhören.",
        ],
      },
      {
        type: "steps",
        title: "Alle zu früh oder zu spät",
        items: [
          "Kommen alle Zeilen eine Spur zu früh oder zu spät? Dann sitzt Takt 1 falsch: zieh bei **Tempo** die 1, oder verschiebe sie mit **Um eine Spur** unter **Die 1 verschieben** (siehe [[live-v2-tempo-map]]).",
          "Die Zeilen wandern mit den Takten.",
        ],
      },
      {
        type: "steps",
        title: "Zwei Stimmen gleichzeitig",
        items: [
          "Wenn zwei Stimmen sich überlappen, schalte **Zusammen** zwischen ihren zwei Zeilen ein (da, wenn benachbarte Zeilen verschiedene Stimmen haben, im Text markiert). Beide leuchten bis zur nächsten Zeile.",
          "Tippe oben im Song auf **Speichern**.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Änderst du später die Worte, sagt die Zeile **Text mitlaufen lassen**: **Der Songtext ist anders: bitte prüfen**. Ein Song ohne Text zeigt **Füge dem Song einen Text hinzu, dann liegt er hier auf den Takten.**",
      },
      {
        type: "note",
        tone: "tip",
        text: "Überspringt die Datei einen Teil? Nimm ihn bei **Teile** heraus (siehe [[live-v2-track-sections]]): seine Zeilen fallen weg, und **Zurücksetzen** holt sie zurück.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Teile: mit der Datei abgleichen, auch bei gekürzter Version",
    summary: "Als Admin prüfst du, dass die Teile Takt für Takt zur Datei passen, und nimmst heraus, was eine Kurzfassung oder ein Medley-Stück überspringt.",
    roles: ["admin"],
    kind: "task",
    keywords: ["teile dieses tracks", "gekürzte version", "kurzversion", "medley", "playback", "track kürzer", "wie notiert"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Eine Datei, die Teile überspringt (Kurzfassung, Medley-Stück), passt nicht zum Song, wie er notiert ist. **Spielbereit** sagt dann „Der Track wirkt viel kürzer als der Text (eine gekürzte Version?).“ In **Track** bei **Teile** sagst du, was die Datei spielt: die Bildschirme folgen ihr auf jedem Handy Takt für Takt.",
      },
      {
        type: "steps",
        title: "Die Teile abgleichen",
        items: [
          "Öffne die Seite des Songs und tippe auf **Optionen** (•••) und dort auf **Song ändern**. Unter **Details**, bei **Track**, tippe auf **Text mitlaufen lassen**, dann auf **Teile**.",
          "Jeder Teil hat seine Takte: − und + machen ihn kürzer oder länger. Tippe einen Teil an, um ihn umzubenennen oder mit dem Papierkorb zu entfernen, wenn die Datei ihn überspringt.",
          "Zum Teilen spiele ab oder tippe an diesem Takt auf die Zeichnung, dann auf den Button, der dort einen Teil beginnt.",
          "Oder tippe auf **Beim Abspielen antippen**: die Datei spielt, und du tippst auf **Tap**, wenn jeder Teil beginnt. **Eins zurück** nimmt zurück, **Fertig** behält das Markierte.",
          "Tippe auf **Sie stimmen**, dann oben im Song auf **Speichern**.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Track, bei Teile: die Teile nacheinander, jeder in Takten." },
      {
        type: "list",
        title: "Gut zu wissen",
        items: [
          "Unter der Überschrift sagt die App, ob die Takte zur Datei passen.",
          "Die Zeilen eines entfernten Teils fallen weg: **Songtext** sagt wie viele, mit **Zurücksetzen**.",
          "**Rückgängig**, oben in **Track**, nimmt die letzte Änderung zurück.",
          "Die Teile gehören zu einer Datei. Legst du eine andere an den Song, prüfe sie erneut.",
          "Eine Reihenfolge, die die Band auf dem Song-Bildschirm setzt, oder **Wie notiert** dort, hat Vorrang vor den Teilen der Datei. Dann spielt das Abspielgerät keine Datei (siehe [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Gleicht die Teile im Editor des Songs ab, in **Track**." },
          { role: "member", text: "Folgt ihnen beim Spielen. Sieht, ob der Schritt erledigt ist, mit **Admin Bescheid sagen**." },
        ],
      },
    ],
  },
];
