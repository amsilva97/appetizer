import { NextResponse } from "next/server";
import { getViewer, seesAllPages } from "@/lib/auth/viewer";
import { readSettings } from "@/lib/auth/settings";
import { searchableApps } from "@/lib/search-index";
import { webSearchFor } from "@/lib/search";

/** Apps the search bar can find (only what this viewer may see), plus the web search to fall back to. */
export async function GET() {
  const viewer = await getViewer();
  const settings = readSettings();
  // The proxy doesn't cover /api, so Force Login has to be checked here too.
  if (!viewer.loggedIn && settings.forceLogin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    apps: searchableApps(viewer.permissions, seesAllPages(viewer)),
    webSearch: webSearchFor(settings.search),
  });
}
