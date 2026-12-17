// Descargas de los videos y las imágenes de un canvas (paneles "Videos" e
// "Imágenes"): la lista se arma en el servidor desde el canvas guardado
// (mismo orden y nombres que el panel),
// así las rutas no reciben URLs del cliente. Solo se bajan archivos de
// nuestro bucket.

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { isOwnStorageUrl } from "@/lib/s3";
import { listCanvasVideos, videoFileName } from "@/components/canvas/lib/canvas-videos";
import { imageFileName, listCanvasImages } from "@/components/canvas/lib/canvas-images";

export interface DownloadUser {
  id: number;
  isAdmin: boolean;
}

export interface CanvasVideoFile {
  nodeId: string;
  fileName: string;
  url: string;
}

type CanvasNode = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };

/**
 * Canvas guardado con acceso de lectura (admin, dueño o miembro del
 * proyecto); null si no existe o el usuario no puede leerlo. Los nodos de
 * `fullTypes` vienen con su config; los demás solo con id y tipo (las escenas
 * los necesitan para recorrer sus destinos).
 */
async function loadCanvas(
  conversationId: number,
  user: DownloadUser,
  fullTypes: string[],
): Promise<{ title: string; nodes: CanvasNode[]; edges: { source: string; target: string }[] } | null> {
  const [convs] = await pool.execute<RowDataPacket[]>(
    `SELECT id, user_id, project_id, title FROM conversations WHERE id = ? AND deleted_at IS NULL AND generation_type = 'canvas'`,
    [conversationId],
  );
  const conv = convs[0];
  if (!conv) return null;
  if (!user.isAdmin && conv.user_id !== user.id) {
    if (conv.project_id == null) return null;
    const [m] = await pool.execute<RowDataPacket[]>(`SELECT 1 FROM project_users WHERE project_id = ? AND user_id = ? LIMIT 1`, [conv.project_id, user.id]);
    if (m.length === 0) return null;
  }

  const inTypes = fullTypes.map(() => "?").join(",");
  const [nodeRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, type, label, position_x, position_y, config, status, output_url
     FROM canvas_nodes WHERE conversation_id = ? AND deleted_at IS NULL AND type IN (${inTypes})`,
    [conversationId, ...fullTypes],
  );
  const [edgeRows] = await pool.execute<RowDataPacket[]>(
    `SELECT source_node_id, target_node_id FROM canvas_edges WHERE conversation_id = ? AND deleted_at IS NULL`,
    [conversationId],
  );
  const [midRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, type FROM canvas_nodes WHERE conversation_id = ? AND deleted_at IS NULL AND type NOT IN (${inTypes})`,
    [conversationId, ...fullTypes],
  );
  const nodes: CanvasNode[] = [
    ...nodeRows.map((r) => {
      const config = typeof r.config === "string" ? JSON.parse(r.config || "{}") : (r.config ?? {});
      return {
        id: r.id as string,
        type: r.type as string,
        position: { x: Number(r.position_x) || 0, y: Number(r.position_y) || 0 },
        data: { ...config, label: r.label, status: r.status, outputUrl: r.output_url },
      };
    }),
    ...midRows.map((r) => ({ id: r.id as string, type: r.type as string, position: { x: 0, y: 0 }, data: {} })),
  ];
  const edges = edgeRows.map((e) => ({ source: e.source_node_id as string, target: e.target_node_id as string }));
  return { title: String(conv.title || `Canvas ${conversationId}`), nodes, edges };
}

/** Videos listos del canvas con su nombre de archivo numerado (null: sin acceso). */
export async function canvasVideoFiles(conversationId: number, user: DownloadUser): Promise<{ title: string; files: CanvasVideoFile[] } | null> {
  const canvas = await loadCanvas(conversationId, user, ["video", "linked", "scene"]);
  if (!canvas) return null;
  const all = listCanvasVideos(canvas.nodes, canvas.edges);
  const files = all
    .map((v, i) => ({ nodeId: v.nodeId, url: v.url, fileName: videoFileName(i, all.length, v.label) }))
    .filter((f): f is CanvasVideoFile => !!f.url && isOwnStorageUrl(f.url));
  return { title: canvas.title, files };
}

export interface CanvasImageFile {
  key: string;
  fileName: string;
  url: string;
}

/** Imágenes del canvas (propias y vinculadas) con su nombre numerado, en el orden del panel "Imágenes". */
export async function canvasImageFiles(conversationId: number, user: DownloadUser): Promise<{ title: string; files: CanvasImageFile[] } | null> {
  const canvas = await loadCanvas(conversationId, user, ["image", "static-image", "static-image-group", "linked", "scene"]);
  if (!canvas) return null;
  const all = listCanvasImages(canvas.nodes, canvas.edges);
  const files = all
    .map((img, i) => ({ key: img.key, url: img.url, fileName: imageFileName(i, all.length, img) }))
    .filter((f) => isOwnStorageUrl(f.url));
  return { title: canvas.title, files };
}

/** Content-Disposition con nombre UTF-8 (y uno ASCII de respaldo). */
export function attachmentHeader(fileName: string): string {
  const ascii = fileName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/**
 * Entradas de un ZIP: cada archivo se pide ANTES de escribir su encabezado,
 * así uno que no responde (borrado, error del bucket) se omite en vez de
 * cortar la descarga entera a medio camino. `onSkip` recibe los omitidos.
 */
export async function* zipEntriesFor(
  files: { fileName: string; url: string }[],
  onSkip?: (fileName: string, reason: string) => void,
): AsyncGenerator<{ name: string; data: AsyncIterable<Uint8Array> }> {
  for (const f of files) {
    let res: Response;
    try {
      res = await fetch(f.url);
    } catch (error) {
      onSkip?.(f.fileName, error instanceof Error ? error.message : String(error));
      continue;
    }
    if (!res.ok || !res.body) {
      onSkip?.(f.fileName, `HTTP ${res.status}`);
      continue;
    }
    yield { name: f.fileName, data: bodyChunks(res.body) };
  }
}

async function* bodyChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    if (value) yield value;
  }
}
