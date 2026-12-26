# Usuarios y Roles

![Gestión de Usuarios y Roles](../assets/img/es/21_admin_usuarios.png)

La página **Usuarios y Roles** tiene dos pestañas: **Usuarios** (gestionar cuentas) y **Roles** (gestionar permisos).

#### Tabla de Usuarios

La lista de usuarios es un **AG Grid** (el mismo diseño Quartz utilizado en la página de [Inventario](../guide/inventory.md)) con una barra lateral de filtros redimensionable a la izquierda. Las columnas mostradas son:

| Columna | Descripción |
|---------|-------------|
| **Nombre** | Nombre visible del usuario |
| **Correo** | Dirección de correo electrónico (utilizada para iniciar sesión) |
| **Rol** | Rol asignado (seleccionable directamente mediante un desplegable) |
| **Autenticación** | Método de autenticación: «Local», «SSO», «SSO + Contraseña» o «Configuración pendiente» |
| **Último acceso** | Fecha y hora del último inicio de sesión del usuario o del último uso de una sesión iniciada (una sesión que queda abierta en el navegador se renueva sola cada pocos minutos). Muestra «—» si el usuario nunca ha iniciado sesión. |
| **Estado** | Activo o Desactivado |
| **Acciones** | Editar, activar/desactivar o eliminar el usuario |

#### Barra Lateral de Filtros

Una barra lateral de dos pestañas (**Filtros** y **Columnas**) se sitúa a la izquierda de la cuadrícula:

- **Búsqueda** — coincidencia de subcadena por nombre y correo.
- **Rol** — chips de selección múltiple con el color del rol, para que puedas acotar a, por ejemplo, «todos los miembros + visualizadores».
- **Estado** — Activo / Desactivado.
- **Método de autenticación** — Local / SSO / SSO + Contraseña / Configuración pendiente.
- **Solo configuración de contraseña pendiente** — interruptor rápido para encontrar usuarios invitados que aún no han completado el onboarding.
- Pestaña **Columnas** — mostrar/ocultar columnas individuales.

El estado del filtro, las columnas visibles, el ancho de las columnas, el ancho de la barra lateral y su estado plegado se persisten **por usuario** en `localStorage` bajo la clave `turboea_usersAdmin` — sobreviven a cierres de sesión y recargas de página. **Restablecer** → **Restablecer anchos** en la pestaña **Columnas** devuelve todas las columnas a su ancho predeterminado, y una celda cuyo texto está cortado muestra todo al pasar el cursor por encima.

#### Crear un Usuario

1. Haga clic en el botón **Crear usuario** (esquina superior derecha). Enviar un correo de invitación es solo una opción del diálogo — la acción principal es crear la cuenta.
2. Complete el formulario:
   - **Nombre** (obligatorio): El nombre completo del usuario
   - **Correo electrónico** (obligatorio): La dirección de correo que utilizará para iniciar sesión
   - **Contraseña** (opcional): Déjela en blanco para que el usuario elija su propia contraseña en el primer inicio de sesión. Si SSO está habilitado, un usuario sin contraseña puede iniciar sesión a través de su proveedor SSO en su lugar
   - **Rol**: Seleccione el rol a asignar (Administrador, Miembro, Visor o cualquier rol personalizado). El rol marcado como **Predeterminado** en la pestaña **Roles** aparece preseleccionado.
   - **Enviar correo de invitación**: Marque esta opción para enviar un correo de notificación al usuario con instrucciones de acceso
3. Haga clic en **Crear usuario** para crear la cuenta.

**Lo que sucede internamente:**
- Se crea una cuenta de usuario en el sistema
- También se crea un registro de invitación SSO, de modo que si el usuario inicia sesión a través de SSO, recibirá automáticamente el rol preasignado
- Si no se establece contraseña (una cuenta con «Configuración pendiente»), se genera un enlace de un solo uso para establecerla. Es válido durante **7 días**. Cuando marca **Enviar correo de invitación**, se entrega como enlace para establecer la contraseña; de lo contrario, el usuario establece su contraseña en el primer acceso mediante la opción **¿Olvidó su contraseña?** de la página de inicio de sesión, que funciona aunque nunca haya tenido una

