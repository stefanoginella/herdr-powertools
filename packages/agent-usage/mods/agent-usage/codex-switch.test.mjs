import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { switchCodexAccount, parseCredentialsStore } from "./codex-switch.mjs";

const script = fileURLToPath(new URL("./codex-switch.mjs", import.meta.url));
const digest = (id) => createHash("sha256").update(`agent-usage-account:codex:${id}`).digest("hex");

function indexDir(home) {
  if (process.platform === "win32") return path.join(home, "AppData", "Roaming", "Code", "User", "globalStorage", "wannanbigpig.codex-accounts-manager");
  if (process.platform === "darwin") return path.join(home, "Library", "Application Support", "Code", "User", "globalStorage", "wannanbigpig.codex-accounts-manager");
  return path.join(home, ".config", "Code", "User", "globalStorage", "wannanbigpig.codex-accounts-manager");
}

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "usage-codex-switch-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = indexDir(home);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
  fs.mkdirSync(path.join(home, ".ai_deck", "accounts", "codex", "accounts"), { recursive: true });
  const writeAccount = (id, accountId, token) => {
    fs.writeFileSync(path.join(home, ".ai_deck", "accounts", "codex", "accounts", `${id}.json`), JSON.stringify({
      id, account_id: accountId,
      tokens: { id_token: `${token}-id`, access_token: `${token}-access`, refresh_token: `${token}-refresh`, account_id: accountId },
    }));
  };
  fs.writeFileSync(path.join(dir, "accounts-index.json"), JSON.stringify({
    currentAccountId: "codex_personal",
    accounts: [
      { id: "codex_personal", accountId: "acct-personal", accountName: "Personal", isActive: true },
      { id: "codex_work", accountId: "acct-work", accountName: "Work", isActive: false },
    ],
  }));
  writeAccount("codex_personal", "acct-personal", "personal-secret");
  writeAccount("codex_work", "acct-work", "work-secret");
  fs.writeFileSync(path.join(home, ".codex", "auth.json"), JSON.stringify({
    tokens: { id_token: "personal-secret-id", access_token: "personal-secret-access", refresh_token: "personal-secret-refresh", account_id: "acct-personal" },
  }));
  const run = (acct) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [script, "--home", home, "--acct", acct], { encoding: "utf8" }) };
    } catch (error) {
      return { code: error.status ?? 1, out: String(error.stdout ?? "") };
    }
  };
  return { home, dir, run };
}

test("switching a saved Codex account writes that sign-in and prints no token", (t) => {
  const { home, dir, run } = fixture(t);
  const result = run(digest("acct-work"));
  assert.equal(result.code, 0);
  assert.deepEqual(JSON.parse(result.out), { ok: true });
  assert.equal(result.out.includes("secret"), false);
  assert.equal(result.out.includes("acct-work"), false);
  const auth = JSON.parse(fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8"));
  assert.equal(auth.tokens.account_id, "acct-work");
  assert.equal(auth.tokens.access_token, "work-secret-access");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "accounts-index.json"), "utf8"));
  assert.equal(index.currentAccountId, "codex_work");
  assert.deepEqual(index.accounts.map((account) => [account.id, account.isActive]), [["codex_personal", false], ["codex_work", true]]);
});

