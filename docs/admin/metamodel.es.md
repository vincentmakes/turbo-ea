# Metamodelo

El **Metamodelo** define la estructura de datos completa de su plataforma — qué tipos de fichas existen, qué campos tienen, cómo se relacionan entre sí y cómo se organizan las páginas de detalle de fichas. Todo es **basado en datos**: usted configura el metamodelo a través de la interfaz de administración, no modificando código.

![Configuración del Metamodelo](../assets/img/es/20_admin_metamodelo.png)

Navegue a **Administración > Metamodelo** para acceder al editor. Tiene siete pestañas: **Tipos de Fichas**, **Tipos de Relación**, **Cálculos**, **Etiquetas**, **Grafo del Metamodelo**, **Principios EA** y **Regulaciones de Cumplimiento**.

## Tipos de Fichas

La pestaña Tipos de Fichas lista todos los tipos en el sistema. Turbo EA incluye 14 tipos predefinidos en cuatro capas de arquitectura:

| Capa | Tipos |
|------|-------|
| **Estrategia y Transformación** | Objetivo, Plataforma, Iniciativa |
| **Arquitectura de Negocio** | Organización, Capacidad de Negocio, Contexto de Negocio, Proceso de Negocio |
| **Aplicación y Datos** | Aplicación, Interfaz, Objeto de Datos |
| **Arquitectura Técnica** | Componente TI, Categoría Tecnológica, Proveedor, Sistema |

### Categorías (capas de arquitectura)

Cada tipo de ficha pertenece a una **categoría**: la capa de arquitectura en la que se agrupa. El orden de las categorías es el orden de las capas allí donde se dibujan: el filtro de tipos del inventario, el **grafo del metamodelo** y los carriles de la Layered Dependency View, cada una en el color de su categoría y en el idioma del lector.

- **Las cuatro capas integradas están bloqueadas.** Estrategia y Transformación, Arquitectura de Negocio, Aplicación y Datos y Arquitectura Técnica no se pueden renombrar, cambiar de color ni eliminar, y están traducidas a todos los idiomas admitidos.
- **Cree las suyas.** En el campo **Categoría** del editor de tipos o de **+ Nuevo Tipo**, escriba un nombre que todavía no exista y elija **Crear la categoría «…»**. Elija un color, añada traducciones si lo desea y el tipo pasará a la nueva categoría.
- **Mueva cualquier tipo.** También se pueden mover los tipos integrados; por ejemplo, ponga Interfaz en una capa propia *Integración*.
- **Gestionar categorías.** El botón **Gestionar categorías**, junto a **+ Nuevo Tipo**, enumera todas las categorías con su color y el número de tipos de ficha que las usan. Las flechas cambian el orden de las capas (una capa propia puede situarse entre dos integradas), el lápiz renombra, cambia el color o traduce una categoría propia, y la papelera la elimina. Una categoría que todavía usa algún tipo de ficha no se puede eliminar: mueva antes sus tipos a otra categoría.

![Gestionar categorías](../assets/img/es/100_admin_metamodelo_categorias.png)

### Crear un Tipo Personalizado

Haga clic en **+ Nuevo Tipo** para crear un tipo de ficha personalizado. Configure:

