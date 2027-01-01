// Which chat an agent's terminal has open, and for Codex the account it runs on.
//   node agent-session.mjs <t7>
// Prints { id, text, acct }: `text` is what "Copy session ID" copies, `acct` an account's digest. Reads only.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
// LC_ALL: `ps` writes its dates in the person's language.
const run = (cmd, args) => new Promise((done, stop) => execFile(cmd, args, { env: { ...process.env, LC_ALL: "C" }, windowsHide: true, timeout: 10_000, maxBuffer: 32_000_000 }, (error, out) => error ? stop(error) : done(out)));
const json = file => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const list = dir => { try { return fs.readdirSync(dir); } catch { return []; } };
const first = files => files.find(file => fs.existsSync(file)) ?? null;

// Every process: pid → { parent, start (ms) }.
async function processes() {
  const out = process.platform === "win32"
    ? await run("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | % { if ($_.CreationDate) { '{0} {1} {2}' -f $_.ProcessId,$_.ParentProcessId,([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } }"])
    : await run("ps", ["-axo", "pid=,ppid=,lstart="]);
  return new Map(out.split(/\r?\n/).map(line => line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/)).filter(Boolean)
    .map(([, pid, parent, start]) => [Number(pid), { parent: Number(parent), start: /^\d+$/.test(start) ? Number(start) : Date.parse(start) }]));
}
// The process itself and all it started, nearest first. A child is never older than its parent: pids are used again.
export function family(all, root) {
  const found = [root];
  for (const pid of found) for (const [id, p] of all) if (p.parent === pid && !found.includes(id) && p.start >= (all.get(pid)?.start ?? 0)) found.push(id);
  return found;
}

// The account signed in at `at`, by Agent Usage's record of the logins.
export function accountAt(at, limits, login) {
  if (login && at >= login.since) return login.acct;
  if (!limits) return null;
  if (limits.codexAcct && at >= (limits.codexSince ?? -Infinity)) return limits.codexAcct;
  return (limits.codexPast ?? []).findLast(([, from, to]) => at >= (from ?? -Infinity) && at < to)?.[0] ?? null;
}

// The records of a process are kept after it ends, and its pid is used again: one from before `pid`
// started is another process's. `ps` gives whole seconds.
const since = (all, pid) => Math.floor((all.get(pid)?.start || 0) / 1000);
const own = (all, pid, at) => !at || at >= since(all, pid) * 1000;

