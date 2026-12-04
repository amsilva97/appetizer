import { describe, expect, test, vi } from "vitest";
import { ICON_CDN, iconQueryFromTitle, parseIconIndex, searchIcons } from "./icons";

describe("parseIconIndex", () => {
  test("one entry per icon, SVG preferred over PNG", () => {
    const icons = parseIconIndex({
      png: ["sonarr.png", "only-png.png"],
      svg: ["sonarr.svg", "radarr.svg"],
      webp: ["sonarr.webp"],
    });
    expect(icons).toEqual([
      { name: "only-png", url: `${ICON_CDN}/png/only-png.png` },
      { name: "radarr", url: `${ICON_CDN}/svg/radarr.svg` },
      { name: "sonarr", url: `${ICON_CDN}/svg/sonarr.svg` },
    ]);
  });

  test("skips junk", () => {
    expect(parseIconIndex(null)).toEqual([]);
    expect(parseIconIndex({ svg: [42, "../evil.svg", "ok.png", "fine.svg"] })).toEqual([
      { name: "fine", url: `${ICON_CDN}/svg/fine.svg` },
    ]);
  });
});

describe("searchIcons", () => {
  const icons = ["jellyfin", "jellyseerr", "jellyfin-vue", "home-assistant", "assistant"].map((name) => ({ name, url: name }));

  test("exact, then prefix (shortest first), then contains", () => {
    expect(searchIcons(icons, "jellyfin").map((i) => i.name)).toEqual(["jellyfin", "jellyfin-vue"]);
    expect(searchIcons(icons, "jelly").map((i) => i.name)).toEqual(["jellyfin", "jellyseerr", "jellyfin-vue"]);
    expect(searchIcons(icons, "assistant").map((i) => i.name)).toEqual(["assistant", "home-assistant"]);
  });

  test("spaces match dashes, case is ignored, empty finds nothing", () => {
    expect(searchIcons(icons, "Home Assistant").map((i) => i.name)).toEqual(["home-assistant"]);
    expect(searchIcons(icons, "  ")).toEqual([]);
  });
});

test("iconQueryFromTitle", () => {
  expect(iconQueryFromTitle("Home Assistant")).toBe("home-assistant");
  expect(iconQueryFromTitle("  qBittorrent! ")).toBe("qbittorrent");
});

describe("loadIconIndex", () => {
  test("loads once, and retries after a failure", async () => {
    vi.resetModules();
    const { loadIconIndex } = await import("./icons");
    const fetcher = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ok: true, json: async () => ({ svg: ["a.svg"] }) });
    await expect(loadIconIndex(fetcher as unknown as typeof fetch)).rejects.toThrow("offline");
    expect(await loadIconIndex(fetcher as unknown as typeof fetch)).toHaveLength(1);
    await loadIconIndex(fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
