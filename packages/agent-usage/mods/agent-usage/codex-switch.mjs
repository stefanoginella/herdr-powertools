// Switch the local Codex login to a saved personal or work account.
// The VS Code Codex Accounts Manager keeps quota summaries in its index and the
// matching sign-in in the AiDeck mirror. This script reads that sign-in only to
// write ~/.codex/auth.json. A sign-in it replaces is kept beside that file when
// nothing else holds it. With Codex set to another store than that file it
// changes nothing. It prints { ok } or { ok: false, error } and never prints
// tokens, emails, or account ids.
//
//   node codex-switch.mjs --acct <digest> [--home <dir>]

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIGEST = /^[0-9a-f]{64}$/;
const SAFE_ID = /^[A-Za-z0-9._-]{1,80}$/;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;
export const accountDigest = (id) => createHash("sha256").update(`agent-usage-account:codex:${id}`).digest("hex");

function arg(argv, name) {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const value = argv[i + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}

function rejectUnknownArgs(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--acct" || argv[i] === "--home") { i++; continue; }
    throw new Error("unknown flag");
  }
}

// { text }, { absent: true } when there is no such file, or { failed: true } for one that can't be read.
function readFile(file, { follow = false, maxBytes = 8_000_000 } = {}) {
  try {
    const before = follow ? null : fs.lstatSync(file);
    if (before && !before.isFile()) return { failed: true };
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0) |
      (follow ? 0 : fs.constants.O_NOFOLLOW || 0));
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.size > maxBytes || (before && (before.dev !== st.dev || before.ino !== st.ino))) return { failed: true };
      return { text: fs.readFileSync(fd, "utf8"), at: st.mtimeMs };
    } finally { fs.closeSync(fd); }
  } catch (error) {
    // A link to nothing is not an absent file.
    if (error?.code !== "ENOENT" || (follow && fs.lstatSync(file, { throwIfNoEntry: false }))) return { failed: true };
    return { absent: true };
  }
}

// Two names of one folder, through a link, are the same folder.
const realPath = (dir) => {
  try { return fs.realpathSync(dir); } catch { return path.resolve(dir); }
};

const parse = (text) => {
  try { return JSON.parse(text); } catch { return null; }
};
const readJson = (file) => parse(readFile(file).text ?? "");

function vscodeIndex(home, customHome, platform = process.platform) {
  if (platform === "win32") {
    return path.join(home, "AppData", "Roaming", "Code", "User", "globalStorage", "wannanbigpig.codex-accounts-manager", "accounts-index.json");
  }
  if (platform === "darwin") {
    return path.join(home, "Library", "Application Support", "Code", "User", "globalStorage", "wannanbigpig.codex-accounts-manager", "accounts-index.json");
  }
  const configHome = customHome ? path.join(home, ".config") : (process.env.XDG_CONFIG_HOME || path.join(home, ".config"));
  return path.join(configHome, "Code", "User", "globalStorage", "wannanbigpig.codex-accounts-manager", "accounts-index.json");
}