| Campo | Descripción |
|-------|-------------|
| **Clave** | Identificador único (una letra seguida de letras y dígitos, sin espacios ni otros caracteres, por ejemplo `myCustomType`) — no se puede cambiar después de la creación |
| **Etiqueta** | Nombre para mostrar en la interfaz |
| **Icono** | Nombre del icono de Google Material Symbols |
| **Color** | Color de marca para el tipo (usado en inventario, informes y diagramas) |
| **Categoría** | La capa de arquitectura en la que se agrupa el tipo: elija una categoría existente o escriba un nombre nuevo para crearla (consulte [Categorías](#categorias-capas-de-arquitectura)) |
| **Elemento ArchiMate** | Opcional: el elemento ArchiMate con el que se dibujan las fichas de este tipo en los diagramas ArchiMate (véase [Asignación de ArchiMate®](#archimate-mapping)) |
| **Tiene Jerarquía** | Si las fichas de este tipo pueden tener relaciones padre/hijo |
| **Permitir logotipos personalizados** | Si los editores pueden subir un logotipo por tarjeta, que se muestra en lugar del icono del tipo (activado de origen para Aplicación y Componente de TI) |

### Editar un Tipo

Haga clic en cualquier tipo para abrir el **Panel de Detalle del Tipo**. Aquí puede configurar:

#### Color del tipo

Cada tipo de ficha —incluidos los integrados— tiene un color personalizable que se usa en el inventario, los informes, las vistas de dependencias y los diagramas. Esto permite alinear Turbo EA con las convenciones visuales de su organización. Para colorear todos los tipos de ficha asignados según su capa ArchiMate® en un solo paso, use **Aplicar colores de ArchiMate** (consulte [Colores de ArchiMate](#archimate-colours)).

- Elija un color con la muestra de color del panel. Aparece un aviso cuando el color elegido tiene muy poco contraste sobre fondos claros u oscuros.
- Los tipos integrados muestran un botón de **restablecer** junto a la muestra de color cuando el color difiere del predeterminado de Turbo EA, para poder volver siempre a la paleta estándar.
- El texto mostrado sobre los colores de tipo (chips, formas de diagrama) cambia automáticamente entre negro y blanco para mantener la legibilidad, tanto en modo claro como oscuro.
- El selector muestra una **vista previa en vivo** junto a la paleta: el nombre del tipo, el chip, el icono de la tarjeta, el subtipo, la píldora de ID de tarjeta y un nodo de la vista de dependencias, renderizados una vez en modo claro y otra en modo oscuro, actualizándose mientras elige.

#### Campos { #fields }

Los campos definen los atributos personalizados disponibles en fichas de este tipo. Cada campo tiene:

| Configuración | Descripción |
|---------------|-------------|
| **Clave** | Identificador único del campo |
| **Etiqueta** | Nombre para mostrar |
| **Tipo** | texto, texto_multilínea, número, costo, porcentaje, booleano, fecha, url, selección_única o selección_múltiple. Un porcentaje es un número de 0 a 100, mostrado como una barra de progreso y editado con un control deslizante o escrito con exactitud. Un booleano se elige en una lista Sí / No, con **Ninguno** para borrarlo, y se muestra como una etiqueta verde *Sí* o azul *No*, o como — si no está definido, lo que encuentra el filtro **(vacío)** del inventario |
| **Opciones** | Para campos de selección: las opciones disponibles con etiquetas y colores opcionales. Reordénelas con las flechas arriba y abajo junto a cada opción: los menús y los filtros muestran las opciones en ese orden, y los chips de un valor de selección múltiple lo siguen en cada ficha. |
| **Texto de ayuda** | Orientación opcional para el campo. Mientras se lee una ficha, aparece como un icono de información junto a la etiqueta del campo (pase el cursor o enfoque el icono para leer el texto) y como información emergente en el encabezado de columna del campo en el Inventario; mientras se edita una ficha, el mismo icono está junto al campo. Se redacta por idioma y cualquier administrador del metamodelo puede definirla; en un campo aportado por una extensión es de solo lectura |
| **Requerido** | Si el campo es obligatorio — consulta las reglas de aplicación más abajo |
| **Calidad de datos** | La contribución de cada campo a la puntuación se gestiona en el panel **Calidad de datos** (ver más abajo) |
| **Solo lectura** | Impide la edición manual (útil para campos calculados) |

**Cómo se aplican los campos obligatorios.** Crear una tarjeta nunca exige estos campos: las tarjetas pueden crearse rápidamente y completarse después. Mientras algún campo obligatorio siga vacío, la puntuación de calidad de datos de la tarjeta permanece en **0** y la página de detalle muestra un aviso con los campos que deben completarse. Al editar una sección de la tarjeta, un campo obligatorio que sigue vacío se marca con una nota, pero no impide guardar la sección, de modo que una tarjeta puede completarse campo a campo; vaciar un campo obligatorio que ya tiene valor se rechaza, tanto en el editor como en la API. Los campos booleanos y de solo lectura (calculados) están exentos.

Los atributos integrados Descripción, Ciclo de vida y Subtipo no son campos, pero cada uno tiene su propia fila en el editor del tipo de ficha, con un botón de edición, donde puede hacerse obligatorio (consulte [Atributos integrados obligatorios](#required-built-in-attributes)).

Haga clic en **+ Agregar Campo** para crear un nuevo campo, o haga clic en un campo existente para editarlo en el **Diálogo Editor de Campos**.

#### Secciones

Los campos se organizan en **secciones** en la página de detalle de la ficha. Puede:

- Crear secciones con nombre para agrupar campos relacionados
- Configurar secciones con diseño de **1 columna** o **2 columnas**
- Organizar campos en **grupos** dentro de una sección (renderizados como sub-encabezados colapsables)
- Reordenar campos dentro de una sección arrastrándolos, y mover un campo a otra sección desde su acción **mover**
- Sacar un campo de su grupo soltándolo en la zona **Suelte aquí para sacar un campo de su grupo**, al final de cada columna que contiene un grupo: el campo queda al final de esa columna, sin grupo

El nombre de sección especial `__description` agrega campos a la sección Descripción de la página de detalle.

#### ID de tarjeta

Active la **generación de ID de tarjeta** para asignar a las tarjetas de este tipo un ID estable y legible (por ejemplo `APP-00001`). El ID aparece como una etiqueta copiable junto al tipo de la tarjeta, como columna opcional (ordenable y filtrable) en el inventario, en las exportaciones a Excel y en las fórmulas de campos calculados (mediante `data.reference`).

El **número siempre se genera automáticamente**; solo controla el **prefijo**. Al activarlo, se muestra como texto un prefijo sugerido (derivado del nombre del tipo, p. ej. `APP-`) — haga clic en el lápiz para cambiarlo. Dos ajustes definen el número:

- **Empezar en** — el primer número de la serie (predeterminado `1`).
- **Dígitos mín.** — ancho del relleno con ceros (predeterminado `5`), de modo que `1` se muestra `00001`. Es un mínimo; los números se amplían al superarlo. Un **Ejemplo** muestra en vivo el primer ID.

Los ID son **únicos globalmente, de solo lectura y nunca se reutilizan ni cambian**. La secuencia numérica se lleva **por prefijo en todo el espacio de trabajo**, de modo que dos tipos que comparten prefijo forman una única serie continua y sin colisiones. Una vez que una tarjeta de este tipo tiene un ID, todo el formato — prefijo, inicio y dígitos mín. — se bloquea (los campos quedan de solo lectura); aún puede desactivar la generación. Guardar nunca asigna ID a las tarjetas existentes; use el botón dedicado **Generar ID** para completar el backlog bajo demanda (con barra de progreso y confirmación).

#### Puntuación de calidad de datos { #data-quality-scoring }

La puntuación de **calidad de datos** de una tarjeta mide de forma ponderada cuán completa está. Cada factor que contribuye —cada campo y cinco factores integrados— se gestiona en un solo lugar: la pestaña **Calidad de datos** del editor del tipo de tarjeta. (El editor se organiza en pestañas: General, Relaciones, Roles de partes interesadas y Calidad de datos; las traducciones están disponibles desde el icono del encabezado.)

**Los campos obligatorios prevalecen sobre la puntuación.** Mientras algún campo obligatorio de una tarjeta siga vacío, su puntuación permanece en **0** independientemente de los pesos: el cálculo ponderado solo se aplica una vez completados todos los campos obligatorios (los campos booleanos y de solo lectura están exentos; consulta el ajuste **Requerido** más arriba). Lo mismo ocurre con un [atributo integrado obligatorio](#required-built-in-attributes) que siga vacío, y con un [rol de parte interesada obligatorio](#required-stakeholder-roles) que nadie ostente en la ficha.

Un campo cuenta como completado en cuanto contiene un valor. En un campo Sí / No cuentan tanto **Sí** como **No** — solo **Ninguno** está vacío — y un campo numérico cuenta cuando contiene 0.

La importancia de cada factor se establece con un control deslizante simple de cuatro niveles, que también muestra el número subyacente:

- **Ignorar (0)**: excluido por completo de la puntuación.
- **Normal (1)**: cuenta una vez (predeterminado).
- **Importante (2)**: cuenta el doble.
- **Crítico (3)**: cuenta el triple.

El panel enumera los cinco **factores integrados** —**Descripción**, **Ciclo de vida** (si hay alguna fecha de ciclo de vida establecida), **Relaciones obligatorias** , **Etiquetas obligatorias** y **Roles de partes interesadas** (una sola casilla, que se cumple en cuanto se asigna a alguien a la tarjeta en un rol que cuenta para la calidad de datos)— seguidos de cada campo agrupado por su sección, todos con el mismo control deslizante. Por ejemplo, establezca el **Ciclo de vida** en *Ignorar* para un tipo cuyas tarjetas legítimamente nunca llevan fechas, para que no se penalicen. Una importancia *Ignorar* solo saca un factor de la puntuación ponderada: si Descripción o Ciclo de vida es también un [atributo integrado obligatorio](#required-built-in-attributes), uno vacío sigue fijando la puntuación en 0, y lo mismo hace un [rol de parte interesada obligatorio](#required-stakeholder-roles) que nadie ostente, sea cual sea la importancia de **Roles de partes interesadas**.

Una barra de **composición de la puntuación**, debajo de los [requisitos de aprobación](#approval-requirements), muestra la proporción de cada factor en la puntuación máxima posible, para ver de un vistazo qué factores dominan. En el diseño de la tarjeta de la pestaña **Main**, cada campo —y las secciones integradas Descripción, Ciclo de vida y Relaciones— muestra una pequeña insignia con su nivel actual, para ver la ponderación sin salir de esa pestaña.

Los usuarios ven el resultado factor por factor en la propia ficha: al pasar el cursor por el aro de calidad de datos se listan los elementos que más aumentarían la puntuación, y al hacer clic se abre el desglose completo (véase [Detalle de la Ficha](../guide/card-details.md#card-header)).

Cambiar cualquier importancia vuelve a puntuar inmediatamente todas las tarjetas existentes de ese tipo. Los campos nuevos son *Normal* de forma predeterminada, por lo que cuentan para la puntuación en cuanto los agrega.

#### Requisitos de aprobación { #approval-requirements }

Una ficha solo puede aprobarse cuando sus **relaciones obligatorias** y sus **grupos de etiquetas obligatorios** están completos. Se pueden activar dos reglas más por tipo de ficha, en el bloque **Requisitos de aprobación** en la parte superior de la pestaña **Calidad de datos** del editor del tipo de ficha. Ambas están **desactivadas por defecto**. Cada cambio se guarda en cuanto se hace —un interruptor al activarlo o desactivarlo, la puntuación mínima al salir del campo o pulsar Intro—, así que no hay ningún botón **Guardar** que pulsar.

- **Los campos obligatorios deben estar completos**: una ficha no puede aprobarse mientras alguno de sus campos obligatorios esté vacío. Obligatorio se refiere al ajuste **Obligatorio** del campo (consulte [Campos](#fields)); los campos ocultos para el subtipo de la ficha, los campos de sí/no y los campos de solo lectura nunca cuentan. Los [atributos integrados obligatorios](#required-built-in-attributes) y los [roles de partes interesadas obligatorios](#required-stakeholder-roles) también cuentan. Un campo obligatorio o un atributo integrado vacío, o un rol obligatorio que nadie ostenta, ya fija la puntuación de calidad de datos de la ficha en **0**, por lo que tampoco alcanza ninguna puntuación mínima de las descritas a continuación.
- **Calidad de datos mínima**: una ficha no puede aprobarse mientras su puntuación esté por debajo del porcentaje que defina en **Puntuación mínima** (1–100), el campo que aparece al activar el interruptor. La comparación usa la puntuación tal como la ven los usuarios en la ficha, redondeada a un porcentaje entero: con un mínimo de 70, una ficha que muestra 70 % pasa y una que muestra 69 % no.

Las reglas se aplican **solo en el momento en que se aprueba una ficha**:

- Las fichas ya aprobadas siguen aprobadas. Activar una regla, subir el mínimo o una puntuación que baje después no revoca ninguna aprobación. Editar una ficha aprobada sigue cambiándola a **Roto**, como antes, y entonces debe cumplir las reglas para volver a aprobarse.
- **Rechazar** y **Restablecer a borrador** nunca se bloquean.
- La misma comprobación se aplica en todos los lugares donde se puede aprobar una ficha: la acción **Aprobar** en la ficha, la aprobación de varias fichas con la [Edición masiva](../guide/inventory.md#mass-edit), la creación masiva de fichas mediante la API y el [servidor MCP](mcp.md). Cuando falta algo, los usuarios ven la acción **Aprobar** desactivada con una lista de lo que falta, y cada entrada les lleva a donde se completa (consulte [Flujo de aprobación](../guide/card-details.md#approval-workflow)).

**Cómo elegir entre las dos reglas.** Use los **campos obligatorios**, los [atributos integrados obligatorios](#required-built-in-attributes) y los [roles de partes interesadas obligatorios](#required-stakeholder-roles) para las pocas cosas que deben conocerse antes de que alguien dé el visto bueno: un responsable, una descripción, una criticidad de negocio, un tipo de alojamiento. Use una **puntuación mínima** cuando lo importante sea que la ficha esté completa en conjunto, sin insistir en ningún campo concreto. Pueden combinarse. Un mínimo solo tiene sentido si todas las fichas del tipo pueden alcanzarlo: un elemento que no se aplica a algunas fichas no debería contar en su contra. Asígnele la importancia *Ignorar* (consulte [Puntuación de calidad de datos](#data-quality-scoring)), oculte el campo para los subtipos a los que no corresponde o marque una relación obligatoria como no requerida para un subtipo (consulte [Subtipos](#subtypes-sub-templates)).

!!! warning "No haga obligatorio un campo que nadie pueda completar a mano"
    Un campo que no es de solo lectura pero que solo establece una extensión instalada o el módulo PPM no puede completarse desde la ficha. Si un campo así está marcado como **Obligatorio** mientras **Los campos obligatorios deben estar completos** está activado, las fichas cuyo campo siga vacío no podrán aprobarse hasta que la extensión o PPM lo complete. Deje esos campos como opcionales.

#### Atributos integrados obligatorios { #required-built-in-attributes }

Descripción, Ciclo de vida y Subtipo están integrados en cada ficha en lugar de definirse como campos, pero el editor del tipo de ficha muestra cada uno de ellos como una fila de campo, en el mismo recuadro que un campo personalizado, donde se configura ese atributo:

| Atributo | Dónde está su fila |
|-----------|------------------|
| **Descripción** | Pestaña **Main**, diseño de la ficha, en la sección **Descripción**, debajo de **Nombre** |
| **Ciclo de vida** | Pestaña **Main**, diseño de la ficha, en la sección **Ciclo de vida** |
| **Subtipo** | Pestaña **Main**, bajo el encabezado **Subtipos**, encima de la lista de subtipos |

La fila de un atributo obligatorio lleva el mismo punto que un campo obligatorio. Pase el puntero sobre la fila, o lleve a ella el foco del teclado, y haga clic en su botón **Editar** para abrir **Editar atributo integrado**. Al igual que el [diálogo del editor de campos](#fields), muestra la **Clave**, la **Etiqueta** y el **Tipo** del atributo, pero son de solo lectura: solo puede cambiarse **Obligatorio**. Haga clic en **Guardar** para aplicar el cambio, o en **Cancelar** para dejar el atributo como estaba. Los tres están desactivados por defecto.

Un atributo integrado obligatorio se comporta como un campo obligatorio:

- Mientras esté vacío, la puntuación de calidad de datos de la ficha queda fijada en **0** y el aviso de la página de detalle de la ficha lo nombra, igual que el desglose de la calidad de datos.
- Con **Los campos obligatorios deben estar completos** activado (consulte [Requisitos de aprobación](#approval-requirements)), una ficha no puede aprobarse mientras esté vacío, y aparece entre lo que falta. Una puntuación mínima de calidad de datos tampoco se alcanza, ya que la puntuación es 0.

Qué cuenta como completo:

| Atributo | Completo cuando |
|-----------|-------------|
| **Descripción** | La descripción no está en blanco |
| **Ciclo de vida** | Hay al menos una fecha de ciclo de vida establecida |
| **Subtipo** | Se ha elegido un subtipo |

Las partes interesadas no son un atributo integrado: se hacen obligatorias rol a rol, con el interruptor **Obligatorio** de cada rol de parte interesada (consulte [Roles de partes interesadas obligatorios](#required-stakeholder-roles)).

Un requisito que ninguna ficha podría cumplir no se aplica. **Obligatorio** no puede activarse para **Descripción** o **Ciclo de vida** mientras esa sección esté oculta en el detalle de la ficha, ni para **Subtipo** en un tipo de ficha sin subtipos; el diálogo explica por qué. Un requisito que ya estaba activado siempre puede desactivarse y guardarse, de modo que no hace falta volver a mostrar la sección ni añadir un subtipo solo para quitarlo. Mientras una sección está oculta, su fila permanece en el diseño de la ficha por ese motivo. Poner la importancia del factor correspondiente en *Ignorar* no anula un requisito.

A diferencia de un campo obligatorio, un atributo integrado obligatorio que ya está completo todavía puede vaciarse: se borra una descripción o se quitan las fechas de un ciclo de vida. Editar una ficha aprobada sigue cambiándola a **Roto**, y entonces debe volver a cumplir las reglas para aprobarse.

Guardar un cambio vuelve a puntuar de inmediato las fichas existentes del tipo. Las fichas ya aprobadas siguen aprobadas.

#### Subtipos (Sub-plantillas) { #subtypes-sub-templates }

Los subtipos actúan como **sub-plantillas** dentro de un tipo de ficha. Cada subtipo puede controlar qué campos son visibles para fichas de ese subtipo, mientras que todos los campos permanecen definidos a nivel del tipo de ficha.

Por ejemplo, el tipo Aplicación tiene subtipos: Aplicación de Negocio, Microservicio, Agente IA y Despliegue. Un administrador podría ocultar los campos relacionados con servidores para el subtipo SaaS, ya que no son relevantes.

**Configurar la visibilidad de campos por subtipo:**

1. Abra un tipo de ficha en la administración del metamodelo.
2. Haga clic en cualquier chip de subtipo para abrir el diálogo **Plantilla de subtipo**.
3. Active o desactive la visibilidad de los campos usando los interruptores — los campos desactivados se ocultarán para fichas de ese subtipo.
4. Los campos ocultos se excluyen de la puntuación de calidad de datos, de modo que los usuarios no son penalizados por campos que no pueden ver.

Cuando no se selecciona ningún subtipo en una ficha (o el tipo no tiene subtipos), todos los campos son visibles. Los campos ocultos conservan sus datos — si el subtipo de una ficha cambia, los valores previamente ocultos se mantienen.

**Renombrar un subtipo:** haga clic en el lápiz junto a su chip, escriba la nueva etiqueta y pulse Intro (o haga clic en otro lugar); Escape cancela. Solo cambia la etiqueta: la clave, que guardan las fichas, no cambia, y las traducciones del subtipo (editadas desde el icono de traducciones de la cabecera) se mantienen.

**Relaciones no obligatorias para un subtipo:**

Una relación marcada como obligatoria en el tipo de ficha se aplica a todas las fichas de ese tipo. Cuando no encaja con un subtipo — por ejemplo, una aplicación SaaS sin componente de TI que la aloje —, abra el diálogo **Plantilla de subtipo** y márquela en **Relaciones no obligatorias para este subtipo**. La lista muestra solo las relaciones obligatorias del tipo, cada una nombrada por su verbo tal como se lee desde este tipo de ficha. En las fichas de ese subtipo la relación ya no bloquea la aprobación, ya no penaliza la puntuación de calidad de datos y el detalle de la ficha deja de marcarla como **Obligatorio**; sigue mostrándose si el tipo de relación está configurado como visible. Las fichas de otros subtipos, y las que no tienen subtipo, la siguen necesitando. Al guardar, las fichas existentes del tipo se vuelven a puntuar de inmediato.

#### Roles de Partes Interesadas

Defina roles personalizados para este tipo (ej., «Propietario de Aplicación», «Propietario Técnico»). Cada rol tiene **permisos a nivel de ficha** que se combinan con el rol a nivel de aplicación del usuario al acceder a una ficha. Ver [Usuarios y Roles](users.es.md) para más información sobre el modelo de permisos.

Un tipo que usted crea comienza con dos roles, **Responsable** y **Observador**, con los mismos permisos que tienen en los tipos integrados. Edítelos, archívelos o elimínelos como cualquier otro rol. Al añadir sus propios roles, se conservan.

Use las flechas **arriba** y **abajo** de un rol para cambiar su lugar en la lista. La pestaña **Partes interesadas** de una tarjeta y el selector de roles muestran los roles en este orden. Los roles que no cuentan para la calidad de datos (vea **Cuenta para la calidad de datos** más abajo) van siempre al final en una tarjeta, bajo **Siguen esta tarjeta**, para que quienes solo siguen una tarjeta nunca se confundan con sus responsables.

Cada rol tiene una **clave** (el identificador almacenado en las tarjetas, utilizado por las columnas de importación/exportación `stakeholder:<clave_del_rol>`) y una **etiqueta** (lo que ven los usuarios). La clave sigue la misma convención que cualquier otra clave del metamodelo: solo letras y dígitos, empezando por una letra, de 3 a 50 caracteres, por convención en camelCase como `businessArchitect`. Se rellena automáticamente a partir de la etiqueta, por lo que rara vez tendrá que escribirla.

Asigne una **descripción** a un rol para explicar qué significa en su organización: qué firma un *Responsable del contrato*, de qué responde un *Responsable técnico*. Los usuarios la ven como un icono de información junto al rol en la pestaña **Partes interesadas** de una ficha, bajo el nombre del rol en el selector de roles, como información emergente en el encabezado de columna del rol en el Inventario, en **Mis roles** en el panel y en el directorio de partes interesadas. La descripción se traduce por idioma igual que la etiqueta: cada idioma habilitado tiene su propio campo de descripción en **Traducciones** dentro del editor de roles, y el **diálogo de traducción** del tipo también la lista. Un idioma que se deja vacío recurre a la descripción en inglés. Los roles integrados (**Responsable**, **Observador**, los dos responsables de aplicación, **Jefe de proyecto de TI** y **Responsable del proceso**) incluyen una descripción en todos los idiomas que puede editar o borrar como cualquier otra, y el botón **Guardar** del encabezado del panel también guarda un rol que esté editando en esta pestaña.

Cada rol lleva además un interruptor **Cuenta para la calidad de datos**. La puntuación de calidad tiene una única casilla de partes interesadas, que se cumple en cuanto se asigna a alguien a la tarjeta en un rol con este interruptor activo. Desactívelo para roles puramente pasivos: el **Observador** integrado se entrega desactivado, de modo que observar una tarjeta nunca equivalga a ser responsable de ella. Un tipo cuyos roles estén todos desactivados no aporta casilla alguna. Cambiar el interruptor vuelve a puntuar de inmediato todas las tarjetas del tipo.

Los permisos de un rol también determinan si sus titulares ven los **campos de costo** de una tarjeta. Los usuarios cuyo rol de aplicación tiene `costs.view` ven los costos en todas las tarjetas. Para todos los demás, marque **card.view_costs** en un rol de parte interesada: sus titulares verán entonces los costos de las tarjetas en las que ostentan ese rol y podrán modificarlos si el rol también puede editar. Los roles integrados se entregan con él activado, excepto **Observador**: cualquiera que pueda ver una tarjeta puede convertirse en su Observador con **Observar esta ficha**, por lo que todo lo que permite el rol Observador queda abierto a todos ellos, y el editor de roles lo indica en ese rol. Un rol que usted cree empieza con él desactivado. Tenga presente quién puede asignar un rol: un usuario que pueda gestionar las partes interesadas (el permiso `stakeholders.manage`, o un rol de parte interesada con **card.manage_stakeholders**) puede asignar a cualquiera, incluido él mismo, un rol que muestre los costes. Cuando los costes deban permanecer cerrados para esos usuarios, retíreles ese permiso o desmarque **card.view_costs** en los roles que puedan asignar. La misma regla decide qué costes aparecen en los [informes](../guide/reports.md#costs-in-reports), en [PPM](../guide/ppm.md#permissions) y en las cifras de TurboLens.

Los roles pueden retirarse de dos formas:

- **Archivar** — el rol permanece en las tarjetas que ya lo usan pero deja de poder asignarse, y deja de otorgar sus permisos a nivel de tarjeta. Los roles archivados aparecen tras el interruptor **Mostrar archivados** y pueden restaurarse en cualquier momento. Es la opción adecuada para un rol que se ha usado realmente.
- **Eliminar** — permanente, y solo se ofrece mientras el rol no esté en uso. Turbo EA se niega a eliminar un rol que alguien ostente en una tarjeta de este tipo, que una encuesta utilice, o que sea el último rol activo del tipo; el diálogo de confirmación indica el motivo y ofrece archivarlo en su lugar. Así se limpia un rol creado por error.

La clave de un rol puede corregirse mientras **nadie ostente el rol**: las encuestas que lo utilizan siguen el cambio de nombre automáticamente, y renombrar el único rol de un tipo no supone problema, ya que el rol sobrevive. En cuanto alguien lo ostenta, la clave queda bloqueada y el campo explica por qué. Los roles creados antes de esta convención conservan la clave que ya tenían y siguen funcionando; solo se comprueba una clave nueva o modificada.

##### Roles de partes interesadas obligatorios { #required-stakeholder-roles }

Cada rol lleva también un interruptor **Obligatorio**, en el formulario de edición del rol y en el formulario **Nuevo rol de parte interesada**, debajo de **Cuenta para la calidad de datos**. Está desactivado por defecto. Actívelo cuando todas las fichas del tipo deban tener a alguien en ese rol; por ejemplo, un *Business Application Owner* para cada aplicación. En la lista de roles, un rol obligatorio muestra un chip **Obligatorio**.

A una ficha le falta un rol obligatorio mientras nadie ostente ese rol en ella. Entonces, como con un campo obligatorio vacío:

- el aviso de la página de detalle de la ficha lo nombra (por ejemplo *Parte interesada: Business Application Owner*), igual que el desglose de la calidad de datos;
- la puntuación de calidad de datos de la ficha queda fijada en **0**;
- con **Los campos obligatorios deben estar completos** activado (consulte [Requisitos de aprobación](#approval-requirements)), la ficha no puede aprobarse, y el menú de aprobación enumera el rol; al hacer clic en él se abre la pestaña **Partes Interesadas** de la ficha.

En la pestaña **Partes Interesadas** de la ficha, un rol obligatorio se marca con el mismo asterisco rojo que un campo obligatorio y, mientras nadie lo ostente, aparece un chip **Obligatorio** junto a *Ningún … asignado*.

**Obligatorio** es independiente de **Cuenta para la calidad de datos**: un rol puede ser obligatorio sin llenar la casilla de partes interesadas de la calidad de datos, y al revés. Solo los titulares del propio rol cumplen su requisito; alguien con otro rol no. Mientras un rol está archivado, su requisito no se aplica, y su fila muestra **Archivado** en lugar de **Obligatorio**; restaurar el rol vuelve a aplicarlo. Se permite quitar al último titular de un rol obligatorio; a la ficha le vuelve a faltar entonces. Una ficha ya aprobada sigue aprobada. Activar o desactivar **Obligatorio**, o archivar, restaurar o eliminar un rol obligatorio, vuelve a puntuar de inmediato todas las fichas del tipo.

#### Permisos { #permissions }

Los tipos de tarjeta pueden restringir lo que cada rol de aplicación puede hacer con sus tarjetas. Abra la pestaña **Permisos** en el panel del tipo para ver una matriz de roles frente a las cinco acciones — **Ver**, **Crear**, **Editar**, **Archivar** y **Eliminar**.

![Permisos por tipo de ficha](../assets/img/es/85_admin_permisos_tipo_ficha.png)

Cada celda tiene tres estados:

- **Heredar** (predeterminado) — decide el permiso global del rol. El icono muestra cuál es actualmente.
- **Permitir** — el rol puede realizar esta acción en las tarjetas de este tipo, aunque no tenga el permiso globalmente.
- **Denegar** — el rol no puede realizar esta acción en las tarjetas de este tipo, aunque tenga el permiso globalmente.

Esto permite decir «cualquiera puede crear aplicaciones, pero solo el equipo central crea organizaciones e iniciativas» sin inventar un rol por tipo de tarjeta. Denegar **Crear** en un tipo también lo retira del diálogo de creación, del editor de diagramas y del importador de hojas de cálculo.

Algunas reglas que conviene conocer:

- **Los administradores nunca están restringidos.** La fila de administrador está bloqueada.
- **Los roles de partes interesadas siguen aplicándose.** Denegar **Editar** a un rol en un tipo elimina su permiso a nivel de todo el panorama, no la autoridad que ostenta como propietario asignado de una tarjeta concreta. Consulte [Usuarios y roles](users.md).
- **La edición masiva sigue una denegación, no una autorización.** Un tipo que deniega **Editar** también bloquea las ediciones masivas; una autorización no concede por sí sola el permiso independiente de edición masiva.
- Los cambios surten efecto para otros usuarios la próxima vez que recarguen la aplicación.

##### Ocultar un tipo de tarjeta a un rol { #hiding-a-card-type-from-a-role }

Denegar **Ver** oculta el tipo por completo al rol. Para sus usuarios, las tarjetas de ese tipo no existen: quedan fuera del inventario, de la búsqueda, de los recuentos y de las exportaciones, de las relaciones y de la jerarquía de otras tarjetas, y de todo informe, gráfico, grafo de dependencias y panel, así como de las listas de BPM, PPM, GRC, decisiones, diagramas y TurboLens. Abrir una de esas tarjetas desde un enlace muestra **no encontrado** en lugar de **acceso denegado**, de modo que la página ni siquiera revela que la tarjeta existe.

- **Permitir Ver funciona en sentido contrario.** A un rol que no puede explorar el inventario en absoluto se le puede permitir **Ver** en un tipo; sus usuarios ven entonces las tarjetas de ese tipo, y solo las de ese tipo.
- **Heredar se interpreta de dos maneras para Ver.** En el inventario, en las páginas de tarjeta, en la búsqueda y en las exportaciones, *heredar* sigue el permiso **Ver** del rol a nivel de todo el panorama. En los módulos que tienen su propio permiso — informes, BPM, PPM, riesgos, decisiones, diagramas, TurboLens — solo un **Denegar** explícito oculta algo, de modo que un rol que puede leer informes pero no explorar el inventario conserva sus informes.
- **Denegar Ver bloquea las demás acciones.** Un rol que no puede ver un tipo tampoco puede crear, editar, archivar ni eliminar sus tarjetas. Las demás celdas de la fila muestran un icono de candado y conservan sus valores guardados, que vuelven a aplicarse en cuanto **Ver** deja de estar denegado.
- **Las partes interesadas conservan sus tarjetas.** Quien esté asignado a una tarjeta mediante un rol de parte interesada que concede la visualización sigue viendo esa tarjeta —y solo esa— aunque su rol de aplicación no pueda ver su tipo.
- **Denegar Ver en Iniciativa también se aplica a PPM.** El permiso de PPM no recupera las iniciativas ocultas; el rol solo ve aquellas en las que es parte interesada.
- **Se conservan los vínculos que no se pueden ver.** Cuando alguien edita las tarjetas vinculadas a una decisión, un diagrama o un paso de proceso, los vínculos a tarjetas que esa persona no puede ver se mantienen.
- **La IA de Arquitectura necesita todo el panorama.** La IA de Arquitectura de TurboLens razona sobre todas las tarjetas, por lo que no está disponible para un rol al que se le oculte cualquier tipo de tarjeta.

Algunas cosas no se filtran a propósito, porque son publicaciones o tareas de administración y no exploración:

- los portales web publicados y los diagramas publicados;
- el dibujo de un diagrama y el texto redactado en una decisión o en una Declaración de Trabajo de Arquitectura (las tarjetas vinculadas a ellos sí se filtran);
- los valores de los campos calculados, que se obtienen a partir de todo el panorama;
- el registro de eventos y el flujo de eventos en directo para los administradores, así como la exportación del workspace;
- las encuestas que un administrador ha enviado al usuario;
- las extensiones, que actúan en nombre del sistema y no de un usuario.

#### Traducciones

Haga clic en el botón **Traducir** en la barra de herramientas del cajón de tipo para abrir el **Diálogo de Traducciones**. Aquí puede proporcionar traducciones para todas las etiquetas del metamodelo en cada idioma soportado:

- **Etiqueta del tipo** — El nombre de visualización del tipo de ficha
- **Subtipos** — Etiquetas para cada subtipo
- **Tipos de vínculo jerárquico** — Etiquetas para cada tipo de vínculo jerárquico
- **Secciones** — Encabezados de sección en la página de detalle de la ficha
- **Campos** — Etiquetas de campos y etiquetas de opciones de selección
- **Texto de ayuda** — El texto de ayuda de un campo, que aparece bajo el campo una vez introducido en el editor de campos. Editarlo en inglés también actualiza el texto de ayuda predeterminado del campo
- **Roles de Parte Interesada** — Nombres y descripciones de los roles. La descripción de un rol aparece bajo su nombre en cuanto el rol tiene una descripción en algún idioma; editarla en inglés también actualiza la descripción predeterminada del rol

Las traducciones se almacenan junto con cada tipo de ficha y se resuelven en tiempo de renderizado según el idioma seleccionado por el usuario. Las etiquetas sin traducir recurren al valor predeterminado en inglés.

### Eliminar un Tipo

- Los **tipos predefinidos** se eliminan suavemente (se ocultan) y pueden restaurarse. El botón de eliminar del editor de tipos está bloqueado para ellos — use **Ocultar tipo** en su lugar.
- Los **tipos personalizados** — los que usted creó — pueden **eliminarse permanentemente**. Abra el tipo, haga clic en **Eliminar tipo** en la cabecera y Turbo EA muestra todo lo que la eliminación se llevará consigo: las cards del tipo (con sus relaciones, partes interesadas, comentarios y adjuntos), los tipos de relación que lo conectan con otros tipos, los cálculos dirigidos a él y sus roles de parte interesada. Escriba la clave del tipo para desbloquear **Eliminar permanentemente**. La eliminación no se puede deshacer; las cards archivadas del tipo también se eliminan, y cada card eliminada queda registrada en el registro de seguridad y administración y en el historial de eventos.

## Tipos de Relación {: #relation-types }

Los tipos de relación definen las conexiones permitidas entre tipos de fichas. Cada tipo de relación especifica:

| Campo | Descripción |
|-------|-------------|
| **Clave** | Identificador único: se propone a partir de su verbo, se puede editar durante la creación y queda fijo después. El diálogo de edición del tipo de relación la muestra, porque es el nombre que usa Excel: la columna `rel:<key>` y el valor `relation_type` de la hoja `Relations` (consulte [Importación / exportación de Excel](../guide/inventory.md#excel-import)) |
| **Etiqueta** | Etiqueta de dirección directa (ej., «utiliza») |
| **Etiqueta Inversa** | Etiqueta de dirección inversa (ej., «es utilizado por») |
| **Tipo Origen** | El tipo de ficha en el lado «de» |
| **Tipo Destino** | El tipo de ficha en el lado «a» |
| **Cardinalidad** | n:m (muchos a muchos) o 1:n (uno a muchos) |

Haga clic en **+ Nuevo Tipo de Relación** para crear una relación, o haga clic en una existente para editar sus etiquetas y atributos.

Cada fila de relación lleva además los interruptores **Visible** y **Obligatorio** para *cada uno* de sus dos extremos, indicando el tipo de ficha al que se aplican: Visible decide si la relación aparece en la página de detalle de ese tipo, Obligatorio si debe rellenarse. Un tipo de relación cuyos dos extremos son la misma ficha recibe un par de interruptores por dirección, de modo que el lado entrante se configura por separado del saliente.

Active **Seguir el ciclo de vida** en la fila del tipo de relación en la lista, o en su cuadro de diálogo de creación o edición —incluidos los tipos integrados— para dar a las relaciones de ese tipo su propio ciclo de vida —las cinco fases del ciclo de vida de una ficha—, de modo que una relación pueda estar planificada, activa o finalizada con independencia de las dos fichas que conecta. En el detalle de la ficha, un reloj en cada relación de ese tipo establece o borra sus fechas. Así se modela, por ejemplo, una misma aplicación utilizada por varias organizaciones desde fechas distintas: una relación por organización, cada una con su propio periodo. Una relación planificada o finalizada deja de contar en los informes, los indicadores y los campos calculados, pero sigue apareciendo en la ficha; una relación planificada sigue cumpliendo una relación obligatoria (y, por tanto, cuenta en la puntuación de calidad de datos), una finalizada solo cuando la propia ficha ha llegado a su Fin de vida (véase [Cuándo se aplica una relación](../guide/card-details.md#when-a-relation-applies)). El interruptor está en cada fila de la lista de relaciones —la pestaña **Relaciones** y la pestaña Relaciones propia de un tipo de ficha— después de los interruptores Visible y Obligatorio, para que vea qué tipos lo siguen y pueda cambiarlo sin abrir el cuadro de diálogo. Es un único ajuste para todo el tipo de relación: las dos filas de un tipo cuyos dos extremos son el mismo tipo de ficha muestran y cambian el mismo valor. El interruptor solo decide si el ciclo de vida se puede editar en la ficha: las fechas que una relación ya tiene —procedentes de una importación, de la API o de una extensión— se muestran y se cuentan diga lo que diga, y desactivarlo no borra ninguna fecha. Un par de fichas tiene una relación por tipo de relación, por lo que cada relación tiene un único periodo. El cambio del interruptor queda registrado en el registro de seguridad y administración.

![Lista de relaciones con el interruptor Seguir el ciclo de vida en un tipo de relación](../assets/img/es/104_admin_relacion_seguir_ciclo_vida.png)

Los campos **Etiqueta** y **Etiqueta Inversa** se escriben en el idioma que está utilizando en ese momento: el rótulo del campo indica cuál (por ejemplo, *Etiqueta (Español)*). Cambiar el nombre de una relación actualiza ese idioma en todos los lugares donde aparece el verbo: la sección **Relaciones** de una ficha, las columnas de relación del inventario, los informes, los portales y los diagramas. Los demás idiomas conservan su propia redacción hasta que los traduzca.

Use **Gestionar traducciones** en la parte superior de la pestaña Relaciones, encima de sus subpestañas, para traducir los verbos de todas las relaciones a cada idioma habilitado de una sola vez. Elija una pestaña de idioma, escriba la redacción junto al original en inglés y guarde: el contador de cada pestaña muestra cuántos verbos faltan todavía en ese idioma. El inglés no aparece aquí porque es la redacción de la propia relación; un verbo sin traducir vuelve a ella. El mismo cuadro de diálogo incluye una sección aparte, **Tipos de vínculo jerárquico**, con el vocabulario de cada tipo de tarjeta jerárquico, de modo que los verbos y los tipos de vínculo se traducen en una sola pasada.

### Tipos de vínculo jerárquico

Para un tipo de ficha con la jerarquía activada, puede definir **tipos de vínculo**: un vocabulario breve que etiqueta cada vínculo padre-hijo. En un árbol de organizaciones, por ejemplo, permite marcar una filial como *comercial* y otra como de *ventas*, sin inventar un segundo tipo de relación.

1. En la pestaña **Relaciones**, abra la subpestaña **Tipos de vínculo jerárquico**: allí figura cada tipo de ficha con la jerarquía activada. (La primera subpestaña, **Tipos de relación**, es la lista de relaciones habitual.) La pestaña **Relaciones** de un tipo de ficha muestra lo mismo en una sola línea arriba, limitada a ese tipo.
2. Haga clic en **Editar tipos de vínculo** y añada una entrada por etiqueta, con clave, nombre y color.
3. Traduzca los nombres con el botón **Traducir**, como cualquier otra etiqueta del metamodelo.

Los editores eligen después un tipo de vínculo en la sección **Jerarquía** de la ficha, o en la columna **Tipo de vínculo** del inventario. La etiqueta pertenece a la ficha hija, por lo que se borra automáticamente cuando esa ficha pasa al nivel superior.

Eliminar un tipo de vínculo **no** reescribe las fichas que ya lo usan: conservan el valor almacenado y lo muestran como tipo de vínculo desconocido hasta que alguien lo cambie, de modo que un borrado accidental no pierde nada. El diálogo indica cuántas fichas se ven afectadas antes de confirmar.

### Atributos de relación

Algunas relaciones incluyen atributos adicionales que se establecen en cada enlace individual en lugar de en el tipo de relación. Por ejemplo, la relación integrada **Organización → Aplicación** («utiliza») tiene un atributo **Tipo de uso**: establézcalo en **Propietario**, **Usuario** o **Parte interesada** en cada enlace. Así puede modelar una aplicación *propiedad de* una organización y *utilizada por* otras mediante un único tipo de relación. El valor elegido aparece como una etiqueta de color en la sección **Relaciones** de la tarjeta; establézcalo al añadir la relación o más tarde mediante el icono de edición en la fila de la relación.

También puede crear **varios tipos de relación entre el mismo par de tipos de tarjeta** — por ejemplo, una organización que *posee* una aplicación junto a otra que la *utiliza*. Prefiera un atributo cuando describa variantes de una misma relación (mantiene una sola columna en el inventario y una sola línea en un diagrama); cree un segundo tipo de relación cuando las relaciones sean realmente distintas y merezcan sus propios verbos, atributos o filtros. Cuando un par tiene más de un tipo de relación, el inventario muestra una columna por tipo de relación, encabezada por su verbo y el tipo de tarjeta relacionado (*posee Aplicación*, *utiliza Aplicación*). En una tarjeta, cada tipo de relación conserva su propia sección: las secciones que apuntan al mismo tipo de tarjeta se muestran juntas, y una tarjeta que haya vinculado mediante más de una de ellas aparece marcada con *También …* en cada una de sus secciones. Un tipo de relación cuyos dos extremos son el mismo tipo de tarjeta — una organización que *tiene como sede* a otra organización — muestra *ambos* verbos en una tarjeta, como dos secciones, y en el inventario como dos columnas y dos filas de filtro; asigne a ese tipo una etiqueta inversa o ambas secciones se leerán igual.

Cuando un par tiene más de un tipo de relación, los informes, portales y encuestas pueden apuntar a uno concreto: el informe de Cartera ofrece un eje de agrupación y un filtro por relación, el Mapa de capacidades añade un filtro por relación, los filtros y secciones de relación del portal se etiquetan con su verbo, y el filtro **relacionado con** de una encuesta incorpora un selector **A través de la relación**. No elegir nada sigue significando «relacionado por cualquiera de ellas».

### Gestionar valores de relación

Haga clic en el icono **Gestionar valores de relación** (etiqueta) en una fila de relación para editar los valores de sus atributos de «tipo». Puede:

- **Añadir sus propios valores** a un selector existente, por ejemplo un nuevo Tipo de uso más allá de Propietario / Usuario / Parte interesada.
- **Añadir un selector de tipo completamente nuevo** a una relación que no tenga ninguno, mediante **Añadir tipo**, incluso en relaciones integradas.

Los valores integrados (Propietario, Usuario, Parte interesada, los valores de dirección del flujo…) están **bloqueados**: no se pueden renombrar, recolorear ni eliminar. No obstante, puede **ocultar** un valor integrado para que ya no aparezca en el selector de las fichas; un valor ya establecido permanece visible. Sus propios valores son totalmente editables y se pueden eliminar.

## Cálculos

Los campos calculados usan fórmulas definidas por el administrador para calcular automáticamente valores cuando se guardan fichas. Ver [Cálculos](calculations.es.md) para la guía completa.

## Asignación de ArchiMate® {: #archimate-mapping }

Turbo EA puede dibujar diagramas en [notación ArchiMate](../guide/diagrams.md#archimate-notation), y la vista de dependencias puede mostrarse en pantalla en [notación ArchiMate](../guide/reports.md#archimate-notation). Lo que decide cómo se dibuja allí una ficha o una relación es la **asignación** que mantiene en el metamodelo: cada tipo de ficha (y, si lo desea, cada subtipo) indica el elemento de ArchiMate 4 con el que se dibuja, y cada tipo de relación indica la relación de ArchiMate con la que se dibuja. Los tipos integrados vienen asignados; cualquier valor se puede cambiar o borrar, y los tipos personalizados se asignan de la misma manera. Un tipo sin asignar conserva la forma o la flecha estándar de Turbo EA en un diagrama ArchiMate.

### Tipos de ficha y subtipos

El elemento de un tipo de ficha se define dentro del propio tipo de ficha, en tres lugares, todos con el mismo selector **Elemento ArchiMate**. La lista está agrupada por capa de ArchiMate (Motivación, Estrategia, Negocio, Aplicación, Tecnología, Implementación y migración, Común) y permite buscar por nombre; junto a cada elemento, un pequeño dibujo muestra su aspecto en un diagrama ArchiMate, en el color de su capa. Borre el campo para dejar el tipo sin asignar.

**Al crear el tipo.** El cuadro de diálogo **Crear tipo de ficha** que abre **+ Nuevo tipo** tiene un campo **Elemento ArchiMate** justo debajo del color. Es opcional: déjelo vacío y defínalo más tarde.
**En el panel de detalle del tipo.** Abra un tipo de ficha: el campo **Elemento ArchiMate** está en **Propiedades del tipo**, justo debajo de **Color** y encima de **Soporta jerarquía (superior / subordinado)**, y se guarda junto con el resto del tipo.
**Por subtipo.** Un subtipo puede dibujarse como un elemento distinto del de su tipo de ficha: un componente de TI *Hardware* como Dispositivo, uno *SaaS* como Servicio de tecnología. Al agregar un subtipo con **Agregar subtipo** en el panel, un campo **Elemento ArchiMate** bajo la clave y la etiqueta permite elegirlo de inmediato. Para un subtipo existente, haga clic en su etiqueta para abrir el cuadro de diálogo **Plantilla de subtipo** y elíjalo en el campo **Elemento ArchiMate** de la parte superior. Si se deja vacío (el campo indica *Igual que el tipo de ficha*), el subtipo se dibuja como el elemento del tipo de ficha.

Si un valor llegó con un espacio de trabajo importado y esta versión de Turbo EA no lo conoce, el campo lo muestra en **No está en esta versión de ArchiMate**; se trata como sin asignar hasta que elija otro elemento.

### Tipos de relación

Los cuadros de diálogo de creación y edición de un tipo de relación tienen una lista **Relación ArchiMate** (elija **Sin asignar** para borrarla) y un interruptor **Va del destino al origen**.

Una relación de ArchiMate tiene su propio sentido, que no siempre coincide con el sentido en que se lee el verbo de su relación. El interruptor indica cómo encajan: desactivado, la relación de ArchiMate va del tipo de ficha de origen de la relación a su destino; activado, va del destino al origen. La frase bajo el interruptor describe el resultado con sus propias palabras, para que pueda comprobarlo antes de guardar.

Por ejemplo, la relación integrada **Organización *usa* Aplicación** está asignada a **Servicio** con el interruptor activado: en ArchiMate es la aplicación la que sirve a la organización, por lo que la línea se dibuja como *Aplicación sirve a Organización*: la punta de flecha del servicio apunta a la Organización. **Aplicación *soporta* Capacidad de negocio**, asignada a **Realización** con el interruptor desactivado, se dibuja como *Aplicación realiza Capacidad de negocio*.

El interruptor solo tiene sentido cuando se ha elegido una relación; al borrar la relación también se borra.

### La asignación predeterminada

Los tipos de ficha integrados están asignados así. Un subtipo que no figura se dibuja como el elemento de su tipo de ficha.

| Tipo de ficha | Elemento ArchiMate | Subtipos con elemento propio |
|---------------|--------------------|------------------------------|
| Objetivo | Objetivo | – |
| Plataforma | Agrupación | – |
| Iniciativa | Paquete de trabajo | – |
| Organización | Actor de negocio | Región → Ubicación |
| Capacidad de negocio | Capacidad | – |
| Contexto de negocio | Función de negocio | Proceso → Proceso de negocio; Cadena de valor y Recorrido del cliente → Cadena de valor; Producto de negocio → Producto; Capacidad ESG → Capacidad |
| Proceso de negocio | Proceso de negocio | – |
| Aplicación | Componente de aplicación | – |
| Interfaz | Interfaz de aplicación | – |
| Objeto de datos | Objeto de datos | – |
| Componente de TI | Nodo | Software → Software de sistema; Hardware → Dispositivo; SaaS, PaaS y Servicio → Servicio de tecnología; Modelo de IA → Artefacto |
| Categoría técnica | Agrupación | – |
| Proveedor | Actor de negocio | – |

Los tipos de relación integrados también están asignados —a Realización, Servicio, Acceso, Asignación, Agregación, Flujo, Disparo, Influencia o Asociación, cada uno con su sentido definido—, al igual que los tipos de relación de linaje (predecesor / sucesor), dibujados como Disparo del predecesor al sucesor. Abra cualquier tipo de relación para ver o cambiar su asignación. Los cambios en la asignación se registran en el registro de Seguridad y administración.

### Colores de ArchiMate {: #archimate-colours }

Dos acciones del menú **Más acciones** (el botón **⋮** al final de la barra de la pestaña **Tipos de ficha**, después de **+ Nuevo tipo**) cambian los colores de los tipos de ficha en un solo paso:

- **Aplicar colores de ArchiMate** da a cada tipo de ficha asignado a un elemento de ArchiMate el color de la capa de ese elemento: un color para los tipos de negocio, otro para los de aplicación, etc. Los tipos de ficha sin elemento conservan su color. Marque **Matizar los tipos que comparten capa** para dar a cada tipo de una capa su propio matiz, más claro u oscuro, del color de la capa, de modo que, por ejemplo, Organización y Proceso de negocio sigan siendo distinguibles.
- **Restaurar colores predeterminados** devuelve cada tipo de ficha integrado al color con el que se entregó. Los tipos de ficha personalizados conservan su color; si lo necesita, restablezca uno a mano en su panel.

Cada acción abre primero un cuadro de diálogo que lista cada tipo de ficha que cambiaría, con su color actual y el nuevo lado a lado, y no hace nada hasta que haga clic en **Aplicar a N tipos** (o **Restaurar N tipos**). Si todos los tipos ya tienen el color, el cuadro de diálogo indica que no hay nada que cambiar. Se incluyen los tipos de ficha ocultos.

Estas acciones cambian los **propios colores de los tipos de ficha**, por lo que los nuevos colores aparecen en todos los lugares donde se usa el color de un tipo —el inventario, los informes, la Vista de Dependencias en Capas y los diagramas en notación estándar— para todos los usuarios. Los colores de capa son tonos distintos y más oscuros de los mismos matices que los rellenos pálidos que usan los diagramas de ArchiMate, para que los iconos y el texto sigan siendo legibles en una página blanca; los diagramas dibujados en notación ArchiMate usan siempre los rellenos de capa propios de la biblioteca ArchiMate 4 (los colores que la biblioteca ArchiMate 4 de DrawIO da a cada capa), sean cuales sean los colores de los tipos de ficha. Cada cambio de color se registra en el registro de Seguridad y administración, y un tipo integrado concreto puede restablecerse con el botón de restablecer junto a su muestra de color.

ArchiMate® es una marca registrada de The Open Group.

## Etiquetas

Los grupos de etiquetas y etiquetas se pueden gestionar desde esta pestaña. Ver [Etiquetas](tags.es.md) para la guía completa.

## Principios EA

La pestaña **Principios EA** permite definir los principios de arquitectura que gobiernan el paisaje de TI de su organización. Estos principios sirven como barandillas estratégicas — por ejemplo, «Reutilizar antes de comprar antes de construir» o «Si compramos, compramos SaaS».

Cada principio tiene cuatro campos:

| Campo | Descripción |
|-------|-------------|
| **Título** | Un nombre conciso para el principio |
| **Enunciado** | Qué establece el principio |
| **Justificación** | Por qué este principio es importante |
| **Implicaciones** | Consecuencias prácticas de seguir el principio |

Los principios se pueden **activar** o **desactivar** individualmente mediante el interruptor en cada tarjeta.

Cada principio tiene un **número de referencia** (`P-001`, `P-002`, …), asignado al crearlo y mostrado junto a su título. Las referencias se numeran por instancia: un principio incorporado mediante la [transferencia del espacio de trabajo](workspace-transfer.md) recibe el siguiente número libre en el destino.

### Exportar e importar principios {: #principles-import }

**Exportar** (junto a **Nuevo principio**) descarga todos los principios como un archivo `.xlsx` con las columnas `reference_number`, `title`, `description`, `rationale`, `implications`, `is_active` y `sort_order`. La exportación es un archivo de importación válido, por lo que puede editar los principios en Excel y volver a cargarlos.

**Importar** carga principios de forma masiva desde un archivo `.xlsx`. Haga clic en **Descargar plantilla** para obtener un libro de partida, rellene un principio por fila y súbalo. Cada fila se asocia a un principio existente primero por su `reference_number` y después por su título (sin distinguir mayúsculas de minúsculas):

- Un principio asociado se **actualiza** con los valores que difieren; si nada difiere, la fila se **omite**. La vista previa lista cada fila actualizada con los campos que modifica.
- Cualquier otra fila **crea** un principio nuevo con la siguiente referencia libre. Una referencia que no existe en esta instancia no se reutiliza; la vista previa lo advierte.
- Una fila sin referencia cuyo título corresponde a dos principios se rechaza por ambigua: añada la referencia para indicar cuál se quiere decir.
- Una columna ausente de la hoja deja el campo sin cambios. Una celda vacía en `description`, `rationale` o `implications` borra ese texto; una celda vacía en `is_active` o `sort_order` deja el valor como está. `title` es la única columna obligatoria.
- `is_active` acepta `true` / `false` (también `yes` / `no`, `1` / `0`); `sort_order` debe ser un número entero. Los principios nuevos sin `sort_order` se añaden al final de la lista.
- Un título o una referencia que aparece dos veces en el archivo, o un cambio de nombre al título de otro principio, hace fallar esa fila.

Antes de escribir nada, obtiene una vista previa de cuántas filas se crearán, actualizarán, omitirán y fallarán, con cada error y advertencia listados por fila; nada cambia hasta que confirme. La importación requiere el permiso `admin.metamodel` y se registra en el [registro de seguridad y administración](audit-log.md).

### Importar desde el Catálogo de principios

Turbo EA incluye un **catálogo de referencia comisariado con 10 principios EA estándar del sector** para que no tenga que empezar desde una página en blanco. Abra el menú de avatar en la esquina superior derecha y seleccione **Catálogos de referencia → Catálogo de principios**. Desde ahí puede:

- Buscar y explorar los principios incluidos (título, descripción, justificación, implicaciones).
- Seleccionar varias entradas y pulsar **Importar** — los principios seleccionados aparecerán en la pestaña «Principios EA» como entradas estándar totalmente editables.
- Reimportar con seguridad: los principios que ya existen (identificados por su ID de catálogo estable) se omiten, incluso si los ha renombrado localmente. El catálogo muestra una insignia verde «Ya importado» para estas entradas.

Use el catálogo como punto de partida y luego adapte el título, el enunciado, la justificación y las implicaciones de cada principio a su organización.

### Cómo los principios influyen en los insights de IA

Cuando genera **Insights IA del portafolio** en el [Informe de portafolio](../guide/reports.md#ai-portfolio-insights), todos los principios activos se incluyen en el análisis. La IA evalúa los datos de su portafolio frente a cada principio e informa:

- Si el portafolio **se alinea** o **viola** el principio
- Puntos de datos específicos como evidencia
- Acciones correctivas recomendadas

Por ejemplo, un principio «Comprar SaaS» haría que la IA señale aplicaciones alojadas on-premise o en IaaS y sugiera prioridades de migración a la nube.

## Grafo del Metamodelo

![Grafo del Metamodelo](../assets/img/es/38_grafo_metamodelo.png)

La pestaña **Grafo del Metamodelo** muestra un diagrama SVG visual de todos los tipos de fichas y sus tipos de relación. Esta es una visualización de solo lectura que ayuda a comprender las conexiones en su metamodelo de un vistazo.

## Regulaciones de Cumplimiento { #compliance-regulations }

La pestaña **Regulaciones de Cumplimiento** gestiona los marcos regulatorios contra los que el [escáner de Cumplimiento de GRC](../guide/grc.md#compliance) ejecuta el análisis. Seis marcos vienen habilitados por defecto:

| Regulación | Alcance |
|------------|---------|
| **Ley de IA de la UE** | Requisitos para sistemas de IA / ML puestos en el mercado de la UE |
| **RGPD** | Reglamento General de Protección de Datos de la UE |
| **NIS2** | Directiva 2 de la UE sobre seguridad de redes y sistemas de información |
| **DORA** | Reglamento europeo de resiliencia operativa digital para entidades financieras |
| **SOC 2** | Criterios AICPA Service Organization Controls Trust Services |
| **ISO/IEC 27001** | Norma para sistemas de gestión de la seguridad de la información |

Para cada fila puede:

- **Habilitar / deshabilitar** la regulación con el interruptor — los marcos deshabilitados se omiten en cada análisis posterior y sus hallazgos se excluyen de los cuadros de mando. Los hallazgos existentes se conservan (no se eliminan) por si vuelve a habilitarla más tarde.
- **Editar** el título, la descripción del alcance y el contexto de prompt que se proporciona al LLM.
- **Añadir una regulación personalizada** con **+ Nueva Regulación** — por ejemplo HIPAA, políticas internas o marcos sectoriales. Las regulaciones personalizadas son de pleno derecho: aparecen en la pestaña por regulación, contribuyen a la puntuación global de cumplimiento y admiten las mismas acciones sobre hallazgos (reconocer, aceptar, promover a Riesgo).
- **Eliminar** una regulación personalizada — las regulaciones integradas no pueden eliminarse, solo deshabilitarse.

El escáner de cumplimiento y el flujo de promoción a Riesgo funcionan **incluso sin un proveedor de IA configurado** — la entrada manual de hallazgos, las transiciones de estado y la ruta de promoción a Riesgo siguen disponibles. La IA solo es necesaria cuando realmente dispara un nuevo análisis.

## Fases del ciclo de vida {: #lifecycle-phases }

La sección **Ciclo de vida** de cada ficha recorre cinco fases fijas: Planificación, Introducción, Activo, Retiro y Fin de vida. Lo que significa cada fase difiere entre organizaciones: por ejemplo, si *Retiro* todavía admite nuevos usuarios, o cuándo se considera que un componente está en *Fin de vida*. La pestaña **Fases del ciclo de vida** le permite dejarlo escrito una sola vez para todo el espacio de trabajo.

La pestaña muestra un campo de texto por fase y una fila de pestañas de idioma (primero el inglés y después cada idioma habilitado). En un espacio de trabajo nuevo, los campos vienen rellenados con una explicación predeterminada de cada fase en todos los idiomas, de modo que la ayuda está disponible desde el principio; edite cualquier texto para que refleje cómo trabaja su organización. Un idioma que se deja vacío muestra el texto en inglés. Deje una fase vacía para no mostrar ayuda en ella: vaciar las cinco fases y guardar elimina la ayuda por completo. Haga clic en **Guardar** para aplicar los textos.

Los usuarios ven la ayuda de una fase como un icono de información junto a la fase en la línea de tiempo del ciclo de vida de cada ficha, que sigue visible mientras se edita el ciclo de vida. Los textos se aplican a todos los tipos de ficha. Al guardar se deja constancia en el **Registro de seguridad y administración**.

## Editor de Disposición de Fichas { #card-layout-editor }

Para cada tipo de ficha, la sección **Diseño** en el panel del tipo controla cómo se estructura la página de detalle:

- **Orden de secciones** — Arrastre secciones (Descripción, EOL, Ciclo de Vida, Jerarquía, Etiquetas, Relaciones y secciones personalizadas) para reordenarlas
- **Visibilidad** — Oculte secciones que no sean relevantes para un tipo. La sección **Fin de vida** es la excepción a «se muestra salvo que se oculte»: por defecto se muestra solo en Aplicaciones y Componentes TI, y está oculta en todos los demás tipos, incluidos los personalizados, hasta que la active. Su interruptor decide también si el tipo participa en los informes de fin de vida — véase [Fin de vida en otros tipos de ficha](eol.md#fin-de-vida-en-otros-tipos-de-ficha)
- **Expansión predeterminada** — Elija si cada sección comienza expandida o colapsada
- **Oculto en los filtros** — En una sección personalizada, y en la sección Descripción cuando contiene campos propios, este interruptor deja los campos de la sección fuera de los bloques de filtros de los informes, del tablero PPM y del diálogo de filtros de los portales web. No se muestran por defecto, pero cualquiera puede añadirlos con **Añadir filtro** (véase [Filtrar las fichas de un informe](../guide/reports.md#add-filter)). Úselo para secciones con muchos campos por los que rara vez se filtra, como las que aporta una extensión. Solo cambia qué filas de filtro se muestran: los campos aún pueden colorear y agrupar un informe
- **Diseño de columnas** — Configure 1 o 2 columnas por sección personalizada
- **Mover campos entre secciones** — Usar la acción **mover** de un campo (junto a sus botones de editar y eliminar) para reubicarlo en otra sección, conservando su configuración

## Recursos

La pestaña **Recursos** gestiona las dos listas que se ofrecen en la pestaña **Recursos** de cada tarjeta:

- **Tipos de enlace** — la categoría de un enlace de documento (p. ej. *Documentación*, *Contrato*, *Seguridad*). Cada tipo de enlace lleva además un **icono** que se muestra junto al enlace.
- **Categorías de archivo** — la categoría asignada a un archivo adjunto subido.

Para cada lista puede:

- **Añadir una entrada** — con una clave (un identificador en minúsculas almacenado en las tarjetas, fijo tras crearse), una etiqueta visible y — para los tipos de enlace — un icono.
- **Editar** la etiqueta, el icono, el orden y las traducciones por idioma de cualquier entrada, incluidas las integradas. El orden es también el orden en que aparecen los grupos en la pestaña **Recursos** de una tarjeta.
- **Activar / desactivar** una entrada con el interruptor — las entradas desactivadas desaparecen del selector, pero se conservan los valores existentes en las tarjetas.
- **Eliminar** una entrada personalizada — las entradas integradas no se pueden eliminar, solo desactivar.

Un tipo de enlace **Contrato** integrado viene activado por defecto. Ambas listas se incluyen en la **Transferencia de espacio de trabajo**, por lo que sus personalizaciones se clonan entre instancias.
