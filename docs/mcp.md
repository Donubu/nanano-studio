# Servidor MCP de Puerto Studio

Permite usar Puerto Studio desde Claude (Desktop, claude.ai, Claude Code): crear conversaciones de cualquier tipo, generar y armar canvas. Los usuarios lo conectan desde **Conectar con Claude** en el menú de su cuenta (`/conectar`).

## Cómo funciona

- **Endpoint**: `POST {NEXTAUTH_URL}/api/mcp`, Streamable HTTP sin sesión (`app/api/mcp/route.ts`). Corre en el contenedor `web`; no hay servicio nuevo.
- **Autenticación**: OAuth 2.1 propio sobre el login de Google (`lib/mcp/oauth.ts`, rutas `/api/oauth/*`, `/.well-known/oauth-*` y la página `/oauth/authorize`). Registro dinámico de clientes, PKCE S256. Solo se puede volver a claude.ai, claude.com o una app local; otros hosts se agregan en `MCP_OAUTH_REDIRECT_HOSTS` (separados por coma). El token de acceso dura 1 hora; el de renovación rota, y si uno ya usado reaparece se corta la conexión. En la BD solo quedan hashes.
- **Permisos**: Claude actúa como el usuario. `lib/mcp/access.ts` verifica en cada llamada que vea ese proyecto o conversación. Un usuario bloqueado pierde el acceso al instante.
- **Generar**: `lib/mcp/app-client.ts` llama a las mismas rutas de la app por `127.0.0.1:$PORT`, así cuotas, costos e historial son los de siempre.
- **Trabajos**: cada generación queda en `mcp_jobs` y sigue aunque Claude deje de esperar (Claude corta a los 4 minutos). `ver_trabajo` consulta el avance. Si el contenedor se reinicia a mitad, el trabajo queda como interrumpido.
- **Canvas**: `lib/mcp/canvas.ts` usa el plan validado del asistente (`buildAssistPlan`) y el mismo núcleo de ejecución que el navegador (`components/canvas/lib/execution-core.ts`). Los canvas abiertos se actualizan en vivo.
- **Un canvas lo edita una persona a la vez**: `editar_canvas` y `ejecutar_canvas` toman el turno del usuario y, si otra persona está editando, no hacen nada y dicen quién es. Ver `docs/canvas-editor-lock.md`.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `listar_proyectos`, `ver_proyecto` | Proyectos visibles; modelos habilitados y conversaciones recientes |
| `listar_conversaciones`, `ver_conversacion`, `crear_conversacion` | Todos los tipos: texto, imagen, video, audio, musica, estudio, canvas |
| `archivar_conversacion` | Archiva una conversación propia (un administrador, cualquiera); se recupera en la app. Proyectos y clientes no se borran por MCP (`isForbiddenRequest` en `app-client.ts`) |
| `que_estoy_viendo` | Proyecto, conversación, nodos seleccionados y últimos resultados que el usuario tiene abiertos en la app, y las fotos que subió en las últimas 24 horas |
| `editar_conversacion` | Título e instrucciones |
| `enviar_mensaje` | Texto (chat con historial, o suelto en Estudio) |
| `generar_imagenes` | Hasta 12 por llamada, cada una con su modelo, proporción, resolución y referencias |
| `generar_videos` | Hasta 4 por llamada, con primer/último cuadro, referencias o `basado_en` |
| `generar_audio`, `generar_musica` | Voz (Gemini o Chirp) y música |
| `ver_trabajo`, `ver_imagen` | Avance de una generación; mirar una imagen |
| `guia_canvas`, `ver_canvas`, `editar_canvas`, `ejecutar_canvas` | Armar un canvas y generarlo |
| `buscar_generaciones` | Lo ya generado (o subido) en todos los proyectos visibles, por palabras del prompt, autor, modelo, fecha, favoritos, etiqueta o colección |
| `organizar_resultados` | Favoritos, etiquetas del proyecto y colecciones de Estudio |
| `mejorar_resolucion` | Topaz: más resolución (imagen y video) o cámara lenta (video) |
| `compartir_conversacion` | Crear, ver o quitar el link público |
| `descargar_canvas` | Links a los ZIP de imágenes y videos de un canvas |
| `resumen_de_uso`, `desglose_de_uso` | Solo con permiso: piezas, tiempos y costos de toda la agencia |

