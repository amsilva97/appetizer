// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { checkStatus, isCheckableUrl, StatusCache, type StatusResult } from "./check";

let server: http.Server;
let base = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/ok") { res.writeHead(200); res.end("hello"); return; }
    if (req.url === "/login") { res.writeHead(401); res.end(); return; }
    if (req.url === "/broken") { res.writeHead(503); res.end(); return; }
    if (req.url === "/no-head") { res.writeHead(req.method === "HEAD" ? 405 : 200); res.end(); return; }
    if (req.url === "/slow") { setTimeout(() => { res.writeHead(200); res.end(); }, 1000); return; }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("checkStatus", () => {
  test("a 2xx answer is online, with code and timing", async () => {
    const r = await checkStatus(`${base}/ok`);
    expect(r.status).toBe("online");
    expect(r.code).toBe(200);
    expect(typeof r.ms).toBe("number");
  });

  test("a 4xx answer still means the app is up", async () => {
    expect(await checkStatus(`${base}/login`)).toMatchObject({ status: "online", code: 401 });
  });

  test("a 5xx answer is an error", async () => {
    expect(await checkStatus(`${base}/broken`)).toMatchObject({ status: "error", code: 503 });
  });

  test("retries with GET when HEAD isn't allowed", async () => {
    expect(await checkStatus(`${base}/no-head`)).toMatchObject({ status: "online", code: 200 });
  });

  test("a refused connection is offline", async () => {
    const closed = http.createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((r) => closed.close(() => r()));
    expect(await checkStatus(`http://127.0.0.1:${port}/`)).toEqual({ status: "offline", reason: "connection refused" });
  });

  test("no answer in time is offline", async () => {
    expect(await checkStatus(`${base}/slow`, 100)).toEqual({ status: "offline", reason: "timed out" });
  });
});

describe("isCheckableUrl", () => {
  test("only http and https", () => {
    expect(isCheckableUrl("https://example.com")).toBe(true);
    expect(isCheckableUrl("http://10.0.0.5:8080/x")).toBe(true);
    expect(isCheckableUrl("file:///etc/passwd")).toBe(false);
    expect(isCheckableUrl("not a url")).toBe(false);
  });
});

describe("StatusCache", () => {
  const ONLINE: StatusResult = { status: "online", code: 200, ms: 1 };

  test("reuses a result within the TTL and checks again after", async () => {
    const check = vi.fn(async () => ONLINE);
    const cache = new StatusCache(10_000, check);
    await cache.get("http://a", 0);
    await cache.get("http://a", 9_999);
    expect(check).toHaveBeenCalledTimes(1);
    await cache.get("http://a", 10_000);
    expect(check).toHaveBeenCalledTimes(2);
  });

  test("concurrent requests share one check", async () => {
    let release!: (r: StatusResult) => void;
    const check = vi.fn(() => new Promise<StatusResult>((r) => { release = r; }));
    const cache = new StatusCache(10_000, check);
    const a = cache.get("http://a", 0);
    const b = cache.get("http://a", 0);
    release(ONLINE);
    expect(await a).toBe(ONLINE);
    expect(await b).toBe(ONLINE);
    expect(check).toHaveBeenCalledTimes(1);
  });

  test("a failed check doesn't block later ones", async () => {
    const check = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(ONLINE);
    const cache = new StatusCache(10_000, check);
    await expect(cache.get("http://a", 0)).rejects.toThrow("boom");
    expect(await cache.get("http://a", 0)).toBe(ONLINE);
  });

  test("keeps at most maxEntries results", async () => {
    const check = vi.fn(async () => ONLINE);
    const cache = new StatusCache(10_000, check, 2);
    await cache.get("http://a", 0);
    await cache.get("http://b", 0);
    await cache.get("http://c", 0);
    await cache.get("http://a", 0);
    expect(check).toHaveBeenCalledTimes(4);
  });
});
