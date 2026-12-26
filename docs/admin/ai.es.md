# Funciones de IA

![Configuración de Sugerencias IA](../assets/img/es/26_admin_config_ia.png)

Turbo EA incluye funciones impulsadas por IA que utilizan un **Modelo de Lenguaje Grande (LLM)** para asistir a los usuarios. Todas las funciones de IA comparten una única **configuración de proveedor de IA** — configure una vez, úselo en todas partes.

Funciones de IA disponibles actualmente:

- **Sugerencias de descripción** — Generación automática de descripciones de fichas usando búsqueda web + LLM
- **Análisis del portafolio** — Análisis estratégico bajo demanda del portafolio de aplicaciones

Estas funcionalidades son **opcionales** y están **completamente controladas por el administrador**. Pueden ejecutarse completamente en su propia infraestructura usando una instancia local de Ollama, o conectarse a proveedores comerciales de LLM.

---

## Cómo Funciona

El proceso de sugerencia de IA tiene dos pasos:

1. **Búsqueda web** — Turbo EA consulta un proveedor de búsqueda (DuckDuckGo, Google Custom Search o SearXNG) usando el nombre y tipo de la ficha como contexto. Por ejemplo, una ficha de tipo Aplicación llamada «SAP S/4HANA» genera una búsqueda de «SAP S/4HANA software application».

2. **Extracción con LLM** — Los resultados de búsqueda se envían al LLM configurado junto con un prompt del sistema adaptado al tipo. El modelo produce una descripción, una puntuación de confianza (0–100%) y lista las fuentes utilizadas.

El resultado se muestra al usuario con:

- Una **descripción editable** que puede revisar y modificar antes de aplicar
- Una **insignia de confianza** que muestra la fiabilidad de la sugerencia
- **Enlaces a las fuentes** para que el usuario pueda verificar la información

---

## Proveedores de LLM Soportados

| Proveedor | Tipo | Configuración |
|-----------|------|---------------|
| **Ollama** | Autoalojado | URL del proveedor (ej., `http://ollama:11434`) + nombre del modelo |
| **OpenAI** | Comercial | Clave API + nombre del modelo (ej., `gpt-4o`) |
| **Google Gemini** | Comercial | Clave API + nombre del modelo |
| **Azure Hosted OpenAI** | Comercial | Clave API + endpoint de Azure + nombre del despliegue + versión de la API (por defecto `2025-01-01`; no se usa con un endpoint que termina en `/openai/v1/`) |
| **OpenRouter** | Comercial | Clave API + nombre del modelo |
| **Anthropic Claude** | Comercial | Clave API + nombre del modelo |
| **Amazon Bedrock** | Su cuenta de AWS | Región de AWS + ID de modelo o de perfil de inferencia; rol IAM, o una clave de acceso opcional |

Los proveedores comerciales requieren una clave API, que se almacena cifrada en la base de datos mediante cifrado simétrico Fernet. Amazon Bedrock es la excepción: se autentica por defecto con el rol IAM del contenedor, así que no hay ninguna clave que almacenar ni rotar.

Una clave guardada solo se envía a la dirección para la que se guardó. Cuando cambie la **URL del proveedor** a otro host, o elija otro proveedor comercial, vuelva a introducir la clave. Al cambiar a un proveedor que no necesita clave, como Ollama, se olvida la guardada.

### Endpoints de Azure Hosted OpenAI

Azure muestra dos endpoints distintos según la página desde la que copie, y la **URL del proveedor** acepta ambos:

- **El endpoint del recurso**, como `https://your-resource.openai.azure.com`. Turbo EA llama a su despliegue con la **versión de la API** que introduzca. Es la versión de la API de Azure OpenAI, como `2024-10-21`, no la versión del modelo (`2025-08-07` para GPT-5, por ejemplo).
- **El endpoint v1**, que termina en `/openai/v1/`. No admite versión de API, por lo que el campo **Versión de la API** está desactivado. Azure AI Foundry muestra solo este endpoint para un despliegue, y ninguna versión de API en ningún sitio: péguelo tal cual.

En ambos casos, **Modelo** es el nombre de su despliegue.

### Servidores y pasarelas compatibles con OpenAI

El tipo de proveedor **OpenAI** también funciona con cualquier servidor que hable la API Chat Completions de OpenAI —LM Studio, vLLM o una pasarela delante de ellos— introduciendo la dirección de ese servidor como **URL del proveedor**.

