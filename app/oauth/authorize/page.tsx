// Página donde el usuario autoriza a Claude a usar Puerto Studio en su nombre.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { readAuthorizeRequest } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

const FIELDS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "resource", "state"];

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const get = (key: string) => {
    const v = params[key];
    return typeof v === "string" ? v : null;
  };
  const session = await auth();
  if (!session?.user) {
    const query = new URLSearchParams(FIELDS.flatMap((k) => (get(k) ? [[k, get(k)!]] : [])));
    redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/authorize?${query}`)}`);
  }
  const parsed = readAuthorizeRequest(get);

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 space-y-6">
        {"error" in parsed ? (
          <>
            <h1 className="text-xl font-semibold">No se pudo conectar</h1>
            <p className="text-sm text-muted-foreground">{parsed.error}</p>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold">Conectar {parsed.request.client.name} con Puerto Studio</h1>
              <p className="text-sm text-muted-foreground">
                Vas a dar acceso con tu cuenta {session.user.email}. Al permitir, vuelves a{" "}
                <span className="font-medium text-foreground">{new URL(parsed.request.redirectUri).host}</span>.
              </p>
            </div>
            <div className="space-y-2 text-sm">
              <p className="font-medium">Podrá, en tu nombre:</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Ver los proyectos y conversaciones que tú puedes ver.</li>
                <li>Crear conversaciones, y crear, cambiar o borrar nodos de un canvas.</li>
                <li>Generar texto, imágenes, video, voz y música, lo que gasta créditos del cliente.</li>
              </ul>
            </div>
            <form method="POST" action="/api/oauth/authorize" className="flex gap-3">
              {FIELDS.map((k) => (get(k) ? <input key={k} type="hidden" name={k} value={get(k)!} /> : null))}
              <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1">Cancelar</Button>
              <Button type="submit" name="decision" value="allow" className="flex-1">Permitir</Button>
            </form>
            <p className="text-xs text-muted-foreground">Puedes quitar el acceso cuando quieras en Conectar con Claude, en el menú de tu cuenta.</p>
          </>
        )}
      </div>
    </main>
  );
}
