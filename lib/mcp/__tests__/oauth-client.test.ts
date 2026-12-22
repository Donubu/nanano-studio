import { createHash } from "crypto";
import { describe, expect, it } from "vitest";
import { createClientId, isAllowedRedirect, parseRegistration, readClientId, redirectMatches, verifyPkce } from "../oauth-client";

const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

describe("clientes OAuth", () => {
  it("lee el client_id que firmó y rechaza uno alterado o con otra clave", () => {
    const client = { name: "Claude", redirectUris: [CLAUDE] };
    const id = createClientId(client, "s1");
    expect(readClientId(id, "s1")).toEqual(client);
    expect(readClientId(id, "s2")).toBeNull();
    const forged = Buffer.from(JSON.stringify({ n: "Claude", r: ["https://evil.example"] })).toString("base64url");
    expect(readClientId(`ps1.${forged}.${id.split(".")[2]}`, "s1")).toBeNull();
    expect(readClientId("", "s1")).toBeNull();
  });

  it("solo permite volver a Claude o a una app local", () => {
    expect(isAllowedRedirect(CLAUDE, "")).toBe(true);
    expect(isAllowedRedirect("http://localhost:4123/callback", "")).toBe(true);
    expect(isAllowedRedirect("http://127.0.0.1/callback", "")).toBe(true);
    for (const bad of ["https://evil.example/cb", "http://claude.ai/cb", "https://claude.ai.evil.example/cb", "https://claude.ai@evil.example/cb", "https://claude.ai:8443/cb", "javascript:alert(1)", "https://localhost/cb", "no-url"]) {
      expect(isAllowedRedirect(bad, "")).toBe(false);
    }
    expect(isAllowedRedirect("https://otra.app/cb", "otra.app")).toBe(true);
  });

  it("ignora el puerto solo en loopback", () => {
    expect(redirectMatches("http://localhost/callback", "http://localhost:51000/callback")).toBe(true);
    expect(redirectMatches("http://localhost/callback", "http://localhost:51000/otro")).toBe(false);
    expect(redirectMatches("http://localhost/callback", "http://127.0.0.1:51000/callback")).toBe(false);
    expect(redirectMatches(CLAUDE, `${CLAUDE}?x=1`)).toBe(false);
  });

  it("valida el registro y limpia el nombre", () => {
    expect(parseRegistration({ redirect_uris: [CLAUDE], client_name: "Claude\n<b>" })).toEqual({ client: { name: "Claudeb", redirectUris: [CLAUDE] } });
    expect(parseRegistration(null)).toHaveProperty("error");
    expect(parseRegistration({ redirect_uris: [CLAUDE, "https://evil.example"] })).toHaveProperty("error", "invalid_redirect_uri");
  });

  it("verifica PKCE S256", () => {
    const verifier = "a".repeat(43);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    expect(verifyPkce(verifier, challenge)).toBe(true);
    expect(verifyPkce("b".repeat(43), challenge)).toBe(false);
    expect(verifyPkce("corto", challenge)).toBe(false);
  });
});
