import test from "node:test";
import assert from "node:assert/strict";
import { events, view } from "../../../../docs/tests/mod-view.mjs";
import * as gitPath from "./git-path.js";

async function pick(file, { root = "/work", gitDir = "/work/.bare", platform = "windows", wsl = true, stdout, code = 0, switchProject = false } = {}) {
  const { cx, settle } = events();
  const calls = [];
  let confirm;
  const panel = view(new URL("./main.js", import.meta.url), {
    ...gitPath, app: () => ({ platform }), settings: () => ({ wsl }),
    pickFiles: async () => file ? [file] : null,
    exec: async (command, args) => {
      calls.push([command, ...args]);
      if (switchProject) panel.pin.cwd = "/other";
      return { stdout, code };
    },
    openOverlay: ({ props }) => { confirm = props.confirm; },
    mapping: () => panel.repo,
  });
  panel.pin = { cwd: root, on: null };
  panel.repo = { project: root, gitDir, root };
  panel.status = { branch: "main" };
  panel.addFile(cx);
  await settle();
  return { calls, confirm, error: panel.note?.error };
}

test("Track a file converts the Windows selection in WSL before asking to stage it", async () => {
  const file = String.raw`C:\work\notes and plans`;
  const { calls, confirm, error } = await pick(file, { root: "/mnt/c/work", stdout: "/mnt/c/work/notes and plans\n" });
  assert.deepEqual(calls, [["wslpath", "-u", file]]);
  assert.equal(error, undefined);
  assert.equal(confirm.request.op, "track-file");
  assert.equal(confirm.request.path, "notes and plans");
  assert.match(confirm.detail, /“notes and plans”/);
});

test("Track a file checks the converted path and ignores a late WSL result", async () => {
  const file = String.raw`C:\work\file`;
  for (const stdout of ["/work-other/file\n", "/work/.bare/config\n"]) {
    const result = await pick(file, { stdout });
    assert.equal(result.confirm, undefined);
    assert.match(result.error, /outside the Git directory/);
  }
  for (const result of [await pick(file, { code: 1, stdout: "/work/file\n" }), await pick(file, { stdout: "file\n" })]) {
    assert.equal(result.confirm, undefined);
    assert.match(result.error, /WSL/);
  }
  const late = await pick(file, { stdout: "/work/file\n", switchProject: true });
  assert.equal(late.confirm, undefined);
  assert.equal(late.error, undefined);
  assert.deepEqual((await pick(null)).calls, []);
});

test("Track a file keeps native paths relative to a filesystem root", async () => {
  for (const [platform, root, file] of [["windows", "C:/", "C:\\work\\file"], ["linux", "/", "/work/file"]]) {
    const result = await pick(file, { platform, root, gitDir: root + ".bare", wsl: false });
    assert.deepEqual(result.calls, []);
    assert.equal(result.confirm.request.path, "work/file");
    const blocked = await pick(file, { platform, root: root + "work", gitDir: root, wsl: false });
    assert.equal(blocked.confirm, undefined);
    assert.match(blocked.error, /outside the Git directory/);
  }
});
