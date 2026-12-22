// "Conectar con Claude": cómo agregar el conector y qué conexiones hay activas.
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { listConnections, mcpResourceUrl } from "@/lib/mcp/oauth";
import { ConnectionsList, CopyField } from "./connect-client";

export const dynamic = "force-dynamic";

// Se formatea en el servidor: Node y el navegador escriben distinto "p. m.".
const formatDate = (value: string | Date) =>
  new Date(value).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "medium", timeStyle: "short" });

export default async function ConnectPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?callbackUrl=/conectar");
  const url = mcpResourceUrl();
  const connections = await listConnections(Number(session.user.id));

  return (
    <main className="min-h-screen overflow-y-auto bg-background">
      <div className="mx-auto max-w-2xl space-y-10 px-6 py-10">
        <header className="space-y-3">
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Volver a Puerto Studio
          </Link>
          <h1 className="text-2xl font-semibold">Conectar con Claude</h1>
          <p className="text-muted-foreground">
            Pídele a Claude que cree conversaciones, genere imágenes, videos, voz o música, y arme canvas en tus proyectos.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-lg font-medium">En Claude Desktop o claude.ai</h2>
          <ol className="list-decimal space-y-3 pl-5 text-sm">
            <li>Abre Configuración → Conectores y elige agregar un conector personalizado.</li>
            <li>
              Ponle de nombre Puerto Studio y pega esta dirección:
              <CopyField value={url} />
            </li>
            <li>Presiona Conectar, entra con tu cuenta de Google de Puerto Studio y elige Permitir.</li>
          </ol>
          <p className="text-sm text-muted-foreground">
            En cuentas de equipo, puede que un administrador de Claude tenga que agregar el conector primero.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-medium">En Claude Code</h2>
          <CopyField value={`claude mcp add --transport http puerto-studio ${url}`} />
          <p className="text-sm text-muted-foreground">Después escribe /mcp en Claude Code para iniciar sesión.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-medium">Prueba con</h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>“En el proyecto gráfica libro de Lipigas, crea una conversación estudio y genera una foto de una cocina al amanecer con Nano Banana 3 y otra de un camión repartidor con Nano Banana Pro en 4K.”</li>
            <li>“Crea un canvas con una imagen de un faro de noche y conéctala como primer cuadro de un video.”</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-medium">Conexiones activas</h2>
          <ConnectionsList
            initial={connections.map((c) => ({
              id: c.id,
              name: c.client_name,
              created: formatDate(c.created_at),
              lastUsed: c.last_used_at ? formatDate(c.last_used_at) : null,
            }))}
          />
        </section>
      </div>
    </main>
  );
}