function aideckRoot(home, customHome) {
  if (!customHome) {
    const env = process.env.AIDECK_DATA_DIR?.trim();
    if (env) return env.replace(/^['"]|['"]$/g, "");
  }
  return path.join(home, ".ai_deck");
}

function tokensOf(doc) {
  const source = doc?.tokens && typeof doc.tokens === "object" ? doc.tokens : doc;
  const id = source?.id_token ?? source?.idToken;
  const access = source?.access_token ?? source?.accessToken;
  const refresh = source?.refresh_token ?? source?.refreshToken;
  const accountId = source?.account_id ?? source?.accountId ?? doc?.account_id;
  if (![id, access, refresh, accountId].every((value) => typeof value === "string" && value)) return null;
  return { id, access, refresh, accountId };
}

// Codex and the account manager do not take our lock. Check again after staging each write.
function unchanged(file, expected) {
  const now = readFile(file);
  return !expected.failed && !now.failed && expected.text === now.text && expected.absent === now.absent;
}

function writeAtomic(file, text, expected, ready) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp.${process.pid}.${randomBytes(4).toString("hex")}`);
  const fd = fs.openSync(tmp, "wx", 0o600);
  let moved = false;
  try {
    try { fs.writeFileSync(fd, text); } finally { fs.closeSync(fd); }
    if (ready && !ready()) return false;
    if (expected?.absent) {
      // Publish only if the name is still free.
      fs.linkSync(tmp, file);
    } else {
      if (expected && !unchanged(file, expected)) return false;
      fs.renameSync(tmp, file);
      moved = true;
    }
    return true;
  } finally {
    if (!moved) try { fs.rmSync(tmp, { force: true }); } catch {}
  }
}

// The top-level `cli_auth_credentials_store` of a config.toml, or null when it has none.
export function parseCredentialsStore(tomlText) {
  for (const rawLine of tomlText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[")) break; // Top-level keys precede table headers.
    const match = /^(["']?)cli_auth_credentials_store\1\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/.exec(line);
    if (match) return (match[2] ?? match[3]).trim().toLowerCase();
  }
  return null;
}

// Codex keeps its login in auth.json by default. Set to "keyring" or "auto" it reads the system's
// credential store first and removes auth.json, so a switch there would change nothing, or replace a
// sign-in this script can't keep.
function storeError(codexDir) {
  const config = readFile(path.join(codexDir, "config.toml"), { follow: true, maxBytes: 1_000_000 });
  if (config.failed) return "Could not read Codex's config.toml.";
  const store = config.absent ? null : parseCredentialsStore(config.text);
  return store === null || store === "file" ? null
    : "Codex is not set to keep its login in auth.json. Sign in with Codex itself to change accounts.";
}

async function withSwitchLock(dir, fn) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lockDir = path.join(dir, ".herdr-codex-switch.lock");
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.mkdirSync(lockDir, { mode: 0o700 });
      break;
    } catch (error) {
      // Windows answers EPERM or EBUSY while another run's lock is being removed.
      if (!["EEXIST", "EPERM", "EBUSY"].includes(error?.code)) throw error;
      if (Date.now() >= deadline) return { ok: false, error: "Another Codex account switch is in progress." };
      try {
        if (Date.now() - fs.statSync(lockDir).mtimeMs > LOCK_STALE_MS) fs.rmSync(lockDir, { recursive: true, force: true });
      } catch { /* The other run just finished. */ }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  try {
    return await fn();
  } finally {
    try { fs.rmSync(lockDir, { recursive: true, force: true }); } catch {}
  }
}

const sameTokens = (a, b) => Boolean(a && b) && ["id", "access", "refresh", "accountId"].every((key) => a[key] === b[key]);

// When a sign-in's tokens were made: its access token says, else the file's own time.
function issuedAt(tokens, fileAt) {
  const claims = parse(Buffer.from(tokens.access.split(".")[1] ?? "", "base64url").toString("utf8"));
  return Number.isFinite(claims?.iat) ? claims.iat * 1000 : fileAt;
}

// The sign-ins held for an account: the one kept here at a switch away from it, then the mirror's.
function heldSignIns(digest, codexDir, index, mirrorDir) {
  const ids = (Array.isArray(index?.accounts) ? index.accounts : []).filter((item) => typeof item?.accountId === "string"
    && item.accountId && accountDigest(item.accountId) === digest && typeof item.id === "string" && SAFE_ID.test(item.id)).map((item) => item.id);
  return [savedPath(codexDir, digest), ...ids.map((id) => path.join(mirrorDir, `${id}.json`))].map((file) => {
    const { text, at } = readFile(file);
    const tokens = tokensOf(parse(text ?? ""));
    return tokens && accountDigest(tokens.accountId) === digest ? { tokens, at: issuedAt(tokens, at) } : null;
  }).filter(Boolean);
}

const savedPath = (codexDir, digest) => path.join(codexDir, `auth.saved-${digest.slice(0, 16)}.json`);
const hasApiKey = (doc) => typeof doc?.OPENAI_API_KEY === "string" && doc.OPENAI_API_KEY.trim() !== "";

// Codex renews its tokens, so the mirror can hold older ones than auth.json. An account's sign-in has
// one file, used at the switch back. An API key or an unknown format gets a backup of its own.
function keepSignIn(codexDir, text, index, mirrorDir) {
  if (!text?.trim()) return;
  const doc = parse(text), tokens = hasApiKey(doc) ? null : tokensOf(doc);
  if (tokens) {
    const digest = accountDigest(tokens.accountId);
    if (heldSignIns(digest, codexDir, index, mirrorDir).some((held) => sameTokens(held.tokens, tokens))) return;
    writeAtomic(savedPath(codexDir, digest), text);
    return;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeAtomic(path.join(codexDir, `auth.backup-${stamp}-${randomBytes(4).toString("hex")}.json`), text);
}

// A tab keeps its original login across later switches. Remember transitions between
// polls and explicit restarts without saving a chat ID, address or credential.
export function rememberSwitch(acct, { home = os.homedir(), at = Date.now(), chat, previous } = {}) {
  const file = path.join(home, ".local", "state", "herdr-usage", "codex-switches.json");
  const history = readJson(file);
  const event = { at, acct };
  if (chat) event.thread = createHash("sha256").update(`agent-usage-account:codex-tab:${chat}`).digest("hex");
  if (previous) event.previous = accountDigest(previous);
  writeAtomic(file, JSON.stringify([...(Array.isArray(history) ? history.slice(-63) : []), event]));
}

export async function switchCodexAccount(digest, { home = os.homedir(), customHome = false, codexHome = customHome ? null : process.env.CODEX_HOME } = {}) {
  if (!DIGEST.test(digest ?? "")) return { ok: false, error: "That Codex account is not saved." };
  const codexDir = path.join(home, ".codex");
  // Agent Usage reads the login and the sessions in ~/.codex only: a Codex that uses another folder would not see the switch.
  if (codexHome?.trim() && path.relative(realPath(codexDir), realPath(codexHome.trim())) !== "") {
    return { ok: false, error: "Codex uses another folder here (CODEX_HOME). Sign in with Codex itself to change accounts." };
  }
  return withSwitchLock(codexDir, () => {
    const indexPath = vscodeIndex(home, customHome);
    const originalIndex = readFile(indexPath);
    const index = parse(originalIndex.text ?? "");
    const account = (Array.isArray(index?.accounts) ? index.accounts : []).find((item) =>
      typeof item?.accountId === "string" && item.accountId && accountDigest(item.accountId) === digest);
    if (!account || typeof account.id !== "string" || !SAFE_ID.test(account.id)) {
      return { ok: false, error: "That Codex account is not saved." };
    }
    const wrongStore = storeError(codexDir);
    if (wrongStore) return { ok: false, error: wrongStore };
    const accountsRoot = path.join(aideckRoot(home, customHome), "accounts", "codex");
    const mirrorDir = path.join(accountsRoot, "accounts");
    const currentPath = path.join(accountsRoot, "current.json");
    const originalCurrent = readFile(currentPath);
    const authPath = path.join(codexDir, "auth.json");
    // Not a link either: the rename below would replace the link, not the file it names.
    const signIn = readFile(authPath);
    if (signIn.failed) return { ok: false, error: "Could not read the current Codex sign-in, so it was left alone." };
    const current = parse(signIn.text ?? "");
    const currentId = current?.tokens?.account_id;
    if (!hasApiKey(current) && typeof currentId === "string" && currentId && accountDigest(currentId) === digest) {
      return { ok: true, already: true };
    }
    const held = heldSignIns(digest, codexDir, index, mirrorDir);
    if (!held.length) {
      return { ok: false, error: "No saved sign-in for that account. Switch it once in Codex Accounts Manager, then try again." };
    }
    const { tokens } = held.reduce((best, next) => next.at > best.at ? next : best);
    try {
      keepSignIn(codexDir, signIn.text, index, mirrorDir);
    } catch {
      return { ok: false, error: "Could not back up the current Codex sign-in before switching." };
    }
    const published = writeAtomic(authPath, JSON.stringify({
      OPENAI_API_KEY: null,
      tokens: { id_token: tokens.id, access_token: tokens.access, refresh_token: tokens.refresh, account_id: tokens.accountId },
      last_refresh: new Date().toISOString(),
    }, null, 2), signIn, () => !storeError(codexDir) && unchanged(indexPath, originalIndex));
    if (!published) return { ok: false, error: "The sign-in or account list changed. Check the current login and try again." };
    try { rememberSwitch(digest, { home, at: fs.statSync(authPath).ctimeMs, previous: currentId }); } catch {}
    index.currentAccountId = account.id;
    for (const item of index.accounts) if (item && typeof item === "object") item.isActive = item.id === account.id;
    // A changed manager file belongs to the newer writer. The login has already switched.
    try {
      if (writeAtomic(indexPath, JSON.stringify(index, null, 2), originalIndex) && fs.existsSync(accountsRoot)) {
        writeAtomic(currentPath, JSON.stringify({ id: account.id, updated_at: Date.now() }, null, 2), originalCurrent);
      }
    } catch {}
    return { ok: true };
  });
}

export function signedInAs(digest, home = os.homedir()) {
  const dir = path.join(home, ".codex");
  const current = readJson(path.join(dir, "auth.json"));
  const id = current?.tokens?.account_id;
  return !storeError(dir) && !hasApiKey(current) && typeof id === "string" && accountDigest(id) === digest;
}

async function main() {
  const argv = process.argv.slice(2);
  rejectUnknownArgs(argv);
  const digest = arg(argv, "--acct");
  const customHome = arg(argv, "--home");
  const result = await switchCodexAccount(digest, { home: customHome || os.homedir(), customHome: Boolean(customHome) });
  process.stdout.write(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    process.stdout.write(JSON.stringify({ ok: false, error: "Could not switch the Codex account." }));
    process.exitCode = 1;
  });
}
