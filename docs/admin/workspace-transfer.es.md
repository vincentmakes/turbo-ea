# Transferencia de workspace

La Transferencia de workspace (**Administración → Configuración → Migración → Transferencia de workspace**) traslada un workspace completo de Turbo EA de una instancia a otra como un único paquete autocontenido. El caso de uso principal: construye un workspace en una instancia **local** y necesita promover todo a **Producción**.

![Transferencia de workspace](../assets/img/es/58_transferencia_espacio_trabajo.png)

## Qué se incluye

La exportación captura el workspace completo como un paquete `.zip` que contiene un libro de Excel (todos los datos estructurados, una hoja por dominio) y, cuando corresponde, una carpeta `assets/` para archivos no estructurados:

- **Metamodelo** — tipos de tarjeta y tipos de relación, incluidos todos los campos personalizados, subtipos, secciones y traducciones.
- **Configuración** — roles, roles de partes interesadas por tipo, grupos de etiquetas y etiquetas, campos calculados, principios de EA y regulaciones de cumplimiento.
- **Ajustes** — moneda, formato de fecha, indicadores de funciones, personalización de la pantalla de inicio de sesión, idiomas habilitados, periodos de retención, qué tipos de ficha ofrecen sugerencias de IA y las demás preferencias del espacio de trabajo. No los ajustes que conectan una instancia con el exterior: consulte [Qué nunca se incluye](#que-nunca-se-incluye).
- **Usuarios** — correo electrónico, nombre para mostrar, rol e indicador de actividad (se usan para revincular la propiedad y las asignaciones en el destino). Sin contraseñas ni identidades SSO.
- **Inventario** — cada tarjeta (con su jerarquía, ciclo de vida y atributos), etiquetas de tarjeta y relaciones.
- **Contexto de tarjeta** — partes interesadas, enlaces a documentos, comentarios, tareas pendientes y archivos adjuntos.
- **Datos de módulos** — BPM (diagramas de proceso, elementos, versiones de flujo, evaluaciones), PPM (informes de estado, costes, presupuestos, riesgos, tareas, WBS, dependencias), el registro de riesgos de GRC (riesgos, tareas de mitigación y sus ocurrencias, enlaces a tarjetas), los hallazgos de cumplimiento de GRC (con las ejecuciones de análisis a las que hacen referencia), decisiones de arquitectura (con sus vínculos a diagramas de dibujo libre) y Statements of Architecture Work (con las imágenes de su texto), diagramas de dibujo libre, informes guardados, marcadores (vistas guardadas del inventario, incluidas sus comparticiones), portales web y encuestas.
- **Activos** — los archivos adjuntos binarios, las imágenes del texto de decisiones y SoAW, el XML de diagramas y BPMN, y el logo/favicon viajan como archivos separados dentro de la carpeta `assets/` del paquete.

## Qué nunca se incluye

**La forma en que una instancia inicia sesión, accede a su proveedor de IA y envía correo pertenece a esa instancia.** Nada de ello se escribe en un bundle, y una importación nunca lo modifica en el destino:

- **Inicio de sesión único (SSO)** — toda la configuración: proveedor, ID de cliente, tenant o dominio, los endpoints OIDC, si el SSO está activado y la asignación de roles del directorio.
- **Proveedor de IA** — si la IA está activada, el proveedor, su URL, el modelo y la versión de la API. (Qué tipos de ficha ofrecen sugerencias y el interruptor de los análisis de cartera son preferencias del espacio de trabajo y sí se transfieren.)
- **Correo electrónico** — toda la configuración: método de envío, host SMTP, puerto, usuario y remitente, el tenant y el cliente OAuth, y la **URL base pública** usada en los enlaces que envía Turbo EA.
- **Interruptores de acceso** — el autorregistro y el interruptor de la integración MCP.
- **Todas las contraseñas y claves** — la contraseña SMTP, el secreto de cliente SSO, la clave de API del proveedor de IA, los secretos OAuth del correo y los secretos de las extensiones.
- **ServiceNow** — conexiones, credenciales y asignaciones.

Así, una instancia de producción sigue iniciando sesión con su propio proveedor de identidad y enviando correo con su propio servidor después de importar un bundle de una instancia de pruebas, y un bundle no dice nada de dónde inicia sesión el origen. Un destino nuevo se configura a mano en **Admin → Ajustes**; las contraseñas y claves no se podrían transferir en ningún caso, porque los valores cifrados están vinculados a la `SECRET_KEY` de la instancia de origen.

!!! note "Bundles de la versión 2.239.0 o anterior"
    Un bundle exportado antes de la 2.239.1 todavía contiene los ajustes de SSO, IA y correo del origen (sin contraseñas ni claves). Importarlo en la 2.239.1 o posterior los ignora. Para dejarlos también fuera del propio archivo, vuelva a exportar desde un origen actualizado.

Algunos otros elementos se quedan atrás por diseño:

- **Estado de los avisos** — lo que la instancia comprobó y anunció por última vez sobre actualizaciones y nuevas extensiones.
- **Los resultados de análisis de TurboLens** (análisis de proveedores, clústeres de duplicados, evaluaciones de modernización, evaluaciones de arquitectura guardadas) y el historial de KPI del panel son locales a la instancia — vuelva a ejecutar los análisis en el destino. Los hallazgos de cumplimiento son la excepción y sí se transfieren.
- **El historial de versiones de los diagramas.** Cada diagrama se transfiere tal como está ahora; sus versiones anteriores se quedan en el origen, ya que multiplicarían por veinte, como máximo, el tamaño del paquete por cada diagrama. En el destino, el historial empieza con el siguiente guardado del diagrama.
- **Las extensiones instaladas y la licencia de extensión.** Lo que una extensión añadió a su espacio de trabajo sí viaja — sus campos y secciones en los tipos de ficha, los valores en las fichas y sus cálculos —, pero la extensión instalada en sí no. Instálela de nuevo en el destino desde **Admin → Extensiones** y, para una extensión de pago, pegue otra vez la licencia; el ID de instancia viaja con el paquete, así que la licencia sigue siendo válida. La vista previa de la importación y su resultado listan cada extensión que usa el espacio de trabajo y que no está instalada en el destino, con un enlace a **Admin → Extensiones**.
- **El estado local del navegador** nunca se transfiere: el orden ad hoc de columnas de la cuadrícula del inventario vive en el almacenamiento local de su navegador, no en la base de datos. El diseño de columnas que guardó **dentro de una vista guardada** sí se transfiere con la vista.

## Exportar

1. Abra **Administración → Configuración → Migración → Transferencia de workspace**.
2. (Opcional) marque **Incluir tarjetas archivadas** para añadir el inventario archivado al paquete.
3. Haga clic en **Exportar paquete**. Su navegador descarga `workspace_export_<timestamp>.zip`.

## Importar

1. En la instancia de **destino**, abra **Administración → Configuración → Migración → Transferencia de workspace**.
2. Bajo **Importar workspace**, haga clic en **Elegir paquete…** y seleccione el `.zip` que exportó.
3. Turbo EA analiza el paquete y muestra una **vista previa de simulación** — una tabla por sección de cuántas entidades se crearían, actualizarían, omitirían o están en conflicto. Aún no se escribe nada.
4. Revise la vista previa y, a continuación, haga clic en **Aplicar importación**.

La importación es **idempotente**: el metamodelo y la configuración se emparejan por clave, las tarjetas por id externo o por tipo + ruta de jerarquía, y los usuarios por correo electrónico. Volver a importar el mismo paquete es seguro — las entidades ya presentes se omiten en lugar de duplicarse. Los tipos de metamodelo built-in existentes conservan su identidad; solo se fusiona su esquema editable. Esto también vale para las tarjetas archivadas incluidas en el paquete: se reconocen en lugar de crearse de nuevo.

### Cómo leer la vista previa

- **«Omitido» significa «ya presente — no se requiere ninguna acción».** En una instalación nueva verá normalmente omisiones para el contenido que se distribuye con Turbo EA (roles de partes interesadas, tipos de recurso, ajustes predeterminados), porque la copia del paquete es idéntica a lo que el destino ya tiene. Expanda una fila de sección (la flecha de la izquierda) para ver el desglose por motivo y cualquier mensaje de conflicto o de fallo.
- **Omitido por falta de un permiso.** Los roles, los permisos, los usuarios nuevos, las asignaciones de partes interesadas y los portales web requieren [permisos adicionales](#permissions). Lo que no puede importar se cuenta como conflicto, con un mensaje que indica qué permiso falta; el resto del paquete se importa.
- **Las imágenes se comprueban.** Un logotipo, favicon o logotipo de ficha que no sea realmente una imagen PNG, JPEG, GIF o WebP se omite y se notifica.
- **Aviso de versión.** La vista previa muestra desde qué versión de Turbo EA se exportó el paquete y advierte cuando difiere de la instancia que importa. La advertencia es solo informativa — la importación se ejecuta igualmente — pero exportar e importar en la misma versión es la vía más segura.
- **Las referencias siguen a las tarjetas.** Las tarjetas, relaciones y etiquetas reciben nuevos identificadores internos en el destino. Todo lo que las referencia — las tarjetas y relaciones dibujadas en un diagrama, las tarjetas vinculadas y los procesos llamados de un flujo de proceso, el alcance y los filtros de un informe guardado, los destinatarios y respuestas de una encuesta, el filtro de etiquetas de un portal o de una vista guardada, el enlace de una tarea — se traduce a los identificadores del destino. Despliegue una sección para ver el desglose **Referencias**. Una entrada contada como *no incluida en el paquete* apunta a una tarjeta archivada o eliminada en el origen y se deja como estaba; marque **Incluir tarjetas archivadas** al exportar para llevar las tarjetas archivadas y todo lo vinculado a ellas.
- **Paquetes de una versión anterior.** Un paquete exportado antes de Turbo EA 2.158.13 no incluye identificadores internos. Sus diagramas se vuelven a vincular por tipo de tarjeta y nombre, usando las tarjetas vinculadas a cada diagrama para distinguir dos tarjetas con el mismo nombre; una forma que sigue coincidiendo con varias tarjetas se deja sin cambios y se indica en los mensajes. Las demás referencias de un paquete así no se pueden traducir: si puede, vuelva a exportar desde un origen con 2.158.13 o posterior.
- **Reparar una importación anterior.** Si importó un paquete con una versión anterior y sus diagramas muestran ahora sus tarjetas como eliminadas, vuelva a importar el mismo paquete. Las filas que siguen exactamente como las dejó la primera importación se reparan y se cuentan como *Filas de una importación anterior reparadas*; lo que se haya editado desde entonces no se toca.

## Después de importar

- En un destino **nuevo**, configure el inicio de sesión único, el proveedor de IA y el correo en sus pestañas de ajustes, y decida si el autorregistro y MCP están activados. Un destino que ya los tenía los conserva; no hay nada que volver a introducir.
- Los usuarios que el destino aún no tiene se crean **desactivados**, porque las contraseñas nunca se transfieren. La vista previa y el resultado de la importación indican cuántos son; actívelos en **Administración → Usuarios** según sea necesario.
- **Los datos propiedad del usuario siguen al usuario, emparejado por correo electrónico.** Las tareas pendientes, las vistas guardadas, los favoritos y otros datos personales pertenecen a la cuenta cuyo correo electrónico coincide con el del paquete. Si inicia sesión en el destino con un correo distinto al que usó en el origen, sus elementos personales parecerán haber desaparecido — están vinculados a la cuenta coincidente (posiblemente desactivada). Inicie sesión con el mismo correo, o active la cuenta coincidente en **Administración → Usuarios**.
- Las vistas guardadas privadas solo son visibles para su propietario; las vistas compartidas y públicas siguen sus ajustes de visibilidad.

## Empezar de cero

No existe una función integrada de «deshacer importación». Para restablecer una instancia de destino y volver a importar desde cero, reiníciela una vez con `RESET_DB=true` (elimina y vuelve a crear todas las tablas y, a continuación, vuelve a sembrar los datos), y después vuelva a establecer `RESET_DB=false` **antes** del siguiente reinicio para no borrar los datos recién importados.

## Permisos { #permissions }

La Transferencia de workspace está protegida por dos permisos dedicados, ambos concedidos a los administradores:

- `admin.export_workspace` — exportar el paquete.
- `admin.import_workspace` — previsualizar y aplicar una importación.

Una importación no hace nada que quien importa no pudiera hacer en la aplicación: lo que decide quién puede hacer qué, o quién puede leer el espacio de trabajo, requiere el permiso de la página donde se configura. Solo cuentan los derechos que se tenían antes de la importación, no los que trae el paquete. Los administradores los tienen todos; para un rol personalizado que puede importar:

| Parte del paquete | Requiere además | Sin él |
|--------------------|------------|------------|
| Roles | `admin.roles` | No se crea ni se modifica ningún rol |
| Permisos por rol sobre tipos de ficha, permisos de roles de partes interesadas | `admin.metamodel` | Se quedan como están en el destino. Un tipo de ficha nuevo no tiene excepciones, un rol de parte interesada nuevo no concede nada y un rol de parte interesada archivado sigue archivado |
| Usuarios que no existen en el destino | `admin.users` | No se crean. Los usuarios existentes se siguen emparejando |
| Partes interesadas en fichas | `stakeholders.manage`, o un rol de parte interesada en esa ficha que pueda gestionar sus partes interesadas | La asignación se omite |
| Asignaciones a un rol de parte interesada archivado o desconocido | `admin.metamodel` | La asignación se omite |
| Portales web nuevos | `web_portals.manage` | Llegan como borradores cerrados, véase más abajo |
| Los filtros de partes interesadas de un portal web nuevo | `stakeholders.view` sobre el tipo de ficha del portal | El portal llega sin su preajuste de partes interesadas y sin el filtro de partes interesadas para visitantes, y sin publicar si el preajuste limitaba las fichas que muestra |

Un **borrador cerrado** no está publicado, pide a los visitantes que inicien sesión y tiene desactivados el presupuesto, las personas, los vínculos de los elementos de proceso y el filtro de partes interesadas para visitantes. Antes de publicar uno, ábralo en [Portales web](web-portals.md) y revise lo que muestra: sus campos, partes interesadas y relaciones.

La ejecute quien la ejecute, una importación nunca:

- concede ni retira el acceso administrativo completo;
- cambia el rol de un usuario que ya existe;
- cambia ni elimina una asignación de parte interesada ya existente;
- cambia si un portal existente está publicado, quién puede abrirlo o qué muestra.
