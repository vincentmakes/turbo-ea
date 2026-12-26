# Informes

Turbo EA incluye un potente módulo de **informes visuales** que permite analizar la arquitectura empresarial desde diferentes perspectivas. Todos los informes pueden ser [guardados para reutilización](saved-reports.es.md) con sus filtros y ajustes de visualización actuales.

![Menú de Informes Disponibles](../assets/img/es/09_menu_informes.png)

## Costes en los informes { #costs-in-reports }

Un informe muestra los costes de una ficha solo a quienes pueden verlos en la propia ficha: los usuarios cuyo rol tiene `costs.view` y los titulares de un [rol de parte interesada](../admin/metamodel.md) que muestra costes. Para los demás, los campos de coste de fichas y relaciones se omiten de los informes de Dependencias y Matriz, del mapa de calor de capacidades, del mapa de procesos y de las matrices BPM; un total solo cuenta los costes que puede ver, y filtrar por un coste no tiene efecto.

## Informe de Portafolio

![Informe de Portafolio](../assets/img/es/10_informe_portafolio.png)

El **Informe de Portafolio** (**Informes → Portafolio de aplicaciones**) muestra sus aplicaciones como chips de color, agrupados en cajas. Dos opciones de la barra de herramientas lo controlan:

- **Agrupar por** — cualquier campo de selección única o de sí/no del tipo de ficha (por ejemplo, Criticidad de negocio, Modelo TIME), o un tipo de ficha relacionado (por ejemplo, Organización, Capacidad de negocio). Cada valor se convierte en una caja con un recuento y una barra que muestra su mezcla de colores; las aplicaciones sin valor van a una caja *No asignado a ningún …*.
- **Colorear aplicaciones por** — cualquier campo de selección, de selección múltiple o de sí/no (por ejemplo, Modelo TIME), o *Sin color*.

Junto a ellas se encuentran un cuadro **Buscar**, los filtros plegables (**Relacionado por**, **Etiquetas**, **Campos**, **Subtipos de relación**), el selector de columnas y el conmutador **Vista de gráfico** / **Vista de tabla**, que lista las mismas fichas en una tabla ordenable.

**Colorear y filtrar por campos de sí/no y de selección múltiple** — Cualquier campo de selección, de selección múltiple o de sí/no del tipo de ficha puede colorear las fichas y filtrarlas — aquí, en el Portafolio flexible, en el Mapa de capacidades (*Colorear apps por*), en la vista por rango de fechas del Informe de ciclo de vida y en el menú *Colorear por* de un diagrama. Un campo de sí/no se muestra como **Sí** y **No**, una ficha con varios valores de un campo de selección múltiple aparece como **Múltiples**, y una opción que un administrador dejó sin color recibe un color propio en la leyenda en lugar del gris de *No definido*. Los campos de sí/no también pueden agrupar las fichas — aquí, en la tabla del Informe de costos y en el [Inventario](inventory.md); un campo de selección múltiple no, porque una ficha con dos valores pertenecería a dos grupos.

**Filtrar por subtipo** — Cuando el tipo de ficha tiene subtipos, la fila de filtros **Campos** empieza con un filtro **Subtipo**. Elija uno o varios subtipos, o *(vacío)* para las fichas que no tienen ninguno. El filtro se guarda con el informe y lo traslada **Ver en el inventario**.

Un uso típico: agrupar por **Criticidad de negocio** y colorear por **Modelo TIME**. Las aplicaciones críticas marcadas como *Migrar* son sus primeras prioridades de modernización, y las aplicaciones administrativas marcadas como *Eliminar* o *Migrar* son sus candidatas a retirada y consolidación. La [Guía para principiantes EA](../beginners-guide/your-first-analysis.md) muestra cómo derivar el Modelo TIME de las valoraciones de idoneidad mediante un cálculo.

### Análisis IA del portafolio { #ai-portfolio-insights }

Cuando la IA está configurada y los análisis de portafolio están habilitados por un administrador, el informe de portafolio muestra un botón **Análisis IA**. Al hacer clic, se envía un resumen de la vista actual al proveedor de IA, que devuelve análisis estratégicos sobre riesgos de concentración, oportunidades de modernización, preocupaciones del ciclo de vida y equilibrio del portafolio. El panel de análisis es plegable y puede regenerarse después de cambiar filtros o agrupaciones.

### Del informe al inventario

