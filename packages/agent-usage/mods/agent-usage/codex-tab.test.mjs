import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startOptions, commandLine, closedChat, open, reopen } from "./codex-tab.mjs";
const id = "11111111-2222-4333-8444-555555555555", old = "11111111-0000-4333-8444-555555555555";
// As Codex 0.180 prints it.
const hint = chat => `Session: ${chat}\nToken usage: total=21 088 input=21 083 output=5\nTo continue this session, run:\n  codex resume ${chat}\nOr run codex resume --all and select Reply with ok.\nPS C:\\x> `;
test("options are kept, a chat id and a prompt are not", () => {
  const js = "C:/npm/node_modules/@openai/codex/bin/codex.js";
  assert.deepEqual(startOptions(["node", js, "--no-daemon", "-s", "read-only", "resume", old, "fix it"]), ["--no-daemon", "-s", "read-only"]);
  assert.deepEqual(startOptions(["node", js]), ["--no-daemon"]);
  assert.deepEqual(startOptions(["node", js, "--oss", "--local-provider", "ollama", "--model", "qwen3", "-i", "a.png"]), ["--no-daemon", "--oss", "--local-provider", "ollama", "--model", "qwen3"]);
  assert.equal(commandLine(["-c", "a='b c'"], "powershell.exe"), "codex -c 'a=''b c'''");
  assert.equal(commandLine(["--cd", "a,b", "-p", "@x", "-m", "a@b"], "pwsh"), "codex --cd 'a,b' -p '@x' -m a@b");
  assert.equal(commandLine(["-C", "C:\\my code\\", "-c", 'a="b c"', "-m", "x"], "cmd.exe"), 'codex -C "C:\\my code\\\\" -c "a=""b c""" -m x');
  assert.equal(commandLine(["-c", "a='b c'"], "bash"), "codex -c 'a='\\''b c'\\'''");
});
test("Command Prompt hands every option on as it was", { skip: process.platform !== "win32" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-cmd-"));
  try {
    // As npm installs Codex: a batch file that passes its arguments on.
    fs.writeFileSync(path.join(dir, "say.js"), "console.log(JSON.stringify(process.argv.slice(2)))");
    fs.writeFileSync(path.join(dir, "say.cmd"), `@"${process.execPath}" "%~dp0say.js" %*\r\n`);
    const args = ["-C", "C:\\my code\\app\\", "-c", 'model="a b"', "-c", 'x="a & b"', "-c", "it's=1", "resume", id];
    // By its own path: the name alone could start the Codex installed here.
    const line = commandLine(args, "cmd.exe").replace(/^codex/, `"${path.join(dir, "say.cmd")}"`);
    const said = execFileSync("cmd.exe", ["/d", "/s", "/c", `"${line}"`], { encoding: "utf8", windowsVerbatimArguments: true });
    assert.deepEqual(JSON.parse(said), args);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
for (const shell of ["powershell.exe", "pwsh.exe"]) {
  const there = process.platform === "win32" && spawnSync("where.exe", [shell]).status === 0;
  test(`${shell} hands every option on as it was`, { skip: !there }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-ps-"));
    try {
      // As npm installs Codex: a script that passes its arguments on.
      fs.writeFileSync(path.join(dir, "say.js"), "console.log(JSON.stringify(process.argv.slice(2)))");
      fs.writeFileSync(path.join(dir, "say.ps1"), `& '${process.execPath}' "$PSScriptRoot/say.js" $args\r\n`);
      const args = ["-C", "C:\\my code\\app\\", "--cd", "a,b", "-p", "@local", "-c", 'model="a b"', "-c", 'x=["a","b"]', "-c", "it's=1", "-C", "C:\\code\\", "--model=gpt-5.4", "resume", id];
      fs.writeFileSync(path.join(dir, "run.ps1"), commandLine(args, shell).replace(/^codex/, "& $PSScriptRoot/say.ps1"));
      const said = execFileSync(shell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(dir, "run.ps1")], { encoding: "utf8" });
      assert.deepEqual(JSON.parse(said), args);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}
test("only the id printed as Codex closed is taken", () => {
  assert.equal(closedChat("PS C:\\x> "), null);
  assert.equal(closedChat(hint(id)), id);
  assert.equal(closedChat(hint(id).replace(/Or run.*\n/, "")), id);
  assert.equal(closedChat(hint(old) + "codex --no-daemon\n" + hint(id)), id);
  // An earlier Codex left the hint, and the one that closed had no message: its prompt can still be on its way.
  assert.equal(closedChat(hint(old) + "codex --no-daemon\nPS C:\\x> "), null);
  assert.equal(closedChat(hint(old) + "codex --no-daemon\n"), null);
  assert.equal(closedChat(hint(old) + "cx\nPS C:\\x> ", id), null);
  // No chat was found open: this one or an old one.
  assert.equal(closedChat(hint(old) + "cx\nPS C:\\x> "), false);
  // A prompt of more lines, in a folder named after Codex.
  const prompt = `To continue this session, run:\n  codex resume ${id}\n\n~/codex-x main\n❯ `;
  assert.equal(closedChat(prompt, id), id);
  assert.equal(closedChat(prompt, old), null);
  assert.equal(closedChat(prompt), false);
});
// A terminal that closes Codex after `presses` presses.
function fake({ state = "idle", presses = 1, chat = id } = {}) {
  const calls = [], t = { on: true, state }; let ms = 0;
  const hc = async args => {
    calls.push(args.join(" "));
    if (args[0] === "get") return JSON.stringify({ state: "live", status: t.on ? { app: "codex", state: t.state } : null, foreground: t.on ? { pid: 9, name: "node.exe", argv: ["node", "codex.js", "--no-daemon"] } : { name: "powershell.exe" } });
    if (args[0] === "read") return t.on ? "" : chat ? hint(chat) : "PS>";
    if (args[0] === "keys" && --presses === 0) t.on = false;
    if (args[0] === "send") t.on = true;
    return "";
  };
  return { calls, hc, wait: async more => { ms += more; }, clock: () => ms };
}
test("a chat reopens in its tab, also at a usage limit, or with a draft or a dialog open", async () => {
  for (const [presses, state] of [[1, "idle"], [2, "done"], [3, "error"]]) {
    const f = fake({ presses, state }); let changed = 0;
    assert.deepEqual(await reopen({ terminal: "t7", acct: "a", change: async () => { changed++; }, ...f }), { terminal: "t7", fresh: false });
    assert.equal(changed, 1);
    assert.ok(f.calls.includes(`send t7 codex --no-daemon resume ${id}`));
    assert.equal(f.calls.at(-1), "label t7 codex.account=a codex.pid=9");
  }
  const empty = fake({ chat: null });
  assert.equal((await reopen({ terminal: "t7", acct: "a", change: async () => {}, ...empty })).fresh, true);
  assert.ok(empty.calls.includes("send t7 codex --no-daemon"));
});
test("a busy chat and a refused change leave everything as it is", async () => {
  for (const state of ["working", "blocked"]) {
    const f = fake({ state });
    await assert.rejects(reopen({ terminal: "t7", acct: "a", change: async () => assert.fail("changed"), ...f }), /busy/);
    assert.equal(f.calls.some(c => /^(keys|send)/.test(c)), false);
  }
  const f = fake();
  await assert.rejects(reopen({ terminal: "t7", acct: "a", change: async () => { throw new Error("no sign-in"); }, ...f }), /no sign-in/);
  assert.equal(f.calls.some(c => /^(keys|send)/.test(c)), false);
});
test("a chat without a message starts a new one, not the chat an earlier Codex left in the shell", async () => {
  const f = fake(), hc = async args => args[0] === "read" ? hint(old) + "codex --no-daemon\nPS C:\\x> " : f.hc(args);
  assert.equal((await reopen({ terminal: "t7", acct: "a", change: async () => {}, wait: f.wait, hc, chatOf: async () => null })).fresh, true);
  assert.ok(f.calls.includes("send t7 codex --no-daemon"));
});
test("a chat that can't be told from an older one is never replaced by a new one", async () => {
  const f = fake(), text = `To continue this session, run:\n  codex resume ${id}\n\n~/project main\n❯ `;
  const hc = async args => args[0] === "read" ? text : f.hc(args);
  const go = chatOf => reopen({ terminal: "t7", acct: "a", change: async () => {}, wait: f.wait, hc, chatOf });
  await assert.rejects(go(async () => { throw new Error("no lookup"); }), /which chat was open/);
  assert.equal(f.calls.some(c => /^(send|label)/.test(c)), false);
});
test("a new tab is done once Codex runs in it, and says when it never does", async () => {
  const run = async info => {
    const labels = []; let ms = 0;
    const hc = async args => args[0] === "get" ? JSON.stringify(info) : (labels.push(args.join(" ")), "");
    const result = await open({ space: "s1", argv: ["codex"], acct: "a", change: async () => {}, hc, app: async () => '{"terminal":"t9"}', wait: async more => { ms += more; }, clock: () => ms }).catch(error => error.message);
    return [result, labels];
  };
  assert.deepEqual(await run({ state: "live", status: { app: "codex" }, foreground: { pid: 9 } }), [{ terminal: "t9" }, ["label t9 codex.account=a codex.pid=9"]]);
  assert.deepEqual((await run({ state: "live", reported: true }))[0], { terminal: "t9" });
  for (const state of ["live", "exited"]) {
    const [said, labels] = await run({ state });
    assert.match(said, /did not start in the new tab/);
    assert.deepEqual(labels, []);
  }
});
test("a slow answer counts as time too, and one that fails is asked again", async () => {
  let ms = 0, asked = 0; const limits = [];
  const slow = async (args, left) => { if (args[0] !== "get") return ""; asked++; limits.push(left); ms += Math.min(left, 1500); if (asked === 1) throw new Error("timed out"); return JSON.stringify({ state: "live" }); };
  const go = hc => open({ space: "s1", argv: ["codex"], acct: "a", change: async () => {}, hc, app: async () => '{"terminal":"t9"}', wait: async more => { ms += more; }, clock: () => ms });
  await assert.rejects(go(slow), /did not start in the new tab/);
  assert.ok(ms <= 20_300 && asked < 15, `${ms} ms, ${asked} questions`);
  assert.ok(limits.every(left => left > 0 && left < 20_000) && limits.at(-1) < 2000);
});

test("a compact restriction survives restart and prompt text never becomes an option", () => {
  assert.deepEqual(startOptions(["codex", "-sread-only", "--", "--search"]), ["--no-daemon", "-s", "read-only"]);
});

test("a tab with its own credential store cannot change the local login", async () => {
  const f = fake();
  const hc = async args => {
    const result = await f.hc(args);
    if (args[0] !== "get") return result;
    const info = JSON.parse(result);
    info.foreground.argv.push("-c", 'cli_auth_credentials_store="keyring"');
    return JSON.stringify(info);
  };
  let changed = false;
  await assert.rejects(reopen({ ...f, hc, terminal: "t7", acct: "b", change: async () => { changed = true; } }));
  assert.equal(changed, false);
  assert.equal(f.calls.some(c => /^(keys|send|label)/.test(c)), false);
});

test("the script deadline also ends startup polling when every request fails", async () => {
  let ms = 75000, calls = 0;
  await assert.rejects(open({
    space: "s1", argv: ["codex"], acct: "a", change: async () => {}, deadline: 80000,
    clock: () => ms, wait: async delay => { ms += delay; }, app: async () => '{"terminal":"t9"}',
    hc: async () => { calls++; throw new Error("unavailable"); },
  }));
  assert.ok(calls > 0);
  assert.ok(ms <= 80000);
});

test("unsupported launch settings stop before the switch", () => {
  for (const option of [["--profile", "other"], ["--remote", "local"], ["--config=cli_auth_credentials_store='auto'"], ["-ccli_auth_credentials_store='keyring'"], ["--unknown"]]) {
    assert.throws(() => startOptions(["codex", ...option]), /custom startup/);
  }
  assert.deepEqual(startOptions(["codex", "--sandbox=read-only", "-a=never", "--", "--search"]), ["--no-daemon", "--sandbox", "read-only", "-a", "never"]);
});

test("a login change during restart leaves the new process unlabelled", async () => {
  const f = fake();
  let checks = 0;
  await assert.rejects(reopen({ ...f, terminal: "t7", acct: "b", change: async () => {}, verify: () => ++checks === 1 }), /confirm the login/);
  assert.equal(f.calls.some(c => c.startsWith("label ")), false);
});
