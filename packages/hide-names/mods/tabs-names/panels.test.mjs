import { test } from "node:test";
import assert from "node:assert/strict";
import { panelTools } from "./panels.js";
import { formatShortcut } from "./shortcut.js";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const files = { id: "files", content: { mod: "file-explorer" } };
const changes = { id: "changes", content: { mod: "git-panel" } };
const search = { id: "search", content: { mod: "project-search" } };
const body = { children: [files, changes, search] };

test("toolbar order and label widths are independent of stack order", () => {
  const { buttons, enabled } = panelTools(body, null);
  assert.deepEqual(buttons.map(b => [b.id, b.label, b.width, b.open]), [
    ["files", "Files", 64, undefined],
    ["search", "Search", 78, "project-search.open"],
    ["changes", "Git", 54, undefined],
  ]);
  assert.deepEqual(enabled, new Set(["files", "search", "changes"]));
});

test("Herdr's Changes keeps its own label and does not qualify for the Git shortcut", () => {
  const { buttons } = panelTools({ children: [files, { id: "changes", content: { mod: "changes" } }] });
  assert.equal(buttons[1].label, "Changes");
  assert.equal(buttons[1].width, 86);
  assert.notEqual(buttons[1].mod, "git-panel");
});

test("Issues stands after Git, only while its block shows its mod and is not hidden", () => {
  const issues = { id: "issues", content: { mod: "issues" } }, database = { id: "database", content: { mod: "database-explorer" } };
  const { buttons, enabled } = panelTools({ children: [files, changes, database, search, issues] }, null);
  assert.deepEqual(buttons.map(b => b.label), ["Files", "Search", "Git", "Issues", "Databases"]);
  assert.ok(enabled.has("issues"), "a space's choice of it is restored");
  for (const child of [{ ...issues, hidden: true }, { id: "issues", content: { mod: "other" } }]) {
    const off = panelTools({ children: [files, child] }, ["files", "issues"]);
    assert.deepEqual(off.buttons.map(b => b.id), ["files"]);
    assert.ok(!off.enabled.has("issues"));
  }
});

test("workspace switches apply to Files and Changes and preserve custom choices", () => {
  const { buttons, enabled } = panelTools(body, ["custom"]);
  assert.deepEqual(buttons.map(b => b.id), ["search"]);
  assert.deepEqual(enabled, new Set(["custom", "search"]));
});

test("stale preferences cannot draw or restore an unavailable panel", () => {
  for (const children of [[], [{ ...search, hidden: true }], [{ id: "search", content: { mod: "other" } }]]) {
    const { buttons, enabled } = panelTools({ children }, ["files", "changes", "search"]);
    assert.deepEqual(buttons, []);
    assert.equal(enabled.size, 0);
  }
});

test("a tooltip has the key that is bound to what its button does, and Herdr's own Changes has none", () => {
  const { tipOf } = functionsFrom(new URL("./main.js", import.meta.url), { View: class {}, formatShortcut, window: () => ({ platform: "macos" }) }, ["tipOf"]);
  const bindings = [["terminal", "alt-1", "tabs-names.toggle-git"], ["global", "ctrl-cmd-g", "tabs-names.toggle-git"], ["global", "ctrl-cmd-d", "tabs-names.toggle-database"]]
    .map(([section, keys, action]) => ({ section, keys, action }));
  const tips = (children, bindings) => panelTools({ children }).buttons.map(b => tipOf(b.label, b.toggle, bindings));
  const database = { id: "database", content: { mod: "database-explorer" } };
  assert.deepEqual(tips([files, changes, search, database], bindings), ["Files", "Search", "Git (⌃⌘G)", "Databases (⌃⌘D)"]);
  assert.deepEqual(tips([changes, database], []), ["Git", "Databases"]);
  assert.deepEqual(tips([{ id: "changes", content: { mod: "changes" } }], bindings), ["Changes"]);
});
