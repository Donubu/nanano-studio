import { describe, expect, it } from "vitest";
import { describeOpenRouterPricing, estimateOpenRouterVideoCost, resolveOpenRouterDimensions } from "../openrouter-video-caps";
import { translateRefMentions, validateOpenRouterVideoConfig } from "../openrouter-video";

describe("video por OpenRouter", () => {
  it("cobra Seedance por token, con tarifa según resolución", () => {
    // Precios oficiales publicados: US$0,253, 0,622 y 1,011 por segundo en 16:9.
    expect(estimateOpenRouterVideoCost("bytedance/seedance-2.6", "720p", "16:9", 1)).toBeCloseTo(0.253, 3);
    expect(estimateOpenRouterVideoCost("bytedance/seedance-2.6", "1080p", "16:9", 1)).toBeCloseTo(0.622, 3);
    expect(estimateOpenRouterVideoCost("bytedance/seedance-2.6", "4K", "16:9", 1)).toBeCloseTo(1.011, 3);
    expect(estimateOpenRouterVideoCost("bytedance/seedance-2.5", "720p", "16:9", 5)).toBeCloseTo(1.156, 3);
  });

  it("cobra HappyWan por segundo, sin depender de la proporción", () => {
    expect(estimateOpenRouterVideoCost("alibaba/happywan", "720p", "1:1", 10)).toBe(1);
    expect(estimateOpenRouterVideoCost("alibaba/happywan-prime", "4K", "9:16", 2)).toBe(1.02);
    expect(resolveOpenRouterDimensions("alibaba/happywan", "720p", "16:9")).toBeNull();
  });

  it("valida duración y resolución de cada modelo", () => {
    const base = { duration: 45, aspectRatio: "16:9", resolution: "720p" } as const;
    expect(validateOpenRouterVideoConfig(base, "alibaba/happywan")).toBeNull();
    expect(validateOpenRouterVideoConfig(base, "bytedance/seedance-2.6")).toContain("30");
    expect(validateOpenRouterVideoConfig({ ...base, resolution: "4K" }, "alibaba/happywan")).toContain("Resolución");
    expect(validateOpenRouterVideoConfig({ ...base, resolution: "4K" }, "alibaba/happywan-prime")).toBeNull();
  });

  it("traduce @refN al marcador de cada modelo", () => {
    expect(translateRefMentions("@ref1 abraza a @ref2 y @ref3", 2, "bytedance/seedance-2.6")).toBe("@Image1 abraza a @Image2 y @ref3");
    expect(translateRefMentions("@ref1 abraza a @ref2", 2, "alibaba/happywan-prime")).toBe("Image 1 abraza a Image 2");
  });

  it("describe el precio en 16:9", () => {
    expect(describeOpenRouterPricing("alibaba/happywan")).toBe("480p US$0,05/s · 720p US$0,10/s · 1080p US$0,20/s");
  });
});
