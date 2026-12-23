// What every writer must hold to. A new one fails here until it says how it runs without tools.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { writeModule, writers } from "../../../../docs/tests/writers.mjs";

const ok = value => ({ code: 0, stdout: typeof value === "string" ? value : JSON.stringify(value), stderr: "" });
const codexModel = slug => ({ slug, shell_type: "unified_exec", tool_mode: "code_mode_only", apply_patch_tool_type: "freeform",
  multi_agent_version: "v2", experimental_supported_tools: [], supports_search_tool: true, use_responses_lite: true });

// For each program: what its arguments must say for it to have no tools.
const WITHOUT_TOOLS = {
  claude: args => args[args.indexOf("--tools") + 1] === "" && args.includes("--strict-mcp-config"),
  codex: args => args.includes("shell_tool") && args.includes("--ignore-rules") && args.some(arg => arg.startsWith("model_catalog_json=")),
  copilot: args => args.includes("--available-tools=__none__") && args.includes("--disable-builtin-mcps"),
};

const all = Object.values(writers({}));

test("each writer file is in the list, once, in the order that picks the default", () => {
  const files = readdirSync(new URL(".", import.meta.url)).flatMap(name => /^writer-([a-z]+)\.js$/.exec(name)?.[1] ?? []);
  assert.deepEqual(files.sort(), all.map(writer => writer.tool).sort());
  const { WRITERS } = writeModule({}, ["WRITERS"]);
  assert.deepEqual(Array.from(WRITERS, w => w.id),
    ["claude:haiku", "claude:sonnet", "codex:gpt-6-luna", "codex:gpt-6.1-terra", "copilot:auto", "copilot:gpt-5.3-codex"]);
});

for (const { tool, models, icon } of all) {
  test(`${tool} has an icon to draw`, () => {
    assert.ok(icon || existsSync(new URL(`./${tool}.svg`, import.meta.url)));
  });

  for (const [model] of models) {
    test(`${tool}:${model} is started without tools`, async () => {
      const started = [];
      const exec = async (command, args) => {
        assert.equal(command, tool);
        if (args[0] === "mcp") return ok(tool === "codex" ? [] : { mcpServers: {} });
        if (args[1] === "models") return ok({ models: [codexModel(model)] });
        if (args[1] === "prompt-input") return ok([]);
        started.push(args);
        return ok("fix: a fixture");
      };
      const api = writeModule({ exec, home: () => "/home/fixture", appHome: () => "/app", app: () => null, settings: () => null,
        readTextFile: async () => null, mkdir: async () => {}, writeFile: async () => {} }, ["writer", "write"]);
      assert.deepEqual({ ...await api.write(api.writer(`${tool}:${model}`), "text") }, { message: "fix: a fixture" });
      assert.equal(started.length, 1);
      assert.ok(WITHOUT_TOOLS[tool]?.(started[0]), `${tool} has no check that it runs without tools`);
    });
  }
}
