import { h_flex, v_flex, InputState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, home, run, settings, shared, setShared, window as app } from "herdr";
import { QUOTA_AGENTS, ONLINE_QUOTAS, OMP_QUOTAS, OMP_QUOTA_NETWORK, ACCOUNT_NAMES, agentOn, agentOf } from "./usage-agents.js";
import { settingsSources, POLL_SOURCES, ONLINE_CHECKS, copilotTarget, hostName, HIDDEN_QUOTAS, QUOTA_LINKS, quotaPrefs, quotaId, subscriptionName, linkTargets, sourceGroups, accountReader, rowAccounts, accountName, cleanName, cliId, isCli, isCodexCli, pollReadings, pollNative, logInToMistral, SIDEBAR_HIDDEN, CODEX_PRIMARY, HIDE_CODEX_EMAILS, codexAccountRow, withCodexLogin, hasReading, codexKey, sidebarHides, withSidebarHidden, primaryRow, canSwitchTo, codexRowAccts, codexBusy, markCodexBusy, CODEX_WAIT } from "./subscriptions.js";
import { simpleMode } from "./usage-mode.js";
import * as C from "./controls.js";
import { button, caption, input, pathRow, row, section, toggle } from "./settings-ui.js";

// In WSL mode `exec` runs in Linux, where `sh` is on the PATH and the Windows path means nothing
// (as in local-run.js). Power Tools Settings has this file too, but neither sh.js nor local-run.js.
const WSL_SWITCH = `file=$(wslpath -a -u "$1") || exit 1
case "$file" in /*) ;; *) echo "wslpath did not return an absolute script path" >&2; exit 1 ;; esac
shift
exec node "$file" "$@"`;

function runCodexSwitch(acct) {
  const file = `${appHome()}/mods/agent-usage/codex-switch.mjs`;
  if (!settings()?.wsl) return exec("node", [file, "--acct", acct], { timeout: 15000 });
  return exec("sh", ["-c", WSL_SWITCH, "sh", file.replaceAll("/", "\\"), "--acct", acct], { timeout: 15000 });
}

function change(key, id, value) {
  const next = { ...shared(key) };
  if (value) next[id] = value;
  else delete next[id];
  setShared(key, next);
}

function controls(items) {
  return h_flex().flex_wrap().gap(12).items_center().children(items);
}

function labeledSwitch(t, id, label, title, on, click) {
  return h_flex().gap(7).items_center().child(caption(t, label)).child(toggle(t, id, title, on, click));
}

// A name belongs to the account, not to the row: it stays when another app reads the account or
// you sign in to it again. Saved under the plan once that is known, an earlier name is replaced.
function saveName({ key, bare }, text) {
  const names = { ...shared(ACCOUNT_NAMES) }, name = cleanName(text);
  delete names[key];
  if (bare) delete names[bare];
  if (name) names[key] = name;
  setShared(ACCOUNT_NAMES, Object.keys(names).length ? names : null);
}

// Name… beside a row whose account is known, and the field it opens. The field holds the real
// name, so with names hidden there is neither.
function nameControls(view, t, id, account, name, prefs) {
  if (!account || prefs.masked || view.helpers?.names === false) return [];
  const own = accountName(prefs.names, account);
  const done = cx => { view.naming = null; view.handle?.focus(); cx.notify(); };
  const naming = view.naming;
  if (naming?.id !== id) {
    return [button(t, "name-" + id, own ? "Rename…" : "Name…", cx => {
      const field = InputState.new({ value: own ?? "", placeholder: "Name" });
      const save = cx => { saveName(view.naming.account, field.value()); done(cx); };
      field.on("submit", (_e, cx) => save(cx));
      view.naming = { id, key: account.key, account, field, save };
      field.focus();
      cx.notify();
    }).accessibility_label(`${own ? "Rename" : "Name"} ${name}…`)];
  }
  naming.account = account; // Its `bare` can change while the field is open, as plans come and go.
  return [v_flex().w(150).child(input(t, naming.field)),
    ...(own ? [button(t, "name-remove-" + id, "Remove name", cx => { saveName(account, ""); done(cx); })] : []),
    button(t, "name-cancel-" + id, "Cancel", done),
    button(t, "name-save-" + id, "Save", naming.save, null, true)];
}

function age(at, now) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  return minutes >= 1440 ? `${Math.floor(minutes / 1440)} d ago`
    : minutes >= 60 ? `${Math.floor(minutes / 60)} h ago` : minutes ? `${minutes} min ago` : "just now";
}

