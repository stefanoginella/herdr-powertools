import { v_flex } from "gpui-base";
import { shared, setShared } from "herdr";
import { AGENTS, agentKey, agentOn, hasQuota, COLLECT_DEVCONTAINERS } from "./usage-agents.js";
import { row, section, toggle } from "./settings-ui.js";

export function collectionSettings(t, setup) {
  const agents = section(t, "Agents", "Choose which agents to read here and on connected machines. Turning an agent off pauses its online checks and keeps saved history. Imported limits still work.");
  for (const a of AGENTS) {
    const on = agentOn(shared, a.id);
    const detail = hasQuota(a) ? `${a.files} · ${a.limit}` : `${a.files}. Usage only, no limit.`;
    agents.child(row(t, a.long, detail, toggle(t, `agent-${a.id}`, on ? `Stop reading ${a.long}` : `Read ${a.long}`, on,
      () => setShared(agentKey(a.id), !agentOn(shared, a.id))), a.id));
  }
  const enabled = shared(COLLECT_DEVCONTAINERS) !== false;
  const containers = section(t, "Devcontainers", "Changes apply to all machines on the next dashboard refresh. Turning this off keeps past data and skips Docker.")
      .child(row(t, "Collect devcontainer usage", "Use Docker to find Claude Code and Codex sessions inside containers.",
        toggle(t, "collect-devcontainers", "Collect devcontainer usage", enabled,
          () => setShared(COLLECT_DEVCONTAINERS, shared(COLLECT_DEVCONTAINERS) === false))));
  return v_flex().w_full().gap(22).children(setup === "devcontainers" ? [containers, agents] : [agents, containers]);
}
