# Extensiones

La **Tienda de extensiones** (Admin → Extensiones) instala extensiones que añaden capacidades a Turbo EA — contenido adicional de metamodelo, integraciones, tareas en segundo plano e incluso páginas nuevas — sin modificar el núcleo de Turbo EA (principio de «núcleo limpio»).

Las extensiones se pueden instalar de dos maneras: **con un clic desde la Tienda integrada** (cuando su instancia tiene acceso a internet) o **subiendo el archivo directamente**. Una extensión es un paquete `.teax` firmado. El flujo basado en archivos no necesita cuenta de tienda ni conexión saliente, por lo que todo el proceso funciona igual en instancias **aisladas (air-gapped)**.

La página tiene dos pestañas: **Tienda** explora el catálogo de extensiones del proveedor con instalación en un clic, seguido de la sección **Comunidad**, e **Instaladas** gestiona lo instalado, instala desde archivos y contiene una licencia si tiene una. En la pestaña Instaladas, una extensión que no procede de la Tienda lleva una etiqueta que indica su origen: **Autoconstruida**, **Tercero · *editor*** o **Comunidad · *editor***.

Las extensiones de la Tienda están **creadas y firmadas por Turbo EA, y son gratuitas**: se instalan y funcionan sin licencia. Una licencia, un archivo de texto firmado, solo hace falta para una extensión que se vende. Para ese caso la gestión de licencias sigue en el producto, y la página solo muestra avisos de licencia cuando algo de su instancia necesita una.

