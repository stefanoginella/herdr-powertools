// Run a tab's Codex on a saved account. Codex reads its login once, when it starts, so tabs already
// open keep the account they have.
//   node codex-tab.mjs --acct <digest> --space <id> --argv <json>   a new tab
//   node codex-tab.mjs --acct <digest> --terminal <t7>              the same chat, reopened in its tab
// Prints { ok, switched, terminal?, fresh? } or { ok: false, switched, error }; never tokens or addresses.
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rememberSwitch, signedInAs, switchCodexAccount } from "./codex-switch.mjs";
import { look } from "./agent-session.mjs";

export const LABEL = "codex.account";
const HINT = "To continue this session, run:";
const sleep = ms => new Promise(done => setTimeout(done, ms));
const fail = message => Object.assign(new Error(message), { say: true });

// Without these hc marks the text as another terminal's message.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^HC_(SCOPE|TERMINAL_)/.test(name)));
const CALL_MS = 15_000;
const program = (cmd, args, timeout = CALL_MS) => new Promise((done, stop) =>
  execFile(cmd, args, { env, windowsHide: true, timeout: Math.max(1, Math.round(timeout)), maxBuffer: 64_000_000 }, (error, stdout) => error ? stop(error) : done(stdout)));

// The options Codex was started with. A chat id, a prompt and "resume" are left out.
const VALUED = new Set(["-c", "--config", "-m", "--model", "-p", "--profile", "-s", "--sandbox", "-a", "--ask-for-approval", "--enable", "--disable", "--local-provider", "-C", "--cd", "--add-dir"]);
const PLAIN = new Set(["--no-daemon", "--search", "--oss", "--strict-config", "--approve-for-me", "--full-auto", "--yolo", "--dangerously-bypass-approvals-and-sandbox", "--dangerously-bypass-hook-trust", "--no-alt-screen"]);
export function startOptions(argv) {
  const at = argv.findIndex(arg => /(?:^|[\\/])codex(?:\.js|\.exe)?$/i.test(arg)), out = [];
  if (at < 0) throw fail("Couldn’t check the Codex startup options. Reopen this chat yourself.");
  const unsupported = () => fail("This tab uses custom startup options. Reopen it with Codex itself.");
  for (let i = at + 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") break;
    if (PLAIN.has(arg)) { out.push(arg); continue; }
    if (arg === "-i" || arg === "--image") { i++; continue; }
    if (!arg.startsWith("-") || arg.startsWith("--image=")) continue;
    const compact = arg.match(/^(-[cmpsaC])=?(.+)$/);
    const equals = arg.indexOf("=");
    const key = compact ? compact[1] : equals < 0 ? arg : arg.slice(0, equals);
    if (!VALUED.has(key)) throw unsupported();
    const value = compact ? compact[2] : equals < 0 ? argv[++i] : arg.slice(equals + 1);
    if (!value || /[\x00-\x1f\x7f]/.test(value)) throw unsupported();
    // A login override or another profile may read a different store from the one we change.
    if (key === "-p" || key === "--profile" ||
        (key === "-c" || key === "--config") && /cli_auth_credentials_store|forced_chatgpt_workspace_id|forced_login_method/.test(value)) {
      throw unsupported();
    }
    out.push(key, value);
  }
  return out.includes("--no-daemon") ? out : ["--no-daemon", ...out];
}

