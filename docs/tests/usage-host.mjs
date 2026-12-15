import { functionsFrom, view } from "./mod-view.mjs";

// Exercise the shared local launcher with the same Herdr stand-ins as the view.
export function usageHost(source, host) {
  const local = functionsFrom(new URL("local-run.js", source), { settings: () => ({}), ...host }, ["collectorPath", "runLocal"]);
  return { ...host, ...local };
}

export function usageView(source, host) {
  return view(source, usageHost(source, host));
}