También puede **crear su propia extensión** para su instancia, firmada con su propia clave, bajo su propia responsabilidad. Consulte [Extensiones autoconstruidas](#self-built-extensions).

Otros usuarios de Turbo EA comparten las extensiones que han creado en la **biblioteca de la comunidad**, que aparece en una sección **Comunidad** de la pestaña Tienda. Turbo EA no las crea ni las revisa, y usted las instala bajo su propia responsabilidad. Consulte [Biblioteca de la comunidad](#community-library).

## Guías de cada extensión

Cada extensión publicada en la tienda tiene su propia guía de usuario: qué hace, cómo configurarla y cómo utilizarla en el día a día. Véase [Extensiones](../extensions/index.md).

## Cómo funciona la confianza

Dos comprobaciones independientes protegen su instancia:

1. **Procedencia (firma).** Cada paquete lleva una firma Ed25519. Turbo EA la verifica al subirlo *y de nuevo en cada arranque del backend*. Cada extensión procede de uno de cuatro orígenes, y cada origen tiene su propio firmante y su propia forma de clave de extensión:

    | Origen | Firmada por | Clave de la extensión |
    |---|---|---|
    | **Tienda** | las claves del proveedor integradas en Turbo EA | ninguna de las formas siguientes |
    | **Autoconstruida** | una clave de operador listada en el ajuste del backend `EXTENSION_LOCAL_PUBLIC_KEYS` (vacío mientras no lo rellene) | empieza por `local-` y no contiene `--` |
    | **Tercero** (una extensión completa de la [biblioteca de la comunidad](#community-library)) | la clave de su autor, una vez que [confía en ese editor](#trusting-a-publisher) en esta página o en el servidor | `local-<publisher>--<name>` |
    | **Comunidad** (un paquete de solo datos de la biblioteca de la comunidad) | la clave de la biblioteca de la comunidad, integrada en las versiones de Turbo EA que ofrecen paquetes de solo datos | `community-<publisher>--<name>` |

    La clave de la extensión debe corresponder al firmante, en ambos sentidos: una clave de una forma es rechazada por cualquier otro firmante. La clave de un editor firma únicamente las extensiones de ese editor, sus propias claves de operador nunca firman ninguna de ellas, y la clave de la biblioteca de la comunidad solo firma paquetes de solo datos. Se rechazan los paquetes sin firma o manipulados, los paquetes firmados por cualquier otra clave y los paquetes que incumplen esta regla. Una extensión que se instala es exactamente lo que construyó su firmante.
2. **Activación (licencia), para una extensión de pago.** Una extensión gratuita, lo que incluye toda extensión autoconstruida, de terceros o de la comunidad, se ejecuta en cuanto se instala. Una extensión que se vende solo se ejecuta mientras un archivo de licencia firmado liste un derecho utilizable para ella. Cada derecho tiene su propio vencimiento. Las licencias están **vinculadas al ID de su instancia**: se rechaza una licencia emitida para otra instancia. Solo las claves del proveedor pueden firmar una licencia: las claves de operador, las claves de editor y la clave de la biblioteca de la comunidad nunca pueden.

   El archivo de licencia pegado se almacena cifrado con el `SECRET_KEY` de su instancia. Si rota `SECRET_KEY`, o restaura una copia de seguridad de la base de datos en un host configurado con otra distinta, cada extensión de pago muestra *No se pudo descifrar la licencia almacenada* y se pausa hasta que vuelva a pegar su archivo de licencia; no se modifica ningún dato de las extensiones.

Cuando esta página dice que una extensión debe estar *licenciada*, significa que tiene un derecho utilizable. Una extensión gratuita, autoconstruida, de terceros o de la comunidad siempre lo tiene; una de pago lo tiene mientras su licencia esté vigente o dentro de su periodo de gracia.

## Extensiones gratuitas

Una extensión **gratuita** no requiere ninguna licencia. Se instala y funciona de inmediato: no hay paso de compra ni archivo de licencia que pegar. Las acciones **Comprar** y **Renovar** se ocultan para ellas. Una etiqueta **Gratis** las marca en las pestañas Tienda e Instaladas solo mientras algo de su instancia o de la Tienda necesite una licencia; cuando todas las extensiones son gratuitas, una etiqueta en cada una no diría nada, por lo que no se muestra ninguna. La verificación de la firma se aplica exactamente igual que en las extensiones de pago, por lo que la procedencia está garantizada en cualquier caso. Como no necesitan derecho, las extensiones gratuitas nunca caducan ni entran en periodo de gracia.

Las extensiones de la Tienda son gratuitas a partir de una versión concreta de cada una. Una versión anterior que instaló con licencia sigue necesitando esa licencia hasta que la actualice a una versión gratuita; la página de cada extensión en [Extensiones](../extensions/index.md) indica la versión. Una [extensión autoconstruida](#self-built-extensions) es siempre gratuita.

## Extensiones autoconstruidas {: #self-built-extensions }

Su organización puede crear una extensión para su propia instancia de Turbo EA y firmarla con su propia clave. Turbo EA no interviene: usted la crea, la firma y la instala. El ingeniero que la crea sigue la [guía de creación de extensiones](extension-authoring.md); en el repositorio hay un pequeño ejemplo funcional en [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello).

### Qué puede hacer y el riesgo que asume {: #what-it-can-do-and-the-risk-you-take }

Una extensión autoconstruida puede hacer todo lo que hace una extensión de la Tienda: añadir campos y subtipos a los tipos de ficha, aportar contenido, añadir páginas, paneles de ficha y otra interfaz, ejecutar rutas de backend y tareas programadas, y declarar cualquier grant de acceso a datos.

Ese es también el riesgo. Léalo antes de activarlo:

- **El código de backend se ejecuta dentro del backend de Turbo EA.** Se importa en el proceso del backend y tiene el mismo alcance que el código propio de Turbo EA: la base de datos, los secretos de la instancia y la red.
- **El código de interfaz se ejecuta en la sesión del navegador de cada usuario conectado**, con el acceso de ese usuario.
- **Limitar una extensión al SDK es una convención, no un entorno aislado.** `teax lint` informa de una importación de backend de elementos internos de Turbo EA distintos del SDK, pero nada impide en ejecución que el código lo haga.
- **Turbo EA no revisa, no da soporte ni garantiza las extensiones autoconstruidas.** Una actualización de Turbo EA puede romper una que salga del SDK.

Instale solo código que estaría dispuesto a ejecutar como parte del propio Turbo EA.

### Activarlas {: #enabling-it }

Registrar una clave es un ajuste del operador, deliberadamente no algo que un administrador pueda activar en la aplicación: quien controla la clave puede ejecutar código en el servidor.

1. Genere un par de claves con `python scripts/extension-tools/teax.py keygen`. Mantenga en secreto la `TEAX_PRIVATE_KEY` impresa; firma sus paquetes.
2. Establezca la variable de entorno del backend `EXTENSION_LOCAL_PUBLIC_KEYS` con la `TEAX_PUBLIC_KEY` impresa. Separe varias claves con comas o espacios. Con Docker Compose, añádala a su `.env` (el archivo compose se la pasa al backend); con Helm, establézcala en `backend.extraEnv`.
3. Reinicie el backend.

Una entrada que no sea una clave pública válida, o que sea una de las claves del proveedor, se ignora y se registra una vez.

### Las reglas

- **La clave de la extensión debe empezar por `local-`** (por ejemplo `local-risk-sync`). Turbo EA exige ese prefijo en todo paquete firmado con una clave de `EXTENSION_LOCAL_PUBLIC_KEYS` y lo rechaza en uno firmado por el proveedor. Lo comprueba al instalar y de nuevo en cada arranque del backend. Así, una extensión autoconstruida nunca puede sustituir, actualizar ni hacerse pasar por una extensión de la Tienda. Una clave que contiene `--`, como `local-alice--sync`, está reservada al editor que nombra: sus propias claves nunca la firman, aunque no haya confiado en ese editor.
- **No se necesita licencia.** Una extensión `local-` funciona en cuanto se instala.
- **Se instala desde un archivo.** Suba el `.teax` con **Instalar desde archivo…** en la pestaña Instaladas. Nunca aparece en la Tienda, y la Tienda no puede instalar una clave `local-`.
- **Sus claves solo firman extensiones.** Nunca se usan para comprobar una licencia.

En la pestaña Instaladas, una extensión autoconstruida lleva una etiqueta **Autoconstruida**. Su información emergente dice *Creada y firmada por su propia organización. No ha sido creada ni revisada por Turbo EA.*

### Quitar una clave {: #removing-a-key }

Si quita una clave de `EXTENSION_LOCAL_PUBLIC_KEYS`, las extensiones que firmó no superan la comprobación de firma en el siguiente arranque del backend. Se marcan como fallidas y no se cargan; el error se muestra en la pestaña Instaladas. Sus datos, tablas y valores de ficha se conservan. Vuelva a poner la clave y reinicie el backend, y se cargarán de nuevo.

## Biblioteca de la comunidad {: #community-library }

La **biblioteca de la comunidad** es el lugar donde los usuarios de Turbo EA comparten las extensiones que crean. Es un repositorio público de GitHub, [turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions), y sus extensiones aparecen en la sección **Comunidad**, al pie de la pestaña **Tienda**, bajo el aviso *Estas extensiones las comparten otros usuarios de Turbo EA. Turbo EA no las crea ni las revisa: instálelas bajo su propia responsabilidad.*

Qué es la biblioteca y qué no es:

- **Es un lugar donde los autores publican su propio trabajo.** En cada envío se ejecutan comprobaciones automáticas. Nadie en Turbo EA revisa, prueba, da soporte ni garantiza lo que se publica allí.
- **No es la Tienda.** Las extensiones de la Tienda las crea y firma Turbo EA. La Tienda nunca lista una extensión de la comunidad, y la sección Comunidad nunca lista una extensión de la Tienda.
- **Cada extensión de la biblioteca pertenece a la cuenta de GitHub que la publicó primero.** Solo esa cuenta puede publicar una nueva versión de ella.

Para compartir una extensión propia, consulte [Publicar en la biblioteca de la comunidad](extension-authoring.md#publishing-to-the-community-library) en la guía de creación.

### Los dos tipos de extensión de la comunidad

Cada entrada lleva una de dos etiquetas.

**Solo añade datos.** Un paquete de datos añade contenido a su metamodelo e inventario: tipos de ficha, tipos de relación, roles de partes interesadas, principios, normativas de cumplimiento, tipos de recurso, grupos de etiquetas, etiquetas, fichas, relaciones, y campos y subtipos adicionales en tipos de ficha existentes. La biblioteca comprueba y publica estos paquetes automáticamente y los firma con su propia clave. Turbo EA no depende de esas comprobaciones: aplica por sí mismo los siguientes límites cuando se instala el paquete y vuelve a comprobar los archivos del paquete en cada arranque del backend.

- **No puede ejecutar código.** Se rechaza un paquete que incluya código de backend o de interfaz, o cualquier archivo aparte de sus datos y un archivo readme, changelog o de licencia.
- **Solo añade.** Si instalarlo cambiara algo que ya existe en su instancia, como un tipo de ficha, una ficha o una etiqueta, se rechaza la instalación y no se escribe nada. Se acepta una fila idéntica a otra que ya tenga, de modo que instalar dos veces el mismo paquete no cambia nada.
- **No puede asociar nada a sus propios datos.** Sus relaciones y etiquetas solo pueden vincular fichas y grupos de etiquetas que el propio paquete aporta, y una ficha que añade solo puede colgar de una ficha padre que el propio paquete aporta.
- **No incluye cálculos ni encuestas.** Un cálculo reescribe valores en fichas existentes, y una encuesta se dirige a personas.
- **Los campos que añade a tipos de ficha existentes usan solo los tipos de campo integrados.**

Una versión de Turbo EA que no incluya la clave de la biblioteca de la comunidad no ofrece paquetes de datos: la sección Comunidad lista entonces solo extensiones completas, y se rechaza un paquete de datos si lo sube como archivo.

**Extensión completa.** Una extensión completa puede hacer todo lo que puede hacer una extensión de Turbo EA: ejecutar código de backend, añadir páginas y otros elementos de interfaz, usar cada [concesión de acceso a datos](#data-access-grants) y modificar datos a través de ella. Tiene exactamente el alcance de una [extensión autoconstruida](#self-built-extensions) y los mismos riesgos. Su autor la firma con su propia clave; la biblioteca nunca firma ninguna. Su instancia instala una extensión completa solo después de que se haya [confiado en su editor](#trusting-a-publisher). Hasta entonces, su mosaico ofrece **Confiar en el editor…** en lugar de **Instalar**.

### Instalar una extensión de la comunidad

Cualquier persona cuyo rol conceda `admin.manage_extensions` puede instalar desde la sección Comunidad.

1. Abra **Admin → Extensiones**, permanezca en la pestaña **Tienda** y desplácese hasta **Comunidad**. Haga clic en un mosaico para ver la descripción de la extensión, su **Editor**, su **Versión**, lo que **Contiene**, su **Tamaño**, cuándo se **Publicó** y qué versión de Turbo EA **Requiere**, con un enlace **Origen** a sus archivos en la biblioteca y un enlace **Denunciar** para informar de un problema.
2. Pulse **Instalar**. Una confirmación indica quién compartió la extensión y qué puede hacer. Marque *Entiendo que Turbo EA no ha creado ni revisado esta extensión y la instalo bajo mi propia responsabilidad.* y pulse **Continuar a la vista previa**.
3. Turbo EA descarga la extensión, comprueba que el archivo es exactamente el que lista la biblioteca, verifica su firma y abre el diálogo de instalación con una vista previa de todo lo que añadiría. Todavía no se escribe nada.
4. Revise la vista previa y pulse **Instalar extensión**. Una instalación desde la Tienda puede aplicarse en un clic; una instalación de la comunidad siempre se detiene en la vista previa.

Un mosaico muestra **Requiere un Turbo EA más reciente** cuando la extensión exige una versión más reciente que la suya, y **La clave no coincide** en el caso descrito en [La huella de la clave](#the-key-fingerprint).

También puede instalar una extensión de la comunidad con **Instalar desde archivo…**, por ejemplo en una instancia sin acceso a internet. Se aplican la misma comprobación de firma y los mismos límites, y antes hay que [confiar en el editor](#trusting-a-publisher) de una extensión completa. Confiar en la página requiere acceso a la biblioteca, así que una instancia sin acceso a internet usa la [variable del servidor](#trusting-a-publisher-on-the-server).

### Confiar en un editor {: #trusting-a-publisher }

Una extensión completa ejecuta código en su servidor, así que confiar en su editor es una decisión propia, con su propio permiso: **Confiar en editores de extensiones** (`admin.trust_extension_publishers`). El rol Admin lo tiene. Un rol personalizado que puede gestionar extensiones no lo tiene salvo que usted se lo conceda; quien tiene un rol así ve el diálogo sin el botón y debe pedírselo a un administrador.

1. En el mosaico de la extensión completa o en sus detalles, pulse **Confiar en el editor…**. El diálogo muestra el editor, la **Huella de la clave** y una advertencia sobre lo que significa confiar.
2. Compruebe la huella (véase [más abajo](#the-key-fingerprint)).
3. Pulse **Confiar e instalar**. Turbo EA vuelve a leer la biblioteca y confía en el editor solo si la clave listada allí sigue teniendo la huella que se le mostró.
4. Se abre la vista previa de instalación habitual. Revísela y pulse **Instalar extensión**. No se instala nada antes de eso.

Confiar en un editor no requiere reiniciar. Una extensión que incluye código de backend sigue necesitando un reinicio del backend después de instalarse, como cualquier extensión con código de backend. Cuando la extensión necesita una versión de Turbo EA más reciente que la suya, el botón dice **Confiar en el editor** y no se instala nada.

Usted confía en una clave, no en una sola extensión. **Toda extensión que ese editor firme, y toda versión posterior de ella, podrá instalarse entonces en su instancia**, con el acceso que muestra su vista previa de instalación. Sigue viendo la vista previa de cada versión antes de que se aplique, pero nadie en Turbo EA la ha revisado. La clave está limitada a ese editor: solo firma extensiones llamadas `local-<publisher>--<name>`, y nunca una extensión de la Tienda, una autoconstruida, la extensión de otro editor ni una licencia.

En la página solo se puede confiar en editores que figuran en la biblioteca de la comunidad, con la clave que la biblioteca lista para ellos. Nadie puede escribir ni pegar allí una clave. Las claves de sus propias [extensiones autoconstruidas](#enabling-it) se siguen definiendo en el servidor. No se puede confiar de nuevas desde la página en un editor o una extensión que la biblioteca ha [retirado](#withdrawn-extensions).

Cada vez que se confía en un editor o se quita uno en la página, el [Registro de seguridad y administración](audit-log.md) lo anota junto con quién lo hizo. También se anota un intento rechazado porque la clave había cambiado o no se puede confiar en ella.

### Confiar en un editor en el servidor {: #trusting-a-publisher-on-the-server }

Quien opera su despliegue también puede confiar en un editor en la variable de entorno del backend `EXTENSION_LOCAL_PUBLIC_KEYS`, con una entrada de la forma `<publisher>=<key>`. Úselo cuando la instancia no pueda acceder a la biblioteca de la comunidad, o cuando [confiar en la página esté desactivado](#switching-in-app-trust-off): el diálogo **Confiar en el editor…** muestra entonces la entrada exacta, con un botón **Copiar**.

1. Añada la entrada a la variable. Separe varias entradas con comas; las claves que ya figuran allí para sus extensiones autoconstruidas se mantienen como están. Con Docker Compose, edite su `.env`; con Helm, defínala en `backend.extraEnv`.
2. Reinicie el backend. El mosaico ofrece ahora **Instalar**.

Se ignora una entrada que no sea una clave válida, que repita una clave ya listada o que nombre a un editor por segunda vez, y el registro del backend lo indica una sola vez. Ambas formas funcionan en paralelo.

Si se confía en un editor en ambos lugares, la entrada del servidor es la que cuenta: el siguiente arranque del backend descarta la confianza concedida en la página y lo anota en el [Registro de seguridad y administración](audit-log.md). Por eso, quitar más tarde la entrada del servidor hace que realmente se deje de confiar en ese editor. Mientras una entrada nombre allí a un editor, aunque no sea una clave válida, no se puede confiar en ese editor en la página.

### Quitar un editor de confianza {: #removing-a-trusted-publisher }

La pestaña **Instaladas** lista todos los editores de confianza en **Editores de confianza**, con la huella de la clave y las extensiones instaladas de ese editor. Si se confió en el editor en la página, también muestra quién lo hizo y cuándo. Si se confía en él en la variable del servidor, indica **Definido en el servidor**.

Para dejar de confiar en un editor en el que se confió en la página, pulse **Quitar**. Requiere el mismo permiso que confiar en uno. Un editor definido en el servidor solo se puede quitar allí: elimine la entrada de `EXTENSION_LOCAL_PUBLIC_KEYS` y reinicie el backend.

A partir de entonces no se puede instalar ni actualizar nada nuevo de ese editor. **Las extensiones ya instaladas siguen funcionando hasta el siguiente reinicio del backend.** Después fallan la comprobación de firma: se marcan como fallidas y no se cargan, y sus datos se conservan, igual que cuando [quita una clave](#removing-a-key) propia. Para detener una extensión de inmediato, desinstálela.

La pestaña Instaladas señala cada extensión instalada en cuyo editor ya no se confía. Si cambia de opinión, pulse **Confiar en el editor…** en el mosaico de la extensión en la sección Comunidad: si se vuelve a confiar antes del siguiente reinicio, la extensión se sigue cargando. Tras un reinicio que no la cargó, confíe de nuevo en el editor y reinicie el backend una vez más.

### La huella de la clave {: #the-key-fingerprint }

La huella es un breve resumen de la clave del editor (su hash SHA-256, mostrado en grupos de cuatro caracteres). Le permite comprobar que la clave en la que está a punto de confiar es la que el editor usa realmente, sin comparar la clave larga en sí. Si conoce al editor, pídale su huella por un canal distinto de la biblioteca y compare ambas.

Un mosaico muestra **La clave no coincide** cuando la biblioteca lista para un editor una clave distinta de la que es de confianza en su instancia: el editor cambió su clave, o la clave listada no es suya. No se puede instalar ni actualizar nada de ese editor desde la biblioteca hasta que esto se resuelva. Turbo EA nunca sustituye por sí mismo la clave de confianza. Consulte primero con el editor y después:

- **Si se confió en el editor en la página**, pulse **Quitar** en **Editores de confianza**, en la pestaña Instaladas, y después confíe en la clave nueva desde el mosaico de la extensión.
- **Si el editor está definido en el servidor**, el operador sustituye la entrada en `EXTENSION_LOCAL_PUBLIC_KEYS` y reinicia el backend.

Las extensiones instaladas que firmó la clave antigua fallan la comprobación en el siguiente reinicio, hasta que instale sus versiones firmadas con la clave nueva.

### Desactivar la confianza en la aplicación {: #switching-in-app-trust-off }

La variable de entorno del backend `EXTENSION_IN_APP_PUBLISHER_TRUST` indica si se puede confiar en editores en la página. Su valor predeterminado es `true`. Desactívela en despliegues alojados o restringidos, donde los administradores no deben poder decidir de quién es el código que se ejecuta en el servidor.

Para desactivarla, póngala en `false` (en su `.env` con Docker Compose, en `backend.extraEnv` con Helm) y reinicie el backend:

- El botón **Confiar e instalar** desaparece y el diálogo muestra en su lugar la [entrada que hay que añadir en el servidor](#trusting-a-publisher-on-the-server).
- Ya no se confía en los editores en los que se confió en la página. Sus extensiones fallan la comprobación de firma en ese arranque y no se cargan; sus datos se conservan.
- Los editores definidos en `EXTENSION_LOCAL_PUBLIC_KEYS` no se ven afectados.

Vuelva a ponerla en `true` y reinicie el backend, y se volverá a confiar en los editores en los que se confió en la página.

### Dónde se guarda la lista de editores de confianza {: #where-the-list-of-trusted-publishers-is-kept }

Los editores en los que se confió en la página se guardan en un archivo del volumen de datos del backend, `data/extension_trust/publishers.json`, cifrado con una clave derivada del `SECRET_KEY` de su instancia. No están en la base de datos. Esto significa que:

- **Una importación de espacio de trabajo o una restauración de la base de datos nunca confía en un editor.** En un nuevo servidor, confíe de nuevo en cada editor.
- **La lista se respalda con el volumen de datos**, como las extensiones instaladas.
- **Cambiar `SECRET_KEY` vacía la lista.** Confíe de nuevo en los editores; hasta entonces, sus extensiones fallan la comprobación de firma cuando arranca el backend.

### Actualizaciones

Cuando la biblioteca publica una versión más reciente de una extensión que ha instalado, su mosaico muestra **Instalada *versión* · actualización disponible** y su botón dice **Actualizar a *versión***. Una actualización pasa por la misma confirmación y la misma vista previa que una primera instalación. La actualización de un paquete de datos también solo puede añadir, de modo que nunca cambia lo que una versión anterior dejó en su instancia.

Solo la cuenta de GitHub que publicó una extensión primero puede publicar una nueva versión de ella. La biblioteca pone a disposición una extensión nueva o una versión nueva 48 horas después de aceptarla. Turbo EA no envía una notificación cuando una extensión de la comunidad tiene una versión más reciente: abra la sección Comunidad para verla.

### Extensiones retiradas {: #withdrawn-extensions }

La biblioteca puede retirar una extensión, algunas de sus versiones o todo lo que un editor ha publicado, e indica un motivo. Una extensión retirada desaparece de la sección Comunidad y ya no puede instalarse ni actualizarse desde ella. Una vez que su instancia ha leído la lista de la biblioteca, un paquete de datos retirado también se rechaza desde un archivo; una extensión completa cargada como archivo no, porque es usted quien decide en qué editores confía.

Donde hay instalada una extensión retirada, su fila en la pestaña Instaladas muestra *Retirada de la biblioteca de la comunidad. Sigue funcionando aquí; considere desactivarla o desinstalarla.* seguido del motivo. **Turbo EA nunca la desactiva por usted**: usted decide si la conserva, la desactiva o la desinstala.

Una vez al día, mientras haya instalada una extensión de la comunidad o de terceros, la instancia lee la lista de retiradas de la biblioteca. Cuando se ha retirado una extensión que usted ejecuta, todas las personas cuyo rol concede `admin.manage_extensions` reciben una notificación en la campana para esa versión, con el tipo **Actualización de extensión disponible**. Esta comprobación se ejecuta junto con la comprobación diaria de la Tienda y se desactiva con ella, en [Admin → Configuración → Notificaciones de actualización](settings.md#update-notifications).

### Extensiones de la comunidad en la pestaña Instaladas

Un paquete de datos lleva una etiqueta **Comunidad · *editor***, y una extensión completa una etiqueta **Tercero · *editor***. Pase el cursor sobre la etiqueta para leer de dónde procede la extensión y que Turbo EA no la creó ni la revisó. Ninguno de los dos tipos necesita licencia.

Desactivar o desinstalar un paquete de datos elimina los campos que añadió a tipos de ficha existentes (sus valores permanecen en las fichas, como con cualquier extensión). A diferencia de otras extensiones, **no** oculta los tipos de ficha que trajo su contenido: esos tipos de ficha, y las fichas, etiquetas y relaciones que añadió, permanecen tal como están. Elimínelos usted mismo si ya no los quiere.

### Desactivar la sección

La variable de entorno del backend `EXTENSION_COMMUNITY_URL` indica de dónde se lee el índice de la biblioteca. Por defecto apunta a la biblioteca pública.

- **Para desactivar la sección**, déjela con un valor vacío (`EXTENSION_COMMUNITY_URL=` en su `.env` con Docker Compose, un valor vacío en `backend.extraEnv` con Helm) y reinicie el backend. La sección Comunidad desaparece, la comprobación diaria de extensiones retiradas se detiene y la instancia deja de contactar con la biblioteca. Las extensiones que instaló siguen funcionando.
- **Para usar una copia de la biblioteca**, indique la dirección del `index.json` de esa copia. Entonces no se muestran los enlaces **Origen** y **Denunciar**.

Una instancia sin acceso a internet que mantiene el valor por defecto muestra *No se pudo acceder a la biblioteca de la comunidad en este momento.* en la sección; desactive la sección para ocultarlo.

### Lo que sigue bajo su propia responsabilidad

- **Las comprobaciones automáticas no demuestran que una extensión sea segura.** Las comprobaciones de la biblioteca y los propios límites de Turbo EA detectan problemas conocidos. No pueden decirle qué hará el código de una extensión completa ni si los datos que añade un paquete son correctos.
- **Confiar en un editor es confiar también en sus versiones futuras**, mientras permanezca en **Editores de confianza**.
- **Una extensión completa conlleva todos los riesgos de una [extensión autoconstruida](#what-it-can-do-and-the-risk-you-take)**, escrita por alguien ajeno a su organización.
- **Un paquete de datos no puede ejecutar código ni modificar sus datos existentes, pero puede añadir cosas que usted no quiere.** Lea la vista previa antes de pulsar **Instalar extensión**.
- **Desinstalar un paquete de datos no elimina lo que añadió.**

## El ID de su instancia

Cada instalación genera una única vez un **ID de instancia** (`TEA-XXXX-XXXX-XXXX`), visible en la parte superior de Admin → Extensiones con un botón de copia. Solo la necesita para una extensión de pago o una licencia que se le haya emitido. Es su identidad de licencia: indíquelo al comprar (la Tienda integrada lo envía automáticamente; el pago de la tienda en línea lo solicita) para que cada extensión comprada para esta instancia — por cualquier administrador, con cualquier correo — termine en una única licencia combinada. Solo identifica su instancia; nunca es una credencial, así que puede compartirlo con su proveedor sin riesgo.

![Extensiones — pestaña Instaladas con el ID de instancia](../assets/img/es/93a_admin_extensiones_instaladas.png)

El ID viaja con una transferencia de espacio de trabajo, por lo que mudarse a un nuevo servidor mantiene la licencia válida. Las extensiones instaladas no viajan: un paquete de espacio de trabajo incluye los campos, valores y cálculos que añadió una extensión, pero no la extensión en sí, así que en el nuevo servidor sus fichas parecen completas mientras la Tienda ofrece **Instalar**. Instale de nuevo cada extensión allí (y pegue otra vez la licencia en una de pago; suba otra vez una autoconstruida y registre su clave en `EXTENSION_LOCAL_PUBLIC_KEYS` en el nuevo servidor; para una de terceros, [confíe de nuevo en su editor](#trusting-a-publisher)) — la importación del espacio de trabajo lista las extensiones que encontró y que el nuevo servidor no tiene instaladas. Tras una **reinstalación completa**, la instancia recibe un ID nuevo — pida a su proveedor que vuelva a emitir su licencia para él (un rápido «re-key» por su parte).

## La pestaña Tienda

La pestaña **Tienda** funciona sin configuración alguna y lista las extensiones publicadas por el proveedor como una cuadrícula de fichas compactas: logotipo, nombre, estado (versión instalada, estado de licencia o **Gratis** cuando se aplica la etiqueta) y precio. El precio de un listado gratuito sigue a la etiqueta **Gratis**: solo se muestra mientras algo de su instancia o de la Tienda necesite una licencia. Haga clic en cualquier ficha para abrir una ventana de detalles grande: a un lado, una galería de capturas de pantalla — recórrala con las flechas o las miniaturas y haga clic en una captura para verla a tamaño completo — y, junto a ella, la descripción completa, las etiquetas de categoría, los créditos de origen y licencia y las acciones. Cuando la tienda publica notas de versión de la extensión, las dos versiones más recientes aparecen bajo **Novedades**, con un enlace **Registro de cambios completo** a la página de la extensión en la tienda. Las extensiones que no incluyen imagen muestran una ficha generada con sus iniciales.

![Extensiones — pestaña Tienda](../assets/img/es/93_admin_extensiones_tienda.png)

Una oferta gratuita ofrece solo **Instalar**. Las acciones Comprar, plan y prueba que se describen abajo aparecen solo en una oferta que se vende.

- **Comprar** abre la página de pago en una pestaña nueva del navegador. En cuanto se confirma el pago, tu licencia se aplica automáticamente (también llega una copia por correo).
- **Comprar** se ofrece siempre que ninguna suscripción renueve la extensión por ti: cuando no tienes licencia para ella, durante y después de una prueba, y también cuando tienes una licencia con fecha de fin que se te emitió directamente (una licencia de evaluación o sin conexión) — antes de esa fecha, durante su periodo de gracia y después. Así puedes suscribirte antes de la fecha de fin y no tener nunca un hueco. No se ofrece mientras una suscripción renueva la extensión, ni para una licencia sin fecha de fin.
- Algunas ofertas se venden con **dos planes**: mensual y anual, normalmente el anual con descuento. Su ventana de detalles muestra entonces **Comprar mensual** y **Comprar anual** en lugar de un único botón; ambos llevan al mismo pago.
- **Instalar** (o **Actualizar** cuando se publica una versión más reciente) descarga el paquete. Para una extensión de pago comprueba primero tu licencia — si la extensión aún no tiene licencia, un diálogo ofrece comprarla o pegar una licencia y luego continúa automáticamente. La descarga pasa por exactamente la misma verificación de firma y vista previa de simulación que una carga manual. Las extensiones con demo muestran un enlace **Verlo en acción**. El botón dice **Actualizar** solo en una extensión que ya tienes instalada; en las demás es un simple **Instalar** que descarga la versión publicada.

El catálogo se organiza en cinco secciones — **Estrategia, planificación y transformación**, **Gobernanza y automatización**, **Integraciones**, **Regulaciones** y **Servicios** — cada una con su propio encabezado, para ver de un vistazo de qué tipo de oferta se trata; lo que el catálogo no ha clasificado aparece bajo **Otras** al final. Dentro de las secciones, las píldoras de etiquetas (comercial, temas como integración y gratuita mientras algo de la Tienda o de su instancia necesite una licencia) funcionan como filtro: aparece una barra de filtros sobre la lista, pulsar píldoras la acota (varias píldoras se combinan), las secciones sin coincidencias desaparecen y **Todas** restablece la vista.

Una **oferta de servicio** — algo que no se instala, como una suscripción de soporte — se vende y licencia como una extensión, pero sin paquete. Su ficha y su ventana de detalles solo ofrecen **Comprar**, no muestran versión y lo indican claramente; una vez confirmada la compra, el mismo chip de licencia (*Se renueva el …*) aparece en la ficha, y el correo de confirmación explica cómo usar lo que ha comprado.

La Tienda nunca lista ni instala una extensión autoconstruida o de la comunidad: la Tienda rechaza una clave de extensión que empiece por `local-` o `community-`, así como un paquete descargado cuya clave de extensión difiera de la oferta que instaló. Las extensiones autoconstruidas se suben en la pestaña Instaladas, y las extensiones de la comunidad se instalan desde la sección Comunidad, situada bajo las ofertas propias de la Tienda.

La pestaña Tienda es de solo lectura y anónima: sin cuenta, sin token, y no se envía nada sobre tu instancia — solo se lee el catálogo público del proveedor. Las instancias aisladas no necesitan configuración — la pestaña muestra entonces simplemente un aviso amable — y usan el flujo basado en archivos de abajo; el sitio web de la tienda del proveedor ofrece las mismas compras y descargas desde cualquier navegador con conexión a Internet. Si algo entre su instancia y la tienda bloquea la solicitud — un proxy, un cortafuegos o una protección anti-bots delante de la tienda —, la pestaña lo indica y muestra el estado HTTP recibido, de modo que una instancia bloqueada nunca se confunda con una aislada.

La instancia también **comprueba el catálogo una vez al día** e informa de los cambios, para que una extensión nueva —o una corrección de seguridad de alguna que ya utiliza— no espere a que alguien abra esta página por casualidad. Los administradores (cualquiera cuyo rol conceda `admin.manage_extensions`) reciben una notificación en la campana cuando se publica una extensión nueva en la tienda, y otra cuando una extensión instalada tiene una versión más reciente. Cada cambio se anuncia una sola vez, y un día de lanzamientos intenso llega como una notificación por tipo en lugar de una por extensión. No se descarga ni se instala nada: la notificación simplemente le trae hasta aquí. La comprobación diaria puede desactivarse por completo en [Admin → Configuración → Notificaciones de actualización](settings.md#update-notifications).

La pestaña también muestra cuándo se leyó la tienda por última vez y un botón **Comprobar ahora** que ejecuta la comprobación de inmediato e informa de lo que encontró, de modo que puede confirmar que la comprobación diaria funciona sin esperar un día. Si una comprobación falló, aquí se muestra el motivo en lugar de quedar en silencio.

## Pruebas

Las pruebas solo se aplican a una extensión que se vende. Una extensión así puede ofrecer una **prueba gratuita de 30 días** — busque el botón **Iniciar prueba de 30 días** en la pestaña Tienda (o la opción de prueba en el sitio web de la tienda). Iniciar una prueba funciona como una compra sin pago: no se necesita tarjeta de crédito, su licencia se actualiza automáticamente (también llega una copia por correo electrónico para instalaciones aisladas) y la extensión funciona con toda su funcionalidad durante 30 días.

- Cada instancia de Turbo EA puede probar una extensión determinada **una sola vez**.
- Una prueba termina exactamente en su fecha de finalización — no hay período de gracia. La extensión deja entonces de funcionar hasta que se suscriba; **sus datos nunca se eliminan**, y todo vuelve en cuanto se aplica una licencia de suscripción.
- La pestaña «Instaladas» muestra los derechos de prueba como **Prueba hasta …**.
- Las pruebas terminan por sí solas — no hay nada que cancelar y nunca se factura nada.

## Instalar una extensión

1. Para una extensión de pago, aplique primero su licencia si aún no lo ha hecho (véase más abajo). Una extensión gratuita o autoconstruida no necesita ninguna.
2. Abre **Admin → Extensiones**, pulsa **Instalar desde archivo…** encima del catálogo en la pestaña Tienda o encima de la lista en la pestaña Instaladas (y dentro del aviso que aparece cuando no se puede acceder a la tienda) y sube el archivo `.teax` recibido o creado.
3. Turbo EA verifica la firma y abre un **diálogo de instalación** con una **vista previa**: para extensiones con contenido es una simulación de cada tipo de tarjeta, grupo de etiquetas, tarjeta y relación que la extensión crearía o actualizaría — todavía no se escribe nada.
4. Revise la vista previa —se desplaza dentro del diálogo— y pulse **Instalar extensión** al pie del diálogo, donde el botón permanece por larga que sea la vista previa.
5. Si la extensión incluye código de backend, un aviso pide reiniciar el contenedor del backend (`docker compose restart backend`). Las extensiones de contenido y de interfaz quedan activas de inmediato: los usuarios ven la nueva interfaz al recargar la página.

Subir el mismo paquete otra vez es seguro — la vista previa muestra todo como «omitido» y aplicarlo no cambia nada.

## Actualizar una extensión

Cuando la tienda publica una versión más reciente de una extensión instalada, la pestaña Instaladas muestra un distintivo **Actualizar a X** junto a la versión (y el botón de la pestaña Tienda se convierte en **Actualizar**). En la pestaña Tienda, el mosaico de la extensión indica ambas cosas en un único distintivo — la versión que tiene y que hay una actualización disponible, por ejemplo **Instalada 1.0.0 · actualización disponible** — de modo que una extensión instalada nunca parezca una que aún debe instalar. Al pulsar **Actualizar a X** o **Actualizar** se verifica la firma y se descarga el paquete, y a continuación se le muestra **qué incluye la versión** — las notas de la versión de la extensión, con un enlace **Registro de cambios completo** al resto — con **Instalar** y **Cancelar**. No se escribe nada hasta que pulse **Instalar**; **Cancelar** descarta la descarga. Una primera instalación no tiene una versión anterior con la que comparar, así que sigue aplicándose con un solo clic. Mientras se ejecuta una instalación o una actualización, el botón (o el distintivo) muestra un indicador de progreso y permanece deshabilitado hasta que termina, y el diálogo de instalación muestra la ejecución desde donde sea que la hayas iniciado. Se aplican dos salvaguardas:

- Actualizar una extensión que usted ha **desactivado** deliberadamente la mantiene desactivada: la nueva versión se instala en el disco, pero su contenido permanece oculto y nada se ejecuta hasta que la vuelva a activar.
- Instalar un paquete **más antiguo** que la versión instalada pide primero una confirmación explícita: una versión anterior puede no entender los datos escritos por la más reciente. En ningún caso se elimina nada.

Cuando hay actualizaciones de la tienda pendientes, aparece un botón **Actualizar todas (N)** junto a **Instalar desde archivo…**, en ambas pestañas. Abre una única revisión de todas ellas: cada extensión con su versión instalada y la nueva, y sus notas de la versión al abrir su fila. Pulse **Actualizar N extensiones** y Turbo EA las actualiza una tras otra sin volver a preguntar. Si una falla, las demás se actualizan igualmente. **Detener** finaliza el proceso cuando termina la extensión en curso. Mantenga la página abierta hasta que aparezca el resumen: salir de ella también finaliza el proceso. El proceso finaliza asimismo cuando una actualización ni termina ni falla, para que nunca se ejecuten dos actualizaciones a la vez; las siguientes no se han tocado, y puede volver a pulsar **Actualizar todas** cuando esa actualización se haya resuelto. El resumen final indica qué se actualizó, qué falló y por qué, qué se omitió y si es necesario reiniciar el backend. Una actualización que necesita primero una licencia aparece en la lista, pero no se incluye: actualice esa extensión por separado. Las extensiones de la [biblioteca de la comunidad](#community-library) nunca forman parte de **Actualizar todas**, porque cada una de sus actualizaciones se detiene en su propia vista previa.

Cuando la actualización se aplica, todas las personas que pueden usar la extensión reciben una notificación **Extensión actualizada** en la campana y pueden abrir desde ella las mismas notas de la versión. Un paquete de datos de la comunidad es la excepción: su actualización no envía ninguna notificación y solo los administradores pueden leer sus notas de la versión. Está activada de forma predeterminada y nunca se envía por correo electrónico; cada persona puede silenciarla en sus preferencias de notificación.

## Licencias y renovación

Esta sección se aplica a una extensión de pago o a una licencia que se le haya emitido directamente. Las extensiones gratuitas y autoconstruidas no necesitan nada de esto.

Cuando nada de su instancia necesita una licencia (no hay ninguna instalada, todas las extensiones instaladas son gratuitas y la Tienda no vende nada), la pestaña Instaladas no muestra ningún aviso de licencia, solo un sencillo botón **Introducir licencia…**. Cuando algo la necesita y aún no hay ninguna licencia instalada, la pestaña muestra el aviso *No hay licencia instalada* con el mismo botón. Las indicaciones de compra de la pestaña Tienda y del ID de instancia siguen la misma regla.

Aplica una licencia mediante **Introducir licencia…** en la pestaña Instaladas (pega el texto o sube el archivo); el botón también aparece en cada fila de extensión que la necesite. La página muestra entonces el titular y un distintivo por derecho con su fecha de caducidad.

Su instancia mantiene **una sola licencia a la vez** — aplicar una nueva sustituye a la anterior. Las licencias emitidas por la Store siempre contienen todas las compras realizadas para su instancia, por lo que sustituirla es seguro. Si además posee licencias emitidas manualmente, pida a su proveedor una licencia combinada en lugar de aplicar archivos por extensión; si una licencia aplicada eliminara derechos que la actual todavía cubre, Turbo EA los enumera y pide confirmación primero (en ningún caso se eliminan datos).

Cuando un derecho supera su caducidad entra en un **periodo de gracia** (30 días por defecto): todo sigue funcionando y los administradores ven un aviso. Tras la gracia, la extensión se **desactiva suavemente** — sus páginas desaparecen, su API rechaza peticiones y sus tareas en segundo plano se pausan. **Nunca se borran datos.** Aplicar una licencia renovada lo restaura todo al instante, sin reinicio.

Las licencias compradas en la Tienda se renuevan solas en las instancias conectadas: tras cada pago correcto, tu instancia obtiene automáticamente la licencia ampliada — nada que pegar. En una instancia aislada, la renovación consiste en pegar el archivo de licencia actualizado del correo de renovación (o pedirlo al proveedor) — nada más.

### Pasar de una licencia emitida directamente a una suscripción

Una licencia emitida directamente para ti — por ejemplo, para una evaluación — tiene fecha de fin y no se renueva. Para que la extensión siga funcionando, suscríbete desde la pestaña **Tienda** (**Comprar** en el icono de la extensión o en su ventana de detalles) en cualquier momento, antes o después de esa fecha. **Renovar** en la pestaña Instaladas lleva al mismo lugar: cuando la tienda no tiene una licencia más reciente para ti, el cuadro de diálogo que se abre ofrece **Comprar** para esa extensión junto al campo para pegar una licencia.

La licencia que trae tu compra sustituye a la que tienes. Si la que tienes cubre también otras extensiones que la licencia comprada no incluye, Turbo EA se detiene antes de aplicarla, enumera esas extensiones y te pide confirmación — la misma confirmación que para una licencia pegada. Si cancelas, no cambia nada y tu compra no se pierde: su licencia está en tu correo de confirmación, para pegarla cuando quieras. Para mantenerlo todo bajo una sola licencia, pide primero a tu proveedor que añada los demás derechos a tu licencia de la tienda.

### Estado de renovación automática y cancelación

Cada chip de titularidad indica qué ocurre en su fecha: **Se renueva el {fecha}** para una suscripción activa, o **Expira el {fecha} — no se renovará** tras una cancelación. La información procede de la propia licencia firmada, por lo que también es exacta en instancias aisladas — el archivo de licencia enviado por correo tras cualquier cambio de suscripción lleva el estado actualizado; péguelo y el chip queda al día.

Para ver la fecha de renovación, cancelar o restaurar la renovación automática, cambiar el método de pago o descargar facturas, use **Gestionar suscripción** junto al nombre del licenciatario (visible en licencias compradas en la Tienda). Abre su portal de facturación en una pestaña nueva — sin necesidad de cuenta. En una instancia aislada el botón no puede llegar a la tienda; use en su lugar el enlace **Gestionar suscripción** incluido en cada correo de licencia (solo su navegador necesita Internet, su instancia de Turbo EA no).

Cancelar nunca apaga nada de inmediato: la extensión sigue funcionando hasta el final del periodo pagado y después se aplica el flujo normal de gracia + desactivación suave. **Sus datos nunca se eliminan**, y volver a suscribirse lo restaura todo.

## Habilitar, deshabilitar y desinstalar

- El interruptor **Habilitada** desactiva una extensión inmediatamente de forma suave (sin reinicio) y puede revertirse en cualquier momento. Para los paquetes de contenido, esto oculta sus tipos de tarjeta del metamodelo — las tarjetas se quedan donde están.
- **Desinstalar** elimina los archivos de la extensión y oculta sus tipos de tarjeta del metamodelo. Las tarjetas y las tablas propias de la extensión se conservan deliberadamente, y todo — tipos incluidos — reaparece si la reinstalas.

## Permisos

Toda la página y sus rutas de API están protegidas por el permiso dedicado `admin.manage_extensions` (concedido al rol Admin integrado). Confiar en un editor de la comunidad, y quitar uno, requiere un segundo permiso, `admin.trust_extension_publishers`, que de forma predeterminada solo tiene el rol Admin (véase [Confiar en un editor](#trusting-a-publisher)). Las extensiones pueden definir sus propias claves de permiso (`ext.<nombre>.…`), que aparecen en **Admin → Usuarios y roles** una vez cargada la extensión.

## Funciones de campo avanzadas

Algunas extensiones habilitan **tipos de campo personalizados** — nuevos tipos más allá del conjunto integrado (por ejemplo, una valoración configurable de 1 a 5 o de 0 a 10). Aparecen en el editor de campos del metamodelo **solo mientras la extensión que los proporciona esté instalada y con licencia**. Si dicha extensión se deshabilita más tarde o su licencia caduca, los valores que ya capturaste se siguen mostrando como texto de solo lectura — nada se borra ni se elimina — y los tipos personalizados simplemente desaparecen del editor de campos hasta que la extensión vuelva a estar activa.

### Campos que una extensión añade a sus tipos de ficha

Una extensión puede añadir una sección de campos a un tipo de ficha existente (por ejemplo, un bloque de atributos regulatorios en Aplicaciones). Esos campos **solo se pueden modificar mientras la extensión esté activada y con licencia** (una suscripción activa, su periodo de gracia o una extensión gratuita). Cuando la extensión se desactiva o su licencia caduca:

- los valores permanecen en cada ficha y siguen visibles — nada se vacía ni se elimina;
- los campos pasan a ser de **solo lectura** en todas partes: en la ficha (marcados con un candado y una etiqueta **solo lectura**), en la edición de cuadrícula y la edición masiva del inventario, en las importaciones de hojas de cálculo, a través de la API REST, el servidor MCP y otras extensiones. Un cambio en uno de ellos se rechaza con el error `extension_fields_locked`; guardar una ficha sin tocarlos conserva sus valores;
- las importaciones desde ServiceNow u otra plataforma, y la reversión de un lote en el registro de auditoría, dejan ese campo en su valor actual y señalan que se omitió, mientras se aplica el resto del registro.

Aplicar una licencia renovada o volver a activar la extensión hace que los campos vuelvan a ser editables al instante, sin reiniciar. En el editor del metamodelo estos campos siguen atribuidos a su extensión: no es posible quitar ni añadir esa atribución. Mientras la extensión esté instalada y activada, guardar el tipo de ficha en el editor del metamodelo o importar un paquete de espacio de trabajo nunca elimina la sección, los campos ni los subtipos que añadió: el editor no ofrece eliminarlos (una sección propia que contenga uno de sus campos puede eliminarse una vez que movió ese campo fuera), y la única forma de quitarlos es desactivar o desinstalar la extensión. Aún puede renombrar la sección, mover sus campos a secciones propias y cambiar la etiqueta de un campo: guardar el tipo de ficha y reiniciar conservan esos cambios. Los campos que movió se quedan donde los puso, pero al actualizar la extensión o volver a activarla se restablecen el nombre de la sección y las etiquetas de campo que define la extensión. Si un campo de este tipo se perdió de otra forma, se restaura automáticamente en el siguiente arranque. Lo que una extensión desactivada o desinstalada dejó atrás (por ejemplo, una sección conservada porque contiene un campo propio) puede eliminarse como cualquier otra sección.

### Fechas del ciclo de vida establecidas por una extensión {: #lifecycle-dates-set-by-an-extension }

Una extensión puede mantener por sí misma al día determinadas fases del ciclo de vida de algunas fichas — por ejemplo, una regla que deriva las fechas **Activo** y **Fin de Vida** de una aplicación a partir de las fechas de sus relaciones. Mientras lo hace, esas fechas se establecen **automáticamente**: la sección Ciclo de vida de la ficha las marca con una etiqueta **Automático** que nombra la extensión, y nadie puede cambiarlas a mano — ni en la ficha, ni con una importación de hoja de cálculo (que las omite e indica cuántas), ni con la API REST o el servidor MCP (ambos la rechazan con el error `lifecycle_maintained`). Las demás fases de la ficha siguen siendo editables, y se mantienen en orden cronológico con las automáticas. Para ello, una extensión necesita el permiso de acceso `core.cards.maintain_lifecycle` (más abajo).

El bloqueo se mantiene **solo mientras la extensión esté habilitada y con licencia**. Si se deshabilita o se desinstala, o si caduca su licencia, todas las fechas vuelven a ser editables al instante — sin reiniciar — y **nunca se borra un valor**: las fechas que estableció la extensión permanecen en la ficha hasta que alguien las cambie. Para todo lo demás, las fechas automáticas son fechas de ciclo de vida normales: aparecen en el **Historial** de la ficha bajo la extensión, pueden romper la aprobación de una ficha aprobada como cualquier otro cambio, y los informes que leen el ciclo de vida — el [Informe de Costos](../guide/reports.md#cost-report), el [Informe de Ciclo de Vida](../guide/reports.md#lifecycle-report) y los informes con [viaje en el tiempo](../guide/reports.md#time-travel) — las siguen.

El **texto de ayuda del campo** — una guía plegable que se muestra debajo de un campo durante la entrada de datos — no necesita ninguna extensión: desde la versión 2.174.0, cualquier administrador del metamodelo lo escribe en el editor de campos (consulta [Metamodelo](metamodel.md)). Una extensión todavía puede incluir texto de ayuda en los campos que aporta; esa ayuda se muestra como solo lectura en el editor de campos.

## Permisos de acceso a datos {: #data-access-grants }

La mayoría de las extensiones solo trabajan con sus propios datos. Una extensión que se integra con los datos del núcleo — por ejemplo, un conector que sincroniza los todos con un gestor de tareas externo como Jira o MS Planner ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)) — debe declarar **grants** en su manifiesto firmado:

- `core.todos.read` / `core.todos.write` — leer o modificar todos a través del SDK de extensiones. La escritura incluye la lectura. En los todos del sistema (como las solicitudes de firma), una extensión de sincronización solo puede establecer la referencia externa mostrada como chip — nunca puede completarlos, editarlos, reasignarlos ni eliminarlos, y los todos de otra extensión siguen fuera de su alcance.
- `core.events.todo` — recibir los eventos de cambio de los todos, para que un conector reaccione de inmediato en lugar de esperar al siguiente ciclo de sondeo.
- `core.users.read` — consultar usuarios (solo nombre, correo y estado activo) para que un conector pueda emparejar responsables con cuentas de la herramienta externa. No se expone ningún dato de rol, inicio de sesión o preferencias, y las extensiones nunca pueden modificar usuarios.
- `core.cards.read` — leer tarjetas, relaciones y el metamodelo, por ejemplo para que un conector pueda emparejar sus aplicaciones con registros de un sistema externo. Las tarjetas archivadas permanecen fuera de la vista.
- `core.cards.write` — crear, actualizar o archivar tarjetas y añadir relaciones, con exactamente la misma validación que aplica el editor de la aplicación. Las actualizaciones fusionan los valores de los campos en lugar de reemplazarlos, de modo que una extensión nunca puede borrar datos que no gestiona, y **no existe la eliminación permanente** — archivar, con su ventana de restauración, es la única eliminación posible para una extensión.
- `core.events.card` — recibir eventos de cambio de tarjetas y relaciones, para que un conector reaccione de inmediato a los cambios del inventario en lugar de esperar a su próximo ciclo de sondeo.
- `core.notifications.channel` — entregar las notificaciones que usted active en un canal propio de la extensión, por ejemplo un mensaje de chat. La extensión recibe el título, el mensaje y el enlace de una notificación, además de su identificador de usuario; no recibe su dirección de correo salvo que declare también `core.users.read`, y nunca recibe un tipo que usted no haya activado para ella. Las notificaciones que permanecen solo en la campana nunca se envían a un canal de extensión. Cada canal de extensión empieza **desactivado** para todos los tipos de notificación, incluidos los avisos administrativos (nueva extensión, actualización de extensión, actualización de Turbo EA): abra sus preferencias de notificación desde la campana y active la columna del canal para los tipos que quiera recibir allí. Un aviso que ya apareció en la campana antes de activar el canal no se vuelve a enviar.
- `core.adr.read` — leer las decisiones de arquitectura (referencia, título, estado, tarjetas vinculadas y los datos propios de la extensión sobre ellas).
- `core.adr.write` — registrar una decisión de arquitectura en **borrador** y vincularla a tarjetas activas, por ejemplo una extensión que anota el resultado de un análisis como decisión a revisar. Escribir implica leer. Una extensión nunca puede firmar una decisión, enviarla a revisión ni cambiar su estado — eso queda en manos de sus usuarios — y solo puede guardar datos en el registro bajo sus propias claves `ext.<key>.*`. Cada registro queda anotado en Admin → Registro de auditoría como un lote `ext:<key>`.
- `core.risks.read` — leer el registro de riesgos (referencia, título, categoría, nivel, estado, responsable, tarjetas vinculadas).
- `core.risks.write` — registrar un riesgo y vincularlo a tarjetas, por ejemplo una regla que registra un riesgo cuando una aplicación sin responsable supera un umbral de coste. Escribir implica leer. Un riesgo registrado así muestra **Extensión** como origen en el registro, recibe su referencia de la misma secuencia que los demás y su responsable recibe el todo y la notificación habituales. Una extensión puede modificar después el título, la descripción, el responsable y la fecha objetivo de los riesgos que **ella** registró — nunca los de otros, y nunca el estado de un riesgo: avanzarlo, aceptarlo y cerrarlo quedan en manos de sus usuarios.
- `core.notifications.send` — enviar una notificación a personas concretas, por ejemplo «una regla que configuró acaba de dispararse». Llega como el tipo **Aviso de extensión**, o como un tipo que la extensión declara por sí misma y que obtiene entonces su propia fila en las preferencias de notificación de cada persona (en la app activado, correo desactivado por defecto) — en ambos casos cada persona decide si llega a su campana, su bandeja o un canal de extensión, y puede desactivarla. Algunas de estas notificaciones abren sus detalles en la aplicación al hacer clic, ofreciendo la tarjeta relacionada y la página propia de la extensión solo a quienes pueden abrirlas. El enlace de una notificación así solo puede apuntar dentro de Turbo EA.
- `core.cards.maintain_lifecycle` — establecer automáticamente determinadas fases del ciclo de vida de las fichas y bloquearlas frente a ediciones manuales mientras la extensión esté activa (véase [Fechas del ciclo de vida establecidas por una extensión](#lifecycle-dates-set-by-an-extension)). Deshabilitar la extensión o una licencia caducada libera el bloqueo y conserva los valores.
- `core.stakeholders.write` — asignar o retirar roles de parte interesada en tarjetas, usando exactamente los roles que define el tipo de tarjeta. Es un grant separado de `core.cards.write` porque un rol de parte interesada otorga a la persona permisos sobre la tarjeta.
- `core.surveys.read` — leer el nombre, el estado y el grado de respuesta de una encuesta.
- `core.surveys.write` — enviar una encuesta de mantenimiento de datos a las partes interesadas de un conjunto de tarjetas, por ejemplo una regla programada que pide a los responsables de cada aplicación crítica por debajo del objetivo de calidad de datos que completen sus tarjetas — una solicitud por persona en lugar de un todo por tarjeta. Escribir implica leer. La encuesta aparece en **Admin → Encuestas** sin autor, sus campos son exactamente los que define el tipo de tarjeta y cada persona recibe la notificación de encuesta habitual. Una extensión nunca puede cerrar una encuesta ni aplicar sus respuestas — eso queda en sus manos — y revertir la ejecución que la envió (Admin → Registro de auditoría) cierra la encuesta y retira las solicitudes que nadie había respondido todavía.
- `core.agent.tools` — ofrecer algunas de las propias operaciones de la extensión a los asistentes de IA a través del [servidor MCP](mcp.md#extension-operations), como listar o crear los registros de la extensión. Un asistente solo las ve mientras la extensión está instalada, activada y con licencia, y solo las que permiten los permisos de su usuario; las llama con el propio inicio de sesión de ese usuario, de modo que las comprobaciones de permisos de la extensión se aplican como en la aplicación web. La configuración de la extensión — ajustes, credenciales, pruebas de conexión, datos de demostración — nunca se ofrece, ni tampoco las descargas de archivos.

Los grants forman parte del paquete firmado: quedan fijados al empaquetar y son visibles antes de instalar. Solo se aplican mientras la extensión está instalada, habilitada y con licencia — deshabilitarla o dejar caducar la licencia revoca el acceso de inmediato, sin reinicio. Cada cambio hecho por una extensión se registra en **Admin → Registro de auditoría** bajo el origen **Extensión**, y un todo reflejado desde un gestor externo muestra un chip con enlace al elemento externo.

Cada cambio realizado por una extensión aparece en **Admin → Registro de auditoría** como un lote `ext:<clave>` con diferencias campo a campo, y puede revertirse desde allí como cualquier otro lote. Los operadores tienen la última palabra: la variable de entorno `EXTENSION_WRITES_ENABLED=false` pausa todas las escrituras de extensiones (las lecturas siguen funcionando) una vez que el backend ha vuelto a arrancar — con Docker Compose, defínala en `.env` y ejecute `docker compose up -d` — y `EXTENSION_MAX_WRITES_PER_BATCH` / `EXTENSION_MAX_BATCHES_PER_MINUTE` limitan cuánto puede cambiar una extensión por lote y por minuto.

## Dónde aparecen las páginas de extensión

Las páginas de extensión aparecen en la navegación una vez que la extensión está instalada y con licencia — normalmente como su propia entrada de menú de nivel superior, aunque algunas se colocan dentro de un menú del núcleo junto a las entradas integradas: los informes bajo **Informes**, y las páginas de gobierno, riesgo o cumplimiento bajo **GRC**. Una página agrupada vuelve a una entrada de nivel superior cuando su menú no está disponible — el módulo está desactivado o no tienes su permiso — de modo que nunca desaparece de la navegación.
