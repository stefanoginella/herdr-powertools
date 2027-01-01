import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const file = { root: "/", on: "remote", path: "work/It's a file.pdf", dir: false, project: "/work", repo: "/work" };
const folder = { ...file, path: "work/It's a folder", dir: true };
const path = "/" + file.path;

// Run the menu, request channel and desktop launcher with a simulated local filesystem.
async function setup(menu = file, platform = "macos", probe = () => ({ code: 0 })) {
  const calls = [], state = new Map();
  const host = {
    window: () => ({ platform }), settings: () => ({}), appHome: () => "/config",
    readTextFile: async () => null, config: () => [], labels: { macos: "Reveal in Finder" },
    shared: key => state.get(key), setShared: (key, value) => state.set(key, value),
    async exec(cmd, args, options) {
      calls.push([cmd, ...args, options?.on]);
      return cmd === "/bin/test" ? probe(args[0]) : { code: 0 };
    },
  };
  const external = functionsFrom(source("external-apps"), { ...host }, ["choices", "open", "load", "isReveal"]);
  const ops = functionsFrom(source("ops"), { ...host, external }, [
    "under", "base", "parent", "canTrash", "canShare", "trashName", "request", "take", "perform", "hasLocalCopy",
  ]);
  const services = { ops, external, props: () => ({ menu }), ScrollHandle: { new() {} } };
  const popup = view(source("menu"), services);
  const { rows } = functionsFrom(source("menu"), services, ["rows"]);
  const { cx, settle } = events();
  popup.init({ ...cx, focus_handle: () => ({ focus() {} }) });
  await settle();
  const list = Array.from(rows(menu, popup.apps, false, popup.localCopy));
  const choose = label => { list.find(r => r.label === label).act(); return ops.take(); };
  return { calls, labels: list.map(r => r.label ?? r.section), choose, perform: ops.perform };
}

test("a remote file offers just the two desktop actions for its local copy on the Mac", async () => {
  const { calls, labels, choose, perform } = await setup();
  const check = ["/bin/test", "-f", path, undefined];
  assert.deepEqual(calls, [check]);
  assert.deepEqual(labels.slice(-4), ["Delete permanently…", "Local copy on this Mac", "Open with default app", "Reveal in Finder"]);
  assert.equal(choose("Duplicate").on, "remote");
  for (const label of ["Open with default app", "Reveal in Finder"]) {
    const request = choose(label);
    assert.equal(request.on, null);
    assert.equal(request.repo, undefined);
    assert.equal((await perform(request)).error, undefined);
  }
  assert.deepEqual(calls, [check, check, ["open", path, undefined], check, ["open", "-R", path, undefined]]);
});

test("a remote folder offers only Reveal in Finder for its local copy", async () => {
  const { calls, labels, choose, perform } = await setup(folder);
  const absolute = "/" + folder.path, check = ["/bin/test", "-d", absolute, undefined];
  assert.deepEqual(calls, [check]);
  assert.deepEqual(labels.slice(-3), ["Delete permanently…", "Local copy on this Mac", "Reveal in Finder"]);
  assert.ok(!labels.includes("Open with default app"));
  assert.equal(choose("Duplicate").on, "remote");
  const request = choose("Reveal in Finder");
  assert.equal(request.dir, true);
  assert.equal(request.on, null);
  assert.equal(request.repo, undefined);
  assert.equal((await perform(request)).error, undefined);
  assert.deepEqual(calls, [check, check, ["open", "-R", absolute, undefined]]);
});

for (const item of [file, folder]) {
  test(`a missing local ${item.dir ? "folder" : "file"}, a type change or a failed check prevents a local reveal`, async () => {
    const expected = item.dir ? "-d" : "-f";
    const missing = () => ({ code: 1 });
    const wrongType = flag => ({ code: flag === expected ? 1 : 0 });
    const timeout = () => { throw new Error("timeout"); };
    for (const unavailable of [missing, wrongType, timeout]) {
      const hidden = await setup(item, "macos", unavailable);
      assert.equal(hidden.labels.at(-1), "Delete permanently…");

      let present = true;
      const { calls, choose, perform } = await setup(item, "macos", flag => present ? { code: 0 } : unavailable(flag));
      present = false;
      const result = await perform(choose("Reveal in Finder"));
      assert.equal(result.title, "Local copy unavailable");
      assert.equal(result.error, "/" + item.path);
      const check = ["/bin/test", expected, "/" + item.path, undefined];
      assert.deepEqual(calls, [check, check]);
    }
  });
}

test("only single remote items at absolute paths on a Mac trigger a local check", async () => {
  for (const item of [file, folder]) {
    for (const changes of [{ path: null }, { paths: ["x", "y"] }, { root: "relative" }, { path: "../outside" }]) {
      assert.deepEqual((await setup({ ...item, ...changes })).calls, []);
    }
    for (const platform of ["linux", "windows"]) assert.deepEqual((await setup(item, platform)).calls, []);
    const local = await setup({ ...item, on: null });
    assert.deepEqual(local.calls, []);
    assert.ok(local.labels.includes("Reveal in Finder"));
    assert.equal(local.labels.includes("Open with default app"), !item.dir);
    assert.ok(!local.labels.includes("Local copy on this Mac"));
  }
});
