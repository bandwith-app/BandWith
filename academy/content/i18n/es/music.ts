import type { AreaText } from '../../types';

const music: AreaText = {
  area: {
    id: "music",
    title: "Repertorio, setlists y escenario",
    intro: "Ten las canciones de la banda en una sola biblioteca, prepara setlists para los conciertos y lee letras y acordes en el escenario con todos en la misma canción.",
    icon: "music",
  },

  articles: [
    {
      id: "repertoire-overview",
      title: "La pantalla Repertorio",
      summary: "Dónde están las canciones y las setlists de la banda, y para qué sirve cada parte de la pantalla.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["canciones", "biblioteca", "catálogo", "repertorio", "lista de canciones", "preparación"],
      related: ["add-a-song", "song-menu-actions", "build-a-setlist", "music-what-members-can-do"],
      body: [
        { type: "p", text: "El Repertorio es la biblioteca de canciones de la banda. Todas sus canciones pertenecen a la banda, y todos los miembros activos pueden leerlas. Las setlists se crean con estas canciones." },
        {
          type: "steps",
          title: "Abre el Repertorio",
          items: [
            "En la página **Banda**, toca **Repertorio**.",
            "Arriba eliges de quién son las canciones que ves: de una banda, **Mis canciones**, solo tuyas (consulta [[my-songs]]), o **Todo**, donde una canción que tocas en dos bandas es una sola fila.",
          ],
        },
        {
          type: "list",
          title: "Qué hay en la pantalla",
          items: [
            "**Canciones** y **Setlists**, arriba, cambian entre las dos listas. Cada una muestra cuántas hay.",
            "La búsqueda mira en las canciones de la banda y en las tuyas, y dice dónde está cada una. En **Setlists** busca por el nombre de la setlist.",
            "La tarjeta grande muestra una canción que la banda está aprendiendo, para retomarla enseguida.",
            "Cada canción tiene tres líneas: el título, el artista y luego el tono y los BPM. **Sugerida** o **Aprendiendo** va después cuando la canción aún no está lista. La duración está a la derecha. En **Todo**, la tercera línea dice cada banda que la toca, con su tono.",
            "En el teléfono, **Reproducir** a la izquierda de la fila reproduce la grabación de la canción o abre su enlace.",
            "Toca cualquier otra parte de una fila para abrir la página de la canción (consulta [[song-menu-actions]]).",
            "Encima de las canciones, los admins ven **Sugerencias de los miembros** cuando hay algo pendiente de revisar; los miembros siempre ven **Mis sugerencias** (consulta [[review-song-suggestions]] y [[suggest-a-change-to-a-song]]). Ahí también aparece una fila **Para practicar** cuando hay canciones con notas de ensayo abiertas para ti o para la banda: abre la página **Para practicar**.",
          ],
        },
        {
          type: "table",
          head: ["Estado", "Significado"],
          rows: [
            ["**Lista**", "La banda la toca."],
            ["**Aprendiendo**", "La banda la está trabajando. Las canciones nuevas, las sugerencias aprobadas y una lista importada empiezan aquí, si no se elige **Lista**."],
            ["**Sugerida**", "La ha sugerido un miembro. Espera a que un admin la apruebe o la rechace."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ve **Añadir canción** al pie de la lista de canciones y **Nueva setlist** al pie de la lista de setlists. **Opciones** (•••), arriba, tiene **Importar lista de canciones**. Puede editar, cambiar el estado y eliminar cualquier canción." },
            { role: "member", text: "Lee todas las canciones y setlists. El botón al pie de la lista de canciones es **Sugerir**; en la lista de setlists no hay botón." },
            { role: "deputy", text: "Un sustituto no es miembro de la banda y no tiene Repertorio. Los sustitutos solo ven los conciertos que se les ha pedido tocar y, una vez contratados, sus ensayos (consulta [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "En horizontal, una columna a la izquierda tiene la búsqueda, **Canciones** y **Setlists**, los filtros por estado y **Añadir canción**; junto a la lista siempre hay una canción o una setlist abierta, primero la canción que estás aprendiendo. En vertical, las canciones son una tabla con **Tono**, **Tempo**, **Estado** y **Duración**, y la canción abierta se desliza por encima." },
            { devices: ["duoBook", "duoLand"], text: "El Repertorio es la página izquierda: la cabecera, la búsqueda con **Añadir canción** al lado, las pestañas, los filtros y la lista. En la página derecha hay una canción o una setlist abierta desde el principio, primero la que estás aprendiendo; toca una fila para cambiarla." },
            { devices: ["duoLaptop"], text: "La tarjeta **Repertorio de la banda** pasa a la mitad de arriba (la pantalla), y las listas se quedan en la mitad de abajo." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "El Repertorio en la lista de canciones." },
      ],
    },
    {
      id: "add-a-song",
      title: "Añade una canción al repertorio",
      summary: "Añade una canción en la página del editor: solo hace falta el título. Lo demás puede esperar, la canción tiene su página.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nueva canción", "crear canción", "añadir tema", "formulario de canción"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "En el repertorio, en **Canciones**, toca **Añadir canción**. Se abre una página vacía, con **Nueva, para la banda** arriba. Desde cualquier otra página: **+** y **Nueva canción**, o **Nueva canción** debajo de **Herramientas de la banda** en Inicio. La misma página se abre encima de donde estás, y al guardar o cerrar sigues ahí.",
            "Escribe el título en **Título**. Mientras escribes, debajo del campo salen canciones de nuestra lista: toca una para rellenar el artista, el género y la duración.",
            "Añade lo que ya tengas: el tono, los BPM, la duración, la letra, los acordes, los archivos. [[song-fields]] los explica uno por uno.",
            "Toca **Guardar** arriba. La canción entra en el repertorio como **Aprendiendo**, salvo que hayas elegido **Lista** en **Estado y género**, y se abre su página. Con letra y sin pista, la página dice después **Para que la letra siga, añade una pista.**",
          ],
        },
        {
          type: "steps",
          title: "Añade canciones desde iReal Pro",
          items: [
            "En la misma página, toca **Varias canciones de iReal Pro** y escribe el título en **Buscar en el foro**.",
            "Toca **Buscar en el foro de iReal Pro**: el foro se abre en esa búsqueda. Toca una canción o una playlist, o pega un enlace irealb:// en **Enlace de iReal Pro** (consulta [[import-from-ireal-pro]]).",
            "Sale la lista entera, con las canciones que se llaman como tu búsqueda ya marcadas. Marca las demás que quieras y toca el botón de abajo, que las cuenta.",
            "Entran juntas como **Aprendiendo**, con sus acordes, tono y tempo. Una canción que ya tienes se queda fuera, y la app dice cuántas son.",
          ],
        },
        { type: "note", tone: "tip", text: "Si la banda ya tiene la canción, la página lo dice debajo de los campos, con **Abrir**. Si de verdad quieres dos copias, guárdala igualmente." },
        {
          type: "list",
          title: "Bueno saberlo",
          items: [
            "Si cierras antes de guardar, no se pierde lo escrito: se queda en este dispositivo y **Añadir canción** lo recupera, con **Empezar de nuevo** para vaciar la página. Un archivo elegido no se conserva, así que la app pregunta antes.",
            "Sin señal, la canción se añade en este dispositivo y se envía después. Los archivos necesitan conexión: añádelos cuando vuelva la señal. Una pista elegida antes de perder la señal no se pierde sin aviso: **Guardar** pregunta, **Esperar** o **Guardar sin la pista**.",
            "Los demás de la banda reciben una sola push. Las canciones que llegan juntas son un solo aviso, no uno por canción.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Añade canciones directamente al repertorio de la banda." },
            { role: "member", text: "Para la banda ve **Sugerir una canción**: la canción espera a un admin (consulta [[suggest-a-song]]). En **Mis canciones** un miembro tiene esta misma página, solo para él (consulta [[my-songs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "La página se abre junto a la lista del repertorio, y **Estado y género** se ve sin abrir **Más herramientas**." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Todos los campos de una canción",
      summary: "Qué hace cada campo de una canción y dónde está en el editor.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["detalles de la canción", "bpm", "tono", "duración", "género", "grabación", "cifrado", "youtube", "notas", "letra"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        { type: "p", text: "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema**. El editor tiene tres pestañas: **Detalles**, **Letra y acordes** y **Cuadro**. Un solo **Guardar** lo guarda todo. En el teléfono, las herramientas menos usadas están en **Más herramientas**, al final de **Detalles**. **Editar tema** se abre en la última pestaña que usaste en este dispositivo, y en **Detalles** la primera vez. Un botón para algo concreto, como **Añadir la letra**, abre el sitio donde está eso." },
        {
          type: "table",
          head: ["Campo", "Dónde", "Qué hace"],
          rows: [
            ["**Título**", "**Detalles**", "El nombre de la canción. Obligatorio."],
            ["**Artista**", "**Detalles**", "Se ve debajo del título en todas partes y sirve para detectar duplicados."],
            ["**Tono**", "**Detalles**", "Se elige entre los tonos mayores y menores. Para mover también los acordes, usa **Transponer**: consulta [[transpose-and-tempo]]."],
            ["**BPM**", "**Detalles**", "El tempo. Toca **Tap** al ritmo de la canción para encontrarlo; los dos botones de al lado lo dividen o lo doblan."],
            ["**Duración**", "**Detalles**", "Minutos y segundos, escritos 3:30 o 330. Se usa para los totales de las setlists. Si la dejas vacía, toma la duración de la grabación que añadas."],
            ["La letra", "**Detalles**, **Letra y acordes**", "**Buscar la letra** abre una búsqueda en la web, **Pegar la letra** trae lo que has copiado. Se escribe y se corrige en **Letra y acordes**: consulta [[lyrics-and-chords-format]]."],
            ["Los acordes", "**Detalles**, **Letra y acordes**, **Cuadro**", "**Importar los acordes** lee un archivo o lo que has copiado (consulta [[import-chords-and-lyrics]]). A mano van sobre las palabras o en los compases: consulta [[chord-editor]]."],
            ["**Grabación**", "**Detalles** › **Archivos**", "El archivo que usa **Reproducir**: consulta [[play-a-song-recording]]. En el teléfono, un enlace en vez de un archivo está en **Más herramientas**."],
            ["**Vídeo de YouTube**, **Spotify**", "**Detalles** › **Archivos**", "Enlaces que la banda abre desde las **Opciones** de la canción."],
            ["**Partitura**", "**Detalles** › **Archivos**", "PDF o fotos, hasta 20 MB cada uno. Sus páginas pueden seguir la canción: consulta [[score-pages]]."],
            ["**Nota para la banda**", "**Detalles**", "Ideas de arreglo, cambios de tono. La lee toda la banda, encima de la música. En **Mis canciones** es **Nota de la canción**, y solo la lees tú."],
            ["**Pista**", "**Detalles**", "El archivo sobre el que tocar, su tempo, las secciones, la letra y la cuenta: ver [[song-live-settings]]."],
            ["**Estado y género**", "**Detalles** › **Más herramientas**", "**Aprendiendo** o **Lista**, y los géneros con los que filtrar la biblioteca al preparar una setlist."],
          ],
        },
        { type: "note", tone: "privacy", text: "Las grabaciones y partituras subidas se guardan en privado para tu banda: solo sus miembros las abren. Los archivos de **Mis canciones** son solo tuyos." },
      ],
    },
    {
      id: "song-menu-actions",
      title: "La página de la canción: todas las acciones",
      summary: "Qué muestra la página de una canción, dónde están Play y el menú, y qué hay en Options.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["página de la canción", "acciones de la canción", "opciones de la canción", "opciones", "practicar", "ultimate guitar", "marcar como lista"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording", "chord-editor"],
      body: [
        { type: "p", text: "Toca una canción en el repertorio: su página se abre con la música. Arriba, el título, la tonalidad y los BPM; luego la letra, el cifrado o la partitura. La pantalla no se apaga mientras la página está abierta." },
        {
          type: "steps",
          title: "Abrir el menú",
          items: [
            "Toca la página, o la flecha de abajo a la derecha (**Mostrar el menú**). El menú aparece arriba y abajo, sobre la letra. Toca otra vez la página para ocultarlo.",
            "Arriba: **Atrás**, **Mi lápiz**, **Mis ajustes** y **Opciones** (•••).",
            "Abajo: **Tonalidad** (la tuya), **Tamaño** y **Cuenta**, luego **Letra**, **Cuadro** y **Partitura** (solo los que tiene la canción), **Acordes** para mostrar u ocultar los acordes sobre la letra, y **Tocar**.",
            "Toca **Tocar**: una cuenta de entrada y la canción sigue su grabación o sus BPM (consulta [[play-a-song-recording]]). Mientras suena, el menú se va; el botón de abajo a la derecha es **Pausa**.",
          ],
        },
        {
          type: "list",
          title: "En la página",
          items: [
            "La nota de la banda está encima de la música, entera, igual que tus notas sobre toda la canción. También lo que se anotó en los ensayos.",
            "**Quién canta qué** está debajo de la última línea (consulta [[who-sings-what]]).",
            "Mantén pulsada una línea o un compás para tocar desde ahí; mantén pulsada una línea para escribir una nota.",
            "¿Aún no hay nada que leer? La página dice **Aún no hay letra ni cuadro**. El botón de abajo es el siguiente paso: **Añadir la letra** para los admins, **Sugerir la letra** para los miembros. Si la canción tiene algo que reproducir, abajo está **Tocar** y ese botón está en la página. Los admins también tienen **Añadir un archivo**.",
          ],
        },
        {
          type: "table",
          head: ["En Options", "Qué hace", "Quién"],
          rows: [
            ["El estado, con **Cambiar**", "Elige **Aprendiendo** o **Lista**. En una canción sugerida, elegir uno la aprueba para la banda.", "Admins"],
            ["**Mi lápiz**", "Escribe en la canción, como el lápiz de arriba: consulta [[my-pencil]].", "Todos"],
            ["**Editar tema**", "Abre el editor, para toda la banda: consulta [[edit-or-delete-a-song]].", "Admins"],
            ["**Sugerir un cambio**", "Envía a los admins una corrección, una tonalidad, un tempo o una duración nuevos, o una nota: consulta [[suggest-a-change-to-a-song]].", "Miembros"],
            ["**Crear mi versión**", "Tu propia versión, solo la ves tú. Cuando ya está, la fila dice **Abrir mi versión** (consulta [[my-songs]]).", "Todos"],
            ["**Notas**", "La nota de la banda (**Toda la banda**) y la tuya (**Solo tú**), cada una con su botón para escribirla. La nota de la banda solo la cambian los admins.", "Todos"],
            ["**Archivos**", "La grabación, la partitura, el vídeo de YouTube, Spotify y el enlace de acordes, cada uno con su botón. **Guardar en el dispositivo** guarda la grabación para cuando no haya internet. Los admins también tienen **Añadir un archivo**.", "Todos cuando hay archivos, los admins siempre"],
            ["**Más**", "**Tocar desde un punto**, **Lista para tocar**, **Abrir en Ultimate Guitar** y, para los admins, **Añadir a una setlist**, **Copiar a mis bandas** y **Eliminar** (puedes deshacer durante 10 segundos). Cuando falta algo para el escenario, **Lista para tocar** está entre las primeras filas.", "Todos"],
          ],
        },
        { type: "p", text: "**Copiar a mis bandas** muestra las otras bandas donde eres admin. Se copian letra, acordes, estructura, archivos, notas de la banda y quién canta qué; tus notas se quedan en la canción original. Una banda que ya tiene la canción lo dice y no se puede elegir." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "La página llena la pantalla y el menú aparece con un toque." },
            { devices: ["tablet", "web"], text: "En una pantalla ancha en horizontal, la página se abre junto a la lista, con el menú siempre visible y una marca en la fila de la canción. **Tocar**, o un toque en la canción, le da toda la ventana; **Volver a la lista** trae la lista de vuelta. En vertical se desliza sobre la lista desde la derecha." },
            { devices: ["duoBook", "duoLand"], text: "La página se abre en la mitad derecha, junto a la lista, con el menú siempre visible. **Atrás** es la flecha de la barra lateral." },
          ],
        },
      ],
    },
    {
      id: "edit-or-delete-a-song",
      title: "Edita, aprueba o elimina una canción",
      summary: "Cambia los detalles o el estado de una canción, o quítala de la biblioteca.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cambiar canción", "actualizar canción", "quitar canción", "estado de la canción", "aprobar canción"],
      related: ["song-fields", "song-menu-actions", "music-notifications"],
      body: [
        {
          type: "steps",
          title: "Edita una canción",
          items: [
            "En la página de la canción, abre el menú, luego **Opciones** (•••), y toca **Editar tema**. Arriba dice **Editas para la banda**, o **Solo tú** en **Mis canciones**.",
            "Elige una pestaña: **Detalles** tiene el título, el tono, los BPM y los archivos; **Letra y acordes** tiene la letra con sus acordes; **Cuadro** tiene la canción por compases. [[song-fields]] lista todos los campos.",
            "Cambia lo que haga falta. Al pasar de una pestaña a otra no se pierde nada, y en **Letra y acordes** y **Cuadro** la flecha de arriba deshace el último paso.",
            "Toca **Guardar**, siempre arriba. Vuelves a la canción, con «Guardado para la banda».",
          ],
        },
        {
          type: "p",
          text: "Solo se guardan los campos que has cambiado, así que se conserva el cambio que haga a la vez un compañero en otro campo. El resto de la banda recibe una sola push, por ejemplo «Canción actualizada · Paper Boats» con «Leo M. ha cambiado: tonalidad, tempo.»",
        },
        {
          type: "list",
          title: "Bueno saberlo",
          items: [
            "Si cierras el editor sin guardar, no se pierde nada: tus cambios se quedan en este dispositivo y al volver a abrirlo están ahí, con **Descartar** para quitarlos. Si has elegido un archivo que aún no se ha subido, la app pregunta antes.",
            "Sin señal, **Guardar** funciona igual: los cambios se envían después. Un archivo necesita conexión. Si se rechaza el guardado, el editor sigue abierto con tus cambios y dice «No se guardó. No se perdió nada.» Con un archivo elegido y sin señal, **Guardar** pregunta si esperar o guardar sin él.",
            "Si otro admin guardó la misma canción mientras la editabas, sus cambios se conservan. Si los dos cambiasteis lo mismo, el editor pregunta, por ejemplo «Marta cambió estas notas»: muestra **La tuya** y **De Marta**, y luego **Conservar ambas** (en las notas de la banda: primero las suyas, luego las tuyas), **Usar la mía** o **Usar la de Marta**. No se pierde nada.",
            "Lo que necesitan las pantallas está en **Detalles**: el **Compás** y, en **Pista**, el archivo, su tempo y la cuenta: ver [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Cambia el estado de una canción",
          items: [
            "Toca la canción y luego **Opciones** (•••).",
            "Arriba de la lista, junto al estado de la canción, toca **Cambiar** y elige **Aprendiendo** o **Lista**. En una canción sugerida, elegir uno la aprueba para la banda.",
          ],
        },
        {
          type: "steps",
          title: "Elimina una canción",
          items: [
            "Toca la canción y luego **Opciones** (•••) y **Eliminar**.",
            "La canción sale de la lista y abajo aparece **Eliminado «…»** con **Deshacer** y una cuenta atrás de 10 segundos.",
            "Toca **Deshacer** para recuperarla. Pasados los 10 segundos, o al salir de la pantalla, se elimina.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Al eliminar una canción se quita de todas las setlists que la tienen, y su grabación y su cifrado subidos se eliminan para siempre pasados los 10 segundos. Si no se puede eliminar (sin conexión), la canción vuelve y la app lo dice. Una canción que suena en un próximo concierto pregunta antes, indicando las setlists y los conciertos que la pierden, y esa eliminación no se puede deshacer.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita, cambia el estado y elimina cualquier canción de la banda." },
            { role: "member", text: "No puede editar ni eliminar canciones de la banda: **Sugerir un cambio** envía la corrección a los admins (consulta [[suggest-a-change-to-a-song]]). Una copia en **Mis canciones** se edita libremente (consulta [[my-songs]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "Mis canciones: tu propio repertorio",
      summary: "Canciones y setlists que solo ves tú, que te siguen en todas tus bandas, y cómo sugerir una a una banda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["mis canciones", "canciones privadas", "repertorio propio", "traer canciones", "proponer una canción"],
      related: ["repertoire-overview", "edit-or-delete-a-song", "suggest-a-change-to-a-song", "build-a-setlist"],
      body: [
        { type: "p", text: "**Mis canciones** es tuyo, no de una banda. No lo ve nadie más, tampoco los admins, y sigue igual cuando cambias de banda. Ahí haces todo lo que hace un admin: añadir, editar, tocar, escribir notas, añadir archivos y preparar setlists." },
        {
          type: "steps",
          title: "Ábrelo y llénalo",
          items: [
            "En el repertorio, toca **Mis canciones** junto al nombre de la banda, arriba. En una tablet en horizontal y en un ordenador, toca primero el nombre de arriba y luego **Mis canciones**. También está en **Tú y ajustes**, en la página **Banda**.",
            "Toca **Añadir canción** para escribir una nueva: consulta [[add-a-song]].",
            "Para traer canciones de una banda, toca **Traer de una banda** (después está en **Opciones**). Elige la banda, marca las canciones o elige una setlist entera y tráelas. Una canción que ya tienes lo dice y se queda como está.",
            "Desde una canción de una banda, toca **Opciones** y luego **Crear mi versión**.",
          ],
        },
        {
          type: "steps",
          title: "Dar una canción a una banda",
          items: [
            "Abre tu canción. La línea bajo el título dice en qué punto está, por ejemplo **Solo tú ves este tema**. Tócala.",
            "Elige la banda, añade un mensaje si ayuda y sugiérela. Los admins de la banda la encuentran en **Sugerencias de los miembros**. En una banda donde eres admin no hay a quién pedirlo: la añades tú.",
            "Puedes seguir cambiando la tuya mientras deciden, o tocar **Retirar la sugerencia**.",
          ],
        },
        {
          type: "table",
          head: ["Qué dice la línea", "Significado"],
          rows: [
            ["**Solo tú ves este tema**", "Ninguna banda la tiene de ti."],
            ["“Cambiada por ti”, con el nombre de la banda", "La tuya es distinta de la de la banda. Sugiere los cambios o quédatelos."],
            ["“Esperando a”, con el nombre de la banda", "La sugeriste; los admins aún no han respondido."],
            ["“Tiene tu versión”, con el nombre de la banda", "Un admin la aceptó: ahora toda la banda la toca a tu manera."],
            ["“La cambió”, con el nombre de la banda", "La canción de la banda cambió después de que la trajeras. Toca la línea para ver qué, y quédate con sus cambios o con los tuyos, parte por parte donde cambiasteis lo mismo."],
          ],
        },
        {
          type: "list",
          title: "Una canción, sus versiones",
          items: [
            "**Todo** muestra cada canción una sola vez, las tuyas y las de las bandas juntas: título, artista y después dónde está con su tono. Desde ahí se abre tu versión, si tienes una. Desde el nombre de una banda, una setlist o un concierto se abre siempre la de la banda.",
            "Una canción con más de una versión dice bajo el título cuál estás leyendo. Tócala para ver las otras y qué cambia.",
            "¿Tu versión está en otro tono? El número de al lado dice a cuántos semitonos está del de la banda: **D +2**.",
            "Guardar tu versión nunca cambia la canción de una banda. Cuando es distinta, se te pregunta si la banda debe tenerla: un admin la actualiza, un miembro la sugiere a los admins. **Solo mi versión** detiene la pregunta para esa canción; en **Versiones** el botón sigue ahí.",
            "La pregunta también sale sin señal. Tu respuesta se queda en el dispositivo y se envía cuando vuelvas a tener conexión. Si mientras tanto la canción de la banda cambió, no se envía nada y te lo decimos.",
            "Cuando tú y la banda habéis cambiado la misma parte, **Versiones** lo dice. Toca esa línea para elegir una de las dos.",
          ],
        },
        {
          type: "list",
          title: "Lo que sigue siendo tuyo",
          items: [
            "Las grabaciones y partituras de una banda no se copian: en **Mis canciones** suenan y se abren mientras estés en esa banda.",
            "Si dejas una banda, las canciones que tomaste se quedan contigo, con su letra, sus acordes y sus notas. Solo se paran las grabaciones y partituras de la banda, y puedes añadir las tuyas.",
            "**Mis canciones** es para todos, con todas las canciones que quieras. Los archivos que añades ahí cuentan en tu espacio, no en el de una banda.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "La búsqueda mira en las canciones de la banda y en las tuyas, y las muestra en dos grupos, así siempre sabes de quién es cada una. En **Todo** cada canción es una sola fila.",
            "¿Tocas en varias bandas? Arriba, toca el nombre de una banda para ver sus canciones, o **Todo** para ver cada canción una sola vez, tuyas y suyas. El resto de la app sigue en la banda actual.",
            "Cuando tomas los cambios de la banda, sus señales vienen con su letra; cuando sugieres tu versión, tus señales se quedan en tu canción.",
          ],
        },
        { type: "note", tone: "privacy", text: "Una banda nunca ve lo que hay en **Mis canciones**. Ve una canción solo cuando la sugieres o la añades." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Tiene el mismo **Mis canciones** que todos. Añade una canción a su banda sin pedirlo." },
            { role: "member", text: "Edita libremente en **Mis canciones** y sugiere una canción a los admins de la banda." },
          ],
        },
      ],
    },
    {
      id: "lyrics-and-chords-format",
      title: "Cómo se escriben la letra y los acordes",
      summary: "El formato de las canciones de la banda: secciones, acordes en línea y lo que la app ordena al guardar.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chordpro", "markdown", "secciones", "estrofa", "estribillo", "acordes en línea", "formato", "json"],
      related: ["read-a-song", "chord-editor", "import-chords-and-lyrics", "voice-parts"],
      body: [
        { type: "p", text: "La letra es texto sin formato con unas pocas marcas sencillas. El mismo texto contiene las palabras y los acordes, así que una sola canción sirve al cantante y a los músicos." },
        {
          type: "list",
          title: "Las marcas",
          items: [
            "Una sección empieza con una línea de título: `# Verse 1` o `[Chorus]`. ¿Vuelve el estribillo? Basta con `[Chorus]` solo, sin líneas debajo: la página de la canción muestra «Otra vez:» y sus primeras palabras.",
            "Una línea en blanco separa las estrofas.",
            "Un acorde va entre corchetes justo antes de la palabra en la que cae: `[Am]word`. En la página de la canción se muestra encima de esa palabra.",
            "Una línea solo de acordes (una intro, un solo) se ve como una única fila compacta de acordes: `[A] [D] | [E]  x2`. Una `|` dibuja una fina barra de compás, dos espacios dejan más hueco entre compases y `x2` queda como una pequeña nota.",
            "`**bold**` y `*italic*` funcionan dentro de una línea.",
            "Las partes vocales son marcas alrededor de las palabras: `{v2}…{/v2}` segunda voz, `{bv}…{/bv}` coros, `{all}…{/all}` todos, `{sp}…{/sp}` hablado. Consulta [[voice-parts]].",
            "También funciona JSON, por ejemplo una lista de líneas o una lista de secciones con un nombre y sus líneas.",
          ],
        },
        {
          type: "list",
          title: "Qué ordena la app al guardar la canción",
          items: [
            "Los nombres de sección se unifican: «Rit.» pasa a ser Chorus (Estribillo), «[Strofa 2]» pasa a ser Verse 2 (Estrofa 2). Se entienden nombres en italiano, español, francés, alemán y portugués.",
            "Las estrofas sin número se numeran cuando hay varias.",
            "Una línea de acordes encima de una línea de palabras (hojas con acordes sobre la letra) se combina en acordes en línea.",
            "Un acorde seguido de un espacio se une a la palabra siguiente.",
          ],
        },
        { type: "p", text: "Los nombres de sección se escriben en inglés en el texto, pero cada persona los ve en el idioma de su app." },
        { type: "note", tone: "tip", text: "Si la letra no se puede dibujar, la página dice «Esta letra no se puede mostrar. Revisa su formato en «Editar tema».»" },
      ],
    },
    {
      id: "read-a-song",
      title: "Lee la letra y los acordes",
      summary: "Leer en la página de la canción: letra, cifrado o partitura, el tamaño y tu tonalidad.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["letra", "acordes", "estructura", "lector", "tamaño del texto", "vista de la canción", "cifrado", "letra y acordes", "cuadro de acordes"],
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-pencil", "score-pages", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "En el repertorio, toca la canción: su página se abre con la letra, el cifrado o la partitura.",
            "Toca la página para ver el menú, luego **Letra**, **Cuadro** o **Partitura** para cambiar de vista, y **Acordes** para mostrar u ocultar los acordes sobre la letra.",
            "**Tamaño** cambia el tamaño del texto. **Ajustado** hace que una canción corta sea tan grande como permite la pantalla; una larga se desplaza a tu tamaño. Toca un acorde, sobre la letra o en el cuadro, para ver su posición en la guitarra.",
            "**Mi tonalidad** mueve los acordes solo para ti, en este dispositivo. La canción de la banda sigue en su tonalidad.",
          ],
        },
        {
          type: "table",
          head: ["Vista", "Qué muestra"],
          rows: [
            ["**Letra**", "La letra, con sus acordes encima cuando **Acordes** está activado."],
            ["**Cuadro**", "Los acordes compás a compás, o los de cada sección en recuadros."],
            ["**Partitura**", "La foto o el PDF subido. Si tu dispositivo no muestra un PDF en la página, toca **Abrir la partitura**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "En el menú, toca **Mis ajustes**: cómo lees y escuchas, solo para ti. Tiene **Ajustar a la pantalla**, **Tamaño del texto**, **Mi tonalidad**, **Acordes**, **Acordes de guitarra**, **Marcas de la banda**, **Frases y ritmo**, **Signos de repetición** en un cuadro y **Las canciones se abren en**. Una partitura en PDF o en fotos tiene **Tamaño de la página** y **Páginas oscuras**, blanco sobre negro para el escenario. Solo ves lo que la canción tiene.",
            "**Las canciones se abren en** parte de lo que tocas: la letra si cantas, el cifrado para batería y percusión, y si no la letra. Si eliges la misma otra vista en varias canciones, la página empieza por ahí y te lo dice, con **Deshacer**.",
            "Debajo, lo que oyes y ves mientras suena: **Resaltado en movimiento**, **Cuenta**, **Sonido de la cuenta** y **Vibración de la cuenta**. Luego tus notas: **Añadir nota** y **Añadir archivo** (consulta [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "Desde **Para practicar**, la página de la canción se abre enseguida. Sin internet muestra la copia guardada en este dispositivo; si no está, lo dice, con **Reintentar**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "La canción llena la mitad de arriba (el Display) y el menú se queda en la de abajo (el Deck)." },
            { devices: ["tablet", "web"], text: "En una pantalla ancha en horizontal, la página se abre junto al repertorio. **Tocar**, o un toque en la canción, le da toda la ventana; **Volver a la lista** trae la lista de vuelta." },
            { devices: ["duoBook", "duoLand"], text: "La página se abre en el segundo panel, junto al repertorio." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "La página de una canción con la letra y los acordes encima." },
      ],
    },
    {
      id: "chart-symbols",
      title: "Símbolos del cuadro de acordes",
      summary: "Qué te pide tocar cada signo de un cuadro de acordes, con el orden de los compases: repeticiones, finales, segno, coda y el resto.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["símbolos", "signos", "leyenda", "repetición", "ritornello", "segno", "coda", "d.c.", "d.s.", "da capo", "dal segno", "fine", "final", "casilla", "volta", "calderón", "n.c.", "barra", "compás"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Todos los cuadros usan los mismos signos: en la página de la canción, en el editor y en el escenario. Debajo de un signo que cambia el orden, los compases numerados muestran lo que tocas. Para llegar aquí desde una canción, abre su cuadro y luego **Opciones**, **Más**, **Símbolos del cuadro de acordes**.",
        },
        {
          type: "symbols",
          title: "Repeticiones",
          rows: [
            { symbol: "repeat-start", what: "Inicio de repetición", text: "Aquí empieza la parte que se repite." },
            { symbol: "repeat-end", what: "Fin de repetición", text: "Vuelve al inicio de la repetición y toca otra vez; si no hay signo de inicio, vuelve al principio." },
            { symbol: "repeat-times", n: 3, what: "3 veces", text: "Toca la parte repetida 3 veces en total." },
            { symbol: "ending", n: 1, what: "Primer final", text: "Tócalo solo la primera vez." },
            { symbol: "ending", n: 2, what: "Segundo final", text: "La segunda vez, salta el primer final y toca este." },
            { symbol: "repeat-bar", what: "Repite el compás anterior", text: "Toca una vez más el compás de antes." },
            { symbol: "repeat-two-bars", what: "Repite los dos compases anteriores", text: "Toca una vez más los dos compases de antes." },
          ],
        },
        {
          type: "symbols",
          title: "Saltos en la forma",
          rows: [
            { symbol: "segno", what: "Segno", text: "El D.S. te manda de vuelta a este compás." },
            { symbol: "coda", what: "Coda", text: "Después de un D.C. o D.S. al Coda, salta del primer signo de coda al segundo." },
            { symbol: "to-coda", what: "A la coda", text: "Después del D.C. o D.S., salta de aquí a la coda." },
            { symbol: "dc", what: "Da capo", text: "Vuelve al principio y toca hasta el final." },
            { symbol: "dc-al-coda", what: "Da capo al coda", text: "Vuelve al principio y salta en el signo de coda." },
            { symbol: "dc-al-fine", what: "Da capo al fine", text: "Vuelve al principio y para en Fine." },
            { symbol: "dc-al-ending", n: 2, what: "Da capo al segundo final", text: "Vuelve al principio y termina con el segundo final." },
            { symbol: "ds", what: "Dal segno", text: "Vuelve al segno y toca hasta el final." },
            { symbol: "ds-al-coda", what: "Dal segno al coda", text: "Vuelve al segno y salta en el signo de coda." },
            { symbol: "ds-al-fine", what: "Dal segno al fine", text: "Vuelve al segno y para en Fine." },
            { symbol: "ds-al-ending", n: 2, what: "Dal segno al segundo final", text: "Vuelve al segno y termina con el segundo final." },
            { symbol: "fine", what: "Fine", text: "Después de un D.C. o D.S. al Fine, la canción termina aquí." },
          ],
        },
        {
          type: "symbols",
          title: "En el compás",
          rows: [
            { symbol: "fermata", what: "Calderón", text: "Sostén el acorde más de lo escrito y sigue con la banda." },
            { symbol: "no-chord", what: "Sin acorde", text: "Aquí no se toca ningún acorde." },
            { symbol: "slash", what: "Mismo acorde, siguiente tiempo", text: "Toca otra vez el mismo acorde en el tiempo siguiente." },
            { symbol: "break", what: "Break", text: "Aquí la banda para un momento." },
            { symbol: "on-cue", what: "A la señal", text: "Espera la señal de alguien de la banda y sigue." },
          ],
        },
        {
          type: "symbols",
          title: "Partes y barras",
          rows: [
            { symbol: "section", name: "A", what: "Sección", text: "Aquí empieza una parte nueva; Intro y Estrofa se escriben con palabras." },
            { symbol: "time-signature", name: "3/4", what: "Compás", text: "A partir de aquí cuenta estos tiempos: en este caso, tres negras." },
            { symbol: "double-bar", what: "Doble barra", text: "Aquí termina una parte." },
            { symbol: "final-bar", what: "Barra final", text: "Aquí termina el cuadro de acordes." },
            { symbol: "end", what: "End", text: "La canción se para aquí." },
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "Los lectores de pantalla dicen el nombre de cada signo en tu idioma (por ejemplo “Repite el compás anterior”).",
            "Las palabras escritas en un compás que no son un signo (“Solo on AABA”) quedan tal cual.",
            "Las partituras importadas antes de esta actualización también muestran los signos. Un calderón, una barra o una repetición de dos compases que faltaba vuelve al importar la partitura de nuevo.",
          ],
        },
      ],
    },
    {
      id: "transpose-and-tempo",
      title: "Transpón una canción y encuentra su tempo",
      summary: "Cambia el tono para toda la banda o solo en tu pantalla, y encuentra los BPM marcando el ritmo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["transponer", "cambio de tono", "semitono", "bpm", "marcar el tempo", "detección de tempo"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Dónde", "Qué cambia", "Quién"],
          rows: [
            ["**Transponer**, en el editor de la canción", "El tono, el cuadro y los acordes sobre la letra, para todos, al guardar.", "Admins"],
            ["**Mi tonalidad**, en la página de la canción", "Solo lo que muestra tu pantalla, y se queda en este dispositivo. Para la banda la canción sigue en su tono.", "Todos"],
            ["**Tono en esta setlist**", "El tono en que la banda la toca solo en esa setlist: consulta [[setlist-key]].", "Admins"],
          ],
        },
        {
          type: "steps",
          title: "Transporta para toda la banda",
          items: [
            "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema**. En el teléfono, abre **Más herramientas** al final de **Detalles**.",
            "En **Transponer**, baja o sube un semitono cada vez. El tono y los acordes se mueven juntos.",
            "Toca **Guardar**. Se avisa a la banda de que el tono y los acordes han cambiado.",
          ],
        },
        {
          type: "steps",
          title: "Encuentra los BPM",
          items: [
            "En **Detalles**, en el editor, toca **Tap** al ritmo de la canción. Tras dos toques se rellenan los BPM.",
            "Si el número es la mitad o el doble del tempo real, toca **Mitad** o **Doble**.",
          ],
        },
        { type: "p", text: "¿Hay una grabación y falta el BPM? **Encontrar el tempo**, en **Detalles**, lo toma de la grabación. Para los compases y cada aceleración o frenada, abre **Haz que la letra siga**: ver [[song-live-settings]]." },
      ],
    },
    {
      id: "chord-editor",
      title: "Edita los acordes de una canción",
      summary: "Pon los acordes sobre la letra con un toque, cópialos entre secciones y edita el cuadro compás a compás.",
      roles: ["admin"],
      kind: "task",
      keywords: ["editor de acordes", "editar acordes", "añadir acorde", "mover acorde", "copiar acordes", "ireal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          title: "Sobre la letra",
          items: [
            "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema** y luego **Letra y acordes**.",
            "Toca una palabra y luego **Acorde**. Elige uno de los acordes de la canción o escribe uno nuevo. Toca otra palabra para seguir, y **Listo** para volver a la letra.",
            "Para cambiar o quitar un acorde, tócalo. Para moverlo, arrástralo a otra palabra.",
            "¿Los mismos acordes en la siguiente estrofa? Si una sección aún no tiene, **Copiar acordes** los toma de otra.",
          ],
        },
        {
          type: "steps",
          title: "Señales para la banda",
          items: [
            "En **Letra y acordes**, toca una palabra, o el nombre de una sección, y luego **Señales**, junto a **Acorde**.",
            "En una palabra, elige **Parar**, **Sostener**, **Crecer** o **Suave**; en una sección, **Sin batería**, **Solo bajo**, **Crecer** o **Suave**. O escribe tus propias palabras, como «solo batería».",
            "Una canción con cuadro lleva sus señales en los compases: toca un compás y luego **Señales**. Si una parte vuelve, elige si la señal vale siempre o solo la 1.ª, la 2.ª vez, etc.",
            "La banda las lee sobre la letra, en el cuadro y en las casillas de acordes, no en una partitura. Cada uno puede apagarlas en **Mis ajustes**, con **Marcas de la banda**.",
          ],
        },
        {
          type: "steps",
          title: "Posiciones de acordes para guitarra",
          items: [
            "Toca **Posiciones**, encima de la letra. En un teléfono también puedes tocar un acorde en **Letra y acordes**, o su compás en **Cuadro**, y luego **Dibujar su posición**. Hay una tarjeta por cada acorde de la canción. Las flechas pasan por las posiciones que la app conoce; **Dibujar** crea la tuya.",
            "Activa **Mostrarlas en la canción** y toda la banda las ve con los acordes. Si está apagado, cualquiera puede tocar un acorde, sobre la letra o en el cuadro, para ver su posición.",
            "**Dibujar** está en cada tarjeta: toca donde van los dedos, y encima de una cuerda para decir si va al aire o no se toca. **Desde el traste** sube por el mástil. **Usar esta** guarda tu posición.",
          ],
        },
        {
          type: "steps",
          title: "Compás a compás",
          items: [
            "Toca **Cuadro**. Si aún no hay cuadro, empieza con **De los acordes de la letra**, **Escribirlo a mano** o **Importar un cuadro de acordes**.",
            "Toca un compás para cambiar sus acordes, sus repeticiones y lo que viene después, para ponerle una señal o para escribir encima un ritmo o una frase corta. Toca el nombre de una sección para renombrarla, moverla, copiarla o eliminarla.",
            "**Con repeticiones** muestra el cuadro corto, con sus signos; **Cada compás** lo muestra en el orden en que se toca.",
          ],
        },
        {
          type: "steps",
          title: "Un ritmo o una frase",
          items: [
            "En **Cuadro**, toca un compás y luego **Ritmo**: elige uno de los **Ritmos comunes** o crea uno con las figuras.",
            "Para un riff o unas pocas notas, toca **Frase**: di quién la toca y cuántos compases dura, y escribe las notas. En el teléfono hay un pequeño piano; en una pantalla más grande se escribe en el pentagrama.",
            "La banda los lee sobre los compases. Cada persona puede apagarlos en **Mis ajustes**, con **Frases y ritmo**.",
          ],
        },
        {
          type: "list",
          title: "Lo que comprueba el editor",
          items: [
            "**Ordenar el formato** aparece cuando los nombres de sección o los acordes se pueden ordenar; guardar también lo hace.",
            "El editor avisa cuando los acordes suenan en otro tono que el de la canción, con un botón para transportarlos, y qué acordes están sobre la letra pero no en el cuadro. Si la canción no tiene tono y los acordes son claros, pregunta, por ejemplo, «Suena en G. ¿La usas como tonalidad?»: **Usarla** lo pone, **Ahora no** lo deja vacío.",
          ],
        },
        { type: "p", text: "**Vista previa** muestra cómo se leerá la canción mientras escribes: en el lugar del editor, o a su lado en una pantalla ancha. Toca **Guardar** cuando termines: la banda recibe un aviso push de que los acordes han cambiado. La flecha de arriba deshace el último paso." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita los acordes de la banda para todos." },
            { role: "member", text: "Sugiere una corrección de acordes con **Sugerir un cambio** (consulta [[suggest-a-change-to-a-song]]), o edita una copia en **Mis canciones** (consulta [[my-songs]])." },
          ],
        },
      ],
    },
    // ───────────────────────────── Voice parts ─────────────────────────────
    {
      id: "voice-parts",
      title: "Las partes vocales en la letra",
      summary: "La voz principal, la segunda voz, los coros, las partes de todos y las líneas habladas tienen cada una su propio aspecto, para que cada cantante encuentre su parte.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["voces", "armonía", "coros", "segunda voz", "coro", "hablado", "voz principal", "partes", "partes vocales", "quién canta", "bv", "v2"],
      related: ["mark-voice-parts", "who-sings-what", "highlight-my-part", "lyrics-and-chords-format", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Cuando una canción tiene más de una voz, su letra puede mostrar quién canta cada palabra. Cada parte tiene su propio aspecto, hecho de una forma y un color, para que se lea en un escenario oscuro, a pleno sol y también si eres daltónico.",
        },
        {
          type: "table",
          head: ["Parte", "Cómo se ve"],
          rows: [
            ["**Voz principal**", "Texto normal. Las líneas sin parte son de la voz principal."],
            ["**Segunda voz**", "Una línea de color continua debajo de las palabras."],
            ["**Coros**", "Una línea de color discontinua debajo de las palabras."],
            ["**Todos**", "En negrita, con una línea de color: canta todo el mundo."],
            ["**Hablado**", "Una línea de color de puntos debajo de las palabras."],
          ],
        },
        {
          type: "list",
          title: "Dónde las ves",
          items: [
            "En la página de la canción, en el escenario y en el atril de suelo de un dispositivo de doble pantalla.",
            "Las partes que usa la canción se nombran con quien canta cada una, por ejemplo «Coros · Sam, Alex»: debajo de la última línea en la página de la canción, arriba mientras tocas. Solo aparecen cuando la canción tiene partes.",
            "También sin señal: las partes viajan con la setlist en tu teléfono ([[live-mode-offline]]).",
            "Una nota de ensayo en una línea nombra la parte, por ejemplo «Coros · línea 3».",
          ],
        },
        {
          type: "list",
          title: "Cómo se escriben",
          items: [
            "No tienes que escribir nada: los admins marcan las partes en el editor de acordes ([[mark-voice-parts]]).",
            "En el texto de la letra, una parte es una marca corta alrededor de las palabras: `{v2}…{/v2}` segunda voz, `{bv}…{/bv}` coros, `{all}…{/all}` todos, `{sp}…{/sp}` hablado. La voz principal no lleva marca.",
            "Por ejemplo, `{bv}(ooh, [Am]yeah){/bv}` es una línea de coros con un acorde en «yeah».",
            "Una parte cubre una línea entera o unas palabras de ella, nunca más de una línea. La app ordena las marcas al guardar la canción.",
            "Tus notas y las notas de ensayo se quedan en su línea cuando se añaden partes.",
          ],
        },
        { type: "shot", id: "voice-parts-stage", caption: "Una canción con partes vocales en el escenario: la leyenda arriba, la segunda voz sobre una línea continua y los coros sobre una discontinua." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Marca quién canta cada línea",
      summary: "En el editor de la canción, selecciona una línea o unas palabras y elige Voz principal, Segunda voz, Coros, Todos o Hablado.",
      roles: ["admin"],
      kind: "task",
      keywords: ["selector de voz", "marcar coros", "armonía", "segunda voz", "editar partes", "voz", "partes vocales"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema** y luego **Letra y acordes**.",
            "Selecciona las palabras de una voz. Para una línea entera en el teléfono, toca la línea y luego **Marcar**, encima del teclado; desde el nombre de una sección, **Marcar** toma toda la sección.",
            "Toca la voz. Las palabras toman su aspecto enseguida. **Principal** quita una marca.",
            "Toca **Guardar**.",
          ],
        },
        { type: "p", text: "En la letra, una línea entera entre paréntesis, como «(ooh, yeah)», parece de coros, y una que empieza por «Todos:» parece de todos juntos. El editor dice cuántas ha encontrado: **Marcar las partes vocales** las marca, **Ahora no** deja la letra como está." },
        {
          type: "list",
          title: "Nombres y colores",
          items: [
            "**Poner nombre a los estilos** da a **Segunda voz**, **Coros**, **Todo** y **Hablado** los nombres que quieras para esta canción, por ejemplo «Theo y Sam». Los ven todos.",
            "Da un color a las palabras que selecciones, a un acorde o a todos y, en **Poner nombre a los estilos**, a cada estilo.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Marca las partes para toda la banda." },
            { role: "member", text: "Ve las partes. Para pedir un cambio usa **Sugerir un cambio** (consulta [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Marcar quién canta: las palabras seleccionadas y luego las cinco voces." },
      ],
    },
    {
      id: "who-sings-what",
      title: "Indica quién canta qué",
      summary: "Da a cada cantante un color, su parte y las líneas que canta, para todos los conciertos o solo para una setlist.",
      roles: ["admin"],
      kind: "task",
      keywords: ["asignar cantantes", "partes vocales", "voces", "coristas", "sustituto que canta", "quién canta", "cantantes", "colores de los cantantes", "añadir una voz", "armonía arriba"],
      related: ["voice-parts", "highlight-my-part", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Abre la página de la canción y toca **Quién canta qué**, debajo de la última línea de la letra. Mientras tocas está arriba, cuando la canción ya tiene voces marcadas o cantantes.",
            "Cada cantante tiene una fila con su color, por ejemplo «Lena P. · Principal» o «Sam O. · Coros».",
            "Para añadir un cantante, toca **Añadir una voz**, toca un miembro, escribe su parte en **Su parte**, por ejemplo «Armonía arriba», y toca **Añadir**. Una canción puede tener todas las voces que necesite.",
            "Toca un nombre y luego toca debajo las partes que canta y las líneas de la letra que canta: cada línea que tocas toma el color de ese cantante. Toca otra vez una línea para quitársela.",
            "En una canción abierta desde la setlist de un concierto, o mientras tocas, ya está elegido **Solo este concierto**: **Guardar** cambia solo este concierto, por ejemplo cuando canta un sustituto. Elige **Cada concierto** para cambiar quién canta la canción normalmente.",
            "Toca **Guardar**.",
          ],
        },
        {
          type: "list",
          items: [
            "La primera vez, los cantantes se rellenan según el instrumento de cada miembro: «Coros» va a Coros, «Voz principal» a Principal. Cambia lo que haga falta y guarda.",
            "Una línea que no das a nadie va a los cantantes de su parte. Las líneas que cantan todos muestran Todos.",
            "Para quitar un cantante, toca la cruz junto a su nombre.",
            "Para volver a las partes de la propia canción en un concierto, abre **Solo este concierto** y toca **Usar las partes de la canción**.",
            "Una canción con sus propios cantantes para ese concierto lo dice sobre la letra, cuando la abres desde la setlist del concierto: **Cantantes de este concierto**.",
            "En la letra, cada línea muestra el nombre de quien la canta en su color, y cada cantante puede dejar brillantes solo sus propias líneas ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Indica quién canta qué, para la canción o para un concierto." },
            { role: "member", text: "Ve los nombres en la página de la canción y junto a cada línea. No puede cambiarlos." },
          ],
        },
        { type: "shot", id: "who-sings-what", caption: "Quién canta qué en un concierto: Cada concierto o Solo este concierto, cada cantante con su color, y Añadir una voz." },
      ],
    },
    {
      id: "highlight-my-part",
      title: "Ve solo tu parte",
      summary: "Elige Todos para ver todas las líneas igual, o Mi parte para mantener brillantes tus líneas y atenuar un poco las demás, en tu propio dispositivo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["mi parte", "todos", "atenuar", "resaltar", "cantante", "corista", "líneas atenuadas", "coros"],
      related: ["voice-parts", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Abre una canción con partes de voz, en su página o mientras tocas.",
            "**Mi parte**, sobre la letra, está activado: tus líneas se quedan brillantes y las demás se atenúan un poco.",
            "La primera vez, un aviso dice «Las líneas que no cantas se atenúan. Toca Todos para verlas todas.» Toca **Cerrar**.",
            "Para ver todas las líneas igual, toca **Todos**. Toca **Mi parte** para atenuar otra vez las demás.",
          ],
        },
        {
          type: "list",
          items: [
            "Tu parte sale de **Quién canta qué**. Si ahí no hay nada, sale de tu instrumento en la banda: con «Coros» ves resaltados los Coros.",
            "Cuando la canción dice quién canta qué, cada línea empieza con el nombre de quien la canta en su color, con **Todos** y con **Mi parte**.",
            "Las líneas que canta todo el mundo (**Todos**) siempre se quedan brillantes.",
            "**Todos** y **Mi parte** solo aparecen cuando cantas en la canción. Tu elección se guarda en este dispositivo y vale para todas las canciones.",
          ],
        },
      ],
    },
    {
      id: "import-chords-and-lyrics",
      title: "Importa acordes y letra a una canción",
      summary: "Pega la letra, o importa un archivo o un enlace de iReal Pro: el editor muestra lo que hay dentro y tomas lo que quieras.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["importar letra", "pegar letra", "chordpro", "musicxml", "cifrado", "importar archivo"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          title: "Busca y pega la letra",
          items: [
            "En **Detalles**, en el editor, toca **Buscar la letra**: se abre una búsqueda web con el título y el artista ya puestos. Necesita señal.",
            "Copia la letra, vuelve y toca **Pegar la letra**. La app solo lee el portapapeles con ese toque.",
            "Revisa la vista previa y toca **Usar esta letra**. Si la canción ya tiene letra, la vista previa dice que esta la reemplaza.",
          ],
        },
        { type: "p", text: "**Letra y acordes** tiene los mismos dos botones, **Buscar** y **Pegar**, para la letra con sus acordes." },
        {
          type: "steps",
          title: "Importa un archivo o un enlace",
          items: [
            "En **Letra y acordes**, toca **Importar**. En **Detalles** el botón es **Importar los acordes**, y en **Cuadro**, si aún no hay cuadro, **Importar un cuadro de acordes**.",
            "**Elegir un archivo**: MusicXML, ChordPro, texto, un PDF o una foto. O pega los acordes sobre la letra, o un enlace de iReal Pro, y toca **Leer**.",
            "**Qué hay dentro** enumera lo que se ha encontrado, cada cosa con su interruptor: la letra y los acordes, el cuadro, la partitura, la grabación. Cada una dice si reemplaza lo que tiene la canción o lo conserva.",
            "Toca **Añadir** y luego **Guardar**.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "Al pegar, las líneas vacías separan las secciones; los acordes sobre la letra o entre [corchetes] se quedan con ella. Una letra sin nombres de sección se divide en estrofas, preestribillos y estribillos.",
            "Lo que la página dejó alrededor de la letra (créditos, enlaces, botones) se quita, y la vista previa dice qué.",
            "Un archivo .lrc tiene también el momento de cada línea, para una grabación: impórtalo desde **Letra y acordes**. Entonces cada línea se ilumina sola. Los tiempos necesitan los BPM de la canción: si faltan, la app los pide.",
            "Desde iReal Pro en tu dispositivo: Compartir › Exportar › MusicXML, guárdalo en Archivos y luego **Elegir un archivo**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Solo tu banda ve las letras y los cuadros que importas. Importa solo lo que tengas derecho a usar." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Importa en cualquier canción de la banda." },
            { role: "member", text: "Importa en las canciones de **Mis canciones**. Para una canción de la banda usa **Sugerir un cambio** (consulta [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "import-from-ireal-pro",
      title: "Importa un cifrado de iReal Pro",
      summary: "Busca tu canción en el foro de iReal Pro y trae a BandWith los acordes, la forma, el tono y el tempo de una canción o de una lista.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ireal", "ireal pro", "irealb", "cifrado", "lista de reproducción", "foro"],
      related: ["import-chords-and-lyrics", "read-a-song", "chord-editor"],
      body: [
        {
          type: "steps",
          title: "En una canción",
          items: [
            "En el editor de la canción, abre **Importar los acordes** en **Detalles** y luego **Búscala en el foro de iReal Pro**.",
            "Comprueba el título y toca **Buscar en el foro de iReal Pro**. El foro se abre con esa búsqueda: toca una canción y sus acordes llegan enseguida.",
            "Revisa **Qué hay dentro**, toca **Añadir** y luego **Guardar**.",
          ],
        },
        {
          type: "steps",
          title: "Varias canciones a la vez",
          items: [
            "En **Añadir canción**, toca **Varias canciones de iReal Pro** y busca en el foro.",
            "Una playlist se abre con su lista entera. Las canciones con el nombre que buscaste llegan marcadas: marca otras, o escribe en **Buscar una canción** para acortar una lista larga.",
            "Toca el botón de abajo: dice cuántas canciones entran.",
          ],
        },
        { type: "p", text: "En los dos sitios también puedes pegar un enlace irealb:// en **Enlace de iReal Pro**." },
        { type: "p", text: "Lo que llega: los acordes y la forma (secciones, compases, repeticiones), con el tono, el estilo, el tempo y el compás. Ni melodía ni letra." },
        { type: "note", tone: "tip", text: "Si tu navegador bloquea la ventana del foro, permite las ventanas emergentes de BandWith y vuelve a intentarlo." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "El foro se abre en una ventana junto a la app. Arrastra el enlace de una canción al recuadro, o cópialo y toca **Pegar enlace**." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Abre un cifrado MusicXML desde otra app",
      summary: "Envía un archivo MusicXML a BandWith y asigna su cifrado a una canción.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["abrir en", "menú compartir", "musicxml", "archivo recibido", "asignar cifrado"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "En otra app (por ejemplo iReal Pro o Archivos), comparte o abre un archivo MusicXML con BandWith.",
            "BandWith abre una hoja **Archivo recibido**. Los admins ven **Asignar el cuadro de acordes**; los miembros ven **Sugerir el cuadro de acordes**.",
            "Elige la canción a la que pertenece. Usa **Buscar una canción** para buscar. Una canción que ya tiene cifrado indica que se sustituirá.",
            "Toca **Abrir acordes** para revisarlo, o **Listo**.",
          ],
        },
        {
          type: "list",
          items: [
            "Para una canción nueva, añade antes la canción. Luego, en su editor, toca **Importar los acordes** en **Detalles**: el archivo está ahí, con su nombre y **Abierto con BandWith**. Tócalo, mira **Qué hay dentro**, toca **Añadir** y luego **Guardar**.",
            "Toca **Descartar el archivo** si no lo quieres.",
            "Una partitura con letra pero sin cifrado no da un cuadro; para usar su letra, importa el archivo en **Letra y acordes** (consulta [[import-chords-and-lyrics]]).",
            "Si tus canciones no se pueden cargar, la hoja dice «No se pudieron cargar tus canciones» con **Reintentar**. Nunca dice que el repertorio está vacío cuando simplemente no pudo leerlo.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "El cifrado se asigna a la canción de la banda al momento." },
            { role: "member", text: "El cifrado le llega al admin como sugerencia. La canción de la banda no cambia hasta que la acepte." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "No disponible: recibir archivos de otras apps funciona en las apps de móvil y tablet." },
          ],
        },
      ],
    },
    {
      id: "import-a-song-list",
      title: "Importa una lista de canciones",
      summary: "Añade muchas canciones a la vez desde un archivo CSV o de texto, o elige canciones de nuestra lista mientras escribes.",
      roles: ["admin"],
      kind: "task",
      keywords: ["csv", "excel", "hoja de cálculo", "importación masiva", "txt", "numbers", "google sheets", "sugerencias", "eliminar canciones", "borrado masivo", "deshacer importación"],
      related: ["add-a-song", "repertoire-overview"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, en **Canciones**, toca **Opciones** (•••) arriba y luego **Importar lista de canciones**. Con la biblioteca vacía también puedes tocar **Importar lista (CSV/TXT)**.",
            "Elige un archivo .csv, .tsv o .txt, de hasta 2 MB.",
            "Una vista previa muestra las canciones encontradas, todas marcadas. Encima indica cuántas líneas se han descartado (letras sueltas, encabezados como «Set 1»; las líneas en blanco no se cuentan) y cuántas canciones ya están en tu biblioteca. Desmarca las que no quieras y toca **Añadir** (muestra cuántas canciones están marcadas). **Cancelar** no añade nada. Si no se pueden añadir, la vista previa se queda con tus marcas, dice que no se pudo importar y ofrece **Reintentar**. **Reintentar** nunca añade dos veces las mismas canciones.",
            "¿Has cambiado de idea? Toca **Deshacer** en la línea que confirma la importación: quita las canciones que acabas de añadir.",
          ],
        },
        {
          type: "list",
          title: "Cómo puede ser el archivo",
          items: [
            "Una hoja de cálculo guardada como CSV (Excel, Numbers, Google Sheets) con una fila de cabecera. Columnas que se leen: title (o song, name, track), artist (o band, performer), key, bpm (o tempo), duration (o length, time; m:ss o segundos) y genre.",
            "Una lista sencilla escrita en Notas: una canción por línea, como «Título - Artista», «Título – Artista», «Título, Artista» o solo «Título». Las líneas numeradas, las viñetas y las líneas en blanco no dan problemas. Una línea nunca se divide en palabras.",
            "Hasta 2000 canciones por archivo.",
          ],
        },
        { type: "p", text: "Una canción que ya está en la biblioteca se descarta: mismo título y artista, o mismo título si la línea no tiene artista. Si casi todas las líneas son una sola palabra, la vista previa avisa de que el texto puede estar partido en varias líneas. Las canciones importadas se añaden como **Aprendiendo**, para que la banda las revise; activa **Listas para tocar** en la vista previa para añadirlas como **Lista**." },
        {
          type: "steps",
          title: "Elige de nuestra lista de canciones",
          items: [
            "En **Añadir canción**, escribe unas letras del título o del artista: debajo del campo aparecen canciones de nuestra lista.",
            "Toca una para rellenar título, artista, género y duración. Nada entra en tu biblioteca hasta que añades la canción.",
          ],
        },
        {
          type: "steps",
          title: "Eliminar muchas canciones a la vez",
          items: [
            "En el Repertorio, en **Canciones**, toca **Opciones** (•••) y luego **Eliminar canciones**.",
            "Marca las canciones o toca **Seleccionar todo**. Luego toca **Eliminar** (muestra cuántas canciones están marcadas) y confirma. También se eliminan sus grabaciones y archivos, y no se puede deshacer.",
          ],
        },
        { type: "note", tone: "privacy", text: "Importar una lista de canciones es solo para admins: va directamente a la biblioteca de la banda. Los miembros sugieren canciones de una en una, y un admin revisa cada una." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ve **Importar lista de canciones** y **Eliminar canciones**." },
            { role: "member", text: "Los ve solo en **Mis canciones**, para una lista propia." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Reproduce una grabación, abre una partitura o un enlace",
      summary: "Tocar una canción en su página, con cuenta de entrada y un resaltado que avanza, y abrir sus archivos.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["reproducir", "audio", "minirreproductor", "grabación", "spotify", "youtube", "cifrado en pdf"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Abre la canción y toca la página: **Tocar** está abajo. En el teléfono, el botón redondo de la fila la reproduce desde la lista.",
            "La cuenta de entrada muestra cómo se cuenta y empieza la canción: la línea y el acorde que suenan se iluminan y la página avanza con ellos. **Resaltado en movimiento** en **Mis ajustes** lo desactiva.",
            "Para empezar desde otro punto, mantén pulsada una línea o un compás, o toca **Opciones**, **Más**, **Tocar desde un punto**.",
            "**Pausa** está abajo a la derecha de la letra. Un toque en la página solo muestra u oculta el menú: ahí está **Detener**, que vuelve al principio.",
          ],
        },
        {
          type: "list",
          title: "Qué oyes",
          items: [
            "Con más de una fuente, **Escucha** en el menú cambia entre ellas: **Grabación**, **Pista**, **YouTube**, **Spotify** o **Sin sonido**.",
            "**Sin sonido** sigue los BPM, con la cuenta de entrada. El vídeo de YouTube y Spotify suenan en su propio reproductor; el resaltado no los sigue.",
            "Un enlace para compartir de Dropbox suena como un archivo subido, y también uno de Google Drive en las apps de teléfono y tableta, no en un navegador. Un enlace de OneDrive puede no sonar, y la app dice cómo compartirlo.",
            "Para oír la grabación sin internet, toca **Guardar en el dispositivo** en **Opciones**, **Archivos**, o **Descargar el audio** en una setlist para todas sus canciones.",
          ],
        },
        { type: "p", text: "En **Opciones**, **Archivos**, un enlace de YouTube, Spotify o de acordes se abre dentro de la app en teléfono o tableta, y en otra pestaña en el ordenador. La música se queda con su página: si vas a otra parte de la app se para, y durante unos segundos ofrece **Reanudar**. Sigue sonando con el teléfono bloqueado o con otra app delante." },
        { type: "note", tone: "tip", text: "Si no se abre nada, la app dice que no pudo abrir la canción y que revises la grabación o los enlaces. Si un enlace falla en el reproductor, **Abrir el enlace** lo abre fuera." },
      ],
    },
    {
      id: "my-notes-and-files",
      title: "Mis notas y archivos en una canción",
      summary: "Añade notas privadas a una canción, una línea, una palabra o un acorde, y guarda tus propios archivos, que nadie más ve.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["notas personales", "notas privadas", "mis notas", "anotaciones", "mis archivos", "grabación propia"],
      related: ["read-a-song", "stage-mode", "suggest-a-change-to-a-song"],
      body: [
        { type: "note", tone: "privacy", text: "Tus notas y archivos son solo tuyos: nadie más de la banda los ve, tampoco los admins. La canción de la banda no cambia para los demás." },
        {
          type: "steps",
          title: "Añade una nota",
          items: [
            "Abre la canción, en su página o mientras tocas. Mantén pulsada una línea, o un compás del cuadro, medio segundo y toca **Nota para mí**.",
            "O toca **Añadir nota**: está en **Mis ajustes**, en el menú de la canción (mientras tocas el botón es **Nota**). **Mis notas** se activan solas; la primera vez una hoja explica qué son: toca **Continuar**.",
            "Una barra abajo de la pantalla dice **Toca la línea donde quieres la nota**: toca la línea que quieras, o **Toda la canción** para una nota sobre toda la canción. **Cancelar** para salir.",
            "Mientras diriges una canción, mantener pulsada una línea pide mover a la banda: toca **Opciones** y luego **Nota**.",
            "El mismo menú copia las palabras: **Copiar la línea** o **Copiar toda la letra** (con Mis notas activadas, mantener pulsada una línea abre este menú en lugar de seleccionar el texto).",
            "Para una línea, elige a qué se refiere la nota: **Toda la línea**, una de sus palabras o uno de sus acordes.",
            "Escribe en **Mi nota** y toca **Guardar nota**.",
            "**Nota guardada en «…»** te dice dónde quedó.",
          ],
        },
        {
          type: "list",
          items: [
            "Tus notas aparecen debajo de su línea, resaltadas. Las notas sobre toda la canción aparecen encima de la letra.",
            "Toca una nota para cambiarla o toca **Eliminar nota**: desaparece al momento, con **Nota eliminada** y **Deshacer** durante 10 segundos. Cerrar una nota con palabras cambiadas pregunta antes “¿Guardar los cambios?”.",
            "Mientras eliges la línea de una nota nueva, Atrás (o Esc) solo cancela la elección: la letra sigue abierta.",
            "Una nota se queda en su línea aunque un admin edite los acordes o mueva secciones. Si su línea ya no está en la canción, pasa arriba para que no se pierda.",
            "Desactiva **Mis notas** para ocultarlas, por ejemplo en el escenario. El interruptor se guarda en este dispositivo.",
          ],
        },
        {
          type: "steps",
          title: "Añade un archivo tuyo",
          items: [
            "Con **Mis notas** activado, toca **Añadir archivo** y elige una grabación o una partitura.",
            "Aparece como una etiqueta debajo de la barra. Tócala para abrirlo; toca su X y confirma para quitarlo.",
          ],
        },
        { type: "p", text: "Para compartir una nota con la banda, toca **Sugerir a la banda** en la hoja de la nota. Le llega al admin como sugerencia, con la línea en la que estaba." },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "Mientras tocas, la barra muestra **Nota** y un icono para **Añadir archivo**, así que cabe en una fila encima de la letra." }],
        },
      ],
    },
    {
      id: "my-pencil",
      title: "Escribir en una canción con mi lápiz",
      summary: "Marca una respiración, una nota tenida, una palabra que recordar o dibuja a mano sobre la letra o el cuadro: para ti o, si eres admin, para toda la banda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["lápiz", "escribir en la canción", "resaltar", "marcador", "respiración", "dibujar", "anotaciones", "mis marcas", "goma", "marcas de la banda", "para la banda"],
      related: ["read-a-song", "my-notes-and-files", "chord-editor"],
      body: [
        { type: "note", tone: "privacy", text: "Lo que escribes para ti es solo tuyo: nadie más de la banda lo ve, tampoco los admins. Un admin también puede escribir **Para la banda**: esas marcas las ve toda la banda, en azul, y solo las cambian los admins." },
        {
          type: "steps",
          items: [
            "En la página de la canción, toca **Mi lápiz** arriba. Si la canción está sonando, se para.",
            "Elige una herramienta en la parte de abajo y toca una palabra o un compás. Con **Marca**, **Círculo**, **Más** y **Menos** también puedes arrastrar sobre varios.",
            "**Texto** escribe una o dos palabras donde tocas; arrástralas para moverlas. **Dibujar** dibuja con un dedo, y dos dedos mueven la página.",
            "**Goma** borra: toca una marca o arrastra sobre varias. **Deshacer** quita el último paso.",
            "Admins: debajo de la línea de ayuda elige **Para la banda** (azul) o **Solo yo** (rosa). Se abre en **Para la banda**. **Goma** y **Deshacer** tocan solo las elegidas.",
            "Toca **Listo** para dejar el lápiz.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "El marcador es **Amarillo**, **Azul** o **Violeta**. **Respirar** aparece si cantas; los demás tienen **Stop** en su lugar.",
            "Cuando un admin corrige la letra, tus marcas siguen en sus palabras. Si una palabra o un compás ya no está, el lápiz dice cuántas marcas tenía, con **Borrar**.",
            "Tus marcas están en tu cuenta: las encuentras en tus otros dispositivos, también sin señal. Mientras tocas las lees; si apagas **Mis notas**, se esconden.",
            "Lo que escribió la banda sale en azul, con una línea azul bajo el marcador. Puedes escribir lo tuyo encima, y no moverlo ni borrarlo. **Marcas de la banda** en **Mis ajustes** lo oculta.",
            "¿Más que decir? Un texto más largo sigue en una nota: consulta [[my-notes-and-files]].",
            "El lápiz también escribe en las páginas de un PDF o de fotos: toca antes **Partitura**. Una marca se queda en su página, aunque un admin cambie el orden. Si la página se quita, el lápiz dice cuántas marcas tenía.",
          ],
        },
      ],
    },
    {
      id: "score-pages",
      title: "Las páginas de una partitura, y páginas que siguen la canción",
      summary: "Añade un PDF o fotos y ordena las páginas. Si la canción también tiene su letra o su cuadro en BandWith, las páginas pueden moverse con ella.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "partitura", "páginas", "fotos", "orden de las páginas", "seguir la música", "pasar página", "girar"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording"],
      body: [
        {
          type: "steps",
          title: "Añadir las páginas",
          items: [
            "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema** y luego **Detalles**. En **Archivos**, toca **Partitura** y elige un PDF o fotos, hasta 20 MB cada uno.",
            "**Añadir páginas**, al final de la fila, añade más: hasta 40 por canción.",
            "Toca una página para **Girar a la derecha**, **Mover antes**, **Mover después** o **Quitar página**. Una foto tiene además **Papel más blanco**, que quita las sombras; **Foto como se tomó** vuelve atrás.",
            "Para cambiar el orden, mantén pulsada una página y arrástrala a su nuevo sitio.",
            "Toca **Guardar**.",
          ],
        },
        {
          type: "steps",
          title: "Hacer que sigan la canción",
          items: [
            "Comprueba que la canción tenga su letra o su cuadro en BandWith, con sus secciones: son lo que mueve las páginas. Con solo un PDF o fotos, **Seguir la música** no aparece: las páginas se quedan quietas y las desplazas tú. **Añadir letra y acordes**, debajo de las páginas, es el camino para añadirlos.",
            "Debajo de las páginas, toca **Seguir la música**: se abre **Dónde empieza cada parte**.",
            "Toca la página donde empieza la parte que te dice. Después te pide la siguiente.",
            "Una parte que vuelve se lee en el mismo sitio. Toca la página solo si está escrita otra vez.",
            "Toca **Listo** y luego **Guardar**.",
          ],
        },
        {
          type: "list",
          title: "Mientras lees",
          items: [
            "Cuando tocas **Tocar** en la página de la canción, la parte que suena se ilumina y la página va hasta ella.",
            "Con dos dedos agrandas las páginas.",
            "“Estas páginas no se mueven mientras suena.” quiere decir que nadie ha mostrado dónde empiezan las partes: los admins tienen al lado **Mostrar dónde empieza cada parte**.",
            "Las páginas que se quedan quietas se desplazan con el dedo. Un pedal o un teclado (flechas, Re Pág, Av Pág) también las pasa; después de la última, la pantalla pasa a la canción siguiente. Mientras la canción suena, quien dirige mantiene pisado el pedal para cambiar de canción.",
            "En un PDF, **Abrir PDF** abre el archivo fuera de la página.",
          ],
        },
        { type: "p", text: "Los admins lo hacen para la banda. En una canción tuya, en [[my-songs]], lo haces para ti." },
      ],
    },
    {
      id: "suggest-a-song",
      title: "Sugiere una canción nueva",
      summary: "Propón una canción para el repertorio; un admin la aprueba o la rechaza.",
      roles: ["member"],
      kind: "task",
      keywords: ["proponer canción", "sugerir canción", "petición de canción", "idea de canción"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, en **Canciones**, toca **Sugerir**.",
            "Escribe el **Título de la canción \\*** (el único campo obligatorio) y el **Artista original**. Para que la banda la escuche, pega un enlace en **Enlace (YouTube, Spotify o una grabación)**.",
            "Toca **Sugerir**. La hoja se cierra y se abre la página de la canción.",
          ],
        },
        {
          type: "list",
          title: "Qué pasa después",
          items: [
            "La canción aparece en el Repertorio con la etiqueta **Sugerida**, para todos los de la banda.",
            "Los admins de la banda reciben una push: «Canción sugerida · …». Varias canciones sugeridas en menos de un minuto envían una sola push.",
            "Cuando un admin la aprueba, pasa a **Aprendiendo** y recibes una push. Si se rechaza, la canción y sus archivos se eliminan, y recibes una push con el motivo del admin si lo ha dado.",
          ],
        },
        {
          type: "p",
          text: "La hoja lo dice: «Los admins ven tu sugerencia y la añaden a las canciones de la banda.» Para una canción que ya está en la biblioteca, envía letra, acordes o un tono nuevo con [[suggest-a-change-to-a-song]].",
        },
      ],
    },
    {
      id: "suggest-a-change-to-a-song",
      title: "Sugiere un cambio en una canción",
      summary: "Envía al admin una corrección de la letra o de los acordes, un tono, tempo o duración nuevos, o una nota para toda la banda.",
      roles: ["member"],
      kind: "task",
      keywords: ["corrección", "corregir letra", "corregir acordes", "nota para la banda", "proponer cambio"],
      related: ["my-song-suggestions", "review-song-suggestions", "my-notes-and-files"],
      body: [
        {
          type: "steps",
          items: [
            "En el repertorio, toca la canción, abre el menú, luego **Opciones** y **Sugerir un cambio**. La canción se abre en el editor tal como está ahora, con **Tu sugerencia** debajo del título.",
            "En **Letra y acordes**, toca una palabra, luego **Acorde**, y elige el acorde. Ahí también se cambian la letra y las secciones, como en [[chord-editor]].",
            "En **Cuadro**, cambia los compases. Una sugerencia puede cambiar el cuadro de la banda, no quitarlo.",
            "En **Detalles**, pon un nuevo **Tono**, **BPM** o **Duración**. También hay una **Nota para toda la banda** y, si ayuda, un **Mensaje para los admins (opcional)**.",
            "Toca **Enviar a los admins** (**Enviar** en el móvil). La app dice «Enviado. La canción de la banda cambia cuando los admins lo acepten.»",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "La canción de la banda sigue igual para todos hasta que el admin acepta tu sugerencia.",
        },
        {
          type: "p",
          text: "Quién canta cada línea aquí solo se lee: «Para cambiar quién canta una línea, escríbelo en el mensaje para los admins.» Las grabaciones, las páginas de la partitura y los colores tampoco pueden ir en una sugerencia.",
        },
        {
          type: "p",
          text: "Si sales sin enviar, la app guarda un borrador en este dispositivo: «Borrador conservado. Aún no enviado.» Vuelve la próxima vez que sugieras un cambio a esa canción, con **Descartar** para tirarlo. ¿Descartado por error? **Recuperar** está ahí hasta que salgas del editor. Si la banda ha cambiado la canción desde entonces, la app lo dice: enviada así, tu versión ocupa el lugar de la nueva.",
        },
        {
          type: "p",
          text: "También puedes partir de una de tus notas: ábrela y toca **Sugerir a la banda**. La nota se envía con la línea en la que estaba.",
        },
        {
          type: "p",
          text: "La letra y el cuadro llegan como una sola sugerencia; el tono, el tempo y la duración nuevos, como otra; la nota, aparte. Los admins reciben una push con el nombre del tipo: «Corrección de la letra · …», «Corrección de acordes · …» o «Nota para la banda · …».",
        },
      ],
    },
    {
      id: "my-song-suggestions",
      title: "Sigue o retira tus sugerencias",
      summary: "Mira cuáles de tus sugerencias están pendientes, cuáles se han aceptado, y retira una.",
      roles: ["member"],
      kind: "task",
      keywords: ["mis sugerencias", "retirar", "estado de la sugerencia", "pendiente"],
      related: ["suggest-a-song", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, en **Canciones**, toca **Mis sugerencias**. Su línea indica cuántas esperan al admin. También lo dice la página de la canción, con **Tu sugerencia está pendiente**: tócalo para abrir la sugerencia.",
            "**Pendientes** muestra las que siguen abiertas; **Revisadas** muestra el resto con su resultado.",
            "Toca una para verla. **Cambios**, **Antes** y **Después** muestran la diferencia; una revisada muestra el motivo del admin si lo ha dado.",
            "Para retirar una sugerencia pendiente, toca **Retirar la sugerencia** y luego otra vez **Retirar la sugerencia** para confirmar, o **Mantener**. Vuelves a donde estabas, y la sugerencia queda en **Revisadas** como **Retirada**.",
          ],
        },
        {
          type: "table",
          head: ["Etiqueta", "Significado"],
          rows: [
            ["**Pendientes**", "Aún no se ha revisado."],
            ["**Aceptado**", "Aplicada tal como la enviaste."],
            ["**Aceptada con cambios**", "El admin la aplicó con sus propios cambios."],
            ["**No aceptada**", "Rechazada."],
          ],
        },
        { type: "note", tone: "warning", text: "Al retirar una canción nueva sugerida se eliminan la canción y los archivos que adjuntaste. Los admins dejan de verla." },
      ],
    },
    {
      id: "review-song-suggestions",
      title: "Revisa las sugerencias de los miembros",
      summary: "Acepta, acepta con cambios o rechaza lo que sugieren los miembros, con un motivo opcional.",
      roles: ["admin"],
      kind: "task",
      keywords: ["revisar", "aprobar", "rechazar", "sugerencias de los miembros", "moderar"],
      related: ["suggest-a-change-to-a-song", "suggest-a-song", "edit-or-delete-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, en **Canciones**, toca **Sugerencias de los miembros** (muestra «… por revisar»). También puedes tocar la push que has recibido.",
            "En **Pendientes**, toca una sugerencia. Indica quién la sugirió y cuándo, con su mensaje.",
            "Mira **Cambios**: la canción tal como se lee, con lo nuevo marcado y lo que se va tachado, y los compases que cambian en el cuadro. **Antes** y **Después** muestran cada versión entera. Para una canción nueva, una lista muestra lo que tiene, para revisarlo antes de decidir: **Letra**, **Cuadro de acordes** y **Partitura** se abren con **Abrir**, y **Grabación** suena con **Reproducir 2:58** (su duración).",
            "Si quieres, escribe un **Motivo (opcional, lo verá …)**.",
            "Toca **Aceptar**, **Aceptar con cambios** o **Rechazar**. La app dice qué ha pasado («Aceptado. Ahora lo tiene toda la banda.») y te lleva a donde estabas.",
          ],
        },
        {
          type: "table",
          head: ["Botón", "Qué pasa"],
          rows: [
            ["**Aceptar**", "El cambio se aplica a la canción de la banda. Una canción nueva pasa a Aprendiendo."],
            ["**Aceptar con cambios**", "La sugerencia se abre en el editor de la canción: corrige la letra, los acordes o el cuadro y toca **Aceptar con estos cambios** (**Aceptar** en el móvil); si tocas **Atrás** con cambios, pregunta **¿Conservar tus cambios?**, con **Conservar** y **Descartar**. Una nota se abre como texto. Para una canción nueva, se abre la hoja **Información de la canción**: cambia lo que necesites y toca **Guardar**, y la canción se acepta tal como la editaste."],
            ["**Rechazar**", "No cambia nada. Una canción nueva sugerida se elimina, con sus archivos."],
          ],
        },
        {
          type: "list",
          items: [
            "El miembro recibe una push con el resultado y tu motivo.",
            "Si la canción ha cambiado después de la sugerencia, la pantalla avisa de que estás comparando con su versión actual. Si alguien guardó la canción después de que abrieras la sugerencia, al aceptar un cambio en la letra o los acordes no se acepta nada: **La canción cambió mientras tanto** muestra las dos versiones. Toca **Mantener** (la sugerencia sigue en espera) o **Usar la sugerencia** (**Usar tu versión** si estabas aceptando con cambios). Si la banda cambió el cuadro después de enviarse la sugerencia, **Aceptar** abre antes **El cuadro de la banda cambió**, con la misma elección: usar la sugerencia sustituye todo el cuadro.",
            "Una nota para la banda se añade a las notas de la canción. Un tono, tempo o duración nuevos muestran sus valores, y **Aceptar** los pone en la canción. Para un tempo nuevo en una canción con mapa de tempo o grabación, el botón es **Aplicar en Información de la canción** y la línea de arriba dice por qué: abre **Información de la canción** con los valores nuevos, para revisarlos, y al guardar allí se acepta.",
            "Las líneas con tiempos los conservan cuando aceptas palabras nuevas; si alguna necesita marcarse de nuevo, la app dice cuáles, para hacerlo en **Pista**. Quién canta cada línea queda como lo tiene la banda. Con la versión de una canción hecha por un miembro, una línea cambiada puede perder su cantante: la pantalla lo avisa antes de que aceptes.",
            "Una sugerencia que incluye un cifrado también sustituye el cifrado de la canción.",
            "Las sugerencias revisadas se quedan en **Revisadas**. Una lista larga muestra primero las más recientes: toca **Cargar sugerencias anteriores** al final para ver el resto.",
            "Mientras la lista se carga, lo dice. Si no se puede cargar, dice «No se pudieron cargar las sugerencias» con **Reintentar**, nunca que no hay nada que revisar.",
            "Una canción que un miembro propone practicar abre **Pedir que la practiquen**, ya relleno: **Enviar** o **Ahora no**. Mira [[stage-mode]].",
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "Las sugerencias se abren en el segundo panel, junto al Repertorio." },
          ],
        },
        { type: "shot", id: "music-suggestions", caption: "Una corrección de la letra con Cambios, Antes y Después, y los botones de revisión." },
      ],
    },
    {
      id: "build-a-setlist",
      title: "Crea una setlist",
      summary: "Crea una setlist en el Repertorio, añade canciones a cada set, ordénalas y guarda.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nueva setlist", "crear setlist", "lista de canciones", "orden del concierto", "playlist"],
      related: ["setlists-and-sets", "setlist-key", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist", "music-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, toca **Setlists** y luego **Nueva setlist**.",
            "Escribe un **Nombre de la setlist \\***, por ejemplo Noche de jazz 1.er set, y toca **Crear setlist**.",
            "La nueva setlist se abre, con el selector de canciones delante.",
            "Busca, o toca la etiqueta de un género para filtrar, marca las canciones y toca **Añadir**. Para añadir más después, abre la setlist, toca **Editar** y luego **Añadir canciones**. Para una sola canción, el camino corto está en su página: **Opciones**, **Más**, **Añadir a una setlist**. Va al final del último set.",
            "Para un segundo set, toca **Nuevo set**: se crea el Set 2 y se abre **Añadir canciones** para él. A partir de ahí cada set tiene su propio **Añadir canciones al Set …** debajo de sus canciones.",
            "Para mover una canción, mantenla pulsada y arrástrala dentro de su set. Para pasarla a otro set, toca :move: en su fila y elige el set. Toca la X de una fila para quitarla.",
            "Si quieres, cambia el **Nombre de la setlist** arriba.",
            "Toca **Guardar**: está apagado hasta que cambia algo. Luego la setlist se abre en su propia página, con **Tocar**.",
          ],
        },
        {
          type: "list",
          title: "Qué muestra el editor",
          items: [
            "**Orden de la setlist (… canciones)** con la duración **Total**.",
            "Con más de un set, cada set es un bloque: **Set 1**, **Set 2**… con sus canciones y su duración, y su propio **Añadir canciones al Set …**.",
            "El botón ••• de un set (**Opciones de Set …**) tiene **Subir el set**, **Bajar el set** y **Quitar set**. Quitar un set saca sus canciones de la setlist; siguen en la biblioteca.",
            "Cuántas canciones no tienen duración: añádela con Editar para tener un total exacto.",
          ],
        },
        { type: "p", text: "Al guardar, los miembros activos de la banda reciben una sola push con lo que ha cambiado, por ejemplo «Setlist actualizada · Rooftop set» y «Leo M.: 2 canciones movidas, 1 añadida.» Un cambio de nombre solo se menciona cuando no ha cambiado ninguna canción." },
        { type: "p", text: "Para repasarlo entero, abre la setlist y toca **Tocar la setlist**: se abre la página de cada canción, una tras otra, y la siguiente empieza sola. En las **Opciones** de la setlist, **La siguiente canción empieza sola** lo desactiva, solo para esa setlist. Una canción con pista tiene además su propia opción: la flecha junto a la tonalidad dice que la siguiente empieza sola, y la pausa, que te espera. O toca una canción: su página se abre con la anterior y la siguiente abajo, y al deslizar cambias de canción. Puede hacerlo cualquiera de la banda (consulta [[read-a-song]])." },
        { type: "p", text: "También puedes empezar en bandwith.fun, con el creador de setlists gratuito: toca allí **Llévalo a BandWith**. Con una cuenta nueva, sus canciones están en tu repertorio y la setlist queda lista cuando se crea la banda. Con una cuenta que ya tienes, la app muestra **Tu setlist está aquí**: desde ahí la añades a tu banda (tienes que ser su admin), o **Ahora no** y la encuentras después en Canciones y setlists." },
        { type: "note", tone: "tip", text: "Si sales del editor con cambios sin guardar, se te pregunta «¿Guardar los cambios de la setlist?» con **Guardar**, **Descartar** y **Seguir editando**." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Crea, edita, renombra y elimina setlists." },
            { role: "member", text: "Abre las setlists solo para leer: el orden, los sets, las tonalidades y la duración, **Tocar la setlist** y, en **Opciones**, **Exportar setlist en PDF**. Sin Editar ni Guardar." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "La setlist se abre en el segundo panel, junto a la lista de setlists." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "El editor de setlists, set por set, cada uno con su propio Añadir canciones." },
      ],
    },
    {
      id: "setlist-key",
      title: "Tocar una canción en otra tonalidad en una setlist",
      summary: "Una setlist puede tener su propia tonalidad para una canción. La canción y los demás setlists se quedan como están.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["tonalidad de la setlist", "otra tonalidad", "tonalidad solo aquí"],
      related: ["build-a-setlist", "transpose-and-tempo", "setlists-and-sets"],
      body: [
        {
          type: "steps",
          items: [
            "Abre la setlist, en el repertorio o desde su concierto. La tonalidad de cada canción está al final de su fila.",
            "Toca la tonalidad. Se abre **Tono en esta setlist**: − y + la mueven de semitono en semitono.",
            "Toca **Listo**. La nueva tonalidad queda guardada para toda la banda, solo en esta setlist. Si la cambias desde un concierto, la hoja dice cuántos otros conciertos o ensayos próximos usan esta setlist: también reciben la tonalidad.",
          ],
        },
        {
          type: "list",
          items: [
            "La fila muestra la nueva tonalidad y, justo después, a cuántos semitonos está de la de la canción: **D +2**. Igual en la página de la canción, en el escenario, en los ensayos y en el PDF de la setlist. Abierta desde esta setlist y mientras tocas, la canción muestra los acordes en esa tonalidad.",
            "Para volver a la tonalidad de la canción, abre de nuevo el panel: un botón bajo la tonalidad lo hace con un toque.",
            "Tu tonalidad (**Mi tonalidad**) cuenta desde la que usa la setlist, y sigue siendo solo tuya.",
            "Una grabación y una partitura en PDF o en fotos no cambian de tono. Una pista de hasta 7 minutos cambia con la canción cuando has dicho en qué tono está el archivo (**Pista**, **Sonido**, **Este archivo está en**); hasta entonces también se queda como está. El panel dice qué se queda.",
          ],
        },
        { type: "note", tone: "warning", text: "**Los miembros necesitan BandWith 2.0 o posterior para ver este tono.** Una app más antigua sigue mostrando la tonalidad de la canción." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Cambia la tonalidad de cualquier canción en las setlists de la banda." },
            { role: "member", text: "Ve en qué tonalidad se toca cada canción. No puede cambiarla." },
          ],
        },
      ],
    },
    {
      id: "setlists-and-sets",
      title: "Setlists, sets y setlists guardadas",
      summary: "Cómo se relacionan con los conciertos las setlists, los sets que contienen y las setlists guardadas.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["sets", "set 1", "set 2", "plantilla", "setlist guardada", "setlist del concierto", "reservas", "nombre del set", "bises"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "Una setlist es una lista ordenada de canciones de la banda, dividida en sets (Set 1, Set 2…), por ejemplo antes y después de un descanso. Una canción está una vez en una setlist." },
        {
          type: "list",
          items: [
            "Los sets funcionan igual en el Repertorio, en el formulario del concierto y en el resumen del concierto: cada set es un bloque con su propio **Añadir canciones al Set …**, y **Nuevo set** debajo del último crea el siguiente set.",
            "Para mover una canción a otro set, toca :move: en su fila y elige el set, o **Nuevo set** para darle un set propio al final. Añadirla desde **Añadir canciones al Set …** de otro set también la mueve: las canciones de otro set muestran **En el Set …** y, una vez marcadas, **Se mueve desde el Set …**.",
            "El botón ••• de un set lo sube, lo baja o lo quita. Los sets se numeran en orden; un set sin canciones no se guarda.",
            "El mismo botón ••• tiene **Ponle nombre al set**: el nombre lo lee toda la banda.",
            "**Añadir reservas**, junto a **Nuevo set**, crea las **Reservas**: canciones para cuando haya tiempo. Van marcadas con **+**, no cuentan en las canciones ni en el total, y la reproducción de la setlist y Live se paran antes. Toca una para tocarla; **Siguiente** te devuelve a donde iba la setlist.",
            "Todas las setlists del Repertorio son setlists guardadas. Un concierto las ofrece en **Empezar con una setlist guardada** (**Reemplazar con una setlist guardada** cuando el concierto ya tiene canciones): primero las creadas en el Repertorio y luego **De otros conciertos**.",
            "Cuando cargas una setlist guardada en un concierto, el concierto recibe su propia copia, con el nombre del concierto (por ejemplo «Setlist Rooftop Session»). Cambiar después la setlist del concierto no cambia la que cargaste.",
            "Todas las setlists de concierto aparecen también en el Repertorio, en **Setlists**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita setlists en todas partes: en el Repertorio, el formulario del concierto, el resumen del concierto y la pantalla de la canción." },
            { role: "member", text: "Lee todas las setlists de la banda. Solo los admins pueden editar setlists." },
          ],
        },
      ],
    },
    {
      id: "attach-a-setlist-to-a-gig",
      title: "Asigna una setlist a un concierto",
      summary: "Añade canciones o una setlist guardada mientras creas o editas un concierto.",
      roles: ["admin"],
      kind: "task",
      keywords: ["asignar setlist", "canciones del concierto", "setlist guardada", "nuevo set", "setlist del evento", "plantilla"],
      related: ["edit-a-gig-setlist", "setlists-and-sets", "create-a-gig"],
      body: [
        {
          type: "steps",
          items: [
            "Crea un concierto (consulta [[create-a-gig]]). Para un concierto que ya tienes, ábrelo y usa su sección **SETLIST**, que funciona igual.",
            "En un concierto nuevo, toca **Setlist** en **Añade solo lo que necesites**.",
            "Para partir de una setlist guardada, toca **Empezar con una setlist guardada** y elige una. Cuando ya hay canciones, el mismo botón dice **Reemplazar con una setlist guardada**.",
            "Para añadir canciones, toca **Añadir canciones**, márcalas y toca **Añadir**. Si una canción aún no está en la biblioteca, escribe su título y toca **Añadir “…” como canción nueva**.",
            "Para otro set, toca **Nuevo set**: se abre **Añadir canciones** para él. Cada set tiene su propio **Añadir canciones al Set …**; su botón ••• lo mueve o lo quita.",
            "Guarda el concierto.",
          ],
        },
        { type: "p", text: "El concierto recibe su propia setlist, con el nombre del concierto. Cuando editas un concierto, su setlist se actualiza y la formación recibe una sola push con lo que ha cambiado. **Quitar setlist**, en **Editar**, la quita del concierto; sigue en **Setlists**, con sus canciones. Hace falta conexión." },
        { type: "note", tone: "tip", text: "Si el concierto no tiene setlist, su resumen dice **SIN SETLIST**; los admins pueden añadir canciones ahí mismo (consulta [[edit-a-gig-setlist]])." },
      ],
    },
    {
      id: "edit-a-gig-setlist",
      title: "Edita la setlist de un concierto",
      summary: "Reordena, añade y quita canciones desde el resumen del concierto, sin abrir el formulario de edición.",
      roles: ["admin"],
      kind: "task",
      keywords: ["reordenar canciones", "resumen del concierto", "nuevo set", "mover canción a otro set", "arrastrar canciones"],
      related: ["attach-a-setlist-to-a-gig", "music-notifications", "gig-workspace"],
      body: [
        {
          type: "steps",
          items: [
            "Abre un próximo concierto. La sección **SETLIST** del resumen muestra una vista previa: el número de canciones junto al título y las primeras canciones (con sets, el nombre de cada set, cuántas tiene y sus primeras canciones).",
            "Toca **EDITAR** junto a **SETLIST**. La setlist se abre en una hoja.",
            "Para mover una canción dentro de su set, mantenla pulsada y arrástrala. Con un teclado, pon el foco en su asa y usa las flechas arriba y abajo. Para pasarla a otro set, toca :move: en su fila y elige el set.",
            "Para quitar una canción, toca su X (**Quitar canción**).",
            "Para añadir canciones, toca **Añadir canciones** debajo del set (**Añadir canciones al Set …** cuando hay varios). Marca las canciones y toca **Añadir**. Las que ya están en ese set muestran **En el set**; las de otro set muestran **En el Set …** y pasan aquí al marcarlas.",
            "Para otro set, toca **Nuevo set** debajo del último. El botón ••• de un set tiene **Subir el set**, **Bajar el set** y **Quitar set**.",
            "Toca **Guardar** en la barra **Cambios sin guardar**, o **Cancelar** para descartar los cambios.",
          ],
        },
        {
          type: "list",
          items: [
            "No se guarda nada hasta que tocas **Guardar**. Entonces la formación del concierto (todos los que no han rechazado) recibe una sola push, por ejemplo «Setlist actualizada · Rooftop Session» y «Leo M.: 1 canción movida, 1 añadida.»",
            "Un concierto que aún no tiene setlist recibe una al guardar, con el nombre del concierto.",
            "Si sales del concierto con cambios sin guardar, se te pregunta «¿Guardar los cambios de la setlist?».",
            "**+ … canciones más** debajo de la vista previa, o **Ver canciones** cuando ya están todas, abre la setlist completa para leerla, como en **Setlists**, con **Tocar la setlist** y **Editar** abajo. **Opciones** (•••), arriba, tiene **Nuevo ensayo**, con las mismas canciones, y **Exportar setlist en PDF**. Si no has cambiado nada, **Listo** vuelve de **Editar** a la lectura.",
            "El resumen nunca edita la setlist: ahí no hay asas ni X. La página de un presupuesto no tiene sección de setlist; las canciones de un ensayo se abren con **EDITAR** junto a su título, como **CANCIONES DE MAÑANA**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita la setlist de los conciertos de la banda con **EDITAR** junto a **SETLIST**." },
            { role: "member", text: "Ve las primeras canciones en el resumen y la setlist completa con **+ … canciones más** o **Ver canciones**. Ahí tiene **Tocar la setlist** y, en **Opciones**, **Exportar setlist en PDF**, pero no Editar. Sin setlist, la hoja dice «El admin de la banda aún no ha añadido una setlist.»" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "web"], text: "En una pantalla ancha, la página del concierto tiene su propia pestaña **SETLIST** junto a **RESUMEN**, **RIDER Y ESCENARIO** y **DINERO**. Se abre para leer, con **Tocar la setlist** y, para los admins, **Editar** junto al título. **Editar** abre el editor ahí mismo: arrastra, quita y añade canciones, y luego **Guardar**. Si no has cambiado nada, **Listo** vuelve atrás." }],
        },
      ],
    },
    {
      id: "export-a-setlist-pdf",
      title: "Exporta una setlist en PDF",
      summary: "Haz un PDF de una setlist para imprimirlo o enviarlo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "imprimir setlist", "compartir setlist", "descargar"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, toca **Setlists** y abre una setlist. O ábrela desde un concierto: **+ … canciones más** o **Ver canciones** debajo de la vista previa o, en una pantalla ancha, la pestaña **SETLIST**.",
            "Toca **Opciones** (•••) arriba a la derecha y luego **Exportar setlist en PDF**.",
            "En un móvil, elige adónde enviarlo en el menú de compartir. En la web, el PDF se descarga.",
          ],
        },
        { type: "p", text: "El PDF incluye el nombre de la banda, el nombre de la setlist y cada canción con su artista, tono, BPM, duración y set. Desde un concierto, bajo el nombre de la setlist están el concierto y su fecha." },
        { type: "p", text: "En el Repertorio, **Exportar setlist en PDF** aparece en gris mientras la setlist está vacía." },
      ],
    },
    {
      id: "delete-a-setlist",
      title: "Elimina una setlist",
      summary: "Quita una setlist; las canciones se quedan en la biblioteca.",
      roles: ["admin"],
      kind: "task",
      keywords: ["quitar setlist", "borrar setlist"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "En el Repertorio, toca **Setlists** y abre la setlist.",
            "Toca **Opciones** (•••) arriba a la derecha y luego **Eliminar setlist**.",
            "La setlist sale de la lista y abajo aparece **Deshacer** durante 10 segundos.",
            "Toca **Deshacer** para recuperarla; después se elimina.",
          ],
        },
        { type: "note", tone: "warning", text: "Los conciertos que usan la setlist la pierden cuando se elimina. Las canciones se quedan en tu biblioteca. Una setlist asignada a un próximo concierto pregunta antes, indicando los conciertos, y esa eliminación no se puede deshacer." },
      ],
    },
    {
      id: "music-notifications",
      title: "Notificaciones sobre canciones y setlists",
      summary: "A quién se avisa de qué cuando cambian canciones, setlists y sugerencias.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notificación", "setlist actualizada", "canción actualizada", "aviso"],
      related: ["build-a-setlist", "edit-a-gig-setlist", "review-song-suggestions", "notifications-inbox"],
      body: [
        {
          type: "table",
          head: ["Cambio", "A quién se avisa", "Cómo"],
          rows: [
            ["Se guarda la setlist de un concierto (resumen o formulario del concierto)", "La formación del concierto, salvo quien guarda", "Una push: «Setlist actualizada · <concierto>» con «2 canciones movidas, 1 añadida»"],
            ["Se guarda una setlist en el Repertorio", "Los miembros activos de la banda, salvo quien guarda", "Una push: «Setlist actualizada · <setlist>», o que se le ha cambiado el nombre"],
            ["Se edita una canción (formulario o editor de acordes)", "Los miembros activos de la banda, salvo quien guarda", "Una push: «Canción actualizada · <canción>» con los campos cambiados"],
            ["Canciones nuevas en la banda: añadidas, importadas o sugeridas y aceptadas", "Los miembros activos de la banda, salvo quien las añadió o sugirió", "Una sola push para todas las que llegan juntas, un par de minutos después de la última"],
            ["Se sugiere una canción o un cambio", "Los admins activos de la banda", "Push"],
            ["Se revisa una sugerencia", "El miembro que la hizo", "Push, con el motivo"],
            ["Se reordena la setlist mientras se toca", "La formación del concierto, salvo quien movió las canciones", "Una push: «Setlist actualizada · <concierto>», como al guardar en el resumen"],
          ],
        },
        { type: "p", text: "Los textos se escriben en el idioma de la app de cada persona." },
        { type: "p", text: "Un concierto abierto vuelve a cargar su setlist en cuanto un admin la cambia, así que los miembros ven el nuevo orden sin actualizar." },
      ],
    },
    {
      id: "music-what-members-can-do",
      title: "Qué pueden hacer admins, miembros y sustitutos con canciones y setlists",
      summary: "Una tabla de quién puede leer y quién puede cambiar el repertorio, las setlists y la pantalla de la canción.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["permisos", "derechos de los miembros", "solo admins", "solo lectura", "privacidad"],
      related: ["repertoire-overview", "suggest-a-change-to-a-song", "stage-mode", "who-sees-what"],
      body: [
        {
          type: "table",
          head: ["Acción", "Admin", "Miembro"],
          rows: [
            ["Leer todas las canciones, letras, acordes y archivos", "Sí", "Sí"],
            ["Añadir una canción a la biblioteca", "Sí, como en aprendizaje o lista", "La sugiere, como Sugerida"],
            ["Editar, transponer para la banda, editar acordes, eliminar una canción", "Sí", "No: sugiere un cambio"],
            ["Importar una lista de canciones", "Sí", "No"],
            ["Revisar sugerencias", "Sí, todas las de la banda", "Solo ve las suyas"],
            ["Mis notas y mis archivos", "Solo los suyos", "Solo los suyos"],
            ["Leer setlists y exportarlas en PDF", "Sí", "Sí"],
            ["Crear, editar, reordenar y eliminar setlists", "Sí", "No"],
            ["Abrir Live en un concierto, o Ensayar en un ensayo", "Sí, como líder", "Sí, como seguidor"],
            ["Mover la canción actual de la banda, reordenar en el escenario, iniciar la luz del pulso de la banda", "Sí", "No: avanza y usa la luz del pulso solo en su propio teléfono"],
          ],
        },
        { type: "note", tone: "privacy", text: "Los admins no ven las notas ni los archivos de los miembros. Los miembros solo ven sus propias sugerencias; los admins las ven todas." },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Un sustituto no es miembro de la banda: no tiene Repertorio ni puede abrir Live o Ensayar. Sus conciertos como sustituto muestran la fecha, los horarios, la sala, el papel y el caché ofrecido y, una vez contratado, la setlist del concierto y las canciones de sus ensayos. Junto a cada tono lee a cuántos semitonos está del de la canción, si la banda la toca en otro." },
          ],
        },
      ],
    },
    {
      id: "stage-mode",
      title: "La pantalla de la canción",
      summary: "Una pantalla negra para tocar, fácil de leer de un vistazo: la letra o los acordes de la canción actual, la setlist y, el día del concierto, el horario. Funciona en conciertos y en ensayos.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["escenario", "día del concierto", "en directo", "horario", "go live", "modo actuación", "ensayo", "Live", "ensayo en vivo", "acordes grandes", "solo letra", "pantalla completa", "opciones", "pedir que la practiquen", "para practicar"],
      related: ["live-lock", "lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Ábrela",
          items: [
            "El día del concierto, ábrelo y toca el botón grande **Live** de abajo, o **Live** arriba a la derecha cuando el botón de abajo dice otra cosa. Antes de ese día arriba dice **Practicar**: toca **Opciones** (•••) y luego **Live**.",
            "O, el día del concierto, toca **Live** en la tarjeta **Siguiente** de Inicio.",
            "En un ensayo el botón es **Ensayar**, desde media hora antes o en cuanto alguien lo empieza, y abre la misma pantalla. Antes dice **Practicar**: para **Ensayar**, toca **Opciones** (•••).",
            "Para salir, toca la X (**Salir de Live**) arriba a la derecha, o **Salir de Live** en **Opciones**. En un ensayo dice **Salir del ensayo**.",
          ],
        },
        {
          type: "list",
          title: "Qué hay en la pantalla",
          items: [
            "La pantalla se abre en la canción actual. Una franja arriba muestra quién guía, el lugar de la canción en la setlist y su título, la tonalidad y los BPM, luego **Siguiente** con el título de la siguiente, o **Última canción**.",
            "La canción ocupa el centro, en la vista que hayas elegido. Sigue a la banda cuando cambia la canción.",
            "Abajo están **Anterior**, **Siguiente** y, entre los dos, un botón que cambia según tu rol. El admin que dirige ve **Play** (en un ensayo, luego **Pausa**), o **Diriges tú** en una canción sin BPM, siempre con **Detener** al lado. Un miembro ve **Siguiendo**, **Volver ya** o **Seguir**.",
            "En la franja hay dos botones redondos: **Opciones**, con todo lo que no necesitas en cada pulso, y X (**Salir de Live**, o **Salir del ensayo**).",
            "Deslizar la canción hacia un lado también pasa a la canción siguiente o a la anterior; las flechas y Re Pág/Av Pág también, para los pedales pasapáginas. Mientras la canción suena o está en pausa, el pedal del líder mueve a toda la banda por secciones. Para pasar a otra canción con el pedal mientras esta suena, mantenlo pisado: una sola pulsación nunca lo hace.",
          ],
        },
        {
          type: "list",
          title: "La setlist y el horario",
          items: [
            "Toca la franja para abrir la setlist. Muestra **Live · …** (en un ensayo, **Ensayo · …**) con la fecha, el título del concierto, la sala y la ciudad.",
            "El horario: Montaje, Prueba de sonido, Show y Fin con sus horas, en el formato de tu idioma («21:00»). El siguiente aparece resaltado como **Siguiente · …**; los pasados se atenúan.",
            "El **Setlist**: cada canción tiene su número y su título, debajo el artista y la tonalidad con los semitonos, y a la derecha la duración. La canción actual está resaltada, la siguiente dice **A continuación**. Las canciones saltadas esta noche aparecen tachadas. Solo el dispositivo de la cabina tiene **Play** en cada fila (consulta [[stage-manager]]).",
            "Los botones de abajo son los de la canción, en el mismo sitio. **Luz del pulso** y **Cuenta** están en **Opciones**.",
            "Para volver a la canción, toca la pestaña **Canción**, junto a **Setlist**.",
            "En una pantalla en horizontal de al menos 1000 px de ancho, y en un dispositivo de doble pantalla abierto como un libro, la setlist se queda en una columna junto a la canción. Toca ahí una canción para ir a ella. Un móvil en horizontal solo tiene la franja.",
          ],
        },
        {
          type: "list",
          title: "En Opciones",
          items: [
            "La vista de la canción: **Letra**, **Letra y acordes**, **Cuadro de acordes**, **Partitura** o **Acordes grandes**. Solo aparecen las vistas que tiene la canción. Su página tiene en cambio **Letra**, **Cuadro** y **Partitura**, más **Acordes** para verlos sobre las palabras. **Acordes grandes** muestra solo el acorde de ahora y el siguiente, muy grandes, en una canción con acordes y BPM.",
            "**Tamaño del texto**: − y + hacen el texto de la canción más pequeño o más grande.",
            "**Mi tonalidad**: − y + mueven los acordes un semitono, solo para ti.",
            "**Resaltado en movimiento**: mientras la banda toca, se iluminan el acorde que toca ahora y la línea que se canta. Viene activado; desactívalo para ocultarlo en este dispositivo (consulta [[follow-the-tempo]]).",
            "**Luz del pulso** y **Cuenta**, en **Para ensayos** (consulta [[stage-click]] y [[count-in]]).",
            "**Detener la canción para todos**, visible mientras suena una canción o la cuenta, para quien dirige: la para con un toque, si te cuesta mantener pulsado **Detener**.",
            "**Mis notas** muestra tus notas privadas sobre la versión de la banda.",
            "**Pantalla completa** da a la canción toda la pantalla: desaparece la barra de estado del teléfono y, en un navegador, las barras del propio navegador donde este lo permite. La franja y los botones se quedan.",
            "**Salir de Live** (en un ensayo, **Salir del ensayo**) cierra la pantalla.",
          ],
        },
        {
          type: "list",
          title: "En un ensayo",
          items: [
            "La misma pantalla, con el título y la fecha del ensayo en la setlist.",
            "La setlist son las canciones del ensayo, en su orden. Si no se eligió ninguna, dice “Aún no hay canciones elegidas para este ensayo.”",
            "Letra, acordes, **Mi tonalidad**, tamaño del texto, la luz del pulso y **Mis notas** funcionan como en un concierto.",
            "El admin dirige y los miembros siguen, por internet y por Bluetooth, como en un concierto. Cualquiera que esté en el ensayo puede abrirlo.",
            "Sin horario del día (ni montaje, prueba, concierto o fin) y sin **Saltar una canción**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "La pantalla en una canción: la franja arriba, la canción con sus acordes, y Anterior, el botón del centro y Siguiente abajo." },
        { type: "shot", id: "music-rehearsal-live", caption: "La pantalla en un ensayo: las canciones del ensayo y los acordes de la canción actual, sin horario." },
        {
          type: "list",
          title: "El temporizador del ensayo",
          items: [
            "El admin toca **Empezar el ensayo** en la pantalla de la canción. El reloj corre para toda la banda: los miembros lo ven pero no lo controlan.",
            "**Pausar temporizador** detiene el reloj (un descanso no cuenta) y **Reanudar temporizador** sigue; la canción tiene su propia **Pausa**. **Terminar** pregunta antes: **Seguir** o **Terminar ahora**.",
            "Al final todos ven el **Resumen del ensayo**: el tiempo ensayado sin descansos y las canciones tocadas (cada canción en pantalla mientras corría el reloj cuenta una vez). El admin aún puede **Reanudar el ensayo**.",
            "La sesión se guarda: cerrar la pantalla o reiniciar la app la mantiene, y la página del ensayo la muestra en **SESIÓN DE ENSAYO**. Un ensayo recurrente tiene una sesión por fecha.",
            "Sin internet el reloj del admin sigue y se guarda al volver a estar en línea. En un móvil de doble pantalla plegado como un portátil, la pantalla del suelo muestra el reloj y, para el admin, **Pausar temporizador** / **Reanudar temporizador** y **Terminar el ensayo** (pregunta: **¿Terminar el ensayo?**, **Seguir** o **Terminar ahora**). Una tarjeta encima de los botones dice la siguiente canción. Terminado el ensayo, **Resumen** vuelve a abrir el resumen, que siempre aparece sobre la pantalla de la canción.",
          ],
        },
        {
          type: "list",
          title: "Notas del ensayo",
          items: [
            "En la pantalla de la canción toca **Marcar** cuando algo necesite trabajo: guarda la canción que suena y el minuto, y seguís tocando.",
            "En la pausa (o en el resumen) toca **Por escribir** y **Escribir** en cada marca: elige en qué trabajar (**Tempo**, **Tono**, **Final**, **Solo**, **Repasar**, **Clavado**, o **Repetir una sección** si la canción tiene estructura), añade unas palabras y di **Para quién es**.",
            "Cualquier nota sobre una canción puede indicar **Dónde en la canción**: una sección y, si quieres, una de sus líneas (**Línea (opcional)**).",
            "En la pantalla de la canción también puedes mantener pulsada una línea de la letra y tocar **Nota para la banda**: la nota se abre ya en esa canción, sección y línea. Mientras diriges una canción, mantener pulsada una línea pregunta en cambio si mover a la banda: toca **Notas** y luego **Nueva nota**.",
            "Los admins escriben para toda la banda o para cualquier miembro; los miembros, para la banda o para sí mismos. Toda la banda lee todas las notas.",
            "A quien va dirigida una nota toca **Marcar practicado** tras trabajarla; un admin toca **Hecho** cuando la banda la tiene (también el autor, en una nota para miembros).",
            "**Editar** abre la nota; **Eliminar** la quita para la banda con **Nota eliminada** y **Deshacer** durante 10 segundos. Cerrarla con cambios pregunta antes “¿Guardar los cambios?”.",
            "La página del ensayo lista las notas en **NOTAS DEL ENSAYO**, por canción. Las notas llegan al momento a los demás teléfonos que están en la pantalla de la canción; sin internet esperan en el teléfono y se envían al volver la conexión. En un móvil de doble pantalla plegado como un portátil, la pantalla del suelo tiene un bloc de notas: **Marcar**, un preset con un toque, o **Escribir…**.",
          ],
        },
        {
          type: "list",
          title: "Pedir que practiquen una canción",
          items: [
            "En la página de una canción, un admin abre **Opciones** y toca **Pedir que la practiquen**: **Toda la banda** o solo algunos, con unas palabras si quieres. Toca **Enviar** y cada uno recibe una notificación que abre la canción.",
            "Un miembro también encuentra ahí **Pedir que la practiquen** y elige para quién es. **Solo yo** pone la canción en su propio **Para practicar**, y no la ve nadie más. **La banda** manda la idea a los admins.",
            "Los admins encuentran la idea en el Repertorio, en **Sugerencias de los miembros**; ningún teléfono suena por ella. Un toque abre la petición ya rellena, con toda la banda y las palabras del miembro: **Enviar** o **Ahora no**. La petición dice después de quién fue la idea.",
            "La canción se queda en su **Para practicar**, en Inicio y en el Repertorio. En la página de la canción, una línea del menú dice quién lo pide y para qué: un toque en la canción la oculta con el resto del menú y otro la trae de vuelta.",
            "**Marcar practicado** la quita de la lista. Abre otra vez **Pedir que la practiquen** para ver quién la ha practicado y quién **Aún no**; si lo pides de nuevo, vuelve a empezar para quienes elijas.",
            "No hace falta ni un ensayo ni una setlist. Sin internet espera en tu dispositivo y sale cuando vuelvas a tener conexión.",
          ],
        },
        {
          type: "list",
          title: "Para practicar, y el próximo ensayo",
          items: [
            "En Inicio, la lista Te toca tiene cada canción con notas abiertas para ti o para la banda (**Para practicar**), del ensayo más reciente; su botón abre la página de la canción. **Para practicar** · **Ver todo** debajo de la lista abre la página **Para practicar** (también desde el Repertorio y la página de la canción), donde tocas **Marcar practicado** en una nota para ti. En un móvil de doble pantalla plegado como un portátil, las canciones están en **Te toca**, en el escritorio.",
            "En la página **Para practicar**, toca el ojo tachado de una canción para **Ocultar de Inicio**. La encuentras en **Oculto**; **Mostrar en Inicio** la devuelve. Solo lo ves tú, en todos tus dispositivos, y una nota nueva en la canción la vuelve a mostrar en Inicio.",
            "La página de la canción muestra **De los ensayos** encima de la canción, debajo de la nota de la banda. Una nota de **Tempo** o **Tono** que indica el valor (por ejemplo “Tempo: 96” o “Tono: Bb”) tiene un botón: los admins **Poner en la canción: …** (dice **Guardada: …** y la canción muestra el nuevo valor al momento), los miembros **Sugerir a la banda**.",
            "En la página del próximo ensayo, las notas abiertas de ensayos anteriores están justo debajo de su canción. Los admins tocan **Hecho** cuando la banda ya lo tiene, y la nota se cierra para todos. En la pantalla de la canción, una insignia en la canción abre las mismas notas, en **De la última vez**.",
            "Cuando un admin crea un ensayo, **De las notas de ensayo abiertas** ofrece las canciones con notas abiertas: un toque en cada una para añadirla. Una nueva encuesta de ensayo ya las elige; quita las que no necesites.",
            "Cuando termina un ensayo, quien tenga canciones para practicar recibe una sola push con ellas (“Para practicar: …”), en su idioma; quien lo terminó ve el resumen. **Notificaciones push**, en **Banda** › **Tú y ajustes** › **Notificaciones**, la desactiva.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "La pantalla de la canción está en los próximos conciertos de la banda (**Live**) y en los próximos ensayos (**Ensayar**); no en presupuestos, eventos pasados ni conciertos personales.",
            "La pantalla no se apaga mientras la pantalla de la canción está abierta.",
            "Una setlist sin letras ni cuadros de acordes no tiene canción en la que abrirse: la pantalla muestra el horario y la setlist, con **Pantalla completa** y la X (**Salir de Live**, o **Salir del ensayo**) arriba a la derecha. **Salir de pantalla completa** o Atrás sale de la pantalla completa.",
            "Sin setlist, dice «Este concierto no tiene setlist.»",
            "En las apps de móvil y tablet, las setlists de tus próximos 7 días se quedan en el dispositivo, así que puedes tocar sin señal. Consulta [[live-mode-offline]].",
            "En la web no se descarga nada por sí solo, pero un concierto que abriste con conexión se guarda: se abre para tocar desde esa copia sin señal. Una partitura de más de 5 MB espera a que toques **Descargar para usar sin conexión** en la página del concierto.",
            "Sin internet y sin copia en el dispositivo, dice «Sin conexión: no se pudo cargar la setlist.» con **Reintentar**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Guía: inicia cada canción con **Reproducir**, mueve la canción actual de la banda, reordena la setlist manteniendo pulsada y arrastrando una canción, salta una canción por esta noche y pone en marcha la luz del pulso. Consulta [[lead-stage-mode]]." },
            { role: "member", text: "Sigue al líder, mira otra canción un momento o se queda por su cuenta. Consulta [[follow-in-stage-mode]]." },
            { role: "deputy", text: "Sin Live ni Ensayar para los sustitutos: una vez contratados, solo leen la setlist de ese concierto y las canciones de sus ensayos." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "La setlist en Live el día del concierto, con el tono de las canciones y Anterior / Siguiente." },
      ],
    },
    {
      "id": "live-lock",
      "title": "El bloqueo en Live",
      "summary": "Tras un minuto sin tocar, Live se bloquea: la música sigue abierta; el dinero, los chats y el resto de la app piden el desbloqueo del dispositivo.",
      "roles": [
        "admin",
        "member"
      ],
      "kind": "reference",
      "keywords": [
        "bloqueo",
        "bloqueado",
        "desbloquear",
        "BandWith está bloqueado",
        "Acceso Guiado",
        "atril",
        "privacidad",
        "Todas las canciones"
      ],
      "related": [
        "stage-mode",
        "live-mode-offline"
      ],
      "body": [
        {
          "type": "p",
          "text": "Live mantiene la pantalla encendida, así que un teléfono o una tablet en el atril se queda abierto. Por eso BandWith bloquea solo todo lo que hay más allá de Live."
        },
        {
          "type": "list",
          "title": "Qué se bloquea y cuándo",
          "items": [
            "Con Live o un ensayo en pantalla, un minuto sin tocar lo bloquea. En la pantalla aparece **Bloqueado**. La música nunca se para, y la canción y tu sitio no cambian.",
            "El dinero, los chats, los conciertos, los ajustes y todas las demás páginas piden el desbloqueo. También las notificaciones, los enlaces, añadir o quitar archivos y **Sugerir a la banda**.",
            "En teléfonos y tablets con código, huella o cara configurados. Un dispositivo sin nada con que desbloquear, un ordenador y la versión web no se bloquean."
          ]
        },
        {
          "type": "list",
          "title": "Qué sigue abierto",
          "items": [
            "Live: Play y Stop, la canción anterior y la siguiente, la lista, saltar y reordenar, el tamaño del texto. Tus notas sobre la canción se pueden leer; escribir o cambiar una pide el desbloqueo. Cuando la banda cuenta, toca o pasa a otra canción, Live vuelve solo.",
            "**Todas las canciones**, al final de la lista: el repertorio de la banda, para leer y tocar. Allí no se edita nada, y no se ven tus notas, archivos ni **Mis canciones**.",
            "Lo que quien dirige envía a todos sigue llegando."
          ]
        },
        {
          "type": "steps",
          "title": "Desbloquear",
          "items": [
            "Pide algo más allá de Live, por ejemplo toca **Salir de Live**. Aparece **BandWith está bloqueado**.",
            "Toca **Desbloquear** y usa Face ID, Touch ID, la huella o el código del dispositivo. Se abre lo que habías pedido.",
            "O toca **Volver a Live**. Sin tocar durante 30 segundos vuelve solo."
          ]
        },
        {
          "type": "p",
          "text": "Cerrar la app o reiniciar el dispositivo no quita el bloqueo. Live vuelve solo mientras esa noche siga en marcha. Cuando el concierto o el ensayo han terminado, se han borrado o cancelado, o nadie ha tocado el dispositivo en seis horas, **BandWith está bloqueado** ofrece solo **Desbloquear**, y después Inicio."
        },
        {
          "type": "list",
          "title": "Mantener bloqueado el resto del dispositivo",
          "items": [
            "iPhone y iPad, Acceso Guiado: Abre Ajustes, luego Accesibilidad y Acceso Guiado. Actívalo. Toca Ajustes de código y elige un código. Puedes añadir Face ID. Abre BandWith, pulsa tres veces el botón lateral y toca Iniciar. Si hay botón de inicio, usa ese; en una tablet, el botón superior. Para salir, vuelve a pulsarlo tres veces y usa ese código.",
            "Android, fijar aplicaciones: Abre Ajustes, busca “Fijar aplicaciones” y actívalo. Si ofrece pedir el PIN antes de dejar de fijar, actívalo también. Abre BandWith y después las apps recientes. Toca el icono de BandWith y luego Fijar. Para salir, desliza hacia arriba y mantén, o mantén pulsados Atrás y Recientes a la vez. Luego escribe tu código. Los nombres cambian un poco de un dispositivo a otro."
          ]
        },
        {
          "type": "note",
          "tone": "warning",
          "text": "BandWith solo puede bloquear sus propias páginas. No puede impedir el gesto de inicio, las otras apps ni el panel de notificaciones, ni activar el bloqueo de app del propio dispositivo, ni saber si está activo. Sin ese bloqueo, quien tenga el dispositivo puede salir de BandWith."
        }
      ]
    },
    {
      id: "lead-stage-mode",
      title: "Dirige a la banda",
      summary: "Como admin, inicia cada canción con Play, lleva a la banda a otra canción, cambia el orden y salta una canción por esta noche.",
      roles: ["admin"],
      kind: "task",
      keywords: ["líder", "play", "siguiente canción", "reordenar en directo", "arrastrar", "tachar", "saltar una canción", "quitar una canción esta noche", "la banda te sigue", "sincronización en directo", "sincronizar aquí", "deshacer"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Toca **Live** en el concierto (en un ensayo, **Ensayar**). Se abre en la primera canción, o en la que estabas si has cerrado la pantalla esta noche: **Empezar desde el principio** lleva a la banda de vuelta a la primera. Tu botón del centro, abajo, dice **Play**.",
            "Toca **Siguiente** o **Anterior**, o desliza la canción hacia un lado, para llevar a la banda a la canción siguiente o a la anterior. Después de deslizar, **Banda movida a … · Deshacer** aparece durante 3 segundos. Mientras suena una canción, deslizar no mueve a la banda. Mientras suena una canción, mantén pulsado el botón medio segundo para cambiar: un toque solo dice **Mantén pulsado para cambiar de canción**.",
            "Toca **Play** para iniciar la canción: todos los teléfonos hacen la cuenta y luego siguen la canción desde el compás 1. Para pararla para todos, mantén pulsado **Detener**, junto al botón del centro; durante la cuenta basta un toque (consulta [[count-in]] y [[follow-the-tempo]]).",
            "En un ensayo el botón del centro pasa a **Pausa** mientras suena la canción. Para la canción para todos, también el audio de la cabina, y deja encendida la línea: los miembros leen **En pausa**. **Reanudar** le da la cuenta a la banda y sigue desde el principio de ese compás, escrito bajo el botón («Estribillo · Compás 2»); **Desde el principio** vuelve al compás 1. Para reanudar desde otro punto, mantén pulsada esa línea y toca **Sí, desde aquí**. Una sección en **Repetir** sigue repitiéndose después de **Reanudar**. Otra canción, o cerrar la pantalla, olvida la pausa. En un concierto solo hay **Detener**.",
            "Para saltar a cualquier canción, toca la franja de arriba para abrir la setlist y toca la canción (**Ir a …**).",
            "Para cambiar el orden, mantén pulsada una canción de la setlist hasta que se levante, arrástrala a su nuevo sitio y suéltala. Un deslizamiento rápido sigue desplazando la lista, y un toque sigue haciendo actual la canción.",
            "Para saltar una canción esta noche, toca **Saltar una canción** encima de la setlist y luego **Omitir** junto a la canción. El título queda tachado y **Anterior** / **Siguiente** la pasan de largo. **Recuperar** a su lado la recupera. Después de cualquiera de los dos, **Deshacer** sigue en pantalla 8 segundos.",
          ],
        },
        {
          type: "table",
          head: ["Estado en la setlist", "Significado"],
          rows: [
            ["**Live**", "Estás dirigiendo: por internet o, sin internet, por Bluetooth (apps de móvil y tablet)."],
            ["**Desconectado**", "Sin internet y sin Bluetooth: ahora mismo no llega nada a la banda."],
            ["**Guardando…**, **Guardado**, **No guardado**", "Después de arrastrar: el nuevo orden se guarda poco después de tu último movimiento. **Guardado** aparece un momento y luego vuelve el estado."],
          ],
        },
        {
          type: "list",
          items: [
            "Una canción sin BPM no puede tener cuenta: el botón dice **Diriges tú** y la banda te sigue igualmente de canción en canción.",
            "Sin internet, una línea en la pantalla dice quién está conectado a ti por Bluetooth: **1 teléfono conectado a ti**, **3 teléfonos conectados a ti** o **Ningún teléfono conectado todavía: pide a la banda que entre**. Mientras internet funciona, esta línea no aparece.",
            "Los miembros que entran más tarde se ponen al día en la canción actual.",
            "Un nuevo orden vale para todos, también para los miembros que van por su cuenta, y se guarda en la setlist del concierto. El concierto que está detrás lo muestra al momento.",
            "Al cerrar la pantalla se guarda un movimiento que aún esperaba guardarse.",
            "Al cerrar la pantalla también se detienen la cuenta de entrada, la luz del pulso y una canción que hayas iniciado con **Play**, en todos los teléfonos, por internet y por Bluetooth.",
            "Si varios admins dirigen a la vez, gana el movimiento más reciente.",
            "Saltar una canción vale solo por esta noche: la setlist del concierto la conserva. Los miembros que te siguen la ven tachada y también la saltan, por internet o Bluetooth. Tu teléfono lo recuerda para ese concierto si cierras la pantalla y la abres de nuevo.",
          ],
        },
        { type: "note", tone: "tip", text: "Mantén el teléfono desbloqueado: la app no deja que se apague la pantalla, y si el teléfono del líder se bloquea, se detiene la sincronización de la banda." },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Sigue al líder",
      summary: "Como miembro, deja que el teléfono del admin pase tus canciones, mira otra canción un momento o quédate por tu cuenta.",
      roles: ["member"],
      kind: "task",
      keywords: ["seguir", "siguiendo", "volver ya", "me quedo aquí", "mirando", "por tu cuenta", "sincronizar", "misma canción"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Toca **Live** en el concierto (en un ensayo, **Ensayar**). Sigues al líder: el botón del centro, abajo, dice **Siguiendo**. Hasta que llega el líder, dice **Esperando al líder**.",
            "Tu canción actual, la letra y los acordes cambian cuando el admin avanza. Mientras la banda toca, el resaltado se mueve con la música.",
            "Para mirar otra canción, toca **Anterior** o **Siguiente**, desliza la canción hacia un lado, o toca la franja y elige una canción. La franja dice **Mirando** y el botón dice **Volver ya**, con los segundos que quedan debajo.",
            "Después de 8 segundos tu pantalla vuelve sola a la canción del líder. Cada toque reinicia los 8 segundos. Toca **Volver ya** para volver al momento.",
            "Para quedarte por tu cuenta, toca **Me quedo aquí** en la franja mientras miras, o toca **Siguiendo** en cualquier momento. La franja dice **Por tu cuenta** y nada mueve tu pantalla. Toca **Seguir** para volver con la banda.",
          ],
        },
        {
          type: "list",
          items: [
            "Mirar otra canción solo cambia tu pantalla. Los miembros no pueden mover la canción de nadie más ni cambiar el orden.",
            "En la setlist (toca la franja), el botón junto a **Setlist** dice **Esperando al líder** hasta que se detecta el teléfono del admin, y luego **Con el líder**. Por tu cuenta dice **Seguir al líder**: tócalo para volver a seguir.",
            "Sin internet, una línea en la pantalla dice cómo estás conectado al líder: **Conectado al teléfono del líder** significa que le sigues por Bluetooth, **Sin conexión: pide al líder que entre** significa que tu teléfono aún no lo ha encontrado. Mientras internet funciona, esta línea no aparece.",
            "**Desconectado** significa que ahora mismo no puede llegar nada a tu teléfono.",
            "Si aparece **La app del líder no está actualizada: pídele que la actualice**, sigues al líder igual: solo le falta la última versión de BandWith.",
            "Si aparece **La banda cambió quién puede dirigir: conéctate a internet una vez para seguir al líder.**, conéctate una vez (Wi-Fi o datos móviles) con la pantalla de la canción abierta: el teléfono recibe el cambio y vuelve a seguir al líder.",
            "Si aparece **Líder aún sin verificar: conéctate a internet una vez para comprobarlo.**, estás siguiendo, pero tu teléfono aún no puede comprobar que el líder es admin de la banda: conéctate una vez (Wi-Fi o datos) con la pantalla de la canción abierta. Hasta entonces la cuenta de entrada no te llega sin internet.",
            "Si aparece **Líder aún sin verificar: pide al líder que se conecte a internet una vez.**, estás siguiendo, pero el teléfono del líder no se ha conectado desde que existe la nueva protección: el líder se conecta una vez con la pantalla de la canción abierta. Hasta entonces la cuenta de entrada no te llega sin internet.",
            "Si diriges tú y aparece **Los teléfonos con la app actualizada aún no pueden verificarte: conéctate a internet una vez con esta pantalla abierta.**, sin internet solo te pueden seguir los teléfonos con versiones anteriores de BandWith: conéctate una vez (Wi-Fi o datos móviles) con la pantalla de la canción abierta y los teléfonos de la banda podrán comprobar que eres tú.",
            "Si diriges tú y aparece **Ya no eres admin de esta banda: tiene que dirigir otro admin.**, tu rol en la banda cambió: los teléfonos con la última versión de BandWith no te siguen. Pide a un admin que entre y dirija.",
            "Versiones anteriores de la app: cuando cambia el rol de un admin (pasa a miembro o sale de la banda), un concierto cuyos líderes ya estaban verificados espera a que un admin con la última versión lo abra online una vez. Hasta entonces, los teléfonos con la última versión muestran **La banda cambió quién puede dirigir: conéctate a internet una vez para seguir al líder.** para ese concierto y sin internet no siguen a nadie. Los conciertos que nadie ha dirigido aún con la última versión no cambian.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Usa la luz del pulso",
      summary: "Un metrónomo visual alrededor del borde de la pantalla, sincronizado entre los teléfonos de la banda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["metrónomo", "luz del pulso", "clic", "cuenta atrás", "tempo", "bpm", "pulso"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "En la pantalla de la canción, toca **Opciones**. En **Para ensayos**, toca **Luz del pulso** (**Iniciar la luz del pulso**). El miembro la tiene también en la barra de abajo, en las canciones con tempo: es el botón con el tempo.",
            "Un destello recorre el borde de la pantalla en cada pulso, más intenso en el primer pulso del compás.",
            "Toca **Luz del pulso** otra vez (**Detener la luz del pulso**) para pararla. En la setlist (toca la franja) también está en **Opciones**, con los BPM de la canción.",
          ],
        },
        {
          type: "table",
          head: ["Quién lo inicia", "Qué pasa"],
          rows: [
            ["Admin", "La luz del pulso funciona en todos los teléfonos que están en la pantalla de la canción, sincronizada con el teléfono del líder."],
            ["Miembro", "La luz del pulso solo funciona en tu teléfono."],
            ["Miembro, mientras está encendida la luz del pulso del líder", "El botón la oculta o la muestra en tu teléfono (**Ocultar la luz del pulso en este dispositivo**, **Mostrar la luz del pulso**)."],
          ],
        },
        {
          type: "list",
          items: [
            "La luz del pulso es solo visual: no hay sonido. No impide tocar la pantalla.",
            "Los pulsos de un compás salen del **Compás** de la canción; si no, de su cuadro de acordes; si no, 4/4. En 6/8 y 12/8 destella en los tiempos con puntillo. Para dar la entrada a la banda, consulta [[count-in]].",
            "Una canción sin BPM no puede iniciar la luz de tempo (**Sin BPM para esta canción**). Añade el BPM en el editor de la canción, en **Detalles**.",
            "Al pasar a otra canción se oculta la luz del pulso de la canción anterior.",
            "Cuando el líder cierra la pantalla, la luz del pulso de la banda se para en todos los teléfonos, por internet y por Bluetooth.",
            "Los teléfonos se mantienen sincronizados con unos 20–40 ms de margen: bien para una cuenta de entrada y como referencia de tempo, no para un clic en los auriculares in-ear.",
            "Sin internet, la luz del pulso del líder sigue llegando a los teléfonos conectados al suyo por Bluetooth, en las apps de móvil y tablet. En la pantalla una línea dice entonces **Conectado al teléfono del líder**. Si el líder queda fuera de alcance más de 10 segundos, la luz del pulso se para en tu teléfono. Vuelve a tempo cuando el líder está otra vez al alcance. En la web, la luz del pulso de la banda necesita internet. Consulta [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Prepara una canción para la cuenta de entrada",
      summary: "Dale a la canción su compás y su tempo, el archivo sobre el que toca la banda, cuánto dura la cuenta y los tiempos antes del compás 1.",
      roles: ["admin"],
      kind: "task",
      keywords: ["compás", "métrica", "6/8", "7/8", "cuenta de entrada", "cuenta", "anacrusa", "entrada", "pista de acompañamiento", "secuencia", "backing track"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "En la página de la canción, abre **Opciones** (•••) y toca **Editar tema**. En **Detalles**, pon el **BPM** (**Tap** lo toma de ti) y el **Compás**: 4/4, 3/4, 6/8 o uno de los otros: 2/4, 5/4, 9/8, 12/8, 5/8 y 7/8.",
            "¿En el escenario tocáis sobre un archivo? En **Pista**, toca **Añadir una pista**: queda junto a la grabación de la canción, que sigue para estudiar. Con **Tocar encima** activado, **Reproducir** arranca la pista. O toca **Tocar sobre la grabación**.",
            "Toca **Haz que la letra siga**: se abre **Pista**, donde revisas el tempo y el compás 1, las secciones y dónde entra cada línea. Una canción sin archivo tiene sus compases a su tempo.",
            "En **Cuenta**, elige **1 compás** o **2 compases**, o **Ya en la pista** cuando la pista cuenta sola. Dos compases van bien en las canciones lentas: el primero cuenta a medio tempo.",
            "Toca **Guardar** arriba: todo lo de aquí se guarda con la canción.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "Si no eliges compás, la canción usa el de su cuadro de acordes (el editor dice **Del cuadro de acordes.**); si no, 4/4.",
            "La luz del pulso y la cuenta de entrada siguen el compás: 6/8, 9/8 y 12/8 se cuentan en tiempos con puntillo, como los cuentan los músicos.",
            "Los **BPM** son el pulso que cuentas: negras en 4/4, 3/4, 5/8 o 7/8, los tiempos con puntillo en 6/8, 9/8 y 12/8. En los compases en /8 el editor lo dice debajo del compás. Una canción que toma el 6/8 de su cuadro de acordes, sin un compás elegido aquí, mantiene los BPM en cada corchea.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Define para la banda la pista, el compás y la cuenta." },
            { role: "member", text: "Ve el resultado mientras toca. No puede cambiarlo." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "El editor de la canción, Detalles: Pista con la base, Haz que la letra siga y la cuenta." },
      ],
    },
    {
      id: "count-in",
      title: "Da la entrada a la banda",
      summary: "El líder toca Play y cada teléfono cuenta 1 2 3 4 al tempo de la canción. La banda entra después del 4.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["cuenta de entrada", "cuenta atrás", "contar", "dar la entrada", "1 2 3 4", "empezar juntos", "primer tiempo", "vibración", "metrónomo"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Dirige la cuenta de entrada",
          items: [
            "En la pantalla de la canción, ve a la canción.",
            "Toca **Play**, el botón del centro, abajo. Bajo el título de la canción lees el tempo de la cuenta, por ejemplo «Cuenta · 100 BPM».",
            "Tras 1,5 segundos, cada teléfono en la pantalla de la canción cuenta al tempo de la canción, en la barra de abajo: el número ocupa el sitio del botón central. Nada tapa la canción, y su primera línea ya está encendida.",
            "La banda entra después del último número: en el uno ya no queda nada que leer. En el último tiempo la pantalla muestra **Primer acorde** con el acorde con el que empezar. Luego cada pantalla sigue la canción desde el compás 1.",
            "Para pararla antes del final, toca **Detener**, junto al botón del centro: durante la cuenta basta un toque. Se para en todos los teléfonos.",
          ],
        },
        {
          type: "table",
          head: ["Compás", "Lo que ves"],
          rows: [
            ["4/4", "1 2 3 4"],
            ["3/4", "1 2 3"],
            ["2/4", "1 2"],
            ["5/4", "1 2 3 4 5"],
            ["6/8, 12/8", "Los pulsos con puntillo: 1 2 en 6/8, 1 2 3 4 en 12/8."],
            ["5/8, 7/8", "Los pulsos agrupados como en el cuadro de acordes. En 7/8 como 2+2+3: 1 2 3, el último más largo."],
          ],
        },
        {
          type: "list",
          title: "Cómo cuenta",
          items: [
            "Con **2 compases** en la canción, el primer compás se cuenta a medio tiempo y el segundo a tempo.",
            "Si alguien de la banda cuenta en voz alta, el líder abre las opciones de la cuenta y elige **Alguien de la banda** en **Quién da la entrada**. Luego pulsa **Play** en el uno: la canción empieza al momento en todos los teléfonos, sin números. **La app** vuelve a 1 2 3 4. Encima de la barra pone **Pulsa en el uno**.",
            "Cuando termina la cuenta, la canción empieza desde el compás 1 en todos los teléfonos (después de **Reanudar**, desde el compás en que se pausó) y el resaltado se mueve con la banda (consulta [[follow-the-tempo]]). Si la luz del pulso está en marcha, sigue a tempo. La cuenta de entrada nunca inicia la luz del pulso por sí sola.",
          ],
        },
        {
          type: "list",
          title: "En tu propio teléfono (opcional)",
          items: [
            "En la pantalla de la canción, toca **Opciones** y luego **Cuenta** en **Para ensayos**, para abrir las opciones. En la setlist (toca la franja), **Cuenta** también está en **Opciones**. Las opciones se guardan en este dispositivo.",
            "**Mostrar la cuenta**: apágalo para escuchar la cuenta, o para mirar al batería.",
            "**Vibrar en cada tiempo**: más fuerte en el primer tiempo del compás, para quien no puede mirar la pantalla.",
            "**Sonido en auriculares**: **No** o **Clic**. El clic solo suena en auriculares o monitores in-ear. Para oírlo en voz alta, activa **También por el altavoz del teléfono**; en un navegador hace falta ese interruptor para oírlo.",
          ],
        },
        {
          type: "list",
          title: "Pistas de acompañamiento y canciones sin BPM",
          items: [
            "Una canción tocada sobre una pista se cuenta como las demás: **Play** está ahí, y la pista empieza alineada con el compás 1 de la banda. Con **Ya en la pista**, la app no añade clics propios.",
            "Mientras la cabina reproduce el audio de las canciones, **Play** sigue ahí: el archivo de la cabina empieza con la banda, después de la cuenta.",
            "Una canción sin BPM no se puede contar: el botón de quien dirige dice **Diriges tú**. Añade el BPM en el editor de la canción, en **Detalles**.",
          ],
        },
        {
          type: "list",
          title: "Sin internet",
          items: [
            "En las apps de teléfono y tableta la cuenta también va por Bluetooth: cada teléfono enlazado con el del líder muestra el mismo número en el mismo pulso. **Detener** la para en todos.",
            "Cada teléfono necesita el Bluetooth activado y haber abierto el concierto una vez con internet antes: consulta [[stage-bluetooth-sync]]. En un navegador, la cuenta de entrada necesita internet.",
            "Un teléfono que se conecta en mitad de la cuenta entra en el tiempo correcto, nunca desde el principio. Si se conecta demasiado tarde, no muestra nada.",
            "Si el líder sale del alcance durante la cuenta, sigue sola hasta el final y la canción empieza. Una cuenta que siga en pantalla tras 10 segundos fuera de alcance desaparece.",
            "Cada teléfono necesita la última versión de BandWith. Un teléfono con una versión anterior sigue las canciones y la luz del pulso por Bluetooth, pero sin internet no muestra la cuenta; si es el líder quien tiene una versión anterior, no la muestra ninguno.",
            "Si el líder pierde internet a mitad de una cuenta, **Detener** no llega a un miembro que sigue en línea: ese teléfono cuenta hasta el final.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "Un teléfono que recibe el mensaje tarde entra en la cuenta en el pulso correcto.",
            "Pasar a otra canción, o cerrar la pantalla, detiene en todos los teléfonos una cuenta que aún está en marcha.",
            "Los teléfonos se mantienen sincronizados con unos 20–40 ms de margen.",
            "Un miembro que no quiere los números apaga **Mostrar la cuenta** en las opciones de la cuenta.",
            "Un teléfono que muestra la setlist cuando empieza la cuenta pasa solo a la canción, si hay letra o cifrado que leer. Quien va por su cuenta se queda donde está, y la cabina conserva la setlist.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Inicia y detiene la cuenta para toda la banda, y elige quién da la entrada: la app o alguien de la banda." },
            { role: "member", text: "La ve en su teléfono, puede apagar los números ahí, y elige vibración o un clic en los auriculares para su propio dispositivo." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "La cuenta en cada teléfono: la canción con su primera línea encendida, el número en la barra de abajo y, al lado, el **Detener** del líder." },
      ],
    },
    {
      id: "follow-the-tempo",
      title: "Seguir el tempo",
      summary: "Mientras la banda toca, el cuadro de acordes o la letra avanzan con la canción en todos los teléfonos, sincronizados con el del líder.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["seguir el tempo", "resaltado en movimiento", "desplazamiento automático", "cursor", "compás actual", "siguiente sección", "desplazar la letra", "repetir", "vamp", "calderón", "sincronizar aquí"],
      related: ["count-in", "song-live-settings", "stage-click", "stage-mode"],
      body: [
        {
          type: "steps",
          title: "Cómo empieza",
          items: [
            "El líder toca **Play**. La banda recibe la cuenta y la canción empieza desde el compás 1 en todos los teléfonos (consulta [[count-in]]).",
            "Tu pantalla avanza sola con la banda: **Resaltado en movimiento** viene activado.",
            "Para ocultarlo en este dispositivo, toca **Opciones** y desactiva **Resaltado en movimiento**. La elección se guarda en este dispositivo.",
          ],
        },
        {
          type: "table",
          head: ["Vista", "Qué avanza"],
          rows: [
            ["**Cuadro de acordes**", "El acorde que toca ahora se ilumina en su tiempo y su compás conserva un resaltado suave; el cuadro se desplaza para mantenerlo a la vista. En una canción sin cifrado compás a compás se ilumina la sección actual."],
            ["**Letra y acordes**, **Letra**", "La línea que se canta aparece teñida y el texto se desplaza para mantenerla a la vista. Hasta que un admin sincroniza las líneas, se reparten a lo largo de la duración de la canción, así que una línea puede iluminarse un poco antes o después."],
            ["**Acordes grandes**", "Solo el acorde que toca ahora y el siguiente, muy grandes."],
            ["Pantallas anchas", "Junto a la canción o encima: el acorde de ahora y el siguiente en grande, y por dónde va la banda, por ejemplo «Estrofa 1 · Compás 7»."],
          ],
        },
        {
          type: "steps",
          title: "Dirígelo",
          items: [
            "Toca **Play**: después de la cuenta, el compás 1 empieza en todos los teléfonos en el mismo momento.",
            "Si la banda alarga o acorta una parte, mantén pulsado el compás, la línea o la sección donde estáis y toca **Sincronizar la banda aquí**: todos saltan ahí, en el pulso más cercano. Un toque simple no mueve a nadie, así que un toque por error no puede mover a la banda.",
            "Para repetir la sección actual (un vamp, un solo), toca **Opciones** y luego **Repetir** en **Mientras suena la canción**. Toca **Soltar** para seguir adelante.",
            "En un calderón la canción espera y la línea dice **Esperando al líder**: toca **Seguir**.",
            "Mantén pulsado **Detener** para terminar: un toque por error no corta la canción. En un ensayo, **Pausa** la para y guarda el punto. Pasar a otra canción también lo detiene, y cerrar la pantalla también.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "Solo el líder mueve el punto de la banda. Los miembros muestran u ocultan el resaltado en su propio teléfono.",
            "Para seguir una canción hacen falta un BPM y un cuadro de acordes o una letra. Sin BPM no hay **Play**: el botón del líder dice **Diriges tú**.",
            "La barra fina de la franja tiene un tramo por cada sección de la canción; la sección que suena está iluminada. Cerca del final de la canción, una tarjeta dice **A continuación** con el tono y los BPM de la canción siguiente.",
            "Las repeticiones, los finales, D.C., D.S., segno y coda del cifrado se tocan en orden.",
            "Después de desplazarte a mano, la canción se queda donde la dejaste unos segundos y luego vuelve a seguir.",
            "Sin internet, el punto del líder sigue llegando a los teléfonos conectados por Bluetooth, en las apps de móvil y tablet.",
          ],
        },
        { type: "shot", id: "stage-follow-tempo", caption: "El resaltado en movimiento en el cuadro de acordes: el compás actual iluminado mientras la banda toca." },
      ],
    },
    {
      id: "stage-manager",
      title: "Reproduce el audio de las canciones desde la cabina",
      summary: "El portátil o la tableta de un admin, conectado a la mesa, reproduce la grabación de cada canción, y las pantallas de la banda pasan a la canción que suena.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["cabina", "pistas", "backing track", "audio", "mesa de mezclas", "reproducción", "cable", "usb-c", "jack de auriculares", "adaptador", "pa", "sin conexión", "sin internet", "descargar"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "play-a-song-recording"],
      body: [
        {
          type: "p",
          text: "El portátil o la tableta de un admin, conectado a la mesa, hace de cabina: es el único dispositivo que reproduce el audio de las canciones. Cuando reproduce una canción, todas las pantallas que están en la canción pasan a esa canción, aunque esté fuera del orden de la setlist. Los teléfonos de los miembros nunca suenan.",
        },
        {
          type: "p",
          text: "Un admin puede dejar la cabina a un miembro para un solo concierto o ensayo: abre el evento, toca **Cabina** bajo la setlist (en la tableta también está en la primera pestaña) y luego el nombre del miembro: recibe una notificación en el teléfono. Ese miembro enciende la cabina como un admin, solo para ese evento, y sale de su pantalla con **Volver a Live** (en un ensayo, **Volver al ensayo**). Reproduce el audio y mueve las pantallas de todos; reproducir una canción fuera de la setlist y guardar un orden nuevo siguen siendo cosa de los admins. **Solo los admins** la recupera; también vuelve a los admins si ese miembro deja la banda. Para cambiarla hace falta internet.",
        },
        {
          type: "steps",
          title: "Antes del concierto",
          items: [
            "Dale a cada canción una **Grabación** (un archivo de audio) en su editor, en **Detalles** › **Archivos**. Las que no tienen mueven igual a la banda, pero no suena nada.",
            "Conecta el dispositivo a la mesa (mira los consejos sobre el cable más abajo) y siléncialo: toca **Permitir** o **Cómo** en la línea sobre el reproductor, o activa No molestar en un ordenador. Una alarma suena igual: apaga las tuyas esa noche. Luego pide que llamen dos veces al dispositivo, antes de que empiece la banda.",
            "Los días antes, con internet, abre el concierto o el ensayo: bajo la setlist, **Audio en este dispositivo** cuenta las canciones que ya están aquí (por ejemplo 3/11). Toca **Descargar el audio** para bajar las demás. En la app del teléfono empieza sola cuando abres la app con internet en los 3 días antes de un concierto confirmado o de un ensayo. Con **Solo con Wi-Fi** activado espera al Wi-Fi. Los archivos se quedan en el dispositivo y no van a la copia de seguridad del teléfono.",
            "Abre el concierto con conexión, abre la pantalla de la canción y **Opciones** › **Cabina: audio desde aquí** (la primera línea). El dispositivo descarga el audio de la noche: una línea muestra cuánto falta, y en la setlist cada canción que aún no está lo dice, con el anillo de su **Play** llenándose mientras llega.",
            "Espera a que **Audio listo** cuente todas las canciones (por ejemplo 11/11): desde ahí suena sin internet. Si una canción no se puede descargar, la cabina te lo dice (mira abajo).",
          ],
        },
        {
          type: "steps",
          title: "En el escenario",
          items: [
            "Cada canción de la setlist con audio tiene su propio **Play**, el botón redondo al final de su línea: tócalo y esa canción empieza para todos. Si otra persona dirige la banda, antes pregunta **¿Tomar el mando?**. Abajo, donde normalmente está **Play**, **Play en sincronía** hace lo mismo con la canción de tu pantalla. Todas las pantallas pasan a la canción y muestran **Sonando ahora** con el tiempo.",
            "La pantalla de la cabina es la de la canción, con la misma setlist, la misma barra y las mismas **Opciones**: la canción que suena está rellena de lima y la siguiente dice **A continuación**. En una tableta o un ordenador la setlist se queda junto a la letra, y **Letra**, **Letra y acordes**, **Cuadro de acordes** y **Acordes grandes** son pestañas encima. En el teléfono, toca el nombre de la canción para ver la setlist; las vistas están en **Opciones**. **Volver a Live** (en un ensayo, **Volver al ensayo**) deja sonar el audio y solo pregunta antes si algo está sonando. En la pantalla de la canción la setlist tiene el mismo **Play** en cada línea, y **Cabina a pantalla completa**, en la tarjeta, vuelve a abrir la pantalla.",
            "Para preparar una canción sin empezarla, toca su nombre en la setlist, desliza la canción o usa **Anterior** y **Siguiente**: solo se mueve tu pantalla. Su línea dice **Preparado**, y sobre la barra lees qué canción está tocando la banda, o cuál sigue viendo. Después **Play en sincronía** lleva a todos a la tuya. Al terminar una canción, la siguiente queda preparada.",
            "En **Opciones** también están **Mis notas** y **Arreglo**, como siempre. Si a la banda la dirige otra persona, está el mismo interruptor: **Siguiendo**, o **Seguir** para volver con la banda.",
            "**Play en sincronía** funciona como **Play**: la banda recibe la cuenta y luego el audio y todas las pantallas empiezan juntos en el compás 1, con los acordes y la línea que se canta encendidos en su tiempo. El **Play** de una línea empieza igual. Una canción sin BPM no puede tener cuenta: su audio suena solo. Para empezar una grabación al momento, toca **Opciones** › **Empezar sin cuenta**.",
            "**Detener** está siempre junto al botón grande, y se apaga cuando no suena nada. Mientras suena una canción, mantén pulsado **Detener**: un toque por error no corta la música. Durante la cuenta basta un toque. Si te cuesta mantener pulsado, en **Opciones** está **Detener la canción para todos**, con un toque. Si otra persona dirige la banda, tu **Detener** solo para la grabación. En un concierto el botón grande dice mientras tanto **Sonando**; en un ensayo dice **Pausa**, luego **Reanudar** y **Desde el principio**, como siempre.",
            "Una canción **Sin audio** no tiene **Play** en su línea: la banda la toca en directo, y **Play en sincronía** da la cuenta a todos igualmente. Una canción que aquí no se puede reproducir tiene ahí un aviso: tócalo para leer por qué.",
            "Para una canción que no está en la setlist, toca **Reproducir una canción fuera de la setlist** (bajo la setlist y en **Opciones**) y elígela del repertorio. Entra en la setlist justo después de la canción actual, para todos.",
            "Para pasar la cabina, el otro admin toca **Cabina: audio desde aquí** en su dispositivo y luego **Tomarla**: tu audio se detiene. **Desactivar** cierra la cabina en tu dispositivo. Mientras suena una canción, **Desactivar** hay que mantenerlo pulsado (**Mantén pulsado para desactivar**), como **Detener**. Si sales de la pantalla mientras suena el audio (**Salir de Live** o **Salir del ensayo**, Atrás u otra pestaña), antes pregunta **¿Parar el audio de la banda?**: **Quedarse** lo deja sonar, **Parar y salir** lo para.",
            "**Clic a la derecha**, junto a **Play** cuando el clic va a un lado, vuelve al estéreo con un toque. Una canción que suena nunca se corta: esto, como un tono nuevo en la setlist, empieza en su siguiente **Play**.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "La pantalla de la cabina: la setlist a la izquierda con un Play en cada canción, Paper Boats preparada a la derecha, y Play en sincronía." },
        {
          type: "table",
          head: ["Quién", "Qué ve"],
          rows: [
            ["La cabina (un admin, o el miembro elegido para el evento)", "La setlist con un **Play** en cada canción, la canción y **Play en sincronía**, por dónde sale el sonido y cuántas canciones están listas."],
            ["Los demás admins y los miembros", "La canción que suena, con **Sonando ahora** o **En pausa** y el tiempo. Si estás en otra canción, **Ir** te lleva a ella."],
            ["Todos, cuando la cabina sale", "La franja desaparece. La pantalla funciona como antes."],
          ],
        },
        {
          type: "p",
          text: "Cuando una canción no se puede descargar, toca **1 sin descargar** debajo de **Audio listo**: una página lista las canciones y el motivo. Arréglalo y toca **Reintentar**.",
        },
        {
          type: "table",
          head: ["Qué dice", "Qué hacer"],
          rows: [
            ["El enlace no lleva a un archivo de audio", "La grabación de la canción es un enlace que abre una página, no el archivo. En Google Drive comparte el archivo como “Cualquier persona con el enlace”, o sube el archivo a la canción."],
            ["Sin internet", "Conéctate: la canción se descarga sola en cuanto vuelvas a estar en línea."],
            ["Este dispositivo no puede reproducir este archivo", "Usa un archivo MP3, M4A o WAV."],
            ["La descarga se ha interrumpido", "Toca **Reintentar**."],
          ],
        },
        {
          type: "list",
          title: "El cable a la mesa",
          items: [
            "Portátiles, tablets y teléfonos con salida de auriculares: un cable minijack (3,5 mm) a la entrada de la mesa, por ejemplo de 3,5 mm a dos jacks de 6,3 mm o a dos RCA.",
            "Tablets y teléfonos sin jack (USB-C o Lightning): un adaptador de USB-C (o Lightning) a 3,5 mm, y luego el mismo cable. Para cargar a la vez, usa un adaptador con un puerto USB-C de carga (PD).",
            "Mesas con entrada USB (muchas mesas digitales): un cable USB-C lleva el sonido directamente. Lo mismo vale para una interfaz de audio USB class compliant.",
            "Nunca Bluetooth: llega con retraso y puede cortarse. La app te avisa cuando el sonido va por Bluetooth o sale por el altavoz del dispositivo.",
            "Sube el volumen del dispositivo casi al máximo y ajusta el nivel en la mesa.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Si el cable se suelta, el sonido puede pararse o pasar al altavoz del dispositivo. La app muestra un aviso enseguida: vuelve a conectar el cable. Después de una llamada, de un cable suelto o de una señal débil la canción sigue para la banda: si la pista no vuelve sola, toca **Volver a tiempo** y suena desde donde va la banda.",
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "En un portátil con el navegador, el audio lo guarda el navegador: usa siempre el mismo navegador y no borres sus datos antes del concierto. Los enlaces de Google Drive también se descargan, si el archivo está compartido como “Cualquier persona con el enlace”." },
          ],
        },
      ],
    },
    {
      id: "stage-bluetooth-sync",
      title: "En el escenario sin internet (Bluetooth)",
      summary: "Cómo la banda se mantiene en la misma canción por Bluetooth cuando la sala no tiene cobertura.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["bluetooth", "sin conexión", "sin cobertura", "sin wifi", "ble", "clave de escenario"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "live-mode-offline"],
      body: [
        { type: "p", text: "En las apps de móvil y tablet, el teléfono del admin también envía por Bluetooth la canción actual, el orden, la luz del pulso, la cuenta de entrada y el punto de la canción. Los teléfonos de los miembros cercanos lo reciben sin emparejar y sin internet." },
        {
          type: "steps",
          title: "Prepárate antes del concierto",
          items: [
            "Todos tienen la setlist en el teléfono: di que sí a la descarga (consulta [[live-mode-offline]]) o abre el concierto una vez con conexión. La clave Bluetooth del concierto llega con ella.",
            "Para la cuenta de entrada, cada teléfono abre además el concierto una vez con internet, primero el del líder: así un teléfono puede comprobar que la cuenta viene de un admin de la banda.",
            "Activa el Bluetooth y permite que BandWith lo use.",
            "En el escenario, todos abren la pantalla de la canción. Sin internet, una línea en la pantalla dice cómo va la conexión: el líder ve por ejemplo **3 teléfonos conectados a ti**, los miembros ven **Conectado al teléfono del líder**. Mientras internet funciona, la línea no aparece.",
          ],
        },
        {
          type: "list",
          title: "Cuando no conecta",
          items: [
            "**Permite el Bluetooth para seguir con la banda cuando se caiga internet.** (el líder ve **Permite el Bluetooth para que la banda te siga cuando se caiga internet.**): BandWith no tiene permiso para usar el Bluetooth. Toca el botón de al lado: **Abrir Ajustes** en iPhone y iPad, **Permitir** en Android. Esta línea aparece también cuando internet funciona.",
            "**El Bluetooth está apagado: actívalo en el Centro de control para seguir sincronizado sin internet.** en iPhone y iPad. En Android dice **El Bluetooth está apagado: actívalo para seguir sincronizado sin internet.**, con el botón **Activar**.",
            "**Sin conexión: pide al líder que entre**: tu teléfono aún no ha encontrado el del líder. El líder ve **Ningún teléfono conectado todavía: pide a la banda que entre**.",
            "**Este dispositivo y el líder tienen setlists distintas: conéctate a internet una vez para seguir al líder.** Aparece cuando se han añadido o quitado canciones después de que el teléfono cargara la setlist por última vez. Un simple cambio de orden no da problemas. Hasta entonces este dispositivo no sigue las canciones del líder. La luz del pulso, la cuenta de entrada y el punto de la canción del líder le siguen llegando por Bluetooth mientras el teléfono del líder esté al alcance. Ve a mano a la canción del líder: la luz del pulso y el resaltado en movimiento aparecen en esa canción.",
            "**La hora de este dispositivo y la del líder son muy distintas: pon fecha y hora automáticas en los dos.** Los mensajes del líder llevan su hora; si va muy por delante de la de este dispositivo no se siguen, porque un teléfono podría falsearla.",
            "**Este dispositivo no puede seguir al líder sin internet.** (el líder ve **Este dispositivo no puede dirigir a la banda sin internet.**): el Bluetooth de este dispositivo no puede hacerlo.",
            "Cuando alguien deja la banda, cada concierto que viene recibe una nueva clave Bluetooth. Los teléfonos con una versión antigua de BandWith se quedan con la clave anterior y sin internet no encuentran a los demás: después de actualizar BandWith, abre el concierto una vez con conexión.",
            "Si una línea dice que el líder aún no está verificado, o que la banda cambió quién puede dirigir, consulta [[follow-in-stage-mode]].",
          ],
        },
        {
          type: "p",
          text: "La cuenta va por Bluetooth solo entre teléfonos con la última versión de BandWith: un teléfono con una versión anterior sigue las canciones y la luz del pulso, y sin internet no muestra la cuenta. Ver [[count-in]].",
        },
        { type: "note", tone: "privacy", text: "Cada concierto tiene su propia clave secreta, que solo reciben los miembros activos de la banda. Solo los teléfonos con la clave encuentran al líder y aceptan sus mensajes." },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Sin sincronización por Bluetooth, y los admins no ven un navegador como listo. No se descarga nada por sí solo, pero un concierto que abriste con conexión se guarda: se abre para tocar desde esa copia sin señal. Una partitura de más de 5 MB espera a que toques **Descargar para usar sin conexión** en la página del concierto." }],
        },
      ],
    },
    // ─────────────────────────── Without signal ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Toca sin señal",
      summary: "Tu teléfono guarda las setlists de tus próximos 7 días, con letras, acordes y tus notas, para que puedas tocar sin señal.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["sin conexión", "offline", "sin señal", "sin cobertura", "sin internet", "descargar", "setlist sin conexión", "modo avión", "sótano", "7 días", "descarga automática"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "p",
          text: "Muchas salas no tienen cobertura. En las apps de móvil y tablet, BandWith guarda en tu dispositivo las setlists de tus próximos 7 días, así que puedes abrirlas y tocar sin internet.",
        },
        {
          type: "list",
          title: "Qué se guarda en tu dispositivo",
          items: [
            "Cada concierto y ensayo de los próximos 7 días en el que participas y que tiene setlist. Los conciertos que has rechazado se quedan fuera.",
            "De cada canción: título, artista, tono, BPM, la letra con acordes y partes vocales, el cuadro de acordes y quién canta qué.",
            "Tus propias notas y archivos de esas canciones. Las notas de nadie más.",
            "La partitura en PDF que la banda subió a cada canción, para que **Abrir la partitura** funcione sin señal.",
            "Esta descarga nunca incluye cachés, contratos ni presupuestos.",
          ],
        },
        {
          type: "steps",
          title: "La primera vez, di que sí una vez",
          items: [
            "Más o menos una semana antes del concierto, recibes una push, por ejemplo «La setlist del sábado, lista sin señal · Descarga letras, acordes y estructuras para The Loft, Brooklyn (11 canciones). Toca para ver qué incluye.»",
            "Tócala. El concierto se abre con una hoja: **Ten la setlist contigo, incluso sin señal.** Dice qué se guarda, dónde y cuánto espacio ocupa más o menos.",
            "Toca **Descargar**, debajo de **Desde ahora se descarga sola**. Esta setlist y las siguientes se descargan solas, sin más preguntas.",
            "O toca **Solo este concierto** (en un ensayo, **Solo este ensayo**) para guardar solo esta.",
            "O toca **Ahora no**. Se te pregunta una vez más, el día anterior.",
          ],
        },
        {
          type: "list",
          title: "En la página del concierto",
          items: [
            "Debajo de la setlist, **Listo sin conexión · actualizado …** significa que la setlist está en este dispositivo y al día.",
            "**Aún no está en este dispositivo** significa que todavía no se ha guardado. Toca **Descargar para usar sin conexión** mientras tengas señal. La primera vez, la misma hoja te pregunta cómo lo quieres.",
            "Si la descarga falla, dice «No se pudo descargar. Inténtalo de nuevo con internet.»",
          ],
        },
        {
          type: "list",
          title: "En el escenario sin señal",
          items: [
            "Abre el concierto o el ensayo como siempre y toca **Live** (en un ensayo, **Ensayar**) en su página, o en Inicio el día del evento. Se abre desde la copia de tu dispositivo.",
            "Una etiqueta arriba dice **Sin red · …**, con la hora en que se guardó la copia.",
            "En las apps de móvil y tablet también funciona un concierto que nunca abriste: la app lo arma con las canciones de la banda guardadas en tu dispositivo, con letras y acordes. Tus notas y archivos no están en esa copia.",
            "Los cambios de canción del líder te siguen llegando por Bluetooth: consulta [[stage-bluetooth-sync]].",
            "Las notas y los cambios que haces esperan en tu dispositivo y se envían cuando vuelve la señal: consulta [[changes-without-signal]].",
          ],
        },
        {
          type: "list",
          title: "Se mantiene al día solo",
          items: [
            "Cuando un admin cambia la setlist o una de sus canciones, tu copia se actualiza al abrir la app, al volver a ella y en segundo plano cuando el teléfono lo permite.",
            "La copia se elimina el día después del concierto, cuando dejas la banda o cambia tu rol, y cuando cierras sesión, con sus archivos.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "La copia está solo en tu dispositivo y es solo para ti. Los admins ven si tu teléfono está listo, nunca lo que contiene.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Recibe la misma pregunta la primera vez, y además ve quién de la banda está listo: consulta [[offline-members-ready]]." },
            { role: "member", text: "Dice que sí una vez; después las setlists se descargan solas." },
            { role: "deputy", text: "Para los sustitutos no se descarga nada por adelantado: un sustituto contratado lee la setlist del concierto con conexión y puede volver a leer sin señal un concierto ya abierto." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "En la web la app también se abre sin señal, en un ordenador donde ya la usaste. No se descarga nada por sí solo, pero un concierto que abriste con conexión se guarda, y se abre para tocar desde esa copia. Una partitura de más de 5 MB espera a que toques **Descargar para usar sin conexión** en la página del concierto. Tus archivos, la sincronización por Bluetooth y la descarga automática solo están en las apps de móvil y tablet: en el escenario, usa esas." }],
        },
        { type: "shot", id: "live-pack-consent", caption: "La pregunta de la primera vez: Descargar, Solo este concierto o Ahora no." },
        { type: "shot", id: "live-offline-ready", caption: "Debajo de la setlist: Listo sin conexión y, para los admins, cuántos miembros están listos." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Cambia tu elección sin conexión",
      summary: "Activa o desactiva las descargas automáticas, espera al Wi-Fi, mira el espacio usado y elimina lo que se guarda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ajustes", "sin conexión", "solo wifi", "borrar sin conexión", "almacenamiento", "espacio", "descarga automática", "datos móviles", "punto de acceso", "uso medido"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Abre **Banda** › **Tú y ajustes**, toca **Ajustes** y luego **Sin conexión y sincronía**.",
            "Activa **Descarga automática** para recibir solas todas las setlists de tus próximos 7 días, con sus archivos. Desactívala para que se te pregunte en cada concierto.",
            "Activa **Solo con Wi-Fi** si lo que se descarga solo debe esperar al Wi-Fi: las setlists con sus archivos, las grabaciones, las canciones y los archivos y grabaciones que bajan al abrir un concierto. Los datos móviles, un punto de acceso personal y un Wi-Fi que el dispositivo marca como de uso medido no cuentan como Wi-Fi. Al abrir un concierto con datos móviles se guardan igualmente la letra, los acordes y las notas (unos pocos KB). Lo que pides a mano llega siempre. En el navegador no se descarga ningún archivo por adelantado; cuando no sabe si estás en Wi-Fi, **Descargar lo que falta** pregunta antes.",
            "Para liberar el espacio, toca **Eliminar todo** y luego otra vez **Eliminar todo** para confirmar. Las setlists vuelven cuando abres el concierto con señal. **Grabaciones** muestra el audio de las canciones guardado en este dispositivo; **Eliminar grabaciones** lo quita solo de aquí.",
            "**Tus próximos 7 días** muestra los conciertos y ensayos que vienen, cada uno con lo que hay en este dispositivo: por ejemplo **Listo sin conexión**, **Canciones aún sin descargar** o **Aún no hay setlist**. Toca **Descargar lo que falta** para bajar el resto: cuánto ocupa, más o menos, lo dice debajo del botón. Con **Solo con Wi-Fi** activado y sin un Wi-Fi seguro, pregunta antes: **Descargar ahora** o **Esperar**.",
          ],
        },
        {
          type: "list",
          items: [
            "**Descarga automática** sigue a tu cuenta en todos los dispositivos. **Solo con Wi-Fi** y lo que se guarda son solo de este dispositivo.",
            "El texto de una setlist ocupa poco. Tus propios archivos de las canciones ocupan la mayor parte del espacio.",
            "El Repertorio también se abre sin señal. Las apps de móvil y tablet mantienen al día solas las canciones, letras y setlists de tus bandas, también con **Descarga automática** desactivada; en la web tienes lo que se cargó por última vez en este dispositivo.",
            "Los admins pueden cambiar una canción o una setlist sin señal: se queda en el dispositivo y llega a la banda cuando vuelve la señal.",
          ],
        },
        { type: "shot", id: "settings-offline-live", caption: "Banda › Tú y ajustes › Ajustes › Sin conexión y sincronía: Descarga automática, Solo con Wi-Fi y Espacio usado." },
      ],
    },
    {
      id: "offline-members-ready",
      title: "Mira quién tiene la setlist para cuando no hay señal",
      summary: "En un concierto o un ensayo, mira cuántos miembros tienen la setlist en el teléfono y avisa a los demás.",
      roles: ["admin"],
      kind: "task",
      keywords: ["listo", "listo sin conexión", "recordar", "miembros listos", "descargar", "4 de 5", "avisar"],
      related: ["live-mode-offline", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Abre el concierto o el ensayo. Debajo de la setlist, busca **Sin conexión: … de … miembros listos**.",
            "Si todos están listos, dice «Todos tienen la setlist en el móvil.» No hay nada más que hacer.",
            "Si no, toca la fila. Muestra quién aún no está listo.",
            "Toca **Recordar** junto a un nombre. Recibe una push que le pide descargarla, y la fila dice cuándo, por ejemplo **Recordado: 15:10**.",
          ],
        },
        {
          type: "list",
          items: [
            "Un miembro está listo cuando su app de móvil o de tablet tiene la última versión de esta setlist. Después de cambiar la setlist, vuelve a contar cuando su teléfono se ha actualizado.",
            "Cada miembro recibe como mucho un recordatorio cada 6 horas para el mismo concierto. Los recordatorios funcionan desde 7 días antes del concierto: antes, la fila dice desde qué día, por ejemplo **Recordar desde el 8 ene**.",
            "Los miembros que solo usan la app web no pueden estar listos: la copia para cuando no hay señal está en las apps de móvil y tablet.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Solo ves si un teléfono está listo, nunca lo que hay en él ni las notas de nadie.",
        },
      ],
    },
    {
      id: "changes-without-signal",
      title: "Cambios hechos sin señal",
      summary: "Lo que cambias sin señal espera en tu dispositivo y se envía solo cuando vuelve la señal.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["cambios sin conexión", "esperando señal", "enviar ahora", "sincronizar", "cola", "pendientes", "bandeja de salida"],
      related: ["live-mode-offline", "my-notes-and-files", "lead-stage-mode", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Sin señal puedes seguir trabajando, en el escenario y en el resto de la app. Lo que escribes se guarda al momento en tu dispositivo y se envía en cuanto vuelve la señal.",
        },
        {
          type: "list",
          title: "Qué espera en tu dispositivo",
          items: [
            "Tus propias notas en una canción ([[my-notes-and-files]]).",
            "Una **Nota para la banda** y los cambios sugeridos a una canción.",
            "Las notas y las marcas de ensayo.",
            "El nuevo orden de la setlist del líder mientras tocáis.",
            "Las canciones y setlists nuevos creados en Repertorio, y los cambios en las setlists: cada uno muestra **Pendiente de envío** en la lista hasta que llega a la banda. Los archivos necesitan conexión: **Añadir canción**, debajo de **Sin el archivo**, añade la canción ahora y el archivo después. Sin señal, la app no puede comprobar si una canción ya está en tu biblioteca, y te lo dice.",
            "Los cambios en una canción (su editor, sus acordes) y los de setlist hechos en la página de un concierto.",
            "Los votos sobre fechas de ensayo, un gasto nuevo de un concierto, cancelar o eliminar un concierto y los cambios del plano de escenario y los canales: consulta [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "Qué ves",
          items: [
            "Una barra arriba cuenta todo lo que espera en este dispositivo, por ejemplo **Sin conexión · 2 cambios esperando señal** (con uno solo, **Sin conexión · 1 cambio esperando señal**). Si no hay nada pendiente, dice cuándo se actualizó la app por última vez, por ejemplo «Sin conexión · actualizado 19:05», o **Sin conexión · ves la copia guardada** cuando no puede saberlo. Mientras tocas ni aparece ni desaparece, para que nada se mueva: está encima de la canción solo si ya estaba al abrirla. Si se va la señal en pleno concierto, la pantalla lo dice con su propia etiqueta.",
            "La barra cuenta estos cambios junto con los conciertos y ensayos creados o editados sin señal (consulta [[offline-mode]]). Los mensajes de chat no entran en el número: cada mensaje dice **Esperando conexión** o **No enviado** en su chat.",
            "Una etiqueta cuenta solo la parte de escenario y ensayos, por ejemplo **2 cambios esperando señal**: si también espera un cambio en un concierto, el número de la barra es mayor. En la pantalla de la canción la etiqueta está en la setlist (toca la franja), debajo del título; la propia franja dice «Sin red · …» con la hora en que las canciones se guardaron en el dispositivo. En la página del concierto o del ensayo está debajo de la setlist, en la fila de sin conexión.",
            "Cuando el líder arrastra una canción sin señal, el estado dice **Guardado en este dispositivo**, y luego **Guardado** cuando llega a la setlist de la banda.",
            "Cuando vuelve la señal, la barra dice **De nuevo en línea · enviando 2 cambios**, sin nada que tocar, y luego **De nuevo en línea · todo al día**, y la etiqueta desaparece. Mientras el servidor no ha respondido, la etiqueta dice **2 cambios pendientes de enviar**.",
            "Si algo no sale, la barra dice **Aún sin enviar: 1 cambio**. Toca **Enviar ahora** para probar otra vez al momento (envía los dos tipos), o el texto para ver la lista. Si ya tenías conexión, la barra aparece pasado medio minuto. Si alguien cambió lo mismo mientras tanto, eliges tú: **Eliminar de todos modos** o **Cancelar de todos modos** para un concierto, **Usar el mío** o **Quedarme con el suyo** para un gasto.",
            "Una nota, una sugerencia o un nuevo orden que el servidor rechaza se queda en el teléfono: la etiqueta dice **1 cambio no se guardó**. Tócala para verlo, con **Copiar** (dice **Copiado**), **Reintentar** y **Quitar** (dice **Quitada** con **Deshacer**).",
            "Un nuevo orden de canciones hecho mientras otra persona cambiaba la setlist (también si tocas Salir justo después de mover) dice “Tu nuevo orden de canciones no se guardó. Alguien cambió la setlist.”: **Usar mi orden** guarda el tuyo, con las canciones que añadieron después de las tuyas; **Quedarme con el suyo** descarta el tuyo.",
            "Una canción o setlist nueva que el servidor rechaza muestra **No guardado** en Repertorio: tócala para ver qué era, con **Copiar**, **Reintentar** y **Quitar**. Con poca señal, una canción o setlist sin respuesta en 4 segundos se queda en el teléfono, y la hoja para añadir una canción siempre se puede cerrar.",
          ],
        },
        {
          type: "list",
          title: "Cuándo se envía",
          items: [
            "En cuanto vuelve la señal, cuando vuelves a abrir la app y cada 30 segundos mientras haya algo pendiente.",
            "Cerrar la app conserva lo pendiente. Se envía la próxima vez que abras la app con señal.",
            "Si cierras sesión mientras algo sigue pendiente, la app pregunta antes: **Enviar ahora** lo envía. Consulta [[sign-out]].",
            "Una nota de ensayo que el servidor rechaza no se tira. La pantalla de la canción dice **Una nota no se guardó**, y el texto de la nota aparece en las notas del ensayo y en Banda › Tú y ajustes › Ajustes › Sin conexión y sincronía, con **Copiar** y **Quitar**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Los miembros cercanos ven el nuevo orden del líder al momento por Bluetooth, antes de que se guarde.",
        },
        { type: "shot", id: "stage-offline-banner", caption: "La pantalla de la canción sin señal: arriba, los cambios esperando señal, y la etiqueta que dice de cuándo es el contenido." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "La pantalla de la canción en móviles, tablets y dispositivos de doble pantalla",
      summary: "Cómo se organiza en cada dispositivo y postura.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["horizontal", "ipad", "surface duo", "monitor de suelo", "postura portátil", "pantalla completa", "barra lateral", "pasapáginas", "deck", "rail"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "Una columna: la franja arriba, la canción, y **Anterior**, el botón del centro y **Siguiente** abajo. En una pantalla estrecha **Anterior** y **Siguiente** son solo flechas. Toca la franja para ver la setlist y el horario." },
            { devices: ["tablet", "web", "duoBook"], text: "En una pantalla ancha en horizontal y en un dispositivo de doble pantalla abierto como un libro, la canción ocupa toda la pantalla. Una columna junto a la canción tiene la sala, **Setlist** con todas las canciones (la actual resaltada, la siguiente con **A continuación**), el acorde que toca ahora y el siguiente en grande, por dónde va la banda y un mapa de las secciones de la canción. Toca una canción de la columna para ir a ella. **Opciones** pasa al final de la fila de abajo." },
            { devices: ["tablet"], text: "En vertical, un deck encima de la canción tiene un punto por cada canción de la setlist, el acorde de ahora y el siguiente en grande, por dónde va la banda, las secciones con su nombre y la entrada de la canción siguiente. La letra va en dos columnas cuando la pantalla es lo bastante ancha." },
            { devices: ["duoClosed"], text: "**Abrir Live** está en la barra lateral; el día del concierto es **Live**, el botón grande de abajo. La propia pantalla de la canción oculta la barra." },
            { devices: ["duoLaptop"], text: "Monitor de suelo: pon el dispositivo de pie en el suelo del escenario como un monitor. La canción está en la mitad vertical. La mitad plana tiene el acorde de ahora y el siguiente, por dónde va la banda, el mapa de las secciones, la entrada de la canción siguiente y los botones. Las flechas y Re Pág/Av Pág también avanzan, así que funcionan los pedales pasapáginas Bluetooth." },
            { devices: ["web"], text: "Funcionan la sincronización en directo por internet y la luz del pulso. Sin sincronización por Bluetooth, y nada se descarga por sí solo: un concierto que abriste con conexión se sigue abriendo para tocar desde su copia. Una partitura de más de 5 MB espera a que toques **Descargar para usar sin conexión** en la página del concierto. **Pantalla completa** también oculta las barras del propio navegador, donde el navegador lo permite." },
          ],
        },
        { type: "p", text: "Una setlist sin letras ni cuadros de acordes mantiene un diseño más sencillo en todos los dispositivos: el horario y la setlist, con **Pantalla completa** y **Salir de pantalla completa**. Atrás en Android y Escape salen primero de la pantalla de la canción, no del concierto que hay debajo." },
      ],
    },
  ],

  faq: [
    {
      q: "¿Los miembros pueden editar canciones o setlists?",
      a: "No. Los miembros leen todas las canciones y setlists. Sugieren canciones nuevas y cambios en letras, acordes o notas, y un admin los revisa. Solo los admins pueden editar setlists.",
      roles: ["member"],
    },
    {
      q: "¿Quién ve mis notas en una canción?",
      a: "Solo tú. Ni la banda ni los admins. Para compartir una, ábrela y toca Sugerir a la banda.",
    },
    {
      q: "He transportado una canción en mi pantalla. ¿Cambió para todos?",
      a: "No. Mi tonalidad, en la página de la canción o mientras tocas, solo cambia tu pantalla. Para cambiar el tono de la banda, un admin usa Tono y acordes en el editor de la canción.",
    },
    {
      q: "¿Por qué no puedo importar una lista de canciones?",
      a: "Importar una lista va directamente a la biblioteca de la banda, así que es solo para admins. Los miembros sugieren canciones de una en una.",
      roles: ["member"],
    },
    {
      q: "¿Cambiar la setlist de un concierto cambia la setlist guardada desde la que la cargué?",
      a: "No. Un concierto recibe su propia copia, con el nombre del concierto. La setlist desde la que la cargaste se queda como estaba.",
      roles: ["admin"],
    },
    {
      q: "¿La banda recibe una notificación por cada canción que muevo?",
      a: "No. No se envía nada hasta que guardas. Entonces cada persona recibe una sola push que resume lo que ha cambiado.",
      roles: ["admin"],
    },
    {
      q: "¿Se puede tocar sin internet?",
      a: "Sí. Las apps de móvil y tablet guardan las canciones y setlists de tu banda, así que las tienes incluso sin señal; di que sí una vez a la descarga para guardar también tus notas y archivos de los próximos 7 días. El teléfono del líder mantiene a la banda en la misma canción por Bluetooth, con la luz del pulso y la cuenta de entrada. En la web no se descarga nada por sí solo y no hay sincronización por Bluetooth, pero lo que abriste con conexión se sigue abriendo para tocar. Una partitura de más de 5 MB espera a que toques **Descargar para usar sin conexión** en la página del concierto.",
    },
    {
      q: "¿Mi teléfono descarga las setlists sin preguntar?",
      a: "No. La primera vez te lo pregunta una hoja. Elige Descargar y las siguientes setlists se descargan solas. Puedes cambiarlo cuando quieras en Banda › Tú y ajustes › Ajustes › Sin conexión y sincronía.",
    },
    {
      q: "¿Las setlists de mi teléfono incluyen cachés o contratos?",
      a: "No. Solo letras, acordes, estructuras, partes vocales, las partituras en PDF de la banda y tus propias notas y archivos. Los cachés, los contratos, los presupuestos y las notas de otros miembros nunca van a tu teléfono.",
    },
    {
      q: "¿Por qué algunas líneas de la letra aparecen atenuadas?",
      a: "Mi parte está activado: las líneas que no cantas se atenúan un poco. Toca Todos sobre la letra para verlas todas.",
    },
    {
      q: "¿Puedo oír la luz del pulso?",
      a: "No. La luz del pulso es solo visual: un destello alrededor del borde de la pantalla en cada pulso.",
    },
    {
      q: "¿Por qué mi teléfono deja de seguir al líder?",
      a: "Mirar otra canción (Anterior, Siguiente, deslizar o la setlist) dura 8 segundos: después tu pantalla vuelve sola a la canción del líder, o toca Volver ya. Si tocaste Me quedo aquí o Siguiendo, vas por tu cuenta hasta que toques Seguir.",
      roles: ["member"],
    },
    {
      q: "¿Qué pasa con una canción sugerida que el admin rechaza?",
      a: "Se elimina con los archivos que adjuntaste, y recibes una push con el motivo del admin si lo ha dado.",
      roles: ["member"],
    },
    {
      q: "¿Por qué no veo el foro de iReal Pro dentro de la app en la web?",
      a: "El foro no se puede mostrar dentro de una página web, así que se abre en su propia ventana. Copia ahí un enlace y toca Pegar enlace, o arrastra el enlace a la casilla.",
    },
    {
      q: "¿Por qué una canción no tiene botón Play mientras toco?",
      a: "Play es el botón del líder: los miembros ven Siguiendo en su lugar. Para el líder, a una canción sin BPM no se le puede dar la entrada, así que el botón dice Diriges tú: añade el BPM en el editor de la canción, en Detalles. Las canciones que se tocan con pista de acompañamiento reciben la cuenta como las demás.",
    },
  ],

  glossary: [
    { term: "Repertorio", definition: "La biblioteca de canciones de la banda. Todos los miembros activos leen todas las canciones.", see: "repertoire-overview" },
    { term: "Lista / Aprendiendo / Sugerida", definition: "El estado de una canción: la banda la toca, la está aprendiendo, o la ha sugerido un miembro y espera a un admin.", see: "song-menu-actions" },
    { term: "Setlist", definition: "Una lista ordenada de canciones de la banda para un concierto o una ocasión, que escriben los admins.", see: "build-a-setlist" },
    { term: "Set", definition: "Una parte de una setlist, por ejemplo antes y después de un descanso (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Setlist guardada", definition: "Una setlist del Repertorio con la que empiezas un concierto; el concierto recibe su propia copia.", see: "setlists-and-sets" },
    { term: "Acordes en línea", definition: "Acordes escritos entre corchetes justo antes de la palabra en la que caen, como [Am]palabra.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "Un formato de texto para letras con acordes entre corchetes. BandWith importa archivos .cho, .chordpro y .pro.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "Un archivo de letra con un tiempo para cada línea. BandWith importa archivos .lrc, para que las líneas se iluminen sin marcarlas a mano.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "Un formato de archivo para partituras. BandWith lee sus símbolos de acordes y su letra.", see: "import-chords-and-lyrics" },
    { term: "Cifrado de iReal Pro", definition: "Un cifrado compás a compás con forma, tono, estilo y tempo, importado desde un enlace de iReal Pro.", see: "import-from-ireal-pro" },
    { term: "Vista de la canción", definition: "Cómo se muestra una canción. En su página: Letra, Cuadro o Partitura, con Acordes activado o no. Mientras tocas: Letra, Letra y acordes, Cuadro de acordes, Partitura o Acordes grandes. Se recuerda en cada dispositivo.", see: "read-a-song" },
    { term: "Cuadro de acordes", definition: "Solo los acordes: las secciones de la canción con sus acordes en casillas, o el cifrado de iReal compás a compás.", see: "read-a-song" },
    { term: "Acordes grandes", definition: "Una vista de la canción mientras tocas: solo el acorde que toca ahora y el siguiente, muy grandes.", see: "stage-mode" },
    { term: "Transponer para la banda", definition: "Cambiar el tono, el cifrado y los acordes de una canción para todos, desde el editor de la canción, en Tono y acordes.", see: "transpose-and-tempo" },
    { term: "Mis notas", definition: "Notas y archivos privados en una canción de la banda, que solo ves tú.", see: "my-notes-and-files" },
    { term: "Sugerencia", definition: "La propuesta de un miembro: una canción nueva, una corrección de letra o de acordes, o una nota para la banda.", see: "review-song-suggestions" },
    { term: "Live", definition: "La pantalla negra para tocar en el concierto (en un ensayo la misma pantalla se abre con **Ensayar**): la canción actual, la setlist y, el día del concierto, el horario.", see: "stage-mode" },
    { term: "Líder", definition: "Mientras se toca, el admin de la banda cuyos cambios de canción y de orden llegan a todos los miembros.", see: "lead-stage-mode" },
    { term: "Siguiendo", definition: "El estado de un miembro mientras se toca: la pantalla se queda en la canción y el punto del líder. Después de mirar otra canción, Volver ya o Seguir la devuelve.", see: "follow-in-stage-mode" },
    { term: "Luz del pulso", definition: "El metrónomo visual del escenario: un destello en cada pulso, sincronizado entre teléfonos.", see: "stage-click" },
    { term: "Horario", definition: "Las horas de montaje, prueba de sonido, show y fin, encima de la setlist en Live.", see: "stage-mode" },
    { term: "Monitor de suelo", definition: "La pantalla de la canción en un dispositivo de doble pantalla plegado como un portátil: la canción en la mitad vertical; los acordes, las secciones y los botones en la mitad plana.", see: "stage-mode-on-devices" },
    { term: "Setlist sin conexión", definition: "La copia de la setlist de un concierto o un ensayo guardada en tu teléfono para cuando no hay señal: letras, acordes, partes vocales y tus propias notas.", see: "live-mode-offline" },
    { term: "Parte vocal", definition: "Quién canta una línea o unas palabras: Voz principal, Segunda voz, Coros, Todos o Hablado, cada una con su propio aspecto.", see: "voice-parts" },
    { term: "Mi parte", definition: "La opción sobre la letra de una canción que mantiene brillantes las líneas que cantas y atenúa un poco las demás. Todos muestra todas las líneas igual. Se guarda en cada dispositivo.", see: "highlight-my-part" },
    { term: "Cuenta de entrada", definition: "Los números en cada teléfono, al tempo y en el compás de la canción, antes de que entre la banda: 1 2 3 4 en 4/4.", see: "count-in" },
    { term: "Resaltado en movimiento", definition: "Mientras tocas, el acorde que toca ahora y la línea que se canta se iluminan a tempo con el líder. Viene activado; cada dispositivo puede ocultarlo en Opciones.", see: "follow-the-tempo" },
  ],
};

export default music;
