// The Codex accounts a tab can run on: those the VS Code Codex Accounts Manager keeps a sign-in for.
import { shared, setShared } from "herdr";
import { settingsSources, quotaPrefs, quotaId, accountReader, accountName, sidebarHides, sourceGroups, HIDE_CODEX_EMAILS, CODEX_REQUEST } from "./subscriptions.js";
import { project } from "./alias.js";

// The label codex-tab.mjs gives a terminal: the digest of the account its Codex runs on.
export const CODEX_LABEL = "codex.account";
export const askCodex = request => setShared(CODEX_REQUEST, { ...request, at: Date.now() });

// `hidden`: turned off in the settings, on the dashboard or only in the sidebar, also through the row the
// owner linked it into.
export function codexAccounts() {
  const sources = settingsSources(shared), quotas = sources.quotas ?? [], prefs = quotaPrefs(shared);
  const of = accountReader(sources, quotas), noEmail = prefs.masked || shared(HIDE_CODEX_EMAILS) === true;
  const groups = sourceGroups(sources, quotas, prefs), seen = new Set(), list = [];
  for (const q of quotas) {
    if (q?.provider !== "codex" || q.source !== "vscode" || !q.acct || seen.has(q.acct)) continue;
    seen.add(q.acct);
    const row = groups.get(quotaId(q)).id, into = quotas.find(x => quotaId(x) === row);
    const own = accountName(prefs.names, of(q)) ?? String(q.label ?? "").replace(/^Codex · /, "");
    list.push({
      acct: q.acct, name: own && prefs.masked ? project(own) : own, email: noEmail ? "" : q.email ?? "", signedIn: q.acct === sources.codexLogin,
      hidden: prefs.hidden[quotaId(q)] === true || sidebarHides(prefs.sidebarHidden, quotaId(q), q.acct, quotas)
        || row !== "codex" && (prefs.hidden[row] === true || sidebarHides(prefs.sidebarHidden, row, into?.acct, quotas)),
    });
  }
  // Two accounts can have one name: the address tells them apart, else a number.
  const names = list.map(a => a.name);
  return list.map((a, i) => ({ ...a, name: !a.name || (!a.email && names.indexOf(a.name) !== names.lastIndexOf(a.name)) ? `${a.name || "Account"} ${i + 1}` : a.name }));
}

// "Personal (me@example.com)": what a notification calls an account.
export const fullName = a => a.email ? `${a.name} (${a.email})` : a.name;