const CHECK_DEADLINE = 150_000;

// The settings view may be the only overlay still alive after a check was
// interrupted. Wake it once at the next deadline, without starting a poll.
function scheduleCheckDeadline(view, cx, now) {
  const deadlines = (shared(ONLINE_CHECKS) ?? []).filter(c => c.ok == null)
    .map(c => c.started + CHECK_DEADLINE).filter(end => end > now);
  const next = deadlines.length ? Math.min(...deadlines) : null;
  if (next === view.checkDeadline) return;
  view.checkDeadline = next;
  if (!next) return;
  cx.spawn(async task => {
    await task.sleep(next - now);
    if (view.checkDeadline === next) {
      view.checkDeadline = null;
      task.notify();
    }
  });
}

// "" while online checks are off: the switch beside it says so. `failed` gets the lines about a
// check that failed.
function checkStatus(online, enabled, masked, now, failed = []) {
  if (shared(online.key) !== true) return "";
  if (!enabled) return "Online checks are paused.";
  const checks = (shared(ONLINE_CHECKS) ?? []).filter(c => c.id === online.id);
  if (!checks.length) return "Online checks on. Open Agent Usage and press R for the first check.";
  let retry = false;
  const lines = checks.map(c => {
    const host = hostName(c.host, masked);
    if (c.ok) return `${host} · quota received ${age(c.success, now)}`;
    const pending = c.ok == null && now - c.started < CHECK_DEADLINE;
    if (!pending && !c.signedOut) retry = true;
    const status = pending ? "Checking…" : (c.signedOut ? "Signed out · checked" : c.ok == null ? "Check interrupted" : "No quota returned") + " " + age(c.started, now);
    const line = `${host} · ${status}${c.success ? " · last success " + age(c.success, now) : ""}`;
    if (!pending && !c.signedOut) failed.push(line);
    return line;
  });
  // What the person installs and signs in to: for these two, `method` is the command that is run.
  const program = { agy: online.name, mistral: online.name + " CLI" }[online.id] ?? online.method;
  if (retry) lines.push(`Check that ${program} is installed and signed in. Press R in Agent Usage to retry.`);
  return lines.join("\n");
}

function linkPage(view, t, source, targets, cache, prefs, name) {
  const back = cx => {
    view.linking = null;
    view.handle?.focus();
    cx.notify();
  };
  const page = v_flex().w_full().gap(14)
    .child(h_flex().child(button(t, "back-subscriptions", "Back to subscriptions", back)));
  const { id, cacheTarget } = view.linking;
  if (!source || !targets.length || (isCli(id) && cacheTarget !== copilotTarget(cache))) {
    return page.child(caption(t, "The available sources changed. Go back and check the accounts again.", t.ansi1));
  }
  page.child(section(t, "Link " + name(id),
    "Choose a subscription only if you’ve confirmed it uses the same account. Each window uses the freshest available reading. The combined quota has no project estimates."));
  if (isCli(id)) page.child(caption(t, "Copilot CLI doesn’t identify your login. Unlink before you change CLI accounts on this machine."));
  for (const target of targets) {
    const hidden = prefs.hidden[target] === true;
    const host = isCli(id) ? `Cache · ${hostName(cache.cacheMachine, prefs.masked)}. ` : "";
    const detail = hidden ? "Hidden. Linking will turn Show on for the combined subscription."
      : "Show here controls both sources after linking.";
    const replaces = prefs.links[target];
    // A self-link (Keep separate) is no unavailable link: it stays.
    const stale = replaces && replaces !== target;
    const warning = stale ? " Linking here removes this source’s unavailable link." : "";
    page.child(row(t, name(target), host + detail + warning,
      button(t, "confirm-" + target, hidden ? "Same account · link and show" : "Same account", cx => {
        // The confirmation may outlive a file scan or a change in permissions.
        const current = settingsSources(shared);
        const live = quotaPrefs(shared);
        if (live.links[target] !== replaces || live.links[id] !== prefs.links[id] ||
            (live.hidden[target] === true) !== hidden) return back(cx);
        if (isCli(id)) {
          if (!live.copilotOnline || !agentOn(shared, "copilot") || cacheTarget !== copilotTarget(current.copilot) ||
              !current.online?.some(q => cliId(q) === id)) return back(cx);
        } else {
          const files = [...(current.quotas ?? []), ...live.codexSources];
          const q = files.find(item => quotaId(item) === id);
          if (!q || !linkTargets(q, files, live.links).includes(target) ||
              files.some(item => quotaId(item) !== id && live.links[quotaId(item)] === id)) return back(cx);
        }
        const links = { ...live.links, [id]: cacheTarget ?? target };
        if (stale) delete links[target];
        if (hidden) change(HIDDEN_QUOTAS, target, false);
        setShared(QUOTA_LINKS, links);
        back(cx);
      }), target));
  }
  return page;
}