async function codex(home, pids, all, argv) {
  const dir = path.join(home, ".codex");
  const open = [];
  let id = null, file = null;
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const newest = name => list(dir).filter(f => new RegExp(`^${name}_\\d+\\.sqlite$`).test(f)).sort((a, b) => parseInt(b.split("_")[1]) - parseInt(a.split("_")[1]))[0];
    const read = name => { const db = new DatabaseSync(path.join(dir, newest(name)), { readOnly: true }); open.push(db); return db; };
    const logs = read("logs"), state = read("state");
    // The chat this process wrote about last (`ts` is in seconds). A helper's chat has another source.
    const rows = pids.flatMap(pid => logs.prepare("select thread_id id, max(ts) at from logs where thread_id is not null and process_uuid like ? and ts >= ? group by thread_id").all(`pid:${pid}:%`, since(all, pid)));
    // Codex writes its first lines some 10 s after it starts. Until then it is in the chat it was told to resume.
    const resumed = argv.join(" ").match(new RegExp(`\\bresume\\s+(${UUID})`))?.[1];
    if (!rows.length && resumed) rows.push({ id: resumed, at: 0 });
    for (const row of rows.sort((a, b) => b.at - a.at)) {
      const thread = state.prepare("select rollout_path file, source from threads where id = ?").get(row.id);
      if (thread && ["cli", "vscode"].includes(thread.source)) { id = row.id; file = first([thread.file]); break; }
    }
  } catch {} finally { for (const db of open) db.close(); }
  return id && { app: "Codex", id, link: `codex://threads/${id}`, file };
}
function claude(home, pids, all) {
  const id = pids.map(pid => [pid, json(path.join(home, ".claude", "sessions", `${pid}.json`))]).find(([pid, s]) => s?.sessionId && own(all, pid, s.startedAt))?.[1].sessionId;
  const root = path.join(home, ".claude", "projects");
  return id && { app: "Claude Code", id, link: `claude --resume ${id}`, file: first(list(root).map(dir => path.join(root, dir, `${id}.jsonl`))) };
}
function grok(home, pids, all) {
  const id = json(path.join(home, ".grok", "active_sessions.json"))?.find(s => pids.includes(s.pid) && own(all, s.pid, Date.parse(s.opened_at)))?.session_id;
  const root = path.join(home, ".grok", "agent-host", "projects");
  return id && { app: "Grok", id, link: `grok --resume ${id}`, file: first(list(root).map(dir => path.join(root, dir, "agent-transcripts", id, `${id}.jsonl`))) };
}
async function antigravity(home, pids) {
  const root = path.join(home, ".gemini", "antigravity-cli"), logs = path.join(root, "log");
  for (const name of list(logs).filter(f => /^cli-.*\.log$/.test(f)).sort().reverse()) {
    let text = "";
    try { text = fs.readFileSync(path.join(logs, name), "utf8"); } catch { continue; }
    if (!pids.includes(Number(text.slice(0, 2000).match(/process with pid (\d+)/)?.[1]))) continue;
    const ids = [...new Set([...text.matchAll(new RegExp(`conversation (${UUID})`, "g"))].map(m => m[1]).reverse())];
    let helper = () => false;
    try {
      const { DatabaseSync } = await import("node:sqlite");
      const row = new DatabaseSync(path.join(root, "conversation_summaries.db"), { readOnly: true }).prepare("select parent_conversation_id parent from conversation_summaries where conversation_id = ?");
      helper = id => Boolean(row.get(id)?.parent);
    } catch {}
    const id = ids.find(id => !helper(id));
    return id && { app: "Antigravity", id, link: `agy --conversation ${id}`, file: first([path.join(root, "brain", id, ".system_generated", "logs", "transcript.jsonl")]) };
  }
  return null;
}

export const reference = chat => [`${chat.app} session ${chat.id}`, chat.link, chat.file].filter(Boolean).join(" · ");

export async function look(terminal, { home = os.homedir(), hc = args => run("hc", args), table = processes } = {}) {
  const info = JSON.parse(await hc(["get", terminal, "--json"])), app = info.status?.app, pid = info.foreground?.pid ?? info.pid;
  const all = await table(), pids = family(all, info.pid ?? pid);
  const chat = app === "codex" ? await codex(home, pids, all, info.foreground?.argv ?? []) : app === "claude-code" ? claude(home, pids, all) : app === "grok" ? grok(home, pids, all) : app === "antigravity" ? await antigravity(home, pids) : null;
  let acct = null;
  if (app === "codex") {
    // The label is of the Codex that codex-tab.mjs started: another one in the same shell has another pid.
    if (info.labels?.["codex.account"] && info.labels["codex.pid"] === String(pid)) acct = info.labels["codex.account"];
    else if (all.has(pid)) {
      const auth = path.join(home, ".codex", "auth.json"), id = json(auth)?.tokens?.account_id, limits = json(path.join(home, ".local", "state", "herdr-usage", "limits.json"));
      const now = id && createHash("sha256").update(`agent-usage-account:codex:${id}`).digest("hex");
      // A login the record doesn't have yet counts from the file's own time.
      acct = accountAt(all.get(pid).start, limits, now && now !== limits?.codexAcct ? { acct: now, since: fs.statSync(auth).ctimeMs } : null);
    }
  }
  return { id: chat?.id ?? null, text: chat ? reference(chat) : null, acct };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  look(process.argv[2]).then(found => console.log(JSON.stringify(found)), () => { console.log("{}"); process.exitCode = 1; });
