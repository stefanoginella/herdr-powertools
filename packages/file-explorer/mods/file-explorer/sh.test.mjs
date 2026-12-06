// sh.js on Windows: the panel's own scripts (ops.js), run through Git for Windows' sh.exe the
// way sh.js runs them, from a Windows PATH without Git's /usr/bin, on paths with spaces and
// either slash. Elsewhere `sh` is plain `sh`, which the other tests use already.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
// A constant of a module, as written there: the modules import "herdr", which node can't.
const constant = (source, name) => {
  const m = new RegExp(`const ${name} = ((?:'[^']*'|\\s*\\+\\s*)+);`).exec(source);
  assert.ok(m, `${name} not found`);
  return (0, eval)(m[1]);
};

const gitSh = () => {
  const r = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  const root = (r.stdout ?? "").trim().replace(/\\/g, "/").replace(/\/[^/]+\/libexec\/git-core\/?$/i, "");
  return [`${root}/usr/bin/sh.exe`, "C:/Program Files/Git/usr/bin/sh.exe"].find((p) => existsSync(p));
};

test("the panel's scripts run through Git's sh.exe on Windows", { skip: process.platform !== "win32" && "Windows only" }, (t) => {
  const SH = gitSh();
  assert.ok(SH, "Git for Windows' sh.exe");
  const ops = read("ops.js");
  const MOVE = constant(ops, "MOVE"), MAKE = constant(ops, "MAKE"), COPY = constant(ops, "COPY");
  const BOOT = constant(read("sh.js"), "BOOT");
  // Herdr starts programs from the Windows PATH, without Git Bash's /usr/bin.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|msystem)$/i.test(k)));
  env.Path = (process.env.Path ?? process.env.PATH ?? "").split(";").filter((p) => !/\\Git\\usr\\bin|\\mingw64|\/usr\/bin/i.test(p)).join(";");
  const sh = (...args) => spawnSync(SH, ["-c", BOOT, "sh", ...args], { env, encoding: "utf8" });

  const dir = mkdtempSync(join(tmpdir(), "file explorer "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const fwd = dir.replace(/\\/g, "/");
  writeFileSync(join(dir, "a.txt"), "hello");
  writeFileSync(join(dir, "c.txt"), "x");

  assert.equal(sh("-c", MOVE, "file-explorer", `${fwd}/a.txt`, `${fwd}/b.txt`, "move").status, 0);
  assert.ok(existsSync(join(dir, "b.txt")));
  assert.equal(sh("-c", MOVE, "file-explorer", `${dir}\\b.txt`, `${dir}\\c.txt`, "move").status, 17, "never onto another file");
  assert.equal(sh("-c", MOVE, "file-explorer", `${fwd}/b.txt`, `${fwd}/B.txt`, "case").status, 0, "a change of case only");
  assert.equal(sh("-c", MAKE, "file-explorer", `${fwd}/sub`, fwd, "dir").status, 0);
  assert.equal(sh("-c", MAKE, "file-explorer", `${fwd}/sub/new.md`, `${fwd}/sub`, "file").status, 0);
  const copy = sh("-c", COPY, "file-explorer", `${fwd}/c.txt`, fwd, "c", ".txt", "1");
  assert.equal(copy.status, 0, copy.stderr);
  assert.equal(copy.stdout, "c copy.txt");
  assert.equal(sh("-c", COPY, "file-explorer", `${fwd}/sub`, `${fwd}/sub`, "sub", "", "1").status, 22, "not into itself");
  assert.equal(sh("-c", COPY, "file-explorer", `${fwd}/sub`, fwd, "sub", "", "1").status, 0);
  assert.ok(existsSync(join(dir, "sub copy", "new.md")));
});
