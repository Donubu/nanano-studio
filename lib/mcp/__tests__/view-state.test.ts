import { describe, expect, it } from "vitest";
import { latestView, openConversationIds, VIEW_TTL_S } from "../view-state";

const tab = (conversation_id: number, active_at: number, seen_at: number) => JSON.stringify({ project_id: 1, conversation_id, node_ids: [], active_at, seen_at });

describe("latestView", () => {
  const now = 10_000_000;
  it("elige la pestaña que se usó último, no la que avisó último", () => {
    expect(latestView({ a: tab(1, now - 5000, now - 5000), b: tab(2, now - 90_000, now) }, now)).toMatchObject({ conversation_id: 1, tab: "a" });
  });
  it("descarta pestañas vencidas y datos rotos", () => {
    expect(latestView({ a: tab(1, now, now - VIEW_TTL_S * 1000 - 1), b: "{" }, now)).toBeNull();
  });
  it("junta las conversaciones de todas las pestañas vigentes", () => {
    const tabs = { a: tab(1, now, now), b: tab(2, 0, now), c: tab(3, now, now - VIEW_TTL_S * 1000 - 1) };
    expect([...openConversationIds(tabs, now)]).toEqual([1, 2]);
  });
});
