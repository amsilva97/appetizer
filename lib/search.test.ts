import { describe, expect, test } from "vitest";
import {
  buildSearchUrl,
  isTypingTarget,
  isValidSearchTemplate,
  parseSearchSettings,
  rankApps,
  webSearchFor,
  type SearchApp,
} from "./search";

const app = (title: string, extra: Partial<SearchApp> = {}): SearchApp => ({
  title, url: `https://${title.toLowerCase().replace(/\s+/g, "")}.example.com`, page: "home", pageLabel: "Home", ...extra,
});

describe("rankApps", () => {
  const apps = [app("Radarr"), app("Sonarr"), app("Jellyseerr", { subtitle: "Requests" }), app("Jellyfin"), app("Home Assistant", { pageLabel: "Smart" })];

  test("title prefix beats contains", () => {
    expect(rankApps(apps, "arr").map((a) => a.title)).toEqual(["Radarr", "Sonarr"]);
    expect(rankApps(apps, "jelly").map((a) => a.title)).toEqual(["Jellyseerr", "Jellyfin"]);
  });

  test("matches word starts inside the title", () => {
    expect(rankApps(apps, "assist")[0].title).toBe("Home Assistant");
  });

  test("falls back to subtitle, page label and host", () => {
    expect(rankApps(apps, "requests").map((a) => a.title)).toEqual(["Jellyseerr"]);
    expect(rankApps(apps, "smart").map((a) => a.title)).toEqual(["Home Assistant"]);
    expect(rankApps(apps, "sonarr.example").map((a) => a.title)).toEqual(["Sonarr"]);
  });

  test("every word has to match", () => {
    expect(rankApps(apps, "jelly fin").map((a) => a.title)).toEqual(["Jellyfin"]);
    expect(rankApps(apps, "jelly zzz")).toEqual([]);
  });

  test("ignores case and limits results", () => {
    expect(rankApps(apps, "RADARR")).toHaveLength(1);
    expect(rankApps(apps, "r", 2)).toHaveLength(2);
    expect(rankApps(apps, "   ")).toEqual([]);
  });
});

describe("search settings", () => {
  test("defaults to DuckDuckGo", () => {
    expect(parseSearchSettings(undefined)).toEqual({ engine: "duckduckgo", customUrl: "" });
    expect(parseSearchSettings({ engine: "altavista" }).engine).toBe("duckduckgo");
  });

  test("keeps a valid custom engine, drops an invalid one", () => {
    expect(parseSearchSettings({ engine: "custom", customUrl: "https://s.lan/?q=%s" })).toEqual({ engine: "custom", customUrl: "https://s.lan/?q=%s" });
    expect(parseSearchSettings({ engine: "custom", customUrl: "https://s.lan/" }).engine).toBe("duckduckgo");
  });

  test("validates custom templates", () => {
    expect(isValidSearchTemplate("https://searx.lan/search?q=%s")).toBe(true);
    expect(isValidSearchTemplate("javascript:alert(%s)")).toBe(false);
    expect(isValidSearchTemplate("https://x.com/")).toBe(false);
  });

  test("webSearchFor gives the engine, or null when off", () => {
    expect(webSearchFor({ engine: "google", customUrl: "" })).toEqual({ label: "Google", template: "https://www.google.com/search?q=%s" });
    expect(webSearchFor({ engine: "none", customUrl: "" })).toBeNull();
    expect(webSearchFor({ engine: "custom", customUrl: "https://s.lan/?q=%s" })?.template).toBe("https://s.lan/?q=%s");
  });

  test("buildSearchUrl encodes the query", () => {
    expect(buildSearchUrl("https://duckduckgo.com/?q=%s", "a&b c")).toBe("https://duckduckgo.com/?q=a%26b%20c");
  });
});

describe("isTypingTarget", () => {
  test("inputs and editable elements count, the page doesn't", () => {
    expect(isTypingTarget(document.createElement("input"))).toBe(true);
    expect(isTypingTarget(document.createElement("textarea"))).toBe(true);
    const div = document.createElement("div");
    div.setAttribute("contenteditable", "true");
    document.body.appendChild(div);
    expect(isTypingTarget(div)).toBe(true);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
