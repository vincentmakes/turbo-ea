# Operaciones y actualizaciones

Esta página es la guía del operador para ejecutar Turbo EA en producción: cómo funcionan las actualizaciones y las migraciones de base de datos, cómo hacer copias de seguridad y revertir, qué entornos conviene tener y los tropiezos que atrapan a los equipos a gran escala.

## Imágenes de producción y fijación de versión

Las imágenes publicadas en `ghcr.io/vincentmakes/turbo-ea/*` son la forma recomendada de ejecutar producción: el `docker-compose.yml` estándar las descarga por defecto, y compilar desde el código fuente es un flujo de trabajo de desarrollo. Más allá de la comodidad, las imágenes publicadas ofrecen garantías de cadena de suministro que una compilación local no tiene: cada publicación es multiarquitectura (amd64 + arm64), está firmada con cosign (OIDC sin clave, verificable contra la identidad del workflow de GitHub Actions) y atestiguada con procedencia SLSA y un SBOM. Las imágenes se bloquean en la publicación ante CVE críticos, se reescanean a diario una vez publicadas y se reconstruyen semanalmente contra repositorios Alpine actualizados, de modo que los parches de las imágenes base llegan automáticamente. Si su organización exige verificación de firmas de imágenes en la admisión, las firmas cosign encajan directamente — consulte [Cadena de suministro](supply-chain.md) para los comandos de verificación.

El hábito más importante: **fije su versión**. La etiqueta `:latest` se reasigna en cada versión publicada y en la reconstrucción semanal — no en cada commit —, por lo que puede moverse según un calendario que usted no controla. Defina una etiqueta explícita en su `.env`:

```bash
TURBO_EA_TAG=2.23.1
```

Consulte [Fijar una versión](../getting-started/setup.md) para lo básico y [Versiones](../reference/releases.md) para el árbol completo de etiquetas y la política de canales de prelanzamiento.

## PostgreSQL gestionado { #managed-postgresql }

En entornos corporativos con acceso a un servicio de PostgreSQL gestionado — Azure Database for PostgreSQL, Amazon RDS / Aurora, Google Cloud SQL o similar —, ejecutar Turbo EA contra ese servicio es la configuración recomendada. El contenedor `db` incluido es un valor por defecto sin dependencias, no un requisito: apunte el backend a su instancia con las variables `POSTGRES_*` y omita el servicio incluido (consulte [Usar un PostgreSQL existente](../getting-started/setup.md)).

En Kubernetes, el [chart de Helm](kubernetes.md) usa esta misma base de datos gestionada como única base de datos admitida: nunca ejecuta PostgreSQL dentro del clúster.

Lo que el servicio gestionado le quita de encima:

- **Copias de seguridad y recuperación a un punto en el tiempo (PITR)** — automatizadas, con retención gestionada y restaurables a cualquier momento; exactamente lo que necesita la estrategia de reversión de más abajo.
- **Alta disponibilidad y conmutación por error** — redundancia zonal o regional sin operar su propia replicación.
- **Parcheo del motor, cifrado en reposo, aislamiento de red** — gestionados según la línea base de cumplimiento de su organización (puntos de conexión privados, integración con IAM).

Tres cosas que **no** cambian: el backend sigue ejecutando sus propias migraciones de Alembic al arrancar (el modelo de actualización de esta página es idéntico), el volumen `backend_data` sigue necesitando su propia copia de seguridad (los adjuntos y las extensiones no viven en PostgreSQL), y la custodia del `SECRET_KEY` sigue siendo suya. La imagen incluida trae PostgreSQL 18 — sirve cualquier versión mayor reciente que ofrezca su proveedor.

### Compruebe el límite de conexiones { #check-the-connection-limit }

