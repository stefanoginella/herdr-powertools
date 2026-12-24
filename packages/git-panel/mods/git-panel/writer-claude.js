// Writes a commit message with Claude Code: `claude -p`, without tools.

import { exec, home } from "herdr";

export const claude = {
  tool: "claude",
  name: "Claude",
  models: [["haiku", "Haiku"], ["sonnet", "Sonnet"]],
  color: "#d97757",
  // No tools, no MCP servers, no commands, no session kept.
  run: (who, text, timeout) => exec("claude", ["-p", text, "--model", who.model, "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--output-format", "text"], { cwd: home(), timeout }),
};