test("a missing saved sign-in leaves the current Codex login alone", (t) => {
  const { home, run } = fixture(t);
  fs.rmSync(path.join(home, ".ai_deck", "accounts", "codex", "accounts", "codex_work.json"));
  const before = fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8");
  const result = run(digest("acct-work"));
  assert.equal(result.code, 1);
  assert.equal(JSON.parse(result.out).ok, false);
  assert.equal(result.out.includes("secret"), false);
  assert.equal(fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8"), before);
});

test("an unknown flag does not switch Codex", (t) => {
  const { home, run } = fixture(t);
  const before = fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8");
  let code = 0, out = "";
  try {
    out = execFileSync(process.execPath, [script, "--home", home, "--check", "--acct", digest("acct-work")], { encoding: "utf8" });
  } catch (error) {
    code = error.status ?? 1;
    out = String(error.stdout ?? "");
  }
  assert.equal(code, 1);
  assert.equal(JSON.parse(out).ok, false);
  assert.equal(fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8"), before);
});

test("an unknown digest does not switch Codex", (t) => {
  const { home, run } = fixture(t);
  const before = fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8");
  const result = run(digest("acct-other"));
  assert.equal(result.code, 1);
  assert.equal(fs.readFileSync(path.join(home, ".codex", "auth.json"), "utf8"), before);
});

test("parseCredentialsStore reads top-level cli_auth_credentials_store and ignores sections/comments", () => {
  assert.equal(parseCredentialsStore('cli_auth_credentials_store = "keyring" # macOS\n'), "keyring");
  assert.equal(parseCredentialsStore("cli_auth_credentials_store = 'file'\n"), "file");
  assert.equal(parseCredentialsStore('"cli_auth_credentials_store" = "keyring"\n'), "keyring");
  assert.equal(parseCredentialsStore('# cli_auth_credentials_store = "keyring"\n[profiles.work]\ncli_auth_credentials_store = "keyring"\n'), null);
});

test("a login kept outside auth.json is refused on every platform and nothing changes", async (t) => {
  const { home, dir } = fixture(t);
  const codexDir = path.join(home, ".codex"), config = path.join(codexDir, "config.toml");
  const state = () => [path.join(codexDir, "auth.json"), path.join(dir, "accounts-index.json")].map((file) => fs.readFileSync(file, "utf8"));
  const before = state();
  const to = () => switchCodexAccount(digest("acct-work"), { home, customHome: true });
  for (const store of ["keyring", "auto", "ephemeral"]) {
    fs.writeFileSync(config, `cli_auth_credentials_store = "${store}"\n`);
    const result = await to();
    assert.equal(result.ok, false, store);
    assert.match(result.error, /auth\.json/);
  }
  // A config that can't be read could say anything.
  fs.rmSync(config);
  fs.mkdirSync(config);
  assert.equal((await to()).ok, false);
  assert.deepEqual(state(), before);
  assert.deepEqual(fs.readdirSync(codexDir).sort(), ["auth.json", "config.toml"]);
  fs.rmdirSync(config);
  fs.writeFileSync(config, 'cli_auth_credentials_store = "file"\n');
  assert.deepEqual(await to(), { ok: true });
});

test("a Codex that uses another folder is refused, and one that names the usual folder is switched", async (t) => {
  const { home } = fixture(t);
  const codexDir = path.join(home, ".codex"), authPath = path.join(codexDir, "auth.json");
  const before = fs.readFileSync(authPath, "utf8");
  const to = (codexHome) => switchCodexAccount(digest("acct-work"), { home, customHome: true, codexHome });
  assert.match((await to(path.join(home, "elsewhere"))).error, /CODEX_HOME/);
  assert.equal(fs.readFileSync(authPath, "utf8"), before);
  assert.deepEqual(await to(codexDir + path.sep), { ok: true });
});

test("a CODEX_HOME that is the usual folder by another name is switched", async (t) => {
  const { home } = fixture(t);
  const codexDir = path.join(home, ".codex"), real = path.join(home, "dotfiles-codex");
  fs.renameSync(codexDir, real);
  fs.symlinkSync(real, codexDir, "junction"); // Windows lets every account make one.
  assert.deepEqual(await switchCodexAccount(digest("acct-work"), { home, customHome: true, codexHome: real }), { ok: true });
  assert.equal(JSON.parse(fs.readFileSync(path.join(real, "auth.json"), "utf8")).tokens.account_id, "acct-work");
});

test("a write that fails leaves no copy of the sign-in behind", async (t) => {
  const { home } = fixture(t);
  const codexDir = path.join(home, ".codex"), authPath = path.join(codexDir, "auth.json");
  // Tokens nothing else holds, and a folder in the place of the file that would keep them.
  const renewed = JSON.stringify({ tokens: { id_token: "id", access_token: "renewed", refresh_token: "refresh", account_id: "acct-personal" } });
  fs.writeFileSync(authPath, renewed);
  const saved = `auth.saved-${digest("acct-personal").slice(0, 16)}.json`;
  fs.mkdirSync(path.join(codexDir, saved, "in-the-way"), { recursive: true });
  assert.match((await switchCodexAccount(digest("acct-work"), { home, customHome: true })).error, /back up/);
  assert.equal(fs.readFileSync(authPath, "utf8"), renewed);
  assert.deepEqual(fs.readdirSync(codexDir).sort(), ["auth.json", saved]);
});

test("a linked config is followed, and a linked or unreadable sign-in is left alone", async (t) => {
  const { home } = fixture(t);
  const codexDir = path.join(home, ".codex"), authPath = path.join(codexDir, "auth.json");
  const to = () => switchCodexAccount(digest("acct-work"), { home, customHome: true });
  const real = path.join(home, "real.json");
  fs.renameSync(authPath, real);
  fs.mkdirSync(authPath);
  assert.match((await to()).error, /left alone/);
  fs.rmdirSync(authPath);
  try {
    fs.symlinkSync(real, authPath);
  } catch (error) {
    if (error.code === "EPERM") return t.skip("links need a right this Windows account lacks");
    throw error;
  }
  assert.match((await to()).error, /left alone/);
  assert.equal(fs.lstatSync(authPath).isSymbolicLink(), true);
  fs.rmSync(authPath);
  fs.writeFileSync(path.join(home, "dotfile.toml"), 'cli_auth_credentials_store = "keyring"\n');
  fs.symlinkSync(path.join(home, "dotfile.toml"), path.join(codexDir, "config.toml"));
  assert.match((await to()).error, /auth\.json/);
});

test("tokens Codex renewed are kept at a switch away and used at the switch back, unless the mirror's are newer", async (t) => {
  const { home } = fixture(t);
  const codexDir = path.join(home, ".codex"), authPath = path.join(codexDir, "auth.json");
  const jwt = (iat) => `h.${Buffer.from(JSON.stringify({ iat })).toString("base64url")}.s`;
  const signIn = (iat) => JSON.stringify({ tokens: { id_token: "id", access_token: jwt(iat), refresh_token: `refresh-${iat}`, account_id: "acct-personal" } });
  const mirror = path.join(home, ".ai_deck", "accounts", "codex", "accounts", "codex_personal.json");
  const to = (id) => switchCodexAccount(digest(id), { home, customHome: true });
  const refresh = () => JSON.parse(fs.readFileSync(authPath, "utf8")).tokens.refresh_token;
  const saved = () => fs.readdirSync(codexDir).filter((name) => name.startsWith("auth.saved-"));
  fs.writeFileSync(mirror, signIn(1000));
  fs.writeFileSync(authPath, signIn(2000));
  assert.deepEqual(await to("acct-work"), { ok: true });
  assert.equal(saved().length, 1);
  assert.equal(saved()[0].includes("personal"), false);
  assert.deepEqual(await to("acct-personal"), { ok: true });
  assert.equal(refresh(), "refresh-2000");
  // Renewed again: the account still has one file.
  fs.writeFileSync(authPath, signIn(3000));
  await to("acct-work");
  assert.equal(saved().length, 1);
  await to("acct-personal");
  assert.equal(refresh(), "refresh-3000");
  await to("acct-work");
  fs.writeFileSync(mirror, signIn(4000));
  await to("acct-personal");
  assert.equal(refresh(), "refresh-4000");
});

test("switching away from an API key or unsaved sign-in backs up auth.json before overwriting", async (t) => {
  const { home } = fixture(t);
  const authPath = path.join(home, ".codex", "auth.json");
  const apiAuth = JSON.stringify({ OPENAI_API_KEY: "sk-test-key", tokens: null });
  fs.writeFileSync(authPath, apiAuth);
  const res = await switchCodexAccount(digest("acct-work"), { home, customHome: true });
  assert.deepEqual(res, { ok: true });
  const backups = fs.readdirSync(path.join(home, ".codex")).filter((f) => f.startsWith("auth.backup-"));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(home, ".codex", backups[0]), "utf8"), apiAuth);
  // Switching between two mirrored accounts creates no extra backup.
  const res2 = await switchCodexAccount(digest("acct-personal"), { home, customHome: true });
  assert.deepEqual(res2, { ok: true });
  const backupsAfter = fs.readdirSync(path.join(home, ".codex")).filter((f) => f.startsWith("auth.backup-"));
  assert.equal(backupsAfter.length, 1);
});

