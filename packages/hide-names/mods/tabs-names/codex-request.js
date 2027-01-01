// names: runs what a menu of Agent Usage asks for (shared `agent-usage.codexRequest`): Codex on another
// saved account, in a new tab or in the tab it is open in. Not in the original. The menu closes with its
// click and its work with it, and the tab row is always there. One at a time: Codex reads its login as it
// starts, so the next change waits until this one runs.
import { exec, notify, appHome, shared, setShared, checking } from "herdr";

export function codexRequest(view, cx) {
  const ask = shared("agent-usage.codexRequest");
  if (!ask || view.codexBusy || checking()) return;
  view.codexBusy = true;
  cx.spawn(async cx => {
    let mark = null;
    await cx.sleep(0);
    setShared("agent-usage.codexRequest", null);
    try {
      // One left from before a restart is not run.
      if (!(Date.now() - ask.at < 15_000)) return;
      mark = Date.now();
      setShared("agent-usage.codexBusy", { terminal: ask.terminal ?? null, at: mark });
      const where = ask.terminal ? ["--terminal", ask.terminal] : ["--space", ask.space, "--argv", JSON.stringify(ask.argv)];
      const result = await exec("node", [`${appHome()}/mods/agent-usage/codex-tab.mjs`, "--acct", ask.acct, ...where], { timeout: 90_000 });
      const doc = JSON.parse(result.stdout || "{}");
      // Agent Usage shows the new sign-in at once. The time counts too: a collection can have read the one before.
      const at = Date.now(), poll = shared("agent-usage.pollSources") ?? {};
      if (doc.switched) setShared("agent-usage.pollSources", { ...poll, codexLogin: ask.acct, codexLoginAt: at, codexSwitchAt: at });
      if (!doc.ok) throw new Error(doc.error ?? "Couldn’t change the Codex account.");
      if (ask.terminal) notify({ title: `Codex now uses ${ask.name}`, body: doc.fresh ? "There was no chat to reopen, so a new one started." : "The same chat is open again.", level: "success" });
    } catch (error) {
      notify({ title: "Codex account", body: String(error?.message ?? error), level: "error", timeout: 12_000 });
    } finally {
      // Only its own mark, not that of a change Agent Usage itself is making.
      if (mark && shared("agent-usage.codexBusy")?.at === mark) setShared("agent-usage.codexBusy", null);
      view.codexBusy = false;
      cx.notify();
    }
  });
}
