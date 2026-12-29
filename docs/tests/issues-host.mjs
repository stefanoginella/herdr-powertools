// Run the Issues panel under node: its own modules, with stand-ins for Herdr's. Elements accept
// any call and note which were made; the window, folder, layout and programs are the test's
// (`app`). No owner's app state or CLI is read.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const mod = new URL("../../packages/issues/mods/issues/", import.meta.url);
const app = globalThis.issuesApp = {};
export { app };

const element = globalThis.issuesElement = () => {
  const calls = new Set();
  app.drawn?.push(calls);
  const el = new Proxy(function () {}, {
    get: (_t, k) => k === Symbol.toPrimitive ? () => "" : (...a) => {
      calls.add(k);
      if (k === "id") calls.id = a[0];
      if (k === "on_click") calls.click = a[0];
      if (k === "on_mouse_down" && a[0] === "left") app.presses?.set(calls.id, a[1]);
      if (k === "on_action") app.actions?.set(a[0], a[1]);
      if (k === "child" && typeof a[0] === "string") app.texts?.push(a[0]);
      if (k === "when" && a[0]) a[1](el);
      return el;
    },
    apply: () => element(),
  });
  return el;
};

// The store refuses a value over 1 MiB, counted as Herdr does: JSON-encoded, quotes and escapes included.
globalThis.localStorage = { data: new Map(), getItem(k) { return this.data.get(k) ?? null; },
  setItem(k, v) {
    const size = Buffer.byteLength(JSON.stringify(v), "utf8");
    if (size > 1048576) throw new Error(`value too large: ${size} bytes`);
    this.data.set(k, v);
  } };
export const stored = globalThis.localStorage;

const dir = mkdtempSync(join(tmpdir(), "issues-"));
writeFileSync(join(dir, "herdr.mjs"), `
const a = globalThis.issuesApp;
export const run = (...args) => { a.commands.push(args); }, openOverlay = spec => { a.commands.push(["overlay", spec]); };
export const spaces = () => [{ id: "s1", active: true, folder: a.folder, machine: a.machine, tabs: [{ id: "t1" }] }], panes = () => a.panes, focused = () => a.pane;
export const knownAgents = async o => { a.asked.push(o?.on ?? null); if (a.agentsError) throw new Error(a.agentsError); return a.agents; };
export const exec = (...args) => a.exec(...args);
export const shared = name => a.shared[name], layoutOptions = () => ({});
export const theme = () => new Proxy({}, { get: () => "#000000" }), props = () => a.props ?? null;
export const setShared = (name, value) => { a.shared[name] = value; }, closeOverlay = id => { a.commands.push(["close", id]); };
export const window = () => ({ visible: a.visible, active: a.active, platform: a.platform }), layout = () => a.layout;
export const notify = spec => { a.commands.push(["notify", spec]); };
export const appHome = () => a.home, readTextFile = async path => { if (!(path in a.files)) throw new Error("no such file"); return a.files[path]; };
export const nextCommand = () => new Promise(done => { a.command = done; }), checking = () => false, keys = () => a.keymap;
`);
writeFileSync(join(dir, "kit.mjs"), `
export class View {}
const e = globalThis.issuesElement, a = globalThis.issuesApp;
export const div = e, svg = e, v_flex = e, h_flex = e, Popover = e(), Scrollbar = { vertical: () => { a.bars++; return e(); } }, TextView = e(), Input = e(), Textarea = e();
// A control: \`app.built\` maps its id to the calls made on it, in the order they are built. It needs \`app.drawn\`.
const control = { new: id => { const el = e(); a.built?.set(id, a.drawn.at(-1)); return el; } };
export const Button = control, Checkbox = control, Radio = control;
export const ScrollHandle = { new: e };
// A text field. What it is for is its placeholder, and focus() notes it in app.focus ("search" for the search field).
// say() is an event of it, for the handlers it was given.
const field = ({ value = "", placeholder = "", on = {} } = {}) => ({ value: () => value, set_value(v) { value = v; }, on(name, f) { (on[name] ??= []).push(f); }, release() { this.released = true; },
  say(name, e) { for (const f of on[name] ?? []) f(e, a.cx); },
  focus() { a.focus = placeholder.startsWith("Search") ? "search" : placeholder; }, blur() { this.left = true; } });
export const InputState = { new: field }, TextareaState = { new: o => ({ ...field(o), set_auto_grow() {} }) };
`);
for (const name of ["data.js", "controls.js", "menu.js", "main.js"]) {
  writeFileSync(join(dir, name.replace(".js", ".mjs")), readFileSync(new URL(name, mod), "utf8")
    .replace('from "herdr"', 'from "./herdr.mjs"').replace(/from "gpui-(kit|base)"/g, 'from "./kit.mjs"').replace("./data.js", "./data.mjs").replace("./controls.js", "./controls.mjs").replace("./menu.js", "./menu.mjs"));
}
export const data = await import(pathToFileURL(join(dir, "data.mjs")));
export const menu = await import(pathToFileURL(join(dir, "menu.mjs")));
const { default: Issues } = await import(pathToFileURL(join(dir, "main.mjs")));
rmSync(dir, { recursive: true, force: true });

export const settle = async () => { for (let k = 0; k < 6; k++) await new Promise(r => setTimeout(r, 0)); };

// The right panel's part of a layout, in the sheet.
export const tree = ({ hidden = false, active = "issues" } = {}) => ({ type: "row", children: [{ id: "sheet", type: "row", children: [
  { id: "panel", type: "column", hidden, children: [{ id: "panel-body", type: "stack", active, children: [
    { id: "files", type: "block" }, { id: "issues", type: "block", content: { mod: "issues" } }] }] }] }] });

