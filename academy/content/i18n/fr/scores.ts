import type { AreaText } from '../../types';

export const scoresTexts: AreaText['articles'] = [
  {
    id: "read-a-digital-score",
    title: "Lire ta partie d’une partition numérique",
    summary: "Ouvre un morceau avec une partition numérique et vois ta partie ; pendant que tu joues, la mesure en cours s’allume.",
    roles: ["admin","member","deputy"],
    kind: "task",
    keywords: ["partition","notes","parties","MusicXML","ma partie","lire la musique"],
    related: ["read-a-song","follow-the-tempo","offline-mode"],
    body: [
      { type: "steps", items: [
        "Ouvre un morceau qui a une partition numérique. Si tu as une partie, tu la lis sous **Partition**.",
        "Si l’app demande **Quelle partie joues-tu ?**, choisis la tienne.",
        "Touche le nom de la partie pour en ouvrir une autre ou, s’il y en a plusieurs, la **Partition complète**.",
      ] },
      { type: "list", title: "Suivre le groupe", items: [
        "Sur la page du morceau aussi, ta partie avance avec le morceau quand tu touches **Lire**.",
        "Sur ta partie, **Mon crayon** écrit sur une note ou sur toute la mesure. Une marque sur une note reste sur cette partie ; une marque sur une mesure se voit sur la grille et sur chaque partie. Voir [[my-pencil]].",
        "Une tablature dans une autre tonalité suit aussi : les cases sont choisies à nouveau pour une main, et une note que les cordes ne peuvent pas jouer affiche « ? ».",
        "Pendant que tu joues et que le morceau est suivi (voir [[follow-the-tempo]]), la mesure jouée s’allume sur ta partie. Dans un long silence, tu vois le compte des mesures.",
        "Si les mesures de la partition ne sont pas celles que suit le morceau, la partition reste fixe.",
        "Sans réseau : avec **Téléchargement automatique** activé, les apps téléphone et tablette gardent les partitions des setlists de ton groupe. Prépare le concert tant que tu as internet et ta partie s’ouvre dans la salle. Avec **Wi-Fi uniquement** activé, elles attendent le Wi-Fi. Sur le web, ouvre la partition une fois avec une connexion.",
        "**Groupe** › **Toi et réglages** › **Réglages** › **Hors ligne et synchro** montre la place que les partitions prennent sur cet appareil.",
      ] },
    ],
  },
  {
    id: "add-a-digital-score",
    title: "Ajouter une partition numérique à un morceau",
    summary: "Choisis un fichier MusicXML, vérifie qui joue quoi et distribue les parties.",
    roles: ["admin"],
    kind: "task",
    keywords: ["ajouter partition","importer partition","MusicXML","mxl","MuseScore","Sibelius","Finale","Dorico","parties","arrangeur"],
    related: ["read-a-digital-score","song-menu-actions","edit-or-delete-a-song"],
    body: [
      { type: "steps", items: [
        "Ouvre le morceau et, sous **Fichiers**, touche **Ajouter une partition numérique**.",
        "Touche **Choisir un fichier** et prends un fichier MusicXML (.musicxml ou .mxl). MuseScore, Sibelius, Finale et Dorico savent l’exporter. Leurs propres fichiers (.mscz, .sib) ne fonctionnent pas.",
        "Vérifie qui joue quoi. L’app le remplit d’après l’instrument de chacun, et tu peux le changer. Plusieurs personnes peuvent partager une partie.",
        "Touche **Distribuer les parties**. Chaque personne qui reçoit une partie reçoit une notification.",
      ] },
      { type: "list", title: "Plus tard", items: [
        "Sous **Fichiers**, **Parties** change qui joue quoi.",
        "**Remplacer le fichier** met une version corrigée. Chacun garde la partie qui s’y trouve encore.",
        "**Retirer la partition** la retire à tout le groupe. Le morceau reste.",
        "Seulement un PDF ? Ajoute-le avec **Ajouter un fichier**. Il n’est pas découpé en parties, mais ses pages peuvent suivre le morceau s’il a aussi ses paroles ou sa grille : voir [[score-pages]].",
        "Un fichier peut faire jusqu’à 20 Mo. Pour l’ajouter, il faut une connexion.",
      ] },
    ],
  },
  {
    id: "lead-with-a-digital-score",
    title: "Emmener tout le monde à une mesure de la partition",
    summary: "La personne qui mène le groupe peut envoyer toutes les parties à une lettre ou à un numéro de mesure.",
    roles: ["admin","member"],
    kind: "task",
    keywords: ["saut","numéro de mesure","lettre","emmener tout le monde","mener","partition"],
    related: ["read-a-digital-score","follow-the-tempo"],
    body: [
      { type: "steps", items: [
        "Sur l’écran du morceau, ouvre ta partie de la partition.",
        "Touche **Emmener tout le monde à…**.",
        "Choisis une lettre ou tape un **Numéro de mesure**, puis touche le bouton pour y aller : la partie de chacun s’y place.",
      ] },
      { type: "list", title: "Bon à savoir", items: [
        "Seule la personne qui mène le groupe voit **Emmener tout le monde à…**.",
        "Ça marche quand la partition suit le morceau.",
      ] },
    ],
  },
];
