import { NextResponse } from "next/server";
import { can, getViewer, seesAllPages } from "@/lib/auth/viewer";
import { readSettings } from "@/lib/auth/settings";
import { findSavedApp, savedPingUrl } from "@/lib/feed/resolve";
import { isCheckableUrl, StatusCache } from "@/lib/status/check";

interface StatusRequest {
  /** Page and widget the online dot belongs to. */
  page?: unknown;
  widgetId?: unknown;
  /** Live ping URL. Honoured only for layout editors, who preview unsaved widgets. */
  url?: unknown;
}

/** Matches the shortest "check every" a widget can set, so extra viewers add no extra checks. */
const CACHE_TTL_MS = 10_000;
const cache = new StatusCache(CACHE_TTL_MS);

/**
 * Checks whether an app is up, from the server: it can see 5xx errors, reach
 * http and LAN addresses an https page can't, and works for visitors outside
 * the network. Viewers (guests included, when Force Login is off) can only
 * check the URL saved on a widget they can see; layout editors can also check
 * a URL they send, to preview unsaved widgets.
 */
export async function POST(request: Request) {
  let body: StatusRequest;
  try {
    body = (await request.json()) as StatusRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const viewer = await getViewer();
  // The proxy doesn't cover /api, so Force Login has to be checked here too.
  if (!viewer.loggedIn && readSettings().forceLogin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let url: string | null = null;
  if (typeof body.url === "string" && body.url.trim() && can(viewer, "pages:update")) {
    url = body.url.trim();
  } else if (typeof body.page === "string" && typeof body.widgetId === "string") {
    url = savedPingUrl(findSavedApp(body.page, body.widgetId, viewer.permissions, seesAllPages(viewer)));
  } else {
    return NextResponse.json({ error: "page and widgetId required" }, { status: 400 });
  }

  if (!url) return NextResponse.json({ error: "Status check not found" }, { status: 404 });
  if (!isCheckableUrl(url)) return NextResponse.json({ error: "Invalid ping URL" }, { status: 400 });

  return NextResponse.json(await cache.get(url));
}
