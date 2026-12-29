import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";
import { READ } from "./git.js";
import * as gitPath from "./git-path.js";

const source = name => new URL(`./${name}.js`, import.meta.url);

// Simulate Settings forgetting the mapping while a command is running.
function fixture(command, root = "/") {
  const repo = { project: root + "project", root, gitDir: root + "bare" };
  let entries = [repo];
  const calls = [];
  const run = (name, stdout = "") => {
    calls.push(name);
    if (name === command) entries = [];
    return { code: 0, stdout, stderr: "" };
  };
  const host = {
    ...gitPath, READ, shared: () => entries,
    sh: ([, , name, file]) => name === "git-probe"
      ? run(name, `${root}\n${repo.gitDir}\n${repo.gitDir}\n`)
      : run(name === "git-file" ? file : name),
    exec: (_, args) => {
      const literal = args.indexOf("--literal-pathspecs");
      return run(literal < 0 ? "read" : args[literal + 1]);
    },
  };
  const helpers = functionsFrom(source("git-guard"), { ...host }, ["guard", "gitArgs", "probe"]);
  const { perform } = functionsFrom(source("ops"), { ...host, ...helpers }, ["perform"]);
  return { calls, request: args => perform({ root, repo, on: null, ...args }) };
}

test("forgetting a mapping during staging leaves the changes staged without committing", async () => {
  const { calls, request } = fixture("add");
  const result = await request({ op: "commit", all: true, message: "Update" });
  assert.match(result.error, /settings changed/);
  assert.deepEqual(calls, ["git-probe", "read", "read", "add"]);
});

test("forgetting a mapping during the checkout check blocks local and network writes", async () => {
  for (const args of [{ op: "unstage" }, { op: "fetch" }, { op: "branch-delete", name: "topic" }]) {
    const { calls, request } = fixture("git-probe");
    assert.match((await request(args)).error, /settings changed/, args.op);
    assert.deepEqual(calls, ["git-probe"], args.op);
  }
});

test("tracking a file from a filesystem root keeps the path and excludes the Git directory", async () => {
  for (const root of ["/", "C:/"]) {
    const { calls, request } = fixture(null, root);
    assert.equal((await request({ op: "track-file", path: "profile" })).error, undefined);
    assert.deepEqual(calls, ["git-probe", root + "profile", "add"]);
    assert.match((await request({ op: "track-file", path: "bare/HEAD" })).error, /outside the Git directory/);
  }
});
