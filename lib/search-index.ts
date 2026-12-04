import type { AppWidgetConfig } from "@/types/app-widget";
import { userCanAccess } from "@/lib/auth/permissions";
import { DATA_DIR, filterWidgets, readIndex, readLayout } from "@/lib/data/layouts";
import type { SearchApp } from "@/lib/search";

/**
 * Every app with a URL on the pages and widgets this viewer can see, in page
 * order. The same app placed twice (carousel copies) is listed once.
 */
export function searchableApps(
  userPerms: Set<string>,
  seesAll: boolean,
  dataDir: string = DATA_DIR
): SearchApp[] {
  const index = readIndex(dataDir);
  const apps: SearchApp[] = [];
  const seen = new Set<string>();

  for (const page of index?.pages ?? []) {
    if (!userCanAccess(page.permissions, userPerms, seesAll)) continue;
    const layout = readLayout(page.name, dataDir);
    if (!layout) continue;

    for (const w of filterWidgets(layout.widgets ?? [], userPerms, seesAll)) {
      if (w.type !== "app") continue;
      const cfg = w.config as AppWidgetConfig;
      const url = (cfg.url ?? "").trim();
      const title = (cfg.title ?? "").trim();
      if (!url || !title) continue;
      const key = `${title.toLowerCase()}|${url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      apps.push({
        title,
        ...(cfg.subtitle ? { subtitle: cfg.subtitle } : {}),
        url,
        ...(cfg.logoUrl && cfg.logoView !== "none" ? { logoUrl: cfg.logoUrl } : {}),
        page: page.name,
        pageLabel: page.label,
      });
    }
  }
  return apps;
}
