"use client";

import { useEffect, useState } from "react";

export type PingState = "checking" | "online" | "error" | "offline";

export interface PingResult {
  status: PingState;
  /** Shown as the dot's tooltip. */
  detail: string;
}

export interface StatusResponse {
  status?: "online" | "error" | "offline";
  code?: number;
  ms?: number;
  reason?: string;
  error?: string;
}

/** "Online · HTTP 200 · 34 ms", "Error · HTTP 503", "Offline · connection refused". */
export function describeStatus(res: StatusResponse): PingResult {
  if (res.status === "online") {
    const parts = ["Online", res.code ? `HTTP ${res.code}` : "", res.ms !== undefined ? `${res.ms} ms` : ""];
    return { status: "online", detail: parts.filter(Boolean).join(" · ") };
  }
  if (res.status === "error") return { status: "error", detail: `Error · HTTP ${res.code ?? "?"}` };
  if (res.status === "offline") return { status: "offline", detail: `Offline · ${res.reason ?? "no response"}` };
  return { status: "offline", detail: `Couldn't check · ${res.error ?? "unknown error"}` };
}

const CHECKING: PingResult = { status: "checking", detail: "Checking…" };

/**
 * Asks the server whether the app is up, every `intervalSec` while the tab is
 * visible. Viewers get the ping URL saved on page/widgetId; the server only
 * uses `url` for layout editors previewing unsaved changes.
 */
export function usePing(
  url: string | undefined,
  intervalSec: number,
  page: string,
  widgetId?: string
): PingResult | null {
  // Results are tagged with the url they're for, so a new url reads as
  // "checking" until its first answer, without resetting state in the effect.
  const [result, setResult] = useState<{ url: string; value: PingResult } | null>(null);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    let ctrl: AbortController | null = null;

    async function check() {
      if (document.visibilityState === "hidden") return;
      ctrl?.abort();
      const mine = new AbortController();
      ctrl = mine;
      try {
        const res = await fetch("/api/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page, widgetId, url }),
          cache: "no-store",
          signal: mine.signal,
        });
        const json = (await res.json()) as StatusResponse;
        const value = describeStatus(res.ok ? json : { error: json.error ?? `HTTP ${res.status}` });
        if (alive) setResult({ url: url!, value });
      } catch (err) {
        if (alive && (err as Error).name !== "AbortError") {
          setResult({ url: url!, value: { status: "offline", detail: "Couldn't reach Appetizer" } });
        }
      }
    }

    check();
    const id = setInterval(check, Math.max(intervalSec, 10) * 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
      ctrl?.abort();
    };
  }, [url, intervalSec, page, widgetId]);

  if (!url) return null;
  return result?.url === url ? result.value : CHECKING;
}