test("overlapping switches leave the sign-in and the manager's files on one account", async (t) => {
  const { home, dir } = fixture(t);
  const to = (id) => switchCodexAccount(digest(id), { home, customHome: true });
  for (const result of await Promise.all([to("acct-work"), to("acct-personal"), to("acct-work")])) assert.equal(result.ok, true);
  const read = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), "utf8"));
  const id = { "acct-work": "codex_work", "acct-personal": "codex_personal" }[read(home, ".codex", "auth.json").tokens.account_id];
  assert.equal(read(dir, "accounts-index.json").currentAccountId, id);
  assert.equal(read(home, ".ai_deck", "accounts", "codex", "current.json").id, id);
  assert.deepEqual(fs.readdirSync(path.join(home, ".codex")), ["auth.json"]);
});

test("a sign-in renewed while preparing a switch is preserved", async t => {
  const { home } = fixture(t);
  const auth = path.join(home, ".codex", "auth.json");
  const latest = JSON.parse(fs.readFileSync(auth, "utf8"));
  latest.tokens.refresh_token = "new-test-value";
  const open = fs.openSync;
  let renewed = false;
  t.mock.method(fs, "openSync", (file, ...args) => {
    const result = open(file, ...args);
    if (!renewed && path.basename(file).startsWith(".auth.json.tmp.")) {
      renewed = true;
      fs.writeFileSync(auth, JSON.stringify(latest));
    }
    return result;
  });
  const result = await switchCodexAccount(digest("acct-work"), { home, customHome: true });
  assert.equal(renewed, true);
  assert.equal(result.ok, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(auth, "utf8")), latest);
});

test("a manager edit during a switch is left intact", async t => {
  const { home, dir } = fixture(t);
  const index = path.join(dir, "accounts-index.json");
  const updated = JSON.parse(fs.readFileSync(index, "utf8"));
  updated.accounts.push({ id: "another" });
  const open = fs.openSync;
  t.mock.method(fs, "openSync", (file, ...args) => {
    const result = open(file, ...args);
    if (path.basename(file).startsWith(".accounts-index.json.tmp.")) fs.writeFileSync(index, JSON.stringify(updated));
    return result;
  });
  assert.equal((await switchCodexAccount(digest("acct-work"), { home, customHome: true })).ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(index, "utf8")), updated);
});
