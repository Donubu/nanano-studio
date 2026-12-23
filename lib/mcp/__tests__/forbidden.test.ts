import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ default: {} }));
import { isForbiddenRequest } from "../app-client";

describe("isForbiddenRequest", () => {
  it("bloquea borrar proyectos y clientes", () => {
    for (const path of ["/api/projects/4", "/api/projects/4/", "/api/projects/4?x=1", "/api/clients/7", "/api/production/projects/2"]) {
      expect(isForbiddenRequest("DELETE", path)).toBe(true);
      expect(isForbiddenRequest("delete", path)).toBe(true);
    }
  });
  it("deja lo demás", () => {
    expect(isForbiddenRequest("GET", "/api/projects/4")).toBe(false);
    expect(isForbiddenRequest(undefined, "/api/clients/7")).toBe(false);
    expect(isForbiddenRequest("DELETE", "/api/conversations/9")).toBe(false);
    expect(isForbiddenRequest("DELETE", "/api/projects/4/collections/2/items")).toBe(false);
  });
});
