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
        text: "Tippe bei einem Gig auf **Live** (bei einer Probe heißt der Button **Proben**): Der Bildschirm öffnet sich auf dem Song. Eine Leiste oben sagt, wo die Band in der Setlist ist, der Song füllt die Mitte, und unten sitzen die großen Tasten. Alles andere ist in **Optionen** (siehe [[live-v2-options]]).",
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
          "Ohne Internet steht dort **Offline**, **Offline · Band über Bluetooth** oder „Offline · Inhalte von …“ mit der Zeit, zu der die Songs auf dem Gerät gespeichert wurden.",
        ],
      },
      {
        type: "list",
        title: "Die Tasten unten",
        items: [
          "**Zurück** und **Weiter** gehen zum vorigen und zum nächsten Song. Auf einem schmalen Bildschirm sind es nur Pfeile.",
          "Die Taste in der Mitte ändert sich mit dem Moment. Für den Admin, der leitet, ist sie **Play**. Während der Song läuft, steht dort **Läuft**; in der Probe ist sie **Pause**, dann **Fortsetzen**. Bei einem Song ohne BPM steht dort **Du leitest** (siehe [[live-v2-lead-a-song]]).",
          "**Stopp** hat daneben seinen eigenen Platz, für den Admin, der leitet, und ist aus, wenn nichts läuft. Halte die Taste gedrückt, um den Song für alle zu stoppen; beim Einzählen genügt ein Tipp.",
          "Für ein Mitglied ist sie **Du folgst**, **Jetzt zurück** oder **Folgen** (siehe [[live-v2-follow-the-leader]]).",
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
          "Solange der Song-Bildschirm offen ist, erscheinen die Mitteilungen von BandWith nicht und machen keinen Ton: Sie warten im Eingang mit der roten Zahl, und nach dem Schließen sagt eine Zeile, wie viele kamen. Dasselbe gilt sonst in der App, solange ein Song, ein Klick oder ein Einzähler läuft.",
          "Unter Android tippst du einmal auf **Erlauben** neben **Anrufe und Mitteilungen beim Spielen stummschalten** und schaltest den Zugriff für BandWith ein. Von da an geht Nicht stören beim Spielen an und danach wieder aus: Anrufe und andere Apps bleiben stumm. Unter Android 10 bis 14 klingelt eine App, die du bei Nicht stören zulässt, trotzdem. Auf einem älteren Handy kann ein Anruf trotzdem auf dem Bildschirm erscheinen, und wenn dein eigenes Nicht stören schon an ist, entscheidet es, wer klingeln darf. Wecker klingeln trotzdem. Nach drei Stunden ohne Berührung, ohne neuen Song und ohne dass etwas spielt, klingeln Anrufe wieder, bis zur nächsten Berührung oder zum nächsten Song.",
          "Auf iPhone und iPad kann eine App keine Anrufe stummschalten. Tippe auf **So geht’s** neben **Anrufe beim Spielen stummschalten**: Mit diesen Schritten richtest du einmal einen Fokus nur für BandWith ein, der von selbst angeht, solange BandWith offen ist. Lass Dringliche Mitteilungen darin aus: Sind sie an, melden sich Erinnerungen und Lieferungen trotzdem. Dein eigenes Nicht stören bleibt, wie es ist.",
          "Auf einem Computer schaltest du Nicht stören selbst ein: Eine Webseite kann andere Programme nicht stummschalten.",
          "Die Zeile erscheint vor dem ersten Song, nie über einem, der schon läuft. Hast du sie geschlossen, findest du sie unter **Band** › **Mitteilungen**.",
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
          "Wie die Band zählt, stellst du in den Optionen zum Einzählen ein (siehe [[count-in]]).",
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
          "Mit einem Pedal bringt ein Tritt, während die Band den Song spielt, alle zum nächsten oder vorigen Teil, auf den Schlag.",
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
        text: "Während die Band einen Song spielt, leuchtet der Akkord, der jetzt dran ist, auf seinem Schlag auf, im Akkord-Chart und in den Akkorden über dem Text. Der Takt, in dem er steht, bleibt leicht hervorgehoben. Die Zeile, die gerade gesungen wird, ist eingefärbt, mit einem schmalen Balken an ihrem linken Rand, damit du deine Stelle auf einen Blick findest. Auf dem Bildschirm verschiebt sich nichts und nichts ändert seine Größe.",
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
          "Tippe unten auf **Weiter** oder **Zurück**.",
          "Wische den Song zur Seite: nach links für den nächsten Song, nach rechts für den vorigen.",
          "Tritt auf ein Seitenwender-Pedal oder drücke eine Taste: → und Bild ab gehen zum nächsten Song, ← und Bild auf zum vorigen, in jeder Ansicht. Bei Noten, deren Seiten stehen bleiben, blättern sie zuerst deren Seiten um.",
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
    summary: "Lass die App als Admin die Aufnahme des Songs anhören: Sie findet die BPM, wo Takt 1 ist und wo das Tempo wechselt, damit jeder Bildschirm ihr Takt für Takt folgt.",
    roles: ["admin"],
    kind: "task",
    keywords: ["tempo-map", "tempowechsel", "playback", "sequenz", "klickspur", "klick", "midi", "daw", "takt 1", "erste eins", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Hat der Song eine Aufnahme, kann die App sie anhören und die BPM, Takt 1 und jedes Schneller- oder Langsamerwerden finden. Die Markierung, die Akkorde, das Taktlicht und der Einzähler folgen dann der Aufnahme Takt für Takt auf jedem Handy.",
      },
      {
        type: "steps",
        title: "Das Tempo finden",
        items: [
          "Öffne die Seite des Songs und tippe auf **Song ändern**. Öffne in **Details** **Tempo & Playback**.",
          "Tippe auf **Tempo finden**. Die App hört auf deinem Gerät zu, auch bei einer gerade gewählten Datei: Das dauert ein paar Sekunden, bei einem langen Song mehr.",
          "Tippe auf **Hören**: Die Aufnahme läuft mit einem Klick. Liegen die Klicks nicht auf dem Schlag? Tippe auf **Halb** oder **Doppelt**, oder tippe das Tempo auf **Tap** mit.",
          "Lässt sich eine Aufnahme auf mehrere Arten zählen, oder hat der Song schon ein Tempo, zeigt die App höchstens drei zur Auswahl, jedes mit einem Knopf zum Anhören. **Nehmen** nimmt eines, **Behalten** lässt, was der Song hat: Vorher ändert sich nichts.",
          "Tippe oben auf **Speichern**: Alles wird mit dem Song gespeichert.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Ein Link zu YouTube, Spotify oder anderem lässt sich nicht anhören. Füge die Aufnahme in **Details** als Datei hinzu oder nimm **Tap**.",
      },
      {
        type: "steps",
        title: "Takt 1 setzen",
        items: [
          "Unter **Wo der Song einsetzt** siehst du die Aufnahme mit einer 1 darauf. Das ist Takt 1: wo der Einzähler endet und ab wo die Musik gezählt wird.",
          "Zieh die 1, oder verschiebe sie mit − und + um je einen Schlag.",
          "Tippe auf **Takt 1 anhören**, um sie mit dem Klick zu hören. Während sie läuft, kannst du auch genau dann auf **Das ist die 1** tippen.",
        ],
      },
      {
        type: "list",
        title: "Tempowechsel",
        items: [
          "Unter **Tempowechsel** sagt jede Zeile, ab wann und wie schnell. **Wechsel anhören** spielt den ersten mit dem Klick.",
          "Der Stift korrigiert eine Zeile, der Papierkorb nimmt sie heraus, **Wechsel hinzufügen** fügt eine hinzu. Die App folgt dem Song, hört aber vielleicht nicht, wenn er erst auf den letzten Schlägen langsamer wird: Trag diesen Wechsel von Hand ein.",
          "Wurde die Aufnahme mit Klick gemacht? **Klickspur** liest den Klick allein und **MIDI-Datei** eine Standard-MIDI-Datei mit dem Tempo: Beide sind genau. Exportiere sie vom selben Start wie die Aufnahme.",
        ],
      },
      {
        type: "list",
        title: "Gut zu wissen",
        items: [
          "Das Tempo der Aufnahme, ihr Takt 1 und ihre Wechsel gehören zu dieser Datei. Änderst du die Aufnahme des Songs, gelten sie nicht für die neue: Finde sie noch einmal.",
          "Weichen die BPM des Songs von denen der Aufnahme ab? Die App sagt es, und der Text folgt der Aufnahme. Wähle, welches von beiden gilt.",
          "Der Einzähler nimmt das Tempo von Takt 1. Zählt die Aufnahme schon selbst ein, sagt es die App unter **Einzählen**: **Dieses Einzählen nehmen** legt keine Klicks darüber.",
          "Ein Song ohne Tempowechsel läuft mit einem BPM-Wert. Ein Teil mit einem Tempo im Namen, zum Beispiel „Bridge = 92“, läuft mit 92.",
          "Die Tempowechsel werden für einen Song mit eigener Reihenfolge der Teile nicht verwendet (siehe [[live-v2-arrangement]]). Mit markierten Songteilen auf einer gekürzten Aufnahme schon (siehe [[live-v2-track-sections]]).",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Tempo & Playback mit dem in der Aufnahme gefundenen Tempo: die BPM, Takt 1 und wo es wechselt." },
      {
        type: "note",
        tone: "privacy",
        text: "Die Aufnahme wird auf deinem Gerät angehört. Auch die Klickspur und die MIDI-Datei, die du wählst, werden dort gelesen und nicht hochgeladen.",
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
          ["**Takt 1**", "Der Song hat keinen Track, oder Takt 1 ist in seinem Track gesetzt (siehe [[live-v2-tempo-map]]). Ohne können Track und Bildschirme um das Einzählen versetzt sein.", "„Leg fest, wo Takt 1 ist, unter Wo der Song einsetzt.“ öffnet **Wo der Song einsetzt**. Die App kann ihn im Track finden."],
          ["**Akkorde**", "Der Song hat ein Akkord-Chart, Akkorde über dem Text oder Akkordzeilen (siehe [[live-v2-chords-on-the-beat]]). Mit nur dem Text wird nur der Text angezeigt. Ist nichts geschrieben, ist das nur ein Hinweis: Track und Taktlicht laufen trotzdem, und der Song zählt nicht als nicht bereit.", "Nichts zu beheben. Damit Akkorde leuchten, schreib sie über den Text oder in Zeilen, oder importiere ein Akkord-Chart."],
          ["**Text-Timing**", "Mit [[live-v2-sync-lines]] getimt oder aus der Länge des Songs geschätzt (nur zur Info). Änderst du den Text, bleibt das Timing jeder Zeile, die noch da ist (ein korrigiertes Wort behält alles); eine neue Zeile braucht ihren Einsatz neu: Das ist zu beheben, zum Beispiel „Zeile 9 · Tippe ihren Einsatz neu“.", "„Timing des Textes neu setzen – unter Text-Timing.“ öffnet **Text-Timing**."],
          ["**Track-Länge**", "Der Track ist nicht viel kürzer als der Text, oder die Songteile, die er spielt, sind markiert (siehe [[live-v2-track-sections]]). Sonst würde eine gekürzte Version, etwa ein Medley, den ganzen Text auf weniger Zeit verteilen.", "„Markiere die Songteile, die diese Spur spielt – unter Songteile auf der Aufnahme.“ öffnet **Songteile auf der Aufnahme**."],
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
    title: "Text-Timing: tippen, wo jede Zeile beginnt",
    summary: "Tippe als Admin zur Aufnahme des Songs mit, oder gib an, wie viele Takte jede Zeile dauert, damit die Bildschirme den Zeilen dort folgen, wo sie gesungen werden.",
    roles: ["admin"],
    kind: "task",
    keywords: ["zeilen synchronisieren", "mittippen", "takte pro zeile", "zeilen-timing", "songtext", "rückgängig", "5 s zurück", "geschätzt", "text geändert"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "Bis du sie timst, werden die Zeilen nach der Länge des Songs gesetzt. Einmal anhören reicht: Tippe, wenn jede Zeile beginnt, und die Bildschirme folgen den Zeilen dort, wo sie gesungen werden. Auch die Teile und ihre Akkordzeilen folgen den Zeilen, also spielen eine lange Strophe oder ein kurzer Refrain die Takte, die sie wirklich haben.",
      },
      {
        type: "steps",
        title: "Text-Timing öffnen",
        items: [
          "Öffne die Seite des Songs und tippe auf **Song ändern**. Öffne in **Details** **Tempo & Playback**: Die Zeile steht am Ende.",
          "Tippe auf **Text-Timing**. Die Zeile zeigt, was gespeichert ist: **Aus der Länge des Songs geschätzt.**, **Synchronisiert: zur Aufnahme getippt**, **Synchronisiert: Takte pro Zeile** oder **Synchronisiert: Zeiten aus einer .lrc-Datei** (siehe [[import-chords-and-lyrics]]).",
        ],
      },
      {
        type: "steps",
        title: "Zur Aufnahme mittippen",
        items: [
          "Tippe auf **Play**. Auf der großen Taste siehst du die nächste Zeile. Auf einem wie ein Laptop gefalteten Dual-Screen-Gerät stehen die Zeilen oben und die Tasten unten, unter deinen Händen.",
          "Tippe auf die Taste, wenn jede Zeile beginnt. Eine Akkordzeile ohne Gesang danach, etwa ein Intro oder ein Solo, tippst du, wenn ihre Akkorde beginnen; eine Akkordzeile mit gesungenen Zeilen danach beginnt mit ihnen.",
          "Zu früh getippt? **Rückgängig** nimmt den letzten Tipp zurück. Den Faden verloren? **5 s zurück** spult den Track zurück und entfernt die Zeilen, die danach getippt wurden. **Von vorn** entfernt alle.",
          "Sind alle Zeilen getippt, tippe auf **Fertig**, dann oben im Song auf **Speichern**.",
          "Brauchst du eine Pause? Schließe es (X, Zurück oder ein Tipp daneben): Die App fragt zum Beispiel „12 Zeilen speichern?“. **Speichern**, unter **Du machst es später fertig**, behält deine Taps auf diesem Gerät, und öffnest du **Text-Timing** wieder, geht es bei der nächsten Zeile weiter. **Weitermachen** bleibt, **Verwerfen** löscht sie.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Text-Timing, während der Track läuft: drei Zeilen getippt, die nächste auf der großen Taste." },
      {
        type: "steps",
        title: "Alle Zeilen zusammen verschieben",
        items: [
          "Leuchten alle Zeilen etwas zu früh oder zu spät? Öffne **Text-Timing** bei einem Song, der zu seinem Track getippt ist: Unter den Tasten steht **Alle Zeilen verschieben**.",
          "Tippe auf **Abspielen** oder auf eine Zeile der Liste, um kurz davor zu starten. **Leuchtet jetzt** zeigt die Zeile, die in diesem Moment leuchten würde.",
          "Tippe unter **Früher** oder **Später** auf 0,1 s oder 0,5 s, bis es stimmt, dann auf **Fertig**, und speichere den Song.",
        ],
      },
      {
        type: "steps",
        title: "Ohne Track: Takte pro Zeile",
        items: [
          "Ohne Aufnahme, mit einer, die dieses Gerät nicht abspielen kann, oder unter **Takte pro Zeile** hat jede Zeile − und +, um zu sagen, wie viele Takte sie dauert, ab Takt 1. Los geht es mit der Schätzung der App.",
          "Tippe auf **Fertig** und speichere den Song. **Schätzung verwenden** entfernt ein gespeichertes Timing.",
        ],
      },
      {
        type: "steps",
        title: "Zwei Stimmen gleichzeitig",
        items: [
          "Wenn sich zwei Stimmen überlappen, schalte unter **Takte pro Zeile** zwischen ihren beiden Zeilen **Zusammen** ein (erscheint, wenn benachbarte Zeilen verschiedene Stimmen haben, im Text markiert). Beide bleiben hervorgehoben, bis die nächste Zeile oder ein Solo beginnt, jede mit ihren Akkorden.",
          "Tippe auf **Fertig** und speichere den Song. Der Beginn der Zeilen ändert sich nicht.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Das Timing zählt ab Takt 1 und folgt den Tempowechseln: Hat der Track einen Einzähler, lege Takt 1 zuerst unter **Wo der Song einsetzt** fest. Ein späterer Tempowechsel behält das Timing, und auch das Ändern des Textes: Beim Sichern sagt die App „Gespeichert. Timing bleibt“ oder nennt die neuen Zeilen, die neu getippt werden müssen. Der Schritt braucht den Songtext: Ohne ihn zeigt er „Schreib zuerst den Text.“",
      },
      {
        type: "note",
        tone: "tip",
        text: "Eine auf einige Teile gekürzte Aufnahme (siehe [[live-v2-track-sections]]) lässt sich nicht im Takt antippen: Nimm **Takte pro Zeile**. Zeilen, die vor dem Markieren der Songteile getippt wurden, brauchen ein neues Timing.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Die Songteile markieren, die eine gekürzte Aufnahme spielt",
    summary: "Als Admin: Ist die Aufnahme eines Songs eine Kurzversion oder ein Stück aus einem Medley, markiere die Songteile, die sie spielt, damit die Bildschirme ihnen folgen und der Track trotzdem läuft.",
    roles: ["admin"],
    kind: "task",
    keywords: ["teile dieses tracks", "gekürzte version", "kurzversion", "medley", "playback", "track kürzer", "wie notiert"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Eine Aufnahme, die Teile auslässt (eine Kurzversion, ein Stück aus einem Medley), passt nicht zum Song, wie er notiert ist. **Spielbereit** zeigt dann „Der Track wirkt viel kürzer als der Text (eine gekürzte Version?).“ Markiere die Teile, die die Aufnahme spielt, in ihrer Reihenfolge: jedes Handy folgt ihnen, und das Gerät des Stage-Managers spielt die Datei trotzdem ab, Takt für Takt ausgerichtet.",
      },
      {
        type: "steps",
        title: "Die Songteile markieren",
        items: [
          "Öffne die Seite des Songs und tippe auf **Song ändern**. Öffne in **Details** **Tempo & Playback**: Die Zeile steht am Ende.",
          "Tippe auf **Songteile auf der Aufnahme** (**Songteile im Playback**, wenn ihr mit Playback spielt). Die Zeile zeigt **Wie notiert** oder die markierten Teile.",
          "Nimm unter **Reihenfolge** mit × die Teile heraus, die die Aufnahme auslässt, und bring die anderen mit den Pfeilen in die Reihenfolge der Aufnahme.",
          "Tippe unter **Teil hinzufügen** auf den Namen eines Teils, um ihn ans Ende zu setzen, zum Beispiel einen Refrain, den die Aufnahme noch einmal spielt.",
          "Tippe auf **Fertig**, dann oben im Song auf **Speichern**.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Songteile auf der Aufnahme: die Reihenfolge der Aufnahme, Teil hinzufügen, Wie notiert und Fertig." },
      {
        type: "list",
        title: "Gut zu wissen",
        items: [
          "Die Zeile gibt es bei einem Song mit hochgeladener Aufnahme und mindestens zwei Teilen.",
          "Die Teile gelten für eine Aufnahme. Änderst du die Aufnahme des Songs, werden sie nicht verwendet, bis du sie neu markierst.",
          "**Wie notiert** entfernt sie: Die Aufnahme spielt den Song, wie er notiert ist.",
          "Tempowechsel und Takt 1 gehören zur Aufnahme und gelten daher weiter.",
          "Eine Reihenfolge, die die Band beim Spielen festlegt, oder **Wie notiert** dort, hat Vorrang vor den Teilen der Aufnahme. Dann spielt das Gerät des Stage-Managers keine Datei (siehe [[live-v2-arrangement]]).",
          "Eine auf einige Teile gekürzte Aufnahme lässt sich in **Text-Timing** nicht im Takt antippen: Nimm **Takte pro Zeile**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Markiert die Songteile im Editor des Songs, unter **Tempo & Playback**." },
          { role: "member", text: "Folgt ihnen beim Spielen. Sieht, ob der Schritt erledigt ist, mit **Admin Bescheid sagen**." },
        ],
      },
    ],
  },
];