**Cuánto funciona un enlace de invitación:** siete días. Deja de funcionar antes si se cambia la dirección de correo de la cuenta, o si la cuenta pasa a SSO, se desactiva o supera su fecha de fin de acceso. Volver a enviar la invitación desde la fila del usuario, o usar **¿Olvidó su contraseña?** en la página de inicio de sesión, crea un enlace nuevo y anula el anterior. **¿Olvidó su contraseña?** no envía nada a una cuenta SSO, que no tiene contraseña que restablecer.

#### Editar un Usuario

Haga clic en el **icono de edición** en cualquier fila de usuario para abrir el diálogo de edición. Puede cambiar:

- **Nombre** y **Correo electrónico**
- **Método de autenticación** (visible solo cuando SSO está habilitado): Cambiar entre «Local» y «SSO». Esto permite a los administradores convertir una cuenta local existente a SSO, o viceversa. Al cambiar a SSO, la cuenta se vinculará automáticamente cuando el usuario inicie sesión a través de su proveedor SSO
- **Contraseña** (solo para usuarios locales): Establecer una nueva contraseña. Dejar en blanco para mantener la contraseña actual. Una contraseña nueva cierra la sesión del usuario en todas partes, igual que un cambio del método de autenticación (véase [Cuánto dura una sesión](operations.md#how-long-a-session-lasts))
- **Rol**: Cambiar el rol del usuario a nivel de aplicación

!!! note "No puede degradarse ni desactivarse a sí mismo"
    En su propia fila, la lista **Rol** y el botón **Desactivar** están deshabilitados, y la API también rechaza ambos cambios. Un administrador que abandona su propio rol pierde las pantallas de administración con ese mismo clic, y solo otro administrador puede devolvérselas. Para ceder el puesto, pida a un segundo administrador que le cambie el rol. Si ya nadie puede iniciar sesión como administrador, siga [Recuperar el acceso de administrador](operations.md#recovering-administrator-access).

#### Vincular una Cuenta Local Existente a SSO

Si un usuario ya tiene una cuenta local y su organización habilita SSO, el usuario verá el error «Ya existe una cuenta local con este correo electrónico» cuando intente iniciar sesión a través de SSO. Para resolver esto:

1. Vaya a **Admin > Usuarios**
2. Haga clic en el **icono de edición** junto al usuario
3. Cambie el **Método de autenticación** de «Local» a «SSO»
4. Haga clic en **Guardar cambios**
5. El usuario ahora puede iniciar sesión a través de SSO. Su cuenta se vinculará automáticamente en el primer inicio de sesión con SSO

También se rechaza una cuenta que ya esté vinculada a otra identidad en el proveedor. Consulte [Las cuentas se vinculan a una sola identidad](sso.md#sso-account-link) para saber cómo restablecer el vínculo.

#### Operaciones masivas

Use las casillas de las filas en la tabla de usuarios para seleccionar varios usuarios a la vez. Aparece una barra de acciones encima de la tabla con estas opciones:

- **Cambiar rol** — asignar un único rol a todos los usuarios seleccionados
- **Activar** / **Desactivar** — alternar `is_active` para la selección
- **Eliminar** — eliminar definitivamente los usuarios seleccionados (solo se eliminan los desactivados; los usuarios activos de la selección se omiten con una explicación)

La salvaguarda del «último administrador» se aplica: los cambios de rol masivos que dejarían sin ningún administrador activo se rechazan. Lo mismo ocurre al desactivar o eliminar al último administrador. Por la misma razón, su propia cuenta se omite en los cambios de rol y las desactivaciones masivas.

Eliminar un usuario, individualmente o de forma masiva, también lo quita de todas las fichas en las que ostenta un rol de parte interesada. Cada retirada queda registrada en la pestaña **Historial** de esa ficha, y la puntuación de calidad de datos de la ficha se recalcula de inmediato: a una ficha cuyo único titular de un [rol de parte interesada obligatorio](metamodel.md#required-stakeholder-roles) se eliminó le falta entonces ese rol.

#### Importar usuarios desde una hoja de cálculo

1. Haga clic en el botón **Importar** (arriba a la derecha). El asistente se abre con un área de arrastrar y soltar para archivos `.xlsx`.
2. Suelte o seleccione un archivo de Excel. Las columnas esperadas son:

   | Columna | Obligatoria | Descripción |
   |---------|-------------|-------------|
   | `email` | Sí | Se usa como identidad del usuario (no distingue mayúsculas y minúsculas). |
   | `display_name` | Sí | Nombre completo que se muestra en la aplicación. |
   | `role` | No | Clave de rol (p. ej. `admin`, `member`, `viewer`). Por defecto `viewer` si está vacío. |
   | `password` | No | Solo cuentas locales. Deje en blanco para que los invitados establezcan su contraseña mediante el enlace de invitación. |
   | `locale` | No | Idioma de la interfaz (p. ej. `en`, `de`, `fr`). |
   | `is_active` | No | `TRUE` / `FALSE` — sobrescribe el estado activo de los usuarios existentes. |

3. El asistente valida el archivo y muestra un informe: filas por crear, filas por actualizar (con un diff por campo), errores que bloquean la importación y avisos que no lo hacen.
4. Si hay filas nuevas, active **Enviar correos de invitación a los nuevos usuarios**. Cuando está activo, cada nuevo usuario recibe un correo de invitación con un enlace para iniciar sesión o establecer la contraseña.
5. Haga clic en **Importar** para aplicar. Una barra de progreso muestra el estado por fila; la pantalla final lista creaciones, actualizaciones y errores.

La forma más rápida de empezar es pulsar primero **Exportar**, editar el `.xlsx` resultante y volver a importar el mismo archivo — el asistente detectará los correos existentes como actualizaciones en lugar de creaciones.

#### Exportar la lista de usuarios

Haga clic en el botón **Exportar** (arriba a la derecha) para descargar la lista de usuarios filtrada como un archivo de Excel (`users_export_YYYY-MM-DD_HHMM.xlsx`). La exportación respeta los filtros y términos de búsqueda de la barra lateral, por lo que puede limitar la exportación a un subconjunto (p. ej. solo los usuarios invitados o solo un rol).

#### Invitaciones Pendientes

Debajo de la tabla de usuarios, una sección de **Invitaciones pendientes** muestra todas las invitaciones que aún no han sido aceptadas. Cada invitación muestra el correo electrónico, el rol preasignado y la fecha de invitación. Puede revocar una invitación haciendo clic en el icono de eliminar.

#### Roles

![Gestión de Roles](../assets/img/es/39_admin_roles.png)

La pestaña **Roles** permite gestionar los roles a nivel de aplicación. Cada rol define un conjunto de permisos que controlan lo que los usuarios con ese rol pueden hacer. Roles predeterminados:

| Rol | Descripción |
|-----|-------------|
| **Administrador** | Acceso total a todas las funciones y administración |
| **BPM Admin** | Permisos completos de BPM más acceso al inventario, sin configuración de administración |
| **Miembro** | Crear, editar y gestionar fichas, relaciones y comentarios. Sin acceso de administración |
| **Visor** | Acceso de solo lectura en todas las áreas |

Se pueden crear roles personalizados con control granular de permisos sobre inventario, relaciones, partes interesadas, comentarios, documentos, diagramas, BPM, informes y más.

Un rol puede marcarse como rol **predeterminado**. Toda cuenta nueva empieza con él: los usuarios que se registran o inician sesión por primera vez mediante SSO, los usuarios invitados desde la pestaña **Partes interesadas** de una ficha y el rol preseleccionado en el diálogo **Crear usuario**. Un rol con acceso administrativo completo no puede ser el predeterminado.

**Comentar decisiones de arquitectura** (`adr.comment`) y **Comentar documentos SoAW** (`soaw.comment`) permiten a un rol publicar, responder, resolver y reabrir hilos en la discusión de una decisión o de una Declaración de Trabajo de Arquitectura. Ambos están activados para los roles Administrador, BPM Admin y Miembro, y desactivados para Visor; en una instalación actualizada, todos los roles existentes que ya podían editar o firmar esos documentos los recibieron. Los firmantes de un documento siempre pueden comentarlo, sea cual sea su rol. Véase [Discusión](../guide/grc.md#decision-discussion).

Algunos permisos funcionan juntos, porque el cambio que permiten decide quién puede iniciar sesión, qué puede hacer un rol o qué dice una ficha:

- **Ajustes** (`admin.settings`): el envío de correo (todo salvo la dirección del remitente), el proveedor de identidad y el autorregistro requieren además **Gestionar usuarios** (`admin.users`).
- **Importación de espacio de trabajo** (`admin.import_workspace`): los roles solo se importan con `admin.roles`, los permisos sobre tipos de ficha y los roles de partes interesadas solo con `admin.metamodel`, y los usuarios nuevos solo con `admin.users`; las asignaciones de partes interesadas y los portales web necesitan también sus propios permisos. Véase [Transferencia de espacio de trabajo](workspace-transfer.md#permissions).
- **Encuestas** (`surveys.manage`): aplicar una respuesta requiere además el derecho a hacer ese cambio en la ficha.
- **PPM** (`ppm.view`, `ppm.manage`): el presupuesto y los costes de un proyecto requieren además el derecho a ver los costes de su ficha (`costs.view`, o un rol de parte interesada que los muestre).
- **Tareas de otros usuarios** (`admin.todos`): necesario para listar las tareas de todos, en la aplicación y mediante la API.

**Ver como rol…** en el menú de usuario (`admin.impersonate`) muestra la aplicación tal como la ve otro rol. Un usuario con acceso administrativo completo puede elegir cualquier rol excepto Admin; los demás solo un rol que no tenga ningún permiso que le falte a su propio rol. Termina en cuanto el rol del propio usuario cambia o pierde el permiso.

El permiso **Gestionar los paneles de la página de inicio** (`admin.dashboards`, concedido por defecto al rol Admin) permite a un rol personalizar la página de inicio: editar los widgets y el diseño de cada panel; crear, duplicar, ocultar, reordenar, restablecer y eliminar paneles, y elegir qué roles ven cada uno. Ver un panel no requiere ningún permiso especial: cada widget que contiene sigue exigiendo el suyo (por ejemplo, `reports.ea_dashboard` para los gráficos de Resumen). Véase [Personalizar paneles](../guide/dashboard.md#customizing-dashboards).

Los permisos se aplican tanto a la barra de direcciones como al menú. Una página que un rol no puede abrir muestra el aviso **Acceso denegado** con un enlace de vuelta al panel, tanto si se llega desde la navegación como desde un marcador o un enlace compartido: ocultar una entrada de menú y bloquear la página son siempre la misma decisión.

Los permisos de un rol se aplican de forma predeterminada a todos los tipos de ficha. Un administrador puede restringirlos por tipo de ficha — permitiendo o denegando **Ver**, **Crear**, **Editar**, **Archivar** y **Eliminar** — en la pestaña **Permisos** del tipo de ficha en el [Metamodelo](metamodel.md#permissions). Así se permite que cualquiera cree Aplicaciones mientras las Organizaciones y las Iniciativas quedan reservadas a un equipo central. Denegar **Ver** va más allá: las fichas de ese tipo desaparecen para el rol en todas partes, salvo aquellas en las que sus usuarios tienen un rol de parte interesada (consulte [Ocultar un tipo de ficha a un rol](metamodel.md#hiding-a-card-type-from-a-role)).

#### Desactivar un Usuario

Haga clic en el **icono de alternancia** en la columna de Acciones para activar o desactivar un usuario. Los usuarios desactivados:

- No pueden iniciar sesión y se les cierra la sesión de inmediato, incluidas las herramientas de IA
- Conservan sus datos (fichas, comentarios, historial) para fines de auditoría
- Pueden ser reactivados en cualquier momento

#### Bloqueo de cuenta

Cinco inicios de sesión con contraseña fallidos seguidos bloquean una cuenta local durante **15 minutos**; hasta entonces se rechaza incluso la contraseña correcta. El bloqueo se levanta solo cuando pasan los 15 minutos, y un inicio de sesión correcto pone el contador a cero.

Mientras una cuenta está bloqueada, su fila en la tabla de usuarios muestra una etiqueta **Bloqueado** — pase el cursor por encima para ver cuándo termina el bloqueo — y la columna Acciones ofrece **Desbloquear**. Desbloquear elimina el bloqueo y pone a cero el contador de fallos de inmediato, de modo que el usuario puede iniciar sesión enseguida. Cada bloqueo se registra en el [registro de auditoría](audit-log.md) como `auth.login.locked`, y cada desbloqueo como `admin.user.unlocked`.