// An issue as GitHub answers it, and one it waits on, blocks or belongs to, in `me/a` unless said otherwise.
export const related = (number, repo = "me/a", state = "OPEN") => ({ number, state, title: `t${number}`, url: `https://github.com/${repo}/issues/${number}`, repository: { nameWithOwner: repo } });
export const node = (number, { title = `t${number}`, names = [], ...more } = {}) => ({ number, title, url: `https://x/${number}`, body: "",
  createdAt: "2026-01-01", updatedAt: `2026-01-0${number}`, comments: { totalCount: 0 }, assignees: { nodes: [] },
  labels: { nodes: names.map(name => ({ name, color: "000000" })) }, blockedBy: { nodes: [] }, blocking: { nodes: [] }, ...more });

// A workflow run as GitHub's REST answers it (`app.runs`): a passed push to `main` of workflow 1 unless said.
export const run = (id, more = {}) => ({ id, name: "CI", workflow_id: 1, path: ".github/workflows/ci.yml", head_branch: "main", event: "push", status: "completed", conclusion: "success",
  created_at: `2026-04-${String(id % 28 + 1).padStart(2, "0")}T10:00:00Z`, html_url: `https://github.com/me/a/actions/runs/${id}`, pull_requests: [], head_repository: { full_name: "me/a" }, ...more });

// A panel in a fresh window, whose folder `/a` is the repository `me/a` (on `app.host`), on this computer
// unless `app.machine` names another. `app.agents` is what the machine's agents are said to be, and
// `app.asked` the machines asked for them. `app.platform` is this computer's system, and `app.uname`
// what `uname -s` says on any machine. A folder's git root is itself, or what `app.roots` says. `ran()` lists the programs
// run since it was last asked, `draw()` renders and `tick()` is the panel's timer.
export async function open({ kept = {}, ...state } = {}) {
  stored.data.clear();
  for (const [k, v] of Object.entries(kept)) stored.setItem(k, JSON.stringify(v));
  Object.assign(app, { folder: "/a", machine: null, host: "github.com", roots: {}, repos: {}, visible: true, active: true, layout: tree(), refs: "1", issues: [], labels: ["P1"], shared: {},
    commands: [], calls: [], texts: null, total: null, more: false, bars: 0, panes: [], pane: null, copied: undefined, focus: null, programs: [], urls: [], sleeping: null, drawn: null, built: null, presses: null, actions: null, command: null, keymap: [], bound: [],
    agents: [{ key: "claude", name: "Claude Code", run: ["claude"], installed: true }, { key: "agy", name: "Antigravity", run: ["agy"], installed: true }, { key: "codex", name: "Codex", run: ["codex"], installed: false }],
    asked: [], agentsError: null, props: null, platform: "macos", uname: "Linux", runs: [], runsFail: null, home: "/herdr-home", files: {} }, state);
  app.exec = async (cmd, args, { cwd, on } = {}) => {
    app.programs.push(`${cmd} ${args[0]}`); app.calls.push(Object.assign([...args], { cwd, on }));
    // The workflow runs: `app.runs` (REST objects); `app.runsFail` is gh's error for the read.
    if (args.some(a => /^repos\/[^/]+\/[^/]+\/actions\/runs\?/.test(a))) return app.runsFail ? { code: 1, stdout: "", stderr: app.runsFail }
      : { code: 0, stdout: JSON.stringify({ total_count: app.runs.length, workflow_runs: app.runs }), stderr: "" };
    // What a machine's system says it is: `app.uname`, or no such program when that is null.
    if (cmd === "uname") { if (app.uname === null) throw new Error("uname: no such program"); return { code: 0, stdout: `${app.uname}\n`, stderr: "" }; }
    // The repository's labels, which an unfolded card reads, are one JSON object a line.
    const out = args[0] === "rev-parse" ? app.roots[cwd] ?? cwd : args[0] === "for-each-ref" ? app.refs : args[0] === "repo" ? `https://${app.host}/${app.repos[cwd] ?? `me${cwd}`}`
      : args.some(a => /^repos\/[^/]+\/[^/]+\/labels\?/.test(a)) ? app.labels.map(name => JSON.stringify({ name, color: "000000" })).join("\n")
      : JSON.stringify({ data: { repository: { nameWithOwner: ["owner=", "name="].map(k => args.find(a => a.startsWith(k))?.slice(k.length)).join("/"), labels: { nodes: app.labels.map(name => ({ name })) }, issues: { totalCount: app.total ?? app.issues.length, pageInfo: { hasNextPage: app.more, endCursor: "next" }, nodes: app.issues } } } });
    return { code: 0, stdout: out, stderr: "" };
  };
  const cx = app.cx = { notify() {}, bind_keys(list) { app.bound.push(...list); }, open_url(url) { app.urls.push(url); }, write_to_clipboard(text) { app.copied = text; }, stop_propagation() {},
    sleep: async () => { await app.sleeping?.(); }, spawn(f) { f(cx); },
    focus_handle: () => { const h = { focus() { app.focus = h; }, is_focused: () => app.focus === h }; return h; },
    timer: { every(_ms, f) { app.tick = () => f(cx); }, after(_ms, f) { app.later = () => f(cx); } } };
  const panel = new Issues();
  panel.init({}, cx);
  await settle();
  return { panel, cx, ran: () => app.programs.splice(0), draw: async () => { panel.render(cx); await settle(); }, tick: async () => { app.tick(); await settle(); } };
}