El único ajuste que conviene confirmar antes de cambiar es el límite de conexiones. El backend se ejecuta como un único proceso y abre **hasta `DB_POOL_SIZE + DB_MAX_OVERFLOW` conexiones (30 de forma predeterminada)**. El contenedor `db` incluido permite 100, así que esto nunca aparece en la instalación por defecto; los planes gestionados de gama de entrada suelen limitar la base de datos por debajo, y PostgreSQL responde entonces `too many connections for database "turboea"`.

```sql
SELECT datname, datconnlimit FROM pg_database WHERE datname = 'turboea';
SELECT rolname, rolconnlimit FROM pg_roles    WHERE rolname = 'turboea';
SHOW max_connections;
```

`-1` significa «sin límite específico». Si el tope efectivo está por debajo de 30, súbalo o reduzca el pool en `.env`, dejando algunas conexiones libres para las copias de seguridad y las sesiones administrativas:

```dotenv
DB_POOL_SIZE=8
DB_MAX_OVERFLOW=2
DB_POOL_TIMEOUT=30
```

Para ver qué hay conectado realmente en cada momento:

```sql
SELECT state, count(*) FROM pg_stat_activity WHERE datname = 'turboea' GROUP BY state;
```

## Cómo funcionan las actualizaciones: migraciones de Alembic { #how-upgrades-work-alembic-migrations }

