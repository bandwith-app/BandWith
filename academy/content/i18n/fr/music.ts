import type { AreaText } from '../../types';

const music: AreaText = {
  area: {
    id: "music",
    title: "Répertoire, setlists et scène",
    intro:
      "Garde tous les morceaux du groupe dans une seule bibliothèque, prépare des setlists pour tes concerts, et lis paroles et accords sur scène avec tout le monde sur le même morceau.",
    icon: "music",
  },

  articles: [
    // ───────────────────────────── Repertoire ─────────────────────────────
    {
      id: "repertoire-overview",
      title: "L’écran Répertoire",
      summary: "Où se trouvent les morceaux et les setlists du groupe, et à quoi sert chaque partie de l’écran.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["morceaux", "bibliothèque", "catalogue", "répertoire", "liste des morceaux", "préparation"],
      related: ["add-a-song", "song-menu-actions", "build-a-setlist", "music-what-members-can-do"],
      body: [
        {
          type: "p",
          text: "Le Répertoire, c’est la bibliothèque de morceaux du groupe. Chaque morceau appartient au groupe, et chaque membre actif peut tous les lire. Les setlists se construisent à partir de ces morceaux.",
        },
        {
          type: "steps",
          title: "Ouvrir le Répertoire",
          items: [
            "Dans la page **Groupe**, touche **Répertoire**.",
            "En haut, choisis à qui sont les morceaux affichés : à un groupe, **Mes morceaux**, rien qu’à toi (voir [[my-songs]]), ou **Tout**, où un morceau que tu joues dans deux groupes tient sur une seule ligne.",
          ],
        },
        {
          type: "list",
          title: "Ce qu’il y a à l’écran",
          items: [
            "**Morceaux** et **Setlists** en haut font passer d’une liste à l’autre. Chacun indique combien il y en a.",
            "La recherche regarde dans les morceaux du groupe et dans les tiens, et dit où se trouve chacun. Dans **Setlists**, elle cherche les noms de setlist.",
            "La grande carte montre un morceau que le groupe apprend, pour le reprendre tout de suite.",
            "Chaque morceau tient sur trois lignes : le titre, l’artiste, puis la tonalité et le BPM. **Suggéré** ou **À l’étude** vient ensuite quand le morceau n’est pas encore prêt. La durée est à droite. Dans **Tout**, la troisième ligne donne chaque groupe qui le joue, avec sa tonalité.",
            "Sur téléphone, **Lire** à gauche de la ligne joue l’enregistrement du morceau ou ouvre son lien.",
            "Touche ailleurs sur la ligne pour ouvrir la page du morceau (voir [[song-menu-actions]]).",
            "Au-dessus des morceaux, les admins voient **Suggestions des membres** quand quelque chose attend d’être examiné ; les membres voient toujours **Mes suggestions** (voir [[review-song-suggestions]] et [[suggest-a-change-to-a-song]]). Une ligne **À travailler** s’y affiche aussi quand des morceaux ont des notes de répétition ouvertes pour toi ou pour le groupe : elle ouvre la page **À travailler**.",
          ],
        },
        {
          type: "table",
          head: ["Statut", "Signification"],
          rows: [
            ["**Prêt**", "Le groupe le joue."],
            ["**À l’étude**", "Le groupe y travaille. Les nouveaux morceaux, les suggestions approuvées et une liste importée commencent ici, sauf si on choisit **Prêt**."],
            ["**Suggéré**", "Un membre l’a suggéré. Il attend qu’un admin l’approuve ou le refuse."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Voit **Ajouter le morceau** en bas de la liste Morceaux et **Nouvelle setlist** en bas de la liste Setlists. **Options** (•••), en haut, contient **Importer une liste de morceaux**. Peut modifier, changer le statut et supprimer tous les morceaux." },
            { role: "member", text: "Lit tous les morceaux et toutes les setlists. Le bouton en bas de la liste Morceaux est **Suggérer** ; il n’y a pas de bouton sur la liste Setlists." },
            { role: "deputy", text: "Un remplaçant n’est pas membre du groupe et n’a pas de Répertoire. Il ne voit que les concerts qu’on lui a demandé de jouer et, une fois engagé, leurs répétitions (voir [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "En paysage, une colonne à gauche contient la recherche, **Morceaux** et **Setlists**, les filtres par statut et **Ajouter le morceau** ; un morceau ou une setlist est toujours ouvert à côté de la liste, d’abord le morceau que tu apprends. En portrait, les morceaux forment un tableau avec **Tonalité**, **Tempo**, **Statut** et **Durée**, et le morceau ouvert glisse par-dessus." },
            { devices: ["duoBook", "duoLand"], text: "Le Répertoire est la page de gauche : l’en-tête, la recherche avec **Ajouter le morceau** à côté, les onglets, les filtres et la liste. Sur la page de droite, un morceau ou une setlist est ouvert dès le départ, d’abord celui que tu apprends ; touche une ligne pour en changer." },
            { devices: ["duoLaptop"], text: "La carte **Répertoire du groupe** passe sur la moitié haute (l’écran d’affichage), et les listes restent sur la moitié basse." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "Le Répertoire sur la liste des morceaux." },
      ],
    },
    {
      id: "add-a-song",
      title: "Ajouter un morceau au répertoire",
      summary: "Ajoute un morceau dans la page de l’éditeur : seul le titre est obligatoire. Le reste peut attendre, le morceau a sa page.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nouveau morceau", "créer un morceau", "ajouter un titre", "formulaire du morceau"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le répertoire, sur **Morceaux**, touche **Ajouter le morceau**. Une page vide s’ouvre, avec **Nouveau, pour le groupe** en haut. Depuis n’importe quelle page : **+**, puis **Nouveau morceau**, ou **Nouveau morceau** sous **Outils du groupe** à l’Accueil. La même page s’ouvre par-dessus, et enregistrer ou fermer te laisse où tu étais.",
            "Écris le titre dans **Titre**. Pendant que tu écris, des morceaux de notre liste apparaissent sous le champ : touches-en un pour remplir l’artiste, le genre et la durée.",
            "Ajoute ce que tu as déjà : la tonalité, le BPM, la durée, les paroles, les accords, les fichiers. [[song-fields]] les explique un par un.",
            "Touche **Enregistrer** en haut. Le morceau entre au répertoire comme **À l’étude**, sauf si tu as choisi **Prêt** dans **Statut et genre**, et sa page s’ouvre. Avec des paroles et sans bande, la page dit ensuite **Pour faire suivre les paroles, ajoute une bande.**",
          ],
        },
        {
          type: "steps",
          title: "Ajoute des morceaux depuis iReal Pro",
          items: [
            "Dans la même page, touche **Plusieurs morceaux d’iReal Pro** et écris le titre dans **Chercher dans le forum**.",
            "Touche **Chercher dans le forum iReal Pro** : le forum s’ouvre sur cette recherche. Touche un morceau ou une playlist, ou colle un lien irealb:// dans **Lien iReal Pro** (voir [[import-from-ireal-pro]]).",
            "Toute la liste s’affiche, et les morceaux qui portent le nom cherché sont déjà cochés. Coche les autres que tu veux, puis touche le bouton du bas, qui les compte.",
            "Ils entrent ensemble comme **À l’étude**, avec leurs accords, leur tonalité et leur tempo. Un morceau que tu as déjà reste de côté, et l’app dit combien.",
          ],
        },
        { type: "note", tone: "tip", text: "Si le groupe a déjà le morceau, la page le dit sous les champs, avec **L’ouvrir**. Si tu veux vraiment deux copies, enregistre quand même." },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Si tu fermes avant d’enregistrer, ce que tu as écrit n’est pas perdu : il reste sur cet appareil et **Ajouter le morceau** le ramène, avec **Recommencer** pour vider la page. Un fichier choisi n’est pas gardé, donc l’app demande d’abord.",
            "Sans réseau, le morceau est ajouté sur cet appareil et envoyé plus tard. Les fichiers ont besoin d’une connexion : ajoute-les quand le réseau revient. Une bande choisie avant la coupure n’est pas abandonnée en silence : **Enregistrer** demande, **Attendre** ou **Enregistrer sans la bande**.",
            "Les autres du groupe reçoivent une seule push. Les morceaux qui arrivent ensemble font une seule notification, pas une chacun.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ajoute des morceaux directement au répertoire du groupe." },
            { role: "member", text: "Pour le groupe, voit **Suggérer un morceau** : le morceau attend un admin (voir [[suggest-a-song]]). Dans **Mes morceaux**, un membre a cette même page, rien que pour lui (voir [[my-songs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "La page s’ouvre à côté de la liste du répertoire, et **Statut et genre** se voit sans ouvrir **Plus d’outils**." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Tous les champs d’un morceau",
      summary: "Ce que fait chaque champ d’un morceau et où il se trouve dans l’éditeur.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["détails du morceau", "bpm", "tonalité", "durée", "genre", "enregistrement", "grille", "youtube", "notes", "paroles"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        { type: "p", text: "Dans la page du morceau, ouvre **Options** (•••) et touche **Modifier**. L’éditeur a trois onglets : **Détails**, **Paroles et accords** et **Grille**. Un seul **Enregistrer** enregistre tout. Sur téléphone, les outils moins courants sont dans **Plus d’outils**, à la fin de **Détails**. **Modifier** s’ouvre sur le dernier onglet utilisé sur cet appareil, et sur **Détails** la première fois. Un bouton pour une chose précise, comme **Ajouter les paroles**, ouvre l’endroit où elle se trouve." },
        {
          type: "table",
          head: ["Champ", "Où", "Ce qu’il fait"],
          rows: [
            ["**Titre**", "**Détails**", "Le nom du morceau. Obligatoire."],
            ["**Artiste**", "**Détails**", "Affiché sous le titre partout et utilisé pour repérer les doublons."],
            ["**Tonalité**", "**Détails**", "Se choisit parmi les tonalités majeures et mineures. Pour déplacer aussi les accords, utilise **Transposer** : voir [[transpose-and-tempo]]."],
            ["**BPM**", "**Détails**", "Le tempo. Touche **Tap** en rythme avec le morceau pour le trouver ; les deux boutons à côté le divisent ou le doublent."],
            ["**Durée**", "**Détails**", "Minutes et secondes, écrites 3:30 ou 330. Sert aux totaux des setlists. Laissée vide, elle prend la durée de l’enregistrement que tu ajoutes."],
            ["Les paroles", "**Détails**, **Paroles et accords**", "**Chercher les paroles** ouvre une recherche sur le web, **Coller les paroles** apporte ce que tu as copié. On les écrit et les corrige dans **Paroles et accords** : voir [[lyrics-and-chords-format]]."],
            ["Les accords", "**Détails**, **Paroles et accords**, **Grille**", "**Importer les accords** lit un fichier ou ce que tu as copié (voir [[import-chords-and-lyrics]]). À la main, ils se placent sur les mots ou dans les mesures : voir [[chord-editor]]."],
            ["**Enregistrement**", "**Détails** › **Fichiers**", "Le fichier qu’utilise **Lire** : voir [[play-a-song-recording]]. Sur téléphone, un lien à la place d’un fichier est dans **Plus d’outils**."],
            ["**Vidéo YouTube**, **Spotify**", "**Détails** › **Fichiers**", "Des liens que le groupe ouvre depuis les **Options** du morceau."],
            ["**Partition**", "**Détails** › **Fichiers**", "Des PDF ou des photos, jusqu’à 20 Mo chacun. Leurs pages peuvent suivre le morceau : voir [[score-pages]]."],
            ["**Note pour le groupe**", "**Détails**", "Idées d’arrangement, changements de tonalité. Tout le groupe la lit au-dessus de la musique. Dans **Mes morceaux**, c’est **Note du morceau**, et toi seul la lis."],
            ["**Piste**", "**Détails**", "Le fichier par-dessus lequel jouer, son tempo, les sections, les paroles et le décompte : voir [[song-live-settings]]."],
            ["**Statut et genre**", "**Détails** › **Plus d’outils**", "**À l’étude** ou **Prêt**, et les genres qui filtrent la bibliothèque quand on prépare une setlist."],
          ],
        },
        { type: "note", tone: "privacy", text: "Les enregistrements et partitions importés restent privés pour ton groupe : seuls ses membres les ouvrent. Les fichiers de **Mes morceaux** ne sont qu’à toi." },
      ],
    },
    {
      id: "song-menu-actions",
      title: "La page du morceau : toutes les actions",
      summary: "Ce que montre la page d’un morceau, où sont Play et le menu, et ce qu’il y a dans Options.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["page du morceau", "actions du morceau", "options du morceau", "options", "travailler", "ultimate guitar", "marquer comme prêt"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording", "chord-editor"],
      body: [
        { type: "p", text: "Touche un morceau dans le répertoire : sa page s’ouvre sur la musique. En haut, le titre, la tonalité et le BPM, puis les paroles, la grille ou la partition. L’écran reste allumé tant que la page est ouverte." },
        {
          type: "steps",
          title: "Ouvrir le menu",
          items: [
            "Touche la page, ou la flèche en bas à droite (**Afficher le menu**). Le menu s’affiche en haut et en bas, sur les paroles. Touche encore la page pour le cacher.",
            "En haut : **Retour**, **Mon crayon**, **Mes réglages** et **Options** (•••).",
            "En bas : **Tonalité** (la tienne), **Taille** et **Décompte**, puis **Paroles**, **Grille** et **Partition** (seulement ceux que le morceau a), **Accords** pour montrer ou cacher les accords sur les paroles, et **Jouer**.",
            "Touche **Jouer** : un décompte, puis le morceau suit son enregistrement ou son BPM (voir [[play-a-song-recording]]). Le menu disparaît pendant la lecture ; le bouton en bas à droite est **Pause**.",
          ],
        },
        {
          type: "list",
          title: "Sur la page",
          items: [
            "La note du groupe s’affiche au-dessus de la musique, en entier, comme tes notes sur tout le morceau. Ce qui a été noté en répétition y est aussi.",
            "**Qui chante quoi** est sous la dernière ligne (voir [[who-sings-what]]).",
            "Maintiens une ligne ou une mesure pour jouer à partir de là ; maintiens une ligne pour y écrire une note.",
            "Rien à lire pour l’instant ? La page dit **Pas encore de paroles ni de grille**. Le bouton du bas est la prochaine étape : **Ajouter les paroles** pour les admins, **Suggérer les paroles** pour les membres. Si le morceau a quelque chose à jouer, **Jouer** est en bas et ce bouton est dans la page. Les admins ont aussi **Ajouter un fichier**.",
          ],
        },
        {
          type: "table",
          head: ["Dans Options", "Ce que ça fait", "Qui"],
          rows: [
            ["Le statut, avec **Changer**", "Choisis **À l’étude** ou **Prêt**. Sur un morceau suggéré, en choisir un l’approuve pour le groupe.", "Admins"],
            ["**Mon crayon**", "Écrit sur le morceau, comme le crayon en haut : voir [[my-pencil]].", "Tous"],
            ["**Modifier**", "Ouvre l’éditeur, pour tout le groupe : voir [[edit-or-delete-a-song]].", "Admins"],
            ["**Suggérer une modification**", "Envoie aux admins une correction, une nouvelle tonalité, un nouveau tempo ou une nouvelle durée, ou une note : voir [[suggest-a-change-to-a-song]].", "Membres"],
            ["**Créer ma version**", "Ta propre version, toi seul la vois. Quand tu l’as, la ligne dit **Ouvrir ma version** (voir [[my-songs]]).", "Tout le monde"],
            ["**Notes**", "La note du groupe (**Tout le groupe**) et la tienne (**Toi seulement**), chacune avec son bouton pour l’écrire. Seuls les admins changent la note du groupe.", "Tout le monde"],
            ["**Fichiers**", "L’enregistrement, la partition, la vidéo YouTube, Spotify et le lien des accords, chacun avec son bouton. **Garder sur l’appareil** garde l’enregistrement pour quand il n’y a pas d’internet. Les admins ont aussi **Ajouter un fichier**.", "Tout le monde quand il y a des fichiers, les admins toujours"],
            ["**Plus**", "**Jouer à partir d’un point**, **Prêt à jouer**, **Ouvrir dans Ultimate Guitar** et, pour les admins, **Ajouter à une setlist**, **Copier dans mes groupes** et **Supprimer** (tu as 10 secondes pour annuler). Quand il manque quelque chose pour la scène, **Prêt à jouer** passe dans les premières lignes.", "Tout le monde"],
          ],
        },
        { type: "p", text: "**Copier dans mes groupes** liste les autres groupes où tu es admin. Paroles, accords, structure, fichiers, notes du groupe et qui chante quoi sont copiés ; tes notes restent sur le morceau d’origine. Un groupe qui a déjà le morceau le dit et ne peut pas être choisi." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "La page remplit l’écran et le menu vient d’un toucher." },
            { devices: ["tablet", "web"], text: "Sur un écran large en paysage, la page s’ouvre à côté de la liste, avec son menu toujours là et la ligne du morceau cochée. **Jouer**, ou un toucher sur le morceau, lui donne toute la fenêtre ; **Revenir à la liste** ramène la liste. En portrait, elle glisse sur la liste depuis la droite." },
            { devices: ["duoBook", "duoLand"], text: "La page s’ouvre sur la moitié droite, à côté de la liste, avec son menu toujours là. **Retour** est la flèche de la barre latérale." },
          ],
        },
      ],
    },
    {
      id: "edit-or-delete-a-song",
      title: "Modifier, approuver ou supprimer un morceau",
      summary: "Change les détails ou le statut d’un morceau, ou retire-le de la bibliothèque.",
      roles: ["admin"],
      kind: "task",
      keywords: ["changer le morceau", "mettre à jour le morceau", "retirer le morceau", "statut du morceau", "approuver le morceau"],
      related: ["song-fields", "song-menu-actions", "music-notifications"],
      body: [
        {
          type: "steps",
          title: "Modifier un morceau",
          items: [
            "Dans la page du morceau, ouvre le menu, puis **Options** (•••), et touche **Modifier**. En haut, il est écrit **Modification pour le groupe**, ou **Toi seulement** dans **Mes morceaux**.",
            "Choisis un onglet : **Détails** a le titre, la tonalité, le BPM et les fichiers ; **Paroles et accords** a les paroles avec leurs accords ; **Grille** a le morceau par mesures. [[song-fields]] liste tous les champs.",
            "Change ce qu’il faut. Passer d’un onglet à l’autre ne perd rien, et dans **Paroles et accords** et **Grille** la flèche du haut annule la dernière étape.",
            "Touche **Enregistrer**, toujours en haut. Tu reviens au morceau, avec « Enregistré pour le groupe ».",
          ],
        },
        {
          type: "p",
          text: "Seuls les champs que tu as changés sont enregistrés : si quelqu’un du groupe modifie un autre champ au même moment, sa modification est conservée. Le reste du groupe reçoit un seul push, par exemple « Morceau mis à jour · Paper Boats » avec « Leo M. a modifié : tonalité, tempo. »",
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Si tu fermes l’éditeur sans enregistrer, rien n’est perdu : tes modifications restent sur cet appareil et reviennent à la prochaine ouverture, avec **Abandonner** pour les retirer. Si tu as choisi un fichier pas encore envoyé, l’app demande d’abord.",
            "Sans réseau, **Enregistrer** marche quand même : les modifications partent plus tard. Un fichier demande une connexion. Si l’enregistrement est refusé, l’éditeur reste ouvert avec tes modifications et dit « Pas enregistré. Rien n’est perdu. » Avec un fichier choisi et sans réseau, **Enregistrer** demande s’il faut attendre ou enregistrer sans lui.",
            "Si un autre admin a enregistré le même morceau pendant que tu le modifiais, ses modifications sont gardées. Si vous avez changé la même chose tous les deux, l’éditeur demande, par exemple « Marta a modifié ces notes » : il montre **La tienne** et **Celle de Marta**, puis **Garder les deux** (pour les notes du groupe : les siennes, puis les tiennes), **Garder la mienne** ou **Prendre celle de Marta**. Rien n’est perdu.",
            "Ce qu’il faut aux écrans est dans **Détails** : la **Mesure** et, sous **Piste**, le fichier, son tempo et le décompte : voir [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Changer le statut d’un morceau",
          items: [
            "Touche le morceau, puis **Options** (•••).",
            "En haut de la liste, à côté du statut du morceau, touche **Changer** et choisis **À l’étude** ou **Prêt**. Sur un morceau suggéré, en choisir un l’approuve pour le groupe.",
          ],
        },
        {
          type: "steps",
          title: "Supprimer un morceau",
          items: [
            "Touche le morceau, puis **Options** (•••) et **Supprimer**.",
            "Le morceau quitte la liste et **« … » supprimé** s’affiche en bas avec **Annuler** et un compte à rebours de 10 secondes.",
            "Touche **Annuler** pour le récupérer. Une fois les 10 secondes passées, ou l’écran quitté, il est supprimé.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Supprimer un morceau le retire de toutes les setlists qui l’ont, et son enregistrement et sa grille envoyés sont supprimés définitivement une fois les 10 secondes passées. Si la suppression échoue (pas de réseau), le morceau revient et l’app le dit. Un morceau joué à un concert à venir demande d’abord, en citant les setlists et les concerts qui le perdent, et cette suppression est irréversible.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifie, change le statut et supprime tous les morceaux du groupe." },
            { role: "member", text: "Ne peut ni modifier ni supprimer les morceaux du groupe : **Suggérer une modification** envoie la correction aux admins (voir [[suggest-a-change-to-a-song]]). Une copie dans **Mes morceaux** se modifie librement (voir [[my-songs]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "Mes morceaux : ton propre répertoire",
      summary: "Morceaux et setlists que toi seul vois, qui te suivent dans chaque groupe, et comment en suggérer un à un groupe.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["mes morceaux", "morceaux privés", "répertoire personnel", "apporter des morceaux", "proposer un morceau"],
      related: ["repertoire-overview", "edit-or-delete-a-song", "suggest-a-change-to-a-song", "build-a-setlist"],
      body: [
        { type: "p", text: "**Mes morceaux** est à toi, pas à un groupe. Personne d’autre ne le voit, admins compris, et il ne change pas quand tu changes de groupe. Tu y fais tout ce qu’un admin fait : ajouter, modifier, jouer, écrire des notes, ajouter des fichiers et préparer des setlists." },
        {
          type: "steps",
          title: "L’ouvrir et le remplir",
          items: [
            "Dans le répertoire, touche **Mes morceaux** à côté du nom du groupe, en haut. Sur une tablette en paysage et sur un ordinateur, touche d’abord le nom en haut, puis **Mes morceaux**. Il est aussi sous **Toi et réglages** sur la page **Groupe**.",
            "Touche **Ajouter le morceau** pour en écrire un nouveau : voir [[add-a-song]].",
            "Pour prendre des morceaux d’un groupe, touche **Importer d’un groupe** (ensuite, c’est dans **Options**). Choisis le groupe, coche les morceaux ou choisis une setlist entière, puis apporte-les. Un morceau que tu as déjà le dit et reste comme le tien.",
            "Depuis un morceau d’un groupe, touche **Options**, puis **Créer ma version**.",
          ],
        },
        {
          type: "steps",
          title: "Donner un morceau à un groupe",
          items: [
            "Ouvre ton morceau. La ligne sous le titre dit où il en est, par exemple **Toi seul vois ce morceau**. Touche-la.",
            "Choisis le groupe, ajoute un message si besoin, et suggère-le. Les admins du groupe le trouvent dans **Suggestions des membres**. Dans un groupe où tu es admin, il n’y a personne à qui demander : tu l’ajoutes toi-même.",
            "Tu peux continuer à changer le tien pendant qu’ils décident, ou toucher **Retirer la suggestion**.",
          ],
        },
        {
          type: "table",
          head: ["Ce que dit la ligne", "Signification"],
          rows: [
            ["**Toi seul vois ce morceau**", "Aucun groupe ne l’a de toi."],
            ["« Modifié par toi », avec le nom du groupe", "Le tien diffère de celui du groupe. Suggère tes changements, ou garde-les pour toi."],
            ["« En attente de », avec le nom du groupe", "Tu l’as suggéré ; les admins n’ont pas encore répondu."],
            ["« A ta version », avec le nom du groupe", "Un admin l’a accepté : tout le groupe le joue maintenant à ta façon."],
            ["« L’a modifié », avec le nom du groupe", "Le morceau du groupe a changé depuis que tu l’as pris. Touche la ligne pour voir quoi, puis prends leurs changements ou garde les tiens, partie par partie là où vous avez tous deux changé."],
          ],
        },
        {
          type: "list",
          title: "Un morceau, ses versions",
          items: [
            "**Tout** montre chaque morceau une seule fois, les tiens et ceux des groupes ensemble : titre, artiste, puis où il est avec sa tonalité. De là s’ouvre ta version, si tu en as une. Depuis le nom d’un groupe, une setlist ou un concert, c’est toujours celle du groupe.",
            "Un morceau qui a plusieurs versions dit sous son titre laquelle tu lis. Touche-la pour voir les autres et ce qui change.",
            "Ta version est dans une autre tonalité ? Le nombre juste après dit à combien de demi-tons elle est de celle du groupe : **D +2**.",
            "Enregistrer ta version ne change jamais le morceau d’un groupe. Quand elle est différente, on te demande si le groupe doit l’avoir aussi : un admin la met à jour, un membre la suggère aux admins. **Seulement ma version** arrête la question pour ce morceau ; dans **Versions**, le bouton reste.",
            "La question vient aussi sans réseau. Ta réponse reste sur ton appareil et part quand tu es de nouveau en ligne. Si entre-temps le morceau du groupe a changé, rien n’est envoyé et on te le dit.",
            "Quand toi et le groupe avez changé la même partie, **Versions** le dit. Touche cette ligne pour choisir l’une des deux.",
          ],
        },
        {
          type: "list",
          title: "Ce qui reste à toi",
          items: [
            "Les enregistrements et partitions d’un groupe ne sont pas copiés : dans **Mes morceaux**, ils se lisent tant que tu es dans ce groupe.",
            "Si tu quittes un groupe, les morceaux que tu as pris restent à toi, avec leurs paroles, leurs accords et leurs notes. Seuls les enregistrements et partitions du groupe s’arrêtent, et tu peux ajouter les tiens.",
            "**Mes morceaux** est pour tout le monde, avec autant de morceaux que tu veux. Les fichiers que tu y ajoutes comptent dans ton espace, pas dans celui d’un groupe.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "La recherche regarde dans les morceaux du groupe et dans les tiens, et les montre en deux groupes, pour que tu saches toujours à qui est un morceau. Dans **Tout**, chaque morceau tient en une seule ligne.",
            "Tu joues dans plusieurs groupes ? En haut, touche le nom d’un groupe pour voir ses morceaux, ou **Tout** pour voir chaque morceau une seule fois, les tiens et les leurs. Le reste de l’app reste sur le groupe actuel.",
            "Quand tu prends les modifications du groupe, ses indications arrivent avec ses paroles ; quand tu suggères ta version, tes indications restent dans ta chanson.",
          ],
        },
        { type: "note", tone: "privacy", text: "Un groupe ne voit jamais ce qu’il y a dans **Mes morceaux**. Il voit un morceau seulement quand tu le suggères ou l’ajoutes." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "A le même **Mes morceaux** que tout le monde. Ajoute un morceau à son groupe sans demander." },
            { role: "member", text: "Modifie librement dans **Mes morceaux** et suggère un morceau aux admins du groupe." },
          ],
        },
      ],
    },
    {
      id: "lyrics-and-chords-format",
      title: "Comment s’écrivent les paroles et les accords",
      summary: "Le format des morceaux du groupe : sections, accords dans le texte, et ce que l’app remet en ordre à l’enregistrement.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chordpro", "markdown", "sections", "couplet", "refrain", "accords dans le texte", "format", "json"],
      related: ["read-a-song", "chord-editor", "import-chords-and-lyrics", "voice-parts"],
      body: [
        { type: "p", text: "Les paroles sont du texte simple avec quelques repères. Le même texte contient les mots et les accords : un seul morceau sert au chanteur comme aux musiciens." },
        {
          type: "list",
          title: "Les repères",
          items: [
            "Une section commence par une ligne de titre : `# Verse 1` ou `[Chorus]`. Le refrain revient ? `[Chorus]` seul, sans lignes en dessous, suffit : la page du morceau affiche « À nouveau : » et ses premiers mots.",
            "Une ligne vide sépare les strophes.",
            "Un accord se met entre crochets juste avant le mot sur lequel il tombe : `[Am]word`. Sur la page du morceau, il s’affiche au-dessus de ce mot.",
            "Une ligne d’accords seuls (une intro, un solo) s’affiche comme une seule rangée compacte d’accords : `[A] [D] | [E]  x2`. Un `|` trace une fine barre de mesure, deux espaces laissent un écart plus large entre les mesures et `x2` reste une petite note.",
            "`**bold**` et `*italic*` fonctionnent à l’intérieur d’une ligne.",
            "Les parties vocales sont des repères autour des mots : `{v2}…{/v2}` seconde voix, `{bv}…{/bv}` chœurs, `{all}…{/all}` tous, `{sp}…{/sp}` parlé. Voir [[voice-parts]].",
            "Le JSON marche aussi, par exemple une liste de lignes ou une liste de sections avec un nom et des lignes.",
          ],
        },
        {
          type: "list",
          title: "Ce que l’app remet en ordre à l’enregistrement",
          items: [
            "Les noms de sections sont uniformisés : « Rit. » devient Chorus, « [Strofa 2] » devient Verse 2. Les noms en italien, espagnol, français, allemand et portugais sont reconnus.",
            "Les couplets sans numéro sont numérotés quand il y en a plusieurs.",
            "Une ligne d’accords au-dessus d’une ligne de paroles (grilles accords au-dessus du texte) est fusionnée en accords dans le texte.",
            "Un accord placé devant une espace est rattaché au mot suivant.",
          ],
        },
        {
          type: "p",
          text: "Les noms de sections sont écrits en anglais dans le texte, mais chacun les voit dans la langue de son app.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Si les paroles ne peuvent pas être affichées, la page indique « Ces paroles ne peuvent pas être affichées. Vérifie leur format dans « Modifier ». »",
        },
      ],
    },
    {
      id: "read-a-song",
      title: "Lire les paroles et les accords",
      summary: "Lire sur la page du morceau : paroles, grille ou partition, la taille et ta tonalité.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["paroles", "accords", "structure", "lecteur", "taille du texte", "vue du morceau", "grille", "paroles et accords", "grille d’accords"],
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-pencil", "score-pages", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le répertoire, touche le morceau : sa page s’ouvre sur les paroles, la grille ou la partition.",
            "Touche la page pour le menu, puis **Paroles**, **Grille** ou **Partition** pour changer de vue, et **Accords** pour montrer ou cacher les accords sur les paroles.",
            "**Taille** change la taille du texte. **Ajusté** agrandit un morceau court autant que l’écran le permet ; un long défile à ta taille. Touche un accord, au-dessus des paroles ou dans la grille, pour voir sa position à la guitare.",
            "**Ma tonalité** décale les accords pour toi seul, sur cet appareil. Le morceau du groupe reste dans sa tonalité.",
          ],
        },
        {
          type: "table",
          head: ["Vue", "Ce qu’elle montre"],
          rows: [
            ["**Paroles**", "Les paroles, avec leurs accords au-dessus quand **Accords** est activé."],
            ["**Grille**", "Les accords mesure par mesure, ou ceux de chaque section dans des cadres."],
            ["**Partition**", "La photo ou le PDF ajouté. Si ton appareil n’affiche pas un PDF dans la page, touche **Ouvrir la partition**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "Dans le menu, touche **Mes réglages** : ta façon de lire et d’écouter, rien que pour toi. On y trouve **Adapter à l’écran**, **Taille du texte**, **Ma tonalité**, **Accords**, **Accords de guitare**, **Repères du groupe**, **Phrases et rythme**, **Signes de reprise** sur une grille et **Les morceaux s’ouvrent sur**. Une partition en PDF ou en photos a **Taille de la page** et **Pages sombres**, blanc sur noir pour la scène. Tu ne vois que ce que le morceau contient.",
            "**Les morceaux s’ouvrent sur** part de ce que tu joues : les paroles si tu chantes, la grille pour la batterie et les percussions, sinon les paroles. Si tu choisis la même autre vue sur quelques morceaux, la page commence par elle et te le dit, avec **Annuler**.",
            "Dessous, ce que tu entends et vois pendant la lecture : **Surlignage mobile**, **Décompte**, **Son du décompte** et **Vibration du décompte**. Puis tes notes : **Ajouter une note** et **Ajouter un fichier** (voir [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "Depuis **À travailler**, la page du morceau s’ouvre tout de suite. Sans internet, elle montre la copie gardée sur cet appareil ; s’il n’y est pas, elle le dit, avec **Réessayer**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "Le morceau remplit la moitié du haut (le Display) et le menu reste sur celle du bas (le Deck)." },
            { devices: ["tablet", "web"], text: "Sur un écran large en paysage, la page s’ouvre à côté du répertoire. **Jouer**, ou un toucher sur le morceau, lui donne toute la fenêtre ; **Revenir à la liste** ramène la liste." },
            { devices: ["duoBook", "duoLand"], text: "La page s’ouvre dans le second volet, à côté du répertoire." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "La page d’un morceau sur les paroles, avec les accords au-dessus." },
      ],
    },
    {
      id: "chart-symbols",
      title: "Symboles de la grille",
      summary: "Ce que chaque signe d’une grille te demande de jouer, avec l’ordre des mesures : reprises, fins, segno, coda et le reste.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["symboles", "signes", "légende", "reprise", "ritournelle", "ritornello", "segno", "coda", "d.c.", "d.s.", "da capo", "dal segno", "fine", "fin", "volta", "point d’orgue", "n.c.", "barre oblique", "mesure"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Toutes les grilles utilisent les mêmes signes : sur la page du morceau, dans l’éditeur et sur l’écran du morceau. Sous un signe qui change l’ordre, les mesures numérotées montrent ce que tu joues. Pour venir ici depuis un morceau, ouvre sa grille, puis **Options**, **Plus**, **Symboles de la grille**.",
        },
        {
          type: "symbols",
          title: "Reprises",
          rows: [
            { symbol: "repeat-start", what: "Début de reprise", text: "La partie à reprendre commence ici." },
            { symbol: "repeat-end", what: "Fin de reprise", text: "Retourne au début de la reprise et rejoue ; sans signe de début, repars du début." },
            { symbol: "repeat-times", n: 3, what: "3 fois", text: "Joue la partie reprise 3 fois en tout." },
            { symbol: "ending", n: 1, what: "Première fin", text: "Joue-la seulement la première fois." },
            { symbol: "ending", n: 2, what: "Deuxième fin", text: "La deuxième fois, saute la première fin et joue celle-ci." },
            { symbol: "repeat-bar", what: "Répète la mesure précédente", text: "Joue encore une fois la mesure d’avant." },
            { symbol: "repeat-two-bars", what: "Répète les deux mesures précédentes", text: "Joue encore une fois les deux mesures d’avant." },
          ],
        },
        {
          type: "symbols",
          title: "Sauts dans la forme",
          rows: [
            { symbol: "segno", what: "Segno", text: "Le D.S. te renvoie à cette mesure." },
            { symbol: "coda", what: "Coda", text: "Après un D.C. ou D.S. al Coda, saute du premier signe de coda au second." },
            { symbol: "to-coda", what: "Vers la coda", text: "Après le D.C. ou le D.S., saute d’ici à la coda." },
            { symbol: "dc", what: "Da capo", text: "Retourne au début et joue jusqu’au bout." },
            { symbol: "dc-al-coda", what: "Da capo al coda", text: "Retourne au début, puis saute au signe de coda." },
            { symbol: "dc-al-fine", what: "Da capo al fine", text: "Retourne au début et arrête-toi à Fine." },
            { symbol: "dc-al-ending", n: 2, what: "Da capo à la deuxième fin", text: "Retourne au début et termine par la deuxième fin." },
            { symbol: "ds", what: "Dal segno", text: "Retourne au segno et joue jusqu’au bout." },
            { symbol: "ds-al-coda", what: "Dal segno al coda", text: "Retourne au segno, puis saute au signe de coda." },
            { symbol: "ds-al-fine", what: "Dal segno al fine", text: "Retourne au segno et arrête-toi à Fine." },
            { symbol: "ds-al-ending", n: 2, what: "Dal segno à la deuxième fin", text: "Retourne au segno et termine par la deuxième fin." },
            { symbol: "fine", what: "Fine", text: "Après un D.C. ou D.S. al Fine, le morceau finit ici." },
          ],
        },
        {
          type: "symbols",
          title: "Dans la mesure",
          rows: [
            { symbol: "fermata", what: "Point d’orgue", text: "Tiens l’accord plus longtemps qu’écrit, puis repars avec le groupe." },
            { symbol: "no-chord", what: "Aucun accord", text: "Ici, on ne joue aucun accord." },
            { symbol: "slash", what: "Même accord, temps suivant", text: "Rejoue le même accord sur le temps suivant." },
            { symbol: "break", what: "Break", text: "Ici, le groupe s’arrête un instant." },
            { symbol: "on-cue", what: "Au signal", text: "Attends le signal de quelqu’un du groupe, puis continue." },
          ],
        },
        {
          type: "symbols",
          title: "Parties et barres",
          rows: [
            { symbol: "section", name: "A", what: "Section", text: "Une nouvelle partie commence ici ; Intro et Couplet sont écrits en mots." },
            { symbol: "time-signature", name: "3/4", what: "Mesure", text: "À partir d’ici, compte ce nombre de temps : ici, trois noires." },
            { symbol: "double-bar", what: "Double barre", text: "Une partie se termine ici." },
            { symbol: "final-bar", what: "Double barre finale", text: "La grille se termine ici." },
            { symbol: "end", what: "End", text: "Le morceau s’arrête ici." },
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Les lecteurs d’écran disent le nom de chaque signe dans ta langue (par exemple « Répète la mesure précédente »).",
            "Les mots écrits sur une mesure qui ne sont pas un signe (« Solo on AABA ») restent tels quels.",
            "Les grilles importées avant cette mise à jour montrent aussi les signes. Un point d’orgue, une barre oblique ou une reprise de deux mesures qui manquait revient quand tu importes la grille à nouveau.",
          ],
        },
      ],
    },
    {
      id: "transpose-and-tempo",
      title: "Transposer un morceau et trouver son tempo",
      summary: "Change la tonalité pour tout le groupe ou seulement sur ton écran, et trouve le BPM en tapant le rythme.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["transposer", "changer de tonalité", "demi-ton", "bpm", "tap tempo", "détection du tempo"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Où", "Ce que ça change", "Qui"],
          rows: [
            ["**Transposer**, dans l’éditeur du morceau", "La tonalité, la grille et les accords sur les paroles, pour tout le monde, après l’enregistrement.", "Admins"],
            ["**Ma tonalité**, dans la page du morceau", "Seulement ce que montre ton écran, gardé sur cet appareil. Pour le groupe, le morceau reste dans sa tonalité.", "Tout le monde"],
            ["**Tonalité dans cette setlist**", "La tonalité dans laquelle le groupe le joue dans cette setlist seulement : voir [[setlist-key]].", "Admins"],
          ],
        },
        {
          type: "steps",
          title: "Transposer pour tout le groupe",
          items: [
            "Dans la page du morceau, ouvre **Options** (•••) et touche **Modifier**. Sur téléphone, ouvre **Plus d’outils** à la fin de **Détails**.",
            "Sous **Transposer**, descends ou monte d’un demi-ton à la fois. La tonalité et les accords bougent ensemble.",
            "Touche **Enregistrer**. Le groupe est prévenu que la tonalité et les accords ont changé.",
          ],
        },
        {
          type: "steps",
          title: "Trouver le BPM",
          items: [
            "Dans **Détails**, dans l’éditeur, touche **Tap** en rythme avec le morceau. Après deux touches, le BPM se remplit.",
            "Si le nombre est la moitié ou le double du vrai tempo, touche **Moitié** ou **Double**.",
          ],
        },
        { type: "p", text: "Un enregistrement et pas de BPM ? **Trouver le tempo**, dans **Détails**, le tire de l’enregistrement. Pour les mesures et chaque accélération ou ralentissement, ouvre **Faire suivre les paroles** : voir [[song-live-settings]]." },
      ],
    },
    {
      id: "chord-editor",
      title: "Modifier les accords d’un morceau",
      summary: "Pose les accords sur les mots d’un toucher, copie-les d’une section à l’autre et modifie la grille mesure par mesure.",
      roles: ["admin"],
      kind: "task",
      keywords: ["éditeur d’accords", "modifier les accords", "ajouter un accord", "déplacer un accord", "copier les accords", "ireal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          title: "Sur les paroles",
          items: [
            "Dans la page du morceau, ouvre **Options** (•••) et touche **Modifier**, puis **Paroles et accords**.",
            "Touche un mot, puis **Accord**. Choisis un des accords du morceau ou écris-en un nouveau. Touche un autre mot pour continuer, et **OK** pour revenir aux paroles.",
            "Pour changer ou retirer un accord, touche-le. Pour le déplacer, fais-le glisser sur un autre mot.",
            "Mêmes accords au couplet suivant ? Si une section n’en a pas encore, **Copier des accords** les prend dans une autre.",
          ],
        },
        {
          type: "steps",
          title: "Indications pour le groupe",
          items: [
            "Dans **Paroles et accords**, touche un mot, ou le nom d’une section, puis **Indications**, à côté de **Accord**.",
            "Sur un mot, choisis **Stop**, **Tenir**, **Monter** ou **Doux** ; sur une section, **Sans batterie**, **Basse seule**, **Monter** ou **Doux**. Ou écris tes propres mots, comme « batterie seule ».",
            "Un morceau avec une grille a ses indications sur les mesures : touche une mesure, puis **Indications**. Si une partie revient, choisis si l’indication vaut à chaque fois ou seulement la 1re, la 2e fois, etc.",
            "Le groupe les lit au-dessus des paroles, sur la grille et sur les cases d’accords, pas sur une partition. Chacun peut les masquer dans **Mes réglages**, avec **Repères du groupe**.",
          ],
        },
        {
          type: "steps",
          title: "Positions d’accords pour guitare",
          items: [
            "Touche **Positions**, au-dessus des paroles. Sur un téléphone, tu peux aussi toucher un accord dans **Paroles et accords**, ou sa mesure dans **Grille**, puis **Dessiner sa position**. Il y a une carte par accord du morceau. Les flèches passent par les positions que l’app connaît ; **Dessiner** crée la tienne.",
            "Active **Les montrer dans le morceau** et tout le groupe les voit avec les accords. Sinon, chacun peut quand même toucher un accord, au-dessus des paroles ou dans la grille, pour voir sa position.",
            "**Dessiner** est sur chaque carte : touche là où vont les doigts, et au-dessus d’une corde pour dire si elle est à vide ou non jouée. **À partir de la case** monte le long du manche. **Utiliser** garde ta position.",
          ],
        },
        {
          type: "steps",
          title: "Mesure par mesure",
          items: [
            "Touche **Grille**. S’il n’y a pas encore de grille, pars de **Depuis les accords des paroles**, **L’écrire à la main** ou **Importer une grille**.",
            "Touche une mesure pour changer ses accords, ses reprises et ce qui suit, pour y mettre une indication, ou pour écrire au-dessus un rythme ou une courte phrase. Touche le nom d’une section pour la renommer, la déplacer, la copier ou la supprimer.",
            "**Avec reprises** montre la grille courte, avec ses signes ; **Chaque mesure** la montre dans l’ordre où on la joue.",
          ],
        },
        {
          type: "steps",
          title: "Un rythme ou une phrase",
          items: [
            "Dans **Grille**, touche une mesure, puis **Rythme** : choisis un des **Rythmes courants**, ou construis-en un avec les figures.",
            "Pour un riff ou quelques notes, touche **Phrase** : dis qui la joue et combien de mesures elle dure, puis écris les notes. Le téléphone a un petit piano ; sur un plus grand écran, tu écris sur la portée.",
            "Le groupe les lit au-dessus des mesures. Chacun peut les couper dans **Mes réglages**, avec **Phrases et rythme**.",
          ],
        },
        {
          type: "list",
          title: "Ce que l’éditeur vérifie",
          items: [
            "**Mettre au format** s’affiche quand les noms de section ou les accords peuvent être remis au propre ; enregistrer le fait aussi.",
            "L’éditeur signale quand les accords sonnent dans une autre tonalité que celle du morceau, avec un bouton pour les transposer, et quels accords sont sur les paroles mais pas dans la grille. Si le morceau n’a pas de tonalité et que les accords sont clairs, il demande, par exemple, « On dirait G. L’utiliser comme tonalité ? » : **L’utiliser** la règle, **Pas maintenant** la laisse vide.",
          ],
        },
        { type: "p", text: "**Aperçu** montre comment le morceau se lira pendant que tu écris : à la place de l’éditeur, ou à côté sur un écran large. Touche **Enregistrer** quand tu as fini : le groupe reçoit une notification push indiquant que les accords ont changé. La flèche en haut annule la dernière étape." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifie les accords du groupe pour tout le monde." },
            { role: "member", text: "Propose une correction d’accords avec **Suggérer une modification** (voir [[suggest-a-change-to-a-song]]), ou modifie une copie dans **Mes morceaux** (voir [[my-songs]])." },
          ],
        },
      ],
    },
    // ───────────────────────────── Parties vocales ─────────────────────────────
    {
      id: "voice-parts",
      title: "Les parties vocales dans les paroles",
      summary: "Voix principale, seconde voix, chœurs, tous ensemble et passages parlés ont chacun leur aspect : chaque chanteur trouve sa partie.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["voix", "harmonie", "chœurs", "choeurs", "seconde voix", "deuxième voix", "chorale", "parlé", "chant principal", "parties", "parties vocales", "bv", "v2"],
      related: ["mark-voice-parts", "who-sings-what", "highlight-my-part", "lyrics-and-chords-format", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Quand un morceau a plusieurs voix, ses paroles peuvent montrer qui chante quels mots. Chaque partie a son propre aspect, fait d’une forme et d’une couleur : il reste lisible sur une scène sombre, en plein soleil et pour les musiciens daltoniens.",
        },
        {
          type: "table",
          head: ["Partie", "Aspect"],
          rows: [
            ["**Voix principale**", "Texte normal. Les lignes sans partie sont la voix principale."],
            ["**Seconde voix**", "Un trait de couleur continu sous les mots."],
            ["**Chœurs**", "Un trait de couleur en tirets sous les mots."],
            ["**Tous**", "En gras, avec un trait de couleur : tout le monde chante."],
            ["**Parlé**", "Un trait de couleur en pointillé sous les mots."],
          ],
        },
        {
          type: "list",
          title: "Où tu les vois",
          items: [
            "Sur la page du morceau, sur l’écran du morceau et sur le retour de scène d’un appareil à double écran.",
            "Les parties utilisées par le morceau sont nommées avec qui chante chacune, par exemple « Chœurs · Sam, Alex » : sous la dernière ligne sur la page du morceau, en haut de l’écran du morceau. Elles n’apparaissent que si le morceau a des parties.",
            "Sans réseau aussi : les parties voyagent avec la setlist sur ton téléphone ([[live-mode-offline]]).",
            "Une note de répétition sur une ligne nomme la partie, par exemple « Chœurs · ligne 3 ».",
          ],
        },
        {
          type: "list",
          title: "Comment elles s’écrivent",
          items: [
            "Tu n’as rien à taper : les admins marquent les parties dans l’éditeur d’accords ([[mark-voice-parts]]).",
            "Dans le texte des paroles, une partie est un court repère autour des mots : `{v2}…{/v2}` seconde voix, `{bv}…{/bv}` chœurs, `{all}…{/all}` tous, `{sp}…{/sp}` parlé. La voix principale n’a pas de repère.",
            "Par exemple, `{bv}(ooh, [Am]yeah){/bv}` est une ligne de chœurs avec un accord sur « yeah ».",
            "Une partie couvre une ligne entière ou quelques mots de la ligne, jamais plus d’une ligne. L’app remet les repères en ordre quand le morceau est enregistré.",
            "Tes notes et les notes de répétition restent sur leur ligne quand des parties sont ajoutées.",
          ],
        },
        { type: "shot", id: "voice-parts-stage", caption: "Un morceau avec des parties vocales, pendant qu’on joue : la légende en haut, la seconde voix sur un trait continu et les chœurs sur des tirets." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Indiquer qui chante quelle ligne",
      summary: "Dans l’éditeur du morceau, sélectionne une ligne ou quelques mots et choisis Voix principale, Seconde voix, Chœurs, Tous ou Parlé.",
      roles: ["admin"],
      kind: "task",
      keywords: ["choix de la voix", "marquer les chœurs", "harmonie", "seconde voix", "modifier les parties", "voix", "parties vocales", "choristes"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Dans la page du morceau, ouvre **Options** (•••) et touche **Modifier**, puis **Paroles et accords**.",
            "Sélectionne les mots d’une voix. Pour une ligne entière sur téléphone, touche la ligne puis **Marquer**, au-dessus du clavier ; depuis le nom d’une section, **Marquer** prend toute la section.",
            "Touche la voix. Les mots prennent tout de suite son aspect. **Lead** enlève une marque.",
            "Touche **Enregistrer**.",
          ],
        },
        { type: "p", text: "Dans les paroles, une ligne entière entre parenthèses, comme « (ooh, yeah) », ressemble à des chœurs, et une ligne qui commence par « Tous : » ressemble à tout le monde ensemble. L’éditeur dit combien il en a trouvé : **Marquer les parties vocales** les marque, **Pas maintenant** laisse les paroles telles quelles." },
        {
          type: "list",
          title: "Noms et couleurs",
          items: [
            "**Nommer les styles** donne à **Seconde voix**, **Chœurs**, **Tout** et **Parlé** les noms que tu veux pour ce morceau, par exemple « Theo et Sam ». Tout le monde les voit.",
            "Donne une couleur aux mots sélectionnés, à un accord ou à tous et, dans **Nommer les styles**, à chaque style.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Marque les parties pour tout le groupe." },
            { role: "member", text: "Voit les parties. Pour demander un changement, utilise **Suggérer une modification** (voir [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Indiquer qui chante : les mots sélectionnés, puis les cinq voix." },
      ],
    },
    {
      id: "who-sings-what",
      title: "Dire qui chante quoi",
      summary: "Donne à chaque chanteur une couleur, sa partie et les lignes qu’il chante, pour tous les concerts ou pour une seule setlist.",
      roles: ["admin"],
      kind: "task",
      keywords: ["attribuer les chanteurs", "parties vocales", "choristes", "chanteur remplaçant", "qui chante", "chanteurs", "chanteuses", "couleurs des chanteurs", "ajouter une voix", "harmonie au-dessus"],
      related: ["voice-parts", "highlight-my-part", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre la page du morceau et touche **Qui chante quoi**, sous la dernière ligne des paroles. Sur l’écran du morceau, c’est en haut, une fois que le morceau a des voix marquées ou des chanteurs.",
            "Chaque chanteur a une ligne à sa couleur, par exemple « Lena P. · Lead » ou « Sam O. · Chœurs ».",
            "Pour ajouter un chanteur, touche **Ajouter une voix**, touche un membre, écris sa partie dans **Sa partie**, par exemple « Harmonie au-dessus », et touche **Ajouter**. Un morceau peut avoir autant de voix qu’il en faut.",
            "Touche un nom, puis touche dessous les parties qu’il chante et les lignes des paroles qu’il chante : chaque ligne touchée prend la couleur de ce chanteur. Touche de nouveau une ligne pour la lui retirer.",
            "Dans un morceau ouvert depuis la setlist d’un concert, ou dans Live, **Ce concert seulement** est déjà choisi : **Enregistrer** ne change que ce concert, par exemple quand un remplaçant chante. Choisis **Chaque concert** pour changer qui chante le morceau d’habitude.",
            "Touche **Enregistrer**.",
          ],
        },
        {
          type: "list",
          items: [
            "La première fois, les chanteurs sont remplis d’après l’instrument de chaque membre : « Choriste » va à Chœurs, « Chant » à Lead. Change ce qu’il faut et enregistre.",
            "Une ligne que tu ne donnes à personne va aux chanteurs de sa partie. Les lignes que tout le monde chante affichent Tout le monde.",
            "Pour retirer un chanteur, touche la croix à côté de son nom.",
            "Pour revenir aux parties du morceau sur un concert, ouvre **Ce concert seulement** et touche **Utiliser les parties du morceau**.",
            "Un morceau qui a ses propres chanteurs pour ce concert le dit au-dessus des paroles, quand tu l’ouvres depuis la setlist du concert : **Chanteurs de ce concert**.",
            "Dans les paroles, chaque ligne affiche le nom de qui la chante, à sa couleur, et chaque chanteur peut garder seules ses lignes bien visibles ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Dit qui chante quoi, pour le morceau ou pour un concert." },
            { role: "member", text: "Voit les noms sur la page du morceau et à côté de chaque ligne. Ne peut pas les changer." },
          ],
        },
        { type: "shot", id: "who-sings-what", caption: "Qui chante quoi sur un concert : Chaque concert ou Ce concert seulement, chaque chanteur à sa couleur, et Ajouter une voix." },
      ],
    },
    {
      id: "highlight-my-part",
      title: "Ne voir que ta partie",
      summary: "Choisis Tout le monde pour voir toutes les lignes pareil, ou Ma partie pour garder tes lignes bien visibles et atténuer un peu les autres, sur ton propre appareil.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ma partie", "tout le monde", "atténuer", "mettre en avant", "surligner", "chanteur", "choriste", "lignes atténuées", "lignes grisées"],
      related: ["voice-parts", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre un morceau avec des voix, sur sa page ou pendant que tu joues.",
            "**Ma partie**, au-dessus des paroles, est activé : tes lignes restent bien visibles et les autres sont un peu atténuées.",
            "La première fois, un message indique « Les lignes que tu ne chantes pas sont atténuées. Touche Tout le monde pour toutes les voir. » Touche **Fermer**.",
            "Pour voir toutes les lignes de la même façon, touche **Tout le monde**. Touche **Ma partie** pour atténuer de nouveau les autres.",
          ],
        },
        {
          type: "list",
          items: [
            "Ta partie vient de **Qui chante quoi**. Si rien n’y est réglé, elle vient de ton instrument dans le groupe : avec « Choriste », tu vois Chœurs mis en avant.",
            "Quand le morceau dit qui chante quoi, chaque ligne commence par le nom de qui la chante, à sa couleur, avec **Tout le monde** comme avec **Ma partie**.",
            "Les lignes que tout le monde chante (**Tous**) restent toujours bien visibles.",
            "**Tout le monde** et **Ma partie** n’apparaissent que si tu chantes dans le morceau. Ton choix est gardé sur cet appareil et vaut pour tous les morceaux.",
          ],
        },
      ],
    },
    {
      id: "import-chords-and-lyrics",
      title: "Importer des accords et des paroles dans un morceau",
      summary: "Colle les paroles, ou importe un fichier ou un lien iReal Pro : l’éditeur montre ce qu’il y a dedans et tu prends ce que tu veux.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["importer des paroles", "coller des paroles", "chordpro", "musicxml", "grille d’accords", "import de fichier"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          title: "Trouver et coller les paroles",
          items: [
            "Dans **Détails**, dans l’éditeur, touche **Chercher les paroles** : une recherche web s’ouvre avec le titre et l’artiste déjà écrits. Il faut du réseau.",
            "Copie les paroles, reviens et touche **Coller les paroles**. L’app ne lit le presse-papiers qu’à ce moment-là.",
            "Vérifie l’aperçu, puis touche **Utiliser ces paroles**. Si le morceau a déjà des paroles, l’aperçu dit que celles-ci les remplacent.",
          ],
        },
        { type: "p", text: "**Paroles et accords** a les deux mêmes boutons, **Chercher** et **Coller**, pour les paroles avec leurs accords." },
        {
          type: "steps",
          title: "Importer un fichier ou un lien",
          items: [
            "Dans **Paroles et accords**, touche **Importer**. Dans **Détails**, le bouton est **Importer les accords**, et dans **Grille**, s’il n’y a pas encore de grille, **Importer une grille**.",
            "**Choisir un fichier** : MusicXML, ChordPro, texte, un PDF ou une photo. Ou colle les accords au-dessus des paroles, ou un lien iReal Pro, et touche **Lire**.",
            "**Ce qu’il contient** liste ce qui a été trouvé, chacun avec son interrupteur : paroles et accords, grille, partition, enregistrement. Chacun dit s’il remplace ce que le morceau a déjà ou s’il le garde.",
            "Touche **Ajouter**, puis **Enregistrer**.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Quand tu colles, les lignes vides séparent les sections ; les accords au-dessus des paroles ou entre [crochets] restent avec elles. Des paroles sans noms de section sont découpées en couplets, pré-refrains et refrains.",
            "Ce que la page a laissé autour des paroles (crédits, liens, boutons) est retiré, et l’aperçu dit quoi.",
            "Un fichier .lrc contient aussi le moment de chaque ligne, pour un enregistrement : importe-le depuis **Paroles et accords**. Chaque ligne s’allume alors toute seule. Il faut le BPM du morceau : s’il manque, l’app le demande.",
            "Depuis iReal Pro sur ton appareil : Partager › Exporter › MusicXML, enregistre-le dans Fichiers, puis **Choisir un fichier**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Seul ton groupe voit les paroles et les grilles que tu importes. N’importe que ce que tu as le droit d’utiliser." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Importe dans tous les morceaux du groupe." },
            { role: "member", text: "Importe dans les morceaux de **Mes morceaux**. Pour un morceau du groupe, utilise **Suggérer une modification** (voir [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "import-from-ireal-pro",
      title: "Importer une grille d’accords depuis iReal Pro",
      summary: "Cherche ton morceau sur le forum iReal Pro et importe dans BandWith les accords, la forme, la tonalité et le tempo d’un morceau ou d’une playlist.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ireal", "ireal pro", "irealb", "grille d’accords", "playlist", "forum"],
      related: ["import-chords-and-lyrics", "read-a-song", "chord-editor"],
      body: [
        {
          type: "steps",
          title: "Dans un morceau",
          items: [
            "Dans l’éditeur du morceau, ouvre **Importer les accords** dans **Détails**, puis **Cherche-le sur le forum iReal Pro**.",
            "Vérifie le titre et touche **Chercher dans le forum iReal Pro**. Le forum s’ouvre sur cette recherche : touche un morceau, ses accords arrivent aussitôt.",
            "Vérifie **Ce qu’il contient**, touche **Ajouter**, puis **Enregistrer**.",
          ],
        },
        {
          type: "steps",
          title: "Plusieurs morceaux d’un coup",
          items: [
            "Dans **Ajouter le morceau**, touche **Plusieurs morceaux d’iReal Pro** et cherche dans le forum.",
            "Une playlist s’ouvre avec toute sa liste. Les morceaux du nom cherché arrivent cochés : coches-en d’autres, ou écris dans **Chercher un morceau** pour raccourcir une longue liste.",
            "Touche le bouton du bas : il dit combien de morceaux arrivent.",
          ],
        },
        { type: "p", text: "Aux deux endroits, tu peux aussi coller un lien irealb:// dans **Lien iReal Pro**." },
        { type: "p", text: "Ce qui arrive : les accords et la forme (sections, mesures, reprises), avec la tonalité, le style, le tempo et la mesure. Ni mélodie ni paroles." },
        { type: "note", tone: "tip", text: "Si ton navigateur bloque la fenêtre du forum, autorise les pop-up pour BandWith et réessaie." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Le forum s’ouvre dans une fenêtre à côté de l’app. Fais glisser le lien d’un morceau sur le cadre, ou copie-le et touche **Coller le lien**." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Ouvrir une grille MusicXML depuis une autre app",
      summary: "Envoie un fichier MusicXML à BandWith et associe sa grille d’accords à un morceau.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ouvrir dans", "feuille de partage", "musicxml", "fichier reçu", "associer la grille"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Dans une autre app (par exemple iReal Pro ou Fichiers), partage ou ouvre un fichier MusicXML avec BandWith.",
            "BandWith ouvre une feuille **Fichier reçu**. Les admins voient **Associer la grille d’accords** ; les membres voient **Suggérer la grille d’accords**.",
            "Choisis le morceau concerné. Utilise **Chercher un morceau** pour le trouver. Un morceau qui a déjà une grille indique qu’elle sera remplacée.",
            "Touche **Ouvrir les accords** pour vérifier, ou **OK**.",
          ],
        },
        {
          type: "list",
          items: [
            "Pour un nouveau morceau, ajoute d’abord le morceau. Puis, dans son éditeur, touche **Importer les accords** dans **Détails** : le fichier est là, avec son nom et **Ouvert avec BandWith**. Touche-le, regarde **Ce qu’il contient**, touche **Ajouter**, puis **Enregistrer**.",
            "Touche **Ignorer le fichier** si tu n’en veux pas.",
            "Une partition avec des paroles mais sans accords chiffrés ne donne pas de grille ; pour garder ses paroles, importe le fichier dans **Paroles et accords** (voir [[import-chords-and-lyrics]]).",
            "Si tes morceaux ne se chargent pas, la fiche affiche « Impossible de charger tes morceaux » avec **Réessayer**. Elle ne dit jamais que le répertoire est vide quand elle n’a simplement pas pu le lire.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "La grille est associée tout de suite au morceau du groupe." },
            { role: "member", text: "La grille part chez l’admin comme suggestion. Le morceau du groupe ne change pas tant qu’il ne l’a pas acceptée." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Non disponible : la réception de fichiers depuis d’autres apps fonctionne dans les apps pour téléphone et tablette." },
          ],
        },
      ],
    },
    {
      id: "import-a-song-list",
      title: "Importer une liste de morceaux",
      summary: "Ajoute plein de morceaux d’un coup depuis un fichier CSV ou texte, ou choisis des morceaux de notre liste pendant que tu tapes.",
      roles: ["admin"],
      kind: "task",
      keywords: ["csv", "excel", "tableur", "import en masse", "txt", "numbers", "google sheets", "suggestions", "supprimer des morceaux", "suppression en masse", "annuler l’import"],
      related: ["add-a-song", "repertoire-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, sur **Morceaux**, touche **Options** (•••) en haut, puis **Importer une liste de morceaux**. Avec une bibliothèque vide, tu peux aussi toucher **Importer (CSV/TXT)**.",
            "Choisis un fichier .csv, .tsv ou .txt, de 2 Mo maximum.",
            "Un aperçu liste les morceaux trouvés, tous cochés. Au-dessus : combien de lignes ont été écartées (lettres seules, titres comme « Set 1 » ; les lignes vides ne sont pas comptées) et combien de morceaux sont déjà dans ta bibliothèque. Décoche ceux que tu ne veux pas, puis touche **Ajouter** (il indique combien de morceaux sont cochés). **Annuler** n’ajoute rien. Si l’ajout échoue, l’aperçu reste avec tes coches, indique que l’import n’a pas abouti et propose **Réessayer**. **Réessayer** n’ajoute jamais deux fois les mêmes morceaux.",
            "Tu as changé d’avis ? Touche **Annuler** sur la ligne qui confirme l’import : les morceaux que tu viens d’ajouter sont retirés.",
          ],
        },
        {
          type: "list",
          title: "À quoi peut ressembler le fichier",
          items: [
            "Un tableur enregistré en CSV (Excel, Numbers, Google Sheets) avec une ligne d’en-tête. Colonnes lues : title (ou song, name, track), artist (ou band, performer), key, bpm (ou tempo), duration (ou length, time ; m:ss ou secondes) et genre.",
            "Une simple liste tapée dans Notes : un morceau par ligne, sous la forme « Titre - Artiste », « Titre – Artiste », « Titre, Artiste » ou juste « Titre ». Les lignes numérotées, les puces et les lignes vides ne posent pas de problème. Une ligne n’est jamais coupée en mots.",
            "Jusqu’à 2000 morceaux par fichier.",
          ],
        },
        {
          type: "p",
          text: "Un morceau déjà dans la bibliothèque est écarté : même titre et même artiste, ou même titre si la ligne n’a pas d’artiste. Si presque chaque ligne ne contient qu’un mot, l’aperçu prévient que le texte est peut-être coupé sur plusieurs lignes. Les morceaux importés sont ajoutés en **À l’étude**, pour que le groupe les vérifie ; active **Prêts à jouer** dans l’aperçu pour les ajouter en **Prêt**.",
        },
        {
          type: "steps",
          title: "Choisir dans notre liste de morceaux",
          items: [
            "Dans **Ajouter le morceau**, tape quelques lettres du titre ou de l’artiste : des morceaux de notre liste apparaissent sous le champ.",
            "Touches-en un pour remplir le titre, l’artiste, le genre et la durée. Rien n’entre dans ta bibliothèque tant que tu n’ajoutes pas le morceau.",
          ],
        },
        {
          type: "steps",
          title: "Supprimer plusieurs morceaux d’un coup",
          items: [
            "Dans le Répertoire, sur **Morceaux**, touche **Options** (•••), puis **Supprimer des morceaux**.",
            "Coche les morceaux, ou touche **Tout sélectionner**. Puis touche **Supprimer** (il indique combien de morceaux sont cochés) et confirme. Leurs enregistrements et fichiers sont supprimés aussi, et c’est définitif.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "L’import d’une liste de morceaux est réservé aux admins : elle va directement dans la bibliothèque du groupe. Les membres suggèrent les morceaux un par un, et un admin examine chacun d’eux.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Voit **Importer une liste de morceaux** et **Supprimer des morceaux**." },
            { role: "member", text: "Ne les voit que dans **Mes morceaux**, pour une liste à soi." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Écouter un enregistrement, ouvrir une partition ou un lien",
      summary: "Jouer un morceau sur sa page, avec un décompte et un surlignage qui avance, et ouvrir ses fichiers.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["écouter", "audio", "mini-lecteur", "enregistrement", "spotify", "youtube", "grille pdf"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre le morceau et touche la page : **Jouer** est en bas. Sur téléphone, le bouton rond de la ligne d’un morceau le lance depuis la liste.",
            "Le décompte montre comment on compte, puis le morceau part : la ligne et l’accord joués s’allument et la page défile avec eux. **Surlignage mobile** dans **Mes réglages** l’arrête.",
            "Pour partir d’ailleurs, maintiens une ligne ou une mesure, ou touche **Options**, **Plus**, **Jouer à partir d’un point**.",
            "**Pause** est en bas à droite des paroles. Toucher la page montre ou cache seulement le menu : **Arrêter** s’y trouve, et revient au début.",
          ],
        },
        {
          type: "list",
          title: "Ce que tu entends",
          items: [
            "Avec plusieurs sources, **Écoute** dans le menu passe de l’une à l’autre : **Enregistrement**, **Bande**, **YouTube**, **Spotify** ou **Sans son**.",
            "**Sans son** suit le BPM, avec le décompte. La vidéo YouTube et Spotify passent dans leur propre lecteur ; le surlignage ne les suit pas.",
            "Un lien de partage Dropbox se lit comme un fichier ajouté, et un lien Google Drive aussi dans les apps téléphone et tablette, pas dans un navigateur. Un lien OneDrive peut ne pas marcher, et l’app dit comment le partager.",
            "Pour écouter l’enregistrement sans internet, touche **Garder sur l’appareil** dans **Options**, **Fichiers**, ou **Télécharger l’audio** sur une setlist pour tous ses morceaux.",
          ],
        },
        { type: "p", text: "Dans **Options**, **Fichiers**, un lien YouTube, Spotify ou d’accords s’ouvre dans l’app sur téléphone ou tablette, et dans un nouvel onglet sur ordinateur. La musique reste avec sa page : va ailleurs dans l’app et elle s’arrête, avec **Reprendre** proposé quelques secondes. Elle continue téléphone verrouillé ou avec une autre app devant." },
        { type: "note", tone: "tip", text: "Si rien ne s’ouvre, l’app dit qu’elle n’a pas pu ouvrir le morceau et de vérifier l’enregistrement ou les liens. Si un lien échoue dans le lecteur, **Ouvrir le lien** l’ouvre ailleurs." },
      ],
    },
    {
      id: "my-notes-and-files",
      title: "Mes notes et fichiers sur un morceau",
      summary: "Ajoute des notes privées sur un morceau, une ligne, un mot ou un accord, et garde tes propres fichiers, vus par personne d’autre.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["notes perso", "notes privées", "mes notes", "annotations", "mes fichiers", "mon enregistrement"],
      related: ["read-a-song", "stage-mode", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "note",
          tone: "privacy",
          text: "Tes notes et tes fichiers ne sont qu’à toi : personne d’autre dans le groupe ne les voit, admins compris. Le morceau du groupe ne change pas pour les autres.",
        },
        {
          type: "steps",
          title: "Ajouter une note",
          items: [
            "Ouvre la page ou l’écran du morceau. Maintiens une ligne, ou une mesure de la grille, une demi-seconde, puis touche **Note pour moi**.",
            "Ou touche **Ajouter une note** : c’est dans **Mes réglages**, dans le menu du morceau (pendant que tu joues, le bouton est **Note**). **Mes notes** s’activent toutes seules ; la première fois, une feuille explique ce que c’est : touche **Continuer**.",
            "Une barre en bas de l’écran indique **Touche la ligne où tu veux la note** : touche la ligne voulue, ou **Tout le morceau** pour une note sur tout le morceau. **Annuler** pour sortir.",
            "Quand tu mènes un morceau, maintenir une ligne propose plutôt de déplacer le groupe : touche **Options**, puis **Note**.",
            "Le même menu copie les paroles : **Copier la ligne** ou **Copier toutes les paroles** (avec Mes notes activées, garder le doigt sur une ligne ouvre ce menu au lieu de sélectionner le texte).",
            "Pour une ligne, choisis sur quoi porte la note : **Toute la ligne**, un de ses mots ou un de ses accords.",
            "Écris dans **Ma note** et touche **Enregistrer la note**.",
            "**Note enregistrée sur « … »** te dit où elle est allée.",
          ],
        },
        {
          type: "list",
          items: [
            "Tes notes s’affichent sous leur ligne, surlignées. Les notes sur tout le morceau s’affichent au-dessus des paroles.",
            "Touche une note pour la changer ou touche **Supprimer la note** : elle disparaît aussitôt, avec **Note supprimée** et **Annuler** pendant 10 secondes. Fermer une note dont les mots ont changé demande d’abord « Enregistrer les modifications ? ».",
            "Pendant que tu choisis la ligne d’une nouvelle note, Retour (ou Échap) annule seulement le choix : les paroles restent ouvertes.",
            "Une note reste sur sa ligne même quand un admin modifie les accords ou déplace des sections. Si sa ligne n’existe plus dans le morceau, elle remonte en haut pour ne pas se perdre.",
            "Désactive **Mes notes** pour les masquer, par exemple sur scène. Ce réglage est gardé sur cet appareil.",
          ],
        },
        {
          type: "steps",
          title: "Ajouter ton propre fichier",
          items: [
            "Avec **Mes notes** activé, touche **Ajouter un fichier** et choisis un enregistrement ou une partition.",
            "Il apparaît comme une puce sous la barre. Touche-la pour l’ouvrir ; touche son X et confirme pour le retirer.",
          ],
        },
        {
          type: "p",
          text: "Pour partager une note avec le groupe, touche **Suggérer au groupe** dans la feuille de la note. Elle part chez l’admin comme suggestion, avec la ligne sur laquelle elle était.",
        },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "Sur l’écran du morceau, la barre affiche **Note** et une icône pour **Ajouter un fichier**, pour tenir sur une ligne au-dessus des paroles." }],
        },
      ],
    },
    {
      id: "my-pencil",
      title: "Écrire sur un morceau avec mon crayon",
      summary: "Marque un souffle, une tenue, un mot à retenir ou dessine à la main sur les paroles ou la grille : pour toi ou, si tu es admin, pour tout le groupe.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["crayon", "écrire sur le morceau", "surligner", "surligneur", "respiration", "dessiner", "annotations", "mes repères", "gomme", "repères du groupe", "pour le groupe"],
      related: ["read-a-song", "my-notes-and-files", "chord-editor"],
      body: [
        { type: "note", tone: "privacy", text: "Ce que tu écris pour toi reste à toi : personne d’autre dans le groupe ne le voit, admins compris. Un admin peut aussi écrire **Pour le groupe** : ces marques, tout le groupe les voit, en bleu, et seuls les admins les changent." },
        {
          type: "steps",
          items: [
            "Sur la page du morceau, touche **Mon crayon** en haut. Si le morceau joue, il s’arrête.",
            "Choisis un outil en bas de l’écran, puis touche un mot ou une mesure. Avec **Surligner**, **Cercle**, **Plus fort** et **Moins fort**, tu peux aussi glisser sur plusieurs.",
            "**Texte** écrit un mot ou deux là où tu touches ; fais-les glisser pour les déplacer. **Dessin** dessine avec un doigt, et deux doigts déplacent la page.",
            "**Gomme** efface : touche une marque, ou glisse sur plusieurs. **Annuler** revient d’une étape.",
            "Admins : sous la ligne d’aide, choisis **Pour le groupe** (bleu) ou **Moi seul** (rose). Il s’ouvre sur **Pour le groupe**. **Gomme** et **Annuler** ne touchent que les marques choisies.",
            "Touche **OK** pour ranger le crayon.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Le surligneur est **Jaune**, **Bleu** ou **Violet**. **Souffle** est là si tu chantes ; les autres ont **Stop** à la place.",
            "Quand un admin corrige les paroles, tes marques restent sur leurs mots. Si un mot ou une mesure n’existe plus, le crayon dit combien de marques s’y trouvaient, avec **Effacer**.",
            "Tes marques sont dans ton compte : tu les retrouves sur tes autres appareils, même sans réseau. Pendant que tu joues, tu les lis ; si tu coupes **Mes notes**, elles se cachent.",
            "Ce que le groupe a écrit s’affiche en bleu, avec un trait bleu sous le surlignage. Tu écris le tien par-dessus, sans pouvoir le déplacer ni l’effacer. **Repères du groupe** dans **Mes réglages** le masque.",
            "Plus à dire ? Un texte plus long continue dans une note : voir [[my-notes-and-files]].",
            "Le crayon écrit aussi sur les pages d’un PDF ou de photos : touche d’abord **Partition**. Une marque reste sur sa page, même si un admin change l’ordre. Si la page est retirée, le crayon dit combien de marques s’y trouvaient.",
          ],
        },
      ],
    },
    {
      id: "score-pages",
      title: "Les pages d’une partition, et des pages qui suivent le morceau",
      summary: "Ajoute un PDF ou des photos et mets les pages dans l’ordre. Si le morceau a aussi ses paroles ou sa grille dans BandWith, les pages peuvent avancer avec lui.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "partition", "pages", "photos", "ordre des pages", "suivre la musique", "tourner les pages", "pivoter"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording"],
      body: [
        {
          type: "steps",
          title: "Ajouter les pages",
          items: [
            "Sur la page du morceau, ouvre **Options** (•••) et touche **Modifier**, puis **Détails**. Sous **Fichiers**, touche **Partition** et choisis un PDF ou des photos, jusqu’à 20 Mo chacun.",
            "**Ajouter des pages**, au bout de la rangée, en ajoute d’autres : jusqu’à 40 par morceau.",
            "Touche une page pour **Tourner à droite**, **Déplacer avant**, **Déplacer après** ou **Retirer la page**. Une photo a aussi **Papier plus blanc**, qui enlève les ombres ; **Photo d’origine** revient en arrière.",
            "Pour changer l’ordre, maintiens une page et fais-la glisser à sa nouvelle place.",
            "Touche **Enregistrer**.",
          ],
        },
        {
          type: "steps",
          title: "Leur faire suivre le morceau",
          items: [
            "Vérifie que le morceau a ses paroles ou sa grille dans BandWith, avec ses sections : ce sont elles qui font avancer les pages. Avec seulement un PDF ou des photos, **Suivre la musique** n’apparaît pas : les pages restent fixes et c’est toi qui les fais défiler. **Ajouter paroles et accords**, sous les pages, permet de les ajouter.",
            "Sous les pages, touche **Suivre la musique** : **Où commence chaque partie** s’ouvre.",
            "Touche la page là où commence la partie indiquée. L’app demande ensuite la suivante.",
            "Une partie qui revient se lit au même endroit. Touche la page seulement si elle est écrite de nouveau.",
            "Touche **OK**, puis **Enregistrer**.",
          ],
        },
        {
          type: "list",
          title: "Pendant que tu lis",
          items: [
            "Quand tu touches **Jouer** sur la page du morceau, la partie jouée s’éclaire et la page va jusqu’à elle.",
            "Avec deux doigts, tu agrandis les pages.",
            "« Ces pages restent immobiles pendant la lecture. » veut dire que personne n’a montré où commencent les parties : les admins ont **Montrer où commence chaque partie** à côté.",
            "Les pages qui restent fixes défilent au doigt. Une pédale ou un clavier (flèches, Page précédente, Page suivante) les tourne aussi ; après la dernière, l’écran passe au morceau suivant. Pendant que le morceau joue, la personne qui mène garde la pédale enfoncée pour changer de morceau.",
            "Pour un PDF, **Ouvrir le PDF** ouvre le fichier hors de la page.",
          ],
        },
        { type: "p", text: "Les admins le font pour le groupe. Sur un morceau à toi, dans [[my-songs]], tu le fais pour toi." },
      ],
    },

    // ───────────────────────────── Suggestions ─────────────────────────────
    {
      id: "suggest-a-song",
      title: "Suggérer un nouveau morceau",
      summary: "Suggère un morceau pour le répertoire ; un admin l’approuve ou le refuse.",
      roles: ["member"],
      kind: "task",
      keywords: ["proposer un morceau", "suggérer un morceau", "demande de morceau", "idée de morceau"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, sur **Morceaux**, touche **Suggérer**.",
            "Saisis le **Titre du morceau \\*** (le seul champ obligatoire) et l’**Artiste original**. Pour que le groupe puisse l’écouter, colle un lien dans **Lien (YouTube, Spotify ou un enregistrement)**.",
            "Touche **Suggérer**. La fiche se ferme et la page du morceau s’ouvre.",
          ],
        },
        {
          type: "list",
          title: "Ce qui se passe ensuite",
          items: [
            "Le morceau apparaît dans le Répertoire avec l’étiquette **Suggéré**, pour tout le groupe.",
            "Les admins du groupe reçoivent un push : « Morceau suggéré · … ». Plusieurs morceaux suggérés en moins d’une minute n’envoient qu’un seul push.",
            "Quand un admin l’approuve, il passe **À l’étude** et tu reçois un push. S’il est refusé, le morceau et ses fichiers sont supprimés, et tu reçois un push avec le motif de l’admin s’il en a donné un.",
          ],
        },
        {
          type: "p",
          text: "La fiche le dit : « Les admins voient ta suggestion et l’ajoutent aux morceaux du groupe. » Pour un morceau déjà dans la bibliothèque, envoie des paroles, des accords ou une nouvelle tonalité avec [[suggest-a-change-to-a-song]].",
        },
      ],
    },
    {
      id: "suggest-a-change-to-a-song",
      title: "Suggérer une modification d’un morceau",
      summary: "Envoie à l’admin une correction des paroles ou des accords, une nouvelle tonalité, un nouveau tempo ou une nouvelle durée, ou une note pour tout le groupe.",
      roles: ["member"],
      kind: "task",
      keywords: ["correction", "corriger les paroles", "corriger les accords", "note pour le groupe", "proposer une modification"],
      related: ["my-song-suggestions", "review-song-suggestions", "my-notes-and-files"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le répertoire, touche le morceau, ouvre le menu, puis **Options** et **Suggérer une modification**. Le morceau s’ouvre dans l’éditeur tel qu’il est maintenant, avec **Ta suggestion** sous son titre.",
            "Dans **Paroles et accords**, touche un mot, puis **Accord**, et choisis l’accord. Les paroles et les sections se modifient là aussi, comme dans [[chord-editor]].",
            "Dans **Grille**, modifie les mesures. Une suggestion peut modifier la grille du groupe, pas la retirer.",
            "Dans **Détails**, règle **Tonalité**, **BPM** ou **Durée**. Il y a aussi une **Note pour tout le groupe** et, si ça peut aider, un **Message pour les admins (facultatif)**.",
            "Touche **Envoyer aux admins** (**Envoyer** sur téléphone). L’app dit « Envoyé. Le morceau du groupe change quand les admins l’acceptent. »",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Le morceau du groupe reste le même pour tout le monde tant que l’admin n’a pas accepté ta suggestion.",
        },
        {
          type: "p",
          text: "Qui chante chaque ligne se lit seulement ici : « Pour changer qui chante une ligne, écris-le dans le message pour les admins. » Les enregistrements, les pages de partition et les couleurs ne peuvent pas non plus faire partie d’une suggestion.",
        },
        {
          type: "p",
          text: "Si tu sors sans envoyer, l’app garde un brouillon sur cet appareil : « Brouillon conservé. Pas encore envoyé. » Il revient la prochaine fois que tu suggères une modification de ce morceau, avec **Abandonner** pour le jeter. Abandonné par erreur ? **Remettre** reste là tant que tu ne quittes pas l’éditeur. Si le groupe a changé le morceau entre-temps, l’app le dit : envoyée comme ça, ta version prend la place de la nouvelle.",
        },
        {
          type: "p",
          text: "Tu peux aussi partir d’une de tes notes : ouvre-la et touche **Suggérer au groupe**. La note est envoyée avec la ligne sur laquelle elle était.",
        },
        {
          type: "p",
          text: "Les paroles et la grille arrivent comme une seule suggestion ; la tonalité, le tempo et la durée comme une autre ; la note à part. Les admins reçoivent un push nommé selon le type : « Correction des paroles · … », « Correction des accords · … » ou « Note pour le groupe · … ».",
        },
      ],
    },
    {
      id: "my-song-suggestions",
      title: "Suivre ou retirer tes suggestions",
      summary: "Vois lesquelles de tes suggestions attendent, lesquelles ont été acceptées, et retires-en une.",
      roles: ["member"],
      kind: "task",
      keywords: ["mes suggestions", "retirer", "statut de la suggestion", "en attente"],
      related: ["suggest-a-song", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, sur **Morceaux**, touche **Mes suggestions**. Sa ligne indique combien attendent l’admin. La page du morceau le dit aussi, avec **Ta suggestion est en attente** : touche-le pour ouvrir la suggestion.",
            "**En attente** liste celles encore ouvertes ; **Examinées** liste les autres avec leur résultat.",
            "Touche-en une pour la voir. **Modifications**, **Avant** et **Après** montrent la différence ; une suggestion examinée affiche le motif de l’admin s’il en a donné un.",
            "Pour retirer une suggestion en attente, touche **Retirer la suggestion**, puis de nouveau **Retirer la suggestion** pour confirmer, ou **La garder**. Tu reviens où tu étais, et elle reste dans **Examinées** comme **Retirée**.",
          ],
        },
        {
          type: "table",
          head: ["Étiquette", "Signification"],
          rows: [
            ["**En attente**", "Pas encore examinée."],
            ["**Accepté**", "Appliquée telle que tu l’as envoyée."],
            ["**Acceptée avec des modifications**", "L’admin l’a appliquée avec ses propres retouches."],
            ["**Non retenue**", "Refusée."],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Retirer la suggestion d’un nouveau morceau supprime le morceau et les fichiers que tu as joints. Les admins ne le voient plus.",
        },
      ],
    },
    {
      id: "review-song-suggestions",
      title: "Examiner les suggestions des membres",
      summary: "Accepte, accepte avec des modifications ou refuse ce que suggèrent les membres, avec un motif si tu veux.",
      roles: ["admin"],
      kind: "task",
      keywords: ["examiner", "approuver", "refuser", "suggestions des membres", "modérer"],
      related: ["suggest-a-change-to-a-song", "suggest-a-song", "edit-or-delete-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, sur **Morceaux**, touche **Suggestions des membres** (elle affiche « … à examiner »). Tu peux aussi toucher le push reçu.",
            "Sur **En attente**, touche une suggestion. Elle indique qui l’a faite et quand, avec son message.",
            "Regarde **Modifications** : le morceau tel qu’il se lit, avec ce qui est nouveau marqué et ce qui part barré, et les mesures qui changent dans la grille. **Avant** et **Après** montrent chaque version en entier. Pour un nouveau morceau, une liste montre ce qu’il contient, à vérifier avant de décider : **Paroles**, **Grille d’accords** et **Partition** s’ouvrent avec **Ouvrir**, et **Enregistrement** se lit avec **Lire 2:58** (sa durée).",
            "Écris si tu veux un **Motif (facultatif, … le verra)**.",
            "Touche **Accepter**, **Accepter avec des modifications** ou **Refuser**. L’app dit ce qui s’est passé (« Accepté. Tout le groupe l’a maintenant. ») et te ramène où tu étais.",
          ],
        },
        {
          type: "table",
          head: ["Bouton", "Ce qui se passe"],
          rows: [
            ["**Accepter**", "La modification est appliquée au morceau du groupe. Un nouveau morceau passe À l’étude."],
            ["**Accepter avec des modifications**", "La suggestion s’ouvre dans l’éditeur du morceau : corrige les paroles, les accords ou la grille, puis touche **Accepter avec ces modifications** (**Accepter** sur téléphone) ; toucher **Retour** avec des modifications demande **Garder tes modifications ?**, avec **Garder** et **Abandonner**. Une note s’ouvre comme du texte. Pour un nouveau morceau, la fiche **Infos du morceau** s’ouvre : change ce qu’il faut et touche **Enregistrer**, et le morceau est accepté tel que tu l’as modifié."],
            ["**Refuser**", "Rien ne change. Un nouveau morceau suggéré est supprimé, avec ses fichiers."],
          ],
        },
        {
          type: "list",
          items: [
            "Le membre reçoit un push avec le résultat et ton motif.",
            "Si le morceau a changé depuis la suggestion, l’écran prévient que tu compares avec sa version actuelle. Si quelqu’un a enregistré le morceau après que tu as ouvert la suggestion, accepter un changement des paroles ou des accords n’accepte rien : **Le morceau a changé entre-temps** montre les deux versions. Touche **Le garder** (la suggestion reste en attente) ou **Utiliser la suggestion** (**Utiliser ta version** si tu acceptais avec des modifications). Si le groupe a changé la grille après l’envoi de la suggestion, **Accepter** ouvre d’abord **La grille du groupe a changé**, avec le même choix : utiliser la suggestion remplace toute la grille.",
            "Une note pour le groupe est ajoutée aux notes du morceau. Une nouvelle tonalité, un nouveau tempo ou une nouvelle durée affiche ses valeurs, et **Accepter** les met sur le morceau. Pour un nouveau tempo sur un morceau avec une carte de tempo ou un enregistrement, le bouton est **Appliquer dans Infos du morceau** et la ligne au-dessus dit pourquoi : il ouvre **Infos du morceau** avec les nouvelles valeurs, à vérifier, et enregistrer là l’accepte.",
            "Les lignes calées gardent leurs temps quand tu acceptes de nouveaux mots ; si certaines doivent être retapées, l’app les nomme, à faire dans **Piste**. Qui chante chaque ligne reste comme le groupe l’a. Avec la version d’un membre, une ligne modifiée peut perdre son chanteur : l’écran le dit avant que tu acceptes.",
            "Une suggestion qui contient une grille d’accords remplace aussi la grille du morceau.",
            "Les suggestions examinées restent sous **Examinées**. Une longue liste affiche d’abord les plus récentes : touche **Charger les suggestions plus anciennes** en bas pour voir les autres.",
            "Pendant le chargement, la liste l’indique. Si elle ne se charge pas, elle affiche « Impossible de charger les suggestions » avec **Réessayer**, jamais qu’il n’y a rien à examiner.",
            "Un morceau qu’un membre propose de travailler ouvre **Demander de le travailler**, déjà rempli : **Envoyer**, ou **Pas maintenant**. Voir [[stage-mode]].",
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "Les suggestions s’ouvrent dans le second volet, à côté du Répertoire." },
          ],
        },
        { type: "shot", id: "music-suggestions", caption: "Une correction de paroles avec Modifications, Avant et Après, et les boutons d’examen." },
      ],
    },

    // ───────────────────────────── Setlists ─────────────────────────────
    {
      id: "build-a-setlist",
      title: "Préparer une setlist",
      summary: "Crée une setlist dans le Répertoire, ajoute des morceaux à chaque set, mets-les dans l’ordre et enregistre.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nouvelle setlist", "créer une setlist", "set list", "ordre de passage", "playlist"],
      related: ["setlists-and-sets", "setlist-key", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist", "music-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, touche **Setlists**, puis **Nouvelle setlist**.",
            "Saisis un **Nom de la setlist \\***, par exemple Soirée jazz 1er set, et touche **Créer la setlist**.",
            "La nouvelle setlist s’ouvre, avec le choix des morceaux par-dessus.",
            "Cherche, ou touche une puce de genre pour filtrer, coche les morceaux, puis touche **Ajouter**. Pour en ajouter plus tard, ouvre la setlist, touche **Modifier**, puis **Ajouter des morceaux**. Pour un seul morceau, le plus court est sur sa page : **Options**, **Plus**, **Ajouter à une setlist**. Il va à la fin du dernier set.",
            "Pour un deuxième set, touche **Nouveau set** : le Set 2 est créé et **Ajouter des morceaux** s’ouvre pour lui. Chaque set a ensuite son propre **Ajouter des morceaux au Set …** sous ses morceaux.",
            "Pour déplacer un morceau, appuie longuement dessus et fais-le glisser dans son set. Pour le passer dans un autre set, touche :move: sur sa ligne et choisis le set. Touche le X d’une ligne pour la retirer.",
            "Change le **Nom de la setlist** en haut si tu veux.",
            "Touche **Enregistrer** : le bouton est éteint tant que rien ne change. La setlist s’ouvre ensuite sur sa propre page, avec **Jouer**.",
          ],
        },
        {
          type: "list",
          title: "Ce qu’affiche l’éditeur",
          items: [
            "**Ordre de la setlist (… morceaux)** avec la durée **Total**.",
            "Avec plusieurs sets, chaque set est un bloc : **Set 1**, **Set 2**… avec ses morceaux et sa durée, et son propre **Ajouter des morceaux au Set …**.",
            "Le bouton ••• d’un set (**Options du Set …**) propose **Monter le set**, **Descendre le set** et **Retirer le set**. Retirer un set retire ses morceaux de la setlist ; ils restent dans la bibliothèque.",
            "Combien de morceaux n’ont pas de durée : ajoute-la avec Modifier pour avoir un total exact.",
          ],
        },
        {
          type: "p",
          text: "Après l’enregistrement, les membres actifs du groupe reçoivent un seul push avec ce qui a changé, par exemple « Setlist mise à jour · Rooftop set » et « Leo M. : 2 morceaux déplacés, 1 ajouté. » Un changement de nom n’est signalé que si aucun morceau n’a changé.",
        },
        { type: "p", text: "Pour la jouer en entier, ouvre la setlist et touche **Jouer la setlist** : la page de chaque morceau s’ouvre à son tour, et le suivant part tout seul. Dans les **Options** de la setlist, **Le morceau suivant démarre tout seul** l’arrête, pour cette setlist seulement. Un morceau avec une bande a aussi son propre choix : la flèche à côté de la tonalité dit que le suivant démarre tout seul, la pause qu’il t’attend. Ou touche un morceau : sa page s’ouvre avec le précédent et le suivant en bas, et un balayage change de morceau. Tout le groupe peut le faire (voir [[read-a-song]])." },
        { type: "p", text: "Tu peux aussi commencer sur bandwith.fun, avec le créateur de setlists gratuit : touches-y **Bring it to BandWith**. Avec un nouveau compte, ses morceaux sont dans ton répertoire et la setlist est prête dès que le groupe est créé. Avec un compte existant, l’app affiche **Ta setlist est là** : ajoute-la à ton groupe (il faut en être admin), ou **Pas maintenant** et retrouve-la plus tard dans Morceaux et setlists." },
        {
          type: "note",
          tone: "tip",
          text: "Si tu quittes l’éditeur sans enregistrer, l’app demande « Enregistrer les modifications de la setlist ? » avec **Enregistrer**, **Abandonner** et **Continuer à modifier**.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Crée, modifie, renomme et supprime les setlists." },
            { role: "member", text: "Ouvre les setlists en lecture seule : l’ordre, les sets, les tonalités et la durée, **Jouer la setlist** et, dans **Options**, **Exporter la setlist en PDF**. Pas de Modifier ni d’Enregistrer." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "La setlist s’ouvre dans le second volet, à côté de la liste des setlists." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "L’éditeur de setlist, set par set, chacun avec son propre Ajouter des morceaux." },
      ],
    },
    {
      id: "setlist-key",
      title: "Jouer un morceau dans une autre tonalité dans une setlist",
      summary: "Une setlist peut avoir sa propre tonalité pour un morceau. Le morceau et les autres setlists restent comme ils sont.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["tonalité de la setlist", "autre tonalité", "tonalité seulement ici"],
      related: ["build-a-setlist", "transpose-and-tempo", "setlists-and-sets"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre la setlist, dans le répertoire ou depuis son concert. La tonalité de chaque morceau est au bout de sa ligne.",
            "Touche la tonalité. **Tonalité dans cette setlist** s’ouvre : − et + la décalent d’un demi-ton à la fois.",
            "Touche **OK**. La nouvelle tonalité est enregistrée pour tout le groupe, seulement dans cette setlist. Si tu la changes depuis un concert, la feuille dit combien d’autres concerts ou répétitions à venir utilisent cette setlist : ils prennent aussi la tonalité.",
          ],
        },
        {
          type: "list",
          items: [
            "La ligne montre la nouvelle tonalité et, juste après, à combien de demi-tons elle est de celle du morceau : **D +2**. De même sur la page du morceau, pendant que tu joues et dans le PDF de la setlist. Ouvert depuis cette setlist et pendant que tu joues, le morceau montre ses accords dans cette tonalité.",
            "Pour revenir à la tonalité du morceau, rouvre le panneau : un bouton sous la tonalité le fait d’un toucher.",
            "Ta tonalité (**Ma tonalité**) part de celle de la setlist et reste à toi seul.",
            "Un enregistrement et une partition en PDF ou en photos ne changent pas de tonalité. Une bande de 7 minutes maximum change avec le morceau une fois que tu as dit dans quelle tonalité est le fichier (**Piste**, **Son**, **Ce fichier est en**) ; d’ici là, elle reste aussi telle quelle. Le panneau dit ce qui reste.",
          ],
        },
        { type: "note", tone: "warning", text: "**Les membres doivent avoir BandWith 2.0 ou plus récent pour voir cette tonalité.** Une app plus ancienne montre encore la tonalité du morceau." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Change la tonalité de n’importe quel morceau dans les setlists du groupe." },
            { role: "member", text: "Voit dans quelle tonalité chaque morceau est joué. Ne peut pas la changer." },
          ],
        },
      ],
    },
    {
      id: "setlists-and-sets",
      title: "Setlists, sets et setlists enregistrées",
      summary: "Le lien entre les setlists, les sets qu’elles contiennent, les setlists enregistrées et les concerts.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["sets", "set 1", "set 2", "modèle", "setlist enregistrée", "setlist du concert", "réserve", "nom du set", "rappel"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "Une setlist est une liste ordonnée de morceaux du groupe, divisée en sets (Set 1, Set 2…), par exemple avant et après une pause. Un morceau y figure une fois." },
        {
          type: "list",
          items: [
            "Les sets fonctionnent de la même façon dans le Répertoire, le formulaire du concert et l’aperçu du concert : chaque set est un bloc avec son propre **Ajouter des morceaux au Set …**, et **Nouveau set** sous le dernier crée le set suivant.",
            "Pour déplacer un morceau vers un autre set, touche :move: sur sa ligne et choisis le set, ou **Nouveau set** pour lui donner son propre set à la fin. L’ajouter depuis **Ajouter des morceaux au Set …** d’un autre set le déplace aussi : les morceaux d’un autre set affichent **Dans le Set …**, puis, une fois cochés, **Quitte le Set …**.",
            "Le bouton ••• d’un set le monte, le descend ou le retire. Les sets sont numérotés dans l’ordre ; un set sans morceaux n’est pas enregistré.",
            "Le même bouton ••• propose **Nommer ce set** : tout le groupe lit ce nom.",
            "**Ajouter des réserves**, à côté de **Nouveau set**, crée **En réserve** : des morceaux pour quand il reste du temps. Ils sont marqués **+**, ne comptent ni dans les morceaux ni dans la durée, et la lecture de la setlist comme Live s’arrêtent avant. Touche-en un pour le jouer ; **Suivant** te ramène là où en était la setlist.",
            "Chaque setlist du Répertoire est une setlist enregistrée. Un concert les propose sous **Partir d'une setlist enregistrée** (**Remplacer par une setlist enregistrée** quand le concert a déjà des morceaux) : d’abord celles créées dans le Répertoire, puis **D'autres concerts**.",
            "Quand tu charges une setlist enregistrée dans un concert, le concert reçoit sa propre copie, nommée d’après le concert (par exemple « Setlist Rooftop Session »). Changer ensuite la setlist du concert ne change pas celle que tu as chargée.",
            "Chaque setlist de concert apparaît aussi dans le Répertoire sous **Setlists**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifie les setlists partout : dans le Répertoire, le formulaire du concert, l’aperçu du concert et pendant qu’on joue." },
            { role: "member", text: "Lit toutes les setlists du groupe. Seuls les admins peuvent modifier les setlists." },
          ],
        },
      ],
    },
    {
      id: "attach-a-setlist-to-a-gig",
      title: "Associer une setlist à un concert",
      summary: "Ajoute des morceaux ou une setlist enregistrée en créant ou en modifiant un concert.",
      roles: ["admin"],
      kind: "task",
      keywords: ["attribuer une setlist", "morceaux du concert", "setlist enregistrée", "nouveau set", "setlist de l’événement", "modèle"],
      related: ["edit-a-gig-setlist", "setlists-and-sets", "create-a-gig"],
      body: [
        {
          type: "steps",
          items: [
            "Crée un concert (voir [[create-a-gig]]). Pour un concert existant, ouvre-le et utilise plutôt sa section **SETLIST**, qui fonctionne de la même façon.",
            "Dans un nouveau concert, touche **Setlist** sous **À ajouter si besoin**.",
            "Pour partir d’une setlist enregistrée, touche **Partir d'une setlist enregistrée** et choisis-en une. Une fois qu’il y a des morceaux, le même bouton devient **Remplacer par une setlist enregistrée**.",
            "Pour ajouter des morceaux, touche **Ajouter des morceaux**, coche-les, puis touche **Ajouter**. Pour un morceau qui n’est pas encore dans la bibliothèque, saisis son titre et touche **Ajouter « … » comme nouveau morceau**.",
            "Pour un autre set, touche **Nouveau set** : **Ajouter des morceaux** s’ouvre pour lui. Chaque set a son propre **Ajouter des morceaux au Set …** ; son bouton ••• le déplace ou le retire.",
            "Enregistre le concert.",
          ],
        },
        {
          type: "p",
          text: "Le concert reçoit sa propre setlist, nommée d’après le concert. Quand tu modifies un concert, sa setlist est mise à jour et la formation reçoit un seul push avec ce qui a changé. **Retirer setlist**, dans **Modifier**, l’enlève du concert ; elle reste dans **Setlists**, avec ses morceaux. Il faut une connexion.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Si le concert n’a pas de setlist, son aperçu affiche **AUCUNE SETLIST** ; les admins peuvent y ajouter des morceaux directement (voir [[edit-a-gig-setlist]]).",
        },
      ],
    },
    {
      id: "edit-a-gig-setlist",
      title: "Modifier la setlist d’un concert",
      summary: "Réordonne, ajoute et retire des morceaux depuis l’aperçu du concert, sans ouvrir le formulaire.",
      roles: ["admin"],
      kind: "task",
      keywords: ["réordonner les morceaux", "aperçu du concert", "nouveau set", "déplacer un morceau vers un autre set", "glisser les morceaux"],
      related: ["attach-a-setlist-to-a-gig", "music-notifications", "gig-workspace"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre un concert à venir. La section **SETLIST** de l’aperçu en montre un extrait : le nombre de morceaux à côté du titre et les premiers morceaux (avec des sets, le nom de chaque set, son nombre de morceaux et ses premiers morceaux).",
            "Touche **MODIFIER** à côté de **SETLIST**. La setlist s’ouvre dans une feuille.",
            "Pour déplacer un morceau dans son set, appuie longuement dessus et fais-le glisser. Au clavier, place le focus sur sa poignée et utilise les flèches haut et bas. Pour le passer dans un autre set, touche :move: sur sa ligne et choisis le set.",
            "Pour retirer un morceau, touche son X (**Retirer le morceau**).",
            "Pour ajouter des morceaux, touche **Ajouter des morceaux** sous le set (**Ajouter des morceaux au Set …** quand il y en a plusieurs). Coche les morceaux, puis touche **Ajouter**. Les morceaux déjà dans ce set affichent **Dans le set** ; ceux d’un autre set affichent **Dans le Set …** et viennent ici quand tu les coches.",
            "Pour un autre set, touche **Nouveau set** sous le dernier. Le bouton ••• d’un set propose **Monter le set**, **Descendre le set** et **Retirer le set**.",
            "Touche **Enregistrer** dans la barre **Modifications non enregistrées**, ou **Annuler** pour abandonner les changements.",
          ],
        },
        {
          type: "list",
          items: [
            "Rien n’est enregistré tant que tu n’as pas touché **Enregistrer**. Ensuite, la formation du concert (tous ceux qui n’ont pas refusé) reçoit un seul push, par exemple « Setlist mise à jour · Rooftop Session » et « Leo M. : 1 morceau déplacé, 1 ajouté. »",
            "Un concert sans setlist en reçoit une à l’enregistrement, nommée d’après le concert.",
            "Si tu quittes le concert sans enregistrer, l’app demande « Enregistrer les modifications de la setlist ? ».",
            "**+ … autres morceaux** sous l’extrait, ou **Voir les morceaux** quand ils y sont tous, ouvre toute la setlist pour la lire, comme dans **Setlists**, avec **Jouer la setlist** et **Modifier** en bas. **Options** (•••) en haut contient **Nouvelle répétition**, avec les mêmes morceaux, et **Exporter la setlist en PDF**. Si rien n’a changé, **OK** revient de **Modifier** à la lecture.",
            "L’aperçu ne modifie jamais la setlist lui-même : ni poignées ni X à cet endroit. La page d’un devis n’a pas de section setlist ; les morceaux d’une répétition s’ouvrent avec **MODIFIER** à côté de leur titre, comme **MORCEAUX DE DEMAIN**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Modifie la setlist des concerts du groupe avec **MODIFIER** à côté de **SETLIST**." },
            { role: "member", text: "Voit les premiers morceaux dans l’aperçu et toute la setlist avec **+ … autres morceaux** ou **Voir les morceaux**. Il y trouve **Jouer la setlist** et, dans **Options**, **Exporter la setlist en PDF**, mais pas Modifier. Sans setlist, la feuille indique « L’admin du groupe n’a pas encore ajouté de setlist. »" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "web"], text: "Sur un écran large, la page du concert a son propre onglet **SETLIST** à côté de **APERÇU**, **FICHE TECHNIQUE & SCÈNE** et **ARGENT**. Il s’ouvre en lecture, avec **Jouer la setlist** et, pour les admins, **Modifier** à côté du titre. **Modifier** ouvre l’éditeur sur place : fais glisser, retire et ajoute des morceaux, puis **Enregistrer**. Si rien n’a changé, **OK** revient en arrière." }],
        },
      ],
    },
    {
      id: "export-a-setlist-pdf",
      title: "Exporter une setlist en PDF",
      summary: "Crée un PDF d’une setlist pour l’imprimer ou l’envoyer.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "imprimer la setlist", "partager la setlist", "télécharger"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, touche **Setlists** et ouvre une setlist. Ou ouvre-la depuis un concert : **+ … autres morceaux** ou **Voir les morceaux** sous l’extrait ou, sur un écran large, l’onglet **SETLIST**.",
            "Touche **Options** (•••) en haut à droite, puis **Exporter la setlist en PDF**.",
            "Sur un téléphone, choisis où l’envoyer dans la feuille de partage. Sur le web, le PDF se télécharge.",
          ],
        },
        { type: "p", text: "Le PDF contient le nom du groupe, le nom de la setlist et chaque morceau avec son artiste, sa tonalité, son BPM, sa durée et son set. Depuis un concert, le concert et sa date sont sous le nom de la setlist." },
        { type: "p", text: "Dans le Répertoire, **Exporter la setlist en PDF** est grisé tant que la setlist est vide." },
      ],
    },
    {
      id: "delete-a-setlist",
      title: "Supprimer une setlist",
      summary: "Retire une setlist ; les morceaux restent dans la bibliothèque.",
      roles: ["admin"],
      kind: "task",
      keywords: ["retirer la setlist", "supprimer la setlist"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "Dans le Répertoire, touche **Setlists** et ouvre la setlist.",
            "Touche **Options** (•••) en haut à droite, puis **Supprimer la setlist**.",
            "La setlist quitte la liste et **Annuler** s’affiche en bas pendant 10 secondes.",
            "Touche **Annuler** pour la récupérer ; ensuite elle est supprimée.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Les concerts qui utilisent la setlist la perdent une fois supprimée. Les morceaux restent dans ta bibliothèque. Une setlist liée à un concert à venir demande d’abord, en citant les concerts, et cette suppression est irréversible.",
        },
      ],
    },
    {
      id: "music-notifications",
      title: "Notifications sur les morceaux et les setlists",
      summary: "Qui est prévenu de quoi quand les morceaux, les setlists et les suggestions changent.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notification", "setlist mise à jour", "morceau mis à jour", "alerte"],
      related: ["build-a-setlist", "edit-a-gig-setlist", "review-song-suggestions", "notifications-inbox"],
      body: [
        {
          type: "table",
          head: ["Changement", "Qui est prévenu", "Comment"],
          rows: [
            ["La setlist d’un concert est enregistrée (aperçu ou formulaire)", "La formation du concert, sauf qui a enregistré", "Un push : « Setlist mise à jour · <concert> » avec « 2 morceaux déplacés, 1 ajouté »"],
            ["Une setlist est enregistrée dans le Répertoire", "Les membres actifs du groupe, sauf qui a enregistré", "Un push : « Setlist mise à jour · <setlist> », ou son changement de nom"],
            ["Un morceau est modifié (formulaire ou éditeur d’accords)", "Les membres actifs du groupe, sauf qui a enregistré", "Un push : « Morceau mis à jour · <morceau> » avec les champs modifiés"],
            ["De nouveaux morceaux dans le groupe : ajoutés, importés ou suggérés et acceptés", "Les membres actifs du groupe, sauf la personne qui les a ajoutés ou suggérés", "Une seule push pour tous ceux qui arrivent ensemble, deux minutes environ après le dernier"],
            ["Un morceau ou une modification est suggéré", "Les admins actifs du groupe", "Push"],
            ["Une suggestion est examinée", "Le membre qui l’a faite", "Push, avec le motif"],
            ["La setlist est réordonnée dans le Live", "La formation du concert, sauf la personne qui a déplacé les morceaux", "Un seul push : « Setlist mise à jour · <concert> », comme pour un enregistrement depuis l’aperçu"],
          ],
        },
        { type: "p", text: "Les textes sont écrits dans la langue de l’app de chacun." },
        {
          type: "p",
          text: "Un concert ouvert recharge sa setlist dès qu’un admin la change : les membres voient le nouvel ordre sans actualiser.",
        },
      ],
    },
    {
      id: "music-what-members-can-do",
      title: "Ce que les admins, les membres et les remplaçants peuvent faire avec les morceaux et les setlists",
      summary: "Un seul tableau pour savoir qui peut lire et qui peut modifier le répertoire, les setlists et l’écran du morceau.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["autorisations", "droits des membres", "réservé aux admins", "lecture seule", "confidentialité"],
      related: ["repertoire-overview", "suggest-a-change-to-a-song", "stage-mode", "who-sees-what"],
      body: [
        {
          type: "table",
          head: ["Action", "Admin", "Membre"],
          rows: [
            ["Lire tous les morceaux, paroles, accords et fichiers", "Oui", "Oui"],
            ["Ajouter un morceau à la bibliothèque", "Oui, en apprentissage ou prêt", "Le suggère, en Suggéré"],
            ["Modifier, transposer pour le groupe, modifier les accords, supprimer un morceau", "Oui", "Non : suggère une modification"],
            ["Importer une liste de morceaux", "Oui", "Non"],
            ["Examiner les suggestions", "Oui, toutes celles du groupe", "Ne voit que les siennes"],
            ["Mes notes et mes fichiers", "Les siens seulement", "Les siens seulement"],
            ["Lire les setlists et les exporter en PDF", "Oui", "Oui"],
            ["Créer, modifier, réordonner, supprimer des setlists", "Oui", "Non"],
            ["Ouvrir Live sur un concert, ou Répéter sur une répétition", "Oui, comme leader", "Oui, comme suiveur"],
            ["Changer le morceau en cours du groupe, réordonner sur scène, lancer la lumière du tempo du groupe", "Oui", "Non : avance et lance la lumière du tempo sur son propre téléphone seulement"],
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Les admins ne voient ni les notes ni les fichiers des membres. Les membres ne voient que leurs propres suggestions ; les admins les voient toutes.",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Un remplaçant n’est pas membre du groupe : pas de Répertoire ni d’écran du morceau. Ses remplacements affichent la date, les horaires, la salle, le rôle et le cachet proposé et, une fois engagé, la setlist du concert et les morceaux de ses répétitions. À côté de chaque tonalité, il lit à combien de demi-tons elle est de celle du morceau, si le groupe le joue dans une autre." },
          ],
        },
      ],
    },

    // ───────────────────────────── Stage ─────────────────────────────
    {
      id: "stage-mode",
      title: "L’écran du morceau",
      summary: "Un écran noir, lisible d’un coup d’œil, pour jouer : les paroles ou les accords du morceau en cours, la setlist et, le jour du concert, le déroulé. Il marche aux concerts comme aux répétitions.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["scène", "jour du concert", "live", "déroulé", "go live", "mode concert", "répétition", "Live", "répétition live", "gros accords", "paroles seules", "plein écran", "options", "demander de le travailler", "à travailler"],
      related: ["live-lock", "lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Ouvrir l’écran du morceau",
          items: [
            "Le jour du concert, ouvre-le et touche le grand bouton **Live** en bas, ou **Live** en haut à droite quand le bouton du bas dit autre chose. Avant ce jour-là, le bouton du haut est **Travailler** : touche **Options** (•••), puis **Live**.",
            "Ou, le jour du concert, touche **Live** sur la carte **À suivre** de l’accueil.",
            "À une répétition, le bouton est **Répéter**, à partir d’une demi-heure avant ou dès que quelqu’un la lance, et il ouvre le même écran. Avant, le bouton dit **Travailler** : pour **Répéter**, touche **Options** (•••).",
            "Pour quitter, touche la X (**Quitter Live**) en haut à droite, ou **Quitter Live** dans **Options** (à une répétition, **Quitter la répétition**).",
          ],
        },
        {
          type: "list",
          title: "Ce qu’il y a à l’écran",
          items: [
            "L’écran s’ouvre sur le morceau en cours. Une bande en haut montre qui mène, la place du morceau dans la setlist et son titre, la tonalité et le BPM, puis **Suivant** avec le titre du morceau suivant, ou **Dernier morceau**.",
            "Le morceau occupe le centre, dans la vue que tu as choisie. Il suit le groupe quand le morceau change.",
            "En bas, il y a **Précédent**, **Suivant** et, entre les deux, un bouton qui change selon ton rôle. L’admin qui mène voit **Play** (en répétition, puis **Pause**), ou **Tu mènes** sur un morceau sans BPM, avec **Arrêter** toujours à côté. Un membre voit **Tu suis**, **Revenir** ou **Suivre**.",
            "Le bandeau a deux boutons ronds : **Options**, avec tout ce dont tu n’as pas besoin à chaque temps, et X (**Quitter Live**, ou **Quitter la répétition**).",
            "Faire glisser le morceau sur le côté passe aussi au morceau suivant ou au précédent ; les flèches et Page préc./suiv. aussi, pour les pédales tourne-pages. Pendant que le morceau joue ou est en pause, la pédale du leader déplace plutôt tout le groupe d’une partie à l’autre. Pour passer à un autre morceau avec la pédale pendant que celui-ci joue, garde-la enfoncée : un seul appui ne le fait jamais.",
          ],
        },
        {
          type: "list",
          title: "La setlist et le déroulé",
          items: [
            "Touche le bandeau pour ouvrir la setlist. Elle affiche **Live · …** (à une répétition, **Répétition · …**) avec la date, le titre du concert, la salle et la ville.",
            "Le déroulé : Arrivée, Balance, Show et Fin avec leurs heures, au format de ta langue (« 21:00 »). Le prochain moment est mis en avant avec **Ensuite · …** ; les moments passés s’estompent.",
            "La **Setlist** : chaque morceau a son numéro et son titre, dessous l’artiste et la tonalité avec les demi-tons, et la durée à droite. Le morceau en cours est surligné, le suivant dit **Ensuite**. Les morceaux sautés ce soir sont barrés. Seul l’appareil de la régie a **Play** sur chaque ligne (voir [[stage-manager]]).",
            "Les boutons du bas sont ceux du morceau, à la même place. **Lumière du tempo** et **Décompte** sont dans **Options**.",
            "Pour revenir au morceau, touche l’onglet **Morceau**, à côté de **Setlist**.",
            "Sur un écran en paysage d’au moins 1000 px de large, et sur un appareil à double écran ouvert comme un livre, la setlist reste plutôt dans une colonne à côté du morceau. Touches-y un morceau pour y aller. Un téléphone à l’horizontale n’a que la bande.",
          ],
        },
        {
          type: "list",
          title: "Dans Options",
          items: [
            "La vue du morceau : **Paroles**, **Paroles et accords**, **Grille d’accords**, **Partition** ou **Gros accords**. Seules les vues que le morceau a sont proposées. Sa page a, elle, **Paroles**, **Grille** et **Partition**, plus **Accords** pour les voir au-dessus des mots. **Gros accords** montre seulement l’accord à jouer maintenant et le suivant, en très grand, sur un morceau avec accords et BPM.",
            "**Taille du texte** : − et + réduisent ou agrandissent le texte du morceau.",
            "**Ma tonalité** : − et + décalent les accords d’un demi-ton, seulement pour toi.",
            "**Surlignage mobile** : pendant que le groupe joue, l’accord à jouer maintenant et la ligne chantée s’allument. Il est activé au départ ; désactive-le pour le masquer sur cet appareil (voir [[follow-the-tempo]]).",
            "**Lumière du tempo** et **Décompte**, sous **Pour les répétitions** (voir [[stage-click]] et [[count-in]]).",
            "**Arrêter le morceau pour tous**, affiché pendant un morceau ou un décompte, pour qui mène : un toucher l’arrête, si maintenir **Arrêter** est difficile.",
            "**Mes notes** affiche tes notes privées par-dessus la version du groupe.",
            "**Plein écran** occupe tout l’écran : la barre d’état du téléphone disparaît et, dans un navigateur, les barres du navigateur là où il le permet. Le bandeau et les boutons restent.",
            "**Quitter Live** (à une répétition, **Quitter la répétition**) ferme l’écran du morceau.",
          ],
        },
        {
          type: "list",
          title: "À une répétition",
          items: [
            "Le même écran, avec le titre et la date de la répétition dans la setlist.",
            "La setlist, ce sont les morceaux de la répétition, dans leur ordre. Sans morceau choisi, il indique « Aucun morceau choisi pour cette répétition. »",
            "Paroles, accords, **Ma tonalité**, taille du texte, lumière du tempo et **Mes notes** marchent comme en concert.",
            "L’admin mène et les membres suivent, par internet et par Bluetooth, comme pour un concert. Toute personne de la répétition peut l’ouvrir.",
            "Pas de déroulé de la soirée (ni arrivée, ni balance, ni concert, ni fin) et pas de **Sauter un morceau**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "L’écran du morceau : le bandeau en haut, le morceau avec ses accords, et Précédent, le bouton du milieu et Suivant en bas." },
        { type: "shot", id: "music-rehearsal-live", caption: "À une répétition : les morceaux de la répétition et les accords du morceau en cours, sans déroulé." },
        {
          type: "list",
          title: "Le minuteur de la répétition",
          items: [
            "L’admin touche **Commencer la répétition** sur l’écran du morceau. Le temps défile pour tout le groupe : les membres le voient mais ne le pilotent pas.",
            "**Mettre le minuteur en pause** arrête le temps (une pause ne compte pas) et **Relancer le minuteur** repart ; le morceau a sa propre **Pause**. **Terminer** demande d’abord : **Continuer** ou **Terminer maintenant**.",
            "À la fin, tout le monde voit le **Résumé de la répétition** : le temps répété sans les pauses et les morceaux joués (chaque morceau à l’écran pendant que le temps défilait compte une fois). L’admin peut encore **Reprendre la répétition**.",
            "La séance est enregistrée : fermer l’écran ou relancer l’app la conserve, et la page de la répétition l’affiche sous **SÉANCE DE RÉPÉTITION**. Une répétition récurrente a une séance par date.",
            "Sans internet, le temps de l’admin continue et s’enregistre au retour en ligne. Sur un téléphone à double écran plié comme un ordinateur portable, l’écran au sol affiche le temps et, pour l’admin, **Mettre le minuteur en pause** / **Relancer le minuteur** et **Terminer la répétition** (avec une question : **Terminer la répétition ?**, **Continuer** ou **Terminer maintenant**). Une carte au-dessus des boutons indique le morceau suivant. Une fois la répétition finie, **Résumé** rouvre le résumé, qui s’affiche toujours au-dessus de l’écran du morceau.",
          ],
        },
        {
          type: "list",
          title: "Notes de répétition",
          items: [
            "À la répétition, touche **Marquer** quand quelque chose est à retravailler : le morceau en cours et la minute sont gardés, et le groupe continue à jouer.",
            "À la pause (ou dans le résumé), touche **À écrire** puis **Écrire** sur chaque marque : choisis sur quoi travailler (**Tempo**, **Tonalité**, **Fin**, **Solo**, **À revoir**, **Nickel**, ou **Répéter une section** si le morceau a une structure), ajoute quelques mots et indique **Pour qui**.",
            "Toute note sur un morceau peut dire **Où dans le morceau** : une section et, si tu veux, une de ses lignes (**Ligne (facultatif)**).",
            "Sur l’écran du morceau, tu peux aussi garder le doigt sur une ligne des paroles et toucher **Note pour le groupe** : la note s’ouvre déjà sur ce morceau, cette section et cette ligne. Quand tu mènes un morceau, garder le doigt sur une ligne propose plutôt de déplacer le groupe : touche **Notes**, puis **Nouvelle note**.",
            "Les admins écrivent pour tout le groupe ou pour n’importe quel membre ; les membres, pour le groupe ou pour eux-mêmes. Tout le groupe lit toutes les notes.",
            "La personne visée touche **Marquer travaillé** après avoir bossé la note ; un admin touche **Fait** quand le groupe l’a en place (l’auteur aussi, pour une note aux membres).",
            "**Modifier** ouvre la note ; **Supprimer** la retire pour le groupe avec **Note supprimée** et **Annuler** pendant 10 secondes. La fermer avec des modifications demande d’abord « Enregistrer les modifications ? ».",
            "La page de la répétition liste les notes sous **NOTES DE RÉPÉTITION**, par morceau. Les notes arrivent tout de suite sur les autres téléphones de la répétition ; sans internet elles attendent sur le téléphone et partent au retour du réseau. Sur un téléphone à double écran plié comme un ordinateur portable, l’écran au sol a un bloc-notes : **Marquer**, un preset en un geste, ou **Écrire…**.",
          ],
        },
        {
          type: "list",
          title: "Demander de travailler un morceau",
          items: [
            "Sur la page d’un morceau, un admin ouvre **Options** et touche **Demander de le travailler** : **Tout le groupe** ou seulement certains, avec quelques mots si tu veux. Touche **Envoyer** et chacun reçoit une notification qui ouvre le morceau.",
            "Un membre y trouve aussi **Demander de le travailler** et choisit pour qui c’est. **Moi seul** met le morceau dans son propre **À travailler**, et personne d’autre ne le voit. **Le groupe** envoie l’idée aux admins.",
            "Les admins trouvent l’idée dans le Répertoire, dans **Suggestions des membres** ; aucun téléphone ne sonne pour elle. Une touche ouvre la demande déjà remplie, avec tout le groupe et les mots du membre : **Envoyer**, ou **Pas maintenant**. La demande dit ensuite de qui venait l’idée.",
            "Le morceau reste dans leur liste **À travailler**, sur l’accueil et dans le Répertoire. Sur sa page, une ligne du menu dit qui le demande et pourquoi : toucher le morceau la masque avec le reste du menu, toucher encore la ramène.",
            "**Marquer travaillé** le retire de la liste. Rouvre **Demander de le travailler** pour voir qui l’a travaillé et pour qui c’est **Pas encore** ; si tu le demandes de nouveau, tout repart de zéro pour ceux que tu choisis.",
            "Pas besoin de répétition ni de setlist. Sans internet, la demande attend sur ton appareil et part quand tu es de nouveau en ligne.",
          ],
        },
        {
          type: "list",
          title: "À travailler, et la répétition suivante",
          items: [
            "Sur l’accueil, la liste À toi a chaque morceau avec des notes ouvertes pour toi ou pour le groupe (**À travailler**), de la répétition la plus récente ; son bouton ouvre la page du morceau. **À travailler** · **Tout voir** sous la liste ouvre la page **À travailler** (aussi depuis le Répertoire et la page du morceau), où tu touches **Marquer travaillé** sur une note pour toi. Sur un téléphone à double écran plié comme un ordinateur portable, les morceaux sont dans **À toi** sur le bureau.",
            "Sur la page **À travailler**, touche l’œil barré d’un morceau pour **Masquer de l’accueil**. Il t’attend sous **Masqué** ; **Afficher sur l’accueil** le ramène. Tu es seul à le voir, sur tous tes appareils, et une nouvelle note sur le morceau le remet sur l’accueil.",
            "La page du morceau affiche **Des répétitions** au-dessus du morceau, sous la note du groupe. Une note **Tempo** ou **Tonalité** qui donne la valeur (par exemple « Tempo : 96 » ou « Tonalité : Bb ») a un bouton : les admins **Appliquer au morceau : …** (il indique **Enregistrée : …** et le morceau affiche aussitôt la nouvelle valeur), les membres **Suggérer au groupe**.",
            "Sur la page de la répétition suivante, les notes ouvertes des répétitions précédentes sont juste sous leur morceau. Les admins touchent **Fait** quand le groupe l’a, et la note se ferme pour tout le monde. À la répétition, un badge sur le morceau ouvre les mêmes notes, sous **De la dernière fois**.",
            "Quand un admin crée une répétition, **Des notes de répétition ouvertes** propose les morceaux avec des notes ouvertes : un toucher chacun pour les ajouter. Un nouveau sondage de répétition les choisit déjà ; retire ceux dont tu n’as pas besoin.",
            "À la fin d’une répétition, chacun qui a des morceaux à travailler reçoit une seule notification avec eux (« À travailler : … »), dans sa langue ; celui qui l’a terminée voit le récapitulatif. **Notifications push**, dans **Groupe** › **Toi et réglages** › **Notifications**, la coupe.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "L’écran du morceau s’ouvre pour les concerts du groupe à venir (**Live**) et pour les répétitions à venir (**Répéter**) ; pas pour les devis, les événements passés ni les concerts perso.",
            "L’écran reste allumé tant que cet écran est ouvert.",
            "Une setlist sans paroles ni grilles d’accords n’a pas de morceau sur lequel s’ouvrir : l’écran affiche le déroulé et la setlist, avec **Plein écran** et X (**Quitter Live**, ou **Quitter la répétition**) en haut à droite. **Quitter le plein écran** ou Retour quitte le plein écran.",
            "Sans setlist, il indique « Aucune setlist liée à ce concert. »",
            "Dans les apps téléphone et tablette, les setlists de tes 7 prochains jours restent sur l’appareil : tu peux jouer sans réseau. Voir [[live-mode-offline]].",
            "Sur le web, rien n’est téléchargé tout seul, mais un concert que tu as ouvert en ligne est gardé : l’écran du morceau s’ouvre à partir de cette copie sans réseau. Une partition de plus de 5 Mo attend que tu touches **Télécharger pour le hors ligne** sur la page du concert.",
            "Sans internet et sans copie sur l’appareil, il indique « Hors ligne : la setlist n’a pas pu être chargée. » avec **Réessayer**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Mène : lance chaque morceau avec **Lire**, change le morceau en cours du groupe, réordonne la setlist en maintenant puis glissant un morceau, saute un morceau pour ce soir et lance la lumière du tempo. Voir [[lead-stage-mode]]." },
            { role: "member", text: "Suit le leader, regarde un autre morceau un instant, ou reste en solo. Voir [[follow-in-stage-mode]]." },
            { role: "deputy", text: "Pas d’écran du morceau pour les remplaçants : une fois engagés, ils lisent seulement la setlist de ce concert et les morceaux de ses répétitions." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "La setlist dans le Live le jour du concert, avec la tonalité des morceaux et Précédent / Suivant." },
      ],
    },
    {
      "id": "live-lock",
      "title": "Le verrou dans Live",
      "summary": "Après une minute sans toucher, Live se verrouille : la musique reste ouverte ; l’argent, les chats et le reste de l’app demandent le déverrouillage de l’appareil.",
      "roles": [
        "admin",
        "member"
      ],
      "kind": "reference",
      "keywords": [
        "verrou",
        "verrouillé",
        "déverrouiller",
        "BandWith est verrouillé",
        "Accès guidé",
        "pupitre",
        "confidentialité",
        "Tous les morceaux"
      ],
      "related": [
        "stage-mode",
        "live-mode-offline"
      ],
      "body": [
        {
          "type": "p",
          "text": "Live garde l’écran allumé : un téléphone ou une tablette sur un pupitre reste donc ouvert. C’est pourquoi BandWith verrouille tout seul tout ce qui dépasse Live."
        },
        {
          "type": "list",
          "title": "Ce qui se verrouille, et quand",
          "items": [
            "Quand Live ou une répétition est à l’écran, une minute sans toucher le verrouille. **Verrouillé** s’affiche. La musique ne s’arrête jamais, le morceau et ta place ne changent pas.",
            "L’argent, les chats, les concerts, les réglages et toutes les autres pages demandent le déverrouillage. Les notifications, les liens, l’ajout ou le retrait de fichiers et **Suggérer au groupe** aussi.",
            "Sur les téléphones et tablettes avec un code, une empreinte ou un visage configurés. Un appareil sans rien pour déverrouiller, un ordinateur et la version web ne se verrouillent pas."
          ]
        },
        {
          "type": "list",
          "title": "Ce qui reste ouvert",
          "items": [
            "Live : Play et Stop, le morceau précédent et suivant, la setlist, sauter et réordonner, la taille du texte. Tes notes sur le morceau se lisent ; en écrire ou en changer une demande le déverrouillage. Quand le groupe compte, joue ou passe à un autre morceau, Live revient tout seul.",
            "**Tous les morceaux**, en bas de la setlist : le répertoire du groupe, à lire et jouer. On n’y modifie rien, et tes notes, tes fichiers et **Mes morceaux** n’y sont pas.",
            "Ce que la personne qui mène envoie à tous continue d’arriver."
          ]
        },
        {
          "type": "steps",
          "title": "Déverrouiller",
          "items": [
            "Demande autre chose que Live, par exemple touche **Quitter Live**. **BandWith est verrouillé** s’affiche.",
            "Touche **Déverrouiller** et utilise Face ID, Touch ID, ton empreinte ou le code de l’appareil. Ce que tu avais demandé s’ouvre.",
            "Ou touche **Retour à Live**. Sans toucher pendant 30 secondes, il y revient tout seul."
          ]
        },
        {
          "type": "p",
          "text": "Fermer l’app ou redémarrer l’appareil ne retire pas le verrou. Live revient tout seul tant que cette soirée est en cours. Quand le concert ou la répétition est terminé, supprimé ou annulé, ou que personne n’a touché l’appareil depuis six heures, **BandWith est verrouillé** ne propose que **Déverrouiller**, puis l’Accueil."
        },
        {
          "type": "list",
          "title": "Garder le reste de l’appareil verrouillé",
          "items": [
            "iPhone et iPad, Accès guidé : Ouvre Réglages, puis Accessibilité, puis Accès guidé. Active-le. Touche Réglages du code et choisis un code. Tu peux ajouter Face ID. Ouvre BandWith, clique trois fois sur le bouton latéral et touche Démarrer. Avec un bouton principal, utilise celui-là ; sur une tablette, le bouton du haut. Pour sortir, clique de nouveau trois fois et utilise ce code.",
            "Android, épinglage d’application : Ouvre les Paramètres, cherche “Épinglage d’application” et active-le. S’il propose de demander le code avant de retirer l’épingle, active-le aussi. Ouvre BandWith, puis les applis récentes. Touche l’icône de BandWith, puis Épingler. Pour sortir, balaie vers le haut et maintiens, ou maintiens Retour et Récents ensemble. Puis saisis ton code. Les noms changent un peu d’un appareil à l’autre."
          ]
        },
        {
          "type": "note",
          "tone": "warning",
          "text": "BandWith ne peut verrouiller que ses propres pages. Il ne peut pas bloquer le geste d’accueil, les autres applis ni le volet des notifications, ni activer le verrouillage d’appli de l’appareil, ni savoir s’il est actif. Sans ce verrouillage, la personne qui tient l’appareil peut sortir de BandWith."
        }
      ]
    },
    {
      id: "lead-stage-mode",
      title: "Mener le groupe",
      summary: "En tant qu’admin, lance chaque morceau avec Play, fais passer le groupe à un autre morceau, change l’ordre et saute un morceau ce soir.",
      roles: ["admin"],
      kind: "task",
      keywords: ["leader", "play", "morceau suivant", "réordonner en direct", "glisser", "barrer", "sauter un morceau", "retirer un morceau ce soir", "le groupe suit", "synchro en direct", "synchroniser ici", "annuler"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre **Live** sur le concert (à une répétition, **Répéter**). Il s’ouvre sur le premier morceau, ou sur celui où tu étais si tu as fermé l’écran ce soir : **Reprendre du début** ramène le groupe au premier. Ton bouton du milieu, en bas, indique **Play**.",
            "Touche **Suivant** ou **Précédent**, ou fais glisser le morceau sur le côté, pour faire passer le groupe au morceau suivant ou précédent. Après un glissement, **Groupe déplacé sur … · Annuler** s’affiche pendant 3 secondes. Pendant qu’un morceau joue, un glissement ne déplace pas le groupe. Pendant qu’un morceau joue, maintiens le bouton une demi-seconde pour changer : un simple toucher affiche seulement **Maintiens pour changer de morceau**.",
            "Touche **Play** pour lancer le morceau : chaque téléphone fait le décompte, puis suit le morceau à partir de la mesure 1. Pour l’arrêter pour tous, maintiens **Arrêter**, à côté du bouton du milieu ; pendant le décompte, un toucher suffit (voir [[count-in]] et [[follow-the-tempo]]).",
            "En répétition, le bouton du milieu devient **Pause** pendant le morceau. Il arrête le morceau pour tout le monde, l’audio de la régie aussi, et laisse la ligne allumée : les membres lisent **En pause**. **Reprendre** donne le décompte au groupe et repart du début de cette mesure, écrite sous le bouton (« Refrain · Mesure 2 ») ; **Du début** repart de la mesure 1. Pour reprendre ailleurs, garde le doigt sur cette ligne et touche **Oui, d’ici**. Une section sur **Répéter** continue de se répéter après **Reprendre**. Un autre morceau, ou fermer l’écran, oublie la pause. En concert, il n’y a que **Arrêter**.",
            "Pour aller à n’importe quel morceau, touche le bandeau en haut pour ouvrir la setlist et touche le morceau (**Aller à …**).",
            "Pour changer l’ordre, maintiens un morceau dans la setlist jusqu’à ce qu’il se soulève, fais-le glisser à sa nouvelle place et relâche. Un balayage rapide fait toujours défiler la liste, et un toucher rend toujours le morceau actif.",
            "Pour sauter un morceau ce soir, touche **Sauter un morceau** au-dessus de la setlist, puis **Passer** à côté du morceau. Le titre est barré et **Précédent** / **Suivant** l’ignorent. **Remettre** à côté le remet. Après l’un ou l’autre, **Annuler** reste à l’écran 8 secondes.",
          ],
        },
        {
          type: "table",
          head: ["Statut dans la setlist", "Signification"],
          rows: [
            ["**Live**", "Tu mènes : par internet ou, sans internet, en Bluetooth (apps pour téléphone et tablette)."],
            ["**Hors ligne**", "Pas d’internet et pas de Bluetooth : rien n’arrive au groupe pour l’instant."],
            ["**Enregistrement…**, **Enregistré**, **Non enregistré**", "Après un glisser : le nouvel ordre est enregistré peu après ton dernier geste. **Enregistré** s’affiche un instant, puis le statut revient."],
          ],
        },
        {
          type: "list",
          items: [
            "Un morceau sans BPM ne peut pas être décompté : le bouton indique **Tu mènes** et le groupe te suit quand même d’un morceau à l’autre.",
            "Sans internet, une ligne à l’écran indique qui est relié à toi en Bluetooth : **1 téléphone connecté à toi**, **3 téléphones connectés à toi** ou **Aucun téléphone connecté : demande au groupe de rejoindre**. Tant qu’internet marche, cette ligne ne s’affiche pas.",
            "Les membres qui rejoignent plus tard rattrapent le morceau en cours.",
            "Un nouvel ordre s’applique à tout le monde, y compris aux membres qui sont en solo, et il est enregistré dans la setlist du concert. Le concert derrière cet écran l’affiche tout de suite.",
            "Fermer l’écran du morceau enregistre un déplacement encore en attente.",
            "Fermer l’écran arrête aussi le décompte, la lumière du tempo et le morceau que tu avais lancé avec **Play**, sur tous les téléphones, par internet et en Bluetooth.",
            "Si plusieurs admins mènent en même temps, c’est le dernier geste qui l’emporte.",
            "Sauter un morceau ne vaut que pour ce soir : la setlist du concert le garde. Les membres qui te suivent le voient barré et le sautent aussi, par internet ou Bluetooth. Ton téléphone s’en souvient pour ce concert si tu fermes Live et le rouvres.",
          ],
        },
        { type: "note", tone: "tip", text: "Garde ton téléphone déverrouillé : BandWith maintient l’écran allumé, et un téléphone de leader verrouillé coupe la synchro du groupe." },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Suivre le leader",
      summary: "En tant que membre, laisse le téléphone de l’admin faire défiler tes morceaux, regarde un autre morceau un instant, ou reste en solo.",
      roles: ["member"],
      kind: "task",
      keywords: ["suivre", "tu suis", "revenir", "je reste ici", "aperçu", "en solo", "synchro", "même morceau"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre **Live** sur le concert (à une répétition, **Répéter**). Tu suis le leader : le bouton du milieu, en bas, dit **Tu suis**. Tant que le leader n’est pas là, il dit **En attente du leader**.",
            "Ton morceau en cours, ses paroles et ses accords changent quand l’admin avance. Pendant que le groupe joue, le surlignage avance avec la musique.",
            "Pour regarder un autre morceau, touche **Précédent** ou **Suivant**, fais glisser le morceau sur le côté, ou touche le bandeau et choisis un morceau. Le bandeau indique **Aperçu** et le bouton indique **Revenir**, avec les secondes restantes en dessous.",
            "Après 8 secondes, ton écran revient tout seul au morceau du leader. Chaque toucher relance les 8 secondes. Touche **Revenir** pour y retourner tout de suite.",
            "Pour rester en solo, touche **Je reste ici** sur le bandeau pendant que tu regardes, ou touche **Tu suis** à tout moment. Le bandeau indique **En solo** et rien ne fait bouger ton écran. Touche **Suivre** pour revenir au groupe.",
          ],
        },
        {
          type: "list",
          items: [
            "Regarder un autre morceau ne change que ton écran. Les membres ne peuvent ni changer le morceau des autres ni modifier l’ordre.",
            "Dans la setlist (touche le bandeau), le bouton à côté de **Setlist** indique **En attente du leader** jusqu’à ce que le téléphone de l’admin soit détecté, puis **Avec le leader**. En solo, il indique **Suivre le leader** : touche-le pour suivre de nouveau.",
            "Sans internet, une ligne à l’écran indique comment tu es relié au leader : **Connecté au téléphone du leader** veut dire que tu le suis en Bluetooth, **Non connecté : demande au leader de rejoindre** veut dire que ton téléphone ne l’a pas encore trouvé. Tant qu’internet marche, cette ligne ne s’affiche pas.",
            "**Hors ligne** veut dire que rien ne peut atteindre ton téléphone pour l’instant.",
            "Si la ligne **L’app du leader n’est pas à jour : demande-lui de la mettre à jour** s’affiche, tu suis quand même : il lui suffit d’installer la dernière version de BandWith.",
            "Si la ligne **Le groupe a changé qui peut mener : connecte-toi une fois à internet pour suivre le leader.** s’affiche, connecte-toi une fois (Wi-Fi ou données mobiles) avec l’écran du morceau ouvert : ton téléphone récupère le changement et suit de nouveau le leader.",
            "Si la ligne **Leader pas encore vérifié : connecte-toi une fois à internet pour le vérifier.** apparaît, tu suis le leader, mais ton téléphone ne peut pas encore vérifier qu’il est admin du groupe : connecte-toi une fois (Wi-Fi ou données) avec l’écran du morceau ouvert. D’ici là, le décompte ne t’arrive pas sans internet.",
            "Si la ligne **Leader pas encore vérifié : demande au leader de se connecter une fois à internet.** apparaît, tu suis le leader, mais son téléphone n’a pas été en ligne depuis la nouvelle protection : le leader se connecte une fois avec l’écran du morceau ouvert. D’ici là, le décompte ne t’arrive pas sans internet.",
            "Si c’est toi qui mènes et que la ligne **Les téléphones avec l'app à jour ne peuvent pas encore te vérifier : connecte-toi une fois à internet avec cet écran ouvert.** s’affiche, sans internet seuls les téléphones avec une ancienne version de BandWith peuvent te suivre : connecte-toi une fois (Wi-Fi ou données mobiles) avec cet écran ouvert, et les téléphones du groupe pourront vérifier que c’est toi.",
            "Si c’est toi qui mènes et que la ligne **Tu n'es plus admin de ce groupe : un autre admin doit mener.** s’affiche, ton rôle dans le groupe a changé : les téléphones avec la dernière version de BandWith ne te suivent pas. Demande à un admin d’ouvrir l’écran du morceau et de mener.",
            "Anciennes versions de l’app : quand le rôle d’un admin change (il devient membre ou quitte le groupe), un concert dont les leaders étaient déjà vérifiés attend qu’un admin avec la dernière version l’ouvre une fois en ligne. D’ici là, les téléphones avec la dernière version affichent **Le groupe a changé qui peut mener : connecte-toi une fois à internet pour suivre le leader.** pour ce concert et ne suivent personne sans internet. Les concerts que personne n’a encore menés avec la dernière version ne changent pas.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Utiliser la lumière du tempo",
      summary: "Un métronome visuel sur le bord de l’écran, synchronisé entre les téléphones du groupe.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["métronome", "lumière du tempo", "clic", "décompte", "tempo", "bpm", "temps"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Sur l’écran du morceau, touche **Options**. Sous **Pour les répétitions**, touche **Lumière du tempo** (**Lancer la lumière du tempo**). Le membre l’a aussi dans la barre du bas, sur un morceau avec un tempo : c’est le bouton qui porte le tempo.",
            "Une lueur clignote sur le bord de l’écran à chaque temps, plus forte sur le premier temps de la mesure.",
            "Touche de nouveau **Lumière du tempo** (**Arrêter la lumière du tempo**) pour l’arrêter. Dans la setlist (touche le bandeau), elle est aussi dans **Options**, avec le BPM du morceau.",
          ],
        },
        {
          type: "table",
          head: ["Qui le lance", "Ce qui se passe"],
          rows: [
            ["Admin", "La lumière du tempo tourne sur chaque téléphone du groupe, calée sur le téléphone du leader."],
            ["Membre", "La lumière du tempo tourne sur ton téléphone seulement."],
            ["Membre, pendant que la lumière du tempo du leader tourne", "Le bouton la masque ou l’affiche sur ton téléphone (**Masquer la lumière du tempo sur cet appareil**, **Afficher la lumière du tempo**)."],
          ],
        },
        {
          type: "list",
          items: [
            "La lumière du tempo est uniquement visuelle : il n’y a pas de son. Elle ne bloque pas les touchers à l’écran.",
            "Le nombre de temps par mesure vient de la **Mesure** du morceau, sinon de sa grille d’accords, sinon 4/4. En 6/8 et 12/8, il clignote sur les temps pointés. Pour décompter le groupe, voir [[count-in]].",
            "Un morceau sans BPM ne peut pas lancer la lumière du tempo (**Pas de BPM pour ce morceau**). Ajoute le BPM dans l’éditeur du morceau, dans **Détails**.",
            "Passer à un autre morceau masque la lumière du tempo du morceau précédent.",
            "Quand le leader ferme l’écran, la lumière du tempo du groupe s’arrête sur tous les téléphones, par internet et en Bluetooth.",
            "Les téléphones restent synchronisés à environ 20–40 ms près : parfait pour un décompte et une référence de tempo, pas pour un clic dans les oreillettes.",
            "Sans internet, la lumière du tempo du leader arrive quand même aux téléphones reliés au sien en Bluetooth, dans les apps pour téléphone et tablette. À l’écran, une ligne indique alors **Connecté au téléphone du leader**. Si le leader reste hors de portée plus de 10 secondes, la lumière du tempo s’arrête sur ton téléphone. Elle reprend en mesure quand le leader est de nouveau à portée. Sur le web, la lumière du tempo du groupe a besoin d’internet. Voir [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Préparer un morceau pour le décompte",
      summary: "Donne au morceau sa mesure et son tempo, le fichier par-dessus lequel le groupe joue, la durée du décompte et les temps avant la mesure 1.",
      roles: ["admin"],
      kind: "task",
      keywords: ["mesure", "signature rythmique", "6/8", "7/8", "décompte", "anacrouse", "levée", "bande", "backing track", "séquence"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Sur la page du morceau, ouvre **Options** (•••) et touche **Modifier**. Dans **Détails**, règle le **BPM** (**Tap** le prend de toi) et la **Mesure** : 4/4, 3/4, 6/8, ou l’une des autres : 2/4, 5/4, 9/8, 12/8, 5/8 et 7/8.",
            "Sur scène, vous jouez par-dessus un fichier ? Sous **Piste**, touche **Ajouter une bande** : elle est à côté de l’enregistrement, qui reste pour travailler. Avec **Jouer par-dessus** activé, **Lecture** lance la bande. Ou touche **Jouer par-dessus l’enregistrement**.",
            "Touche **Faire suivre les paroles** : **Piste** s’ouvre, où tu vérifies le tempo et la mesure 1, les sections et l’entrée de chaque ligne. Un morceau sans fichier a ses mesures à son tempo.",
            "Sous **Décompte**, choisis **1 mesure** ou **2 mesures**, ou **Déjà dans la bande** quand la bande compte seule. Deux mesures conviennent aux morceaux lents : la première compte à mi-tempo.",
            "Touche **Enregistrer** en haut : tout ce qui est ici est enregistré avec le morceau.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Sans mesure choisie, le morceau utilise celle de sa grille d’accords (l’éditeur indique **Depuis la grille d’accords.**), sinon 4/4.",
            "La lumière du tempo et le décompte suivent la mesure : 6/8, 9/8 et 12/8 se comptent en temps pointés, comme les musiciens les comptent.",
            "Le **BPM** est le temps que tu comptes : les noires en 4/4, 3/4, 5/8 ou 7/8, les temps pointés en 6/8, 9/8 et 12/8. Dans les mesures en /8, l’éditeur le dit sous la mesure. Un morceau qui prend le 6/8 de sa grille d’accords, sans mesure choisie ici, garde son BPM sur chaque croche.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Règle pour le groupe la bande, la mesure et le décompte." },
            { role: "member", text: "Voit le résultat à l’écran. Ne peut pas le changer." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "L’éditeur du morceau, Détails : Piste avec la bande, Faire suivre les paroles et le décompte." },
      ],
    },
    {
      id: "count-in",
      title: "Décompter le groupe",
      summary: "Le leader touche Play et chaque téléphone compte 1 2 3 4 au tempo du morceau. Le groupe entre après le 4.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["décompte", "compte à rebours", "compter", "1 2 3 4", "démarrer ensemble", "premier temps", "vibration", "métronome", "count-in"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Lancer le décompte",
          items: [
            "Sur l’écran du morceau, va sur le morceau.",
            "Touche **Play**, le bouton du milieu en bas. Sous le titre du morceau, tu lis le tempo du décompte, par exemple « Décompte · 100 BPM ».",
            "Après 1,5 seconde, chaque téléphone sur l’écran du morceau compte au tempo du morceau, dans la barre du bas : le chiffre prend la place du bouton central. Rien ne couvre le morceau, et sa première ligne est déjà allumée.",
            "Le groupe entre après le dernier chiffre : sur le un, il n’y a plus rien à lire. Sur le dernier temps, l’écran affiche **Premier accord** avec l’accord de départ. Ensuite chaque écran suit le morceau depuis la mesure 1.",
            "Pour l’arrêter avant la fin, touche **Arrêter**, à côté du bouton du milieu : pendant le décompte, un toucher suffit. Il s’arrête sur tous les téléphones.",
          ],
        },
        {
          type: "table",
          head: ["Mesure", "Ce que tu vois"],
          rows: [
            ["4/4", "1 2 3 4"],
            ["3/4", "1 2 3"],
            ["2/4", "1 2"],
            ["5/4", "1 2 3 4 5"],
            ["6/8, 12/8", "Les temps pointés : 1 2 en 6/8, 1 2 3 4 en 12/8."],
            ["5/8, 7/8", "Les temps groupés comme dans la grille. En 7/8 en 2+2+3 : 1 2 3, le dernier plus long."],
          ],
        },
        {
          type: "list",
          title: "Comment il compte",
          items: [
            "Avec **2 mesures** réglé sur le morceau, la première mesure compte à mi-tempo et la seconde à tempo.",
            "Si quelqu’un du groupe compte à voix haute, le leader ouvre les options du décompte et choisit **Quelqu’un du groupe** sous **Qui donne le départ**. Puis il appuie sur **Play** sur le un : le morceau démarre aussitôt sur chaque téléphone, sans chiffres. **L’app** revient à 1 2 3 4. Au-dessus de la barre, il est écrit **Appuie sur le un**.",
            "À la fin du décompte, le morceau démarre à la mesure 1 sur chaque téléphone (après **Reprendre**, à la mesure où il était en pause) et le surlignage avance avec le groupe (voir [[follow-the-tempo]]). Si la lumière du tempo tourne, elle continue en mesure. Le décompte ne lance jamais la lumière du tempo tout seul.",
          ],
        },
        {
          type: "list",
          title: "Sur ton téléphone (facultatif)",
          items: [
            "Sur l’écran du morceau, touche **Options**, puis **Décompte** sous **Pour les répétitions**, pour ouvrir les options. Dans la setlist (touche le bandeau), **Décompte** est aussi dans **Options**. Les options sont gardées sur cet appareil.",
            "**Afficher le décompte** : désactive-le pour écouter le décompte, ou regarder le batteur.",
            "**Vibrer à chaque temps** : plus fort sur le premier temps de la mesure, pour qui ne peut pas regarder l’écran.",
            "**Son au casque** : **Non** ou **Clic**. Le clic ne passe que dans un casque ou des oreillettes. Pour l’entendre à voix haute, active **Aussi par le haut-parleur du téléphone** ; dans un navigateur, il faut cet interrupteur pour l’entendre.",
          ],
        },
        {
          type: "list",
          title: "Bandes et morceaux sans BPM",
          items: [
            "Un morceau joué par-dessus une bande se compte comme les autres : **Play** est là, et la bande démarre alignée sur la mesure 1 du groupe. Avec **Déjà dans la bande**, l’app n’ajoute pas ses propres clics.",
            "Pendant que la régie lit l’audio des morceaux, **Play** est toujours là : le fichier de la régie démarre avec le groupe, après le décompte.",
            "Un morceau sans BPM ne peut pas être décompté : le bouton de celui qui mène affiche **Tu mènes**. Ajoute le BPM dans l’éditeur du morceau, dans **Détails**.",
          ],
        },
        {
          type: "list",
          title: "Sans internet",
          items: [
            "Dans les apps téléphone et tablette, le décompte passe aussi par Bluetooth : chaque téléphone relié à celui du leader affiche le même chiffre sur le même temps. **Arrêter** l’arrête partout.",
            "Chaque téléphone a besoin du Bluetooth activé et d’avoir ouvert le concert une fois avec internet avant : voir [[stage-bluetooth-sync]]. Dans un navigateur, le décompte a besoin d’internet.",
            "Un téléphone qui se connecte au milieu d’un décompte le rejoint sur le bon temps, jamais depuis le début. S’il se connecte trop tard, il n’affiche rien.",
            "Si le leader sort de portée pendant le décompte, il continue seul jusqu’au bout et le morceau démarre. Un décompte encore affiché après 10 secondes hors de portée disparaît.",
            "Chaque téléphone doit avoir la dernière version de BandWith. Un téléphone avec une version plus ancienne continue de suivre les morceaux et la lumière du tempo en Bluetooth, mais sans internet il n’affiche pas le décompte ; si c’est le leader, aucun téléphone ne l’affiche.",
            "Si le leader perd internet au milieu d’un décompte, **Arrêter** n’atteint pas un membre encore en ligne : ce téléphone compte jusqu’au bout.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Un téléphone qui reçoit le message en retard rejoint le décompte sur le bon temps.",
            "Passer à un autre morceau, ou fermer l’écran, arrête sur tous les téléphones un décompte encore en cours.",
            "Les téléphones restent synchronisés à environ 20–40 ms près.",
            "Un membre qui ne veut pas les chiffres désactive **Afficher le décompte** dans les options du décompte.",
            "Un téléphone qui affiche la setlist quand le décompte démarre passe tout seul au morceau, s’il y a des paroles ou une grille à lire. Un membre qui suit de son côté reste où il est, et la régie garde la setlist.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Lance et arrête le décompte pour tout le groupe, et choisit qui donne le départ : l’app ou quelqu’un du groupe." },
            { role: "member", text: "Le voit sur son téléphone, peut y désactiver les chiffres, et choisit la vibration ou un clic au casque pour son propre appareil." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "Le décompte sur chaque téléphone : le morceau avec sa première ligne allumée, le chiffre dans la barre du bas et, à côté, le bouton **Arrêter** du leader." },
      ],
    },
    {
      id: "follow-the-tempo",
      title: "Suivre le tempo",
      summary: "Pendant que le groupe joue, la grille d’accords ou les paroles avancent avec le morceau sur chaque téléphone, calées sur celui du leader.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["suivre le tempo", "surlignage mobile", "défilement automatique", "tête de lecture", "mesure en cours", "section suivante", "faire défiler les paroles", "répéter", "vamp", "point d’orgue", "synchroniser ici"],
      related: ["count-in", "song-live-settings", "stage-click", "stage-mode"],
      body: [
        {
          type: "steps",
          title: "Comment ça démarre",
          items: [
            "Le leader touche **Play**. Le groupe reçoit le décompte et le morceau démarre à la mesure 1 sur chaque téléphone (voir [[count-in]]).",
            "Ton écran avance tout seul avec le groupe : **Surlignage mobile** est activé au départ.",
            "Pour le masquer sur cet appareil, touche **Options** et désactive **Surlignage mobile**. Le choix est gardé sur cet appareil.",
          ],
        },
        {
          type: "table",
          head: ["Vue", "Ce qui avance"],
          rows: [
            ["**Grille d’accords**", "L’accord à jouer maintenant s’allume sur son temps et sa mesure garde un léger surlignage ; la grille défile pour le garder visible. Dans un morceau sans grille mesure par mesure, c’est la section en cours qui s’allume."],
            ["**Paroles et accords**, **Paroles**", "La ligne chantée est teintée et le texte défile pour la garder visible. Tant qu’un admin n’a pas synchronisé les lignes, elles sont réparties sur la durée du morceau : une ligne peut donc s’allumer un peu tôt ou un peu tard."],
            ["**Gros accords**", "Seulement l’accord à jouer maintenant et le suivant, en très grand."],
            ["Grands écrans", "À côté ou au-dessus du morceau : l’accord du moment et le suivant en grand, et l’endroit où en est le groupe, par exemple « Couplet 1 · Mesure 7 »."],
          ],
        },
        {
          type: "steps",
          title: "Le mener",
          items: [
            "Touche **Play** : après le décompte, la mesure 1 démarre sur chaque téléphone au même moment.",
            "Si le groupe joue une partie plus longue ou plus courte, maintiens le doigt sur la mesure, la ligne ou la section où tu es, puis touche **Synchroniser le groupe ici** : tout le monde y saute, sur le temps le plus proche. Un simple toucher ne déplace personne : un geste par erreur ne peut donc pas déplacer le groupe.",
            "Pour répéter la section en cours (un vamp, un solo), touche **Options**, puis **Répéter** sous **Pendant le morceau**. Touche **Relâcher** pour continuer.",
            "Sur un point d’orgue, le morceau attend et la ligne indique **En attente du leader** : touche **Continuer**.",
            "Maintiens **Arrêter** pour finir : un toucher par erreur ne coupe pas le morceau. En répétition, **Pause** l’arrête et garde l’endroit. Passer à un autre morceau l’arrête aussi, tout comme fermer l’écran.",
          ],
        },
        {
          type: "list",
          title: "Bon à savoir",
          items: [
            "Seul le leader déplace la position du groupe. Les membres affichent ou masquent le surlignage sur leur propre téléphone.",
            "Pour être suivi, un morceau a besoin d’un BPM et d’une grille d’accords ou de paroles. Sans BPM, il n’y a pas de **Play** : le bouton du leader indique **Tu mènes**.",
            "La barre fine du bandeau a un segment par section du morceau ; la section jouée est allumée. Vers la fin du morceau, une carte indique **Ensuite** avec la tonalité et le BPM du morceau suivant.",
            "Les reprises, les fins, D.C., D.S., segno et coda de la grille sont jouées dans l’ordre.",
            "Après un défilement à la main, le morceau reste où tu l’as mis quelques secondes, puis recommence à suivre.",
            "Sans internet, la position du leader arrive quand même aux téléphones reliés en Bluetooth, dans les apps pour téléphone et tablette.",
          ],
        },
        { type: "shot", id: "stage-follow-tempo", caption: "Le surlignage mobile sur la grille d’accords : la mesure en cours allumée pendant que le groupe joue." },
      ],
    },
    {
      id: "stage-manager",
      title: "Lire l’audio des morceaux depuis la régie",
      summary: "L’ordinateur portable ou la tablette d’un admin, branché à la console, lit l’enregistrement de chaque morceau, et les écrans du groupe passent au morceau en cours.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["régie", "bandes", "backing track", "audio", "console", "lecture", "câble", "usb-c", "prise casque", "adaptateur", "sono", "hors ligne", "sans internet", "télécharger"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "play-a-song-recording"],
      body: [
        {
          type: "p",
          text: "L’ordinateur portable ou la tablette d’un admin, branché à la console, fait office de régie : c’est le seul appareil qui lit l’audio des morceaux. Quand il lit un morceau, tous les écrans du groupe passent à ce morceau, même hors de l’ordre de la setlist. Les téléphones des membres ne jouent jamais de son.",
        },
        {
          type: "p",
          text: "Un admin peut confier la régie à un membre pour un seul concert ou une seule répétition : ouvre l’événement, touche **Régie** sous la setlist (sur tablette, elle est aussi dans le premier onglet), puis le nom du membre : il reçoit une notification sur son téléphone. Ce membre allume la régie sur l’écran du morceau comme un admin, pour cet événement seulement, et quitte son écran avec **Retour à Live** (à une répétition, **Retour à la répétition**). Il lit l’audio et déplace les écrans de tous ; lire un morceau hors setlist et enregistrer un nouvel ordre restent aux admins. **Les admins seulement** la reprend ; elle revient aussi aux admins si ce membre quitte le groupe. Il faut internet pour la changer.",
        },
        {
          type: "steps",
          title: "Avant le concert",
          items: [
            "Donne à chaque morceau un **Enregistrement** (un fichier audio) dans son éditeur, dans **Détails** › **Fichiers**. Les morceaux sans fichier font quand même avancer le groupe, mais rien ne joue.",
            "Branche l’appareil à la console (voir les conseils sur le câble plus bas) et coupe ses sons : touche **Autoriser** ou **Comment faire** sur la ligne au-dessus du lecteur, ou active Ne pas déranger sur un ordinateur. Une alarme sonne quand même : coupe les tiennes pour la soirée. Puis fais appeler l’appareil deux fois, avant que le groupe commence.",
            "Les jours d’avant, avec internet, ouvre le concert ou la répétition : sous la setlist, **Audio sur cet appareil** compte les morceaux déjà là (par exemple 3/11). Touche **Télécharger l’audio** pour récupérer les autres. Dans l’app sur le téléphone, ça démarre tout seul quand tu ouvres l’app avec internet dans les 3 jours avant un concert confirmé ou une répétition. Avec **Wi-Fi uniquement** activé, il attend le Wi-Fi. Les fichiers restent sur l’appareil et ne vont pas dans la sauvegarde du téléphone.",
            "Ouvre le concert en ligne, ouvre l’écran du morceau et touche **Options** › **Régie : audio d’ici** (la première ligne). L’appareil télécharge l’audio de la soirée : une ligne montre où il en est, et dans la setlist chaque morceau qui manque encore le dit, l’anneau autour de son **Play** se remplissant à mesure.",
            "Attends que **Audio prêt** compte tous les morceaux (par exemple 11/11) : dès lors il joue sans internet. Si un morceau ne peut pas être téléchargé, la régie te le dit (voir plus bas).",
          ],
        },
        {
          type: "steps",
          title: "Sur scène",
          items: [
            "Chaque morceau de la setlist qui a un audio a son propre **Play**, le bouton rond au bout de sa ligne : touche-le et ce morceau démarre pour tout le monde. Si quelqu’un d’autre mène le groupe, il demande d’abord **Prendre la main ?**. En bas, là où se trouve d’habitude **Play**, **Lire en synchro** fait la même chose avec le morceau de ton écran. Tous les écrans passent au morceau et affichent **En cours** avec le temps.",
            "L’écran de la régie, c’est l’écran du morceau, avec la même setlist, la même barre et les mêmes **Options** : le morceau en cours est rempli de citron vert, le suivant dit **Ensuite**. Sur une tablette ou un ordinateur, la setlist reste à côté des paroles, et **Paroles**, **Paroles et accords**, **Grille d’accords** et **Gros accords** sont des onglets au-dessus. Sur un téléphone, touche le nom du morceau pour voir la setlist ; les vues sont dans **Options**. **Retour à Live** (à une répétition, **Retour à la répétition**) laisse l’audio jouer et ne demande d’abord que si quelque chose joue. Sur l’écran du morceau, la setlist a le même **Play** sur chaque ligne, et **Régie en plein écran**, sur la carte, rouvre l’écran.",
            "Pour préparer un morceau sans le lancer, touche son nom dans la setlist, balaye le morceau ou utilise **Précédent** et **Suivant** : seul ton écran bouge. Sa ligne dit **En attente**, et au-dessus de la barre tu lis quel morceau le groupe joue, ou voit toujours. Ensuite, **Lire en synchro** amène tout le monde sur le tien. À la fin d’un morceau, le suivant est déjà préparé.",
            "Dans **Options**, il y a aussi **Mes notes** et **Arrangement**, comme sur l’écran du morceau. Si quelqu’un d’autre mène le groupe, tu y trouves le même interrupteur : **Tu suis**, ou **Suivre** pour revenir au groupe.",
            "**Lire en synchro** marche comme **Play** : le groupe reçoit le décompte, puis l’audio et tous les écrans partent ensemble sur la mesure 1, les accords et la ligne chantée allumés sur le temps. Le **Play** d’une ligne démarre pareil. Un morceau sans BPM ne peut pas avoir de décompte : son audio joue seul. Pour lancer un enregistrement tout de suite, touche **Options** › **Lancer sans décompte**.",
            "**Arrêter** est toujours à côté du grand bouton, éteint quand rien ne joue. Pendant un morceau, maintiens **Arrêter** : un toucher par erreur ne coupe pas la musique. Pendant le décompte, un toucher suffit. Si maintenir est difficile, **Options** propose **Arrêter le morceau pour tous**, d’un toucher. Si quelqu’un d’autre mène le groupe, ton **Arrêter** n’arrête que l’enregistrement. En concert, le grand bouton dit pendant ce temps **En lecture** ; en répétition il dit **Pause**, puis **Reprendre** et **Du début**.",
            "Un morceau **Sans audio** n’a pas de **Play** sur sa ligne : le groupe le joue en live, et **Lire en synchro** donne quand même le décompte à tous. Un morceau qui ne peut pas être lu ici a un avertissement à cette place : touche-le pour lire pourquoi.",
            "Pour un morceau qui n’est pas dans la setlist, touche **Lire un morceau hors setlist** (sous la setlist et dans **Options**) et choisis-le dans le répertoire. Il entre dans la setlist juste après le morceau en cours, pour tous.",
            "Pour passer la main, l’autre admin touche **Régie : audio d’ici** sur son appareil, puis **La prendre** : ton audio s’arrête. **Désactiver** met fin à la régie sur ton appareil. Pendant qu’un morceau joue, il faut maintenir **Désactiver** (**Maintiens pour désactiver**), comme **Arrêter**. Quitter l’écran pendant que l’audio joue (**Quitter Live** ou **Quitter la répétition**, Retour ou un autre onglet) demande d’abord **Arrêter l’audio du groupe ?** : **Rester** le laisse jouer, **Arrêter et quitter** l’arrête.",
            "**Clic à droite**, à côté de **Play** quand le clic est d’un côté, repasse en stéréo d’une touche. Un morceau en cours n’est jamais coupé : ce changement, comme une nouvelle tonalité dans la setlist, part à son prochain **Play**.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "L’écran de la régie : la setlist à gauche avec un Play sur chaque morceau, Paper Boats en attente à droite, et Lire en synchro." },
        {
          type: "table",
          head: ["Qui", "Ce qui s’affiche"],
          rows: [
            ["La régie (un admin, ou le membre choisi pour l’événement)", "La setlist avec un **Play** sur chaque morceau, le morceau et **Lire en synchro**, où sort le son et combien de morceaux sont prêts."],
            ["Les autres admins et les membres", "Le morceau en cours, avec **En cours** ou **En pause** et le temps. Si tu es sur un autre morceau, **Aller** t’y amène."],
            ["Tout le monde, quand la régie part", "Le bandeau disparaît. L’écran du morceau fonctionne comme avant."],
          ],
        },
        {
          type: "p",
          text: "Quand un morceau ne peut pas être téléchargé, touche **1 non téléchargé** sous **Audio prêt** : une page donne les morceaux et la raison. Corrige, puis touche **Réessayer**.",
        },
        {
          type: "table",
          head: ["Ce qui s’affiche", "Que faire"],
          rows: [
            ["Le lien ne donne pas de fichier audio", "L’enregistrement du morceau est un lien qui ouvre une page, pas le fichier. Sur Google Drive, partage le fichier avec « Tous les utilisateurs disposant du lien », ou importe le fichier dans le morceau."],
            ["Pas d’internet", "Connecte-toi : le morceau se télécharge tout seul dès que tu es de nouveau en ligne."],
            ["Cet appareil ne peut pas lire ce fichier", "Utilise un fichier MP3, M4A ou WAV."],
            ["Le téléchargement s’est interrompu", "Touche **Réessayer**."],
          ],
        },
        {
          type: "list",
          title: "Le câble vers la console",
          items: [
            "Ordinateurs portables, tablettes et téléphones avec une prise casque : un câble mini-jack (3,5 mm) vers l’entrée de la console, par exemple de 3,5 mm vers deux jacks 6,35 mm ou deux RCA.",
            "Tablettes et téléphones sans prise jack (USB-C ou Lightning) : un adaptateur USB-C (ou Lightning) vers 3,5 mm, puis le même câble. Pour charger en même temps, prends un adaptateur avec un port de charge USB-C (PD).",
            "Consoles avec une entrée USB (beaucoup de consoles numériques) : un seul câble USB-C fait entrer le son directement. Pareil pour une interface audio USB class compliant.",
            "Jamais en Bluetooth : le son arrive en retard et peut couper. L’app te prévient quand le son passe en Bluetooth ou sort du haut-parleur de l’appareil.",
            "Mets le volume de l’appareil presque au maximum et règle le niveau sur la console.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Si le câble se débranche, le son peut s’arrêter ou passer au haut-parleur de l’appareil. L’app affiche aussitôt un avertissement : rebranche le câble. Après un appel, un câble débranché ou un signal faible, le morceau continue pour le groupe : si la piste ne revient pas toute seule, touche **Se recaler** et elle repart là où en est le groupe.",
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Sur un ordinateur portable dans le navigateur, c’est le navigateur qui garde l’audio : utilise toujours le même et n’efface pas ses données avant le concert. Les liens Google Drive se téléchargent aussi, si le fichier est partagé avec « Tous les utilisateurs disposant du lien »." },
          ],
        },
      ],
    },
    {
      id: "stage-bluetooth-sync",
      title: "Jouer sans internet (Bluetooth)",
      summary: "Comment le groupe reste sur le même morceau en Bluetooth quand la salle n’a pas de réseau.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["bluetooth", "hors ligne", "pas de réseau", "pas de wifi", "ble", "clé de scène"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "live-mode-offline"],
      body: [
        {
          type: "p",
          text: "Dans les apps pour téléphone et tablette, le téléphone de l’admin envoie aussi en Bluetooth le morceau en cours, l’ordre, la lumière du tempo, le décompte et la position dans le morceau. Les téléphones des membres à proximité les reçoivent sans appairage et sans internet.",
        },
        {
          type: "steps",
          title: "Se préparer avant le concert",
          items: [
            "Chacun récupère la setlist sur son téléphone : accepte le téléchargement (voir [[live-mode-offline]]) ou ouvre le concert une fois en étant en ligne. La clé Bluetooth du concert vient avec.",
            "Pour le décompte, chaque téléphone ouvre aussi le concert une fois avec internet, celui du leader en premier : c’est ainsi qu’un téléphone peut vérifier qu’un décompte vient d’un admin du groupe.",
            "Active le Bluetooth et autorise BandWith à l’utiliser.",
            "Sur scène, chacun ouvre le Live. Sans internet, une ligne dans le Live indique l’état de la liaison : le leader voit par exemple **3 téléphones connectés à toi**, les membres voient **Connecté au téléphone du leader**. Tant qu’internet marche, la ligne ne s’affiche pas.",
          ],
        },
        {
          type: "list",
          title: "Quand ça ne se connecte pas",
          items: [
            "**Autorise le Bluetooth pour rester avec le groupe quand internet coupe.** (le leader voit **Autorise le Bluetooth pour que le groupe te suive quand internet coupe.**) : BandWith n’a pas l’autorisation d’utiliser le Bluetooth. Touche le bouton à côté : **Ouvrir Réglages** sur iPhone et iPad, **Autoriser** sur Android. Cette ligne s’affiche aussi quand internet marche.",
            "**Le Bluetooth est désactivé : active-le dans le Centre de contrôle pour rester synchronisé sans internet.** sur iPhone et iPad. Sur Android, la ligne indique **Le Bluetooth est désactivé : active-le pour rester synchronisé sans internet.**, avec un bouton **Activer**.",
            "**Non connecté : demande au leader de rejoindre** : ton téléphone n’a pas encore trouvé celui du leader. Le leader voit **Aucun téléphone connecté : demande au groupe de rejoindre**.",
            "**Cet appareil et le leader ont des setlists différentes : connecte-toi une fois à internet pour suivre le leader.** Ce message s’affiche quand des morceaux ont été ajoutés ou retirés depuis le dernier chargement de la setlist sur cet appareil. Un simple changement d’ordre ne pose pas de problème. D’ici là, cet appareil ne suit pas les morceaux du leader. La lumière du tempo, le décompte et la position dans le morceau du leader lui arrivent quand même en Bluetooth tant que le téléphone du leader est à portée. Va toi-même sur le morceau du leader : la lumière du tempo et le surlignage mobile s’affichent sur ce morceau.",
            "**L'heure de cet appareil et celle du leader sont très différentes : règle la date et l'heure automatiques sur les deux.** Les messages du leader portent son heure ; s’il est très en avance sur cet appareil, ils ne sont pas suivis, car un téléphone pourrait la falsifier.",
            "**Cet appareil ne peut pas suivre le leader sans internet.** (le leader voit **Cet appareil ne peut pas mener le groupe sans internet.**) : le Bluetooth de cet appareil n’en est pas capable.",
            "Quand quelqu’un quitte le groupe, chaque concert à venir reçoit une nouvelle clé Bluetooth. Les téléphones avec une ancienne version de BandWith gardent l’ancienne clé et ne trouvent pas les autres sans internet : après avoir mis à jour BandWith, ouvre le concert une fois en étant en ligne.",
            "Pour une ligne qui dit que le leader n’est pas encore vérifié, ou que le groupe a changé qui peut mener, voir [[follow-in-stage-mode]].",
          ],
        },
        {
          type: "p",
          text: "Le décompte passe par Bluetooth seulement entre téléphones avec la dernière version de BandWith : un téléphone avec une version plus ancienne continue de suivre les morceaux et la lumière du tempo, et sans internet n’affiche pas le décompte. Voir [[count-in]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Chaque concert a sa propre clé secrète, donnée seulement aux membres actifs du groupe. Seuls les téléphones qui ont la clé trouvent le leader et acceptent ses messages.",
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Pas de synchro Bluetooth, et les admins ne voient pas un navigateur comme prêt. Rien n’est téléchargé tout seul, mais un concert que tu as ouvert en ligne est gardé : le Live s’ouvre à partir de cette copie sans réseau. Une partition de plus de 5 Mo attend que tu touches **Télécharger pour le hors ligne** sur la page du concert." }],
        },
      ],
    },
    // ─────────────────────────── Sans réseau ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Jouer sans réseau",
      summary: "Ton téléphone garde les setlists de tes 7 prochains jours, avec paroles, accords et tes notes : tu peux jouer sans réseau.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["hors ligne", "sans réseau", "pas de réseau", "sans internet", "télécharger", "setlist hors ligne", "mode avion", "cave", "sous-sol", "7 jours", "garder en automatique", "offline"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "p",
          text: "Beaucoup de salles n’ont pas de réseau. Dans les apps téléphone et tablette, BandWith garde sur ton appareil les setlists de tes 7 prochains jours : l’écran du morceau s’ouvre et marche sans internet.",
        },
        {
          type: "list",
          title: "Ce qui est gardé sur ton appareil",
          items: [
            "Chaque concert et chaque répétition des 7 prochains jours auxquels tu participes et qui ont une setlist. Les concerts que tu as refusés sont laissés de côté.",
            "Pour chaque morceau : titre, artiste, tonalité, BPM, les paroles avec accords et parties vocales, la grille d’accords, et qui chante quoi.",
            "Tes propres notes et fichiers sur ces morceaux. Pas les notes des autres.",
            "La partition PDF que le groupe a ajoutée à chaque morceau, pour que **Ouvrir la partition** marche sans réseau.",
            "Ce téléchargement ne contient jamais de cachets, de contrats ni de devis.",
          ],
        },
        {
          type: "steps",
          title: "La première fois, dis oui une fois",
          items: [
            "Environ une semaine avant le concert, tu reçois un push, par exemple « La setlist de samedi, prête sans réseau · Télécharge paroles, accords et structures pour The Loft, Brooklyn (11 morceaux). Touche pour voir ce qui est inclus. »",
            "Touche-le. Le concert s’ouvre avec une feuille : **La setlist avec toi, même sans réseau.** Elle dit ce qui est gardé, où, et à peu près combien de place ça prend.",
            "Touche **Télécharger**, sous **Désormais, elle se télécharge toute seule**. Cette setlist et les suivantes arrivent toutes seules, sans plus de questions.",
            "Ou touche **Seulement ce concert** (à une répétition, **Seulement cette répétition**) pour ne garder que celle-ci.",
            "Ou touche **Pas maintenant**. On te le redemande une fois, la veille.",
          ],
        },
        {
          type: "list",
          title: "Sur la page du concert",
          items: [
            "Sous la setlist, **Prêt hors ligne · mis à jour …** veut dire que la setlist est sur cet appareil et à jour.",
            "**Pas encore sur cet appareil** veut dire qu’elle n’est pas encore gardée. Touche **Télécharger pour le hors ligne** tant que tu as du réseau. La première fois, la même feuille te demande comment tu la veux.",
            "Si le téléchargement échoue, il indique « Téléchargement impossible. Réessaie avec internet. »",
          ],
        },
        {
          type: "list",
          title: "Sur scène sans réseau",
          items: [
            "Ouvre le concert ou la répétition comme d’habitude et touche **Live** (à une répétition, **Répéter**) sur sa page, ou sur l’accueil le jour même. Il s’ouvre depuis la copie sur ton appareil.",
            "Une étiquette en haut indique **Hors ligne …**, avec l’heure à laquelle la copie a été enregistrée.",
            "Dans les apps téléphone et tablette, un concert jamais ouvert marche aussi : le Live le compose à partir des morceaux du groupe gardés sur ton appareil, avec paroles et accords. Tes notes et tes fichiers ne sont pas dans cette copie.",
            "Les changements de morceau du leader t’arrivent quand même en Bluetooth : voir [[stage-bluetooth-sync]].",
            "Les notes et les modifications que tu fais attendent sur ton appareil et partent au retour du réseau : voir [[changes-without-signal]].",
          ],
        },
        {
          type: "list",
          title: "Elle se met à jour toute seule",
          items: [
            "Quand un admin change la setlist ou un de ses morceaux, ta copie se met à jour quand tu ouvres l’app, quand tu y reviens, et en arrière-plan quand le téléphone le permet.",
            "La copie est supprimée le lendemain du concert, quand tu quittes le groupe ou que ton rôle change, et quand tu te déconnectes, avec ses fichiers.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "La copie est seulement sur ton appareil et seulement pour toi. Les admins voient si ton téléphone est prêt, jamais ce qu’il contient.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Reçoit la même question la première fois, et voit aussi qui dans le groupe est prêt : voir [[offline-members-ready]]." },
            { role: "member", text: "Dit oui une fois ; ensuite, les setlists arrivent toutes seules." },
            { role: "deputy", text: "Rien n’est téléchargé à l’avance pour les remplaçants : un remplaçant réservé lit la setlist du concert avec une connexion, et peut relire sans réseau une date déjà ouverte." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Sur le web, l’app s’ouvre aussi sans réseau, sur un ordinateur où tu l’as déjà utilisée. Rien n’est téléchargé tout seul, mais un concert que tu as ouvert en ligne est gardé, et le Live s’ouvre à partir de cette copie. Une partition de plus de 5 Mo attend que tu touches **Télécharger pour le hors ligne** sur la page du concert. Tes fichiers, la synchro Bluetooth et le téléchargement automatique ne sont que dans les apps téléphone et tablette : sur scène, utilise-les." }],
        },
        { type: "shot", id: "live-pack-consent", caption: "La question la première fois : Télécharger, Seulement ce concert ou Pas maintenant." },
        { type: "shot", id: "live-offline-ready", caption: "Sous la setlist : Prêt hors ligne et, pour les admins, combien de membres sont prêts." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Changer ton choix hors ligne",
      summary: "Active ou désactive les téléchargements automatiques, attends le Wi-Fi, vois l’espace utilisé et supprime ce qui est gardé.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["réglages", "hors ligne", "wi-fi uniquement", "supprimer hors ligne", "stockage", "espace", "téléchargement automatique", "données mobiles", "forfait", "partage de connexion", "limité"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre **Groupe** › **Toi et réglages**, touche **Réglages**, puis **Hors ligne et synchro**.",
            "Active **Téléchargement automatique** pour recevoir automatiquement chaque setlist de tes 7 prochains jours, avec ses fichiers. Désactive-le pour qu’on te demande à chaque concert.",
            "Active **Wi-Fi uniquement** si ce qui se télécharge tout seul doit attendre le Wi-Fi : les setlists avec leurs fichiers, les enregistrements, les morceaux et les fichiers et enregistrements qui arrivent à l’ouverture d’un concert. Les données mobiles, un partage de connexion et un Wi-Fi que l’appareil signale comme limité ne comptent pas comme Wi-Fi. Ouvrir un concert en données mobiles garde quand même les paroles, les accords et les notes (quelques Ko). Ce que tu demandes à la main arrive toujours. Dans un navigateur, aucun fichier n’est téléchargé à l’avance ; quand il ne sait pas si tu es en Wi-Fi, **Télécharger ce qui manque** demande d’abord.",
            "Pour libérer la place, touche **Tout supprimer**, puis de nouveau **Tout supprimer** pour confirmer. Les setlists reviennent quand tu ouvres le concert avec du réseau. **Enregistrements** montre l’audio des morceaux gardé sur cet appareil ; **Supprimer les enregistrements** le retire d’ici seulement.",
            "**Tes 7 prochains jours** liste les concerts et répétitions à venir, chacun avec ce qui est sur cet appareil : par exemple **Prêt sans réseau**, **Morceaux pas encore téléchargés** ou **Pas encore de setlist**. Touche **Télécharger ce qui manque** pour avoir le reste : sa taille approximative est indiquée sous le bouton. Avec **Wi-Fi uniquement** activé et sans Wi-Fi certain, l’app demande d’abord : **Télécharger maintenant** ou **Attendre**.",
          ],
        },
        {
          type: "list",
          items: [
            "**Téléchargement automatique** suit ton compte sur tous tes appareils. **Wi-Fi uniquement** et ce qui est gardé ne valent que pour cet appareil.",
            "Le texte d’une setlist est léger. Ce sont tes propres fichiers sur les morceaux qui prennent le plus de place.",
            "Le Répertoire s’ouvre aussi sans réseau. Les apps pour téléphone et tablette gardent à jour toutes seules les morceaux, paroles et setlists de tes groupes, même avec **Téléchargement automatique** désactivé ; sur le web, tu retrouves ce qui a été chargé la dernière fois sur cet appareil.",
            "Les admins peuvent modifier un morceau ou une setlist sans réseau : la modification reste sur l’appareil et arrive au groupe quand le réseau revient.",
          ],
        },
        { type: "shot", id: "settings-offline-live", caption: "Groupe › Toi et réglages › Réglages › Hors ligne et synchro : Téléchargement automatique, Wi-Fi uniquement et Espace utilisé." },
      ],
    },
    {
      id: "offline-members-ready",
      title: "Voir qui a la setlist pour les endroits sans réseau",
      summary: "Sur un concert ou une répétition, vois combien de membres ont la setlist sur leur téléphone, et relance les autres.",
      roles: ["admin"],
      kind: "task",
      keywords: ["prêt", "prêt hors ligne", "rappeler", "relancer", "membres prêts", "télécharger", "4 sur 5"],
      related: ["live-mode-offline", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Ouvre le concert ou la répétition. Sous la setlist, repère **Hors ligne : … sur … prêts**.",
            "Si tout le monde est prêt, il indique « Tout le monde a la setlist sur son téléphone. » Rien d’autre à faire.",
            "Sinon, touche la ligne. Elle liste qui n’est pas encore prêt.",
            "Touche **Relancer** à côté d’un nom. La personne reçoit un push qui lui demande de la télécharger, et la ligne indique quand, par exemple **Rappel envoyé à 15:10**.",
          ],
        },
        {
          type: "list",
          items: [
            "Un membre est prêt quand son app téléphone ou tablette a la dernière version de cette setlist. Après un changement de la setlist, il compte de nouveau une fois son téléphone mis à jour.",
            "Chaque membre reçoit au plus un rappel toutes les 6 heures pour le même concert. Les rappels marchent à partir de 7 jours avant le concert : avant, la ligne indique à partir de quel jour, par exemple **Rappel possible à partir du 8 janv.**",
            "Les membres qui n’utilisent que l’app web ne peuvent pas être prêts : la copie pour les endroits sans réseau est dans les apps téléphone et tablette.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Tu vois seulement si un téléphone est prêt, jamais ce qu’il contient ni les notes de qui que ce soit.",
        },
      ],
    },
    {
      id: "changes-without-signal",
      title: "Les modifications faites sans réseau",
      summary: "Ce que tu changes sans réseau attend sur ton appareil et part tout seul quand le réseau revient.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["modifications hors ligne", "en attente de réseau", "envoyer maintenant", "synchro", "file d’attente", "en attente", "boîte d’envoi"],
      related: ["live-mode-offline", "my-notes-and-files", "lead-stage-mode", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Sans réseau, tu peux continuer à travailler, pendant que tu joues comme dans le reste de l’app. Ce que tu écris est enregistré tout de suite sur ton appareil et envoyé dès que le réseau revient.",
        },
        {
          type: "list",
          title: "Ce qui attend sur ton appareil",
          items: [
            "Tes propres notes sur un morceau ([[my-notes-and-files]]).",
            "Une **Note pour le groupe** et les modifications suggérées sur un morceau.",
            "Les notes et les marques de répétition.",
            "Le nouvel ordre de la setlist du leader pendant qu’on joue.",
            "Les morceaux et setlists créés dans Répertoire, et les modifications de setlist : chacun affiche **En attente d’envoi** dans la liste jusqu’à ce qu’il arrive au groupe. Les fichiers demandent une connexion : **Ajouter le morceau**, sous **Sans le fichier**, ajoute le morceau maintenant et le fichier plus tard. Sans réseau, l’app ne peut pas vérifier si un morceau est déjà dans ta bibliothèque, et elle le dit.",
            "Les modifications d’un morceau (son éditeur, ses accords) et les changements de setlist faits sur la page d’un concert.",
            "Les votes sur les dates de répétition, une nouvelle dépense d’un concert, l’annulation ou la suppression d’un concert et les changements du plan de scène et du patch : voir [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "Ce que tu vois",
          items: [
            "Une barre en haut compte tout ce qui attend sur cet appareil, par exemple **Hors ligne · 2 modifications en attente de réseau** (avec une seule, **Hors ligne · 1 modification en attente de réseau**). Sans rien en attente, elle indique quand l’app s’est mise à jour pour la dernière fois, par exemple « Hors ligne · mis à jour 19:05 », ou **Hors ligne · copie enregistrée** quand elle ne peut pas le dire. Sur l’écran du morceau, elle n’apparaît pas et ne disparaît pas, pour que rien ne bouge quand tu joues : elle est au-dessus de cet écran seulement si elle y était à l’ouverture. Si le réseau tombe en plein concert, le Live le dit avec sa propre étiquette.",
            "La barre compte ces modifications avec les concerts et les répétitions créés ou modifiés sans réseau (voir [[offline-mode]]). Les messages de chat ne sont pas dans le compte : chaque message indique **En attente de connexion** ou **Non envoyé** dans son chat.",
            "Une étiquette ne compte que la partie scène et répétitions, par exemple **2 modifications en attente de réseau** : si une modification de concert attend aussi, le nombre de la barre est plus élevé. Sur l’écran du morceau, l’étiquette est dans la setlist (touche le bandeau), sous le titre ; le bandeau lui-même indique « Hors ligne … » avec l’heure à laquelle les morceaux ont été enregistrés sur l’appareil. Sur la page du concert ou de la répétition, elle est sous la setlist, dans la ligne hors ligne.",
            "Après que le leader a fait glisser un morceau sans réseau, le statut indique **Gardé sur cet appareil**, puis **Enregistré** une fois arrivé dans la setlist du groupe.",
            "Au retour du réseau, la barre indique **De retour en ligne · envoi de 2 modifications**, sans rien à toucher, puis **De retour en ligne · tout est à jour**, et l’étiquette disparaît. Tant que le serveur n’a pas répondu, l’étiquette indique **2 modifications en attente d’envoi**.",
            "Si quelque chose ne part pas, la barre indique **Pas encore envoyé : 1 modification**. Touche **Envoyer maintenant** pour réessayer tout de suite (il envoie les deux types), ou le texte pour voir la liste. Si tu étais déjà en ligne, la barre arrive après une demi-minute. Si quelqu’un a changé la même chose entre-temps, tu choisis : **Supprimer quand même** ou **Annuler quand même** pour un concert, **Garder la mienne** ou **Garder le leur** pour une dépense.",
            "Une note, une suggestion ou un nouvel ordre que le serveur refuse reste sur le téléphone : l’étiquette indique **1 modification non enregistrée**. Touche-la pour le voir, avec **Copier** (il indique **Copié**), **Réessayer** et **Retirer** (il indique **Retirée** avec **Annuler**).",
            "Un nouvel ordre des morceaux fait pendant que quelqu’un d’autre modifiait la setlist (aussi quand tu touches Quitter juste après un déplacement) indique « Ton nouvel ordre des morceaux n’a pas été enregistré. Quelqu’un a modifié la setlist. » : **Utiliser mon ordre** enregistre le tien, en gardant après les tiens les morceaux ajoutés ; **Garder le leur** abandonne le tien.",
            "Un nouveau morceau ou une nouvelle setlist que le serveur refuse affiche **Non enregistré** dans Répertoire : touche-le pour voir ce que c’était, avec **Copier**, **Réessayer** et **Retirer**. Avec peu de réseau, un morceau ou une setlist sans réponse en 4 secondes reste sur le téléphone, et la fiche d’ajout de morceau peut toujours être fermée.",
          ],
        },
        {
          type: "list",
          title: "Quand c’est envoyé",
          items: [
            "Dès que le réseau revient, quand tu rouvres l’app, et toutes les 30 secondes tant que quelque chose attend.",
            "Fermer l’app garde ce qui attend. Ça part la prochaine fois que tu ouvres l’app avec du réseau.",
            "Si tu te déconnectes alors que quelque chose attend encore, l’app demande d’abord : **Envoyer maintenant** l’envoie. Voir [[sign-out]].",
            "Une note de répétition que le serveur refuse n’est pas jetée. L’écran indique **Une note n’a pas été enregistrée**, et le texte de la note est listé dans les notes de la répétition et dans Groupe › Toi et réglages › Réglages › Hors ligne et synchro, avec **Copier** et **Retirer**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Les membres à proximité voient tout de suite le nouvel ordre du leader en Bluetooth, avant qu’il soit enregistré.",
        },
        { type: "shot", id: "stage-offline-banner", caption: "L’écran du morceau sans réseau : en haut, les modifications en attente de réseau, et l’étiquette qui dit de quand date le contenu." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "L’écran du morceau sur téléphones, tablettes et appareils à double écran",
      summary: "Comment l’écran du morceau s’affiche sur chaque appareil et dans chaque position.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["paysage", "ipad", "surface duo", "retour de scène", "position ordinateur", "plein écran", "barre latérale", "tourne-page", "deck", "rail"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "Une seule colonne : le bandeau en haut, le morceau, et **Précédent**, le bouton du milieu et **Suivant** en bas. Sur un écran étroit, **Précédent** et **Suivant** ne sont que des flèches. Touche le bandeau pour la setlist et le déroulé." },
            { devices: ["tablet", "web", "duoBook"], text: "Sur un grand écran en paysage et sur un appareil à double écran ouvert comme un livre, le morceau occupe tout l’écran. Une colonne à côté du morceau contient le lieu, **Setlist** avec tous les morceaux (celui en cours en surbrillance, le suivant avec **Ensuite**), l’accord à jouer maintenant et le suivant en grand, l’endroit où en est le groupe et une carte des sections du morceau. Touche un morceau dans la colonne pour y aller. **Options** passe au bout de la rangée du bas." },
            { devices: ["tablet"], text: "Tenue à la verticale, un deck au-dessus du morceau contient un point par morceau de la setlist, l’accord du moment et le suivant en grand, l’endroit où en est le groupe, les sections par leur nom et le départ du morceau suivant. Les paroles passent sur deux colonnes quand l’écran est assez large." },
            { devices: ["duoClosed"], text: "**Ouvrir Live** est dans le rail ; le jour du concert, c’est **Live**, le grand bouton en bas. Le Live lui-même masque le rail." },
            { devices: ["duoLaptop"], text: "Retour de scène : pose l’appareil au sol sur scène comme un retour. Le morceau est sur la moitié verticale. La moitié à plat contient l’accord du moment et le suivant, l’endroit où en est le groupe, la carte des sections, le départ du morceau suivant et les boutons. Les flèches et Page préc./suiv. font aussi avancer : les pédales tourne-page Bluetooth fonctionnent." },
            { devices: ["web"], text: "La synchro en direct par internet et la lumière du tempo fonctionnent. Pas de synchro Bluetooth, et rien n’est téléchargé tout seul : un concert que tu as ouvert en ligne s’ouvre quand même dans le Live à partir de sa copie. Une partition de plus de 5 Mo attend que tu touches **Télécharger pour le hors ligne** sur la page du concert. **Plein écran** masque aussi les barres du navigateur, là où le navigateur le permet." },
          ],
        },
        { type: "p", text: "Une setlist sans paroles ni grilles d’accords garde une mise en page plus simple sur chaque appareil : le déroulé et la setlist, avec **Plein écran** et **Quitter le plein écran**. Le bouton Retour d’Android et Échap quittent d’abord l’écran du morceau, pas la page en dessous." },
      ],
    },
  ],

  faq: [
    {
      q: "Les membres peuvent-ils modifier les morceaux ou les setlists ?",
      a: "Non. Les membres lisent tous les morceaux et toutes les setlists. Ils suggèrent de nouveaux morceaux et des modifications de paroles, d’accords ou de notes, et un admin les examine. Seuls les admins peuvent modifier les setlists.",
      roles: ["member"],
    },
    {
      q: "Qui voit mes notes sur un morceau ?",
      a: "Toi seul. Ni le groupe, ni les admins. Pour en partager une, ouvre-la et touche Suggérer au groupe.",
    },
    {
      q: "J’ai transposé un morceau sur mon écran. Est-ce que ça change pour tout le monde ?",
      a: "Non. Ma tonalité, sur la page du morceau ou pendant que tu joues, ne change que ton écran. Pour changer la tonalité du groupe, un admin utilise Tonalité et accords dans l’éditeur du morceau.",
    },
    {
      q: "Pourquoi je ne peux pas importer une liste de morceaux ?",
      a: "Une liste importée va directement dans la bibliothèque du groupe : c’est réservé aux admins. Les membres suggèrent les morceaux un par un.",
      roles: ["member"],
    },
    {
      q: "Modifier la setlist d’un concert change-t-il la setlist enregistrée que j’ai chargée ?",
      a: "Non. Un concert reçoit sa propre copie, nommée d’après le concert. La setlist que tu as chargée reste telle quelle.",
      roles: ["admin"],
    },
    {
      q: "Le groupe reçoit-il une notification à chaque morceau que je déplace ?",
      a: "Non. Rien n’est envoyé tant que tu n’as pas enregistré. Ensuite, chacun reçoit un seul push qui résume les changements.",
      roles: ["admin"],
    },
    {
      q: "Peut-on jouer sans internet ?",
      a: "Oui. Les apps téléphone et tablette gardent les morceaux et setlists de ton groupe, donc tu les as même sans réseau ; dis oui une fois au téléchargement pour garder aussi tes notes et fichiers des 7 prochains jours. Le téléphone du leader garde le groupe sur le même morceau en Bluetooth, avec la lumière du tempo et le décompte. Sur le web, rien n’est téléchargé tout seul et il n’y a pas de synchro Bluetooth, mais ce que tu as ouvert en ligne s’ouvre quand même sur l’écran du morceau. Une partition de plus de 5 Mo attend que tu touches **Télécharger pour le hors ligne** sur la page du concert.",
    },
    {
      q: "Mon téléphone télécharge-t-il les setlists sans demander ?",
      a: "Non. La première fois, une feuille te le demande. Choisis Télécharger et les setlists suivantes arrivent toutes seules. Tu peux changer ça à tout moment dans Groupe › Toi et réglages › Réglages › Hors ligne et synchro.",
    },
    {
      q: "Les setlists sur mon téléphone contiennent-elles les cachets ou les contrats ?",
      a: "Non. Seulement les paroles, les accords, les structures, les parties vocales, les grilles PDF du groupe et tes propres notes et fichiers. Les cachets, les contrats, les devis et les notes des autres membres ne vont jamais sur ton téléphone.",
    },
    {
      q: "Pourquoi certaines lignes des paroles sont-elles atténuées ?",
      a: "Ma partie est activé : les lignes que tu ne chantes pas sont un peu atténuées. Touche Tout le monde au-dessus des paroles pour toutes les voir.",
    },
    {
      q: "Est-ce que j’entends la lumière du tempo ?",
      a: "Non. La lumière du tempo est uniquement visuelle : une lueur sur le bord de l’écran à chaque temps.",
    },
    {
      q: "Pourquoi mon téléphone ne suit plus le leader ?",
      a: "Un coup d’œil à un autre morceau (Précédent, Suivant, un glissement ou la setlist) dure 8 secondes : ensuite ton écran revient tout seul au morceau du leader, ou touche Revenir. Si tu as touché Je reste ici ou Tu suis, tu es en solo jusqu’à ce que tu touches Suivre.",
      roles: ["member"],
    },
    {
      q: "Que devient un morceau suggéré que l’admin refuse ?",
      a: "Il est supprimé avec les fichiers que tu as joints, et tu reçois un push avec le motif de l’admin s’il en a donné un.",
      roles: ["member"],
    },
    {
      q: "Pourquoi je ne vois pas le forum iReal Pro dans l’app sur le web ?",
      a: "Le forum ne peut pas s’afficher dans une page web : il s’ouvre dans sa propre fenêtre. Copie un lien là-bas et touche Coller le lien, ou fais glisser le lien sur la zone.",
    },
    {
      q: "Pourquoi n’y a-t-il pas de bouton Play sur l’écran du morceau ?",
      a: "Play est le bouton du leader : les membres voient Tu suis à la place. Pour le leader, un morceau sans BPM ne peut pas être décompté, le bouton indique donc Tu mènes : ajoute le BPM dans l’éditeur du morceau, dans Détails. Les morceaux joués avec une bande se décomptent comme les autres.",
    },
  ],

  glossary: [
    { term: "Répertoire", definition: "La bibliothèque de morceaux du groupe. Chaque membre actif lit tous les morceaux.", see: "repertoire-overview" },
    { term: "Prêt / À l’étude / Suggéré", definition: "Le statut d’un morceau : joué par le groupe, en cours d’apprentissage, ou suggéré par un membre et en attente d’un admin.", see: "song-menu-actions" },
    { term: "Setlist", definition: "Une liste ordonnée de morceaux du groupe pour un concert ou une occasion, préparée par les admins.", see: "build-a-setlist" },
    { term: "Set", definition: "Une partie d’une setlist, par exemple avant et après une pause (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Setlist enregistrée", definition: "Une setlist du Répertoire avec laquelle tu démarres un concert ; le concert reçoit sa propre copie.", see: "setlists-and-sets" },
    { term: "Accords dans le texte", definition: "Des accords écrits entre crochets juste avant le mot sur lequel ils tombent, comme [Am]mot.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "Un format texte pour les paroles avec les accords entre crochets. BandWith importe les fichiers .cho, .chordpro et .pro.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "Un fichier de paroles avec un temps pour chaque ligne. BandWith importe les fichiers .lrc, pour que les lignes s’allument sans les synchroniser à la main.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "Un format de fichier pour les partitions. BandWith lit ses symboles d’accords et ses paroles.", see: "import-chords-and-lyrics" },
    { term: "Grille iReal Pro", definition: "Une grille d’accords mesure par mesure, avec forme, tonalité, style et tempo, importée depuis un lien iReal Pro.", see: "import-from-ireal-pro" },
    { term: "Vue du morceau", definition: "La façon d’afficher un morceau. Sur sa page : Paroles, Grille ou Partition, avec Accords activé ou non. Pendant qu’on joue : Paroles, Paroles et accords, Grille d’accords, Partition ou Gros accords. Mémorisée par appareil.", see: "read-a-song" },
    { term: "Grille d’accords", definition: "Les accords seuls : les sections du morceau avec leurs accords dans des cases, ou la grille iReal mesure par mesure.", see: "read-a-song" },
    { term: "Gros accords", definition: "Une vue du morceau pendant qu’on joue : seulement l’accord à jouer maintenant et le suivant, en très grand.", see: "stage-mode" },
    { term: "Transposer pour le groupe", definition: "Changer la tonalité, la grille et les accords d’un morceau pour tout le monde, depuis l’éditeur du morceau, sous Tonalité et accords.", see: "transpose-and-tempo" },
    { term: "Mes notes", definition: "Des notes et fichiers privés sur un morceau du groupe, visibles par toi seul.", see: "my-notes-and-files" },
    { term: "Suggestion", definition: "La proposition d’un membre : un nouveau morceau, une correction de paroles ou d’accords, ou une note pour le groupe.", see: "review-song-suggestions" },
    { term: "Live", definition: "Au concert, l’écran noir pour jouer : le morceau en cours, la setlist et, le jour même, le déroulé. À une répétition, le même écran s’ouvre avec **Répéter**.", see: "stage-mode" },
    { term: "Leader", definition: "Pendant qu’on joue, l’admin du groupe dont les changements de morceau et d’ordre arrivent chez chaque membre.", see: "lead-stage-mode" },
    { term: "Tu suis", definition: "L’état d’un membre pendant qu’on joue : l’écran reste sur le morceau et la position du leader. Après un coup d’œil à un autre morceau, Revenir ou Suivre l’y ramène.", see: "follow-in-stage-mode" },
    { term: "Lumière du tempo", definition: "Le métronome visuel : une lueur à chaque temps, synchronisée entre les téléphones.", see: "stage-click" },
    { term: "Déroulé", definition: "Les horaires d’arrivée, de balance, de concert et de fin, au-dessus de la setlist dans le Live.", see: "stage-mode" },
    { term: "Retour de scène", definition: "L’écran du morceau sur un appareil à double écran plié comme un ordinateur portable : le morceau sur la moitié verticale ; les accords, les sections et les boutons sur la moitié à plat.", see: "stage-mode-on-devices" },
    { term: "Setlist hors ligne", definition: "La copie de la setlist d’un concert ou d’une répétition gardée sur ton téléphone pour quand il n’y a pas de réseau : paroles, accords, parties vocales et tes propres notes.", see: "live-mode-offline" },
    { term: "Partie vocale", definition: "Qui chante une ligne ou quelques mots : Voix principale, Seconde voix, Chœurs, Tous ou Parlé, chacune avec son propre aspect.", see: "voice-parts" },
    { term: "Ma partie", definition: "Le choix au-dessus des paroles d’un morceau qui garde bien visibles les lignes que tu chantes et atténue un peu les autres. Tout le monde montre toutes les lignes pareil. Gardé sur chaque appareil.", see: "highlight-my-part" },
    { term: "Décompte", definition: "Les chiffres sur chaque téléphone, au tempo et dans la mesure du morceau, avant l’entrée du groupe : 1 2 3 4 en 4/4.", see: "count-in" },
    { term: "Surlignage mobile", definition: "Pendant qu’on joue, l’accord à jouer maintenant et la ligne chantée s’allument, calés sur le leader. Activé au départ ; chaque appareil peut le masquer dans Options.", see: "follow-the-tempo" },
  ],
};

export default music;
