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
        text: "Touche **Live** sur un concert (à une répétition, le bouton est **Répéter**) : l’écran s’ouvre sur le morceau. Un bandeau en haut dit où en est le groupe dans la setlist, le morceau occupe le centre et les gros boutons sont en bas. Tout le reste est dans **Options** (voir [[live-v2-options]]).",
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
          "Sans internet, une étiquette indique **Hors ligne**, **Hors ligne · groupe via Bluetooth**, ou « Hors ligne · contenu de … » avec l’heure à laquelle les morceaux ont été enregistrés sur l’appareil.",
        ],
      },
      {
        type: "list",
        title: "Les boutons en bas",
        items: [
          "**Précédent** et **Suivant** vont au morceau précédent et au suivant. Sur un écran étroit, ce sont seulement des flèches.",
          "Le bouton du milieu change selon le moment. Pour l’admin qui mène, c’est **Play**. Pendant le morceau il dit **En lecture** ; en répétition, c’est **Pause**, puis **Reprendre**. Sur un morceau sans BPM il dit **Tu mènes** (voir [[live-v2-lead-a-song]]).",
          "**Arrêter** a sa propre place à côté, pour l’admin qui mène, et il est éteint quand rien ne joue. Maintiens-le pour arrêter le morceau pour tous ; pendant le décompte, un toucher suffit.",
          "Pour un membre, c’est **Tu suis**, **Revenir** ou **Suivre** (voir [[live-v2-follow-the-leader]]).",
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
          "Tant que l’écran du morceau est ouvert, les notifications de BandWith ne s’affichent pas et ne sonnent pas : elles attendent dans Alertes avec leur nombre en rouge, et une ligne dit combien sont arrivées une fois cet écran fermé. Ailleurs dans l’app, c’est pareil pendant qu’un morceau, un clic ou un décompte joue.",
          "Sur Android, touche **Autoriser** à côté de **Couper les appels et les notifications quand tu joues**, une seule fois, et active l’accès pour BandWith. Ensuite, Ne pas déranger s’active quand tu joues et se désactive après : les appels et les autres apps restent muets. Sur Android 10 à 14, une app que tu laisses passer dans Ne pas déranger sonne quand même. Sur un téléphone plus ancien, un appel peut quand même s’afficher à l’écran et, si ton propre mode Ne pas déranger est déjà activé, c’est lui qui décide qui peut sonner. Les alarmes sonnent quand même. Après trois heures sans toucher l’écran, sans nouveau morceau et sans rien qui joue, les appels sonnent de nouveau jusqu’au prochain geste ou morceau.",
          "Sur iPhone et iPad, une app ne peut pas couper les appels. Touche **Comment faire** à côté de **Couper les appels quand tu joues** : avec ces étapes, tu crées une fois un mode de concentration rien que pour BandWith, qui s’active tout seul tant que BandWith est ouvert. Laisse Notifications urgentes désactivé : sinon, les rappels et les livraisons sonnent quand même. Ton mode Ne pas déranger reste comme il est.",
          "Sur un ordinateur, active toi-même Ne pas déranger : une page web ne peut pas couper les autres programmes.",
          "La ligne s’affiche avant le premier morceau, jamais au-dessus d’un morceau commencé. Une fois fermée, elle reste dans **Groupe** › **Notifications**.",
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
          "La façon dont le groupe compte se règle dans les options du décompte (voir [[count-in]]).",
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
          "Avec une pédale, pendant que le groupe joue le morceau, un appui amène tout le monde à la section suivante ou précédente, sur le temps.",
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
          "Touche **Suivant** ou **Précédent** en bas.",
          "Balaie le morceau sur le côté : vers la gauche pour le morceau suivant, vers la droite pour le précédent.",
          "Appuie sur une pédale tourne-page ou sur une touche : → et Page suivante vont au morceau suivant, ← et Page précédente au précédent, dans toutes les vues. Sur une partition dont les pages restent fixes, elles tournent d’abord ses pages.",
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
    summary: "En tant qu’admin, laisse l’app écouter l’enregistrement du morceau : elle trouve le BPM, où est la mesure 1 et où le tempo change, pour que chaque écran le suive mesure par mesure.",
    roles: ["admin"],
    kind: "task",
    keywords: ["carte de tempo", "changement de tempo", "bande", "séquence", "piste de clic", "clic", "midi", "daw", "mesure 1", "premier temps fort", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Si le morceau a un enregistrement, l’app peut l’écouter et trouver le BPM, la mesure 1 et chaque moment où ça accélère ou ralentit. La surbrillance, les accords, la lumière de tempo et le décompte suivent ensuite l’enregistrement mesure par mesure sur chaque téléphone.",
      },
      {
        type: "steps",
        title: "Trouver le tempo",
        items: [
          "Ouvre la page du morceau et touche **Modifier**. Dans **Détails**, ouvre **Tempo et bande-son**.",
          "Touche **Trouver le tempo**. L’app écoute sur ton appareil, même un fichier que tu viens de choisir : il faut quelques secondes, plus pour un long morceau.",
          "Touche **Écouter** : l’enregistrement joue avec un clic. Les clics ne tombent pas sur le temps ? Touche **Moitié** ou **Double**, ou tape le tempo sur **Tap**.",
          "Quand un enregistrement peut se compter de plusieurs façons, ou que le morceau a déjà un tempo, l’app montre entre quoi choisir, trois au plus, chacun avec son bouton pour l’entendre. **Utiliser** en prend un, **Garder** laisse ce que le morceau a : rien ne change avant cela.",
          "Touche **Enregistrer** en haut : tout s’enregistre avec le morceau.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un lien YouTube, Spotify ou autre ne peut pas être écouté. Ajoute l’enregistrement comme fichier dans **Détails**, ou utilise **Tap**.",
      },
      {
        type: "steps",
        title: "Régler la mesure 1",
        items: [
          "Sous **Où commence le morceau**, tu vois l’enregistrement avec un 1 dessus. C’est la mesure 1 : là où finit le décompte et d’où la musique se compte.",
          "Fais glisser le 1, ou déplace-le d’un temps à la fois avec − et +.",
          "Touche **Écouter la mesure 1** pour l’entendre avec le clic. Pendant qu’il joue, tu peux aussi toucher **C’est le 1** juste dessus.",
        ],
      },
      {
        type: "list",
        title: "Changements de tempo",
        items: [
          "Sous **Changements de tempo**, chaque ligne dit à partir de quand et à quelle vitesse. **Écouter le changement** joue le premier avec le clic.",
          "Le crayon corrige une ligne, la corbeille l’enlève, **Ajouter un changement** en ajoute une. L’app suit le morceau, mais peut ne pas entendre une fin qui ne ralentit que sur les derniers temps : ajoute ce changement à la main.",
          "L’enregistrement a été fait avec un clic ? **Piste de clic** lit le clic seul et **Fichier MIDI** un fichier MIDI standard avec le tempo : les deux sont exacts. Exporte-les depuis le même début que l’enregistrement.",
        ],
      },
      {
        type: "list",
        title: "Bon à savoir",
        items: [
          "Le tempo de l’enregistrement, sa mesure 1 et ses changements appartiennent à ce fichier. Si tu changes l’enregistrement du morceau, ils ne servent pas pour le nouveau : trouve-les de nouveau.",
          "Le BPM du morceau n’est pas celui de l’enregistrement ? L’app le dit, et les paroles suivent l’enregistrement. Choisis lequel des deux utiliser.",
          "Le décompte utilise le tempo de la mesure 1. Si l’enregistrement compte déjà tout seul, l’app le dit sous **Décompte** : **Utiliser ce décompte** n’ajoute pas de clics par-dessus.",
          "Un morceau sans changements de tempo joue à un seul BPM. Une section avec un tempo dans son nom, par exemple « Bridge = 92 », joue à 92.",
          "Les changements de tempo ne sont pas utilisés pour un morceau qui a son propre ordre de sections (voir [[live-v2-arrangement]]). Avec les parties du morceau marquées sur un enregistrement coupé, si (voir [[live-v2-track-sections]]).",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Tempo et bande-son avec le tempo trouvé dans l’enregistrement : le BPM, la mesure 1 et où il change." },
      {
        type: "note",
        tone: "privacy",
        text: "L’enregistrement est écouté sur ton appareil. La piste de clic et le fichier MIDI que tu choisis y sont lus aussi, et ne sont pas envoyés.",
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
          ["**Mesure 1**", "Le morceau n’a pas de piste, ou la mesure 1 est réglée dans sa piste (voir [[live-v2-tempo-map]]). Sans elle, la piste et les écrans peuvent être décalés du décompte.", "« Indique où est la mesure 1, dans Où commence le morceau. » ouvre **Où commence le morceau**. L’app peut la trouver dans la piste."],
          ["**Accords**", "Le morceau a une grille d’accords, des accords au-dessus des paroles ou des lignes d’accords (voir [[live-v2-chords-on-the-beat]]). Avec les paroles seules, seules les paroles s’affichent. Sans rien d’écrit, c’est une simple information : la piste et la lumière du tempo fonctionnent quand même, et le morceau ne compte pas parmi ceux qui ne sont pas prêts.", "Rien à régler. Pour que les accords s’allument, écris-les au-dessus des paroles ou en lignes, ou importe une grille d’accords."],
          ["**Synchro des paroles**", "Synchronisées avec [[live-v2-sync-lines]], ou estimées d’après la durée du morceau (pour information). Modifier les paroles garde la synchro de chaque ligne toujours là (un mot corrigé la garde entière) ; une ligne nouvelle est à retaper : c’est à corriger, par exemple « Ligne 9 · Retape son temps ».", "« Resynchronise les paroles, dans Synchro des paroles. » ouvre **Synchro des paroles**."],
          ["**Durée de la piste**", "La piste n’est pas beaucoup plus courte que les paroles, ou les parties du morceau qu’elle joue sont marquées (voir [[live-v2-track-sections]]). Sinon une version coupée, comme un medley, étalerait toutes les paroles sur moins de temps.", "« Marque les parties du morceau que joue cette piste, dans Parties du morceau sur l’enregistrement. » ouvre **Parties du morceau sur l’enregistrement**."],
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
    title: "Synchro des paroles : touche là où chaque ligne commence",
    summary: "En tant qu’admin, tape en rythme sur la piste du morceau, ou indique combien de mesures dure chaque ligne, pour que les écrans suivent les lignes là où elles sont chantées.",
    roles: ["admin"],
    kind: "task",
    keywords: ["synchroniser les lignes", "taper en rythme", "mesures par ligne", "temps des lignes", "paroles", "annuler", "retour 5 s", "estimées", "paroles modifiées"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "Tant que tu ne les synchronises pas, les lignes sont placées d’après la durée du morceau. Une écoute suffit : touche quand chaque ligne commence, et les écrans suivent les lignes là où elles sont chantées. Les sections et leurs lignes d’accords suivent aussi les lignes : un couplet long ou un refrain court jouent les mesures qu’ils ont vraiment.",
      },
      {
        type: "steps",
        title: "Ouvrir Synchro des paroles",
        items: [
          "Ouvre la page du morceau et touche **Modifier**. Dans **Détails**, ouvre **Tempo et bande-son** : la ligne est à la fin.",
          "Touche **Synchro des paroles**. La ligne montre ce qui est enregistré : **Estimées d’après la durée du morceau.**, **Synchronisées : tapées en écoutant la piste**, **Synchronisées : mesures par ligne** ou **Synchronisées : temps d’un fichier .lrc** (voir [[import-chords-and-lyrics]]).",
        ],
      },
      {
        type: "steps",
        title: "Tape en rythme sur la piste",
        items: [
          "Touche **Play**. Sur le grand bouton, tu vois la prochaine ligne à taper. Sur un appareil à double écran plié comme un ordinateur portable, les lignes sont sur la moitié du haut et les boutons sur celle du bas, sous tes mains.",
          "Touche le bouton quand chaque ligne commence. Une ligne d’accords sans rien de chanté après, comme une intro ou un solo, se tape quand ses accords commencent ; une ligne d’accords suivie de lignes chantées commence avec elles.",
          "Trop tôt ? **Annuler** retire le dernier tap. Perdu ? **Retour 5 s** ramène la piste en arrière et retire les lignes tapées après ce point. **Recommencer** les retire toutes.",
          "Quand toutes les lignes sont marquées, touche **OK**, puis **Enregistrer** en haut du morceau.",
          "Besoin d’une pause ? Ferme (X, Retour ou un toucher à côté) : il demande, par exemple, « Enregistrer 12 lignes ? ». **Enregistrer**, sous **Tu finiras plus tard**, garde tes taps sur cet appareil, et rouvrir **Synchro des paroles** reprend à la ligne suivante. **Continuer** reste, **Abandonner** les supprime.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Synchro des paroles pendant que la piste joue : trois lignes tapées, la suivante sur le grand bouton." },
      {
        type: "steps",
        title: "Déplacer toutes les lignes ensemble",
        items: [
          "Toutes les lignes s’allument un peu trop tôt ou trop tard ? Ouvre **Synchro des paroles** sur un morceau synchronisé avec sa piste : sous les boutons, il y a **Déplacer toutes les lignes**.",
          "Touche **Lecture**, ou une ligne de la liste pour partir juste avant. **Allumée maintenant** montre la ligne qui serait allumée à ce moment.",
          "Touche 0,1 s ou 0,5 s sous **Plus tôt** ou **Plus tard** jusqu’à ce que ce soit juste, puis touche **OK** et enregistre le morceau.",
        ],
      },
      {
        type: "steps",
        title: "Sans piste : mesures par ligne",
        items: [
          "Sans enregistrement, avec un que cet appareil ne peut pas lire, ou dans **Mesures par ligne**, chaque ligne a − et + pour dire combien de mesures elle dure, depuis la mesure 1. On part de l’estimation de l’app.",
          "Touche **OK** et enregistre le morceau. **Utiliser l’estimation** retire une synchro enregistrée.",
        ],
      },
      {
        type: "steps",
        title: "Deux voix en même temps",
        items: [
          "Quand deux chanteurs se chevauchent, dans **Mesures par ligne**, active **Ensemble** entre leurs deux lignes (présent quand deux lignes voisines ont des voix différentes, indiquées dans les paroles). Les deux restent allumées jusqu’au début de la ligne suivante ou d’un solo, chacune avec ses accords.",
          "Touche **OK** et enregistre le morceau. Le début des lignes ne change pas.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "La synchro compte depuis la mesure 1 et suit les changements de tempo : si la piste a un décompte, règle d’abord la mesure 1 dans **Où commence le morceau**. Un changement de tempo ensuite ne la perd pas, ni la modification des paroles : à l’enregistrement, l’app indique « Enregistré. Synchro conservée », ou nomme les nouvelles lignes à retaper. L’étape a besoin des paroles : sans elles, elle indique « Écris d’abord les paroles. »",
      },
      {
        type: "note",
        tone: "tip",
        text: "Un enregistrement coupé à certaines sections (voir [[live-v2-track-sections]]) ne peut pas être marqué en rythme : utilise **Mesures par ligne**. Les lignes marquées avant que ses parties soient indiquées doivent être resynchronisées.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Marquer les parties du morceau que joue un enregistrement coupé",
    summary: "En admin, quand l’enregistrement d’un morceau est une version courte ou un morceau de medley, marque les parties du morceau qu’il joue pour que les écrans les suivent et que la piste joue quand même.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sections de cette piste", "version coupée", "version courte", "medley", "piste d’accompagnement", "piste plus courte", "comme écrit"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Un enregistrement qui saute des sections (une version courte, un morceau de medley) ne correspond pas au morceau tel qu’il est écrit. **Prêt à jouer** indique alors « La piste semble bien plus courte que les paroles (une version coupée ?). » Marque les sections que joue l’enregistrement, dans son ordre : chaque téléphone les suit et l’appareil du régisseur lance quand même le fichier, calé mesure par mesure.",
      },
      {
        type: "steps",
        title: "Marquer les parties du morceau",
        items: [
          "Ouvre la page du morceau et touche **Modifier**. Dans **Détails**, ouvre **Tempo et bande-son** : la ligne est à la fin.",
          "Touche **Parties du morceau sur l’enregistrement** (**Parties du morceau sur la bande-son** si le groupe joue avec une bande-son). La ligne affiche **Comme écrit** ou les sections marquées.",
          "Sous **Ordre**, retire avec × les sections que l’enregistrement saute et déplace les autres avec les flèches dans l’ordre de l’enregistrement.",
          "Sous **Ajouter une section**, touche le nom d’une section pour l’ajouter à la fin, par exemple un refrain que l’enregistrement rejoue.",
          "Touche **OK**, puis **Enregistrer** en haut du morceau.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Parties du morceau sur l’enregistrement : l’ordre joué par l’enregistrement, Ajouter une section, Comme écrit et OK." },
      {
        type: "list",
        title: "Bon à savoir",
        items: [
          "La ligne apparaît pour un morceau avec un enregistrement téléversé et au moins deux sections.",
          "Les sections sont marquées pour un enregistrement. Si tu changes l’enregistrement du morceau, elles ne servent plus jusqu’à ce que tu les marques de nouveau.",
          "**Comme écrit** les efface : l’enregistrement joue le morceau tel qu’il est écrit.",
          "Les changements de tempo et la mesure 1 appartiennent à l’enregistrement, ils restent donc valables.",
          "Un ordre que le groupe fixe en jouant, ou **Comme écrit** là, l’emporte sur les sections de l’enregistrement. Alors l’appareil du régisseur ne lance aucun fichier (voir [[live-v2-arrangement]]).",
          "Un enregistrement coupé à certaines sections ne peut pas être marqué en rythme dans **Synchro des paroles** : utilise **Mesures par ligne**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Marque les parties du morceau dans son éditeur, sous **Tempo et bande-son**." },
          { role: "member", text: "Les suit en jouant. Voit si l’étape est faite, avec **Prévenir l’admin**." },
        ],
      },
    ],
  },
];
