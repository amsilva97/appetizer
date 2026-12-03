import http from "node:http";
import https from "node:https";

/**
 * Server-side reachability check for an app's online dot.
 *
 * - online:  the app answered with any status below 500 (401/403 count: the
 *            app is up, it just wants a login)
 * - error:   the app answered with a 5xx
 * - offline: no answer (refused, DNS failure, timeout, TLS handshake failure)
 *
 * Self-signed certificates are accepted: this only asks "is something
 * answering", it never reads or returns the body.
 */

export type StatusState = "online" | "error" | "offline";

export interface StatusResult {
  status: StatusState;
  /** HTTP status code, when the app answered. */
  code?: number;
  /** Round trip in milliseconds, when the app answered. */
  ms?: number;
  /** Why it's offline. */
  reason?: string;
}

export const STATUS_TIMEOUT_MS = 5000;

export function isCheckableUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function request(url: URL, method: "HEAD" | "GET", timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.request(
      url,
      {
        method,
        timeout: timeoutMs,
        rejectUnauthorized: false,
        headers: { "User-Agent": "Appetizer status check", Accept: "*/*" },
      },
      (res) => {
        // Only the status line matters; don't download the body.
        res.destroy();
        resolve(res.statusCode ?? 0);
      }
    );
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    req.end();
  });
}

function reasonFor(err: unknown): string {
  const e = err as NodeJS.ErrnoException;
  if (e?.message === "timed out") return "timed out";
  switch (e?.code) {
    case "ECONNREFUSED": return "connection refused";
    case "ENOTFOUND":
    case "EAI_AGAIN": return "host not found";
    case "EHOSTUNREACH":
    case "ENETUNREACH": return "host unreachable";
    case "ECONNRESET": return "connection reset";
    default: return e?.code ? e.code.toLowerCase() : "no response";
  }
}

export async function checkStatus(rawUrl: string, timeoutMs: number = STATUS_TIMEOUT_MS): Promise<StatusResult> {
  const url = new URL(rawUrl);
  const started = Date.now();
  try {
    let code = await request(url, "HEAD", timeoutMs);
    // Some apps don't implement HEAD; ask again with GET before judging.
    if (code === 405 || code === 501) code = await request(url, "GET", timeoutMs);
    const ms = Date.now() - started;
    return { status: code > 0 && code < 500 ? "online" : "error", code, ms };
  } catch (err) {
    return { status: "offline", reason: reasonFor(err) };
  }
}

/**
 * Remembers recent results per URL so a page open on many screens doesn't
 * multiply the checks. Concurrent requests for the same URL share one check.
 */
export class StatusCache {
  private results = new Map<string, { at: number; result: StatusResult }>();
  private inflight = new Map<string, Promise<StatusResult>>();

  constructor(
    private readonly ttlMs: number,
    private readonly check: (url: string) => Promise<StatusResult> = checkStatus,
    private readonly maxEntries: number = 1000
  ) {}

  async get(url: string, now: number = Date.now()): Promise<StatusResult> {
    const hit = this.results.get(url);
    if (hit && now - hit.at < this.ttlMs) return hit.result;

    const running = this.inflight.get(url);
    if (running) return running;

    const promise = (async () => {
      try {
        const result = await this.check(url);
        this.results.delete(url);
        this.results.set(url, { at: now, result });
        while (this.results.size > this.maxEntries) {
          const oldest = this.results.keys().next().value;
          if (oldest === undefined) break;
          this.results.delete(oldest);
        }
        return result;
      } finally {
        this.inflight.delete(url);
      }
    })();
    this.inflight.set(url, promise);
    return promise;
  }
}
