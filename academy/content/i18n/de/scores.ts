import type { AreaText } from '../../types';

export const scoresTexts: AreaText['articles'] = [
  {
    id: "read-a-digital-score",
    title: "Deine Stimme in digitalen Noten lesen",
    summary: "Öffne einen Song mit digitalen Noten und sieh deine Stimme; beim Spielen leuchtet der aktuelle Takt auf.",
    roles: ["admin","member","deputy"],
    kind: "task",
    keywords: ["Noten","Partitur","Stimmen","MusicXML","meine Stimme","Noten lesen"],
    related: ["read-a-song","follow-the-tempo","offline-mode"],
    body: [
      { type: "steps", items: [
        "Öffne einen Song mit digitalen Noten. Hast du eine Stimme, liest du sie unter **Noten**.",
        "Fragt die App **Welche Stimme spielst du?**, wähle deine.",
        "Tippe auf den Namen der Stimme, um eine andere zu öffnen oder, wenn es mehrere gibt, die **Partitur**.",
      ] },
      { type: "list", title: "Der Band folgen", items: [
        "Auch auf der Songseite bewegt sich deine Stimme mit dem Song, wenn du auf **Abspielen** tippst.",
        "Auf deiner Stimme schreibt **Mein Stift** auf eine Note oder auf den ganzen Takt. Eine Markierung auf einer Note bleibt bei dieser Stimme; eine auf einem Takt steht auf dem Chart und in jeder Stimme. Siehe [[my-pencil]].",
        "Auch eine Tabulatur in einer anderen Tonart wandert mit: Die Bünde werden neu für eine Hand gewählt, und ein Ton, den die Saiten nicht spielen können, zeigt „?“.",
        "Beim Spielen leuchtet, während dem Song gefolgt wird (siehe [[follow-the-tempo]]), der gespielte Takt in deiner Stimme auf. In einer langen Pause siehst du die Takte mitgezählt.",
        "Sind die Takte der Noten nicht die, denen der Song folgt, bleiben die Noten stehen.",
        "Ohne Empfang: Mit **Automatischer Download** an behalten die Apps für Handy und Tablet die Noten der Setlists deiner Band. Bereite den Gig mit Internet vor, dann öffnet sich deine Stimme in der Location. Ist **Nur über WLAN** an, warten sie auf WLAN. Im Web öffne die Noten einmal mit Verbindung.",
        "**Band** › **Du & Einstellungen** › **Einstellungen** › **Offline & Sync** zeigt, wie viel Platz die Noten auf diesem Gerät brauchen.",
      ] },
    ],
  },
  {
    id: "add-a-digital-score",
    title: "Digitale Noten zu einem Song hinzufügen",
    summary: "Wähle eine MusicXML-Datei, prüfe, wer was spielt, und verteile die Stimmen.",
    roles: ["admin"],
    kind: "task",
    keywords: ["Noten hinzufügen","Noten importieren","MusicXML","mxl","MuseScore","Sibelius","Finale","Dorico","Stimmen","Arrangeur"],
    related: ["read-a-digital-score","song-menu-actions","edit-or-delete-a-song"],
    body: [
      { type: "steps", items: [
        "Öffne den Song und tippe unter **Dateien** auf **Digitale Noten hinzufügen**.",
        "Tippe auf **Datei auswählen** und nimm eine MusicXML-Datei (.musicxml oder .mxl). MuseScore, Sibelius, Finale und Dorico können sie exportieren. Ihre eigenen Dateien (.mscz, .sib) gehen nicht.",
        "Prüfe, wer was spielt. Die App füllt es nach dem Instrument jedes Mitglieds aus, und du kannst es ändern. Mehrere Personen können sich eine Stimme teilen.",
        "Tippe auf **Stimmen verteilen**. Wer eine Stimme bekommt, erhält eine Mitteilung.",
      ] },
      { type: "list", title: "Später", items: [
        "Unter **Dateien** änderst du mit **Stimmen**, wer was spielt.",
        "**Datei ersetzen** setzt eine korrigierte Fassung ein. Alle behalten die Stimme, die darin noch vorkommt.",
        "**Noten entfernen** nimmt sie der ganzen Band weg. Der Song bleibt.",
        "Nur ein PDF? Füge es mit **Datei hinzufügen** hinzu. Es wird nicht in Stimmen geteilt, aber seine Seiten können dem Song folgen, wenn er auch seinen Text oder sein Chart hat: siehe [[score-pages]].",
        "Eine Datei darf bis zu 20 MB groß sein. Zum Hinzufügen braucht es eine Verbindung.",
      ] },
    ],
  },
  {
    id: "lead-with-a-digital-score",
    title: "Alle zu einem Takt in den Noten holen",
    summary: "Wer die Band leitet, kann alle Stimmen zu einem Buchstaben oder einer Taktnummer bringen.",
    roles: ["admin","member"],
    kind: "task",
    keywords: ["Sprung","Taktnummer","Buchstabe","alle holen","leiten","Noten"],
    related: ["read-a-digital-score","follow-the-tempo"],
    body: [
      { type: "steps", items: [
        "Öffne auf dem Song-Bildschirm deine Stimme.",
        "Tippe auf **Alle springen zu…**.",
        "Wähle einen Buchstaben oder gib eine **Taktnummer** ein und tippe auf den Button: Alle Stimmen springen dorthin.",
      ] },
      { type: "list", title: "Gut zu wissen", items: [
        "Nur wer die Band leitet, sieht **Alle springen zu…**.",
        "Es geht, wenn die Noten dem Song folgen.",
      ] },
    ],
  },
];
