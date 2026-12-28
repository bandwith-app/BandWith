import type { AreaText } from '../../types';

/** The new Live (docs switch live-v2): the texts of ../../liveV2.ts, same ids and block order. */
export const liveV2Texts: AreaText['articles'] = [
  {
    id: "live-v2-screen",
    title: "La pantalla de la canción: franja, canción y botones",
    summary: "Qué hay en la pantalla de la canción: la franja de arriba, la canción, los botones de abajo, y cómo cambia en pantallas anchas.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["pantalla del live", "franja", "transporte", "anterior", "siguiente", "columna", "deck", "fin de la setlist", "sin conexión"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "**Live** (en un ensayo, **Ensayar**) abre la pantalla en la canción. Una franja arriba dice por dónde va la banda en la setlist, la canción ocupa el centro y abajo están los botones grandes. Todo lo demás está en **Opciones** (ver [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "La pantalla antes de la primera canción: la canción con sus filas de acordes, el tempo de la cuenta junto a la tonalidad, y Play." },
      {
        type: "list",
        title: "La franja de arriba",
        items: [
          "Arriba, en pequeño, quién guía: **Diriges tú** para el admin, **Siguiendo** y el nombre del líder para un miembro. Debajo, el lugar de la canción en la setlist y su título, por ejemplo 04/12 Superstition. Una canción saltada esta noche aparece tachada.",
          "Bajo el título, la tonalidad y los BPM, luego **Siguiente** y el título de la siguiente canción, o **Última canción**. Para el admin que dirige, los BPM son los de la cuenta, por ejemplo “Cuenta · 100 BPM”. Las canciones saltadas esta noche se quedan fuera, y cada canción conserva su número.",
          "Una barra fina con un tramo por cada sección de la canción. Mientras la banda toca, la sección que suena está encendida.",
          "Toca la franja para abrir la setlist. Mientras la lees sigues al líder.",
          "A la derecha hay dos botones redondos: **Opciones** y X (**Salir de Live**; en un ensayo, **Salir del ensayo**). En una pantalla muy estrecha solo está **Opciones**, con la salida dentro.",
          "Sin internet, una etiqueta dice **Desconectado**, **Sin conexión · banda por Bluetooth**, o “Sin conexión · contenido de …” con la hora en que las canciones se guardaron en el dispositivo.",
        ],
      },
      {
        type: "list",
        title: "Los botones de abajo",
        items: [
          "**Anterior** y **Siguiente** van a la canción anterior y a la siguiente. En una pantalla estrecha son solo flechas.",
          "El botón del centro cambia según el momento. Para el admin que dirige es **Play**. Mientras suena la canción dice **Sonando**; en un ensayo es **Pausa**, luego **Reanudar**. En una canción sin BPM dice **Diriges tú** (ver [[live-v2-lead-a-song]]).",
          "**Detener** tiene su propio sitio al lado, para el admin que dirige, y está apagado cuando no suena nada. Mantenlo pulsado para parar la canción para todos; durante la cuenta basta un toque.",
          "Para un miembro es **Siguiendo**, **Volver ya** o **Seguir** (ver [[live-v2-follow-the-leader]]).",
        ],
      },
      {
        type: "list",
        title: "Sobre la canción",
        items: [
          "**A continuación**, hacia el final de la canción (ver [[live-v2-up-next]]).",
          "Tus notas sobre la canción, cuando están activadas (ver [[my-notes-and-files]]).",
          "Cuando la última canción de la setlist ha terminado, **Fin de la setlist** y **Salir de Live** (**Salir del ensayo** en un ensayo).",
        ],
      },
      {
        type: "list",
        title: "Silencio mientras tocas",
        items: [
          "Mientras tocas, las notificaciones de BandWith no aparecen ni suenan: esperan en el Buzón con su número rojo, y una línea dice cuántas llegaron al cerrar la pantalla de la canción. Fuera de ella pasa lo mismo mientras suena una canción, un clic o una cuenta.",
          "En Android, toca **Permitir** junto a **Silencia llamadas y notificaciones mientras tocas**, una sola vez, y activa el acceso para BandWith. Desde entonces No molestar se activa cuando tocas y se desactiva después: las llamadas y las otras apps quedan en silencio. En Android 10 a 14, una app que dejas pasar en No molestar suena igual. En un teléfono más antiguo una llamada puede aparecer igual en la pantalla y, si tu propio No molestar ya está activado, es él quien decide quién puede sonar. Las alarmas siguen sonando. Tras tres horas sin un toque, sin una canción nueva y sin nada que suene, las llamadas vuelven a sonar hasta el próximo toque o canción.",
          "En iPhone y iPad una app no puede silenciar las llamadas. Toca **Cómo** junto a **Silencia las llamadas mientras tocas**: con esos pasos creas una vez un modo de concentración solo para BandWith, que se activa solo mientras BandWith está abierto. Deja desactivadas las Notificaciones importantes: si están activadas, los recordatorios y los envíos siguen sonando. Tu No molestar se queda como está.",
          "En un ordenador, activa tú No molestar: una página web no puede silenciar otros programas.",
          "La línea aparece antes de la primera canción, nunca sobre una que ya empezó. Si la cierras, la tienes en **Banda** › **Notificaciones**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Dirige. El botón del centro es **Play** (en un ensayo, luego **Pausa**), con **Detener** al lado, y pasar a otra canción mueve a toda la banda." },
          { role: "member", text: "Sigue. El botón del centro es **Siguiendo**, y pasar a otra canción es un vistazo que vuelve solo a la canción del líder." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "La franja, la canción y los botones, como se describe arriba." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "En una pantalla ancha en horizontal y en un móvil de doble pantalla abierto como libro, una columna junto a la canción tiene el local, **Setlist** con todas las canciones (la actual resaltada, la siguiente con un contorno, **A continuación** y su entrada), el acorde que toca ahora y el siguiente en grande, por dónde va la banda (“Estrofa 1 · Compás 7”) y un mapa de las secciones. Toca una canción de la columna para ir a ella. Una fila de título sobre la canción dice **Diriges tú**, **Siguiendo**, **Mirando** o **Por tu cuenta**. **Opciones** pasa al final de la fila de abajo.",
          },
          {
            devices: ["tablet"],
            text: "En una tablet en vertical, un deck sobre la canción tiene un punto por cada canción de la setlist, la fila de título, el acorde de ahora y el siguiente en grande, por dónde va la banda, las secciones con su nombre y la entrada de la canción siguiente. La letra va en dos columnas cuando la pantalla es lo bastante ancha.",
          },
          {
            devices: ["duoLaptop"],
            text: "La canción está en la mitad vertical. La mitad plana tiene el acorde de ahora y el siguiente, por dónde va la banda, el mapa de las secciones, la entrada de la canción siguiente y los botones.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-options",
    title: "Opciones en la pantalla de la canción: vistas, tamaño del texto y herramientas",
    summary: "Todo lo que hay en la hoja Opciones de la pantalla de la canción, fila por fila.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["opciones", "acordes grandes", "tamaño del texto", "transponer", "resaltado en movimiento", "siguiente acorde", "conexión", "pantalla completa", "salir del directo"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-arrangement"],
    body: [
      {
        type: "p",
        text: "Toca **Opciones** en la franja, o al final de la fila de abajo en una pantalla ancha. La hoja tiene todo lo que no necesitas en cada compás. Una fila aparece solo cuando tiene que ver con la canción y contigo.",
      },
      {
        type: "table",
        head: ["Fila", "Qué hace"],
        rows: [
          ["**Detener la canción para todos**", "Aparece mientras suena una canción o la cuenta, para quien dirige: la para con un toque, si te cuesta mantener pulsado **Detener**."],
          [
            "**Letra**, **Letra y acordes**, **Cuadro de acordes**, **Acordes grandes**",
            "La vista de la canción. Solo se ofrecen las vistas que esta canción tiene. **Acordes grandes** muestra el acorde que toca ahora y el siguiente en letra muy grande en lugar de la canción. Se ofrece en una canción con acordes y BPM, y la elección se guarda en este dispositivo.",
          ],
          ["**Tamaño del texto**", "− y + hacen el texto de la canción más pequeño o más grande."],
          ["**Mi tonalidad**", "− y + bajan o suben los acordes un semitono, solo para ti. Aparece cuando la canción tiene acordes."],
          ["**Arreglo**", "Solo admins: el orden en que se tocan las secciones de la canción (ver [[live-v2-arrangement]])."],
          ["**Resaltado en movimiento**", "Activado, el acorde que toca ahora se enciende mientras la banda toca. Desactivado, lo oculta en este dispositivo (ver [[live-v2-chords-on-the-beat]])."],
          ["**Mostrar el siguiente acorde**", "**No**, **½ tiempo** o **1 tiempo**: con cuánta antelación se marca el contorno del siguiente acorde, en este dispositivo."],
          ["**Acordes simplificados**", "Activada, los acordes de paso (un tiempo o menos) desaparecen del cuadro de acordes y de la letra en este dispositivo; el acorde anterior sigue sonando. Empieza desactivada."],
          ["**Conexión**", "**Internet** y **Bluetooth**: un punto encendido significa que ese enlace con la banda funciona ahora."],
          ["**Para ensayos**", "**Luz del pulso** inicia o detiene la luz del pulso. **Cuenta** abre las opciones de la cuenta (ver [[stage-click]] y [[count-in]])."],
          ["**Mientras suena la canción**", "**Repetir** y **Tap tempo** del líder, que se muestran mientras la banda toca la canción (ver [[live-v2-lead-a-song]])."],
          ["Tus notas", "El interruptor y los botones de tus notas sobre esta canción (ver [[my-notes-and-files]])."],
          ["**Cabina: audio desde aquí**", "Los admins, y el miembro elegido como cabina para el evento: hace que este dispositivo sea el que reproduce el audio de las canciones (ver [[stage-manager]]). Cuando reproduce, sus controles vuelven a la pantalla."],
          ["**Pantalla completa**", "Da a la canción toda la pantalla. La franja y los botones se quedan."],
          ["**Salir de Live**", "Cierra la pantalla de la canción. En un ensayo la fila dice **Salir del ensayo**."],
        ],
      },
    ],
  },
  {
    id: "live-v2-lead-a-song",
    title: "Dirigir una canción: Play, sincronizar aquí y tap tempo",
    summary: "Como admin que dirige, da la cuenta a la banda con un solo botón, lleva a todos a un punto de la canción y marca el tempo con toques.",
    roles: ["admin"],
    kind: "task",
    keywords: ["play", "cuenta", "detener", "primer acorde", "sincronizar aquí", "pulsación larga", "tap tempo", "repetir", "soltar", "seguir", "pista de acompañamiento", "pista + banda"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-step-songs", "count-in", "song-live-settings"],
    body: [
      {
        type: "p",
        text: "Como admin que dirige, empiezas cada canción con un solo botón. La banda recibe la cuenta y luego cada teléfono sigue la canción desde el compás 1.",
      },
      {
        type: "steps",
        title: "Empezar una canción",
        items: [
          "Ve a la canción con **Siguiente**, **Anterior** o desde la setlist.",
          "Toca **Play**. Bajo el título de la canción lees el tempo de la cuenta, por ejemplo “Cuenta · 100 BPM”.",
          "Mira la cuenta: corre en todos los teléfonos. En su último tiempo la pantalla muestra **Primer acorde** con el acorde con el que empezar.",
          "Toca: la canción empieza en el compás 1 para todos. Para pararla para toda la banda, mantén pulsado **Detener**, junto al botón del centro: un toque por error no corta la canción. Durante la cuenta basta un toque. En un ensayo el botón del centro es **Pausa**, luego **Reanudar** desde ese compás o **Desde el principio** (ver [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** está en toda canción con BPM, también con pista de acompañamiento o mientras la cabina reproduce el audio. El archivo de la cabina empieza alineado con el compás 1 de la banda, y en el centro lees **Pista + banda** mientras suena esa pista.",
          "Una canción sin BPM no puede llevar cuenta: el botón dice **Diriges tú** y la banda te sigue igualmente de canción en canción. Para añadir el BPM ver [[song-live-settings]].",
          "Cómo cuenta la banda se elige en las opciones de la cuenta (ver [[count-in]]).",
        ],
      },
      {
        type: "steps",
        title: "Llevar a la banda a un punto de la canción",
        items: [
          "Mientras la banda toca la canción, mantén pulsado un compás, una línea o una sección.",
          "Comprueba el lugar: queda marcado, y una tarjeta pregunta **¿Sincronizar la banda aquí?**",
          "Toca **Sincronizar la banda aquí**. Todos saltan a ese punto, en el tiempo más cercano. **Cancelar** deja a la banda donde está.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un toque normal en la canción no mueve a nadie, así que un toque por error no puede mover a la banda. La tarjeta se va sola a los 8 segundos sin respuesta.",
      },
      {
        type: "steps",
        title: "Marcar el tempo con toques",
        items: [
          "Mientras la banda toca la canción, abre **Opciones**.",
          "En **Mientras suena la canción**, toca **Tap tempo** cuatro veces, regular y a tiempo. Tras el primer toque el botón cuenta hacia atrás: **3 toques más**.",
          "Lee el nuevo BPM en el botón tras el cuarto toque. Las pantallas de la banda lo siguen y nadie pierde su sitio en la canción.",
        ],
      },
      {
        type: "list",
        title: "Repetir una sección o esperar",
        items: [
          "**Repetir**, junto a **Tap tempo**, repite la sección que suena (un vamp, un solo) hasta que tocas **Soltar**. Mientras se repite, **Soltar** está también sobre la canción.",
          "En un calderón la canción te espera: toca **Seguir** sobre la canción.",
          "Con un pedal, mientras la banda toca la canción, una pulsación lleva a todos a la sección siguiente o a la anterior, a tiempo.",
        ],
      },
    ],
  },
  {
    id: "live-v2-follow-the-leader",
    title: "Seguir al líder, mirar más adelante y volver",
    summary: "Como miembro, sigue la canción y la posición del líder, mira otra canción un momento, o quédate por tu cuenta.",
    roles: ["member"],
    kind: "task",
    keywords: ["seguir", "siguiendo", "vistazo", "mirando", "volver ya", "me quedo aquí", "por tu cuenta", "volver al directo"],
    related: ["live-v2-screen", "live-v2-step-songs", "live-v2-chords-on-the-beat", "stage-bluetooth-sync"],
    body: [
      {
        type: "p",
        text: "Al abrir la pantalla de la canción sigues al líder. ¿Aún no hay nadie? En el centro pone **Esperando al líder** y mueves tu pantalla tú. Cuando entra, la canción de tu pantalla cambia cuando se mueve el líder, y mientras la banda toca el resaltado sigue la música. Un interruptor vale para las dos cosas: el botón del centro, **Siguiendo**. Si tu dispositivo se queda sin señal pone **Sin señal**, y vuelve a seguir solo cuando la señal vuelve.",
      },
      {
        type: "steps",
        title: "Mirar otra canción",
        items: [
          "Toca **Siguiente** o **Anterior**, desliza la canción de lado, o toca la franja y elige una canción de la setlist.",
          "Mira la franja: dice **Mirando** y un aro hace la cuenta atrás. El botón del centro dice **Volver ya**, con los segundos que quedan debajo.",
          "Espera: a los 8 segundos tu pantalla vuelve a la canción del líder, en el punto por el que va la banda. Cada toque reinicia los 8 segundos.",
          "Toca **Volver ya** para volver enseguida.",
        ],
      },
      {
        type: "steps",
        title: "Quedarte por tu cuenta",
        items: [
          "Toca **Me quedo aquí** en la franja mientras miras otra canción. La franja dice **Por tu cuenta** y nada mueve tu pantalla.",
          "Toca **Seguir** para volver con la banda.",
        ],
      },
      {
        type: "list",
        items: [
          "Tocar **Siguiendo** también te deja por tu cuenta, en cualquier momento.",
          "Mirar otra canción solo cambia tu pantalla. El líder y el resto de la banda no lo ven.",
          "Bajo **Siguiendo** lees **Pista + banda** mientras suena la pista de acompañamiento de la canción.",
          "Sin internet sigues por Bluetooth cuando el teléfono del líder está cerca (ver [[stage-bluetooth-sync]]).",
        ],
      },
    ],
  },
  {
    id: "live-v2-chords-on-the-beat",
    title: "El acorde que toca ahora, encendido en su tiempo",
    summary: "Mientras la banda toca, el acorde que toca ahora se enciende en su tiempo y el siguiente se marca un poco antes.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["sincronía de acordes", "resaltado", "resaltado en movimiento", "siguiente acorde", "medio tiempo", "acordes grandes", "ahora", "siguiente"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader"],
    body: [
      {
        type: "p",
        text: "Mientras la banda toca una canción, el acorde que toca ahora se enciende en su tiempo, en el cuadro de acordes y en los acordes sobre la letra. El compás en el que está mantiene un resaltado suave. La línea que se está cantando se tiñe, con una barra fina a lo largo de su borde izquierdo, para que encuentres tu sitio de un vistazo. Nada en la pantalla se mueve ni cambia de tamaño.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "G encendido en su tiempo en la fila de acordes de la estrofa, la fila suavemente encendida y la línea que se canta teñida, con la barra en el borde." },
      {
        type: "list",
        items: [
          "Los acordes escritos como una fila al principio de una sección, por ejemplo ♪ [Am] [F] [C] [G], son la progresión de esa sección: se repiten compás a compás bajo las líneas cantadas, y la fila queda iluminada suavemente mientras suena. Las barras (|) o un espacio más ancho marcan los compases; sin ellos, cada acorde es un compás.",
          "Una fila sin nada cantado después, como una intro o un solo, toca sus compases tantas veces como dice su “x2”, “(x3)” o “repeat”. Palabras como “to top” o “D.C.” se muestran, no se tocan.",
          "Una sección escrita sin acordes propios, como una segunda estrofa, toca la fila de la última sección del mismo tipo. Su acorde aparece en **Acordes grandes** y junto a la canción en pantallas anchas; en la otra sección no se ilumina nada.",
          "El siguiente acorde se marca con un contorno un poco antes, para que veas venir el cambio. Una repetición del acorde que suena no se marca.",
          "Elige la antelación en **Opciones**, en **Mostrar el siguiente acorde**: **No**, **½ tiempo** o **1 tiempo**. Empieza en **½ tiempo**.",
          "**Acordes simplificados** en **Opciones** oculta los acordes de paso, de un tiempo o menos, en el cuadro de acordes y en la letra en este dispositivo. El acorde anterior sigue siendo el que se toca. Empieza desactivada.",
          "**Resaltado en movimiento** en **Opciones** oculta el resaltado en este dispositivo. Empieza activado.",
          "Las dos elecciones se guardan en el dispositivo, no en tu cuenta.",
          "**Acordes grandes** en **Opciones** muestra solo el acorde de ahora y el siguiente, muy grandes.",
          "Hace falta una canción con acordes y BPM que el líder haya empezado con **Play** (ver [[live-v2-lead-a-song]]).",
        ],
      },
      {
        type: "devices",
        rows: [
          {
            devices: ["tablet", "web", "duoBook", "duoLaptop"],
            text: "El acorde de ahora y el siguiente se muestran también en grande junto a la canción, encima o debajo, con los tiempos que faltan para el cambio.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-step-songs",
    title: "Ir a otra canción: botones, deslizar, pedales y Deshacer",
    summary: "Cuatro formas de ir a la canción siguiente o a la anterior mientras tocas, y cómo el líder deshace un deslizamiento.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["deslizar", "pedal", "pasapáginas", "canción siguiente", "canción anterior", "deshacer", "flechas", "av pág"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Hay cuatro formas de ir a otra canción mientras tocas. Las canciones saltadas esta noche se pasan de largo.",
      },
      {
        type: "list",
        items: [
          "Toca **Siguiente** o **Anterior** abajo.",
          "Desliza la canción de lado: hacia la izquierda para la canción siguiente, hacia la derecha para la anterior.",
          "Pisa un pedal pasapáginas o pulsa una tecla: → y Av Pág van a la canción siguiente, ← y Re Pág a la anterior, en todas las vistas. En una partitura con las páginas quietas, primero pasan sus páginas.",
          "Toca la franja y elige una canción de la setlist.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Cada paso mueve a toda la banda. Tras deslizar, **Banda movida a … · Deshacer** se muestra 3 segundos: tócalo para devolver a la banda a la canción de antes. Mientras suena una canción, tu deslizamiento no cambia de canción: usa **Anterior**, **Siguiente** o la setlist. Si no suena nada, o en pausa, sí la cambia. Mientras la banda toca una canción, o la canción está en pausa, el pedal pasa en cambio de sección en sección (ver [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "Un paso es un vistazo a otra canción: tu pantalla vuelve sola a la canción del líder (ver [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un deslizamiento solo cuenta si es claramente lateral y no empieza en el borde de la pantalla, así que desplazar la letra no cambia de canción. En un cuadro más ancho que la pantalla, o en páginas ampliadas, el dedo hacia un lado las mueve y la canción se queda.",
      },
    ],
  },
  {
    id: "live-v2-up-next",
    title: "A continuación: la canción siguiente y quién la empieza",
    summary: "Hacia el final de una canción, una tarjeta muestra el tono, el BPM y la entrada de la canción siguiente, y te avisa cuando empiezas tú.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["a continuación", "entrada", "quién empieza", "empiezas tú", "primer acorde", "canción siguiente", "tono", "enlace"],
    related: ["live-v2-screen", "live-v2-lead-a-song", "live-v2-step-songs"],
    body: [
      {
        type: "p",
        text: "Mientras la banda toca una canción, en su última sección o en sus últimos 8 compases, una tarjeta sobre la canción dice **A continuación**. La franja ya nombra la canción siguiente; la tarjeta añade lo que necesitas para empezarla.",
      },
      {
        type: "list",
        items: [
          "El tono y el BPM de la canción siguiente.",
          "Su entrada, cuando la canción tiene una: quién empieza, cómo (cuenta, redoble de batería, un acorde, nota sola, pad, la pista o entrada libre), en qué acorde, durante cuántos compases y tiempos, y una nota breve. Por ejemplo “Empieza Sam: redoble de batería · en Em7 · 1 compás”.",
          "Cuando la entrada te nombra a ti, por tu cuenta o por el instrumento que tocas, la tarjeta se rellena con el color de resaltado y dice **Empiezas tú**.",
          "La setlist de un concierto puede llevar su propia entrada para una canción. Gana a la de la canción, detalle por detalle.",
          "En el último tiempo de la cuenta, **Primer acorde** muestra el acorde de la entrada, o si no el primer acorde de la canción.",
          "Las canciones saltadas esta noche no cuentan: la tarjeta habla de la próxima canción que tocará la banda.",
          "La última canción no tiene tarjeta. Cuando ha terminado, la pantalla dice **Fin de la setlist**.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["tablet", "web", "duoBook"], text: "En horizontal, la entrada está también bajo la canción siguiente en la columna de la setlist." },
          { devices: ["tablet", "duoLaptop"], text: "En una tablet en vertical y en la mitad plana de un móvil de doble pantalla plegado como un portátil, la entrada de la canción siguiente está en el deck durante toda la canción: una tarjeta rellena **Empiezas tú** cuando te toca, una línea en los demás casos." },
        ],
      },
    ],
  },
  {
    id: "live-v2-arrangement",
    title: "Cambiar el orden en que se tocan las secciones de una canción",
    summary: "Como admin, fija el orden de las secciones de una canción solo para esta noche o para siempre, desde Opciones en la pantalla de la canción.",
    roles: ["admin"],
    kind: "task",
    keywords: ["arreglo", "orden de las secciones", "versión corta", "solo esta noche", "siempre", "repetir el estribillo", "saltar una estrofa", "como está escrito"],
    related: ["live-v2-options", "live-v2-lead-a-song", "lyrics-and-chords-format"],
    body: [
      {
        type: "p",
        text: "El arreglo de una canción es el orden en que la banda toca sus secciones: repetir el estribillo, quitar una estrofa, hacer una versión corta esta noche. El resaltado, los compases, las líneas y los acordes siguen ese orden en todos los teléfonos.",
      },
      {
        type: "steps",
        items: [
          "En la pantalla de la canción, ve a la canción y toca **Opciones**.",
          "Toca **Arreglo**. La fila muestra el orden que se toca ahora.",
          "En **Orden**, sube o baja una sección con las flechas, o quítala con ×.",
          "En **Añadir una sección**, toca el nombre de una sección para añadirla al final del orden. Tócalo otra vez para tocarla una vez más.",
          "En **Guardar para**, elige **Solo esta noche** (la setlist de este concierto) o **Siempre** (la canción misma).",
          "Toca **Guardar**.",
        ],
      },
      {
        type: "list",
        items: [
          "**Como está escrito** devuelve el orden a la canción tal como está escrita. Toca **Guardar** para dejarlo así.",
          "El orden de esta noche gana al de la canción, entero. La hoja dice cuál está en uso: “Esta noche tiene su propio orden.” o “La canción tiene su propio orden.”",
          "La fila está en una canción con al menos dos secciones.",
          "Una canción que se toca con pista de acompañamiento mantiene el orden de la grabación: la fila dice **Como la grabación** y la hoja no tiene nada que cambiar.",
          "En un ensayo no hay **Solo esta noche**: el orden se guarda en la canción.",
          "El dispositivo de la cabina no reproduce ningún archivo de audio en una canción con su propio orden.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Si la grabación de la canción está recortada y sus secciones están marcadas (ver [[live-v2-track-sections]]), las pantallas de la banda siguen esas secciones y el dispositivo del regidor sigue reproduciendo el archivo. Un orden propio, o **Como está escrito**, gana sobre ellas: entonces no suena ningún archivo.",
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Fija el orden desde **Opciones**." },
          { role: "member", text: "Sigue el orden en la pantalla. En **Opciones** no hay fila **Arreglo**." },
        ],
      },
    ],
  },
  {
    id: "live-v2-tempo-map",
    title: "Encontrar el tempo de una grabación, su compás 1 y sus cambios",
    summary: "Como admin, deja que la app escuche la grabación de la canción: encuentra los BPM, dónde está el compás 1 y dónde cambia el tempo, para que cada pantalla la siga compás a compás.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mapa de tempo", "cambio de tempo", "pista de acompañamiento", "secuencia", "pista de clic", "clic", "midi", "daw", "compás 1", "primer tiempo fuerte", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Si la canción tiene una grabación, la app puede escucharla y encontrar los BPM, el compás 1 y cada vez que acelera o frena. El resaltado, los acordes, la luz de tiempo y la cuenta de entrada siguen después la grabación compás a compás en cada teléfono.",
      },
      {
        type: "steps",
        title: "Encontrar el tempo",
        items: [
          "Abre la página de la canción y toca **Editar tema**. En **Detalles**, abre **Tempo y pista**.",
          "Toca **Encontrar el tempo**. La app escucha en tu dispositivo, también un archivo recién elegido: tarda unos segundos, más si la canción es larga.",
          "Toca **Escuchar**: la grabación suena con un clic. ¿Los clics no caen en el pulso? Toca **Mitad** o **Doble**, o marca el pulso en **Tap**.",
          "Cuando una grabación se puede contar de más de una manera, o la canción ya tiene un tempo, la app muestra entre qué elegir, tres como mucho, cada uno con su botón para oírlo. **Usar** toma uno, **Conservar** deja lo que tiene la canción: antes de eso no cambia nada.",
          "Toca **Guardar** arriba: todo se guarda con la canción.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un enlace de YouTube, Spotify u otro no se puede escuchar. Añade la grabación como archivo en **Detalles**, o usa **Tap**.",
      },
      {
        type: "steps",
        title: "Fijar el compás 1",
        items: [
          "En **Dónde empieza la canción** ves la grabación con un 1 encima. Es el compás 1: donde termina la cuenta y desde donde se cuenta la música.",
          "Arrastra el 1, o muévelo de tiempo en tiempo con − y +.",
          "Toca **Escuchar el compás 1** para oírlo con el clic. Mientras suena también puedes tocar **Este es el 1** justo ahí.",
        ],
      },
      {
        type: "list",
        title: "Cambios de tempo",
        items: [
          "En **Cambios de tempo** cada línea dice desde cuándo y a qué velocidad. **Escuchar el cambio** hace sonar el primero con el clic.",
          "El lápiz corrige una línea, la papelera la quita, **Añadir un cambio** añade una. La app sigue la canción, pero puede no oír un final que solo frena en los últimos tiempos: añade ese cambio a mano.",
          "¿La grabación se hizo con clic? **Pista de clic** lee el clic solo y **Archivo MIDI** un archivo MIDI estándar con el tempo: los dos son exactos. Expórtalos desde el mismo inicio que la grabación.",
        ],
      },
      {
        type: "list",
        title: "Conviene saber",
        items: [
          "El tempo de la grabación, su compás 1 y sus cambios son de ese archivo. Si cambias la grabación de la canción no se usan para la nueva: encuéntralos otra vez.",
          "¿Los BPM de la canción no son los de la grabación? La app lo dice, y la letra sigue la grabación. Elige cuál de los dos usar.",
          "La cuenta de entrada usa el tempo del compás 1. Si la grabación ya cuenta sola, la app lo dice en **Cuenta**: **Usar esa cuenta** no pone más clics encima.",
          "Una canción sin cambios de tempo suena a un solo BPM. Una sección con un tempo en el nombre, por ejemplo “Bridge = 92”, suena a 92.",
          "Los cambios de tempo no se usan en una canción con su propio orden de secciones (ver [[live-v2-arrangement]]). Con las partes de la canción marcadas en una grabación recortada, sí (ver [[live-v2-track-sections]]).",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Tempo y pista con el tempo encontrado en la grabación: los BPM, el compás 1 y dónde cambia." },
      {
        type: "note",
        tone: "privacy",
        text: "La grabación se escucha en tu dispositivo. La pista de clic y el archivo MIDI que eliges también se leen ahí, y no se suben.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Lista para tocar: lo que una canción necesita antes del concierto",
    summary: "En una canción y en una setlist, mira lo que necesitan las pantallas de la banda para seguir cada canción y, como admin, cómo arreglarlo.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["lista para live", "compás 1", "tempo", "filas de acordes", "duración de la pista", "cosas por arreglar", "setlist", "popurrí"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Antes del concierto o del ensayo, BandWith comprueba lo que necesitan las pantallas de la banda para seguir cada canción. En el menú de la canción, la fila **Lista para tocar** muestra una marca, o cuántas cosas hay por arreglar. Tócala para ver la lista. Para un admin, cada arreglo es un botón que abre el editor de la canción en ese paso.",
      },
      {
        type: "table",
        head: ["Comprobación", "Lista cuando", "Cómo lo arregla un admin"],
        rows: [
          ["**Tempo**", "La canción tiene un BPM. Sin él, las pantallas no pueden seguirla.", "«Fija el tempo: márcalo con toques o tómalo de la grabación.» abre el **BPM** en **Detalles**."],
          ["**Compás 1**", "La canción no tiene pista, o el compás 1 está fijado en su pista (ver [[live-v2-tempo-map]]). Sin él, la pista y las pantallas pueden ir desfasadas por la cuenta.", "«Fija dónde está el compás 1, en Dónde empieza la canción.» abre **Dónde empieza la canción**. La app puede encontrarlo en la pista."],
          ["**Acordes**", "La canción tiene una tabla de acordes, acordes sobre la letra o filas de acordes (ver [[live-v2-chords-on-the-beat]]). Con solo la letra, se ve solo la letra. Sin nada escrito es solo información: la pista y la luz del pulso funcionan igualmente, y la canción no cuenta como no lista.", "Nada que arreglar. Para que se enciendan los acordes mientras tocas, escríbelos sobre la letra o en filas, o importa una tabla de acordes."],
          ["**Tiempos de la letra**", "Marcados con [[live-v2-sync-lines]], o estimados a partir de la duración de la canción (solo información). Editar la letra conserva el tiempo de cada línea que sigue ahí (una palabra corregida los conserva todos); una línea nueva hay que marcarla otra vez: eso hay que arreglarlo, por ejemplo “Línea 9 · Marca su tiempo de nuevo”.", "«Vuelve a sincronizar la letra, en Tiempos de la letra.» abre **Tiempos de la letra**."],
          ["**Duración de la pista**", "La pista no es mucho más corta que la letra, o las partes de la canción que reproduce están marcadas (ver [[live-v2-track-sections]]). Si no, una versión recortada, como un medley, repartiría toda la letra en menos tiempo.", "«Marca las partes de la canción que toca esta pista, en Partes de la canción en la grabación.» abre **Partes de la canción en la grabación**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Lista para tocar en una canción cuya pista aún no tiene compás 1: cada comprobación, y cómo la arregla un admin." },
      {
        type: "list",
        title: "En una setlist",
        items: [
          "La setlist de un concierto o de un ensayo muestra una línea como “3 canciones no están listas para tocar”. Tócala para ver esas canciones y lo que le falta a cada una.",
          "Cuando todas las canciones están listas, la línea dice **Todas las canciones están listas para tocar**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "La setlist de esta noche: la línea bajo las canciones dice que una canción no está lista para tocar." },
      {
        type: "note",
        tone: "tip",
        text: "Los admins ven cómo arreglar cada punto, y cada arreglo abre el editor de la canción en ese paso. Los miembros solo ven el estado, con **Avisar al administrador** para enviar al admin lo que falta. En una setlist leen «Tus admins pueden arreglarlos antes del concierto.»",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Tiempos de la letra: toca donde empieza cada línea",
    summary: "Como admin, toca al ritmo de la pista de la canción, o indica cuántos compases dura cada línea, para que las pantallas de la banda sigan las líneas donde se cantan.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizar líneas", "marca al ritmo", "compases por línea", "tiempos de las líneas", "letra", "deshacer", "atrás 5 s", "estimadas", "letra cambiada"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "Hasta que marques sus tiempos, las pantallas colocan las líneas según la duración de la canción. Basta una escucha: toca cuando empieza cada línea y las pantallas de la banda seguirán las líneas donde se cantan. Las secciones y sus filas de acordes también siguen las líneas, así que una estrofa larga o un estribillo corto suenan los compases que tienen de verdad.",
      },
      {
        type: "steps",
        title: "Abre Tiempos de la letra",
        items: [
          "Abre la página de la canción y toca **Editar tema**. En **Detalles**, abre **Tempo y pista**: la fila está al final.",
          "Toca **Tiempos de la letra**. La fila muestra lo que hay guardado: **Estimadas a partir de la duración de la canción.**, **Sincronizadas: marcadas al ritmo de la pista**, **Sincronizadas: compases por línea** o **Sincronizadas: tiempos de un archivo .lrc** (consulta [[import-chords-and-lyrics]]).",
        ],
      },
      {
        type: "steps",
        title: "Marca al ritmo de la pista",
        items: [
          "Toca **Play**. En el botón grande ves la siguiente línea que marcar. En un dispositivo de doble pantalla plegado como un portátil, las líneas están en la mitad de arriba y los botones en la de abajo, bajo tus manos.",
          "Toca el botón cuando empieza cada línea. Una fila de acordes sin nada cantado después, como una intro o un solo, se marca cuando empiezan sus acordes; una fila con líneas cantadas después empieza con ellas.",
          "¿Tocaste antes de tiempo? **Deshacer** quita el último toque. ¿Te perdiste? **Atrás 5 s** lleva la pista atrás y quita las líneas marcadas después de ese punto. **Empezar de nuevo** las quita todas.",
          "Cuando todas las líneas estén marcadas, toca **Listo** y luego **Guardar** arriba en la canción.",
          "¿Necesitas una pausa? Ciérralo (X, Atrás o un toque fuera): pregunta, por ejemplo, “¿Guardar 12 líneas?”. **Guardar**, debajo de **La terminas luego**, deja tus taps en este dispositivo, y al abrir **Tiempos de la letra** otra vez sigues en la línea siguiente. **Seguir** se queda, **Descartar** los quita.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Tiempos de la letra mientras suena la pista: tres líneas marcadas, la siguiente en el botón grande." },
      {
        type: "steps",
        title: "Mover todas las líneas juntas",
        items: [
          "¿Todas las líneas se iluminan un poco antes o después? Abre **Tiempos de la letra** en una canción marcada sobre su pista: debajo de los botones está **Mover todas las líneas**.",
          "Toca **Reproducir**, o una línea de la lista para empezar justo antes. **Iluminada ahora** muestra la línea que se iluminaría en ese momento.",
          "Toca 0,1 s o 0,5 s en **Antes** o **Más tarde** hasta que esté bien, luego toca **Listo** y guarda la canción.",
        ],
      },
      {
        type: "steps",
        title: "Sin pista: compases por línea",
        items: [
          "Sin grabación, con una que este dispositivo no puede reproducir, o en **Compases por línea**, cada línea tiene − y + para decir cuántos compases dura, desde el compás 1. Empieza con la estimación de la app.",
          "Toca **Listo** y guarda la canción. **Usar la estimación** quita los tiempos guardados.",
        ],
      },
      {
        type: "steps",
        title: "Dos voces a la vez",
        items: [
          "Cuando dos cantantes se solapan, en **Compases por línea** activa **Juntas** entre sus dos líneas (aparece cuando dos líneas seguidas tienen voces distintas, marcadas en la letra). Las dos siguen encendidas hasta que empieza la línea siguiente o un solo, cada una con sus acordes.",
          "Toca **Listo** y guarda la canción. El inicio de las líneas no cambia.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Los tiempos cuentan desde el compás 1 y siguen los cambios de tempo: si la pista tiene cuenta de entrada, fija primero el compás 1 en **Dónde empieza la canción**. Un cambio de tempo después no los pierde, ni editar la letra: al guardar, la app dice “Guardado. Tiempos conservados”, o nombra las líneas nuevas que hay que marcar otra vez. El paso necesita la letra: sin ella dice “Primero escribe la letra.”",
      },
      {
        type: "note",
        tone: "tip",
        text: "Una grabación recortada a algunas secciones (ver [[live-v2-track-sections]]) no se puede marcar al ritmo: usa **Compases por línea**. Las líneas marcadas antes de marcar sus partes de la canción necesitan los tiempos otra vez.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Marcar las partes de la canción que toca una grabación recortada",
    summary: "Como admin, cuando la grabación de una canción es una versión corta o un trozo de medley, marca las partes de la canción que reproduce para que las pantallas las sigan y la pista siga sonando.",
    roles: ["admin"],
    kind: "task",
    keywords: ["secciones de esta pista", "versión recortada", "versión corta", "medley", "pista de acompañamiento", "pista más corta", "como está escrito"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Una grabación que se salta secciones (una versión corta, un trozo de medley) no coincide con la canción tal como está escrita. **Lista para tocar** dice entonces “La pista parece mucho más corta que la letra (¿una versión recortada?).” Marca las secciones que reproduce la grabación, en su orden: las pantallas las siguen en todos los teléfonos y el dispositivo del regidor sigue reproduciendo el archivo, alineado compás a compás.",
      },
      {
        type: "steps",
        title: "Marcar las partes de la canción",
        items: [
          "Abre la página de la canción y toca **Editar tema**. En **Detalles**, abre **Tempo y pista**: la fila está al final.",
          "Toca **Partes de la canción en la grabación** (**Partes de la canción en la pista** si tocáis con una pista). La fila muestra **Como está escrito** o las secciones marcadas.",
          "En **Orden**, quita con × las secciones que la grabación se salta y mueve las demás con las flechas al orden de la grabación.",
          "En **Añadir una sección**, toca el nombre de una sección para añadirla al final, por ejemplo un estribillo que la grabación repite.",
          "Toca **Listo** y luego **Guardar** arriba en la canción.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Partes de la canción en la grabación: el orden en que las toca la grabación, Añadir una sección, Como está escrito y Listo." },
      {
        type: "list",
        title: "Conviene saber",
        items: [
          "La fila aparece en una canción con una grabación subida y al menos dos secciones.",
          "Las secciones se marcan para una grabación. Si cambias la grabación de la canción no se usan hasta que las marques de nuevo.",
          "**Como está escrito** las quita: la grabación reproduce la canción tal como está escrita.",
          "Los cambios de tempo y el compás 1 pertenecen a la grabación, así que siguen valiendo.",
          "Un orden que la banda fija mientras toca, o **Como está escrito** allí, gana sobre las secciones de la grabación. Entonces el dispositivo del regidor no reproduce ningún archivo (ver [[live-v2-arrangement]]).",
          "Una grabación recortada a algunas secciones no se puede marcar al ritmo en **Tiempos de la letra**: usa **Compases por línea**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Marca las partes de la canción en su editor, en **Tempo y pista**." },
          { role: "member", text: "Las sigue mientras toca. Ve si el paso está hecho, con **Avisar al administrador**." },
        ],
      },
    ],
  },
];
