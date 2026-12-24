// The pane that gives a tab its icon and name: the first agent running, else the first one asleep
// (the agent-sleep mod's label), else the first pane. One asleep keeps its name, with a moon.
export function leadPane(panes, terminals) {
  const saved = (pane) => terminals.find((t) => t.address === pane.terminal)?.labels?.["powertools.sleep"];
  const running = panes.find((p) => p.program?.agent);
  const asleep = running ? null : panes.find(saved);
  if (!asleep) return running ?? panes[0];
  let title = asleep.title;
  try { title = JSON.parse(saved(asleep)).name; } catch {}
  return { ...asleep, title, program: { ...asleep.program, agent: true, icon: "mods/tabs-names/moon.svg", tint: true } };
}
