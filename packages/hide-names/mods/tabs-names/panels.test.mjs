import { test } from "node:test";
import assert from "node:assert/strict";
import { panelTools } from "./panels.js";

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