Turbo EA pide a cada uno de esos proveedores una respuesta JSON (`response_format`) con una `temperature` baja. No todos los servidores o modelos aceptan ambas. Cuando un proveedor rechaza una de ellas, Turbo EA reenvía la solicitud sin ese parámetro y lee la respuesta del texto del modelo, así que no hay nada que configurar. **Probar conexión** envía la misma solicitud que una sugerencia e indica qué parámetro, si alguno, rechazó el proveedor.

---

## Proveedores de Búsqueda

| Proveedor | Configuración | Notas |
|-----------|---------------|-------|
| **DuckDuckGo** | No requiere configuración | Por defecto. Sin dependencias. No necesita clave API. |
| **Google Custom Search** | Requiere clave API e ID de Motor de Búsqueda Personalizado | Ingrese como `API_KEY:CX` en el campo de URL de búsqueda. Resultados de mayor calidad. |
| **SearXNG** | Requiere URL de una instancia autoalojada de SearXNG | Motor de meta-búsqueda enfocado en privacidad. API JSON. |

---

## Configuración

### Opción A: Ollama Incluido (Docker Compose)

La forma más sencilla de empezar. Turbo EA incluye un contenedor opcional de Ollama en su configuración de Docker Compose.

**1. Inicie con el perfil de IA:**

```bash
docker compose --profile ai up --build -d
```

**2. Habilite la auto-configuración** agregando estas variables a su `.env`:

```dotenv
AI_AUTO_CONFIGURE=true
AI_MODEL=gemma3:4b          # o mistral, llama3:8b, etc.
```

Al iniciar, el backend:

- Detectará el contenedor de Ollama
- Guardará la configuración de conexión en la base de datos
- Descargará el modelo configurado si no está presente (se ejecuta en segundo plano, puede tardar unos minutos)

**3. Verifique** en la interfaz de administración: vaya a **Configuración > Sugerencias IA** y confirme que el estado muestra conectado.

### Opción B: Instancia Externa de Ollama

Si ya ejecuta Ollama en un servidor separado:

1. Vaya a **Configuración > Sugerencias IA** en la interfaz de administración.
2. Seleccione **Ollama** como tipo de proveedor.
3. Ingrese la **URL del proveedor** (ej., `http://su-servidor:11434`).
4. Haga clic en **Probar Conexión** — el sistema mostrará los modelos disponibles.
5. Seleccione un **modelo** del menú desplegable.
6. Haga clic en **Guardar**.

### Opción C: Proveedor Comercial de LLM

1. Vaya a **Configuración > Sugerencias IA** en la interfaz de administración.
2. Seleccione su proveedor (OpenAI, Google Gemini, Azure OpenAI, OpenRouter o Anthropic Claude). Para Amazon Bedrock, consulte la opción D más abajo.
3. Ingrese su **clave API** — se cifrará antes de almacenarse.
4. Ingrese el **nombre del modelo** (ej., `gpt-4o`, `gemini-pro`, `claude-sonnet-4-20250514`).
5. Haga clic en **Probar Conexión** para verificar.
6. Haga clic en **Guardar**.


### Opción D: Amazon Bedrock

Los modelos se ejecutan dentro de su propia cuenta de AWS, de modo que los prompts nunca salen del límite de la cuenta y no hay ninguna clave API de terceros que gestionar.

**1. Habilite el acceso a los modelos** en la consola de AWS Bedrock, en **Model access**, para la región que vaya a usar. El acceso se concede por modelo; algunos proveedores piden una descripción única del caso de uso.