Las referencias aceptan el id de un resultado o una URL https (se copia a nuestro bucket). Un modelo se pide por nombre; si fue reemplazado se usa el reemplazo y se avisa, y si no está habilitado en el proyecto se responde con las opciones. 

### Qué se conserva al ajustar

Lo pedido manda; lo que no se dice sale de la original, no de los valores por defecto (`lib/mcp/inherit.ts`, puro y con tests):

- **Imagen con referencias:** modelo, proporción y resolución. Con varias, manda la primera generada en Puerto Studio; de una foto subida se toma su proporción real.
- **Video desde una imagen:** la proporción, llevada a la más parecida que admita el modelo.
- **`basado_en`** (videos, voz, música): todos los ajustes del resultado. En videos, también primer/último cuadro, referencias y resolución, que la ruta de video guarda en `messages.request_data` desde 2026-12-23 (en los anteriores se avisa).
- **Canvas:** un nodo nuevo conectado a una imagen toma su proporción; si es de imagen, también resolución y modelo. No aplica si lleva un preset conectado.

Claude no puede mandar al MCP una foto adjunta en su chat. Para eso está "Subir referencia" en el menú superior de la app (`components/studio/upload-reference.tsx`, dentro de un proyecto): queda en `project_uploads` y `que_estoy_viendo` la entrega en `ultimas_subidas`.

Si la conversación ya está abierta en la app, las respuestas dicen `ya_abierta` en vez de traer el enlace.

Donde se pide un proyecto o una conversación también se acepta su enlace de la app (`parseAppLink`).

### Qué está viendo el usuario

El navegador avisa a `POST /api/me/view` (`components/studio/view-presence.ts`) qué proyecto, conversación y nodos tiene abiertos cada pestaña: al cambiar, al volver a la ventana y cada minuto. Se guardan solo ids en Redis (`lib/mcp/view-state.ts`), vencen a los 5 minutos sin señal y se borran al cerrar la pestaña. Manda la pestaña que se usó último. Cada usuario solo lee lo suyo y el acceso se verifica al leer.

### Abrir en su ventana

`abrir_en_pantalla` abre un proyecto, una conversación o un resultado en la pestaña que el usuario usó último (`lib/mcp/screen.ts`). El MCP publica en Redis (`mcp:screen`), la pestaña lo recibe por SSE (`GET /api/me/view/events`) y contesta por `POST /api/me/view`; sin respuesta en 4 s, Claude entrega el enlace. Si hay un texto sin enviar (`textarea[data-draft]`), un diálogo abierto, un envío en curso o un canvas ejecutándose (`useBusyScreen`), no cambia la pantalla: muestra un aviso con "Abrir". Un cuadro de texto nuevo que se pueda perder lleva `data-draft`.

Un resultado se abre en el visor (`components/studio/result-viewer.tsx`), también con `/cliente/proyecto/conversation/ID?ver=RESULTADO`. Las respuestas traen ese enlace en `ver`; `url` es el archivo. Voces y músicas se abren en su conversación. El destino de un enlace en el chat (pestaña nueva) lo decide Claude, no el MCP.

### Dirección visual

`generar_imagenes` y `generar_videos` aceptan `direccion_visual`: ids de `lib/look.ts` (cámara, luz, estilo, efectos) que se suman al prompt igual que en la app.

### Buscar, ordenar y entregar

