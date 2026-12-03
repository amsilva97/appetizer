/**
 * Icon library for app logos: the dashboard-icons set
 * (github.com/homarr-labs/dashboard-icons, ~4,800 self-hosted app icons),
 * served by the jsDelivr CDN. The picker searches the set's index and stores
 * the chosen icon's CDN URL as the widget's logo URL.
 */

export const ICON_CDN = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons";
export const ICON_INDEX_URL = `${ICON_CDN}/tree.json`;
export const ICON_LIBRARY_URL = "https://github.com/homarr-labs/dashboard-icons";

export interface IconEntry {
  name: string;
  url: string;
}

/**
 * Turn the set's tree.json ({ svg: ["sonarr.svg", ...], png: [...], webp: [...] })
 * into one entry per icon, preferring SVG, then PNG.
 */
export function parseIconIndex(raw: unknown): IconEntry[] {
  if (!raw || typeof raw !== "object") return [];
  const tree = raw as Record<string, unknown>;
  const byName = new Map<string, string>();

  for (const format of ["png", "svg"] as const) {
    const files = Array.isArray(tree[format]) ? (tree[format] as unknown[]) : [];
    for (const file of files) {
      if (typeof file !== "string" || !file.endsWith(`.${format}`)) continue;
      const name = file.slice(0, -(format.length + 1));
      if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) continue;
      // SVG runs second, so it replaces a PNG of the same name.
      byName.set(name, `${ICON_CDN}/${format}/${encodeURIComponent(name)}.${format}`);
    }
  }
  return [...byName.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, url]) => ({ name, url }));
}

/** Icons whose name matches the query: exact first, then prefix, then contains. */
export function searchIcons(icons: readonly IconEntry[], query: string, limit = 60): IconEntry[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, "-");
  if (!q) return [];
  const rank = (name: string) => (name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : -1);
  return icons
    .map((icon) => ({ icon, r: rank(icon.name.toLowerCase()) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.icon.name.length - b.icon.name.length || a.icon.name.localeCompare(b.icon.name))
    .slice(0, limit)
    .map((x) => x.icon);
}

/** Lower-case, dash-joined guess at an app's icon name from its title: "Home Assistant" → "home-assistant". */
export function iconQueryFromTitle(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

let indexPromise: Promise<IconEntry[]> | null = null;

/** Load the icon index once per page load. A failed load is retried next time. */
export function loadIconIndex(fetcher: typeof fetch = fetch): Promise<IconEntry[]> {
  if (!indexPromise) {
    indexPromise = fetcher(ICON_INDEX_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(parseIconIndex)
      .catch((err: unknown) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}
