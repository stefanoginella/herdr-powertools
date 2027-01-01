// The tab bar's two menus: which Codex accounts they list, what a choice asks for, and Copy session ID.
import assert from "node:assert/strict";
import test from "node:test";
import { events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const load = (file, host, names) => functionsFrom(new URL(file, import.meta.url), host, names);
const plain = value => JSON.parse(JSON.stringify(value));
const account = (acct, label, email) => ({ provider: "codex", source: "vscode", account: acct, acct, label: `Codex · ${label}`, email, week: { pct: 1 } });
const quotas = [account("a", "Personal", "personal@example.com"), account("b", "Work", "work@example.com"), account("c", "Personal", "second@example.com")];

function setup({ state = {}, status = "idle", labels = {}, found = {}, agents = [], space = { id: "s1", active: true } } = {}) {
  const store = { "agent-usage.limits": { at: 1, quotas, codexLogin: "a" }, ...state };
  const log = { runs: [], notes: [], copied: [], closed: 0, rows: [] };
  const shared = key => store[key], setShared = (key, value) => { store[key] = value; };
  const element = () => { const el = new Proxy({}, { get: (_, name) => name === "then" ? undefined : name === "on_key_down" ? fn => { log.key = fn; return el; } : () => el }); return el; };
  const agentsHost = load("./usage-agents.js", {}, ["agentOn", "CLAUDE_QUOTA_NETWORK", "MISTRAL_QUOTA_NETWORK", "CODEX_QUOTA_NETWORK", "AGY_QUOTA_NETWORK", "COPILOT_QUOTA_NETWORK", "OMP_QUOTAS", "OMP_QUOTA_NETWORK", "ACCOUNT_NAMES", "agentOf", "QUOTA_AGENTS"]);
  const alias = load("./alias.js", {}, ["project", "machine"]);
  const subscriptions = load("./subscriptions.js", { ...agentsHost, ...alias, readSchedule: () => null }, ["settingsSources", "quotaPrefs", "quotaId", "accountReader", "accountName", "sidebarHides", "sourceGroups", "HIDE_CODEX_EMAILS", "CODEX_REQUEST", "codexBusy", "CODEX_WAIT"]);
  const accounts = load("./codex-accounts.js", { ...subscriptions, ...alias, shared, setShared }, ["codexAccounts", "askCodex", "CODEX_LABEL"]);
  // A control as a row draws it: what a screen reader hears, and whether Tab stops at it.
  const C = { control: (_t, id, action, o) => { const row = { id, action, ...o }, el = element(); log.rows.push(row); return new Proxy({}, { get: (_, name) => name === "tab_stop" ? value => { row.tab = value; return el; } : () => el }); } };
  const menus = load("./tab-menus.js", {
    ...accounts, codexBusy: subscriptions.codexBusy, CODEX_WAIT: subscriptions.CODEX_WAIT, C, shared, setShared, div: element, svg: element, image: element, v_flex: element, h_flex: element, theme: () => ({}),
    run: (...command) => log.runs.push(command), closeOverlay: () => { log.closed++; }, openOverlay() {}, notify: note => log.notes.push(note), checking: () => false,
    terminals: () => [{ address: "t1", status, labels }], spaces: () => [space], panes: () => [], knownAgents: async () => agents,
    runLocalScript: async (...call) => { log.script = call; return { stdout: JSON.stringify(found) }; },
  }, ["TabMenu", "NewTabMenu"]);
  const { cx, settle } = events();
  Object.assign(cx, { focus_handle: () => ({ focus() {} }), write_to_clipboard: text => log.copied.push(text) });
  const open = async (Kind, p) => { const menu = new Kind(); menu.init({ overlay: "o1", ...p }, cx); await settle(); menu.render(); return menu; };
  const rows = menu => plain(menu.items({}).filter(i => i.id.startsWith("account")).map(i => [i.label, i.detail, Boolean(i.on), Boolean(i.off)]));
  return { store, log, cx, rows,
    tab: (codex = true) => open(menus.TabMenu, { role: "tab", id: "tab1", space: "s1", terminal: "t1", codex }),
    fresh: () => open(menus.NewTabMenu, { role: "new-tab", keys: { tab: "T", space: "N" } }) };
}

test("a Codex tab lists the accounts and marks the one it runs on; a choice asks for the switch", async () => {
  const s = setup({ found: { id: "x", text: "x", acct: "b" } }), menu = await s.tab();
  assert.deepEqual(plain(s.log.script), ["agent-session.mjs", ["t1"], 15000]);
  assert.deepEqual(s.rows(menu), [["Personal", "personal@example.com", false, false], ["Work", "work@example.com", true, false], ["Personal", "second@example.com", false, false]]);
  menu.choose(menu.items({}).find(i => i.on), s.cx);
  assert.equal(s.store["agent-usage.codexRequest"], undefined, "the current account does nothing");
  menu.choose(menu.items({}).find(i => i.detail === "personal@example.com"), s.cx);
  assert.equal(s.store["agent-usage.codexRequest"], undefined);
  assert.equal(menu.selected, "cancel");
  assert.match(menu.items({})[0].heading, /unsent text/);
  menu.choose(menu.items({})[1], s.cx);
  const { at, ...request } = plain(s.store["agent-usage.codexRequest"]);
  assert.deepEqual(request, { acct: "a", terminal: "t1" });
  assert.ok(Number.isFinite(at));
  assert.deepEqual(s.rows(await s.tab(false)), [], "another agent's tab has no accounts");
});

test("a hidden account is left out of both menus, but not from the menu of a chat that runs on it", async () => {
  const agents = [{ key: "codex", name: "Codex", installed: true, run: ["codex"] }];
  for (const state of [{ "agent-usage.hiddenQuotas": { "q:codex:vscode:b": true } }, { "agent-usage.sidebarHidden": { "acct:b": true } }]) {
    const other = setup({ state, agents, found: { acct: "a" } });
    assert.deepEqual(other.rows(await other.tab()).map(r => r[1]), ["personal@example.com", "second@example.com"]);
    assert.deepEqual(other.rows(await other.fresh()).map(r => r[1]), ["personal@example.com", "second@example.com"]);
    const own = setup({ state, found: { acct: "b" } });
    assert.equal(own.rows(await own.tab()).find(r => r[2])[1], "work@example.com");
  }
});

test("an account linked into a row that is only hidden from the sidebar is left out too", async () => {
  const links = { "agent-usage.quotaLinks": { "q:codex:vscode:c": "q:codex:vscode:b" } };
  for (const hidden of [{ "acct:b": true }, { "q:codex:vscode:b": true }]) {
    const s = setup({ state: { ...links, "agent-usage.sidebarHidden": hidden }, found: { acct: "a" } });
    assert.deepEqual(s.rows(await s.tab()).map(r => r[1]), ["personal@example.com"]);
  }
  const shown = setup({ state: links, found: { acct: "a" } });
  assert.equal(shown.rows(await shown.tab()).length, 3);
});

test("a busy chat, or a switch under way, dims the other accounts", async () => {
  for (const options of [{ status: "working" }, { status: "blocked" }, { state: { "agent-usage.codexBusy": { terminal: "t9", at: Date.now() } } }]) {
    const s = setup({ ...options, found: { acct: "a" } }), menu = await s.tab();
    assert.deepEqual(s.rows(menu).map(r => r[3]), [false, true, true]);
    menu.choose(menu.items({}).find(i => i.off), s.cx);
    assert.equal(s.store["agent-usage.codexRequest"], undefined);
  }
  // One left by a Herdr that quit during a switch ends by itself.
  const left = setup({ state: { "agent-usage.codexBusy": { terminal: "t9", at: Date.now() - 200_000 } }, found: { acct: "a" } });
  assert.deepEqual(left.rows(await left.tab()).map(r => r[3]), [false, false, false]);
  // A turn that failed, as at a usage limit, is when a change is wanted most.
  const s = setup({ status: "error", found: { acct: "a" } });
  assert.deepEqual(s.rows(await s.tab()).map(r => r[3]), [false, false, false]);
});

test("hidden names and emails show no real one, and accounts stay apart", async () => {
  for (const key of ["names.hidden", "agent-usage.hideCodexEmails"]) {
    const s = setup({ state: { [key]: true }, found: { acct: "a" } }), rows = s.rows(await s.tab());
    assert.deepEqual(rows.map(r => r[1]), ["", "", ""]);
    assert.equal(new Set(rows.map(r => r[0])).size, 3);
    if (key === "names.hidden") assert.doesNotMatch(JSON.stringify(rows), /Personal|Work/);
  }
});

test("Copy session ID copies the reference, and says when there is none", async () => {
  const text = "Codex session x · codex://threads/x · /home/me/x.jsonl";
  const s = setup({ found: { id: "x", text } }), menu = await s.tab(false);
  menu.choose(menu.items({}).find(i => i.id === "session"), s.cx);
  assert.deepEqual([s.log.copied, s.log.closed, s.log.notes[0].body], [[text], 1, "Codex session x · codex://threads/x"]);
  const none = setup({ found: {} }), empty = await none.tab(false);
  empty.choose(empty.items({}).find(i => i.id === "session"), none.cx);
  assert.deepEqual([none.log.copied, none.log.notes[0].level], [[], "warning"]);
});

test("the + menu starts the signed-in account as usual and asks for another one", async () => {
  const agents = [{ key: "claude", name: "Claude", installed: true, run: ["claude"] }, { key: "codex", name: "Codex", installed: true, run: ["codex"] }, { key: "x", name: "X", installed: false, run: ["x"] }];
  const s = setup({ agents }), menu = await s.fresh(), items = menu.items({});
  assert.deepEqual(plain(items.map(i => i.id)), ["terminal", "agent-claude", "agent-codex", "account-a", "account-b", "account-c", "agent-x", "space", "worktree", "worktree-open"]);
  menu.choose(items[3], s.cx);
  menu.key({ key: "2" }, items, s.cx);
  menu.key({ key: "3" }, items, s.cx);
  assert.deepEqual(plain(s.log.runs), [["tab.new", { space: "s1", argv: ["codex"] }], ["tab.new", { space: "s1", argv: ["codex"] }]]);
  menu.choose(items[4], s.cx);
  const { at, ...request } = plain(s.store["agent-usage.codexRequest"]);
  assert.deepEqual(request, { acct: "b", space: "s1", argv: ["codex"] });
  const remote = setup({ agents, space: { id: "s2", active: true, machine: "vps" } });
  assert.deepEqual(remote.rows(await remote.fresh()), [], "another machine has its own login");
});

const CODEX = [{ key: "codex", name: "Codex", installed: true, run: ["codex"] }];
test("the + menu offers the one account in sight when Codex is signed in to a hidden one", async () => {
  const hidden = (...ids) => setup({ agents: CODEX, state: { "agent-usage.hiddenQuotas": Object.fromEntries(ids.map(id => ["q:codex:vscode:" + id, true])) } });
  const s = hidden("a", "c");
  assert.deepEqual(s.rows(await s.fresh()).map(r => r[0]), ["Work"]);
  const own = hidden("b", "c");
  assert.deepEqual(own.rows(await own.fresh()), [], "Codex itself starts the signed-in one");
});

test("an account hidden through the row it is linked into is left out", async () => {
  const omp = { provider: "codex", source: "omp", account: "z", week: { pct: 1 } };
  const s = setup({ agents: CODEX, state: { "agent-usage.limits": { at: 1, quotas: [...quotas, omp], codexLogin: "a" },
    "agent-usage.quotaLinks": { "q:codex:vscode:b": "q:codex:omp:z" }, "agent-usage.hiddenQuotas": { "q:codex:omp:z": true } } });
  assert.deepEqual(s.rows(await s.fresh()).map(r => r[1]), ["personal@example.com", "second@example.com"]);
});

test("no account starts while another tab changes the login, also when the change began after the menu opened", async () => {
  for (const state of [{ "agent-usage.codexBusy": { terminal: null, at: Date.now() } }, { "agent-usage.codexRequest": { acct: "b", at: Date.now() } }]) {
    const s = setup({ agents: CODEX, state });
    assert.deepEqual(s.rows(await s.fresh()).map(r => r[3]), [true, true, true]);
  }
  for (const n of [0, 1]) {
    const s = setup({ agents: CODEX }), menu = await s.fresh(), item = menu.items({}).find(i => i.id === `account-${n ? "b" : "a"}`);
    s.store["agent-usage.codexBusy"] = { terminal: "t9", at: Date.now() };
    menu.choose(item, s.cx);
    assert.deepEqual([s.log.runs, s.store["agent-usage.codexRequest"], s.log.notes[0].level], [[], undefined, "warning"]);
  }
});

test("a row that does something has a name and a role, and leaves the keyboard to the menu", async () => {
  const s = setup({ found: { acct: "b" } });
  await s.tab();
  const rows = Object.fromEntries(s.log.rows.map(row => [row.id, row]));
  assert.deepEqual(Object.keys(rows), ["menu-rename", "menu-new", "menu-session", "menu-account-a", "menu-account-b", "menu-account-c", "menu-close"]);
  assert.ok(Object.values(rows).every(row => row.name && row.role === "menu_item" && row.tab === false));
  assert.deepEqual([rows["menu-account-b"].name, Boolean(rows["menu-account-b"].action)], ["Work, work@example.com, current", false]);
});

test("loading accounts keeps New space selected", async () => {
  const s = setup(), menu = await s.fresh();
  s.log.key({ key: "down" }, s.cx);
  assert.equal(menu.selected, "space");
  menu.agents = CODEX;
  menu.render();
  s.log.key({ key: "enter" }, s.cx);
  assert.deepEqual(plain(s.log.runs), [["space.new"]]);
  assert.equal(s.store["agent-usage.codexRequest"], undefined);
});

test("cancel is the default when reopening a chat and a busy tab cannot confirm", async () => {
  const s = setup({ found: { acct: "a" } }), menu = await s.tab();
  menu.choose(menu.items({}).find(i => i.id === "account-b"), s.cx);
  menu.render();
  for (const row of s.log.rows.slice(-2)) assert.match(row.name, /unsent text/);
  s.store["agent-usage.codexBusy"] = { at: Date.now() };
  menu.choose(menu.items({})[1], s.cx);
  assert.equal(s.log.closed, 0);
  s.log.key({ key: "enter" }, s.cx);
  assert.equal(s.log.closed, 1);
  assert.equal(s.store["agent-usage.codexRequest"], undefined);
});

test("Enter follows the last arrow key even before the next draw", async () => {
  const s = setup();
  await s.fresh();
  s.log.key({ key: "down" }, s.cx);
  s.log.key({ key: "enter" }, s.cx);
  assert.deepEqual(plain(s.log.runs), [["space.new"]]);
});
