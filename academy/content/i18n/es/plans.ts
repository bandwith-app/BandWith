import type { AreaText } from '../../types';

/** Paid plans (docs switch plans): the texts of ../../plans.ts, same ids and block order. */
export const plansTexts: AreaText['articles'] = [
  {
    id: "plans-overview",
    title: "Planes: Free, Pro y Bandleader",
    summary: "Qué da cada plan a una banda, qué no se limita nunca y quién paga.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["plan", "planes", "precios", "precio", "suscripción", "gratis", "free", "pro", "bandleader", "límites", "mejorar", "de pago"],
    related: ["plan-screen", "plan-limits", "pro-trial", "choose-a-plan", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "p",
        text: "El plan es de la banda, no de una persona. Todas las bandas empiezan en **Free**: la música, el escenario, tu gente y tu dinero son gratis en todos los planes. **Pro** es para una banda que trabaja con clientes, o que quiere el clic separado de la pista. **Bandleader** da Pro a varias bandas que lleva la misma persona, con un solo pago. Cuando se puede elegir un plan, un admin ve los precios y los números exactos en **Plan**.",
      },
      {
        type: "table",
        head: ["Plan", "Para"],
        rows: [
          ["**Free**", "Todas las bandas: todo lo que necesitas para tocar, con un límite en la cantidad de unas pocas cosas"],
          ["**Pro**", "Una banda que trabaja a menudo con clientes, o que quiere el clic separado de la pista: más eventos con clientes, admins, almacenamiento e historial en los gráficos, y sin la marca de BandWith en los documentos"],
          ["**Bandleader**", "Una persona que lleva dos o más bandas: Pro en cada una, hasta un número de bandas"],
        ],
      },
      {
        type: "list",
        title: "Qué cuenta un plan",
        items: [
          "**Eventos con clientes este mes**: un concierto cuenta una vez, la primera vez que un presupuesto o un contrato llega a su cliente. El mes sigue la zona horaria de la banda.",
          "**Admins**: cuántas personas llevan la banda.",
          "**Almacenamiento**: los archivos de la banda. Las notas y los archivos personales de los miembros nunca cuentan.",
          "El historial de los gráficos de **Estadísticas**.",
          "El clic separado de la pista, en un lado: con Pro.",
          "La marca «Hecho con BandWith» en los PDF de presupuestos y setlists.",
          "Cuántas bandas Free lleva una persona como admin.",
        ],
      },
      {
        type: "list",
        title: "Nunca limitado, en ningún plan",
        items: [
          "Canciones, setlists, la pantalla de la canción y la cabina, con la pista tal cual.",
          "Las setlists guardadas en el dispositivo para cuando no hay señal.",
          "Miembros y sustitutos.",
          "Ensayos, encuestas, chat, listas de tareas y equipo.",
          "Cachés, pagos, el resumen de dinero, las exportaciones y los documentos de fin de año.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Ve el plan y lo que usa la banda, y elige o cambia el plan. Paga un solo admin; los demás admins nunca pagan." },
          { role: "member", text: "Ve en qué plan está la banda. Los miembros nunca pagan y nunca ven precios: un aviso sobre el plan les dice que pregunten a un admin de la banda." },
        ],
      },
      { type: "note", tone: "tip", text: "Volver a Free nunca elimina nada. Lo que supera un límite de Free se queda, se puede leer y usar; solo las cosas nuevas por encima del límite esperan a que haya sitio." },
    ],
  },
  {
    id: "plan-screen",
    title: "Consulta el plan de tu banda",
    summary: "La tarjeta del plan en la página Banda muestra a los admins el plan de la banda; tócala para ver lo que usa la banda y lo que puedes hacer después. Los miembros lo ven como una línea.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["plan", "ajustes", "uso", "medidor", "almacenamiento usado", "eventos con clientes", "admins", "suscripción"],
    related: ["plans-overview", "plan-limits", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Abre **Banda** (la última pestaña). Los admins ven la tarjeta oscura **El plan de tu banda** después de sus cosas, con el plan de la banda en la que están. Los miembros ven en su lugar una línea después de sus cosas: el plan de la banda y que lo gestiona el admin.",
          "Toca la tarjeta. Para un admin de una banda Free muestra **Pásate a Pro**.",
        ],
      },
      { type: "shot", id: "plans-screen", caption: "El plan para un admin en Free: la prueba, el pago y lo que usa la banda." },
      {
        type: "list",
        title: "Qué muestra la pantalla",
        items: [
          "El nombre de la banda, el plan (**Free**, **Pro** o **Bandleader**) y una línea sobre él: los días que quedan de una prueba, hasta cuándo dura un plan ofrecido por BandWith, o quién paga.",
          "Para los admins, **Lo que usa tu banda**: **Eventos con clientes este mes**, **Admins** y **Almacenamiento**, cada uno con un medidor. Un medidor se pone rojo cuando la banda supera el número.",
          "Cuando la banda puede probar Pro: **Prueba Pro gratis durante … días** ([[pro-trial]]).",
          "Cuando aquí se puede elegir un plan: **Elige Pro para esta banda** y, para un admin de dos o más bandas, **Elige Bandleader** ([[choose-a-plan]]).",
          "Para un admin de dos o más bandas: la tarjeta **Bandleader** ([[bandleader-plan]]).",
          "Para una banda fundadora: la tarjeta **Banda fundadora** ([[founding-band]]).",
          "Para quien paga, sea admin o no: **Gestionar el pago** o **Gestionar suscripción**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Todo lo anterior." },
          { role: "member", text: "El nombre del plan y «Tu banda está en … El admin gestiona el plan: tú nunca pagas por la banda.» Sin medidores, precios ni botones. Un miembro que paga por la banda lee «Lo pagas tú.» y tiene **Gestionar el pago** o **Gestionar suscripción**." },
        ],
      },
      { type: "p", text: "La misma tarjeta está en la página **Banda**. Antes de que empiecen los planes, los admins también ven en Inicio una tarjeta con el día en que empiezan. Tócala para abrir el plan, o toca la cruz para ocultarla." },
    ],
  },
  {
    id: "plan-limits",
    title: "Cuando la banda llega a un límite",
    summary: "Qué pasa cuando una banda en Free no tiene sitio para un nuevo evento con un cliente, un admin, un archivo o una banda.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["límite", "sin sitio", "sin espacio", "almacenamiento lleno", "evento con cliente", "hacer admin", "mejorar", "aviso del plan", "historial de estadísticas"],
    related: ["plans-overview", "plan-screen", "pro-trial", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Cuando una acción necesita más espacio del que tiene el plan, una hoja titulada **Tu plan** dice qué está lleno. No se toca nada de lo que ya hay, y lo que estabas escribiendo queda guardado.",
      },
      { type: "shot", id: "plans-limit", caption: "El aviso de límite para un admin, cuando ya se usó el evento con clientes del mes." },
      {
        type: "table",
        head: ["Qué está lleno", "Qué pasa"],
        rows: [
          ["Eventos con clientes este mes", "**No hay sitio para un nuevo evento con un cliente este mes**. El presupuesto o el contrato se queda como borrador. Las revisiones, los reenvíos y los documentos posteriores del mismo concierto nunca vuelven a contar."],
          ["Almacenamiento", "**El almacenamiento de la banda está lleno**. Los archivos que ya hay se pueden seguir leyendo, reproduciendo y descargando; una subida nueva espera a que haya sitio."],
          ["Admins", "**No hay espacio para otro admin**. En **Miembros**, **Hacer admin** aparece atenuado, con el número de admins para los que el plan tiene sitio."],
          ["Bandas Free que llevas", "Una cuenta lleva como admin un número limitado de bandas Free. Para llevar otra, pasa una de las tuyas a Pro, o deja que otra persona la cree y te invite."],
          ["Historial de los gráficos", "**Estadísticas** muestra los últimos días que incluye el plan, con una línea que lo dice. Las exportaciones y el resumen de dinero nunca se recortan."],
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "La hoja tiene **Ver tu plan** y **Ahora no**, y **Prueba Pro** cuando la banda puede probar Pro." },
          { role: "member", text: "La hoja nombra al admin, por ejemplo «Alex Kim, el admin, se ocupa del plan.», con un botón para escribirle, y **Cerrar**." },
        ],
      },
      { type: "note", tone: "tip", text: "La hoja nunca se abre encima de la pantalla de la canción ni de la cabina. Un recuento que se renueva cada mes vuelve a empezar el primer día del mes de la banda." },
    ],
  },
  {
    id: "pro-trial",
    title: "Prueba Pro gratis",
    summary: "Empieza una prueba de Pro para tu banda: sin tarjeta, una vez por cuenta.",
    roles: ["admin"],
    kind: "task",
    keywords: ["prueba", "prueba gratis", "probar pro", "sin tarjeta", "fin de la prueba de pro"],
    related: ["plans-overview", "plan-screen", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Abre **Banda** (la última pestaña) y toca la tarjeta **El plan de tu banda**.",
          "Bajo **Prueba Pro gratis durante … días**, toca **Prueba Pro**. La banda pasa a Pro al momento.",
        ],
      },
      { type: "p", text: "Una hoja de límite también ofrece la prueba: toca ahí **Prueba Pro**." },
      {
        type: "list",
        items: [
          "No hace falta tarjeta, y no se cobra nada cuando termina la prueba.",
          "Cada cuenta puede empezar una sola prueba. Una banda que ya tuvo un plan no tiene prueba.",
          "En la última semana, una tarjeta en Inicio dice cuándo termina la prueba (un toque en ella abre el plan), y llega un aviso al buzón 7 días y 1 día antes.",
          "Cuando termina, la banda vuelve a Free: no se elimina nada. Para conservar Pro, elígelo antes del final ([[choose-a-plan]]).",
        ],
      },
    ],
  },
  {
    id: "choose-a-plan",
    title: "Elige Pro o Bandleader",
    summary: "Paga un plan en la web o en las apps para teléfono y tablet, cámbialo o cancélalo.",
    roles: ["admin"],
    kind: "task",
    keywords: ["comprar", "pagar", "suscribirse", "mejorar", "mensual", "anual", "cancelar", "gestionar el pago", "gestionar suscripción", "restaurar compras", "factura", "recibo"],
    related: ["plans-overview", "plan-screen", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "steps",
        items: [
          "En la banda que necesita el plan, abre **Banda** (la última pestaña) y toca la tarjeta **El plan de tu banda** (**Pásate a Pro** en Free).",
          "Bajo **Elige Pro para esta banda** (o **Elige Bandleader**), toca el botón mensual o el anual. Cada uno muestra su precio; en la web el anual también dice cuánto ahorras. Los impuestos, si los hay, aparecen antes de pagar. Mientras se carga el precio, los botones dicen **Mensual** y **Anual**.",
          "Paga en la ventana que se abre. El precio y los impuestos, si los hay, aparecen ahí antes de pagar.",
          "De vuelta en la app, **Pago recibido, estamos activando tu plan** se queda hasta que llega el plan, normalmente en unos instantes. Mientras tanto no hay nada que comprar y puedes salir de la página.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["web"], text: "El pago es un checkout seguro en el navegador. Los recibos llegan por email." },
          { devices: ["phone", "tablet"], text: "El pago pasa por tu cuenta de App Store o de Google Play. Bajo los botones: cuándo se renueva el plan, **Términos del servicio**, **Política de privacidad** y **Restaurar compras** (para un plan comprado en otro dispositivo con la misma cuenta de la tienda)." },
        ],
      },
      {
        type: "list",
        title: "Cambiar o cancelar",
        items: [
          "Quien paga ve **Gestionar el pago** (planes pagados en la web) o **Gestionar suscripción** (planes pagados en una tienda). Ahí puedes cambiar la tarjeta, pasar de mensual a anual o al revés, o cancelar.",
          "De Pro a Bandleader: en el App Store empieza al momento. En la web y en Google Play, cancela primero Pro y luego elige Bandleader: cubre la banda cuando termina Pro.",
          "En una tienda, una bajada o un cambio entre mensual y anual empieza en la siguiente renovación; la tienda dice cuándo.",
          "Un plan cancelado dura hasta el final del periodo pagado. Después la banda está en Free: no se borra nada.",
          "Cuando un pago no pasa, quien paga lo ve arriba en Inicio y en **Plan**, con el último día para actualizar la tarjeta. La banda conserva su plan hasta ese día. Elige **Actualizar la tarjeta**: no hay nada que comprar de nuevo.",
          "Cuando dos admins pagan por la misma banda, cada uno lee en **Plan** y en su buzón qué plan se usa. La banda solo necesita uno: hay que cancelar el otro.",
        ],
      },
      { type: "note", tone: "privacy", text: "Un solo admin paga por la banda. Los demás admins y los miembros nunca pagan, y los miembros nunca ven precios." },
    ],
  },
  {
    id: "bandleader-plan",
    title: "Bandleader: Pro en todas las bandas que llevas",
    summary: "Un solo plan para quien lleva dos o más bandas, y cómo las cubre.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["bandleader", "varias bandas", "múltiples bandas", "dos bandas", "un solo pago", "bandas que diriges"],
    related: ["plans-overview", "choose-a-plan", "several-bands"],
    body: [
      {
        type: "p",
        text: "**Bandleader** se ofrece solo a un admin de dos o más bandas. Da Pro a las bandas que llevas como admin, hasta un número de bandas, con un solo pago. Cada banda sigue separada: su propio nombre, sus canciones, documentos, admins y almacenamiento.",
      },
      { type: "shot", id: "plans-bandleader", caption: "La tarjeta Bandleader para un admin de dos bandas." },
      {
        type: "list",
        title: "La tarjeta Bandleader en Plan",
        items: [
          "Una línea que compara con lo que necesitas: cuando solo una banda necesita Pro, dice que Pro en esa banda cuesta menos.",
          "**Bandas que diriges**: cada banda con una línea, por ejemplo **Cubierta por tu plan Bandleader.**, **En Free, en un límite de Free.**, o **En Pro, lo paga otro admin.** con el día en que puede unirse.",
        ],
      },
      {
        type: "list",
        title: "Cómo entran y salen las bandas",
        items: [
          "Una banda en Pro que pagas en el App Store se une enseguida, con el tiempo no usado acreditado por Apple. Un Pro que pagas en la web o en Google Play se cancela primero, y su banda se une cuando termina. Una banda en Pro que paga otro admin se une solo cuando ese plan termina: nadie paga dos veces y no se le cancela nada a otra persona.",
          "Una banda con Pro ofrecido por BandWith lo conserva y no ocupa un puesto.",
          "Cuando dejas de ser admin de una banda cubierta, sigue cubierta hasta el final del periodo pagado y luego vuelve a Free.",
          "Cuando vuelves a Pro, una banda que llevas conserva Pro y las demás vuelven a Free cuando empieza el cambio. No se borra nada.",
          "Los demás admins de las bandas nunca pagan.",
        ],
      },
    ],
  },
  {
    id: "founding-band",
    title: "Bandas fundadoras",
    summary: "Las bandas que crearon un ensayo o un concierto antes de que empezaran los planes tienen Pro por un tiempo y conservan un precio más bajo.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["fundadora", "fundador", "primeras bandas", "descuento", "precio de fundadora"],
    related: ["plans-overview", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Una banda que creó al menos un ensayo o un concierto antes de que empezaran los planes es una banda fundadora. Desde ese día está en Pro gratis durante unos meses, y sus admins ven la tarjeta **Banda fundadora** en **Plan** con la fecha de fin.",
      },
      {
        type: "list",
        items: [
          "Elige Pro o Bandleader antes de esa fecha y el precio de fundadora se mantiene mientras el plan siga activo.",
          "Puedes suscribirte en cualquier momento de esos meses gratis. El primer pago es el día en que te suscribes, y los meses gratis terminan ahí. Si el plan termina antes que ellos, la banda vuelve a los meses gratis hasta su fecha.",
          "Cambiar entre mensual y anual lo mantiene. Un pago recuperado a tiempo lo mantiene.",
          "Volver a Free lo termina.",
          "Un admin de una banda fundadora tiene el precio de fundadora también en Bandleader.",
        ],
      },
    ],
  },
];
