// Runs sleep.mjs for real against a stand-in hc, with a process of its own as the agent.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const skip = process.platform === "win32" && "macOS and Linux only";
const id = "11111111-2222-4333-8444-555555555555";
const other = "99999999-2222-4333-8444-555555555555";
const helper = fileURLToPath(new URL("sleep.mjs", import.meta.url));

// The terminal is a file. Its foreground is the agent while that process lives, then its shell.
const HC = `#!${process.execPath}
const fs = require("fs"), file = process.env.FAKE_TERMINAL, [command, , ...rest] = process.argv.slice(2);
const t = JSON.parse(fs.readFileSync(file, "utf8"));
const alive = () => { try { process.kill(t.agent, 0); return true; } catch { return false; } };
if (t.status && t.agent && !alive()) { t.status = null; t.foreground = { pid: t.pid, argv: t.argv }; }
const resumed = () => { t.agent = 0; t.status = { app: "claude-code", state: "idle" }; t.foreground = { pid: 99, argv: ["claude"] }; };
const words = (line) => require("child_process").execFileSync("sh", ["-c", "for word in " + line + "; do echo \\"$word\\"; done"], { encoding: "utf8" }).trimEnd().split("\\n");
if (command === "get") console.log(JSON.stringify(t));
if (command === "exec") process.stdout.write(require("child_process").execFileSync(rest[0], rest.slice(1), { env: JSON.parse(process.env.FAKE_CORE) }));
if (command === "read") console.log(t.screen);
if (command === "label") for (const l of rest) { const at = l.indexOf("="); if (l.slice(at + 1)) t.labels[l.slice(0, at)] = l.slice(at + 1); else delete t.labels[l.slice(0, at)]; }
if (command === "send") { t.typed.push((t.draft ?? "") + rest[0]); t.draft = ""; if (rest[0].includes("rest.sh")) t.foreground = { pid: 98, argv: words(rest[0]) }; }
if (command === "keys") { if (rest[0] === "ctrl+c") t.draft = ""; else resumed(); }
fs.writeFileSync(file, JSON.stringify(t));
`;

async function setup(t, over = {}) {
  const root = mkdtempSync(join(tmpdir(), "agent-sleep-"));
  // Herdr, which runs the helper, and the core, which starts terminals, each have variables of their own.
  const core = { HOME: root, PATH: `${join(root, "bin")}:${process.env.PATH}`, CORE_ONLY: "1" };
  const app = { HOME: root, PATH: core.PATH, COMMAND_MODE: "unix2003", XPC_FLAGS: "0x0", __CFBundleIdentifier: "app", CLAUDE_CONFIG_DIR: join(root, "claude"),
    FAKE_TERMINAL: join(root, "terminal.json"), FAKE_CORE: JSON.stringify(core), AGENT_SLEEP_SETTLED_MS: "0" };
  const profile = { GREETING: "two\nlines, é", HEADERS: "Authorization: Basic ZmFrZTpvbmU=" };
  // Node.js as the agent: macOS hides the variables of its own programs (`sleep`).
  const agent = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000); console.log()"], { stdio: ["ignore", "pipe", "ignore"], env: { ...core, ...profile, ...over.env } });
  t.after(() => { agent.kill("SIGKILL"); rmSync(root, { recursive: true, force: true }); });
  // While a program starts, `ps` on macOS shows the kernel's own strings after its variables (`stack_guard=...`).
  await once(agent.stdout, "data");
  const work = join(root, "it's work"), claude = join(root, "claude"), file = join(root, "terminal.json");
  const project = join(claude, "projects", work.replace(/[^A-Za-z0-9]/g, "-"));
  for (const dir of [work, project, join(claude, "sessions"), join(root, "bin")]) mkdirSync(dir, { recursive: true });
  // Process 99 is the agent once resumed.
  const session = (pid, sessionId) => writeFileSync(join(claude, "sessions", `${pid}.json`), JSON.stringify({ pid, sessionId, cwd: work, name: "Fix 'it'" }));
  session(agent.pid, id); session(99, id);
  for (const conversation of [id, other]) writeFileSync(join(project, `${conversation}.jsonl`), over.transcript ?? "{}\n");
  writeFileSync(join(root, "bin", "hc"), HC);
  writeFileSync(join(root, "bin", "zsh"), `#!/bin/sh\nprintf 'no line break, A=b'\nexport GREETING='${profile.GREETING}' HEADERS='${profile.HEADERS}'\nshift\neval "$1"\n`);
  for (const program of ["hc", "zsh"]) chmodSync(join(root, "bin", program), 0o755);
  const save = (terminal) => writeFileSync(file, JSON.stringify(terminal));
  const read = () => JSON.parse(readFileSync(file, "utf8"));
  save({ state: "live", pid: 5, argv: [join(root, "bin", "zsh"), "-l"], agent: agent.pid, typed: [], labels: {}, screen: "❯ \n────", status_ms: Date.now() - 3600000,
    status: { app: "claude-code", state: "idle" }, foreground: { pid: agent.pid, cwd: work, argv: ["claude", "--model", "opus"] }, ...over.terminal });
  const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath, [helper, ...args, "t1"], { env: app })).stdout);
  const alive = () => { try { process.kill(agent.pid, 0); return true; } catch { return false; } };
  return { run, read, save, alive, work, session };
}
const saved = (terminal) => JSON.parse(terminal.labels["powertools.sleep"] ?? "null");

