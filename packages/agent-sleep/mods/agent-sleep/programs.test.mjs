import test from "node:test";
import assert from "node:assert/strict";
import { LABEL, PROGRAMS, carried, inputEmpty, ownVariable, processes, quote, savedSleep, stillRunning } from "./programs.mjs";

const { "claude-code": claude, codex, antigravity: agy } = PROGRAMS;
const id = "11111111-2222-4333-8444-555555555555";

test("a resumed agent keeps its options, and one with an argument not known here isn't put to sleep", () => {
  assert.deepEqual(carried(claude, ["claude"]), []);
  assert.deepEqual(carried(claude, ["/opt/bin/claude", "--model", "opus", "--resume", id, "--verbose"]), ["--model", "opus", "--verbose"]);
  assert.deepEqual(carried(claude, ["claude", "--resume", "--model=opus"]), ["--model=opus"]);
  assert.deepEqual(carried(claude, ["claude", "-c"]), []);
  assert.equal(carried(claude, ["claude", "--continue", "fix the bug"]), null, "a prompt, not a conversation");
  assert.deepEqual(carried(codex, ["codex", "--no-daemon", "-c", "a=b", "resume", id]), ["--no-daemon", "-c", "a=b"]);
  assert.deepEqual(carried(agy, ["agy", "--conversation", id]), []);
  for (const argv of [["claude", "fix the bug"], ["claude", "--mcp-config", "x.json"], ["claude", "--model"], ["claude", "--verbose=1"], ["node", "cli.js"], []]) {
    assert.equal(carried(claude, argv), null, argv.join(" "));
  }
  assert.equal(carried(codex, ["codex", "exec", "task"]), null);
});

test("a variable a new shell wouldn't have, or would have otherwise, is named", () => {
  const shell = " EDITOR=vi -u NONE HEADERS=x-a: 1 SHLVL=1 _P9K_TTY=/dev/ttys001\n";
  assert.equal(ownVariable("claude --verbose SHLVL=2 HC_SCOPE=x HEADERS=x-a: 1 EDITOR=vi -u NONE _P9K_TTY=/dev/ttys002", shell), null);
  assert.equal(ownVariable("claude EDITOR=vi -u NONE HEADERS=x-a: 1 ANTHROPIC_BASE_URL=http://b", shell), "ANTHROPIC_BASE_URL");
  assert.equal(ownVariable("claude EDITOR=vi -u NONE HEADERS=x-a: 1 x-org: b", shell), "HEADERS", "more after a space");
  assert.equal(ownVariable("claude EDITOR=vi -u NONE HEADERS=x-a:", shell), "HEADERS", "less");
  assert.equal(ownVariable("claude EDITOR=vi -u NONE", shell), "HEADERS", "unset for the command");
});

test("only an input line seen empty counts as empty", () => {
  assert.equal(inputEmpty("reply\n────\n❯\u00a0\n────\n status", claude), true);
  assert.equal(inputEmpty("❯ \n  second line\n────\n status", claude), false, "text under an empty first line");
  assert.equal(inputEmpty("❯ \n\n  third line\n────\n status", claude), false);
  assert.equal(inputEmpty("› \n  second line\n\n  status", codex), false);
  assert.equal(inputEmpty("› Ask Codex to do anything\n\n  status", codex), true);
  assert.equal(inputEmpty("❯ an older prompt\nreply\n❯ \n────", claude), true);
  assert.equal(inputEmpty("❯ ", claude), false, "no border seen under it");
  assert.equal(inputEmpty("› \n\n  a draft after an empty line\n\n  status", codex), false);
  assert.equal(inputEmpty(">\n────\n? status", agy), true);
  for (const program of [claude, agy]) assert.equal(inputEmpty(`${program.mark}   │ a draft\n────`, program), false, "a bar in a draft");
  assert.equal(inputEmpty("❯ half a senten", claude), false);
  assert.equal(inputEmpty("❯ 1. Yes\n  2. No", claude), false, "a question");
  assert.equal(inputEmpty("no input line", claude), false);
  assert.equal(inputEmpty("› Ask Codex to do anything      │ side panel", codex), true);
  assert.equal(inputEmpty("› Ask Codex to do anything else", codex), false);
});

test("what the agent started counts as running, its own helpers don't", () => {
  const under = (...rows) => stillRunning(processes(rows.join("\n")), 10);
  assert.equal(under(" 10 1 claude", " 11 10 npm exec some-mcp mcp", " 12 11 node /x/server.js"), null);
  assert.equal(under(" 11 10 /bin/sh -c exec 3<&0; mcp-server"), null);
  assert.equal(under(" 11 10 caffeinate -i -t 300"), null);
  assert.equal(under(" 11 10 caffeinate -i make"), "caffeinate -i make");
  assert.equal(under(" 11 10 /bin/zsh -c npm run dev", " 12 11 node vite"), "/bin/zsh -c npm run dev");
  assert.equal(under(" 11 10 /bin/zsh -c cd mcp && npm run dev"), "/bin/zsh -c cd mcp && npm run dev", "a folder called mcp");
  assert.equal(under(" 11 10 node /w/mcp/dev-server.js"), "node /w/mcp/dev-server.js", "with no shell too");
  for (const own of ["npx -y @scope/mcp@1.2 --port 1", "uvx mcp-server-x", "/opt/bin/x-mcp-server stdio", "/opt/x/bin/sourcekit-lsp", "node /x/.bin/typescript-language-server --stdio", "node /opt/bin/x-mcp",
    "/x/codex-code-mode-host --listen", "/usr/bin/git -c protocol.ext.allow=never fetch"]) assert.equal(under(` 11 10 ${own}`), null, own);
  for (const other of ["npx vite mcp", "tail -f /w/mcp.log", "node /w/mcp.js", "node /w/mcp", "node /x/my-mcp/dist/index.js", "/w/language-server/run", "vite --open language-server"]) assert.equal(under(` 11 10 ${other}`), other);
  assert.equal(under(" 11 10 vite --port 3000"), "vite --port 3000");
  assert.equal(under(" 11 9 vite"), null, "another program's");
});

test("a label from elsewhere is never resumed", () => {
  const good = { app: "codex", id, cwd: "/w", name: "Work", argv: ["codex", "resume", id] };
  const read = (s) => savedSleep({ [LABEL]: typeof s === "string" ? s : JSON.stringify(s) });
  assert.deepEqual(read(good), good);
  for (const bad of ["", "{", "null", { ...good, app: "vim" }, { ...good, id: "1; rm" }, { ...good, argv: "codex" }, { ...good, argv: [] }]) assert.equal(read(bad), null);
  assert.equal(savedSleep(undefined), null);
});

test("a name with quotes stays one shell word", () => {
  assert.equal(quote("it's $HOME; `x`"), "'it'\\''s $HOME; `x`'");
});
