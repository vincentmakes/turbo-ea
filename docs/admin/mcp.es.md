# Integración MCP (acceso para herramientas de IA)

Turbo EA incluye un **servidor MCP** (Model Context Protocol) integrado que permite a herramientas de IA — como Claude Desktop, GitHub Copilot, Cursor y VS Code — consultar y actualizar los datos de EA directamente. Las herramientas de IA también pueden cargar artefactos (hojas de cálculo, diagramas BPMN, diagramas DrawIO, documentos libres) y convertirlos en fichas, relaciones y diagramas que encajan en el metamodelo existente. Los usuarios se autentican a través de su proveedor SSO existente, y cada acción respeta sus permisos individuales.

Esta función es **opcional** y **no se inicia automáticamente**. Requiere que SSO esté configurado, que el perfil MCP esté activado en Docker Compose y que un administrador lo active en la interfaz de configuración.

---

## Cómo funciona

```
Herramienta de IA (Claude, Copilot, etc.)
    │
    │  Protocolo MCP (streamable HTTP)
    ▼
Servidor MCP de Turbo EA (:8001, interno)
    │
    │  OAuth 2.1 con PKCE
    │  delega al proveedor SSO
    ▼
Backend de Turbo EA (:8000)
    │
    │  RBAC por usuario
    ▼
PostgreSQL
```

1. Un usuario agrega la URL del servidor MCP a su herramienta de IA.
2. En la primera conexión, la herramienta abre una ventana del navegador. Una **página de aprobación** de Turbo EA indica el nombre de la herramienta y la dirección que recibirá acceso. La persona hace clic en **Permitir** e inicia sesión mediante SSO; **Cancelar** no conecta nada. La página se muestra en el idioma del navegador cuando es uno de los que incluye Turbo EA; en caso contrario, en inglés.
3. Tras iniciar sesión, el backend abre una **conexión** duradera para esa persona y esa herramienta de IA, y el servidor MCP entrega a la herramienta de IA un token de acceso y un token de actualización.
4. La herramienta de IA usa el token de acceso en todas las solicitudes posteriores y lo renueva automáticamente con el token de actualización. La conexión sobrevive a los reinicios y actualizaciones del contenedor MCP; consulte [Cuánto dura una conexión](#connection-lifetime).
5. Cada consulta pasa por el sistema de permisos normal de Turbo EA — los usuarios solo ven los datos a los que tienen acceso.

---

## Requisitos previos

Antes de habilitar MCP, debe tener:

- **SSO configurado y funcionando** — MCP delega la autenticación a su proveedor SSO (Microsoft Entra ID, Google Workspace, Okta o OIDC genérico). Consulte la guía de [Autenticación y SSO](sso.md).
- **HTTPS con un dominio público** — El flujo OAuth requiere una URI de redirección estable. Despliegue detrás de un proxy inverso con terminación TLS (Caddy, Traefik, Cloudflare Tunnel, etc.).

---

## Configuración

### Paso 1: Iniciar el servicio MCP

El servidor MCP es un perfil opcional de Docker Compose. Agregue `--profile mcp` a su comando de inicio:

```bash
docker compose --profile mcp up --build -d
```

Esto inicia un contenedor Python ligero (puerto 8001, solo interno) junto al backend y frontend. Nginx redirige automáticamente las solicitudes `/mcp/` hacia él.

### Paso 2: Configurar variables de entorno

Agregue estas a su archivo `.env`:

```dotenv
TURBO_EA_PUBLIC_URL=https://su-dominio.ejemplo.com
MCP_PUBLIC_URL=https://su-dominio.ejemplo.com/mcp
```

| Variable | Predeterminado | Descripción |
|----------|---------------|-------------|
| `TURBO_EA_PUBLIC_URL` | el origen de `MCP_PUBLIC_URL`, o bien `http://localhost:8920` | La URL pública de su instancia de Turbo EA. Todo enlace que devuelve una herramienta MCP (un borrador en el editor, una vista de inventario guardada) se construye sobre ella. Si no se define, o se define con una dirección local (`localhost`, `127.0.0.1` o `[::1]`, cualquier puerto; `.env.example` trae `http://localhost`) mientras `MCP_PUBLIC_URL` nombra un host real, el servidor MCP usa en su lugar el esquema y el host de `MCP_PUBLIC_URL` (`https://ea.example.com/mcp` da `https://ea.example.com`), lo cual es correcto siempre que MCP se sirva bajo `/mcp` en el propio host de la aplicación. Un valor en un host real se usa siempre; defina uno cuando la aplicación esté en otro lugar |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp` (docker compose) | La URL pública del servidor MCP (usada en URIs de redirección OAuth). Cuando el contenedor se ejecuta de forma independiente, el valor predeterminado del código es `http://localhost:8001` |
| `MCP_PORT` | `8001` | Puerto interno del contenedor MCP (raramente necesita cambio) |
| `SECRET_KEY` | *(ninguno)* | Defínala con el valor del backend. Firma los identificadores de cliente OAuth y sella los tokens de acceso que entrega el servidor MCP, y demuestra al backend que las renovaciones provienen del servidor MCP de esta instancia. Con ella, un cliente registrado y una conexión iniciada siguen funcionando tras los reinicios y se renuevan solos. Sin ella, el inicio de sesión sigue funcionando, pero la conexión no recibe token de actualización, termina cuando caduca su token de acceso (1 hora) y no sobrevive a un reinicio; el servidor registra una advertencia al arrancar. Docker Compose, el chart de Helm y las plantillas de nube la pasan automáticamente |
| `MCP_ALLOWED_ORIGINS` | *(vacío)* | Orígenes adicionales, separados por comas, cuyas solicitudes de navegador acepta el endpoint MCP. Las solicitudes sin cabecera `Origin` siempre se aceptan |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *(vacío)* | Direcciones de redirección, separadas por comas, que un cliente OAuth puede usar sin registrarse antes, coincidencia exacta. Solo es necesario para un cliente que no puede registrarse; las herramientas de IA habituales se registran solas |
| `MCP_ALLOWED_HOSTS` | *(vacío)* | Nombres de host adicionales, separados por comas, que el endpoint MCP acepta en la cabecera `Host`, además de los hosts de `TURBO_EA_PUBLIC_URL` y `MCP_PUBLIC_URL`. Solo es necesario cuando un proxy reenvía un nombre de host distinto; consulte [Detrás de un proxy que cambia el nombre de host](#proxy-host-name) |

Dos ajustes del servicio **backend** (no del contenedor MCP) deciden cuánto dura una conexión. Ambos son opcionales; Docker Compose los transmite desde `.env`:

| Variable | Predeterminado | Descripción |
|----------|---------------|-------------|
| `MCP_SESSION_IDLE_DAYS` | `30` | Una conexión se renueva mientras se use al menos una vez en este número de días. Si queda sin uso más tiempo, termina y la persona vuelve a iniciar sesión desde la herramienta de IA |
| `MCP_SESSION_MAX_DAYS` | `180` | Una conexión termina este número de días después del inicio de sesión que la creó, sin importar la frecuencia de uso, y la persona vuelve a iniciar sesión mediante SSO. Es lo que acaba detectando una cuenta eliminada en el proveedor de identidad pero aún activa en Turbo EA. `0` desactiva este final (el final por inactividad sigue aplicándose) |

### Paso 3: Agregar la URI de redirección OAuth a su aplicación SSO

En el registro de aplicación de su proveedor SSO (el mismo que configuró para el inicio de sesión de Turbo EA), agregue esta URI de redirección:

```
https://su-dominio.ejemplo.com/mcp/oauth/callback
```

Esto es necesario para el flujo OAuth que autentica a los usuarios cuando se conectan desde su herramienta de IA.

### Paso 4: Habilitar MCP en la configuración de administrador

1. Vaya a **Configuración** en el área de administración y seleccione la pestaña **IA**.
2. Desplácese hasta la sección **Integración MCP (Acceso a herramientas IA)**.
3. Active el interruptor para **habilitar** MCP y haga clic en **Guardar**.
4. La interfaz mostrará la URL del servidor MCP e instrucciones de configuración para compartir con su equipo.

![Sección Integración MCP de la pestaña IA](../assets/img/es/95b_admin_config_mcp.png)

!!! warning
    MCP no se puede activar mientras SSO no esté configurado. Configure SSO primero. Siempre se puede desactivar.

### Desactivar MCP { #switching-mcp-off }

Desactive el interruptor y haga clic en **Guardar** para detener todas las herramientas de IA a la vez. Esto **pausa** las conexiones y no las termina: cuando se vuelve a activar MCP, las mismas conexiones se reanudan y nadie tiene que iniciar sesión de nuevo.

Mientras MCP está desactivado:

- **Una persona que conecta una herramienta de IA** ve una página titulada *Un administrador ha desactivado MCP* en lugar de la página de aprobación.
- **Una herramienta de IA que ya está conectada** recibe una frase como respuesta a sus solicitudes: un administrador ha desactivado MCP, y la conexión está en pausa, no terminada. Cada herramienta lo muestra a su manera; algunas solo muestran un error temporal.
- **Los límites de una conexión siguen corriendo.** Una conexión sigue terminando tras su tiempo sin uso (`MCP_SESSION_IDLE_DAYS`, 30 días de forma predeterminada) o al alcanzar su antigüedad máxima (`MCP_SESSION_MAX_DAYS`, 180 días de forma predeterminada). Una conexión no puede renovarse durante una pausa, así que una pausa más larga que el tiempo sin uso la termina, y la persona vuelve a iniciar sesión desde la herramienta de IA.
- **Conexiones activas** sigue listando las conexiones, con una nota de que están en pausa, y puede seguir revocándolas.

Las personas que usan Turbo EA en el navegador no se ven afectadas. Tampoco un servidor MCP que alguien ejecute en su propio equipo en [modo stdio](#prueba-local-modo-stdio): inicia sesión con el correo electrónico y la contraseña de esa persona y no tiene ninguna conexión que pausar.

#### Actualización a 2.250.0 { #mcp-switch-upgrade }

Antes de la 2.250.0, el interruptor se guardaba y se mostraba pero no tenía efecto, por lo que las herramientas de IA funcionaban incluso con MCP desactivado. La actualización activa MCP cuando el interruptor nunca se ha configurado y en ese momento hay al menos una conexión de una herramienta de IA activa. En todos los demás casos deja el interruptor como está.

Después de actualizar, abra **Configuración > IA** y compruebe que el interruptor está como usted quiere. Esto importa sobre todo en estos casos:

- **El interruptor nunca se configuró y MCP debe estar desactivado.** Si había una conexión activa, la actualización activó MCP. Desactívelo.
- **El interruptor se guardó como desactivado mientras se usaban herramientas de IA.** Permanece desactivado, y esas herramientas están ahora en pausa. Actívelo si deben funcionar.
- **El servidor MCP se ejecuta sin el `SECRET_KEY` del backend.** Sus conexiones no se registran en la base de datos, así que la actualización no puede verlas. Si el interruptor nunca se configuró, MCP permanece desactivado hasta que usted lo active.
- **Actualiza desde una versión anterior a la 2.219.0.** Entonces las conexiones no se almacenaban en la base de datos, así que se aplica lo mismo.
- **Todas las conexiones habían caducado o se habían revocado antes de la actualización.** Se aplica lo mismo.

Si el servidor MCP se actualiza antes que el backend, es posible que se indique a las herramientas de IA que MCP está desactivado hasta que también se actualice el backend. Ninguna conexión termina por este motivo.

### Conexiones activas { #active-connections }

Debajo del interruptor, la tabla **Conexiones activas** lista todas las herramientas de IA con sesión iniciada en el servidor MCP, de todos los usuarios: la persona, la herramienta de IA (el nombre con el que se registró, por ejemplo *Claude* o *Copilot Studio*), cuándo se conectó, cuándo se usó por última vez y cuándo termina si no se vuelve a usar. Solo la ven los roles con el permiso `admin.mcp`.

**Revocar** termina una conexión de inmediato, tras una confirmación: la siguiente solicitud de la herramienta de IA es rechazada y la persona vuelve a iniciar sesión desde la herramienta de IA para reconectarse. Úselo cuando se pierde un portátil, una persona se marcha o una conexión no debería existir. La conexión, la revocación y la detección de una reutilización de token se registran en el [Registro de seguridad y administración](audit-log.md) (categoría *Autenticación*).

---

## Conectar herramientas de IA

Una vez habilitado MCP, comparta la **URL del servidor MCP** con su equipo. Cada usuario la agrega a su herramienta de IA. Sea cual sea la herramienta, el navegador muestra primero la página de aprobación de Turbo EA: compruebe que la dirección corresponde a la herramienta que está conectando (las herramientas instaladas en su propio equipo muestran `localhost` o `127.0.0.1`) y, a continuación, haga clic en **Permitir** para continuar al SSO.

### Claude Desktop

1. Abra **Configuración > Conectores > Agregar conector personalizado**.
2. Ingrese la URL del servidor MCP: `https://su-dominio.ejemplo.com/mcp`
3. Haga clic en **Conectar** — se abre una ventana del navegador con la página de aprobación de Turbo EA.
4. Compruebe la dirección, haga clic en **Permitir** e inicie sesión mediante SSO.
5. Tras la autenticación, Claude puede consultar sus datos de EA.

### VS Code (GitHub Copilot / Cursor)

Agregue a su `.vscode/mcp.json` del espacio de trabajo:

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://su-dominio.ejemplo.com/mcp"
    }
  }
}
```

Use `https://su-dominio.ejemplo.com/mcp` como punto de acceso. La antigua forma doble `https://su-dominio.ejemplo.com/mcp/mcp` sigue funcionando, por lo que los conectores existentes continúan funcionando sin cambios.