// Command Prompt groups with double quotes only. Inside them "" is one, and backslashes before one count double.
// PowerShell takes a comma for a list and an @ in front for a variable. Windows PowerShell also starts a program
// with the double quotes of an option as they are, and puts its own around one with a space outside quotes: there ""
// is one, as in Command Prompt, and elsewhere \" is. PowerShell 7 passes them on by itself.
function quoted(arg, shell) {
  const power = /powershell|pwsh/i.test(shell);
  if (/^[\w@%+=:,./-]+$/.test(arg) && !(power && /,|^@/.test(arg))) return arg;
  if (/(^|[\\/])cmd(\.exe)?$/i.test(shell)) return `"${arg.replace(/(\\*)"/g, '$1$1""').replace(/\\+$/, "$&$&")}"`;
  if (/powershell/i.test(shell)) arg = /\s/.test(arg) ? arg.replace(/(\\*)"/g, '$1$1""').replace(/\\+$/, "$&$&") : arg.replace(/(\\*)"/g, '$1$1\\"');
  return `'${arg.replaceAll("'", power ? "''" : "'\\''")}'`;
}
export const commandLine = (args, shell) => ["codex", ...args].map(arg => quoted(arg, shell)).join(" ");

// Asks every 300 ms until `test` holds, for `ms` of real time: a slow answer counts too. `get` gets the
// time left. One that fails is asked again. → the last answer, null without one, and whether it held
async function poll(get, test, ms, { wait, clock, deadline }) {
  const end = Math.min(clock() + ms, deadline);
  let info = null;
  for (;;) {
    const remaining = end - clock();
    if (remaining <= 0) return { info, held: false };
    await wait(Math.min(300, remaining));
    const left = end - clock();
    if (left <= 0) return { info, held: false };
    try { info = await get(left); } catch { continue; }
    if (clock() >= end) return { info, held: false };
    if (test(info)) return { info, held: true };
    if (info.state !== "live") return { info, held: false };
  }
}
const realClock = () => performance.now();

