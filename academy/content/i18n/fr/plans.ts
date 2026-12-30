import type { AreaText } from '../../types';

/** Paid plans (docs switch plans): the texts of ../../plans.ts, same ids and block order. */
export const plansTexts: AreaText['articles'] = [
  {
    id: "plans-overview",
    title: "Les formules : Free, Pro et Bandleader",
    summary: "Ce que chaque formule donne à un groupe, ce qui n’est jamais limité, et qui paie.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["formule", "formules", "forfait", "offre", "tarifs", "prix", "abonnement", "gratuit", "free", "pro", "bandleader", "limites", "passer à pro", "payant"],
    related: ["plan-screen", "plan-limits", "pro-trial", "choose-a-plan", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "p",
        text: "La formule appartient au groupe, pas à une personne. Chaque groupe commence en **Free** : la musique, la scène, les gens du groupe et l’argent sont gratuits dans toutes les formules. **Pro** est pour un groupe qui travaille avec des clients, ou qui veut le clic séparé de la bande. **Bandleader** donne Pro à plusieurs groupes gérés par la même personne, en un seul paiement. Quand une formule peut être choisie, un admin voit les prix et les chiffres exacts dans **Formule**.",
      },
      {
        type: "table",
        head: ["Formule", "Pour"],
        rows: [
          ["**Free**", "Tous les groupes : tout ce qu’il faut pour jouer, avec une limite sur la quantité de quelques éléments"],
          ["**Pro**", "Un groupe qui travaille souvent avec des clients, ou qui veut le clic séparé de la bande : plus d’événements clients, d’admins, de stockage et d’historique dans les graphiques, et pas de marque BandWith sur les documents"],
          ["**Bandleader**", "Une personne qui gère deux groupes ou plus : Pro sur chacun d’eux, jusqu’à un certain nombre de groupes"],
        ],
      },
      {
        type: "list",
        title: "Ce qu’une formule compte",
        items: [
          "**Événements clients ce mois-ci** : un concert compte une fois, la première fois qu’un devis ou un contrat arrive à son client. Le mois suit le fuseau horaire du groupe.",
          "**Admins** : combien de personnes gèrent le groupe.",
          "**Stockage** : les fichiers du groupe. Les notes et les fichiers personnels des membres ne comptent jamais.",
          "L’historique dans les graphiques des **Statistiques**.",
          "Le clic séparé de la bande, d’un côté : avec Pro.",
          "La marque « Fait avec BandWith » sur les PDF des devis et des setlists.",
          "Combien de groupes Free une même personne gère comme admin.",
        ],
      },
      {
        type: "list",
        title: "Jamais limité, quelle que soit la formule",
        items: [
          "Les morceaux, les setlists, l’écran du morceau et la régie, avec la bande telle quelle.",
          "Les setlists gardées sur l’appareil pour jouer sans réseau.",
          "Les membres et les remplaçants.",
          "Les répétitions, les sondages, la discussion, les listes de tâches et le matériel.",
          "Les cachets, les paiements aux musiciens, la vue d’ensemble de l’argent, les exports et les documents de fin d’année.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Voit la formule, ce que le groupe utilise, et choisit ou change la formule. Un seul admin paie ; les autres admins ne paient jamais." },
          { role: "member", text: "Voit en quelle formule est le groupe. Les membres ne paient jamais et ne voient jamais les prix : un message sur la formule leur dit de demander à un admin du groupe." },
        ],
      },
      { type: "note", tone: "tip", text: "Revenir en Free ne supprime jamais rien. Ce qui dépasse une limite de Free reste, lisible et utilisable ; seuls les nouveaux éléments au-delà de la limite attendent qu’il y ait de la place." },
    ],
  },
  {
    id: "plan-screen",
    title: "Voir la formule de ton groupe",
    summary: "La ligne **Formule** de la page Groupe montre aux admins la formule du groupe ; touche-la pour voir ce que le groupe utilise et ce que tu peux faire ensuite. Les membres la voient sur une ligne.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["formule", "forfait", "réglages", "utilisation", "jauge", "stockage utilisé", "événements clients", "admins", "abonnement"],
    related: ["plans-overview", "plan-limits", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Ouvre **Groupe** (le dernier onglet). Les admins voient la ligne **Formule** dans **Le groupe** › **Les admins seulement**, avec la formule du groupe où ils se trouvent. Les membres y voient une ligne : la formule du groupe, et que c’est l’admin qui la gère.",
          "Touche la ligne **Formule**. Pour un groupe en Free, la ligne affiche aussi **Passer à Pro**.",
        ],
      },
      { type: "shot", id: "plans-screen", caption: "La formule pour un admin en Free : l’essai, le paiement et ce que le groupe utilise." },
      {
        type: "list",
        title: "Ce que l’écran montre",
        items: [
          "Le nom du groupe, la formule (**Free**, **Pro** ou **Bandleader**) et une ligne à son sujet : les jours d’essai qui restent, jusqu’à quand dure une formule offerte par BandWith, ou qui paie.",
          "Pour les admins, **Ce que ton groupe utilise** : **Événements clients ce mois-ci**, **Admins** et **Stockage**, chacun avec une jauge. Une jauge devient rouge quand le groupe dépasse le chiffre.",
          "Quand le groupe peut essayer Pro : **Essayer Pro gratuitement pendant … jours** ([[pro-trial]]).",
          "Quand une formule peut être choisie ici : **Choisir Pro pour ce groupe** et, pour un admin de deux groupes ou plus, **Choisir Bandleader** ([[choose-a-plan]]).",
          "Pour un admin de deux groupes ou plus : la carte **Bandleader** ([[bandleader-plan]]).",
          "Pour un groupe fondateur : la carte **Groupe fondateur** ([[founding-band]]).",
          "Pour la personne qui paie, admin ou non : **Gérer le paiement** ou **Gérer l’abonnement**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Tout ce qui précède." },
          { role: "member", text: "Le nom de la formule et « Ton groupe est en … L’admin s’occupe de la formule : tu ne paies jamais pour le groupe. » Ni jauges, ni prix, ni boutons. Un membre qui paie pour le groupe lit « Payé par toi. » et a **Gérer le paiement** ou **Gérer l’abonnement**." },
        ],
      },
      { type: "p", text: "La page **Groupe** a aussi la ligne **Formule**. Avant le début des formules, les admins voient aussi sur l’accueil une carte avec le jour où elles commencent. Touche-la pour ouvrir la formule, ou touche la croix pour la masquer." },
    ],
  },
  {
    id: "plan-limits",
    title: "Quand le groupe atteint une limite",
    summary: "Ce qui se passe quand un groupe en Free n’a plus de place pour un nouvel événement client, un admin, un fichier ou un groupe.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["limite", "plus de place", "pas de place", "stockage plein", "événement client", "nommer admin", "passer à pro", "message sur la formule", "historique des statistiques"],
    related: ["plans-overview", "plan-screen", "pro-trial", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Quand une action demande plus de place que la formule n’en a, une feuille intitulée **Ta formule** dit ce qui est plein. Rien de ce qui est déjà là n’est touché, et ce que tu étais en train d’écrire reste enregistré.",
      },
      { type: "shot", id: "plans-limit", caption: "La feuille de limite pour un admin, quand l’événement client du mois est déjà utilisé." },
      {
        type: "table",
        head: ["Ce qui est plein", "Ce qui se passe"],
        rows: [
          ["Événements clients ce mois-ci", "**Pas de place pour un nouvel événement client ce mois-ci**. Le devis ou le contrat reste en brouillon. Les révisions, les renvois et les documents suivants du même concert ne comptent jamais une deuxième fois."],
          ["Stockage", "**Le stockage du groupe est plein**. Les fichiers déjà là restent lisibles, écoutables et téléchargeables ; un nouvel envoi attend qu’il y ait de la place."],
          ["Admins", "**Plus de place pour un autre admin**. Dans **Membres**, **Nommer admin** est grisé, avec le nombre d’admins que la formule permet."],
          ["Groupes Free que tu gères", "Un compte gère comme admin un nombre limité de groupes Free. Pour en gérer un de plus, passe l’un des tiens en Pro, ou laisse quelqu’un d’autre le créer et t’inviter."],
          ["Historique des graphiques", "Les **Statistiques** montrent les derniers jours compris dans la formule, avec une ligne qui le dit. Les exports et la vue d’ensemble de l’argent ne sont jamais coupés."],
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "La feuille a **Voir ta formule** et **Pas maintenant**, et **Essayer Pro** quand le groupe peut essayer Pro." },
          { role: "member", text: "La feuille nomme l’admin, par exemple « Alex Kim, l’admin, s’occupe de la formule. », avec un bouton pour lui écrire, et **Fermer**." },
        ],
      },
      { type: "note", tone: "tip", text: "La feuille ne s’ouvre jamais pendant que tu joues ni par-dessus la régie. Un compteur qui se renouvelle chaque mois repart le premier jour du mois du groupe." },
    ],
  },
  {
    id: "pro-trial",
    title: "Essayer Pro gratuitement",
    summary: "Démarre un essai Pro pour ton groupe : sans carte, une fois par compte.",
    roles: ["admin"],
    kind: "task",
    keywords: ["essai", "essai gratuit", "essayer pro", "sans carte", "fin de l’essai pro"],
    related: ["plans-overview", "plan-screen", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Ouvre **Groupe** (le dernier onglet) et touche **Formule** sous **Les admins seulement**.",
          "Sous **Essayer Pro gratuitement pendant … jours**, touche **Essayer Pro**. Le groupe passe aussitôt en Pro.",
        ],
      },
      { type: "p", text: "Une feuille de limite propose aussi l’essai : touche-y **Essayer Pro**." },
      {
        type: "list",
        items: [
          "Aucune carte n’est demandée, et rien n’est débité à la fin de l’essai.",
          "Chaque compte peut démarrer un seul essai. Un groupe qui a déjà eu une formule n’a pas d’essai.",
          "La dernière semaine, une carte sur l’accueil dit quand l’essai se termine (la toucher ouvre la formule), et une note arrive dans tes alertes 7 jours et 1 jour avant.",
          "Quand il se termine, le groupe repasse en Free : rien n’est supprimé. Pour garder Pro, choisis-le avant la fin ([[choose-a-plan]]).",
        ],
      },
    ],
  },
  {
    id: "choose-a-plan",
    title: "Choisir Pro ou Bandleader",
    summary: "Paie une formule sur le web ou dans les apps pour téléphone et tablette, change-la ou résilie-la.",
    roles: ["admin"],
    kind: "task",
    keywords: ["acheter", "payer", "s’abonner", "passer à pro", "mensuel", "annuel", "par an", "résilier", "annuler", "gérer le paiement", "gérer l’abonnement", "restaurer les achats", "facture", "reçu"],
    related: ["plans-overview", "plan-screen", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "steps",
        items: [
          "Dans le groupe qui a besoin de la formule, ouvre **Groupe** (le dernier onglet) et touche **Formule** sous **Les admins seulement** (en Free, on y lit **Passer à Pro**).",
          "Sous **Choisir Pro pour ce groupe** (ou **Choisir Bandleader**), touche le bouton mensuel ou annuel. Chacun affiche son prix ; sur le web, l’annuel indique aussi l’économie. Les éventuelles taxes s’affichent avant de payer. Pendant le chargement du prix, les boutons indiquent **Mensuel** et **Annuel**.",
          "Paie dans la fenêtre qui s’ouvre. Le prix et les taxes éventuelles s’y affichent avant de payer.",
          "De retour dans l’app, **Paiement reçu, ta formule est en cours d’activation** reste affiché jusqu’à l’arrivée de la formule, en général en quelques instants. En attendant, il n’y a rien à acheter et tu peux quitter la page.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["web"], text: "Le paiement se fait sur une page de paiement sécurisée dans le navigateur. Les reçus arrivent par e-mail." },
          { devices: ["phone", "tablet"], text: "Le paiement passe par ton compte App Store ou Google Play. Sous les boutons : quand la formule se renouvelle, **Conditions d’utilisation**, **Politique de confidentialité** et **Restaurer les achats** (pour une formule achetée sur un autre appareil avec le même compte du store)." },
        ],
      },
      {
        type: "list",
        title: "Changer ou résilier",
        items: [
          "La personne qui paie voit **Gérer le paiement** (formules payées sur le web) ou **Gérer l’abonnement** (formules payées dans un store). C’est là que tu changes de carte, passes du mensuel à l’annuel ou l’inverse, ou résilies.",
          "De Pro à Bandleader : dans l’App Store, ça commence aussitôt. Sur le web et dans Google Play, résilie d’abord Pro, puis choisis Bandleader : il couvre le groupe quand Pro se termine.",
          "Dans un store, un passage à la formule inférieure ou un changement entre mensuel et annuel commence au prochain renouvellement ; le store dit quand.",
          "Une formule résiliée dure jusqu’à la fin de la période payée. Ensuite le groupe est en Free : rien n’est supprimé.",
          "Quand un paiement ne passe pas, la personne qui paie le voit en haut de l’accueil et dans **Formule**, avec le dernier jour pour mettre la carte à jour. Le groupe garde sa formule jusqu’à ce jour. Choisis **Mettre la carte à jour** : il n’y a rien à racheter.",
          "Quand deux admins paient pour le même groupe, chacun lit dans **Formule** et dans ses alertes quelle formule est utilisée. Une seule suffit au groupe : il faut résilier l’autre.",
        ],
      },
      { type: "note", tone: "privacy", text: "Un seul admin paie pour le groupe. Les autres admins et les membres ne paient jamais, et les membres ne voient jamais les prix." },
    ],
  },
  {
    id: "bandleader-plan",
    title: "Bandleader : Pro sur tous les groupes que tu gères",
    summary: "Une seule formule pour la personne qui gère deux groupes ou plus, et comment elle les couvre.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["bandleader", "plusieurs groupes", "deux groupes", "un seul paiement", "groupes que tu gères"],
    related: ["plans-overview", "choose-a-plan", "several-bands"],
    body: [
      {
        type: "p",
        text: "**Bandleader** n’est proposé qu’à un admin de deux groupes ou plus. Il donne Pro aux groupes que tu gères comme admin, jusqu’à un certain nombre de groupes, en un seul paiement. Chaque groupe reste séparé : son nom, ses morceaux, ses documents, ses admins et son stockage.",
      },
      { type: "shot", id: "plans-bandleader", caption: "La carte Bandleader pour un admin de deux groupes." },
      {
        type: "list",
        title: "La carte Bandleader dans Formule",
        items: [
          "Une ligne qui compare avec ce dont tu as besoin : quand un seul groupe a besoin de Pro, elle dit que Pro sur ce groupe coûte moins cher.",
          "**Groupes que tu gères** : chaque groupe avec une ligne, par exemple **Couvert par ton offre Bandleader.**, **En Free, à une limite de Free.**, ou **En Pro, payé par un autre admin.** avec le jour où il pourra rejoindre.",
        ],
      },
      {
        type: "list",
        title: "Comment les groupes entrent et sortent",
        items: [
          "Un groupe en Pro que tu paies sur l’App Store rejoint Bandleader tout de suite, avec le temps non utilisé crédité par Apple. Un Pro payé sur le web ou sur Google Play s’annule d’abord, et son groupe rejoint Bandleader quand il se termine. Un groupe en Pro payé par un autre admin ne le rejoint que lorsque cette formule se termine : personne ne paie deux fois et rien n’est résilié à la place de quelqu’un d’autre.",
          "Un groupe dont le Pro est offert par BandWith le garde et n’occupe pas de place.",
          "Quand tu cesses d’être admin d’un groupe couvert, il reste couvert jusqu’à la fin de la période payée, puis repasse en Free.",
          "Quand tu reviens à Pro, un des groupes que tu gères garde Pro et les autres repassent en Free au moment où le changement commence. Rien n’est supprimé.",
          "Les autres admins des groupes ne paient jamais.",
        ],
      },
    ],
  },
  {
    id: "founding-band",
    title: "Les groupes fondateurs",
    summary: "Les groupes qui ont créé une répétition ou un concert avant le début des formules ont Pro pendant un temps et gardent un prix plus bas.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["fondateur", "groupe fondateur", "bêta", "premiers groupes", "réduction", "prix fondateur"],
    related: ["plans-overview", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Un groupe qui a créé au moins une répétition ou un concert avant le début des formules est un groupe fondateur. Dès ce jour, il est en Pro gratuitement pendant quelques mois, et ses admins voient la carte **Groupe fondateur** dans **Formule**, avec la date de fin.",
      },
      {
        type: "list",
        items: [
          "Choisis Pro ou Bandleader avant cette date et le prix fondateur reste tant que la formule reste active.",
          "Tu peux t’abonner à tout moment pendant ces mois gratuits. Le premier paiement a lieu le jour où tu t’abonnes, et les mois gratuits s’arrêtent alors. Si la formule s’arrête avant eux, le groupe retrouve ses mois gratuits jusqu’à leur date.",
          "Passer du mensuel à l’annuel, ou l’inverse, le conserve. Un paiement régularisé à temps le conserve aussi.",
          "Revenir en Free y met fin.",
          "L’admin d’un groupe fondateur a aussi le prix fondateur sur Bandleader.",
        ],
      },
    ],
  },
];
