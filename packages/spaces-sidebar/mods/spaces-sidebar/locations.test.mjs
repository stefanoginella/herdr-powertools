import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const { spaceLocations } = functionsFrom(new URL("./main.js", import.meta.url), { model: {}, View: class {} }, ["spaceLocations"]);

// The rule spaceLocations() replaces, one space at a time: its first terminal's live folder, else
// where it was made.
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

test("one pass over the panes places every space as the per-space rule did", () => {
  const sp = [
    { id: "a", folder: "/made/a", tabs: [{ id: "a1" }, { id: "a2" }] },
    { id: "host/b", machine: "host", folder: "/made/b", tabs: [{ id: "host/b1" }] },
    { id: "c", folder: "/made/c", tabs: [{ id: "c1" }] },
    { id: "d", tabs: [] },
    { id: "e", folder: "/made/e" },
  ];
  const ps = [
    { tab: "a2", cwd: "/live/a2" }, // a's second tab comes first in pane order: it wins
    { tab: "a1", cwd: "/live/a1" },
    { tab: "host/b1", cwd: "" },
    { tab: "host/b1", cwd: "/live/b" },
    { tab: "c1" }, // no live folder: c stays where it was made
    { tab: "gone", cwd: "/elsewhere" },
  ];
  const { spaceByTab, locations } = spaceLocations(sp, ps);
  for (const s of sp) {
    const cwd = place(s, ps);
    assert.equal(locations.get(s.id).cwd, cwd, s.id);
    assert.equal(locations.get(s.id).key, JSON.stringify([s.machine ?? null, cwd]), s.id);
  }
  assert.equal(spaceByTab.get("host/b1"), "host/b");
  assert.equal(spaceByTab.has("gone"), false);
});

test("the copy-path command copies the shown space's folder, a repo's top one", () => {
  const copied = [], said = [], git = { [JSON.stringify([null, "/code/app/src"])]: { top: "/code/app" } };
  let shown = "a";
  const h = { model: {}, View: class {}, copyPath: (_cx, folder) => copied.push(folder), notify: n => said.push(n.title), panes: () => [{ tab: "a1", cwd: "/code/app/src" }],
    spaces: () => [{ id: "a", tabs: [{ id: "a1" }] }, { id: "host/b", machine: "host", folder: "/made/b", tabs: [] }, { id: "c", tabs: [] }].map(s => ({ ...s, active: s.id === shown })) };
  const source = readFileSync(new URL("./main.js", import.meta.url), "utf8");
  const name = source.match(/export default class (\w+)/)[1];
  const Side = functionsFrom(new URL("./main.js", import.meta.url), h, [name])[name];
  for (shown of ["a", "host/b", "c"]) Side.prototype.command.call({ git, folder: Side.prototype.folder }, "copy-path", {});
  assert.deepEqual(copied, ["/code/app", "/made/b"]);
  assert.deepEqual(said, ["This space has no folder to copy"]);
});
