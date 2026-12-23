# Canvas — Lock de edición (single-editor por presencia)

## Qué hace
En conversaciones tipo **canvas**, solo **un** usuario puede editar a la vez: el
**primer usuario presente** en la sala (sea o no el creador). Todos los demás
entran en modo **solo-ver** (no mueven, no editan, no conectan, no borran, no
ejecutan, no guardan). Si el editor se desconecta, el lock se **traspasa** al
siguiente usuario más antiguo que siga presente; si la sala queda vacía, lo toma
el próximo que llegue.

Una persona con el canvas en dos pestañas conserva el turno hasta cerrar la última.

## Claude (MCP) respeta el mismo turno
- `editar_canvas` y `ejecutar_canvas` toman el turno del usuario conectado antes
  de escribir (`withCanvasTurn` y `runCanvas` en `lib/mcp/canvas.ts`). Si otra
  persona está editando, no cambian ni generan nada y dicen quién es. No hay
  excepción para administradores. `archivar_conversacion` tampoco archiva un
  canvas que otra persona está editando, y `ver_canvas` avisa con `solo_lectura`.
- Si quien edita es el mismo usuario, su canvas abierto no lo bloquea.
- Mientras Claude edita o genera (hasta que termina el trabajo) y durante
  `HOLD_LINGER_MS` (1 minuto) después, los demás ven "Solo lectura · Edita X
  (desde Claude)". Luego el turno pasa a quien esté en la sala.

## Dónde vive
`lib/collaboration/editor-lock.ts` (con tests) es el ÚNICO lugar que decide quién
edita. Guarda las salas en `globalThis` porque el servidor de colaboración y las
rutas de Next cargan copias distintas del módulo en el mismo proceso.

Los eventos del socket `/canvas` siguen en **dos** archivos que hay que mantener
iguales: `server.custom.ts` (desarrollo; un cambio exige reiniciarlo) y
`lib/collaboration/collab-server.ts` (producción, `npm run build:collab`). El
cliente trata un `editorUserId` ausente como "sin editor".

## Cómo está implementado
- `editor-lock.ts`: `joinCanvas`, `leaveCanvas`, `claimCanvas`, `editorState`.
- Los servidores emiten `editor:update` al cambiar y mandan `editorUserId` y
  `editorName` en `presence:update`.
- `lib/collaboration/types.ts` — eventos `editor:update` + `editorUserId`.
- `components/canvas/hooks/use-collaboration.ts` — deriva `canEdit = editorUserId
  == null || editorUserId === myUserId` y lo expone.
- `components/canvas/canvas-context.tsx` — propaga `canEdit` a los nodos.
- Gating de UI/escritura: `canvas-workspace.tsx` (props de ReactFlow
  `nodesDraggable/nodesConnectable/edgesReconnectable/deleteKeyCode` + guards en
  `addNode/onConnect/updateNodeData/deleteNode/reorderNodes/lockAllNodes`),
  `use-canvas-persist.ts` (corta TODA persistencia si `!canEdit`), `canvas-toolbar.tsx`
  (badge "Solo lectura · edita X" y oculta herramientas), paneles de config y
  `node-status.tsx` (oculta botón de borrar).

## Limitación conocida / por qué es "frágil" hoy
La presencia es **in-memory por instancia** y NO se sincroniza por el adapter de
Redis (que solo replica broadcasts de Socket.IO, no el `Map` de presencia). Con
nginx apuntando a un solo slot activo (blue **o** green) todos los clientes vivos
están en la misma instancia, así que el orden de llegada y el lock son
consistentes. En un switch de deploy la sala se reforma en el nuevo slot y el
editor se reasigna al primer reconectado.

## Control en el servidor
Las rutas que cambian un canvas usan `denyCanvasEdit` (`lib/access-guard.ts`) y
responden 423 (`code: "CANVAS_LOCKED"`) si edita otra persona. Sin nadie presente
se puede escribir. Dos excepciones, para no perder trabajo:

- **Margen de 15 s** (`HANDOFF_GRACE_MS`) para quien acaba de perder el turno: los
  últimos cambios se envían al cerrar la pestaña y llegan con el turno ya traspasado.
- **Resultado de una generación en curso** (PATCH de `canvas/nodes` con `status`
  `completed` o `error`): se guarda aunque el turno haya pasado a otra persona, pero
  solo el resultado (`lib/canvas-result.ts`), sin tocar nombre, posición ni prompt.

## Relacionado
- Cambio gemelo de la misma tanda: se quitó el "Run All" global del toolbar y
  cada **nodo raíz** (sin edges entrantes, con descendientes IA) tiene su propio
  botón "RUN ALL" que ejecuta solo su flujo (`executeFromRoot` en
  `hooks/use-canvas-execution.ts`, `getDescendantNodes` en `lib/topological-sort.ts`).