**2. Conceda los permisos.** Turbo EA usa el rol IAM del contenedor (un rol de tarea de ECS, una cuenta de servicio de EKS o un perfil de instancia de EC2). Adjúntele esta política:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "bedrock:ListFoundationModels",
        "bedrock:ListInferenceProfiles"
      ],
      "Resource": "*"
    }
  ]
}
```

**3. Configure Turbo EA:**

1. Vaya a **Configuración > IA** en la interfaz de administración.
2. Seleccione **Amazon Bedrock** como proveedor.
3. Introduzca la **Región de AWS** — por ejemplo `eu-central-1`. Este campo espera una región, no una URL.
4. Deje vacío el campo **Clave API** para usar el rol IAM. Fuera de AWS, introduzca `ACCESS_KEY_ID:SECRET_ACCESS_KEY`; se cifra antes de almacenarse igual que cualquier otra clave de proveedor.
5. Haga clic en **Probar Conexión**. Se listan todos los modelos y perfiles de inferencia que ofrece la región.
6. Elija el **modelo** de la lista y haga clic en **Guardar**.

!!! warning "Los modelos más recientes necesitan un ID de perfil de inferencia"
    Los modelos recientes — Claude Sonnet 4 entre ellos — no pueden invocarse con su ID de modelo simple. Bedrock responde con una `ValidationException` indicando que no se admite el rendimiento bajo demanda. Use en su lugar el **ID de perfil de inferencia** regional, que lleva un prefijo geográfico como `eu.`, `us.` o `apac.`: `eu.anthropic.claude-sonnet-4-20250514-v1:0`. Por eso la prueba de conexión lista primero los ID de perfil.
---

## Opciones de Configuración

Una vez conectado, puede ajustar la funcionalidad en **Configuración > Sugerencias IA**:

### Habilitar/Deshabilitar por Tipo de Ficha

No todos los tipos de ficha se benefician por igual de las sugerencias de IA. Puede habilitar o deshabilitar la IA para cada tipo individualmente. Por ejemplo, puede habilitarla para fichas de Aplicación y Componente TI, pero deshabilitarla para fichas de Organización donde las descripciones son específicas de la empresa.

Dejar **todos** los tipos de ficha sin marcar no equivale a desactivar la función: significa *ninguna restricción por tipo*, por lo que el botón de sugerencia aparece en todos los tipos de ficha.

### Proveedor de Búsqueda

Elija qué proveedor de búsqueda web usar para recopilar contexto antes de enviar al LLM. DuckDuckGo funciona sin configuración. Google Custom Search y SearXNG requieren configuración adicional (consulte la tabla de Proveedores de Búsqueda arriba).

### Selección de Modelo

Para Ollama, la interfaz de administración muestra todos los modelos descargados en la instancia. Para proveedores comerciales, ingrese el identificador del modelo directamente.

---

## Uso de las Sugerencias de IA

![Panel de Sugerencia IA en Detalle de Ficha](../assets/img/es/27_panel_sugerencia_ia.png)

Una vez configurado por un administrador, los usuarios con el permiso `ai.suggest` (otorgado a los roles Admin, BPM Admin y Miembro por defecto) verán un botón con un destello en las páginas de detalle de fichas y en el diálogo de creación de fichas.

La descripción se redacta en el idioma que el usuario ha elegido para Turbo EA. Los nombres de productos, proveedores y tecnologías se mantienen tal cual.

### En una Ficha Existente

1. Abra la vista de detalle de cualquier ficha.
2. Haga clic en el **botón de destello** (visible junto a la sección de descripción cuando la IA está habilitada para ese tipo de ficha).
3. Espere unos segundos mientras se realiza la búsqueda web y el procesamiento del LLM.
4. Revise la sugerencia: lea la descripción generada, verifique la puntuación de confianza y consulte los enlaces a las fuentes.
5. **Edite** el texto si es necesario — la sugerencia es completamente editable antes de aplicarla.
6. Haga clic en **Aplicar** para establecer la descripción, o **Descartar** para descartarla.

Si se rechaza el guardado, el panel permanece abierto con el motivo y su texto editado, para que pueda intentarlo de nuevo. Si la IA no encuentra nada que sugerir, el panel lo indica; ciérrelo para volver a intentarlo.

### Al Crear una Nueva Ficha

1. Abra el diálogo de **Crear Ficha**.
2. Después de ingresar el nombre de la ficha, el botón de sugerencia IA estará disponible.
3. Haga clic para pre-llenar la descripción antes de guardar.

### Sugerencias Específicas de Aplicación

Para fichas de **Aplicación**, la IA también puede sugerir campos adicionales cuando encuentra evidencia en los resultados de búsqueda web:

- **Aplicación Comercial** — se activa si se encuentran páginas de precios, información de licencias o contacto de ventas
- **Tipo de Alojamiento** — se sugiere a partir de las opciones de Tipo de alojamiento de su tipo de ficha Aplicación (por defecto On-Premise, Cloud (SaaS), Cloud (PaaS), Cloud (IaaS) o Híbrido), según el modelo de despliegue del producto

Estos campos solo se sugieren cuando la IA encuentra evidencia clara — no se especula. El usuario puede revisar y ajustar los valores antes de aplicarlos.

Las sugerencias siguen su metamodelo. Las opciones de Tipo de alojamiento se entregan a la IA con sus etiquetas, y la sugerencia es siempre una de sus claves. Si un administrador ha eliminado uno de estos campos, ha cambiado su tipo, lo ha hecho calculado o ha eliminado una opción, o si el subtipo de la ficha oculta el campo, esa sugerencia se omite y la descripción se ofrece igualmente. Si un valor sugerido es rechazado al aplicar, la descripción se guarda por sí sola y un mensaje indica qué valor no se pudo guardar.

!!! note
    Aparte de los campos específicos de Aplicación, las sugerencias de IA generan principalmente el campo de **descripción**. Los campos personalizados para otros tipos de fichas aún no están cubiertos.

### Productos EOL personalizados

El mismo botón aparece en los diálogos **Crear un producto EOL personalizado** y **Editar producto EOL personalizado** ([Administración de EOL](eol.md)), una vez que el producto tiene nombre. La sugerencia se redacta a partir del nombre del producto y de su enlace del proveedor, con una búsqueda del ciclo de vida de soporte del producto. Un producto personalizado no es un tipo de ficha, por lo que el interruptor por tipo anterior no se aplica: la función solo necesita que las sugerencias de IA estén activadas y configuradas, además del permiso `ai.suggest`.

---

## Análisis del portafolio

Cuando está habilitado, el informe de portafolio de aplicaciones muestra un botón **Análisis IA**. Al hacer clic, se envía un resumen de la vista actual del portafolio — agrupación, distribuciones de atributos y datos de ciclo de vida — al LLM configurado, que devuelve de 3 a 5 análisis accionables.

Los análisis se centran en:

- **Riesgos de concentración** — demasiadas aplicaciones en un grupo o estado
- **Oportunidades de modernización** — basadas en datos de ciclo de vida y alojamiento
- **Equilibrio del portafolio** — diversidad en subtipos, grupos y atributos
- **Preocupaciones del ciclo de vida** — aplicaciones que se acercan al fin de vida
- **Factores de costo o complejidad** — basados en distribuciones de atributos

### Habilitar análisis del portafolio

1. Vaya a **Configuración > IA > Análisis del portafolio**.
2. Active **Análisis del portafolio**.
3. Haga clic en **Guardar**.

---

## Permisos

| Rol | Acceso |
|-----|--------|
| **Admin** | Acceso completo: configurar ajustes de IA, usar sugerencias y análisis del portafolio |
| **BPM Admin** | Usar sugerencias y análisis del portafolio |
| **Miembro** | Usar sugerencias y análisis del portafolio |
| **Visor** | Sin acceso a funciones de IA |

Las claves de permiso son `ai.suggest` y `ai.portfolio_insights`. Los roles personalizados pueden recibir estos permisos a través de la página de administración de Roles.

---

## Privacidad y Seguridad

- **Opción autoalojada**: Al usar Ollama, todo el procesamiento de IA ocurre en su propia infraestructura. Ningún dato sale de su red.
- **Claves API cifradas**: Las claves API de proveedores comerciales se cifran con cifrado simétrico Fernet antes de almacenarse en la base de datos.
- **Solo contexto de búsqueda**: El LLM recibe resultados de búsqueda web y el nombre/tipo de la ficha — no sus datos internos, relaciones u otros metadatos sensibles.
- **Control del usuario**: Cada sugerencia debe ser revisada y aplicada explícitamente por un usuario. La IA nunca modifica fichas automáticamente.
- **Su propia cuenta de AWS**: Con Amazon Bedrock, la inferencia se ejecuta dentro de su cuenta de AWS. Los prompts permanecen dentro del límite de la cuenta y se rigen por sus propias service control policies.

---

## Solución de Problemas

| Problema | Solución |
|----------|----------|
| El botón de sugerencia IA no es visible | Verifique que la IA esté habilitada para el tipo de ficha en Configuración > Sugerencias IA, y que el usuario tenga el permiso `ai.suggest`. |
| Estado «IA no configurada» | Vaya a Configuración > Sugerencias IA y complete la configuración del proveedor. Haga clic en Probar Conexión para verificar. |
| El modelo no aparece en el menú desplegable | Para Ollama: asegúrese de que el modelo esté descargado (`ollama pull nombre-modelo`). Para proveedores comerciales: ingrese el nombre del modelo manualmente. |
| Sugerencias lentas | La velocidad de inferencia del LLM depende del hardware (para Ollama) o la latencia de red (para proveedores comerciales). Modelos más pequeños como `gemma3:4b` son más rápidos que los grandes. |
| Puntuaciones de confianza bajas | El LLM puede no encontrar suficiente información relevante mediante búsqueda web. Intente un nombre de ficha más específico, o considere usar Google Custom Search para mejores resultados. |
| Aplicar guarda la descripción pero indica que no se pudieron guardar los demás valores | El tipo de ficha ya no acepta uno de los valores sugeridos, por ejemplo porque se eliminó una opción de Tipo de alojamiento en el metamodelo. La descripción se guarda; rellene los demás campos a mano. |
| La prueba de conexión falla | Verifique que la URL del proveedor sea accesible desde el contenedor del backend. Para configuraciones Docker, asegúrese de que ambos contenedores estén en la misma red. |
| Probar conexión indica que el proveedor no acepta `response_format` o `temperature` | Nada que corregir: el proveedor funciona. Turbo EA omite ese parámetro en todas las solicitudes que le envía. Sin `response_format`, la respuesta depende de que el modelo siga la instrucción de responder en JSON; si las sugerencias llegan vacías, pruebe un modelo más capaz. |
| La prueba de conexión de Azure responde 404 | Azure responde 404 ante tres errores distintos. «Deployment not found» significa que el campo **Modelo** no coincide con ningún nombre de despliegue. En otro caso, el mensaje indica la ruta a la que se llamó: compruebe que la **URL del proveedor** es el endpoint de su recurso o termina en `/openai/v1/`, y que la **versión de la API** contiene una versión de la API de Azure OpenAI y no la versión del modelo. Si su portal no muestra ninguna versión de API, use el endpoint que termina en `/openai/v1/`, que no necesita ninguna. |
| «El proveedor de IA rechazó la solicitud» | Se llegó al proveedor, pero este rechazó la solicitud, y el mensaje indica su motivo (con un 401 o un 403, compruebe la clave de API y el acceso al modelo). Corrija el nombre del modelo o el ajuste del proveedor que se indica y haga clic en Probar Conexión: envía la misma solicitud que una sugerencia, por lo que ahora falla o funciona igual que ella. |
| Bedrock devuelve «AccessDeniedException» | Dos causas posibles: al rol IAM le falta el permiso `bedrock:InvokeModel`, o no se ha habilitado el acceso a ese modelo en la consola de Bedrock. Compruebe ambas. |
| Bedrock dice que no se admite el rendimiento bajo demanda | El modelo solo es accesible mediante un perfil de inferencia regional. Ejecute la prueba de conexión y elija un ID con prefijo `eu.`, `us.` o `apac.`. |
| OpenAI rechaza un modelo con un 403 | La clave es válida, pero el proyecto de OpenAI no puede llamar a ese modelo. La prueba de conexión envía una petición breve al modelo configurado y muestra el motivo indicado por OpenAI. Conceda al proyecto acceso al modelo (o complete la verificación de la organización) en el panel de OpenAI, o elija otro modelo. |

---

## Variables de Entorno

Estas variables de entorno proporcionan la configuración inicial de IA. Una vez guardados a través de la interfaz de administración, los ajustes de la base de datos tienen prioridad.

| Variable | Por Defecto | Descripción |
|----------|-------------|-------------|
| `AI_PROVIDER_URL` | *(vacío)* | URL del proveedor de LLM compatible con Ollama |
| `AI_MODEL` | *(vacío)* | Nombre del modelo LLM (ej., `gemma3:4b`, `mistral`) |
| `AI_SEARCH_PROVIDER` | `duckduckgo` | Proveedor de búsqueda web: `duckduckgo`, `google` o `searxng` |
| `AI_SEARCH_URL` | *(vacío)* | URL del proveedor de búsqueda o credenciales API |
| `AI_AUTO_CONFIGURE` | `false` | Auto-habilitar IA al iniciar si el proveedor es accesible |
