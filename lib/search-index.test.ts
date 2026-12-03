// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as yaml from "js-yaml";
import { searchableApps } from "./search-index";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "appetizer-search-"));
  writeFileSync(join(dir, "index.yaml"), yaml.dump({
    active: "home",
    pages: [
      { name: "home", label: "Home", permissions: [] },
      { name: "ops", label: "Ops", permissions: ["infra"] },
    ],
  }));
  writeFileSync(join(dir, "home.yaml"), yaml.dump({
    name: "home",
    widgets: [
      { id: "a", type: "app", x: 0, y: 0, config: { title: "Jellyfin", url: "http://jf", logoUrl: "http://jf/icon.png", logoView: "icon" } },
      { id: "b", type: "app", x: 0, y: 0, config: { title: "Jellyfin", url: "http://jf", logoView: "full" } },
      { id: "c", type: "app", x: 0, y: 0, config: { title: "No link", url: "" } },
      { id: "d", type: "app", x: 0, y: 0, permissions: ["media"], config: { title: "Sonarr", url: "http://sonarr" } },
      { id: "e", type: "menu", x: 0, y: 0, config: { label: "Menu" } },
    ],
  }));
  writeFileSync(join(dir, "ops.yaml"), yaml.dump({
    name: "ops",
    widgets: [{ id: "f", type: "app", x: 0, y: 0, config: { title: "Proxmox", url: "https://pve" } }],
  }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("searchableApps", () => {
  test("lists linked apps the viewer can see, once each", () => {
    expect(searchableApps(new Set(), false, dir)).toEqual([
      { title: "Jellyfin", url: "http://jf", logoUrl: "http://jf/icon.png", page: "home", pageLabel: "Home" },
    ]);
  });

  test("includes widgets and pages unlocked by permissions", () => {
    const titles = searchableApps(new Set(["media", "infra"]), false, dir).map((a) => `${a.title}@${a.page}`);
    expect(titles).toEqual(["Jellyfin@home", "Sonarr@home", "Proxmox@ops"]);
  });

  test("admins see everything", () => {
    expect(searchableApps(new Set(), true, dir)).toHaveLength(3);
  });
});