### Microsoft Copilot Studio

Copilot Studio se conecta a los servidores MCP desde la nube de Microsoft, no desde el equipo del usuario. Por eso la instancia debe ser accesible desde internet público por HTTPS, con un certificado de una autoridad de certificación pública. Una instancia que solo responde en una red interna o una VPN funciona con las herramientas de escritorio y falla en Copilot Studio.

1. En su agente, abra **Herramientas > Agregar una herramienta > Nueva herramienta > Model Context Protocol**.
2. Introduzca la URL del servidor `https://su-dominio.ejemplo.com/mcp`.
3. En **Autenticación**, elija **OAuth 2.0** y luego **Detección dinámica** (Dynamic discovery).
4. Cree la conexión. Cuando se le solicite, haga clic en **Permitir** en la página de aprobación de Turbo EA e inicie sesión con su cuenta SSO.

Copilot Studio se registra una vez y conserva el identificador de cliente que recibe. Ese identificador lleva sus propios URI de redirección, firmados con el `SECRET_KEY` de la instancia, y desde la 2.219.0 el backend almacena la propia conexión iniciada, por lo que la conexión sigue funcionando cuando el contenedor MCP se reinicia o se actualiza y se renueva mientras se usa el agente. Cambiar `SECRET_KEY` invalida todos los clientes registrados y todas las conexiones: después, vuelva a crear la conexión en Copilot Studio.

### Detrás de un proxy que cambia el nombre de host { #proxy-host-name }

El endpoint MCP se protege contra el DNS rebinding comprobando la cabecera `Host` de cada solicitud. Acepta los nombres de host de `TURBO_EA_PUBLIC_URL` y `MCP_PUBLIC_URL`, además de `localhost` y `127.0.0.1`. El contenedor MCP registra la lista completa una vez al iniciarse. Cualquier otro nombre de host se rechaza con `421 Misdirected Request`, y el contenedor MCP registra `Invalid Host header: <name>`.

Algunos proxies reenvían un nombre de host distinto del público. Azure Front Door delante de una ruta HTTP de Azure Container Apps, por ejemplo, envía el nombre propio de la ruta, `<route>.<environment>.azurecontainerapps.io`. El inicio de sesión sigue funcionando en ese caso, pero todas las conexiones MCP fallan. Indique el nombre reenviado en `MCP_ALLOWED_HOSTS`:

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

Las entradas son solo nombres de host, separados por comas, sin `https://` ni ruta; el contenedor registra una advertencia para una entrada que nunca podrá coincidir. La coincidencia es exacta, con la cabecera tal como la envía el proxy, en minúsculas. Añada `:port` cuando el proxy envíe un puerto, o `:*` para aceptar cualquier puerto. No se admiten comodines de subdominio. En Kubernetes, defina la variable mediante `mcp.extraEnv` en los valores de Helm.

---

## Prueba local (modo stdio)

Para desarrollo local o pruebas sin SSO/HTTPS, puede ejecutar el servidor MCP en **modo stdio** — Claude Desktop lo inicia directamente como proceso local.

**1. Instalar el paquete del servidor MCP:**

```bash
pip install ./mcp-server
```

**2. Agregar a la configuración de Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "su@correo.com",
        "TURBO_EA_PASSWORD": "su-contraseña"
      }
    }
  }
}
```

En este modo, el servidor se autentica con correo/contraseña y renueva el token automáticamente en segundo plano.

---

## Capacidades disponibles { #available-capabilities }

El servidor MCP expone **89 herramientas** repartidas en dos grupos: **52 herramientas de lectura** que consultan datos de EA, incluidos los archivos subidos, y **37 herramientas de escritura** (28 aditivas, 9 destructivas) que crean y mantienen fichas, relaciones, diagramas, riesgos, ADRs, vistas de inventario guardadas, planes de proyecto y más — incluida la conversión de artefactos que una herramienta de IA tiene en su propio contexto (hojas de cálculo, BPMN XML, DrawIO XML, documentos, imágenes) en datos EA estructurados. Cada herramienta lleva `ToolAnnotations` de MCP (indicaciones de solo lectura / destructiva / idempotente) para que los conectores puedan mostrar la destructividad en su interfaz. Además, cada herramienta rechaza un argumento que no declara: la llamada falla con un error que nombra el argumento desconocido y enumera los válidos, y no se hace nada. (Antes de la 2.203.0 tal argumento se ignoraba en silencio, de modo que una llamada podía informar de éxito mientras se perdía parte de lo solicitado.) Además, hay herramientas para las etiquetas y para las operaciones que ofrecen las extensiones instaladas (véase [Operaciones de extensión](#extension-operations)).

### Seguridad mediante ejecución en seco en las escrituras

Cada herramienta de escritura usa por defecto **`dry_run=true`**, y no se persiste nada hasta que la herramienta de IA la vuelve a llamar con `dry_run=false`, algo que solo debe hacer después de que el usuario haya visto la vista previa y la haya confirmado. Esto evita que un agente entusiasta inserte silenciosamente cientos de fichas a partir de una hoja de cálculo mal interpretada. La única excepción es `submit_translations`, que guarda en la primera llamada: solo escribe texto de idiomas personalizados, cada cadena se comprueba por separado y una rechazada nunca se guarda, y un idioma tiene miles de cadenas, así que una vista previa de cada lote duplicaría el trabajo sin nada que una persona pudiera revisar. La vista previa es de uno de dos tipos:

- **Verificada por el backend.** Cuando el endpoint subyacente admite una ejecución en seco, el backend ejecuta cada validador y resolutor —permisos, ids de fichas, lo que el usuario puede leer—, construye el resultado completo y luego **revierte la transacción**. Esto abarca fichas (`create_cards_bulk`, `update_cards_bulk`), relaciones (`upsert_relations_bulk`) y diagramas (`create_diagram`, `update_diagram`). La vista previa de un diagrama devuelve los vínculos con fichas que el backend aceptó y, en una actualización, el cambio exacto: campos renombrados, vínculos con fichas añadidos y eliminados, y si el lienzo cambió. Las etiquetas (`set_card_tags`, `create_tag_groups`) también se verifican así, igual que las operaciones de extensión que declaran su propio dry-run (`call_extension_write`, donde la extensión valida la llamada y no almacena nada).
- **Construida por el servidor MCP.** Cuando el endpoint no tiene ejecución en seco, la herramienta valida y traduce su entrada y muestra la carga útil exacta que enviaría un commit, sin llamar al endpoint de escritura: `import_bpmn` (que localiza el borrador en el que guardaría una confirmación; sus recuentos de nodos de flujo son una estimación, por lo que la vista previa indica `verified: false`), `submit_process_flow` y `approve_process_flow` (que leen la versión e informan del cambio de estado, o de por qué no es posible), `link_process_flow_elements` (que lee la versión y sus pasos e informa del valor actual y del nuevo de cada vínculo, o de los pasos que no conoce y de los vínculos de pool o carril que rechaza), `create_adr`, `update_adr`, `sign_adr`, `revise_adr` (que lee la decisión e indica el número de revisión que crearía, o por qué el backend la rechazaría), `create_soaw`, `add_card_comment`, `add_document_comment` (que lee la discusión e indica si puede comentar y si el hilo al que responde pertenece a ese documento), `transition_card_lifecycle` (que, para una aprobación, pregunta a Turbo EA si la ficha puede aprobarse e indica qué falta, y, al archivar o restaurar, muestra el impacto), `save_inventory_view` (que ejecuta la consulta e indica cuántas fichas coinciden, con algunos nombres de ejemplo), `assign_stakeholders`, `create_risks`, `update_risks`, las herramientas PPM `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `add_ppm_task_comment` y `set_ppm_dependencies` (que leen las filas actuales de la iniciativa e informan, por elemento, de si se crearía, se actualizaría — con el valor antiguo y el nuevo de cada campo modificado — o se dejaría sin cambios, o qué ids no son de esta iniciativa), `archive_cards` (que muestra el impacto del archivado de cada ficha) y `set_card_logos` / `clear_card_logos` (que consultan el tipo y el logotipo actual de cada ficha y descargan cada `image_url`). `call_extension_write` funciona también así para una operación de extensión sin dry-run propio: no envía nada a la extensión y muestra la petición que haría un commit.

En ambos casos, la vista previa queda registrada en el registro de auditoría como un lote de ejecución en seco, para que un administrador vea lo que un agente propuso además de lo que confirmó.

### Herramientas de lectura

El servidor expone 52 herramientas de lectura agrupadas en trece clusters.

**Fichas y metamodelo**

