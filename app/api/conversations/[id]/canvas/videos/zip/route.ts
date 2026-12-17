import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { attachmentHeader, canvasVideoFiles, zipEntriesFor } from "@/lib/canvas-video-downloads";
import { zipStream } from "@/lib/zip-stream";

// GET - Videos listos del canvas en un ZIP (sin comprimir, en streaming),
// numerados en el orden del panel "Videos". Con `?nodes=id1,id2` solo esos
// (selección o un acto del panel) y `name` le pone nombre al ZIP. Los nombres
// numerados no cambian: un video conserva su número aunque se baje por partes.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const list = await canvasVideoFiles(Number(id), { id: Number(session.user.id), isAdmin: session.user.role === "admin" });
  if (!list) return NextResponse.json({ error: "Canvas no encontrado" }, { status: 404 });

  const sel = request.nextUrl.searchParams.get("nodes");
  const wanted = sel ? new Set(sel.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  const files = wanted ? list.files.filter((f) => wanted.has(f.nodeId)) : list.files;
  if (files.length === 0) return NextResponse.json({ error: "No hay videos listos para descargar" }, { status: 404 });

  const name = (request.nextUrl.searchParams.get("name") || "").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80);
  const zipName = wanted ? `${list.title} - ${name || `${files.length} videos`}.zip` : `${list.title} - videos.zip`;

  const iterator = zipStream(
    zipEntriesFor(files, (fileName, reason) => console.warn(`[canvas videos zip] omitido "${fileName}": ${reason}`)),
  );
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        console.error("[canvas videos zip]", error);
        controller.error(error);
      }
    },
    async cancel() {
      await iterator.return(undefined);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": attachmentHeader(zipName),
      "Cache-Control": "no-store",
    },
  });
}
