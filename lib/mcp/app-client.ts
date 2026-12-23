// Llamadas del MCP a la propia API de Puerto Studio, como el usuario dueño del
// token. Pasan por las rutas de siempre (HTTP a localhost, con una sesión de
// pocos minutos), así permisos, cuotas, costos e historial son los mismos que
// usando la app.

import { encode } from "next-auth/jwt";
import { CREDIT_ERROR_CODE, checkClientCreditQuota, getClientIdForConversation } from "@/lib/client-credits";
import { readHttpError } from "@/components/canvas/lib/execution-core";
import { oauthSecret, type McpUser } from "./oauth";

const SESSION_TTL_S = 10 * 60;
// El nombre depende de si la app corre en http o https; se mandan los dos.
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

function localOrigin(): string {
  return `http://127.0.0.1:${process.env.PORT || "3000"}`;
}

async function sessionCookie(user: McpUser): Promise<string> {
  const token = {
    sub: String(user.id),
    name: user.name,
    email: user.email,
    picture: user.image,
    id: user.id,
    role: user.role,
    canCreateProjects: user.canCreateProjects,
    hasPersonalSpace: user.hasPersonalSpace,
    blocked: false,
    lastChecked: Date.now(),
  };
  const parts = await Promise.all(
    SESSION_COOKIES.map(async (name) => `${name}=${await encode({ token, secret: oauthSecret(), salt: name, maxAge: SESSION_TTL_S })}`),
  );
  return parts.join("; ");
}

export class AppError extends Error {}

/** Borrar un proyecto o un cliente no se permite por MCP, ni a administradores. */
export function isForbiddenRequest(method: string | undefined, path: string): boolean {
  return method?.toUpperCase() === "DELETE" && /^\/api\/(production\/)?(projects|clients)\/[^/?]+\/?(\?|$)/.test(path);
}

export class AppClient {
  constructor(readonly user: McpUser) {}

  async request(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
    if (isForbiddenRequest(init.method, path)) throw new AppError("Los proyectos y clientes no se pueden borrar desde el conector.");
    const res = await fetch(`${localOrigin()}${path}`, {
      ...init,
      headers: { ...init.headers, cookie: await sessionCookie(this.user) },
      redirect: "manual",
      cache: "no-store",
    });
    // El middleware responde con un redirect a /login si no acepta la sesión.
    if (res.status >= 300 && res.status < 400) throw new AppError("Puerto Studio no aceptó la sesión del conector.");
    return res;
  }

  async json<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await this.request(path, {
      method: init.method ?? "GET",
      headers: { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!res.ok) throw new AppError((await readHttpError(res)).detail);
    return (await res.json()) as T;
  }

  /**
   * POST a un endpoint de generación. La ruta de Nano Banana no revisa la
   * cuota mensual del cliente (las de Imagen y video sí), así que se revisa acá.
   */
  async generate(conversationId: number, path: string, body: string): Promise<Response> {
    if (path.endsWith("/messages/stream")) {
      const type = (JSON.parse(body) as { generation_type_override?: string }).generation_type_override;
      const clientId = type === "image" ? await getClientIdForConversation(conversationId) : null;
      if (clientId) {
        const quota = await checkClientCreditQuota({ clientId, userId: this.user.id, isAdmin: this.user.isAdmin, type: "image" });
        if (!quota.ok) return Response.json({ error: quota.message, code: CREDIT_ERROR_CODE }, { status: 429 });
      }
    }
    return this.request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  }
}
