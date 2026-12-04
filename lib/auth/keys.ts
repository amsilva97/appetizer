import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Secret keys (API tokens used in feed headers) are stored encrypted with
 * AES-256-GCM in data/keys.enc. The 32-byte encryption key is in data/.key,
 * generated on first use. Both files are written owner-only (0600).
 *
 * Versions before 1.0 kept the secrets themselves in data/.key as plain
 * NAME=value lines. Reading keys moves those into keys.enc and replaces .key
 * with an encryption key. The plain file stays the source of truth until the
 * last step, so an interrupted migration just runs again.
 */

const DEFAULT_DATA_DIR = join(process.cwd(), "data");
const ALGORITHM = "aes-256-gcm";
const STORE_VERSION = 1;
const MASTER_KEY_RE = /^[0-9a-f]{64}$/;

interface StoreFile {
  v: number;
  iv: string;
  tag: string;
  data: string;
}

function writePrivate(path: string, content: string): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, content, { encoding: "utf-8", mode: 0o600 });
  renameSync(tmp, path);
}

function encrypt(keys: Record<string, string>, masterKey: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, masterKey, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(keys), "utf-8"), cipher.final()]);
  const store: StoreFile = {
    v: STORE_VERSION,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
  return JSON.stringify(store) + "\n";
}

function decrypt(content: string, masterKey: Buffer): Record<string, string> {
  const store = JSON.parse(content) as StoreFile;
  if (store.v !== STORE_VERSION) throw new Error(`Unsupported keys.enc version ${store.v}`);
  const decipher = createDecipheriv(ALGORITHM, masterKey, Buffer.from(store.iv, "base64"));
  decipher.setAuthTag(Buffer.from(store.tag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(store.data, "base64")), decipher.final()]);
  const parsed = JSON.parse(plain.toString("utf-8")) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

/** Pre-1.0 plain-text format: NAME=value per line, # comments. */
export function parseLegacyKeys(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const name = trimmed.slice(0, eq).trim();
    if (name) result[name] = trimmed.slice(eq + 1);
  }
  return result;
}

function readMasterKey(path: string): Buffer | null {
  if (!existsSync(path)) return null;
  const content = readFileSync(path, "utf-8").trim();
  return MASTER_KEY_RE.test(content) ? Buffer.from(content, "hex") : null;
}

function tryDecrypt(storePath: string, masterKey: Buffer): Record<string, string> | null {
  try {
    return decrypt(readFileSync(storePath, "utf-8"), masterKey);
  } catch {
    return null;
  }
}

/** Move plain-text secrets from .key into keys.enc. Returns the secrets. */
function migrateLegacy(dataDir: string, legacyContent: string): Record<string, string> {
  const keyPath = join(dataDir, ".key");
  const pendingPath = join(dataDir, ".key.new");
  const storePath = join(dataDir, "keys.enc");

  // Resuming: a previous run already wrote keys.enc with the pending key.
  const pending = readMasterKey(pendingPath);
  if (pending && existsSync(storePath)) {
    const keys = tryDecrypt(storePath, pending);
    if (keys) {
      renameSync(pendingPath, keyPath);
      return keys;
    }
  }

  const keys = parseLegacyKeys(legacyContent);
  const masterKey = randomBytes(32);
  writePrivate(pendingPath, masterKey.toString("hex") + "\n");
  writePrivate(storePath, encrypt(keys, masterKey));
  // Last step: replaces the plain-text file.
  renameSync(pendingPath, keyPath);
  return keys;
}

export function readKeys(dataDir: string = DEFAULT_DATA_DIR): Record<string, string> {
  const keyPath = join(dataDir, ".key");
  const storePath = join(dataDir, "keys.enc");

  if (existsSync(keyPath)) {
    const content = readFileSync(keyPath, "utf-8");
    const trimmed = content.trim();
    if (!MASTER_KEY_RE.test(trimmed)) return migrateLegacy(dataDir, content);
    if (!existsSync(storePath)) return {};
    return decrypt(readFileSync(storePath, "utf-8"), Buffer.from(trimmed, "hex"));
  }

  if (existsSync(storePath)) {
    throw new Error("data/keys.enc exists but its encryption key data/.key is missing; restore .key from a backup");
  }
  return {};
}

export function writeKeys(keys: Record<string, string>, dataDir: string = DEFAULT_DATA_DIR): void {
  const keyPath = join(dataDir, ".key");
  const storePath = join(dataDir, "keys.enc");
  mkdirSync(dataDir, { recursive: true });

  // Make sure any plain-text file is migrated (and a key exists) first.
  readKeys(dataDir);
  let masterKey = readMasterKey(keyPath);
  if (!masterKey) {
    masterKey = randomBytes(32);
    writePrivate(keyPath, masterKey.toString("hex") + "\n");
  }
  writePrivate(storePath, encrypt(keys, masterKey));
}

export function addKey(name: string, value: string, dataDir: string = DEFAULT_DATA_DIR): void {
  writeKeys({ ...readKeys(dataDir), [name]: value }, dataDir);
}

export function deleteKey(name: string, dataDir: string = DEFAULT_DATA_DIR): void {
  const rest = Object.fromEntries(Object.entries(readKeys(dataDir)).filter(([k]) => k !== name));
  writeKeys(rest, dataDir);
}

const KEY_PLACEHOLDER = /\{([A-Z0-9_]+)\}/g;

/** True when the text contains a {KEY_NAME} placeholder. */
export function referencesKeys(template: unknown): boolean {
  return typeof template === "string" && new RegExp(KEY_PLACEHOLDER.source).test(template);
}

export function substituteKeys(template: string, keys: Record<string, string>): string {
  return template.replace(KEY_PLACEHOLDER, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(keys, key) ? keys[key] : match
  );
}
