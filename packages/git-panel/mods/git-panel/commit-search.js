// Finds commits by the words of their message or by their ID. Git searches the whole history, so
// this also finds commits that the graph has not read.
//
// Nothing here touches the app, so it runs under `node`.
import { logArgs, oid, parseLog } from "./git.js";
import { words } from "./refs.js";

// The most commits that a search shows.
export const MOST = 500;

// A commit ID or its beginning. Git finds nothing useful with fewer than four characters.
const ID = /^[0-9a-f]{4,64}$/i;

async function read(ask, args) {
  const r = await ask(args);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `git ${args[0]} failed`);
  return r.stdout;
}

// `--disambiguate` lists every object whose ID begins so, where naming the ID to `git log` fails
// when there are two. Files and folders have IDs too, and `git log` leaves those out. For the ID of
// an annotated tag it gives the tagged commit, which has another ID.
async function withId(ask, text) {
  if (!ID.test(text)) return [];
  const ids = (await read(ask, ["rev-parse", `--disambiguate=${text}`])).split("\n").filter(oid);
  if (!ids.length) return [];
  const named = logArgs(ids.length, false).filter((arg) => !["--branches", "--tags", "--remotes"].includes(arg));
  return parseLog(await read(ask, [...named, "--no-walk", ...ids])).filter((c) => ids.includes(c.sha));
}

// Asks for one more than are shown, to know whether there are more.
async function withWords(ask, text, head) {
  return parseLog(await read(ask, [...logArgs(MOST + 1, head), "--regexp-ignore-case", "--fixed-strings", "--all-match",
    ...words(text).map((word) => `--grep=${word}`)]));
}

// { commits, more }: the commits whose ID is or begins with `text`, then those whose message has
// every word of it, in any case, the newest first. `ask(args)` runs git in the repository, and
// `head` says whether HEAD has a commit.
export async function findCommits(ask, text, head) {
  const [named, told] = await Promise.all([withId(ask, text), withWords(ask, text, head)]);
  const ids = new Set(named.map((c) => c.sha));
  const commits = [...named, ...told.filter((c) => !ids.has(c.sha))];
  return { commits: commits.slice(0, MOST), more: commits.length > MOST };
}
