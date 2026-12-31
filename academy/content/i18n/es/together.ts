import type { AreaText } from '../../types';

const together: AreaText = {
  area: {
    id: "together",
    title: "Ensayos, encuestas y chat",
    intro: "Programa ensayos, encuentra una fecha a la que pueda ir toda la banda y habla con los demás en los chats de la banda, de los eventos y privados.",
    icon: "chat",
  },

  articles: [
    {
      id: "create-a-rehearsal",
      title: "Crea un ensayo",
      summary: "Una sola página: el día, las horas, el lugar y quién viene. Lo demás, solo si hace falta.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nuevo ensayo", "programar ensayo", "ensayar", "ensayo de la banda", "sesión"],
      related: ["rehearsal-songs-and-prep-tasks", "create-a-rehearsal-poll", "propose-a-rehearsal", "recurring-rehearsals", "rehearsal-drafts"],
      body: [
        { type: "p", text: "Los admins crean un ensayo cuando ya se sabe el día. ¿No tienes claro el día? Pregunta a la banda: consulta [[create-a-rehearsal-poll]]." },
        {
          type: "steps",
          title: "En un teléfono",
          items: [
            "Toca **Crear** (el + de la barra inferior) y elige **Nuevo ensayo**. O toca un día libre en **Calendario**.",
            "La página propone el próximo día sin nada y dice cuántos miembros están libres. Toca **Fecha**, **Empieza** o **Termina** para cambiarlos.",
            "Escribe el **Lugar**, o toca uno donde la banda ensayó hace poco. ¿Aún no hay sala? Toca **Aún sin reservar**: la página del ensayo la pide más tarde.",
            "**Quién viene** empieza con toda la banda. Tócalo para solo una parte: **Voces**, **Rítmica**, **Acústico**, o personas una a una.",
            "Toca **Crear ensayo**. La línea de encima dice cuántas personas reciben un aviso.",
          ],
        },
        { type: "shot", id: "shot-rehearsal-wizard", caption: "Un ensayo nuevo: día, horas, lugar y quién viene, en una sola página." },
        {
          type: "list",
          title: "Añade solo si hace falta",
          items: [
            "**Se repite**: **Una vez**, **Semanal**, **Quincenal** o **Mensual** ([[recurring-rehearsals]]).",
            "**Qué ensayar** y **Tareas y notas** ([[rehearsal-songs-and-prep-tasks]]).",
            "**Para un concierto**: el concierto que prepara. También se puede llamar a sus sustitutos.",
            "**Coste de la sala**: **Gratis** o **Pagado**. Si la sala se paga, la página muestra cuánto toca a cada uno.",
          ],
        },
        { type: "p", text: "Quien viene recibe un aviso, y el ensayo aparece en su calendario con **¿Vienes?** ([[answer-a-rehearsal-invite]]). Tú quedas como que vas, salvo que te quites de la lista: igualmente gestionas el ensayo. **Nombre** puede quedar vacío: el ensayo lo toma de quién viene." },
        { type: "note", tone: "tip", text: "Sin conexión, el ensayo se guarda en este dispositivo y se envía cuando vuelvas a tener red." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Una pantalla: las mismas filas que en el teléfono, en columnas, con la **Vista previa** al lado." },
            { devices: ["duoClosed", "duoBook", "duoLaptop", "duoLand"], text: "Un teléfono de doble pantalla usa la página del teléfono. Cerrar y Atrás pasan a la barra lateral cuando está visible." },
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Crea, edita y elimina ensayos." },
            { role: "member", text: "No puede crear uno: **Crear** muestra **Proponer ensayo** ([[propose-a-rehearsal]])." },
            { role: "deputy", text: "Nunca ve esta página. A los sustitutos de un concierto se les llama desde un ensayo hecho para ese concierto." },
          ],
        },
      ],
    },
    {
      id: "rehearsal-songs-and-prep-tasks",
      title: "Añade canciones y tareas previas a un ensayo",
      summary: "Elige las canciones que se van a trabajar y lo que cada uno debe preparar antes del ensayo.",
      roles: ["admin"],
      kind: "task",
      keywords: ["canciones a ensayar", "setlist del ensayo", "tareas", "pendientes", "preparar", "traer"],
      related: ["create-a-rehearsal", "edit-a-rehearsal", "the-rehearsal-page", "todo-and-task-templates"],
      body: [
        {
          type: "p",
          text: "Añade canciones y tareas al crear el ensayo, en **Añade solo lo que necesites**, o después en su página ([[edit-a-rehearsal]]). Los miembros ven las canciones en la página del ensayo.",
        },
        {
          type: "steps",
          title: "Canciones",
          items: [
            "Abre **Qué ensayar**, toca **Añadir canciones** y elígelas de tu repertorio.",
            "O toca **Plantilla de setlist** para partir de una de las setlists guardadas de la banda. En el editor de setlists puedes buscar en la biblioteca, añadir una canción a mano (**Nueva canción** abre la misma hoja que **Añadir canción**: **Título de la canción \\***, **Artista original**, tono, BPM y duración) y luego tocar **Listo**. En una setlist nueva, el **Nombre de la setlist** empieza vacío, con «Nueva setlist» en gris: toca :check: a la derecha del campo para usarlo, o escribe el tuyo.",
            "Para quitar una canción, toca la X junto a ella en **Canciones elegidas**.",
          ],
        },
        {
          type: "steps",
          title: "Tareas previas",
          items: [
            "Abre **Tareas y notas**, escribe en **Añadir una tarea** y toca **+**, o usa una de tus listas.",
            "Debajo de la que acabas de añadir, elige **Quién** la hace y **Cuándo**. Los dos pueden quedar vacíos.",
            "Toca la flecha de una tarea para cambiarla o quitarla.",
          ],
        },
        {
          type: "p",
          text: "En un ensayo programado, las tareas se escriben directamente en su página, en **TAREAS**: se guardan a medida que las añades. Consulta [[event-tasks]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Solo los admins eligen y cambian las canciones del ensayo. Los miembros abren la lista con **SETLIST**, pero no pueden editarla.",
        },
      ],
    },
    {
      id: "edit-a-rehearsal",
      title: "Edita un ensayo",
      summary: "Cambia el día, las horas, el lugar, las personas, el coste, las canciones, las notas o las tareas en la propia página del ensayo.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cambiar ensayo", "mover ensayo", "reprogramar", "actualizar ensayo"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Abre el ensayo desde el **Calendario** o desde Inicio.",
            "Toca lo que quieras cambiar: el día y las horas, el lápiz junto al lugar, **Vienen**, o **EDITAR** junto a las canciones, **NOTAS PARA LA BANDA** o **COSTE DE SALA**. Las tareas se escriben en la misma página, en **TAREAS**.",
            "Se abre un panel solo con esa parte. **Título, fecha y horarios** tiene también **Se repite**; **Plantilla** tiene **Seleccionar todo**.",
            "Toca **Guardar**. Sigue desactivado hasta que cambies algo.",
          ],
        },
        { type: "p", text: "Si cierras el panel con :x:, Atrás o deslizando hacia abajo, el ensayo queda como estaba. Si cambiaste algo, **¿Guardar los cambios?** pregunta antes: **Guardar**, **Descartar** o **Seguir editando**. Abrir otra parte del ensayo pregunta lo mismo. Las canciones tienen su propio **Guardar** en el panel de la setlist." },
        {
          type: "list",
          title: "A quién se avisa",
          items: [
            "Una fecha u hora de inicio nuevas vuelven a preguntar: quien dijo que sí vuelve a «sin respuesta» y recibe «Ensayo movido» con la pregunta. Quien rechazó solo recibe la nueva fecha.",
            "Un ensayo que se repite tiene una sola respuesta por miembro para toda la serie: mover la serie (otro día u hora de inicio) vuelve a preguntar a todos; mover **Solo esta fecha** vuelve a preguntar solo para esa fecha, y la serie mantiene sus respuestas. Un miembro también puede decir que no a una sola fecha ([[answer-a-rehearsal-invite]]).",
            "Una hora de fin o un lugar nuevos envían una notificación y una push «Ensayo actualizado» a las personas del ensayo.",
            "Los miembros que añades a la plantilla reciben la invitación «Nuevo ensayo».",
          ],
        },
        { type: "note", tone: "tip", text: "Los ensayos pasados se editan igual, también en una tablet. Los miembros ven la página sin lápices ni **EDITAR**." },
      ],
    },
    {
      id: "delete-a-rehearsal",
      title: "Elimina (cancela) un ensayo",
      summary: "Quita un ensayo del calendario; se avisa a todos los que estaban en él.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cancelar ensayo", "eliminar ensayo", "borrar ensayo"],
      related: ["edit-a-rehearsal", "recurring-rehearsals"],
      body: [
        {
          type: "steps",
          items: [
            "Abre el ensayo.",
            "Toca **Opciones** (el botón … de arriba) y luego **Eliminar este ensayo**.",
            "Toca **Sí, eliminar**, o **Cancelar** para conservarlo. Un ensayo que se repite pregunta en cambio qué fechas: **Cancelar esta fecha** quita solo la fecha que abriste y dice a quién se avisa, **Eliminar toda la serie** dice cuántas fechas son y a quién se avisa, y luego las quita todas con sus notas. Los sustitutos sin cuenta invitados a esa fecha que no reciben un email sobre ello aparecen enseguida en una lista, con el mensaje listo para enviar.",
          ],
        },
        { type: "note", tone: "warning", text: "Eliminar un ensayo o toda una serie no se puede deshacer. Una sola fecha cancelada puede volver: un admin abre la serie y toca **RESTAURAR** junto a ella, en **Fechas canceladas**. A los sustitutos que sabían que no se hacía se les avisa entonces de que vuelve a estar en pie, o aparecen en la lista con el mensaje listo." },
        { type: "p", text: "Los miembros del ensayo reciben una notificación y una push «Ensayo cancelado». Si lo abren desde una notificación antigua, ven **Ensayo cancelado** y una nota de que un admin lo ha eliminado." },
      ],
    },
    {
      id: "rehearsal-drafts",
      title: "Guarda un ensayo como borrador",
      summary: "Deja un ensayo nuevo a medias y termínalo después.",
      roles: ["admin"],
      kind: "task",
      keywords: ["borrador", "sin terminar", "guardar para luego"],
      related: ["create-a-rehearsal"],
      body: [
        {
          type: "steps",
          items: [
            "En un ensayo nuevo, cierra la página (:x: o Atrás) después de escribir algo.",
            "En **¿Guardar este ensayo como borrador?**, toca **Guardar borrador**. **Descartar** lo tira; :x: (**Seguir editando**) vuelve al asistente.",
            "Para terminarlo, abre el borrador desde Borradores en la pantalla de Inicio, o desde su día en el calendario.",
            "Para tirar un borrador que reabriste, ciérralo y toca **Eliminar borrador**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Solo tú ves tus borradores. Los miembros no reciben nada hasta que creas el ensayo." },
        { type: "p", text: "Si falla al guardar, la página sigue abierta y el ensayo queda también como borrador: no pierdes nada de lo que escribiste." },
        {
          type: "devices",
          rows: [{ devices: ["tablet"], text: "En una tablet, el editor en una sola pantalla tiene su propio botón de guardar como borrador en la cabecera." }],
        },
      ],
    },
    {
      id: "recurring-rehearsals",
      title: "Ensayos periódicos",
      summary: "Cómo aparecen y funcionan los ensayos semanales, quincenales y mensuales.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["ensayo semanal", "repetir", "cada semana", "serie", "quincenal", "mensual"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "answer-a-rehearsal-invite"],
      body: [
        { type: "p", text: "Cuando **Se repite** no es **Una vez**, BandWith guarda un solo ensayo con una regla de repetición. La lista **Próximos** muestra la serie una sola vez: una tarjeta con :refresh: y cada cuánto se repite, la fecha **PRÓXIMA** en grande y las dos siguientes. Una fecha movida sola (**MOVIDA AL …**) o cancelada (**FECHA CANCELADA**) tiene su propia tarjeta. Inicio muestra solo la próxima fecha. La cuadrícula del mes muestra todas las fechas, hasta dos años vista: la próxima en el color de los ensayos, las siguientes con contorno y :refresh: (**repetición** en la leyenda). En la página del ensayo, **PRÓXIMAS FECHAS** lista las próximas 8 (**VER MÁS** para el resto); toca una fecha para abrirla. Los admins tocan ⋯ en una fecha para **Mover esta fecha** o **Cancelar esta fecha** sola, o tocan **EDITAR TODA LA SERIE**. Bajo **Se repite**, **Termina** dice cuándo se detiene la serie: **Nunca**, **En una fecha** o **Tras…** un número de veces. Una serie nueva termina a los 3 meses, y la línea de abajo dice lo que resulta, por ejemplo 13 ensayos · CADA MARTES · 22 dic – 16 mar. Dos semanas antes del final, los admins ven «Esta serie termina el …» en Inicio: **Extender** añade 3 meses." },
        {
          type: "table",
          head: ["Se repite", "Qué muestra el ensayo"],
          rows: [
            ["Una vez", "ninguna etiqueta de frecuencia: solo ENSAYO"],
            ["Semanal", "CADA {day}, por ejemplo CADA MARTES"],
            ["Quincenal", "{day} CADA 2 SEMANAS"],
            ["Mensual", "MENSUAL"],
          ],
        },
        { type: "note", tone: "warning", text: "Todas las fechas de una serie comparten el mismo ensayo: una plantilla, una respuesta por miembro, una setlist. Dos cosas se pueden hacer con una sola fecha: cancelarla (**Cancelar esta fecha**, consulta [[delete-a-rehearsal]]) y cambiarla: al cambiar el título, la fecha, una hora, el lugar, las notas o el coste, **¿Qué fechas cambiar?** ofrece **Esta fecha** o **Todas las fechas**. Una fecha cambiada por separado pasa a ser un ensayo propio. La formación y las canciones son para todas las fechas. Aun así, cada miembro puede decir que no a una sola fecha ([[answer-a-rehearsal-invite]])." },
      ],
    },
    {
      id: "the-rehearsal-page",
      title: "La página del ensayo",
      summary: "Qué muestra un ensayo a los admins y a los miembros.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["detalle del ensayo", "asistencia", "coste de sala", "canciones a ensayar", "Live"],
      related: ["answer-a-rehearsal-invite", "edit-a-rehearsal", "event-and-rehearsal-chats", "rehearsal-songs-and-prep-tasks", "stage-mode"],
      body: [
        { type: "p", text: "Abre un ensayo desde **Calendario** o Inicio. De arriba abajo, su página tiene:" },
        {
          type: "list",
          items: [
            "**¿Vienes?** en la barra de abajo, hasta que respondas; luego **Tu respuesta**, con **Cambiar** ([[answer-a-rehearsal-invite]]).",
            "**Practicar**, el botón grande de abajo: las canciones, para repasarlas por tu cuenta (arriba a la derecha mientras abajo está **¿Vienes?**). Desde media hora antes del ensayo, o en cuanto alguien lo empieza, el botón es **Ensayar**: letra, acordes y la luz del pulso, con el admin al mando ([[stage-mode]]). Antes, **Ensayar** está en **Opciones**. Si el día del ensayo aún no hay canciones, el admin ve **Elegir canciones**.",
            "El día, las horas y cuánto dura, juntos. Los admins los tocan para cambiarlos. El lugar está bajo el título, con **Cómo llegar**.",
            "**Cabina**, bajo las canciones (admins): un miembro puede poner el audio y mover la pantalla de todos solo en este ensayo ([[stage-manager]]).",
            "**Vienen**, **Notas** y **Tareas**: a un toque, quién viene y qué respondió, las notas de las canciones y lo que hay que preparar.",
            "Las canciones del día. Toca una para abrirla y practicar; **EDITAR** (admins) o **SETLIST** abre la lista completa.",
            "**NOTAS PARA LA BANDA**: el objetivo o la nota del ensayo, si la hay (las notas por canción están en **NOTAS DEL ENSAYO**).",
            "**TAREAS**: qué preparar, quién lo hace y cuántas están hechas. Toca una tarea para marcarla.",
            "**COSTE DE SALA**: la sala, las horas, el total y **Dividido entre {count} asistentes**, con el importe **C/U**.",
            "Abajo: **CHAT DEL ENSAYO** para los admins y para los miembros que dijeron que van. **Opciones** (…) tiene **Añadir al calendario de este dispositivo** y **Añadir a Google Calendar**; los admins ven también **Editar título, fecha y horarios** y **Eliminar este ensayo**, los miembros **Retirarme de este ensayo**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Ve todo lo anterior, también el **COSTE DE SALA**, y puede editar o eliminar el ensayo." },
            { role: "member", text: "Ve el ensayo solo si el admin lo incluyó: horas, lugar, quién viene, canciones, notas y tareas. El coste del estudio no se muestra a los miembros. Para salirse está **Opciones**." },
            { role: "deputy", text: "Un sustituto reservado para el concierto ve los ensayos hechos para él: la invitación, una nueva fecha, hora o lugar y la cancelación, en la app o por correo. Si el ensayo se repite, ve cada cuánto y hasta cuándo, y todas las fechas van a su calendario. Las canciones están en su página; las canciones nuevas llegan a los sustitutos en BandWith como notificación, sin correo. Responde **Me apunto** o **No puedo**. Si dijo que no y la fecha cambia, la banda puede volver a preguntarle. Si el concierto se cancela, sus ensayos también se cancelan para él; cuando el concierto se recupera, se le vuelve a preguntar por los ensayos que aún quedan antes de él. Los demás ensayos de la banda siguen ocultos." },
          ],
        },
        { type: "note", tone: "privacy", text: "El coste total de la sala es dinero de la banda y queda para los admins. Durante una encuesta, los miembros solo ven su parte («$12 cada uno»)." },
      ],
    },
    {
      id: "answer-a-rehearsal-invite",
      title: "Responde a la invitación a un ensayo o retírate",
      summary: "Dile al admin si vas, cambia tu respuesta o retírate más tarde.",
      roles: ["member"],
      kind: "task",
      keywords: ["responder", "voy", "no puedo", "rechazar ensayo", "retirarse"],
      related: ["the-rehearsal-page", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          title: "Responde",
          items: [
            "En Inicio, en **Te toca**, o en el buzón (la campana), toca **Me apunto** o **No puedo** en la línea del ensayo. O abre el ensayo desde **Calendario**.",
            "En su página, **¿Vienes?** está en la barra de abajo, con **Me apunto** y **No puedo**. Dice hasta cuándo responder, para que el admin pueda confirmar la sala.",
            "Para cambiarla, toca **Cambiar** junto a **Tu respuesta** y elige de nuevo. Si la app dice que los admins aún no lo saben, tu respuesta está guardada: toca **Reintentar** para enviar el aviso.",
          ],
        },
        {
          type: "steps",
          title: "Retírate",
          items: [
            "Abre el ensayo y toca **Opciones** (el botón … de arriba).",
            "Toca **Retirarme de este ensayo**.",
            "En **¿Te retiras?**, toca **Confirmar**. Los admins de la banda reciben un aviso.",
          ],
        },
        { type: "p", text: "En un ensayo que se repite, **No puedo** y **Retirarme de este ensayo** preguntan **¿Qué fechas no puedes?** Toca **Solo el …** para esa fecha nada más: en las demás sigues dentro, la banda ve **No puede el …** junto a tu nombre, y **Puedo ir** en esa fecha lo deshace. **Todas las fechas** te quita de todas." },
        { type: "note", tone: "tip", text: "Después de **No puedo** o de salirte, la fecha sigue en tu Calendario, en gris, con **No puedes ir**. Si al final puedes ir, toca ahí **Puedo ir**: se avisa a los admins de la banda." },
        {
          type: "devices",
          rows: [{ devices: ["duoClosed", "duoBook", "duoLand"], text: "En un móvil de doble pantalla, **Opciones** está en la barra lateral con las demás acciones de la cabecera." }],
        },
      ],
    },
    {
      id: "propose-a-rehearsal",
      title: "Propón un ensayo (miembros)",
      summary: "Pide al admin un ensayo sobre un tema, con los días que te vienen bien.",
      roles: ["member"],
      kind: "task",
      keywords: ["pedir ensayo", "sugerir ensayo", "propuesta de un miembro", "solicitar ensayo"],
      related: ["handle-a-rehearsal-proposal", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          items: [
            "Toca **Crear** (el + de la barra inferior) y elige **Proponer ensayo**. En un **Calendario** vacío también puedes tocar **Proponer ensayo**.",
            "Si estás en varias bandas, elige la banda en **Elige la banda**.",
            "Escribe un **Tema**, por ejemplo «Practicar las transiciones del nueva setlist». Es obligatorio.",
            "Si quieres, toca los **Días preferidos (opcional)** que te vienen bien.",
            "Si quieres, añade **Notas o canciones (opcional)**.",
            "Toca **Enviar**, debajo de **A los admins**.",
          ],
        },
        { type: "p", text: "Los admins de la banda reciben un aviso. En el **Calendario**, junto a tu próxima fecha, la propuesta aparece como **Tu propuesta de ensayo**, con **Espera admin**. Se queda hasta que un admin la convierte en encuesta o la rechaza, o hasta el último de tus días preferidos (7 días si no elegiste ninguno): luego sale de todas las listas. Si el aviso no pudo salir, la app lo dice: toca **Enviar de nuevo**. Nunca crea una segunda propuesta." },
        { type: "note", tone: "warning", text: "Puedes enviar una propuesta cada 7 días por banda. Cuando la has usado, la pantalla muestra **Límite semanal alcanzado** y la fecha de la **Próxima propuesta disponible**. El servidor también comprueba el límite." },
        {
          type: "list",
          title: "Casos especiales",
          items: [
            "Si aún no estás en una banda, ves **Necesitas una banda**, con **Crear banda**.",
            "Si un admin rechaza tu propuesta, recibes «Propuesta de ensayo rechazada» (notificación y push), con el motivo si lo indicó, y desaparece de tu lista.",
            "¿Has cambiado de idea? Toca **Retirar** en tu propuesta y luego **Retirar** otra vez en «¿Retirar tu propuesta?». Los admins dejan de verla.",
          ],
        },
        { type: "roles", rows: [{ role: "admin", text: "Los admins no proponen: crean directamente el ensayo o una encuesta. Consulta [[create-a-rehearsal]]." }] },
      ],
    },
    {
      id: "handle-a-rehearsal-proposal",
      title: "Gestiona la propuesta de ensayo de un miembro",
      summary: "Convierte la propuesta de un miembro en una encuesta de disponibilidad, o recházala.",
      roles: ["admin"],
      kind: "task",
      keywords: ["propuesta", "crear encuesta", "rechazar propuesta", "descartar propuesta", "petición de un miembro"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll"],
      body: [
        {
          type: "steps",
          items: [
            "Encuentra la propuesta en Inicio, en **Te toca**, en el **Calendario**, junto a tu próxima fecha (**Propuesta de ensayo**, con quien la pidió) o en su notificación.",
            "Toca **Crear encuesta**. **Pregunta a la banda** se abre con el tema como nombre, la nota y los días preferidos ya elegidos.",
            "Revisa los días y publica como en [[create-a-rehearsal-poll]].",
            "O abre la propuesta y toca **Rechazar**. En **¿Rechazar esta propuesta?**, añade un motivo si quieres y toca **Rechazar**. Se avisa a quien la propuso, con tu motivo.",
            "Si no haces nada, la propuesta sale de la lista después del día que indica **Abierta hasta el**.",
          ],
        },
        { type: "note", tone: "tip", text: "La propuesta de un miembro no lleva canciones, lugar ni coste. Añádelos en el editor antes de publicar." },
      ],
    },
    {
      id: "create-a-rehearsal-poll",
      title: "Preguntar a la banda qué día",
      summary: "Ofrece unos días y deja que la banda vote los que le van bien.",
      roles: ["admin"],
      kind: "task",
      keywords: ["encuesta", "votar", "disponibilidad", "buscar fecha", "doodle", "encuesta de fechas"],
      related: ["poll-who-votes-and-deadline", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "En un teléfono",
          items: [
            "Toca **Crear**, elige **Nuevo ensayo** y luego toca **¿No sabes qué día?**",
            "En **¿Qué días?**, toca los días que quieres ofrecer. Cada uno muestra cuántos miembros están libres. Pon **Empieza** y **Termina**.",
            "**La banda vota sobre** muestra lo que ofreces. Toca **Quitar horario** para quitar uno. **Otro día u otras horas** añade un día con sus propias horas.",
            "Si quieres, pon **Lugar**, **Quién vota** y **Votar antes del** ([[poll-who-votes-and-deadline]]). Lo demás está en **Añade solo lo que necesites**.",
            "Toca **Publicar encuesta**. La línea de encima dice cuántos miembros reciben un aviso para votar.",
          ],
        },
        { type: "shot", id: "shot-poll-builder", caption: "Pregunta a la banda: los días que ofreces, con cuántos miembros están libres." },
        { type: "p", text: "Quien debe votar recibe un aviso. La encuesta queda en Inicio, en **Te toca**, y en el **Calendario**, junto a tu próxima fecha hasta que se fija una fecha." },
        { type: "p", text: "Lo que ya habías puesto en el ensayo nuevo viene contigo: día, horas, lugar, personas, canciones y coste de la sala. **Atrás** vuelve con todo en su sitio. Si sales después de cambiar algo, **¿Descartar esta encuesta?** pregunta antes: las encuestas no tienen borradores." },
        { type: "p", text: "Si el aviso no pudo salir, la app lo dice: toca **Enviar de nuevo**. Nunca crea una segunda encuesta." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Una pantalla con cuatro tarjetas: **Sesión y plantilla**, **Días para votar**, **Lugar, coste y canciones** y **Plazo de votación y nota**. **Vista previa** muestra los días tal como votan los miembros. **Ya definido** enumera lo que viene del ensayo nuevo." },
          ],
        },
        { type: "note", tone: "privacy", text: "Los recuentos de quién está libre salen de los calendarios de todos, pero solo se ve el número, nunca quién está ocupado ni por qué." },
      ],
    },
    {
      id: "poll-who-votes-and-deadline",
      title: "Quién vota y el plazo de votación",
      summary: "Limita una encuesta a algunos miembros y diles hasta cuándo pueden responder.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["lista de invitados", "invitados", "plazo", "votar antes del", "quién vota"],
      related: ["create-a-rehearsal-poll", "vote-in-a-rehearsal-poll"],
      body: [
        { type: "p", text: "Por defecto se pide votar a todos los miembros activos. Si dejas a alguien fuera en **Quién vota**, la encuesta tiene una lista de invitados." },
        {
          type: "list",
          items: [
            "Solo los miembros invitados reciben la encuesta y pueden votar. Los miembros que dejas fuera no la reciben y no pueden abrirla: el servidor no se la muestra.",
            "Los admins de la banda siempre ven la encuesta. Un admin que no está en la lista la abre en modo solo lectura, marcada **Sin invitación**. El admin que la publica siempre está en la lista.",
            "Cuando fijas una fecha, solo los miembros invitados entran en el ensayo: tú también si estabas invitado o votaste. En cualquier caso, lo gestionas tú.",
            "La parte del coste de la sala se divide entre el número de personas a las que se pide votar.",
          ],
        },
        { type: "p", text: "**Votar antes del** es un día entre hoy y el primer horario propuesto, más una hora (las 18:00 si no la cambias). Los miembros ven «Vota antes del vie 11 dic, 18:00» en la encuesta." },
        { type: "note", tone: "warning", text: "A la hora límite se cierra la encuesta: la encuesta muestra **Votación cerrada** y «La encuesta ha terminado. Un admin fijará una fecha.» El servidor rechaza los votos posteriores. Los admins aún pueden fijar una fecha." },
      ],
    },
    {
      id: "vote-in-a-rehearsal-poll",
      title: "Vota en una encuesta de disponibilidad",
      summary: "Toca los días que te van bien, desde Inicio, o di que ninguno.",
      roles: ["member", "admin"],
      kind: "task",
      keywords: ["votar", "disponibilidad", "elegir fechas", "no me va ninguna", "encuesta"],
      related: ["poll-who-votes-and-deadline", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "En Inicio o en el buzón",
          items: [
            "Encuentra la encuesta en **Te toca**, en Inicio, o en el buzón (la campana). Sus días están ahí mismo.",
            "Toca cada fecha que te venga bien. Tócala otra vez para quitar el voto.",
            "¿Ninguna te va bien? Toca **Ninguna de estas fechas**.",
          ],
        },
        {
          type: "steps",
          title: "Desde la encuesta",
          items: [
            "Toca el nombre de la encuesta, o **Votar** a su lado, en el **Calendario**, junto a tu próxima fecha.",
            "En **Elige las fechas que te van**, toca las fechas en las que puedes. **Respuestas** muestra quién votó qué, con la **Favorita**.",
            "Toca **Listo**, o **Ninguna de estas fechas**. Para cambiarlo, toca **Cambiar** junto a la encuesta en **Calendario**.",
          ],
        },
        { type: "p", text: "**Ninguna de estas fechas** quita tus votos por las fechas que aún no han pasado y dice al admin que ninguna fecha te va bien. Votar después por una fecha reemplaza esa respuesta. Si no se puede enviar, tus votos quedan como estaban, con **Reintentar**." },
        {
          type: "list",
          title: "Qué ves mientras votas",
          items: [
            "Si el ensayo se repite, cómo: por ejemplo «Se repite cada semana hasta el 16 mar». Tu voto vale solo para la primera fecha.",
            "El lugar y tu parte de la sala («Blackbox Studios · $12 cada uno») y las canciones del ensayo.",
            "«{answered} de {total} han respondido», y la fecha límite de votación si la hay.",
            "En **Respuestas**, quién ha votado qué fecha, en cuanto alguien vota.",
          ],
        },
        { type: "note", tone: "tip", text: "Los votos se actualizan en directo para todos. Sin señal tu voto se queda en el dispositivo (**Guardado en este dispositivo, se envía cuando vuelvas a tener conexión.**) y se envía cuando vuelve la conexión. Si la encuesta se cerró mientras tanto, no cuenta y la app te lo dice." },
        { type: "shot", id: "shot-poll-card", caption: "Una encuesta activa con sus botones de fecha y sus detalles." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "En postura portátil, la hoja de votación pone los miembros y los días en la pantalla de arriba, y tus botones de día con **Fijar {day}** / **Fija una fecha** y **Listo** en la de abajo." },
          ],
        },
      ],
    },
    {
      id: "lock-in-a-poll-date",
      title: "Fija una fecha y crea el ensayo",
      summary: "Elige la fecha ganadora de una encuesta; BandWith crea el ensayo y avisa a la banda.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cerrar encuesta", "confirmar fecha", "fijar fecha", "ganadora", "elegir fecha"],
      related: ["vote-in-a-rehearsal-poll", "the-rehearsal-page", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "steps",
          items: [
            "Abre la encuesta: **Fijar** a su lado, en el **Calendario**, junto a tu próxima fecha, o su nombre en Inicio. Mira en **Respuestas · Fija una fecha**.",
            "Junto a la fecha que quieras (a menudo la **Favorita**), toca **Fijar**.",
            "Revisa el **Lugar del ensayo**. Empieza con el lugar puesto en la encuesta, o vacío: si lo dejas vacío, el lugar del ensayo queda por definir y su página te lo pide más tarde.",
            "Toca **Confirmar ensayo**. La línea de debajo dice cuántos miembros invitados reciben el ensayo en su calendario.",
          ],
        },
        {
          type: "list",
          title: "Qué pasa",
          items: [
            "Se crea un ensayo confirmado en esa fecha y hora, con el título, el lugar y la nota de la encuesta.",
            "El coste de la sala pasa a ser el coste de sala del ensayo, y las canciones pasan a ser su setlist. Si las canciones no se pudieron guardar, la página del ensayo dice cuántas faltan, con **Reintentar**.",
            "Los miembros invitados entran en el ensayo. Quien votó por la fecha elegida ya queda marcado como que va y no se le vuelve a preguntar; los demás responden como siempre ([[answer-a-rehearsal-invite]]). Tú quedas marcado como que vas. Si la encuesta era para un concierto, el ensayo es para ese concierto y se invita a sus sustitutos reservados.",
            "Si el ensayo se repite, un voto no es un sí para toda la serie: se pregunta a todos menos a ti una vez por todas las fechas, y la notificación dice cada cuánto se repite y hasta cuándo.",
            "La encuesta se cierra y sale de Inicio y del Calendario. Todas las personas del ensayo reciben una notificación de ensayo confirmado y una push.",
          ],
        },
        { type: "note", tone: "tip", text: "Si otro admin fijó la encuesta un momento antes que tú, ves «Esta encuesta ya se confirmó o se cerró.» y no se crea un segundo ensayo." },
      ],
    },
    {
      id: "delete-a-rehearsal-poll",
      title: "Elimina una encuesta",
      summary: "Quita una encuesta con todas sus fechas y sus votos.",
      roles: ["admin"],
      kind: "task",
      keywords: ["borrar encuesta", "cancelar encuesta", "eliminar encuesta", "encuesta cancelada"],
      related: ["create-a-rehearsal-poll", "handle-a-rehearsal-proposal"],
      body: [
        {
          type: "steps",
          items: [
            "Abre la encuesta desde Inicio, **Calendario** o su aviso.",
            "Toca **Eliminar encuesta**.",
            "En **¿Eliminar la encuesta de ensayo?**, toca **Eliminar encuesta** otra vez, o **Cancelar**.",
            "Si no se puede eliminar (sin conexión), no se pierde nada: «No eliminada. Los votos están a salvo.» Las fechas y los votos se quedan; vuelve a intentarlo.",
          ],
        },
        { type: "note", tone: "warning", text: "Todas las fechas propuestas y los votos de los miembros se eliminan para siempre. No se puede deshacer." },
        { type: "p", text: "Si la encuesta seguía abierta, se avisa de que se anula a quienes votaron o debían votar, y la pregunta sale de su buzón." },
        { type: "p", text: "Para cerrar la propuesta de un miembro que aún no tiene encuesta, usa **Rechazar** (consulta [[handle-a-rehearsal-proposal]])." },
      ],
    },
    {
      id: "rehearsal-polls-explained",
      title: "Cómo funcionan las propuestas y las encuestas",
      summary: "La vida de una petición de ensayo, desde la idea de un miembro hasta una fecha en el calendario.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["estado de la encuesta", "estado de la propuesta", "organización de ensayos", "te toca"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date"],
      body: [
        {
          type: "table",
          head: ["Fase", "Qué significa", "Quién la ve"],
          rows: [
            ["Propuesta (**Espera admin**)", "Un miembro ha pedido un ensayo.", "El miembro que la propuso y los admins."],
            ["Encuesta (**Encuesta de ensayo · Activa**)", "Un admin ha publicado fechas para votar.", "Los miembros invitados y los admins."],
            ["Confirmado (**Ensayo · Confirmado**)", "Se ha fijado una fecha; el ensayo está en el calendario.", "Todos los del ensayo."],
            ["Rechazada, caducada o eliminada", "Cerrada sin ensayo (una propuesta caduca después del día de **Abierta hasta el**).", "Nadie: sale de las listas."],
          ],
        },
        { type: "p", text: "Las encuestas pendientes están en Inicio, en **Te toca**; los admins también ven ahí las propuestas de los miembros. Tu propia propuesta no está en Inicio: está en el **Calendario**, junto a tu próxima fecha, con todas las propuestas y encuestas abiertas. Siguen el filtro de bandas." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Publica encuestas, convierte propuestas en encuestas, fija fechas, rechaza y elimina. Puede hacerlo cualquier admin de la banda, no solo el que publicó." },
            { role: "member", text: "Propone (una vez por semana), vota, responde **Ninguna de estas fechas** y ve quién votó qué." },
            { role: "deputy", text: "No participa en la encuesta de la banda. Cuando una encuesta es para un concierto, también se piden fechas a los sustitutos reservados." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "En postura portátil, el escritorio de la banda en Inicio muestra las encuestas que no has votado y las propuestas que esperan una encuesta; toca una para abrirla." },
          ],
        },
      ],
    },
    {
      id: "the-chat-inbox",
      title: "La bandeja de chats",
      summary: "Todos tus chats de banda, de eventos y directos en una sola lista.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["mensajes", "bandeja", "lista de chats", "no leídos", "buscar mensajes"],
      related: ["start-a-chat", "send-and-reply-to-messages", "delete-a-chat", "who-can-message-whom"],
      body: [
        { type: "p", text: "Toca **Chat** en la barra inferior. El globo de la pestaña cuenta los mensajes sin leer." },
        {
          type: "list",
          items: [
            "Filtra con **TODO**, **DIRECTOS**, **BANDAS** o **EVENTOS**. Cada filtro muestra su propio número de mensajes sin leer.",
            "Los chats con mensajes sin leer van primero. Una fila muestra el nombre, la hora, el último mensaje y el número de no leídos o los ticks de tu último mensaje. Debajo, de qué va el chat: **Banda**, o el tipo y el día del evento.",
            "Cada banda en la que estás tiene su chat de la banda en la lista desde el principio, incluso antes de que alguien escriba («Saluda a la banda»): tócalo para abrirlo.",
            "Si estás en dos o más bandas, la fila también muestra a qué banda pertenece.",
            "Un punto verde en un chat directo indica que esa persona está en línea.",
            "Escribe al menos dos letras en **Buscar chats…** para encontrar chats, personas y palabras de los mensajes: los resultados se agrupan en **CHATS**, **PERSONAS** y **MENSAJES**. Toca un mensaje para abrir su chat en ese mensaje, resaltado, aunque esté muy atrás. Toca **Borrar búsqueda** para volver. Si no hay ningún resultado, la página te lo dice y **Borrar** vacía la búsqueda.",
            "Desliza un chat hacia la izquierda y toca **Quitar** para sacarlo de tu lista. Los demás conservan la conversación ([[delete-a-chat]]).",
            "Empieza un chat nuevo con **Nuevo chat**, arriba ([[start-a-chat]]). Si aún no hay chats, la página misma es **Empieza una conversación**.",
          ],
        },
        { type: "shot", id: "shot-chat-inbox", caption: "La bandeja de chats con los filtros por tipo." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "web", "duoBook", "duoLand"], text: "La lista se queda a la izquierda y el chat que tocas se abre a la derecha, con su fila marcada. Hasta que toques uno, a la derecha está **Empieza una conversación**: **Alguien de la banda**, **Toda la banda**, **La gente de un concierto** y **Nuevo chat**." },
            { devices: ["duoClosed", "duoBook", "duoLand"], text: "En un móvil de doble pantalla, el campo de búsqueda está en la barra lateral." },
          ],
        },
        { type: "note", tone: "tip", text: "En modo solista (sin banda) no hay chat de banda: la pestaña **Chat** solo aparece si aún tienes un chat, por ejemplo un chat directo que quedó al salir de una banda." },
      ],
    },
    {
      id: "start-a-chat",
      title: "Empieza un chat",
      summary: "Abre el chat de la banda, el chat de un evento o un mensaje directo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["nuevo chat", "escribir a alguien", "md", "mensaje directo", "chat de la banda"],
      related: ["who-can-message-whom", "event-and-rehearsal-chats", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "En **Chat**, toca **Nuevo chat**, arriba. En una tablet en horizontal, un ordenador o un móvil de doble pantalla abierto, sin ningún chat abierto, es el botón grande de la derecha.",
            "Elige el **Tipo de chat**: **DIRECTOS**, **BANDA** o **EVENTO**. La hoja se abre en **BANDA**.",
            "Busca una persona (**Buscar admins…** o **Buscar miembros…**), una banda (**Buscar bandas…**) o un evento (**Buscar eventos…**).",
            "Toca la fila: el chat se abre.",
          ],
        },
        { type: "p", text: "Si el chat ya existe, BandWith lo abre en vez de crear otro. Una banda tiene un solo chat de banda con todos los miembros activos; un evento tiene un solo chat con su formación." },
        { type: "p", text: "También puedes escribir a alguien desde la lista de miembros de la banda: abre el miembro y toca el botón de mensaje. Solo aparece cuando uno de los dos es admin." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "**DIRECTOS** muestra a todos los miembros de tus bandas. **EVENTO** muestra los eventos de las bandas que gestionas: primero los próximos (el más cercano arriba), luego un botón que muestra los pasados." },
            { role: "member", text: "**DIRECTOS** muestra a los **Admins** de la banda: para escribir a otro miembro, escribe en el chat de la banda (**Abrir el chat de la banda**). **EVENTO** solo muestra los eventos en los que estás y que no has rechazado." },
          ],
        },
      ],
    },
    {
      id: "send-and-reply-to-messages",
      title: "Envía, responde y menciona",
      summary: "Escribe mensajes, responde a un mensaje concreto, menciona a alguien y lee mensajes antiguos.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["enviar mensaje", "responder", "citar", "mencionar", "@", "mensajes antiguos", "sin conexión", "archivo", "adjunto", "pdf", "enlace"],
      related: ["message-receipts-and-online-status", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          title: "Envía",
          items: [
            "Abre un chat y toca **Escribe un mensaje…** abajo.",
            "Escribe el mensaje y toca **Enviar mensaje**. El campo crece mientras escribes y conserva los saltos de línea, así que una dirección o un repertorio pegados quedan tal cual. En un teclado, Intro envía y Mayús+Intro empieza una línea nueva; en un teléfono o una tableta es igual con un teclado externo, mientras que el de la pantalla empieza una línea nueva.",
          ],
        },
        {
          type: "steps",
          title: "Enviar un archivo o un enlace",
          items: [
            "Toca **Adjuntar un archivo** (el clip junto al cuadro del mensaje) y elige un PDF, Word, Excel, PowerPoint o archivo de texto, una imagen, una grabación o un video. Los documentos pueden llegar a 5 MB, el audio y el video a 25 MB.",
            "El mensaje muestra el archivo con su nombre, su tamaño y **Abrir** (**Reproducir** para audio y video). Tócalo: el archivo se abre dentro de la app, sobre el chat, y **Cerrar** te devuelve al mismo mensaje. Un PDF muestra sus páginas ahí mismo; en muchos teléfonos y tabletas, **Ampliar** y **Reducir** cambian su tamaño. Donde en cambio veas el botón **Abrir**, se abre en una vista previa. Los archivos de Word, Excel y PowerPoint se abren en una vista previa o en la app que los lee; en un navegador, toca **Descargar**.",
            "Un archivo demasiado grande lo dice antes de que se envíe nada, por ejemplo “Stage plan.pptx pesa 8 MB. El límite es 5 MB.” Toca **Envía un enlace** y pega un enlace al archivo (Dropbox, Google Drive…).",
            "Un enlace que empieza por https:// en un mensaje se puede tocar: en un teléfono o tableta se abre dentro de la app, y al cerrarlo vuelves aquí; en un ordenador, en una pestaña nueva. Los enlaces de mapas, de WhatsApp y de pago se abren en su propia app.",
          ],
        },
        {
          type: "steps",
          title: "Responde a un mensaje",
          items: [
            "En un móvil o una tablet, desliza el mensaje hacia la derecha, o mantén pulsada su burbuja y toca **Responder**. Con un ratón, pasa el puntero por encima y haz clic en **Responder al mensaje**.",
            "El cuadro de texto muestra **Respondiendo a {name}**. Escribe y envía. Toca **Cancelar respuesta** para dejarlo.",
          ],
        },
        {
          type: "steps",
          title: "Menciona a alguien",
          items: [
            "Escribe @ y el principio de un nombre.",
            "Toca la persona en las sugerencias (Intro elige la primera). El nombre se muestra en negrita.",
          ],
        },
        {
          type: "list",
          title: "Conviene saber",
          items: [
            "En los chats de banda y de evento, cada mensaje muestra el nombre de quien lo envía, con « · Admin» para los admins.",
            "El chat carga los últimos 50 mensajes. Desplázate hacia arriba y toca **Cargar mensajes anteriores** para ver más.",
            "Todavía no hay reacciones ni edición. Para eliminar un mensaje tuyo para todos, mantenlo pulsado (con un ratón, pasa el puntero por encima y haz clic en el botón …), toca **Eliminar para todos** y confirma. Entonces todos ven **Mensaje eliminado** en su lugar.",
            "Para denunciarnos un mensaje o un archivo de otra persona, mantenlo pulsado (con un ratón, clic derecho) y toca **Denunciar**: nadie de la banda sabe quién lo ha denunciado. Para dejar de recibir los mensajes de una persona, abre su ficha en **Miembros** y toca **Bloquear**. Para deshacerlo: Banda › Tú y ajustes › **Privacidad y cuenta** › **Personas bloqueadas**.",
            "Sin conexión, los mensajes, fotos y archivos se quedan en el chat marcados como **Esperando conexión** y se envían solos cuando vuelves a estar en línea, también si cierras el chat o la app. Lo que no se pudo enviar dice **No enviado**: toca **Reintentar** o **Eliminar**. Los últimos mensajes de un chat que abriste se pueden volver a leer sin señal. Un mensaje que abres desde la búsqueda o una notificación puede no estar guardado en este dispositivo: entonces el chat dice **No se pudo abrir ese mensaje**, y se abre cuando vuelve la señal.",
            "La persona que mencionas recibe una notificación «{name} te ha mencionado».",
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["duoLaptop"], text: "En postura portátil, los mensajes llenan la pantalla de arriba y el cuadro de texto se abre en la de abajo." }],
        },
      ],
    },
    {
      id: "event-and-rehearsal-chats",
      title: "Chats de eventos y de ensayos",
      summary: "Un chat para las personas de un concierto o un ensayo, con sus horarios fijos arriba.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chat del evento", "chat del concierto", "chat del ensayo", "chat de la formación", "franja del evento"],
      related: ["start-a-chat", "gig-workspace", "the-rehearsal-page"],
      body: [
        {
          type: "steps",
          title: "Ábrelo",
          items: [
            "Abre el concierto o el ensayo.",
            "Toca **CHAT DEL EVENTO** (en un concierto) o **CHAT DEL ENSAYO** (en un ensayo).",
          ],
        },
        { type: "p", text: "El chat incluye la formación del evento (todos los que no han rechazado) y los admins de la banda. Las personas que se añaden a la formación más tarde entran en el chat cuando se envía el siguiente mensaje." },
        { type: "p", text: "Una franja arriba muestra el evento: el título, **Hoy** / **Mañana** o la fecha, **Montaje {time}** (o **Inicio {time}**) y el lugar, además de **Cancelado** o **Evento pasado** cuando corresponde. Tócala para abrir el evento." },
        { type: "note", tone: "privacy", text: "La franja y el panel lateral solo muestran logística: horarios, lugar y estado. Nunca el caché ni el cliente." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Puede abrir el chat de cualquier evento de la banda." },
            { role: "member", text: "Ve el botón del chat solo después de responder que va. Los miembros que rechazan pierden el acceso: «Solo puedes escribir en eventos en los que participas.»" },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "web", "duoBook", "duoLand"], text: "En una pantalla grande (1400 px de ancho o más) o en un móvil de doble pantalla abierto, un panel de contexto junto a la conversación muestra los horarios (**Montaje**, **Prueba de sonido**, **Show**, **Fin**), el lugar, el estado, **En este chat · Formación {count}/{total}** y quién está en línea, con **Abrir el concierto**." },
          ],
        },
        { type: "shot", id: "shot-event-chat", caption: "Un chat de evento con la franja del evento. En una pantalla ancha, el panel de contexto está al lado." },
        { type: "note", tone: "tip", text: "Los conciertos personales no tienen chat: «Los chats de evento están disponibles para eventos de la banda.»" },
      ],
    },
    {
      id: "who-can-message-whom",
      title: "Quién puede escribir a quién",
      summary: "Las reglas del chat para admins, miembros y sustitutos.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["reglas del chat", "permisos", "mensajes restringidos", "no puedo escribir"],
      related: ["start-a-chat", "event-and-rehearsal-chats"],
      body: [
        {
          type: "table",
          head: ["Chat", "Admin", "Miembro"],
          rows: [
            ["Chat de la banda", "Sí, en las bandas en las que estás activo", "Sí, en las bandas en las que estás activo"],
            ["Chat del evento", "Cualquier evento de tu banda", "Solo eventos en los que estás y que no has rechazado"],
            ["Mensaje directo", "Cualquiera de tus bandas", "Solo los admins de una banda que compartís"],
          ],
        },
        { type: "p", text: "Dos miembros no pueden escribirse directamente; hablan en el chat de la banda o del evento. Las reglas se comprueban al empezar un chat y cada vez que envías." },
        { type: "p", text: "Cuando una regla te lo impide, el cuadro de texto se sustituye por un candado con el motivo, por ejemplo «Los mensajes directos solo están disponibles con los admins de la banda.» o «Ya no tienes acceso a este chat.» (después de dejar la banda o de que te quiten del concierto)." },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Los sustitutos no son miembros de la banda, así que no están en ningún chat de banda, de evento ni directo. La banda los contacta mediante peticiones de sustitución («Pedir en la app»), y ellos responden en Conciertos como sustituto. Consulta [[deputy-in-the-app]]." },
          ],
        },
        { type: "note", tone: "privacy", text: "Un chat directo queda entre sus dos personas. BandWith nunca lo reutiliza para una conversación con otra persona, así que nadie más puede leer ese historial." },
      ],
    },
    {
      id: "message-receipts-and-online-status",
      title: "Ticks, confirmaciones de lectura y estado en línea",
      summary: "Qué significan el reloj, un tick y dos ticks.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["ticks", "confirmación de lectura", "entregado", "visto", "en línea"],
      related: ["send-and-reply-to-messages", "the-chat-inbox"],
      body: [
        {
          type: "table",
          head: ["Marca", "Significado"],
          rows: [
            ["Reloj (**Enviando**)", "Tu mensaje está en camino."],
            ["Un tick (**Enviado**)", "Guardado en el servidor."],
            ["Dos ticks grises (**Entregado**)", "Ha llegado a los teléfonos de los demás."],
            ["Dos ticks de color (**Leído**)", "Han abierto el chat después de tu mensaje."],
          ],
        },
        { type: "p", text: "En los chats de banda y de evento, los ticks solo cambian cuando todos han recibido o leído el mensaje. No cuentan las personas que entraron después de enviarlo." },
        { type: "steps", title: "Ver quién ha leído tu mensaje", items: ["En un chat de banda o de evento, mantén pulsado un mensaje tuyo (con el ratón, pasa el cursor por encima y haz clic en el botón …).", "El menú muestra **Información del mensaje** con «Leído por {count} de {total}». Tócalo.", "La hoja lista a las personas en **Leído por**, **Entregado a** y **Aún no entregado**."] },
        { type: "p", text: "La cabecera de un chat directo muestra **En línea** o **Desconectado**. Los chats de grupo muestran «{count} miembros · {count} en línea»: tócala (o **Opciones**, luego **Personas en este chat**) para ver a todos en el chat, quién es admin y quién está en línea. En un chat de evento, cada persona también muestra su respuesta al concierto." },
      ],
    },
    {
      id: "delete-a-chat",
      title: "Quita un chat de tu lista",
      summary: "Ordena tu lista de chats sin tocar los mensajes de los demás.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["eliminar conversación", "vaciar chat", "quitar chat", "ocultar chat", "borrar mensaje", "borrar mensajes"],
      related: ["the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "En la lista de chats, desliza el chat hacia la izquierda y toca **Quitar**. O abre el chat, toca **Opciones** (…) arriba a la derecha y luego **Quitar de mi lista**.",
            "Confirma con **Quitar**, o toca **Cancelar**.",
          ],
        },
        {
          type: "table",
          head: ["Qué haces", "Qué pasa"],
          rows: [
            ["Quitar un chat de tu lista", "Solo cambia tu lista. Los demás conservan todos los mensajes, también los tuyos."],
            ["Eliminar un mensaje tuyo para todos", "Todos en el chat ven «Mensaje eliminado» en su lugar. Solo se pueden eliminar tus propios mensajes ([[send-and-reply-to-messages]])."],
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Un chat quitado vuelve cuando alguien escribe, solo con los mensajes nuevos. Eliminar un mensaje para todos no se puede deshacer.",
        },
      ],
    },
    {
      id: "rehearsal-and-chat-notifications",
      title: "Notificaciones de ensayos, encuestas y chat",
      summary: "Qué acciones avisan a quién y cuáles envían también una push.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notificación", "avisos", "campana", "globo", "recordatorio", "día antes", "encuesta cancelada"],
      related: ["answer-a-rehearsal-invite", "vote-in-a-rehearsal-poll", "send-and-reply-to-messages"],
      body: [
        {
          type: "table",
          head: ["Cuándo", "A quién se avisa", "Push"],
          rows: [
            ["Un miembro propone un ensayo", "Los admins de la banda", "Sí"],
            ["Un admin publica una encuesta", "Los miembros a los que se pide votar", "Sí"],
            ["Se fija una fecha", "Las personas que entran en el ensayo", "Sí"],
            ["Se elimina una encuesta abierta", "Quien votó o tenía que votar", "Sí"],
            ["Se crea un ensayo o te añaden a uno", "Los miembros invitados", "Sí"],
            ["Cambia la fecha, la hora o el lugar", "Las personas del ensayo y los admins de la banda", "Sí"],
            ["Solo cambian el nombre o las notas", "Las personas del ensayo y los admins de la banda", "No, solo en el buzón"],
            ["Se elimina un ensayo", "Las personas del ensayo y los admins de la banda", "Sí"],
            ["El día antes, desde las 10:00 en la zona horaria de la banda: «Ensayo mañana: {title}» con la hora de inicio y el lugar", "Quien no dijo que no (sin plantilla, toda la banda); en un ensayo que se repite, para cada fecha", "Sí"],
            ["Un miembro se retira o responde", "Los admins de la banda", "Sí al retirarse"],
            ["Un mensaje de chat nuevo", "Todos los demás del chat", "Sí"],
          ],
        },
        {
          type: "list",
          items: [
            "Al tocar la notificación de una encuesta se abre la hoja de votación; la de un ensayo abre el ensayo; la de un chat abre el chat.",
            "Cuando abres la app con una encuesta o una propuesta sin responder, BandWith te la muestra una vez en una pequeña ventana.",
            "No llega ninguna push de un chat que tienes abierto en pantalla. Abrir un chat marca sus notificaciones como leídas.",
            "Para silenciar un chat muy activo, ábrelo, toca **Opciones** y **Silenciar este chat**: sus mensajes siguen llegando a la campana, pero tu teléfono no suena, salvo cuando alguien te menciona. **Activar el sonido de este chat** lo vuelve a activar.",
            "Si la notificación es de otra de tus bandas, la app te pregunta antes si quieres cambiar de banda.",
            "Desactiva todas las push en **Banda › Tú y ajustes › Notificaciones** con **Notificaciones push** («Invitaciones a conciertos, encuestas, mensajes de chat»). ¿Solo los chats? Apaga allí **Mensajes del chat**. La campana conserva todas las notificaciones: abrir una la marca como leída, solo **Eliminar** en una, o **Eliminar** junto a la lista, la quita.",
          ],
        },
      ],
    },
  ],

  faq: [
    {
      q: "¿Un miembro puede crear un ensayo?",
      a: "No. Los miembros tocan **Proponer ensayo** y los admins deciden. Los admins lo programan directamente o hacen una encuesta.",
      roles: ["member"],
    },
    {
      q: "¿Por qué solo puedo enviar una propuesta de ensayo por semana?",
      a: "Para que la organización de la banda no se disperse, cada miembro puede proponer una vez cada 7 días por banda. La pantalla muestra la próxima fecha en la que puedes proponer.",
      roles: ["member"],
    },
    {
      q: "¿Por qué una encuesta dice Sin invitación?",
      a: "Eres admin de la banda, y el admin que publicó la encuesta te dejó fuera en **Quién vota**. Puedes leer la encuesta, pero solo votan los miembros invitados. Los miembros que quedaron fuera no ven la encuesta.",
      roles: ["admin"],
    },
    {
      q: "¿La encuesta se cierra a la hora límite?",
      a: "Sí, para votar: después de la hora límite la encuesta muestra **Votación cerrada** y nadie puede votar. Luego un admin fija una fecha o elimina la encuesta.",
    },
    {
      q: "¿Los miembros ven cuánto cuesta la sala de ensayo?",
      a: "Durante una encuesta solo ven su parte («$12 cada uno»). El coste total de la sala en la página del ensayo solo lo ven los admins.",
    },
    {
      q: "¿Puedo escribir directamente a otro miembro?",
      a: "Solo si uno de los dos es admin de una banda que compartís. Si no, usa el chat de la banda o el del evento.",
      roles: ["member"],
    },
    {
      q: "¿Por qué no puedo abrir el chat del ensayo?",
      a: "Los miembros ven **CHAT DEL ENSAYO** después de decir que van. Si dijiste que no puedes, ya no tienes acceso.",
      roles: ["member"],
    },
    {
      q: "¿Puedo editar o borrar un mensaje, o enviar una foto?",
      a: "Puedes eliminar tus propios mensajes para todos: mantén pulsado el mensaje y toca Eliminar para todos. Para enviar una foto u otro archivo, toca **Adjuntar un archivo** (el clip junto al cuadro del mensaje). Editar un mensaje no es posible.",
    },
    {
      q: "Si quito un chat de mi lista, ¿los demás pierden la conversación?",
      a: "No. Quitar un chat solo lo saca de tu lista. Los demás conservan todos los mensajes, también los tuyos.",
    },
    {
      q: "¿Qué pasa con los mensajes que envío sin conexión?",
      a: "Esperan en el chat, marcados como Esperando conexión, y se envían solos cuando vuelve la conexión. Un mensaje que el servidor rechaza dice No enviado, con una forma de volver a intentarlo.",
    },
    {
      q: "¿Los sustitutos pueden usar el chat?",
      a: "No. Los sustitutos no son miembros de la banda. La banda los contacta mediante peticiones de sustitución en la app.",
      roles: ["deputy"],
    },
  ],

  glossary: [
    { term: "Propuesta de ensayo", definition: "La petición de ensayo de un miembro, con un tema y días preferidos. Espera a un admin hasta su último día preferido.", see: "propose-a-rehearsal" },
    { term: "Encuesta de ensayo", definition: "Los días que la banda vota antes de que un admin elija uno.", see: "create-a-rehearsal-poll" },
    { term: "Quién vota", definition: "Los miembros a los que se pide votar en una encuesta. Si dejas a alguien fuera, se crea una lista de invitados.", see: "poll-who-votes-and-deadline" },
    { term: "Votar antes del", definition: "El día y la hora en que una encuesta deja de aceptar votos. Después muestra Votación cerrada.", see: "poll-who-votes-and-deadline" },
    { term: "Favorita", definition: "La fecha de la encuesta que aún no ha pasado con más votos hasta el momento.", see: "vote-in-a-rehearsal-poll" },
    { term: "Ninguna de estas fechas", definition: "Una respuesta a una encuesta: ningún día ofrecido te va bien. Quita tus votos por las fechas que aún no han pasado y avisa al admin.", see: "vote-in-a-rehearsal-poll" },
    { term: "Fijar", definition: "Elegir la fecha ganadora de una encuesta, lo que crea el ensayo.", see: "lock-in-a-poll-date" },
    { term: "Número de libres", definition: "Cuántos miembros no tienen nada más en su calendario a una hora, por ejemplo «4 de 5 libres». Solo se muestra el número.", see: "create-a-rehearsal-poll" },
    { term: "Canciones de un ensayo", definition: "Las canciones que se trabajan ese día. En la página del ensayo el título dice el día, como **CANCIONES DE MAÑANA**.", see: "rehearsal-songs-and-prep-tasks" },
    { term: "Tipo de sesión", definition: "Banda completa, Voces, Rítmica, Acústico u Otro: da nombre al ensayo y preselecciona la plantilla.", see: "create-a-rehearsal" },
    { term: "Chat de la banda", definition: "El único chat en el que están todos los miembros activos de una banda.", see: "start-a-chat" },
    { term: "Chat del evento", definition: "El chat de un concierto o un ensayo, para su formación y los admins.", see: "event-and-rehearsal-chats" },
    { term: "Franja del evento", definition: "La barra de arriba de un chat de evento con la fecha, la hora de montaje o de inicio y el lugar.", see: "event-and-rehearsal-chats" },
    { term: "Ticks de confirmación", definition: "Las marcas junto a tus mensajes: enviando, enviado, entregado, leído.", see: "message-receipts-and-online-status" },
  ],
};

export default together;