export function subscriptionSettings(view, t, cx) {
  if (view.guide || view.setup === "claude" || view.setup === "pi") return localSetup(view, t);
  const prefs = quotaPrefs(shared);
  const limits = settingsSources(shared);
  const quotas = [...(limits.quotas ?? []), ...prefs.codexSources];
  const now = Date.now();
  if (cx) scheduleCheckDeadline(view, cx, now);
  const cliRows = prefs.copilotOnline && agentOn(shared, "copilot") ? limits.online ?? [] : [];
  const value = id => agentOn(shared, id) ? limits[id] : null;
  const cache = value("copilot");
  const cacheTarget = copilotTarget(cache);
  const localCodexLogin = typeof limits.codexLogin === "string" && limits.codexLogin ? limits.codexLogin : null;
  const codexValue = withCodexLogin(value("codex"), localCodexLogin);
  const readings = pollReadings(value("claude"), codexValue, now, cache, value("agy"), limits.quotas ?? [], { ...prefs, showHidden: true }, cliRows, value("mistral"));
  const sources = new Map([...quotas.map(q => [quotaId(q), q]), ...cliRows.map(q => [cliId(q), q])]);
  const targets = id => isCli(id) ? (cacheTarget ? ["copilot"] : []) : linkTargets(sources.get(id), quotas, prefs.links);
  // The groups both views draw: links, then the same account (subscriptions.js).
  const native = pollNative(value("claude"), codexValue, now);
  const groups = sourceGroups(native, quotas, prefs);
  const known = rowAccounts(native, quotas, groups), accountOf = accountReader(native, quotas);
  // Each source says which app it is, also under a name its account has. One with its own row has
  // that row's account, or none where the row holds two.
  const account = id => known.get(id) ?? (groups.get(id)?.id === id ? null : accountOf(sources.get(id)));
  // A saved Codex account's own id has a part of its email: its label stands instead.
  const name = id => {
    const own = accountName(prefs.names, account(id)), q = sources.get(id);
    return !own && !prefs.masked && q?.source === "vscode" && q.label ? q.label : subscriptionName(id, prefs.masked, own);
  };
  // The field closes when its row is another account's now, or names are hidden: Escape then has
  // nothing to go back from (settings.js, hasStep()).
  if (view.naming && (prefs.masked || known.get(view.naming.id)?.key !== view.naming.key)) view.naming = null;
  const naming = id => nameControls(view, t, id, known.get(id), name(id), prefs);
  const destination = id => {
    const saved = prefs.links[id];
    if (isCli(id)) return cacheTarget && saved === cacheTarget ? "copilot" : null;
    const g = groups.get(id);
    return g?.how === "link" ? g.id : null;
  };
  const merged = id => groups.get(id)?.how === "auto" ? groups.get(id).id : null;
  const incoming = new Map();
  for (const id of sources.keys()) {
    const target = destination(id) ?? merged(id);
    if (!target) continue;
    if (!incoming.has(target)) incoming.set(target, []);
    incoming.get(target).push(name(id) + (merged(id) ? " (same account)" : ""));
  }
  // A hidden source stays out of the automatic merge: say where it would go once shown.
  const whenShown = id => {
    if (prefs.hidden[id] !== true || !(sources.get(id)?.acct || sources.get(id)?.plan)) return null;
    const g = sourceGroups(native, quotas, { ...prefs, hidden: { ...prefs.hidden, [id]: false } }).get(id);
    return g?.how === "auto" ? g.id : null;
  };
  const combined = id => {
    const names = incoming.get(id);
    if (!names) return "";
    const r = readings.find(r => r.id === id);
    const windows = r?.week && r.fiveHour && r.weekFrom !== r.shortFrom
      ? ` Weekly from ${name(r.weekFrom)}, five-hour from ${name(r.shortFrom)}.` : "";
    return `Includes ${names.join(", ")}. Show controls the combined subscription.${windows}`;
  };
  if (view.linking) {
    const id = view.linking.id;
    return linkPage(view, t, sources.get(id), sources.has(id) && !incoming.has(id) ? targets(id) : [], cache, prefs, name);
  }
  const content = v_flex().w_full().gap(22);
  const simple = view.helpers?.simple !== false && simpleMode(shared);
  const views = simple ? "limits dialog and sidebar" : "dashboard and sidebar";
  const visibility = id => labeledSwitch(t, "visible-" + id, "Show", "Show " + name(id) + " on the " + views,
    prefs.hidden[id] !== true, () => change(HIDDEN_QUOTAS, id, !prefs.hidden[id]));
  const sidebarVisibility = id => !codexAccountRow(id) ? null : labeledSwitch(t, "sidebar-" + id, "Sidebar",
    "Show " + name(id) + " in the usage sidebar", !sidebarHides(prefs.sidebarHidden, id, acctOf(id), quotas), () => {
      const live = shared(SIDEBAR_HIDDEN);
      setShared(SIDEBAR_HIDDEN, withSidebarHidden(live, id, acctOf(id), quotas, !sidebarHides(live, id, acctOf(id), quotas)));
    });
  const acctOf = id => (id === "codex" ? codexRowAcct() : sources.get(id)?.acct) ?? null;
  // Among the rows that are drawn: a source merged or linked into another one has none.
  const rowAccts = codexRowAccts(codexValue, limits.quotas ?? [], prefs);
  const drawn = ["codex", ...[...sources.keys()].filter(sid => codexAccountRow(sid) && !destination(sid) && !merged(sid))];
  const isPrimary = id => id === primaryRow(prefs.codexPrimary,
    drawn.map(sid => [sid, acctOf(sid) ?? (sid === "codex" ? null : rowAccts.get(sid))]), quotas);
  const primaryChoice = id => !codexAccountRow(id) ? null : button(t, "primary-" + id,
    isPrimary(id) ? "Primary" : "Set primary", () => setShared(CODEX_PRIMARY, codexKey(id, acctOf(id))), null, isPrimary(id));
  const loginAcct = () => localCodexLogin;
  const codexRowAcct = () => {
    const fromNative = typeof value("codex")?.acct === "string" && value("codex").acct ? value("codex").acct : null;
    const fromSources = [...sources.entries()]
      .filter(([sid, q]) => groups.get(sid)?.id === "codex" && typeof q?.acct === "string" && q.acct)
      .map(([, q]) => q.acct);
    const all = new Set([...(fromNative ? [fromNative] : []), ...fromSources]);
    if (all.size === 1) return [...all][0];
    // A reading of an unknown account stays unnamed.
    return fromNative ?? (hasReading(value("codex")) ? null : loginAcct());
  };
  const switchChoice = (id, q) => {
    if (!codexAccountRow(id) || typeof q?.acct !== "string" || !q.acct) return null;
    const login = loginAcct();
    const signedIn = Boolean(login && q.acct === login);
    if (signedIn) return button(t, "switch-" + id, "Signed in", () => {}, null, true);
    if (!canSwitchTo(q.acct, quotas)) return null;
    return button(t, "switch-" + id, view.codexSwitchBusy === id ? "Switching…" : "Use this account", cx => {
      if (checking() || view.codexSwitchBusy) return;
      if (codexBusy(shared)) { view.codexSwitchError = CODEX_WAIT; cx.notify(); return; }
      view.codexSwitchBusy = id;
      const free = markCodexBusy(shared, setShared, 20_000); // longer than the helper may take
      view.codexSwitchError = null;
      cx.notify();
      cx.spawn(async (cx) => {
        try {
          const result = await runCodexSwitch(q.acct);
          let doc = null;
          try { doc = JSON.parse(result.stdout || ""); } catch { doc = null; }
          if (result.code !== 0 || doc?.ok !== true) throw new Error(typeof doc?.error === "string" ? doc.error : "Could not switch the Codex account.");
          // Track the new local login and wake polling without relabeling existing quota windows.
          const at = Date.now();
          setShared(POLL_SOURCES, { ...shared(POLL_SOURCES), codexLogin: q.acct, codexLoginAt: at, codexSwitchAt: at });
          view.codexSwitchNote = "Codex now uses this account. Restart open Codex sessions.";
        } catch (error) {
          view.codexSwitchError = String(error?.message ?? error);
        } finally {
          free();
          view.codexSwitchBusy = null;
          cx.notify();
        }
      });
    });
  };
  const setupLink = (id, label) => button(t, "setup-" + id, label, cx => {
    view.setup = id;
    view.handle?.focus();
    cx.notify();
  });
  const subs = section(t, simple ? "Limits dialog and sidebar" : "Dashboard and sidebar", simple
    ? "Hidden limits still update. Simple mode checks only this computer. Returning to the dashboard also allows online checks on connected machines."
    : "Hidden limits still update. Online checks run here and on connected machines. They’re off by default.",
    controls([setupLink("claude", "Set up Claude"), setupLink("pi", "Set up Pi")]));
  for (const a of QUOTA_AGENTS) {
    if (a.id === "mistral" && view.helpers?.mistral === false) {
      subs.child(caption(t, "Update Agent Usage to check Mistral Vibe limits."));
      continue;
    }
    const matches = readings.filter(r => a.id === "agy" ? r.id.startsWith("agy:") : r.id === a.id);
    const resets = matches.flatMap(r => [r.week, r.fiveHour, ...(r.shorts ?? []), r, ...Object.values(r.free ?? {})])
      .map(r => r?.resets).filter(Boolean);
    const expired = resets.length && resets.every(time => time <= now);
    const online = ONLINE_QUOTAS.find(q => q.id === a.id);
    const actions = [], failed = [];
    const enabled = agentOn(shared, a.id);
    let detail = !enabled ? "To read this agent, turn it on in Collection." : a.limit;
    if (a.id === "claude" && view.helpers?.claudeOnline === false) {
      detail += "\nUpdate Agent Usage to check Claude limits online.";
    } else if (online) {
      const { key, name } = online;
      const allowed = shared(key) === true;
      if (enabled && a.id === "claude") detail = "The statusline provides limits offline. Check online for Fable and a weekly limit if you have no statusline.";
      if (enabled && a.id === "codex") detail = "Sessions offline or ChatGPT via Codex CLI.";
      if (enabled && a.id === "agy" && allowed) detail = "Show controls all Agy model groups.";
      if (enabled && (a.id === "agy" || a.id === "mistral") && !allowed) detail = "Limits require an online check. Usage works offline.";
      if (enabled && a.id === "copilot" && cache?.at) {
        detail = `${cacheTarget ? "Cache" : "Session reading"} · ${hostName(cache.cacheMachine, prefs.masked)}`;
      }
      const status = checkStatus(online, enabled, prefs.masked, now, failed);
      if (status) detail += "\n" + status;
      if (a.id === "mistral" && prefs.mistralSignedOut) {
        actions.push(button(t, "mistral-login", "Log in", () => {
          // Settings and the Agent Usage dialog beneath it would cover the sign-in space.
          if (view.overlay) closeOverlay(view.overlay);
          if (view.usageOverlay) closeOverlay(view.usageOverlay);
          logInToMistral(run, setShared, home());
        }));
      }
      actions.push(labeledSwitch(t, "online-" + a.id, "Check online", "Allow online " + name + " quota checks via " + online.method,
        allowed, () => setShared(key, shared(key) !== true)));
    }
    if (expired) detail += "\nWaiting for a new reading after reset.";
    if (incoming.has(a.id)) detail += "\n" + combined(a.id);
    actions.push(...naming(a.id), visibility(a.id));
    if (a.id === "codex") {
      const sidebar = sidebarVisibility("codex");
      const primary = primaryChoice("codex");
      const changeAccount = switchChoice("codex", { acct: codexRowAcct() });
      if (changeAccount) actions.push(changeAccount);
      if (sidebar) actions.push(sidebar);
      if (primary) actions.push(primary);
      actions.push(labeledSwitch(t, "codex-emails", "Emails", "Show the email of each Codex account", shared(HIDE_CODEX_EMAILS) !== true && shared("names.hidden") !== true, () => setShared(HIDE_CODEX_EMAILS, shared(HIDE_CODEX_EMAILS) !== true)));
    }
    subs.child(row(t, accountName(prefs.names, known.get(a.id)) ? name(a.id) : online?.name ?? a.name, detail, controls(actions), a.id, failed));
    if (a.id === "claude" && view.helpers?.claudeOnline !== false) for (const { id } of prefs.claudeSources) {
      if (id !== "claude") subs.child(row(t, name(id), "Separate weekly limit from Claude Code.", controls([visibility(id)]), id));
    }
  }
  const accounts = section(t, "Additional sources",
    (simple ? "To refresh local limits, open Agent Usage and press R." : "To refresh, press R in Agent Usage.") +
      " Sources that name their account merge with the same account by themselves. Link others only for the same account." +
      " Codex accounts saved in VS Code for personal and work use are listed by email. Hide names conceals those addresses.");
  if (!sources.size) accounts.child(C.message(t, "No additional readings yet. For Pi, send a message after setup. Some replies contain no limits."));
  const sourceName = id => {
    const q = sources.get(id);
    if (!prefs.masked && shared(HIDE_CODEX_EMAILS) !== true && typeof q?.email === "string" && q.email.includes("@")) return q.email;
    return name(id);
  };
  const sourceProvider = (id, q) => q?.provider ?? (isCli(id) ? "copilot" : isCodexCli(id) || id.startsWith("q:codex:") || id.startsWith("cli:codex:") ? "codex" : id.startsWith("q:") ? id.split(":")[1] : "other");
  const grouped = new Map();
  const addGrouped = (provider, item) => {
    if (!grouped.has(provider)) grouped.set(provider, []);
    grouped.get(provider).push(item);
  };
  for (const [id, q] of sources) addGrouped(sourceProvider(id, q), { id, q });
  for (const [id, target] of Object.entries(prefs.links)) {
    if (sources.has(id) || !(id.startsWith("q:") || isCli(id) || isCodexCli(id))) continue;
    addGrouped(sourceProvider(id), { id, target, missing: true });
  }
  const providerOrder = ["codex", ...QUOTA_AGENTS.map(a => a.id).filter(id => id !== "codex")];
  const providers = [...providerOrder.filter(id => grouped.has(id)), ...[...grouped.keys()].filter(id => !providerOrder.includes(id))];
  for (const provider of providers) {
    accounts.child(caption(t, agentOf(provider)?.name ?? provider, t.foreground).font_semibold());
    for (const item of grouped.get(provider)) {
      const { id } = item;
      if (item.missing) {
        const target = item.target;
        const detail = target === id ? "Unavailable · kept separate"
          : isCodexCli(id) ? "Previous Codex login or unavailable CLI · saved link to " + name(target)
          : isCli(id) ? "CLI unavailable · saved Copilot link" : `Unavailable · linked to ${name(target)}`;
        accounts.child(row(t, sourceName(id), detail, button(t, "unlink-" + id, "Unlink", () => change(QUOTA_LINKS, id, null)), id));
        continue;
      }
      const q = item.q;
      const saved = prefs.links[id];
      const self = saved === id;
      const dest = destination(id);
      const auto = merged(id);
      const pending = whenShown(id);
      const actions = [];
      if (saved && !self) actions.push(button(t, "unlink-" + id, "Unlink", () => change(QUOTA_LINKS, id, null)));
      // A self-link is the owner's "keep separate": it only turns the automatic merge off.
      if (auto) actions.push(button(t, "separate-" + id, "Keep separate", () => change(QUOTA_LINKS, id, id)));
      if (self) actions.push(button(t, "merge-" + id, "Merge automatically", () => change(QUOTA_LINKS, id, null)));
      if (!dest && !auto && !incoming.has(id) && targets(id).length) {
        actions.push(button(t, "link-" + id, saved && !self ? "Review link…" : "Link…", cx => {
          view.linking = { id, cacheTarget: isCli(id) ? cacheTarget : null };
          view.handle?.focus();
          cx.notify();
        }));
      }
      if (!dest && !auto) actions.push(...naming(id), visibility(id));
      if (!dest && !auto && q.provider === "codex") {
        const sidebar = sidebarVisibility(id);
        const primary = primaryChoice(id);
        const changeAccount = switchChoice(id, q);
        if (changeAccount) actions.push(changeAccount);
        if (sidebar) actions.push(sidebar);
        if (primary) actions.push(primary);
      }
      const reset = Math.max(q.week?.resets ?? 0, q.fiveHour?.resets ?? 0, q.resets ?? 0,
        q.free?.chat?.resets ?? 0, q.free?.completions?.resets ?? 0);
      const state = q.unlimited ? "Unlimited" : reset <= now ? "Awaiting reading"
        : (now - q.at >= 21_600_000 ? "Stale · " : "Read ") + age(q.at, now);
      const association = dest ? `Linked to ${name(dest)} · ${prefs.hidden[dest] ? "hidden" : "shown"} there`
        : auto ? `Merged automatically with ${name(auto)} (same account) · ${prefs.hidden[auto] ? "hidden" : "shown"} there`
        : incoming.has(id) ? combined(id)
        : self ? "Kept separate"
        : pending ? `Same account as ${name(pending)} · merges when shown`
        : isCodexCli(id) && !q.key ? "Separate · CLI returned no account ID"
        : isCli(id) && !cacheTarget ? "Separate · no identifiable cache"
        : saved ? (isCli(id) ? "Cache changed. Confirm the account again." : "Linked source unavailable")
        : "Unlinked";
      accounts.child(row(t, sourceName(id), `${association} · ${state}`, controls(actions), id));
    }
  }
  if (view.codexSwitchError) content.child(caption(t, view.codexSwitchError, t.ansi1));
  else if (view.codexSwitchNote) content.child(caption(t, view.codexSwitchNote));
  return content.child(subs).child(ompCard(t)).child(accounts).child(localSetup(view, t));
}