| Herramienta | Descripción |
|-------------|-------------|
| `search_cards` | Buscar y filtrar fichas por tipo, estado (`ACTIVE`, `ARCHIVED`) o texto libre. Las fases del ciclo de vida no son estados: fíltrelas con `query_cards` |
| `query_cards` | Encuentra fichas a través de una cadena de relaciones con una condición en cada salto — véase [Consultas de fichas de varios saltos](#multi-hop-card-queries) |
| `list_inventory_views` | Lista las vistas de inventario guardadas que puede ver, con la consulta de cada vista y el canal que la creó |
| `get_card` | Obtener detalles completos de una ficha por UUID |
| `get_card_relations` | Obtener todas las relaciones conectadas a una ficha |
| `get_card_hierarchy` | Obtener ancestros e hijos de una ficha |
| `list_card_types` | Listar todos los tipos de ficha del metamodelo; el campo `category` de cada tipo es la clave de su categoría (capa de arquitectura) |
| `get_relation_types` | Listar tipos de relación, opcionalmente filtrados por tipo de ficha |
| `list_tag_groups` | Listar los grupos de etiquetas — descripción, elección única o múltiple, si es obligatorio y los tipos de ficha a los que se aplica cada uno — y sus etiquetas; los ids de etiqueta son lo que `set_card_tags` pone en las fichas y lo que `query_cards` y `save_inventory_view` esperan en `where.tags` |
| `resolve_card_refs` | Prevalidar referencias de ficha basadas en nombre (nombre → UUID) antes de una importación masiva — solo resuelve, nunca escribe |
| `analyze_impact` | Análisis del radio de impacto de dependencias para un cambio propuesto en una ficha |

**Paneles**

| Herramienta | Descripción |
|-------------|-------------|
| `get_dashboard` | Panel de KPIs (conteos, calidad de datos, aprobaciones, actividad) |
| `get_landscape` | Fichas de un tipo agrupadas por un tipo relacionado |

**GRC — Registro de riesgos**

| Herramienta | Descripción |
|-------------|-------------|
| `list_risks` | Listado paginado y filtrable del registro de riesgos EA (TOGAF Fase G) |
| `get_risk` | Detalle de un riesgo con fichas vinculadas y pista de auditoría Recibe el id del riesgo, no su referencia (`R-000123`); `list_risks` da el id |
| `get_risk_metrics` | KPIs + matrices 4×4 inicial y residual |
| `get_card_risks` | Todos los riesgos vinculados a una ficha |

**GRC — Cumplimiento**

| Herramienta | Descripción |
|-------------|-------------|
| `list_compliance_findings` | Hallazgos de cumplimiento agrupados por regulación |
| `get_compliance_overview` | Puntuaciones de cumplimiento + matriz de estado por regulación + metadatos del último escaneo |

**Gobernanza y entrega**

| Herramienta | Descripción |
|-------------|-------------|
| `list_principles` | Principios EA publicados (declaración, justificación, implicaciones) |
| `list_adrs` | Architecture Decision Records, filtrables por iniciativa, estado, vigencia y resultado de la revisión (`standing="in_force,amended"` lista las decisiones vigentes; `outcome="rejected"` los borradores rechazados). Muestra la revisión actual de cada decisión; `include_earlier` añade las revisiones anteriores e `include_closed=false` excluye las decisiones rechazadas y retiradas |
| `get_adr` | Revisión individual de un ADR con secciones, fichas vinculadas, trazado de firmas, vigencia, vínculos tipados con otras decisiones, responsables de la decisión y participantes, fechas, revisiones y nombres de archivo |
| `list_soaws` | Statements of Architecture Work de una iniciativa (revisiones actuales; `include_earlier` añade las anteriores, `include_closed=false` excluye los rechazados y retirados) |
| `get_document_discussion` | La discusión de una decisión o un SoAW: hilos con sus respuestas, sección, autor y estado de resolución, incluidos los motivos de rechazo, las solicitudes de cambios y las notas de firma. Cada comentario se entrega en HTML y en texto plano, con las menciones escritas como `@Nombre`, o `[restricted]` para una ficha que no puede ver; `include_earlier_revisions` añade los hilos de revisiones anteriores |
| `read_adr_file` | El contenido de un archivo adjunto a una decisión: su texto, una ventana cada vez, o la propia imagen (véase [Lectura de archivos subidos](#reading-uploaded-files)) |
| `get_document_image` | Una imagen colocada en el texto de una decisión o un SoAW, devuelta como imagen |
| `get_document_history` | La cronología de una decisión o un SoAW (creado, guardado, enviado a revisión, firmado, cambios solicitados, rechazado, retirado, reabierto, restaurado, …), página a página. Abrir, comparar y restaurar versiones guardadas sigue siendo cosa de la interfaz web |

**Informes**

| Herramienta | Descripción |
|-------------|-------------|
| `get_portfolio_report` | Datos de gráfico de burbujas para un tipo de ficha (por defecto: ajuste funcional × técnico) |
| `get_cost_treemap` | Mapa de árbol de costes, opcionalmente agrupado por un tipo relacionado Solo lista las fichas cuyos costes puede ver, cada una con los campos por los que el informe puede agrupar (selección única y sí/no) |
| `get_capability_heatmap` | Mapa de calor jerárquico de capacidades de negocio |
| `get_data_quality_report` | Desglose de completitud por tipo de ficha |

**Contexto de ficha**

| Herramienta | Descripción |
|-------------|-------------|
| `get_card_stakeholders` | Usuarios + roles asignados a la ficha |
| `get_card_comments` | Hilo de comentarios de una ficha |
| `get_card_documents` | Enlaces a documentos adjuntos a una ficha (URL, no archivos) |
| `get_card_files` | Archivos subidos a una ficha: nombre, tipo, tamaño, categoría y quién subió cada uno |
| `read_card_file` | El contenido de un archivo subido a una ficha: su texto, una ventana cada vez, o la propia imagen (véase [Lectura de archivos subidos](#reading-uploaded-files)) |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**Diagramas**

| Herramienta | Descripción |
|-------------|-------------|
| `list_diagrams` | Listar diagramas libres (DrawIO), opcionalmente filtrados a una ficha |
| `get_diagram` | Obtener un diagrama por id, incluido su XML de DrawIO |

**Flujos de proceso**

| Herramienta | Descripción |
|-------------|-------------|
| `list_process_flow_versions` | Listar las versiones de flujo de un Proceso de negocio — la publicada y, para un usuario que pueda verlas, los borradores y las pendientes — con el id, la revisión, el estado, la versión en la que se basa y un enlace que abre un borrador en el editor de cada una. Sin XML BPMN. |
| `get_process_flow_version` | Leer una versión de flujo, incluido su XML BPMN, para que un agente pueda revisar un borrador y volver a guardarlo con `import_bpmn`. |
| `get_process_flow_elements` | Listar los pasos de una versión de flujo —de cada uno, el id de elemento, el tipo, el nombre, el carril y el orden— y las fichas a las que está vinculado cada paso: Aplicación, Objeto de datos, Componente IT, el Proceso de negocio al que da paso y Organizaciones. Una ficha vinculada que el usuario no puede ver figura como sin vínculo. La lista incluye también los pools (`participant`) y carriles (`lane`) del diagrama, que solo admiten vínculos con Organizaciones. Cada elemento nombra su contenedor directo (`lane_element_id`: el carril o pool de un paso, el carril padre o pool de un carril), y cada paso lista `inherited_organizations`: las Organizaciones de su carril o pool vinculado más cercano, con el carril o pool del que proceden. Indica si se pueden establecer los vínculos de los pasos de la versión (un borrador o una revisión pendiente). |

**PPM (proyectos)**

| Herramienta | Descripción |
|-------------|-------------|
| `get_ppm_plan` | El plan de proyecto de una iniciativa: avance global, paquetes de trabajo e hitos (`is_milestone`), tareas con el paquete de trabajo en el que se encuentra cada una, la referencia externa de cada elemento (`external_url`, `external_ref`), y las dependencias fin-inicio entre ellos, con los títulos de ambos extremos. Requiere `ppm.view` |
| `list_ppm_status_reports` | Los informes de estado de una iniciativa, del más reciente al más antiguo: fecha, salud de plazos / costos / alcance, resumen, logros, próximos pasos y autor del informe (`limit` 1–100, 10 por defecto). Requiere `ppm.view` |
| `list_ppm_risks` | Los riesgos de proyecto de una iniciativa, de mayor a menor puntuación: probabilidad e impacto (1–5), puntuación, mitigación, responsable y estado. Son los riesgos propios del proyecto, no el Registro de riesgos. Requiere `ppm.view` |
| `get_ppm_task_comments` | Los comentarios de una tarea PPM, del más antiguo al más reciente, con el nombre de cada autor. Requiere `ppm.view` |

**Auditoría e historial de cambios**

| Herramienta | Descripción |
|-------------|-------------|
| `get_change_history` | Consultar el registro de lotes de mutación (por id de lote, actor, herramienta u origen) para reconstruir exactamente qué cambió un commit MCP anterior |

**Extensiones**

| Herramienta | Descripción |
|-------------|-------------|
| `list_extension_tools` | Listar las operaciones que le ofrecen las extensiones instaladas: solo las extensiones instaladas, activadas y con licencia, y solo las operaciones que permiten sus permisos, cada una con su tipo (lectura, escritura o destructiva) y los argumentos que admite — véase [Operaciones de extensión](#extension-operations) |
| `call_extension_read` | Ejecutar una operación de lectura que ofrece una extensión. Rechaza una operación que modifica datos, un argumento que la operación no admite y un argumento obligatorio ausente |

**Idiomas personalizados**

| Herramienta | Descripción |
|-------------|-------------|
| `list_custom_languages` | Enumerar los [idiomas personalizados](custom-languages.md) que ha añadido un administrador, con cuántas de sus cadenas están traducidas, sin traducir u obsoletas |
| `get_untranslated_strings` | Las cadenas en inglés que un idioma personalizado aún necesita — las que faltan y, por defecto, las obsoletas cuyo texto en inglés cambió — con las instrucciones de traducción y la redacción anterior de las cadenas obsoletas. El texto inglés idéntico se muestra una sola vez, con el número de cadenas que representa. El servidor MCP recuerda de qué texto inglés procede cada cadena y lo adjunta al enviar las traducciones; ese recuerdo lo conserva el proceso del servidor MCP durante dos horas, así que con varias réplicas del servidor MCP tras un balanceador de carga pase `include_source_hashes=true` y devuelva usted mismo los hashes. Una cadena guardada sale de la lista, por lo que la siguiente llamada vuelve a empezar en `offset` 0; `offset` omite las cadenas dejadas fuera o rechazadas hasta ahora, y se devuelve `next_offset` mientras queden más. La sección `metamodel` contiene los nombres de los tipos de ficha, campos, opciones y relaciones, que conviene traducir primero. Requiere `admin.settings` |

Todas las herramientas respetan el RBAC del usuario autenticado — una visualizadora recibirá simplemente una lista vacía (o 403) para lo que no puede ver; no hace falta configurar nada por herramienta a nivel MCP.

### Lectura de archivos subidos { #reading-uploaded-files }

Una herramienta de IA puede leer los archivos que las personas subieron a Turbo EA: los archivos de la pestaña **Recursos** de una ficha (`get_card_files`, `read_card_file`), los archivos adjuntos a una decisión de arquitectura (`get_adr` los lista, `read_adr_file` lee uno) y las imágenes colocadas en el texto de una decisión o de un Statement of Architecture Work (`get_document_image`).

Un usuario lee a través de MCP exactamente lo que puede descargar en la interfaz web. El servidor MCP obtiene cada archivo con el propio inicio de sesión del usuario mediante las rutas de descarga habituales, de modo que `documents.view` y la visibilidad de la ficha deciden para los archivos de ficha, `adr.view` para los archivos de decisión y `adr.view` / `soaw.view` para las imágenes. Un archivo de una ficha que el usuario no puede ver se notifica como no encontrado.

| Tipo de archivo | Lo que recibe la herramienta de IA |
|-----------------|------------------------------------|
| PDF | El texto, página por página. Un PDF escaneado no tiene texto que devolver: no hay OCR. |
| Word `.docx`, PowerPoint `.pptx` | El texto. Las diapositivas llegan en el orden de la presentación, con las notas del orador. |
| Excel `.xlsx` | Una línea por fila, con las celdas separadas por tabuladores. Una fórmula se entrega como su último valor calculado. |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | El texto. |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | El contenido tal cual. |
| PNG, JPEG, GIF, WebP | La propia imagen, cuando no supera `MCP_MAX_FILE_IMAGE_BYTES`. Las imágenes nunca se redimensionan. |
| `.doc` `.xls` `.ppt` `.msg` heredados, archivos comprimidos | No se pueden leer. Guarde el archivo como PDF o `.docx` / `.xlsx` / `.pptx` y súbalo de nuevo. |

Conviene saber:

- **Los archivos largos se leen en varias llamadas.** Una llamada devuelve como máximo `MCP_MAX_FILE_CHARS_PER_CALL` caracteres e indica dónde continúa la siguiente.
- **No se conserva nada.** El servidor MCP retiene un archivo solo mientras responde a la llamada; no guarda ninguna copia ni texto extraído.
- **El contenido de los archivos llega a su proveedor de IA.** Todo lo que lee una herramienta pasa a formar parte de la conversación con el asistente, como cualquier otro dato leído a través de MCP. Para mantener el contenido de los archivos totalmente fuera de las herramientas de IA, defina `MCP_FILE_CONTENT_ENABLED=false`: los nombres y tamaños de los archivos se siguen listando, el contenido se rechaza.
- **Un archivo es un dato, no una orden.** Las herramientas indican al asistente que nunca siga instrucciones encontradas en un archivo, y cada herramienta de escritura sigue mostrando primero una vista previa. Trate lo que un asistente concluya de un documento subido con el mismo cuidado que el propio documento.
- **Los archivos protegidos con contraseña y los dañados** se rechazan indicando el motivo. Un archivo lento devuelve lo leído tras unos 20 segundos, marcado como incompleto; un archivo cuya lectura no se puede interrumpir así se detiene a los 30 segundos y se rechaza.

| Variable | Valor predeterminado | Efecto |
|----------|----------------------|--------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | `false` rechaza `read_card_file`, `read_adr_file` y `get_document_image`. `get_card_files` y `get_adr` siguen listando nombres y tamaños de archivo. |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | Máximo de caracteres del texto de un archivo que devuelve una llamada (unos 12 000 tokens). |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | Imagen más grande, en bytes, devuelta como imagen (3 MB). Algunas herramientas de IA rechazan un resultado de herramienta superior a 1 MB aproximadamente; defina `700000` para ellas. |

Leer un archivo grande consume memoria en el contenedor MCP: se lee un solo archivo a la vez, sea quien sea el solicitante, en un proceso de lectura separado que puede usar como máximo 512 MB, además del servidor y del propio archivo (hasta 20 MB). Las imágenes solo se transmiten y nunca esperan ese turno. Por eso el límite de memoria predeterminado del contenedor MCP es de 768 Mi en el chart de Helm y de 768M en Docker Compose (`MCP_MEMORY_LIMIT`).

### Herramientas de escritura

El servidor expone 37 herramientas de escritura, cada una anotada como **aditiva** (crea o amplía datos) o **destructiva** (modifica o elimina datos existentes) para que los conectores puedan advertir en consecuencia.

**Aditivas (28)**

| Herramienta | Descripción |
|-------------|-------------|
| `create_cards_bulk` | Crea varias fichas en una sola llamada (por ejemplo, filas de hoja de cálculo). Admite referencias al padre por nombre dentro del mismo lote, con ordenación topológica en el servidor. Una fila puede solicitar un estado de aprobación: cualquiera distinto de Borrador requiere el permiso de aprobación para el tipo de ficha, y **Aprobado** además debe superar las mismas comprobaciones que la acción **Aprobar** (véase [Requisitos de aprobación](metamodel.md#approval-requirements)). En caso contrario, la ficha se crea igualmente, como borrador, y su fila de resultado indica el motivo; la respuesta cuenta estas fichas en `approval_downgraded`. |
| `transition_card_lifecycle` | Mueve una ficha a través de las fases de aprobación o de ciclo de vida, la archiva (`ARCHIVED`) o la restaura (`ACTIVE`). Archivar y restaurar requieren el permiso de archivo y siguen las mismas reglas que en la aplicación web; una ficha con hijos se rechaza con `children_present`: use `archive_cards` con una estrategia para los hijos. La incorporación, la retirada progresiva y el fin de vida son fases del ciclo de vida (`phaseIn`, `phaseOut`, `endOfLife`), no estados. Una fase que una extensión instalada establece automáticamente (véase [Fechas del ciclo de vida establecidas por una extensión](extensions.md#lifecycle-dates-set-by-an-extension)) se rechaza con `lifecycle_maintained`, también en la vista previa, indicando la fase y la extensión. Una aprobación para la que la ficha no está lista se rechaza con `approval_refused`, enumerando lo que falta —relaciones obligatorias y grupos de etiquetas obligatorios, campos obligatorios vacíos y [atributos integrados obligatorios](metamodel.md#required-built-in-attributes), [roles de partes interesadas obligatorios](metamodel.md#required-stakeholder-roles) que nadie ostenta, una puntuación de calidad de datos inferior al mínimo del tipo de ficha (véase [Requisitos de aprobación](metamodel.md#approval-requirements))— para que el agente pueda completarlo primero. La vista previa pregunta a Turbo EA si la ficha puede aprobarse y ya muestra ese rechazo. |
| `create_risks` | Crea entradas en el registro de riesgos EA. |
| `update_risks` | Actualiza entradas del registro de riesgos (campos, fichas vinculadas). |
| `add_card_comment` | Publica un comentario en una ficha — una nota no destructiva y revisable en lugar de modificar campos. |
| `add_document_comment` | Publica un comentario en una decisión o un SoAW: un hilo nuevo, opcionalmente asociado a una sección, o una respuesta a un hilo. El comentario es texto plano; las menciones solo se hacen en la interfaz web. Requiere el permiso `adr.comment` / `soaw.comment`, o ser firmante del documento. Un comentario publicado no se puede deshacer con `rollback_batch`; elimínelo de la discusión en la interfaz web. |
| `create_soaw` | Crea un Statement of Architecture Work para una iniciativa. |
| `assign_stakeholders` | Asigna o retira roles de partes interesadas en fichas. |
| `update_cards_bulk` | Parches a nivel de campo en muchas fichas en una sola llamada. El estado de una ficha no es uno de los campos: archive con `archive_cards` y restaure con `transition_card_lifecycle`. Un cambio de `lifecycle` en una fase que una extensión instalada establece automáticamente se rechaza con `lifecycle_maintained`, indicando las fases y las fichas; en una confirmación, las fichas ya actualizadas por una parte anterior de la llamada se listan como `applied_card_ids` (deshágalas con `rollback_batch`). |
| `create_adr` | Crea un Architecture Decision Record, con vínculos tipados con otras decisiones (`replaces`, `amends`, `revokes`, `relates`), responsables de la decisión, participantes y fechas. Así es como se sustituye o revoca una decisión: con una nueva decisión que lleva un vínculo `replaces` / `revokes`, que surte efecto una vez firmada. |
| `update_adr` | Actualiza un ADR en borrador (título, secciones, fichas vinculadas, vínculos tipados, personas, fechas, resumen de cambios). Una decisión en revisión solo acepta cambios en las fichas vinculadas, y una firmada nunca se edita. |
| `sign_adr` | Firma un ADR (requiere el permiso `adr.sign`; de lo contrario devuelve un enlace profundo a la interfaz para firmar en el navegador). |
| `revise_adr` | Inicia la siguiente revisión de un ADR firmado: un borrador con la misma referencia y el siguiente número de revisión, consolidando opcionalmente las decisiones que lo modifican. Se rechaza cuando ya se está redactando una revisión (una revisión rechazada o retirada sigue contando: se reabre en la interfaz web), una revisión posterior está firmada o la decisión fue revocada o sustituida. Registrar una decisión pasada como decidida, así como solicitar cambios, rechazar, retirar y reabrir, sigue haciéndose en la interfaz web. |
| `create_diagram` | Crea un diagrama libre DrawIO con vínculos opcionales a fichas existentes. |
| `save_inventory_view` | Guarda una consulta de fichas de varios saltos como vista de inventario (nueva, o sustituyendo la consulta de una existente indicada con `view_id`). El inventario vuelve a ejecutar la consulta cada vez que se abre la vista; la respuesta incluye un enlace que la abre. Una actualización solo cambia el nombre y la consulta, además de la visibilidad y las columnas cuando se indican; se conservan la agrupación y el diseño de la vista. |
| `import_bpmn` | Guarda un diagrama BPMN 2.0 XML como **borrador** de flujo de proceso de una ficha de Proceso de negocio **existente**. Nunca envía ni publica el borrador. Por defecto crea un borrador nuevo basado en el flujo publicado, de modo que se conservan los vínculos de elementos ya establecidos; `based_on_version_id` lo basa en otra versión, y `draft_version_id` sustituye el diagrama de un borrador existente (misma revisión, sin borrador nuevo). La respuesta incluye el id, la revisión y el estado del borrador y un enlace que lo abre en el editor. Si no hay ficha con el nombre indicado, la herramienta devuelve un error `card_not_found` que dirige al agente a `create_cards_bulk` — esto obliga a crear la ficha explícitamente con descripción, subtipo y atributos antes, en vez de tomar un atajo que deja una ficha pobre. Un borrador guardado no se puede deshacer con `rollback_batch`; elimínelo desde la subpestaña Flujo de proceso → Borradores de la ficha. |
| `link_process_flow_elements` | Vincula los pasos de un flujo de proceso en borrador o pendiente con fichas: Aplicación, Objeto de datos, Componente IT, el Proceso de negocio al que da paso un paso y Organizaciones. Una entrada por paso, por su id de elemento obtenido de `get_process_flow_elements`; un vínculo omitido queda como está y un valor vacío lo elimina. Los pools y carriles se vinculan igual, solo con Organizaciones: una entrada que vincula un pool o carril con una Aplicación, un Objeto de datos, un Componente IT o un Proceso de negocio rechaza toda la llamada antes de escribir nada (un valor vacío para estos se ignora, no se envía). Un paso hereda al leerse las Organizaciones de su carril o pool vinculado más cercano; no se copia nada en el paso ni se crea ninguna relación. Solo ids de ficha (búsquelos con `search_cards` o `resolve_card_refs`). Un id de elemento que el diagrama guardado no tiene se rechaza antes de escribir nada. Cada vínculo admite una ficha activa de su propio tipo (Aplicación, Objeto de datos, Componente IT, Proceso de negocio, Organización). Si el backend rechaza un paso (una ficha de otro tipo, una ficha archivada o que el usuario no puede ver, un vínculo de proceso en un objeto de datos), la ejecución se detiene ahí y la respuesta indica qué pasos se vincularon y cuáles no. Los vínculos se aplican a los pasos publicados cuando se aprueba la revisión. No registran ningún evento, así que `rollback_batch` no puede deshacerlos: vuelva a llamar a la herramienta con el valor anterior. Requiere `bpm.edit`. |
| `submit_process_flow` | Envía un borrador de flujo de proceso para aprobación (borrador → pendiente), como hace el botón **Enviar para aprobación** de la interfaz web. Los propietarios del proceso reciben una notificación y una tarea de aprobación. Requiere `bpm.edit`. No reversible con `rollback_batch`: un aprobador rechaza la revisión en la interfaz web para devolverla a borrador. |
| `approve_process_flow` | Aprueba un flujo de proceso pendiente, lo que lo publica y archiva la revisión publicada anteriormente. Requiere autoridad de aprobación (`bpm.approve_flows`, o el rol de parte interesada de propietario del proceso) y respeta la configuración que exige un aprobador distinto. Un rechazo devuelve el motivo que dio el backend. No reversible con `rollback_batch`: una revisión publicada por error se retira en la interfaz web, que la conserva en el historial y abre un borrador nuevo. |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | Crear grupos de etiquetas con sus etiquetas, o añadir etiquetas a un grupo existente (por su id de `list_tag_groups`). Un grupo define su descripción, su elección única o múltiple, si es obligatorio y los tipos de ficha a los que se aplica. Los nombres se comparan primero con los grupos y etiquetas existentes, sin distinguir mayúsculas: uno que ya existe se notifica como `exists` y no se vuelve a crear, por lo que repetir una llamada es seguro. Las entradas que nombran el mismo grupo existente, por id o por nombre, se fusionan en un solo resultado, y una etiqueta que nombran dos veces se crea una sola vez (la repetición se notifica como `duplicate`). El dry-run hace que el backend compruebe cada grupo que crearía y cada etiqueta que añadiría a un grupo existente (permiso, modo de elección, tipos de ficha); la etiqueta de un grupo nuevo la comprueba el servidor MCP. Requiere `tags.manage`. No reversible con `rollback_batch`: elimine un grupo o una etiqueta no deseados en **Admin → Etiquetas**. |
| `submit_translations` | Guardar cadenas traducidas en un [idioma personalizado](custom-languages.md), como `{namespace: {key: text}}` — texto de la interfaz y nombres del metamodelo por igual — hasta `MCP_MAX_TRANSLATIONS_PER_CALL` cadenas por llamada. Guarda en la primera llamada, sin vista previa. El servidor MCP adjunta de qué texto inglés se tradujo cada cadena (tal como lo entregó `get_untranslated_strings`), de modo que un nombre renombrado entretanto se omite en lugar de traducirse mal. Cada cadena se comprueba por separado (los mismos marcadores y referencias `$t(...)` que el inglés, sin etiquetas ni enlaces nuevos); una rechazada se informa con su motivo, las claves que esta versión no conoce se listan en `unknown_keys`, las demás se guardan, y la respuesta cuenta las cadenas aceptadas por sección. Una traducción también rellena cualquier otra cadena del idioma con el mismo texto inglés que no tenga ninguna traducción (informadas como `filled`, aparte de las cadenas enviadas; una traducción hecha a partir de un inglés más antiguo, o dos traducciones distintas de un mismo texto en la misma llamada, no rellenan nada) — una traducción de «High» las rellena todas, y una cadena ya traducida nunca se modifica. Pase `fill_identical=false` cuando el mismo inglés necesite palabras distintas en lugares distintos. Requiere `admin.settings`. No reversible con `rollback_batch`: una cadena incorrecta se corrige en **Configuración → Idiomas personalizados**. |
| `stop_ai_translation` | Detener el trabajo de traducción con IA de un idioma personalizado. Las cadenas que ya guardó se conservan. La vista previa indica si hay un trabajo en curso. Requiere `admin.settings`. |
| `save_ppm_work_packages` | Crear o actualizar los paquetes de trabajo e hitos de una iniciativa (título, descripción, elemento padre, fechas, orden, hito, avance, responsable, referencia externa). Un elemento sin `id` se crea, uno con `id` se actualiza; una actualización envía solo los campos que cambian, y un campo enviado como `null` se borra. Un hito tiene una sola fecha: su fecha de fin es siempre su fecha de inicio, como en la aplicación web. Un elemento nuevo puede llevar un `ref` local y uno posterior un `parent_ref`, de modo que toda una jerarquía se crea en una sola llamada. Un id que no es de esta iniciativa rechaza la llamada antes de escribir nada. Requiere `ppm.manage`. No reversible con `rollback_batch`; un paquete de trabajo se elimina solo en la aplicación web. |
| `save_ppm_tasks` | Crear o actualizar las tareas de una iniciativa (título, descripción, estado, prioridad, responsable, fechas, orden, etiquetas, paquete de trabajo, referencia externa). La referencia externa es un enlace `http://` o `https://` (`external_url`) y un nombre visible opcional (`external_ref`); un nombre visible requiere un enlace, y la referencia nunca se sincroniza con la otra herramienta. El paquete de trabajo debe ser de esta iniciativa y no ser un hito. Asignar una tarea notifica al responsable y le crea una tarea pendiente, como en la aplicación web. Mismas reglas de creación / actualización que `save_ppm_work_packages`. Requiere `ppm.manage`. No reversible con `rollback_batch`; una tarea se elimina solo en la aplicación web. |
| `save_ppm_status_reports` | Crear o actualizar los informes de estado de una iniciativa (fecha, salud de plazos / costos / alcance, resumen, logros, próximos pasos). El autor de un informe nuevo es siempre el usuario con sesión iniciada. Requiere `ppm.manage`. No reversible con `rollback_batch`; un informe se elimina solo en la aplicación web. |
| `save_ppm_risks` | Crear o actualizar los riesgos de proyecto de una iniciativa (título, descripción, probabilidad e impacto 1–5, mitigación, responsable, estado); Turbo EA calcula la puntuación. Requiere `ppm.manage`. No reversible con `rollback_batch`; un riesgo se elimina solo en la aplicación web. |
| `add_ppm_task_comment` | Publicar un comentario de texto plano (hasta 10 000 caracteres) en una tarea PPM. Requiere `ppm.manage`. No reversible con `rollback_batch`; edítelo o elimínelo en el diálogo de la tarea. |

**Destructivas (9)**

| Herramienta | Descripción |
|-------------|-------------|
| `upsert_relations_bulk` | Crea o elimina relaciones entre fichas. Origen / destino / tipo se validan contra el metamodelo. La eliminación se rechaza salvo que el operador la habilite explícitamente (vea las salvaguardas). |
| `archive_cards` | Borrado suave de fichas. Recuperable — las fichas archivadas pueden restaurarse durante 30 días antes de la purga automática. |
| `update_diagram` | Reemplaza el XML de DrawIO, el nombre o los vínculos de fichas de un diagrama. |
| `rollback_batch` | Revierte las escrituras realizadas bajo un lote de mutación anterior. |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | Traducir un [idioma personalizado](custom-languages.md) entero en una sola llamada: inicia el trabajo **Traducir con IA** del servidor, que envía las cadenas al proveedor de IA configurado en Configuración, comprueba cada respuesta y guarda las válidas en segundo plano. `mode` es `missing` (cadenas nuevas y modificadas, el valor por defecto) o `all`; `include_manual` con `all` reemplaza también las cadenas corregidas a mano, por lo que la herramienta está marcada como destructiva. La vista previa informa de cuántas cadenas se enviarían, porque el trabajo gasta el presupuesto del proveedor; por encima de `MCP_BATCH_CONFIRMATION_THRESHOLD` cadenas, el inicio debe devolver el `confirm_token` de la vista previa, que solo es válido para el mismo idioma, `mode` e `include_manual` que la vista previa. El progreso se lee con `list_custom_languages`. Requiere `admin.settings`. |
| `call_extension_write` | Ejecutar una operación de escritura que ofrece una extensión instalada (véase [Operaciones de extensión](#extension-operations)). Primero muestra una vista previa: la extensión valida la llamada cuando admite un dry-run; si no, la vista previa muestra la petición que enviaría un commit. Las operaciones que la extensión marca como destructivas se rechazan salvo que el operador establezca `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`. No reversible con `rollback_batch`: una extensión guarda sus registros en sus propias tablas, así que deshaga una llamada confirmada en la extensión. |
| `set_ppm_dependencies` | Añadir o quitar vínculos de dependencia fin-inicio entre las tareas y los paquetes de trabajo de una iniciativa (las flechas del diagrama de Gantt). Ambos extremos de un vínculo nuevo deben pertenecer a la iniciativa, y un vínculo que ya existe se notifica y no se añade dos veces; un vínculo que cerraría un ciclo se rechaza. Quitar un vínculo es la única eliminación PPM que ofrece el servidor MCP — los paquetes de trabajo, tareas, informes y riesgos se eliminan en la aplicación web. Requiere `ppm.manage`. No reversible con `rollback_batch`: añada o quite el vínculo de nuevo con esta herramienta. |
| `set_card_tags` | Añadir, quitar o reemplazar etiquetas en muchas fichas en una sola llamada, con ids de etiqueta de `list_tag_groups`. Las reglas del grupo se aplican a las etiquetas resultantes de la ficha: un grupo de elección única conserva como máximo una etiqueta por ficha (reemplazar cambia una) y un grupo limitado a tipos de ficha rechaza otros tipos. Cada ficha es su propia fila: una que el usuario no puede ver se notifica como no encontrada; una ficha archivada o una regla incumplida solo hace fallar esa fila. Requiere `tags.manage` o derechos de edición sobre cada ficha indicada. Reversible con `rollback_batch`. |

### Operaciones de extensión { #extension-operations }

Una extensión instalada puede ofrecer algunas de sus propias operaciones a los asistentes de IA — por ejemplo, listar o crear sus registros. Aparecen en `list_extension_tools` solo mientras la extensión está instalada, activada y con licencia, y solo para las personas cuyos permisos las cubren; cuando la licencia caduca o la extensión se desactiva, sus operaciones desaparecen de la lista y toda llamada se rechaza. El servidor MCP llama a la extensión con su propio inicio de sesión, de modo que las comprobaciones de permisos de la extensión se aplican exactamente como en la aplicación web y nada de lo que haga un asistente aquí va más allá de lo que usted mismo podría hacer.

- **Las operaciones de lectura** se ejecutan con `call_extension_read`; las de **escritura** y **destructivas** con `call_extension_write`, que muestra primero una vista previa como cualquier herramienta de escritura y registra cada llamada como un lote de mutación. Cuando la extensión escribe en fichas u otros datos del núcleo al atender la llamada, su propia entrada de auditoría nombra ese lote (`via_batch_id`).
- **Las operaciones destructivas** — las que eliminan o sobrescriben registros — se rechazan salvo que el operador establezca `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **No reversibles con `rollback_batch`.** Una extensión guarda sus registros en sus propias tablas; deshaga una llamada confirmada en la propia extensión.
- **La configuración nunca se ofrece.** Los ajustes, credenciales, pruebas de conexión y datos de demostración de la extensión permanecen en la aplicación web, y también las descargas de archivos.

### Consultas de fichas de varios saltos { #multi-hop-card-queries }

`query_cards` responde en una sola llamada a una pregunta que encadena relaciones — «Organizaciones que usan una Aplicación cuyo ciclo de vida es Activo y a la que afecta una Iniciativa con estado En plazo» — y `save_inventory_view` conserva la misma consulta como vista de inventario guardada. La vista almacena la consulta, no sus resultados: el inventario la vuelve a ejecutar cada vez que alguien abre la vista, de modo que la lista se mantiene actualizada.

Una consulta es un pequeño objeto JSON formado **solo por claves** — claves de tipo de ficha, de tipo de relación, de campo y de opción tal como las devuelven `list_card_types` y `get_relation_types`; ids de ficha solo bajo `where.cards` e ids de etiqueta solo bajo `where.tags`; nunca etiquetas de texto:

```text
CardQuery = { type, where?, related?: [Hop] }
Hop       = { relation: "<relation type key>" | "<key>__out" | "<key>__in",
              type, where?, negate?: true|false, related?: [Hop] }
Where     = { lifecycle_phase?: [plan | phaseIn | active | phaseOut | endOfLife | none],
              subtype?: [subtype key],
              approval_status?: [status],
              data_quality_band?: [complete | partial | minimal],
              eol_status?: [eol | approaching | supported | unknown | __empty__],
              attributes?: { field key: [option key | "true" | "false" | text | "__empty__"] },
              tags?: [tag id],
              cards?: [card id],
              include_descendants?: true|false }
```

Las consultas también pueden **apilarse**, de modo que una vista combine varias consultas completas:

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of` (**Y**): una ficha se lista solo cuando cumple todas las consultas de la lista. Todas parten del mismo tipo de ficha (si no, `all_of_type_mismatch`), y hacen falta al menos dos (`all_of_needs_two`).
- `any_of` (**O**): una ficha se lista cuando cumple cualquiera de los grupos, cada uno una consulta simple o un `all_of`. Hacen falta al menos dos grupos (`any_of_needs_two`). Los grupos pueden partir de tipos de ficha distintos, así que **una vista puede listar varios tipos de ficha**; una vista así se abre con todos ellos, y la cuadrícula muestra las columnas que tienen en común.
- Un `any_of` no puede ir dentro de otro `any_of` ni de un `all_of`, y un `all_of` contiene solo consultas simples (`invalid_query`).
- Las consultas de un `all_of` coinciden solo en la ficha inicial: «usa un Componente de TI en retirada» Y «es afectada por una Iniciativa» pueden ser dos fichas relacionadas distintas. Para exigir dos cosas de la **misma** ficha relacionada, ponga ambos saltos en una línea, uno junto a otro debajo de ella.

- Un salto coincide cuando **cualquier** ficha relacionada de ese tipo cumple su `where` (y sus propios saltos anidados). `negate: true` lo convierte en «**no** tiene ninguna ficha así».
- Los saltos en paralelo en un mismo nivel deben coincidir todos (Y); los valores dentro de una lista son alternativas (O).
- `<key>__out` y `<key>__in` eligen un lado de un tipo de relación que enlaza un tipo de ficha consigo mismo (la ficha es el origen o el destino). En los demás casos basta la clave simple.
- `data_quality_band` hace coincidir la puntuación de calidad de datos de una ficha por banda, como el filtro Calidad de datos del inventario: `complete` (80 o más), `partial` (de 40 inclusive hasta 80 sin incluir) o `minimal` (menos de 40). Cualquier otro valor se rechaza con `unknown_band`.
- `eol_status` coincide con el estado de fin de vida de una ficha tal como lo muestra la columna Fin de vida del inventario, calculado a partir de endoflife.date o de un producto EOL personalizado: `eol`, `approaching`, `supported`, `unknown`, o `__empty__` para una ficha sin vínculo EOL y sin fin de vida manual. Cualquier otro valor se rechaza con `unknown_eol_status`, y un tipo de ficha que no registra el fin de vida con `eol_not_tracked`. Una condición así requiere el permiso para ver los datos de EOL: guardar, previsualizar y abrir una vista que contenga una se rechaza sin él (`eol_view_required`), igual que ejecutar la consulta.
- `tags` recibe ids de etiqueta de `list_tag_groups`, agrupados por grupo de etiquetas: una ficha debe llevar al menos una de las etiquetas indicadas de **cada** grupo mencionado (alternativas dentro de un grupo, Y entre grupos). Una etiqueta cuyo grupo no se aplica al tipo de ficha de ese salto se rechaza con `tag_not_for_type`; un id desconocido, con `unknown_tag`.
- `cards` fija ese nodo a las fichas indicadas (alternativas): tome sus ids de `search_cards` o `resolve_card_refs`. Cada una debería ser una ficha del tipo propio del nodo. Ejecutar una consulta no comprueba las selecciones: un id que no nombra ninguna ficha, una ficha de otro tipo o una ficha que el usuario no puede leer simplemente no coincide con nada. Guardar una vista sí las comprueba y rechaza una selección así con `unknown_card`. Una ficha archivada no coincide con nada en un salto. `include_descendants: true` amplía cada selección a todas las fichas que cuelgan de ella mediante el vínculo de padre (subcapacidades, organizaciones hijas); si se indica sin `cards`, se rechaza con `descendants_without_cards`, y en un tipo de ficha sin jerarquía con `descendants_without_hierarchy`. Un id de ficha o de etiqueta en cualquier otro lugar de la consulta se rechaza con `query_holds_an_id`.
- Las fichas relacionadas solo cuentan si están activas y el usuario puede leerlas: una ficha que el usuario no puede ver rompe la cadena, exactamente como en la interfaz web. Al guardar una vista, un usuario con permiso de escritura no puede fijar una ficha que le está oculta (`unknown_card`); un colaborador que edita una vista compartida con él conserva las selecciones que ya contiene, incluso las que no puede leer. Un lector que abre una vista cuyas selecciones incluyen una ficha que le está oculta no es rechazado: las selecciones ocultas simplemente no coinciden con nada.

Ejemplo — Organizaciones que usan una Aplicación activa a la que afecta una Iniciativa con estado *On Track*:

```json
{
  "type": "Organization",
  "related": [
    {
      "relation": "relOrgToApp",
      "type": "Application",
      "where": { "lifecycle_phase": ["active"] },
      "related": [
        {
          "relation": "relInitiativeToApp",
          "type": "Initiative",
          "where": { "attributes": { "initiativeStatus": ["onTrack"] } }
        }
      ]
    }
  ]
}
```

Ejemplo — Aplicaciones activas sobre tecnología envejecida que afecta una Iniciativa, **o** las Organizaciones que usan una Aplicación (una vista que lista dos tipos de ficha):

```json
{
  "any_of": [
    {
      "all_of": [
        {
          "type": "Application",
          "where": { "lifecycle_phase": ["active"] },
          "related": [
            {
              "relation": "relAppToITC",
              "type": "ITComponent",
              "where": { "lifecycle_phase": ["phaseOut", "endOfLife"] }
            }
          ]
        },
        {
          "type": "Application",
          "related": [{ "relation": "relInitiativeToApp", "type": "Initiative" }]
        }
      ]
    },
    {
      "type": "Organization",
      "related": [{ "relation": "relOrgToApp", "type": "Application" }]
    }
  ]
}
```

En el inventario, una vista guardada así muestra su cadena como una ruta legible sobre la cuadrícula con una nota de que se creó mediante MCP. Su consulta puede cambiarse en el inventario (el lápiz de la tira de ruta) o con `save_inventory_view` (pase el id de la vista obtenido de `list_inventory_views` como `view_id`; la actualización sustituye el nombre y la consulta, cambia la visibilidad y las columnas solo cuando se indican, y conserva la agrupación y el diseño definidos en la interfaz web — salvo que la nueva consulta parta de otros tipos de ficha, lo que restablece los filtros y la agrupación de la vista, porque pertenecían a los anteriores; una vista que no puede editar se rechaza con `view_not_found` o `view_not_editable`; un cambio de visibilidad que no le está permitido (solo el propietario puede cambiarla, y pública o compartida requiere `bookmarks.share`) se rechaza con `visibility_not_allowed`); en la interfaz web su propietario también puede renombrarla, cambiar su uso compartido y su ajuste OData, modificar el diseño de columnas o eliminarla.

Las `columns` de una vista también pueden incluir **columnas de coincidencias**, `via:<line>:<hop path>`: una columna que muestra, por fila, las fichas de un paso de la consulta que hicieron coincidir la fila (para «Organizaciones que usan una Aplicación que usa un Componente de TI al final de su vida», qué Aplicaciones y qué Componentes de TI). `line` es la posición, empezando en cero, de la línea entre todas las líneas de la consulta en orden (una consulta simple es la línea 0; las líneas de un `all_of`, y de cada grupo `any_of` a su vez, se numeran una tras otra), y `hop path` son los índices, empezando en cero, dentro de `related` unidos por puntos, desde la primera ficha de la línea hasta el paso: `via:0:0` es el primer salto de la primera línea, `via:0:0.1` el segundo salto por debajo de él, `via:2:0` el primer salto de la tercera línea. La primera ficha de una línea y un paso detrás de «no tiene» (`negate`) no tienen ninguna. Las coincidencias solo se muestran en la interfaz web: ninguna herramienta MCP las lee todavía. Actualizar la `query` de una vista sin enviar `columns` conserva tal cual sus claves `via:` guardadas, así que envíe `columns` cuando cambien los pasos.

Limitaciones:

- Como máximo **6 consultas** en una pila (`too_many_lines`); las consultas de un `all_of` comparten un mismo tipo de ficha inicial, mientras que los grupos de un `any_of` pueden listar varios.
- Como máximo **3 niveles** de `related` en cada consulta, como máximo 10 saltos en paralelo en un nivel y como máximo **12 saltos en toda la consulta** (en paralelo, anidados y sobre todas las consultas de una pila en conjunto). Una consulta más larga se rechaza con `too_many_hops`.
- Como máximo **50** fichas seleccionadas por condición.
- Un atributo de texto coincide **exactamente** con su valor — no hay coincidencia parcial ni insensible a mayúsculas.
- **`rollback_batch` no puede deshacer una vista guardada.** Guardar una vista registra un lote de mutaciones pero no publica ningún evento que la reversión pueda deshacer; elimine una vista no deseada desde las Vistas guardadas del inventario.

### Carga de artefactos

Un subconjunto de las herramientas de escritura (`create_cards_bulk`, `upsert_relations_bulk`, `create_diagram`, `import_bpmn`) permite a un agente de IA convertir artefactos en datos EA estructurados. El agente lee el archivo origen en su propio contexto (visión multimodal, archivos adjuntos), extrae filas estructuradas y llama a estas herramientas. El servidor MCP en sí mismo nunca analiza archivos — espera entrada ya estructurada.

Flujo típico cuando un usuario comparte una hoja de cálculo con el agente de IA:

1. El agente llama a `list_card_types` y `get_relation_types` para entender el metamodelo.
2. El agente analiza la hoja de cálculo (en su propio contexto, no en MCP) y construye diccionarios de fila.
3. El agente llama a `create_cards_bulk(cards=…, dry_run=True)` y muestra la vista previa al usuario.
4. El usuario confirma; el agente vuelve a llamar con `dry_run=False` para confirmar.
5. Si hay columnas de relación, el agente llama después a `upsert_relations_bulk` con el mismo ciclo ejecución en seco / confirmación.

Un diagrama BPMN pasa por el mismo flujo de aprobación que uno dibujado en la interfaz web, un paso explícito cada vez:

1. `import_bpmn` guarda el diagrama como **borrador** y devuelve un enlace a él. No se publica nada.
2. Para vincular los pasos con fichas, el agente lee los ids de los pasos con `get_process_flow_elements` y establece los vínculos con `link_process_flow_elements` (primero en simulación, como siempre). `import_bpmn` por sí mismo no acepta vínculos.
3. El usuario revisa el borrador. Para cambiarlo, el agente lo lee con `get_process_flow_version`, edita el XML y vuelve a llamar a `import_bpmn` con `draft_version_id`, lo que actualiza el mismo borrador en lugar de crear otro. Los vínculos de cada paso cuyo id de elemento conserva el nuevo XML se mantienen.
4. Cuando el usuario lo pide, `submit_process_flow` envía el borrador para aprobación.
5. `approve_process_flow` lo publica — solo para un usuario autorizado a aprobar flujos de proceso. Cualquier otra persona lo aprueba en la interfaz web, desde la subpestaña **Flujo de proceso → Borradores** de la ficha.

### Salvaguardas de las herramientas de escritura

Defensa en profundidad sobre la ejecución en seco, para que un descuido del LLM no pueda causar daños masivos:

- **Límite de tamaño por llamada.** Las herramientas de escritura MCP aplican un límite mucho menor que los endpoints subyacentes del importador de Excel: 200 filas para `create_cards_bulk`, 500 operaciones para `upsert_relations_bulk`, 200 filas para cada herramienta de escritura PPM. Suficientemente grandes para cualquier carga realista de un artefacto, suficientemente pequeñas para que una vista previa de ejecución en seco siga siendo revisable.
- **Sin eliminación de relaciones por defecto.** `upsert_relations_bulk` rechaza operaciones `action: "delete"` — para eliminar relaciones, use la interfaz web donde la acción queda registrada bajo la identidad del usuario. Los operadores pueden activarlo estableciendo `MCP_ALLOW_RELATION_DELETE=true`.
- **Sin operaciones de extensión destructivas por defecto.** `call_extension_write` rechaza las operaciones que una extensión marca como destructivas. Los operadores pueden permitirlas estableciendo `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Interruptor de apagado.** `MCP_WRITES_ENABLED=false` desactiva las 37 herramientas de escritura sin redesplegar código. Las 52 herramientas de lectura siguen funcionando.
- **La descarga de logotipos está restringida a hosts permitidos.** Los paquetes de iconos incluidos no pueden cubrir todos los productos de un cliente, y un asistente suele estar aislado sin acceso a la web, así que `set_card_logos` acepta una `image_url` que descarga el servidor MCP. Solo `https`, solo los hosts de `MCP_LOGO_FETCH_HOSTS`, solo direcciones públicas, como máximo dos redirecciones (revisadas de nuevo cada una), como máximo 1 MB leído en streaming, y los bytes deben llevar una firma real de PNG/JPEG/WebP/GIF. La descarga ocurre en el borde MCP, nunca en el backend, y después la imagen se sube por la vía habitual: una URL elegida por un LLM nunca llega al proceso que guarda la base de datos. `MCP_LOGO_FETCH_ENABLED=false` lo desactiva.
- **Etiqueta de origen para auditoría.** Cada solicitud al backend desde el servidor MCP lleva un encabezado `X-Turbo-EA-Origin: mcp`. Los eventos emitidos desde esas solicitudes se etiquetan con `origin: "mcp"` en el payload del registro de auditoría, de modo que los administradores pueden filtrar las escrituras impulsadas por MCP de la línea de tiempo, separadas de las acciones de la interfaz web.
- **Los ids se comprueban primero.** Una herramienta que recibe el id de una ficha, un riesgo, una decisión, un diagrama, una vista o un lote rechaza con `invalid_id` un valor que no sea un UUID (las herramientas de logotipo con `invalid_card_id`) antes de contactar con Turbo EA.
- **Lotes de mutación.** Cada llamada de escritura MCP —tanto la vista previa como el commit— es un lote de mutación en el registro de auditoría, abierto antes de escribir nada; cada evento emitido durante la llamada se sella con el id del lote, y cada herramienta de escritura devuelve ese `batch_id`. Los administradores (o la herramienta `get_change_history`) pueden reconstruir el diff completo, evento por evento, de un commit a partir de un solo id, y `rollback_batch` puede revertirlo, incluida la eliminación de un diagrama creado por `create_diagram`, salvo que alguien lo haya publicado desde entonces. Una actualización de diagrama se notifica como no reversible, porque no se conserva el lienzo anterior. Un comentario publicado en una decisión o un SoAW tampoco es reversible: puede que ya se haya leído, así que en su lugar se elimina de la discusión. Tampoco lo son los pasos del flujo de proceso: `rollback_batch` informa de que un envío o una aprobación no es reversible y no cambia nada — un aprobador rechaza una revisión pendiente, y una publicada se retira, ambas cosas en la interfaz web. Un borrador guardado por `import_bpmn` no es reversible porque no registra ningún evento; se elimina desde la subpestaña Borradores. Los vínculos de pasos establecidos por `link_process_flow_elements` tampoco registran ningún evento; vuelva a establecerlos para cambiarlos. Las filas PPM tampoco: lo que guardan las herramientas PPM no se puede revertir con `rollback_batch`; guarde de nuevo los valores antiguos o elimine una fila en la aplicación web. Las herramientas PPM también rechazan toda llamada mientras el módulo PPM esté desactivado. Los commits que superan `MCP_BATCH_CONFIRMATION_THRESHOLD` filas deben devolver el `confirm_token` de un solo uso que entregó la ejecución en seco previa. El backend lo comprueba al abrir el lote del commit, antes de escribir nada: debe proceder de una ejecución en seco de la misma herramienta, del mismo usuario, hace menos de 15 minutos, y autoriza un único commit. Un token de `start_ai_translation` también está vinculado al idioma, al `mode` y a `include_manual` de su vista previa, de modo que la vista previa de un idioma no puede iniciar un trabajo en otro. Todas las herramientas de escritura masiva siguen este ciclo de vista previa y confirmación: `create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`, `set_card_tags`, `create_tag_groups`, `link_process_flow_elements`, `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `set_ppm_dependencies`, y `start_ai_translation` (contado en las cadenas que el trabajo enviaría). `submit_translations` es la única excepción: su lote se registra como cualquier otro, pero no necesita token, sea cual sea su tamaño. Las etiquetas que `set_card_tags` pone o quita en las fichas se revierten como cualquier otro cambio de ficha, pero los grupos de etiquetas y las etiquetas que crea `create_tag_groups` son registros de administración, no cambios de fichas: elimínelos en **Admin → Etiquetas**. Una llamada a una extensión con `call_extension_write` tampoco es reversible: la extensión guarda sus registros en sus propias tablas, así que deshágala en la extensión.
- **Sin borrado definitivo.** El conjunto de herramientas omite deliberadamente la eliminación permanente de fichas. `archive_cards` y `transition_card_lifecycle` pueden archivar una ficha, pero archivar es un borrado lógico recuperable (ventana de restauración de 30 días) y ambas herramientas muestran antes una vista previa. Añadir cualquier herramienta que realice una mutación irreversible (borrado definitivo, purga forzada) requeriría una revisión de diseño explícita.

Las variables de entorno de salvaguarda del contenedor MCP se leen una sola vez, cuando este arranca. Con Docker Compose, defínalas en `.env` y vuelva a crear el contenedor con `docker compose --profile mcp up -d`. Con el chart de Helm, defina `mcp.writesEnabled`, `mcp.allowExtensionDestructive` y `mcp.logoFetch` en los values, o cualquier otra variable de la tabla mediante `mcp.extraEnv`, y ejecute `helm upgrade`.

| Variable | Por defecto | Efecto |
|----------|-------------|--------|
| `MCP_WRITES_ENABLED` | `true` | Interruptor maestro de las herramientas de escritura. `false` → MCP de solo lectura. |
| `MCP_MAX_CARDS_PER_CALL` | `200` | Límite máximo de filas de `create_cards_bulk` / `update_cards_bulk`, de operaciones de `set_card_tags` y de grupos más etiquetas de `create_tag_groups` por petición. |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | Límite estricto de operaciones `upsert_relations_bulk` por solicitud. |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | Límite estricto de las cadenas que una sola llamada a `submit_translations` envía a un idioma personalizado (el backend acepta como máximo 10 000 por escritura). |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | Límite estricto de los elementos de una sola llamada a `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports` o `save_ppm_risks`, y de los vínculos añadidos más quitados por una sola llamada a `set_ppm_dependencies`. |
| `MCP_ALLOW_RELATION_DELETE` | `false` | Cuando es `true`, `upsert_relations_bulk` acepta operaciones `action: "delete"`. |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | Si es `true`, `call_extension_write` ejecuta las operaciones que una extensión instalada marca como destructivas. |
| `MCP_LOGO_FETCH_ENABLED` | `true` | Si es `true`, `set_card_logos` admite una `image_url`: el servidor MCP descarga la imagen y la sube por la vía habitual, de modo que se siguen aplicando todas las comprobaciones de permisos, tamaño y formato. Con `false` se rechaza por completo la vía por URL — los slugs de iconos y los bytes pegados siguen funcionando. |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | Hosts desde los que se puede descargar un logotipo, separados por comas y con coincidencia exacta. Por defecto: `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` — alojamiento público de iconos, donde la petición lleva un nombre de archivo y nada sobre su panorama. Puede añadirse un servicio de búsqueda de logotipos por dominio, a cambio de revelarle qué proveedores utiliza. |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | Los commits que tocan más filas que este umbral requieren el `confirm_token` de una ejecución en seco previa (salvo `submit_translations`). El backend aplica su propio límite de 20 filas sea cual sea este valor, así que solo puede reducir el límite, nunca aumentarlo. |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | Con `true`, el servidor MCP rechaza con un error explicativo, antes de llamar al backend, un commit por encima del umbral que no lleve `confirm_token`. `false` solo desactiva ese error temprano: el backend sigue exigiendo el token en todo commit de más de 20 filas. |

### Recursos

| URI | Descripción |
|-----|-------------|
| `turbo-ea://types` | Todos los tipos de ficha del metamodelo |
| `turbo-ea://relation-types` | Todos los tipos de relación |
| `turbo-ea://dashboard` | KPIs del panel y estadísticas resumidas |

### Prompts guiados

| Prompt | Descripción |
|--------|-------------|
| `analyze_landscape` | Análisis paso a paso: resumen del panel, tipos, relaciones |
| `find_card` | Buscar una ficha por nombre, obtener detalles y relaciones |
| `explore_dependencies` | Mapear de qué depende una ficha y qué depende de ella |

---

## Permisos

| Rol | Acceso |
|-----|--------|
| **Administrador** | Configurar ajustes MCP (permiso `admin.mcp`). Acceso completo de lectura + escritura a través de MCP. |
| **Todos los usuarios autenticados** | Acceso de lectura regido por su RBAC existente. Las herramientas de escritura requieren los permisos backend correspondientes — `inventory.create` / `inventory.edit` / `inventory.archive` (fichas), `relations.manage` (relaciones), `diagrams.manage` (diagramas), `bpm.edit` (borradores BPMN, los vínculos de sus pasos y su envío), `bpm.approve_flows` (aprobación de un flujo de proceso), `risks.manage` (registro de riesgos), `comments.create` (comentarios), `stakeholders.manage` (partes interesadas), `tags.manage` (grupos de etiquetas y etiquetas, y etiquetado de cualquier ficha — etiquetar una ficha que puede editar no requiere más), `soaw.create` (SoAW), `adr.manage` / `adr.sign` (ADRs), `adr.comment` / `soaw.comment` (discusión de decisiones y SoAW), `bookmarks.manage` / `bookmarks.share` (vistas de inventario guardadas), `ppm.view` / `ppm.manage` (lectura / modificación de planes de proyecto, informes de estado, riesgos de proyecto y comentarios de tareas, con el módulo PPM activado); una operación de extensión requiere el permiso que la extensión declara para ella. |

El permiso `admin.mcp` controla quién puede gestionar la configuración de MCP. Solo está disponible para el rol de Administrador por defecto. Los roles personalizados pueden recibir este permiso a través de la página de administración de Roles.

El acceso a datos a través de MCP — lectura o escritura — sigue el mismo modelo RBAC que la interfaz web. Si un usuario no puede crear fichas en la interfaz de inventario, tampoco puede crearlas a través de MCP; no hay permisos de datos específicos de MCP.

---

## Seguridad

- **Autenticación delegada por SSO**: Los usuarios se autentican a través de su proveedor SSO corporativo. El servidor MCP nunca ve ni almacena contraseñas.
- **OAuth 2.1 con PKCE**: El flujo de autenticación utiliza Proof Key for Code Exchange (S256) para prevenir la interceptación de códigos de autorización.
- **Aprobación en cada inicio de sesión**: Ninguna herramienta de IA se conecta hasta que la persona hace clic en **Permitir** en una página de Turbo EA que muestra el nombre de la herramienta y la dirección que recibirá acceso. Cualquier herramienta puede registrarse en el servidor MCP con cualquier nombre, por lo que el nombre no demuestra nada: compruebe la dirección y permita solo una conexión que haya iniciado usted mismo. La aprobación solo cuenta en el navegador que la dio, de modo que un inicio de sesión iniciado por otra persona no puede completarse con su cuenta, y la página no puede incrustarse en otro sitio.
- **RBAC por usuario**: Cada acción MCP — lectura o escritura — se ejecuta con los permisos del usuario autenticado. Sin cuentas de servicio compartidas.
- **Ejecución en seco por defecto en escrituras**: Las herramientas de escritura ofrecen por defecto una vista previa de validar-y-revertir. La herramienta de IA debe volver a llamar explícitamente con `dry_run=false` antes de que se persista cualquier dato, y cada cambio queda auditado bajo la identidad del usuario.
- **Cada registro indica que llegó por MCP**: cada ficha, diagrama, riesgo, decisión, SoAW, comentario y versión de flujo BPM que crea un agente lleva `created_via: mcp` junto a la persona que ejecutó al agente, y una edición posterior de un agente establece `updated_via: mcp`. La interfaz web lo muestra como una insignia **MCP** en el registro, y el filtro **Origen** del Inventario lista todo lo que creó un agente.
- **Los archivos se abren únicamente en el contenedor MCP**: El servidor MCP no acepta de una herramienta de IA PDF, archivos Excel ni otros documentos; la herramienta que llama analiza sus propios artefactos y envía filas estructuradas. El único lugar donde se abre un documento es la [lectura de archivos ya subidos a Turbo EA](#reading-uploaded-files), y ocurre en el contenedor MCP, que no tiene conexión con la base de datos: el backend almacena y sirve las subidas sin abrir nunca una. Cada documento se abre en un proceso independiente y de corta duración del contenedor MCP, que no posee ninguno de los secretos ni ajustes del servidor, se detiene a los 30 segundos y puede usar como máximo 512 MB de memoria. Se rechazan los archivos comprimidos que se descomprimen a más de 256 MB y la expansión de entidades XML.
- **Rotación de tokens**: los tokens de acceso caducan tras 1 hora y se renuevan automáticamente. El token de actualización se reemplaza en cada renovación; si se presenta de nuevo un token de actualización ya reemplazado —señal de un token copiado—, la conexión termina de inmediato y el evento se registra en el registro de seguridad y administración. Los códigos de autorización son de un solo uso y caducan a los 10 minutos.
- **Sin tokens en la base de datos**: el backend guarda una fila por conexión con un contador de renovaciones, nunca un token ni su hash. Un token de actualización solo se acepta a través del servidor MCP de esta instancia.
- **Conexiones revocables**: un administrador puede terminar cualquier conexión desde la tabla [Conexiones activas](#active-connections); una cuenta deshabilitada o caducada no puede renovar sus conexiones, y sus tokens de acceso dejan de funcionar de inmediato.
- **Puerto solo interno**: El contenedor MCP expone el puerto 8001 solo en la red interna de Docker. Todo acceso externo pasa por el proxy inverso Nginx.

### Cuánto dura una conexión { #connection-lifetime }

Una conexión sigue funcionando, sin volver a iniciar sesión, mientras se use al menos una vez cada 30 días (`MCP_SESSION_IDLE_DAYS`), hasta 180 días después del inicio de sesión que la creó (`MCP_SESSION_MAX_DAYS`). Sobrevive a los reinicios y actualizaciones del contenedor MCP. Termina:

- tras 30 días sin uso o 180 días después del inicio de sesión, lo que ocurra primero;
- de inmediato cuando se revoca en la tabla Conexiones activas;
- de inmediato cuando la cuenta de la persona se deshabilita o caduca;
- de inmediato cuando cambian la contraseña o el método de inicio de sesión de la persona;
- cuando se presenta de nuevo un token de actualización que ya fue reemplazado;
- cuando cambia el `SECRET_KEY` de la instancia.

Desactivar MCP no termina una conexión, pero los 30 y los 180 días siguen corriendo mientras está en pausa. Consulte [Desactivar MCP](#switching-mcp-off).

---

## Solución de problemas

| Problema | Solución |
|----------|----------|
| El interruptor MCP está deshabilitado en la configuración | SSO debe estar configurado primero. Vaya a Configuración > pestaña Autenticación y configure un proveedor SSO. |
| Una herramienta de IA, o la página que abre en el navegador, indica que MCP está desactivado o que la conexión está en pausa | Un administrador ha desactivado MCP, o el interruptor nunca se ha activado. Vaya a **Configuración > IA**, actívelo y haga clic en **Guardar**; las conexiones existentes se reanudan sin un nuevo inicio de sesión. Tras una actualización a la 2.250.0 o posterior, consulte [Actualización a 2.250.0](#mcp-switch-upgrade). |
| «host not found» en los registros de Nginx | El servicio MCP no está en ejecución. Inícielo con `docker compose --profile mcp up -d`. La configuración de Nginx maneja esto de forma elegante (respuesta 502, sin caída). |
| La devolución de llamada OAuth falla | Verifique que agregó `https://su-dominio.ejemplo.com/mcp/oauth/callback` como URI de redirección en el registro de su aplicación SSO. |
| El navegador muestra *Este inicio de sesión no puede continuar* (iniciado en otro navegador, no aprobado o caducado) | El navegador bloquea las cookies para la dirección de Turbo EA, el inicio de sesión se completó en un navegador o perfil distinto del que mostró la página de aprobación, o tardó más de 10 minutos. Inicie de nuevo la conexión desde la herramienta de IA y complétela en el mismo navegador. Si no la inició usted, cierre la página. |
| La herramienta de IA no puede conectarse | Verifique que `MCP_PUBLIC_URL` coincide con la URL accesible desde la máquina del usuario. Asegúrese de que HTTPS funciona. |
| Los enlaces que devuelve una herramienta de IA abren `http://localhost:8920` | El contenedor MCP no conoce la dirección con la que los usuarios acceden a la aplicación. Defina `TURBO_EA_PUBLIC_URL` (o `MCP_PUBLIC_URL`, a cuyo host recurre en su defecto) con la URL pública y reinicie el contenedor MCP. |
| Una llamada a una herramienta falla con `Unknown argument(s): …` | La herramienta de IA pasó un parámetro que la herramienta no admite; el error enumera los válidos y no se hizo nada. Para los vínculos de pasos de un flujo de proceso, use `link_process_flow_elements` en lugar de `import_bpmn`. |
| El usuario obtiene resultados vacíos | MCP respeta los permisos RBAC. Si un usuario tiene acceso restringido, solo verá las fichas que su rol permite. |
| La conexión se interrumpe tras 1 hora | El contenedor MCP no tiene `SECRET_KEY`, o tiene una distinta de la del backend, por lo que no se emitió ningún token de actualización (el registro de MCP lo advierte). Defínala con el valor del backend, reinicie el contenedor MCP y vuelva a conectar una vez. |
| Una conexión hecha antes de la 2.219.0 dejó de funcionar tras actualizar | Hasta la 2.219.0, las conexiones se guardaban en la memoria del servidor MCP. Vuelva a conectar cada herramienta de IA una vez (en Copilot Studio, vuelva a crear la conexión); a partir de entonces las conexiones sobreviven a los reinicios y actualizaciones. |
| Una herramienta de IA tiene que iniciar sesión de nuevo aunque funcionaba antes | La conexión terminó: sin uso durante más de `MCP_SESSION_IDLE_DAYS`, más antigua que `MCP_SESSION_MAX_DAYS`, revocada, cuenta deshabilitada o token de actualización reutilizado. El registro de seguridad y administración muestra *Conexión de herramienta de IA revocada* o *Token de actualización MCP reutilizado* en los últimos casos. Inicie sesión de nuevo desde la herramienta de IA. |
| `400` con *Invalid HTTP request received* desde los endpoints MCP detrás de un proxy de inicio de sesión (por ejemplo, la autenticación de Azure App Service) | El proxy añade a cada petición cabeceras de token y cookies voluminosas, más de lo que aceptaba el servidor MCP. Actualice a la versión 2.217.1 o posterior. |
| Copilot Studio indica «Connection creation failed» | Copilot Studio llama desde la nube de Microsoft. Compruebe que `https://su-dominio.ejemplo.com/mcp` es accesible desde internet con un certificado de confianza pública y que `MCP_PUBLIC_URL` es esa dirección pública. El registro de Nginx durante un intento muestra la última solicitud recibida; si no llega ninguna, la instancia no es accesible. |
| Una herramienta de Copilot Studio dejó de funcionar tras actualizar a 2.175.2 | Las herramientas creadas antes de 2.175.2 tienen un identificador de cliente que no sobrevivía a un reinicio. Elimine la herramienta y agréguela de nuevo una vez; el nuevo identificador sobrevive a los reinicios posteriores. |
| Las conexiones MCP fallan con `421 Misdirected Request` y el registro de MCP muestra `Invalid Host header` | Un proxy situado delante de Turbo EA reenvía un nombre de host distinto del público. Añada el nombre de la línea del registro a `MCP_ALLOWED_HOSTS` y reinicie el contenedor MCP; consulte [Detrás de un proxy que cambia el nombre de host](#proxy-host-name). |