La compatibilidad del esquema de base de datos se gestiona automáticamente mediante [Alembic](https://alembic.sqlalchemy.org/). Al arrancar, el backend ejecuta `alembic upgrade head`, de modo que cada migración pendiente entre su esquema actual y la nueva versión se aplica — en orden — antes de que la aplicación sirva tráfico.

Las migraciones están numeradas secuencialmente y son acumulativas, lo que hace que los saltos de versión sean seguros: si actualiza, por ejemplo, de 2.10 a 2.23, todas las migraciones intermedias se ejecutan en secuencia. No necesita pasar por cada versión menor.

Algunos comportamientos que conviene conocer:

| Situación | Qué ocurre al arrancar |
|---|---|
| Base de datos nueva | Las tablas se crean directamente y la base se marca en head — sin repetición de migraciones. |
| Base de datos existente | Las migraciones pendientes se ejecutan automáticamente antes de que la API esté disponible. |
| `RESET_DB=true` | Todas las tablas se eliminan, se recrean y se vuelven a poblar. Nunca lo active en producción. |

Dentro de una misma línea de versión mayor, las migraciones se mantienen aditivas y compatibles hacia atrás al actualizar — consulte la [Política de compatibilidad](../reference/compatibility.md) para el contrato completo.

!!! warning "Nunca ejecute un backend antiguo contra un esquema más nuevo"
    Alembic solo migra hacia adelante al arrancar. Código antiguo contra un esquema más nuevo es comportamiento indefinido — esta es la restricción clave de la reversión (ver más abajo).

## El procedimiento de actualización { #the-upgrade-procedure }

1. **Lea el changelog.** Revise las entradas de `CHANGELOG.md` entre su versión actual y la de destino. Los cambios incompatibles incrementan la versión mayor.
2. **Haga una copia de seguridad** de la base de datos y del volumen de datos (ver más abajo).
3. **Suba la etiqueta y descargue:**

    ```bash
    TURBO_EA_TAG=2.24.0 docker compose pull
    docker compose up -d
    ```

4. **Observe los registros de arranque** y confirme que las migraciones terminan limpiamente antes de que la API sirva tráfico:

    ```bash
    docker compose logs -f backend
    ```

!!! note "Ventanas de mantenimiento"
    Las migraciones suelen ser rápidas, pero con inventarios grandes algunas migraciones de datos pueden tardar unos minutos, durante los cuales el backend no responde. Programe las actualizaciones en una ventana de mantenimiento.

### Saber cuándo hay una actualización disponible

En lugar de vigilar el repositorio, deje que la instancia se lo diga: Turbo EA comprueba a diario si hay una versión más reciente y avisa a los administradores en la campana de notificaciones, con el número de versión y las notas de la versión. Nunca descarga ni instala nada: el paso 1 anterior sigue empezando por leer el changelog. La comprobación está activada por defecto y puede desactivarse en [Administración → Configuración → General](settings.md#update-notifications), lo que además elimina la petición saliente en instalaciones aisladas. Cuando la actualización se completa, se avisa a todos los usuarios en la campana de notificaciones de que la aplicación se ha actualizado y pueden leer el changelog de las versiones recorridas. Cada notificación sigue mostrando la versión que anunció —las notas proceden del changelog incluido en la imagen—, de modo que un aviso antiguo nunca se responde con las notas de la versión más reciente.

## Copias de seguridad

Haga una copia de seguridad **antes de cada actualización**, y automatice una nocturna en cualquier caso:

```bash
docker compose exec db pg_dump -U turboea turboea > backup-$(date +%F).sql
```

Ajuste el usuario y el nombre de la base si cambió `POSTGRES_USER` / `POSTGRES_DB`. Un snapshot del volumen `postgres_data` es una alternativa equivalente. En un [servicio de PostgreSQL gestionado](#managed-postgresql), prefiera las copias automatizadas y la recuperación a un punto en el tiempo del proveedor antes que los dumps artesanales — un `pg_dump` ocasional sigue mereciendo la pena como copia portable e independiente del proveedor.

Respalde también el volumen **`backend_data`** — contiene los archivos adjuntos, las extensiones instaladas y los bundles de transferencia de espacio de trabajo que no residen en PostgreSQL.

Dos puntos más sobre la postura de recuperación:

- **Pruebe sus restauraciones periódicamente.** Una copia de seguridad que nunca se ha restaurado es una esperanza, no un plan.
- **Las tarjetas archivadas se eliminan de forma reversible** con una ventana de 30 días antes de la purga definitiva — esa es su red de seguridad para errores de datos, distinta de la recuperación de infraestructura.

## Reversión y recuperación { #rollback-and-recovery }

Las migraciones de esquema son en la práctica **solo hacia adelante en producción**: aunque Alembic admite técnicamente las reversiones, las migraciones que transportan datos no siempre pueden revertirse sin pérdidas, y la aplicación nunca ejecuta reversiones automáticamente. La estrategia de reversión fiable es:

1. Detenga la pila.
2. Restaure la copia de seguridad de la base de datos tomada antes de la actualización (en PostgreSQL gestionado: restauración a un punto en el tiempo justo anterior a la actualización).
3. Devuelva `TURBO_EA_TAG` a la versión anterior.
4. `docker compose up -d` — la base restaurada coincide con el esquema del código antiguo, por lo que todo es coherente.

!!! warning "Nunca revierta solo la imagen"
    Revertir la imagen manteniendo la base de datos migrada es la única combinación de la que el sistema de migración automática no puede protegerle. La copia de seguridad de la base y la etiqueta de la imagen se mueven juntas.

## Recuperar el acceso de administrador { #recovering-administrator-access }

Turbo EA rechaza los dos cambios que con más frecuencia dejan a un administrador fuera: no puede cambiar su propio rol a uno que no sea Administrador, ni desactivar su propia cuenta (véase [Usuarios y roles](users.md)). Queda el caso corriente: una contraseña olvidada, o una instancia cuyo único administrador ha dejado la empresa. Recorra esta lista en orden; solo el último paso toca la base de datos.

1. **Pida ayuda a otro administrador.** En **Admin → Usuarios → icono de edición → Contraseña** se establece una nueva contraseña para cualquier cuenta local. Es la vía normal y no requiere acceso al servidor.
2. **Use el restablecimiento de autoservicio.** El enlace **¿Olvidó su contraseña?** de la página de inicio de sesión envía por correo un enlace de restablecimiento. Solo funciona para cuentas locales y únicamente si [SMTP está configurado](settings.md): una instancia sin servidor de correo no tiene restablecimiento de autoservicio. Las cuentas SSO no tienen contraseña que restablecer; corríjalas en el proveedor de identidad.
3. **Restablézcala en la base de datos.** Solo cuando ya nadie pueda iniciar sesión como administrador.

### Restablecer una contraseña directamente en la base de datos

Genere el hash con la propia función de hash de la aplicación, de modo que el valor almacenado sea exactamente el que espera la comprobación de inicio de sesión. No lo improvise con `htpasswd` ni `openssl`:

```bash
docker compose exec -it backend python -c \
  "from app.core.security import hash_password; print(hash_password(input('New password: ')))"
```

Escribir la contraseña en el indicador la mantiene fuera del historial del intérprete de comandos. Copie la línea `$2b$…` que se imprime y, a continuación:

```bash
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U turboea -d turboea -c \
  "UPDATE users
      SET password_hash = '<pegue aquí el hash>',
          auth_provider = 'local',
          is_active = true,
          password_setup_token = NULL,
          sessions_valid_after = now()
    WHERE lower(email) = lower('admin@example.com');"
```

Cada cláusula tiene su motivo, porque el inicio de sesión las comprueba todas:

| Cláusula | Por qué está ahí |
|---|---|
| `password_hash` | La nueva credencial. Manténgala entre comillas simples: los hashes bcrypt contienen `$`, que de lo contrario el intérprete de comandos expandiría. |
| `auth_provider = 'local'` | Una contraseña nunca autentica una cuenta marcada como SSO. |
| `is_active = true` | Una cuenta inactiva se rechaza *después* de comprobar la contraseña, lo que se parece exactamente a una contraseña incorrecta. |
| `password_setup_token = NULL` | Invalida cualquier enlace de invitación pendiente, para que no pueda sobrescribir más adelante la contraseña que acaba de establecer. |
| `sessions_valid_after = now()` | Cierra la sesión de la cuenta en todas partes: se rechaza cualquier sesión iniciada antes de este momento. |

Si además se degradó la cuenta, restaure el rol en la misma sentencia añadiendo `role = 'admin'`.

Debe obtener `UPDATE 1`. `UPDATE 0` significa que ninguna fila coincidió: las direcciones de correo se almacenan tal como se escribieron, y es el `lower()` en ambos lados lo que hace que la comparación no distinga mayúsculas de minúsculas. Para localizar antes la fila correcta:

```bash
docker compose exec -T db psql -U turboea -d turboea -c \
  "SELECT email, role, is_active, auth_provider FROM users ORDER BY email;"
```

Dos cosas más que conviene saber:

- **Ajuste la conexión.** Use sus propios `POSTGRES_USER` / `POSTGRES_DB` si los cambió. En un servicio de PostgreSQL gestionado no existe el contenedor `db`: conéctese directamente con `psql`.
- **Las herramientas de IA siguen conectadas.** La sentencia anterior termina las sesiones de navegador de la cuenta, no las conexiones de sus herramientas de IA, que se renuevan solas. Si la cuenta pudo haberse usado indebidamente, revóquelas en [Conexiones activas](mcp.md#active-connections). Una contraseña cambiada en la aplicación termina ambas por sí sola (véase [Cuánto dura una sesión](#how-long-a-session-lasts)).

!!! note "La excepción admitida a «no edite la base de datos»"
    Editar la base de datos directamente es, por lo demás, un tropiezo, y con razón. Este procedimiento es seguro porque actualiza unas pocas columnas de una única fila de `users`: no cambia ningún esquema, así que no puede colisionar con una migración futura, y es el único estado que la interfaz y la API no pueden reparar por definición — hace falta acceso para restaurar el acceso.

## Cuánto dura una sesión { #how-long-a-session-lasts }

Un token de sesión es válido durante 24 horas (`ACCESS_TOKEN_EXPIRE_MINUTES`). La aplicación web lo renueva mientras está en uso, como máximo durante **30 días** desde el inicio de sesión (`SESSION_MAX_AGE_DAYS`, al menos 1); después la persona vuelve a iniciar sesión. La conexión de una herramienta de IA tiene [sus propios límites](mcp.md#connection-lifetime).

Una sesión termina antes cuando:

- se cambia o restablece la **contraseña** de la cuenta, por su titular o por un administrador;
- se cambia el **método de inicio de sesión** de la cuenta entre Local y SSO;
- la cuenta se **desactiva**, o termina su acceso de duración limitada.

La persona queda entonces desconectada en todos los navegadores, y los tres primeros casos desconectan también sus herramientas de IA. El navegador en el que alguien cambia su propia contraseña sigue con la sesión iniciada.

## Registros y flujo de auditoría { #logging-and-the-audit-stream }

Cada contenedor de Turbo EA registra en la salida estándar y no escribe archivos de registro propios, así que `docker compose logs <servicio>` — o `kubectl logs`, o el visor de registros de su plataforma — es donde hay que mirar. Importan tres flujos:

| Flujo | Contenedor | Qué contiene |
|-------|------------|--------------|
| **Registro de la aplicación** | `backend` | Arranque, migraciones, tareas en segundo plano, advertencias y errores. Fuera de desarrollo (`ENVIRONMENT` con cualquier valor distinto de `development`), cada línea es un objeto JSON con `timestamp`, `level`, `logger` y `message`, listo para un agregador de registros; en desarrollo las líneas son legibles por personas. El backend no registra cada solicitud — de eso se encarga el nginx de borde |
| **Flujo de auditoría** | `backend` | Cada entrada de la subpestaña **Seguridad y administración** del [Registro de auditoría](audit-log.md), escrita como una línea JSON en el logger `turbo_ea.audit` en el momento en que se almacena. Filtre por ese nombre de logger para separarlo del resto |
| **Registro de acceso** | `nginx` | Una línea por solicitud HTTP en el formato estándar `combined` de nginx — dirección del cliente, hora, línea de solicitud, estado, tamaño de la respuesta, referente y agente de usuario —, más el registro de errores de nginx |

```bash
docker compose logs -f backend | grep turbo_ea.audit   # solo el flujo de auditoría
docker compose logs -f nginx                            # cada solicitud HTTP
```

### Enviar los registros a un SIEM

Turbo EA no tiene un conector SIEM integrado, ni lo necesita: recopile la salida de sus contenedores como la de cualquier otra carga de trabajo, y filtre o enrute las líneas `turbo_ea.audit` en el lado receptor.

- **Docker Compose.** Ejecute el recolector que proporcione su SIEM (Fluent Bit, Vector o el agente de Elastic, Splunk o Datadog) sobre los archivos de registro de Docker, o asigne a los servicios `backend` y `nginx` un [controlador de registro](https://docs.docker.com/engine/logging/configure/) en un override de Compose:

    ```yaml
    services:
      backend:
        logging:
          driver: syslog
          options:
            syslog-address: "tcp://siem.example.internal:514"
            tag: "turbo-ea-backend"
    ```

- **Kubernetes.** El recolector de registros del clúster (un DaemonSet como Fluent Bit) ya lee la salida de los pods; no hace falta cambiar nada en el [chart de Helm](kubernetes.md).
- **Servicios de contenedores gestionados.** Azure Container Apps envía la salida de los contenedores a Log Analytics, Cloud Run a Cloud Logging y ECS en Fargate a CloudWatch Logs (consulte [Servicios de contenedores gestionados](managed-containers.md)); reenvíela desde allí.

El controlador predeterminado de Docker, `json-file`, solo conserva los registros de un contenedor hasta que rotan o se elimina el contenedor, así que la copia duradera es la de su SIEM. La base de datos guarda su propia copia de las entradas de auditoría durante el [periodo de retención](audit-log.md#retention) (365 días por defecto).

## Entornos y gobernanza de versiones

Para la mayoría de las organizaciones, **dos entornos** (Staging + Producción) son suficientes, porque las actualizaciones son imágenes publicadas por el proveedor, no compilaciones propias — usted valida, no desarrolla. Una cadena completa Dev/SIT/UAT/Prod aporta valor sobre todo si construye extensiones propias o integraciones pesadas.

| Entorno | Propósito | Notas |
|---|---|---|
| Dev / sandbox (opcional) | Probar cambios de metamodelo, demostraciones | `SEED_DEMO=true` para el conjunto de datos de demostración; `RESET_DB=true` da un comienzo limpio. |
| Staging | Validar primero las versiones nuevas | Datos similares a producción; recibe primero las etiquetas nuevas. |
| Producción | Etiqueta fijada, copias de seguridad, actualizaciones en ventana de mantenimiento | Nunca `latest`, nunca `RESET_DB`. |

Dos buenas formas de llevar datos realistas a staging:

- **[Transferencia de espacio de trabajo](workspace-transfer.md)**: exporte el espacio de trabajo de producción como un bundle `.zip` e impórtelo en staging. Staging conserva su propio inicio de sesión (SSO), su proveedor de IA y su configuración de correo: estos, y todas las contraseñas y claves, nunca forman parte de un bundle.
- **Restauración de base de datos**: restaure un `pg_dump` de producción en la base de staging (en un servicio gestionado, también funciona bien un clon o una restauración a un punto en el tiempo de la instancia de producción). Los secretos cifrados en la base derivan de `SECRET_KEY`, así que staging necesita el mismo `SECRET_KEY` o deberá reintroducir allí las credenciales de integración.

En cuanto a la gobernanza:

- Trate el archivo `.env` y el `TURBO_EA_TAG` fijado como configuración como código — guárdelos en su Git interno y convierta las actualizaciones en un cambio revisado (una pull request que sube la etiqueta).
- Como staging y producción descargan la misma etiqueta GHCR fijada, usted valida el artefacto idéntico byte a byte que va a promover.
- Actualice staging → déjelo reposar unos días → promueva la misma etiqueta a producción.

## Tropiezos comunes

1. **Ejecutar `latest` sin fijar** — un `docker compose pull` rutinario se convierte en una actualización imprevista con migraciones imprevistas, al ritmo de las publicaciones y no al suyo.
2. **Actualizar sin copia de seguridad** — las migraciones son solo hacia adelante; la copia de seguridad *es* su reversión.
3. **Perder o cambiar `SECRET_KEY`** — firma los JWT *y* deriva la clave de cifrado de los secretos almacenados (credenciales SMTP, SSO, ServiceNow). Cambiarlo hace que los secretos almacenados sean indescifrables, y hay que volver a confiar en los editores de extensiones en los que se confió en la página Extensiones (véase [Dónde se guarda la lista de editores de confianza](extensions.md#where-the-list-of-trusted-publishers-is-kept)). Trátelo como una credencial de base de datos: en una bóveda, estable, respaldado.
4. **`RESET_DB=true` olvidado en un archivo de entorno** — hace exactamente lo que dice, en cada arranque.
5. **Editar la base de datos directamente** — el estado del esquema pertenece a Alembic, y el DDL manual chocará con migraciones futuras. Lo mismo aplica a los datos: use la API o la interfaz para que los permisos, los eventos de auditoría y el recálculo de la calidad de los datos sigan siendo correctos. La única excepción admitida es la [recuperación del acceso de administrador](#recovering-administrator-access), para el caso en que ya nadie puede iniciar sesión para usar la API o la interfaz.
6. **No persistir los volúmenes** — `postgres_data` y `backend_data` deben sobrevivir a la recreación de contenedores; compruebe que sus herramientas de snapshot y copia de seguridad cubren ambos.
7. **Revertir la imagen sin restaurar la base de datos** — consulte [Reversión y recuperación](#rollback-and-recovery).
8. **Apuntar a un PostgreSQL gestionado sin comprobar su límite de conexiones** — el backend necesita hasta 30 conexiones de forma predeterminada. Un tope inferior aparece como `too many connections for database "turboea"` durante el uso normal; consulte la sección «Compruebe el límite de conexiones» más arriba.
