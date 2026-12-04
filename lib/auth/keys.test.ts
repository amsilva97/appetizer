// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createCipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addKey, deleteKey, parseLegacyKeys, readKeys, writeKeys } from "./keys";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "appetizer-keys-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const keyFile = () => readFileSync(join(dir, ".key"), "utf-8").trim();
const storeFile = () => readFileSync(join(dir, "keys.enc"), "utf-8");

describe("encrypted key store", () => {
  test("starts empty with no files", () => {
    expect(readKeys(dir)).toEqual({});
    expect(existsSync(join(dir, ".key"))).toBe(false);
  });

  test("round-trips keys and never writes the values in the clear", () => {
    writeKeys({ SONARR_KEY: "s3cret-value", RADARR_KEY: "other" }, dir);
    expect(readKeys(dir)).toEqual({ SONARR_KEY: "s3cret-value", RADARR_KEY: "other" });
    expect(keyFile()).toMatch(/^[0-9a-f]{64}$/);
    expect(storeFile()).not.toContain("s3cret-value");
    expect(storeFile()).not.toContain("SONARR_KEY");
  });

  test("adds and deletes keys, keeping the same encryption key", () => {
    addKey("A", "1", dir);
    const master = keyFile();
    addKey("B", "2", dir);
    deleteKey("A", dir);
    expect(readKeys(dir)).toEqual({ B: "2" });
    expect(keyFile()).toBe(master);
  });

  test("rejects a store that was tampered with", () => {
    writeKeys({ A: "1" }, dir);
    const store = JSON.parse(storeFile());
    const bytes = Buffer.from(store.data, "base64");
    bytes[0] ^= 0xff;
    writeFileSync(join(dir, "keys.enc"), JSON.stringify({ ...store, data: bytes.toString("base64") }));
    expect(() => readKeys(dir)).toThrow();
  });

  test("refuses to guess when keys.enc exists without its key", () => {
    writeKeys({ A: "1" }, dir);
    rmSync(join(dir, ".key"));
    expect(() => readKeys(dir)).toThrow(/\.key is missing/);
  });
});

describe("migrating the pre-1.0 plain-text .key", () => {
  test("moves plain-text keys into keys.enc on first read", () => {
    writeFileSync(join(dir, ".key"), "# comment\nSONARR_KEY=abc=def\nRADARR_KEY=xyz\n\nbroken line\n");
    expect(readKeys(dir)).toEqual({ SONARR_KEY: "abc=def", RADARR_KEY: "xyz" });
    expect(keyFile()).toMatch(/^[0-9a-f]{64}$/);
    expect(storeFile()).not.toContain("abc=def");
    expect(existsSync(join(dir, ".key.new"))).toBe(false);
    // Later reads use the encrypted store.
    expect(readKeys(dir)).toEqual({ SONARR_KEY: "abc=def", RADARR_KEY: "xyz" });
  });

  test("migrates before writing, so existing keys survive the first add", () => {
    writeFileSync(join(dir, ".key"), "OLD=1\n");
    addKey("NEW", "2", dir);
    expect(readKeys(dir)).toEqual({ OLD: "1", NEW: "2" });
  });

  test("finishes a migration that stopped after writing keys.enc", () => {
    const master = randomBytes(32);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", master, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify({ A: "from-store" })), cipher.final()]);
    writeFileSync(join(dir, "keys.enc"), JSON.stringify({ v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") }));
    writeFileSync(join(dir, ".key.new"), master.toString("hex"));
    writeFileSync(join(dir, ".key"), "A=from-store\n");

    expect(readKeys(dir)).toEqual({ A: "from-store" });
    expect(keyFile()).toBe(master.toString("hex"));
  });

  test("redoes a migration that stopped before keys.enc was written", () => {
    writeFileSync(join(dir, ".key.new"), randomBytes(32).toString("hex"));
    writeFileSync(join(dir, ".key"), "A=plain\n");
    expect(readKeys(dir)).toEqual({ A: "plain" });
  });

  test("parseLegacyKeys keeps everything after the first =", () => {
    expect(parseLegacyKeys("TOKEN=a=b=c")).toEqual({ TOKEN: "a=b=c" });
  });
});
