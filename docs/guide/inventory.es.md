# Inventario

El **Inventario** es el corazón de Turbo EA. Aquí se listan todas las **fichas** (componentes) de la arquitectura empresarial: aplicaciones, procesos, capacidades de negocio, organizaciones, proveedores, interfaces y más.

![Vista del Inventario con panel de filtros](../assets/img/es/23_inventario_filtros.png)

## Estructura de la Pantalla de Inventario

### Panel de Filtros (Izquierda)

El panel lateral izquierdo permite **filtrar** las fichas por diferentes criterios:

- **Buscar** — Búsqueda de texto libre en los nombres de las tarjetas, desde la primera letra. Las mejores coincidencias aparecen primero: nombres exactos, luego los que empiezan por lo que escribió, luego aquellos donde inicia una palabra y después el resto. Todos los campos de búsqueda de Turbo EA ordenan así — la búsqueda global (**Ctrl+K** / **⌘K** — salvo dentro del texto de una decisión o de un SoAW que esté editando, donde el atajo abre el [diálogo de enlace](grc.md#decision-text-links)), cada selector de tarjetas, el registro de riesgos, las decisiones y los portales publicados — salvo que haya elegido un orden propio, que siempre prevalece. También se buscan el **alias** de la ficha y su descripción, de modo que una ficha se encuentra por el nombre que su organización usa realmente — y un alias que coincide exactamente puntúa igual que un nombre que coincide exactamente
- **Tipos** — Filtrar por uno o más tipos de ficha, agrupados por la capa de arquitectura a la que pertenece cada tipo: Estrategia y Transformación (Objetivo, Plataforma, Iniciativa), Arquitectura de Negocio (Organización, Capacidad de Negocio, Contexto de Negocio, Proceso de Negocio), Aplicación y Datos (Aplicación, Interfaz, Objeto de Datos) y Arquitectura Técnica (Componente TI, Categoría Tecnológica, Proveedor). Un tipo que su administrador sitúe en una capa propia obtiene su propio encabezado después de esas cuatro, y cualquier tipo sin capa definida aparece al final bajo **Sin categoría**
- **Subtipos** — Cuando se selecciona un tipo, permite filtrar por subtipo (por ejemplo, Aplicación → Aplicación de Negocio, Microservicio, Agente IA, Despliegue)
- **Estado de Aprobación** — Borrador, Aprobado, Roto o Rechazado
- **Origen** — El canal por el que se creó cada ficha: **Interfaz web**, **MCP** (un asistente de IA conectado a través del [servidor MCP](../admin/mcp.md)), **API** (un script o una integración), **Extensión** o **Sistema** (una tarea en segundo plano). Elija **MCP** para revisar todo lo que añadió un agente. Las fichas creadas antes de que Turbo EA registrara el canal no coinciden con ninguna opción
- **Ciclo de Vida** — Filtrar por fase del ciclo de vida: Plan, Fase de Entrada, Activo, Fase de Salida, Fin de Vida
- **Calidad de Datos** — Filtrado por banda (selección múltiple): Completo (≥80%), Parcial (40–79%), Mínimo (menos del 40%). Son las bandas del [informe de Calidad de datos](reports.md#data-quality-report): al hacer clic en un segmento de barra allí se llega aquí.
- **Huérfanas** — Solo fichas sin ninguna relación, en ningún sentido. Se evalúa en el servidor, por lo que funciona sin seleccionar un tipo de ficha.
- **Desactualizadas** — Solo fichas sin actualizar en los últimos 90 días. Ambas reflejan los mosaicos del [informe de Calidad de datos](reports.md#data-quality-report): al hacer clic en uno se llega aquí.
- **Fin de vida** — Para los tipos de ficha que realizan el seguimiento del fin de vida (Aplicaciones y Componentes de TI por defecto, véase [Fin de vida en otros tipos de ficha](../admin/eol.md#fin-de-vida-en-otros-tipos-de-ficha)), filtra por el estado de soporte que Turbo EA resuelve a partir del [enlace EOL](../admin/eol.md) de cada tarjeta: Fin de vida, Próximo, Con soporte o Desconocido. **(vacío)** lista las tarjetas sin nada registrado. La columna **Fin de vida** correspondiente muestra la fecha junto a un punto de estado, y se ordena y exporta como fecha.
- **Tipo de vínculo** — Cuando hay un único tipo de ficha jerárquico seleccionado y un administrador ha definido [tipos de vínculo](../admin/metamodel.md) para él, filtra por el tipo del vínculo de cada ficha con su ficha padre — por ejemplo las filiales *comerciales* en lugar de *ventas*. **(vacío)** lista las fichas cuyo vínculo no lleva tipo, y las fichas de primer nivel, ya que para ninguna hay nada registrado. La columna **Tipo de vínculo** correspondiente muestra el valor como una etiqueta de color y es editable en el modo de edición de la cuadrícula.
- **Etiquetas** — Filtrar por etiquetas de cualquier grupo de etiquetas
- **Partes interesadas** — Conservar las fichas en las que un rol de parte interesada lo ocupa una de las personas elegidas: una lista por rol, con las personas que ocupan ese rol en las fichas de los tipos seleccionados (todas las fichas cargadas si no hay ningún tipo seleccionado). Las selecciones dentro de un rol coinciden con cualquiera de esas personas; las selecciones en varios roles deben coincidir todas. **(vacío)** muestra las fichas en las que nadie ocupa el rol. Con un tipo de ficha seleccionado obtiene los roles de ese tipo; con varios tipos, o ninguno, obtiene todos los roles que definen esos tipos, y una selección solo muestra fichas de los tipos que tienen el rol: «sin Executive Sponsor» nunca muestra los tipos de ficha que no tienen ese rol, como tampoco lo hace una persona que sigue registrada en un rol que el tipo de su ficha ya no tiene. Cambiar la selección de tipos de ficha borra este filtro, porque cada tipo tiene sus propios roles. Una selección en un rol que no tienen los tipos de ficha mostrados —o cualquier selección cuando no se pudieron cargar los roles— sigue apareciendo como **no aplicado**, con un botón para quitarla; cambiar la selección de tipos de ficha también la borra. El filtro se guarda con una vista
- **Relaciones** — Filtrar por fichas relacionadas a través de tipos de relación
- **Atributos personalizados** — Filtrar por valores en campos personalizados (búsqueda de texto, opciones de selección)
- **Mostrar solo archivados** — Alternar para ver fichas archivadas (eliminadas temporalmente)
- **Limpiar todo** — Restablecer todos los filtros activos de una vez. Para restablecer solo un grupo, use el botón de limpiar que aparece junto al contador del grupo en cuanto hay algo seleccionado en él — limpiar **Tipos** también restablece los filtros que solo se aplican al tipo seleccionado (subtipos, tipos de enlace, fin de vida, atributos, relaciones y partes interesadas).

> **Encontrar fichas sin valor.** Los filtros de Subtipo, Ciclo de vida, Etiquetas, Partes interesadas, Relaciones y atributos personalizados de selección incluyen cada uno una opción **(vacío)**. Selecciónela para mostrar solo las fichas que *no* tienen valor en ese campo, por ejemplo todas las fichas sin ciclo de vida definido. Se puede combinar con valores normales (coincide con cualquiera) y entre varios filtros (coincide con todos).

Un **contador de filtros activos** muestra cuántos filtros están aplicados actualmente.

### Acciones de celda

Haga clic derecho en cualquier celda de la cuadrícula (pulsación larga en dispositivos táctiles) para abrir un menú contextual con acciones rápidas sobre lo que hay bajo el cursor, al estilo de ServiceNow:

- **Vista previa de la ficha** — abrir la ficha que nombra la celda en el panel lateral, sin salir de la cuadrícula; el panel deja la cuadrícula utilizable, de modo que puede seguir desplazándose, filtrando y haciendo clic en otras filas mientras está abierto, y cerrarlo con su botón de cierre; si una sección contiene cambios sin guardar, el panel pregunta antes de descartarlos cuando previsualiza otra ficha, cierra el panel o abandona la página
- **Mostrar coincidencias** — conservar solo las filas cuyo valor coincide con el de la celda pulsada
- **Excluir** — ocultar las filas cuyo valor coincide con el de la celda pulsada
- **Copiar valor** — copiar el texto de la celda al portapapeles
- **Borrar filtro de columna** — quitar el filtro de esa columna (visible solo mientras haya uno activo)

En una celda con varios valores (etiquetas, relaciones, partes interesadas, atributos de selección múltiple), el menú muestra primero los valores individuales, para filtrar por uno de ellos o por la celda completa. **Vista previa de la ficha** aparece en toda celda que nombra una ficha — la columna **Nombre** (la ficha de la propia fila), la columna **Padre** y las columnas de relaciones — y cuando la celda nombra varias, el menú las lista igual, para que elija cuál abrir. Estos filtros van a los filtros de columna de la cuadrícula y usan el texto que muestra la celda — el nombre de la persona en **Creado por**, la etiqueta de un campo de selección, la fase del ciclo de vida tal como la lee: se combinan con los filtros de la barra lateral, cuentan en el botón **Borrar filtros** de la barra de herramientas y se conservan con su vista. El mismo menú está disponible en todas las cuadrículas de Turbo EA — Decisiones, Registro de riesgos, Cumplimiento y las cuadrículas de administración. En la cuadrícula de Recursos, donde el filtrado se hace en el servidor, **Mostrar coincidencias** controla directamente los filtros de la barra lateral, por lo que acota todo el conjunto de resultados y no solo la página que está viendo. Cuando la columna tiene un filtro equivalente en el panel izquierdo — tipo de ficha, subtipo, ciclo de vida, estado de aprobación, calidad de datos, o un atributo de selección única o Sí/No —, **Mostrar coincidencias** selecciona ese valor en el panel en lugar de añadir un filtro de columna (en la calidad de datos, la banda en la que cae la puntuación), y **Borrar filtro de columna** lo borra allí. Un filtro del panel funciona igual para todas las personas que abran su vista, sea cual sea su idioma. **Excluir** en esas columnas sigue añadiendo un filtro de columna.

![Menú contextual de una celda del inventario](../assets/img/es/62_inventario_menu_contextual.png)

### Pestaña Columnas

La pestaña **Columnas** en el panel lateral le permite elegir qué columnas adicionales mostrar en la cuadrícula. Las columnas disponibles cambian dinámicamente según los tipos de tarjetas seleccionados:

- **Un solo tipo seleccionado** — Todos los campos de atributos definidos para ese tipo están disponibles, además de columnas de relaciones y metadatos
- **Varios tipos seleccionados** — Solo los campos que son **comunes a todos los tipos seleccionados** están disponibles
- **Ningún tipo seleccionado** — Están disponibles las columnas predeterminadas, de metadatos y de partes interesadas; un mensaje indica que seleccione un único tipo de tarjeta para añadir sus campos y relaciones

Las columnas se agrupan en cinco categorías:

| Categoría | Descripción |
|-----------|-------------|
| **Columnas predeterminadas** | Columnas siempre visibles: Tipo, Nombre, Ruta, Descripción, Subtipo, Ciclo de vida, Estado de aprobación, Calidad de datos. Desmárquelas para ocultarlas de la cuadrícula — útil para ajustar una vista guardada solo a las columnas que realmente utiliza. |
| **Metadatos** | Creado, Modificado, Creado por, Modificado por, Creado mediante, Modificado mediante. **Modificado** es cuándo cambió por última vez el contenido de la ficha — por una persona o una integración, nunca por un recálculo del sistema — de modo que puede filtrar por esa fecha para encontrar fichas pendientes de revisión por su responsable. **Creado mediante** y **Modificado mediante** muestran el canal de la creación y del último cambio: una insignia para MCP, API, Extensión y Sistema, y el texto simple *Interfaz web* para la interfaz web. Una celda queda vacía solo para un cambio realizado antes de que se registrara el canal. |
| **Atributos** | Campos personalizados definidos en el metamodelo (texto, número, coste, fecha, selección, etc.) |
| **Relaciones** | Una columna por relación, con el nombre de su verbo y del tipo de tarjeta relacionado; por ejemplo, *utiliza Componente TI* o *es apoyado por Aplicación*. Cuando dos tipos de relación conectan los mismos tipos de tarjeta, cada uno tiene su propia columna, y un tipo de relación entre tarjetas del mismo tipo (una Aplicación que *envía datos a* otra) tiene una columna para cada dirección. Busque en la lista por el verbo o por el tipo de tarjeta. |
| **Partes interesadas** | Una columna por cada rol de parte interesada (p. ej. *Partes interesadas: Responsible*), mostrando los usuarios asignados como chips. Con un tipo de tarjeta seleccionado son los roles de ese tipo; con varios tipos seleccionados, o ninguno, hay una columna por cada rol que define alguno de esos tipos, y la descripción emergente de su encabezado nombra los tipos de tarjeta que lo tienen. Una tarjeta cuyo tipo no tiene ese rol muestra una celda vacía que no se puede editar. En el modo de edición de cuadrícula, haga doble clic en una celda para asignar o quitar usuarios de ese rol directamente desde la cuadrícula (requiere el permiso de gestión de partes interesadas). Las columnas para varios tipos nunca se activan por defecto; una columna de partes interesadas que marque se recuerda entre selecciones de tipos, como cualquier otra elección de columnas. |

La columna **Padre** muestra solo la tarjeta situada directamente encima, mientras que **Ruta** muestra la cadena completa. En el modo de edición de la cuadrícula, haga doble clic en una celda Padre para mover la tarjeta, o vacíe el campo para llevarla al nivel superior. La columna solo es editable cuando la cuadrícula está filtrada a un único tipo de tarjeta que admite jerarquía. Si un movimiento se rechaza — porque crearía un bucle, chocaría con una tarjeta del mismo nombre bajo el destino o superaría la profundidad máxima —, el motivo aparece en la parte inferior de la pantalla y la celda se revierte.

La columna **Ruta** muestra la jerarquía de la ficha (p. ej. «América del Norte / Ventas / Ventas internas») sin incluir el nombre de la propia ficha, para que pueda ver Nombre y Ruta a la vez.

La columna **Logotipo** muestra el logotipo propio de la ficha, o su icono de tipo cuando no se ha definido ninguno, de modo que un paisaje puede recorrerse por la marca del producto en lugar de por el nombre. Solo se ofrece para los tipos de ficha que permiten logotipos (de fábrica, Aplicación y Componente de TI), está desactivada de forma predeterminada y hace las filas más altas mientras está visible, para que las marcas se distingan. Si puede editar la ficha, pase el ratón sobre su celda de logotipo y haga clic para subir, sustituir, elegir un icono de marca o eliminar el logotipo sin salir de la cuadrícula — el mismo menú que en la página de la ficha. Los logotipos quedan deliberadamente fuera del rellenado hacia abajo y de la edición masiva: una marca por ficha, definida a propósito.

La columna **Alias** muestra el otro nombre de la ficha — el interno con el que su organización la designa. Está desactivada de forma predeterminada, porque la mayoría de los paisajes no tienen ninguno: actívela en la pestaña **Columnas**. Se edita en la propia celda en modo de edición de la cuadrícula y se rellena hacia abajo como cualquier otra columna de texto, y viaja con la exportación e importación de Excel, de modo que una lista de alias puede cargarse de una pasada.

Cada categoría tiene una casilla **Seleccionar todo** para activar o desactivar rápidamente todas las columnas de ese grupo. Un campo de búsqueda en la parte superior permite encontrar columnas específicas por nombre. La insignia en cada encabezado de sección muestra cuántas columnas de ese grupo están actualmente visibles.

Cuando se selecciona un tipo de tarjeta por primera vez, **todas las columnas de atributos, relaciones y partes interesadas se activan por defecto**. Luego puede desmarcar las columnas que no necesite. Un botón **Restablecer** en la parte inferior de la pestaña «Columnas» restaura la selección de columnas predeterminada.

Un **punto indicador de cambio** aparece en el encabezado de la pestaña «Columnas» cuando la selección de columnas difiere de los valores predeterminados. El mismo indicador aparece en la pestaña **Filtros** cuando hay filtros activos, lo que facilita ver de un vistazo qué configuraciones han sido modificadas.

Su selección de columnas, el **diseño de columnas** (orden de izquierda a derecha, anchos y columnas fijadas), los filtros activos y el orden de clasificación se **guardan automáticamente** en su navegador. Al volver a la página de inventario, se restaura su configuración anterior. Las vistas guardadas (marcadores) también conservan este diseño completo, de modo que al cambiar entre vistas se restauran exactamente las columnas que había configurado, y en la misma disposición, lo que importa al compartir una vista organizada con las partes interesadas.

Los **anchos de columna** se recuerdan por columna. Arrastre el borde derecho de un encabezado para ensanchar o estrechar una columna, o haga doble clic en ese borde para ajustarla a su contenido; el ancho se mantiene al cambiar de tipo de ficha, mostrar u ocultar columnas, activar el modo de edición de la cuadrícula, reordenar o fijar columnas, y cuando vuelva más tarde. Una vista guardada almacena solo los anchos que su autor cambió respecto al ancho predeterminado de una columna: al abrirla se aplican esos y las demás columnas conservan su propio ancho. Una vista guardada con una versión anterior enumera el ancho de cada columna; al abrirla solo se aplican los que difieren del ancho predeterminado de una columna. **Restablecer** → **Restablecer anchos** en la pestaña **Columnas** (disponible en cuanto haya dimensionado una columna) devuelve todas las columnas a su ancho predeterminado.

### Tabla Principal

El inventario utiliza una tabla de datos **AG Grid** con funciones avanzadas:

| Columna | Descripción |
|---------|-------------|
| **Tipo** | Tipo de ficha con icono de color |
| **Nombre** | Nombre del componente (haga clic para abrir el detalle de la ficha) |
| **Logotipo** | El logotipo propio de la ficha, o su icono de tipo cuando no tiene ninguno. Desactivada de forma predeterminada — actívela en la pestaña Columnas; haga clic en una celda para cambiarlo |
| **Alias** | El otro nombre de la ficha. Desactivada de forma predeterminada — actívela en la pestaña Columnas; se tiene en cuenta en todos los cuadros de búsqueda |
| **Descripción** | Descripción breve — una dirección web incluida es un enlace clicable |
| **Ciclo de Vida** | Estado actual del ciclo de vida |
| **Estado de Aprobación** | Insignia de estado de revisión |
| **Calidad de Datos** | Porcentaje de completitud con anillo visual |
| **Relaciones** | Una columna por relación, encabezada por su verbo y el tipo de tarjeta relacionado (p. ej. *utiliza Componente TI*): los nombres de las tarjetas vinculadas mediante esa relación, en orden alfabético, con un popover interactivo para añadir o quitar relaciones de ese tipo; las tarjetas ya vinculadas se ocultan de su selector, salvo en un tipo jerárquico, donde el selector muestra toda la jerarquía como un árbol indentado y deja esas tarjetas en gris en su sitio. La celda, así como los filtros de relación y sus recuentos, muestran solo las relaciones vigentes hoy según sus propias [fechas de ciclo de vida](card-details.md#when-a-relation-applies); la ventana emergente lista todas las relaciones de la celda, con una etiqueta como *Planificada · desde …* o *Finalizada el …* en la que no está vigente, de modo que una relación simplemente finalizada no se vuelva a añadir. Cuando el tipo de relación sigue el ciclo de vida, cada relación de la ventana emergente lleva además el reloj que establece o edita sus [fechas](card-details.md#when-a-relation-applies). Las vistas guardadas y los diseños de columnas anteriores a la división de las columnas de relación por relación se abren con las nuevas columnas en lugar de la antigua |

**Funciones de la tabla:**

- **Ordenamiento** — Haga clic en cualquier encabezado de columna para ordenar de forma ascendente/descendente. Una columna se ordena por el texto que muestra; **Ciclo de vida** se ordena por el orden de las fases (Planificación, Introducción, Activo, Retiro, Fin de vida)
- **Filtros de columna** — Cada encabezado de columna tiene un filtro, que coincide con el texto que muestra la celda — nombres y etiquetas, nunca códigos internos — en todas las columnas, de modo que escribir el nombre de una persona en **Creado por** encuentra las fichas que ha creado. **Calidad de datos** y las columnas de porcentaje filtran como números, según la cifra mostrada. Un filtro de columna coincide con el texto en su idioma de visualización, así que uno guardado en una vista compartida se aplica tal como se escribió: quien use otro idioma quizá deba reescribirlo, mientras que los filtros del panel izquierdo funcionan en todos los idiomas
- **Edición en línea** — En modo de edición en cuadrícula, edite los valores de los campos directamente en la tabla
- **Rellenar una columna** — En modo de edición en cuadrícula, haga clic en una celda y arrastre el pequeño cuadrado de su esquina hacia arriba o hacia abajo para copiar ese valor en todas las filas recorridas. Antes de guardar nada, una confirmación indica la columna, el valor y cuántas filas; si el servidor rechaza una fila, se muestra con el motivo y un enlace, y las filas que sí se guardaron permanecen. El gesto funciona con el dedo igual que con el ratón, y también con el teclado: enfoque el cuadrado, extienda con las flechas y confirme con Intro. Solo se rellenan las filas visibles tras sus filtros y su orden (una fila cuya celda no se puede editar, como una columna de partes interesadas en una tarjeta cuyo tipo no tiene ese rol, se omite y no se cuenta), y la columna Nombre queda excluida a propósito para que dos tarjetas no acaben compartiendo nombre.
- **Selección múltiple** — Seleccione múltiples filas para operaciones masivas
- **Vista jerárquica** — Las relaciones padre/hijo se muestran como rutas de navegación
- **Configuración de columnas** — Mostrar, ocultar y reordenar columnas
- **Ver el texto completo** — Cuando una columna es demasiado estrecha para un nombre, ruta, alias, descripción u otro valor de texto, pase el cursor sobre la celda para ver todo su contenido en una información sobre herramientas. Ensanche la columna si lo necesita en pantalla: su ancho se recuerda (véase arriba)
- **Fijar una columna** — Pase el ratón sobre el encabezado de una columna y haga clic en el icono de chincheta para fijar esa columna en el borde izquierdo (el derecho en árabe), de modo que permanezca visible al desplazarse lateralmente. Haga clic de nuevo en la chincheta para liberarla. Cada columna lleva también esa chincheta en la pestaña **Columnas** del panel de filtros, así que puede fijar una columna sin buscar su encabezado. Las columnas fijadas se recuerdan por tabla, y el mismo control está disponible en todas las tablas de datos de Turbo EA (Registro de riesgos, Decisiones, Hallazgos de cumplimiento, Usuarios, Recursos, Registro de auditoría, Gestión de riesgos de PPM). Los anchos de columna recordados, **Restablecer** → **Restablecer anchos** y el texto completo al pasar el cursor funcionan igual en todas las tablas de datos.
- **Reordenar columnas** — Arrastre el encabezado de una columna para moverla, o abra la sección **Orden de columnas** en la parte superior de la pestaña **Columnas** y arrastre una fila por su asa. Esa lista *es* el orden de la tabla, así que ambos coinciden siempre, y las columnas fijadas se agrupan al principio porque siempre se muestran al inicio: libere allí la chincheta de una columna si desea sacarla de ese grupo. El asa también funciona con el teclado (Espacio para tomar una columna, flechas para moverla, Espacio para soltarla) y de forma táctil, así que el orden se puede cambiar en un teléfono. Su orden de columnas se recuerda por tabla, en todas las tablas de datos de Turbo EA.

### Barra de Herramientas

- **Edición en Cuadrícula** — Alternar el modo de edición en línea para editar múltiples fichas en la tabla
- **Exportar** — Descargar datos como archivo Excel (.xlsx)
- **Importar** — Carga masiva de datos desde archivos Excel
- **+ Crear** — Crear una nueva ficha

![Diálogo de Creación de Ficha](../assets/img/es/22_crear_ficha.png)

## Cómo Crear una Nueva Ficha

1. Haga clic en el botón **+ Crear** (azul, esquina superior derecha)
2. En el diálogo que aparece:
   - Seleccione el **Tipo** de ficha (Aplicación, Proceso, Objetivo, etc.)
   - Ingrese el **Nombre** del componente
   - Opcionalmente, agregue una **Descripción**
3. Opcionalmente, haga clic en **Sugerir con IA** para generar una descripción automáticamente (consulte [Sugerencias de Descripción con IA](#ai-description-suggestions) a continuación)
4. Haga clic en **CREAR**

## Edición masiva { #mass-edit }

Marque dos o más filas con las casillas de la primera columna y haga clic en **Edición masiva** en la barra de selección. El cuadro de diálogo aplica un único cambio a todas las tarjetas seleccionadas.

La lista desplegable **Campo** agrupa lo que se puede modificar:

- **General** — estado de aprobación, subtipo, etiquetas y padre
- **Atributos** — cualquier campo editable definido para el tipo de tarjeta seleccionado
- **Relaciones** — una entrada por tipo de relación y dirección (por ejemplo *se ejecuta en → Componente de TI*)

![Diálogo Edición masiva](../assets/img/es/98_inventario_edicion_masiva.png)

Las etiquetas, las relaciones y el padre ofrecen un conmutador **añadir / quitar**, de modo que amplíe o reduzca los valores existentes en lugar de sustituirlos.

Cuando elige **Añadir vínculo** para un tipo de relación con detalles — el sentido del flujo entre dos aplicaciones, cómo usa una organización una aplicación, los indicadores de crear / leer / actualizar / eliminar de un objeto de datos —, el diálogo muestra también esos campos. Lo que establezca se guarda en cada vínculo añadido. Las fichas ya vinculadas a un destino elegido también reciben los detalles, así que volver a usar **Añadir vínculo** es la manera de actualizar los detalles de los vínculos existentes; un detalle que deje vacío no se modifica.

El control de valor se adapta al tipo de campo: un campo de selección múltiple muestra sus opciones con casillas, un campo de sí/no una lista Sí / No y un campo de fecha un selector de fecha. Si deja el valor vacío —**Ninguno** en un campo de sí/no—, el campo se borra en todas las tarjetas seleccionadas. Los campos calculados por una fórmula, y los campos de coste que no tiene permiso para ver, no se ofrecen.

Establecer el estado de aprobación en **Aprobado** aplica las mismas comprobaciones que aprobar una sola ficha (consulte [Qué puede bloquear la aprobación](card-details.md#what-can-block-approval)). Las fichas que las cumplen se aprueban. Para cada ficha que no las cumple, el diálogo permanece abierto y enumera lo que la bloqueó: relaciones que faltan, grupos de etiquetas que faltan, campos obligatorios o atributos integrados obligatorios vacíos, roles de partes interesadas obligatorios que nadie ostenta, o una puntuación de calidad de datos inferior al mínimo del tipo de ficha.

### Reestructurar la jerarquía { #mass-edit-parent }

El campo **Padre** aparece cuando ha filtrado la cuadrícula a un único tipo de tarjeta que admite jerarquía. Una tarjeta tiene exactamente un padre, así que este único campo cubre ambos sentidos de una reestructuración:

- **Establecer padre** — elija una tarjeta del mismo tipo; todas las tarjetas seleccionadas se mueven debajo de ella. Así se convierten muchas tarjetas en hijas de un mismo padre.
- **Quitar padre** — todas las tarjetas seleccionadas vuelven al nivel superior.

Las tarjetas se mueven de una en una, por lo que un movimiento no permitido solo bloquea esa tarjeta. El cuadro de diálogo permanece abierto e indica qué tarjetas se bloquearon y por qué. Los motivos habituales son:

- Ya existe una tarjeta con el mismo nombre bajo el padre de destino.
- El padre elegido es descendiente de una de las tarjetas que se mueven, lo que crearía un bucle.
- El movimiento llevaría una capacidad de negocio más allá del máximo de cinco niveles.

Una tarjeta arrastra consigo a sus hijas al moverse, y las tarjetas aprobadas vuelven a **Roto** para que el cambio se revise de nuevo.

## Agrupar el inventario { #group-by }

Haga clic en **Agrupar por** en la barra de herramientas (junto al recuento de elementos) para organizar la cuadrícula en grupos plegables. La fase del ciclo de vida y el estado de aprobación están siempre disponibles; al filtrar la cuadrícula a un único tipo de tarjeta se añaden su subtipo y todos sus atributos de selección única.

![Inventario agrupado por modelo TIME](../assets/img/es/98a_inventario_agrupacion.png)

- Las tarjetas sin valor en el campo elegido se agrupan en **Sin definir**, al principio de la lista: el punto de partida natural para clasificar tarjetas pendientes.
- Haga clic en la cabecera de un grupo para plegarlo o desplegarlo. La cabecera muestra el número de tarjetas del grupo.
- Al desplazarse por un grupo largo, su cabecera permanece fijada justo debajo de las cabeceras de columna, de modo que siempre sabe qué grupo está leyendo; la cabecera del grupo siguiente la desplaza al llegar. Es la cabecera completa, casilla incluida, de modo que puede seleccionar un grupo largo sin volver a su principio.
- La casilla de la cabecera selecciona todas las tarjetas del grupo: para reclasificar un lote, despliegue **Sin definir**, marque la cabecera y establezca el valor con la [Edición masiva](#mass-edit). Deliberadamente no hay arrastrar y soltar: seleccionar y establecer funciona igual en escritorio, tableta y móvil.
- La ordenación se aplica dentro de cada grupo; la agrupación se conserva al recargar, se guarda en las vistas guardadas y puede compartirse mediante el parámetro de URL `group_by`.

### Sangrar los hijos bajo sus padres { #group-by-parents }

Marque **Padre** en la parte superior del menú **Agrupar por** para mostrar las fichas como un árbol: primero cada padre y debajo, sangrados, sus hijos. Funciona por sí sola (toda la cuadrícula se convierte en un único árbol) o sobre cualquier agrupación (cada grupo se convierte en su propio árbol). El menú permanece abierto al marcarla, de modo que puede elegir una agrupación justo después.

![Inventario con los hijos sangrados bajo sus padres](../assets/img/es/98c_inventario_agrupacion_padres.png)

- Una ficha nunca sale de su propio grupo. Un hijo cuyo padre está en otro grupo, oculto por un filtro de columna o sin cargar inicia su propia rama, con sus ancestros ausentes mostrados en gris antes de su nombre (por ejemplo, *SAP S/4HANA / SAP FI /* antes del nombre del módulo). Por ello, los recuentos de los grupos, la casilla del encabezado y la edición masiva siempre coinciden con lo que contiene el grupo.
- Haga clic en el chevrón antes del nombre de un padre para ocultar o mostrar su rama. Un padre contraído sigue contando sus fichas ocultas en el número de elementos y en el encabezado del grupo. Las ramas que contrae con el chevrón no se recuerdan, y cambiar un filtro de columna las vuelve a abrir todas; al borrar el último filtro de columna se vuelve al nivel que eligió con el selector.
- Mientras la capa de padres está activada, un par **−** / **+** junto al botón Agrupar por cierra o abre todo el árbol un nivel cada vez. El nivel elegido se recuerda entre recargas, se guarda en las vistas guardadas y se puede compartir con `group_tree_level=<n>`; el nivel mostrado también sigue lo que abre y cierra a mano.
- La ordenación se aplica entre hermanos: se ordenan los padres y, debajo de cada uno, sus hijos.
- La opción solo se ofrece cuando un tipo de ficha en pantalla tiene jerarquía. Se recuerda entre recargas, se guarda en las vistas guardadas y se puede compartir con el parámetro de URL `group_tree=1`.
- **Exportar** sigue el orden del árbol y omite las fichas de las ramas contraídas, igual que hace con los grupos contraídos.

## Sugerencias de Descripción con IA { #ai-description-suggestions }

Turbo EA puede usar **IA para generar una descripción** para cualquier ficha. Esto funciona tanto en el diálogo de creación de fichas como en las páginas de detalle de fichas existentes.

**Cómo funciona:**

1. Ingrese un nombre de ficha y seleccione un tipo
2. Haga clic en el **icono de destello** en el encabezado de la ficha, o en el botón **Sugerir con IA** en el diálogo de creación
3. El sistema realiza una **búsqueda web** del nombre del elemento (usando contexto según el tipo — por ejemplo, «SAP S/4HANA software application»), y luego envía los resultados a un **LLM** para generar una descripción concisa y factual
4. Aparece un panel de sugerencias con:
   - **Descripción editable** — revise y modifique el texto antes de aplicarlo
   - **Puntuación de confianza** — indica qué tan segura está la IA (Alta / Media / Baja)
   - **Enlaces a fuentes** — las páginas web de las que se extrajo la descripción
   - **Nombre del modelo** — qué LLM generó la sugerencia
5. Haga clic en **Aplicar descripción** para guardar, o **Ignorar** para descartar

**Características principales:**

- **Consciente del tipo**: La IA entiende el contexto del tipo de ficha. Una búsqueda de «Aplicación» agrega «software application», una búsqueda de «Proveedor» agrega «technology vendor», etc.
- **Privacidad primero**: Cuando se utiliza Ollama, el LLM se ejecuta localmente — sus datos nunca salen de su infraestructura. También se admiten proveedores comerciales (OpenAI, Google Gemini, Anthropic Claude, etc.)
- **Controlado por administradores**: Las sugerencias de IA deben ser habilitadas por un administrador en [Configuración > Sugerencias de IA](../admin/ai.es.md). Los administradores eligen qué tipos de fichas muestran el botón de sugerencia, configuran el proveedor de LLM y seleccionan el proveedor de búsqueda web
- **Basado en permisos**: Solo los usuarios con el permiso `ai.suggest` pueden usar esta función (habilitado por defecto para los roles Admin, BPM Admin y Miembro)

## Vistas Guardadas (Marcadores)

Puede guardar su configuración actual de filtros, columnas y ordenamiento como una **vista con nombre** para reutilizarla rápidamente.

### Crear una Vista Guardada

1. Configure el inventario con los filtros, columnas y ordenamiento deseados
2. Haga clic en el icono de **marcador** en el panel de filtros
3. Ingrese un **nombre** para la vista
4. Elija la **visibilidad**:
   - **Privada** — Solo usted puede verla
   - **Compartida** — Visible para usuarios específicos (con permisos de edición opcionales)
   - **Pública** — Visible para todos los usuarios

### Usar Vistas Guardadas

Las vistas guardadas aparecen en el panel lateral de filtros. Haga clic en cualquier vista para aplicar su configuración instantáneamente. Las vistas se organizan en:

- **Mis Vistas** — Vistas que usted creó
- **Compartidas conmigo** — Vistas que otros compartieron con usted
- **Vistas Públicas** — Vistas disponibles para todos

### Vistas de consulta { #query-views }
<a id="mcp-views"></a>

Una **vista de consulta** es una vista guardada cuyos filtros son una **consulta de varios saltos** — una cadena de relaciones con condiciones en cada paso, como *Organizaciones que usan una Aplicación activa afectada por una Iniciativa con estado On Track*. Varias consultas de este tipo pueden apilarse en una vista y combinarse con **Y** y **O** (véase más abajo). La vista guarda la consulta, no sus resultados: se vuelve a ejecutar cada vez que se abre la vista, de modo que la lista siempre refleja el panorama actual.

![Una vista de consulta en el inventario](../assets/img/es/98d_inventario_vista_mcp.png)

**Crear una vista de consulta.** En la pestaña **Vistas** de la barra lateral de filtros, haga clic en **Nueva vista de consulta** junto a *Guardar actual* (se muestra a quien pueda gestionar vistas). Si hay algún filtro activo, incluido el tipo de ficha seleccionado, una confirmación pregunta antes de borrarlos; **Cancelar** en el borrador los restaura. La tira sobre la cuadrícula se abre como un generador de consultas:

1. Haga clic en la pastilla inicial (*Elegir un tipo*) y elija el tipo de ficha del que parte la consulta, es decir, el que lista.
2. Haga clic en **+ relación** después de la última ficha para añadir un salto. El menú lista cada verbo de relación con el tipo de ficha al que lleva; una relación entre fichas del mismo tipo se ofrece en ambos sentidos. Cada línea de consulta es una única cadena de hasta tres saltos.
3. Haga clic en **+ condición** bajo cualquier ficha para acotarla: **Ciclo de vida**, **Subtipos**, **Estado de aprobación**, **Calidad de datos** (*Completo*, *Parcial* o *Mínimo*, las mismas bandas que el filtro de la barra lateral), **Fin de vida** (véase más abajo), **Etiquetas**, **Fichas concretas**, o un campo de selección o de sí/no de ese tipo de ficha. Con las etiquetas, una ficha coincide si tiene cualquiera de las etiquetas elegidas de un grupo, y debe coincidir con cada grupo que añada; solo se ofrecen los grupos de etiquetas que se aplican a ese tipo de ficha. **Fichas concretas** abre el selector de fichas de ese tipo, y el paso solo coincide entonces con las fichas elegidas; en un tipo de ficha jerárquico, un interruptor **Incluir subfichas** hace coincidir también las fichas que cuelgan de cada selección. Una ficha elegida que usted no puede ver aparece como *(ficha oculta)*.
4. Haga clic en **Guardar**. Se abre el diálogo habitual de guardar vista para el nombre, la visibilidad, el uso compartido y el ajuste OData. **Cancelar** descarta la consulta.

![Creación de una vista de consulta](../assets/img/es/98e_inventario_editor_consulta.png)

Mientras construye, la cuadrícula se filtra en directo y el contador de la barra de herramientas muestra cuántas fichas coinciden, de modo que ve el efecto de cada salto y condición antes de guardar.

**Filtrar por fin de vida.** La condición **Fin de vida** se ofrece en un tipo de ficha que registra el fin de vida — por defecto Aplicación y Componente de TI; sigue la sección Fin de vida del tipo en el metamodelo. Sus valores son **Fin de vida**, **Próximo a EOL**, **Con soporte**, **Desconocido** y *(vacío)* para las fichas sin datos de fin de vida. El estado es el que muestra la columna **Fin de vida** del inventario: procede del producto de endoflife.date vinculado o de un producto EOL personalizado, o de una fecha de fin de vida introducida a mano, y es independiente de la fase del ciclo de vida de la ficha. La condición funciona en la ficha de partida y en cualquier paso de relación, tanto en líneas Y como en líneas O — por ejemplo, *Aplicaciones que usan un Componente de TI en fin de vida*. Mientras una consulta filtra por ella en la ficha de partida, la cuadrícula muestra la columna Fin de vida para que vea por qué coincide cada ficha; las columnas que eligió no cambian. Si no se puede acceder a endoflife.date y no hay nada en caché, las fichas vinculadas se leen como *Desconocido*, igual que en la columna Fin de vida.

La condición requiere el permiso para ver los datos de fin de vida (**Ver datos de EOL**, `eol.view`). Sin él, la condición no se ofrece, y abrir, previsualizar o guardar una vista que la use se rechaza con *Esta vista filtra por el estado de fin de vida, que su rol no puede ver.*

**Filtrar por un coste.** Una condición sobre un campo de coste solo cuenta para las personas cuyo rol puede ver los costes de ese tipo de ficha. Para los demás no restringe nada, y el resto de la consulta se sigue aplicando.

**Cambiar saltos y condiciones.** Haga clic en la pastilla de verbo de un salto para abrir su menú: **no tiene** convierte el salto en el requisito de que la ficha **no** tenga ninguna relación así, y **Quitar este salto** lo elimina junto con todos los saltos posteriores. Haga clic en una pastilla de condición para cambiar sus valores, o en su **×** para quitarla.

**Combinar consultas con Y y O.** Una vista puede contener varias líneas de consulta apiladas. Cada línea es una consulta completa — ficha inicial, relaciones y condiciones — construida exactamente como la consulta única anterior. Las líneas se agrupan:

- **Y** añade una línea al mismo grupo: una ficha solo se lista cuando cumple **todas** las líneas del grupo. Una línea Y parte del mismo tipo de ficha que su grupo, mostrado como una pastilla fija, y la primera línea del grupo no puede cambiar su tipo de ficha mientras tenga líneas Y.
- **O** inicia un grupo nuevo bajo un separador **O**: sus resultados se **añaden** a la lista. Un grupo nuevo puede partir de otro tipo de ficha, de modo que una vista puede listar, por ejemplo, Aplicaciones y Organizaciones juntas. Cuando una vista lista varios tipos de ficha, la cuadrícula muestra las columnas que esos tipos tienen en común.

En modo de edición, un **más** rodeado por un círculo bajo cada grupo pregunta **Y** u **O**: Y añade una línea a ese grupo, O abre un grupo nuevo a continuación. La **×** al final de una línea la quita; se muestra cuando la vista tiene más de una línea.

Por ejemplo, la vista de demostración *Active apps on aging tech, and the organizations using apps* tiene un grupo de Aplicación de dos líneas — una Aplicación activa que usa un Componente de TI en retirada o al final de su vida, **Y** una Aplicación afectada por una Iniciativa — **O** una Organización que usa una Aplicación. La lista muestra las Aplicaciones que cumplen ambas líneas, junto con cada Organización que usa una Aplicación.

![Combinar consultas con Y y O](../assets/img/es/98f_inventario_consultas_combinadas.png)

Una vista contiene como máximo **seis** líneas de consulta, **doce** relaciones entre todas sus líneas y **tres** relaciones de profundidad en cada línea. Las líneas de un grupo Y solo coinciden en su ficha inicial: el Componente de TI de una línea y la Iniciativa de la otra pueden ser fichas distintas. Dos requisitos sobre la **misma** ficha en mitad de una línea — por ejemplo, que el mismo Componente de TI lo ofrezca un Proveedor **y** pertenezca a una Categoría tecnológica — no pueden construirse en el generador de consultas; un asistente de IA puede escribir una consulta así mediante el [servidor MCP](../admin/mcp.md#multi-hop-card-queries), y la tira la muestra entonces.

**Editar una vista de consulta guardada.** Cuando hay una vista de consulta abierta, la tira muestra su ruta: los tipos de ficha como pastillas, unidos por el verbo de relación que enlaza cada paso (por ejemplo *Organización → usa Aplicación → es afectada por Iniciativa*), con las condiciones de cada ficha debajo. Una vista con varias líneas muestra la misma pila, con sus marcas Y y sus separadores O, sin los controles de edición. Si es el propietario de la vista o tiene derechos de edición sobre ella, un **lápiz** en la tira la cambia al mismo generador; **Guardar** actualiza la vista. El botón **×** (*Salir de esta vista*) vuelve al inventario normal. **Guardar vista actual** mientras hay una vista de consulta abierta guarda una nueva vista de consulta con la misma consulta.

**Plegar la franja.** La flecha al inicio de la franja pliega las líneas de la consulta en su fila de título, que entonces muestra solo el nombre de la vista y cuántas líneas tiene, dejando más espacio a la cuadrícula; vuelva a hacer clic para desplegarlas. El inventario recuerda su elección para la siguiente vista que abra. Una vista con muchas líneas las mantiene, en la franja o en el constructor, en un área de altura limitada que se desplaza por sí sola, de modo que la cuadrícula inferior conserva siempre su espacio y el lápiz, **×**, **Guardar** y **Cancelar** siguen al alcance.

#### Ver las fichas detrás de una coincidencia { #query-view-matches }

Una vista de consulta solo lista la primera ficha de su consulta. Para ver qué fichas más adelante en la cadena hicieron coincidir una fila, haga clic en su tipo de ficha en la ruta de la consulta. En *Organizaciones que usan una Aplicación que usa un Componente de TI al final de su vida o cerca de él*, haga clic en **Aplicación** y una columna lista, para cada Organización, las Aplicaciones por las que coincide; haga clic en **Componente de TI** y otra columna lista los Componentes de TI que cumplen. Vuelva a hacer clic en el tipo de ficha para quitar su columna.

![Una vista de consulta con sus columnas de coincidencias](../assets/img/es/98g_inventario_coincidencias_consulta.png)

- **Cómo se ve un interruptor.** Un tipo de ficha en el que se puede hacer clic muestra un puntero y la información emergente *Mostrarlas en una columna*. Una vez activada su columna, la pastilla se rellena con el color del tipo de ficha y lleva un pequeño icono de columna; su información emergente dice *Ocultar la columna*.
- **Qué tipos de ficha son interruptores.** Todos los tipos de ficha después del primero de su línea. El primer tipo de ficha de una línea no lo es, porque sus fichas son las filas, ni tampoco un tipo de ficha detrás de **no tiene**, que representa una relación ausente. En una vista con varias líneas, los tipos de ficha de cada línea son interruptores; con **O**, una fila muestra fichas solo para las líneas que cumple. Los interruptores no están disponibles mientras edita la consulta, y las columnas se ocultan hasta que guarde o cancele.
- **Dónde aparece la columna.** Justo después de **Nombre**, titulada con el tipo de ficha y *coincidentes* — por ejemplo *Aplicación · coincidentes* — para que no se confunda con una columna de relación como *utiliza Aplicación*, que lista todas las Aplicaciones relacionadas de esa forma. Cuando dos pasos tienen el mismo tipo de ficha, los títulos se numeran. Pase el ratón sobre el título para ver la ruta que sigue la columna.
- **Qué muestra una celda.** Los nombres de las fichas coincidentes, separados por punto y coma; pase el ratón sobre la celda para ver la lista completa. Una celda lista como máximo **100** nombres; una lista más larga termina en *…* y su información emergente indica que se muestran las 100 primeras. Puede ordenar y filtrar la columna como una columna de texto, y **Exportar vista actual** la incluye.
- **Todas las fichas de la cadena, no cuál lleva a cuál.** Una fila lista todas las fichas coincidentes en ese paso: todas las Aplicaciones que cumplen de la Organización y todos los Componentes de TI que cumplen de esas Aplicaciones. No muestra qué Componente de TI pertenece a qué Aplicación. Para listar los propios Componentes de TI, uno por fila, escriba en su lugar la consulta partiendo de Componente de TI.
- **Guardadas con la vista.** Las columnas que active se guardan con la vista (el **lápiz** en la lista de vistas y luego **Actualizar**), de modo que vuelven a estar al abrirla de nuevo. Editar la consulta conserva una columna mientras su paso siga existiendo, y la quita cuando elimina ese paso o cambia su tipo de ficha.

Solo ve las fichas que tiene permiso para ver: una ficha oculta para usted nunca se nombra en una celda, y una fila que solo coincide a través de fichas ocultas no se lista.

La vista de demostración *Organizations on applications with components at or near end of life* se abre con ambas columnas activadas.

**Vistas creadas por un asistente de IA.** Un asistente conectado mediante el [servidor MCP](../admin/mcp.md) también puede crear vistas de consulta. Una vista así muestra una pastilla **MCP** y la nota *Creada mediante MCP* en su tira, y una insignia de robot en la lista de vistas; se edita como cualquier otra vista de consulta. En la lista de vistas, cada vista de consulta lleva una pequeña insignia de vista de consulta (un cubo; la insignia de robot cuando la creó un asistente) y su ruta compacta (*Organización › usa Aplicación › es afectada por Iniciativa*) como segunda línea; una vista apilada se lee *… Y … O …*. Cuando la vista tiene condiciones, su número sigue a la ruta (*… › es afectada por Iniciativa · 2 condiciones*).

**Abrir una vista mediante enlace.** Cuando un asistente guarda una vista, devuelve un enlace con la forma `/inventory?view=<view id>`; al abrirlo se aplica directamente la vista guardada. El mismo enlace funciona para cualquier vista guardada que pueda ver.

**OData.** El feed OData de una vista de consulta devuelve las mismas fichas que el inventario: la consulta también se aplica al feed. La fuente se ordena según la ordenación de la vista cuando esta usa una columna integrada (como nombre, tipo o último cambio), y por nombre en caso contrario.

Para la gramática de consultas, sus límites y las herramientas MCP (`query_cards`, `list_inventory_views`, `save_inventory_view`, `list_tag_groups`), consulte [Consultas de fichas de varios saltos](../admin/mcp.md#multi-hop-card-queries).

## Importación / Exportación Excel { #excel-import }

Las importaciones y exportaciones del inventario usan un **libro Excel multi-hoja** que restituye un sub-paisaje completo — fichas de cualquier número de tipos más las relaciones entre ellas — sin necesidad de copiar nunca un UUID.

### Estructura del libro

- **Una hoja por tipo de ficha** (Application, Business Capability, IT Component, …) con sus columnas principales, sus columnas `attr_<campo>`, las columnas de ciclo de vida las columnas de relaciones `rel:<tipo_de_relación>` y las columnas de partes interesadas `stakeholder:<clave_de_rol>`.
- **Una hoja `Relations`** con los **valores** que llevan las relaciones — una fila por relación cuyo tipo tiene valores que rellenar.

El reparto es simple y sin excepciones: **la hoja de fichas dice qué fichas están enlazadas; la hoja `Relations` dice qué contienen esos enlaces.** Cada tipo de relación tiene una columna `rel:` en la hoja del tipo del que parte, lleve valores o no.
- **Una hoja `_Meta`** con la versión del formato del libro.

### Identificación sin GUIDs

Las fichas se identifican por **nombre** cuando es único dentro de su tipo, y en caso contrario por el **`parent_path`** completo. Una celda de relación puede contener `NexaCore ERP` directamente si solo una Application tiene ese nombre; en caso de ambigüedad se usa `Sales / Customer Mgmt / CRM`.

La importación compara el archivo con todo el inventario, no con lo que muestra la cuadrícula, por lo que el filtro, la búsqueda o la vista de la cuadrícula no cambian qué fichas se detectan como existentes. Una ficha archivada se empareja por su `id` como cualquier otra y sigue archivada; la vista previa avisa cuando el archivo modifica una.

#### Unicidad entre hermanos

Como las fichas se identifican por nombre + ruta, **dos fichas del mismo tipo no pueden compartir a la vez el mismo padre y el mismo nombre**. Las fichas nuevas que provocarían una colisión se rechazan al crearse (en el diálogo Crear ficha, al renombrar en línea y durante la importación de Excel). Los duplicados ya existentes en la base de datos, heredados de importaciones o seeds antiguos, se mantienen intactos: puede editar cualquier campo, pero crear un tercer duplicado o renombrar una ficha de vuelta a la colisión está bloqueado. La comprobación es insensible a mayúsculas y espacios, igual que el resolutor del importador. Cuando el diálogo Crear ficha rechaza un duplicado, el aviso indica la ficha existente e incluye un enlace **Ver la ficha existente** que le lleva directamente a ella.

### Celdas de relación en línea

Cada columna `rel:<tipo_de_relación>` expresa las relaciones salientes como una lista **separada por punto y coma** (por ejemplo `NexaCore ERP; BillingApp`). Punto y coma en lugar de coma, porque los nombres de las fichas suelen contener comas (`Acme, Inc.`). Dentro de un nombre, `/` y `\` se escapan como `\/` y `\\`, y un `;` como `\;` — el exportador lo hace automáticamente (p. ej. `SAP S/4HANA` → `SAP S\/4HANA`). Una referencia escapada siempre es exacta. En una celda escrita a mano, la `/` puede quedar sin escapar: `SAP S/4HANA` se lee primero como una ruta (una ficha *4HANA* bajo *SAP S*) y, si no hay ninguna ficha en esa ruta, como un único nombre, que se resuelve cuando exactamente una ficha del tipo lo lleva. Las celdas son **declarativas**: su contenido reemplaza el conjunto de relaciones salientes de ese tipo desde el origen. Eliminar un destino elimina la relación correspondiente; vaciar la celda elimina todas. En un libro exportado por Turbo EA (lleva una hoja `_Meta`), una coma nunca es un separador, de modo que una celda con un único destino como `This is X, it does Y` sigue siendo un destino. Una hoja sin `_Meta` (creada a mano o exportada antes de la 1.23) aún puede separar los destinos con comas: si la celda no contiene ningún `;`, se lee como un único destino cuando la celda entera nombra una ficha y, en caso contrario, como separada por comas. Hay una columna por tipo de relación que parte del tipo de ficha de la hoja — **todos**, incluidos los que llevan valores. Los destinos se ordenan alfabéticamente, de modo que reexportar un paisaje sin cambios da un archivo idéntico.

La columna `tags` sigue la misma regla: entradas `Grupo: Etiqueta` separadas por `; ` (p. ej. `Vendor: Acme, Inc.; Region: EU`), con un `;` dentro del nombre de una etiqueta escrito como `\;`. Los libros exportados antes de la 2.156.1 separaban las etiquetas con comas y se siguen importando como antes.

#### Encontrar la clave de un tipo de relación

El nombre que sigue a `rel:` es la **clave** del tipo de relación, no su verbo. Puede consultarla en **Administración > Metamodelo > Relaciones**: abra el diálogo de edición del tipo de relación, que muestra la clave bajo sus dos tipos de ficha. Los encabezados de las columnas `rel:` de cualquier exportación también enumeran las claves. Un tipo de relación personalizado funciona exactamente igual que uno integrado.

Los vínculos se crean y se eliminan solo en la columna `rel:` de la hoja del tipo de ficha del que **parte** la relación. Una columna `rel:` colocada en la hoja del tipo de ficha al que apunta se ignora, y la vista previa de la importación indica la hoja a la que pertenece. Un tipo de relación sin valores no tiene filas en la hoja `Relations`, ya que allí no hay nada que rellenar. Cuando la hoja `Relations` necesite un `relation_type`, introduzca la clave; si escribe un verbo en su lugar, la vista previa le indica la clave que debe usar.

### Celdas de partes interesadas

En cada hoja de fichas, las columnas `stakeholder:<clave_de_rol>` llevan los usuarios asignados a cada rol de parte interesada, como **direcciones de correo separadas por punto y coma** (la misma convención que las columnas `subscriptions:<RoleType>` de LeanIX), p. ej. `ada@corp.com; bob@corp.com`. La **dirección de correo es la única referencia de usuario aceptada** — los nombres pueden coincidir entre personas y nunca se usan para la resolución; una entrada `Nombre <email>` se tolera (se usa el correo entre corchetes angulares), un nombre solo produce una advertencia y se omite. Como las celdas de relaciones, las celdas de partes interesadas son **declarativas por rol**: los usuarios listados se convierten en el conjunto completo de asignaciones de ese rol tras la importación. Quitar un usuario lo desasigna; vaciar la celda vacía el rol; omitir la columna deja las asignaciones intactas. Las entradas sin usuario coincidente producen una advertencia y se omiten — nunca bloquean la importación.

!!! note "Hojas exportadas antes de que las claves fueran camelCase"
    Las claves de los roles de partes interesadas siguen la misma convención camelCase que cualquier otra clave del metamodelo. Una hoja exportada antes de ese cambio contiene encabezados como `stakeholder:technical_application_owner`; siguen importándose — el encabezado se asocia a su rol en camelCase cuando ningún rol coincide literalmente. Las hojas nuevas usan la forma camelCase.


**Celdas de fecha de ciclo de vida** — las columnas `lifecycle_<phase>` (`lifecycle_plan`, `lifecycle_phaseIn`, `lifecycle_active`, `lifecycle_phaseOut`, `lifecycle_endOfLife`) siguen la misma regla, una fecha por columna: **vaciar una celda elimina esa fecha** de la ficha, y omitir la columna por completo deja esa fecha sin cambios. Las celdas de valor simple funcionan al revés: una celda vacía de descripción, subtipo, alias, ID externo, etiqueta del padre o atributo (`attr_<field>`) deja el valor almacenado sin cambios; bórrelos en la ficha o en la cuadrícula del Inventario.

### Hoja `Relations`

Una relación puede llevar valores propios — un *tipo de uso* en un enlace `Organization` → `Application`, un coste anual, o una descripción libre. Una celda `rel:` es una lista de nombres sin sitio para ellos, así que esos valores viven en la hoja `Relations`, una fila por relación, con las columnas `relation_type`, `source_type`, `source_ref`, `target_type`, `target_ref`, `attr_<campo>` y `description`.

La hoja contiene las relaciones cuyo tipo realmente tiene valores — las demás no tienen nada que rellenar y viven por completo en las hojas de fichas. También aparecen las relaciones que apuntan *hacia* una ficha exportada; `source_ref` y `target_ref` indican el sentido. Las columnas `attr_<campo>` son las de los tipos de relación de este libro. Se ordena por ficha origen, luego tipo de relación, luego destino.

**Esta hoja solo establece valores. Nunca crea ni elimina una relación** — eso es cosa de la hoja de fichas: **borrar una fila no borra nada**; editar sus valores reemplaza lo que la relación contiene; y una fila que nombra dos fichas no enlazadas se informa en la vista previa y se omite — enlácelas en la columna `rel:`, incluso en el mismo import.

Los libros más antiguos llevan una columna `action`. Se ignora; una fila con `action = delete` se informa y se omite. Si la hoja de fichas y la hoja `Relations` se contradicen, **prevalece la eliminación**.

La hoja lista **todas las relaciones de las fichas exportadas**, lleve o no valores su tipo actualmente — así que un tipo de relación al que acaba de dar un valor ya tiene ahí su fila. También aparecen las relaciones que apuntan *hacia* una ficha exportada; `source_ref` y `target_ref` indican el sentido. Las columnas `attr_<campo>` son las de los tipos de relación de este libro, no las de todos los definidos en la instancia.

Un tipo de relación que lleva valores **no tiene columna `rel:`** — una lista de nombres no puede albergarlos; se edita en esta hoja. Si la hoja de fichas y la hoja `Relations` se contradicen, **prevalece la eliminación**, y la vista previa lo indica.

### Importar

Haga clic en **Importar** en la barra de herramientas, suelte el libro y revise la vista previa antes de aplicar. Verá tanto las fichas a crear / actualizar como las relaciones a añadir / eliminar. Los errores (por ejemplo, un destino ambiguo con sus rutas candidatas) bloquean la aplicación.

![Diálogo Importar fichas](../assets/img/es/98b_inventario_importacion.png)

Algunas aclaraciones sobre la importación:

- **Solo `name` y `type` son obligatorios para crear una ficha.** Los campos marcados como *obligatorios* en el metamodelo (incluido Provider o cualquier otro tipo) no bloquean la importación: la ficha se crea igualmente y las carencias se reflejan en su puntuación de calidad de datos en lugar de provocar un salto silencioso.
- **Una `/` en la columna `name` de una ficha no necesita escaparse.** El escape (`\/` para una barra, `\\` para una barra invertida) solo es necesario cuando *referencia* esa ficha desde una celda `parent_path`, `rel:<clave>`, `source_ref` o `target_ref`, donde `/` es el separador de ruta; e incluso allí una `/` sin escapar se lee como parte del nombre cuando no hay ninguna ficha en la ruta que forma.

### Exportar

Haga clic en **Exportar**. El filtro activo determina el contenido: con un filtro de tipo único, una hoja para ese tipo; sin filtro, una hoja por tipo presente. En todos los casos el libro incluye `Relations` y `_Meta` y puede reimportarse sin perder atributos específicos del tipo.

También puede elegir **Exportar vista actual** en el menú Exportar: una instantánea plana de una sola hoja que refleja lo que está en pantalla (solo las columnas visibles, en su orden actual, para las filas filtradas). Está pensada para compartir y **no es apta para reimportar**. Si las columnas de relaciones aún se están cargando, la exportación espera a que terminen, por lo que nunca pueden salir vacías.

Una celda de Excel admite como máximo 32.767 caracteres. Cuando un valor es más largo —una descripción muy extensa, o una ficha con alrededor de mil relaciones de un mismo tipo—, la exportación se detiene e indica la ficha y la columna en lugar de escribir un archivo dañado.
