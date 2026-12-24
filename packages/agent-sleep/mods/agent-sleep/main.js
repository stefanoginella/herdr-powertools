// Agent Sleep: an agent idle for hours is stopped and its tab waits (rest.sh); coming back to the
// tab resumes the same conversation. This file decides when, sleep.mjs checks and does it.
//
// Headless: the layout's block is 0 px. Local terminals only, macOS and Linux. Off unless
// `agent_sleep` in shared `powertools.features` is true. A sleeping terminal has the label
// `powertools.sleep`, which lives in herdr-core and so outlasts Herdr and a restart.

import { View, div } from "gpui-kit";
import { agents, appHome, checking, exec, focused, nextCommand, notify, panes, shared, spaces, terminals, window } from "herdr";

const LABEL = "powertools.sleep";
const TICK_MS = 500, SWEEP_MS = 5 * 60000, AT_ONCE = 5, DEFAULT_HOURS = 12;

const prefs = () => shared("powertools.features") ?? {};
const enabled = () => prefs().agent_sleep === true && window()?.platform !== "windows";
const hours = () => Number(prefs().agent_sleep_hours) || DEFAULT_HOURS;
const local = (address) => Boolean(address) && !address.includes("/");
const sleepers = () => terminals().filter((t) => local(t.address) && t.labels?.[LABEL]).map((t) => t.address);

export default class AgentSleep extends View {
  init(_props, cx) {
    this.busy = new Set(); // addresses sleep.mjs is working on
    this.stay = new Set(); // on screen and not to be resumed by itself until the tab is left
    this.unsure = new Set(); // running, but not seen in the saved conversation: next look with the next sweep
    this.tab = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const [action, address] = (await nextCommand()).split(":"); // with an address from pane-menu
        if (action === "sleep" || action === "resume") this.act(cx, action, address ?? focused()?.terminal);
      }
    });
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.every(SWEEP_MS, (cx) => this.sweep(cx));
  }

  async helper(addresses, ...args) {
    for (const a of addresses) this.busy.add(a);
    try {
      const r = await exec("node", [`${appHome()}/mods/agent-sleep/sleep.mjs`, ...args, ...addresses], { timeout: 280000 });
      if (r.code !== 0) throw new Error("sleep.mjs failed");
      return JSON.parse(r.stdout);
    } catch {
      return { done: [], kept: Object.fromEntries(addresses.map((a) => [a, "Node.js didn't run its helper"])) };
    } finally {
      for (const a of addresses) this.busy.delete(a);
    }
  }

  // One agent, asked for by hand or by coming back to its tab. Says why when it can't.
  act(cx, action, address) {
    // What sleeps can be resumed with the feature off too.
    if ((action === "sleep" && !enabled()) || !local(address) || this.busy.has(address)) return;
    this.stay.add(address);
    cx.spawn(async () => {
      const why = (await this.helper([address], action)).kept[address];
      if (why) notify({ title: action === "sleep" ? "Agent left running" : "Agent not resumed", body: why[0].toUpperCase() + why.slice(1) + ".", level: "error" });
    });
  }

  // Agents that may sleep as far as Herdr shows. "done" is a reply not seen yet: it stays.
  candidates() {
    const all = terminals(), unread = shared("agents.unread") ?? {};
    const shown = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
    const parents = new Set(all.filter((t) => t.parent && t.state === "live").map((t) => t.parent));
    return agents().filter((a) => a.pane && local(a.address) && a.status === "idle" && !a.pinned && !a.focused
      && a.tab !== shown && !unread[a.address] && !parents.has(a.address) && !this.busy.has(a.address)).map((a) => a.address);
  }

  // The checks take a while: a dry run makes them all, then each agent is looked at again right
  // before its stop. Its tab may have been opened, it may have been pinned, or the feature turned off.
  sweep(cx) {
    this.unsure.clear();
    if (!enabled() || this.sweeping) return;
    const list = this.candidates();
    if (!list.length) return;
    this.sweeping = true;
    cx.spawn(async () => {
      const { done } = await this.helper(list, "sleep", "--dry", "--hours", String(hours()), "--max", String(AT_ONCE));
      for (const a of done) {
        if (enabled() && this.candidates().includes(a)) await this.helper([a], "sleep", "--hours", String(hours()));
      }
      this.sweeping = false;
    });
  }

  tick(cx) {
    const tab = window()?.visible === false ? null : spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id ?? null;
    const still = tab !== null && tab === this.tab; // going through tabs resumes none
    this.tab = tab;
    const here = new Set(panes().filter((p) => p.tab === tab).map((p) => p.terminal));
    for (const a of this.stay) if (!here.has(a)) this.stay.delete(a);

    const running = new Set(agents().map((a) => a.address));
    for (const a of sleepers()) {
      if (this.busy.has(a)) continue;
      // Resumed with Enter, the feature off or not: this clears its label once the conversation has
      // proved to stay. When another one runs there, its end doesn't resume this one under the person.
      if (running.has(a)) {
        if (here.has(a)) this.stay.add(a);
        if (!this.unsure.has(a)) cx.spawn(async () => { if ((await this.helper([a], "resume")).kept[a]) this.unsure.add(a); });
        continue;
      }
      this.unsure.delete(a);
      if (enabled() && still && here.has(a) && !this.stay.has(a)) this.act(cx, "resume", a);
    }
  }

  render() { return div(); }
}