// omp records the limits of its own Claude and ChatGPT logins. The collector writes them as
// quota files on this computer, which merge with the subscription of the same account.
function ompCard(t) {
  const recorded = shared(OMP_QUOTAS) !== false, online = shared(OMP_QUOTA_NETWORK) === true;
  return section(t, "omp", "Limits omp keeps for its Claude and ChatGPT logins, from this computer. Each joins the subscription of the same account.")
    .child(row(t, "Recorded limits", "Reads the snapshots omp already keeps, up to an hour old. Contacts no service, only your omp login server if you have one.",
      labeledSwitch(t, "omp-quotas", "Read", "Read omp's recorded limits", recorded, () => setShared(OMP_QUOTAS, !recorded))))
    .child(row(t, "Online limits", "Asks omp for fresh limits. omp then contacts every service it has a login or API key for, not only Anthropic and OpenAI." +
      (recorded ? "" : "\nTurn on recorded limits to use it."),
      labeledSwitch(t, "omp-network", "Check online", "Allow omp to check limits online", online, () => setShared(OMP_QUOTA_NETWORK, !online))));
}

// Keep the real file names for copying. During screen sharing hide both the
// user's home and any custom Herdr home, including paths outside that home.
function setupPaths() {
  const windows = app()?.platform === "windows";
  const hidden = shared("names.hidden") === true;
  const path = (root, suffix, maskedRoot) => {
    const full = root.replace(windows ? /[\\/]+$/ : /\/+$/, "") + "/" + suffix;
    const value = windows && /^[A-Za-z]:|^\\\\/.test(full) ? full.replaceAll("/", "\\") : full;
    return { value, display: hidden ? maskedRoot + "/" + suffix : value };
  };
  return {
    hidden, windows,
    claude: path(appHome(), "mods/agent-usage/claude-statusline.mjs", "…"),
    settings: path(home(), ".claude/settings.json", "~"),
    pi: path(appHome(), "mods/agent-usage/pi-quotas.js", "…"),
    destination: path(home(), ".pi/agent/extensions/pi-quotas.js", "~"),
  };
}