test("an idle agent sleeps, then Enter resumes it and only then is its conversation forgotten", { skip }, async (t) => {
  const h = await setup(t);
  assert.deepEqual(await h.run("sleep", "--hours", "0.5"), { done: ["t1"], kept: {} });
  assert.equal(h.alive(), false);
  assert.deepEqual(saved(h.read()).argv, ["claude", "--model", "opus", "--resume", id]);
  assert.match(h.read().typed[0], /rest\.sh' 'Fix '\\''it'\\''' /);
  assert.deepEqual(await h.run("resume"), { done: ["t1"], kept: {} });
  assert.equal(h.read().typed.length, 1, "Enter, nothing typed");
  assert.equal(saved(h.read()), null);
});

test("a resume that fails keeps the conversation, and can be tried again", { skip }, async (t) => {
  const h = await setup(t);
  await h.run("sleep");
  h.save({ ...h.read(), foreground: { pid: 97, argv: ["vim"] } });
  assert.equal((await h.run("resume")).kept.t1, "another program is running in its terminal");
  assert.equal(saved(h.read()).id, id);
  h.save({ ...h.read(), foreground: { pid: 97, argv: ["vim", "rest.sh", id] } });
  assert.equal((await h.run("resume")).kept.t1, "another program is running in its terminal", "not the waiting script");
  // As after a restart of the computer: the label and a bare shell, here with a half-typed command.
  h.save({ ...h.read(), draft: "rm -rf old", foreground: { pid: 5, argv: ["/bin/zsh", "-l"] } });
  assert.deepEqual(await h.run("resume"), { done: ["t1"], kept: {} });
  assert.match(h.read().typed[1], /^ 'sh' .*rest\.sh' /, "not after the half-typed command");
  assert.equal(saved(h.read()), null);
});

test("another conversation started in the sleeping terminal neither clears nor replaces the saved one", { skip }, async (t) => {
  const h = await setup(t);
  await h.run("sleep");
  h.session(99, other);
  h.save({ ...h.read(), agent: 0, status: { app: "claude-code", state: "idle" }, foreground: { pid: 99, cwd: h.work, argv: ["claude"] } });
  assert.equal((await h.run("resume")).kept.t1, "another conversation is open in its terminal");
  assert.equal((await h.run("sleep")).kept.t1, "another conversation is asleep in its terminal");
  assert.equal(saved(h.read()).id, id);
});

test("in doubt, the agent is left running and nothing is written", { skip }, async (t) => {
  const cases = [
    ["not idle for long enough", {}, "--hours", "12"],
    ["it is working or needs you", { terminal: { status: { app: "claude-code", state: "blocked" } } }],
    ["its input may hold text", { terminal: { screen: "❯ wait, also" } }],
    ["it has a scheduled task", { transcript: '{"name":"CronCreate"}\n' }],
    ["one of its environment variables isn't the one a new shell has", { env: { ANTHROPIC_BASE_URL: "http://localhost:1" } }],
    ["one of its environment variables isn't the one a new shell has", { env: { HEADERS: "Authorization: Basic ZmFrZTp0d28=" } }],
    ["no shell behind it to come back to", { terminal: { argv: ["claude"] } }],
    ["not an agent that can sleep", { terminal: { status: { app: "other", state: "idle" } } }],
  ];
  for (const [why, over, ...args] of cases) {
    const h = await setup(t, over);
    assert.deepEqual(await h.run("sleep", ...args), { done: [], kept: { t1: why } });
    assert.equal(h.alive(), true, why);
    assert.deepEqual([h.read().labels, h.read().typed], [{}, []], why);
  }
});

test("a dry run stops nothing", { skip }, async (t) => {
  const h = await setup(t);
  assert.deepEqual(await h.run("sleep", "--dry"), { done: ["t1"], kept: {} });
  assert.equal(h.alive(), true);
  assert.deepEqual(h.read().labels, {});
});
