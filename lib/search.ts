/**
 * Search bar: finds apps on every page the viewer can see, and falls back to
 * a web search. Shared by the server (building the list) and the browser
 * (ranking and opening results).
 */

export type SearchEngineId = "duckduckgo" | "google" | "bing" | "brave" | "startpage" | "custom" | "none";

export interface SearchSettings {
  engine: SearchEngineId;
  /** Used when engine is "custom": an http(s) URL with %s where the query goes. */
  customUrl: string;
}

export const DEFAULT_SEARCH_SETTINGS: SearchSettings = { engine: "duckduckgo", customUrl: "" };

export const SEARCH_ENGINES: { id: SearchEngineId; label: string; url: string }[] = [
  { id: "duckduckgo", label: "DuckDuckGo", url: "https://duckduckgo.com/?q=%s" },
  { id: "google", label: "Google", url: "https://www.google.com/search?q=%s" },
  { id: "bing", label: "Bing", url: "https://www.bing.com/search?q=%s" },
  { id: "brave", label: "Brave Search", url: "https://search.brave.com/search?q=%s" },
  { id: "startpage", label: "Startpage", url: "https://www.startpage.com/do/search?q=%s" },
  { id: "custom", label: "Custom URL", url: "" },
  { id: "none", label: "Off (apps only)", url: "" },
];

const ENGINE_IDS = new Set<string>(SEARCH_ENGINES.map((e) => e.id));

/** A custom engine URL must be http(s) and contain %s. */
export function isValidSearchTemplate(template: string): boolean {
  if (!template.includes("%s")) return false;
  try {
    const u = new URL(template.replace(/%s/g, "test"));
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function parseSearchSettings(raw: unknown): SearchSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SEARCH_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const engine = typeof obj.engine === "string" && ENGINE_IDS.has(obj.engine)
    ? (obj.engine as SearchEngineId)
    : DEFAULT_SEARCH_SETTINGS.engine;
  const customUrl = typeof obj.customUrl === "string" ? obj.customUrl.trim() : "";
  // A custom engine without a usable URL falls back to the default.
  if (engine === "custom" && !isValidSearchTemplate(customUrl)) {
    return { ...DEFAULT_SEARCH_SETTINGS, customUrl };
  }
  return { engine, customUrl };
}

/** What the browser needs: the engine's name and URL template, or null when web search is off. */
export interface WebSearch {
  label: string;
  template: string;
}

export function webSearchFor(settings: SearchSettings): WebSearch | null {
  if (settings.engine === "none") return null;
  if (settings.engine === "custom") {
    return isValidSearchTemplate(settings.customUrl) ? { label: "the web", template: settings.customUrl } : null;
  }
  const engine = SEARCH_ENGINES.find((e) => e.id === settings.engine);
  return engine ? { label: engine.label, template: engine.url } : null;
}

export function buildSearchUrl(template: string, query: string): string {
  return template.replace(/%s/g, encodeURIComponent(query));
}

export interface SearchApp {
  title: string;
  subtitle?: string;
  url: string;
  logoUrl?: string;
  /** Page the app is on. */
  page: string;
  pageLabel: string;
}

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/**
 * Score how well an app matches every word of the query; 0 = no match.
 * Title matches beat subtitle, page and address matches; a title that starts
 * with the query beats one that only contains it.
 */
export function scoreApp(app: SearchApp, query: string): number {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  const title = app.title.toLowerCase();
  const fields = [title, (app.subtitle ?? "").toLowerCase(), app.pageLabel.toLowerCase(), host(app.url).toLowerCase()];

  let score = 0;
  for (const word of words) {
    if (title.startsWith(word)) score += 100;
    else if (title.split(/[\s\-_.]+/).some((part) => part.startsWith(word))) score += 60;
    else if (title.includes(word)) score += 40;
    else if (fields.slice(1).some((f) => f.includes(word))) score += 10;
    else return 0;
  }
  return score;
}

export function rankApps(apps: readonly SearchApp[], query: string, limit = 8): SearchApp[] {
  return apps
    .map((app, i) => ({ app, i, score: scoreApp(app, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((r) => r.app);
}

/** True when a key press came from somewhere the user is typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== "string") return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  return el.isContentEditable === true || !!el.closest?.('[contenteditable=""],[contenteditable="true"]');
}