function localSetup(view, t) {
  const paths = setupPaths();
  const setup = v_flex().w_full().gap(18).flex_none();
  const copy = (key, label, text) => button(t, key, view.copied === key ? "Copied" : label, cx => {
    cx.write_to_clipboard(text);
    view.copied = key;
    cx.notify();
    cx.timer.after(2200, cx => { if (view.copied === key) { view.copied = null; cx.notify(); } });
  });
  const file = paths.claude.value;
  const quoted = paths.windows ? '"' + file.replaceAll("\\", "/") + '"' : "'" + file.replaceAll("'", "'\\''") + "'";
  const config = { statusLine: { type: "command", command: "node " + quoted } };
  const focused = view.setup === "claude" || view.setup === "pi";
  const guide = view.helpers?.claude !== false && button(t, "claude-guide",
    view.guide ? (focused ? "Back to Claude setup" : "Back to subscriptions") : "Custom statusline", cx => {
      view.guide = !view.guide;
      view.handle?.focus();
      cx.notify();
    });
  if (view.guide && view.helpers?.claude !== false) {
    const example = { statusLine: { type: "command", command: config.statusLine.command + " -- node /path/to/previous.mjs" } };
    return v_flex().w_full().gap(14)
      .child(h_flex().child(guide))
      .child(section(t, "Keep your current display", "If your statusline already writes the Agent Usage cache, keep it as it is.")
        .when(paths.windows, el => el.child(caption(t, "On Windows, use an .exe or node with a script path. The wrapper can’t run .cmd or .bat files directly.")))
        .child(row(t, "Wrap your command",
          "Replace node /path/to/previous.mjs in the example with your executable and arguments. Put pipes or redirects in a separate script. Merge statusLine into ~/.claude/settings.json. The helper forwards the original input.",
          copy("claude-example", "Copy example", JSON.stringify(example, null, 2)))))
      .child(section(t, "Write your own cache", "Read the statusline JSON from stdin. Save ~/.claude/statusline/.usage-cache.json after a reply. Print your normal display to stdout.")
        .child(row(t, "From Claude Code to the cache", fields, copy("claude-format", "Copy format guide", cacheGuide)))
        .child(caption(t, "Use percentages from 0 to 100 and Unix milliseconds. Skip missing windows. If neither is present, leave the file alone.")))
      .child(caption(t, "Restart Claude Code, send a message and refresh Agent Usage. Only replies with rate limits can update the cache."));
  }
  if (focused) setup.child(h_flex().child(button(t, "back-subscriptions", "Back to subscriptions", cx => {
    view.setup = null;
    view.handle?.focus();
    cx.notify();
  })));
  const notice = paths.hidden ? " Paths are hidden on screen. Copy uses the full paths." : "";
  if (view.setup !== "pi") {
    const claude = section(t, "Claude Code statusline", "Already seeing limits? Keep your setup. If you have a statusLine command, choose Custom statusline to keep your display. Only use Copy JSON for a new statusline. Merge just the statusLine entry and keep your other settings." + notice);
    if (view.helpers?.claude !== false) {
      claude.child(pathRow(t, "Claude Code settings file", paths.settings.display,
        controls([guide, copy("claude", "Copy JSON", JSON.stringify(config, null, 2))])))
        .child(pathRow(t, "Helper used by the copied command", paths.claude.display,
          copy("claude-path", "Copy path", paths.claude.value)))
        .child(caption(t, "Restart Claude Code and send a message. Open Agent Usage and press R. Session history works without this step."));
    } else claude.child(caption(t, "Update Agent Usage to install the Claude Code helper."));
    setup.child(claude);
  }
  if (view.setup === "claude") return setup;
  const pi = section(t, "Pi extension", "Copy the file itself to Pi’s extensions folder. The buttons only copy paths." + notice);
  if (view.helpers?.pi !== false) {
    pi.child(pathRow(t, "1. Copy this file", paths.pi.display, copy("pi", "Copy source path", paths.pi.value)))
      .child(pathRow(t, "2. Save the copy here", paths.destination.display, copy("pi-destination", "Copy destination path", paths.destination.value)))
      .child(caption(t, "Create the extensions folder if needed. Keep the filename pi-quotas.js."))
      .child(row(t, "3. Using multiple Pi profiles?",
        "Set PI_HERDR_ACCOUNT before starting Pi. Use a unique label like work or personal. Profiles with the same or no label overwrite readings and share links for that provider.",
        copy("pi-account", "Copy variable name", "PI_HERDR_ACCOUNT")))
      .child(caption(t, "Use 1–24 lowercase letters, digits or dashes. Start with a letter or digit. Invalid labels prevent saving."))
      .child(row(t, "4. Reload Pi and check for a reading", "Restart Pi if you set a label. Otherwise run /reload in Pi. Send a message. Open Agent Usage and press R. Look for Pi under Subscriptions → Additional sources.",
        copy("pi-reload", "Copy /reload", "/reload")))
      .child(caption(t, "Pi saves limits only when replies include them. If OpenAI omits them, enable Check online for Codex with the same ChatGPT login in Codex CLI. Copy the file again after updates."));
  } else pi.child(caption(t, "Update Agent Usage to install the Pi helper."));
  return setup.child(pi);
}

const fields = `rate_limits.seven_day.used_percentage → sevenDay
rate_limits.seven_day.resets_at × 1000 → sevenDayResets
rate_limits.five_hour.used_percentage → fiveHour
rate_limits.five_hour.resets_at × 1000 → fiveHourResets`;

const cacheGuide = `Agent Usage reads ~/.claude/statusline/.usage-cache.json
Read Claude Code's statusline JSON from stdin. Keep your normal display on stdout.
Map these fields to a JSON object in the cache file.

${fields}

Percentages are numbers from 0 to 100. Reset times are Unix milliseconds.
Omit missing windows. Leave the cache alone when neither window is present.
Replace the file atomically. The dates below are examples. Use the actual reset times.

Example cache
{"sevenDay":42,"sevenDayResets":1800259200000,"fiveHour":11,"fiveHourResets":1800007200000}
`;
