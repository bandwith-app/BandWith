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
        text: "El día del concierto, **Live** (en un ensayo, **Ensayar**) abre la pantalla en la canción. Una franja arriba dice por dónde va la banda en la setlist, la canción ocupa el centro y abajo están los botones grandes. Todo lo demás está en **Opciones** (ver [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "La pantalla antes de la primera canción: la canción con sus filas de acordes, el tempo de la cuenta junto a la tonalidad, y Play." },
      {
        type: "list",
        title: "La franja de arriba",
        items: [
          "Arriba, en pequeño, quién guía: **Diriges tú** para el admin, **Siguiendo** y el nombre del líder para un miembro. Debajo, el lugar de la canción en la setlist y su título, por ejemplo 04/12 Superstition. Una canción saltada esta noche aparece tachada.",
          "Bajo el título, la tonalidad y los BPM, luego **Siguiente** y el título de la siguiente canción, o **Última canción**. Para el admin que dirige, los BPM son los de la cuenta, por ejemplo «Cuenta · 100 BPM». Las canciones saltadas esta noche se quedan fuera, y cada canción conserva su número.",
          "Una barra fina con un tramo por cada sección de la canción. Mientras la banda toca, la sección que suena está encendida.",
          "Toca la franja para abrir la setlist. Mientras la lees sigues al líder.",
          "A la derecha hay dos botones redondos: **Opciones** y X (**Salir de Live**; en un ensayo, **Salir del ensayo**). En una pantalla muy estrecha solo está **Opciones**, con la salida dentro.",
          "Sin internet, una etiqueta dice **Desconectado**, **Sin red · Bluetooth**, o «Sin red · …» con la hora en que las canciones se guardaron en el dispositivo.",
        ],
      },
      {
        type: "list",
        title: "Los botones de abajo",
        items: [
          "**Anterior** y **Siguiente** van a la canción anterior y a la siguiente. En una pantalla estrecha son solo flechas. Mientras suena una canción, mantén pulsado el botón medio segundo para cambiar: un toque solo dice **Mantén pulsado para cambiar de canción**.",
          "El botón del centro cambia según el momento. Para el admin que dirige es **Play**. Mientras suena la canción dice **Sonando**; en un ensayo es **Pausa**, luego **Reanudar**. En una canción sin BPM dice **Diriges tú** (ver [[live-v2-lead-a-song]]).",
          "**Detener** tiene su propio sitio al lado, para el admin que dirige, y está apagado cuando no suena nada. Mantenlo pulsado para parar la canción para todos; durante la cuenta basta un toque.",
          "Cuando una canción ha terminado, la pantalla dice **Fin de la canción** y se queda ahí. El botón del centro de quien dirige pasa a ser **Desde el principio**, para tocarla otra vez; con **Siguiente** basta un toque para seguir.",
          "Para un miembro es **Siguiendo**, **Volver ya** o **Seguir** (ver [[live-v2-follow-the-leader]]). En una canción con tempo, el miembro tiene al lado también la luz del pulso: el tempo con **Luz** debajo (**Luz del pulso** en pantallas anchas); un toque la inicia o la detiene (consulta [[stage-click]]).",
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
          "Mientras tocas, las notificaciones de BandWith no aparecen ni suenan: esperan en el Buzón con su número rojo, y una línea dice cuántas llegaron al cerrar la pantalla de la canción. Fuera de ella pasa lo mismo mientras suena una canción, un clic o una cuenta. El aviso del teléfono para salir también espera: si su hora pasa mientras tocas, después no aparece.",
          "En Android, toca **Permitir** junto a **Silencia llamadas y notificaciones mientras tocas**, una sola vez, y activa el acceso para BandWith. Desde entonces No molestar se activa cuando tocas y se desactiva después: las llamadas y las otras apps quedan en silencio. En Android 10 a 14, una app que dejas pasar en No molestar suena igual. En un teléfono más antiguo una llamada puede aparecer igual en la pantalla y, si tu propio No molestar ya está activado, es él quien decide quién puede sonar. Las alarmas siguen sonando. Tras tres horas sin un toque, sin una canción nueva y sin nada que suene, las llamadas vuelven a sonar hasta el próximo toque o canción.",
          "En iPhone y iPad una app no puede silenciar las llamadas. Toca **Cómo** junto a **Silencia las llamadas mientras tocas**: con esos pasos creas una vez un modo de concentración solo para BandWith, que se activa solo mientras BandWith está abierto. Deja desactivadas las Notificaciones importantes: si están activadas, los recordatorios y los envíos siguen sonando. Tu No molestar se queda como está.",
          "En un ordenador, activa tú No molestar: una página web no puede silenciar otros programas.",
          "La línea aparece antes de la primera canción, nunca sobre una que ya empezó. Si la cierras, la tienes en **Banda** › **Tú y ajustes** › **Notificaciones**.",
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
            text: "En una pantalla ancha en horizontal y en un móvil de doble pantalla abierto como libro, una columna junto a la canción tiene el local, **Setlist** con todas las canciones (la actual resaltada, la siguiente con un contorno, **A continuación** y su entrada), el acorde que toca ahora y el siguiente en grande, por dónde va la banda («Estrofa 1 · Compás 7») y un mapa de las secciones. Toca una canción de la columna para ir a ella. Una fila de título sobre la canción dice **Diriges tú**, **Siguiendo**, **Mirando** o **Por tu cuenta**. **Opciones** pasa al final de la fila de abajo.",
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
          "Toca **Play**. Bajo el título de la canción lees el tempo de la cuenta, por ejemplo «Cuenta · 100 BPM».",
          "Mira la cuenta: corre en todos los teléfonos. En su último tiempo la pantalla muestra **Primer acorde** con el acorde con el que empezar.",
          "Toca: la canción empieza en el compás 1 para todos. Para pararla para toda la banda, mantén pulsado **Detener**, junto al botón del centro: un toque por error no corta la canción. Durante la cuenta basta un toque. En un ensayo el botón del centro es **Pausa**, luego **Reanudar** desde ese compás o **Desde el principio** (ver [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** está en toda canción con BPM, también con pista de acompañamiento o mientras la cabina reproduce el audio. El archivo de la cabina empieza alineado con el compás 1 de la banda, y en el centro lees **Pista + banda** mientras suena esa pista.",
          "Una canción sin BPM no puede llevar cuenta: el botón dice **Diriges tú** y la banda te sigue igualmente de canción en canción. Para añadir el BPM ver [[song-live-settings]].",
          "Quién da la entrada, la app o alguien de la banda, se elige en las opciones de la cuenta (ver [[count-in]]).",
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
          "Con un pedal, mientras la banda toca la canción, una pulsación lleva a todos a la sección siguiente o a la anterior, a tiempo. En la primera y en la última sección, mantenlo pisado para ir a la canción anterior o siguiente.",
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
          "Una fila sin nada cantado después, como una intro o un solo, toca sus compases tantas veces como dice su «x2», «(x3)» o «repeat». Palabras como «to top» o «D.C.» se muestran, no se tocan.",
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
          "Toca **Siguiente** o **Anterior** abajo. Mientras suena una canción, mantenlo pulsado medio segundo.",
          "Desliza la canción de lado: hacia la izquierda para la canción siguiente, hacia la derecha para la anterior.",
          "Pisa un pedal pasapáginas o pulsa una tecla: → y Av Pág van a la canción siguiente, ← y Re Pág a la anterior, en todas las vistas. En una partitura con las páginas quietas, primero pasan sus páginas. Mientras suena una canción, quien dirige lo mantiene pulsado: una sola pulsación nunca cambia de canción.",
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
          "Su entrada, cuando la canción tiene una: quién empieza, cómo (cuenta, redoble de batería, un acorde, nota sola, pad, la pista o entrada libre), en qué acorde, durante cuántos compases y tiempos, y una nota breve. Por ejemplo «Empieza Sam: redoble de batería · en Em7 · 1 compás».",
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
          "El orden de esta noche gana al de la canción, entero. La hoja dice cuál está en uso: «Esta noche tiene su propio orden.» o «La canción tiene su propio orden.»",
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
    summary: "Como admin, deja que la app escuche el archivo de la canción: en Pista encuentra el BPM, el compás 1 y los cambios de tempo, para que cada pantalla la siga compás a compás.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mapa de tempo", "cambio de tempo", "pista de acompañamiento", "secuencia", "pista de clic", "clic", "midi", "daw", "compás 1", "primer tiempo fuerte", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Con un archivo en la canción (su grabación o una pista), la app puede escucharlo y encontrar el BPM, dónde está el compás 1 y cada aceleración o frenada. El resaltado, los acordes, la luz del pulso y la cuenta lo siguen entonces compás a compás en todos los teléfonos.",
      },
      {
        type: "steps",
        title: "Encontrar el tempo",
        items: [
          "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema**. En **Detalles**, en **Pista**, toca **Haz que la letra siga**. La primera vez la app escucha el archivo en tu dispositivo: tarda unos segundos, más si la canción es larga.",
          "**Pista** se abre en **Tempo**, con la canción dibujada sobre sus compases. Toca **Reproducir** con **Clic** activado. La app puede equivocarse: ¿el clic agudo cae en el primer tiempo de cada compás? Entonces toca **Va a tempo**. Si no, **No va a tempo** te lleva al 1.",
          "¿El tempo mismo está mal, demasiado rápido o demasiado lento? Abre la fila del tempo y toca **Mitad** o **Doble**, o marca el tempo en **Tap**. **Buscarlo otra vez** vuelve a escuchar el archivo.",
          "Cuando el archivo se puede contar de varias maneras, eliges tú: **Usar** toma una, **Conservar** deja lo que hay, y cada una tiene su botón para escucharla. Cuando la canción dice otro BPM que el archivo, la app pregunta cuál es el bueno: **Tempo de pista** o **Tempo de canción**.",
          "Con un archivo en estéreo, la app puede ofrecer después un clic en un lado: **Añadir clic** o **Dejar en estéreo**. Toca **Guardar** arriba en la canción: todo se guarda con ella.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Un enlace de YouTube, Spotify u otro no se puede escuchar. Añade el archivo en **Detalles** con **Añadir una pista**, o toca **Tocar sobre la grabación** cuando la canción tenga una. Sin archivo, **Pista** se abre igual, con **Cuenta la canción en compases**: los compases van al tempo de la canción.",
      },
      {
        type: "steps",
        title: "Fijar el compás 1",
        items: [
          "En **Tempo**, el 1 sobre el dibujo de la canción es el compás 1: donde termina la cuenta y desde donde se cuenta la música. Arrástralo al primer pulso.",
          "Debajo de la respuesta, **Mover el 1** lo mueve un tiempo cada vez con − y +, **Un pelo** un poco, y la línea dice dónde empieza el compás 1. **Escuchar el compás 1** lo reproduce con el clic.",
        ],
      },
      {
        type: "list",
        title: "Cambios de tempo",
        items: [
          "Para añadir uno, reproduce o toca el dibujo de la canción en ese punto y luego el botón que añade un cambio de tempo en ese compás. Cada cambio tiene su fila, con el compás donde empieza y la velocidad. **Escuchar el cambio** lo reproduce con el clic, **Quitar** lo elimina.",
          "La app sigue el archivo, pero puede no oír una frenada solo en los últimos pulsos: añade ese cambio a mano.",
          "¿El archivo se hizo con un clic? En **Tempo exacto desde tu DAW**, **Pista de clic** lee el clic por sí solo y **Archivo MIDI** un archivo MIDI estándar con el tempo: los dos son exactos. Expórtalos del mismo proyecto que el archivo.",
        ],
      },
      {
        type: "list",
        title: "Conviene saber",
        items: [
          "Los compases, el compás 1 y los cambios de tempo pertenecen a ese archivo. Pon otro archivo en la canción y la fila **Haz que la letra siga** te pide revisar el tempo otra vez.",
          "La cuenta usa el tempo del compás 1. Si la pista ya cuenta sola, la app lo dice en **Cuenta**: **Usar esa cuenta** no añade clics encima. Si antes del compás 1 suena la batería de la propia grabación, activa ahí **Batería antes del compás 1**: la cuenta muestra los números y nuestro clic se calla en cuanto se oye la grabación, si el teléfono que la reproduce la tiene lista. Actualiza la app en todos los teléfonos.",
          "Una canción sin cambios de tempo suena a un solo BPM.",
          "Los cambios de tempo no se usan mientras la banda toca su propio orden de secciones (ver [[live-v2-arrangement]]).",
          "Con Pro, la app también puede tocar el clic aparte, en un lado, a tempo con la pista. La pista tal como es sigue siendo gratis.",
          "La pista cambia de tonalidad con la canción cuando dices la suya: en **Sonido**, **Este archivo está en**. Una pista de más de 7 minutos no puede cambiar de tonalidad.",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Pista, en Tempo: el tempo encontrado en el archivo, el compás 1 y los botones para escucharlo." },
      {
        type: "note",
        tone: "privacy",
        text: "El archivo se escucha en tu dispositivo. La pista de clic y el archivo MIDI que elijas también se leen ahí y no se suben.",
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
          ["**Compás 1**", "La canción no tiene un archivo sobre el que tocar, o el compás 1 está puesto en **Pista** (ver [[live-v2-tempo-map]]). Sin él, la pista y las pantallas pueden quedar desfasadas toda la cuenta.", "«Pon el tempo y el compás 1, en Pista.» lleva a **Detalles**, en **Pista**: toca **Haz que la letra siga**."],
          ["**Acordes**", "La canción tiene un cuadro de acordes, acordes sobre la letra o filas de acordes (ver [[live-v2-chords-on-the-beat]]). Con solo la letra, se ve solo la letra. Sin nada escrito es solo información: la pista y la luz del pulso funcionan igualmente, y la canción no cuenta como no lista.", "Nada que arreglar. Para que se enciendan los acordes mientras tocas, escríbelos sobre la letra o en filas, o importa un cuadro de acordes."],
          ["**Tiempos de la letra**", "Revisado en **Pista** (ver [[live-v2-sync-lines]]), o estimado por la duración de la canción (solo informativo). Una línea nueva o cambiada puede necesitar que se revise su sitio: es algo que arreglar, por ejemplo «Línea 9 · Vuelve a marcar su tiempo».", "«Revisa dónde entra la letra, en Pista.» lleva a **Haz que la letra siga** y luego **Letra**."],
          ["**Duración de la pista**", "La pista no es mucho más corta que la letra, o sus secciones en **Pista** dicen lo que suena (ver [[live-v2-track-sections]]). Si no, una versión recortada, como un medley, repartiría toda la letra en menos tiempo.", "«Revisa las secciones, en Pista.» lleva a **Haz que la letra siga** y luego **Secciones**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Lista para tocar en una canción cuya pista aún no tiene compás 1: cada comprobación, y cómo la arregla un admin." },
      {
        type: "list",
        title: "En una setlist",
        items: [
          "La setlist de un concierto o de un ensayo muestra una línea como «3 canciones no están listas para tocar». Tócala para ver esas canciones y lo que le falta a cada una.",
          "Cuando todas las canciones están listas, la línea dice **Todas las canciones están listas para tocar**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "La setlist de esta noche: la línea bajo las canciones dice que una canción no está lista para tocar." },
      {
        type: "note",
        tone: "tip",
        text: "Los admins ven cómo arreglar cada punto, y cada arreglo abre el editor de la canción en ese paso. Los miembros solo ven el estado, con **Avisar al admin** para enviar al admin lo que falta. En una setlist leen «Tus admins pueden arreglarlos antes del concierto.»",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Tiempos de la letra: revisa dónde entra cada línea",
    summary: "Como admin, mira dónde cae cada línea de la letra sobre los compases de la canción y corrígela a mano o de oído, para que las pantallas sigan las palabras donde se cantan.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizar líneas", "marca al ritmo", "compases por línea", "tiempos de las líneas", "letra", "deshacer", "atrás 5 s", "estimadas", "letra cambiada"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "**Pista** coloca cada línea sobre los compases a partir de los acordes y las secciones. Escucha una vez y corrige lo que entra antes o después: las pantallas siguen luego las líneas donde se cantan.",
      },
      {
        type: "steps",
        title: "Abrir la letra",
        items: [
          "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema**. En **Detalles**, en **Pista**, toca **Haz que la letra siga**.",
          "Toca **Letra**. El título pregunta **¿La letra sigue la música?** Un punto en una pestaña significa que ahí queda algo por revisar.",
        ],
      },
      {
        type: "steps",
        title: "Escuchar y mover una línea",
        items: [
          "Toca **Reproducir**: cada línea se ilumina en su compás.",
          "¿Una línea entra antes o después? Tócala y muévela con − y +, un tiempo o un compás cada vez. **Escúchalo** reproduce desde justo antes.",
          "Cuando las líneas entren donde se cantan, toca **La sigue** y luego **Guardar** arriba en la canción.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Pista, en Letra: las líneas en sus compases, con los botones para mover una y escucharla." },
      {
        type: "steps",
        title: "Rehacer una sección de oído",
        items: [
          "Toca **De oído** en una sección: suena y ves la siguiente línea que marcar.",
          "Toca el botón grande **Tap** cuando empiece cada línea. **Una atrás** deshace el último toque.",
          "Tras la última línea de la sección termina el marcado y la sección vuelve a sonar para que escuches.",
        ],
      },
      {
        type: "steps",
        title: "Todas antes o después",
        items: [
          "¿Todas las líneas entran un pelo antes o después? Entonces es el compás 1 el que está desplazado: en **Tempo**, arrastra el 1 o muévelo con **Un pelo** en **Mover el 1** (ver [[live-v2-tempo-map]]).",
          "Las líneas se mueven con los compases.",
        ],
      },
      {
        type: "steps",
        title: "Dos voces a la vez",
        items: [
          "Cuando dos cantantes se solapan, activa **Juntas** entre sus dos líneas (aparece cuando líneas vecinas tienen voces distintas, marcadas en la letra). Las dos quedan encendidas hasta la línea siguiente.",
          "Toca **Guardar** arriba en la canción.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Si cambias las palabras más adelante, la fila **Haz que la letra siga** dice **La letra cambió: revísala**. Una canción sin letra muestra **Añade la letra a la canción y aquí cae sobre los compases.**",
      },
      {
        type: "note",
        tone: "tip",
        text: "¿El archivo salta una parte de la canción? Quita esa sección en **Secciones** (ver [[live-v2-track-sections]]): sus líneas quedan fuera, y **Volver a poner** las recupera.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Secciones: haz que encajen con el archivo, también si está recortado",
    summary: "Como admin, comprueba que las secciones encajen compás a compás con el archivo de la canción y quita lo que salta una versión corta o un trozo de medley.",
    roles: ["admin"],
    kind: "task",
    keywords: ["secciones de esta pista", "versión recortada", "versión corta", "medley", "pista de acompañamiento", "pista más corta", "como está escrito"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Un archivo que salta secciones (una versión corta, un trozo de medley) no coincide con la canción como está escrita. **Listas para tocar** dice entonces «La pista parece mucho más corta que la letra (¿una versión recortada?).» En **Pista**, en **Secciones**, di qué suena en el archivo: las pantallas lo siguen en todos los teléfonos, compás a compás.",
      },
      {
        type: "steps",
        title: "Hacer encajar las secciones",
        items: [
          "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema**. En **Detalles**, en **Pista**, toca **Haz que la letra siga** y luego **Secciones**.",
          "Cada sección tiene sus compases: − y + la acortan o la alargan. Toca una sección para cambiarle el nombre, o para quitarla con la papelera cuando el archivo la salta.",
          "Para partir una en dos, reproduce o toca el dibujo de la canción en ese compás y luego el botón que empieza ahí una sección.",
          "O toca **Márcalas mientras suena**: el archivo suena y tú tocas **Tap** cuando empieza cada sección. **Una atrás** deshace un toque, **Listo** conserva lo que marcaste.",
          "Toca **Encajan** y luego **Guardar** arriba en la canción.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Pista, en Secciones: las secciones una tras otra, cada una en compases." },
      {
        type: "list",
        title: "Conviene saber",
        items: [
          "Bajo el título la app dice si los compases cuadran con el archivo.",
          "Las líneas de una sección que quitas quedan fuera: **Letra** dice cuántas, con **Volver a poner**.",
          "**Deshacer**, arriba en **Pista**, deshace el último cambio.",
          "Las secciones pertenecen a un archivo. Pon otro archivo en la canción y revísalas de nuevo.",
          "Un orden que la banda fija en la pantalla de la canción, o **Como está escrito** ahí, manda sobre las secciones del archivo. Entonces el dispositivo de reproducción no toca ningún archivo (ver [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Ajusta las secciones en el editor de la canción, en **Pista**." },
          { role: "member", text: "Las sigue mientras toca. Ve si el paso está hecho, con **Avisar al admin**." },
        ],
      },
    ],
  },
];