Al hacer clic en un grupo se abre un panel con las tarjetas de ese grupo. Su botón **Ver en el inventario** abre el inventario exactamente en ese segmento. Cuando el informe está agrupado por un campo propio del tipo de tarjeta, el inventario llega agrupado por el mismo campo: el grupo pulsado aparece desplegado y el resto plegado (los recuentos siguen visibles), y se trasladan la búsqueda y los filtros de subtipo, atributos, relaciones, etiquetas y partes interesadas del informe — listo para «seleccionar todo» y la [edición masiva](inventory.md#mass-edit). No se trasladan los filtros de subtipo de relación, las condiciones de texto, número y fecha ni la fecha de la línea de tiempo, como tampoco una selección de partes interesadas cuando usted no puede ver quién está asignado a las tarjetas. Al agrupar por un tipo de tarjeta relacionado (por ejemplo, Organización), el inventario llega filtrado a esa tarjeta relacionada. El botón se oculta cuando los *grupos anidados* están activos: un subárbol agregado no se corresponde con ningún filtro único del inventario.

### Plegar los filtros

La fila **Filtros** se puede plegar: haga clic en su cabecera para ocultar los controles de filtrado y devolver al gráfico el espacio vertical. El ajuste se guarda junto con el resto de la configuración del informe, de modo que un informe se vuelve a abrir tal como lo dejó. Mientras está plegada, la cabecera sigue mostrando cuántos filtros hay activos y **Limpiar todo** sigue estando a mano — una sección plegada nunca oculta el hecho de que los datos están filtrados.

### Filtrar por partes interesadas {: #stakeholder-filter }

La fila **Partes interesadas** filtra las tarjetas según quién ocupa en ellas un rol de parte interesada, por ejemplo «Executive Sponsor es Anna, Ben o Carla». Tiene un selector por cada rol del tipo de tarjeta (se muestran los dos primeros y el resto tras un chip **+N más**); cada uno muestra las personas que ocupan ese rol en al menos una tarjeta del informe. Elija varias personas para conservar las tarjetas en las que cualquiera de ellas ocupa el rol, o **(vacío)** para conservar las tarjetas en las que nadie lo ocupa. Las selecciones en roles distintos deben coincidir todas. La fila solo se muestra a quienes pueden ver quién está asignado a una tarjeta, y siempre lee las asignaciones de hoy, también cuando el informe de portafolio se desplaza hacia atrás o hacia delante en el tiempo con la línea de tiempo. Una persona elegida en un informe guardado que ya no ocupa el rol permanece en el selector, para que la selección se vea y pueda quitarse. El filtro de partes interesadas de un informe guardado o de un enlace compartido se ignora para un lector sin permiso para ver quién está asignado a las tarjetas; si ese lector guarda el informe, el filtro se mantiene en él.

### Añadir campos por los que filtrar {: #add-filter }

La fila **Campos** muestra los campos de selección y sí/no del tipo de ficha. Un administrador puede desactivar una sección de campos con **Oculto en los filtros** en el [editor de diseño de fichas](../admin/metamodel.md), lo que resulta útil cuando un tipo tiene muchos campos por los que rara vez se filtra. Esos campos no se muestran, pero no han desaparecido: el chip discontinuo **Añadir filtro** al final de la fila abre una lista de todos los campos que la fila aún no muestra, agrupados por sección. Escriba en su cuadro de búsqueda para encontrar un campo por su propio nombre o por el nombre de su sección; las mejores coincidencias aparecen primero. Use las flechas y Intro, o haga clic en un campo, para añadirlo a la fila.

- Un campo añadido recibe un pequeño botón **×**. Quita la fila y borra los valores elegidos en ella.
- **Limpiar todo** borra los valores, pero conserva los campos que añadió, para que pueda elegir nuevos valores de inmediato.
- Los campos añadidos se recuerdan con el informe: vuelven al reabrirlo y se guardan en un informe guardado. **Restablecer valores predeterminados** y elegir otro tipo de ficha devuelven la fila a los campos por defecto del tipo.
- Un campo que contiene un valor se muestra siempre, incluso de una sección oculta, de modo que un informe guardado nunca filtra por algo que usted no ve.
- El chip solo se muestra cuando queda algún campo por añadir.

**Añadir filtro** también lista los campos de texto, número y fecha del tipo, que nunca se muestran por defecto. Cada clase tiene su propio control:

| Tipo de campo | Control | Conserva las fichas… |
|---------------|---------|----------------------|
| Texto, texto multilínea, URL | un cuadro de búsqueda | cuyo valor contiene lo que escriba, sin distinguir mayúsculas y minúsculas |
| Número, porcentaje, coste | un cuadro **desde** y un cuadro **hasta** | cuyo valor está entre los dos números, ambos incluidos; deje uno vacío para «como mínimo» o «como máximo» |
| Fecha | una fecha **desde** y una fecha **hasta** | cuya fecha está entre los dos días, ambos incluidos; deje una vacía para «desde» o «hasta» |

Una ficha sin valor en ese campo no coincide con un filtro de texto, número o fecha. El informe se reduce mientras escribe; una fecha se aplica al salir de su cuadro. Estos filtros se cuentan en la cabecera, se nombran en la cabecera de una impresión o exportación (por ejemplo *Código: contiene «ORG-12»*), se borran con **Limpiar todo** y se guardan con el informe como cualquier otro.

Los campos de coste solo se ofrecen a quienes pueden ver los costes. Un informe guardado o un enlace compartido que lleve un filtro de coste no reduce nada para quien no tiene ese permiso, y el filtro no se le muestra ni se cuenta. **Ver en el inventario** en el informe de cartera omite los filtros de texto, número y fecha, igual que los subtipos de relación, porque el inventario no tiene equivalente.

Los informes de Cartera, Cartera flexible, Mapa de capacidades y Ciclo de vida, el [tablero PPM](ppm.md) y el diálogo de filtros de los portales web ofrecen todos **Añadir filtro**.

### Viaje en el tiempo { #time-travel }

El control deslizante de la línea de tiempo lleva los mismos instrumentos de transformación que el [Informe de Dependencias](#dependencies-report): marcas en cada fecha en la que una aplicación entra en producción (azul) o se retira (rojo), pastillas que nombran las aplicaciones que cambian mientras el control permanece sobre una marca, flechas que saltan de cambio en cambio, y chips que resumen la transformación al mirar hacia el futuro («+4 se incorporan · −7 se retiran» — incluidos también en las cabeceras de impresión y exportación). Al hacer clic en una marca o en una pastilla se destacan las aplicaciones que cambian en esa fecha: el resto de la vista se atenúa mientras parpadean, y una aplicación ya desaparecida en la fecha seleccionada se muestra solo durante el parpadeo y vuelve a ocultarse después.

Las [fechas de ciclo de vida](card-details.md#when-a-relation-applies) propias de una relación también cuentan. Dondequiera que una aplicación se sitúe o filtre por una ficha relacionada —agrupación por organización o capacidad, filtros de relación, color por un valor de relación, la columna de grupo de la tabla—, solo se leen las relaciones vigentes en la fecha seleccionada. Una aplicación que una organización empieza a usar en 2027 aparece bajo esa organización desde 2027, y antes sigue en el informe bajo sus otros grupos. Mientras el informe está agrupado por una ficha relacionada, la línea de tiempo también se marca donde esas relaciones empiezan (azul) o terminan (rojo), contadas como relaciones y no como aplicaciones.

## Portafolio flexible

![Portafolio flexible — portafolio de Objetos de Datos agrupado por Aplicación y coloreado por Sensibilidad de Datos](../assets/img/es/57_informe_portafolio_flexible.png)

El **Portafolio flexible** usa los mismos controles que el Portafolio de aplicaciones pero añade un selector de **Tipo de tarjeta** en la parte superior de la barra de herramientas. Permite analizar un portafolio de Capacidades de Negocio, Iniciativas, Componentes de TI o cualquier otro tipo de tarjeta visible con la misma experiencia de agrupación, coloreado y filtros.

La captura muestra un caso de uso típico: elija **Objeto de Datos** como tipo de tarjeta, **Agrupar por → Aplicación** para ver qué aplicación posee qué datos y **Colorear por → Sensibilidad de Datos** para identificar de un vistazo dónde residen los datos confidenciales.

Cambiar el tipo de tarjeta restablece las selecciones de agrupación, color y filtros (hacen referencia a claves de campo que no existen en el nuevo tipo) y el informe se recarga con los campos, relaciones y etiquetas aplicables al tipo elegido. El informe comparte el mismo permiso que el Portafolio de aplicaciones (`reports.portfolio`) y se guarda de forma independiente.

### Subtipos de relación

Cuando las relaciones de una tarjeta llevan un valor de «tipo» —por ejemplo el **tipo de uso** (Propietario / Usuario / Parte interesada) en las relaciones Organización→Aplicación, o el **tipo de soporte** en las relaciones Aplicación→Capacidad de negocio— puede colorear las tarjetas por ese valor y filtrar por él. **Agrupe el informe por el tipo de tarjeta relacionado** para usarlos (p. ej. *Agrupar por → Organización* para habilitar el *tipo de uso*): el subtipo aparece entonces bajo el grupo **Subtipos de relación** en el desplegable *Colorear por* y como su propia fila de filtros. Como cada tarjeta se muestra bajo una tarjeta relacionada, se colorea según *esa* relación: una aplicación que es *Usuario* de una organización aparece como Usuario ahí, aunque pertenezca a otra.

### Incluir subtarjetas

Cuando un tipo de tarjeta relacionado tiene jerarquía (como Business Capability u Organización), la fila **Relacionado por** incluye un interruptor **Incluir subtarjetas**. Al activarlo, una selección abarca también todo lo que está por debajo: una capacidad padre encuentra entonces las tarjetas vinculadas a cualquiera de sus subcapacidades, y los padres sin vínculo directo propio también pueden seleccionarse. El interruptor se guarda con el informe y se aplica también al informe de ciclo de vida. Mientras amplía una selección, el botón **Ver en el inventario** del panel de grupo se oculta, porque el inventario solo filtra por vínculos directos.

### Grupos anidados

Al agrupar por un tipo de tarjeta relacionado que admite jerarquía (como Capacidad de negocio u Organización), aparece un interruptor **Grupos anidados** junto al selector *Agrupar por*. Actívelo para mostrar los grupos como cajas anidadas siguiendo la jerarquía padre/hijo del tipo relacionado, como en el Mapa de Capacidades. El selector **Profundidad de visualización** controla cuántos niveles se expanden: cada tarjeta aparece bajo su grupo visible más profundo, y los grupos por debajo del límite de profundidad suben sus tarjetas al ancestro visible más cercano. Las ramas sin tarjetas se ocultan.

### Elegir el número de columnas

La cuadrícula de tarjetas de los informes **Cartera**, **Cartera flexible**, **Mapa de capacidades** y **Mapa de procesos** tiene un **selector de columnas** en la barra de herramientas: tres botones para una, dos o tres columnas. Elija menos columnas cuando las tarjetas contengan mucha información y deban ser lo bastante anchas para leerse; elija tres para ver más del panorama de una sola vez. La elección se recuerda por informe, viaja con un [informe guardado](saved-reports.md) y se utiliza al imprimir o exportar. Las pantallas estrechas siguen reduciéndose por sí solas a una o dos columnas. La elección se propaga hacia abajo: cada nivel por debajo del primero recibe una columna menos. Con una columna, el nivel 2 se muestra en tres y el nivel 3 en dos; con tres columnas, todo lo inferior permanece apilado a ancho completo. Un nivel sigue reduciéndose por sí solo cuando una tarjeta es realmente demasiado estrecha.

## Mapa de Capacidades

Al hacer clic en una capacidad se abre un panel lateral con todas las aplicaciones de su subárbol. En el nivel más bajo, el panel ofrece **Ver en el inventario**, que lleva a las aplicaciones vinculadas a ella.


![Mapa de Capacidades de Negocio](../assets/img/es/11_mapa_capacidades.png)

El **Mapa de Capacidades** muestra un **mapa de calor** jerárquico de las capacidades de negocio de la organización. Cada bloque representa una capacidad, con:

- **Jerarquía** — Las capacidades principales contienen sus sub-capacidades
- **Coloración por mapa de calor** — Los bloques se colorean según una métrica seleccionada (por ejemplo, número de aplicaciones que las soportan, calidad de datos promedio o nivel de riesgo)
- **Clic para explorar** — Haga clic en cualquier capacidad para profundizar en sus detalles y aplicaciones de soporte

**Limitar a capacidades concretas** — De forma predeterminada, el mapa dibuja todas las capacidades. Use el chip de capacidad de la barra de herramientas para abrir un selector y elegir una o varias capacidades; el mapa mostrará entonces solo esas y todo lo que hay debajo. Las subcapacidades se incluyen automáticamente, así que elegir una capacidad de primer nivel le da toda su rama. La **Profundidad de visualización** se cuenta desde las capacidades seleccionadas, por lo que *Nivel 2* siempre significa dos niveles por debajo de lo que está viendo. El alcance se guarda con el informe, de modo que un informe guardado se vuelve a abrir en la misma rama.

**Viaje en el tiempo** — El control deslizante de la línea de tiempo lleva los mismos instrumentos de transformación que el [Informe de Dependencias](#dependencies-report): marcas en cada fecha en la que una aplicación entra en producción (azul) o se retira (rojo), pastillas que nombran las aplicaciones que cambian mientras el control permanece sobre una marca, flechas que saltan de cambio en cambio, y chips que resumen la transformación al mirar hacia el futuro (incluidos también en las cabeceras de impresión y exportación). Al hacer clic en una marca o en una pastilla se destaca el cambio: con **Mostrar aplicaciones** activado, los chips de las aplicaciones que cambian parpadean mientras el resto se atenúa, y una aplicación ya desaparecida en la fecha seleccionada se muestra solo durante el parpadeo; con el interruptor desactivado, el foco recae sobre los bloques de capacidad que contienen las aplicaciones que cambian — azul donde solo se incorporan, rojo donde solo se retiran, morado donde ocurren ambas cosas. Una aplicación figura bajo una capacidad solo mientras la relación que las une está vigente en la fecha seleccionada, según las [fechas de ciclo de vida](card-details.md#when-a-relation-applies) de la propia relación: una aplicación que empieza a dar soporte a una capacidad en 2027 aparece bajo ella desde 2027, y una cuyo vínculo ha terminado la abandona, aunque la aplicación siga en producción. Los recuentos y costes lo siguen —**A partes iguales** reparte el coste de una aplicación solo entre las capacidades a las que da soporte en esa fecha— y un vínculo que empieza o termina se marca en la línea de tiempo como relación, no como aplicación.

**Atribución del costo total** — Con la métrica **Costo total**, una aplicación que da soporte a varias capacidades cuenta íntegramente en cada una de ellas (**Completa**) o se reparte a partes iguales entre ellas (**A partes iguales**). Las subcapacidades se agregan en sus capacidades padre sin contar dos veces una aplicación. El selector **Atribución** aparece junto a la Métrica del mapa de calor solo para Costo total y se guarda con el informe.

**Plegar los filtros** — La fila **Filtros de aplicaciones** se puede plegar; haga clic en su cabecera para recuperar el espacio. El estado se guarda con el informe, el recuento de filtros activos permanece visible en la cabecera plegada y **Limpiar todo** sigue accesible sin necesidad de desplegar primero.

## Informe de Ciclo de Vida {: #lifecycle-report }

![Informe de Ciclo de Vida](../assets/img/es/12_ciclo_vida.png)

El **Informe de Ciclo de Vida** muestra una **visualización de línea temporal** de cuándo se introdujeron los componentes tecnológicos y cuándo está planificado su retiro. Es crítico para:

- **Planificación de retiro** — Vea qué componentes se acercan al fin de vida
- **Planificación de inversión** — Identifique brechas donde se necesita nueva tecnología
- **Coordinación de migración** — Visualice períodos superpuestos de entrada y salida de fase

Los componentes se muestran como barras horizontales que abarcan sus fases de ciclo de vida: Plan, Fase de Entrada, Activo, Fase de Salida y Fin de Vida.

**Ciclos de vida de las relaciones** — Cuando una ficha tiene relaciones con fechas propias (véase [Cuándo se aplica una relación](card-details.md#when-a-relation-applies)), junto a su nombre aparecen una flecha y un número. Haga clic en la flecha para listar esas relaciones bajo la ficha: cada fila empieza por el nombre de la otra ficha, con el verbo de la relación debajo, y dibuja las fases propias de la relación como una barra más fina en el mismo eje temporal: las relaciones planificadas, por delante de hoy; las finalizadas, en gris. Hacer clic en una fila de relación abre la otra ficha. El botón de la cabecera de la columna de nombres abre o pliega todas las fichas a la vez; las fichas están plegadas por defecto y las que abrió se guardan con el informe. Funciona con *Todos los tipos* y con un tipo de ficha elegido, y una ficha sin fechas propias se lista cuando tiene relaciones con fechas, de modo que puede ver, por ejemplo, desde cuándo usa cada organización una aplicación. En la vista de tabla, cada ficha con relaciones con fechas tiene la misma flecha, y las relaciones abiertas aparecen como filas propias, con el tipo de la otra ficha, si la relación está hoy *En vigor*, *Planificada* o *Finalizada*, y sus cinco fechas. Las impresiones y las exportaciones a diapositivas muestran las filas abiertas; la exportación a Excel de la vista de tabla lista cada una como *otra ficha · verbo* bajo su ficha. El número junto al nombre de una ficha cuenta sus relaciones con fechas; al pasar el cursor se ve la frase completa. Las filas de relación no se muestran en la vista de intervalo de fechas. Solo se listan las relaciones cuya otra ficha puede ver.

![Informe de ciclo de vida con las relaciones con fechas listadas bajo sus fichas](../assets/img/es/105_ciclo_vida_relaciones.png)

**Limitar a tarjetas concretas** — Una vez elegido un tipo de tarjeta, el chip contiguo abre un selector: elija una o varias tarjetas y la línea de tiempo mostrará solo esas y todo lo que hay debajo. Las tarjetas hijas se incluyen automáticamente. El chip permanece desactivado mientras el selector esté en *Todos los tipos*, porque un alcance necesita una única jerarquía.

**Filtrar** — Una vez elegido un tipo de tarjeta, el informe ofrece la misma fila de **Filtros** que el **Portafolio flexible**: tarjetas relacionadas (con *Incluir subtarjetas*), [partes interesadas](#stakeholder-filter), etiquetas, el subtipo de la tarjeta y sus campos de selección, y subtipos de relación, además de un cuadro de búsqueda. Los filtros distintos se combinan (una tarjeta debe cumplirlos todos), mientras que los valores elegidos dentro de un mismo filtro son alternativas. Un rótulo muestra cuántas tarjetas coinciden, y **Limpiar todo** quita todos los filtros conservando los campos que [añadió a la fila](#add-filter). Los filtros se guardan con el informe y se nombran uno a uno en el encabezado de una impresión o exportación, para que el público sepa qué abarca la línea de tiempo. El filtro de partes interesadas de un informe guardado o de un enlace compartido se ignora para un lector sin permiso para ver quién está asignado a las tarjetas; si ese lector guarda el informe, el filtro se mantiene en él. Por ejemplo, elija sus capacidades operativas con *Incluir subtarjetas* activado y la etiqueta *Desarrollo interno* para revisar solo las aplicaciones propias que sostienen las operaciones principales — una herramienta de gastos como Concur sigue en el inventario, pero sale de esta vista. Con *Todos los tipos* los filtros no están disponibles, porque leen los campos, relaciones y etiquetas de un único tipo de tarjeta.

**Ordenar** — El menú **Ordenar por** ordena la línea de tiempo y la tabla por igual: por nombre, tipo, subtipo, fase actual, la fecha de una fase (Planificación, Introducción, Activo, Retiro, Fin de vida) o uno de los campos de selección única del tipo de tarjeta, como la criticidad de negocio, que sigue el orden de sus opciones en lugar del alfabético. En la vista de rango de fechas ofrece en su lugar la fecha de inicio, la fecha de fin y el campo de color. La flecha contigua alterna entre ascendente y descendente; las tarjetas sin valor van siempre al final, sea cual sea el sentido. Hacer clic en un encabezado de columna de la tabla ordena del mismo modo. El orden se guarda con el informe, y cualquier orden distinto del nombre aparece en el encabezado de la exportación.

## Informe de Dependencias { #dependencies-report }

![Informe de Dependencias](../assets/img/es/13_dependencias.png)

El **Informe de Dependencias** visualiza las **conexiones entre componentes** como un grafo de red. Los nodos representan fichas y las aristas representan relaciones. Características:

- **Control de profundidad** — Limite cuántos saltos desde el nodo central se muestran (limitación de profundidad BFS)
- **Filtrado por tipo** — Muestre solo tipos de fichas específicos y, en la [Layered Dependency View](#layered-dependency-view), oculte tipos de fichas o tipos de relaciones enteros
- **Exploración interactiva** — Haga clic en cualquier nodo para recentrar el grafo en esa ficha
- **Análisis de impacto** — Comprenda el radio de impacto de los cambios en un componente específico
- **Viaje en el tiempo** — Una vez centrado en una ficha (o en la vista de tabla), arrastre el control deslizante de la línea de tiempo para ver el panorama tal como está en cualquier fecha. Las fichas que aún no están en producción se ocultan: una ficha entra en el panorama en su fecha **Activo**, de modo que si esa fecha aún está por llegar, o falta por completo, la ficha queda fuera de la vista predeterminada. Las fichas que **se incorporan** entre hoy y una fecha futura son sencillamente parte del panorama en esa fecha: llevan un contorno morado y ninguna etiqueta, porque el viaje en el tiempo muestra el estado tal como será. Las fichas **retiradas** permanecen en el diagrama — atenuadas y con la etiqueta *RETIRADA* — en cualquier fecha posterior a su retirada, de modo que una transformación muestra tanto lo que elimina como lo que deja. El interruptor **Conservar tarjetas retiradas**, en la barra de herramientas, las oculta para mostrar solo las fichas activas en la fecha seleccionada. Su reflejo, **Previsualizar tarjetas planificadas**, muestra las fichas que aún no han comenzado — atenuadas y con la etiqueta *PRÓXIMA* — en cualquier fecha anterior a su inicio, de modo que incluso una vista presente o pasada permite ver lo que viene. La línea de tiempo está marcada con cada fecha en la que las fichas del diagrama mostrado entran en producción (azul) o se retiran (rojo); haga clic en una marca para llevar el control deslizante directamente a ese cambio, o pase de cambio en cambio con las flechas junto al control. Mientras el control deslizante permanece sobre una marca, las fichas que esta cuenta se enumeran como pastillas bajo las marcas, agrupadas tras un **+** las que entran en producción y tras un **−** las que se retiran — cada pastilla lleva el color de su tipo de ficha y, al hacer clic, se resalta solo esa ficha. Cada marca es azul cuando allí solo entran fichas en producción, roja cuando solo se retiran y morada cuando ocurren ambas cosas. Cuando los cambios quedan próximos entre sí, la línea de tiempo los fusiona en una sola marca, dibujada más ancha y etiquetada con el intervalo que abarca; una ficha que entra en producción y se retira dentro de ese intervalo aparece en ambos lados. Las flechas tratan una marca fusionada como una única parada: una pulsación la supera por completo en lugar de recorrer una a una las fechas que abarca. Cuando el control se sitúa sobre una marca fusionada, el panorama es el del **final** de su intervalo — todo lo que abarca ya ha ocurrido — y la fecha junto al control nombra ese intervalo en lugar de un solo día. Al hacer clic —o al saltar con las flechas— también se resaltan las fichas implicadas: el lienzo se atenúa un instante mientras parpadean en el color de la marca, y una ficha retirada oculta por **Conservar tarjetas retiradas** se muestra solo durante el parpadeo. Al mirar hacia el futuro, unas fichas sobre el control resumen la transformación (+4 se incorporan · −7 se retiran). Las relaciones hacia fichas retiradas se muestran con guiones rojos — las dependencias que la transformación rompe — y mientras el control se sitúa sobre una marca, las fichas que se retiran allí permanecen en el diagrama — atenuadas y con la etiqueta *RETIRADA* — incluso con **Conservar tarjetas retiradas** desactivado. Las fichas que permanecen se marcan allí donde cambian sus conexiones: un icono rojo de enlace roto donde una vecina se retira, uno azul donde una vecina entra en producción, y ambos cuando ocurren las dos cosas. La marca los sostiene: al salir de ella desaparecen, de modo que una retirada ya no marca a sus vecinas en todas las fechas posteriores. El control se aplica a todas las vistas y la fecha se guarda con el informe.

    Una relación con sus propias [fechas de ciclo de vida](card-details.md#when-a-relation-applies) decide si la **ficha** a la que conduce forma parte de la vista, vista desde la ficha centrada. Una ficha a la que la vista solo llega por relaciones no vigentes en la fecha seleccionada se trata exactamente igual que una ficha que está ella misma planificada o retirada en esa fecha: si solo se llega a ella por relaciones que aún no han empezado (o que tienen fecha de Planificación o de Introducción pero no de Activo, y por tanto nunca han empezado), es una ficha próxima — oculta salvo que **Previsualizar tarjetas planificadas** esté activado, y entonces atenuada y etiquetada *PRÓXIMA*; si solo se llega a ella por relaciones que han terminado — a partir de su fecha de Fin de vida —, es una ficha retirada, oculta salvo que **Conservar tarjetas retiradas** esté activado, y entonces atenuada y etiquetada *RETIRADA*. Una ficha a la que se llega por al menos una relación vigente está simplemente presente, y una relación sin fechas siempre está vigente. El principio es relativo a la ficha centrada: una aplicación que una organización solo empezará a usar en 2027 queda oculta hoy en la vista de esa organización, pero sigue visible desde cualquier ficha con la que está relacionada de forma vigente hoy. Las fichas más alejadas — las vecinas de una ficha expandida — no están más presentes que la ficha por la que se llega a ellas, tanto en la Layered Dependency View como en el árbol. La línea hacia una ficha atenuada se dibuja atenuada, con su propio color (violeta si aún no ha empezado, gris si ha terminado) y su propio trazo discontinuo; al pasar el cursor se lee *Planificada · desde …* o *Finalizada el …*. En la línea de tiempo, una relación que incorpora una ficha a la vista marca esa ficha como **que entra en servicio** en su fecha de inicio — nombrada en las etiquetas de la marca, *PRÓXIMA* antes —, y el final de la última relación que llega a una ficha la marca como **que se retira**; mientras esté en esa marca, la ficha permanece en el diagrama, atenuada y etiquetada *RETIRADA*, incluso con **Conservar tarjetas retiradas** desactivado, y desaparece al alejarse. Solo una relación que empieza o termina entre dos fichas que permanecen ambas en la vista se cuenta como relación y no como ficha, y da a esas dos fichas el icono de conexión ganada o perdida en esa marca.

La ficha que sitúe en el centro determina cuánto verá: por eso el selector enumera primero, en cada tipo, las fichas mejor conectadas. Una capacidad suele ser la elección más reveladora, porque es el único tipo de ficha que alcanza en un solo salto los objetivos por encima y las aplicaciones por debajo. El selector enumera **todas las fichas del inventario** — salvo las archivadas — sea cual sea la fecha en la que esté la línea de tiempo: aquí es donde elige qué mirar, y el control deslizante está oculto en esta etapa, así que una ficha ya retirada, o que aún no ha entrado en producción, sigue estando disponible para centrarse en ella. Las fichas que han alcanzado el **final de su vida útil a día de hoy** (no en la fecha de la línea de tiempo) llevan la etiqueta *RETIRADA* con su fecha de fin de vida; el interruptor **Ocultar las de fin de vida útil**, junto a los chips de tipo, las filtra. Una vez centrada una ficha, la lista **Centrar en** de la barra de herramientas permite pasar a otra: esa lista es **alfabética**, porque a esas alturas ya sabe qué ficha busca — los dos órdenes difieren a propósito.

### Layered Dependency View (vista de dependencias por capas) { #layered-dependency-view }

![Layered Dependency View](../assets/img/es/13b_dependencias_c4.png)

Cambie a la **Layered Dependency View** utilizando los botones de modo de vista en la barra de herramientas. Es la notación propia de Turbo EA para mostrar dependencias entre fichas a través de las cuatro capas EA — inspirada en el principio de estratificación de ArchiMate y en la filosofía de «buenos valores por defecto» del modelo C4, pero distinta de ambos. También puede dibujarse en [notación ArchiMate](#archimate-notation) desde el menú **Opciones de vista**. La misma vista se reutiliza en la página de detalle de la ficha (mostrando el vecindario inmediato de dependencias de la ficha) y en el asistente [TurboLens Architect](turbolens.md#architecture-ai), de modo que las dependencias se ven igual en todas partes.

**Leer el diagrama**

- **Carriles por capa** — Las fichas se agrupan por capa arquitectónica (Estrategia y Transformación, Arquitectura de Negocio, Aplicación y Datos, Arquitectura Técnica) dentro de rectángulos de contorno punteados, en orden fijo.
- **Nodos coloreados por tipo con iconos** — Cada nodo se colorea según su tipo de ficha y muestra el icono del tipo de ficha en su esquina superior izquierda, de modo que los tipos se reconocen de un vistazo, incluso sin color.
- **Aristas dirigidas y etiquetadas** — Las aristas siguen la dirección de la relación del metamodelo (origen → destino) y llevan la etiqueta directa de la relación (por ej. *usa*, *soporta*, *se ejecuta en*). Cuando una relación está cualificada con un valor (como un Tipo de soporte *Principal*), este aparece entre corchetes después de la etiqueta — por ejemplo *soporta [Principal]*.
- **Fichas propuestas** — En el asistente de TurboLens Architect, las fichas aún no confirmadas tienen un borde punteado y una insignia verde **NUEVO**.

**Explorar y navegar**

- **Desplazar, hacer zoom, minimapa** — Arrastre el lienzo para desplazarse, haga scroll para hacer zoom y use el minimapa para navegar por diagramas grandes.
- **Clic para inspeccionar** — Haga clic en cualquier nodo para abrir el panel lateral de detalle de la ficha.
- **Recentrar** — Mayús+clic o pulsación larga sobre una ficha para centrar el diagrama en ella; los botones **Volver al selector de tarjetas**, **Tarjeta anterior** y **Tarjeta siguiente** de la barra de herramientas recorren su historial de navegación.
- **Modo resaltado** — Pase el cursor sobre una ficha para resaltar sus conexiones; en dispositivos táctiles, active el **Modo resaltado** en el panel de controles para resaltar al tocar.
- **Modo expansión** — Active el **Modo expansión** en el panel de controles y luego haga clic en una ficha para revelar todas sus relaciones bajo demanda. La ficha en la que está centrado el diagrama lleva un borde doble en el color de su tipo, y cada ficha que expande lleva uno más fino, de modo que sus referencias siguen visibles a medida que el diagrama crece.
- **Mostrar padre / Mostrar hijos** — Dos alternativas específicas al modo expansión. Active **Mostrar padre** (flecha hacia arriba) o **Mostrar hijos** (flecha hacia abajo) en el panel de controles y luego haga clic en una ficha para añadir al diagrama solo su elemento padre de la jerarquía o sus hijos directos. Las fichas mostradas permanecen en el diagrama —para que pueda combinar padres e hijos— y se eliminan al recentrar o restablecer la vista.
- **Sin ficha central requerida** — En el Informe de Dependencias, la Layered Dependency View muestra todas las fichas que coinciden con el filtro de tipo actual, por lo que no tiene que elegir una ficha de partida primero.

**Personalizar la vista** (desde la barra de herramientas)

- **Mostrar en la tarjeta** — Un botón propio de la barra de herramientas (el icono de ojo) enumera como **casillas de verificación** todo lo que una ficha puede mostrar: la etiqueta de **tipo**, el **subtipo**, el **alias** (solo en las fichas que lo tienen), un **punto de estado del ciclo de vida** y cada **campo de atributo** disponible, agrupado bajo el tipo de ficha al que pertenece. Las dos primeras líneas marcadas se muestran en la propia ficha, en el orden en que las enumera el menú —la etiqueta de tipo cuenta como una de las dos— y el conjunto completo aparece en la información sobre herramientas. Una insignia en el botón cuenta lo que se muestra actualmente. Las opciones se recuerdan entre visitas y viajan con **Crear diagrama**: un diagrama DrawIO generado desde este informe se abre con las mismas líneas, elegidas desde el mismo menú — allí todas, porque una forma de diagrama crece para acogerlas y un nodo de informe no. En un teléfono, la lista se abre a pantalla completa. **Borrar todo** desmarca todas las casillas de una vez.
- **Filtrar la vista** — El botón de embudo abre un único menú que decide qué dibuja el diagrama, en dos secciones. Una insignia en el botón cuenta todo lo que está oculto en ambas. En un teléfono, el menú se abre como una hoja a pantalla completa con las dos secciones. Las decisiones se recuerdan entre visitas.
    - **Tipos de tarjeta** enumera cada tipo de tarjeta presente en el diagrama con cuántas tarjetas de ese tipo hay. Desmarque uno para quitar sus tarjetas, y todas las relaciones que las tocan, de la vista: útil para leer cómo dependen las aplicaciones de los componentes de TI sin las capacidades que las acompañan. La tarjeta centrada siempre se muestra, sea cual sea su tipo.
    - **Tipos de relación**, debajo, enumera cada tipo de relación dibujado en el diagrama, nombrado por su verbo y los dos tipos de ficha que une (por ejemplo *usa · Aplicación → Componente de TI*), con cuántas líneas de ese tipo hay. Desmarque uno para quitar sus líneas de la vista: útil para leer solo cómo se ejecutan las aplicaciones sobre los componentes de TI, sin las capacidades a las que dan soporte. Una ficha que estaba conectada a la ficha centrada solo mediante las líneas ocultas también sale de la vista, junto con todo lo que solo ella conectaba; una ficha que sigue conectada a la ficha centrada mediante tipos de relación que conservó se queda, y una ficha que no estaba conectada a ella desde el principio (por ejemplo porque la sección **Tipos de tarjeta** ocultó la ficha intermedia) se deja como está. La ficha centrada siempre se muestra. La sección solo aparece cuando el diagrama tiene líneas.

    En ambas secciones, una entrada oculta permanece en la lista para poder recuperarla, el encabezado de la sección cuenta lo que esa sección oculta, y el **Mostrar todo** propio de la sección restaura todo lo de esa sección sin tocar la otra. Cada sección cuenta lo que hay en la vista antes de aplicar su propio filtro, así que un recuento puede ser mayor que lo dibujado: ocultar un tipo de relación puede quitar fichas que **Tipos de tarjeta** aún cuenta, y una línea cuya ficha sale de la vista con ellas se sigue contando bajo su tipo de relación. El menú pertenece a la Layered Dependency View, por lo que se aplica dondequiera que aparezca la vista: este informe, la sección Dependencias de la ficha, el asistente TurboLens Architect y una evaluación TurboLens guardada, y cualquier página de extensión que incruste la vista. Las vistas de árbol y de tabla de este informe no se filtran. Si los filtros no dejan nada que dibujar, la vista vacía ofrece **Mostrar todo**, que restaura todos los tipos de ficha y de relación.
- **Notación** — Elija cómo se dibuja la vista: **Notación estándar** (la predeterminada), las fichas de colores y las flechas con etiqueta propias de Turbo EA, o **Notación ArchiMate**, que dibuja cada ficha y cada relación cuyo tipo tiene una asignación de ArchiMate® como ese elemento o esa relación de ArchiMate; consulte [Notación ArchiMate](#archimate-notation) más abajo. La opción está en la parte superior del menú **Opciones de vista**, se recuerda en su navegador junto con las demás opciones de vista y se aplica allí donde aparece la Layered Dependency View: este informe, la sección Dependencias de una ficha y las vistas de TurboLens Architect. No se guarda en un informe guardado.
- **Mostrar logotipos de las tarjetas** — Una tarjeta que tiene su propio logotipo lo muestra en la esquina superior izquierda, con el icono del tipo de tarjeta como una pequeña insignia encima, de modo que se reconoce tanto el producto como el tipo de tarjeta. Activado de forma predeterminada; desactívelo en el menú **Opciones de vista** para un diagrama sin adornos. Las tarjetas sin logotipo — y todas las tarjetas de un tipo en el que un administrador ha desactivado los logotipos — se ven igual que antes en ambos casos. Los logotipos se incluyen en las exportaciones de imagen.
- **Mostrar tarjetas al final de su vida útil** — Las fichas relacionadas que han llegado al final de su vida útil **en la fecha elegida en la línea de tiempo** se ocultan por defecto para mantener el gráfico enfocado; active esta opción (en el menú **Opciones de vista**) para volver a mostrarlas. La ficha en la que está centrado siempre se muestra, incluso si ella misma está al final de su vida útil.
- **Agrupar relaciones** — En un diagrama denso, cada línea trazada por separado puede ocultar la forma del paisaje. Active esta opción en el menú **Opciones de vista** para agrupar las tarjetas relacionadas en cajas y trazar una sola conexión entre dos cajas cualesquiera, etiquetada con cuántas relaciones representa: el número va en una pastilla sobre la línea, y la línea se traza más gruesa cuantas más relaciones lleva, de modo que el peso de una dependencia se lee de un vistazo. Elija qué son las cajas: **Por capa**, **Por tipo de tarjeta** (una caja por tipo, como *Aplicaciones (8)*) o **Por subtipo**. Las relaciones entre dos tarjetas de una misma caja se siguen dibujando dentro de ella, y la tarjeta centrada permanece aparte, de modo que se ve de un vistazo cómo se relaciona con cada parte del paisaje. Mientras las relaciones están agrupadas, los cuatro carriles de capa se dejan de lado y las cajas se colocan según lo que conectan, lo que mantiene las conexiones cortas en lugar de recorrer todo el alto del diagrama; **Por capa** le devuelve las capas. Pase el ratón sobre una conexión para enumerar las relaciones agrupadas, o sobre una tarjeta para iluminar solo las suyas. Las cajas se pueden arrastrar como los carriles de capa, y sus tarjetas se mueven con ellas. **Crear diagrama** también funciona en una vista agrupada, con una advertencia que muestra primero; véase más abajo.
- **Mostrar etiquetas de relación** — El verbo de cada relación (*admite*, *usa*, …) se dibuja sobre su línea. Activado de forma predeterminada; desactívelo en el menú **Opciones de vista** para un lienzo más limpio en un panorama denso. Las líneas y sus puntas de flecha siguen mostrando qué se conecta con qué, y en qué dirección.
- **Mostrar valores de relación** — Muchas relaciones pueden cualificarse con un valor (p. ej. una aplicación *soporta* una capacidad como *Principal*, *Secundario* o *Sin soporte*). Cuando está activado (por defecto), estos valores aparecen entre corchetes junto a la etiqueta de la relación (*soporta [Principal]*) y se incluyen en las exportaciones de imagen. Desactívelo en el menú **Opciones de vista** para una vista más limpia; las relaciones sin valor no cambian en ningún caso. Los detalles de sí/no marcados también se muestran, de modo que una relación *CRUD* se lee *CRUD [Crear · Leer]*, solo con las casillas marcadas. Una etiqueta demasiado larga para una línea continúa en una segunda línea, con los valores debajo del verbo, en lugar de cortarse.
- **Estilo de línea** — Elija cómo se dibujan las líneas de conexión en reposo: **continua**, **punteada**, **discontinua** (predeterminada) o **trazo largo**, desde el menú **Opciones de vista**. Al pasar el cursor, la línea siempre se dibuja continua, y una dependencia interrumpida conserva sus propios trazos. En la notación **ArchiMate**, el estilo de línea solo se aplica a las relaciones sin asignación de ArchiMate: una línea dibujada como relación de ArchiMate conserva siempre la línea propia de esa relación.
- **Relaciones no vigentes**: una relación puede tener sus propias [fechas de ciclo de vida](card-details.md#when-a-relation-applies). En la fecha para la que se dibuja la vista —la de la línea de tiempo en este informe, hoy en todos los demás sitios—, una relación no vigente oculta la **ficha** a la que conduce, vista desde la ficha centrada, salvo que otra relación vigente llegue a esa ficha: la ficha se trata como una ficha planificada o retirada. La sección Dependencias de la ficha muestra el panorama de hoy, así que una ficha así simplemente no aparece; este informe la muestra atenuada y etiquetada cuando su interruptor **Previsualizar tarjetas planificadas** o **Conservar tarjetas retiradas** la mantiene. La línea hacia esa ficha se dibuja atenuada —en violeta con trazo punto-raya si la relación aún no ha empezado, en gris con puntos finos si ha terminado—, sea cual sea el estilo de línea, y al pasar el cursor se lee *Planificada · desde …* o *Finalizada el …* antes de su descripción. **Crear diagrama** toma las fichas y líneas dibujadas.
- **Reorganizar** — Arrastre una ficha para moverla dentro de su capa, o arrastre un **bloque de capa** completo para moverlo con todas sus fichas. **Restablecer vista** (en la barra de herramientas izquierda) restaura la disposición automática y borra cualquier exploración. Un bloque de capa crece por sí solo cuando arrastra una ficha contra su borde, de modo que una ficha puede moverse más allá de donde terminaba el bloque al principio. Vuelve a encogerse cuando devuelve la ficha, pero nunca por debajo de su tamaño original. Las cajas de **Agrupar relaciones** crecen y se encogen de la misma manera. **Crear diagrama** toma cada bloque con su tamaño actual, y **Restablecer vista** recupera los tamaños automáticos.
- **Fondo** — Alterne el fondo del lienzo entre cuadrícula, puntos y ninguno.
- **Exportar y pantalla completa** — Exporte el diagrama a **PNG** o **SVG**, o ábralo en **pantalla completa**.
- **Crear diagrama** — Convierta la vista actual en un nuevo diagrama editable en el [módulo de Diagramas](diagrams.md). Recrea las tarjetas, las relaciones y las cuatro capas de arquitectura, y cada forma permanece vinculada a su tarjeta de inventario. El enrutado de las conexiones también se conserva: las líneas mantienen los quiebros y los puntos de anclaje que calculó el informe, de modo que el diagrama se abre con el aspecto del informe en lugar de volver a enrutarse desde cero. El botón ofrece dos notaciones. La **notación estándar** dibuja las fichas y las líneas como lo hace el informe. La **notación ArchiMate** dibuja cada ficha cuyo tipo de ficha (o subtipo) está asignado a un elemento ArchiMate® como la forma ArchiMate 4 de ese elemento, en el color de su capa, y cada línea cuyo tipo de relación está asignado como esa relación ArchiMate, sin el verbo; una ficha o un tipo de relación sin asignación conserva el aspecto estándar, y los carriles de capa, las cajas y los conectores son los mismos en ambas. La elección es independiente de la **Notación** que se muestra en pantalla: cualquiera de las dos vistas ofrece ambas notaciones. Se le solicita un nombre y, a continuación, se le lleva directamente al nuevo diagrama, que se abre en la notación elegida. Disponible para los usuarios que pueden crear diagramas. Desde una vista con **Agrupar relaciones** activado, cada caja se convierte en el diagrama en un contenedor con sus tarjetas dentro —todavía vinculadas al inventario—, mientras que las conexiones entre cajas se dibujan como decoración con los recuentos de hoy: no siguen el inventario, no se pueden sincronizar y no se marcan cuando cambian las relaciones. Un diálogo lo indica antes de pedirle el nombre.

![Relaciones agrupadas por tipo de tarjeta](../assets/img/es/13c_dependencias_agregadas.png)

#### Notación ArchiMate {: #archimate-notation }

![La Layered Dependency View en notación ArchiMate](../assets/img/es/13d_dependencias_archimate.png)

Con **Notación** en **Notación ArchiMate** en el menú **Opciones de vista**, la Layered Dependency View dibuja el panorama como lo hace un [diagrama ArchiMate®](diagrams.md#archimate-notation), allí donde el metamodelo indica cómo:

- **Fichas como elementos de ArchiMate.** Una ficha cuyo tipo de ficha —o subtipo— está asignado a un elemento de ArchiMate en el [metamodelo](../admin/metamodel.md#archimate-mapping) se dibuja como ese elemento de ArchiMate 4 en el color de su capa: la misma forma y el mismo color que usa un diagrama ArchiMate en el módulo de Diagramas. La ficha conserva su nombre y las líneas de texto elegidas en **Mostrar en la tarjeta**, muestra el símbolo del elemento en su esquina superior derecha y el punto de ciclo de vida en su esquina superior izquierda (también en los idiomas de derecha a izquierda, ya que la forma no se refleja) y no lleva logotipo ni icono de tipo de ficha: la forma dice qué tipo de cosa es la ficha. Las formas conservan sus rellenos claros y su texto oscuro también en el tema oscuro.
- **Estados de la línea de tiempo en el contorno.** En la línea de tiempo, el propio contorno del elemento toma el color del estado: continuo para una ficha que entra en producción en la marca seleccionada, de trazo largo para una planificada o retirada; una ficha propuesta en el asistente TurboLens Architect tiene un contorno de trazo largo. Las insignias (*NUEVO*, *PRÓXIMA*, *RETIRADA*, …) y la atenuación se mantienen como en la notación estándar.
- **Relaciones como relaciones de ArchiMate.** Una relación cuyo tipo de relación está asignado a una relación de ArchiMate se dibuja con los extremos y los trazos de esa relación (Servicio, Realización, Asignación, Acceso, Flujo, Disparo, …) y no muestra ningún verbo; pase el cursor sobre la línea para leerla, junto con la dirección del flujo de la relación cuando la tiene y la relación no es *Flujo*. Los trazos propios de la relación prevalecen siempre sobre el **Estilo de línea** y sobre los trazos de una relación no vigente, de modo que una relación planificada, finalizada o interrumpida se sigue reconociendo por su color y su atenuación. Un tipo de relación asignado a *Flujo* apunta en el sentido en que va la dirección del flujo de la propia relación.
- **Todo lo demás se queda como está.** Un tipo de ficha o de relación sin asignación de ArchiMate, las líneas padre / hijo, los carriles de capa y, con **Agrupar relaciones** activado, las cajas y los conectores fusionados se ven exactamente igual que en la notación estándar, verbos incluidos.

Un administrador asigna los tipos de ficha, los subtipos y los tipos de relación en la [asignación de ArchiMate®](../admin/metamodel.md#archimate-mapping) del metamodelo. **Crear diagrama** sigue ofreciendo ambas notaciones, sea cual sea la que se muestra en pantalla.

## Informe de Costos { #cost-report }

![Informe de Costos](../assets/img/es/34_informe_costos.png)

El **Informe de Costos** proporciona un análisis financiero de su panorama tecnológico:

- **Vista de mapa de árbol** — Rectángulos anidados dimensionados por costo, con agrupación opcional (por ejemplo, por organización o capacidad)
- **Vista de gráfico de barras** — Comparación de costos entre componentes
- **Tipo de tarjeta** — Elija el tipo de tarjeta sobre el que se construye el informe (Aplicación, Componente TI, Proveedor, …).

Solo se listan y cuentan las fichas cuyos costes puede ver. Esto importa cuando a su rol se le deniega **Ver** en un tipo de ficha y un rol de parte interesada abre fichas sueltas de él: una ficha cuyos costes ese rol no muestra queda fuera de la lista, de los grupos y de los totales.

### Año fiscal

Los costes son anuales, por lo que el informe los muestra para **el año fiscal actual**, que un chip de la barra de herramientas indica, por ejemplo **Año fiscal actual: AF 2026** (o *AF 2025–2026* cuando su año fiscal no empieza en enero). El coste anual de una tarjeta cuenta **íntegramente** cuando el año fiscal actual se sitúa entre aquel en que la tarjeta pasa a **Activo** y aquel en que cae su **Fin de vida**, ambos incluidos. No se prorratea nada: una aplicación que se retira en noviembre sigue aportando todo su coste anual este año. Una tarjeta cuyo Fin de vida cayó en un año fiscal anterior no se cuenta.

Las fechas de ciclo de vida que faltan se interpretan igual que en los informes con viaje en el tiempo:

- **Sin fecha Activo, pero con fecha de Planificación o de Introducción** — la tarjeta sigue planificada y no se cuenta.
- **Sin fecha de Fin de vida** — la tarjeta cuenta a partir del año en que pasa a Activo.
- **Sin ninguna fecha de ciclo de vida** — la tarjeta cuenta.

La regla se aplica a toda la página — los totales, el mapa de árbol, la tabla, los agregados por **Origen de los costes** (un Componente TI retirado deja de sumar al total de su Aplicación) y el desglose — y el año fiscal figura en la cabecera impresa. No hay selector de otros años: una tarjeta tiene un único importe anual y los costes reales cambian de un año a otro, así que la misma cifra mostrada para otro año induciría a error. Un administrador define el mes en que empieza el año fiscal en [Configuración → General](../admin/settings.md).

**Iniciativas con líneas de presupuesto o de coste de PPM.** Los campos **Presupuesto** y **Coste real** de una iniciativa contienen el total de sus líneas de [PPM](ppm.md) de todos los ejercicios fiscales, por lo que el informe no los lee como el coste de un solo año. Cuando una iniciativa tiene líneas de presupuesto, su presupuesto cuenta solo las líneas del ejercicio fiscal actual; cuando tiene líneas de coste, su coste real cuenta solo las líneas fechadas en el ejercicio fiscal actual. Una línea de coste sin fecha no pertenece a ningún ejercicio fiscal y se excluye. La regla se aplica allí donde se lee el campo: la propia iniciativa, un acumulado de **Origen de los costes** sobre capacidades de negocio o aplicaciones y **A partes iguales**, que divide la cifra del año. Cuando algunas de sus líneas caen en otros ejercicios fiscales, la tabla y la información emergente del treemap añaden una nota —*De líneas de PPM · cuenta solo el año fiscal 2026 · … en todos los años*— con el año y el total de todas sus líneas de todos los años; con **A partes iguales** en un desglose, ese total se reparte igual que la cifra del año. Una iniciativa sin líneas de ese tipo cuenta tal cual la cifra almacenada en la tarjeta. Cuando el módulo PPM está activado y la cifra se escribió en la tarjeta, otra nota lo indica: es una cifra de todos los años contada íntegra, y añadir líneas de PPM la contaría por año fiscal. Una cifra que escribe un campo calculado no recibe nota y se toma tal cual; puede ser ya la cifra del año, por ejemplo una fórmula sobre `ppm.byYear` (véase [Cálculos](../admin/calculations.md)). Con el módulo PPM activado, los dos campos se llaman **Presupuesto (PPM)** y **Coste real (PPM)** en los selectores **Campo de coste** y **Origen de los costes**. Cada icono de ayuda y cada nota de la página se abre con un toque además de al pasar el cursor, y un toque en una nota junto al nombre de una tarjeta no abre la tarjeta. La tarjeta en sí sigue mostrando ese total de todos los años. La regla del ciclo de vida anterior sigue decidiendo si una iniciativa cuenta o no.

### Origen de los costes

Cuando el tipo de tarjeta seleccionado tiene al menos un tipo de relación que apunta a un tipo con un campo de coste, aparece un selector **Origen de los costes** junto a **Tipo de tarjeta**. Permite escoger de dónde proceden las cifras:

- **Directo (este tipo de tarjeta)** — opción por defecto; suma el campo de coste de las propias tarjetas mostradas. Úselo cuando consulte directamente *Aplicaciones* o *Componentes TI*.
- **Agregar desde tarjetas relacionadas** — marque una o varias entradas `Tipo · Campo` (por ejemplo `Aplicación · Coste anual total`, `Componente TI · Coste anual total`). El valor de cada tarjeta primaria pasa a ser la suma de ese campo en sus tarjetas relacionadas.

El selector es **de selección múltiple**, de modo que una misma consolidación puede combinar varios tipos relacionados. Por ejemplo, al consultar el **Proveedor** *Microsoft*, marcar a la vez `Aplicación · Coste anual total` y `Componente TI · Coste anual total` muestra la huella completa del proveedor —Teams, M365, Azure y cualquier otro componente suministrado por Microsoft— como una única cifra.

#### Atribución: Completa o A partes iguales

Dentro de un mismo rectángulo, nada se cuenta dos veces:

- Cada entrada es un par único `(tipo destino, campo de coste)`; la lista ofrece cada par exactamente una vez, incluso cuando varios tipos de relación alcanzan el mismo tipo destino.
- Dentro de un mismo par, una tarjeta conectada por varios tipos de relación contribuye con su coste una sola vez.

Entre rectángulos, una tarjeta relacionada puede estar vinculada a varias de las tarjetas mostradas: una iniciativa que mejora dos capacidades, un componente TI que da servicio a tres aplicaciones. El selector **Atribución**, junto al selector de Origen de los costes, decide cómo se cuenta una tarjeta así:

- **Completa** (predeterminada) — el coste total de la tarjeta relacionada cuenta en cada tarjeta mostrada con la que está vinculada. Es una vista de impacto: cada rectángulo muestra cuánto dinero depende de esa tarjeta. La cifra **Costo total** sigue contando cada tarjeta relacionada una sola vez, por lo que no es la suma de los rectángulos; una leyenda debajo lo indica. Un rectángulo cuyos orígenes se comparten con otras tarjetas indica cuántos en su información emergente, y la tabla lo marca con un icono de enlace.
- **A partes iguales** — el coste de la tarjeta relacionada se divide entre el número de tarjetas en servicio del tipo mostrado con las que está vinculada. Una iniciativa de 50.000 que mejora dos capacidades suma 25.000 a cada una, de modo que los rectángulos suman el total.

El reparto es una propiedad del panorama, no de la vista: limitar el informe a unas pocas tarjetas o profundizar en un rectángulo no lo cambia. Las tarjetas que usted no tiene permiso para ver nunca cuentan, ni como origen de coste ni en el número entre el que se divide un coste. La elección se guarda con el informe.

Un pequeño **icono de ayuda (?)** junto al selector explica las dos opciones de atribución al pasar el ratón.

La lista de opciones se genera a partir de su metamodelo —los tipos de relación y los campos de coste se descubren en tiempo de renderizado, de modo que cualquier tipo de tarjeta o relación personalizada que añada se convierte automáticamente en un Origen de los costes válido.

### Profundizar en un rectángulo

Siempre que haya al menos un Origen de los costes activo, los rectángulos del mapa de árbol son **clicables**. Al hacer clic en uno, el gráfico se sustituye por el desglose del coste de ese rectángulo: las tarjetas relacionadas que contribuyeron a su consolidación, dimensionadas por su coste directo. Sobre el gráfico aparece una ruta de navegación, p. ej. **Todas las Aplicaciones › NexaCore ERP**; haga clic en cualquier segmento para retroceder.

- **Un único Origen de costes activo** — el desglose muestra un mapa de árbol de las tarjetas relacionadas (por ejemplo, al hacer clic en *NexaCore ERP* con `Componente TI · Coste anual total` marcado se muestran los Componentes TI vinculados a NexaCore ERP, dimensionados por su coste anual).
- **Varios Orígenes de costes activos** — el desglose muestra **un mapa de árbol por origen, en paralelo** (1 columna en pantallas estrechas, 2 en pantallas amplias). Cada panel tiene su propio encabezado, su propio total y su propio `% del total` en la información sobre herramientas, de modo que los distintos tipos de tarjeta conservan su escala en lugar de mezclarse en un único gráfico.

Con **A partes iguales**, las tarjetas del desglose muestran su parte en el rectángulo en el que hizo clic, de modo que el total del panel coincide con el coste de ese rectángulo.

La selección de Origen de los costes y los demás filtros se conservan al profundizar, y el nivel de desglose forma parte de la configuración del informe guardado: guardar un informe mientras se está profundizando lo abre directamente en ese nivel. Sin un Origen de costes activo, hacer clic en un rectángulo abre en su lugar el panel lateral de la tarjeta (no hay nada que desglosar).

**Limitar a tarjetas concretas** — El chip contiguo al selector de tipo abre un selector: elija una o varias tarjetas y el treemap, los totales y la tabla se limitarán a esas y a todo lo que hay debajo. El chip se oculta mientras esté dentro de un rectángulo, ya que ese detalle le ha llevado a otro tipo de tarjeta; salga de él y el alcance seguirá ahí.

## Informe de Matriz

![Informe de Matriz](../assets/img/es/35_informe_matriz.png)

El **Informe de Matriz** crea una **cuadrícula de referencias cruzadas** entre dos tipos de fichas. Por ejemplo:

- **Filas** — Aplicaciones
- **Columnas** — Capacidades de Negocio
- **Celdas** — Indican si existe una relación (y cuántas)

Esto es útil para identificar brechas de cobertura (capacidades sin aplicaciones de soporte) o redundancias (capacidades soportadas por demasiadas aplicaciones).

Utilice el interruptor **Ocultar tarjetas sin relación** para ocultar las filas y columnas de las fichas que no tienen relaciones, conservando solo las fichas que participan en al menos una relación. La vista completa que muestra todas las fichas sigue siendo el comportamiento predeterminado.

### Qué muestra cada celda

El control **Visualización de celda** ofrece cuatro opciones:

- **Existe (punto)** — un punto allí donde exista una relación.
- **Recuento (mapa de calor)** — cuántas relaciones hay, sombreado según la densidad.
- **Valores (códigos)** — una letra con color por cada valor de relación, con una leyenda sobre la cuadrícula. Ideal para una matriz grande.
- **Valores (etiquetas)** — los nombres de los valores completos. Las columnas se ensanchan, así que conviene a una matriz más pequeña.

Las letras y los nombres provienen de los atributos que declaran sus tipos de relación, en su propio idioma. Una relación CRUD se lee `C R U D`; una relación de propiedad muestra sus propios valores. Añada un valor a un tipo de relación en el [metamodelo](../admin/metamodel.md) y aparecerá aquí sin más configuración. Una celda de grupo contraído siempre muestra un recuento, porque puede abarcar muchos valores distintos: expanda un nivel para verlos.

Una ficha con hijos en la jerarquía también puede tener relaciones propias. Cuando así ocurre, recibe una fila (o columna) propia etiquetada **(él mismo)** justo debajo de su encabezado de grupo, de modo que esas relaciones tengan dónde mostrarse en lugar de perderse entre el padre y sus hijos. Al contraer el nivel se cuentan en la celda del grupo junto con las de sus hijos.

### Filtrar por relación

La barra de filtros sobre la cuadrícula limita la matriz a las relaciones que le interesan:

- **Tipo de relación** — cuando los dos tipos de ficha están conectados en ambos sentidos.
- **Dirección** — si la ficha de la fila es el origen o el destino de la relación.
- **Valores** — un filtro por cada atributo que declaren los tipos de relación, incluido «(vacío)» para las relaciones cuyo valor nunca se estableció.

Al filtrar se vacían las celdas de las fichas que ya no coinciden, de modo que activar **Ocultar tarjetas que no coinciden** deja solo las que sí. Algunos ejemplos:

- Aplicación × Objeto de datos, filtrado por *Crear*: qué aplicaciones son el sistema de referencia de cada objeto de datos.
- Aplicación × Interfaz, filtrado por dirección: quién publica una interfaz y quién la consume.
- Organización × Aplicación, filtrado por *Propietario*: el mapa de propiedad, sin que los usuarios lo saturen.

### Encontrar brechas de cobertura

Dos tarjetas cuentan las fichas de cada eje que no tienen ninguna relación. **Mostrar solo brechas** reduce la cuadrícula exactamente a esas: las capacidades que nadie soporta, los objetos de datos que nadie mantiene.

### Moverse por una matriz grande

**Buscar fila** y **Buscar columna** filtran los ejes por nombre; un elemento padre permanece visible cuando alguno de sus hijos coincide. El botón de intercambio de la barra de título permuta los dos ejes.

### Exportar

La exportación a Excel genera dos hojas: la cuadrícula tal como aparece en pantalla y una fila por relación con sus valores repartidos en columnas, la hoja sobre la que construir una tabla dinámica. La exportación a PowerPoint captura la imagen.

**Limitar cada eje** — Cada eje tiene su propio chip junto a su selector de tipo, de modo que puede pedir *estas capacidades × estas aplicaciones*. Los indicadores sobre la cuadrícula siguen al alcance, así que las cifras siempre describen lo que está viendo. Cambiar el tipo de un eje borra su alcance; al transponer, los dos alcances se intercambian junto con los ejes.

## Informe de Calidad de Datos { #data-quality-report }

![Informe de Calidad de Datos](../assets/img/es/33_informe_calidad_datos.png)

El **Informe de Calidad de Datos** es un **panel de completitud** que muestra qué tan bien están completados los datos de su arquitectura. Basado en los niveles de importancia configurados en la pestaña **Calidad de datos** de cada tipo de tarjeta (cada campo más los factores integrados Descripción, Ciclo de vida, Relaciones obligatorias, Etiquetas obligatorias e Interesados):

- **Puntuación general** — Calidad de datos promedio en todas las fichas
- **Por tipo** — Desglose que muestra qué tipos de fichas tienen la mejor/peor completitud
- **Fichas individuales** — Lista de fichas con la calidad de datos más baja, priorizadas para mejora

Las tarjetas con un **campo obligatorio** o un atributo integrado obligatorio vacío, o con un rol de parte interesada obligatorio que nadie ostenta, siempre puntúan **0 %** — el cálculo ponderado solo se reanuda cuando todos los elementos obligatorios están completos — de modo que la lista de puntuaciones más bajas muestra exactamente las tarjetas a las que aún les faltan datos obligatorios.

### Profundizar en una cifra

Cada cifra del informe es una vía de entrada, no solo un dato:

- **Haga clic en un segmento de barra** en *Completitud por tipo*: se abre un panel a la derecha con las fichas de ese tipo en esa banda (Completo, Parcial o Mínimo).
- **Haga clic en una barra** de *Completitud media por tipo*, o en una fila de la vista de tabla, para listar todas las fichas de ese tipo.
- **Haga clic en el mosaico Huérfanos u Desactualizados** para listar las fichas tras ese recuento.

Desde el panel, haga clic en una ficha para abrir su panel de detalle, o pulse **Ver en el inventario** para continuar en el [Inventario](inventory.md), que llega agrupado por calidad de datos con la banda seleccionada desplegada y las demás plegadas al lado, de modo que pueda empezar a corregir registros de inmediato. Los paneles de Huérfanos y Desactualizados enlazan con el filtro de inventario correspondiente, en todos los tipos de ficha.

El informe termina con el gráfico **Cobertura de fin de vida**: para aplicaciones y componentes de TI, cuántos tienen un fin de vida vinculado desde endoflife.date, introducido a mano o sin registrar. Haz clic en un segmento para listar las fichas que hay detrás; desde el panel **Sin registrar**, **Ver en el inventario** abre exactamente esos componentes en el [Inventario](inventory.es.md), donde el filtro **Fin de vida** te permite trabajarlos.

## Informe de Fin de Vida (EOL)

![Informe de Fin de Vida](../assets/img/es/32_informe_eol.png)

El **Informe de EOL** muestra el estado de soporte de los productos tecnológicos vinculados a través de la función de [Administración de EOL](../admin/eol.es.md):

- **Distribución de estados** — Cuántos productos tienen Soporte, se Acercan a EOL o están en Fin de Vida
- **Línea temporal** — Cuándo los productos perderán soporte
- **Priorización de riesgos** — Enfóquese en componentes de misión crítica que se acercan a EOL
- **Origen** — Cada elemento procede de endoflife.date, de uno de sus [productos EOL personalizados](../admin/eol.es.md) (con la insignia **Producto personalizado**) o de una fecha de fin de vida introducida a mano (con la insignia **Manual**). El filtro **Origen** limita el informe a uno de ellos.
- **Sin datos de fin de vida** — Fichas de un tipo que realiza el seguimiento del fin de vida (Aplicaciones y Componentes de TI, salvo que un administrador lo [haya cambiado](../admin/eol.md#fin-de-vida-en-otros-tipos-de-ficha)) sin enlace a endoflife.date (ni a un producto EOL personalizado) ni fecha de fin de vida propia. Aparecen con el estado **Sin datos de fin de vida**; pulse el mosaico del mismo nombre para ver solo esos, y púlselo de nuevo para recuperar el resto. Una fecha mantenida a mano en el ciclo de vida cuenta como registrada, así que un componente ya evaluado no vuelve a aparecer aquí.

## Informes Guardados

![Galería de Informes Guardados](../assets/img/es/36_informes_guardados.png)

Guarde cualquier configuración de informe para acceso rápido. Los informes guardados incluyen una vista previa en miniatura y pueden compartirse en toda la organización.

## Exportar Informes

Todos los informes admiten **Exportar a Excel (.xlsx)** y **Exportar a PowerPoint (.pptx)** desde el menú **⋮** de la barra de título (junto a Imprimir y Copiar enlace); el [Informe de la iniciativa](ppm.md#initiative-report) solo ofrece PowerPoint.

- **Excel** — Genera una hoja por cada tabla de datos visible, con columnas dimensionadas automáticamente y formato de moneda / número preservado. Cambie a la **vista de tabla** antes de exportar para capturar las filas subyacentes.
- **PowerPoint** — Crea una presentación cuya primera diapositiva combina el título del informe, la marca de tiempo de generación, el resumen de filtros activos y el gráfico en vivo con calidad de presentación. En los informes con gráficos largos (como los informes de Portafolio, Mapa de Capacidades, Ciclo de Vida y Calidad de Datos), un gráfico que no cabe en una diapositiva continúa en las siguientes, dividido entre filas; las tablas de datos en sí van a la exportación a Excel.

Mientras se genera una exportación, el botón **⋮** muestra un indicador de carga; si falla, un mensaje lo indica y puede volver a intentarlo.

Los filtros y agrupaciones activos en el momento de la exportación se registran en la diapositiva de título o en la cabecera, manteniendo las exportaciones autoexplicativas.

## Mapa de Procesos

El **Mapa de Procesos** visualiza el panorama de procesos de negocio de la organización como un mapa estructurado, mostrando las categorías de procesos (Gestión, Principal, Soporte) y sus relaciones jerárquicas.

**Limitar a procesos concretos** — El chip contiguo a *Profundidad de visualización* abre un selector: elija uno o varios procesos y el mapa mostrará solo esos y todo lo que hay debajo. Los subprocesos se incluyen automáticamente y la **Profundidad de visualización** se cuenta desde su selección. El zoom con un clic sigue funcionando, ahora dentro del alcance. Es un control distinto de la fila **Alcance** de abajo, que filtra por Organización o Contexto de negocio relacionado.
