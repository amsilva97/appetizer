// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Viewer } from "@/lib/auth/viewer";

const viewer = vi.fn<() => Promise<Viewer>>();
const findSavedApp = vi.fn();
const check = vi.fn();
let forceLogin = false;

vi.mock("@/lib/auth/viewer", () => ({
  getViewer: () => viewer(),
  can: (v: Viewer, c: string) => v.capabilities.has(c as never),
  seesAllPages: () => false,
}));
vi.mock("@/lib/auth/settings", () => ({ readSettings: () => ({ forceLogin }) }));
vi.mock("@/lib/feed/resolve", async (orig) => ({
  ...(await orig<typeof import("@/lib/feed/resolve")>()),
  findSavedApp: (...a: unknown[]) => findSavedApp(...a),
}));
vi.mock("@/lib/status/check", async (orig) => {
  const real = await orig<typeof import("@/lib/status/check")>();
  return { ...real, StatusCache: class { get(url: string) { return check(url); } } };
});

const { POST } = await import("./route");

const base: Viewer = {
  loggedIn: true, username: "x", isAdmin: false, isAdminAccount: false, ipAllowed: true,
  clientIp: null, permissions: new Set(), capabilities: new Set(),
};
const EDITOR: Viewer = { ...base, capabilities: new Set(["pages:update"] as never[]) };
const GUEST: Viewer = { ...base, loggedIn: false };

const post = (body: unknown) =>
  POST(new Request("http://x/api/status", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  viewer.mockReset(); findSavedApp.mockReset(); check.mockReset();
  check.mockResolvedValue({ status: "online", code: 200, ms: 5 });
  forceLogin = false;
});

describe("POST /api/status", () => {
  test("checks the ping URL saved on the widget", async () => {
    viewer.mockResolvedValue(base);
    findSavedApp.mockReturnValue({ ping: true, url: "http://app", pingUrl: "http://app/health" });
    const res = await post({ page: "home", widgetId: "w1" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "online", code: 200, ms: 5 });
    expect(check).toHaveBeenCalledWith("http://app/health");
  });

  test("falls back to the app URL when no ping URL is set", async () => {
    viewer.mockResolvedValue(base);
    findSavedApp.mockReturnValue({ ping: true, url: "http://app", pingUrl: "" });
    await post({ page: "home", widgetId: "w1" });
    expect(check).toHaveBeenCalledWith("http://app");
  });

  test("ignores a URL sent by a viewer who can't edit", async () => {
    viewer.mockResolvedValue(base);
    findSavedApp.mockReturnValue({ ping: true, url: "http://saved" });
    await post({ page: "home", widgetId: "w1", url: "http://169.254.169.254/" });
    expect(check).toHaveBeenCalledWith("http://saved");
  });

  test("layout editors can check an unsaved URL", async () => {
    viewer.mockResolvedValue(EDITOR);
    await post({ url: "http://draft" });
    expect(check).toHaveBeenCalledWith("http://draft");
  });

  test("404 for a hidden or missing widget, or one with the dot off", async () => {
    viewer.mockResolvedValue(base);
    findSavedApp.mockReturnValue(null);
    expect((await post({ page: "home", widgetId: "nope" })).status).toBe(404);
    findSavedApp.mockReturnValue({ ping: false, url: "http://app" });
    expect((await post({ page: "home", widgetId: "w1" })).status).toBe(404);
    expect(check).not.toHaveBeenCalled();
  });

  test("refuses URLs that aren't http(s)", async () => {
    viewer.mockResolvedValue(EDITOR);
    expect((await post({ url: "file:///etc/passwd" })).status).toBe(400);
    expect(check).not.toHaveBeenCalled();
  });

  test("guests can check when Force Login is off, not when it's on", async () => {
    viewer.mockResolvedValue(GUEST);
    findSavedApp.mockReturnValue({ ping: true, url: "http://app" });
    expect((await post({ page: "home", widgetId: "w1" })).status).toBe(200);
    forceLogin = true;
    expect((await post({ page: "home", widgetId: "w1" })).status).toBe(401);
  });

  test("400 without a widget reference", async () => {
    viewer.mockResolvedValue(base);
    expect((await post({})).status).toBe(400);
  });
});
