import type { AreaText } from '../../types';

export const scoresTexts: AreaText['articles'] = [
  {
    id: "read-a-digital-score",
    title: "Leer tu parte de una partitura digital",
    summary: "Abre una canción con partitura digital y ve tu parte; mientras tocas se ilumina el compás que suena.",
    roles: ["admin","member","deputy"],
    kind: "task",
    keywords: ["partitura","notas","partes","MusicXML","mi parte","leer música"],
    related: ["read-a-song","follow-the-tempo","offline-mode"],
    body: [
      { type: "steps", items: [
        "Abre una canción que tenga una partitura digital. Si tienes una parte, la lees en **Partitura**.",
        "Si la app pregunta **¿Qué parte tocas?**, elige la tuya.",
        "Toca el nombre de la parte para abrir otra o, si hay más de una, la **Partitura completa**.",
      ] },
      { type: "list", title: "Seguir a la banda", items: [
        "También en la página de la canción tu parte se mueve con la canción, cuando tocas **Reproducir**.",
        "En tu parte, **Mi lápiz** escribe en una nota o en todo el compás. Una marca en una nota se queda en esa parte; una en un compás se ve en el cuadro y en todas las partes. Consulta [[my-pencil]].",
        "Una tablatura en otro tono también se mueve: los trastes se eligen de nuevo para una mano, y una nota que las cuerdas no pueden tocar muestra “?”.",
        "Mientras tocas, cuando se sigue la canción (consulta [[follow-the-tempo]]), el compás que suena se ilumina en tu parte. En un silencio largo ves la cuenta de compases.",
        "Si los compases de la partitura no son los que sigue la canción, la partitura no se mueve.",
        "Sin señal: con **Descarga automática** activada, las apps de móvil y tablet guardan las partituras de las setlists de tu banda. Prepara el concierto mientras tienes internet y tu parte se abre en la sala. Con **Solo con Wi-Fi** activado esperan al Wi-Fi. En la web, abre la partitura una vez con conexión.",
        "**Banda** › **Tú y ajustes** › **Ajustes** › **Sin conexión y sincronía** muestra el espacio que ocupan las partituras en este dispositivo.",
      ] },
    ],
  },
  {
    id: "add-a-digital-score",
    title: "Añadir una partitura digital a una canción",
    summary: "Elige un archivo MusicXML, revisa quién toca qué y reparte las partes.",
    roles: ["admin"],
    kind: "task",
    keywords: ["añadir partitura","importar partitura","MusicXML","mxl","MuseScore","Sibelius","Finale","Dorico","partes","arreglista"],
    related: ["read-a-digital-score","song-menu-actions","edit-or-delete-a-song"],
    body: [
      { type: "steps", items: [
        "Abre la canción y, en **Archivos**, toca **Añadir una partitura digital**.",
        "Toca **Elegir un archivo** y escoge un archivo MusicXML (.musicxml o .mxl). MuseScore, Sibelius, Finale y Dorico pueden exportarlo. Sus archivos propios (.mscz, .sib) no sirven.",
        "Revisa quién toca qué. La app lo rellena con el instrumento de cada miembro y puedes cambiarlo. Varias personas pueden compartir una parte.",
        "Toca **Repartir las partes**. Quien recibe una parte recibe una notificación.",
      ] },
      { type: "list", title: "Después", items: [
        "En **Archivos**, **Partes** cambia quién toca qué.",
        "**Reemplazar el archivo** pone una versión corregida. Cada uno conserva la parte que sigue en ella.",
        "**Quitar la partitura** la quita a toda la banda. La canción se queda.",
        "¿Solo un PDF? Añádelo con **Añadir un archivo**. No se divide en partes, pero sus páginas pueden seguir la canción si también tiene su letra o su cuadro: consulta [[score-pages]].",
        "Un archivo puede pesar hasta 20 MB. Para añadirlo hace falta conexión.",
      ] },
    ],
  },
  {
    id: "lead-with-a-digital-score",
    title: "Llevar a todos a un compás de la partitura",
    summary: "Quien dirige a la banda puede llevar todas las partes a una letra o a un número de compás.",
    roles: ["admin","member"],
    kind: "task",
    keywords: ["salto","número de compás","letra","llevar a todos","dirigir","partitura"],
    related: ["read-a-digital-score","follow-the-tempo"],
    body: [
      { type: "steps", items: [
        "En la pantalla de la canción, abre tu parte de la partitura.",
        "Toca **Llevar a todos a…**.",
        "Elige una letra o escribe un **Número de compás** y toca el botón para ir: la parte de todos va allí.",
      ] },
      { type: "list", title: "Conviene saber", items: [
        "Solo quien dirige a la banda ve **Llevar a todos a…**.",
        "Funciona cuando la partitura sigue a la canción.",
      ] },
    ],
  },
];