// The chat id Codex prints as it closes, when the chat has a message. An earlier Codex in the same shell
// can have left one too, and the text read while Codex ran is no help: on the alternate screen it has no
// history. So only the rest of what Codex 0.180 prints ("Or run codex resume --all and select …") and the
// prompt may follow it: a line, or more when it is the chat that was `open`. → the id, null when there is
// none of this chat, false when more follows and no chat was found open: it can be this chat's or an old one
export function closedChat(text, open = null) {
  const at = text.lastIndexOf(HINT);
  const [, id, after = ""] = (at < 0 ? "" : text.slice(at)).match(/codex resume ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})([^]*)/) ?? [];
  const rest = after.replace(/^\s*Or run codex resume [^\n]*/, "");
  if (!id || /(^|[\s>$#%❯])codex(\.exe)?(\s|$)/im.test(rest)) return null;
  if (id === open || rest.split("\n").filter(line => line.trim()).length <= 1) return id;
  return open ? null : false;
}

export async function reopen({ terminal, acct, change, hc, remember, chatOf = async () => null, wait = sleep, clock = realClock, deadline = Infinity, verify = () => true }) {
  if (!/^t[0-9a-z]+$/i.test(terminal ?? "")) throw fail("Only Codex on this computer can change accounts here.");
  const get = async ms => JSON.parse(await hc(["get", terminal, "--json"], ms));
  const runs = info => info.status?.app === "codex";
  // "error" is a turn that failed, as at a usage limit: the time a change is wanted most.
  const busy = info => ["working", "blocked"].includes(info.status?.state);
  const open = await chatOf(terminal).catch(() => null);
  const start = await get();
  if (start.state !== "live" || !runs(start)) throw fail("Codex is not running in that tab any more.");
  if (busy(start)) throw fail("Codex is busy. Wait until it finishes or answer its question, then try again.");
  const options = startOptions(start.foreground?.argv ?? []);
  if (clock() >= deadline) throw fail("The account change timed out.");
  await change();
  let now = start;
  const settle = async (test, ms) => {
    const { info, held } = await poll(get, test, ms, { wait, clock, deadline });
    now = info ?? now;
    return held;
  };
  const closed = info => !runs(info) && info.foreground?.name !== start.foreground?.name;
  // The first presses close a dialog and clear a draft, if there is one.
  for (let press = 0; press < 3; press++) {
    if (clock() >= deadline) break;
    const live = await get();
    if (!runs(live) || busy(live) || live.foreground?.pid !== start.foreground?.pid) {
      throw fail("The tab changed. Check the tab before reopening Codex.");
    }
    await hc(["keys", terminal, "ctrl+c"]);
    if (await settle(closed, 3000) || now.state !== "live" || busy(now)) break;
  }
  if (now.state !== "live") throw fail("The tab closed with Codex. Open the chat again with codex resume.");
  if (!closed(now)) throw fail("The account is changed, but Codex did not close. Close it yourself and run codex resume.");
  const chat = closedChat(await hc(["read", terminal, "--lines", "5000"]), open);
  if (chat === false) throw fail("The account is changed and Codex is closed, but Herdr couldn’t tell which chat was open. Run codex resume in the tab and pick it.");
  if (!verify(acct)) throw fail("The login changed. Check the account before reopening Codex.");
  const resumedAt = Date.now();
  await hc(["send", terminal, commandLine(chat ? [...options, "resume", chat] : options, now.foreground?.name ?? "")]);
  if (!await settle(runs, 20_000)) throw fail("The account is changed, but Codex did not start again. Look at the tab.");
  if (!verify(acct)) throw fail("Couldn’t confirm the login. Check the account in Codex.");
  if (chat && remember) remember(acct, { chat, at: resumedAt });
  await hc(["label", terminal, `${LABEL}=${acct}`, `codex.pid=${now.foreground?.pid ?? ""}`]);
  return { terminal, fresh: !chat };
}

export async function open({ space, argv, acct, change, hc, app, wait = sleep, clock = realClock, deadline = Infinity, verify = () => true }) {
  startOptions(argv);
  await change();
  if (!verify(acct)) throw fail("The login changed. Check the account before opening Codex.");
  const made = JSON.parse(await app(["do", "tab.new", "--space", space, "--argv", JSON.stringify(argv)]));
  if (!made.terminal) throw fail(made.error ?? "Couldn’t open the tab.");
  // Codex reads the login as it starts: nothing may change it before that. It reports its trust question too.
  const { info, held } = await poll(async ms => JSON.parse(await hc(["get", made.terminal, "--json"], ms)),
    info => info.state === "live" && (info.status?.app === "codex" || Boolean(info.reported)), 20_000, { wait, clock, deadline });
  // The label holds for this Codex only (agent-session.mjs).
  if (held && !verify(acct)) throw fail("Couldn’t confirm the login. Check the account in Codex.");
  if (held) await hc(["label", made.terminal, `${LABEL}=${acct}`, `codex.pid=${info.foreground?.pid ?? ""}`]);
  if (!held) throw fail("The account is changed, but Codex did not start in the new tab. Look at the tab.");
  return { terminal: made.terminal };
}

async function main() {
  const value = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] ?? null; };
  // Done before codex-request.js gives up at 90 s, so that it hears what happened.
  const deadline = performance.now() + 80_000;
  const left = (ms = CALL_MS) => {
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw fail("The account change timed out. Check the tab.");
    return Math.min(ms, CALL_MS, remaining);
  };
  const acct = value("--acct"), hc = (args, ms) => program("hc", args, left(ms)), app = args => program("herdr-app", args, left());
  let switched = false;
  const change = async () => {
    const result = await switchCodexAccount(acct);
    if (!result.ok) throw fail(result.error);
    switched = true;
  };
  try {
    const terminal = value("--terminal");
    const options = { acct, change, hc, deadline, verify: signedInAs };
    const done = terminal
      ? await reopen({ ...options, terminal, remember: rememberSwitch, chatOf: async t => (await look(t)).id })
      : await open({ ...options, space: value("--space"), argv: JSON.parse(value("--argv")), app });
    console.log(JSON.stringify({ ok: true, switched, ...done }));
  } catch (error) {
    console.log(JSON.stringify({ ok: false, switched, error: error?.say ? error.message : "Couldn’t change the Codex account." }));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