- **Buscar** (`lib/mcp/library.ts`): el prompt vive en el mensaje del usuario. Se buscan los prompts que calzan (los 1.500 más nuevos) y se cruzan con sus resultados en JS (`resultsOfPrompts`): el prompt es `prompt_message_id` o, si falta, el último mensaje del usuario antes del resultado. Hacer ese cruce con una subconsulta por fila tarda minutos en producción. Todas las consultas llevan `MAX_EXECUTION_TIME(12000)`.
- **Organizar**: las rutas de favoritos, etiquetas y colecciones no revisan el acceso al proyecto; `loadResults` lo verifica antes y, si falta uno, no cambia nada.
- **Topaz** (`lib/mcp/topaz.ts`): sin `confirmar` solo estima (créditos de la app × `TOPAZ_CREDIT_USD`). Con los mismos ajustes entrega lo ya hecho sin gastar. Solo modelos estándar de imagen; Wonder, Redefine y Recovery quedan en la app. En video lee medidas y cuadros por segundo con `ffprobe` (viene con ffmpeg en la imagen Docker). Si el contenedor se reinicia a mitad, el trabajo se corta aunque Topaz siga: se ve en Topaz Studio del resultado.
- **Compartir**: el link es público y muestra toda la conversación, también lo que se agregue después; la herramienta pide que el usuario lo haya pedido de forma explícita.
- **ZIP**: las rutas de siempre, así que el link pide sesión iniciada. Solo hay ZIP de canvas.

### Uso de la agencia (con permiso)

`resumen_de_uso` entrega totales y los top de clientes, proyectos, usuarios y modelos; `desglose_de_uso` agrupa por una o dos dimensiones (cliente, proyecto, usuario, modelo, tipo, dia, semana, mes). Los mismos filtros en ambas. Lógica en `lib/mcp/usage.ts`.

- **Permiso:** administradores, o usuarios con `users.can_view_usage` (migración 150, casilla "Ver uso y costos de todos desde Claude" en Administración → Usuarios). Sin él las herramientas no se registran. Se revisa en cada petición.
- **Qué cuenta:** lo generado, no los archivos que sube el equipo (`Archivo subido: …`, que también son mensajes del modelo); resultados con archivo (también los borrados después, porque se generaron y costaron). Los textos y los intentos fallidos van aparte. La autoría es de quien generó, no de quien creó la conversación.
- **Costo:** `estimated_cost` × `COST_CORRECTION_MULTIPLIER`, en dólares. No incluye Topaz, "Mejorar prompt", la IA de Producción ni el costo base mensual del dashboard.
- **Modelo:** el del mensaje; si no se guardó (frecuente entre marzo y julio de 2026), el de la conversación, con aviso. El dashboard usa siempre el de la conversación, así que su desglose por modelo no coincide.

### Lo que se está generando

La pantalla abierta se entera por su sondeo de siempre (5 s) de los mensajes con `status = 'generating'`; Nano Banana no los crea, así que el MCP pone un marcador y lo borra al terminar (`generateImage`). Estudio muestra también los propios que no empezaron en esa pestaña (`remoteInProgress`), y audio y música usan `isRemoteGenerating`. El canvas avisa por socket.

### Navegador vs. MCP

`INSTRUCTIONS` (`lib/mcp/server.ts`) le pide a Claude usar siempre estas herramientas y no Claude in Chrome, y explica cómo ajustar algo ya generado. Se repite en la descripción de las herramientas porque no todos los clientes muestran las instrucciones del servidor.

## Fuera de esta versión

- "Leer guion" de un nodo Guión (se hace en la app).
- Recibir archivos adjuntos del chat de Claude: las imágenes entran por URL, por id o con "Subir referencia".

## Pendiente de comprobar

- Que la extensión Claude in Chrome use conectores personalizados: no está confirmado en la documentación de Anthropic.

## Desarrollo

`npm run dev` y agregar `{NEXTAUTH_URL}/api/mcp` como conector (Claude necesita que la dirección sea pública). Tests: `npx vitest run lib/mcp`.
