import type { AreaText } from '../../types';

/** The new Live (docs switch live-v2): the texts of ../../liveV2.ts, same ids and block order. */
export const liveV2Texts: AreaText['articles'] = [
  {
    id: "live-v2-screen",
    title: "L’écran du morceau : bandeau, paroles et boutons",
    summary: "Ce qu’il y a sur l’écran du morceau : le bandeau en haut, le morceau, les boutons en bas, et ce qui change sur les grands écrans.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["écran du live", "bandeau", "transport", "précédent", "suivant", "colonne", "deck", "fin de la setlist", "hors ligne"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "Le jour du concert, touche **Live** (à une répétition, le bouton est **Répéter**) : l’écran s’ouvre sur le morceau. Un bandeau en haut dit où en est le groupe dans la setlist, le morceau occupe le centre et les gros boutons sont en bas. Tout le reste est dans **Options** (voir [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "Avant le premier morceau : le morceau avec ses lignes d’accords, le tempo du décompte à côté de la tonalité, et Play." },
      {
        type: "list",
        title: "Le bandeau en haut",
        items: [
          "Tout en haut, en petit, qui mène : **Tu mènes** pour l’admin, **Tu suis** et le nom du leader pour un membre. Dessous, la place du morceau dans la setlist et son titre, par exemple 04/12 Superstition. Un morceau sauté ce soir est barré.",
          "Sous le titre, la tonalité et le BPM, puis **Suivant** et le titre du morceau suivant, ou **Dernier morceau**. Pour l’admin qui mène, le BPM est celui du décompte, par exemple « Décompte · 100 BPM ». Les morceaux sautés ce soir ne sont pas proposés, et chaque morceau garde son numéro.",
          "Une barre fine avec un segment par section du morceau. Pendant que le groupe joue, la section en cours est allumée.",
          "Touche le bandeau pour ouvrir la setlist. Tu continues à suivre le leader pendant que tu la lis.",
          "À droite, il y a deux boutons ronds : **Options** et X (**Quitter Live** ; à une répétition, **Quitter la répétition**). Sur un écran très étroit, il n’y a qu’**Options**, avec la sortie dedans.",
          "Sans internet, une étiquette indique **Hors ligne**, **Via Bluetooth**, ou « Hors ligne … » avec l’heure à laquelle les morceaux ont été enregistrés sur l’appareil.",
        ],
      },
      {
        type: "list",
        title: "Les boutons en bas",
        items: [
          "**Précédent** et **Suivant** vont au morceau précédent et au suivant. Sur un écran étroit, ce sont seulement des flèches. Pendant qu’un morceau joue, maintiens le bouton une demi-seconde pour changer : un simple toucher affiche seulement **Maintiens pour changer de morceau**.",
          "Le bouton du milieu change selon le moment. Pour l’admin qui mène, c’est **Play**. Pendant le morceau il dit **En lecture** ; en répétition, c’est **Pause**, puis **Reprendre**. Sur un morceau sans BPM il dit **Tu mènes** (voir [[live-v2-lead-a-song]]).",
          "**Arrêter** a sa propre place à côté, pour l’admin qui mène, et il est éteint quand rien ne joue. Maintiens-le pour arrêter le morceau pour tous ; pendant le décompte, un toucher suffit.",
          "Quand un morceau est fini, la barre dit **Fin du morceau** et reste là. Le bouton du milieu de celui qui mène devient **Du début**, pour le rejouer ; avec **Suivant**, un toucher suffit pour continuer.",
          "Pour un membre, c’est **Tu suis**, **Revenir** ou **Suivre** (voir [[live-v2-follow-the-leader]]). Sur un morceau avec un tempo, le membre a aussi la lumière du tempo juste à côté : le tempo avec **Lumière** dessous (**Lumière du tempo** sur un écran large), un toucher la lance ou l’arrête (voir [[stage-click]]).",
        ],
      },
      {
        type: "list",
        title: "Par-dessus le morceau",
        items: [
          "**Ensuite**, vers la fin du morceau (voir [[live-v2-up-next]]).",
          "Tes notes sur le morceau, quand elles sont activées (voir [[my-notes-and-files]]).",
          "Quand le dernier morceau de la setlist est terminé, **Fin de la setlist** et **Quitter Live** (à une répétition, **Quitter la répétition**).",
        ],
      },
      {
        type: "list",
        title: "Silence pendant que tu joues",
        items: [
          "Tant que l’écran du morceau est ouvert, les notifications de BandWith ne s’affichent pas et ne sonnent pas : elles attendent dans Alertes avec leur nombre en rouge, et une ligne dit combien sont arrivées une fois cet écran fermé. Ailleurs dans l’app, c’est pareil pendant qu’un morceau, un clic ou un décompte joue. L’alerte de départ du téléphone est retenue aussi : si son heure passe pendant que tu joues, elle ne s’affiche pas après.",
          "Sur Android, touche **Autoriser** à côté de **Couper les appels et les notifications quand tu joues**, une seule fois, et active l’accès pour BandWith. Ensuite, Ne pas déranger s’active quand tu joues et se désactive après : les appels et les autres apps restent muets. Sur Android 10 à 14, une app que tu laisses passer dans Ne pas déranger sonne quand même. Sur un téléphone plus ancien, un appel peut quand même s’afficher à l’écran et, si ton propre mode Ne pas déranger est déjà activé, c’est lui qui décide qui peut sonner. Les alarmes sonnent quand même. Après trois heures sans toucher l’écran, sans nouveau morceau et sans rien qui joue, les appels sonnent de nouveau jusqu’au prochain geste ou morceau.",
          "Sur iPhone et iPad, une app ne peut pas couper les appels. Touche **Comment faire** à côté de **Couper les appels quand tu joues** : avec ces étapes, tu crées une fois un mode de concentration rien que pour BandWith, qui s’active tout seul tant que BandWith est ouvert. Laisse Notifications urgentes désactivé : sinon, les rappels et les livraisons sonnent quand même. Ton mode Ne pas déranger reste comme il est.",
          "Sur un ordinateur, active toi-même Ne pas déranger : une page web ne peut pas couper les autres programmes.",
          "La ligne s’affiche avant le premier morceau, jamais au-dessus d’un morceau commencé. Une fois fermée, elle reste dans **Groupe** › **Toi et réglages** › **Notifications**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Mène. Le bouton du milieu est **Play** (en répétition, puis **Pause**), avec **Arrêter** à côté, et passer à un autre morceau déplace tout le groupe." },
          { role: "member", text: "Suit. Le bouton du milieu est **Tu suis**, et passer à un autre morceau est un coup d’œil qui revient tout seul au morceau du leader." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "Le bandeau, le morceau et les boutons, comme décrit ci-dessus." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "Sur un grand écran en paysage et sur un téléphone à double écran ouvert comme un livre, une colonne à côté du morceau contient le lieu, **Setlist** avec tous les morceaux (celui en cours en surbrillance, le suivant entouré, avec **Ensuite** et son départ), l’accord à jouer maintenant et le suivant en grand, l’endroit où en est le groupe (« Couplet 1 · Mesure 7 ») et une carte des sections. Touche un morceau dans la colonne pour y aller. Une ligne de titre au-dessus du morceau indique **Tu mènes**, **Tu suis**, **Aperçu** ou **En solo**. **Options** passe au bout de la rangée du bas.",
          },
          {
            devices: ["tablet"],
            text: "Sur une tablette tenue en portrait, un deck au-dessus du morceau contient un point par morceau de la setlist, la ligne de titre, l’accord de maintenant et le suivant en grand, l’endroit où en est le groupe, les sections avec leur nom et le départ du morceau suivant. Les paroles passent sur deux colonnes quand l’écran est assez large.",
          },
          {
            devices: ["duoLaptop"],
            text: "Le morceau est sur la moitié verticale. La moitié à plat contient l’accord de maintenant et le suivant, l’endroit où en est le groupe, la carte des sections, le départ du morceau suivant et les boutons.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-options",
    title: "Options de l’écran du morceau : vues, taille du texte et outils",
    summary: "Tout ce que contient la feuille Options de l’écran du morceau, ligne par ligne.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["options", "gros accords", "taille du texte", "transposer", "surlignage mobile", "accord suivant", "connexion", "plein écran", "quitter le live"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-arrangement"],
    body: [
      {
        type: "p",
        text: "Touche **Options** sur le bandeau, ou au bout de la rangée du bas sur un grand écran. La feuille contient tout ce dont tu n’as pas besoin à chaque mesure. Une ligne n’apparaît que si elle concerne le morceau et toi.",
      },
      {
        type: "table",
        head: ["Ligne", "Ce qu’elle fait"],
        rows: [
          ["**Arrêter le morceau pour tous**", "Affiché pendant un morceau ou un décompte, pour qui mène : un toucher l’arrête, si maintenir **Arrêter** est difficile."],
          [
            "**Paroles**, **Paroles et accords**, **Grille d’accords**, **Gros accords**",
            "La vue du morceau. Seules les vues que ce morceau possède sont proposées. **Gros accords** affiche l’accord à jouer maintenant et le suivant en très grand à la place du morceau. Elle est proposée pour un morceau avec des accords et un BPM, et le choix reste sur cet appareil.",
          ],
          ["**Taille du texte**", "− et + réduisent ou agrandissent le texte du morceau."],
          ["**Ma tonalité**", "− et + baissent ou montent les accords d’un demi-ton, seulement pour toi. Présent quand le morceau a des accords."],
          ["**Arrangement**", "Admins seulement : l’ordre dans lequel les sections du morceau sont jouées (voir [[live-v2-arrangement]])."],
          ["**Surlignage mobile**", "Activé, l’accord à jouer maintenant s’allume pendant que le groupe joue. Désactivé, il est masqué sur cet appareil (voir [[live-v2-chords-on-the-beat]])."],
          ["**Afficher l’accord suivant**", "**Non**, **½ temps** ou **1 temps** : avec quelle avance l’accord suivant est entouré, sur cet appareil."],
          ["**Accords simplifiés**", "Activée, les accords de passage (un temps ou moins) quittent la grille d’accords et les paroles sur cet appareil ; l’accord d’avant continue. Désactivée au départ."],
          ["**Connexion**", "**Internet** et **Bluetooth** : un point allumé veut dire que ce lien avec le groupe fonctionne en ce moment."],
          ["**Pour les répétitions**", "**Lumière du tempo** lance ou arrête la lumière du tempo. **Décompte** ouvre les options du décompte (voir [[stage-click]] et [[count-in]])."],
          ["**Pendant le morceau**", "**Répéter** et **Tap tempo** du leader, affichés pendant que le groupe joue le morceau (voir [[live-v2-lead-a-song]])."],
          ["Tes notes", "L’interrupteur et les boutons de tes notes sur ce morceau (voir [[my-notes-and-files]])."],
          ["**Régie : audio d’ici**", "Les admins, et le membre choisi comme régie pour l’événement : fait de cet appareil celui qui joue l’audio des morceaux (voir [[stage-manager]]). Une fois qu’il joue, ses commandes reviennent à l’écran."],
          ["**Plein écran**", "Le morceau occupe tout l’écran. Le bandeau et les boutons restent."],
          ["**Quitter Live**", "Ferme l’écran du morceau. À une répétition, la ligne indique **Quitter la répétition**."],
        ],
      },
    ],
  },
  {
    id: "live-v2-lead-a-song",
    title: "Mener un morceau : Play, synchroniser ici et tap tempo",
    summary: "En tant qu’admin qui mène, donne le décompte au groupe avec un seul bouton, amène tout le monde à un endroit du morceau et règle le tempo en tapant.",
    roles: ["admin"],
    kind: "task",
    keywords: ["play", "décompte", "arrêter", "premier accord", "synchroniser ici", "appui long", "tap tempo", "répéter", "relâcher", "continuer", "bande", "piste + groupe"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-step-songs", "count-in", "song-live-settings"],
    body: [
      {
        type: "p",
        text: "En tant qu’admin qui mène, tu lances chaque morceau avec un seul bouton. Le groupe reçoit le décompte, puis chaque téléphone suit le morceau depuis la mesure 1.",
      },
      {
        type: "steps",
        title: "Lancer un morceau",
        items: [
          "Va au morceau avec **Suivant**, **Précédent** ou depuis la setlist.",
          "Touche **Play**. Sous le titre du morceau, tu lis le tempo du décompte, par exemple « Décompte · 100 BPM ».",
          "Regarde le décompte : il défile sur tous les téléphones. Sur son dernier temps, l’écran affiche **Premier accord** avec l’accord sur lequel partir.",
          "Joue : le morceau démarre à la mesure 1 pour tout le monde. Pour l’arrêter pour tout le groupe, maintiens **Arrêter**, à côté du bouton du milieu : un toucher par erreur ne coupe pas le morceau. Pendant le décompte, un toucher suffit. En répétition, le bouton du milieu est **Pause**, puis **Reprendre** depuis cette mesure ou **Du début** (voir [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** est là sur tout morceau avec un BPM, aussi avec une bande ou pendant que la régie joue l’audio. Le fichier de la régie démarre calé sur la mesure 1 du groupe, et au milieu tu lis **Piste + groupe** pendant que cette piste joue.",
          "Un morceau sans BPM ne peut pas avoir de décompte : le bouton indique **Tu mènes** et le groupe te suit quand même d’un morceau à l’autre. Pour ajouter le BPM, voir [[song-live-settings]].",
          "Qui donne le départ, l’app ou quelqu’un du groupe, se règle dans les options du décompte (voir [[count-in]]).",
        ],
      },
      {
        type: "steps",
        title: "Amener le groupe à un endroit du morceau",
        items: [
          "Pendant que le groupe joue le morceau, appuie longuement sur une mesure, une ligne ou une section.",
          "Vérifie l’endroit : il est marqué, et une carte demande **Synchroniser le groupe ici ?**",
          "Touche **Synchroniser le groupe ici**. Tout le monde saute à cet endroit, sur le temps le plus proche. **Annuler** laisse le groupe où il est.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un simple toucher sur le morceau ne déplace personne : un toucher par erreur ne peut donc pas déplacer le groupe. La carte disparaît toute seule après 8 secondes sans réponse.",
      },
      {
        type: "steps",
        title: "Régler le tempo en tapant",
        items: [
          "Pendant que le groupe joue le morceau, ouvre **Options**.",
          "Sous **Pendant le morceau**, touche **Tap tempo** quatre fois, régulièrement sur le temps. Après le premier tap, le bouton décompte : **Encore 3 taps**.",
          "Lis le nouveau BPM sur le bouton après le quatrième tap. Les écrans du groupe le suivent et personne ne perd sa place dans le morceau.",
        ],
      },
      {
        type: "list",
        title: "Répéter une section ou attendre",
        items: [
          "**Répéter**, à côté de **Tap tempo**, répète la section en cours (un vamp, un solo) jusqu’à ce que tu touches **Relâcher**. Pendant la répétition, **Relâcher** est aussi au-dessus du morceau.",
          "Sur un point d’orgue, le morceau t’attend : touche **Continuer** au-dessus du morceau.",
          "Avec une pédale, pendant que le groupe joue le morceau, un appui amène tout le monde à la section suivante ou précédente, sur le temps. Dans la première et la dernière section, garde-la enfoncée pour aller au morceau d’avant ou d’après.",
        ],
      },
    ],
  },
  {
    id: "live-v2-follow-the-leader",
    title: "Suivre le leader, regarder plus loin et revenir",
    summary: "En tant que membre, suis le morceau et la position du leader, regarde un autre morceau un instant, ou reste en solo.",
    roles: ["member"],
    kind: "task",
    keywords: ["suivre", "tu suis", "coup d’œil", "aperçu", "revenir", "je reste ici", "en solo", "retour au live"],
    related: ["live-v2-screen", "live-v2-step-songs", "live-v2-chords-on-the-beat", "stage-bluetooth-sync"],
    body: [
      {
        type: "p",
        text: "Quand tu ouvres l’écran du morceau, tu suis le leader. Personne encore ? Au milieu, tu lis **En attente du leader** et tu fais avancer ton écran toi-même. Dès que le leader est là, le morceau à l’écran change avec lui, et pendant que le groupe joue le surlignage suit la musique. Un seul interrupteur pour les deux : le bouton du milieu, **Tu suis**. Si ton appareil perd le réseau, il dit **Pas de réseau** et se remet à suivre tout seul dès que le réseau revient.",
      },
      {
        type: "steps",
        title: "Regarder un autre morceau",
        items: [
          "Touche **Suivant** ou **Précédent**, balaie le morceau sur le côté, ou touche le bandeau et choisis un morceau dans la setlist.",
          "Regarde le bandeau : il indique **Aperçu** et un anneau fait le compte à rebours. Le bouton du milieu indique **Revenir**, avec les secondes restantes dessous.",
          "Attends : après 8 secondes, ton écran revient au morceau du leader, à l’endroit où en est le groupe. Chaque toucher relance les 8 secondes.",
          "Touche **Revenir** pour revenir tout de suite.",
        ],
      },
      {
        type: "steps",
        title: "Rester en solo",
        items: [
          "Touche **Je reste ici** sur le bandeau pendant que tu regardes un autre morceau. Le bandeau indique **En solo** et rien ne déplace ton écran.",
          "Touche **Suivre** pour revenir au groupe.",
        ],
      },
      {
        type: "list",
        items: [
          "Toucher **Tu suis** te met aussi en solo, à tout moment.",
          "Regarder un autre morceau ne change que ton écran. Le leader et le reste du groupe ne le voient pas.",
          "Sous **Tu suis** tu lis **Piste + groupe** pendant que la bande du morceau joue.",
          "Sans internet, tu suis encore par Bluetooth quand le téléphone du leader est proche (voir [[stage-bluetooth-sync]]).",
        ],
      },
    ],
  },
  {
    id: "live-v2-chords-on-the-beat",
    title: "L’accord à jouer maintenant, allumé sur son temps",
    summary: "Pendant que le groupe joue, l’accord à jouer maintenant s’allume sur son temps et le suivant est entouré un peu avant.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["synchro des accords", "surlignage", "surlignage mobile", "accord suivant", "demi-temps", "gros accords", "maintenant", "suivant"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader"],
    body: [
      {
        type: "p",
        text: "Pendant que le groupe joue un morceau, l’accord à jouer maintenant s’allume sur son temps, dans la grille d’accords et dans les accords au-dessus des paroles. La mesure où il se trouve garde une légère surbrillance. La ligne en train d’être chantée est teintée, avec une fine barre le long de son bord gauche, pour retrouver ta place d’un coup d’œil. Rien ne bouge ni ne change de taille à l’écran.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "G allumé sur son temps dans la ligne d’accords du couplet, la ligne légèrement allumée et la ligne chantée teintée, avec la barre sur son bord." },
      {
        type: "list",
        items: [
          "Les accords écrits en ligne en haut d’une partie, par exemple ♪ [Am] [F] [C] [G], sont la grille de cette partie : ils se répètent mesure par mesure sous les lignes chantées, et la ligne reste doucement allumée pendant qu’elle joue. Les barres (|) ou un espace plus large marquent les mesures ; sans eux, chaque accord fait une mesure.",
          "Une ligne sans rien de chanté après, comme une intro ou un solo, joue ses mesures autant de fois que l’indique son « x2 », « (x3) » ou « repeat ». Des mots comme « to top » ou « D.C. » sont affichés, pas joués.",
          "Une partie écrite sans accords à elle, comme un deuxième couplet, joue la ligne de la dernière partie du même type. Son accord s’affiche dans **Gros accords** et à côté du morceau sur les grands écrans ; rien ne s’allume dans l’autre partie.",
          "L’accord suivant est entouré un peu avant, pour que tu voies venir le changement. Une répétition de l’accord en cours n’est pas entourée.",
          "Choisis l’avance dans **Options**, sous **Afficher l’accord suivant** : **Non**, **½ temps** ou **1 temps**. Au départ c’est **½ temps**.",
          "**Accords simplifiés** dans **Options** masque les accords de passage, d’un temps ou moins, dans la grille d’accords et les paroles sur cet appareil. L’accord d’avant reste celui à jouer. Au départ c’est désactivé.",
          "**Surlignage mobile** dans **Options** masque le surlignage sur cet appareil. Au départ il est activé.",
          "Les deux choix restent sur l’appareil, pas sur ton compte.",
          "**Gros accords** dans **Options** affiche seulement l’accord de maintenant et le suivant, en très grand.",
          "Il faut un morceau avec des accords et un BPM, que le leader a lancé avec **Play** (voir [[live-v2-lead-a-song]]).",
        ],
      },
      {
        type: "devices",
        rows: [
          {
            devices: ["tablet", "web", "duoBook", "duoLaptop"],
            text: "L’accord de maintenant et le suivant sont aussi affichés en grand à côté du morceau, au-dessus ou en dessous, avec les temps qui restent avant le changement.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-step-songs",
    title: "Passer à un autre morceau : boutons, balayage, pédales et Annuler",
    summary: "Quatre façons d’aller au morceau suivant ou précédent pendant que tu joues, et comment le leader annule un balayage.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["balayage", "pédale", "tourne-page", "morceau suivant", "morceau précédent", "annuler", "flèches", "page suivante"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Il y a quatre façons de passer à un autre morceau sur cet écran. Les morceaux sautés ce soir sont ignorés.",
      },
      {
        type: "list",
        items: [
          "Touche **Suivant** ou **Précédent** en bas. Pendant qu’un morceau joue, maintiens-le une demi-seconde.",
          "Balaie le morceau sur le côté : vers la gauche pour le morceau suivant, vers la droite pour le précédent.",
          "Appuie sur une pédale tourne-page ou sur une touche : → et Page suivante vont au morceau suivant, ← et Page précédente au précédent, dans toutes les vues. Sur une partition dont les pages restent fixes, elles tournent d’abord ses pages. Pendant qu’un morceau joue, la personne qui mène garde l’appui : un seul appui ne change jamais de morceau.",
          "Touche le bandeau et choisis un morceau dans la setlist.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Chaque pas déplace tout le groupe. Après un balayage, **Groupe déplacé sur … · Annuler** s’affiche 3 secondes : touche-le pour ramener le groupe au morceau d’avant. Pendant qu’un morceau joue, ton balayage ne change pas de morceau : utilise **Précédent**, **Suivant** ou la setlist. Quand rien ne joue, ou en pause, il le change. Pendant que le groupe joue un morceau, ou que le morceau est en pause, la pédale passe plutôt d’une section à l’autre (voir [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "Un pas est un coup d’œil à un autre morceau : ton écran revient tout seul au morceau du leader (voir [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un balayage ne compte que s’il est nettement horizontal et ne part pas du bord de l’écran : faire défiler les paroles ne change donc pas de morceau. Sur une grille plus large que l’écran, ou sur des pages agrandies, le doigt sur le côté les déplace et le morceau reste.",
      },
    ],
  },
  {
    id: "live-v2-up-next",
    title: "Ensuite : le morceau suivant et qui le lance",
    summary: "Vers la fin d’un morceau, une carte affiche la tonalité, le BPM et le départ du morceau suivant, et te dit quand c’est toi qui commences.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["ensuite", "départ", "qui commence", "tu commences", "premier accord", "morceau suivant", "tonalité", "enchaînement"],
    related: ["live-v2-screen", "live-v2-lead-a-song", "live-v2-step-songs"],
    body: [
      {
        type: "p",
        text: "Pendant que le groupe joue un morceau, dans sa dernière section ou ses 8 dernières mesures, une carte au-dessus du morceau indique **Ensuite**. Le bandeau nomme déjà le morceau suivant ; la carte ajoute ce qu’il te faut pour le lancer.",
      },
      {
        type: "list",
        items: [
          "La tonalité et le BPM du morceau suivant.",
          "Son départ, quand le morceau en a un : qui commence, comment (décompte, fill de batterie, un accord, note seule, nappe, la piste ou départ libre), sur quel accord, pendant combien de mesures et de temps, et une courte note. Par exemple « Sam commence : fill de batterie · sur Em7 · 1 mesure ».",
          "Quand le départ te désigne, par ton compte ou par l’instrument que tu joues, la carte est remplie de la couleur de surlignage et indique **Tu commences**.",
          "La setlist d’un concert peut avoir son propre départ pour un morceau. Il l’emporte sur celui du morceau, détail par détail.",
          "Sur le dernier temps du décompte, **Premier accord** affiche l’accord du départ, ou sinon le premier accord du morceau.",
          "Les morceaux sautés ce soir ne comptent pas : la carte parle du prochain morceau que le groupe va jouer.",
          "Le dernier morceau n’a pas de carte. Quand il est terminé, l’écran indique **Fin de la setlist**.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["tablet", "web", "duoBook"], text: "En paysage, le départ est aussi sous le morceau suivant dans la colonne de la setlist." },
          { devices: ["tablet", "duoLaptop"], text: "Sur une tablette en portrait et sur la moitié à plat d’un téléphone à double écran plié comme un ordinateur portable, le départ du morceau suivant est sur le deck pendant tout le morceau : une carte pleine **Tu commences** quand c’est ton tour, une ligne sinon." },
        ],
      },
    ],
  },
  {
    id: "live-v2-arrangement",
    title: "Changer l’ordre dans lequel les sections d’un morceau sont jouées",
    summary: "En tant qu’admin, règle l’ordre des sections d’un morceau pour ce soir seulement ou pour toujours, depuis Options sur l’écran du morceau.",
    roles: ["admin"],
    kind: "task",
    keywords: ["arrangement", "ordre des sections", "version courte", "ce soir seulement", "toujours", "répéter le refrain", "sauter un couplet", "comme écrit"],
    related: ["live-v2-options", "live-v2-lead-a-song", "lyrics-and-chords-format"],
    body: [
      {
        type: "p",
        text: "L’arrangement d’un morceau est l’ordre dans lequel le groupe joue ses sections : répéter le refrain, enlever un couplet, jouer une version courte ce soir. Le surlignage, les mesures, les lignes et les accords suivent cet ordre sur tous les téléphones.",
      },
      {
        type: "steps",
        items: [
          "Sur l’écran du morceau, va au morceau et touche **Options**.",
          "Touche **Arrangement**. La ligne montre l’ordre joué en ce moment.",
          "Sous **Ordre**, monte ou descends une section avec les flèches, ou enlève-la avec ×.",
          "Sous **Ajouter une section**, touche le nom d’une section pour l’ajouter à la fin de l’ordre. Touche-le encore pour la jouer une fois de plus.",
          "Sous **Enregistrer pour**, choisis **Ce soir seulement** (la setlist de ce concert) ou **Toujours** (le morceau lui-même).",
          "Touche **Enregistrer**.",
        ],
      },
      {
        type: "list",
        items: [
          "**Comme écrit** remet l’ordre du morceau tel qu’il est écrit. Touche **Enregistrer** pour le garder ainsi.",
          "L’ordre de ce soir l’emporte sur celui du morceau, en entier. La feuille dit lequel est utilisé : « Ce soir a son propre ordre. » ou « Le morceau a son propre ordre. »",
          "La ligne est là pour un morceau avec au moins deux sections.",
          "Un morceau joué avec une bande garde l’ordre de l’enregistrement : la ligne indique **Comme l’enregistrement** et la feuille n’a rien à changer.",
          "En répétition, il n’y a pas de **Ce soir seulement** : l’ordre est enregistré sur le morceau.",
          "L’appareil de la régie ne joue aucun fichier audio pour un morceau qui a son propre ordre.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Si l’enregistrement du morceau est coupé et que ses sections sont marquées (voir [[live-v2-track-sections]]), les écrans suivent ces sections et l’appareil du régisseur lance quand même le fichier. Un ordre à vous, ou **Comme écrit**, l’emporte sur elles : alors aucun fichier ne joue.",
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Règle l’ordre depuis **Options**." },
          { role: "member", text: "Suit l’ordre à l’écran. Il n’y a pas de ligne **Arrangement** dans **Options**." },
        ],
      },
    ],
  },
  {
    id: "live-v2-tempo-map",
    title: "Trouver le tempo d’un enregistrement, sa mesure 1 et ses changements",
    summary: "En tant qu’admin, fais écouter à l’app le fichier du morceau : dans Piste, elle trouve le BPM, la mesure 1 et les changements de tempo, pour que chaque écran le suive mesure par mesure.",
    roles: ["admin"],
    kind: "task",
    keywords: ["carte de tempo", "changement de tempo", "bande", "séquence", "piste de clic", "clic", "midi", "daw", "mesure 1", "premier temps fort", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Avec un fichier sur le morceau (son enregistrement ou une bande), l’app peut l’écouter et trouver le BPM, la mesure 1 et chaque accélération ou ralentissement. La surbrillance, les accords, la lumière du tempo et le décompte le suivent alors mesure par mesure sur chaque téléphone.",
      },
      {
        type: "steps",
        title: "Trouver le tempo",
        items: [
          "Sur la page du morceau, ouvre **Options** (•••) et touche **Modifier**. Dans **Détails**, sous **Piste**, touche **Faire suivre les paroles**. La première fois, l’app écoute le fichier sur ton appareil : quelques secondes, davantage pour un long morceau.",
          "**Piste** s’ouvre sur **Tempo**, avec le morceau dessiné sur ses mesures. Touche **Lecture** avec **Clic** activé. L’appli peut se tromper : le clic aigu tombe-t-il sur le premier temps de chaque mesure ? Touche alors **En rythme**. Sinon, **Pas en rythme** t’amène au 1.",
          "C’est le tempo lui-même qui est faux, trop rapide ou trop lent ? Ouvre la ligne du tempo et touche **Moitié** ou **Double**, ou tape le tempo sur **Tap**. **Le rechercher** réécoute le fichier.",
          "Quand le fichier peut se compter de plusieurs façons, tu choisis : **Utiliser** en prend une, **Garder** laisse ce qu’il y a, et chacune a son bouton pour l’écouter. Quand le morceau indique un autre BPM que le fichier, l’app demande lequel est le bon : **Tempo bande** ou **Tempo morceau**.",
          "Avec un fichier stéréo, l’app peut ensuite proposer un clic sur un côté : **Ajouter le clic** ou **Rester en stéréo**. Touche **Enregistrer** en haut du morceau : tout est enregistré avec lui.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un lien YouTube, Spotify ou autre ne peut pas être écouté. Ajoute le fichier dans **Détails** avec **Ajouter une bande**, ou touche **Jouer par-dessus l’enregistrement** quand le morceau en a un. Sans fichier, **Piste** s’ouvre quand même, avec **Compter le morceau en mesures** : les mesures vont au tempo du morceau.",
      },
      {
        type: "steps",
        title: "Régler la mesure 1",
        items: [
          "Dans **Tempo**, le 1 sur le dessin du morceau est la mesure 1 : là où finit le décompte et d’où l’on compte la musique. Fais-le glisser sur le premier temps.",
          "Sous la réponse, **Déplacer le 1** le déplace d’un temps à la fois avec − et +, **D’un poil** un peu, et la ligne dit où commence la mesure 1. **Écouter la mesure 1** la joue avec le clic.",
        ],
      },
      {
        type: "list",
        title: "Changements de tempo",
        items: [
          "Pour en ajouter un, lance la lecture ou touche le dessin du morceau à cet endroit, puis le bouton qui ajoute un changement de tempo à cette mesure. Chaque changement a sa ligne, avec la mesure où il commence et sa vitesse. **Écouter le changement** le joue avec le clic, **Retirer** l’enlève.",
          "L’app suit le fichier, mais peut ne pas entendre un ralentissement sur les derniers temps seulement : ajoute ce changement à la main.",
          "Le fichier a été fait avec un clic ? Sous **Tempo exact depuis ta DAW**, **Piste de clic** lit le clic seul et **Fichier MIDI** un fichier MIDI standard avec le tempo : les deux sont exacts. Exporte-les du même projet que le fichier.",
        ],
      },
      {
        type: "list",
        title: "Bon à savoir",
        items: [
          "Les mesures, la mesure 1 et les changements de tempo appartiennent à ce fichier. Mets un autre fichier sur le morceau et la ligne **Faire suivre les paroles** te demande de revérifier le tempo.",
          "Le décompte utilise le tempo de la mesure 1. Si la bande compte déjà seule, l’app le dit sous **Décompte** : **Utiliser ce décompte** n’ajoute aucun clic par-dessus. Si la batterie de l’enregistrement joue avant la mesure 1, active là **Batterie avant la mesure 1** : le décompte affiche les chiffres et notre clic se tait dès que l’enregistrement s’entend, si le téléphone qui le joue l’a prêt. Mets l’app à jour sur tous les téléphones.",
          "Un morceau sans changement de tempo se joue à un seul BPM.",
          "Les changements de tempo ne servent pas quand le groupe joue son propre ordre de sections (voir [[live-v2-arrangement]]).",
          "Avec Pro, l’app peut aussi jouer le clic à part, sur un côté, en rythme avec la bande. La bande telle quelle reste gratuite.",
          "La bande change de tonalité avec le morceau une fois la sienne indiquée : dans **Son**, **Ce fichier est en**. Une bande de plus de 7 minutes ne peut pas changer de tonalité.",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Piste, sur Tempo : le tempo trouvé dans le fichier, la mesure 1 et les boutons pour l’écouter." },
      {
        type: "note",
        tone: "privacy",
        text: "Le fichier est écouté sur ton appareil. La piste de clic et le fichier MIDI que tu choisis y sont lus aussi et ne sont pas envoyés.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Prêt à jouer : ce qu’il faut à un morceau avant le concert",
    summary: "Sur un morceau et sur une setlist, vois ce qu’il faut aux écrans du groupe pour suivre chaque morceau et, en tant qu’admin, comment le régler.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["prêt pour live", "mesure 1", "tempo", "lignes d’accords", "durée de la piste", "points à régler", "setlist", "medley"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Avant le concert, BandWith vérifie ce qu’il faut aux écrans du groupe pour suivre chaque morceau. Dans le menu du morceau, la ligne **Prêt à jouer** affiche une coche, ou le nombre de points à régler. Touche-la pour voir la liste. Pour un admin, chaque correction est un bouton qui ouvre l’éditeur du morceau à cette étape.",
      },
      {
        type: "table",
        head: ["Vérification", "Prêt quand", "Comment un admin le règle"],
        rows: [
          ["**Tempo**", "Le morceau a un BPM. Sans lui, les écrans ne peuvent pas le suivre.", "« Règle le tempo : tape-le ou prends-le de l’enregistrement. » ouvre le **BPM** dans **Détails**."],
          ["**Mesure 1**", "Le morceau n’a pas de fichier par-dessus lequel jouer, ou la mesure 1 est réglée dans **Piste** (voir [[live-v2-tempo-map]]). Sans elle, la bande et les écrans peuvent être décalés de tout le décompte.", "« Règle le tempo et la mesure 1, dans Piste. » mène à **Détails**, sous **Piste** : touche **Faire suivre les paroles**."],
          ["**Accords**", "Le morceau a une grille d’accords, des accords au-dessus des paroles ou des lignes d’accords (voir [[live-v2-chords-on-the-beat]]). Avec les paroles seules, seules les paroles s’affichent. Sans rien d’écrit, c’est une simple information : la piste et la lumière du tempo fonctionnent quand même, et le morceau ne compte pas parmi ceux qui ne sont pas prêts.", "Rien à régler. Pour que les accords s’allument, écris-les au-dessus des paroles ou en lignes, ou importe une grille d’accords."],
          ["**Synchro des paroles**", "Vérifié dans **Piste** (voir [[live-v2-sync-lines]]), ou estimé d’après la durée du morceau (à titre d’information). Une ligne nouvelle ou modifiée peut demander qu’on revérifie sa place : c’est à corriger, par exemple « Ligne 9 · Retape son temps ».", "« Vérifie où entrent les paroles, dans Piste. » mène à **Faire suivre les paroles**, puis **Paroles**."],
          ["**Durée de la piste**", "La piste n’est pas bien plus courte que les paroles, ou ses sections dans **Piste** disent ce qu’elle joue (voir [[live-v2-track-sections]]). Sinon une version coupée, comme un medley, étalerait toutes les paroles sur moins de temps.", "« Vérifie les sections, dans Piste. » mène à **Faire suivre les paroles**, puis **Sections**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Prêt à jouer sur un morceau dont la piste n’a pas encore de mesure 1 : chaque vérification, et comment un admin la règle." },
      {
        type: "list",
        title: "Sur une setlist",
        items: [
          "La setlist d’un concert ou d’une répétition affiche une ligne comme « 3 morceaux ne sont pas prêts à jouer ». Touche-la pour voir ces morceaux et ce qui manque à chacun.",
          "Quand tous les morceaux sont prêts, la ligne indique **Tous les morceaux sont prêts à jouer**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "La setlist de ce soir : la ligne sous les morceaux dit qu’un morceau n’est pas prêt à jouer." },
      {
        type: "note",
        tone: "tip",
        text: "Les admins voient comment régler chaque point, et chaque correction ouvre l’éditeur du morceau à cette étape. Les membres ne voient que l’état, avec **Prévenir l’admin** pour envoyer à l’admin ce qui manque. Dans une setlist, ils lisent « Tes admins peuvent les régler avant le concert. »",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Calage des paroles : vérifie où entre chaque ligne",
    summary: "En tant qu’admin, regarde où tombe chaque ligne des paroles sur les mesures du morceau et corrige-la à la main ou à l’oreille, pour que les écrans suivent les mots là où ils sont chantés.",
    roles: ["admin"],
    kind: "task",
    keywords: ["synchroniser les lignes", "taper en rythme", "mesures par ligne", "temps des lignes", "paroles", "annuler", "retour 5 s", "estimées", "paroles modifiées"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "**Piste** place chaque ligne sur les mesures, d’après les accords et les sections. Écoute une fois et corrige ce qui entre trop tôt ou trop tard : les écrans suivent ensuite les lignes là où elles sont chantées.",
      },
      {
        type: "steps",
        title: "Ouvrir les paroles",
        items: [
          "Sur la page du morceau, ouvre **Options** (•••) et touche **Modifier**. Dans **Détails**, sous **Piste**, touche **Faire suivre les paroles**.",
          "Touche **Paroles**. Le titre demande **Les paroles suivent ?** Un point sur un onglet signale qu’il reste quelque chose à vérifier.",
        ],
      },
      {
        type: "steps",
        title: "Écouter et déplacer une ligne",
        items: [
          "Touche **Lecture** : chaque ligne s’allume sur sa mesure.",
          "Une ligne arrive trop tôt ou trop tard ? Touche-la, puis déplace-la avec − et +, d’un temps ou d’une mesure à la fois. **Écouter** rejoue depuis juste avant.",
          "Quand les lignes entrent là où elles sont chantées, touche **Elles suivent**, puis **Enregistrer** en haut du morceau.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Piste, sur Paroles : les lignes sur leurs mesures, avec les boutons pour en déplacer une et l’écouter." },
      {
        type: "steps",
        title: "Refaire une section à l’oreille",
        items: [
          "Touche **À l’oreille** sur une section : elle joue, et tu vois la prochaine ligne à taper.",
          "Touche le grand bouton **Tap** quand chaque ligne commence. **Une en arrière** annule le dernier.",
          "Après la dernière ligne de la section, le marquage s’arrête et la section rejoue pour que tu écoutes.",
        ],
      },
      {
        type: "steps",
        title: "Toutes trop tôt ou trop tard",
        items: [
          "Toutes les lignes entrent un poil trop tôt ou trop tard ? C’est alors la mesure 1 qui est décalée : dans **Tempo**, fais glisser le 1, ou déplace-le avec **D’un poil** sous **Déplacer le 1** (voir [[live-v2-tempo-map]]).",
          "Les lignes suivent les mesures.",
        ],
      },
      {
        type: "steps",
        title: "Deux voix en même temps",
        items: [
          "Quand deux chanteurs se chevauchent, active **Ensemble** entre leurs deux lignes (proposé quand des lignes voisines ont des voix différentes, marquées dans les paroles). Les deux restent allumées jusqu’à la ligne suivante.",
          "Touche **Enregistrer** en haut du morceau.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Si les paroles changent plus tard, la ligne **Faire suivre les paroles** indique **Les paroles ont changé : vérifie-les**. Un morceau sans paroles affiche **Ajoute les paroles au morceau et elles se placent ici sur les mesures.**",
      },
      {
        type: "note",
        tone: "tip",
        text: "Le fichier saute une partie du morceau ? Retire cette section dans **Sections** (voir [[live-v2-track-sections]]) : ses lignes sont laissées de côté, et **Remettre** les ramène.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Sections : fais-les correspondre au fichier, même coupé",
    summary: "En tant qu’admin, vérifie que les sections correspondent au fichier du morceau mesure par mesure, et retire ce qu’une version courte ou un extrait de medley saute.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sections de cette piste", "version coupée", "version courte", "medley", "piste d’accompagnement", "piste plus courte", "comme écrit"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Un fichier qui saute des sections (version courte, extrait de medley) ne correspond pas au morceau tel qu’il est écrit. **Prêts à jouer** dit alors « La piste semble bien plus courte que les paroles (une version coupée ?). » Dans **Piste**, sur **Sections**, indique ce que joue le fichier : les écrans le suivent sur chaque téléphone, mesure par mesure.",
      },
      {
        type: "steps",
        title: "Faire correspondre les sections",
        items: [
          "Sur la page du morceau, ouvre **Options** (•••) et touche **Modifier**. Dans **Détails**, sous **Piste**, touche **Faire suivre les paroles**, puis **Sections**.",
          "Chaque section a ses mesures : − et + la raccourcissent ou l’allongent. Touche une section pour la renommer, ou la retirer avec la corbeille quand le fichier la saute.",
          "Pour en couper une en deux, lance la lecture ou touche le dessin du morceau à cette mesure, puis le bouton qui y fait commencer une section.",
          "Ou touche **Touche-les pendant la lecture** : le fichier joue et tu touches **Tap** quand chaque section commence. **Une en arrière** annule, **OK** garde ce que tu as marqué.",
          "Touche **Tout correspond**, puis **Enregistrer** en haut du morceau.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Piste, sur Sections : les sections l’une après l’autre, chacune en mesures." },
      {
        type: "list",
        title: "Bon à savoir",
        items: [
          "Sous le titre, l’app indique si les mesures correspondent au fichier.",
          "Les lignes d’une section retirée sont laissées de côté : **Paroles** dit combien, avec **Remettre**.",
          "**Annuler**, en haut de **Piste**, annule le dernier changement.",
          "Les sections appartiennent à un fichier. Mets un autre fichier sur le morceau et revérifie-les.",
          "Un ordre fixé par le groupe sur l’écran du morceau, ou **Comme écrit**, l’emporte sur les sections du fichier. L’appareil de lecture ne joue alors aucun fichier (voir [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Ajuste les sections dans l’éditeur du morceau, dans **Piste**." },
          { role: "member", text: "Les suit en jouant. Voit si l’étape est faite, avec **Prévenir l’admin**." },
        ],
      },
    ],
  },
];
