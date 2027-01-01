import { functionsFrom, view } from "./mod-view.mjs";

// Exercise the shared local launcher with the same Herdr stand-ins as the view.
export function usageHost(source, host) {
  const local = functionsFrom(new URL("local-run.js", source), { settings: () => ({}), ...host }, ["collectorPath", "scriptPath", "runLocal", "runLocalScript"]);
  return { ...(host.div && { C: controls(host.div) }), ...host, ...local };
}

// The real controls.js, drawn in a dialog with a test's own elements. Each of its controls is an
// element with the id of the control.
export function controls(element) {
  const made = { new: id => element().id(id) };
  return functionsFrom(new URL("../../packages/agent-usage/mods/agent-usage/controls.js", import.meta.url), {
    div: element, h_flex: element, v_flex: element, svg: element,
    Button: made, Checkbox: made, Radio: made, Input: made, Textarea: made,
    checking: () => false, keys: () => [], props: () => ({ overlay: "o1" }),
  }, ["chrome", "button", "tool", "icon", "link", "field", "segmented", "toggle", "chevron", "message"]);
}

export function usageView(source, host) {
  return view(source, usageHost(source, host));
}
